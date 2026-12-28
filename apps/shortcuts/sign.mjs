/** Signs the built Shortcuts and puts them on the website. They contain nothing private. */
import fs from 'node:fs';
import './build.mjs';
const out = '../web/public/shortcuts';
fs.mkdirSync(out, { recursive: true });
await Promise.all(fs.readdirSync('unsigned').map(async (f) => {
  const name = f.replace('.plist', '');
  const res = await fetch('https://hubsign.routinehub.services/sign', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ shortcutName: name, shortcut: fs.readFileSync(`unsigned/${f}`, 'utf8') }),
  });
  const data = Buffer.from(await res.arrayBuffer());
  if (!res.ok || data.subarray(0, 4).toString() !== 'AEA1') throw new Error(`${name}: signing failed (${res.status})`);
  fs.writeFileSync(`${out}/${name}.shortcut`, data);
  console.log('Signed', name, data.length);
}));
