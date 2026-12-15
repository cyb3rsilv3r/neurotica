import { describe, it, expect } from 'vitest';
import { rule, occursOn, occurrences, nextDue, describe as describeRule, parseKey, occurrenceKey } from '../supabase/functions/_shared/schedule.ts';
import { zonedInstant, todayIn, addDays } from '../supabase/functions/_shared/time.ts';

const ID = '11111111-1111-4111-8111-111111111111';

describe('scheduling engine', () => {
  it('every N days, weekdays every N weeks, monthly clamp', () => {
    const d3 = rule({ repeat: 'daily', everyN: 3, startDate: '2026-11-01' });
    expect(occurrences('task', ID, d3, '2026-11-01', '2026-11-10').map((o) => o.date)).toEqual(['2026-11-01', '2026-11-04', '2026-11-07', '2026-11-10']);
    const biweekly = rule({ repeat: 'weekly', everyN: 2, weekdays: [1], startDate: '2026-11-02' }); // Mondays, every other week
    expect(occurrences('task', ID, biweekly, '2026-11-01', '2026-11-30').map((o) => o.date)).toEqual(['2026-11-02', '2026-11-16', '2026-11-30']);
    const m31 = rule({ repeat: 'monthly', monthDay: 31, startDate: '2026-01-01' });
    expect(occursOn(m31, '2026-02-28')).toBe(true);
  });
  it('“N days after last done” (e.g. skin photo every 3 days)', () => {
    const r = rule({ repeat: 'after_completion', everyN: 3, startDate: '2026-11-01' });
    expect(nextDue(r, '2026-11-20', { lastDone: '2026-11-15' })).toEqual({ date: '2026-11-18', overdue: true });
    expect(occursOn(r, '2026-11-18', { lastDone: '2026-11-15' })).toBe(true);
    expect(occursOn(r, '2026-11-17', { lastDone: '2026-11-15' })).toBe(false);
  });
  it('several times a day, skips, extras, rest days, pauses, vacation', () => {
    const r = rule({ repeat: 'daily', startDate: '2026-11-01', times: ['08:00', '20:00'], skipDates: ['2026-11-03'], extraDates: ['2026-10-30'], restWeekdays: [0], pauses: [{ from: '2026-11-10', to: '2026-11-11' }] });
    const occ = occurrences('routine', ID, r, '2026-10-30', '2026-11-12', { vacations: [{ from: '2026-11-06', to: '2026-11-06' }] });
    const days = [...new Set(occ.map((o) => o.date))];
    expect(days).toEqual(['2026-10-30', '2026-11-02', '2026-11-04', '2026-11-05', '2026-11-07', '2026-11-09', '2026-11-12']);
    expect(occ.filter((o) => o.date === '2026-11-02').map((o) => o.time)).toEqual(['08:00', '20:00']);
    expect(describeRule(r)).toBe('Every day at 08:00, 20:00');
  });
  it('keys round-trip', () => {
    const k = occurrenceKey('routine', ID, '2026-11-27', '08:00');
    expect(parseKey(k)).toEqual({ type: 'routine', id: ID, date: '2026-11-27', time: '08:00' });
  });
});

describe('time zones', () => {
  it('converts wall-clock times across DST correctly', () => {
    expect(new Date(zonedInstant('2026-07-01', '08:00', 'America/New_York')).toISOString()).toBe('2026-07-01T12:00:00.000Z');
    expect(new Date(zonedInstant('2026-12-01', '08:00', 'America/New_York')).toISOString()).toBe('2026-12-01T13:00:00.000Z');
    expect(new Date(zonedInstant('2026-11-27', '08:00', 'Africa/Lagos')).toISOString()).toBe('2026-11-27T07:00:00.000Z');
  });
  it('knows “today” per zone', () => {
    const t = Date.parse('2026-11-28T02:00:00Z');
    expect(todayIn('America/New_York', t)).toBe('2026-11-27');
    expect(todayIn('Africa/Lagos', t)).toBe('2026-11-28');
    expect(addDays('2026-03-08', 1)).toBe('2026-03-09');
  });
});
