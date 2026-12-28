// The real Windows app, hidden, paired with a browser. Needs: npm run dev, npm run web -w @zaphop/desktop
// Uses the system clipboard, and puts text or copied files back afterwards.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron, chromium } from 'playwright';
import sharp from 'sharp';
import { clipboardNow, copiedFiles as files, putFilesBack } from './clipboard.mjs';
import { root } from './env.mjs';

const BASE = process.env.BASE ?? 'http://localhost:5173';
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'zaphop-desktop-'));
// IN_USE=1: somebody is working on this laptop with their own ZapHop running. It would pass test
// texts on to their phone, so those checks and the Wi-Fi network are left out.
const quiet = !!process.env.IN_USE;
const folder = path.join(data, 'received');
fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ folder, toldAboutTray: true, paused: quiet }));
const ok = (n, x = '') => console.log(`ok   ${n} ${x}`);
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const gift = path.join(data, 'sent from explorer.txt');
fs.writeFileSync(gift, 'hello from the Send to menu');

// Showing a notification makes Electron add itself to the Start menu. Not left behind, unless it was there.
const entry = path.join(process.env.APPDATA, 'Microsoft/Windows/Start Menu/Programs/Electron.lnk');
const hadEntry = fs.existsSync(entry);

const app = await _electron.launch({
  executablePath: path.join(root, 'node_modules/electron/dist/electron.exe'),
  args: [path.join(root, 'apps/desktop'), '--hidden'], env: { ...process.env, ZAPHOP_DATA: data, ZAPHOP_HOST: '127.0.0.1' },
});
const win = await app.firstWindow();
win.on('pageerror', (e) => console.log('APP ERROR', e.message));
win.on('console', (m) => m.type() === 'error' && console.log('APP', m.text()));
const formats = await app.evaluate(async ({ clipboard }) => (await clipboard.read()).flatMap((i) => i.types));
const restorable = !!files || formats.every((f) => /^text\//.test(f));
const textOnly = restorable && !quiet;
const kept = restorable && !files ? await app.evaluate(async ({ clipboard }) => await clipboard.readText()) : null;
const browser = await chromium.launch();
const phone = await (await browser.newContext()).newPage();
try {
  await win.getByRole('button', { name: 'Start hopping' }).click();
  await win.getByRole('button', { name: 'Add your other device' }).click();
  await win.waitForFunction(() => /[A-Z0-9]{3} [A-Z0-9]{3}/.test(document.querySelector('[data-testid=code]')?.textContent ?? ''));
  const code = (await win.getByTestId('code').textContent()).replace(/\W/g, '');
  await phone.goto(`${BASE}/join/${code}`);
  await phone.getByLabel('Name of this device').fill('D-Phone');
  await phone.getByRole('button', { name: 'Start hopping' }).click();
  await phone.getByRole('button', { name: /it’s mine/ }).click();
  await win.getByRole('radio', { name: /D-Phone/ }).waitFor({ timeout: 15000 });
  await phone.waitForTimeout(1500);
  ok('the Windows app starts and pairs');

  if (textOnly) {
    const said = `copied on Windows ${Date.now()}`;
    let t = Date.now();
    await app.evaluate(async ({ clipboard }, s) => { await clipboard.writeText(s); }, said);
    await phone.locator('.feed .in', { hasText: said }).waitFor({ timeout: 15000 });
    ok('Ctrl+C on Windows reaches the phone by itself', `${Date.now() - t} ms`);

    const secret = `hunter2 ${Date.now()}`;
    await app.evaluate(async ({ clipboard, ClipboardItem }, s) => {
      await clipboard.write([new ClipboardItem({ 'text/plain': s, 'electron application/osclipboard;format="ExcludeClipboardContentFromMonitorProcessing"': new Blob([new Uint8Array(4)]) })]);
    }, secret);
    assert.equal(await app.evaluate(async ({ clipboard }) => await clipboard.readText()), secret);
    await phone.waitForTimeout(2500);
    assert.equal(await phone.getByText(secret).count(), 0);
    ok('a copy marked secret by a password manager stays on the laptop');

    const back = `typed on the phone ${Date.now()}`;
    t = Date.now();
    await phone.getByLabel('Text to send').fill(back);
    await phone.keyboard.press('Enter');
    let now;
    for (let i = 0; i < 100 && now !== back; i++) { now = await app.evaluate(async ({ clipboard }) => await clipboard.readText()); await phone.waitForTimeout(100); }
    assert.equal(now, back);
    ok('text from the phone is ready for Ctrl+V', `${Date.now() - t} ms`);
    await phone.waitForTimeout(1800);
    assert.equal(await phone.locator('.feed .in', { hasText: back }).count(), 0);
    ok('received text is not echoed back');
  } else console.log(quiet ? 'skip text clipboard checks, as asked' : 'skip clipboard checks: the clipboard holds something other than text');

  // A hostile name must not escape the folder.
  const body = crypto.randomBytes(20 * 1024 * 1024);
  const t = Date.now();
  await phone.locator('input[type=file]').setInputFiles({ name: 'report..exe .pdf', mimeType: 'application/pdf', buffer: body });
  const row = win.locator('.feed .in', { hasText: 'report' });
  await row.getByRole('button', { name: 'Open', exact: true }).waitFor({ timeout: 30000 });
  const saved = fs.readdirSync(folder);
  assert.equal(saved.length, 1);
  assert.equal(sha(fs.readFileSync(path.join(folder, saved[0]))), sha(body));
  assert.match(fs.readFileSync(`${path.join(folder, saved[0])}:Zone.Identifier`, 'utf8'), /ZoneId=3/);
  ok('files land in the folder, intact and marked as downloaded', `${(body.length / 1e6 / ((Date.now() - t) / 1000)).toFixed(1)} MB/s`);

  // A phone photo: stored sideways, 60 by 30, with a note to turn it.
  const photo = await sharp({ create: { width: 60, height: 30, channels: 3, background: '#ff5a1f' } }).jpeg().withMetadata({ orientation: 6 }).toBuffer();
  await phone.locator('input[type=file]').setInputFiles({ name: 'photo.jpg', mimeType: 'image/jpeg', buffer: photo });
  const got = win.locator('.feed .in', { hasText: 'photo.jpg' });
  await got.getByRole('button', { name: 'Copy' }).waitFor({ timeout: 20000 });
  if (restorable) {
    const before = files ? '' : await app.evaluate(async ({ clipboard }) => await clipboard.readText());
    try {
      await got.getByRole('button', { name: 'Copy' }).click();
      await got.getByRole('button', { name: 'Copied' }).waitFor({ timeout: 8000 });
      assert.deepEqual(clipboardNow(), { files: [path.join(folder, 'photo.jpg')], image: '30x60' });
    } finally {
      if (files) putFilesBack();
      else if (before) await app.evaluate(async ({ clipboard }, s) => { await clipboard.writeText(s); }, before);
    }
    ok('Copy puts a received photo on the clipboard, as a file and as a picture the right way up');
  } else console.log('skip the Copy check: the clipboard holds something this test could not put back');
  assert.equal(await win.evaluate(() => window.zaphopDesktop.copyFiles(['C:\\Windows\\win.ini'])), false);
  ok('the page cannot copy files from outside the received folder');
  for (const width of [380, 1120]) {
    await app.evaluate(({ BrowserWindow }, w) => BrowserWindow.getAllWindows()[0].setSize(w, 760), width);
    await phone.waitForTimeout(400);
    const { spare, ...fit } = await got.locator('.row').evaluate((row) => {
      const label = [...row.children].find((b) => /^Cop/.test(b.textContent)).lastChild, was = label.data;
      label.data = 'Copied'; // the widest it gets
      const boxes = [...row.children].map((b) => b.getBoundingClientRect());
      const r = { wrapped: boxes.filter((b) => b.top >= boxes[0].bottom).length, over: row.scrollWidth - row.clientWidth, spare: Math.round(row.clientWidth - boxes.reduce((n, b) => n + b.width, 0)) };
      label.data = was;
      return r;
    });
    console.log(`     ${width}px window: ${spare}px left for gaps`);
    assert.deepEqual(fit, { wrapped: 0, over: 0 }, `buttons at ${width}px`);
  }
  ok('the file buttons stay on one line');

  await app.evaluate(({ app: a }, p) => { a.emit('second-instance', {}, ['ZapHop.exe', '--send', p]); }, gift);
  await phone.locator('.feed .in', { hasText: 'sent from explorer.txt' }).getByRole('button', { name: 'Save' }).waitFor({ timeout: 20000 });
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].hide());
  ok('the "Send to" menu sends a file');

  if (!quiet) {
  const info = await win.evaluate(() => window.zaphopDesktop.offline.start());
  const base = info.url.replace(/\/\/[^:]+/, '//127.0.0.1');
  ok('no-internet page starts', info.ssid ? `(own Wi-Fi: ${info.ssid})` : '(no own Wi-Fi network on this laptop)');
  assert.match(await (await fetch(base)).text(), /Connected to your laptop/);
  assert.equal((await fetch(base.replace(/\/[^/]+\/$/, '/wrong/'))).status, 404);
  const up = await fetch(`${base}file?name=${encodeURIComponent('..\\..\\evil.txt')}`, { method: 'POST', body: 'x'.repeat(5000) });
  assert.equal(up.status, 200);
  assert.ok(fs.existsSync(path.join(folder, 'evil.txt')));
  await win.evaluate(() => window.zaphopDesktop.offline.publish('from laptop'));
  assert.equal((await (await fetch(`${base}latest`)).json()).text, 'from laptop');
  await win.evaluate(() => window.zaphopDesktop.offline.stop());
  ok('no-internet page sends, receives and refuses strangers');
  }
  console.log('\nAll desktop checks passed.');
} catch (e) {
  await phone.screenshot({ path: '.shots/fail-desk-phone.png' }).catch(() => {});
  console.error('FAILED', e.message, '\n', (await win.locator('body').innerText().catch(() => '')).slice(0, 600)); process.exitCode = 1;
} finally {
  if (quiet) { /* put back right after copying */ }
  else if (files) console.log(`put ${putFilesBack()} copied file(s) back on the clipboard`);
  else if (restorable) await app.evaluate(async ({ clipboard }, s) => { if (s) await clipboard.writeText(s); else await clipboard.clear(); }, kept).catch(() => {});
  for (const [p, url] of [[win, 'app://zaphop/index.html#/app/settings'], [phone, `${BASE}/app/settings`]]) {
    try {
      await p.goto(url); await p.getByRole('button', { name: 'Reset this device' }).click({ timeout: 5000 });
      await p.getByRole('button', { name: 'Erase and sign out?' }).click(); await p.waitForTimeout(1200);
    } catch { /* already gone */ }
  }
  await browser.close();
  await app.evaluate(({ app: a }) => a.exit(0)).catch(() => {});
  if (!hadEntry) fs.rmSync(entry, { force: true });
  setTimeout(() => { fs.rmSync(data, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); process.exit(); }, 1500);
}
