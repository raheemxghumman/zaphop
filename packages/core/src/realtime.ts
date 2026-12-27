/**
 * Listens on this device's secret inbox topic.
 *
 * This is a small client for Supabase Realtime's websocket protocol. Writing
 * it out keeps the extension light and mirrors the Kotlin version used by the
 * Android background service.
 */
export class Inbox {
  private ws: WebSocket | null = null;
  private beat: ReturnType<typeof setInterval> | undefined;
  private retry: ReturnType<typeof setTimeout> | undefined;
  private attempts = 0;
  private ref = 0;
  private closed = false;
  private lastSeen = 0;

  constructor(
    private url: string,
    private key: string,
    private topic: string,
    private onEvent: (event: string, payload: any) => void,
    private onStatus: (live: boolean) => void,
  ) {
    this.connect();
  }

  private connect() {
    if (this.closed) return;
    clearTimeout(this.retry);
    const ws = new WebSocket(`${this.url.replace(/^http/, 'ws')}/realtime/v1/websocket?apikey=${this.key}&vsn=1.0.0`);
    this.ws = ws;
    const channel = `realtime:${this.topic}`;
    const push = (topic: string, event: string, payload: unknown) =>
      ws.readyState === 1 && ws.send(JSON.stringify({ topic, event, payload, ref: String(++this.ref), join_ref: '1' }));

    ws.onopen = () => {
      this.lastSeen = Date.now();
      push(channel, 'phx_join', { config: { broadcast: { ack: false, self: false }, presence: { key: '' }, private: false } });
      clearInterval(this.beat);
      this.beat = setInterval(() => {
        // A phone can come back from sleep holding a socket that is quietly dead.
        if (Date.now() - this.lastSeen > 50_000) return this.reconnect();
        push('phoenix', 'heartbeat', {});
      }, 20_000);
    };
    ws.onmessage = (m) => {
      this.lastSeen = Date.now();
      const msg = JSON.parse(m.data);
      if (msg.topic !== channel) return;
      if (msg.event === 'phx_reply' && msg.payload?.status === 'ok') { this.attempts = 0; this.onStatus(true); }
      else if (msg.event === 'phx_reply' && msg.payload?.status === 'error') ws.close();
      else if (msg.event === 'broadcast') this.onEvent(msg.payload.event, msg.payload.payload ?? {});
      else if (msg.event === 'phx_error' || msg.event === 'phx_close') ws.close();
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      clearInterval(this.beat);
      this.onStatus(false);
      if (!this.closed) this.retry = setTimeout(() => this.connect(), Math.min(15_000, 500 * 2 ** this.attempts++) + Math.random() * 400);
    };
  }

  /** Drops the current socket and starts again right away. */
  reconnect() {
    const old = this.ws;
    this.ws = null;
    clearInterval(this.beat);
    old?.close();
    this.attempts = 0;
    this.connect();
  }

  close() {
    this.closed = true;
    clearTimeout(this.retry);
    clearInterval(this.beat);
    this.ws?.close();
  }
}
