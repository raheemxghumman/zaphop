/**
 * No-internet mode: a tiny website served by this laptop.
 *
 * The phone reaches it over any shared network: normal Wi-Fi, the phone's own
 * hotspot, or a network this laptop creates. The address contains a random
 * secret, shown only as a QR code on this screen.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { app } from 'electron';
import * as sinks from './sinks.js';
import { startNetwork, stopNetwork } from './network.js';

const MAX_TEXT = 262_144;
let server, secret, latest = { n: 0, text: '' };

/** Private addresses this laptop has, best guess first. */
function addresses() {
  return Object.entries(os.networkInterfaces())
    .filter(([name]) => !/vethernet|virtualbox|vmware|wsl|loopback|tailscale|docker/i.test(name))
    .flatMap(([, list]) => list.filter((a) => a.family === 'IPv4' && !a.internal).map((a) => a.address))
    .sort((a, b) => Number(b.startsWith('192.168.137.')) - Number(a.startsWith('192.168.137.')));
}

export async function start({ onText, onFile }) {
  await stop();
  secret = crypto.randomBytes(9).toString('base64url');
  latest = { n: 0, text: '' };
  const page = fs.readFileSync(path.join(app.getAppPath(), 'assets/offline.html'), 'utf8');
  server = http.createServer((req, res) => void route(req, res, page, onText, onFile).catch(() => { res.statusCode = 500; res.end(); }));
  await new Promise((ok, no) => { server.once('error', no); server.listen(0, process.env.ZAPHOP_HOST ?? '0.0.0.0', ok); });
  const network = await startNetwork();
  const found = addresses();
  const port = server.address().port;
  return {
    ssid: network?.ssid ?? null, password: network?.password ?? null,
    url: found.length ? `http://${network?.address ?? found[0]}:${port}/${secret}/` : '',
  };
}

export async function stop() {
  stopNetwork();
  if (!server) return;
  server.closeAllConnections();
  await new Promise((ok) => server.close(ok));
  server = undefined;
}

/** Makes text available to the phone. */
export function publish(text) { latest = { n: latest.n + 1, text }; }

async function route(req, res, page, onText, onFile) {
  const url = new URL(req.url, 'http://x');
  const [, key, action = ''] = url.pathname.split('/');
  const a = Buffer.from(key ?? ''), b = Buffer.from(secret);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) { res.statusCode = 404; return res.end(); }
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method === 'GET' && !action) { res.setHeader('Content-Type', 'text/html; charset=utf-8'); return res.end(page); }
  if (req.method === 'GET' && action === 'latest') { res.setHeader('Content-Type', 'application/json'); return res.end(JSON.stringify(latest)); }
  if (req.method === 'POST' && action === 'text') {
    const chunks = [];
    let size = 0;
    for await (const c of req) { size += c.length; if (size > MAX_TEXT) { res.statusCode = 413; return res.end(); } chunks.push(c); }
    await onText(Buffer.concat(chunks).toString('utf8'));
    return res.end('ok');
  }
  if (req.method === 'POST' && action === 'file') {
    const id = crypto.randomUUID(), size = Number(req.headers['content-length']);
    if (!Number.isFinite(size)) { res.statusCode = 411; return res.end(); }
    await sinks.open(id, [{ name: url.searchParams.get('name') ?? 'file', type: req.headers['content-type'] ?? '', size }]);
    try {
      let at = 0;
      for await (const c of req) { await sinks.write(id, 0, at, c); at += c.length; }
      if (at !== size) throw new Error('short');
      onFile((await sinks.finish(id))[0]);
      return res.end('ok');
    } catch (e) { await sinks.abort(id); throw e; }
  }
  res.statusCode = 404;
  res.end();
}
