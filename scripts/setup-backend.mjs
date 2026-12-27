// One-time backend setup: auth settings, web push keys and the owner code.
// Safe to run again; existing keys and codes are kept.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { root, sql, supabaseAdmin } from './env.mjs';

const site = process.env.SITE_URL ?? 'https://zaphop.netlify.app';
const secrets = path.join(root, '.secrets');
fs.mkdirSync(secrets, { recursive: true });
const keep = (name, make) => {
  const f = path.join(secrets, name);
  if (!fs.existsSync(f)) fs.writeFileSync(f, make());
  return fs.readFileSync(f, 'utf8').trim();
};

const vapid = JSON.parse(keep('vapid.json', () => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const priv = privateKey.export({ format: 'jwk' });
  const pub = publicKey.export({ format: 'jwk' });
  const raw = Buffer.concat([Buffer.from([4]), Buffer.from(pub.x, 'base64url'), Buffer.from(pub.y, 'base64url')]);
  return JSON.stringify({ publicKey: raw.toString('base64url'), privateKey: priv.d });
}));

await supabaseAdmin('/secrets', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify([
    { name: 'VAPID_PUBLIC_KEY', value: vapid.publicKey },
    { name: 'VAPID_PRIVATE_KEY', value: vapid.privateKey },
    { name: 'SITE_URL', value: site },
  ]),
});
await sql(`insert into zap.config(key, value) values ('vapid_key', '"${vapid.publicKey}"')
           on conflict (key) do update set value = excluded.value`);

await supabaseAdmin('/config/auth', {
  method: 'PATCH',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({
    site_url: site,
    uri_allow_list: `${site}/**,http://localhost:5173/**`,
    // Supabase's built-in mailer only reaches project members, so sign-up
    // must not wait for a confirmation email until real SMTP is configured.
    mailer_autoconfirm: true,
    password_min_length: 8,
  }),
});

const [{ claimed }] = await sql('select exists (select 1 from zap.profiles where is_owner) as claimed');
if (!claimed) {
  const code = keep('owner-code.txt', () => crypto.randomBytes(15).toString('hex'));
  const hash = crypto.createHash('sha256').update(code).digest('hex');
  await sql(`insert into zap.owner_claim(hash) values ('\\x${hash}') on conflict do nothing`);
  console.log('owner code saved in .secrets/owner-code.txt');
}
console.log('backend configured');
