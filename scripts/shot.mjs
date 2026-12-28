// Developer helper: screenshots of a page at phone and desktop size.
// node scripts/shot.mjs app/iphone name [dark] [full]
import { chromium } from 'playwright';
const [route, name, ...flags] = process.argv.slice(2);
const seen = new Set();
const b = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
await Promise.all([['m', 393, 852, 2], ['d', 1440, 900, 1]].map(async ([k, width, height, scale]) => {
  const p = await b.newPage({ viewport: { width, height }, deviceScaleFactor: scale, colorScheme: flags.includes('dark') ? 'dark' : 'light', hasTouch: k === 'm', isMobile: k === 'm' });
  p.on('pageerror', (e) => console.log(k, 'ERROR', e.message)); p.on('console', (m) => m.type() === 'error' && !seen.has(m.text()) && seen.add(m.text()) && console.log(k, m.text()));
  await p.goto((process.env.BASE ?? 'http://localhost:5173') + '/' + route); await p.waitForTimeout(3300);
  if (flags.includes('full')) { await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 500) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 90)); } scrollTo(0, 0); }); await p.waitForTimeout(500); }
  await p.screenshot({ path: `.shots/${name}-${k}.png`, fullPage: flags.includes('full') });
}));
await b.close();
