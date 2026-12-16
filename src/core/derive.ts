import { isSavingsMove } from './savings';
// Derived values shared by several trackers (pure, no side effects).
import type { AppState, Bill, DateKey, Habit, Plant, Routine } from './types';
import { addDays, daysBetween, dateKey, startOfWeek, monthKey } from './time';
import { occursOn, occurrences } from './schedule';
import { subSchedule } from './agenda';

export const billPaidFor = (b: Bill, period: DateKey) => b.payments.filter((p) => p.period === period).reduce((a, p) => a + p.amount, 0);

export function plantDueDate(p: Plant): DateKey {
  const waters = p.log.filter((l) => l.action === 'water').map((l) => l.date).sort();
  const last = waters[waters.length - 1];
  return last ? addDays(last, Math.max(1, p.waterEveryDays)) : p.createdOn;
}

/** A routine step is done if ticked in the runner OR (for med steps) the dose was logged anywhere. */
export function stepDone(s: AppState, r: Routine, entryKey: string, stepId: string): boolean {
  if (s.stepProgress[entryKey]?.includes(stepId)) return true;
  const st = r.steps.find((x) => x.id === stepId);
  if (st?.medId) {
    const date = entryKey.slice(entryKey.lastIndexOf('@') + 1);
    const m = s.meds.find((x) => x.id === st.medId);
    return !!m && m.times.length > 0 && m.times.some((t) => s.completions[`med:${m.id}#${t}@${date}`]);
  }
  return false;
}

export function habitStreak(s: AppState, h: Habit, today: DateKey): number {
  let streak = 0;
  let d = s.completions[`habit:${h.id}@${today}`] ? today : addDays(today, -1);
  for (let i = 0; i < 400; i++, d = addDays(d, -1)) {
    if (d < h.schedule.start) break;
    if (!occursOn(h.schedule, d)) continue;
    if (s.completions[`habit:${h.id}@${d}`]) streak++; else break;
  }
  return streak;
}

// ── money ───────────────────────────────────────────────────
export function money(n: number, currency = 'USD') {
  try { return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: Math.abs(n) % 1 ? 2 : 0 }).format(n); }
  catch { return `${currency} ${n.toFixed(2)}`; }
}

/** Balance the user entered, adjusted by every transaction logged since. */
export function availableFunds(s: AppState) {
  const f = s.finance;
  return s.transactions.filter((t) => t.createdAt > f.balanceUpdatedAt).reduce((a, t) => a + (t.type === 'income' ? t.amount : -t.amount), f.balance);
}

export interface Commitment { key: string; label: string; date: DateKey; amount: number; kind: 'bill' | 'sub' }

/** Unpaid bills and renewals between today and `until` (inclusive). */
export function commitments(s: AppState, today: DateKey, until: DateKey): Commitment[] {
  const out: Commitment[] = [];
  for (const b of s.bills) {
    if (!b.active) continue;
    for (const d of occurrences(b.schedule, addDays(today, -60), until)) {
      const remaining = b.amount - billPaidFor(b, d);
      if (remaining > 0.005 && (d >= today || d >= dateKey(s.createdAt))) out.push({ key: `bill:${b.id}@${d}`, label: b.name, date: d, amount: remaining, kind: 'bill' });
    }
  }
  for (const sub of s.subscriptions) {
    if (!sub.active) continue;
    for (const d of occurrences(subSchedule(sub), today, until)) if (!s.completions[`sub:${sub.id}@${d}`]) out.push({ key: `sub:${sub.id}@${d}`, label: sub.name, date: d, amount: sub.cost, kind: 'sub' });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

export function safeToSpend(s: AppState, today: DateKey) {
  const until = s.finance.nextPayday && s.finance.nextPayday > today ? s.finance.nextPayday : addDays(today, 30);
  const avail = availableFunds(s);
  const items = commitments(s, today, addDays(until, -1));
  const committed = items.reduce((a, c) => a + c.amount, 0);
  const safe = avail - committed - s.finance.buffer;
  const days = Math.max(1, daysBetween(today, until));
  return { available: avail, committed, buffer: s.finance.buffer, safe, until, days, perDay: safe / days, items };
}

export function periodRange(period: 'weekly' | 'monthly', today: DateKey, weekStart: 0 | 1): [DateKey, DateKey] {
  if (period === 'weekly') { const a = startOfWeek(today, weekStart); return [a, addDays(a, 6)]; }
  const m = monthKey(today); const end = addDays(`${monthKey(addDays(`${m}-28`, 7))}-01`, -1);
  return [`${m}-01`, end];
}

export function spentIn(s: AppState, from: DateKey, to: DateKey, category?: string) {
  return s.transactions.filter((t) => t.type === 'expense' && !isSavingsMove(t) && t.date >= from && t.date <= to && (!category || t.category === category)).reduce((a, t) => a + t.amount, 0);
}

export function spendingByCategory(s: AppState, from: DateKey, to: DateKey) {
  const m = new Map<string, number>();
  for (const t of s.transactions) if (t.type === 'expense' && !isSavingsMove(t) && t.date >= from && t.date <= to) m.set(t.category, (m.get(t.category) ?? 0) + t.amount);
  return [...m.entries()].map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount);
}

export const shoppingTotal = (items: { qty: number; price: number }[]) => items.reduce((a, i) => a + i.qty * i.price, 0);

export function productExpiry(p: { openedOn?: DateKey; paoMonths?: number }): DateKey | null {
  if (!p.openedOn || !p.paoMonths) return null;
  const d = new Date(p.openedOn + 'T12:00'); d.setMonth(d.getMonth() + p.paoMonths);
  return dateKey(d.getTime());
}
