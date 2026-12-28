// Takes the README's screenshot from the running dev server.
import { chromium } from 'playwright';
const BASE = 'http://localhost:5173';
const b = await chromium.launch();
const page = async (o) => (await b.newContext(o)).newPage();
const a = await page({ viewport: { width: 1240, height: 720 }, deviceScaleFactor: 2 });
const c = await page({ viewport: { width: 400, height: 800 } });
const d = await page({ viewport: { width: 400, height: 800 }, userAgent: 'Mozilla/5.0 (Linux; Android 16) Chrome/143 Mobile' });
const reset = async (p) => { await p.goto(`${BASE}/app/settings`); await p.getByRole('button', { name: 'Reset this device' }).click({ timeout: 5000 }); await p.getByRole('button', { name: 'Erase and sign out?' }).click(); await p.waitForTimeout(900); };
try {
  await a.goto(`${BASE}/app`);
  await a.getByLabel('Name of this device').fill('Work laptop');
  await a.getByRole('button', { name: 'Start hopping' }).click();
  for (const [p, name] of [[c, 'Home PC'], [d, 'My phone']]) {
    await a.getByRole('button', { name: /Add (your other )?device/ }).first().click();
    await a.waitForFunction(() => /[A-Z0-9]{3} [A-Z0-9]{3}/.test(document.querySelector('[data-testid=code]')?.textContent ?? ''));
    await p.goto(`${BASE}/join/${(await a.getByTestId('code').textContent()).replace(/\W/g, '')}`);
    await p.getByLabel('Name of this device').fill(name);
    await p.getByRole('button', { name: 'Start hopping' }).click();
    await p.getByRole('button', { name: /it’s mine/ }).click();
    await p.getByLabel('Text to send').waitFor();
    await a.waitForTimeout(1500);
    if (await a.locator('dialog[open]').count()) await a.keyboard.press('Escape');
  }
  const say = async (p, t) => { await p.getByLabel('Text to send').fill(t); await p.getByRole('button', { name: 'Send', exact: true }).click(); await a.waitForTimeout(1300); };
  await say(d, 'https://en.wikipedia.org/wiki/Clipboard_(computing)');
  await d.locator('input[type=file]').setInputFiles({ name: 'Boarding pass.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(1_840_000, 7) });
  await a.waitForTimeout(3500);
  await say(a, 'Gate changed to B14, boarding 18:40');
  await a.waitForTimeout(6000);
  await a.screenshot({ path: 'docs/images/app.png' });
} finally { for (const p of [a, c, d]) await reset(p).catch(() => {}); await b.close(); }
