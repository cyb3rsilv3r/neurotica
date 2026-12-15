import type { DateKey, HHMM } from './types';

export const MIN = 60_000;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;
const pad = (n: number) => String(n).padStart(2, '0');

export function dateKey(ms: number): DateKey {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export function parseDate(k: DateKey): Date {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}
export function at(date: DateKey, t: HHMM = '00:00'): number {
  const [y, m, d] = date.split('-').map(Number);
  const [h, mi] = t.split(':').map(Number);
  return new Date(y, m - 1, d, h || 0, mi || 0).getTime();
}
export function addDays(k: DateKey, n: number): DateKey {
  const d = parseDate(k); d.setDate(d.getDate() + n); return dateKey(d.getTime());
}
export function addMonths(k: DateKey, n: number): DateKey {
  const d = parseDate(k); const day = d.getDate();
  d.setDate(1); d.setMonth(d.getMonth() + n);
  d.setDate(Math.min(day, daysInMonth(d.getFullYear(), d.getMonth())));
  return dateKey(d.getTime());
}
export function daysBetween(a: DateKey, b: DateKey): number {
  return Math.round((parseDate(b).getTime() - parseDate(a).getTime()) / DAY);
}
export const daysInMonth = (y: number, m0: number) => new Date(y, m0 + 1, 0).getDate();
export const weekday = (k: DateKey) => parseDate(k).getDay();
export function startOfWeek(k: DateKey, weekStart: 0 | 1): DateKey {
  return addDays(k, -((weekday(k) - weekStart + 7) % 7));
}
export function monthKey(k: DateKey) { return k.slice(0, 7); }
export function hhmm(ms: number): HHMM { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; }
export function toMin(t: HHMM) { const [h, m] = t.split(':').map(Number); return h * 60 + (m || 0); }
export function fromMin(m: number): HHMM { return `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`; }

export function fmtTime(t: HHMM | number, f: '12h' | '24h' = '12h'): string {
  const v = typeof t === 'number' ? hhmm(t) : t;
  if (f === '24h') return v;
  let [h, m] = v.split(':').map(Number);
  const ap = h >= 12 ? 'pm' : 'am'; h = h % 12 || 12;
  return m ? `${h}:${pad(m)}${ap}` : `${h}${ap}`;
}
export function fmtDate(k: DateKey, o: Intl.DateTimeFormatOptions = { weekday: 'short', month: 'short', day: 'numeric' }) {
  return parseDate(k).toLocaleDateString(undefined, o);
}
export function relDay(k: DateKey, today: DateKey): string {
  const d = daysBetween(today, k);
  if (d === 0) return 'Today';
  if (d === 1) return 'Tomorrow';
  if (d === -1) return 'Yesterday';
  if (d > 1 && d < 7) return fmtDate(k, { weekday: 'long' });
  if (d < 0) return `${-d} days ago`;
  return fmtDate(k);
}
export function fmtDuration(ms: number): string {
  let s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600); s -= h * 3600; const m = Math.floor(s / 60); s -= m * 60;
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}
export function inWindow(t: number, a: HHMM, b: HHMM) {
  const c = hhmm(t); if (a === b) return false;
  return a < b ? c >= a && c < b : c >= a || c < b;
}

/** relDay for mid-sentence use: 'today', 'tomorrow', but dates keep their capitals. */
export function relLower(k: DateKey, today: DateKey): string {
  const r = relDay(k, today);
  return ['Today', 'Tomorrow', 'Yesterday'].includes(r) ? r.toLowerCase() : r;
}
