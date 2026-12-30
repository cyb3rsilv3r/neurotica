import { describe, expect, it } from 'vitest';
import { grow, reconcileHarvests, baskets, cycleStart } from '../src/features/garden/model';
import { initialState } from '../src/core/defaults';
import { addDays } from '../src/core/time';

const START = '2027-03-01';
const habit = (rec: any = { kind: 'daily', every: 1 }) => ({ id: 'h1', name: 'Read', icon: '📖', color: '#000', schedule: { start: START, rec } }) as any;
const cfg = (p: any = {}) => ({ produce: 'strawberry', perBranch: 7, period: 'forever', start: START, pauses: [], ...p }) as any;
/** pattern: 'x' done, '.' missed, one char per day from START */
function comp(pattern: string) { const c: any = {}; [...pattern].forEach((ch, i) => { if (ch === 'x') c[`habit:h1@${addDays(START, i)}`] = { at: 1 }; }); return c; }
const day = (n: number) => addDays(START, n);

describe('habit garden', () => {
  it('7 check-ins finish a branch with produce; more start a new branch', () => {
    const g = grow(habit(), cfg(), comp('xxxxxxxxx'), day(8));
    expect(g.earned).toEqual([day(6)]);
    expect(g.branches.map((b) => [b.healthy, b.produce])).toEqual([[7, true], [2, false]]);
  });
  it('today unchecked is not a miss', () => {
    const g = grow(habit(), cfg(), comp('xxx'), day(3));
    expect(g.branches[0]).toMatchObject({ healthy: 3, brown: 0 });
  });
  it('breaking a streak drops the produce, then each miss browns a leaf, then the branch falls', () => {
    const c = comp('xxxxxxx' + 'x' + '..');           // branch 1 done, branch 2 has 1 leaf, then 2 misses
    const g = grow(habit(), cfg(), c, day(10));
    expect(g.branches[0]).toMatchObject({ produce: false, healthy: 7 }); // 1st miss: produce fell
    expect(g.branches.length).toBe(1);                // 2nd miss browned the only leaf on branch 2, so it fell
    expect(g.earned.length).toBe(1);                  // but the harvest was earned
  });
  it('coming back heals brown leaves before growing new ones', () => {
    const g = grow(habit(), cfg(), comp('xxxx' + '...' + 'xx'), day(9)); // 4 leaves, miss (no produce → brown), brown, brown, then 2 check-ins
    expect(g.branches[0]).toMatchObject({ healthy: 3, brown: 1 });
  });
  it('rest days and paused days change nothing', () => {
    const weekdays = habit({ kind: 'weekly', days: [1, 3, 5] });   // 2027-03-01 is a Monday
    const g = grow(weekdays, cfg(), comp('x.x.x..'), day(7));      // Mon Wed Fri done, rest days skipped
    expect(g.branches[0]).toMatchObject({ healthy: 3, brown: 0 });
    const p = grow(habit(), cfg({ pauses: [{ from: day(3), to: day(5) }] }), comp('xxx...x'), day(7));
    expect(p.branches[0]).toMatchObject({ healthy: 4, brown: 0 });
  });
  it('seasons restart the plant', () => {
    expect(cycleStart(cfg({ period: 'month' }), '2027-04-15')).toBe('2027-04-01');
    expect(cycleStart(cfg({ period: 'forever' }), '2027-04-15')).toBe(START);
  });
  it('harvests are recorded for good, and only a same-day mistake is taken back', () => {
    const s: any = initialState(Date.now(), false);
    s.habits = [habit()]; s.garden = { plants: { h1: cfg() }, harvests: [] };
    s.completions = comp('xxxxxxx');
    const r = reconcileHarvests(s, day(6));
    expect(r.add.map((x) => x.date)).toEqual([day(6)]);
    s.garden.harvests = r.add;
    expect(baskets(s)).toEqual([{ month: '2027-03', items: r.add }]);
    // missing days later: produce falls off the plant, harvest stays
    expect(reconcileHarvests(s, day(12)).removeIds).toEqual([]);
    // un-ticking today's check-in that earned it: taken back
    delete s.completions[`habit:h1@${day(6)}`];
    expect(reconcileHarvests(s, day(6)).removeIds).toEqual([r.add[0].id]);
  });
  it('no empty baskets', () => {
    const s: any = initialState(Date.now(), false); s.garden = { plants: {}, harvests: [] };
    expect(baskets(s)).toEqual([]);
  });
});
