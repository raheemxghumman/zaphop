/** Saves incoming files. Names come from other devices, so nothing is trusted. */
import fs from 'node:fs';
import path from 'node:path';
import { settings } from './settings.js';

const active = new Map();

/** Strips folders, control characters and names Windows reserves. */
export function safeName(name) {
  let n = String(name).split(/[\\/]/).pop().replace(/[<>:"|?*\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g, '_').replace(/[. ]+$/, '').slice(0, 180);
  if (!n || /^\.+$/.test(n)) n = 'file';
  return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(n) ? `_${n}` : n;
}

/** photo.jpg, photo (2).jpg, photo (3).jpg … */
function freePath(folder, name) {
  const { name: stem, ext } = path.parse(name);
  for (let i = 1; ; i++) {
    const p = path.join(folder, i === 1 ? name : `${stem} (${i})${ext}`);
    if (!fs.existsSync(p) && !fs.existsSync(`${p}.zaphop`)) return p;
  }
}

export async function open(id, files) {
  await fs.promises.mkdir(settings.folder, { recursive: true });
  const parts = [];
  for (const f of files) {
    const target = freePath(settings.folder, safeName(f.name));
    parts.push({ info: { name: path.basename(target), type: String(f.type ?? ''), size: Number(f.size) }, target, temp: `${target}.zaphop`, handle: await fs.promises.open(`${target}.zaphop`, 'w') });
  }
  active.set(id, parts);
}

export async function write(id, file, offset, data) {
  const part = active.get(id)?.[file];
  if (!part || offset + data.byteLength > part.info.size) throw new Error('refused');
  await part.handle.write(data, 0, data.byteLength, offset);
}

export async function finish(id) {
  const parts = active.get(id);
  active.delete(id);
  for (const p of parts) {
    await p.handle.close();
    await fs.promises.rename(p.temp, p.target);
    // Tells Windows the file came from elsewhere, so it checks programs before running them.
    await fs.promises.writeFile(`${p.target}:Zone.Identifier`, '[ZoneTransfer]\r\nZoneId=3\r\n').catch(() => {});
  }
  return parts.map((p) => ({ ...p.info, path: p.target }));
}

export async function abort(id) {
  const parts = active.get(id) ?? [];
  active.delete(id);
  for (const p of parts) {
    await p.handle.close().catch(() => {});
    await fs.promises.rm(p.temp, { force: true });
  }
}

/** The page may only open files inside the received-files folder. */
export const isOurs = (p) => {
  const rel = path.relative(settings.folder, path.normalize(String(p)));
  return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel);
};
