-- ═════════════════════════════════════════════════════════════
-- NEUROTICA · 0002 · Tasks, projects, routines, habits
-- ═════════════════════════════════════════════════════════════

create type public.priority as enum ('low', 'medium', 'high');

create table public.projects (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  notes text,
  color text,
  due_date date,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index on public.projects (user_id, updated_at);
select public.neuro_standard_table('public.projects');

create table public.tasks (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (length(title) between 1 and 500),
  notes text,
  priority public.priority not null default 'medium',
  due_date date,
  due_time time,
  schedule_id uuid references public.schedules(id) on delete set null,  -- recurring task
  parent_id uuid references public.tasks(id) on delete cascade,          -- subtask
  project_id uuid references public.projects(id) on delete set null,
  est_minutes integer check (est_minutes >= 0),
  in_inbox boolean not null default false,                               -- brain dump, not yet sorted
  position double precision,                                             -- manual ordering
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
-- Completion state lives in public.completions (single source of truth).
create index on public.tasks (user_id, updated_at);
create index on public.tasks (user_id, due_date) where deleted_at is null;
create index on public.tasks (parent_id);
create index on public.tasks (project_id);
create index on public.tasks (schedule_id);
select public.neuro_standard_table('public.tasks');

create table public.task_dependencies (
  user_id uuid not null references auth.users(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  depends_on_id uuid not null references public.tasks(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (task_id, depends_on_id),
  check (task_id <> depends_on_id)
);
create index on public.task_dependencies (depends_on_id);
select public.neuro_standard_table('public.task_dependencies');

create table public.task_tags (
  user_id uuid not null references auth.users(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  tag_id uuid not null references public.tags(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (task_id, tag_id)
);
create index on public.task_tags (tag_id);
select public.neuro_standard_table('public.task_tags');

-- ── routines (universal routine engine) ─────────────────────
create type public.step_type as enum ('check', 'timer', 'quantity', 'medication', 'product', 'photo', 'measurement', 'journal', 'finance', 'inventory', 'input', 'routine');

create table public.routines (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (length(name) between 1 and 120),
  description text,
  icon text,
  color text,
  category text not null default 'general',          -- skincare, cleaning, pet care…
  schedule_id uuid references public.schedules(id) on delete set null,
  sequential boolean not null default true,
  priority public.priority not null default 'medium',
  accountability smallint check (accountability between 0 and 3),  -- null = profile default
  est_minutes integer,
  deadline_minutes integer,                           -- after start time
  paused_until date,
  template_key text,                                  -- which template it came from
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index on public.routines (user_id, updated_at);
create index on public.routines (schedule_id);
select public.neuro_standard_table('public.routines');

create table public.routine_steps (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  routine_id uuid not null references public.routines(id) on delete cascade,
  position smallint not null,
  title text not null,
  type public.step_type not null default 'check',
  essential boolean not null default true,            -- kept in low-energy mode
  minutes integer,
  wait_after_seconds integer,                         -- e.g. let a serum absorb
  unit text,                                          -- quantity / measurement
  usage_amount numeric not null default 1,            -- product / medication steps
  linked_routine_id uuid references public.routines(id) on delete set null,   -- nested routine (referenced, never copied)
  linked_item_id uuid,                                -- inventory item (FK added in 0005)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (type <> 'routine' or linked_routine_id is not null),
  check (linked_routine_id is null or linked_routine_id <> routine_id)
);
create index on public.routine_steps (routine_id, position);
create index on public.routine_steps (user_id, updated_at);
create index on public.routine_steps (linked_routine_id);
select public.neuro_standard_table('public.routine_steps');

-- ── habits (each can grow a virtual fruit plant – see 0006) ─
create table public.habits (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (length(name) between 1 and 120),
  description text,
  icon text,
  color text,
  category text,
  schedule_id uuid references public.schedules(id) on delete set null,
  target_quantity numeric,
  unit text,
  linked_routine_id uuid references public.routines(id) on delete set null,  -- completing the routine counts for the habit
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index on public.habits (user_id, updated_at);
create index on public.habits (linked_routine_id);
create index on public.habits (schedule_id);
select public.neuro_standard_table('public.habits');
