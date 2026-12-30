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

export const STILL_THERE_MIN = 45;
export const latestHours = (s: AppState) => s.settings.latestStartHours ?? (s.settings.strictMode ? 3 : 0);

/** The latest the morning routine can start today (null = no cap). */
export function latestStartAt(s: AppState, date: DateKey): number | null {
  const p = s.morning[date]; const h = latestHours(s);
  if (!holdOn(s) || !p?.awakeAt || h <= 0) return null;
  return p.awakeAt + h * 3_600_000;
}

/** Last time anything happened in the start-of-day flow (for “still with me?”). */
export function lastDayStartActivity(p: MorningPlan) {
  return Math.max(p.awakeAt ?? 0, p.briefedAt ?? 0, p.plannedAt ?? 0, p.nudgeAt ?? 0);
}
