-- ═════════════════════════════════════════════════════════════
-- NEUROTICA · 0005 · Shared inventory engine + photos/attachments
-- One inventory engine serves skincare, medication stock, groceries,
-- household & pet supplies, period products, laundry products…
-- ═════════════════════════════════════════════════════════════

create type public.inventory_kind as enum ('skincare', 'haircare', 'oral', 'medication', 'period', 'grocery', 'household', 'laundry', 'pet_supply', 'beauty', 'other');
create type public.item_status as enum ('active', 'paused', 'discontinued', 'archived');

create table public.inventory_items (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind public.inventory_kind not null,
  name text not null,
  brand text,
  category text,
  quantity numeric not null default 0,              -- maintained by inventory_events
  unit text not null default 'unit',
  low_stock_at numeric,                             -- restock reminder threshold
  location text,                                    -- fridge, pantry, bathroom shelf…
  purchased_on date,
  opened_on date,
  expires_on date,
  pao_months smallint,                              -- period after opening
  price numeric(12, 2),
  status public.item_status not null default 'active',
  details jsonb not null default '{}',              -- tracker-specific (ingredients, concerns, rating…)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index on public.inventory_items (user_id, kind) where deleted_at is null;
create index on public.inventory_items (user_id, updated_at);
select public.neuro_standard_table('public.inventory_items');

alter table public.routine_steps
  add constraint routine_steps_linked_item_fk foreign key (linked_item_id) references public.inventory_items(id) on delete set null;
create index on public.routine_steps (linked_item_id);

-- Every quantity change is an event (use, restock, purchase, adjust).
-- A completion can use an item at most once: unique (completion_id, item_id).
create table public.inventory_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  item_id uuid not null references public.inventory_items(id) on delete cascade,
  delta numeric not null,
  reason text not null check (reason in ('use', 'restock', 'purchase', 'adjust', 'undo')),
  completion_id uuid references public.completions(id) on delete set null,
  occurrence_key text,                              -- usage is deduplicated per occurrence
  undone_at timestamptz,                            -- set when the completion is undone (an 'undo' event restores stock)
  note text,
  happened_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index inventory_events_once_per_occurrence on public.inventory_events (user_id, occurrence_key, item_id) where reason = 'use' and undone_at is null;
create index on public.inventory_events (item_id, happened_at);
create index on public.inventory_events (user_id, updated_at);
alter table public.inventory_events enable row level security;
create policy owner_read on public.inventory_events for select to authenticated using ((select auth.uid()) = user_id);
create policy owner_manual on public.inventory_events for insert to authenticated
  with check ((select auth.uid()) = user_id and completion_id is null and occurrence_key is null and reason in ('restock', 'purchase', 'adjust'));
create trigger touch before insert or update on public.inventory_events for each row execute function public.touch_updated_at();

-- Keep inventory_items.quantity equal to the sum of its events.
create or replace function public.apply_inventory_event() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.inventory_items set quantity = quantity + new.delta where id = new.item_id and user_id = new.user_id;
  if not found then raise exception 'inventory item not found for this user'; end if;
  return new;
end $$;
create trigger inventory_event_apply after insert on public.inventory_events for each row execute function public.apply_inventory_event();

-- ── photos & attachments (files live in Storage; see 0008) ──
create table public.photos (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  bucket text not null default 'private-media',
  path text not null,                                -- {user_id}/{kind}/{id}.jpg
  kind text not null,                                -- skin, outfit, clothing, plant, pet, food, product, hair…
  angle text,                                        -- front / left / right / custom (skin progress)
  taken_at timestamptz not null default now(),
  width integer,
  height integer,
  bytes integer,
  sensitive boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (bucket, path),
  check (split_part(path, '/', 1) = user_id::text)
);
create index on public.photos (user_id, kind, taken_at);
create index on public.photos (user_id, updated_at);
select public.neuro_standard_table('public.photos');

create table public.attachments (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  photo_id uuid references public.photos(id) on delete cascade,
  document_path text,                                -- non-image files in the documents bucket
  entity_type text not null,                         -- routine, completion, inventory_item, pet, plant…
  entity_id uuid not null,
  role text,                                         -- cover, progress, receipt, certificate…
  position smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (photo_id is not null or document_path is not null)
);
create index on public.attachments (entity_type, entity_id);
create index on public.attachments (user_id, updated_at);
select public.neuro_standard_table('public.attachments');
