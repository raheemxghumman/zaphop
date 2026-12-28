// The real Windows app, hidden, paired with a browser. Needs: npm run dev, npm run web -w @zaphop/desktop
// Uses the system clipboard, and puts text or copied files back afterwards.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron, chromium } from 'playwright';
import JSZip from 'jszip';
import sharp from 'sharp';
import { clipboardNow, copiedFiles as files, putFilesBack } from './clipboard.mjs';
import { root } from './env.mjs';

const BASE = process.env.BASE ?? 'http://localhost:5173';
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'zaphop-desktop-'));
// IN_USE=1: somebody is working on this laptop with their own ZapHop running. It would pass test
// texts on to their phone, so those checks and the Wi-Fi network are left out.
// ISOLATED=1 (npm run test:desktop:own) brings the clipboard checks back, on a separate clipboard.
const quiet = !!process.env.IN_USE, isolated = !!process.env.ISOLATED;
const folder = path.join(data, 'received');
fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ folder, toldAboutTray: true, paused: quiet && !isolated }));
const ok = (n, x = '') => console.log(`ok   ${n} ${x}`);
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const gift = path.join(data, 'sent from explorer.txt');
fs.writeFileSync(gift, 'hello from the Send to menu');

// Showing a notification makes Electron add itself to the Start menu. Not left behind, unless it was there.
const entry = path.join(process.env.APPDATA, 'Microsoft/Windows/Start Menu/Programs/Electron.lnk');
const hadEntry = fs.existsSync(entry);

const app = await _electron.launch({
  executablePath: path.join(root, 'node_modules/electron/dist/electron.exe'),
  args: [path.join(root, 'apps/desktop'), ...(isolated ? [] : ['--hidden'])], env: { ...process.env, ZAPHOP_DATA: data, ZAPHOP_HOST: '127.0.0.1' },
});
const win = await app.firstWindow();
win.on('pageerror', (e) => console.log('APP ERROR', e.message));
win.on('console', (m) => m.type() === 'error' && console.log('APP', m.text()));
const formats = await app.evaluate(async ({ clipboard }) => (await clipboard.read()).flatMap((i) => i.types));
const restorable = isolated || !!files || formats.every((f) => /^text\//.test(f));
if (isolated) console.log('     separate clipboard, holding:', formats.join(', ') || 'nothing');
const textOnly = restorable && (!quiet || isolated);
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
  await row.getByRole('button', { name: 'View', exact: true }).waitFor({ timeout: 30000 });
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

  // Several files at once: a folder view, previews, and copying one at a time.
  const maker = await browser.newPage();
  await maker.setContent('<h1>Quarterly report</h1><p>Selectable words in a PDF.</p><div style="break-before:page">Second page</div>');
  const pdf = await maker.pdf({ format: 'A4' });
  const zip = new JSZip();
  zip.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  zip.file('_rels/.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  zip.file('word/document.xml', '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Dear landlord, the tap drips.</w:t></w:r></w:p><w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>');
  const picture = (w, h, c) => sharp({ create: { width: w, height: h, channels: 3, background: c } }).png().toBuffer();
  await phone.locator('input[type=file]').setInputFiles([
    { name: 'one.png', mimeType: 'image/png', buffer: await picture(80, 40, '#1fa468') }, { name: 'two.png', mimeType: 'image/png', buffer: await picture(50, 90, '#3d6bff') },
    { name: 'report.pdf', mimeType: 'application/pdf', buffer: pdf }, { name: 'letter.docx', mimeType: 'application/octet-stream', buffer: await zip.generateAsync({ type: 'nodebuffer' }) },
    { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('<b>plain</b> notes, zażółć') }, { name: 'backup.zip', mimeType: 'application/zip', buffer: crypto.randomBytes(900) },
    { name: 'scan.tiff', mimeType: 'image/tiff', buffer: await sharp({ create: { width: 300, height: 200, channels: 3, background: '#7a4dff' } }).tiff().toBuffer() }]);
  await win.locator('.feed .in', { hasText: '7 files' }).getByRole('button', { name: 'View' }).click({ timeout: 20000 });
  const view = win.locator('dialog.viewer');
  await view.locator('.files li').nth(6).waitFor();
  await win.waitForFunction(() => { const i = [...document.querySelectorAll('.files img')]; return i.length === 3 && i.every((x) => x.naturalWidth > 0); }, null, { timeout: 8000 });
  ok('several files open like a folder, with pictures');
  const shot = async (name) => { if (isolated) await win.screenshot({ path: `.shots/view-${name}.png`, timeout: 8000 }).catch((e) => console.log('     no picture:', e.message.split('\n')[0])); };
  await shot('folder');
  if (restorable && (!quiet || isolated)) {
    const all = ['one.png', 'two.png', 'report.pdf', 'letter.docx', 'notes.txt', 'backup.zip', 'scan.tiff'].map((n) => path.join(folder, n));
    const item = view.locator('.files li', { hasText: 'two.png' });
    await item.getByRole('button', { name: 'Copy' }).click(); await item.getByRole('button', { name: 'Copied' }).waitFor({ timeout: 8000 });
    assert.deepEqual(clipboardNow(), { files: [all[1]], image: '50x90' });
    await view.getByRole('button', { name: 'Copy all' }).click(); await view.locator('header').getByRole('button', { name: 'Copied' }).waitFor({ timeout: 8000 });
    assert.deepEqual(clipboardNow(), { files: all, image: '' });
    await view.getByRole('button', { name: 'Copy paths' }).click(); await win.waitForTimeout(600);
    assert.equal(await app.evaluate(async ({ clipboard }) => await clipboard.readText()), all.map((p) => `"${p}"`).join(' '));
    await phone.waitForTimeout(1500); assert.equal(await phone.getByText('backup.zip"').count(), 0); // paths stay on the laptop
    ok('one file can be copied by itself, all of them together, or their paths as text');
  }
  await view.getByRole('button', { name: 'View one.png' }).click();
  await win.waitForFunction(() => document.querySelector('.viewer-picture img')?.naturalWidth === 80, null, { timeout: 8000 });
  await win.keyboard.press('ArrowRight'); await view.getByRole('heading', { name: 'two.png' }).waitFor({ timeout: 4000 });
  await win.keyboard.press('ArrowRight');
  await view.locator('.textLayer', { hasText: 'Selectable words in a PDF' }).waitFor({ timeout: 15000 });
  const ink = await view.locator('.pdf-page canvas').first().evaluate((c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 128) n++; return n; });
  assert.ok(ink > 200, `the PDF page is blank (${ink})`); assert.equal(await view.locator('.pdf-page').count(), 2);
  const shape = await view.locator('.pdf-page').first().evaluate((e) => e.offsetHeight / e.offsetWidth); assert.ok(Math.abs(shape - 1.414) < 0.02, `page one is ${shape.toFixed(2)} times as high as wide`);
  await shot('pdf');
  await win.keyboard.press('ArrowRight');
  await win.waitForFunction(() => document.querySelector('.word-page')?.shadowRoot?.textContent.includes('Dear landlord, the tap drips.'), null, { timeout: 8000 });
  await shot('word');
  await win.keyboard.press('ArrowRight'); assert.equal(await view.locator('.viewer-text pre').textContent({ timeout: 8000 }), '<b>plain</b> notes, zażółć');
  await win.keyboard.press('ArrowRight'); await view.getByText('ZIP files can’t be shown here').waitFor({ timeout: 4000 });
  await win.keyboard.press('ArrowRight'); await win.waitForFunction(() => { const i = document.querySelector('.viewer-picture img'); return i?.naturalWidth > 100 && i.src.startsWith('data:'); }, null, { timeout: 8000 });
  ok('pictures, PDF, Word, text and TIFF files show inside the app');
  assert.equal(await win.evaluate(() => window.zaphopDesktop.fileUrl('C:\\Windows\\win.ini')), null);
  fs.rmSync(path.join(folder, 'one.png'));
  await win.keyboard.press('ArrowRight'); await view.getByText('This file was moved or deleted').waitFor({ timeout: 4000 });
  await win.keyboard.press('Escape'); await view.locator('.files').waitFor({ timeout: 4000 });
  await win.keyboard.press('Escape'); await view.waitFor({ state: 'detached', timeout: 4000 });
  ok('files outside the folder stay private, missing ones say so, and Esc steps back');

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
