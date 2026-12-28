/** Serves the bundled web app, plus files handed over by "Send to". */
import { net, protocol } from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const ORIGIN = 'app://zaphop';
const shared = new Map();

/** Gives the page a one-off address for a file the person chose to send. */
export function shareFile(file) {
  const id = crypto.randomUUID();
  shared.set(id, file);
  return `${ORIGIN}/__file/${id}`;
}

export function serveApp(root) {
  // The page has one small inline script (theme). Allow exactly that one.
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const hashes = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${crypto.createHash('sha256').update(m[1]).digest('base64')}'`);
  const csp = `default-src 'self'; script-src 'self' ${hashes.join(' ')}; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self' data:; media-src 'self' blob:; worker-src 'self' blob:; connect-src 'self' https: wss:; object-src 'none'; frame-src 'none'; base-uri 'none'`;

  protocol.handle('app', async (req) => {
    const url = new URL(req.url);
    if (url.host !== 'zaphop') return new Response('', { status: 404 });
    if (url.pathname.startsWith('/__file/')) {
      const file = shared.get(url.pathname.slice(8));
      return file ? net.fetch(pathToFileURL(file).href) : new Response('', { status: 404 });
    }
    const file = path.join(root, decodeURIComponent(url.pathname));
    if (path.relative(root, file).startsWith('..')) return new Response('', { status: 403 });
    const res = await net.fetch(pathToFileURL(file).href).catch(() => new Response('', { status: 404 }));
    const headers = new Headers(res.headers);
    headers.set('Content-Security-Policy', csp);
    return new Response(res.body, { status: res.status, headers });
  });
}
