// Presses everything interactive on the landing page. BASE defaults to the dev server.
import { chromium } from 'playwright';
const BASE = process.env.BASE ?? 'http://localhost:5173';
const b = await chromium.launch();
let bad = 0;
await Promise.all([{ width: 1440, height: 900 }, { width: 390, height: 844, touch: true }].map(async ({ touch, ...viewport }) => {
  const p = await (await b.newContext({ viewport, hasTouch: !!touch, isMobile: !!touch, serviceWorkers: 'block' })).newPage();
  const at = `${viewport.width}px`;
  const errors = []; p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const check = async (name, f) => { try { await f(); console.log('ok  ', at, name); } catch (e) { bad++; console.log('FAIL', at, name, e.message.split('\n')[0]); } };
  await p.goto(BASE);
  await check('tapping the phone fills the laptop', async () => { await p.locator('[data-at=from-code]').click(); await p.locator('[data-at=to-code].full', { hasText: '2846#' }).waitFor({ timeout: 6000 }); });
  await check('typing on the laptop reaches the phone', async () => { await p.getByLabel('Type something for the phone').fill('On my way'); await p.getByLabel('Send to the phone').click(); await p.locator('.island', { hasText: 'On my way' }).waitFor({ timeout: 4000 }); await p.waitForTimeout(500); if (viewport.width > 1000) await p.screenshot({ path: '.shots/reply.png' }); });
  await check('device picker changes the steps', async () => { await p.getByRole('radiogroup', { name: 'First device' }).getByRole('radio', { name: 'Android' }).click(); await p.locator('.lane h3', { hasText: /Android\s*Windows/ }).waitFor({ timeout: 3000 }); });
  await check('file routes switch', async () => { await p.getByRole('radio', { name: /The other device is off/ }).click(); await p.getByText('Laptop, off').waitFor({ timeout: 3000 }); await p.waitForTimeout(700); await p.locator('.ways').screenshot({ path: `.shots/ways-${viewport.width}.png` }); });
  await check('team demo sends to the chosen people', async () => { await p.getByRole('checkbox', { name: /Sam/ }).click(); await p.getByRole('button', { name: 'Send to 3' }).click(); await p.waitForFunction(() => document.querySelectorAll('.tick.got').length === 3, null, { timeout: 5000 }); });
  await check('theme switches', async () => { await p.getByRole('button', { name: 'Use dark theme' }).click(); await p.waitForFunction(() => document.documentElement.dataset.theme === 'dark', null, { timeout: 3000 }); });
  await check('nothing scrolls sideways', async () => { const w = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (w > 0) throw new Error(`${w}px too wide`); });
  await check('no errors in the console', async () => { if (errors.length) throw new Error(errors[0]); });
}));
await b.close(); process.exitCode = bad ? 1 : 0;
