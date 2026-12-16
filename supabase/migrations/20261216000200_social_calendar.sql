-- ═════════════════════════════════════════════════════════════
-- NEUROTICA · 0017 · Social calendar ("when am I free")
-- The device works out coarse free windows (30-minute steps) and
-- publishes ONLY those; no titles, places or notes ever leave it.
-- Friends open a link (no account). Each link has its own random
-- token; only its SHA-256 hash is stored, and it can be revoked.
-- Friends can ask for a time; the request lands in the owner's inbox.
-- Public reads/writes go through the `free-time` Edge Function only.
-- ═════════════════════════════════════════════════════════════
create table public.free_windows (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text check (length(display_name) <= 40),
  windows jsonb not null default '[]' check (jsonb_typeof(windows) = 'array' and pg_column_size(windows) <= 16384),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
select public.neuro_standard_table('public.free_windows');

create table public.share_links (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  label text not null default 'Friends' check (length(label) between 1 and 40),
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index on public.share_links (user_id, updated_at);
select public.neuro_standard_table('public.share_links');

create table public.slot_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  link_id uuid not null references public.share_links(id) on delete cascade,
  day date not null,
  start_min smallint not null check (start_min between 0 and 1439),
  end_min smallint not null check (end_min between 1 and 1440 and end_min > start_min),
  from_name text not null check (length(from_name) between 1 and 40),
  note text check (length(note) <= 280),
  status text not null default 'new' check (status in ('new', 'seen', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index on public.slot_requests (user_id, updated_at);
create index on public.slot_requests (link_id, created_at);
select public.neuro_standard_table('public.slot_requests');
-- Owners read and answer requests; only the Edge Function creates them.
drop policy owner_all on public.slot_requests;
create policy owner_read on public.slot_requests for select to authenticated using ((select auth.uid()) = user_id);
create policy owner_answer on public.slot_requests for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
revoke insert, delete on public.slot_requests from authenticated;
grant select, update on public.slot_requests to authenticated;
grant select, insert, update on public.free_windows, public.share_links to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.slot_requests;
  end if;
end $$;

-- Answering a request (runs as the caller, so RLS still applies).
create or replace function public.answer_slot_request(p_op_id uuid, p_id uuid, p_status text)
returns void language sql security invoker set search_path = public as $$
  update public.slot_requests set status = p_status where id = p_id and p_status in ('seen', 'accepted', 'declined');
$$;
revoke execute on function public.answer_slot_request(uuid, uuid, text) from public, anon;
grant execute on function public.answer_slot_request(uuid, uuid, text) to authenticated;
