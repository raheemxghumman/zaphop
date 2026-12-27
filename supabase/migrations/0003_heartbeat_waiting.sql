-- The heartbeat now returns how many items are waiting.
--
-- Realtime can take a few seconds to wake when no device has been connected
-- for a while, and events sent in that window are lost. Items themselves are
-- never lost, so the apps pull whenever this number is above zero.
drop function public.zh_touch(text);
create function public.zh_touch(p_token text) returns int
language plpgsql security definer set search_path = '' as $$
declare me zap.devices := zap.who(p_token);
begin
  update zap.devices set last_seen = now() where id = me.id;
  if me.last_seen < now() - interval '75 seconds' then perform zap.ping_peers(me.id); end if;
  return (select count(*) from zap.targets t join zap.items i on i.id = t.item_id
          where t.device_id = me.id and t.app_at is null and i.ready and i.expires_at > now());
end $$;
revoke execute on function public.zh_touch(text) from public;
grant execute on function public.zh_touch(text) to anon, authenticated, service_role;
