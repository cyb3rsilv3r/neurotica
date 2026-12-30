-- NEUROTICA · 0019 · Shared tester notes
-- Testers (any signed-in account) can add notes and read their own.
-- Only app admins can read everyone's notes and change statuses.
create table if not exists public.app_admins (user_id uuid primary key references auth.users(id) on delete cascade);
alter table public.app_admins enable row level security;
create policy admins_read_self on public.app_admins for select to authenticated using ((select auth.uid()) = user_id);
-- (The owner's user id is inserted directly in the database, not here.)

create or replace function public.is_app_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.app_admins where user_id = (select auth.uid()));
$$;
revoke execute on function public.is_app_admin() from public, anon;
grant execute on function public.is_app_admin() to authenticated;

create table public.feedback_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  author text check (length(author) <= 60),
  type text not null check (type in ('bug','feature','design','navigation','inconvenience','missing','idea','observation')),
  text text not null check (length(text) between 1 and 4000),
  has_solution text check (has_solution in ('yes','no','unsure')),
  solution text check (length(solution) <= 4000),
  priority text not null default 'medium' check (priority in ('low','medium','high')),
  status text not null default 'new' check (status in ('new','considering','planned','in-progress','fixed','retest','resolved')),
  context jsonb not null default '{}' check (pg_column_size(context) <= 4096),
  photo text check (length(photo) <= 600000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.feedback_notes (created_at desc);
create index on public.feedback_notes (user_id);
alter table public.feedback_notes enable row level security;
create policy fb_insert_own on public.feedback_notes for insert to authenticated with check ((select auth.uid()) = user_id and status = 'new');
create policy fb_read on public.feedback_notes for select to authenticated using ((select auth.uid()) = user_id or (select public.is_app_admin()));
create policy fb_admin_update on public.feedback_notes for update to authenticated using ((select public.is_app_admin())) with check ((select public.is_app_admin()));
create policy fb_delete on public.feedback_notes for delete to authenticated using ((select auth.uid()) = user_id or (select public.is_app_admin()));
grant select, insert, update, delete on public.feedback_notes to authenticated;
create or replace function public.feedback_touch() returns trigger language plpgsql set search_path = public as $$
begin new.updated_at = now(); return new; end $$;
create trigger feedback_touch before update on public.feedback_notes for each row execute function public.feedback_touch();
