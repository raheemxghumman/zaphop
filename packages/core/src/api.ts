import { HopError, toHopError } from './errors';
import type { AppKind, DeviceKind, InboxItem, RelayMeta, ServerState } from './types';

export interface ApiOptions {
  url: string;
  key: string;
}

/** Thin, typed wrapper over the zh_* functions and the hop edge function. */
export class HopApi {
  token: string | null = null;
  /** Returns the signed-in account's JWT, when there is one. */
  getJwt: () => Promise<string | null> = async () => null;

  constructor(readonly options: ApiOptions) {}

  async rpc<T>(name: string, args: Record<string, unknown> = {}, withToken = true): Promise<T> {
    const jwt = await this.getJwt();
    try {
      const res = await fetch(`${this.options.url}/rest/v1/rpc/zh_${name}`, {
        method: 'POST',
        headers: {
          apikey: this.options.key,
          Authorization: `Bearer ${jwt ?? this.options.key}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify(withToken ? { p_token: this.token, ...args } : args),
      });
      const text = await res.text();
      const body = text ? JSON.parse(text) : null;
      if (!res.ok) throw new HopError(toHopError(body?.message ?? 'server').code);
      return body as T;
    } catch (e) {
      throw toHopError(e);
    }
  }

  async hop<T>(route: string, body: Record<string, unknown>): Promise<T> {
    try {
      const res = await fetch(`${this.options.url}/functions/v1/hop${route}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token: this.token, ...body }),
      });
      const out = await res.json();
      if (out.error) throw new HopError(toHopError(out.error).code);
      return out as T;
    } catch (e) {
      throw toHopError(e);
    }
  }

  register(name: string, kind: DeviceKind, app: AppKind, pubkey: JsonWebKey | null) {
    return this.rpc<{ token: string; deviceId: string }>(
      'register', { p_name: name, p_kind: kind, p_app: app, p_pubkey: pubkey }, false);
  }
  state() { return this.rpc<ServerState>('state'); }
  /** Heartbeat. Returns how many items are waiting. */
  touch() { return this.rpc<number>('touch'); }
  pull() { return this.rpc<InboxItem[]>('pull'); }
  ack(ids: string[]) { return this.rpc<void>('ack', { p_items: ids }); }

  async send(text: string, opts: { space?: string; to?: string[]; auto?: boolean } = {}) {
    const id = await this.rpc<string>('send', {
      p_body: text, p_space: opts.space ?? null, p_to: opts.to ?? null, p_auto: opts.auto ?? false,
    });
    void this.notify(id);
    return id;
  }

  signal(to: string, payload: unknown) { return this.rpc<void>('signal', { p_to: to, p_payload: payload }); }
  /** Wakes recipients whose app is closed. Never blocks or fails a send. */
  notify(item: string) { return this.hop('/notify', { item }).catch(() => {}); }

  invite(space?: string) {
    return this.rpc<{ code: string; expiresAt: string; kind: 'personal' | 'shared' }>('invite', { p_space: space ?? null });
  }
  async peekInvite(code: string) {
    const r = await this.rpc<{ space: string; kind: 'personal' | 'shared'; from: string; devices: number } | null>(
      'peek_invite', { p_code: cleanCode(code) }, false);
    if (!r) throw new HopError('bad_code');
    return r;
  }
  async join(code: string, person?: string) {
    const id = await this.rpc<string | null>('join', { p_code: cleanCode(code), p_person: person || null });
    if (!id) throw new HopError('bad_code');
    return id;
  }

  /** Uploads one relayed file and returns its item id. */
  async relayUpload(blob: Blob, meta: RelayMeta, space: string | undefined, to: string[], onProgress?: (sent: number) => void) {
    const { item, url } = await this.hop<{ item: string; url: string }>('/relay/begin', { size: blob.size, meta, space, to });
    await put(url, blob, onProgress);
    await this.rpc('relay_commit', { p_item: item });
    void this.notify(item);
    return item;
  }
  relayUrl(item: string) { return this.hop<{ url: string }>('/relay/get', { item }); }
}

export const cleanCode = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, '');

/** PUT with upload progress, which fetch still cannot report. */
export function put(url: string, blob: Blob, onProgress?: (sent: number) => void): Promise<void> {
  if (typeof XMLHttpRequest === 'undefined') {
    return fetch(url, { method: 'PUT', body: blob }).then((r) => { if (!r.ok) throw new HopError('storage'); });
  }
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('PUT', url);
    x.upload.onprogress = (e) => onProgress?.(e.loaded);
    x.onload = () => (x.status < 300 ? resolve() : reject(new HopError('storage')));
    x.onerror = () => reject(new HopError('offline'));
    x.send(blob);
  });
}

/** Download with progress. */
export async function get(url: string, onProgress?: (got: number) => void): Promise<Uint8Array<ArrayBuffer>> {
  const res = await fetch(url).catch(() => { throw new HopError('offline'); });
  if (!res.ok || !res.body) throw new HopError('not_found');
  const parts: Uint8Array[] = [];
  let got = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    got += value.length;
    onProgress?.(got);
  }
  const out = new Uint8Array(got);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
