// Accounts, workspaces and the owner dashboard, in real browsers.
// Usage: npm run dev, then node scripts/test-accounts.mjs [--shots]
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { chromium } from 'playwright';
import { sql } from './env.mjs';

const BASE = process.env.BASE ?? 'http://localhost:5173';
const shots = process.argv.includes('--shots');
const ok = (n) => console.log(`ok   ${n}`);
const email = `zaphop-test-${crypto.randomBytes(5).toString('hex')}@example.com`;
const password = crypto.randomBytes(9).toString('base64url');
const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const open = async (o = {}) => {
  const p = await (await browser.newContext({ viewport: { width: 1280, height: 850 }, permissions: ['clipboard-read', 'clipboard-write'], ...o })).newPage();
  p.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
  return p;
};
const start = async (p, name) => {
  await p.goto(`${BASE}/app`);
  await p.getByLabel('Name of this device').fill(name);
  await p.getByRole('button', { name: 'Start hopping' }).click();
  await p.getByLabel('Text to send').waitFor();
};
const [a, b, c] = await Promise.all([open(), open({ colorScheme: 'dark' }), open()]);
try {
  await Promise.all([start(a, 'T-Laptop'), start(c, 'T-Friend')]);
  await a.goto(`${BASE}/app/settings`);
  const form = a.locator('section', { hasText: 'Account optional' });
  await form.getByLabel('Your name').fill('Sam');
  await form.getByLabel('Email').fill(email);
  await form.getByLabel('Password').fill(password);
  await form.getByRole('button', { name: 'Create account' }).click();
  await a.getByText(`Sam, ${email}`).waitFor({ timeout: 15000 });
  ok('an account can be created later, from settings');

  await a.goto(`${BASE}/app/people`);
  await a.getByRole('button', { name: 'New workspace' }).click();
  await a.getByLabel('Workspace name').fill('Studio');
  await a.getByRole('button', { name: 'Create and invite' }).click();
  const copy = a.getByRole('button', { name: 'Copy link' });
  await copy.click();
  await a.getByRole('button', { name: 'Copied' }).waitFor();
  const link = await a.evaluate(() => navigator.clipboard.readText());
  await c.goto(link);
  await c.getByLabel('Your name').fill('Noor');
  await c.getByRole('button', { name: 'Join', exact: true }).click();
  await c.getByRole('tab', { name: 'Studio' }).click();
  await c.getByLabel('Text to send').fill('Hello from Noor');
  await c.keyboard.press('Enter');
  await a.goto(`${BASE}/app`);
  await a.getByRole('tab', { name: 'Studio' }).click();
  await a.locator('.feed .in', { hasText: 'Hello from Noor' }).waitFor({ timeout: 20000 });
  ok('a workspace invite works, and text crosses between people');

  // A friend's file must ask first.
  await c.locator('input[type=file]').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: crypto.randomBytes(200_000) });
  await a.getByRole('button', { name: 'Accept' }).click({ timeout: 20000 });
  await a.locator('.feed .in', { hasText: 'logo.png' }).getByRole('button', { name: 'Save' }).waitFor({ timeout: 20000 });
  ok('files from other people wait for an OK');

  // Phone lost, new phone: sign in and everything is back.
  await b.goto(`${BASE}/app`);
  await b.getByRole('button', { name: 'Sign in' }).click();
  await b.getByLabel('Email').fill(email);
  await b.getByLabel('Password').fill(password);
  await b.getByRole('button', { name: 'Sign in' }).last().click();
  await b.getByRole('tab', { name: 'Studio' }).waitFor({ timeout: 20000 });
  await b.getByRole('radio', { name: /T-Laptop/ }).waitFor();
  ok('signing in on a new device brings back devices and workspaces');
  if (shots) { await b.waitForTimeout(1500); await b.screenshot({ path: '.shots/home-dark.png' }); }

  await b.goto(`${BASE}/owner`);
  await b.getByLabel('Owner code').fill('not-the-code');
  await b.getByRole('button', { name: 'Unlock' }).click();
  await b.getByText('wrong or already used').waitFor({ timeout: 15000 });
  ok('the owner dashboard stays shut without the owner code');
  await sql(`update zap.profiles set is_owner = true where user_id = (select id from auth.users where email = '${email}')`);
  await b.reload();
  await b.getByText('devices online now').waitFor({ timeout: 15000 });
  await b.getByText('Since launch').waitFor();
  if (shots) {
    await b.waitForTimeout(500); await b.screenshot({ path: '.shots/owner-dark.png', fullPage: true });
    await a.goto(`${BASE}/owner`); await a.getByText('Since launch').waitFor(); await a.locator('.chart svg').first().hover();
    await a.waitForTimeout(300); await a.screenshot({ path: '.shots/owner-light.png' });
    await a.setViewportSize({ width: 393, height: 852 }); await a.waitForTimeout(300); await a.screenshot({ path: '.shots/owner-m.png' });
    assert.equal(await a.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'owner page scrolls sideways on phones');
  }
  ok('the owner sees live figures');
  console.log('\nAll account checks passed.');
} catch (e) {
  await Promise.all([a, b, c].map((p, i) => p.screenshot({ path: `.shots/fail-acc-${i}.png` }).catch(() => {})));
  console.error('FAILED', e.message); process.exitCode = 1;
} finally {
  await browser.close();
  // Only rows this run created.
  await sql(`delete from zap.spaces where id in (select space_id from zap.members where device_id in (select id from zap.devices where name in ('T-Laptop','T-Friend') or user_id = (select id from auth.users where email = '${email}')));
    delete from zap.devices where name in ('T-Laptop','T-Friend') or user_id = (select id from auth.users where email = '${email}');
    delete from auth.users where email = '${email}';`).catch((e) => console.error('cleanup', e.message));
}
