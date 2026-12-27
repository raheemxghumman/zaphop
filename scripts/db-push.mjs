// Applies any files in supabase/migrations that have not run yet.
// Each file runs in one transaction, so a failure changes nothing.
import fs from 'node:fs';
import path from 'node:path';
import { root, sql } from './env.mjs';

await sql(`create schema if not exists zap_meta;
  create table if not exists zap_meta.migrations (name text primary key, applied_at timestamptz default now());
  revoke all on schema zap_meta from public, anon, authenticated;`);
const done = new Set((await sql('select name from zap_meta.migrations')).map((r) => r.name));
const dir = path.join(root, 'supabase/migrations');

for (const name of fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
  if (done.has(name)) continue;
  const body = fs.readFileSync(path.join(dir, name), 'utf8');
  await sql(`begin;\n${body}\ninsert into zap_meta.migrations(name) values ('${name}');\ncommit;`);
  console.log('applied', name);
}
console.log('database is up to date');
