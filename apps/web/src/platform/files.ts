import type { FileInfo, SavedFile, Sink } from '@zaphop/core';

const PREFIX = 'in-';
/** Files kept in memory when private disk storage is unavailable. */
const memory = new Map<string, Blob>();

/** Receives into the browser's private storage, or memory as a last resort. */
export async function openWebSink(id: string, files: FileInfo[]): Promise<Sink> {
  const dir = PREFIX + id;
  const saved = (): SavedFile[] => files.map((f, i) => ({ ...f, key: `${dir}/${i}` }));
  const worker = new Worker(new URL('./opfs.worker.ts', import.meta.url), { type: 'module' });
  const waiting = new Map<number, { ok: () => void; no: (e: Error) => void }>();
  let seq = 0;
  worker.onmessage = ({ data }) => {
    const w = waiting.get(data.seq);
    waiting.delete(data.seq);
    data.error ? w?.no(new Error(data.error)) : w?.ok();
  };
  worker.onerror = () => { waiting.forEach((w) => w.no(new Error('worker'))); waiting.clear(); };
  const call = (msg: object, transfer: Transferable[] = []) => new Promise<void>((ok, no) => {
    waiting.set(++seq, { ok, no });
    worker.postMessage({ ...msg, seq }, transfer);
  });

  try {
    await call({ op: 'open', dir, count: files.length });
  } catch {
    worker.terminate();
    const parts = files.map((f) => new Uint8Array(f.size));
    return {
      write: async (i, offset, data) => { parts[i]!.set(data, offset); },
      finish: async () => { parts.forEach((p, i) => memory.set(`${dir}/${i}`, new Blob([p]))); return saved(); },
      abort: async () => {},
    };
  }
  return {
    write(file, offset, data) {
      const own = data.byteOffset === 0 && data.byteLength === data.buffer.byteLength ? data.buffer : data.slice().buffer;
      return call({ op: 'write', file, offset, data: own }, [own]);
    },
    async finish() { await call({ op: 'finish' }); worker.terminate(); return saved(); },
    async abort() { await call({ op: 'abort' }).catch(() => {}); worker.terminate(); },
  };
}

export async function readSaved(f: SavedFile): Promise<File | null> {
  if (!f.key) return null;
  try {
    const held = memory.get(f.key);
    if (held) return new File([held], f.name, { type: f.type });
    const [dir, name] = f.key.split('/') as [string, string];
    const folder = await (await navigator.storage.getDirectory()).getDirectoryHandle(dir);
    return new File([await (await folder.getFileHandle(name)).getFile()], f.name, { type: f.type });
  } catch {
    return null;
  }
}

/** Offers received files to the person: share sheet on phones, download elsewhere. */
export async function saveFiles(list: SavedFile[]): Promise<boolean> {
  const files = (await Promise.all(list.map(readSaved))).filter((f): f is File => !!f);
  if (!files.length) return false;
  const touch = matchMedia('(pointer: coarse)').matches;
  if (touch && navigator.canShare?.({ files })) {
    try { await navigator.share({ files }); return true; }
    catch (e) { if ((e as Error).name === 'AbortError') return true; }
  }
  files.forEach((f) => download(f, f.name));
  return true;
}

export function download(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}

/** Removes received files whose feed row is gone, or that are over three days old. */
export async function tidyFiles(keep: Set<string>) {
  try {
    const root: any = await navigator.storage.getDirectory();
    for await (const name of root.keys()) {
      if (name.startsWith(PREFIX) && !keep.has(name.slice(PREFIX.length))) await root.removeEntry(name, { recursive: true });
    }
  } catch { /* no private storage here */ }
}
