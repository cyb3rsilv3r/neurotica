// Proactive help: plain rules over data the app already has. Each rule has
// a cooldown, respects the assistance level for its area, and can be
// muted for good ("don't suggest this").
import type { AppState } from '../core/types';
import { getState, now as clock } from '../store/store';
import { addDays, dateKey, fmtTime, fromMin, hhmm, toMin } from '../core/time';
import { agendaFor } from '../core/agenda';
import { canSuggest, isQuiet, levelOf } from './levels';

export interface Suggestion { type: string; area: string; text: string; options: { label: string; value: string }[]; ref?: string }

const isDone = (s: AppState, id: string) => Object.keys(s.completions).some((k) => k.startsWith(`task:${id}@`));
const norm = (x: string) => x.toLowerCase().replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim();

/** What's worth bringing up right now, most useful first. */
export function suggestions(s: AppState = getState(), now = clock()): Suggestion[] {
  if (isQuiet(s, now)) return [];
  const t = dateKey(now); const m = toMin(hhmm(now));
  const out: Suggestion[] = [];
  const ok = (type: string, area: string, minLevel: number, coolH: number) => levelOf(area, s) >= minLevel && canSuggest(type, coolH, s, now);

  // A task you keep pushing.
  const pushed = s.tasks.filter((x) => (x.postponed ?? 0) >= 3 && !isDone(s, x.id)).sort((a, b) => (b.postponed ?? 0) - (a.postponed ?? 0))[0];
  if (pushed && ok(`postponed:${pushed.id}`, 'planning', 2, 48)) out.push({ type: `postponed:${pushed.id}`, area: 'planning', ref: pushed.id, text: `You’ve moved “${pushed.title}” ${pushed.postponed} times. That usually means it’s too big or not needed. What should we do?`, options: [{ label: 'Do it with me now', value: 'guide' }, { label: 'Break it into steps', value: 'steps' }, { label: 'Let it go (delete)', value: 'drop' }] });

  // Things that are overdue.
  const overdue = agendaFor(s, t, t).filter((e) => e.overdue && !e.done && e.src === 'task');
  if (overdue.length >= 3 && ok('overdue', 'planning', 3, 20)) out.push({ type: 'overdue', area: 'planning', text: `${overdue.length} tasks are overdue. Want me to spread them over the next few days so they stop piling up?`, options: [{ label: 'Yes, spread them out', value: 'spread' }, { label: 'Show me', value: 'show' }] });

  // Deadlines coming up.
  const soon = s.tasks.filter((x) => x.due && x.due > t && x.due <= addDays(t, 2) && !isDone(s, x.id) && !x.plan)[0];
  if (soon && ok(`deadline:${soon.id}`, 'planning', 3, 24)) out.push({ type: `deadline:${soon.id}`, area: 'planning', ref: soon.id, text: `“${soon.title}” is due ${soon.due === addDays(t, 1) ? 'tomorrow' : 'in 2 days'} and isn’t planned yet. Find it a slot today?`, options: [{ label: 'Plan it for today', value: 'today' }, { label: 'Do it with me now', value: 'guide' }] });

  // An appointment soon: when to start getting ready.
  const ev = s.events.find((e) => e.schedule.start === t && e.schedule.time && toMin(e.schedule.time) - m > 30 && toMin(e.schedule.time) - m <= 150);
  if (ev && ok(`ready:${ev.id}@${t}`, 'planning', 4, 24)) {
    const leave = toMin(ev.schedule.time!) - (ev.travelMin ?? 20);
    out.push({ type: `ready:${ev.id}@${t}`, area: 'planning', ref: ev.id, text: `${ev.title} is at ${fmtTime(ev.schedule.time!, s.settings.timeFormat)}. Start getting ready around ${fmtTime(fromMin(Math.max(0, leave - 45)), s.settings.timeFormat)} and you’ll leave on time${ev.travelMin ? '' : ' (I guessed 20 min to get there)'}. Walk you through it?`, options: [{ label: 'Yes, get ready with me', value: 'ready' }, { label: 'I’m fine', value: 'no' }] });
  }

  // Morning routine not started well after wake-up.
  if (!s.morning[t]?.completedAt && m > toMin(s.settings.morningTime) + 120 && m < toMin(s.settings.nightTime) && ok(`morning@${t}`, 'hygiene', 3, 24))
    out.push({ type: `morning@${t}`, area: 'hygiene', text: 'Your morning check-in hasn’t happened yet. Want to do a 1-minute version now?', options: [{ label: 'Start check-in', value: 'morning' }, { label: 'Skip today', value: 'no' }] });

  // Repeated reminders that a tracker would handle.
  const plantTasks = s.tasks.filter((x) => /water (the |my )?plants?/i.test(x.title)).length;
  if (plantTasks >= 2 && !s.plants.length && ok('setup:plants', 'care', 2, 24 * 14)) out.push({ type: 'setup:plants', area: 'care', text: 'You keep making “water the plants” reminders. Want me to set up plant care so they remind you on their own?', options: [{ label: 'Set it up', value: 'setup:plants' }] });

  // A recurring expense that could be a bill.
  const notes = new Map<string, Set<string>>();
  for (const x of s.transactions) if (x.type === 'expense' && x.note) { const k = norm(x.note); (notes.get(k) ?? notes.set(k, new Set()).get(k)!).add(x.date.slice(0, 7)); }
  const recurring = [...notes.entries()].find(([k, months]) => months.size >= 2 && !s.bills.some((b) => norm(b.name) === k));
  if (recurring && ok(`bill:${recurring[0]}`, 'money', 2, 24 * 30)) out.push({ type: `bill:${recurring[0]}`, area: 'money', ref: recurring[0], text: `You’ve paid for “${recurring[0]}” in ${recurring[1].size} different months. Make it a recurring bill so I can remind you?`, options: [{ label: 'Make it a bill', value: 'bill' }] });

  // Durations that keep running over (needs focus-session data).
  return out;
}

/** How many to bring up at once for the overall level. */
export const maxShown = (lvl: number) => (lvl <= 1 ? 0 : lvl === 2 ? 1 : lvl === 3 ? 2 : 3);
