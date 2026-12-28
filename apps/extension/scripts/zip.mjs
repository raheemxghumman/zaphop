// Packs dist/ into release/ZapHop-Extension.zip.
import fs from 'node:fs';
import path from 'node:path';
import { zipSync } from 'fflate';
const files = {};
for (const f of fs.readdirSync('dist', { recursive: true })) {
  const full = path.join('dist', f);
  if (fs.statSync(full).isFile()) files[`ZapHop-Extension/${f.replaceAll('\\', '/')}`] = fs.readFileSync(full);
}
fs.mkdirSync('release', { recursive: true });
fs.writeFileSync('release/ZapHop-Extension.zip', zipSync(files, { level: 9 }));
console.log('release/ZapHop-Extension.zip', (fs.statSync('release/ZapHop-Extension.zip').size / 1e3).toFixed(0), 'KB');
