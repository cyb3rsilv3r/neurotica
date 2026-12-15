// Centralised recurrence: every tracker that repeats uses these.
import type { DateKey, Recurrence, Schedule } from './types';
import { addDays, daysBetween, daysInMonth, parseDate, weekday } from './time';

export function occursOn(s: Schedule, date: DateKey): boolean {
  if (date < s.start) return false;
  if (s.until && date > s.until) return false;
  const r = s.rec;
  switch (r.kind) {
    case 'none': return date === s.start;
    case 'daily': return daysBetween(s.start, date) % Math.max(1, r.every) === 0;
    case 'weekly': return r.days.includes(weekday(date));
    case 'monthly': {
      const d = parseDate(date);
      const target = Math.min(r.day, daysInMonth(d.getFullYear(), d.getMonth()));
      return d.getDate() === target;
    }
    case 'yearly': return date.slice(5) === s.start.slice(5);
  }
}

/** Occurrence dates in [from, to] inclusive. */
export function occurrences(s: Schedule, from: DateKey, to: DateKey, max = 400): DateKey[] {
  const out: DateKey[] = [];
  let d = from < s.start ? s.start : from;
  for (let i = 0; d <= to && i < max; i++, d = addDays(d, 1)) if (occursOn(s, d)) out.push(d);
  return out;
}

export function nextOccurrence(s: Schedule, from: DateKey, horizon = 400): DateKey | null {
  let d = from < s.start ? s.start : from;
  for (let i = 0; i < horizon; i++, d = addDays(d, 1)) if (occursOn(s, d)) return d;
  return null;
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export function describeRec(r: Recurrence, start?: DateKey): string {
  switch (r.kind) {
    case 'none': return 'Once';
    case 'daily': return r.every === 1 ? 'Every day' : `Every ${r.every} days`;
    case 'weekly':
      if (r.days.length === 7) return 'Every day';
      if (r.days.length === 5 && !r.days.includes(0) && !r.days.includes(6)) return 'Weekdays';
      if (r.days.length === 2 && r.days.includes(0) && r.days.includes(6)) return 'Weekends';
      return r.days.map((d) => DAYS[d]).join(', ');
    case 'monthly': return `Monthly on the ${ordinal(r.day)}`;
    case 'yearly': return start ? `Yearly on ${parseDate(start).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}` : 'Yearly';
  }
}
export function ordinal(n: number) { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
