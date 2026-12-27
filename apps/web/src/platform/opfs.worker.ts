/**
 * Writes incoming files straight to the browser's private disk, so a 2 GB
 * video never has to fit in memory. Synchronous handles only exist in workers.
 */
type Msg =
  | { op: 'open'; dir: string; count: number; seq: number }
  | { op: 'write'; file: number; offset: number; data: ArrayBuffer; seq: number }
  | { op: 'finish' | 'abort'; seq: number };

let handles: any[] = [];
let folder = '';

async function handle(m: Msg) {
  if (m.op === 'open') {
    folder = m.dir;
    const root = await navigator.storage.getDirectory();
    const dir = await root.getDirectoryHandle(folder, { create: true });
    for (let i = 0; i < m.count; i++) {
      const f: any = await dir.getFileHandle(String(i), { create: true });
      handles.push(await f.createSyncAccessHandle());
    }
  } else if (m.op === 'write') {
    handles[m.file].write(new Uint8Array(m.data), { at: m.offset });
  } else {
    handles.forEach((h) => { if (m.op === 'finish') h.flush(); h.close(); });
    handles = [];
    if (m.op === 'abort') await (await navigator.storage.getDirectory()).removeEntry(folder, { recursive: true });
  }
}

// One at a time, in order: writes must not start before "open" is done.
let chain = Promise.resolve();
onmessage = ({ data }: MessageEvent<Msg>) => {
  chain = chain.then(() => handle(data)).then(
    () => postMessage({ seq: data.seq }),
    (e) => postMessage({ seq: data.seq, error: String(e) }));
};
