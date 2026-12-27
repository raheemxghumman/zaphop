-- ZapHop API
--
-- Helpers live in "zap" (private). Everything named public.zh_* can be called
-- by the apps. Errors are short codes that packages/core turns into sentences.
--
-- Wrong codes return NULL instead of raising: an exception would roll back the
-- rate-limit counter with everything else and allow unlimited guessing.

-- Helpers ------------------------------------------------------------------

create function zap.sha(p text) returns bytea language sql immutable set search_path = '' as
$$ select extensions.digest(p, 'sha256') $$;

create function zap.random_code(p_len int) returns text language plpgsql volatile set search_path = '' as $$
declare
  alphabet constant text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; -- no 0/O/1/I/L
  bytes bytea := extensions.gen_random_bytes(p_len * 2);
  result text := '';
begin
  for i in 0 .. p_len - 1 loop
    result := result || substr(alphabet,
      ((get_byte(bytes, i*2) * 256 + get_byte(bytes, i*2+1)) % length(alphabet)) + 1, 1);
  end loop;
  return result;
end $$;

create function zap.ip() returns text language sql stable set search_path = '' as $$
  select coalesce(
    nullif(current_setting('request.headers', true), '')::json ->> 'cf-connecting-ip',
    split_part(nullif(current_setting('request.headers', true), '')::json ->> 'x-forwarded-for', ',', 1),
    'unknown')
$$;

-- Fixed-window rate limit.
create function zap.throttle(p_key text, p_max int, p_seconds int) returns void
language plpgsql set search_path = '' as $$
declare
  b bigint := floor(extract(epoch from now()) / p_seconds);
  used int;
begin
  insert into zap.limits(key, bucket, n) values (p_key, b, 1)
  on conflict (key, bucket) do update set n = zap.limits.n + 1
  returning n into used;
  if used > p_max then raise exception 'slow_down'; end if;
end $$;

create function zap.bump(p_metric text, p_by bigint default 1) returns void language sql set search_path = '' as $$
  insert into zap.counters(metric, value) values (p_metric, p_by)
  on conflict (day, metric) do update set value = zap.counters.value + excluded.value
$$;

create function zap.new_token(p_device uuid, p_label text) returns text
language plpgsql set search_path = '' as $$
declare t text := encode(extensions.gen_random_bytes(24), 'hex');
begin
  insert into zap.tokens(hash, device_id, label) values (zap.sha(t), p_device, p_label);
  return t;
end $$;

-- Resolves a token to its device, or stops the call.
create function zap.who(p_token text) returns zap.devices
language plpgsql stable set search_path = '' as $$
declare d zap.devices;
begin
  select v.* into d from zap.tokens t join zap.devices v on v.id = t.device_id
  where t.hash = zap.sha(p_token);
  if d.id is null then raise exception 'bad_token'; end if;
  return d;
end $$;

create function zap.personal_space(p_device uuid) returns uuid language sql stable set search_path = '' as $$
  select s.id from zap.members m join zap.spaces s on s.id = m.space_id
  where m.device_id = p_device and s.kind = 'personal' limit 1
$$;

create function zap.is_member(p_space uuid, p_device uuid) returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from zap.members where space_id = p_space and device_id = p_device)
$$;

create function zap.connected(a uuid, b uuid) returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from zap.members x join zap.members y on x.space_id = y.space_id
                 where x.device_id = a and y.device_id = b)
$$;

-- Pushes a tiny event to one device's secret topic. Never contains content.
create function zap.ping(p_device uuid, p_event text, p_payload jsonb default '{}') returns void
language plpgsql set search_path = '' as $$
declare topic text;
begin
  select inbox into topic from zap.devices where id = p_device;
  if topic is not null then perform realtime.send(p_payload, p_event, topic, false); end if;
end $$;

-- Tells everyone who shares a space with a device to refresh their list.
create function zap.ping_peers(p_device uuid) returns void language plpgsql set search_path = '' as $$
declare r record;
begin
  for r in select distinct y.device_id from zap.members x join zap.members y on x.space_id = y.space_id
           join zap.devices d on d.id = y.device_id
           where x.device_id = p_device and d.last_seen > now() - interval '2 minutes'
  loop perform zap.ping(r.device_id, 'peers'); end loop;
end $$;

create function zap.ping_space(p_space uuid) returns void language plpgsql set search_path = '' as $$
declare r record;
begin
  for r in select m.device_id from zap.members m join zap.devices d on d.id = m.device_id
           where m.space_id = p_space and d.last_seen > now() - interval '2 minutes'
  loop perform zap.ping(r.device_id, 'peers'); end loop;
end $$;

create function zap.new_personal_space(p_device uuid) returns uuid language plpgsql set search_path = '' as $$
declare s uuid;
begin
  insert into zap.spaces(name, kind) values ('My devices', 'personal') returning id into s;
  insert into zap.members(space_id, device_id, role) values (s, p_device, 'owner');
  return s;
end $$;

-- Removes spaces nobody is in, and gives ownerless shared spaces a new owner.
create function zap.tidy_space(p_space uuid) returns void language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from zap.members where space_id = p_space) then
    delete from zap.spaces where id = p_space and user_id is null;
  elsif not exists (select 1 from zap.members where space_id = p_space and role = 'owner') then
    update zap.members set role = 'owner' where space_id = p_space and device_id =
      (select device_id from zap.members where space_id = p_space order by joined_at limit 1);
  end if;
end $$;

-- An item is finished when every recipient has it. A device that also has the
-- iPhone Shortcut linked must be served by the Shortcut before text is erased.
create function zap.purge_done(p_items uuid[]) returns void language sql set search_path = '' as $$
  delete from zap.items i where i.id = any(p_items) and not exists (
    select 1 from zap.targets t where t.item_id = i.id and (
      (t.app_at is null and t.shortcut_at is null)
      or (t.shortcut_at is null and i.kind <> 'file'
          and exists (select 1 from zap.tokens k where k.device_id = t.device_id and k.label = 'shortcut'))
    ))
$$;

create function zap.device_json(d zap.devices, p_self uuid) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', d.id, 'name', d.name, 'kind', d.kind, 'app', d.app, 'pubkey', d.pubkey,
    'self', d.id = p_self, 'lastSeen', d.last_seen,
    'online', d.last_seen > now() - interval '75 seconds',
    'shortcut', exists (select 1 from zap.tokens t where t.device_id = d.id and t.label = 'shortcut'))
$$;

create function zap.require_owner() returns void language plpgsql stable set search_path = '' as $$
begin
  if not exists (select 1 from zap.profiles where user_id = auth.uid() and is_owner) then
    raise exception 'not_allowed';
  end if;
end $$;

-- Devices ------------------------------------------------------------------

create function public.zh_register(p_name text, p_kind text, p_app text, p_pubkey jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare d uuid; t text;
begin
  perform zap.throttle('register:' || zap.ip(), 30, 3600);
  insert into zap.devices(name, kind, app, pubkey)
    values (left(trim(p_name), 40), p_kind, p_app, p_pubkey) returning id into d;
  perform zap.new_personal_space(d);
  t := zap.new_token(d, 'app');
  perform zap.bump('devices');
  return jsonb_build_object('token', t, 'deviceId', d);
end $$;

-- Everything an app needs to draw its screens, in one round trip.
create function public.zh_state(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me zap.devices := zap.who(p_token);
begin
  update zap.devices set last_seen = now() where id = me.id;
  return jsonb_build_object(
    'device', zap.device_json(me, me.id) || jsonb_build_object('inbox', me.inbox, 'push', me.push is not null, 'online', true),
    'spaces', (
      select coalesce(jsonb_agg(x order by x->>'kind', x->>'createdAt'), '[]') from (
        select jsonb_build_object(
          'id', s.id, 'name', s.name, 'kind', s.kind, 'role', mine.role, 'createdAt', s.created_at,
          'members', (
            select jsonb_agg(zap.device_json(d, me.id) || jsonb_build_object('role', m.role, 'person', m.person)
                             order by (d.id = me.id) desc, d.last_seen desc)
            from zap.members m join zap.devices d on d.id = m.device_id where m.space_id = s.id)
        ) x
        from zap.members mine join zap.spaces s on s.id = mine.space_id where mine.device_id = me.id) q),
    'account', (
      select jsonb_build_object('email', u.email, 'name', p.display_name, 'prefs', p.prefs, 'isOwner', p.is_owner)
      from zap.profiles p join auth.users u on u.id = p.user_id where p.user_id = me.user_id),
    'config', (select jsonb_object_agg(key, value) from zap.config),
    'waiting', (select count(*) from zap.targets t join zap.items i on i.id = t.item_id
                where t.device_id = me.id and t.app_at is null and i.ready));
end $$;

-- Heartbeat. Returns whether the device had been away, so peers hear about it.
create function public.zh_touch(p_token text) returns void
language plpgsql security definer set search_path = '' as $$
declare me zap.devices := zap.who(p_token);
begin
  update zap.devices set last_seen = now() where id = me.id;
  if me.last_seen < now() - interval '75 seconds' then perform zap.ping_peers(me.id); end if;
end $$;

create function public.zh_away(p_token text) returns void
language plpgsql security definer set search_path = '' as $$
declare me zap.devices := zap.who(p_token);
begin
  update zap.devices set last_seen = now() - interval '80 seconds' where id = me.id;
  perform zap.ping_peers(me.id);
end $$;

create function public.zh_update_device(p_token text, p_name text default null, p_pubkey jsonb default null, p_push jsonb default null)
returns void language plpgsql security definer set search_path = '' as $$
declare me zap.devices := zap.who(p_token);
begin
  update zap.devices set
    name   = coalesce(nullif(left(trim(p_name), 40), ''), name),
    pubkey = coalesce(p_pubkey, pubkey),
    push   = case when p_push = 'false'::jsonb then null else coalesce(p_push, push) end
  where id = me.id;
  if p_name is not null then perform zap.ping_peers(me.id); end if;
end $$;

-- Spaces -------------------------------------------------------------------

create function public.zh_create_space(p_token text, p_name text, p_person text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me zap.devices := zap.who(p_token); s uuid;
begin
  if (select count(*) from zap.members where device_id = me.id) >= 30 then raise exception 'too_many'; end if;
  insert into zap.spaces(name, kind) values (left(trim(p_name), 40), 'shared') returning id into s;
  insert into zap.members(space_id, device_id, role, person) values (s, me.id, 'owner', left(p_person, 40));
  perform zap.bump('shared_spaces');
  return s;
end $$;

create function public.zh_rename_space(p_token text, p_space uuid, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare me zap.devices := zap.who(p_token);
begin
  update zap.spaces s set name = left(trim(p_name), 40) where s.id = p_space and exists (
    select 1 from zap.members m where m.space_id = s.id and m.device_id = me.id
      and (m.role = 'owner' or s.kind = 'personal'));
  if not found then raise exception 'not_allowed'; end if;
  perform zap.ping_space(p_space);
end $$;

-- Pairing codes are short-lived and single use. Workspace invites last a week.
create function public.zh_invite(p_token text, p_space uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me zap.devices := zap.who(p_token);
  s uuid := coalesce(p_space, zap.personal_space(me.id));
  k text; c text; ends timestamptz;
begin
  select sp.kind into k from zap.spaces sp join zap.members m on m.space_id = sp.id
    where sp.id = s and m.device_id = me.id and (sp.kind = 'personal' or m.role = 'owner');
  if k is null then raise exception 'not_allowed'; end if;
  perform zap.throttle('invite:' || me.id, 40, 3600);
  delete from zap.invites where expires_at < now();
  c := zap.random_code(case when k = 'personal' then 6 else 10 end);
  ends := now() + case when k = 'personal' then interval '10 minutes' else interval '7 days' end;
  insert into zap.invites(code, space_id, created_by, uses_left, expires_at)
    values (c, s, me.id, case when k = 'personal' then 1 else 50 end, ends);
  return jsonb_build_object('code', c, 'expiresAt', ends, 'kind', k);
end $$;

create function public.zh_peek_invite(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r jsonb;
begin
  -- Tight limit: this is what stops anyone guessing six-character codes.
  perform zap.throttle('code:' || zap.ip(), 20, 600);
  select jsonb_build_object('space', s.name, 'kind', s.kind, 'from', d.name, 'devices',
           (select count(*) from zap.members m where m.space_id = s.id))
    into r
    from zap.invites i join zap.spaces s on s.id = i.space_id join zap.devices d on d.id = i.created_by
    where i.code = upper(trim(p_code)) and i.expires_at > now() and i.uses_left > 0;
  return r;
end $$;

create function public.zh_join(p_token text, p_code text, p_person text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me zap.devices := zap.who(p_token); inv zap.invites; k text; old uuid;
begin
  perform zap.throttle('code:' || zap.ip(), 20, 600);
  update zap.invites set uses_left = uses_left - 1
    where code = upper(trim(p_code)) and expires_at > now() and uses_left > 0 returning * into inv;
  if inv.code is null then return null; end if;
  select kind into k from zap.spaces where id = inv.space_id;

  if k = 'personal' then
    old := zap.personal_space(me.id);
    if old = inv.space_id then return old; end if;
    delete from zap.members where space_id = old and device_id = me.id;
    perform zap.tidy_space(old);
    -- Joining an account's ecosystem ties the device to that account's list.
    update zap.devices set user_id = (select user_id from zap.spaces where id = inv.space_id) where id = me.id;
  end if;

  insert into zap.members(space_id, device_id, person) values (inv.space_id, me.id, left(p_person, 40))
    on conflict do nothing;
  perform zap.bump(case when k = 'personal' then 'pairings' else 'workspace_joins' end);
  perform zap.ping_space(inv.space_id);
  perform zap.ping(inv.created_by, 'joined', jsonb_build_object('name', me.name, 'space', inv.space_id));
  return inv.space_id;
end $$;

-- Adds another of my own devices to a workspace I am already in.
create function public.zh_add_my_device(p_token text, p_space uuid, p_device uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me zap.devices := zap.who(p_token);
begin
  if not zap.is_member(p_space, me.id) or not zap.is_member(zap.personal_space(me.id), p_device) then
    raise exception 'not_allowed';
  end if;
  insert into zap.members(space_id, device_id, role, person)
    select p_space, p_device, role, person from zap.members where space_id = p_space and device_id = me.id
    on conflict do nothing;
  perform zap.ping_space(p_space);
end $$;

-- Leave, remove, or lock out.
--   shared space:   leave it yourself, or the owner removes someone
--   personal space: the device is signed out completely (lost or stolen phone)
create function public.zh_remove(p_token text, p_space uuid, p_device uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me zap.devices := zap.who(p_token); k text; my_role text; r record;
begin
  select s.kind, m.role into k, my_role from zap.spaces s join zap.members m on m.space_id = s.id
    where s.id = p_space and m.device_id = me.id;
  if k is null or not zap.is_member(p_space, p_device) then raise exception 'not_allowed'; end if;

  if k = 'shared' then
    if p_device <> me.id and my_role <> 'owner' then raise exception 'not_allowed'; end if;
    delete from zap.members where space_id = p_space and device_id = p_device;
    perform zap.tidy_space(p_space);
    perform zap.ping(p_device, 'peers');
    perform zap.ping_space(p_space);
  else
    perform zap.ping(p_device, 'revoked');
    for r in select space_id from zap.members where device_id = p_device loop
      delete from zap.members where space_id = r.space_id and device_id = p_device;
      perform zap.tidy_space(r.space_id);
      perform zap.ping_space(r.space_id);
    end loop;
    delete from zap.devices where id = p_device;
  end if;
end $$;

create function public.zh_delete_space(p_token text, p_space uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me zap.devices := zap.who(p_token); ids uuid[]; x uuid;
begin
  if not exists (select 1 from zap.spaces s join zap.members m on m.space_id = s.id
                 where s.id = p_space and s.kind = 'shared' and m.device_id = me.id and m.role = 'owner') then
    raise exception 'not_allowed';
  end if;
  select array_agg(device_id) into ids from zap.members where space_id = p_space;
  delete from zap.spaces where id = p_space;
  foreach x in array ids loop perform zap.ping(x, 'peers'); end loop;
end $$;

-- Sending ------------------------------------------------------------------

-- Creates an item and its recipient list. Shared by text and relayed files.
create function zap.make_item(me zap.devices, p_space uuid, p_kind text, p_body text, p_meta jsonb,
                              p_size bigint, p_path text, p_ready boolean, p_to uuid[], p_auto boolean)
returns uuid language plpgsql set search_path = '' as $$
declare s uuid := coalesce(p_space, zap.personal_space(me.id)); i uuid; n int;
begin
  if not zap.is_member(s, me.id) then raise exception 'not_allowed'; end if;
  -- Copied text must never leak into a shared workspace by itself.
  if p_auto and (select kind from zap.spaces where id = s) <> 'personal' then raise exception 'not_allowed'; end if;
  insert into zap.items(space_id, from_device, kind, body, meta, size, path, ready, auto)
    values (s, me.id, p_kind, p_body, coalesce(p_meta, '{}'), p_size, p_path, p_ready, p_auto) returning id into i;
  insert into zap.targets(item_id, device_id)
    select i, m.device_id from zap.members m
    where m.space_id = s and m.device_id <> me.id and (p_to is null or m.device_id = any(p_to));
  get diagnostics n = row_count;
  if n = 0 then raise exception 'no_recipient'; end if;
  return i;
end $$;

create function public.zh_send(p_token text, p_body text, p_space uuid default null, p_to uuid[] default null,
                               p_auto boolean default false) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me zap.devices := zap.who(p_token); i uuid; r record;
begin
  if coalesce(p_body, '') = '' then raise exception 'empty'; end if;
  if octet_length(p_body) > 262144 then raise exception 'too_big'; end if;
  perform zap.throttle('send:' || me.id, 120, 60);
  -- A newer clipboard replaces the older one, so less text sits on the server.
  if p_auto then delete from zap.items where from_device = me.id and auto; end if;
  i := zap.make_item(me, p_space, case when p_body ~* '^\s*https?://\S+\s*$' then 'link' else 'text' end,
                     p_body, '{}', octet_length(p_body), null, true, p_to, p_auto);
  for r in select device_id from zap.targets where item_id = i loop
    perform zap.ping(r.device_id, 'item', jsonb_build_object('id', i));
  end loop;
  perform zap.bump(case when p_auto then 'text_auto' else 'text' end);
  return i;
end $$;

create function public.zh_pull(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me zap.devices := zap.who(p_token);
begin
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'id', i.id, 'spaceId', i.space_id, 'kind', i.kind, 'body', i.body, 'meta', i.meta, 'size', i.size,
      'auto', i.auto, 'createdAt', i.created_at,
      'from', jsonb_build_object('id', d.id, 'name', d.name, 'kind', d.kind)) order by i.created_at), '[]')
    from zap.targets t join zap.items i on i.id = t.item_id join zap.devices d on d.id = i.from_device
    where t.device_id = me.id and t.app_at is null and i.ready and i.expires_at > now());
end $$;

create function public.zh_ack(p_token text, p_items uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare me zap.devices := zap.who(p_token);
begin
  update zap.targets set app_at = now() where device_id = me.id and item_id = any(p_items) and app_at is null;
  perform zap.purge_done(p_items);
end $$;

-- Passes connection details between two devices that share a space.
create function public.zh_signal(p_token text, p_to uuid, p_payload jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare me zap.devices := zap.who(p_token);
begin
  if not zap.connected(me.id, p_to) then raise exception 'not_allowed'; end if;
  if octet_length(p_payload::text) > 200000 then raise exception 'too_big'; end if;
  perform zap.throttle('signal:' || me.id, 600, 60);
  perform zap.ping(p_to, 'signal', jsonb_build_object('from', me.id, 'name', me.name, 'data', p_payload));
end $$;

-- Direct transfers never touch the server, so apps report the size only.
create function public.zh_report(p_token text, p_bytes bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare me zap.devices := zap.who(p_token);
begin
  perform zap.throttle('report:' || me.id, 60, 60);
  perform zap.bump('files_direct');
  perform zap.bump('bytes_direct', least(greatest(p_bytes, 0), 1099511627776));
end $$;

-- File relay ---------------------------------------------------------------
-- The edge function calls these, then signs storage URLs with its own key.

create function public.zh_relay_begin(p_token text, p_size bigint, p_meta jsonb, p_space uuid default null, p_to uuid[] default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me zap.devices := zap.who(p_token); p text := 'items/' || gen_random_uuid(); i uuid;
begin
  if p_size > 52428800 then raise exception 'too_big'; end if;
  perform zap.throttle('relay:' || me.id, 60, 600);
  if (select coalesce(sum(size), 0) from zap.items where from_device = me.id and path is not null) + p_size > 209715200 then
    raise exception 'relay_full';
  end if;
  i := zap.make_item(me, p_space, 'file', null, p_meta, p_size, p, false, p_to, false);
  return jsonb_build_object('item', i, 'path', p);
end $$;

create function public.zh_relay_commit(p_token text, p_item uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me zap.devices := zap.who(p_token); sz bigint; r record;
begin
  update zap.items set ready = true where id = p_item and from_device = me.id and not ready returning size into sz;
  if sz is null then raise exception 'not_found'; end if;
  for r in select device_id from zap.targets where item_id = p_item loop
    perform zap.ping(r.device_id, 'item', jsonb_build_object('id', p_item));
  end loop;
  perform zap.bump('files_relay');
  perform zap.bump('bytes_relay', sz);
end $$;

create function public.zh_relay_path(p_token text, p_item uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare me zap.devices := zap.who(p_token); p text;
begin
  select i.path into p from zap.items i join zap.targets t on t.item_id = i.id
    where i.id = p_item and t.device_id = me.id and i.ready;
  if p is null then raise exception 'not_found'; end if;
  return p;
end $$;

-- iPhone Shortcuts ---------------------------------------------------------

-- The personal code pasted into a Shortcut. Making a new one cancels the old.
create function public.zh_shortcut_code(p_token text, p_cancel boolean default false) returns text
language plpgsql security definer set search_path = '' as $$
declare me zap.devices := zap.who(p_token); t text;
begin
  delete from zap.tokens where device_id = me.id and label = 'shortcut';
  if not p_cancel then t := zap.new_token(me.id, 'shortcut'); end if;
  perform zap.ping_peers(me.id);
  return t;
end $$;

-- Hands the newest waiting item to the "Get" Shortcut and settles older ones.
create function public.zh_shortcut_get(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me zap.devices := zap.who(p_token); it zap.items; ids uuid[]; sender text;
begin
  perform zap.throttle('scget:' || me.id, 60, 60);
  select i.* into it from zap.items i join zap.targets t on t.item_id = i.id
    where t.device_id = me.id and t.shortcut_at is null and i.ready and i.expires_at > now()
      and not (i.kind = 'file' and coalesce((i.meta->>'sealed')::boolean, false))
      and not (i.kind = 'file' and t.app_at is not null)
    order by i.created_at desc limit 1;
  if it.id is null then return null; end if;
  select name into sender from zap.devices where id = it.from_device;
  -- Settle this item and any older text. Older files stay for the next press.
  update zap.targets t set shortcut_at = now() from zap.items i
    where i.id = t.item_id and t.device_id = me.id and t.shortcut_at is null
      and (i.id = it.id or (i.kind <> 'file' and i.created_at < it.created_at));
  if it.kind <> 'file' then
    select array_agg(item_id) into ids from zap.targets where device_id = me.id and shortcut_at is not null;
    perform zap.purge_done(ids);
  end if;
  perform zap.bump('shortcut_get');
  return jsonb_build_object('kind', it.kind, 'body', it.body, 'meta', it.meta, 'path', it.path, 'from', sender);
end $$;

-- One-time links -----------------------------------------------------------

create function public.zh_drop_begin(p_token text, p_sealed text, p_size bigint default 0, p_hours int default 24, p_uses int default 1)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me zap.devices := zap.who(p_token); c text := zap.random_code(12); p text;
begin
  if p_size > 52428800 then raise exception 'too_big'; end if;
  perform zap.throttle('drop:' || me.id, 30, 3600);
  if p_size > 0 then p := 'drops/' || gen_random_uuid(); end if;
  insert into zap.drops(code, created_by, sealed, size, path, ready, uses_left, expires_at)
    values (c, me.id, p_sealed, p_size, p, p is null, least(greatest(p_uses, 1), 20),
            now() + make_interval(hours => least(greatest(p_hours, 1), 72)));
  perform zap.bump('drops');
  return jsonb_build_object('code', c, 'path', p);
end $$;

create function public.zh_drop_commit(p_token text, p_code text) returns void
language plpgsql security definer set search_path = '' as $$
declare me zap.devices := zap.who(p_token);
begin
  update zap.drops set ready = true where code = p_code and created_by = me.id;
end $$;

create function public.zh_drop_peek(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r jsonb;
begin
  perform zap.throttle('drop:' || zap.ip(), 60, 600);
  select jsonb_build_object('sealed', case when path is null then null else sealed end, 'size', size,
                            'isText', path is null, 'expiresAt', expires_at) into r
    from zap.drops where code = upper(p_code) and ready and uses_left > 0 and expires_at > now();
  if r is null then raise exception 'not_found'; end if;
  return r;
end $$;

create function public.zh_drop_take(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d zap.drops;
begin
  perform zap.throttle('drop:' || zap.ip(), 60, 600);
  update zap.drops set uses_left = uses_left - 1, taken_at = now()
    where code = upper(p_code) and ready and uses_left > 0 and expires_at > now() returning * into d;
  if d.code is null then raise exception 'not_found'; end if;
  if d.path is null and d.uses_left = 0 then delete from zap.drops where code = d.code; end if;
  return jsonb_build_object('sealed', d.sealed, 'path', d.path, 'size', d.size);
end $$;

-- Accounts (optional) ------------------------------------------------------

create function zap.on_signup() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into zap.profiles(user_id, display_name) values (new.id, left(new.raw_user_meta_data->>'name', 40));
  perform zap.bump('signups');
  return new;
end $$;
create trigger zaphop_signup after insert on auth.users for each row execute function zap.on_signup();

-- Signing in on a device merges it into the account's ecosystem, and restores
-- every workspace that any of the account's devices belongs to.
create function public.zh_link_account(p_token text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me zap.devices := zap.who(p_token); uid uuid := auth.uid();
  home uuid; cur uuid; cur_user uuid;
begin
  if uid is null then raise exception 'sign_in'; end if;
  cur := zap.personal_space(me.id);
  select user_id into cur_user from zap.spaces where id = cur;
  select id into home from zap.spaces where user_id = uid and kind = 'personal';

  if home is null then
    if cur_user is null then
      update zap.spaces set user_id = uid where id = cur;
      home := cur;
    else
      delete from zap.members where space_id = cur and device_id = me.id;
      home := zap.new_personal_space(me.id);
      update zap.spaces set user_id = uid where id = home;
    end if;
  elsif home <> cur then
    if cur_user is null then -- bring the whole signed-out ecosystem along
      insert into zap.members(space_id, device_id, role)
        select home, device_id, 'member' from zap.members where space_id = cur on conflict do nothing;
      delete from zap.spaces where id = cur;
    else
      delete from zap.members where space_id = cur and device_id = me.id;
      insert into zap.members(space_id, device_id) values (home, me.id) on conflict do nothing;
      perform zap.tidy_space(cur);
    end if;
  end if;

  update zap.devices set user_id = uid where id in (select device_id from zap.members where space_id = home);

  insert into zap.members(space_id, device_id, role, person)
    select distinct on (m.space_id) m.space_id, me.id, m.role, m.person
    from zap.members m join zap.devices d on d.id = m.device_id join zap.spaces s on s.id = m.space_id
    where d.user_id = uid and s.kind = 'shared' order by m.space_id, m.role desc
    on conflict do nothing;
  perform zap.ping_peers(me.id);
end $$;

-- Signing out keeps the device usable: it simply gets its own fresh ecosystem.
create function public.zh_unlink_account(p_token text) returns void
language plpgsql security definer set search_path = '' as $$
declare me zap.devices := zap.who(p_token); cur uuid := zap.personal_space(me.id);
begin
  if me.user_id is null then return; end if;
  delete from zap.members where device_id = me.id;
  update zap.devices set user_id = null where id = me.id;
  perform zap.new_personal_space(me.id);
  perform zap.ping_space(cur);
end $$;

create function public.zh_save_profile(p_prefs jsonb default null, p_name text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'sign_in'; end if;
  if octet_length(p_prefs::text) > 20000 then raise exception 'too_big'; end if;
  update zap.profiles set prefs = coalesce(p_prefs, prefs), display_name = coalesce(left(p_name, 40), display_name)
    where user_id = auth.uid();
end $$;

-- For a stolen device: signs out everything except the one in your hand.
create function public.zh_lock_others(p_token text) returns int
language plpgsql security definer set search_path = '' as $$
declare me zap.devices := zap.who(p_token); r record; n int := 0;
begin
  if auth.uid() is null or me.user_id is distinct from auth.uid() then raise exception 'sign_in'; end if;
  for r in select id from zap.devices where user_id = auth.uid() and id <> me.id loop
    perform zap.ping(r.id, 'revoked');
    delete from zap.devices where id = r.id;
    n := n + 1;
  end loop;
  return n;
end $$;

create function public.zh_delete_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'sign_in'; end if;
  delete from auth.users where id = auth.uid();
end $$;

create function public.zh_feedback(p_token text, p_body text, p_contact text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare me zap.devices := zap.who(p_token);
begin
  perform zap.throttle('feedback:' || me.id, 5, 3600);
  insert into zap.feedback(device_id, body, contact) values (me.id, trim(p_body), nullif(trim(p_contact), ''));
end $$;

-- Owner dashboard ----------------------------------------------------------

-- Works once: the code is destroyed when used.
create function public.zh_claim_owner(p_code text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'sign_in'; end if;
  perform zap.throttle('claim:' || auth.uid(), 5, 3600);
  delete from zap.owner_claim where hash = zap.sha(trim(p_code));
  if not found then return false; end if;
  update zap.profiles set is_owner = true where user_id = auth.uid();
  return true;
end $$;

create function public.zh_admin_stats(p_days int default 30) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare since date := current_date - least(greatest(p_days, 1), 365) + 1;
begin
  perform zap.require_owner();
  return jsonb_build_object(
    'totals', jsonb_build_object(
      'devices', (select count(*) from zap.devices),
      'online', (select count(*) from zap.devices where last_seen > now() - interval '75 seconds'),
      'activeDay', (select count(*) from zap.devices where last_seen > now() - interval '1 day'),
      'activeWeek', (select count(*) from zap.devices where last_seen > now() - interval '7 days'),
      'accounts', (select count(*) from zap.profiles),
      'personalSpaces', (select count(*) from zap.spaces where kind = 'personal'),
      'multiDevice', (select count(*) from (select 1 from zap.members m join zap.spaces s on s.id = m.space_id
                       where s.kind = 'personal' group by m.space_id having count(*) > 1) q),
      'sharedSpaces', (select count(*) from zap.spaces where kind = 'shared'),
      'shortcuts', (select count(*) from zap.tokens where label = 'shortcut')),
    'allTime', (select coalesce(jsonb_object_agg(metric, v), '{}') from
                 (select metric, sum(value) v from zap.counters group by metric) q),
    'daily', (select jsonb_agg(jsonb_build_object('day', d::date, 'm',
                 (select coalesce(jsonb_object_agg(metric, value), '{}') from zap.counters where day = d::date)) order by d)
              from generate_series(since, current_date, interval '1 day') d),
    'kinds', (select coalesce(jsonb_object_agg(kind, n), '{}') from (select kind, count(*) n from zap.devices group by kind) q),
    'apps', (select coalesce(jsonb_object_agg(app, n), '{}') from (select app, count(*) n from zap.devices group by app) q),
    'health', jsonb_build_object(
      'waitingItems', (select count(*) from zap.items),
      'relayBytes', (select coalesce(sum(size), 0) from zap.items where path is not null)
                  + (select coalesce(sum(size), 0) from zap.drops where path is not null),
      'trash', (select count(*) from zap.trash),
      'dbBytes', pg_database_size(current_database())),
    'accounts', (select coalesce(jsonb_agg(x), '[]') from (
        select jsonb_build_object('email', u.email, 'name', p.display_name, 'createdAt', p.created_at,
          'lastSignIn', u.last_sign_in_at, 'isOwner', p.is_owner,
          'devices', (select count(*) from zap.devices d where d.user_id = p.user_id)) x
        from zap.profiles p join auth.users u on u.id = p.user_id order by p.created_at desc limit 100) q),
    'feedback', (select coalesce(jsonb_agg(x), '[]') from (
        select jsonb_build_object('id', id, 'body', body, 'contact', contact, 'handled', handled, 'createdAt', created_at) x
        from zap.feedback order by handled, created_at desc limit 100) q),
    'config', (select jsonb_object_agg(key, value) from zap.config));
end $$;

create function public.zh_admin_config(p_key text, p_value jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform zap.require_owner();
  update zap.config set value = p_value where key = p_key;
  if not found then raise exception 'not_found'; end if;
end $$;

create function public.zh_admin_feedback(p_id bigint, p_handled boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform zap.require_owner();
  update zap.feedback set handled = p_handled where id = p_id;
end $$;

-- Public settings the website needs before a device is registered.
create function public.zh_config() returns jsonb language sql stable security definer set search_path = '' as
$$ select jsonb_object_agg(key, value) from zap.config $$;

-- Housekeeping -------------------------------------------------------------

create function zap.sweep() returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from zap.items where expires_at < now()
     or (not ready and created_at < now() - interval '1 hour')
     or (path is not null and not exists (select 1 from zap.targets t where t.item_id = items.id
           and t.app_at is null and (t.shortcut_at is null or t.shortcut_at > now() - interval '10 minutes')));
  delete from zap.drops where expires_at < now()
     or (uses_left <= 0 and taken_at < now() - interval '10 minutes')
     or (not ready and created_at < now() - interval '1 hour');
  delete from zap.invites where expires_at < now();
  delete from zap.limits where at < now() - interval '2 hours';
  -- Browsers that visited once and never paired with anything.
  delete from zap.devices d where d.user_id is null and d.last_seen < now() - interval '60 days'
    and not exists (select 1 from zap.members a join zap.members b on a.space_id = b.space_id
                    where a.device_id = d.id and b.device_id <> d.id);
  delete from zap.spaces s where s.user_id is null and not exists (select 1 from zap.members m where m.space_id = s.id);
end $$;

-- Used by the edge function to delete storage objects.
create function public.zh_trash_list() returns setof text language sql security definer set search_path = '' as
$$ select path from zap.trash order by added_at limit 200 $$;
create function public.zh_trash_clear(p_paths text[]) returns void language sql security definer set search_path = '' as
$$ delete from zap.trash where path = any(p_paths) $$;
create function public.zh_push_targets(p_token text, p_item uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me zap.devices := zap.who(p_token);
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('device', d.id, 'push', d.push)), '[]')
    from zap.targets t join zap.items i on i.id = t.item_id join zap.devices d on d.id = t.device_id
    where i.id = p_item and i.from_device = me.id and t.app_at is null
      and d.push is not null and d.last_seen < now() - interval '75 seconds');
end $$;
create function public.zh_push_gone(p_device uuid) returns void language sql security definer set search_path = '' as
$$ update zap.devices set push = null where id = p_device $$;

-- Permissions --------------------------------------------------------------

revoke execute on all functions in schema zap from public, anon, authenticated;
do $$
declare f record;
begin
  for f in select p.oid::regprocedure sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like 'zh\_%' loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    if f.proname in ('zh_trash_list','zh_trash_clear','zh_push_targets','zh_push_gone','zh_relay_path','zh_shortcut_get',
                     'zh_relay_begin','zh_drop_begin','zh_drop_take') then
      execute format('grant execute on function %s to service_role', f.sig); -- edge function only
    else
      execute format('grant execute on function %s to anon, authenticated, service_role', f.sig);
    end if;
  end loop;
end $$;

create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('zaphop-sweep', '*/10 * * * *', 'select zap.sweep()');
