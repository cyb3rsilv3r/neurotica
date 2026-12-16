// Pure free-time maths for the social calendar (no storage, easy to test).
import type { AppState, DateKey } from '../core/types';
import { addDays, toMin } from '../core/time';
import { timelineFor } from '../planner/model';

export type FreeDay = { d: DateKey; w: [number, number][] };

/** Free windows for one day: busy = fixed things only (appointments, outside events, timed routines). */
export function freeWindows(s: AppState, d: DateKey, fromMin: number, toMinute: number, minLen = 60, nowMin = -1): [number, number][] {
  const start = Math.max(fromMin, nowMin >= 0 ? Math.ceil((nowMin + 15) / 30) * 30 : 0);
  const busy = timelineFor(s, d, d).blocks
    .filter((b) => b.start && b.end && (b.kind === 'external' || b.kind === 'event' || b.kind === 'routine' || (b.locked && b.kind !== 'habit')))
    .map((b) => [toMin(b.start!), toMin(b.end!)] as [number, number]).sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = []; let t = start;
  const add = (a: number, b: number) => { const a2 = Math.ceil(a / 30) * 30, b2 = Math.floor(b / 30) * 30; if (b2 - a2 >= minLen) out.push([a2, b2]); };
  for (const [a, b] of busy) { if (a > t) add(t, Math.min(a, toMinute)); t = Math.max(t, b); if (t >= toMinute) break; }
  if (t < toMinute) add(t, toMinute);
  return out;
}
export function freeDays(s: AppState, today: DateKey, p: { from: string; to: string; days: number }, now = new Date()): FreeDay[] {
  const nowMin = now.getHours() * 60 + now.getMinutes();
  return Array.from({ length: p.days }, (_, i) => addDays(today, i)).map((d, i) => ({ d, w: freeWindows(s, d, toMin(p.from), toMin(p.to), 60, i === 0 ? nowMin : -1) }));
}

