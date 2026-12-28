// The packed extension in a real Chromium, paired with a web page. Needs: npm run build -w @zaphop/extension, npm run dev
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { canRestore, restore } from './clipboard.mjs';
import { root } from './env.mjs';
if (!canRestore) { console.log('skip: the clipboard holds something this test could not put back'); process.exit(); }
const BASE = process.env.BASE ?? 'http://localhost:5173';
const ok = (n, x = '') => console.log(`ok   ${n} ${x}`);
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'zaphop-ext-'));
// A copy with the optional permission granted, because tests cannot press Chrome's own prompt.
const dir = path.join(data, 'ext');
fs.cpSync(path.join(root, 'apps/extension/dist'), dir, { recursive: true });
const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json')));
manifest.host_permissions.push(...manifest.optional_host_permissions);
fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest));
const site = http.createServer((_q, r) => r.setHeader('content-type', 'text/html').end('<p id=a>Words from a web page</p><input type=password value=hunter2>')).listen(0);
const ctx = await chromium.launchPersistentContext(path.join(data, 'profile'), { channel: 'chromium', headless: true, args: [`--disable-extensions-except=${dir}`, `--load-extension=${dir}`], downloadsPath: path.join(data, 'dl') });
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent('serviceworker');
const id = new URL(sw.url()).host;
const browser = await chromium.launch();
const phone = await (await browser.newContext()).newPage();
const pop = await ctx.newPage();
await pop.setViewportSize({ width: 372, height: 600 });
pop.on('pageerror', (e) => console.log('ERROR', e.message));
const send = async (t) => { await phone.getByLabel('Text to send').fill(t); await phone.keyboard.press('Enter'); };
try {
  await pop.goto(`chrome-extension://${id}/popup.html`);
  await pop.getByLabel('Name of this browser').fill('E-Browser');
  await pop.screenshot({ path: '.shots/ext-new.png' });
  await pop.getByRole('button', { name: 'Start' }).click();
  const code = (await pop.getByTestId('code').textContent({ timeout: 15000 })).replace(/\W/g, '');
  await pop.screenshot({ path: '.shots/ext-add.png' });
  await phone.goto(`${BASE}/join/${code}`);
  await phone.getByLabel('Name of this device').fill('E-Phone');
  await phone.getByRole('button', { name: 'Start hopping' }).click();
  await phone.getByRole('button', { name: /it’s mine/ }).click();
  await pop.getByLabel('Text to send').waitFor({ timeout: 15000 });
  ok('the extension pairs with another device');

  await pop.getByLabel('Text to send').fill('from the popup');
  await pop.getByRole('button', { name: 'Send', exact: true }).click();
  await phone.locator('.feed .in', { hasText: 'from the popup' }).waitFor({ timeout: 10000 });
  ok('text goes out');

  await pop.close(); // the background must manage alone
  const said = `arrived with the popup closed ${Date.now()}`;
  await send(said);
  let now;
  const page = await ctx.newPage();
  await page.goto(`http://localhost:${site.address().port}`);
  for (let i = 0; i < 80 && now !== said; i++) { now = await sw.evaluate(() => chrome.runtime.sendMessage({ offscreen: 'paste' }).catch(() => '')); await page.waitForTimeout(100); }
  assert.equal(now, said);
  ok('incoming text is in the clipboard with the popup closed');

  await phone.locator('input[type=file]').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('kept intact') });
  let item;
  for (let i = 0; i < 150 && item?.state !== 'complete'; i++) { [item] = await sw.evaluate(() => chrome.downloads.search({ orderBy: ['-startTime'], limit: 1 })); await page.waitForTimeout(100); }
  assert.equal(item?.state, 'complete');
  assert.equal(item.fileSize, 11);
  ok('a file from the phone is downloaded');

  const p2 = await ctx.newPage();
  await p2.goto(`chrome-extension://${id}/popup.html`);
  await p2.getByRole('switch').click();
  await p2.waitForFunction(() => document.querySelector('[role=switch]').getAttribute('aria-checked') === 'true');
  await p2.setViewportSize({ width: 372, height: 600 });
  await p2.screenshot({ path: '.shots/ext-on.png' });
  await page.reload();
  await page.bringToFront();
  await page.evaluate(() => { getSelection().selectAllChildren(document.getElementById('a')); });
  await page.keyboard.press('Control+c');
  await phone.locator('.feed .in', { hasText: 'Words from a web page' }).waitFor({ timeout: 10000 });
  ok('with the switch on, Ctrl+C on a page is enough');
  console.log('\nAll extension checks passed.');
} catch (e) {
  await ctx.pages().at(-1)?.screenshot({ path: '.shots/fail-ext.png' }).catch(() => {});
  console.error('FAILED', e.message); process.exitCode = 1;
} finally {
  restore();
  try { await phone.goto(`${BASE}/app/settings`); await phone.getByRole('button', { name: 'Reset this device' }).click({ timeout: 5000 }); await phone.getByRole('button', { name: 'Erase and sign out?' }).click(); await phone.waitForTimeout(1000); } catch { /* gone */ }
  try { const p = await ctx.newPage(); await p.goto(`chrome-extension://${id}/popup.html`); await p.evaluate(() => chrome.runtime.sendMessage({ ask: 'reset', args: [] })); } catch { /* gone */ }
  await ctx.close(); await browser.close(); site.close();
  fs.rmSync(data, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
