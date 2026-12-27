-- ZapHop schema
--
-- Every table lives in the private "zap" schema, which the public API cannot
-- see. Apps only ever call the zh_* functions in 0002_api.sql, and each of
-- those checks a device token first.

create extension if not exists pgcrypto with schema extensions;

create schema if not exists zap;
revoke all on schema zap from public, anon, authenticated;

-- People -------------------------------------------------------------------

-- Optional. ZapHop works without an account; an account only adds sync.
create table zap.profiles (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  prefs        jsonb not null default '{}',
  is_owner     boolean not null default false,
  created_at   timestamptz not null default now()
);

-- Devices ------------------------------------------------------------------

create table zap.devices (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(name) between 1 and 40),
  kind       text not null check (kind in ('iphone','ipad','android','windows','mac','linux','browser')),
  app        text not null check (app in ('web','desktop','extension','android')),
  user_id    uuid references auth.users(id) on delete set null,
  -- Secret realtime topic. Only this device ever learns it.
  inbox      text not null unique default 'inbox:' || encode(extensions.gen_random_bytes(20), 'hex'),
  pubkey     jsonb,          -- public half of the key used to seal relayed files
  push       jsonb,          -- web push subscription
  last_seen  timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index on zap.devices (user_id);
create index on zap.devices (last_seen);

-- Only hashes are stored, so a leaked database does not leak access.
create table zap.tokens (
  hash       bytea primary key,
  device_id  uuid not null references zap.devices(id) on delete cascade,
  label      text not null default 'app' check (label in ('app','shortcut')),
  created_at timestamptz not null default now()
);
create index on zap.tokens (device_id);

-- Spaces -------------------------------------------------------------------

-- "personal" = one person's ecosystem. "shared" = a workspace with others.
create table zap.spaces (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(name) between 1 and 40),
  kind       text not null check (kind in ('personal','shared')),
  user_id    uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index one_personal_space_per_account on zap.spaces (user_id) where kind = 'personal';

create table zap.members (
  space_id  uuid not null references zap.spaces(id) on delete cascade,
  device_id uuid not null references zap.devices(id) on delete cascade,
  role      text not null default 'member' check (role in ('owner','member')),
  person    text check (char_length(person) <= 40),
  joined_at timestamptz not null default now(),
  primary key (space_id, device_id)
);
create index on zap.members (device_id);

create table zap.invites (
  code       text primary key,
  space_id   uuid not null references zap.spaces(id) on delete cascade,
  created_by uuid not null references zap.devices(id) on delete cascade,
  uses_left  int not null default 1,
  expires_at timestamptz not null
);

-- Items in flight ----------------------------------------------------------

-- Rows are deleted once every recipient has them, or after 24 hours.
create table zap.items (
  id          uuid primary key default gen_random_uuid(),
  space_id    uuid not null references zap.spaces(id) on delete cascade,
  from_device uuid not null references zap.devices(id) on delete cascade,
  kind        text not null check (kind in ('text','link','file')),
  body        text check (octet_length(body) <= 262144),
  meta        jsonb not null default '{}',
  size        bigint not null default 0,
  path        text,                         -- storage object for relayed files
  ready       boolean not null default true,
  auto        boolean not null default false, -- sent by automatic clipboard sync
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null default now() + interval '24 hours'
);
create index on zap.items (expires_at);
create index on zap.items (from_device) where auto;

create table zap.targets (
  item_id     uuid not null references zap.items(id) on delete cascade,
  device_id   uuid not null references zap.devices(id) on delete cascade,
  app_at      timestamptz,   -- received by the app
  shortcut_at timestamptz,   -- received by the iPhone Shortcut
  primary key (item_id, device_id)
);
create index on zap.targets (device_id);

-- One-time links for people without ZapHop. Contents are encrypted in the
-- sender's browser; the key travels in the link fragment and never gets here.
create table zap.drops (
  code       text primary key,
  created_by uuid references zap.devices(id) on delete set null,
  sealed     text not null check (octet_length(sealed) <= 400000), -- encrypted name/type, or text
  size       bigint not null default 0,
  path       text,
  ready      boolean not null default true,
  uses_left  int not null default 1,
  taken_at   timestamptz,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

-- Storage objects waiting to be deleted by the edge function.
create table zap.trash (
  path     text primary key,
  added_at timestamptz not null default now()
);

create function zap.trash_path() returns trigger language plpgsql as $$
begin
  if old.path is not null then
    insert into zap.trash(path) values (old.path) on conflict do nothing;
  end if;
  return old;
end $$;
create trigger items_trash after delete on zap.items for each row execute function zap.trash_path();
create trigger drops_trash after delete on zap.drops for each row execute function zap.trash_path();

-- Operations ---------------------------------------------------------------

-- Anonymous daily totals. No content, names or recipients are ever counted.
create table zap.counters (
  day    date not null default current_date,
  metric text not null,
  value  bigint not null default 0,
  primary key (day, metric)
);

create table zap.limits (
  key    text not null,
  bucket bigint not null,
  n      int not null default 0,
  at     timestamptz not null default now(),
  primary key (key, bucket)
);

create table zap.config (
  key   text primary key,
  value jsonb not null
);
insert into zap.config(key, value) values
  ('announcement', '""'),
  ('shortcut_send_url', '""'),
  ('shortcut_get_url', '""'),
  ('windows_url', '""'),
  ('android_url', '""'),
  ('extension_url', '""');

create table zap.feedback (
  id         bigint generated always as identity primary key,
  device_id  uuid references zap.devices(id) on delete set null,
  body       text not null check (char_length(body) between 1 and 2000),
  contact    text check (char_length(contact) <= 120),
  handled    boolean not null default false,
  created_at timestamptz not null default now()
);

-- Hash of the one-time code that makes an account the owner.
create table zap.owner_claim (hash bytea primary key);

-- Defence in depth: even if the schema were exposed by mistake, no rows leak.
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'zap' loop
    execute format('alter table zap.%I enable row level security', t);
  end loop;
end $$;

-- Private bucket for relayed files. 50 MB is the free-plan ceiling.
insert into storage.buckets (id, name, public, file_size_limit)
values ('relay', 'relay', false, 52428800)
on conflict (id) do nothing;
