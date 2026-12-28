/** Serves the bundled web app, files handed over by "Send to", and received files for viewing. */
import { net, protocol } from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pathToFileURL } from 'node:url';

export const ORIGIN = 'app://zaphop';
const shared = new Map();

const TYPES = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', bmp: 'image/bmp', svg: 'image/svg+xml', ico: 'image/x-icon',
  pdf: 'application/pdf', mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/mp4', webm: 'video/webm', mkv: 'video/webm',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', ogg: 'audio/ogg', opus: 'audio/ogg', flac: 'audio/flac',
};

/** Gives the page a private address for one file. */
export function shareFile(file) {
  for (const [id, known] of shared) if (known === file) return `${ORIGIN}/__file/${id}`;
  const id = crypto.randomUUID();
  shared.set(id, file);
  return `${ORIGIN}/__file/${id}`;
}

/** Files come from other devices: they are only data, whatever they contain. */
async function sendFile(file, req) {
  const { size } = await fs.promises.stat(file);
  const headers = {
    'content-type': TYPES[path.extname(file).slice(1).toLowerCase()] ?? 'application/octet-stream', 'accept-ranges': 'bytes',
    'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox", 'cache-control': 'no-store',
  };
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') ?? '');
  let start = 0, end = size - 1;
  if (range && (range[1] || range[2])) {
    start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    if (range[1] && range[2]) end = Math.min(end, Number(range[2]));
    if (start > end) return new Response('', { status: 416, headers: { 'content-range': `bytes */${size}` } });
    headers['content-range'] = `bytes ${start}-${end}/${size}`;
  }
  headers['content-length'] = String(Math.max(0, end - start + 1));
  return new Response(size ? Readable.toWeb(fs.createReadStream(file, { start, end })) : '', { status: headers['content-range'] ? 206 : 200, headers });
}

/** `pdf` holds the fonts and decoders the PDF viewer asks for. */
export function serveApp(root, pdf) {
  // The page has one small inline script (theme). Allow exactly that one.
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const hashes = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${crypto.createHash('sha256').update(m[1]).digest('base64')}'`);
  const csp = `default-src 'self'; script-src 'self' 'wasm-unsafe-eval' ${hashes.join(' ')}; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self' data:; media-src 'self' blob:; worker-src 'self' blob:; connect-src 'self' https: wss:; object-src 'none'; frame-src 'none'; base-uri 'none'`;

  protocol.handle('app', async (req) => {
    const url = new URL(req.url);
    if (url.host !== 'zaphop') return new Response('', { status: 404 });
    if (url.pathname.startsWith('/__file/')) {
      const file = shared.get(url.pathname.slice(8));
      return file ? sendFile(file, req).catch(() => new Response('', { status: 404 })) : new Response('', { status: 404 });
    }
    const part = /^\/__pdf\/((?:cmaps|standard_fonts|wasm)\/[\w.-]+)$/.exec(url.pathname);
    if (part) return net.fetch(pathToFileURL(path.join(pdf, part[1])).href).catch(() => new Response('', { status: 404 }));
    const file = path.join(root, decodeURIComponent(url.pathname));
    if (path.relative(root, file).startsWith('..')) return new Response('', { status: 403 });
    const res = await net.fetch(pathToFileURL(file).href).catch(() => new Response('', { status: 404 }));
    const headers = new Headers(res.headers);
    headers.set('Content-Security-Policy', csp);
    return new Response(res.body, { status: res.status, headers });
  });
}
