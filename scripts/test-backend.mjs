// Live test of the real backend. Creates throwaway devices and removes them.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { need, sql } from './env.mjs';

const url = `https://${need('SUPABASE_PROJECT_REF')}.supabase.co`;
const db = createClient(url, need('SUPABASE_ANON_KEY'), { auth: { persistSession: false } });
const rpc = async (name, args) => {
  const { data, error } = await db.rpc(name, args);
  if (error) throw new Error(error.message);
  return data;
};
const hop = async (route, body) => (await fetch(`${url}/functions/v1/hop${route}`, {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
const until = async (fn, ms = 8000) => {
  for (const end = Date.now() + ms; Date.now() < end;) { const v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 50)); }
  throw new Error('timed out');
};
const pass = (name) => console.log('ok  ', name);
const made = [];
const add = async (name, kind, app) => {
  const d = await rpc('zh_register', { p_name: `test ${name}`, p_kind: kind, p_app: app });
  made.push(d.deviceId);
  return { ...d, state: await rpc('zh_state', { p_token: d.token }) };
};

try {
  const [pc, phone, friend] = await Promise.all([add('pc', 'windows', 'desktop'), add('phone', 'iphone', 'web'), add('friend', 'mac', 'web')]);
  assert.equal(pc.state.spaces.length, 1);
  pass('devices register without an account');

  await assert.rejects(rpc('zh_state', { p_token: 'nope' }), /bad_token/);
  await assert.rejects(rpc('zh_shortcut_get', { p_token: pc.token }), /permission denied/);
  const direct = await fetch(`${url}/rest/v1/devices?apikey=${need('SUPABASE_ANON_KEY')}`);
  assert.ok(!direct.ok);
  pass('bad tokens, private functions and tables are refused');

  const { code } = await rpc('zh_invite', { p_token: pc.token });
  assert.equal(await rpc('zh_peek_invite', { p_code: 'ZZZZZZ' }), null);
  const home = await rpc('zh_join', { p_token: phone.token, p_code: code.toLowerCase() });
  assert.equal(await rpc('zh_join', { p_token: friend.token, p_code: code }), null);
  pass('pairing code works once only');

  const events = [];
  await new Promise((ok, no) => db.channel(phone.state.device.inbox)
    .on('broadcast', { event: '*' }, (m) => events.push(m.event))
    .subscribe((s) => (s === 'SUBSCRIBED' ? ok() : s === 'CHANNEL_ERROR' && no(new Error('realtime')))));
  // Realtime may be asleep, in which case its first events are dropped.
  await until(async () => { await rpc('zh_update_device', { p_token: pc.token, p_name: 'test pc' }); await new Promise((r) => setTimeout(r, 600)); return events.includes('peers'); }, 15000);
  const t0 = Date.now();
  await rpc('zh_send', { p_token: pc.token, p_body: 'hello from pc', p_auto: true });
  await until(() => events.includes('item'));
  assert.equal(await rpc('zh_touch', { p_token: phone.token }), 1);
  const items = await rpc('zh_pull', { p_token: phone.token });
  console.log(`     copy to delivery: ${Date.now() - t0} ms`);
  assert.equal(items[0].body, 'hello from pc');
  await rpc('zh_ack', { p_token: phone.token, p_items: [items[0].id] });
  assert.equal((await sql(`select count(*)::int n from zap.items where id='${items[0].id}'`))[0].n, 0);
  pass('text is delivered instantly, then erased from the server');

  const sc = await rpc('zh_shortcut_code', { p_token: phone.token });
  await rpc('zh_send', { p_token: pc.token, p_body: 'for the action button' });
  const again = await rpc('zh_pull', { p_token: phone.token });
  await rpc('zh_ack', { p_token: phone.token, p_items: again.map((i) => i.id) });
  const got = await (await fetch(`${url}/functions/v1/hop/get?code=${sc}`)).json();
  assert.equal(got.text, 'for the action button');
  assert.equal((await (await fetch(`${url}/functions/v1/hop/get?code=${sc}`)).json()).kind, 'none');
  pass('Shortcut "Get" works even if the web app already saw the text');

  const t1 = Date.now();
  await fetch(`${url}/functions/v1/hop/send?code=${sc}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: "from iphone 🐇" }) });
  console.log(`     Shortcut send: ${Date.now() - t1} ms`);
  assert.equal((await rpc('zh_pull', { p_token: pc.token })).at(-1).body, 'from iphone 🐇');
  const photo = crypto.randomBytes(300_000);
  assert.ok((await (await fetch(`${url}/functions/v1/hop/send?code=${sc}`, { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: photo })).json()).ok);
  const file = (await rpc('zh_pull', { p_token: pc.token })).find((i) => i.kind === 'file');
  const link = await hop('/relay/get', { token: pc.token, item: file.id });
  assert.deepEqual(Buffer.from(await (await fetch(link.url)).arrayBuffer()), photo);
  pass('Shortcut "Send" delivers text, emoji and photos');

  await assert.rejects(rpc('zh_signal', { p_token: friend.token, p_to: pc.deviceId, p_payload: {} }), /not_allowed/);
  const ws = await rpc('zh_create_space', { p_token: pc.token, p_name: 'test work', p_person: 'Me' });
  const inv = await rpc('zh_invite', { p_token: pc.token, p_space: ws });
  assert.equal(await rpc('zh_join', { p_token: friend.token, p_code: inv.code, p_person: 'Friend' }), ws);
  await assert.rejects(rpc('zh_send', { p_token: pc.token, p_body: 'secret', p_space: ws, p_auto: true }), /not_allowed/);
  await rpc('zh_send', { p_token: pc.token, p_body: 'on purpose', p_space: ws });
  assert.equal((await rpc('zh_pull', { p_token: friend.token })).length, 1);
  await assert.rejects(rpc('zh_remove', { p_token: friend.token, p_space: ws, p_device: pc.deviceId }), /not_allowed/);
  await assert.rejects(rpc('zh_send', { p_token: friend.token, p_body: 'x', p_space: home }), /not_allowed/);
  pass('workspaces: automatic clipboard blocked, roles enforced');

  const drop = await hop('/drop/begin', { token: pc.token, sealed: 'ciphertext', size: 5 });
  await fetch(drop.url, { method: 'PUT', body: 'abcde' });
  await rpc('zh_drop_commit', { p_token: pc.token, p_code: drop.code });
  assert.equal((await rpc('zh_drop_peek', { p_code: drop.code })).size, 5);
  const take = await hop('/drop/take', { code: drop.code });
  assert.equal(await (await fetch(take.url)).text(), 'abcde');
  assert.equal((await hop('/drop/take', { code: drop.code })).error, 'not_found');
  pass('one-time link opens once');

  const email = `test-${crypto.randomUUID()}@example.com`;
  const auth = createClient(url, need('SUPABASE_ANON_KEY'), { auth: { persistSession: false } });
  const { error } = await auth.auth.signUp({ email, password: crypto.randomUUID() });
  assert.ifError(error);
  try {
    assert.ifError((await auth.rpc('zh_link_account', { p_token: pc.token })).error);
    const fresh = await add('new phone', 'android', 'web');
    assert.ifError((await auth.rpc('zh_link_account', { p_token: fresh.token })).error);
    const s = await rpc('zh_state', { p_token: fresh.token });
    assert.equal(s.spaces.length, 2);
    assert.equal(s.spaces.find((x) => x.kind === 'personal').members.length, 3);
    pass('signing in on a new device restores devices and workspaces');
    assert.match((await auth.rpc('zh_admin_stats')).error.message, /not_allowed/);
    pass('owner dashboard refuses ordinary accounts');
    await rpc('zh_remove', { p_token: fresh.token, p_space: home, p_device: phone.deviceId });
    await assert.rejects(rpc('zh_state', { p_token: phone.token }), /bad_token/);
    pass('a lost device can be locked out');
  } finally {
    assert.ifError((await auth.rpc('zh_delete_account')).error);
  }
  pass('account can be deleted');
  await assert.rejects(Promise.all(Array.from({ length: 65 }, (_, i) => rpc('zh_peek_invite', { p_code: `AAAA${i}` }))), /slow_down/);
  await sql("delete from zap.limits where key like 'code:%'"); // so the next test is not locked out
  pass('code guessing is rate limited');
  console.log('\nall backend checks passed');
} finally {
  await db.removeAllChannels();
  if (made.length) {
    const ids = made.map((i) => `'${i}'`).join(',');
    await sql(`delete from zap.devices where id in (${ids}); delete from zap.limits where key like 'code:%';
               delete from zap.spaces s where not exists (select 1 from zap.members m where m.space_id = s.id);`);
  }
}
process.exit(0);
