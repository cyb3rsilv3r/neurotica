-- ═════════════════════════════════════════════════════════════
-- NEUROTICA · 0004 · Universal reminders + notification delivery
-- A reminder stays actionable until resolved. Dismissing a
-- notification never completes the underlying activity.
-- ═════════════════════════════════════════════════════════════

-- How a source wants to be reminded (one policy per source).
create table public.reminder_policies (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  source_type public.source_type not null,
  source_id uuid not null,
  enabled boolean not null default true,
  lead_minutes integer not null default 0,           -- fire N minutes before the occurrence
  repeat_every_minutes integer,                      -- escalation interval while unresolved
  max_repeats smallint not null default 3,
  respect_quiet_hours boolean not null default true,
  private_text boolean not null default false,       -- lock-screen privacy: hide details
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (user_id, source_type, source_id)
);
create index on public.reminder_policies (user_id, updated_at);
select public.neuro_standard_table('public.reminder_policies');

create type public.reminder_status as enum ('scheduled', 'fired', 'snoozed', 'resolved', 'dismissed');

create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  occurrence_key text not null,
  source_type public.source_type not null,
  source_id uuid not null,
  title text not null,
  fire_at timestamptz not null,
  status public.reminder_status not null default 'scheduled',
  snoozed_until timestamptz,
  fire_count smallint not null default 0,
  last_fired_at timestamptz,
  resolved_at timestamptz,
  resolution text,                                   -- completed, skipped, rescheduled, low_energy…
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, occurrence_key)
);
create index on public.reminders (status, fire_at);
create index on public.reminders (user_id, updated_at);
alter table public.reminders enable row level security;
create policy owner_read on public.reminders for select to authenticated using ((select auth.uid()) = user_id);
-- Clients may snooze/dismiss their own reminders, but cannot mark them
-- resolved directly (resolution comes from the completion log).
create policy owner_snooze on public.reminders for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id and status in ('snoozed', 'dismissed', 'fired', 'scheduled'));
create trigger touch before insert or update on public.reminders for each row execute function public.touch_updated_at();

create table public.push_subscriptions (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth_secret text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
select public.neuro_standard_table('public.push_subscriptions');

create table public.notification_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  reminder_id uuid references public.reminders(id) on delete set null,
  channel text not null check (channel in ('push', 'in_app', 'email')),
  sent_at timestamptz not null default now(),
  ok boolean not null,
  error text
);
create index on public.notification_log (user_id, sent_at);
alter table public.notification_log enable row level security;
create policy owner_read on public.notification_log for select to authenticated using ((select auth.uid()) = user_id);
