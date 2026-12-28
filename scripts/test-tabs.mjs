// Switches tabs in every awkward way and checks that the page never stays invisible.
import { chromium, webkit } from 'playwright';
const BASE = process.env.BASE ?? 'http://localhost:5173';
let bad = 0;
const visible = (p) => p.evaluate(() => {
  const v = [...document.querySelectorAll('.screen > .view, .screen > div')], h = document.querySelector('.screen h1, .screen h2');
  const box = h?.getBoundingClientRect(), top = document.querySelector('.side .brand').getBoundingClientRect().bottom;
  let o = 1; for (let e = h; e; e = e.parentElement) o *= +getComputedStyle(e).opacity;
  return { path: location.pathname, views: v.length, opacity: h ? +o.toFixed(2) : -1, fromTop: box ? Math.round(box.top - top) : null };
});
await Promise.all([['chromium', chromium], ['webkit', webkit]].map(async ([name, engine]) => {
  const b = await engine.launch();
  const p = await (await b.newContext({ viewport: { width: 393, height: 760 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' })).newPage();
  try {
    await p.goto(`${BASE}/app`);
    await p.getByRole('button', { name: 'Start hopping' }).click();
    const tab = (n) => p.locator('.side nav a', { hasText: n });
    await tab('Send').waitFor({ timeout: 15000 });
    await p.waitForTimeout(800);
    const settle = async (what) => {
      // A busy computer may fade slowly, which is fine. Staying faded, or ever being invisible, is not.
      const from = Date.now(); let s, lowest = 1;
      const good = () => s.opacity === 1 && s.views === 1 && s.fromTop >= 0;
      do { await p.waitForTimeout(100); s = await visible(p); if (s.opacity >= 0) lowest = Math.min(lowest, s.opacity); } while (!good() && Date.now() - from < 5000);
      const took = Date.now() - from, fine = good() && lowest >= 0.4;
      s.lowest = lowest; if (took > 700) console.log(`     ${name} took ${took} ms`);
      if (!fine) bad++;
      console.log(fine ? 'ok  ' : 'FAIL', name, what, fine ? '' : JSON.stringify(s));
      if (!fine) { await p.locator('.side-end button').click(); await p.waitForTimeout(900); console.log('     after switching the theme:', JSON.stringify(await visible(p))); }
    };
    // Clicks from inside the page, so the gaps are exact.
    const quick = (names, gap) => p.evaluate(async ([list, ms]) => { for (const n of list) { [...document.querySelectorAll('.side nav a')].find((a) => a.textContent.includes(n)).click(); await new Promise((r) => setTimeout(r, ms)); } }, [names, gap]);
    for (const gap of [10, 40, 80, 120, 200]) { await quick(['Settings', 'Send'], gap); await settle(`there and back, ${gap} ms`); }
    for (const gap of [15, 60, 100]) { await quick(['Devices', 'Settings', 'Devices', 'Send'], gap); await settle(`through all tabs, ${gap} ms`); }
    await quick(['Settings'], 500);
    await p.evaluate(() => { (document.scrollingElement.scrollHeight > innerHeight + 20 ? document.scrollingElement : document.querySelector('.screen')).scrollTop = 9999; });
    await p.waitForTimeout(200); await quick(['Send'], 10); await settle('after scrolling down in Settings');
    await quick(['Settings'], 500); await p.goBack(); await settle('back gesture');
    // The bars must stay put while the page scrolls.
    await quick(['Settings'], 500);
    const bars = await p.evaluate(async () => { document.scrollingElement.scrollTo({ top: 9999, behavior: 'instant' }); await new Promise((r) => setTimeout(r, 200)); const at = (q) => document.querySelector(q).getBoundingClientRect(); return { scrolled: scrollY > 50, top: Math.round(at('.side .brand').top), bottom: Math.round(innerHeight - at('.side nav').bottom), wide: document.documentElement.scrollWidth - innerWidth }; });
    const steady = bars.scrolled && bars.top === 0 && bars.bottom === 0 && bars.wide <= 0; if (!steady) bad++;
    console.log(steady ? 'ok  ' : 'FAIL', name, 'the bars stay put', steady ? '' : JSON.stringify(bars));
    await p.screenshot({ path: `.shots/tabs-${name}-scrolled.png` });
    // The landing page must not leave its styles behind.
    await quick(['Send'], 500); await p.locator('.side .brand').click(); await p.locator('.landing').waitFor();
    await p.locator('a[href="/app"]').first().click(); await tab('Send').waitFor(); await settle('coming from the landing page');
    await p.screenshot({ path: `.shots/tabs-${name}-send.png` });
    await quick(['Settings'], 500);
    await p.getByRole('button', { name: 'Reset this device' }).click(); await p.getByRole('button', { name: 'Erase and sign out?' }).click(); await p.waitForTimeout(1200);
  } catch (e) { bad++; console.log('FAIL', name, e.message.split('\n')[0]); }
  await b.close();
}));
process.exitCode = bad ? 1 : 0;
