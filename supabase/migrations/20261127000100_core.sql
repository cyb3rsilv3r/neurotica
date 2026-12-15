-- ═════════════════════════════════════════════════════════════
-- NEUROTICA · 0001 · Core: profiles, schedules, shared helpers
-- Conventions (all migrations):
--   • uuid primary keys, generated ON THE DEVICE so offline writes
--     keep their identity when synced
--   • user_id on every user-owned row + Row Level Security
--   • updated_at maintained by trigger (server clock → sync cursor)
--   • deleted_at soft-deletes (tombstones sync to other devices)
-- ═════════════════════════════════════════════════════════════

-- gen_random_uuid() is built into Postgres 13+; no extension needed.

-- ── helpers ─────────────────────────────────────────────────
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at := now(); return new; end $$;

-- Attach the standard trigger + owner-only RLS to a user table.
create or replace function public.neuro_standard_table(tbl regclass) returns void
language plpgsql as $$
begin
  execute format('drop trigger if exists touch on %s', tbl);
  execute format('create trigger touch before insert or update on %s for each row execute function public.touch_updated_at()', tbl);
  execute format('alter table %s enable row level security', tbl);
  execute format('drop policy if exists owner_all on %s', tbl);
  execute format('create policy owner_all on %s for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', tbl);
end $$;

-- ── profiles ────────────────────────────────────────────────
create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  time_zone text not null default 'UTC',            -- IANA zone; all dates are local to this
  week_start smallint not null default 1 check (week_start in (0, 1)),
  preferences jsonb not null default '{}',           -- small UI bits (theme, quiet hours); personalisation lives in user_preferences (0011)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
select public.neuro_standard_table('public.profiles');

-- Global vacation mode / temporary pause of everything.
create table public.vacations (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  starts_on date not null,
  ends_on date,                                      -- null = until turned off
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (ends_on is null or ends_on >= starts_on)
);
create index on public.vacations (user_id, updated_at);
select public.neuro_standard_table('public.vacations');

-- ── schedules (shared by routines, tasks, habits, meds, plants, pets…) ──
-- Mirrors `Rule` in src/foundation/types.ts. Expanded into dates by the
-- shared TypeScript engine (app + Edge Functions), never re-implemented in SQL.
create type public.repeat_kind as enum ('once', 'daily', 'weekly', 'monthly', 'yearly', 'dates', 'after_completion');

create table public.schedules (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  repeat public.repeat_kind not null,
  every_n smallint not null default 1 check (every_n >= 1),   -- daily: N days; weekly: N weeks; after_completion: N days
  weekdays smallint[] not null default '{}',                 -- 0=Sun…6=Sat
  month_day smallint check (month_day between 1 and 31),
  dates date[] not null default '{}',                        -- repeat='dates'
  times time[] not null default '{}',                        -- several per day
  start_date date not null,
  until_date date,
  skip_dates date[] not null default '{}',
  extra_dates date[] not null default '{}',
  rest_weekdays smallint[] not null default '{}',
  window_start_min smallint,                                 -- flexible completion window
  window_end_min smallint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (until_date is null or until_date >= start_date),
  check (repeat <> 'weekly' or cardinality(weekdays) > 0),
  check (repeat <> 'monthly' or month_day is not null)
);
create index on public.schedules (user_id, updated_at);
select public.neuro_standard_table('public.schedules');

create table public.schedule_pauses (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  schedule_id uuid not null references public.schedules(id) on delete cascade,
  starts_on date not null,
  ends_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index on public.schedule_pauses (schedule_id);
create index on public.schedule_pauses (user_id, updated_at);
select public.neuro_standard_table('public.schedule_pauses');

-- ── tags (shared) ───────────────────────────────────────────
create table public.tags (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  color text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (user_id, name)
);
select public.neuro_standard_table('public.tags');

-- ── idempotent operation log (offline queue replay safety) ──
-- Every mutating RPC takes an op_id generated on the device. Replaying
-- the same op after reconnecting returns the stored result, never
-- re-applies it.
create table public.client_ops (
  op_id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  result jsonb,
  created_at timestamptz not null default now()
);
create index on public.client_ops (user_id, created_at);
alter table public.client_ops enable row level security;
create policy owner_read on public.client_ops for select to authenticated using ((select auth.uid()) = user_id);
-- Inserts happen only inside security-definer RPCs.
