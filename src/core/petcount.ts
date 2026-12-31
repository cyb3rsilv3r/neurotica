// Counting pet care for today: ticked-off scheduled jobs plus logged extras.
import type { AppState, PetCareKind } from './types';
import { hhmm } from './time';

/** How many times today a pet got this kind of care (ticked jobs + logged extras), and when last. */
export function petCountToday(s: AppState, petId: string, kind: PetCareKind, day: string): { count: number; last?: string } {
  const ids = new Set((s.petCare ?? []).filter((c) => c.petId === petId && c.kind === kind).map((c) => c.id));
  const stamps: string[] = [];
  for (const [k, v] of Object.entries(s.completions)) { const m = k.match(/^petcare:(.+)@(\d{4}-\d{2}-\d{2})$/); if (m && ids.has(m[1]) && m[2] === day) stamps.push(hhmm((v as { at?: number }).at ?? 0)); }
  for (const l of s.pets.find((p) => p.id === petId)?.log ?? []) if (l.kind === kind && l.date === day) stamps.push(l.time ?? '');
  const sorted = stamps.filter(Boolean).sort();
  return { count: stamps.length, last: sorted[sorted.length - 1] };
}
