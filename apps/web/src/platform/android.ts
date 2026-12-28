import type { InboxItem, Platform, SavedFile } from '@zaphop/core';
import type { FileInfo } from '@zaphop/core';

/** Talks to apps/android/…/HopPlugin.kt. */
const cap = (window as any).Capacitor;
const call = <T = void>(method: string, args: object = {}): Promise<T> => cap.nativePromise('Hop', method, args);

export interface AndroidInfo { name: string; background: boolean; tile: boolean; bytes: boolean }
export interface Identity { token: string | null; url: string; key: string; inbox: string; home: string; autoCopy: boolean }

export const android = cap?.isNativePlatform?.() ? {
  info: () => call<AndroidInfo>('info'),
  identity: (who: Identity) => call('identity', who),
  background: (on: boolean) => call('background', { on }),
  /** The page is visible and receives by itself. Returns what came in meanwhile. */
  takeOver: () => call<{ items: InboxItem[] }>('takeOver').then((r) => r.items),
  /** The page is going away; the background service takes it from here. */
  handOver: () => call('handOver'),
  askNotices: () => call<{ ok: boolean }>('askNotices').then((r) => r.ok),
  addTile: () => call('addTile'),
  open: (f: SavedFile) => call('open', { uri: f.uri, type: f.type }),
  share: (files: SavedFile[]) => call('share', { uris: files.map((f) => f.uri), type: files[0]?.type }),
  bars: (dark: boolean) => cap.nativePromise('SystemBars', 'setStyle', { style: dark ? 'DARK' : 'LIGHT' }) as Promise<void>,
  /** Join links opened from the camera or another app. */
  onLink(fn: (path: string) => void) {
    const look = () => void call<{ path?: string }>('takeLink').then(({ path }) => { if (path && /^\/join\/[\w-]+$/.test(path)) fn(path); });
    cap.addListener('Hop', 'link', look);
    look();
  },
  /** Files another app shared to ZapHop. `path` can be fetched. */
  onOpenFiles(fn: (files: { name: string; path: string; type: string }[]) => void) {
    const look = () => void call<{ files: { uri: string; name: string; type: string }[] }>('takeShared').then(({ files }) => {
      if (files.length) fn(files.map((f) => ({ name: f.name, type: f.type, path: cap.convertFileSrc(f.uri) })));
    });
    cap.addListener('Hop', 'shared', look);
    look();
  },
} : undefined;

// Writing files ---------------------------------------------------------------

const waiting = new Map<number, { ok: () => void; no: (e: Error) => void }>();
let seq = 0;
const pipe = (window as any).zaphopBytes;
if (pipe) {
  pipe.onmessage = ({ data }: { data: string }) => {
    const n = parseInt(data, 10);
    const w = waiting.get(n);
    waiting.delete(n);
    data.endsWith('!') ? w?.no(new Error('disk')) : w?.ok();
  };
}

/** One buffer: request number, transfer, file, position, then the bytes. */
function writeBytes(id: number, file: number, offset: number, data: Uint8Array) {
  const n = ++seq;
  const b = new Uint8Array(20 + data.byteLength);
  const head = new DataView(b.buffer);
  head.setInt32(0, n); head.setInt32(4, id); head.setInt32(8, file); head.setFloat64(12, offset);
  b.set(data, 20);
  return new Promise<void>((ok, no) => { waiting.set(n, { ok, no }); pipe.postMessage(b.buffer); });
}

function toBase64(data: Uint8Array) {
  let s = '';
  for (let i = 0; i < data.length; i += 0x8000) s += String.fromCharCode(...data.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Android app: files go to Download/ZapHop, text to the real clipboard. */
export async function makeAndroid(web: Platform): Promise<Platform> {
  const direct = !!pipe && (await android!.info()).bytes;
  return {
    ...web,
    app: 'android',
    kind: 'android',
    writeClipboard: (text) => call('copy', { text }).then(() => true),
    // On screen, the interface itself shows what arrived.
    notify: (title, body) => { if (document.hidden) void call('notify', { title, body }); },
    keepAwake: (on) => void call('awake', { on }),
    async openSink(_id: string, files: FileInfo[]) {
      const { id } = await call<{ id: number }>('saveBegin', { files });
      return {
        write: (file, offset, data) => (direct ? writeBytes(id, file, offset, data) : call('saveWrite', { id, file, offset, data: toBase64(data) })),
        finish: async () => {
          const { uris } = await call<{ uris: string[] }>('saveEnd', { id, keep: true });
          return files.map((f, i) => ({ ...f, uri: uris[i] }));
        },
        abort: () => call('saveEnd', { id, keep: false }),
      };
    },
  };
}
