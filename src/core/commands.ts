// ─────────────────────────────────────────────────────────────
// Central action system.
// Named, reusable actions that BOTH the screens and the assistant call.
// Every command writes real, persistent data through the store (act),
// returns a short human summary, and an undo where it makes sense.
//
// `runCommand(name, args)` validates plain-object arguments first. That is
// the only door an optional AI fallback would ever get: it may suggest
// { name, args }, Neurotica checks them here and runs its own code. No
// direct database access, ever.
// ─────────────────────────────────────────────────────────────
import { act, getState, now as clock } from '../store/store';
import * as A from './actions';
import type { AppState, CalEvent, DateKey, EventKind, HHMM, Routine, RoutineStep, Settings, Task } from './types';
import { addDays, dateKey, fromMin, toMin } from './time';
import { uid } from './ids';
import { spendCategory } from '../assistant/parse';

export interface Result { ok: true; summary: string; undo?: () => void; id?: string }
export interface Fail { ok: false; error: string }
export type Outcome = Result | Fail;

const S = () => getState();
const today = () => dateKey(clock());
const ok = (summary: string, undo?: () => void, id?: string): Result => ({ ok: true, summary, undo, id });
const DATE = /^\d{4}-\d{2}-\d{2}$/; const TIME = /^\d{2}:\d{2}$/;

// ── tasks ───────────────────────────────────────────────────
export interface TaskInput { title: string; due?: DateKey; time?: HHMM; estMin?: number; remind?: boolean; homework?: boolean; priority?: Task['priority']; steps?: string[] }
export function createTask(i: TaskInput): Outcome {
  const title = i.title?.trim(); if (!title) return { ok: false, error: 'A task needs a name.' };
  const st = S();
  const id = uid('tk');
  const task: Task = {
    id, title, kind: i.homework ? 'homework' : 'todo', priority: i.priority ?? 'medium', due: i.due, dueTime: i.time, estMin: i.estMin,
    subtasks: (i.steps ?? []).map((t) => ({ id: uid('st'), title: t, done: false })), createdAt: clock(),
    ...(i.time ? { alarm: { enabled: !!i.remind, retryMin: st.settings.defaultRetryMin, time: i.time } } : {}),
  };
  act(A.upsert, 'tasks', task);
  return ok(`Added “${title}”`, () => act(A.remove, 'tasks', id), id);
}
export function updateTask(id: string, patch: Partial<Pick<Task, 'title' | 'due' | 'dueTime' | 'estMin' | 'priority' | 'notes'>>): Outcome {
  const t = S().tasks.find((x) => x.id === id); if (!t) return { ok: false, error: 'I couldn’t find that task.' };
  const before = { ...t };
  act(A.upsert, 'tasks', { ...t, ...patch });
  return ok(`Updated “${patch.title ?? t.title}”`, () => act(A.upsert, 'tasks', before), id);
}
/** Put a task on a day (optionally at a time) in the planner. */
export function scheduleTask(id: string, date: DateKey, start?: HHMM, dur?: number): Outcome {
  const t = S().tasks.find((x) => x.id === id); if (!t) return { ok: false, error: 'I couldn’t find that task.' };
  const before = t.plan ? { ...t.plan } : undefined;
  act((s: AppState) => { const x = s.tasks.find((y) => y.id === id); if (x) x.plan = { date, start, dur: dur ?? x.plan?.dur ?? x.estMin ?? 30 }; });
  return ok(`Planned “${t.title}” for ${date === today() ? 'today' : date === addDays(today(), 1) ? 'tomorrow' : date}${start ? ` at ${start}` : ''}`,
    () => act((s: AppState) => { const x = s.tasks.find((y) => y.id === id); if (x) { if (before) x.plan = before; else delete x.plan; } }), id);
}
/** Move a task to another day, counting how often it has been pushed. */
export function rescheduleTask(id: string, date: DateKey): Outcome {
  const t = S().tasks.find((x) => x.id === id); if (!t) return { ok: false, error: 'I couldn’t find that task.' };
  const before = { ...t };
  act((s: AppState) => { const x = s.tasks.find((y) => y.id === id); if (!x) return; if (x.plan) x.plan.date = date; else x.due = date; x.postponed = (x.postponed ?? 0) + 1; });
  return ok(`Moved “${t.title}” to ${date === addDays(today(), 1) ? 'tomorrow' : date}`, () => act(A.upsert, 'tasks', before), id);
}
export function completeTask(id: string): Outcome {
  const t = S().tasks.find((x) => x.id === id); if (!t) return { ok: false, error: 'I couldn’t find that task.' };
  const key = `task:${id}@${t.repeat && t.repeat.kind !== 'none' ? today() : 'once'}`;
  act(A.toggleKey, key, true);
  return ok(`Done: “${t.title}”`, () => act(A.toggleKey, key, false), id);
}

// ── calendar ────────────────────────────────────────────────
export interface EventInput { title: string; date: DateKey; time?: HHMM; endTime?: HHMM; kind?: EventKind; remindMin?: number | null; travelMin?: number }
export function createEvent(i: EventInput): Outcome {
  const title = i.title?.trim(); if (!title) return { ok: false, error: 'An event needs a name.' };
  if (!DATE.test(i.date)) return { ok: false, error: 'That date doesn’t look right.' };
  const st = S(); const id = uid('ev');
  // Errands are quick trips; plans with people run longer; appointments are about an hour.
  const len = i.kind === 'errand' ? 20 : i.kind === 'social' ? 120 : 60;
  const endTime = i.endTime ?? (i.time ? fromMin(Math.min(toMin(i.time) + len, 23 * 60 + 59)) : undefined);
  const remind = i.remindMin === undefined ? 30 : i.remindMin;
  const ev: CalEvent = {
    id, title, kind: i.kind ?? 'event', schedule: { start: i.date, time: i.time, endTime, rec: { kind: 'none' } }, blocksTime: !!i.time && i.kind !== 'errand', travelMin: i.travelMin,
    ...(i.kind === 'errand' ? { arriveEarlyMin: 0, returnTrip: true } : i.kind === 'appointment' ? { arriveEarlyMin: 10 } : i.kind === 'social' ? { arriveEarlyMin: 0, ...(/birthday|party|bday|shower|wedding/i.test(title) ? { bring: ['🎁 Gift'] } : {}) } : {}),
    ...(i.time && remind != null ? { alarm: { enabled: true, retryMin: st.settings.defaultRetryMin, time: fromMin(Math.max(0, toMin(i.time) - remind)) } } : {}),
  };
  act(A.upsert, 'events', ev);
  return ok(`📅 ${title}`, () => act(A.remove, 'events', id), id);
}

// ── shopping, money, water ──────────────────────────────────
export function addShoppingItem(names: string[]): Outcome {
  const st = S(); const list0 = st.shopping[0]; const listId = list0?.id ?? uid('sh'); const created = !list0;
  const have = new Set((list0?.items ?? []).filter((x) => !x.checked).map((x) => x.name.toLowerCase()));
  const fresh = names.map((n) => n.trim()).filter((n) => n && !have.has(n.toLowerCase()));
  if (!fresh.length) return ok(`🛒 Already on your list: ${names.join(', ')}`);
  const items = fresh.map((n) => ({ id: uid('it'), name: n, qty: 1, price: 0, checked: false, category: spendCategory(n) === 'Other' ? 'Groceries' : spendCategory(n) }));
  act((s: AppState) => { let l = s.shopping.find((x) => x.id === listId); if (!l) { l = { id: listId, name: 'Shopping', items: [] }; s.shopping.push(l); } l.items.push(...items); });
  const ids = new Set(items.map((x) => x.id));
  return ok(`🛒 Added ${fresh.join(', ')}`, () => act((s: AppState) => {
    const l = s.shopping.find((x) => x.id === listId); if (!l) return; l.items = l.items.filter((x) => !ids.has(x.id));
    if (created && !l.items.length) s.shopping = s.shopping.filter((x) => x.id !== listId);
  }));
}
export function logExpense(i: { amount: number; note: string; category?: string; date?: DateKey; income?: boolean }): Outcome {
  if (!(i.amount > 0)) return { ok: false, error: 'How much was it?' };
  const id = uid('tx');
  act(A.upsert, 'transactions', { id, date: i.date ?? today(), amount: Math.round(i.amount * 100) / 100, type: i.income ? 'income' : 'expense', category: i.income ? 'Income' : i.category ?? spendCategory(i.note), note: i.note, createdAt: clock() });
  return ok(`${i.income ? '💵' : '💸'} ${i.note}`, () => act(A.remove, 'transactions', id), id);
}
export function logWater(amount: number): Outcome {
  const t = today(); act(A.addWater, t, amount);
  return ok(`💧 +${amount}`, () => act(A.addWater, t, -amount));
}

// ── routines ────────────────────────────────────────────────
export function createRoutine(i: { name: string; icon?: string; category?: Routine['category']; time?: HHMM; days?: number[]; steps: (string | { title: string; minutes?: number })[]; alarm?: boolean }): Outcome {
  if (!i.name?.trim() || !i.steps?.length) return { ok: false, error: 'A routine needs a name and at least one step.' };
  const st = S(); const id = uid('rt');
  const steps: RoutineStep[] = i.steps.map((x) => (typeof x === 'string' ? { id: uid('rs'), title: x } : { id: uid('rs'), title: x.title, minutes: x.minutes }));
  const r: Routine = {
    id, name: i.name.trim(), icon: i.icon ?? '✨', color: '#c06c84', category: i.category ?? 'general', active: true, steps,
    schedule: { start: today(), time: i.time, rec: i.days?.length && i.days.length < 7 ? { kind: 'weekly', days: i.days } : { kind: 'daily', every: 1 } },
    ...(i.time ? { alarm: { enabled: !!i.alarm, retryMin: st.settings.defaultRetryMin, time: i.time } } : {}),
  };
  act(A.upsert, 'routines', r);
  return ok(`Made your “${r.name}” routine (${steps.length} steps)`, () => act(A.remove, 'routines', id), id);
}
export function completeRoutineStep(routineId: string, stepId: string, date = today()): Outcome {
  const r = S().routines.find((x) => x.id === routineId); if (!r) return { ok: false, error: 'I couldn’t find that routine.' };
  const key = `routine:${routineId}@${date}`;
  act(A.toggleStep, key, stepId);
  return ok(`Ticked a step of ${r.name}`, () => act(A.toggleStep, key, stepId));
}
export function createHabit(i: { name: string; icon?: string; time?: HHMM }): Outcome {
  if (!i.name?.trim()) return { ok: false, error: 'A habit needs a name.' };
  const id = uid('hb');
  act(A.upsert, 'habits', { id, name: i.name.trim(), icon: i.icon ?? '🌱', color: '#8ab17d', schedule: { start: today(), time: i.time, rec: { kind: 'daily', every: 1 } } });
  return ok(`🌱 New habit: ${i.name.trim()}`, () => act(A.remove, 'habits', id), id);
}

// ── preferences ─────────────────────────────────────────────
export function updateUserPreferences(patch: Partial<Settings>): Outcome {
  const before: Partial<Settings> = {}; const s = S().settings as unknown as Record<string, unknown>;
  for (const k of Object.keys(patch)) (before as Record<string, unknown>)[k] = s[k];
  act(A.updateSettings, patch);
  return ok('Updated your settings', () => act(A.updateSettings, before));
}

// ── registry (for validated, structured calls) ──────────────
type Spec = { [k: string]: 'string' | 'number' | 'boolean' | 'date' | 'time' | 'string[]' | `${'string' | 'number' | 'boolean' | 'date' | 'time' | 'string[]'}?` };
const check = (args: Record<string, unknown>, spec: Spec): string | null => {
  for (const [k, t0] of Object.entries(spec)) {
    const opt = t0.endsWith('?'); const t = t0.replace('?', ''); const v = args[k];
    if (v == null) { if (opt) continue; return `Missing ${k}`; }
    if (t === 'date' ? !(typeof v === 'string' && DATE.test(v)) : t === 'time' ? !(typeof v === 'string' && TIME.test(v)) : t === 'string[]' ? !(Array.isArray(v) && v.every((x) => typeof x === 'string')) : typeof v !== t) return `Bad ${k}`;
  }
  for (const k of Object.keys(args)) if (!(k in spec)) return `Unknown ${k}`;
  return null;
};
/** Every command the assistant (or a future AI suggestion) may call, with its argument shape. */
export const COMMANDS = {
  createTask: { spec: { title: 'string', due: 'date?', time: 'time?', estMin: 'number?', remind: 'boolean?', homework: 'boolean?', steps: 'string[]?' } as Spec, run: (a: Record<string, unknown>) => createTask(a as unknown as TaskInput) },
  scheduleTask: { spec: { id: 'string', date: 'date', start: 'time?', dur: 'number?' } as Spec, run: (a: Record<string, unknown>) => scheduleTask(a.id as string, a.date as string, a.start as string | undefined, a.dur as number | undefined) },
  rescheduleTask: { spec: { id: 'string', date: 'date' } as Spec, run: (a: Record<string, unknown>) => rescheduleTask(a.id as string, a.date as string) },
  completeTask: { spec: { id: 'string' } as Spec, run: (a: Record<string, unknown>) => completeTask(a.id as string) },
  createEvent: { spec: { title: 'string', date: 'date', time: 'time?', endTime: 'time?', remindMin: 'number?', travelMin: 'number?' } as Spec, run: (a: Record<string, unknown>) => createEvent(a as unknown as EventInput) },
  addShoppingItem: { spec: { items: 'string[]' } as Spec, run: (a: Record<string, unknown>) => addShoppingItem(a.items as string[]) },
  logExpense: { spec: { amount: 'number', note: 'string', category: 'string?', date: 'date?' } as Spec, run: (a: Record<string, unknown>) => logExpense(a as never) },
  logWater: { spec: { amount: 'number' } as Spec, run: (a: Record<string, unknown>) => logWater(a.amount as number) },
  createHabit: { spec: { name: 'string', icon: 'string?', time: 'time?' } as Spec, run: (a: Record<string, unknown>) => createHabit(a as never) },
} as const;
export type CommandName = keyof typeof COMMANDS;
export function runCommand(name: string, args: Record<string, unknown>): Outcome {
  const c = (COMMANDS as Record<string, { spec: Spec; run: (a: Record<string, unknown>) => Outcome }>)[name];
  if (!c) return { ok: false, error: `Unknown command ${name}` };
  const err = check(args ?? {}, c.spec); if (err) return { ok: false, error: err };
  return c.run(args);
}
