// The Android build of the interface against a stand-in for the native layer.
// Needs: npm run web -w @zaphop/android, npm run dev
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { root } from './env.mjs';
const BASE = process.env.BASE ?? 'http://localhost:5173';
const dist = path.join(root, 'apps/web/dist-embedded');
const ok = (n, x = '') => console.log(`ok   ${n} ${x}`);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 412, height: 892 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, userAgent: 'Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 Chrome/143 Mobile Safari/537.36' });
await ctx.route('https://localhost/**', (r) => {
  const p = new URL(r.request().url()).pathname;
  if (p === '/_capacitor_content_/photo') return r.fulfill({ body: 'shared bytes', contentType: 'text/plain' });
  const f = path.join(dist, p === '/' ? 'index.html' : p);
  return fs.existsSync(f) ? r.fulfill({ body: fs.readFileSync(f), contentType: TYPES[path.extname(f)] ?? 'application/octet-stream' }) : r.fulfill({ status: 404 });
});
await ctx.addInitScript(() => {
  const n = window.native = { calls: [], clip: '', files: {}, waiting: [], shared: [], listeners: {}, hidden: false };
  Object.defineProperty(document, 'hidden', { get: () => n.hidden });
  Object.defineProperty(document, 'visibilityState', { get: () => (n.hidden ? 'hidden' : 'visible') });
  n.show = (on) => { n.hidden = !on; document.dispatchEvent(new Event('visibilitychange')); };
  let id = 0;
  const does = {
    info: () => ({ name: 'Pixel 9', background: true, tile: true, bytes: true }), askNotices: () => ({ ok: true }),
    copy: ({ text }) => { n.clip = text; }, takeOver: () => ({ items: n.waiting.splice(0) }), takeShared: () => ({ files: n.shared.splice(0) }),
    saveBegin: ({ files }) => { n.files[++id] = files.map((f) => ({ ...f, data: new Uint8Array(f.size) })); return { id }; },
    saveEnd: ({ id: i, keep }) => (keep ? { uris: n.files[i].map((_, k) => `content://media/${i}/${k}`) } : {}),
  };
  window.Capacitor = {
    isNativePlatform: () => true, convertFileSrc: (u) => u.replace('content:/', 'https://localhost/_capacitor_content_'),
    nativePromise: async (p, m, a) => { n.calls.push([m, a]); return does[m]?.(a) ?? {}; },
    addListener: (_p, e, f) => { n.listeners[e] = f; },
  };
  const pipe = window.zaphopBytes = {
    postMessage(b) { // the layout HopPlugin.kt reads
      const v = new DataView(b); const f = n.files[v.getInt32(4)][v.getInt32(8)];
      f.data.set(new Uint8Array(b, 20), v.getFloat64(12)); setTimeout(() => pipe.onmessage({ data: `${v.getInt32(0)}` }));
    },
  };
});
const phone = await ctx.newPage();
phone.on('pageerror', (e) => console.log('ERROR', e.message));
const laptop = await (await browser.newContext()).newPage();
const last = (m) => phone.evaluate((x) => window.native.calls.filter((c) => c[0] === x).at(-1)?.[1], m);
try {
  await laptop.goto(`${BASE}/app`);
  await laptop.getByLabel('Name of this device').fill('A-Laptop');
  await laptop.getByRole('button', { name: 'Start hopping' }).click();
  await laptop.getByRole('button', { name: 'Add your other device' }).click();
  await laptop.waitForFunction(() => /[A-Z0-9]{3} [A-Z0-9]{3}/.test(document.querySelector('[data-testid=code]')?.textContent ?? ''));
  const code = (await laptop.getByTestId('code').textContent()).replace(/\W/g, '');
  await phone.goto('https://localhost/');
  await phone.waitForFunction(() => document.querySelector('input')?.value === 'Pixel 9');
  await phone.getByRole('button', { name: 'I have a code' }).click();
  await phone.getByLabel('Code from your other device').fill(code);
  await phone.getByRole('button', { name: 'Join', exact: true }).click();
  await laptop.getByRole('radio', { name: /Pixel 9/ }).waitFor({ timeout: 15000 });
  const who = await last('identity');
  assert.ok(who.token && who.inbox && who.home && who.url);
  ok('pairs, uses the phone’s own name, and gives the service its identity');

  const say = async (t) => { await laptop.getByLabel('Text to send').fill(t); await laptop.keyboard.press('Enter'); };
  if (await laptop.locator('dialog[open]').count()) await laptop.keyboard.press('Escape');
  await phone.waitForTimeout(1500);
  await say('hello phone');
  await phone.waitForFunction(() => window.native.clip === 'hello phone', null, { timeout: 10000 });
  ok('text goes to the Android clipboard');

  const body = crypto.randomBytes(12 * 1024 * 1024);
  await laptop.locator('input[type=file]').setInputFiles({ name: 'plan.pdf', mimeType: 'application/pdf', buffer: body });
  await phone.locator('.feed .in', { hasText: 'plan.pdf' }).getByRole('button', { name: 'Open' }).waitFor({ timeout: 30000 });
  const got = await phone.evaluate(async () => [...new Uint8Array(await crypto.subtle.digest('SHA-256', window.native.files[1][0].data))].map((x) => x.toString(16).padStart(2, '0')).join(''));
  assert.equal(got, crypto.createHash('sha256').update(body).digest('hex'));
  ok('file bytes reach the native writer intact and in place');

  await phone.evaluate(() => window.native.show(false));
  await phone.waitForFunction(() => window.native.calls.some((c) => c[0] === 'handOver'));
  await say('while closed');
  await phone.waitForTimeout(2500);
  assert.equal(await phone.locator('.feed').getByText('while closed').count(), 0);
  // What HopService does: pull, copy, acknowledge, keep for the interface.
  const rpc = (name, extra = {}) => fetch(`${who.url}/rest/v1/rpc/zh_${name}`, { method: 'POST', headers: { apikey: who.key, 'content-type': 'application/json' }, body: JSON.stringify({ p_token: who.token, ...extra }) }).then((r) => r.text());
  const items = JSON.parse(await rpc('pull'));
  assert.equal(items.length, 1);
  assert.equal(items[0].spaceId, who.home);
  await rpc('ack', { p_items: [items[0].id] });
  await phone.evaluate((i) => { window.native.waiting = i; window.native.show(true); }, items);
  await phone.locator('.feed').getByText('while closed').waitFor({ timeout: 5000 });
  assert.equal(await phone.locator('.feed').getByText('while closed').count(), 1);
  await say('open again');
  await phone.waitForFunction(() => window.native.clip === 'open again', null, { timeout: 10000 });
  ok('page and background service take turns without losing or repeating anything');

  await phone.evaluate(() => { window.native.shared = [{ uri: 'content://photo', name: 'holiday.txt', type: 'text/plain' }]; window.native.listeners.shared(); });
  await laptop.locator('.feed .in', { hasText: 'holiday.txt' }).getByRole('button', { name: 'Save' }).waitFor({ timeout: 20000 });
  ok('files shared from another app are sent');
  await phone.screenshot({ path: '.shots/android.png' });
  await phone.getByRole('link', { name: 'Settings' }).click();
  await phone.getByText('Receive when ZapHop is closed').waitFor();
  await phone.screenshot({ path: '.shots/android-set.png', fullPage: false });
  console.log('\nAll Android interface checks passed.');
} catch (e) {
  await phone.screenshot({ path: '.shots/fail-android.png' }).catch(() => {});
  console.error('FAILED', e.message); process.exitCode = 1;
} finally {
  for (const [p, url] of [[phone, null], [laptop, `${BASE}/app/settings`]]) {
    try {
      if (url) await p.goto(url); else await p.evaluate(() => { location.hash = '#/app/settings'; });
      await p.getByRole('button', { name: 'Reset this device' }).click({ timeout: 5000 });
      await p.getByRole('button', { name: 'Erase and sign out?' }).click(); await p.waitForTimeout(1200);
    } catch { /* already gone */ }
  }
  await browser.close();
}
