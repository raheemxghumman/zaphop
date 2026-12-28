/**
 * Puts the website on Netlify in ONE deploy. Every deploy costs credits, so this
 * checks the build first and refuses to run without --yes.
 */
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { zipSync } from 'fflate';
import { root } from './env.mjs';

const NAME = 'zaphop';
const dist = path.join(root, 'apps/web/dist');
const token = process.env.NETLIFY_AUTH_TOKEN ?? process.env.NETLIFY_TOKEN;
if (!token) throw new Error('NETLIFY_AUTH_TOKEN is missing from .env.local');

const netlify = async (route, init = {}) => {
  const res = await fetch(`https://api.netlify.com/api/v1${route}`, { ...init, headers: { Authorization: `Bearer ${token}`, ...init.headers } });
  const body = await res.text();
  if (!res.ok) throw new Error(`Netlify ${res.status}: ${body.slice(0, 300)}`);
  return JSON.parse(body);
};

execSync('npm run build', { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] });
const files = {};
for (const f of fs.readdirSync(dist, { recursive: true })) {
  const full = path.join(dist, f);
  if (fs.statSync(full).isFile()) files[f.replaceAll('\\', '/')] = fs.readFileSync(full);
}
for (const must of ['index.html', '_redirects', '_headers', 'sw.js', 'og.png', 'manifest.webmanifest', 'assetlinks.json']) {
  if (!files[must]) throw new Error(`The build is missing ${must}`);
}
// Netlify silently drops files whose path starts with a dot.
const dropped = Object.keys(files).filter((f) => f.split('/').some((part) => part.startsWith('.')));
if (dropped.length) throw new Error(`Netlify would skip ${dropped.join(', ')}`);
const zip = zipSync(files);
console.log(`Build is complete: ${Object.keys(files).length} files, ${(zip.length / 1e6).toFixed(1)} MB zipped`);

const mine = (await netlify(`/sites?name=${NAME}&filter=all`)).find((s) => s.name === NAME);
console.log(mine ? `Site: ${mine.ssl_url}` : `Site ${NAME} does not exist yet`);
if (!process.argv.includes('--yes')) { console.log('Nothing deployed. Add --yes to deploy once.'); process.exit(); }

const site = mine ?? await netlify('/sites', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: NAME }) });
let d = await netlify(`/sites/${site.id}/deploys`, { method: 'POST', headers: { 'content-type': 'application/zip' }, body: zip });
while (!['ready', 'error'].includes(d.state)) { await new Promise((r) => setTimeout(r, 2000)); d = await netlify(`/deploys/${d.id}`); }
if (d.state === 'error') throw new Error(d.error_message);
const seen = await fetch(site.ssl_url);
console.log(seen.ok ? `Live at ${site.ssl_url}` : `Deployed, but visitors get ${seen.status}. Check the access settings of the site.`);
