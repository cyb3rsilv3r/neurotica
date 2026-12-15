-- ═════════════════════════════════════════════════════════════
-- NEUROTICA · 0006 · Rewards, habit garden, apartment customisation
-- All balances are derived from append-only ledgers written only by
-- server functions. Nothing a user earned is ever taken away for
-- missing something.
-- ═════════════════════════════════════════════════════════════

-- Tunable reward values (spec §16 preliminary numbers).
create table public.reward_rules (
  key text primary key,          -- step, routine, task, chore, habit, medication, weekly_goal, monthly_goal
  xp integer not null,
  coins integer not null,
  note text
);
insert into public.reward_rules (key, xp, coins, note) values
  ('step', 5, 1, 'each routine step, once per occurrence'),
  ('routine', 20, 5, 'full OR essential (low-energy) completion'),
  ('task', 10, 2, 'standalone task'),
  ('chore', 15, 3, 'scheduled chore'),
  ('habit', 10, 2, 'habit check-in'),
  ('medication', 5, 1, 'scheduled dose only; as-needed doses earn nothing'),
  ('weekly_goal', 50, 15, null),
  ('monthly_goal', 150, 40, null);
alter table public.reward_rules enable row level security;
create policy read_all on public.reward_rules for select to authenticated using (true);

create table public.reward_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  idem_key text not null,                         -- duplicate-prevention guarantee
  ref text not null,                              -- grouping key (e.g. completion:<occurrence_key>)
  xp integer not null default 0,
  coins integer not null default 0,
  reason text not null,
  created_at timestamptz not null default now(),
  unique (user_id, idem_key)
);
create index on public.reward_ledger (user_id, ref);
create index on public.reward_ledger (user_id, created_at);
alter table public.reward_ledger enable row level security;
create policy owner_read on public.reward_ledger for select to authenticated using ((select auth.uid()) = user_id);

create or replace view public.player_stats with (security_invoker = true) as
  select user_id, coalesce(sum(xp), 0)::int as xp, coalesce(sum(coins), 0)::int as coins
  from public.reward_ledger group by user_id;

-- ── Fruits of Your Labor ────────────────────────────────────
create table public.fruit_varieties (
  id text primary key,                            -- strawberry, golden_apple…
  name text not null,
  form text not null check (form in ('tree', 'bush', 'vine', 'potted', 'patch')),
  rarity text not null default 'common' check (rarity in ('common', 'rare', 'seasonal')),
  harvest_threshold integer not null default 14,  -- eligible completions per harvest (tunable)
  yield integer not null default 3,
  sell_coins integer not null default 2,
  unlock_rule jsonb,                              -- null = available to everyone
  sort smallint not null default 0
);
insert into public.fruit_varieties (id, name, form, harvest_threshold, yield, sort) values
  ('strawberry', 'Strawberries', 'patch', 10, 5, 1), ('cherry', 'Cherries', 'tree', 18, 6, 2),
  ('grape', 'Grapes', 'vine', 14, 6, 3), ('peach', 'Peaches', 'tree', 18, 4, 4),
  ('blueberry', 'Blueberries', 'bush', 12, 8, 5), ('apple', 'Apples', 'tree', 18, 4, 6),
  ('lemon', 'Lemons', 'potted', 14, 3, 7), ('orange', 'Oranges', 'tree', 18, 4, 8),
  ('watermelon', 'Watermelon', 'patch', 21, 1, 9), ('raspberry', 'Raspberries', 'bush', 12, 6, 10),
  ('blackberry', 'Blackberries', 'bush', 12, 6, 11), ('mango', 'Mangoes', 'tree', 21, 3, 12),
  ('pear', 'Pears', 'tree', 18, 4, 13), ('pomegranate', 'Pomegranates', 'bush', 21, 2, 14),
  ('pineapple', 'Pineapples', 'potted', 21, 1, 15);
insert into public.fruit_varieties (id, name, form, rarity, harvest_threshold, yield, sell_coins, unlock_rule, sort) values
  ('golden_apple', 'Golden apples', 'tree', 'rare', 30, 2, 10, '{"harvests": 10}', 20),
  ('heart_strawberry', 'Heart-shaped strawberries', 'patch', 'rare', 20, 3, 8, '{"harvests": 5}', 21),
  ('pink_lemon', 'Pink lemons', 'potted', 'rare', 24, 2, 8, '{"harvests": 8}', 22),
  ('rainbow_grape', 'Rainbow grapes', 'vine', 'rare', 30, 3, 10, '{"varieties_grown": 5}', 23);
alter table public.fruit_varieties enable row level security;
create policy read_all on public.fruit_varieties for select to authenticated using (true);

create table public.habit_plants (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  habit_id uuid not null unique references public.habits(id) on delete cascade,
  variety_id text not null references public.fruit_varieties(id),
  nickname text,
  -- growth = count of non-voided growth_events (never decreases for missed days)
  harvest_count integer not null default 0,
  points_at_last_harvest integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index on public.habit_plants (user_id, updated_at);
select public.neuro_standard_table('public.habit_plants');

-- One growth point per eligible completion, enforced by the unique key.
create table public.growth_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plant_id uuid not null references public.habit_plants(id) on delete cascade,
  completion_id uuid not null references public.completions(id) on delete cascade,
  occurrence_key text not null,                     -- the completion that caused it
  growth_key text not null,                         -- 'habit:<id>@<date>': one point per habit-day, whatever triggered it
  points integer not null default 1,
  voided_at timestamptz,                            -- only when the completion itself is undone
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index growth_once on public.growth_events (plant_id, growth_key) where voided_at is null;
create index on public.growth_events (user_id, occurrence_key);
create index on public.growth_events (user_id, updated_at);
alter table public.growth_events enable row level security;
create policy owner_read on public.growth_events for select to authenticated using ((select auth.uid()) = user_id);
create trigger touch before insert or update on public.growth_events for each row execute function public.touch_updated_at();

create table public.harvests (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  plant_id uuid not null references public.habit_plants(id) on delete cascade,
  variety_id text not null references public.fruit_varieties(id),
  quantity integer not null,
  harvest_number integer not null,
  created_at timestamptz not null default now(),
  unique (plant_id, harvest_number)
);
create index on public.harvests (user_id, created_at);
alter table public.harvests enable row level security;
create policy owner_read on public.harvests for select to authenticated using ((select auth.uid()) = user_id);

create table public.fruit_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  variety_id text not null references public.fruit_varieties(id),
  delta integer not null,
  reason text not null,                             -- harvest, sell, craft, gift_pet
  idem_key text not null,
  created_at timestamptz not null default now(),
  unique (user_id, idem_key)
);
alter table public.fruit_ledger enable row level security;
create policy owner_read on public.fruit_ledger for select to authenticated using ((select auth.uid()) = user_id);

-- Growth stage from points (spec §14). Mature plants stay mature after harvest.
create or replace function public.plant_stage(total integer, since_harvest integer, threshold integer, harvested integer)
returns text language sql immutable as $$
  select case
    when harvested = 0 and since_harvest < ceil(threshold * 0.15) then 'seed'
    when harvested = 0 and since_harvest < ceil(threshold * 0.35) then 'sprout'
    when harvested = 0 and since_harvest < ceil(threshold * 0.55) then 'young'
    when since_harvest < ceil(threshold * 0.70) then 'mature'
    when since_harvest < ceil(threshold * 0.85) then 'flowering'
    when since_harvest < threshold then 'fruiting'
    else 'ready'
  end
$$;

create or replace view public.habit_plant_status with (security_invoker = true) as
  select p.id, p.user_id, p.habit_id, p.variety_id, p.nickname, p.harvest_count,
         coalesce(g.total, 0)::int as total_points,
         (coalesce(g.total, 0) - p.points_at_last_harvest)::int as points_since_harvest,
         v.harvest_threshold,
         greatest(v.harvest_threshold - (coalesce(g.total, 0) - p.points_at_last_harvest), 0)::int as remaining,
         public.plant_stage(coalesce(g.total, 0)::int, (coalesce(g.total, 0) - p.points_at_last_harvest)::int, v.harvest_threshold, p.harvest_count) as stage
  from public.habit_plants p
  join public.fruit_varieties v on v.id = p.variety_id
  left join (select plant_id, sum(points) as total from public.growth_events where voided_at is null group by plant_id) g on g.plant_id = p.id
  where p.deleted_at is null;

-- ── apartment: rooms, catalog, ownership, configurations ────
create table public.rooms (
  id text primary key,
  name text not null,
  position smallint not null
);
insert into public.rooms values ('bedroom', 'Bedroom', 1), ('bathroom', 'Bathroom', 2), ('kitchen', 'Kitchen', 3),
  ('utility', 'Utility & laundry', 4), ('office', 'Office', 5), ('living', 'Living room', 6), ('balcony', 'Balcony garden', 7);
alter table public.rooms enable row level security;
create policy read_all on public.rooms for select to authenticated using (true);

-- Functional furniture sits on fixed anchors; decorations can move.
create table public.catalog_items (
  id text primary key,
  room_id text references public.rooms(id),        -- null = any room
  anchor text,                                     -- e.g. 'bed', 'vanity'; null = free-placement decor
  category text not null,                          -- furniture, wallpaper, flooring, decor, lighting, pet_item…
  name text not null,
  theme text,                                      -- y2k, gothic, pastel…
  price_coins integer not null default 0,
  is_default boolean not null default false,       -- owned from day one (functional furniture is never locked)
  unlock_rule jsonb,
  asset_path text,                                 -- public-assets bucket
  layer text not null default 'furniture',         -- base, architecture, windows, furniture, interactive, decor, lighting, effects
  seasonal text,
  sort smallint not null default 0
);
insert into public.catalog_items (id, room_id, anchor, category, name, is_default, layer) values
  ('bed_basic', 'bedroom', 'bed', 'furniture', 'Simple bed', true, 'interactive'),
  ('alarm_basic', 'bedroom', 'alarm_clock', 'furniture', 'Alarm clock', true, 'interactive'),
  ('wardrobe_basic', 'bedroom', 'wardrobe', 'furniture', 'Wardrobe', true, 'interactive'),
  ('mirror_basic', 'bedroom', 'mirror', 'furniture', 'Standing mirror', true, 'interactive'),
  ('vanity_basic', 'bathroom', 'vanity', 'furniture', 'Vanity', true, 'interactive'),
  ('cabinet_basic', 'bathroom', 'medicine_cabinet', 'furniture', 'Medicine cabinet', true, 'interactive'),
  ('fridge_basic', 'kitchen', 'fridge', 'furniture', 'Fridge', true, 'interactive'),
  ('stove_basic', 'kitchen', 'stove', 'furniture', 'Stove', true, 'interactive'),
  ('washer_basic', 'utility', 'washer', 'furniture', 'Washing machine', true, 'interactive'),
  ('desk_basic', 'office', 'computer', 'furniture', 'Desk & computer', true, 'interactive'),
  ('safe_basic', 'office', 'safe', 'furniture', 'Piggy bank', true, 'interactive'),
  ('tv_basic', 'living', 'tv', 'furniture', 'Television', true, 'interactive'),
  ('shelf_basic', 'living', 'bookshelf', 'furniture', 'Bookshelf', true, 'interactive'),
  ('garden_basic', 'balcony', 'habit_garden', 'furniture', 'Planter boxes', true, 'interactive'),
  ('wall_cream', null, null, 'wallpaper', 'Cream wallpaper', true, 'base'),
  ('floor_oak', null, null, 'flooring', 'Oak floor', true, 'base');
insert into public.catalog_items (id, room_id, anchor, category, name, theme, price_coins, layer) values
  ('wall_y2k_hearts', null, null, 'wallpaper', 'Y2K hearts wallpaper', 'y2k', 120, 'base'),
  ('wall_gothic_damask', null, null, 'wallpaper', 'Gothic damask', 'gothic', 150, 'base'),
  ('lamp_lava', null, null, 'lighting', 'Lava lamp', 'y2k', 60, 'lighting'),
  ('plush_bunny', null, null, 'decor', 'Bunny plush', 'pastel', 40, 'decor');
alter table public.catalog_items enable row level security;
create policy read_all on public.catalog_items for select to authenticated using (true);

create table public.owned_items (
  user_id uuid not null references auth.users(id) on delete cascade,
  item_id text not null references public.catalog_items(id),
  source text not null default 'default' check (source in ('default', 'purchase', 'achievement', 'quest', 'gift')),
  acquired_at timestamptz not null default now(),
  primary key (user_id, item_id)
);
alter table public.owned_items enable row level security;
create policy owner_read on public.owned_items for select to authenticated using ((select auth.uid()) = user_id);

create table public.room_configs (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  room_id text not null references public.rooms(id),
  name text not null default 'Current',
  is_active boolean not null default true,
  anchors jsonb not null default '{}',             -- { "bed": "bed_basic", … }
  decor jsonb not null default '[]',               -- [{ "item": "plush_bunny", "x": 0.42, "y": 0.8 }]
  wallpaper_id text references public.catalog_items(id),
  floor_id text references public.catalog_items(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create unique index room_configs_one_active on public.room_configs (user_id, room_id) where is_active and deleted_at is null;
create index on public.room_configs (user_id, updated_at);
select public.neuro_standard_table('public.room_configs');

-- Only owned items may be equipped.
create or replace function public.check_room_config_owned() returns trigger
language plpgsql security definer set search_path = public as $$
declare v text;
begin
  for v in select value from jsonb_each_text(new.anchors)
    union all select coalesce(new.wallpaper_id, 'wall_cream') union all select coalesce(new.floor_id, 'floor_oak')
    union all select d->>'item' from jsonb_array_elements(new.decor) d
  loop
    if not exists (select 1 from public.owned_items where user_id = new.user_id and item_id = v) then
      raise exception 'item % is not owned', v using errcode = 'P0001';
    end if;
  end loop;
  return new;
end $$;
create trigger room_config_owned before insert or update on public.room_configs for each row execute function public.check_room_config_owned();
