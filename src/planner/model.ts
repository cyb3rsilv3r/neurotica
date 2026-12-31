// ─────────────────────────────────────────────────────────────
// StrucDoist data model. Every view reads the SAME records:
//   tasks (s.tasks), events (s.events), bills, routines, shopping, wishlist.
// Nothing is copied; moving a task between views only edits its fields:
//   • `due` / `dueTime`  = the deadline (never changed by dragging)
//   • `plan.date`        = the day you'll do it (Agenda)
//   • `plan.start/dur`   = the block on the Timeline
// Every mutation returns an undo function.
// ─────────────────────────────────────────────────────────────
import { outsideEventsOn } from '../features/calendars';
import { act, getState } from '../store/store';
import { agendaFor, trackerOn, EVENT_ICONS } from '../core/agenda';
import { occursOn, nextOccurrence } from '../core/schedule';
import { addDays, toMin, fromMin, hhmm, at } from '../core/time';
import { plansTouching, transportOf } from '../core/prep';
import type { AppState, CalEvent, DateKey, HHMM, PlannerSection, Priority, Task } from '../core/types';
import { DEFAULT_SECTIONS } from '../core/defaults';

export type ItemKind = 'task' | 'event' | 'bill' | 'routine' | 'habit' | 'external' | 'prep';
export interface Item {
  key: string;            // completion key, e.g. task:abc@once
  kind: ItemKind;
  id: string;
  title: string;
  icon: string;
  color: string;
  sectionId: string;
  date?: DateKey;         // the day this row is shown on
  start?: HHMM;           // Timeline block start
  end?: HHMM;
  due?: DateKey;          // deadline (tasks)
  dueTime?: HHMM;
  priority?: Priority;
  done: boolean;
  overdue?: boolean;
  recurring: boolean;
  locked: boolean;        // can't be dragged (recurring events, routines, bills)
  isDeadlineRow?: boolean;// shown on its deadline day, planned for another day
  note?: string;
}

export const PANELS = [
  { id: 'inbox', label: 'Inbox', color: '#e0679f', soft: 'rgba(224,103,159,.14)' },
  { id: 'agenda', label: 'Agenda', color: '#25a99c', soft: 'rgba(37,169,156,.14)' },
  { id: 'timeline', label: 'Timeline', color: '#7a68d8', soft: 'rgba(122,104,216,.14)' },
] as const;
export type PanelId = (typeof PANELS)[number]['id'];

// ── sections & colours ──────────────────────────────────────
export const sections = (s: AppState): PlannerSection[] => (s.plannerSections?.length ? s.plannerSections : DEFAULT_SECTIONS);
export const sectionById = (s: AppState, id?: string) => sections(s).find((x) => x.id === id) ?? sections(s).find((x) => x.builtin === 'inbox')!;

export function taskSection(s: AppState, t: Task): PlannerSection {
  if (t.sectionId && sections(s).some((x) => x.id === t.sectionId)) return sectionById(s, t.sectionId);
  if (t.kind === 'homework' && sections(s).some((x) => x.id === 'school')) return sectionById(s, 'school');
  return sectionById(s, 'inbox');
}
export function eventSection(s: AppState, e: CalEvent): PlannerSection {
  if (e.sectionId && sections(s).some((x) => x.id === e.sectionId)) return sectionById(s, e.sectionId);
  const b = e.kind === 'event' || e.kind === 'social' || e.kind === 'errand' ? 'outings' : e.kind === 'appointment' ? 'appointments' : 'school';
  return sections(s).find((x) => x.id === b) ?? sectionById(s, 'appointments');
}
const taskColor = (s: AppState, t: Task) => t.color ?? taskSection(s, t).color;
const eventColor = (s: AppState, e: CalEvent) => e.color ?? eventSection(s, e).color;

export const isRecurringTask = (t: Task) => !!t.repeat && t.repeat.kind !== 'none';
export const taskKey = (t: Task, date: DateKey) => (isRecurringTask(t) ? `task:${t.id}@${date}` : `task:${t.id}@once`);

// ── building items ──────────────────────────────────────────
function taskItem(s: AppState, t: Task, date: DateKey | undefined, today: DateKey, extra: Partial<Item> = {}): Item {
  const key = taskKey(t, date ?? today);
  const sec = taskSection(s, t);
  const done = !!s.completions[key];
  const start = t.plan?.date === date ? t.plan?.start : undefined;
  const dur = t.plan?.dur ?? t.estMin ?? 30;
  return {
    key, kind: 'task', id: t.id, title: t.title, icon: t.kind === 'homework' ? '📚' : sec.icon, color: taskColor(s, t), sectionId: sec.id,
    date, start, end: start ? fromMin(Math.min(toMin(start) + dur, 24 * 60 - 1)) : undefined,
    due: t.due, dueTime: t.dueTime, priority: t.priority, done, recurring: isRecurringTask(t), locked: isRecurringTask(t), note: t.notes, ...extra,
  };
}

/** Dated items for one day: tasks (planned or due), events, bills. */
export function itemsForDay(s: AppState, date: DateKey, today: DateKey): Item[] {
  const out: Item[] = [];
  for (const t of s.tasks) {
    if (!trackerOn(s, t.kind === 'homework' ? 'homework' : 'todos')) continue;
    if (isRecurringTask(t)) {
      const start = t.due ?? new Date(t.createdAt).toISOString().slice(0, 10);
      if (occursOn({ start, rec: t.repeat! }, date)) out.push(taskItem(s, t, date, today, { start: t.dueTime, end: t.dueTime ? fromMin(Math.min(toMin(t.dueTime) + (t.estMin ?? 30), 1439)) : undefined }));
      continue;
    }
    const planned = t.plan?.date === date;
    const dueHere = t.due === date && t.plan?.date !== date;
    if (planned) out.push(taskItem(s, t, date, today));
    else if (dueHere) out.push(taskItem(s, t, date, today, { isDeadlineRow: !!t.plan }));
  }
  for (const e of agendaFor(s, date, today)) {
    if (e.src === 'event') {
      const ev = s.events.find((x) => x.id === e.id); if (!ev) continue;
      const sec = eventSection(s, ev);
      out.push({ key: e.key, kind: 'event', id: ev.id, title: ev.title, icon: EVENT_ICONS[ev.kind] ?? '📅', color: eventColor(s, ev), sectionId: sec.id, date, start: e.time, end: e.endTime ?? (e.time ? fromMin(Math.min(toMin(e.time) + 60, 1439)) : undefined), done: e.done, recurring: ev.schedule.rec.kind !== 'none', locked: ev.schedule.rec.kind !== 'none', note: ev.location });
    } else if ((e.src === 'bill' || e.src === 'sub') && !e.overdue) {
      const sec = sectionById(s, 'bills');
      out.push({ key: e.key, kind: 'bill', id: e.id, title: e.title, icon: e.icon, color: sec.color, sectionId: sec.id, date, start: undefined, done: e.done, recurring: true, locked: true, priority: 'high' });
    }
  }
  // Routines are part of the day: on the Agenda and (with a time) on the Timeline.
  for (const r of s.routines) {
    if (r.category === 'prep' || !r.active || !occursOn(r.schedule, date)) continue;
    if (!trackerOn(s, r.category.startsWith('skincare') ? 'skincare' : 'routines')) continue;
    const dur = Math.max(10, r.steps.reduce((m, x) => m + (x.minutes ?? 0), 0) || 20);
    const key = `routine:${r.id}@${date}`;
    // Morning routine sits at the start time you committed to, when you've picked one.
    const mp = r.category === 'morning' ? s.morning[date] : undefined;
    // No time set? Morning and evening routines sit at your morning / wind-down time so they land on the timeline.
    const fallback = r.category === 'morning' ? s.settings.morningTime : r.category === 'evening' ? s.settings.nightTime : r.category === 'skincare-am' ? s.settings.morningTime : r.category === 'skincare-pm' ? s.settings.nightTime : undefined;
    const st0 = mp?.committedAt && mp.routineAt ? hhmm(mp.routineAt) : r.schedule.time ?? fallback;
    out.push({ key, kind: 'routine', id: r.id, title: r.name, icon: r.icon, color: r.color, sectionId: 'routine', date, start: st0, end: st0 ? fromMin(Math.min(toMin(st0) + dur, 1439)) : undefined, done: !!s.completions[key], recurring: true, locked: true });
  }
  return out.sort((a, b) => (a.start ?? a.dueTime ?? '99').localeCompare(b.start ?? b.dueTime ?? '99') || Number(a.done) - Number(b.done));
}

/** What fills the Timeline for one day. */
export function timelineFor(s: AppState, date: DateKey, today: DateKey) {
  const items = itemsForDay(s, date, today);
  const blocks: Item[] = items.filter((i) => i.start && !i.isDeadlineRow);
  // Habits with a time (hygiene, the weekly skin photo…) are short locked blocks too.
  for (const h of s.habits) {
    if (h.archived || !h.schedule.time || !occursOn(h.schedule, date)) continue;
    if (!h.area && !trackerOn(s, 'habits')) continue;
    const key = `habit:${h.id}@${date}`;
    blocks.push({ key, kind: 'habit', id: h.id, title: h.name, icon: h.icon, color: h.color, sectionId: 'routine', date, start: h.schedule.time, end: h.schedule.endTime && h.schedule.endTime > h.schedule.time ? h.schedule.endTime : fromMin(Math.min(toMin(h.schedule.time) + (h.area === 'hygiene' ? 10 : 15), 1439)), done: !!s.completions[key], recurring: true, locked: true });
  }
  // Getting ready, travel and arrive-early blocks for planned events (worked out fresh, never stored).
  const d0 = at(date), d1 = at(addDays(date, 1));
  const PREP_ICON: Record<string, string> = { prep: '🪞', buffer: '🎒', travel: '🚶', early: '⏳', return: '🏠' };
  for (const { ev, plan } of plansTouching(s, date)) for (const b of plan.blocks) {
    if (b.kind === 'event' || b.to <= d0 || b.from >= d1) continue;
    const from = Math.max(b.from, d0), to = Math.min(b.to, d1 - 60_000);
    blocks.push({ key: `plan:${ev.id}@${plan.date}:${b.kind}`, kind: 'prep', id: ev.id, title: b.label, icon: b.kind === 'travel' ? transportOf(ev.transport)?.icon ?? PREP_ICON.travel : PREP_ICON[b.kind], color: eventColor(s, ev), sectionId: eventSection(s, ev).id, date, start: hhmm(from), end: hhmm(to), done: false, recurring: false, locked: true, note: plan.date !== date ? `for ${ev.title} tomorrow` : `for ${ev.title}` });
  }
  const deadlines = s.tasks.filter((t) => !isRecurringTask(t) && t.due === date && t.dueTime && !s.completions[taskKey(t, date)]).map((t) => taskItem(s, t, date, today, { start: undefined }));
  const unscheduled = items.filter((i) => !i.start && i.kind !== 'bill' && !i.isDeadlineRow);
  // Events from your other calendars (Google, iCloud…): fixed blocks to plan around.
  const allDay: { title: string; color: string }[] = [];
  for (const o of s.outfits ?? []) if (o.scheduled === date) allDay.push({ title: `👗 ${o.name}`, color: '#c98f63' });
  for (const e of outsideEventsOn(date)) {
    if (e.allDay || !e.start) { allDay.push({ title: e.title, color: e.cal.color }); continue; }
    blocks.push({ key: `ext:${e.cal.id}:${e.uid}@${date}`, kind: 'external', id: e.uid, title: e.title, icon: '🗓️', color: e.cal.color, sectionId: 'appointments', date, start: e.start, end: e.end!, done: false, recurring: false, locked: true, note: [e.cal.name, e.location].filter(Boolean).join(' · ') } as Item);
  }
  return { blocks: blocks.sort((a, b) => a.start!.localeCompare(b.start!)), deadlines, unscheduled, allDay, bills: items.filter((i) => i.kind === 'bill') };
}

/** Coloured dots + "!" for a calendar cell. */
export function dayMarks(s: AppState, date: DateKey, today: DateKey, filter?: Set<string>) {
  const items = itemsForDay(s, date, today).filter((i) => i.kind !== 'routine').filter((i) => !filter || filter.size === 0 || filter.has(i.sectionId) || (filter.has('!high') && i.kind === 'task' && i.priority === 'high' && i.due === date));
  const colors = [...new Set(items.filter((i) => !i.done).map((i) => i.color))].slice(0, 4);
  const urgent = items.some((i) => i.kind === 'task' && !i.done && i.priority === 'high' && i.due === date);
  return { colors, urgent, count: items.filter((i) => !i.done).length };
}

/** Overdue: one-off tasks past their deadline or planned day, plus unpaid bills. */
export function overdueItems(s: AppState, today: DateKey): Item[] {
  const out: Item[] = [];
  for (const t of s.tasks) {
    if (isRecurringTask(t) || s.completions[taskKey(t, today)]) continue;
    const late = (t.due && t.due < today && (!t.plan || t.plan.date < today)) || (!t.due && t.plan && t.plan.date < today);
    if (late) out.push(taskItem(s, t, t.plan?.date && t.plan.date < today ? t.plan.date : t.due, today, { overdue: true }));
  }
  for (const e of agendaFor(s, today, today)) if (e.overdue && e.src === 'bill') out.push({ key: e.key, kind: 'bill', id: e.id, title: e.title, icon: e.icon, color: sectionById(s, 'bills').color, sectionId: 'bills', done: false, overdue: true, recurring: true, locked: true, priority: 'high' });
  return out;
}

/** Inbox: open tasks by section, upcoming events, bills. Shopping & wishlist render the Wallet's own lists. */
export function inboxFor(s: AppState, today: DateKey) {
  const bySection = new Map<string, Item[]>();
  const put = (id: string, i: Item) => { if (!bySection.has(id)) bySection.set(id, []); bySection.get(id)!.push(i); };
  for (const t of s.tasks) {
    if (!trackerOn(s, t.kind === 'homework' ? 'homework' : 'todos')) continue;
    const when = t.plan?.date ?? t.due;
    const key = taskKey(t, when ?? today);
    if (!isRecurringTask(t) && s.completions[key]) continue;
    put(taskSection(s, t).id, taskItem(s, t, when, today, { key, start: t.plan?.start }));
  }
  const horizon = addDays(today, 30);
  for (const e of s.events) {
    const next = e.schedule.rec.kind === 'none' ? (e.schedule.start >= today ? e.schedule.start : null) : nextOccurrence(e.schedule, today, 30);
    if (!next || next > horizon) continue;
    const key = `event:${e.id}@${next}`;
    if (s.completions[key]) continue;
    put(eventSection(s, e).id, { key, kind: 'event', id: e.id, title: e.title, icon: EVENT_ICONS[e.kind] ?? '📅', color: eventColor(s, e), sectionId: eventSection(s, e).id, date: next, start: e.schedule.time, done: false, recurring: e.schedule.rec.kind !== 'none', locked: e.schedule.rec.kind !== 'none' });
  }
  for (let d = today; d <= addDays(today, 30); d = addDays(d, 1)) for (const i of itemsForDay(s, d, today)) if (i.kind === 'bill' && !i.done) put('bills', i);
  for (const i of overdueItems(s, today)) if (i.kind === 'bill') put('bills', i);
  for (const [, list] of bySection) list.sort((a, b) => Number(!!b.overdue) - Number(!!a.overdue) || prio(b) - prio(a) || (a.date ?? '9999').localeCompare(b.date ?? '9999'));
  return bySection;
}
const prio = (i: Item) => (i.priority === 'high' ? 2 : i.priority === 'medium' ? 1 : 0);

// ── mutations (each returns undo) ───────────────────────────
type Undo = () => void;
const editTask = (id: string, fn: (t: Task) => void): Undo => {
  const before = structuredClone(getState().tasks.find((x) => x.id === id));
  if (!before) return () => {};
  act((s: AppState) => { const t = s.tasks.find((x) => x.id === id); if (t) fn(t); });
  return () => act((s: AppState) => { const i = s.tasks.findIndex((x) => x.id === id); if (i >= 0) s.tasks[i] = before; });
};
const editEvent = (id: string, fn: (e: CalEvent) => void): Undo => {
  const before = structuredClone(getState().events.find((x) => x.id === id));
  if (!before) return () => {};
  act((s: AppState) => { const e = s.events.find((x) => x.id === id); if (e) fn(e); });
  return () => act((s: AppState) => { const i = s.events.findIndex((x) => x.id === id); if (i >= 0) s.events[i] = before; });
};

/** Put an item on the Timeline at date/start for `dur` minutes. Deadlines stay put. */
export function scheduleAt(item: Pick<Item, 'kind' | 'id'>, date: DateKey, start: HHMM, dur?: number): Undo {
  if (item.kind === 'task') return editTask(item.id, (t) => { t.plan = { date, start, dur: dur ?? t.plan?.dur ?? t.estMin ?? 30 }; });
  if (item.kind === 'event') return editEvent(item.id, (e) => {
    const d = dur ?? (e.schedule.time && e.schedule.endTime ? toMin(e.schedule.endTime) - toMin(e.schedule.time) : 60);
    e.schedule = { ...e.schedule, start: date, time: start, endTime: fromMin(Math.min(toMin(start) + d, 1439)) };
  });
  return () => {};
}
/** Give an item a day (Agenda drop). Tasks keep their time of day if they had one. */
export function setDay(item: Pick<Item, 'kind' | 'id'>, date: DateKey): Undo {
  if (item.kind === 'task') return editTask(item.id, (t) => { t.plan = { ...(t.plan ?? {}), date }; });
  if (item.kind === 'event') return editEvent(item.id, (e) => { e.schedule = { ...e.schedule, start: date }; });
  return () => {};
}
/** Back to the Inbox: keeps the deadline, drops the plan. */
export function unschedule(item: Pick<Item, 'kind' | 'id'>): Undo {
  if (item.kind === 'task') return editTask(item.id, (t) => { delete t.plan; });
  return () => {};
}
export function moveToSection(item: Pick<Item, 'kind' | 'id'>, sectionId: string): Undo {
  if (item.kind === 'task') return editTask(item.id, (t) => { t.sectionId = sectionId === 'inbox' ? undefined : sectionId; });
  if (item.kind === 'event') return editEvent(item.id, (e) => { e.sectionId = sectionId; });
  return () => {};
}
export function rescheduleOverdue(item: Item, date: DateKey): Undo {
  if (item.kind !== 'task') return () => {};
  return editTask(item.id, (t) => { if (t.plan) t.plan.date = date; else t.plan = { date }; if (t.due && t.due < date) t.due = date; });
}

export const SNAP_OPTIONS = [15, 30] as const;
export const snap = (min: number, step: number) => Math.max(0, Math.min(24 * 60 - step, Math.round(min / step) * step));
export type { Undo };

// ── End of day ──────────────────────────────────────────────
/** One-off tasks meant for today that didn't get done. */
export function leftovers(s: AppState, day: DateKey): Task[] {
  return s.tasks.filter((t) => !t.sample && !isRecurringTask(t) && !s.completions[taskKey(t, day)] && ((t.plan?.date === day) || (!t.plan && t.due === day)));
}
/** Move leftovers to tomorrow (same time if they had one). Deadlines are left alone. */
export function rollToTomorrow(s: AppState, ids: string[], day: DateKey) {
  const tmr = addDays(day, 1);
  for (const t of s.tasks) if (ids.includes(t.id)) { t.plan = { date: tmr, start: t.plan?.start, dur: t.plan?.dur ?? t.estMin ?? 30 }; t.postponed = (t.postponed ?? 0) + 1; }
}
/** Unschedule leftovers back into the Inbox. */
export function backToInbox(s: AppState, ids: string[]) {
  for (const t of s.tasks) if (ids.includes(t.id)) { delete t.plan; }
}
