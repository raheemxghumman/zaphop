/**
 * The one object every ZapHop interface talks to.
 *
 * It owns the device identity, keeps the screen state, and decides how each
 * thing travels. Interfaces read `snapshot` and call methods; they never touch
 * the server or WebRTC themselves.
 */
import { HopApi, get, type ApiOptions } from './api';
import { exportPublic, newDeviceKeys, openFile, openInfo, sealFile } from './crypto';
import { HopError, toHopError } from './errors';
import { Inbox } from './realtime';
import { Incoming, Outgoing, type SignalData, type Sink } from './transfer';
import {
  DEFAULT_PREFS, type AppKind, type DeviceKind, type Entry, type FileInfo, type InboxItem, type Member,
  type Prefs, type RelayMeta, type ServerState, type Space,
} from './types';

export const RELAY_MAX = 50 * 1024 * 1024 - 1024;
const HISTORY_MAX = 200;
/** Text that could not be sent for a day is no longer sent by itself. */
const WAIT_MAX = 24 * 3600_000;

/** What each platform must provide. */
export interface Platform {
  app: AppKind;
  kind: DeviceKind;
  /** Persistent storage that can hold CryptoKey objects. */
  store: { get<T>(key: string): Promise<T | undefined>; set(key: string, value: unknown): Promise<void>; clear(): Promise<void> };
  /** Resolves false when the system refuses, for example without a tap on iPhone. */
  writeClipboard(text: string): Promise<boolean>;
  openSink(id: string, files: FileInfo[]): Promise<Sink>;
  /** Called for things worth interrupting for. */
  notify?(title: string, body: string): void;
  /** Keep the screen or process awake while a transfer runs. */
  keepAwake?(on: boolean): void;
  /** Phones freeze web pages in the background, so they report themselves away. */
  sleepsInBackground?: boolean;
}

interface Identity { token: string; deviceId: string; keys: CryptoKeyPair }

export interface Snapshot {
  phase: 'loading' | 'new' | 'ready';
  /** Live connection to the server. */
  live: boolean;
  server: ServerState | null;
  entries: Entry[];
  prefs: Prefs;
}

export type ClientEvent =
  | { type: 'joined'; name: string }
  | { type: 'text'; entry: Entry; copied: boolean }
  | { type: 'file'; entry: Entry }
  | { type: 'removed' }
  | { type: 'problem'; error: HopError };

export class HopClient {
  readonly api: HopApi;
  private me: Identity | null = null;
  private snap: Snapshot = { phase: 'loading', live: false, server: null, entries: [], prefs: DEFAULT_PREFS };
  private listeners = new Set<() => void>();
  private eventListeners = new Set<(e: ClientEvent) => void>();
  private inbox: Inbox | null = null;
  private heart: ReturnType<typeof setInterval> | undefined;
  private outgoing = new Map<string, Outgoing>();
  private incoming = new Map<string, Incoming>();
  private relayItems = new Map<string, InboxItem>();
  private retries = new Map<string, () => void>();
  private pulling = false;
  private pullAgain = false;
  private flushing = false;
  private saveTimer: ReturnType<typeof setTimeout> | undefined;
  private peersTimer: ReturnType<typeof setTimeout> | undefined;
  /** The last text ZapHop itself put in the clipboard, so it is not echoed. */
  lastClipboard = '';

  constructor(options: ApiOptions, readonly platform: Platform) {
    this.api = new HopApi(options);
  }

  // Reading state -----------------------------------------------------------

  get snapshot() { return this.snap; }
  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  on(fn: (e: ClientEvent) => void) { this.eventListeners.add(fn); return () => { this.eventListeners.delete(fn); }; }
  private emit(e: ClientEvent) { this.eventListeners.forEach((fn) => fn(e)); }
  private set(part: Partial<Snapshot>) { this.snap = { ...this.snap, ...part }; this.listeners.forEach((fn) => fn()); }

  get home(): Space | undefined { return this.snap.server?.spaces.find((s) => s.kind === 'personal'); }
  space(id: string) { return this.snap.server?.spaces.find((s) => s.id === id); }
  get deviceId() { return this.me?.deviceId ?? ''; }

  // Starting up -------------------------------------------------------------

  async init() {
    const { store } = this.platform;
    const [me, prefs, entries] = await Promise.all([
      store.get<Identity>('identity'), store.get<Prefs>('prefs'), store.get<Entry[]>('entries')]);
    this.me = me ?? null;
    this.api.token = me?.token ?? null;
    this.set({
      prefs: { ...DEFAULT_PREFS, ...prefs },
      // Anything that was mid-flight when the app closed did not survive.
      entries: (entries ?? []).map((e) => (['done', 'failed', 'canceled', 'waiting'].includes(e.status) ? e : { ...e, status: 'failed', error: 'lost' })),
    });
    if (!me) return this.set({ phase: 'new' });
    const cached = await store.get<ServerState>('server');
    if (cached) this.set({ phase: 'ready', server: cached });
    await this.start();
  }

  /** First run: gives this device an identity and its own ecosystem. */
  async create(name: string) {
    const keys = await newDeviceKeys();
    const { token, deviceId } = await this.api.register(
      name.trim() || 'My device', this.platform.kind, this.platform.app, await exportPublic(keys.publicKey));
    this.me = { token, deviceId, keys };
    this.api.token = token;
    await this.platform.store.set('identity', this.me);
    await this.start();
  }

  private async start() {
    try {
      await this.refresh();
    } catch (e) {
      if ((e as HopError).code === 'bad_token') return this.wipe(true);
      // Offline start: show the cached screen and keep trying.
      setTimeout(() => this.me && !this.inbox && void this.start(), 4000);
      return;
    }
    this.connect();
    void this.pull();
    void this.flush();
  }

  private connect() {
    this.inbox?.close();
    const { url, key } = this.api.options;
    this.inbox = new Inbox(url, key, this.snap.server!.device.inbox, (e, p) => this.onEvent(e, p), (live) => {
      this.set({ live });
      if (!live) return;
      void this.pull();
      void this.flush();
      // Realtime can drop events while waking up, so look again shortly after.
      setTimeout(() => void this.beat(), 4000);
    });
    clearInterval(this.heart);
    this.heart = setInterval(() => void this.beat(), 45_000);
  }

  private async beat() {
    if (!this.me) return;
    try {
      if ((await this.api.touch()) > 0) void this.pull();
      void this.flush();
    } catch (e) {
      if ((e as HopError).code === 'bad_token') await this.wipe(true);
    }
  }

  /** Call when the app returns to the foreground. */
  wake() {
    if (!this.me || !this.inbox) return;
    if (!this.snap.live || this.platform.sleepsInBackground) this.inbox.reconnect();
    void this.beat();
    void this.refresh().catch(() => {});
    void this.pull();
  }

  /** Call when a phone hides the app, so senders use notifications instead. */
  sleep() {
    if (!this.me || !this.platform.sleepsInBackground || this.transferring) return;
    const { url, key } = this.api.options;
    void fetch(`${url}/rest/v1/rpc/zh_away`, {
      method: 'POST', keepalive: true,
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ p_token: this.api.token }),
    }).catch(() => {});
  }

  /** Hands the connection to another window of the same app. */
  pause() {
    this.inbox?.close();
    this.inbox = null;
    clearInterval(this.heart);
    this.set({ live: false });
  }
  resume() { if (this.me && !this.inbox) void this.start(); }

  async refresh() {
    const server = await this.api.state();
    const firstAccount = server.account && !this.snap.server?.account;
    this.set({ server, phase: 'ready' });
    if (firstAccount) this.set({ prefs: { ...this.snap.prefs, ...server.account!.prefs } });
    void this.platform.store.set('server', server);
  }

  /** Forgets everything on this device. */
  async wipe(removed = false) {
    this.inbox?.close();
    this.inbox = null;
    clearInterval(this.heart);
    clearTimeout(this.saveTimer);
    this.me = null;
    this.api.token = null;
    await this.platform.store.clear();
    this.set({ phase: 'new', server: null, entries: [], live: false });
    if (removed) this.emit({ type: 'removed' });
  }

  private onEvent(event: string, p: any) {
    if (event === 'item') void this.pull();
    else if (event === 'signal') this.onSignal(p.from, p.data);
    else if (event === 'revoked') void this.wipe(true);
    else {
      if (event === 'joined') this.emit({ type: 'joined', name: p.name });
      clearTimeout(this.peersTimer);
      this.peersTimer = setTimeout(() => void this.refresh().catch(() => {}), 150);
    }
  }

  // Preferences -------------------------------------------------------------

  setPrefs(part: Partial<Prefs>) {
    const prefs = { ...this.snap.prefs, ...part };
    this.set({ prefs });
    void this.platform.store.set('prefs', prefs);
    if (prefs.keepHistory === false) void this.platform.store.set('entries', []);
    if (this.snap.server?.account) void this.api.rpc('save_profile', { p_prefs: prefs }, false).catch(() => {});
  }

  // Activity feed -----------------------------------------------------------

  private put(e: Entry) {
    const rest = this.snap.entries.filter((x) => x.id !== e.id);
    this.set({ entries: [e, ...rest].sort((a, b) => b.at - a.at).slice(0, HISTORY_MAX) });
    this.persist();
  }
  private patch(id: string, part: Partial<Entry>) {
    this.set({ entries: this.snap.entries.map((e) => (e.id === id ? { ...e, ...part } : e)) });
    this.persist();
  }
  private persist() {
    if (!this.snap.prefs.keepHistory) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => void this.platform.store.set('entries', this.snap.entries), 400);
  }
  removeEntry(id: string) { this.set({ entries: this.snap.entries.filter((e) => e.id !== id) }); this.persist(); }
  clearHistory() {
    this.set({ entries: this.snap.entries.filter((e) => !['done', 'failed', 'canceled'].includes(e.status)) });
    this.persist();
  }

  // Text --------------------------------------------------------------------

  private peerFor(space: Space, to?: string[]): Entry['peer'] {
    const others = space.members.filter((m) => !m.self && (!to || to.includes(m.id)));
    const one = others.length === 1 ? others[0] : undefined;
    if (one) return { id: one.id, name: one.name, kind: one.kind };
    return { id: null, name: to ? `${others.length} devices` : space.kind === 'personal' ? 'All my devices' : space.name, kind: 'browser' };
  }

  /** Without internet the text is kept, and `flush` sends it later. */
  async sendText(text: string, opts: { space?: string; to?: string[]; auto?: boolean } = {}): Promise<'sent' | 'waiting'> {
    if (!text.trim()) throw new HopError('empty');
    const space = opts.space ? this.space(opts.space) : this.home;
    if (!space) throw new HopError('offline');
    const id = crypto.randomUUID();
    const isLink = /^\s*https?:\/\/\S+\s*$/i.test(text);
    this.put({
      id, dir: 'out', kind: isLink ? 'link' : 'text', spaceId: space.id, peer: this.peerFor(space, opts.to),
      at: Date.now(), status: 'moving', text, auto: opts.auto,
    });
    try {
      await this.api.send(text, { ...opts, space: space.id });
      this.patch(id, { status: 'done' });
      return 'sent';
    } catch (e) {
      const err = toHopError(e);
      if (err.code === 'offline') {
        // Of the things copied while offline, only the latest is still wanted.
        if (opts.auto) this.set({ entries: this.snap.entries.filter((x) => !(x.status === 'waiting' && x.auto)) });
        this.patch(id, { status: 'waiting', to: opts.to });
        return 'waiting';
      }
      this.patch(id, { status: 'failed', error: err.code });
      this.retries.set(id, () => { this.removeEntry(id); void this.sendText(text, opts).catch(() => {}); });
      throw err;
    }
  }

  /** Sends text that was waiting for the internet, oldest first. */
  private async flush() {
    if (this.flushing) return;
    this.flushing = true;
    try {
      for (const e of this.snap.entries.filter((x) => x.status === 'waiting').reverse()) {
        if (Date.now() - e.at > WAIT_MAX) { this.patch(e.id, { status: 'failed', error: 'offline' }); continue; }
        if (!this.snap.entries.some((x) => x.id === e.id)) continue; // removed meanwhile
        try {
          this.patch(e.id, { status: 'moving' });
          await this.api.send(e.text!, { space: e.spaceId, to: e.to, auto: e.auto });
          this.patch(e.id, { status: 'done' });
        } catch (err) {
          const { code } = toHopError(err);
          if (code === 'offline') { this.patch(e.id, { status: 'waiting' }); return; }
          this.patch(e.id, { status: 'failed', error: code });
        }
      }
    } finally { this.flushing = false; }
  }

  /** Lists text that a background service already received and delivered. */
  adopt(items: InboxItem[]) {
    for (const it of items) {
      this.put({ id: it.id, dir: 'in', kind: it.kind, spaceId: it.spaceId, peer: it.from, at: Date.parse(it.createdAt), status: 'done', text: it.body ?? '', auto: it.auto });
    }
  }

  /** A file is on its way in or out. */
  get transferring() { return this.outgoing.size + this.incoming.size > 0; }

  /** Called by platforms that can watch the clipboard. */
  clipboardChanged(text: string) {
    const { prefs, phase } = this.snap;
    if (phase !== 'ready' || !prefs.autoSend || !text.trim() || text === this.lastClipboard) return;
    this.lastClipboard = text;
    if (new Blob([text]).size > 262_144 || (this.home?.members.length ?? 0) < 2) return;
    void this.sendText(text, { auto: true }).catch(() => {});
  }

  async copy(text: string) {
    this.lastClipboard = text;
    return this.platform.writeClipboard(text);
  }

  private async pull() {
    if (this.pulling) { this.pullAgain = true; return; }
    this.pulling = true;
    try {
      do {
        this.pullAgain = false;
        const items = await this.api.pull();
        const settled: string[] = [];
        for (const it of items) {
          const seen = this.snap.entries.some((e) => e.id === it.id);
          if (it.kind === 'file') {
            if (!seen) void this.receiveRelay(it);
          } else {
            if (!seen) await this.receiveText(it);
            settled.push(it.id);
          }
        }
        if (settled.length) await this.api.ack(settled);
      } while (this.pullAgain);
    } catch (e) {
      if ((e as HopError).code === 'bad_token') await this.wipe(true);
    } finally {
      this.pulling = false;
    }
  }

  private async receiveText(it: InboxItem) {
    const entry: Entry = {
      id: it.id, dir: 'in', kind: it.kind, spaceId: it.spaceId, peer: it.from,
      at: Date.parse(it.createdAt), status: 'done', text: it.body ?? '', auto: it.auto,
    };
    this.put(entry);
    // Only my own devices may write to my clipboard.
    const mine = this.space(it.spaceId)?.kind === 'personal';
    const copied = mine && this.snap.prefs.autoCopy ? await this.copy(entry.text!).catch(() => false) : false;
    this.emit({ type: 'text', entry, copied });
    if (!it.auto) this.platform.notify?.(`From ${it.from.name}`, copied ? 'Copied. Ready to paste.' : 'Tap to copy the text.');
  }

  // Files -------------------------------------------------------------------

  async sendFiles(files: File[], opts: { space?: string; to?: string[] } = {}) {
    const space = opts.space ? this.space(opts.space) : this.home;
    if (!files.length) throw new HopError('empty');
    if (!space) throw new HopError('offline');
    const targets = space.members.filter((m) => !m.self && (!opts.to || opts.to.includes(m.id)));
    if (!targets.length) throw new HopError('no_recipient');
    await Promise.all(targets.map((t) => this.sendTo(t, space, files)));
  }

  private async sendTo(target: Member, space: Space, files: File[]) {
    const id = crypto.randomUUID();
    const total = files.reduce((n, f) => n + f.size, 0);
    this.put({
      id, dir: 'out', kind: 'file', spaceId: space.id, peer: { id: target.id, name: target.name, kind: target.kind },
      at: Date.now(), status: 'connecting', size: total, moved: 0,
      files: files.map((f) => ({ name: f.name, type: f.type, size: f.size })),
    });
    this.retries.set(id, () => { this.removeEntry(id); void this.sendTo(target, space, files); });
    this.awake();
    try {
      const canDirect = target.online && target.app !== 'extension' && typeof RTCPeerConnection !== 'undefined';
      if (canDirect) {
        try {
          await this.sendDirect(id, target, space, files);
          void this.api.rpc('report', { p_bytes: total }).catch(() => {});
          return this.patch(id, { status: 'done', moved: total });
        } catch (e) {
          // Only fall back when the two devices could not reach each other.
          if (!['no_answer', 'no_route', 'lost'].includes((e as HopError).code)) throw e;
          if (files.some((f) => f.size > RELAY_MAX)) throw new HopError('needs_direct');
        }
      } else if (files.some((f) => f.size > RELAY_MAX)) throw new HopError('needs_direct');
      await this.sendRelay(id, target, space, files);
      this.patch(id, { status: 'done', moved: total, route: 'relay' });
    } catch (e) {
      const code = e instanceof HopError ? e.code : toHopError(e).code;
      this.patch(id, { status: code === 'canceled' ? 'canceled' : 'failed', error: code });
    } finally {
      this.outgoing.delete(id);
      this.awake();
    }
  }

  private async sendDirect(id: string, target: Member, space: Space, files: File[]) {
    const t = new Outgoing(id, files, space.id, (d) => this.api.signal(target.id, d),
      (p) => this.patch(id, { moved: p.moved, speed: p.speed, route: p.route }),
      (phase) => this.patch(id, { status: phase }));
    this.outgoing.set(id, t);
    void t.start();
    await t.finished;
  }

  private async sendRelay(id: string, target: Member, space: Space, files: File[]) {
    this.patch(id, { status: 'moving', route: 'relay', moved: 0, speed: 0 });
    let before = 0;
    for (const file of files) {
      const current = () => this.snap.entries.find((e) => e.id === id);
      if (current()?.status === 'canceled') throw new HopError('canceled');
      // Apple's Shortcuts cannot decrypt, so a phone reachable only through its
      // Shortcut gets the file over HTTPS without the extra sealing.
      const seal = target.pubkey && !(target.shortcut && !target.online);
      const { blob, meta } = seal
        ? await sealFile(file, [{ id: target.id, pubkey: target.pubkey! }])
        : { blob: file as Blob, meta: { sealed: false, name: file.name, type: file.type } satisfies RelayMeta };
      await this.api.relayUpload(blob, meta, space.id, [target.id], (sent) => this.patch(id, { moved: before + Math.min(sent, file.size) }));
      before += file.size;
    }
  }

  private async receiveRelay(it: InboxItem) {
    let info: FileInfo;
    try {
      info = await openInfo(it.meta, it.size, this.deviceId, this.me!.keys.privateKey);
    } catch {
      return void this.api.ack([it.id]); // sealed for keys this device no longer has
    }
    const mine = this.space(it.spaceId)?.kind === 'personal';
    const entry: Entry = {
      id: it.id, dir: 'in', kind: 'file', spaceId: it.spaceId, peer: it.from, at: Date.parse(it.createdAt),
      status: 'asking', files: [info], size: info.size, moved: 0, route: 'relay',
    };
    this.relayItems.set(it.id, it);
    this.put(entry);
    if (mine && this.snap.prefs.autoAccept) return this.fetchRelay(it.id);
    this.emit({ type: 'file', entry });
    this.platform.notify?.(`${it.from.name} wants to send a file`, info.name);
  }

  private async fetchRelay(id: string) {
    const it = this.relayItems.get(id);
    const entry = this.snap.entries.find((e) => e.id === id);
    if (!it || !entry) return;
    this.patch(id, { status: 'moving' });
    try {
      const { url } = await this.api.relayUrl(id);
      const raw = await get(url, (got) => this.patch(id, { moved: Math.min(got, entry.size!) }));
      const data = new Uint8Array(await openFile(raw, it.meta, this.deviceId, this.me!.keys.privateKey));
      const sink = await this.platform.openSink(id, entry.files!);
      await sink.write(0, 0, data);
      const files = await sink.finish();
      this.patch(id, { status: 'done', moved: entry.size, files });
      this.relayItems.delete(id);
      await this.api.ack([id]);
      this.announceFile(id);
    } catch (e) {
      this.patch(id, { status: 'failed', error: toHopError(e).code });
      this.retries.set(id, () => void this.fetchRelay(id));
    }
  }

  private announceFile(id: string) {
    const entry = this.snap.entries.find((e) => e.id === id);
    if (!entry) return;
    this.emit({ type: 'file', entry });
    const n = entry.files?.length ?? 0;
    this.platform.notify?.(`From ${entry.peer.name}`, n === 1 ? entry.files![0]!.name : `${n} files arrived`);
  }

  private onSignal(from: string, m: SignalData) {
    if (m.t !== 'offer') {
      this.outgoing.get(m.id)?.handle(m);
      this.incoming.get(m.id)?.handle(m);
      return;
    }
    if (this.incoming.has(m.id)) return;
    const space = this.space(m.space);
    const sender = space?.members.find((x) => x.id === from);
    if (!space || !sender) return;
    const files = m.files.slice(0, 5000).map((f) => ({ name: String(f.name).slice(0, 255), type: String(f.type), size: Math.max(0, Number(f.size) || 0) }));
    const t = new Incoming({ ...m, files }, (list) => this.platform.openSink(m.id, list), (d) => this.api.signal(from, d),
      (p) => this.patch(m.id, { status: 'moving', moved: p.moved, speed: p.speed, route: p.route }));
    this.incoming.set(m.id, t);
    const entry: Entry = {
      id: m.id, dir: 'in', kind: 'file', spaceId: space.id, peer: { id: sender.id, name: sender.name, kind: sender.kind },
      at: Date.now(), status: 'asking', files, size: files.reduce((n, f) => n + f.size, 0), moved: 0,
    };
    this.put(entry);
    this.awake();
    t.finished.then((saved) => {
      this.patch(m.id, { status: 'done', files: saved, moved: entry.size });
      this.announceFile(m.id);
    }, (e: HopError) => this.patch(m.id, { status: ['canceled', 'declined'].includes(e.code) ? 'canceled' : 'failed', error: e.code }))
      .finally(() => { this.incoming.delete(m.id); this.awake(); });

    if (space.kind === 'personal' && this.snap.prefs.autoAccept) return this.accept(m.id);
    void t.ring().catch(() => {});
    this.emit({ type: 'file', entry });
    this.platform.notify?.(`${sender.person ?? sender.name} wants to send ${files.length === 1 ? 'a file' : `${files.length} files`}`, files[0]?.name ?? '');
  }

  private awake() { this.platform.keepAwake?.(this.transferring); }

  accept(id: string) {
    const t = this.incoming.get(id);
    if (!t) return void this.fetchRelay(id);
    this.patch(id, { status: 'connecting' });
    void t.accept();
  }
  decline(id: string) {
    this.incoming.get(id)?.decline();
    if (this.relayItems.delete(id)) void this.api.ack([id]);
    this.patch(id, { status: 'canceled' });
  }
  cancel(id: string) {
    this.outgoing.get(id)?.cancel();
    this.incoming.get(id)?.cancel();
    this.patch(id, { status: 'canceled' });
  }
  canRetry(id: string) { return this.retries.has(id); }
  retry(id: string) { const go = this.retries.get(id); this.retries.delete(id); go?.(); }
}
