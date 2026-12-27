/**
 * Direct device-to-device file transfer over WebRTC.
 *
 *   sender                                   receiver
 *     | -- offer (file list, lane SDPs) -------> |   via server signalling
 *     | <------------- accept (lane answers) --- |
 *     | ======= segments over N lanes =========> |   directly, encrypted
 *     | <===================== segment acks ==== |
 *     | -- fin -------------------------------->  |
 *     | <------------------------------- saved --|
 *
 * A single WebRTC connection tops out well below what Wi-Fi can do, so files
 * are cut into 1 MB segments that any lane may carry. If a lane dies, its
 * unacknowledged segments go back in the queue; if every lane dies, new ones
 * are opened and only the missing segments are sent.
 */
import { HopError } from './errors';
import type { FileInfo, Route, SavedFile } from './types';

export const SEGMENT = 1024 * 1024;
const HEADER = 8; // u32 segment number, u32 offset inside the segment
const LANES = 3;
const HIGH_WATER = 4 * 1024 * 1024;
const MAX_RESUMES = 5;

const ICE: RTCConfiguration = {
  iceServers: [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }],
};

export type SignalData =
  | { t: 'offer'; id: string; space: string; files: FileInfo[]; lanes: string[] }
  | { t: 'ringing'; id: string }
  | { t: 'accept'; id: string; round: number; lanes: string[] }
  | { t: 'resume'; id: string; round: number; lanes: string[] }
  | { t: 'ice'; id: string; round: number; from: 's' | 'r'; lane: number; c: RTCIceCandidateInit[] }
  | { t: 'decline' | 'cancel'; id: string };

/** Where received bytes go. Each platform provides its own. */
export interface Sink {
  write(file: number, offset: number, data: Uint8Array<ArrayBuffer>): Promise<void>;
  finish(): Promise<SavedFile[]>;
  abort(): Promise<void>;
}

export interface Progress {
  moved: number;
  total: number;
  speed: number;
  route?: Route;
}

interface Segment { file: number; offset: number; size: number }

/** Both sides derive the same segment list from the same file list. */
export function planSegments(files: { size: number }[]): Segment[] {
  const out: Segment[] = [];
  files.forEach((f, file) => {
    for (let offset = 0; offset < f.size; offset += SEGMENT) {
      out.push({ file, offset, size: Math.min(SEGMENT, f.size - offset) });
    }
  });
  return out;
}

/** Smoothed speed, so the number on screen does not jump around. */
export class Meter {
  private marks: [number, number][] = [];
  rate(moved: number, now = Date.now()): number {
    this.marks.push([now, moved]);
    while (this.marks.length > 2 && now - this.marks[0]![0] > 3000) this.marks.shift();
    const [t0, m0] = this.marks[0]!;
    return now > t0 ? Math.max(0, ((moved - m0) / (now - t0)) * 1000) : 0;
  }
}

class Lane {
  readonly pc = new RTCPeerConnection(ICE);
  dc!: RTCDataChannel;
  dead = false;
  /** Segment number -> bytes received, or segments sent and not yet acked. */
  got = new Map<number, number>();
  unacked = new Set<number>();
  private late: RTCIceCandidateInit[] = [];
  private sentDescription = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(readonly index: number, sendIce: (c: RTCIceCandidateInit[]) => void, onDead: (lane: Lane) => void) {
    // Candidates found after the description was sent follow in small batches.
    this.pc.onicecandidate = ({ candidate }) => {
      if (!candidate || !this.sentDescription) return;
      this.late.push(candidate.toJSON());
      clearTimeout(this.timer);
      this.timer = setTimeout(() => { sendIce(this.late); this.late = []; }, 150);
    };
    let grace: ReturnType<typeof setTimeout> | undefined;
    this.pc.onconnectionstatechange = () => {
      clearTimeout(grace);
      const s = this.pc.connectionState;
      if (s === 'failed' || s === 'closed') this.kill(onDead);
      else if (s === 'disconnected') grace = setTimeout(() => this.kill(onDead), 5000);
    };
  }

  attach(dc: RTCDataChannel) {
    this.dc = dc;
    dc.binaryType = 'arraybuffer';
    dc.bufferedAmountLowThreshold = HIGH_WATER / 2;
  }

  kill(onDead?: (lane: Lane) => void) {
    if (this.dead) return;
    this.dead = true;
    clearTimeout(this.timer);
    this.pc.onconnectionstatechange = null;
    this.pc.close();
    onDead?.(this);
  }

  /** Local description including the candidates found in the first moments. */
  async describe(): Promise<string> {
    await new Promise<void>((done) => {
      if (this.pc.iceGatheringState === 'complete') return done();
      const t = setTimeout(done, 700);
      this.pc.addEventListener('icegatheringstatechange', () => {
        if (this.pc.iceGatheringState === 'complete') { clearTimeout(t); done(); }
      });
    });
    this.sentDescription = true;
    return this.pc.localDescription!.sdp;
  }

  async drained() {
    if (this.dc.bufferedAmount <= HIGH_WATER) return;
    await new Promise<void>((go) => {
      const finish = () => { this.dc.removeEventListener('bufferedamountlow', finish); this.dc.removeEventListener('close', finish); go(); };
      this.dc.addEventListener('bufferedamountlow', finish);
      this.dc.addEventListener('close', finish);
    });
  }
}

/** Same Wi-Fi, or across the internet? Read from the connection in use. */
async function detectRoute(pc: RTCPeerConnection): Promise<Route | undefined> {
  const stats = await pc.getStats();
  let route: Route | undefined;
  stats.forEach((s: any) => {
    if (s.type === 'candidate-pair' && s.state === 'succeeded' && (s.nominated || s.selected)) {
      const kinds = [stats.get(s.localCandidateId) as any, stats.get(s.remoteCandidateId) as any].map((c) => c?.candidateType);
      route = kinds.includes('relay') ? 'relay' : kinds.includes('srflx') ? 'internet' : 'wifi';
    }
  });
  return route;
}

abstract class Transfer {
  protected lanes: Lane[] = [];
  protected round = 0;
  protected over = false;
  protected readonly segments: Segment[];
  protected readonly total: number;
  protected moved = 0;
  protected route?: Route;
  private meter = new Meter();
  private pendingIce: Extract<SignalData, { t: 'ice' }>[] = [];
  private lastReport = 0;

  constructor(
    readonly id: string,
    readonly files: FileInfo[],
    protected signal: (d: SignalData) => Promise<void>,
    protected onProgress: (p: Progress) => void,
    private side: 's' | 'r',
  ) {
    this.segments = planSegments(files);
    this.total = files.reduce((n, f) => n + f.size, 0);
  }

  protected makeLane(index: number, onDead: (l: Lane) => void) {
    const round = this.round;
    return new Lane(index, (c) => void this.signal({ t: 'ice', id: this.id, round, from: this.side, lane: index, c }).catch(() => {}), onDead);
  }

  protected report(force = false) {
    const now = Date.now();
    if (!force && now - this.lastReport < 120) return;
    this.lastReport = now;
    this.onProgress({ moved: this.moved, total: this.total, speed: this.meter.rate(this.moved, now), route: this.route });
  }

  protected async noteRoute(lane: Lane) {
    this.route ??= await detectRoute(lane.pc).catch(() => undefined);
    this.report(true);
  }

  /** Candidates can overtake the description they belong to; hold them back. */
  protected addIce(m: Extract<SignalData, { t: 'ice' }>) {
    const lane = m.round === this.round ? this.lanes[m.lane] : undefined;
    if (lane?.pc.remoteDescription) m.c.forEach((c) => lane.pc.addIceCandidate(c).catch(() => {}));
    else if (m.round >= this.round) this.pendingIce.push(m);
  }
  protected flushIce() {
    const held = this.pendingIce;
    this.pendingIce = [];
    held.forEach((m) => this.addIce(m));
  }

  protected closeLanes() { this.lanes.forEach((l) => l.kill()); this.lanes = []; }
  abstract handle(m: SignalData): void;
}

export class Outgoing extends Transfer {
  private queue: number[];
  private acked = new Set<number>();
  private resolve!: () => void;
  private reject!: (e: HopError) => void;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private answered = false;
  private everConnected = false;
  private finSent = false;
  readonly finished = new Promise<void>((ok, no) => { this.resolve = ok; this.reject = no; });

  constructor(
    id: string, private sources: File[], private space: string,
    signal: (d: SignalData) => Promise<void>, onProgress: (p: Progress) => void,
    private onPhase: (phase: 'asking' | 'connecting' | 'moving') => void,
  ) {
    super(id, sources.map((f) => ({ name: f.name, type: f.type, size: f.size })), signal, onProgress, 's');
    this.queue = this.segments.map((_, i) => i);
  }

  async start() {
    try {
      const lanes = await this.openLanes();
      await this.signal({ t: 'offer', id: this.id, space: this.space, files: this.files, lanes });
      // An open app replies at once. Silence means it is closed or asleep.
      this.arm(9000, 'no_answer');
    } catch (e) {
      this.fail(e instanceof HopError ? e.code : 'lost');
    }
  }

  private arm(ms: number, code: string) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.fail(code), ms);
  }

  private async openLanes(): Promise<string[]> {
    const count = Math.max(1, Math.min(LANES, this.segments.length));
    this.lanes = Array.from({ length: count }, (_, i) => this.makeLane(i, (l) => this.laneDied(l)));
    return Promise.all(this.lanes.map(async (lane) => {
      lane.attach(lane.pc.createDataChannel('zap', { ordered: true }));
      lane.dc.onopen = () => {
        clearTimeout(this.timer);
        this.everConnected = true;
        this.onPhase('moving');
        void this.noteRoute(lane);
        void this.pump(lane);
      };
      lane.dc.onmessage = (e) => this.control(lane, e.data);
      await lane.pc.setLocalDescription(await lane.pc.createOffer());
      return lane.describe();
    }));
  }

  handle(m: SignalData) {
    if (this.over) return;
    if (m.t === 'ringing') { this.onPhase('asking'); this.arm(120_000, 'no_answer'); }
    else if (m.t === 'decline') this.fail('declined');
    else if (m.t === 'cancel') this.fail('canceled');
    else if (m.t === 'ice') this.addIce(m);
    else if (m.t === 'accept' && m.round === this.round) {
      if (!this.answered) this.onPhase('connecting');
      this.answered = true;
      this.arm(13_000, 'no_route');
      void Promise.all(m.lanes.map((sdp, i) => this.lanes[i]?.pc.setRemoteDescription({ type: 'answer', sdp })))
        .then(() => this.flushIce(), () => {});
    }
  }

  private async pump(lane: Lane) {
    const chunk = Math.min(lane.pc.sctp?.maxMessageSize || 65536, 262144) - HEADER;
    while (!lane.dead && !this.over) {
      const n = this.queue.shift();
      if (n === undefined) break;
      lane.unacked.add(n);
      const seg = this.segments[n]!;
      try {
        const data = new Uint8Array(await this.sources[seg.file]!.slice(seg.offset, seg.offset + seg.size).arrayBuffer());
        for (let at = 0; at < data.length; at += chunk) {
          await lane.drained();
          if (lane.dead) return;
          const part = data.subarray(at, at + chunk);
          const frame = new Uint8Array(HEADER + part.length);
          const head = new DataView(frame.buffer);
          head.setUint32(0, n);
          head.setUint32(4, at);
          frame.set(part, HEADER);
          lane.dc.send(frame);
        }
      } catch {
        return lane.kill((l) => this.laneDied(l));
      }
    }
    this.maybeFinish();
  }

  private control(lane: Lane, raw: string) {
    const m = JSON.parse(raw);
    if (m.ack !== undefined) {
      lane.unacked.delete(m.ack);
      if (!this.acked.has(m.ack)) {
        this.acked.add(m.ack);
        this.moved += this.segments[m.ack]!.size;
        this.report();
      }
      this.maybeFinish();
    } else if (m.saved) {
      this.report(true);
      this.end();
      this.resolve();
    } else if (m.error) this.fail(m.error);
  }

  private maybeFinish() {
    if (this.finSent || this.acked.size < this.segments.length) return;
    const lane = this.lanes.find((l) => !l.dead && l.dc.readyState === 'open');
    if (!lane) return;
    this.finSent = true;
    lane.dc.send('{"fin":true}');
  }

  private laneDied(lane: Lane) {
    if (this.over) return;
    this.queue.unshift(...lane.unacked);
    lane.unacked.clear();
    const alive = this.lanes.filter((l) => !l.dead);
    if (alive.length) return alive.forEach((l) => l.dc.readyState === 'open' && void this.pump(l));
    if (this.everConnected) void this.resume();
    else this.fail('no_route');
  }

  private async resume() {
    if (this.round >= MAX_RESUMES) return this.fail('lost');
    this.round++;
    this.finSent = false;
    this.onPhase('connecting');
    try {
      const lanes = await this.openLanes();
      await this.signal({ t: 'resume', id: this.id, round: this.round, lanes });
      this.arm(20_000, 'lost');
    } catch {
      // Probably no network at all for a moment. Try again shortly.
      this.closeLanes();
      setTimeout(() => !this.over && void this.resume(), 2500);
    }
  }

  private end() { this.over = true; clearTimeout(this.timer); setTimeout(() => this.closeLanes(), 300); }
  private fail(code: string) {
    if (this.over) return;
    this.end();
    this.reject(new HopError(code));
  }
  cancel() {
    void this.signal({ t: 'cancel', id: this.id }).catch(() => {});
    this.fail('canceled');
  }
}

export class Incoming extends Transfer {
  private sink: Sink | null = null;
  private have = new Set<number>();
  private resolve!: (files: SavedFile[]) => void;
  private reject!: (e: HopError) => void;
  private stall: ReturnType<typeof setTimeout> | undefined;
  readonly finished = new Promise<SavedFile[]>((ok, no) => { this.resolve = ok; this.reject = no; });

  constructor(
    offer: Extract<SignalData, { t: 'offer' }>, private openSink: (files: FileInfo[]) => Promise<Sink>,
    signal: (d: SignalData) => Promise<void>, onProgress: (p: Progress) => void,
  ) {
    super(offer.id, offer.files, signal, onProgress, 'r');
    this.firstOffer = offer.lanes;
  }
  private firstOffer: string[];

  ring() { return this.signal({ t: 'ringing', id: this.id }); }

  async accept() {
    try {
      this.sink = await this.openSink(this.files);
      await this.answer(this.firstOffer);
    } catch (e) {
      this.fail(e instanceof HopError ? e.code : 'storage', true);
    }
  }

  private async answer(offers: string[]) {
    this.closeLanes();
    this.watch();
    this.lanes = offers.map((_, i) => this.makeLane(i, () => {}));
    const lanes = await Promise.all(offers.map(async (sdp, i) => {
      const lane = this.lanes[i]!;
      lane.pc.ondatachannel = ({ channel }) => {
        lane.attach(channel);
        channel.onmessage = (e) => this.receive(lane, e.data);
        void this.noteRoute(lane);
      };
      await lane.pc.setRemoteDescription({ type: 'offer', sdp });
      await lane.pc.setLocalDescription(await lane.pc.createAnswer());
      return lane.describe();
    }));
    this.flushIce();
    await this.signal({ t: 'accept', id: this.id, round: this.round, lanes });
  }

  /** Gives up only after a long silence, which leaves room for resumes. */
  private watch() {
    clearTimeout(this.stall);
    this.stall = setTimeout(() => this.fail('lost'), 60_000);
  }

  handle(m: SignalData) {
    if (this.over) return;
    if (m.t === 'ice') this.addIce(m);
    else if (m.t === 'cancel') this.fail('canceled');
    else if (m.t === 'resume' && this.sink) {
      this.round = m.round;
      void this.answer(m.lanes).catch(() => {});
    }
  }

  private receive(lane: Lane, data: ArrayBuffer | string) {
    if (this.over) return;
    this.watch();
    if (typeof data === 'string') {
      if (JSON.parse(data).fin) void this.complete(lane);
      return;
    }
    const head = new DataView(data);
    const n = head.getUint32(0);
    const at = head.getUint32(4);
    const seg = this.segments[n];
    const part = new Uint8Array(data, HEADER);
    if (!seg || at + part.length > seg.size) return this.fail('lost');
    const got = (lane.got.get(n) ?? 0) + part.length;
    lane.got.set(n, got);
    if (!this.have.has(n)) this.moved += part.length;
    const written = this.sink!.write(seg.file, seg.offset + at, part);
    written.then(() => {
      if (got < seg.size) return;
      lane.got.delete(n);
      if (this.have.has(n)) { /* resent after a drop; already counted */ }
      this.have.add(n);
      if (!lane.dead && lane.dc.readyState === 'open') lane.dc.send(JSON.stringify({ ack: n }));
      this.moved = this.segments.reduce((sum, s, i) => (this.have.has(i) ? sum + s.size : sum), 0);
      this.report();
    }, () => this.fail('storage', true));
    this.report();
  }

  private async complete(lane: Lane) {
    if (this.have.size < this.segments.length || this.over) return;
    try {
      const files = await this.sink!.finish();
      this.over = true;
      clearTimeout(this.stall);
      this.moved = this.total;
      this.report(true);
      if (lane.dc.readyState === 'open') lane.dc.send('{"saved":true}');
      setTimeout(() => this.closeLanes(), 1500);
      this.resolve(files);
    } catch {
      this.fail('storage', true);
    }
  }

  decline() { void this.signal({ t: 'decline', id: this.id }).catch(() => {}); this.fail('declined'); }
  cancel() { void this.signal({ t: 'cancel', id: this.id }).catch(() => {}); this.fail('canceled'); }

  private fail(code: string, tell = false) {
    if (this.over) return;
    this.over = true;
    clearTimeout(this.stall);
    if (tell) void this.signal({ t: 'cancel', id: this.id }).catch(() => {});
    this.closeLanes();
    void this.sink?.abort().catch(() => {});
    this.reject(new HopError(code));
  }
}
