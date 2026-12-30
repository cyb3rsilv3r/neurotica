// Start of day: awake → briefed → planned → committed → active.
// Only "committed" switches on morning-routine accountability. Waking late,
// lying in bed reading the briefing, planning, or choosing a later start
// time never earns a strike. Pure helpers used by the alarm engine, the
// phone-alarm planner and the assistant.
import type { AppState, DateKey, MorningPlan } from './types';
import type { Entry } from './agenda';

export type DayState = 'asleep' | 'awake' | 'briefed' | 'planned' | 'committed' | 'active' | 'done';

export const holdOn = (s: AppState) => s.settings.holdMorningRoutine !== false && s.settings.enabledTrackers.morning !== false;

export function isMorningRoutine(s: AppState, e: Pick<Entry, 'src' | 'id'>) {
  return e.src === 'routine' && s.routines.some((r) => r.id === e.id && r.category === 'morning');
}

export function morningRoutineDone(s: AppState, date: DateKey) {
  return s.routines.some((r) => r.category === 'morning' && s.completions[`routine:${r.id}@${date}`]);
}

export function dayState(s: AppState, date: DateKey, now: number): DayState {
  const p: MorningPlan | undefined = s.morning[date];
  if (morningRoutineDone(s, date)) return 'done';
  if (p?.committedAt && p.routineAt != null) return now >= p.routineAt ? 'active' : 'committed';
  if (p?.plannedAt || p?.planSkipped || p?.completedAt) return 'planned';
  if (p?.briefedAt) return 'briefed';
  if (p?.awakeAt) return 'awake';
  return 'asleep';
}

/**
 * When a morning-routine alarm may ring today.
 * null = hold it (not committed yet, so no alarm and no strikes).
 * undefined = not held: use the routine's own alarm time as before.
 */
export function morningRingAt(s: AppState, e: Pick<Entry, 'src' | 'id'>, date: DateKey): number | null | undefined {
  if (!holdOn(s) || !isMorningRoutine(s, e)) return undefined;
  const p = s.morning[date];
  return p?.committedAt && p.routineAt != null ? p.routineAt : null;
}

/** The night check-in shouldn't jump in while someone's day has only just started. */
export function morningInProgress(s: AppState, date: DateKey, now: number) {
  const p = s.morning[date];
  if (!p?.awakeAt || morningRoutineDone(s, date)) return false;
  return now - p.awakeAt < 4 * 3_600_000;
}
