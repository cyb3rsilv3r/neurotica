-- ═════════════════════════════════════════════════════════════
-- NEUROTICA · 0012 · Table privileges for the Data API
-- New Supabase projects don't give anon/authenticated CRUD by default.
-- Privileges follow each table's RLS policy, so RLS stays the gate:
--   owner_all            → signed-in users may read and write their rows
--   owner_read/read_all  → read-only (the server writes via RPCs)
--   owner_snooze/manual  → the one extra write that policy allows
-- anon gets nothing; TRUNCATE (which ignores RLS) is revoked from both.
-- ═════════════════════════════════════════════════════════════
revoke truncate, trigger, references on all tables in schema public from anon, authenticated;
revoke all on all tables in schema public from anon;
grant usage on schema public to authenticated, service_role;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

do $$
declare p record;
begin
  for p in select tablename, policyname from pg_policies where schemaname = 'public' loop
    case p.policyname
      when 'owner_all' then execute format('grant select, insert, update, delete on public.%I to authenticated', p.tablename);
      when 'owner_read', 'read_all' then execute format('grant select on public.%I to authenticated', p.tablename);
      when 'owner_snooze' then execute format('grant update (status, snoozed_until) on public.%I to authenticated', p.tablename);
      when 'owner_manual' then execute format('grant insert on public.%I to authenticated', p.tablename);
      else raise notice 'no grant rule for policy % on %', p.policyname, p.tablename;
    end case;
  end loop;
end $$;
grant select on public.player_stats, public.habit_plant_status to authenticated;

-- Future tables created with neuro_standard_table() get the same treatment.
create or replace function public.neuro_standard_table(tbl regclass) returns void
language plpgsql set search_path = public as $$
begin
  execute format('drop trigger if exists touch on %s', tbl);
  execute format('create trigger touch before insert or update on %s for each row execute function public.touch_updated_at()', tbl);
  execute format('alter table %s enable row level security', tbl);
  execute format('drop policy if exists owner_all on %s', tbl);
  execute format('create policy owner_all on %s for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', tbl);
  execute format('revoke all on %s from anon', tbl);
  execute format('grant select, insert, update, delete on %s to authenticated', tbl);
  execute format('grant all on %s to service_role', tbl);
end $$;
revoke execute on function public.neuro_standard_table(regclass) from public, anon, authenticated;
