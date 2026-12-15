// ─────────────────────────────────────────────────────────────
// THE scheduling engine. One copy, imported by the web app (offline
// display) and by the Edge Functions (reminders, missed detection),
// so the two can never disagree about when something is due.
// ─────────────────────────────────────────────────────────────
import { addDays, daysBetween, daysInMonth, dayOfMonth, weekday, yearMonth, type DateKey, type HHMM } from './time.ts';

export type RepeatKind = 'once' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'dates' | 'after_completion';

/** Matches a row of public.schedules (snake_case → camelCase). */
export interface Rule {
  repeat: RepeatKind;
  everyN: number; // daily: N days · weekly: N weeks · after_completion: N days
  weekdays: number[]; // 0 = Sunday
  monthDay?: number | null;
  dates: DateKey[];
  times: HHMM[];
  startDate: DateKey;
  untilDate?: DateKey | null;
  skipDates: DateKey[];
  extraDates: DateKey[];
  restWeekdays: number[];
  pauses?: { from: DateKey; to?: DateKey | null }[];
}

export interface Ctx {
  lastDone?: DateKey; // last successful completion (after_completion rules)
  vacations?: { from: DateKey; to?: DateKey | null }[];
}

export interface Occurrence { key: string; sourceType: string; sourceId: string; date: DateKey; time?: HHMM }

export const rule = (r: Partial<Rule> & Pick<Rule, 'repeat' | 'startDate'>): Rule => ({
  everyN: 1, weekdays: [], dates: [], times: [], skipDates: [], extraDates: [], restWeekdays: [], ...r,
});

/** Map a database row to a Rule. */
export function ruleFromRow(row: Record<string, any>, pauses: { starts_on: string; ends_on: string | null }[] = []): Rule {
  const t = (x: string) => x.slice(0, 5);
  return rule({
    repeat: row.repeat, everyN: row.every_n ?? 1, weekdays: row.weekdays ?? [], monthDay: row.month_day, dates: row.dates ?? [],
    times: (row.times ?? []).map(t), startDate: row.start_date, untilDate: row.until_date, skipDates: row.skip_dates ?? [],
    extraDates: row.extra_dates ?? [], restWeekdays: row.rest_weekdays ?? [], pauses: pauses.map((p) => ({ from: p.starts_on, to: p.ends_on })),
  });
}

const inRange = (d: DateKey, r: { from: DateKey; to?: DateKey | null }) => d >= r.from && (!r.to || d <= r.to);
export const isPaused = (r: Rule, d: DateKey, c: Ctx = {}) => !!(r.pauses?.some((p) => inRange(d, p)) || c.vacations?.some((v) => inRange(d, v)));

function pattern(r: Rule, d: DateKey, c: Ctx): boolean {
  const n = Math.max(1, r.everyN);
  switch (r.repeat) {
    case 'once': return d === r.startDate;
    case 'daily': return daysBetween(r.startDate, d) % n === 0;
    case 'weekly': {
      if (!r.weekdays.includes(weekday(d))) return false;
      if (n === 1) return true;
      return Math.floor((daysBetween(r.startDate, d) + weekday(r.startDate)) / 7) % n === 0;
    }
    case 'monthly': {
      const { y, m0 } = yearMonth(d);
      return dayOfMonth(d) === Math.min(r.monthDay ?? 1, daysInMonth(y, m0));
    }
    case 'yearly': return d.slice(5) === r.startDate.slice(5);
    case 'dates': return r.dates.includes(d);
    case 'after_completion': {
      const due = c.lastDone ? addDays(c.lastDone, n) : r.startDate;
      return d >= due && daysBetween(due, d) % n === 0;
    }
  }
}

export function occursOn(r: Rule, d: DateKey, c: Ctx = {}): boolean {
  if (r.extraDates.includes(d)) return !isPaused(r, d, c);
  if (d < r.startDate || (r.untilDate && d > r.untilDate)) return false;
  if (r.skipDates.includes(d) || r.restWeekdays.includes(weekday(d)) || isPaused(r, d, c)) return false;
  return pattern(r, d, c);
}

export const occurrenceKey = (type: string, id: string, date: DateKey, time?: HHMM) => `${type}:${id}@${date}${time ? `#${time}` : ''}`;

export function parseKey(key: string) {
  const m = /^([a-z_]+):([0-9a-f-]{36})@(\d{4}-\d{2}-\d{2})(?:#(\d{2}:\d{2}))?$/.exec(key);
  return m ? { type: m[1], id: m[2], date: m[3], time: m[4] as HHMM | undefined } : null;
}

export function occurrences(type: string, id: string, r: Rule, from: DateKey, to: DateKey, c: Ctx = {}): Occurrence[] {
  const out: Occurrence[] = [];
  for (let d = from, i = 0; d <= to && i < 3700; d = addDays(d, 1), i++) {
    if (!occursOn(r, d, c)) continue;
    for (const t of r.times.length ? r.times : [undefined]) out.push({ key: occurrenceKey(type, id, d, t), sourceType: type, sourceId: id, date: d, time: t });
  }
  return out;
}

/** When is it next due? For after_completion, may be in the past (overdue). */
export function nextDue(r: Rule, today: DateKey, c: Ctx = {}): { date: DateKey; overdue: boolean } | null {
  if (r.repeat === 'after_completion') {
    const due = c.lastDone ? addDays(c.lastDone, Math.max(1, r.everyN)) : r.startDate;
    return { date: due, overdue: due < today };
  }
  for (let d = today < r.startDate ? r.startDate : today, i = 0; i < 800; d = addDays(d, 1), i++) if (occursOn(r, d, c)) return { date: d, overdue: false };
  return null;
}

const DN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export function describe(r: Rule): string {
  const n = r.everyN;
  const base = (() => {
    switch (r.repeat) {
      case 'once': return 'Once';
      case 'daily': return n === 1 ? 'Every day' : `Every ${n} days`;
      case 'weekly': { const days = r.weekdays.length === 7 ? 'every day' : r.weekdays.map((x) => DN[x]).join(', '); return n > 1 ? `Every ${n} weeks: ${days}` : r.weekdays.length === 7 ? 'Every day' : days; }
      case 'monthly': return `Monthly on day ${r.monthDay}`;
      case 'yearly': return 'Yearly';
      case 'dates': return `${r.dates.length} chosen date${r.dates.length === 1 ? '' : 's'}`;
      case 'after_completion': return `${n} day${n === 1 ? '' : 's'} after last done`;
    }
  })();
  return base + (r.times.length ? ` at ${r.times.join(', ')}` : '');
}
