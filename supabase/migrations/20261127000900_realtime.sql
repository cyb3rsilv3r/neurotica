-- ═════════════════════════════════════════════════════════════
-- NEUROTICA · 0009 · Realtime: keep a user's devices in step.
-- Only tables where another device's change should appear live.
-- (RLS still applies: each user only receives their own rows.)
-- ═════════════════════════════════════════════════════════════
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.completions, public.reminders, public.reward_ledger, public.growth_events, public.tasks, public.routines, public.user_preferences, public.module_preferences;
  else
    raise notice 'supabase_realtime publication not found (fine outside Supabase)';
  end if;
end $$;
