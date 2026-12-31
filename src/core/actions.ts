// User actions. Signature: (draft, now, fx, ...args). The store runs
// reconcile() after each one.
import { completeChore, undoChoreLog } from './chores';
import type { AppState, CategoryId, DateKey, MorningPlan, NightReview, Route, Settings, ShoppingItem } from './types';
import { setEntryDone, snoozeAlarm as snooze, dismissAlarmToday as dismissToday, answerAlarm as answer, payBill as pay, startOverride as override, pushInbox, type Fx } from './engine';
import { findEntry, type Entry } from './agenda';
import { dateKey, addDays, MIN, hhmm } from './time';
import { uid } from './ids';
import { shoppingTotal } from './derive';
import { initialState } from './defaults';

type A<Args extends unknown[] = []> = (s: AppState, now: number, fx: Fx, ...args: Args) => void;

/** Collections that hold `{ id }` records and can be edited generically. */
export type Coll = 'tasks' | 'courses' | 'events' | 'routines' | 'habits' | 'transactions' | 'bills' | 'subscriptions' | 'budgets' | 'shopping' | 'wishlist' | 'meds' | 'food' | 'workouts' | 'products' | 'photos' | 'plants' | 'books' | 'movies' | 'dayColors' | 'pets' | 'petCare' | 'petVisits' | 'savingsGoals' | 'savingsTx' | 'closet' | 'closetSpots' | 'outfits' | 'ootdLog';

export const upsert: A<[Coll, { id: string; [k: string]: any }]> = (s, now, fx, coll, item) => {
  const list = s[coll] as { id: string }[];
  const i = list.findIndex((x) => x.id === item.id);
  if (i >= 0) list[i] = item; else list.push(item);
};
export const remove: A<[Coll, string]> = (s, now, fx, coll, id) => {
  (s as any)[coll] = (s[coll] as { id: string }[]).filter((x) => x.id !== id);
  // Clean up anything keyed to this record
  for (const k of Object.keys(s.completions)) if (k.includes(`:${id}@`) || k.includes(`:${id}#`)) delete s.completions[k];
  for (const k of Object.keys(s.alarms)) if (k.includes(`:${id}@`) || k.includes(`:${id}#`)) delete s.alarms[k];
};

// ── navigation ──────────────────────────────────────────────
export const go: A<[Route]> = (s, now, fx, r) => { s.route = r; };
export const home: A = (s) => { s.route = { view: 'home' }; };
export const openCategory: A<[CategoryId]> = (s, n, f, cat) => { s.route = { view: 'category', cat }; };

// ── the single completion path ──────────────────────────────
export const toggleEntry: A<[Entry, boolean?, { note?: string; minutes?: number }?]> = (s, now, fx, e, done, meta) => {
  setEntryDone(s, fx, now, e, done ?? !e.done, meta);
};
export const toggleKey: A<[string, boolean]> = (s, now, fx, key, done) => {
  // A chore: log it in its history and move its due date, wherever it was ticked.
  const cm = key.match(/^task:(.+)@once$/); const ct = cm && s.tasks.find((t) => t.id === cm[1] && t.chore);
  if (ct) {
    if (done) completeChore(s, ct.id, now, { via: 'planner' });
    else { const l = [...ct.chore!.log].reverse().find((x) => (x.kind ?? 'done') === 'done' && x.date === dateKey(now)); if (l) undoChoreLog(s, ct.id, l.id); }
    delete s.alarms[key];
    return;
  }
  const e = findEntry(s, key, dateKey(now));
  if (e) setEntryDone(s, fx, now, e, done);
  else if (done) s.completions[key] = { at: now }; // e.g. undated to-dos
  else delete s.completions[key];
};
export const answerAlarm: A<[string, boolean]> = (s, now, fx, key, yes) => answer(s, fx, now, key, yes);
export const snoozeAlarm: A<[string, number]> = (s, now, fx, key, min) => snooze(s, fx, now, key, min);
export const dismissAlarmToday: A<[string]> = (s, now, fx, key) => dismissToday(s, fx, now, key);
export const startCheckInFromAlarm: A<[string]> = (s, now, fx, key) => {
  const rt = s.alarms[key]; if (rt) rt.nextRingAt = now + 30 * MIN;
  s.route = { view: 'tracker', cat: 'routines', tracker: key.startsWith('checkin:morning') ? 'morning' : 'night' };
};

// ── routines ────────────────────────────────────────────────
/** The runner was opened: the clock for the first step starts now. */
export const startRun: A<[string]> = (s, now, _fx, entryKey) => { const t = ((s.stepTimes ??= {})[entryKey] ??= {}); if (!t.__start) t.__start = now; };
export const toggleStep: A<[string, string]> = (s, now, fx, entryKey, stepId) => {
  const list = (s.stepProgress[entryKey] ??= []);
  const i = list.indexOf(stepId);
  const r = s.routines.find((x) => entryKey.startsWith(`routine:${x.id}@`));
  const date = entryKey.slice(entryKey.lastIndexOf('@') + 1);
  if (i >= 0) {
    list.splice(i, 1);
    const st = r?.steps.find((x) => x.id === stepId);
    if (st?.medId) { const m = s.meds.find((x) => x.id === st.medId); m?.times.forEach((t) => delete s.completions[`med:${m.id}#${t}@${date}`]); }
    delete s.completions[entryKey];
    if (s.stepTimes?.[entryKey]) delete s.stepTimes[entryKey][stepId]; // unticked: not a real timing
    return;
  }
  list.push(stepId);
  ((s.stepTimes ??= {})[entryKey] ??= {})[stepId] = now;
  const st = r?.steps.find((x) => x.id === stepId);
  if (st?.choreId) completeChore(s, st.choreId, now, { via: 'routine' }); // one tick counts for the routine and the chore
  if (st?.medId) {
    // Ticking a medication step logs the dose in the Medication tracker too.
    const m = s.meds.find((x) => x.id === st.medId);
    const t = m?.times.find((tm) => !s.completions[`med:${m.id}#${tm}@${date}`]);
    if (m && t) s.completions[`med:${m.id}#${t}@${date}`] = { at: now };
  }
  if (r && r.steps.every((x) => list.includes(x.id) || (x.medId && medDoneOn(s, x.medId, date)))) {
    const e = findEntry(s, entryKey, dateKey(now));
    if (e) setEntryDone(s, fx, now, e, true);
    else s.completions[entryKey] = { at: now };
    fx.push({ type: 'toast', text: `${r.name} complete.`, tone: 'good' });
  }
};
const medDoneOn = (s: AppState, medId: string, date: DateKey) => { const m = s.meds.find((x) => x.id === medId); return !!m && m.times.some((t) => s.completions[`med:${m.id}#${t}@${date}`]); };

// ── check-ins, journal, colours ─────────────────────────────
export const saveMorning: A<[MorningPlan]> = (s, now, fx, p) => {
  // Merge, so older callers that pass only the plan fields keep the start-of-day states.
  s.morning[p.date] = { ...s.morning[p.date], ...p };
  if (p.completedAt || p.awakeAt) delete s.alarms[`checkin:morning@${p.date}`];
};
/** Update just some start-of-day fields for a date. */
export const patchMorning: A<[DateKey, Partial<MorningPlan>]> = (s, now, fx, date, p) => {
  const prev = s.morning[date] ?? { date, priorities: [], order: [], deferred: [] };
  s.morning[date] = { ...prev, ...p, date };
  if (p.completedAt || p.awakeAt) delete s.alarms[`checkin:morning@${date}`];
};
export const saveNight: A<[NightReview]> = (s, now, fx, n) => {
  s.night[n.date] = n;
  if (n.completedAt) delete s.alarms[`checkin:night@${n.date}`];
};
export const deferEntry: A<[Entry]> = (s, now, fx, e) => {
  // Move a one-off task / homework to tomorrow. Recurring things just skip today.
  const t = e.src === 'task' ? s.tasks.find((x) => x.id === e.id) : undefined;
  if (t && (!t.repeat || t.repeat.kind === 'none')) { t.due = addDays(dateKey(now), 1); t.postponed = (t.postponed ?? 0) + 1; }
};
export const saveJournal: A<[DateKey, string]> = (s, now, fx, date, text) => {
  if (text.trim()) s.journal[date] = { text, updatedAt: now }; else delete s.journal[date];
};
export const setColorOfDay: A<[DateKey, string | null]> = (s, now, fx, date, id) => {
  if (id) s.colorOfDay[date] = id; else delete s.colorOfDay[date];
};

// ── wallet ──────────────────────────────────────────────────
export const addTx: A<[Omit<AppState['transactions'][number], 'id' | 'createdAt'>]> = (s, now, fx, t) => {
  s.transactions.push({ ...t, id: uid('tx'), createdAt: now });
};
export const payBill: A<[string, DateKey, number]> = (s, now, fx, billId, period, amount) => { pay(s, now, billId, period, amount); };
export const deletePayment: A<[string, string]> = (s, now, fx, billId, payId) => {
  const b = s.bills.find((x) => x.id === billId); if (!b) return;
  const p = b.payments.find((x) => x.id === payId);
  b.payments = b.payments.filter((x) => x.id !== payId);
  if (p?.txId) s.transactions = s.transactions.filter((t) => t.id !== p.txId);
};
export const setBalance: A<[number]> = (s, now, fx, n) => { s.finance.balance = n; s.finance.balanceUpdatedAt = now; };
export const updateFinance: A<[Partial<AppState['finance']>]> = (s, now, fx, p) => { Object.assign(s.finance, p); };

export const updateShopping: A<[string, ShoppingItem[]]> = (s, now, fx, listId, items) => {
  const l = s.shopping.find((x) => x.id === listId); if (l) l.items = items;
};
/** Checked items become one expense (per category) and leave the list. */
export const checkout: A<[string]> = (s, now, fx, listId) => {
  const l = s.shopping.find((x) => x.id === listId); if (!l) return;
  const bought = l.items.filter((i) => i.checked);
  if (!bought.length) return;
  const byCat = new Map<string, typeof bought>();
  for (const i of bought) { const c = i.category || 'Shopping'; byCat.set(c, [...(byCat.get(c) ?? []), i]); }
  for (const [cat, items] of byCat) s.transactions.push({ id: uid('tx'), date: dateKey(now), amount: Math.round(shoppingTotal(items) * 100) / 100, type: 'expense', category: cat, note: `${l.name}: ${items.map((i) => i.name).join(', ')}`, source: { kind: 'shopping', id: l.id }, createdAt: now });
  l.items = l.items.filter((i) => !i.checked);
  fx.push({ type: 'toast', text: `Logged ${bought.length} item${bought.length > 1 ? 's' : ''} in spending.`, tone: 'good' });
};
export const wishToShopping: A<[string]> = (s, now, fx, wishId) => {
  const w = s.wishlist.find((x) => x.id === wishId); if (!w) return;
  let l = s.shopping[0];
  if (!l) { l = { id: uid('sh'), name: 'Shopping', items: [] }; s.shopping.push(l); }
  l.items.push({ id: uid('it'), name: w.name, qty: 1, price: w.price ?? 0, checked: false, category: 'Shopping' });
  w.bought = true;
  fx.push({ type: 'toast', text: `Added to ${l.name}.` });
};

// ── mirror / plant ──────────────────────────────────────────
export const addWater: A<[DateKey, number]> = (s, now, fx, date, delta) => {
  s.water[date] = Math.max(0, (s.water[date] ?? 0) + delta);
};
export const logPlant: A<[string, 'water' | 'fertilise' | 'repot' | 'prune' | 'note', string?]> = (s, now, fx, plantId, action, note) => {
  const p = s.plants.find((x) => x.id === plantId); if (!p) return;
  p.log.push({ id: uid('pl'), date: dateKey(now), action, note });
  if (action === 'water') delete s.alarms[`plant:${p.id}@${dateKey(now)}`];
};

// ── focus ───────────────────────────────────────────────────
export const startFocus: A<[string, number, number?]> = (s, now, fx, label, minutes, startedAt) => {
  const st = startedAt ?? now;
  s.focus.active = { id: uid('fc'), label, plannedMin: minutes, startedAt: st, pausedAt: null, pausedTotalMs: 0, checkInEveryMin: 10, nextCheckInAt: st + 10 * MIN, prompt: null, distractions: [] };
};
export const pauseFocus: A<[boolean]> = (s, now, fx, p) => {
  const f = s.focus.active; if (!f) return;
  if (p && !f.pausedAt) f.pausedAt = now;
  if (!p && f.pausedAt) { f.pausedTotalMs += now - f.pausedAt; f.pausedAt = null; f.nextCheckInAt = now + f.checkInEveryMin * MIN; }
};
export const focusAnswer: A<[string?]> = (s, now, fx, distraction) => {
  const f = s.focus.active; if (!f) return;
  if (distraction) f.distractions.push({ at: now, note: distraction });
  f.prompt = null; f.nextCheckInAt = now + (distraction ? 5 : f.checkInEveryMin) * MIN;
};
export const endFocus: A = (s, now) => {
  const f = s.focus.active; if (!f) return;
  if (f.pausedAt) { f.pausedTotalMs += now - f.pausedAt; f.pausedAt = null; }
  f.endedAt = now; f.prompt = null; s.focus.history.push(f); s.focus.active = null;
};

// ── phone / settings ────────────────────────────────────────
export const updateSettings: A<[Partial<Settings>]> = (s, now, fx, p) => { Object.assign(s.settings, p); if (p.strictMode === false) fx.push({ type: 'blockingChanged' }); };
export const toggleTracker: A<[string, boolean]> = (s, now, fx, id, on) => { s.settings.enabledTrackers[id] = on; };
export const markInbox: A<[string | 'all']> = (s, now, fx, id) => { for (const i of s.inbox) if (id === 'all' || i.id === id) i.read = true; };
export const clearInbox: A = (s) => { s.inbox = s.inbox.filter((i) => !i.read); };
export const startOverride: A<[number?, string?]> = (s, now, fx, mins, reason) => override(s, fx, now, mins ?? s.settings.overrideMin, reason);
export const endOverride: A = (s, now) => { for (const o of s.overrides) if (!o.endedEarlyAt && o.endsAt > now) o.endsAt = now; };
export const releaseAllLocks: A = (s, now, fx) => { for (const l of s.locks) if (!l.releasedAt) { l.releasedAt = now; l.reason = 'turned off'; } fx.push({ type: 'blockingChanged' }); };

// ── dev / test panel ────────────────────────────────────────
export const dev = {
  ringNow: ((s, now, fx) => {
    // Ring the first alarm-enabled thing today, or make a test alarm.
    if (s.createdAt > now - 60_000) s.createdAt = now - 60_000;
    const t = { id: uid('tk'), title: 'Test alarm: drink water', kind: 'todo' as const, priority: 'medium' as const, due: dateKey(now), dueTime: undefined, subtasks: [], createdAt: now - 1, alarm: { enabled: true, retryMin: 1, time: hhmm(now) } };
    s.tasks.push(t);
    pushInbox(s, fx, now, { kind: 'info', title: 'Test alarm created', body: 'Answer it with Yes or No.' }, false);
  }) as A,
  timeTravel: ((s, now, fx, ms: number) => { s.clockOffsetMs += ms; }) as A<[number]>,
  resetClock: ((s) => { s.clockOffsetMs = 0; }) as A,
};

export function freshState(samples: boolean, now = Date.now()) { return initialState(now, samples); }
