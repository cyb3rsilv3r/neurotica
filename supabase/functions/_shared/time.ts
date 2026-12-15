// Date helpers shared by the web app and Edge Functions (no dependencies,
// runs in browsers, Node and Deno). Dates are 'YYYY-MM-DD' local to the
// user's IANA time zone.
export type DateKey = string;
export type HHMM = string;

const pad = (n: number) => String(n).padStart(2, '0');
const DAY = 86_400_000;

/** Calendar maths on date keys, done in UTC so DST can't shift days. */
const toUTC = (k: DateKey) => { const [y, m, d] = k.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const fromUTC = (ms: number): DateKey => { const d = new Date(ms); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };

export const addDays = (k: DateKey, n: number) => fromUTC(toUTC(k) + n * DAY);
export const daysBetween = (a: DateKey, b: DateKey) => Math.round((toUTC(b) - toUTC(a)) / DAY);
export const weekday = (k: DateKey) => new Date(toUTC(k)).getUTCDay();
export const daysInMonth = (y: number, m0: number) => new Date(Date.UTC(y, m0 + 1, 0)).getUTCDate();
export const dayOfMonth = (k: DateKey) => Number(k.slice(8, 10));
export const yearMonth = (k: DateKey) => ({ y: Number(k.slice(0, 4)), m0: Number(k.slice(5, 7)) - 1 });

/** Today's date in a given IANA zone. */
export function todayIn(tz: string, now = Date.now()): DateKey {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(now)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}

/** Offset (ms) of a zone at an instant: local wall time − UTC. */
function offsetAt(tz: string, instant: number): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(instant)).map((x) => [x.type, x.value]));
  const asUTC = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute), Number(p.second));
  return asUTC - Math.floor(instant / 1000) * 1000;
}

/** The real instant for a wall-clock time in a zone (handles DST). */
export function zonedInstant(date: DateKey, time: HHMM, tz: string): number {
  const [y, m, d] = date.split('-').map(Number);
  const [h, mi] = time.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, h, mi);
  const first = guess - offsetAt(tz, guess);
  return guess - offsetAt(tz, first);
}
