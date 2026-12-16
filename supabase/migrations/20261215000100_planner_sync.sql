-- ═════════════════════════════════════════════════════════════
-- NEUROTICA · 0013 · StrucDoist planner fields
-- Deadline (due_date/due_time) stays separate from the plan
-- (plan_date/plan_start/plan_minutes). Sections are per user.
-- ═════════════════════════════════════════════════════════════
alter table public.tasks
  add column kind text not null default 'todo' check (kind in ('todo', 'homework')),
  add column section_id text,
  add column color text check (color is null or color ~ '^#[0-9a-fA-F]{6}$'),
  add column plan_date date,
  add column plan_start time,
  add column plan_minutes integer check (plan_minutes between 5 and 1440),
  add column subtasks jsonb not null default '[]',
  add column repeat jsonb,
  add column alarm jsonb,
  add column extra jsonb not null default '{}',
  add constraint tasks_plan_start_needs_date check (plan_start is null or plan_date is not null);
create index tasks_plan_idx on public.tasks (user_id, plan_date) where deleted_at is null;

create table public.planner_sections (
  user_id uuid not null references auth.users(id) on delete cascade,
  key text not null check (length(key) between 1 and 64),
  name text not null check (length(name) between 1 and 60),
  color text not null check (color ~ '^#[0-9a-fA-F]{6}$'),
  icon text not null default '📌',
  builtin text check (builtin in ('inbox', 'appointments', 'outings', 'bills', 'shopping', 'wishlist')),
  hidden boolean not null default false,
  position smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (user_id, key)
);
create index on public.planner_sections (user_id, updated_at);
select public.neuro_standard_table('public.planner_sections');

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.planner_sections;
  end if;
end $$;
