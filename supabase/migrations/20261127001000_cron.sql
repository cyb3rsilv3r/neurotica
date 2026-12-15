-- ═════════════════════════════════════════════════════════════
-- NEUROTICA · 0010 · Scheduled jobs (Supabase Cron + pg_net)
-- Prerequisites (once, in the dashboard):
--   1. Database → Extensions: enable pg_cron and pg_net
--   2. Vault: add secrets `project_url` (https://<ref>.supabase.co)
--      and `cron_secret` (any long random string; also set it as the
--      CRON_SECRET Edge Function secret)
-- The service-role key is never stored here or in the app.
-- ═════════════════════════════════════════════════════════════
do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') or not exists (select 1 from pg_extension where extname = 'pg_net') then
    raise notice 'pg_cron/pg_net not enabled yet: skipping job setup. Enable them and re-run this migration.';
    return;
  end if;

  -- Every 15 min: expand schedules into occurrences + reminders for the next 3 days.
  perform cron.schedule('neurotica-generate-occurrences', '*/15 * * * *', $job$
    select net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/generate-occurrences',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
      body := '{}'::jsonb)
  $job$);

  -- Every minute: fire due reminders (web push) and escalate unresolved ones.
  perform cron.schedule('neurotica-send-reminders', '* * * * *', $job$
    select net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/send-reminders',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
      body := '{}'::jsonb)
  $job$);

  -- Every 30 min: mark overdue occurrences as missed (no penalties beyond optional strikes).
  perform cron.schedule('neurotica-mark-missed', '*/30 * * * *', $job$ select public.mark_missed(now()) $job$);
end $$;
