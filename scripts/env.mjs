// Loads .env.local for the deploy scripts without adding a dependency.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const file = path.join(root, '.env.local');
if (fs.existsSync(file)) {
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}

export function need(name) {
  if (!process.env[name]) throw new Error(`${name} is missing. Add it to .env.local (see .env.example).`);
  return process.env[name];
}

/** Calls the Supabase management API for this project. */
export async function supabaseAdmin(route, init = {}) {
  const res = await fetch(`https://api.supabase.com/v1/projects/${need('SUPABASE_PROJECT_REF')}${route}`, {
    ...init,
    headers: { Authorization: `Bearer ${need('SUPABASE_ACCESS_TOKEN')}`, ...init.headers },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${route} ${res.status}: ${text}`);
  return text ? JSON.parse(text) : null;
}

export const sql = (query) =>
  supabaseAdmin('/database/query', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query }),
  });
