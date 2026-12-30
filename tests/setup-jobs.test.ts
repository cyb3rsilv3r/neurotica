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
