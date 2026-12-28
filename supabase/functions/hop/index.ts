// ZapHop edge function.
//
// Apps talk to the database directly for text. This function covers the parts
// that need the storage key or a very simple HTTP call:
//
//   POST /relay/begin   reserve space for a relayed file, returns an upload URL
//   POST /relay/get     download URL for a relayed file
//   POST /drop/begin    reserve a one-time link, returns an upload URL
//   POST /drop/take     use a one-time link once
//   POST /notify        web push to recipients that are not open right now
//   POST /send          iPhone Shortcut: send text or a file (raw body)
//   GET  /get           iPhone Shortcut: fetch the newest waiting item

import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});
const bucket = db.storage.from('relay');
const MAX_FILE = 50 * 1024 * 1024;

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json' } });

class HopError extends Error {}

async function rpc(name: string, args: Record<string, unknown>) {
  const { data, error } = await db.rpc(name, args);
  if (error) throw new HopError(error.message);
  return data;
}

/** Deletes storage objects whose database rows are gone. */
async function emptyTrash() {
  const paths = (await rpc('zh_trash_list', {})) as string[];
  if (!paths?.length) return;
  const { error } = await bucket.remove(paths);
  if (!error) await rpc('zh_trash_clear', { p_paths: paths });
}

const vapid = Deno.env.get('VAPID_PUBLIC_KEY');
if (vapid) webpush.setVapidDetails(Deno.env.get('SITE_URL') ?? 'https://zaphop.netlify.app', vapid, Deno.env.get('VAPID_PRIVATE_KEY')!);

/** Wakes closed web apps. The message says something arrived, never what. */
async function notify(token: string, item: string) {
  if (!vapid) return;
  const targets = (await rpc('zh_push_targets', { p_token: token, p_item: item })) as { device: string; push: any }[];
  await Promise.all(targets.map(async (t) => {
    try {
      await webpush.sendNotification(t.push, JSON.stringify({ item }), { TTL: 3600, urgency: 'high' });
    } catch (e: any) {
      if (e?.statusCode === 404 || e?.statusCode === 410) await rpc('zh_push_gone', { p_device: t.device });
    }
  }));
}

const background = (work: Promise<unknown>) =>
  (globalThis as any).EdgeRuntime?.waitUntil?.(work.catch(() => {})) ?? work.catch(() => {});

async function uploadUrl(path: string) {
  const { data, error } = await bucket.createSignedUploadUrl(path);
  if (error) throw new HopError('storage');
  return data.signedUrl;
}

async function downloadUrl(path: string, name?: string) {
  const { data, error } = await bucket.createSignedUrl(path, 600, name ? { download: name } : undefined);
  if (error) throw new HopError('storage');
  return data.signedUrl;
}

const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/heic': 'heic', 'image/gif': 'gif', 'image/webp': 'webp',
  'video/quicktime': 'mov', 'video/mp4': 'mp4', 'application/pdf': 'pdf', 'application/zip': 'zip',
};

/** Names may arrive percent-encoded, or as UTF-8 bytes in a header. */
function readable(name: string) {
  try { name = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(name, (c) => c.charCodeAt(0))); } catch { /* already text */ }
  try { return decodeURIComponent(name).slice(0, 200); } catch { return name.slice(0, 200); }
}

/** Shortcut "Send": the request body is whatever was copied or shared. */
async function shortcutSend(req: Request, url: URL, token: string) {
  const type = (req.headers.get('content-type') ?? 'text/plain').split(';')[0].trim();
  if (Number(req.headers.get('content-length') ?? 0) > MAX_FILE) throw new HopError('too_big');
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (!bytes.length) throw new HopError('empty');

  let text: string | null = null;
  if (type === 'application/json') {
    try { text = JSON.parse(new TextDecoder().decode(bytes)).text ?? null; } catch { /* treat as a file */ }
  } else if (type.startsWith('text/plain') || type === 'application/x-www-form-urlencoded') {
    text = new TextDecoder().decode(bytes);
  }

  let item: string;
  if (text !== null) {
    item = await rpc('zh_send', { p_token: token, p_body: text }) as string;
  } else {
    if (bytes.length > MAX_FILE) throw new HopError('too_big');
    const stamp = new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-');
    const given = readable(url.searchParams.get('name') ?? req.headers.get('x-title') ?? '');
    const ext = EXTENSIONS[type] ?? 'bin';
    // Shortcuts passes names without their extension.
    const name = !given ? `iPhone ${stamp}.${ext}` : /\.[a-z0-9]{1,5}$/i.test(given) ? given : `${given}.${ext}`;
    const slot = await rpc('zh_relay_begin', {
      p_token: token, p_size: bytes.length, p_meta: { name: name.slice(0, 200), type, sealed: false },
    }) as { item: string; path: string };
    const { error } = await bucket.upload(slot.path, bytes, { contentType: type });
    if (error) throw new HopError('storage');
    await rpc('zh_relay_commit', { p_token: token, p_item: slot.item });
    item = slot.item;
  }
  background(notify(token, item));
  return json({ ok: true, message: text !== null ? 'Text sent' : 'File sent' });
}

/** Shortcut "Get": JSON by default, or bare text with ?format=text. */
async function shortcutGet(url: URL, token: string) {
  const it = await rpc('zh_shortcut_get', { p_token: token }) as any;
  const plain = url.searchParams.get('format') === 'text';
  if (!it) return plain ? new Response('', { headers: CORS }) : json({ kind: 'none', message: 'Nothing new' });
  if (it.kind !== 'file') {
    return plain
      ? new Response(it.body, { headers: { ...CORS, 'content-type': 'text/plain; charset=utf-8' } })
      : json({ kind: 'text', text: it.body, message: `Copied from ${it.from}` });
  }
  const type = String(it.meta.type ?? '');
  const link = await downloadUrl(it.path, it.meta.name);
  if (plain) return Response.redirect(link, 302);
  return json({ kind: /^(image|video)\//.test(type) ? 'media' : 'file', url: link, name: it.meta.name, message: `${it.meta.name} from ${it.from}` });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const url = new URL(req.url);
  const route = url.pathname.replace(/^\/(functions\/v1\/)?hop/, '') || '/';
  try {
    if (route === '/send' || route === '/get') {
      const token = req.headers.get('x-zaphop-code') ?? url.searchParams.get('code') ?? '';
      const res = route === '/send' ? await shortcutSend(req, url, token.trim()) : await shortcutGet(url, token.trim());
      background(emptyTrash());
      return res;
    }
    if (req.method !== 'POST') return json({ ok: true, service: 'zaphop' });
    const b = await req.json();

    if (route === '/relay/begin') {
      const slot = await rpc('zh_relay_begin', {
        p_token: b.token, p_size: b.size, p_meta: b.meta, p_space: b.space ?? null, p_to: b.to ?? null,
      }) as any;
      background(emptyTrash());
      return json({ item: slot.item, url: await uploadUrl(slot.path) });
    }
    if (route === '/relay/get') {
      return json({ url: await downloadUrl(await rpc('zh_relay_path', { p_token: b.token, p_item: b.item }) as string) });
    }
    if (route === '/drop/begin') {
      const slot = await rpc('zh_drop_begin', {
        p_token: b.token, p_sealed: b.sealed, p_size: b.size ?? 0, p_hours: b.hours ?? 24, p_uses: b.uses ?? 1,
      }) as any;
      background(emptyTrash());
      return json({ code: slot.code, url: slot.path ? await uploadUrl(slot.path) : null });
    }
    if (route === '/drop/take') {
      const d = await rpc('zh_drop_take', { p_code: b.code }) as any;
      return json({ sealed: d.sealed, size: d.size, url: d.path ? await downloadUrl(d.path) : null });
    }
    if (route === '/notify') {
      background(notify(b.token, b.item));
      return json({ ok: true });
    }
    return json({ error: 'not_found' }, 404);
  } catch (e) {
    const code = e instanceof HopError ? e.message : 'server';
    if (!(e instanceof HopError)) console.error(e);
    return json({ error: code, message: code === 'bad_token' ? 'This code was cancelled. Make a new one in ZapHop.' : code }, code === 'server' ? 500 : 400);
  }
});
