// End-to-end check of the web app: two separate browsers against the live backend.
// Usage: npm run dev, then node scripts/test-web.mjs
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://localhost:5173';
const shots = process.argv.includes('--shots');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zaphop-test-'));
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const make = (name, size) => { const p = path.join(tmp, name); const b = crypto.randomBytes(size); fs.writeFileSync(p, b); return { p, sha: sha(b), size }; };
const ok = (name, extra = '') => console.log(`ok   ${name} ${extra}`);

const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const open = async (opts) => {
  const ctx = await browser.newContext({ acceptDownloads: true, ...opts });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
  page.on('console', (m) => m.type() === 'error' && console.log('CONSOLE', m.text()));
  return page;
};
const snap = (p, name) => shots && p.screenshot({ path: `.shots/${name}.png` });
const save = async (page, row) => {
  const [d] = await Promise.all([page.waitForEvent('download'), row.getByRole('button', { name: 'Save' }).click()]);
  return sha(fs.readFileSync(await d.path()));
};

const laptop = await open({ viewport: { width: 1280, height: 800 }, permissions: ['clipboard-read', 'clipboard-write'] });
const phone = await open({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, permissions: ['clipboard-read', 'clipboard-write'] });
const pages = [laptop, phone];
try {
  await laptop.goto(`${BASE}/app`);
  await snap(laptop, 'welcome');
  await laptop.getByLabel('Name of this device').fill('Test laptop');
  await laptop.getByRole('button', { name: 'Start hopping' }).click();
  await laptop.getByRole('button', { name: 'Add your other device' }).click();
  await laptop.waitForFunction(() => /[A-Z0-9]{3} [A-Z0-9]{3}/.test(document.querySelector('[data-testid=code]')?.textContent ?? ''));
  const code = (await laptop.getByTestId('code').textContent()).replace(/\W/g, '');
  await snap(laptop, 'pair-d');

  // The phone follows the scanned link.
  await phone.goto(`${BASE}/join/${code}`);
  await phone.getByLabel('Name of this device').fill('Test phone');
  await phone.getByRole('button', { name: 'Start hopping' }).click();
  await phone.getByRole('button', { name: /it’s mine/ }).click();
  await laptop.getByRole('radio', { name: /Test phone/ }).waitFor();
  await phone.getByRole('radio', { name: /Test laptop/ }).waitFor();
  ok('two new devices pair with a scanned code');
  await phone.waitForTimeout(1500);

  let t = Date.now();
  await laptop.getByLabel('Text to send').fill('Meet at 6, gate 14 🐇');
  await laptop.keyboard.press('Enter');
  await phone.locator('.feed .in', { hasText: 'gate 14' }).waitFor({ timeout: 15000 });
  ok('text arrives', `${Date.now() - t} ms`);
  await laptop.waitForTimeout(350); await snap(laptop, 'home-d'); await snap(phone, 'home-m');

  await phone.bringToFront();
  await phone.getByLabel('Text to send').fill('https://example.com/menu');
  await phone.getByRole('button', { name: 'Send', exact: true }).click();
  await laptop.locator('.feed .in a', { hasText: 'example.com/menu' }).waitFor({ timeout: 15000 });
  ok('text goes back, and links are clickable');

  // Without internet, text waits. It goes out once, by itself.
  await phone.context().setOffline(true);
  await phone.locator('.link-state', { hasText: 'No internet' }).waitFor({ timeout: 5000 });
  await phone.getByLabel('Text to send').fill('Written in the lift');
  await phone.getByRole('button', { name: 'Send', exact: true }).click();
  await phone.locator('.feed .out', { hasText: 'Written in the lift' }).getByText('Sends by itself').waitFor({ timeout: 15000 });
  assert.equal(await laptop.getByText('Written in the lift').count(), 0);
  await snap(phone, 'waiting-m');
  t = Date.now();
  await phone.context().setOffline(false);
  await laptop.locator('.feed .in', { hasText: 'Written in the lift' }).waitFor({ timeout: 20000 });
  ok('text written without internet is sent when it returns', `${Date.now() - t} ms`);
  await phone.waitForTimeout(4500);
  assert.equal(await laptop.locator('.feed .in', { hasText: 'Written in the lift' }).count(), 1);
  assert.equal(await phone.getByText('Sends by itself').count(), 0);

  // Larger than the relay allows, so it can only have gone directly.
  const big = make('holiday video.mp4', 80 * 1024 * 1024);
  const small = make('notes.pdf', 300_000);
  t = Date.now();
  await laptop.locator('input[type=file]').setInputFiles([big.p, small.p]);
  const row = phone.locator('.feed .in', { hasText: '2 files' });
  await row.getByRole('progressbar').waitFor({ timeout: 15000 });
  await snap(laptop, 'moving-d'); await snap(phone, 'moving-m');
  await row.getByRole('button', { name: 'Save' }).waitFor({ timeout: 60000 });
  ok('80 MB goes directly between the browsers', `${((big.size / 1e6) / ((Date.now() - t) / 1000)).toFixed(1)} MB/s, ${await row.locator('small').first().textContent()}`);
  const got = [];
  phone.on('download', (d) => got.push(d));
  await row.getByRole('button', { name: 'Save' }).click();
  await assertEventually(() => got.length === 2);
  const sums = await Promise.all(got.map(async (d) => sha(fs.readFileSync(await d.path()))));
  assert.deepEqual(sums.sort(), [big.sha, small.sha].sort());
  ok('both files are identical after the trip');

  // Phone closed: the file waits, encrypted, and arrives when it opens again.
  await phone.goto('about:blank');
  const later = make('boarding pass.png', 700_000);
  await laptop.locator('input[type=file]').setInputFiles(later.p);
  await laptop.locator('.feed .out', { hasText: 'boarding pass' }).getByText('by relay').waitFor({ timeout: 45000 });
  await phone.goto(`${BASE}/app`);
  const late = phone.locator('.feed .in', { hasText: 'boarding pass' });
  await late.getByRole('button', { name: 'Save' }).waitFor({ timeout: 25000 });
  assert.equal(await save(phone, late), later.sha);
  ok('a file for a closed device arrives when it opens');

  await laptop.bringToFront();
  await laptop.getByRole('button', { name: 'One-time link' }).click();
  await laptop.getByLabel('Text for the link').fill('The door code is 4417');
  await laptop.getByRole('button', { name: 'Make the link' }).click();
  const link = await laptop.locator('.linkbox').textContent({ timeout: 15000 });
  await snap(laptop, 'link-d');
  const guest = await open({ viewport: { width: 393, height: 852 } });
  await guest.goto(link);
  await guest.getByRole('button', { name: 'Open it' }).click();
  await guest.getByText('The door code is 4417').waitFor({ timeout: 15000 });
  await guest.goto('about:blank'); await guest.goto(link);
  await guest.getByText('This link is used up').waitFor({ timeout: 15000 });
  ok('a one-time link opens exactly once');
  await laptop.keyboard.press('Escape');

  for (const [route, name] of [['people', 'people'], ['settings', 'settings'], ['iphone', 'iphone']]) {
    if (shots) for (const [p, k] of [[laptop, 'd'], [phone, 'm']]) { await p.goto(`${BASE}/app/${route}`); await p.waitForTimeout(900); await snap(p, `${name}-${k}`); }
  }
  // Lost phone: removing it signs it out at once.
  await phone.goto(`${BASE}/app`); await phone.getByLabel('Text to send').waitFor(); await phone.waitForTimeout(1500);
  await laptop.goto(`${BASE}/app/people`);
  await laptop.getByRole('button', { name: 'Remove' }).click();
  await laptop.getByRole('button', { name: 'Sign it out?' }).click();
  await phone.getByRole('button', { name: 'Start hopping' }).waitFor({ timeout: 60000 });
  ok('a removed device is signed out');
  console.log('\nAll web checks passed.');
} catch (e) {
  await Promise.all(pages.map((p, i) => p.screenshot({ path: `.shots/fail-${i}.png` }).catch(() => {})));
  console.error('FAILED', e.message);
  process.exitCode = 1;
} finally {
  // Leave nothing behind in the live database.
  await Promise.all(pages.map(async (p) => {
    try {
      await p.goto(`${BASE}/app/settings`);
      await p.getByRole('button', { name: 'Reset this device' }).click({ timeout: 4000 });
      await p.getByRole('button', { name: 'Erase and sign out?' }).click();
      await p.waitForTimeout(1200);
    } catch { /* already signed out */ }
  }));
  await browser.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}

async function assertEventually(test, ms = 20000) {
  const end = Date.now() + ms;
  while (!test()) { if (Date.now() > end) throw new Error('timed out'); await new Promise((r) => setTimeout(r, 100)); }
}
