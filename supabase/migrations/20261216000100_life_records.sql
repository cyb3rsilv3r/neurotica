-- ═════════════════════════════════════════════════════════════
-- NEUROTICA · 0016 · Everything else syncs
-- One owner-only table for the areas that don't need their own
-- relational shape yet (events, bills, savings, pets, meds,
-- products, closet metadata, journal, …). Each record keeps the
-- app's own stable id as `key`. Photos are NOT stored here: image
-- bytes stay on the device; records only hold the photo's id.
-- ═════════════════════════════════════════════════════════════
create table public.life_records (
  user_id uuid not null references auth.users(id) on delete cascade,
  collection text not null check (collection in (
    'courses','events','pets','petCare','petVisits','dayColors','transactions','savingsGoals','savingsTx',
    'bills','subscriptions','budgets','shopping','wishlist','meds','food','workouts','products','photos',
    'plants','books','movies','closet','closetSpots','outfits','ootdLog',
    'journal','morning','night','water','weeks','colorOfDay','done','single')),
  key text not null check (length(key) between 1 and 120),
  data jsonb not null check (pg_column_size(data) <= 65536),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (user_id, collection, key)
);
create index life_records_sync_idx on public.life_records (user_id, updated_at);
select public.neuro_standard_table('public.life_records');
grant select, insert, update on public.life_records to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.life_records;
  end if;
end $$;
