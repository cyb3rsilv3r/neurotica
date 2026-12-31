// What the phone should ring for while the app is closed.
// Pure: given the state and "now", list the next notifications to hand to
// the operating system. The Android app re-plans this whenever data changes
// and whenever the app opens, so taking a task off your list cancels its ring.
import type { AppState } from './types';
import { agendaFor } from './agenda';
import { plansTouching, stageNotes } from './prep';
import { lastDayStartActivity, latestStartAt, morningRingAt, morningRoutineDone, STILL_THERE_MIN } from './dayStart';
import { addDays, at, dateKey, inWindow, MIN } from './time';

export interface PlannedNote { key: string; at: number; title: string; body: string; alarm: boolean }

/** How many follow-up rings an unanswered alarm gets while the app is closed. */
export const FOLLOW_UPS = 2;

export function upcomingNotes(s: AppState, now: number, days = 2): PlannedNote[] {
  const out: PlannedNote[] = [];
  const quiet = (t: number) => s.settings.quietEnabled && inWindow(t, s.settings.quietStart, s.settings.quietEnd);
  const add = (n: PlannedNote) => { if (n.at > now && !quiet(n.at)) out.push(n); };
  const today = dateKey(now);
  const on = (id: string) => s.settings.enabledTrackers[id] !== false;

  for (let i = 0; i < days; i++) {
    const day = addDays(today, i);
    for (const e of agendaFor(s, day, today)) {
      if (e.done) continue;
      // Alarms (with follow-ups, because a closed app can't ask "did you do it?")
      const held = morningRingAt(s, e, day);
      if (e.alarm?.enabled && held !== null && !s.sentReminders[`dismissed:${e.key}`]) {
        const rt = s.alarms[e.key];
        const first = rt ? Math.max(rt.nextRingAt, now + 1000) : held ?? at(day, e.alarm.time ?? e.time ?? '09:00');
        if (held != null || first >= s.createdAt) {
          const gap = Math.max(1, e.alarm.retryMin || s.settings.defaultRetryMin || 10) * MIN;
          for (let k = 0; k <= FOLLOW_UPS; k++)
            add({ key: `${e.key}~${k}`, at: first + k * gap, title: e.title, body: k === 0 ? 'Did you do it?' : 'Still not ticked off. Did you do it?', alarm: true });
        }
      }
    }
    // Planned events: the same progressive reminders the app sends (get ready, leave, arrive…).
    for (const { ev, plan } of plansTouching(s, day)) {
      if (s.completions[`event:${ev.id}@${plan.date}`]) continue;
      for (const n of stageNotes(s, ev, plan)) if (!s.sentReminders[n.key] && !out.some((x) => x.key === n.key)) add({ key: n.key, at: n.at, title: n.title, body: n.body, alarm: n.alarm });
    }
    // Morning and nightly check-ins
    for (const [type, time] of [['morning', s.settings.morningTime], ['night', s.settings.nightTime]] as const) {
      if (!on(type)) continue;
      const key = `checkin:${type}@${day}`;
      const done = type === 'morning' ? s.morning[day]?.completedAt || s.morning[day]?.awakeAt : s.night[day]?.completedAt;
      if (done || s.sentReminders[`dismissed:${key}`] || (!s.settings.checkInAlarms && s.sentReminders[key])) continue;
      const t = at(day, time);
      if (t < s.createdAt) continue;
      add({ key, at: t, title: type === 'morning' ? 'Morning check-in' : 'Nightly check-in', body: type === 'morning' ? 'Time to plan your day.' : 'Time to close out the day.', alarm: s.settings.checkInAlarms });
    }
  }
  // Start of day: the gentle nudge and “time to get moving”.
  const p = s.morning[today];
  if (p?.nudgeAt && !p.committedAt) add({ key: `daystart:nudge@${today}`, at: p.nudgeAt, title: 'Ready when you are', body: 'Want to pick up your morning where you left off?', alarm: false });
  if (p?.committedAt && p.routineAt && !morningRoutineDone(s, today)) add({ key: `daystart:go@${today}`, at: p.routineAt, title: 'Time to get moving ☀️', body: 'Your morning routine starts now.', alarm: true });
  if (p?.awakeAt && !p.committedAt && !morningRoutineDone(s, today)) {
    const latest = latestStartAt(s, today);
    if (latest) add({ key: `daystart:go@${today}`, at: latest, title: 'Time to get moving ☀️', body: 'Your morning routine starts now.', alarm: true });
    if (!(p.nudgeAt && p.nudgeAt > now)) add({ key: `daystart:still@${today}`, at: lastDayStartActivity(p) + STILL_THERE_MIN * MIN, title: 'Still with me? 👀', body: 'Your morning check-in is waiting.', alarm: false });
  }
  // Snoozed alarms that ring today but aren't on the agenda list above (check-ins).
  for (const rt of Object.values(s.alarms)) if (rt.key.startsWith('checkin') && !out.some((n) => n.key === rt.key) && rt.nextRingAt > now)
    add({ key: rt.key, at: rt.nextRingAt, title: rt.key.includes('morning') ? 'Morning check-in' : 'Nightly check-in', body: 'Ready when you are.', alarm: true });

  // Washer/dryer and other waiting timers from chores: a nudge to come back (works with the app closed on Android).
  for (const t of s.choreTimers ?? []) if (!t.done && t.endsAt > now) out.push({ key: `choretimer:${t.id}`, at: t.endsAt, title: '⏰ Time to come back', body: t.label, alarm: true });
  return out.sort((a, b) => a.at - b.at).slice(0, 60); // Android caps pending alarms per app
}

/** Stable 31-bit number id for a note key (the OS wants integers). */
export function noteId(key: string): number {
  let h = 5381;
  for (let i = 0; i < key.length; i++) h = ((h * 33) ^ key.charCodeAt(i)) >>> 0;
  return (h % 2_000_000_000) + 1;
}
