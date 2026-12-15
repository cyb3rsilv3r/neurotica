// Cron (every minute): deliver due reminders by Web Push and escalate
// unresolved ones per their policy. Dismissing a notification never
// completes anything: only the completion log resolves a reminder.
// Secrets: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT, CRON_SECRET.
import webpush from 'npm:web-push@3';
import { adminClient, assertCron, handle } from '../_shared/auth.ts';
import { modulePrefFromRow, prefsFromRow, reminderDelivery } from '../_shared/personalize.ts';

Deno.serve(handle(async (req) => {
  assertCron(req);
  webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT')!, Deno.env.get('VAPID_PUBLIC_KEY')!, Deno.env.get('VAPID_PRIVATE_KEY')!);
  const db = adminClient();
  const now = new Date();
  const nowIso = now.toISOString();

  const { data: due, error } = await db.from('reminders').select('*')
    .or(`and(status.eq.scheduled,fire_at.lte.${nowIso}),and(status.eq.snoozed,snoozed_until.lte.${nowIso}),status.eq.fired`)
    .limit(500);
  if (error) throw error;
  let sent = 0;

  for (const r of due ?? []) {
    const { data: pol } = await db.from('reminder_policies').select('*').eq('user_id', r.user_id).eq('source_type', r.source_type).eq('source_id', r.source_id).maybeSingle();
    if (r.status === 'fired') {
      // Escalation: repeat while unresolved, up to max_repeats.
      if (!pol?.repeat_every_minutes || r.fire_count > (pol.max_repeats ?? 0)) continue;
      if (Date.parse(r.last_fired_at) + pol.repeat_every_minutes * 60_000 > now.getTime()) continue;
    }
    const { data: prof } = await db.from('profiles').select('preferences, time_zone').eq('user_id', r.user_id).single();
    const { data: upRow } = await db.from('user_preferences').select('*').eq('user_id', r.user_id).maybeSingle();
    const { data: mpRow } = r.module_id ? await db.from('module_preferences').select('*').eq('user_id', r.user_id).eq('module_id', r.module_id).maybeSingle() : { data: null };
    const delivery = r.module_id ? reminderDelivery(r.module_id, prefsFromRow(upRow), mpRow ? modulePrefFromRow(mpRow) : undefined, { essential: pol?.essential ?? undefined }, now.getTime()) : 'send';
    if (delivery === 'defer') continue; // simplicity mode: stays in the inbox, pushed later
    if (delivery === 'hold') {
      // Module switched off: keep it visible in the in-app inbox, no push.
      await db.from('reminders').update({ status: 'fired', fire_count: r.fire_count + 1, last_fired_at: nowIso }).eq('id', r.id);
      await db.from('notification_log').insert({ user_id: r.user_id, reminder_id: r.id, channel: 'in_app', ok: true });
      continue;
    }
    if (pol?.respect_quiet_hours !== false && inQuietHours(prof?.preferences?.quiet, prof?.time_zone ?? 'UTC', now)) continue;

    const body = pol?.private_text ? 'You have a reminder' : r.title;
    const payload = JSON.stringify({ title: pol?.private_text ? 'Neurotica' : 'Reminder', body, tag: r.occurrence_key, url: `/?reminder=${r.id}` });
    const { data: subs } = await db.from('push_subscriptions').select('*').eq('user_id', r.user_id).is('deleted_at', null);
    for (const s of subs ?? []) {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth_secret } }, payload);
        await db.from('notification_log').insert({ user_id: r.user_id, reminder_id: r.id, channel: 'push', ok: true });
        sent++;
      } catch (e: any) {
        await db.from('notification_log').insert({ user_id: r.user_id, reminder_id: r.id, channel: 'push', ok: false, error: String(e?.statusCode ?? e) });
        if (e?.statusCode === 404 || e?.statusCode === 410) await db.from('push_subscriptions').update({ deleted_at: nowIso }).eq('id', s.id);
      }
    }
    await db.from('reminders').update({ status: 'fired', fire_count: r.fire_count + 1, last_fired_at: nowIso }).eq('id', r.id);
  }
  return Response.json({ ok: true, considered: due?.length ?? 0, sent });
}));

function inQuietHours(q: { start: string; end: string } | undefined, tz: string, now: Date) {
  if (!q?.start || !q?.end) return false;
  const hm = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now);
  return q.start < q.end ? hm >= q.start && hm < q.end : hm >= q.start || hm < q.end;
}
