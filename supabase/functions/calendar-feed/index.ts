// Neurotica → your phone/Google calendar, as a subscribable .ics feed.
//   POST (signed in)      → { url } : your private feed address
//   GET ?u=<id>&t=<token> → text/calendar : tasks, appointments-with-times, routines, habits
// The token is an HMAC of your user id with a server-only secret, so the
// address can't be guessed. Times are "floating" (no time zone): calendars
// show them at the same clock time you planned, wherever you are.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { adminClient, handle } from '../_shared/auth.ts';

const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type, apikey, x-client-info', 'access-control-allow-methods': 'GET, POST, OPTIONS' };

async function tokenFor(uid: string) {
  const secret = Deno.env.get('CALENDAR_FEED_SECRET') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`feed:${uid}`)));
  return btoa(String.fromCharCode(...sig)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '').slice(0, 32);
}

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const day = (d: string) => d.replaceAll('-', '');
const at = (d: string, t: string) => `${day(d)}T${t.slice(0, 5).replace(':', '')}00`;
const addMin = (d: string, t: string, m: number) => { const x = new Date(`${d}T${t.slice(0, 5)}:00Z`); x.setUTCMinutes(x.getUTCMinutes() + m); return x.toISOString().slice(0, 19).replace(/[-:]/g, ''); };
const nextDay = (d: string) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10).replaceAll('-', ''); };
const fold = (line: string) => { const out: string[] = []; let s = line; while (s.length > 74) { out.push(s.slice(0, 74)); s = ' ' + s.slice(74); } out.push(s); return out.join('\r\n'); };
const BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

type Sched = { id: string; repeat: string; every_n: number; weekdays: number[]; month_day: number | null; times: string[]; start_date: string; until_date: string | null };
function rrule(s: Sched): string | null {
  const until = s.until_date ? `;UNTIL=${day(s.until_date)}T235959` : '';
  if (s.repeat === 'daily') return `FREQ=DAILY;INTERVAL=${s.every_n}${until}`;
  if (s.repeat === 'weekly') return `FREQ=WEEKLY;INTERVAL=${s.every_n}${s.weekdays.length ? `;BYDAY=${s.weekdays.map((d) => BYDAY[d]).join(',')}` : ''}${until}`;
  if (s.repeat === 'monthly') return `FREQ=MONTHLY;INTERVAL=${s.every_n}${s.month_day ? `;BYMONTHDAY=${s.month_day}` : ''}${until}`;
  if (s.repeat === 'yearly') return `FREQ=YEARLY;INTERVAL=${s.every_n}${until}`;
  return null;
}

Deno.serve(handle(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const base = `${Deno.env.get('SUPABASE_URL')}/functions/v1/calendar-feed`;

  if (req.method === 'POST') {
    const auth = req.headers.get('authorization') ?? '';
    const user = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
    const { data, error } = await user.auth.getUser();
    if (error || !data.user) return new Response(JSON.stringify({ error: 'Sign in first.' }), { status: 401, headers: { ...cors, 'content-type': 'application/json' } });
    const url = `${base}?u=${data.user.id}&t=${await tokenFor(data.user.id)}`;
    return new Response(JSON.stringify({ url }), { headers: { ...cors, 'content-type': 'application/json' } });
  }

  const q = new URL(req.url).searchParams;
  const uid = q.get('u') ?? '';
  if (!/^[0-9a-f-]{36}$/i.test(uid) || q.get('t') !== (await tokenFor(uid))) return new Response('not found', { status: 404, headers: cors });

  const db = adminClient();
  const since = new Date(Date.now() - 60 * 86400000).toISOString().slice(0, 10);
  const [tasks, routines, habits, scheds] = await Promise.all([
    db.from('tasks').select('id,title,notes,due_date,due_time,plan_date,plan_start,plan_minutes,est_minutes,schedule_id,kind').eq('user_id', uid).is('deleted_at', null).is('schedule_id', null).or(`plan_date.gte.${since},due_date.gte.${since}`).limit(2000),
    db.from('routines').select('id,name,schedule_id,active,archived_at').eq('user_id', uid).is('deleted_at', null),
    db.from('habits').select('id,name,schedule_id,archived_at').eq('user_id', uid).is('deleted_at', null),
    db.from('schedules').select('id,repeat,every_n,weekdays,month_day,times,start_date,until_date').eq('user_id', uid).is('deleted_at', null),
  ]);
  for (const r of [tasks, routines, habits, scheds]) if (r.error) throw r.error;
  const S = new Map((scheds.data as Sched[]).map((s) => [s.id, s]));
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Neurotica//Planner//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Neurotica', 'X-PUBLISHED-TTL:PT30M', 'REFRESH-INTERVAL;VALUE=DURATION:PT30M'];
  const ev = (uid2: string, title: string, start: string[], extra: string[] = []) => lines.push('BEGIN:VEVENT', `UID:${uid2}@neurotica`, `DTSTAMP:${stamp}`, fold(`SUMMARY:${esc(title)}`), ...start, ...extra, 'END:VEVENT');

  for (const t of tasks.data ?? []) {
    const note = t.notes ? [fold(`DESCRIPTION:${esc(t.notes)}`)] : [];
    if (t.plan_date && t.plan_start) ev(`task-${t.id}`, t.title, [`DTSTART:${at(t.plan_date, t.plan_start)}`, `DTEND:${addMin(t.plan_date, t.plan_start, t.plan_minutes || t.est_minutes || 30)}`], note);
    else if (t.due_date && t.due_time) ev(`task-${t.id}`, `Due: ${t.title}`, [`DTSTART:${at(t.due_date, t.due_time)}`, `DTEND:${addMin(t.due_date, t.due_time, 15)}`], note);
    else if (t.due_date) ev(`task-${t.id}`, `Due: ${t.title}`, [`DTSTART;VALUE=DATE:${day(t.due_date)}`, `DTEND;VALUE=DATE:${nextDay(t.due_date)}`], note);
  }
  const repeating = (kind: string, id: string, name: string, sid: string | null, mins: number) => {
    const s = sid ? S.get(sid) : undefined; if (!s) return;
    const time = s.times?.[0]; const rule = rrule(s);
    const start = time ? [`DTSTART:${at(s.start_date, time)}`, `DTEND:${addMin(s.start_date, time, mins)}`] : [`DTSTART;VALUE=DATE:${day(s.start_date)}`, `DTEND;VALUE=DATE:${nextDay(s.start_date)}`];
    ev(`${kind}-${id}`, name, start, rule ? [`RRULE:${rule}`] : []);
  };
  for (const r of routines.data ?? []) if (r.active !== false && !r.archived_at) repeating('routine', r.id, r.name, r.schedule_id, 30);
  for (const h of habits.data ?? []) if (!h.archived_at) repeating('habit', h.id, h.name, h.schedule_id, 15);
  lines.push('END:VCALENDAR');
  return new Response(lines.join('\r\n') + '\r\n', { headers: { ...cors, 'content-type': 'text/calendar; charset=utf-8', 'cache-control': 'private, max-age=300' } });
}));
