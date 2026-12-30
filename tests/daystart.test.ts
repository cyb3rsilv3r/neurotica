// Start of day: no alarms or strikes for the morning routine until you commit.
import { describe, it, expect } from 'vitest';
import { initialState } from '../src/core/defaults';
import { reconcile, ringing, answerAlarm, type Fx } from '../src/core/engine';
import * as A from '../src/core/actions';
import { dayState } from '../src/core/dayStart';
import { upcomingNotes } from '../src/core/upcoming';
import { dateKey, MIN } from '../src/core/time';

const T0 = new Date(2026, 10, 23, 7, 0).getTime();
const today = dateKey(T0);
const H = 3_600_000;
function setup() {
  const s = initialState(T0 - 86_400_000, true);
  s.settings.checkInAlarms = true; s.settings.morningTime = '08:00'; s.settings.strictMode = true; s.settings.strikeThreshold = 2;
  const r = s.routines.find((x) => x.category === 'morning')!;
  r.alarm = { enabled: true, retryMin: 5 }; r.schedule.time = '08:15';
  return { s, key: `routine:${r.id}@${today}` };
}
const fx: Fx = [];

describe('start of day', () => {
  it('holds the morning routine alarm until you commit, even way past its time', () => {
    const { s, key } = setup();
    reconcile(s, T0 + 7 * H, fx); // 2pm, never committed
    expect(Object.keys(s.alarms)).not.toContain(key);
    expect(dayState(s, today, T0 + 7 * H)).toBe('asleep');
  });

  it('opening the check-in silences the check-in alarm; briefing and planning add no strikes', () => {
    const { s, key } = setup();
    s.settings.latestStartHours = 0; // no latest-start cap for this one
    const t1 = T0 + 1.5 * H;
    reconcile(s, t1, fx);
    expect(ringing(s, t1).some((k) => k.startsWith('checkin:morning'))).toBe(true);
    A.patchMorning(s, t1, fx, today, { awakeAt: t1 });
    reconcile(s, t1 + MIN, fx);
    expect(Object.keys(s.alarms).some((k) => k.startsWith('checkin:morning'))).toBe(false);
    A.patchMorning(s, t1, fx, today, { briefedAt: t1, plannedAt: t1 + 20 * MIN, completedAt: t1 + 20 * MIN });
    reconcile(s, t1 + 3 * H, fx);
    expect(s.alarms[key]).toBeUndefined();
    expect(s.locks.length).toBe(0);
    expect(dayState(s, today, t1 + 3 * H)).toBe('planned');
  });

  it('after committing, it rings at the chosen time and strict mode applies as usual', () => {
    const { s, key } = setup();
    const t1 = T0 + 6 * H; // woke at 1pm
    A.patchMorning(s, t1, fx, today, { awakeAt: t1, plannedAt: t1, committedAt: t1, routineAt: t1 + 15 * MIN });
    reconcile(s, t1 + 5 * MIN, fx);
    expect(s.alarms[key]).toBeUndefined();
    expect(dayState(s, today, t1 + 5 * MIN)).toBe('committed');
    reconcile(s, t1 + 16 * MIN, fx);
    expect(ringing(s, t1 + 16 * MIN)).toContain(key);
    expect(s.inbox.some((i) => i.title.startsWith('Time to get moving'))).toBe(true);
    answerAlarm(s, fx, t1 + 16 * MIN, key, false);
    answerAlarm(s, fx, t1 + 22 * MIN, key, false);
    expect(s.locks.some((l) => l.key === key)).toBe(true);
  });

  it('switching the hold off brings back the old behaviour', () => {
    const { s, key } = setup();
    s.settings.holdMorningRoutine = false;
    reconcile(s, T0 + 1.5 * H, fx);
    expect(s.alarms[key]).toBeTruthy();
  });

  it('the phone plan follows the same rules', () => {
    const { s, key } = setup();
    expect(upcomingNotes(s, T0).some((n) => n.key.startsWith(key))).toBe(false);
    A.patchMorning(s, T0, fx, today, { awakeAt: T0, committedAt: T0, routineAt: T0 + H });
    const notes = upcomingNotes(s, T0);
    expect(notes.find((n) => n.key.startsWith(key))?.at).toBe(T0 + H);
    expect(notes.some((n) => n.key === `checkin:morning@${today}`)).toBe(false);
  });

  it('latest start: up for N hours without committing, the routine starts anyway', () => {
    const { s, key } = setup(); // strict mode → default 3h
    const t1 = T0 + 2 * H;
    A.patchMorning(s, t1, fx, today, { awakeAt: t1 });
    reconcile(s, t1 + 2.9 * H, fx);
    expect(s.morning[today].committedAt).toBeUndefined();
    reconcile(s, t1 + 3 * H + MIN, fx);
    expect(s.morning[today].autoStarted).toBe(true);
    reconcile(s, t1 + 3 * H + 2 * MIN, fx);
    expect(ringing(s, t1 + 3 * H + 2 * MIN)).toContain(key);
    s.settings.latestStartHours = 0;
    const { s: s2 } = setup(); s2.settings.latestStartHours = 0;
    A.patchMorning(s2, t1, fx, today, { awakeAt: t1 });
    reconcile(s2, t1 + 8 * H, fx);
    expect(s2.morning[today].committedAt).toBeUndefined();
  });

  it('still with me? one soft nudge per quiet stretch, and the phone gets it too', () => {
    const { s } = setup();
    const t1 = T0 + H;
    A.patchMorning(s, t1, fx, today, { awakeAt: t1 });
    expect(upcomingNotes(s, t1).some((n) => n.key === `daystart:still@${today}` && n.at === t1 + 45 * MIN)).toBe(true);
    reconcile(s, t1 + 46 * MIN, fx);
    reconcile(s, t1 + 50 * MIN, fx);
    expect(s.inbox.filter((i) => i.title.startsWith('Still with me')).length).toBe(1);
    expect(s.locks.length).toBe(0);
  });
});
