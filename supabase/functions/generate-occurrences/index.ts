// Cron (every 15 min): expand every user's schedules into occurrences
// for the next few days (in their own time zone) and create reminders
// for sources with a reminder policy. Idempotent: upserts by key.
import { addDays, todayIn, zonedInstant } from '../_shared/time.ts';
import { occurrences, ruleFromRow, type Ctx } from '../_shared/schedule.ts';
import { adminClient, assertCron, handle } from '../_shared/auth.ts';
import { generatesActivity, modulePrefFromRow, prefsFromRow } from '../_shared/personalize.ts';

const HORIZON_DAYS = 3;
const SOURCES = [
  { type: 'routine', table: 'routines', title: 'name', extra: 'deadline_minutes, paused_until, archived_at' },
  { type: 'task', table: 'tasks', title: 'title', extra: 'due_time' },
  { type: 'habit', table: 'habits', title: 'name', extra: 'archived_at' },
] as const;

Deno.serve(handle(async (req) => {
  assertCron(req);
  const db = adminClient();
  const { data: profiles, error } = await db.from('profiles').select('user_id, time_zone');
  if (error) throw error;
  let made = 0, reminders = 0;

  for (const p of profiles ?? []) {
    const tz = p.time_zone || 'UTC';
    const today = todayIn(tz);
    const until = addDays(today, HORIZON_DAYS);
    const [{ data: vac }, { data: pauses }, { data: policies }] = await Promise.all([
      db.from('vacations').select('starts_on, ends_on').eq('user_id', p.user_id).is('deleted_at', null),
      db.from('schedule_pauses').select('schedule_id, starts_on, ends_on').eq('user_id', p.user_id).is('deleted_at', null),
      db.from('reminder_policies').select('*').eq('user_id', p.user_id).eq('enabled', true).is('deleted_at', null),
    ]);
    const vacations = (vac ?? []).map((v) => ({ from: v.starts_on, to: v.ends_on }));
    const [{ data: upRow }, { data: mpRows }] = await Promise.all([
      db.from('user_preferences').select('*').eq('user_id', p.user_id).maybeSingle(),
      db.from('module_preferences').select('*').eq('user_id', p.user_id),
    ]);
    const prefs = prefsFromRow(upRow);
    const modPref = (id: string) => (mpRows ?? []).map(modulePrefFromRow).find((m) => m.moduleId === id);

    for (const src of SOURCES) {
      const { data: rows } = await db.from(src.table).select(`id, module_id, ${src.title}, ${src.extra}, schedule:schedules(*)`).eq('user_id', p.user_id).is('deleted_at', null).not('schedule_id', 'is', null);
      for (const row of (rows ?? []) as any[]) {
        if (row.archived_at || !row.schedule || row.schedule.deleted_at) continue;
        if (!generatesActivity(row.module_id, prefs, modPref(row.module_id))) continue; // module switched off: nothing new is scheduled
        const r = ruleFromRow(row.schedule, (pauses ?? []).filter((x) => x.schedule_id === row.schedule.id));
        if (row.paused_until) r.pauses = [...(r.pauses ?? []), { from: today, to: row.paused_until }];
        const ctx: Ctx = { vacations };
        if (r.repeat === 'after_completion') {
          const { data: last } = await db.from('completions').select('occurs_on').eq('source_id', row.id).is('voided_at', null).in('status', ['full', 'essential']).order('occurs_on', { ascending: false }).limit(1);
          ctx.lastDone = last?.[0]?.occurs_on;
        }
        const occs = occurrences(src.type, row.id, r, today, until, ctx);
        if (!occs.length) continue;
        const upserts = occs.map((o) => {
          const at = o.time ? zonedInstant(o.date, o.time, tz) : null;
          const endOfDay = zonedInstant(addDays(o.date, 1), '00:00', tz);
          const deadline = at && row.deadline_minutes ? at + row.deadline_minutes * 60_000 : endOfDay;
          return { user_id: p.user_id, occurrence_key: o.key, source_type: src.type, source_id: row.id, module_id: row.module_id, occurs_on: o.date, occurs_at: at ? new Date(at).toISOString() : null, deadline_at: new Date(deadline).toISOString() };
        });
        const { error: e1 } = await db.from('occurrences').upsert(upserts, { onConflict: 'user_id,occurrence_key', ignoreDuplicates: true });
        if (e1) throw e1;
        made += upserts.length;

        const pol = (policies ?? []).find((x) => x.source_type === src.type && x.source_id === row.id);
        if (pol) {
          const rem = upserts.map((u) => {
            const base = u.occurs_at ? Date.parse(u.occurs_at) : zonedInstant(u.occurs_on, '09:00', tz);
            return { user_id: p.user_id, occurrence_key: u.occurrence_key, source_type: src.type, source_id: row.id, module_id: row.module_id, title: row[src.title], fire_at: new Date(base - pol.lead_minutes * 60_000).toISOString() };
          });
          const { error: e2 } = await db.from('reminders').upsert(rem, { onConflict: 'user_id,occurrence_key', ignoreDuplicates: true });
          if (e2) throw e2;
          reminders += rem.length;
        }
      }
    }
  }
  return Response.json({ ok: true, occurrences: made, reminders });
}));
