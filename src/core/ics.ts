// A small iCalendar reader: enough for Google, iCloud and Outlook feeds.
// Handles all-day and timed events, UTC ("Z") times, the common repeat rules
// (daily, weekly with days, monthly by date, yearly), INTERVAL, COUNT, UNTIL
// and EXDATE. Times with a TZID are read as local clock time.
import type { DateKey, HHMM } from './types';

export interface IcsEvent {
  uid: string; title: string; location?: string;
  allDay: boolean; start: Date; end: Date;
  rule?: { freq: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY'; interval: number; byDay?: number[]; until?: Date; count?: number };
  exdates: string[];
  /** RECURRENCE-ID: this event replaces one occurrence of a repeating event. */
  recurrenceOf?: string;
  cancelled?: boolean;
}

const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const pad = (n: number) => String(n).padStart(2, '0');
export const keyOf = (d: Date): DateKey => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const hhmmOf = (d: Date): HHMM => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

function parseDate(v: string, params: string): { d: Date; allDay: boolean } {
  const m = v.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
  if (!m) return { d: new Date(NaN), allDay: false };
  const [, y, mo, da, h, mi, s, z] = m;
  if (!h || /VALUE=DATE(?!-TIME)/.test(params)) return { d: new Date(+y, +mo - 1, +da), allDay: true };
  if (z) return { d: new Date(Date.UTC(+y, +mo - 1, +da, +h, +mi, +(s ?? 0))), allDay: false };
  return { d: new Date(+y, +mo - 1, +da, +h, +mi, +(s ?? 0)), allDay: false };
}
const unescape = (s: string) => s.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');

export function parseIcs(text: string): IcsEvent[] {
  const lines = text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
  const out: IcsEvent[] = [];
  let cur: Partial<IcsEvent> & { exdates: string[] } | null = null;
  let depth = 0;
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') { cur = { exdates: [] }; depth = 0; continue; }
    if (!cur) continue;
    if (line.startsWith('BEGIN:')) { depth++; continue; }      // VALARM etc.
    if (line.startsWith('END:') && line !== 'END:VEVENT') { depth--; continue; }
    if (line === 'END:VEVENT') {
      if (cur.start && !isNaN(+cur.start)) {
        const end = cur.end && !isNaN(+cur.end) ? cur.end : new Date(+cur.start + (cur.allDay ? 86400000 : 3600000));
        out.push({ uid: cur.uid ?? `${+cur.start}-${cur.title}`, title: cur.title || '(busy)', location: cur.location, allDay: !!cur.allDay, start: cur.start, end, rule: cur.rule, exdates: cur.exdates, recurrenceOf: cur.recurrenceOf, cancelled: cur.cancelled });
      }
      cur = null; continue;
    }
    if (depth > 0) continue;
    const i = line.indexOf(':'); if (i < 0) continue;
    const head = line.slice(0, i), value = line.slice(i + 1);
    const [name, ...rest] = head.split(';'); const params = rest.join(';').toUpperCase();
    switch (name.toUpperCase()) {
      case 'UID': cur.uid = value; break;
      case 'SUMMARY': cur.title = unescape(value); break;
      case 'LOCATION': cur.location = unescape(value); break;
      case 'STATUS': cur.cancelled = value.toUpperCase() === 'CANCELLED'; break;
      case 'DTSTART': { const p = parseDate(value, params); cur.start = p.d; cur.allDay = p.allDay; break; }
      case 'DTEND': cur.end = parseDate(value, params).d; break;
      case 'DURATION': { const m = value.match(/P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?/); if (m && cur.start) cur.end = new Date(+cur.start + ((+(m[1] ?? 0) * 7 + +(m[2] ?? 0)) * 1440 + +(m[3] ?? 0) * 60 + +(m[4] ?? 0)) * 60000); break; }
      case 'EXDATE': for (const v of value.split(',')) { const d = parseDate(v, params).d; if (!isNaN(+d)) cur.exdates.push(keyOf(d)); } break;
      case 'RECURRENCE-ID': { const d = parseDate(value, params).d; if (!isNaN(+d)) cur.recurrenceOf = keyOf(d); break; }
      case 'RRULE': {
        const kv = Object.fromEntries(value.split(';').map((p) => p.split('=') as [string, string]));
        if (!['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(kv.FREQ)) break;
        cur.rule = { freq: kv.FREQ as 'DAILY', interval: Math.max(1, +(kv.INTERVAL ?? 1)), count: kv.COUNT ? +kv.COUNT : undefined,
          until: kv.UNTIL ? parseDate(kv.UNTIL, '').d : undefined,
          byDay: kv.BYDAY ? kv.BYDAY.split(',').map((d) => DAYS.indexOf(d.slice(-2))).filter((d) => d >= 0) : undefined };
        break;
      }
    }
  }
  return out;
}

const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const daysBetween = (a: Date, b: Date) => Math.round((+dayStart(b) - +dayStart(a)) / 86400000);

/** Does a repeating event fall on this day? (Checks COUNT by walking occurrences, capped.) */
function occursOn(e: IcsEvent, day: Date): boolean {
  const r = e.rule!; const s = dayStart(e.start); const d = dayStart(day);
  if (d < s || (r.until && d > r.until)) return false;
  if (e.exdates.includes(keyOf(d))) return false;
  const hit = (x: Date) => {
    const n = daysBetween(s, x);
    if (r.freq === 'DAILY') return n % r.interval === 0;
    if (r.freq === 'WEEKLY') { const wk = Math.floor((n + s.getDay()) / 7); return wk % r.interval === 0 && (r.byDay?.length ? r.byDay : [s.getDay()]).includes(x.getDay()); }
    if (r.freq === 'MONTHLY') { const months = (x.getFullYear() - s.getFullYear()) * 12 + x.getMonth() - s.getMonth(); return months % r.interval === 0 && x.getDate() === s.getDate(); }
    return (x.getFullYear() - s.getFullYear()) % r.interval === 0 && x.getMonth() === s.getMonth() && x.getDate() === s.getDate();
  };
  if (!hit(d)) return false;
  if (r.count) { let k = 0; for (let x = new Date(s); x <= d && k <= r.count; x.setDate(x.getDate() + 1)) if (hit(x) && !e.exdates.includes(keyOf(x))) k++; return k <= r.count; }
  return true;
}

export interface DayEvent { uid: string; title: string; location?: string; allDay: boolean; start?: HHMM; end?: HHMM }

/** Events on one day, with moved/cancelled single occurrences applied. */
export function eventsOn(events: IcsEvent[], date: DateKey): DayEvent[] {
  const [y, m, d] = date.split('-').map(Number); const day = new Date(y, m - 1, d);
  const overrides = new Map(events.filter((e) => e.recurrenceOf).map((e) => [`${e.uid}@${e.recurrenceOf}`, e]));
  const out: DayEvent[] = [];
  const push = (e: IcsEvent, start: Date, end: Date) => {
    if (e.cancelled) return;
    if (e.allDay) { out.push({ uid: e.uid, title: e.title, location: e.location, allDay: true }); return; }
    const s = keyOf(start) < date ? '00:00' : hhmmOf(start);
    const en = keyOf(end) > date ? '23:59' : hhmmOf(end);
    out.push({ uid: e.uid, title: e.title, location: e.location, allDay: false, start: s, end: en });
  };
  for (const e of events) {
    if (e.recurrenceOf) { if (keyOf(e.start) === date || (keyOf(e.start) < date && keyOf(e.end) > date)) push(e, e.start, e.end); continue; }
    const len = +e.end - +e.start;
    if (!e.rule) {
      const lastDay = e.allDay ? keyOf(new Date(+e.end - 1)) : keyOf(e.end);
      if (keyOf(e.start) <= date && date <= lastDay && !(e.allDay === false && hhmmOf(e.end) === '00:00' && keyOf(e.end) === date && keyOf(e.start) !== date)) push(e, e.start, e.end);
      continue;
    }
    if (overrides.has(`${e.uid}@${date}`)) continue;
    if (occursOn(e, day)) { const st = new Date(day); st.setHours(e.start.getHours(), e.start.getMinutes()); push(e, st, new Date(+st + len)); }
  }
  return out.sort((a, b) => (a.start ?? '').localeCompare(b.start ?? ''));
}
