-- Many people can share one address (offices, mobile carriers), so the limits that
-- count by address get more room. Codes stay safe: 31^6 combinations, ten minutes each.

create or replace function public.zh_register(p_name text, p_kind text, p_app text, p_pubkey jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare d uuid; t text;
begin
  perform zap.throttle('register:' || zap.ip(), 200, 3600);
  insert into zap.devices(name, kind, app, pubkey)
    values (left(trim(p_name), 40), p_kind, p_app, p_pubkey) returning id into d;
  perform zap.new_personal_space(d);
  t := zap.new_token(d, 'app');
  perform zap.bump('devices');
  return jsonb_build_object('token', t, 'deviceId', d);
end $$;

create or replace function public.zh_peek_invite(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r jsonb;
begin
  -- Tight limit: this is what stops anyone guessing six-character codes.
  perform zap.throttle('code:' || zap.ip(), 60, 600);
  select jsonb_build_object('space', s.name, 'kind', s.kind, 'from', d.name, 'devices',
           (select count(*) from zap.members m where m.space_id = s.id))
    into r
    from zap.invites i join zap.spaces s on s.id = i.space_id join zap.devices d on d.id = i.created_by
    where i.code = upper(trim(p_code)) and i.expires_at > now() and i.uses_left > 0;
  return r;
end $$;

create or replace function public.zh_join(p_token text, p_code text, p_person text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me zap.devices := zap.who(p_token); inv zap.invites; k text; old uuid;
begin
  perform zap.throttle('code:' || zap.ip(), 60, 600);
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
