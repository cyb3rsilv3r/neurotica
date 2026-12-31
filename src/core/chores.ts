// Chores. A chore is a to-do (Task) carrying `chore` details, so there's one
// record that the planner, timeline, Kill Time, routines and Neura all share.
// Ticking it anywhere logs it here and moves the next due date; there is only
// ever one live copy, so missed days never pile up as duplicates.
import type { AppState, ChoreInfo, ChoreLog, ChoreRoom, ChoreRule, ChoreSession, ChoreStep, ChoreTimer, DateKey, Task } from './types';
import { addDays, dateKey, daysBetween, parseDate } from './time';
import { uid } from './ids';

// ── rooms ───────────────────────────────────────────────────
export const DEFAULT_ROOMS: Omit<ChoreRoom, 'order'>[] = [
  { id: 'bedroom', name: 'Bedroom', icon: '🛏️' }, { id: 'bathroom', name: 'Bathroom', icon: '🛁' }, { id: 'kitchen', name: 'Kitchen', icon: '🍳' },
  { id: 'living', name: 'Living room', icon: '🛋️' }, { id: 'dining', name: 'Dining room', icon: '🍽️' }, { id: 'laundry', name: 'Laundry', icon: '🧺' },
  { id: 'closet', name: 'Closet', icon: '👚' }, { id: 'office', name: 'Home office', icon: '💻' }, { id: 'outdoor', name: 'Outdoor areas', icon: '🌿' },
  { id: 'pets', name: 'Pet care', icon: '🐾' }, { id: 'belongings', name: 'Personal belongings', icon: '👜' }, { id: 'digital', name: 'Digital housekeeping', icon: '📱' },
  { id: 'general', name: 'General household', icon: '🏠' },
];
export const rooms = (s: AppState): ChoreRoom[] => (s.choreRooms?.length ? s.choreRooms : DEFAULT_ROOMS.map((r, i) => ({ ...r, order: i }))).slice().sort((a, b) => a.order - b.order);
export const roomById = (s: AppState, id?: string) => rooms(s).find((r) => r.id === id);
/** Make sure rooms are stored before editing them (so defaults become yours). */
export function ensureRooms(s: AppState) { if (!s.choreRooms?.length) s.choreRooms = DEFAULT_ROOMS.map((r, i) => ({ ...r, order: i })); return s.choreRooms; }
/** "Bathroom 2": another copy of a room. */
export function duplicateRoom(s: AppState, id: string): ChoreRoom | undefined {
  const list = ensureRooms(s); const r = list.find((x) => x.id === id); if (!r) return;
  const base = r.name.replace(/\s+\d+$/, '');
  const n = list.filter((x) => x.name.replace(/\s+\d+$/, '') === base).length + 1;
  if (!/\s\d+$/.test(r.name)) r.name = `${base} 1`;
  const copy: ChoreRoom = { id: uid('room'), name: `${base} ${n}`, icon: r.icon, order: Math.max(...list.map((x) => x.order)) + 1, kind: r.kind ?? r.id };
  list.push(copy); return copy;
}

// ── suggestions (never added unless you pick them) ──────────
export interface ChoreIdea { title: string; room: string; minutes: number; energy: 1 | 2 | 3; effort: ChoreInfo['effort']; mode: ChoreInfo['mode']; every?: number; unit?: 'day' | 'week' | 'month'; usesEvery?: number; phone?: boolean; steps?: { title: string; minutes?: number; waitMin?: number }[]; supplies?: string[] }
const I = (room: string, title: string, minutes: number, energy: 1 | 2 | 3, effort: ChoreInfo['effort'], every?: number, unit: 'day' | 'week' | 'month' = 'day', extra: Partial<ChoreIdea> = {}): ChoreIdea =>
  ({ title, room, minutes, energy, effort, mode: every ? 'after' : 'asneeded', every, unit, ...extra });
export const CHORE_IDEAS: ChoreIdea[] = [
  I('bedroom', 'Change bedsheets', 15, 2, 'active', 7, 'day', { supplies: ['Clean sheets'] }), I('bedroom', 'Wash pillowcases', 5, 1, 'light', 3), I('bedroom', 'Make bed', 3, 1, 'light', 1),
  I('bedroom', 'Vacuum', 15, 2, 'active', 1, 'week'), I('bedroom', 'Sweep and mop', 20, 3, 'heavy', 2, 'week'), I('bedroom', 'Dust surfaces', 10, 1, 'light', 1, 'week'),
  I('bedroom', 'Clean mirrors', 5, 1, 'light', 2, 'week'), I('bedroom', 'Organize bedside table', 5, 1, 'sitting', 2, 'week'), I('bedroom', 'Clean under bed', 15, 2, 'heavy', 1, 'month'), I('bedroom', 'Empty trash', 3, 1, 'light', 4, 'day', { supplies: ['Trash bags'] }),
  I('bathroom', 'Clean toilet', 10, 2, 'active', 1, 'week'), I('bathroom', 'Clean sink', 5, 1, 'light', 4), I('bathroom', 'Scrub shower or bathtub', 20, 3, 'heavy', 1, 'week'),
  I('bathroom', 'Wash bath mats', 5, 1, 'light', 2, 'week'), I('bathroom', 'Replace towels', 3, 1, 'light', 4), I('bathroom', 'Clean mirrors', 5, 1, 'light', 1, 'week'),
  I('bathroom', 'Restock toiletries', 5, 1, 'light'), I('bathroom', 'Clean drains', 10, 2, 'active', 1, 'month'),
  I('kitchen', 'Wash dishes', 15, 2, 'active', 1, 'day', { supplies: ['Dish soap', 'Sponges'] }), I('kitchen', 'Clean countertops', 5, 1, 'light', 1), I('kitchen', 'Clean stove', 10, 2, 'active', 1, 'week'),
  I('kitchen', 'Clean microwave', 5, 1, 'light', 2, 'week'), I('kitchen', 'Clean refrigerator', 20, 2, 'active', 1, 'month'), I('kitchen', 'Check expired food', 5, 1, 'light', 1, 'week'),
  I('kitchen', 'Take out trash', 3, 1, 'light', 3, 'day', { supplies: ['Trash bags'] }), I('kitchen', 'Empty recycling', 3, 1, 'light', 1, 'week'), I('kitchen', 'Clean appliances', 15, 2, 'active', 1, 'month'),
  I('laundry', 'Do laundry', 20, 2, 'active', 1, 'week', { supplies: ['Laundry detergent'], steps: [{ title: 'Collect clothes', minutes: 3 }, { title: 'Separate lights and darks', minutes: 3 }, { title: 'Start the washer', minutes: 2, waitMin: 45 }, { title: 'Move clothes to the dryer', minutes: 3, waitMin: 50 }, { title: 'Fold', minutes: 10 }, { title: 'Put away', minutes: 5 }] }),
  I('laundry', 'Wash bedding', 10, 2, 'active', 2, 'week'), I('laundry', 'Wash towels', 5, 1, 'light', 1, 'week'), I('laundry', 'Wash delicates', 10, 1, 'light', 2, 'week'), I('laundry', 'Clean laundry equipment', 15, 2, 'active', 1, 'month'),
  I('closet', 'Organize wardrobe', 20, 2, 'active', 1, 'month'), I('closet', 'Clean shoes', 10, 1, 'sitting', 2, 'week'), I('closet', 'Clean handbags', 10, 1, 'sitting', 1, 'month'),
  I('belongings', 'Wash makeup brushes', 10, 1, 'sitting', undefined, 'day', { mode: 'uses', usesEvery: 5 }), I('belongings', 'Clean hairbrushes', 5, 1, 'sitting', 2, 'week'), I('belongings', 'Sanitize personal accessories', 5, 1, 'sitting', 1, 'week'),
  I('belongings', 'Clean jewelry', 10, 1, 'sitting', 1, 'month'), I('belongings', 'Sort donation items', 20, 2, 'active'), I('belongings', 'Wash bras', 10, 1, 'light', undefined, 'day', { mode: 'uses', usesEvery: 3 }),
  I('pets', 'Clean litter box', 5, 1, 'light', 1, 'day', { supplies: ['Cat litter'] }), I('pets', 'Replace litter', 10, 2, 'active', 2, 'week', { supplies: ['Cat litter'] }), I('pets', 'Wash food bowls', 3, 1, 'light', 1),
  I('pets', 'Wash water bowls', 3, 1, 'light', 2), I('pets', 'Clean pet bedding', 10, 1, 'light', 2, 'week'), I('pets', 'Groom pet', 10, 1, 'sitting', 1, 'week'), I('pets', 'Restock pet supplies', 5, 1, 'light'), I('pets', 'Clean pet toys', 10, 1, 'light', 1, 'month'),
  I('general', 'Replace filters', 10, 2, 'active', 3, 'month'), I('general', 'Restock household supplies', 10, 1, 'light'), I('general', 'Clean windows', 20, 2, 'active', 1, 'month'),
  I('general', 'Dust electronics', 5, 1, 'light', 2, 'week'), I('general', 'Organize storage', 30, 2, 'active', 3, 'month'), I('general', 'Check household equipment', 10, 1, 'light', 3, 'month'), I('general', 'Deep-clean appliances', 45, 3, 'heavy', 3, 'month'),
  ...([['Clear email inbox', 10], ['Unsubscribe from mailing lists', 5], ['Organize camera roll', 15], ['Delete unnecessary screenshots', 5], ['Delete unused apps', 5], ['Organize downloaded files', 10], ['Clear browser tabs', 5], ['Organize bookmarks', 10], ['Back up photos', 10], ['Organize cloud storage', 15], ['Review subscriptions', 10], ['Organize playlists', 10], ['Organize saved social media posts', 10], ['Clean up digital notes', 10]] as [string, number][])
    .map(([t, m]) => I('digital', t, m, 1, 'sitting', 1, 'week', { phone: true })),
];

// ── recurrence ──────────────────────────────────────────────
const monthsBetween = (a: DateKey, b: DateKey) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7));
const lastDayOf = (d: DateKey) => { const x = parseDate(d); return new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate(); };
/** Does a fixed pattern land on this date? */
export function ruleOn(rule: ChoreRule, start: DateKey, d: DateKey): boolean {
  if (d < start && rule.kind !== 'dates') return false;
  switch (rule.kind) {
    case 'days': return daysBetween(start, d) % Math.max(1, rule.every) === 0;
    case 'weekdays': {
      if (!rule.days.includes(parseDate(d).getDay())) return false;
      const weeks = Math.floor(daysBetween(addDays(start, -parseDate(start).getDay()), d) / 7);
      return weeks % Math.max(1, rule.everyWeeks) === 0;
    }
    case 'monthday': return monthsBetween(start, d) % Math.max(1, rule.everyMonths) === 0 && Number(d.slice(8, 10)) === Math.min(rule.day, lastDayOf(d));
    case 'dates': return rule.dates.some((x) => x === d || (x.length === 5 && x === d.slice(5)));
    case 'yearly': return Number(d.slice(5, 7)) === rule.month && Number(d.slice(8, 10)) === Math.min(rule.day, lastDayOf(d));
  }
}
function nextRuleDate(c: ChoreInfo, after: DateKey): DateKey | undefined {
  if (!c.rule) return;
  const start = c.start ?? after;
  for (let i = 1, d = addDays(after, 1); i <= 800; i++, d = addDays(d, 1)) {
    if (c.months?.length && !c.months.includes(Number(d.slice(5, 7)))) continue;
    if (ruleOn(c.rule, start, d)) return d;
  }
}
function addUnit(d: DateKey, n: number, unit: 'day' | 'week' | 'month' = 'day'): DateKey {
  if (unit === 'day') return addDays(d, n);
  if (unit === 'week') return addDays(d, n * 7);
  const x = parseDate(d); const target = new Date(x.getFullYear(), x.getMonth() + n, 1);
  const day = Math.min(x.getDate(), new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate());
  return dateKey(new Date(target.getFullYear(), target.getMonth(), day, 12).getTime());
}

/**
 * The next due date after doing a chore.
 *  fixed: stays on its pattern, whatever day you did it (late Tuesday trash done Wednesday → Friday).
 *  after: counted from when you actually did it (sheets every 7 days, done Wednesday → next Wednesday).
 *  uses: no date; due again once used enough. asneeded / once: no next date.
 */
export function nextDue(c: ChoreInfo, doneOn: DateKey, prevDue?: DateKey): DateKey | undefined {
  switch (c.mode) {
    case 'fixed': {
      // Doing it early counts for the upcoming one; doing it late still keeps the pattern.
      const from = prevDue && prevDue > doneOn ? prevDue : doneOn;
      return nextRuleDate(c, from);
    }
    case 'after': {
      let d = addUnit(doneOn, Math.max(1, c.every ?? 7), c.unit);
      if (c.months?.length) for (let i = 0; i < 400 && !c.months.includes(Number(d.slice(5, 7))); i++) d = addDays(d, 1);
      return d;
    }
    default: return undefined;
  }
}
/** First due date for a brand-new chore. */
export function firstDue(c: ChoreInfo, today: DateKey): DateKey | undefined {
  if (c.mode === 'fixed') return (c.rule && ruleOn(c.rule, c.start ?? today, today) && (!c.months?.length || c.months.includes(Number(today.slice(5, 7))))) ? today : nextRuleDate(c, today);
  if (c.mode === 'after' || c.mode === 'once') return today;
  return undefined;
}

// ── status ──────────────────────────────────────────────────
export const choreTasks = (s: AppState) => s.tasks.filter((t) => !!t.chore);
export const findChore = (s: AppState, id: string) => s.tasks.find((t) => t.id === id && t.chore);
export const lastDone = (t: Task): ChoreLog | undefined => [...(t.chore?.log ?? [])].filter((l) => (l.kind ?? 'done') === 'done').sort((a, b) => b.at - a.at)[0];
export const doneTodayCount = (t: Task, day: DateKey) => (t.chore?.log ?? []).filter((l) => (l.kind ?? 'done') === 'done' && l.date === day).length;
export type ChoreStatus = 'overdue' | 'today' | 'soon' | 'later' | 'none' | 'paused';
export function choreStatus(t: Task, today: DateKey): ChoreStatus {
  const c = t.chore!; if (c.paused) return 'paused';
  if (c.snoozedUntil && c.snoozedUntil > today) return 'later';
  if (c.mode === 'uses') return (c.uses ?? 0) >= (c.usesEvery ?? 1) ? 'today' : 'none';
  if (!t.due) return 'none';
  if (t.due < today) return 'overdue';
  if (t.due === today) return 'today';
  return daysBetween(today, t.due) <= 3 ? 'soon' : 'later';
}
export const isDueish = (t: Task, today: DateKey) => ['overdue', 'today'].includes(choreStatus(t, today));
/** The bin in the room: empty / part / full / over (overdue wins). */
export function binState(s: AppState, today: DateKey): 'empty' | 'part' | 'full' | 'over' {
  const st = choreTasks(s).map((t) => choreStatus(t, today));
  return st.includes('overdue') ? 'over' : st.includes('today') ? 'full' : st.includes('soon') ? 'part' : 'empty';
}
export const choreMinutes = (t: Task) => t.chore?.steps?.length ? t.chore.steps.reduce((a, x) => a + (x.minutes ?? 0), 0) || (t.estMin ?? 10) : (t.estMin ?? 10);
export const choreElapsed = (t: Task) => choreMinutes(t) + (t.chore?.steps ?? []).reduce((a, x) => a + (x.waitMin ?? 0), 0);

export function describeChore(c: ChoreInfo): string {
  const W = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const u = (n: number, w: string) => (n === 1 ? `every ${w}` : `every ${n} ${w}s`);
  let s = '';
  if (c.mode === 'after') s = `${u(c.every ?? 7, c.unit ?? 'day')} after doing it`;
  else if (c.mode === 'uses') s = `after ${c.usesEvery ?? 1} uses`;
  else if (c.mode === 'asneeded') s = 'as needed';
  else if (c.mode === 'once') s = 'once';
  else if (c.rule) {
    const r = c.rule;
    s = r.kind === 'days' ? u(r.every, 'day') : r.kind === 'weekdays' ? `${r.everyWeeks > 1 ? `every ${r.everyWeeks} weeks on ` : 'every '}${r.days.map((d) => W[d]).join(', ')}` : r.kind === 'monthday' ? `${r.everyMonths > 1 ? `every ${r.everyMonths} months` : 'monthly'} on the ${r.day}${['th', 'st', 'nd', 'rd'][r.day % 10 > 3 || [11, 12, 13].includes(r.day) ? 0 : r.day % 10]}` : r.kind === 'yearly' ? 'once a year' : `on ${r.dates.length} set date${r.dates.length > 1 ? 's' : ''}`;
  }
  if (c.timesPerDay && c.timesPerDay > 1) s += `, ${c.timesPerDay}× a day`;
  if (c.months?.length) s += ` (${c.months.map((m) => ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]).join(', ')})`;
  return s;
}

// ── doing it ────────────────────────────────────────────────
/**
 * Log a chore as done (today or an earlier date) and move its due date.
 * Every path (planner tick, Kill Time, routine step, session, Neura) comes here,
 * so one completion counts once.
 */
export function completeChore(s: AppState, id: string, now: number, opts: { date?: DateKey; minutes?: number; note?: string; via?: ChoreLog['via'] } = {}): ChoreLog | undefined {
  const t = s.tasks.find((x) => x.id === id); const c = t?.chore; if (!t || !c) return;
  const today = dateKey(now); const date = opts.date && opts.date <= today ? opts.date : today;
  // Already done today through another route: don't count it twice (multi-a-day chores excepted).
  const already = c.log.some((l) => (l.kind ?? 'done') === 'done' && l.date === date && opts.via !== 'chores' && (l.via ?? 'chores') !== opts.via && Math.abs(l.at - now) < 10 * 60_000);
  if (already && !(c.timesPerDay && c.timesPerDay > 1)) return undefined;
  const log: ChoreLog = { id: uid('cl'), date, at: date === today ? now : parseDate(date).getTime() + 12 * 3_600_000, minutes: opts.minutes, note: opts.note, via: opts.via ?? 'chores', kind: 'done', prevDue: t.due, prevUses: c.uses };
  c.log.push(log);
  c.uses = 0; c.snoozedUntil = undefined;
  const needMore = c.timesPerDay && c.timesPerDay > 1 && date === today && doneTodayCount(t, today) < c.timesPerDay;
  if (!needMore) {
    // Base the next date on the latest completion we know of (a back-dated log never moves you backwards).
    const latest = lastDone(t)!.date;
    t.due = c.mode === 'once' ? undefined : nextDue(c, latest, log.prevDue);
    if (c.mode === 'once') c.paused = true;
  }
  delete s.completions[`task:${t.id}@once`];
  return log;
}
/** Undo one completion: remove the record and put the due date back. */
export function undoChoreLog(s: AppState, id: string, logId: string) {
  const t = s.tasks.find((x) => x.id === id); const c = t?.chore; if (!t || !c) return;
  const l = c.log.find((x) => x.id === logId); if (!l) return;
  c.log = c.log.filter((x) => x.id !== logId);
  if (l.kind === 'use') { c.uses = Math.max(0, (c.uses ?? 1) - 1); return; }
  t.due = l.prevDue; if (l.prevUses != null) c.uses = l.prevUses;
  if (c.mode === 'once') c.paused = false;
}
/** Move one completion to a different date (and recalculate). */
export function redateChoreLog(s: AppState, id: string, logId: string, date: DateKey) {
  const t = s.tasks.find((x) => x.id === id); const c = t?.chore; const l = c?.log.find((x) => x.id === logId); if (!t || !c || !l) return;
  l.date = date; l.at = parseDate(date).getTime() + 12 * 3_600_000;
  const latest = lastDone(t); if (latest && c.mode !== 'once') t.due = nextDue(c, latest.date, latest.prevDue);
}
/** Skip this time: no history of "doing" it, the schedule moves on. Never counts as failing. */
export function skipChore(s: AppState, id: string, now: number) {
  const t = s.tasks.find((x) => x.id === id); const c = t?.chore; if (!t || !c) return;
  const today = dateKey(now);
  c.log.push({ id: uid('cl'), date: today, at: now, kind: 'skip', prevDue: t.due, via: 'chores' });
  t.due = c.mode === 'fixed' ? nextDue(c, today, t.due) : c.mode === 'after' ? nextDue(c, today) : t.due;
}
export function snoozeChore(s: AppState, id: string, until: DateKey) { const t = s.tasks.find((x) => x.id === id); if (t?.chore) { t.chore.snoozedUntil = until; if (t.due && t.due < until) t.due = until; } }
/** One more use (bra worn, brushes used). Due once it reaches the limit. */
export function logUse(s: AppState, id: string, now: number, n = 1) {
  const t = s.tasks.find((x) => x.id === id); const c = t?.chore; if (!t || !c) return;
  c.uses = (c.uses ?? 0) + n; c.log.push({ id: uid('cl'), date: dateKey(now), at: now, kind: 'use', via: 'chores' });
}
/** Change how it repeats; the history stays. */
export function setSchedule(s: AppState, id: string, patch: Partial<ChoreInfo>, now: number) {
  const t = s.tasks.find((x) => x.id === id); const c = t?.chore; if (!t || !c) return;
  const before = describeChore(c);
  Object.assign(c, patch);
  if (describeChore(c) !== before) (c.freqHistory ??= []).push({ at: now, desc: before });
  const today = dateKey(now); const last = lastDone(t);
  t.due = c.mode === 'asneeded' || c.mode === 'uses' ? undefined : last ? (nextDue(c, last.date) ?? firstDue(c, today)) : firstDue(c, today);
}

/** Make a chore (a Task with chore details). */
export function makeChore(today: DateKey, title: string, info: Partial<ChoreInfo> & { minutes?: number; priority?: Task['priority']; phone?: boolean } = {}): Task {
  const { minutes, priority, phone, ...rest } = info;
  const c: ChoreInfo = { rooms: [], mode: 'asneeded', log: [], track: 'gentle', ...rest };
  if (c.mode === 'fixed' && !c.start) c.start = today;
  const t: Task = { id: uid('tk'), title, kind: 'todo', priority: priority ?? 'medium', estMin: minutes ?? 10, subtasks: [], createdAt: Date.now(), sectionId: 'chores', chore: c, due: firstDue(c, today) };
  // Short, sit-down or phone chores can fill spare moments (Kill Time). Off by default for heavy ones.
  if (phone) t.kt = { on: true, minutes: t.estMin, device: ['phone'], where: ['anywhere'], net: 'optional', energy: 1, attention: 2, body: ['sit'], completion: 'recurring', category: 'Digital housekeeping' };
  else if ((minutes ?? 10) <= 10 && c.effort !== 'heavy') t.kt = { on: true, minutes: t.estMin, device: ['none'], where: ['home'], net: 'offline', energy: (c.energy ?? 1) as 1 | 2 | 3, attention: 1, body: c.effort === 'sitting' ? ['sit'] : ['stand'], completion: 'recurring', category: 'Chores' };
  return t;
}
export function choreFromIdea(today: DateKey, idea: ChoreIdea, roomId?: string): Task {
  return makeChore(today, idea.title, {
    rooms: [roomId ?? idea.room], mode: idea.mode, every: idea.every, unit: idea.unit, usesEvery: idea.usesEvery, uses: 0, minutes: idea.minutes, energy: idea.energy, effort: idea.effort, phone: idea.phone,
    steps: idea.steps?.map((x) => ({ id: uid('cs'), ...x })), supplies: idea.supplies?.map((n) => ({ id: uid('sp'), name: n, level: 'plenty' as const })),
  });
}

/** "Wash sheets, clean sink, vacuum": one per line or comma. */
export function bulkChores(today: DateKey, text: string, roomId?: string): Task[] {
  return text.split(/\n|,|;/).map((x) => x.trim().replace(/^[-•*]\s*/, '')).filter(Boolean).map((title) => {
    const idea = CHORE_IDEAS.find((i) => i.title.toLowerCase() === title.toLowerCase());
    return idea ? choreFromIdea(today, idea, roomId) : makeChore(today, title[0].toUpperCase() + title.slice(1), { rooms: roomId ? [roomId] : [] });
  });
}

// ── finding a chore by what someone said ────────────────────
const STOP = /\b(the|my|a|an|all|some|of|up|out|off|down|just|finally|again)\b/g;
const SYN: [RegExp, string][] = [[/\b(bed)?sheets?\b/, 'sheet'], [/\bbedding\b/, 'sheet'], [/\bwash(ed|ing)?\b/, 'wash'], [/\bclean(ed|ing)?\b/, 'clean'], [/\bchang(e|ed|ing)\b/, 'change'], [/\bvacuum(ed|ing)?\b/, 'vacuum'], [/\bdishes\b/, 'dish'], [/\bmopp?(ed|ing)?\b/, 'mop'], [/\blaundry\b/, 'laundry'], [/\btrash|garbage|rubbish\b/, 'trash'], [/\bbrushes\b/, 'brush'], [/\bdust(ed|ing)?\b/, 'dust'], [/\bscrub(bed|bing)?\b/, 'scrub'], [/\btoilets?\b/, 'toilet'], [/\bdid\b/, 'do']];
const words = (x: string) => { let v = x.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(STOP, ' '); for (const [re, w] of SYN) v = v.replace(re, w); return v.split(/\s+/).filter((w) => w.length > 2); };
export function matchChore(s: AppState, phrase: string): Task | undefined {
  const want = words(phrase); if (!want.length) return;
  let best: { t: Task; score: number } | undefined;
  for (const t of choreTasks(s)) {
    const have = words(t.title);
    const hits = want.filter((w) => have.some((h) => h === w || (h.length > 3 && w.startsWith(h.slice(0, 4))))).length;
    // the object noun matters most: "sheets" must match "sheets", not just "wash"
    const nouns = have.filter((h) => !['wash', 'clean', 'change', 'do', 'empty', 'organize', 'scrub'].includes(h));
    const nounHit = nouns.some((n) => want.includes(n));
    const score = hits + (nounHit ? 2 : 0) - (nouns.length && !nounHit ? 3 : 0);
    if (score > 0 && (!best || score > best.score)) best = { t, score };
  }
  return best && best.score >= 2 ? best.t : undefined;
}

// ── cleaning sessions ───────────────────────────────────────
export interface SessionAsk { minutes: number; energy?: 1 | 2 | 3; room?: string; effort?: 'sitting' | 'any'; deep?: boolean; exclude?: string[] }
/**
 * Pick a realistic set of chores that fits the time and energy.
 * Overdue first, then due today, then soon; blocked (no supplies) and paused chores never come up.
 */
export function buildSession(s: AppState, ask: SessionAsk, today: DateKey): Task[] {
  const order: Record<ChoreStatus, number> = { overdue: 0, today: 1, soon: 2, none: 3, later: 4, paused: 9 };
  const pool = choreTasks(s).filter((t) => {
    const c = t.chore!;
    if (c.paused || c.blocked || ask.exclude?.includes(t.id)) return false;
    if (c.rooms.includes('digital') && !ask.room) return false; // phone chores live in Kill Time, not a cleaning session
    if (ask.room && !c.rooms.includes(ask.room)) return false;
    if (ask.energy && (c.energy ?? 2) > ask.energy) return false;
    if (ask.effort === 'sitting' && c.effort !== 'sitting') return false;
    if (!ask.deep && choreMinutes(t) > ask.minutes) return false;
    const st = choreStatus(t, today); return st !== 'later' || ask.deep;
  }).sort((a, b) => order[choreStatus(a, today)] - order[choreStatus(b, today)] || (b.priority === 'high' ? 1 : 0) - (a.priority === 'high' ? 1 : 0) || choreMinutes(a) - choreMinutes(b));
  const out: Task[] = []; let used = 0;
  for (const t of pool) { const m = choreMinutes(t); if (used + m <= ask.minutes) { out.push(t); used += m; } }
  return out;
}
export function startSession(s: AppState, ask: SessionAsk, today: DateKey, now: number, oneAtATime = false): ChoreSession | undefined {
  const picks = buildSession(s, ask, today); if (!picks.length) return undefined;
  const sess: ChoreSession = { id: uid('ss'), startedAt: now, minutes: ask.minutes, energy: ask.energy, room: ask.room, items: picks.map((t) => ({ choreId: t.id, state: 'todo' })), cur: 0, runningSince: now, bankedMs: 0, oneAtATime };
  (s.choreSessions ??= []).push(sess); return sess;
}
export const activeSession = (s: AppState) => (s.choreSessions ?? []).filter((x) => !x.endedAt).slice(-1)[0];
/** Time spent so far, from the clock (correct after closing and reopening the app). */
export const sessionElapsedMs = (x: ChoreSession, now: number) => x.bankedMs + (x.runningSince ? now - x.runningSince : 0);
export function pauseSession(x: ChoreSession, now: number) { if (x.runningSince) { x.bankedMs += now - x.runningSince; x.runningSince = null; } }
export function resumeSession(x: ChoreSession, now: number) { if (!x.runningSince) x.runningSince = now; }
/** A task in the session is done: logs the chore (its own action, never the timer running out). */
export function sessionDone(s: AppState, x: ChoreSession, i: number, now: number, minutes?: number) {
  const it = x.items[i]; if (!it || it.state === 'done') return;
  it.state = 'done'; it.minutes = minutes;
  completeChore(s, it.choreId, now, { via: 'session', minutes });
  x.cur = nextTodo(x, i);
}
export function sessionSkip(x: ChoreSession, i: number) { const it = x.items[i]; if (it) { it.state = 'skipped'; x.cur = nextTodo(x, i); } }
/** Swap a task for another that fits the same time. */
export function sessionReplace(s: AppState, x: ChoreSession, i: number, today: DateKey): boolean {
  const it = x.items[i]; const cur = findChore(s, it?.choreId ?? ''); if (!it || !cur) return false;
  const alt = buildSession(s, { minutes: Math.max(choreMinutes(cur), 5), energy: x.energy, room: x.room, exclude: x.items.map((y) => y.choreId) }, today)[0];
  if (!alt) return false;
  x.items[i] = { choreId: alt.id, state: 'todo' }; return true;
}
export function sessionAddTime(s: AppState, x: ChoreSession, minutes: number, today: DateKey) {
  x.minutes += minutes;
  const more = buildSession(s, { minutes, energy: x.energy, room: x.room, exclude: x.items.map((y) => y.choreId) }, today);
  x.items.push(...more.map((t) => ({ choreId: t.id, state: 'todo' as const })));
}
/** End now. Unfinished tasks stay as they were (never marked done). Returns what got done. */
export function endSession(s: AppState, x: ChoreSession, now: number) {
  pauseSession(x, now); x.endedAt = now;
  const done = x.items.filter((i) => i.state === 'done').length;
  if (done) s.choreSparkleAt = now;
  return done;
}
const nextTodo = (x: ChoreSession, from: number) => { for (let k = 1; k <= x.items.length; k++) { const j = (from + k) % x.items.length; if (x.items[j].state === 'todo') return j; } return from; };

// ── multi-step chores and waiting ───────────────────────────
/** Start a waiting step (washer running): a timer that reminds you to come back. */
export function startWait(s: AppState, label: string, minutes: number, now: number, ref?: { choreId?: string; stepId?: string }): ChoreTimer {
  const t: ChoreTimer = { id: uid('tm'), label, startedAt: now, endsAt: now + minutes * 60_000, ...ref };
  (s.choreTimers ??= []).push(t); return t;
}
export const runningTimers = (s: AppState, now: number) => (s.choreTimers ?? []).filter((t) => !t.done && t.endsAt > now - 6 * 3_600_000);
export const dueTimers = (s: AppState, now: number) => (s.choreTimers ?? []).filter((t) => !t.done && t.endsAt <= now);
export function stepWaitLabel(step: ChoreStep, next?: ChoreStep) { return next ? `${next.title}` : `${step.title} finished`; }

// ── supplies ────────────────────────────────────────────────
/** Mark a supply low/out; returns its name so the caller can offer the shopping list. */
export function setSupply(s: AppState, id: string, supplyId: string, level: 'plenty' | 'low' | 'out') {
  const t = s.tasks.find((x) => x.id === id); const sp = t?.chore?.supplies?.find((x) => x.id === supplyId); if (!t || !sp) return;
  sp.level = level;
  if (level === 'plenty' && t.chore!.blocked && !t.chore!.supplies!.some((x) => x.level === 'out')) t.chore!.blocked = false;
  return sp.name;
}
export function addToShopping(s: AppState, name: string) {
  let l = s.shopping[0]; if (!l) { l = { id: uid('sh'), name: 'Shopping', items: [] }; s.shopping.push(l); }
  if (!l.items.some((i) => i.name.toLowerCase() === name.toLowerCase() && !i.checked)) l.items.push({ id: uid('si'), name, qty: 1, price: 0, checked: false, category: 'Household' });
}

/** What hasn't been done in N days (or ever). */
export function neglected(s: AppState, today: DateKey, days: number) {
  return choreTasks(s).filter((t) => { const l = lastDone(t); return !l || daysBetween(l.date, today) >= days; });
}
