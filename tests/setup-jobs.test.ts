import { describe, it, expect } from 'vitest';
import { initialState } from '../src/core/defaults';
import { setupFirst, setupJobs, setupScore } from '../src/core/setup';

describe('Make Neurotica yours', () => {
  it('new users get setup jobs first; they drop off as data fills in; hidden ones stay hidden', () => {
    const s = initialState(Date.now(), false);
    const before = setupJobs(s).map((j) => j.id);
    expect(before.length).toBeGreaterThan(5);
    expect(setupFirst(s)).toBe(true);
    s.bills.push({ id: 'b', name: 'Rent', amount: 1000, category: 'Housing', schedule: { start: '2026-12-01', rec: { kind: 'monthly', day: 1 } }, remindDaysBefore: 2, autopay: false, payments: [], active: true } as never);
    expect(setupJobs(s).some((j) => j.id === 'bills')).toBe(false);
    s.settings.setupHidden = ['places'];
    expect(setupJobs(s).some((j) => j.id === 'places')).toBe(false);
    const sc = setupScore(s);
    expect(sc.done).toBeGreaterThanOrEqual(1);
  });
  it('follows what is switched on, and counts progress', () => {
    const s = initialState(Date.now(), false);
    s.settings.enabledTrackers.closet = false;
    expect(setupJobs(s).some((j) => j.id === 'clothes5')).toBe(false);
    s.settings.enabledTrackers.closet = true;
    s.closet.push({ id: 'c1', createdAt: 0, category: 'tshirt', color: '#000', laundry: 'clean', wears: 0 } as never);
    const j = setupJobs(s).find((x) => x.id === 'clothes5')!;
    expect(j.progress!(s)).toEqual({ done: 1, of: 5 });
  });
});

import { statusOf, setSetupState, setupShowCount, withLevel, areaStatus, SETUP_JOBS } from '../src/core/setup';
describe('setup states and levels', () => {
  const T = '2026-12-30';
  it('later, satisfied and not-for-me take jobs out; undo brings them back; level changes how many/which', () => {
    const s = initialState(Date.now(), false);
    const j = SETUP_JOBS.find((x) => x.id === 'appts')!;
    setSetupState(s, 'appts', { status: 'later', until: '2027-01-02' });
    expect(statusOf(s, j, T)).toBe('later');
    expect(setupJobs(s, {}, T).some((x) => x.id === 'appts')).toBe(false);
    expect(statusOf(s, j, '2027-01-03')).toBe('not-started');
    setSetupState(s, 'appts', { status: undefined });
    expect(setupJobs(s, {}, T).some((x) => x.id === 'appts')).toBe(true);
    const low = withLevel(s, 1), high = withLevel(s, 5);
    expect(setupShowCount(low)).toBe(3); expect(setupShowCount(high)).toBe(5);
    expect(setupJobs(high, {}, T).length).toBeGreaterThan(setupJobs(low, {}, T).length);
  });
  it('respects circumstances: on the train skips at-home jobs; offline skips internet ones; turning off works', () => {
    const s = initialState(Date.now(), false);
    expect(setupJobs(withLevel(s, 5), { home: false }, T).some((x) => x.home)).toBe(false);
    s.settings.setupAreasOff = ['Money'];
    expect(setupJobs(s, {}, T).some((x) => x.area === 'Money')).toBe(false);
    expect(areaStatus(s, 'Money', T)).toBe('Turned off');
    s.settings.setupOff = true;
    expect(setupJobs(s, {}, T)).toEqual([]);
  });
  it('collections never count as unfinished in the score', () => {
    const s = initialState(Date.now(), false);
    const before = setupScore(s, T).of;
    s.closet.push({ id: 'x', createdAt: 0, category: 'tshirt', color: '#000', laundry: 'clean', wears: 0 } as never);
    expect(setupScore(s, T).of).toBe(before);
  });
});
