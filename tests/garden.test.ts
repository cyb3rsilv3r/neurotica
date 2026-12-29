import { describe, expect, it } from 'vitest';
import { growth } from '../src/features/garden';
import { initialState } from '../src/core/defaults';

describe('fruit garden', () => {
  it('grows with check-ins, fruits every 2, and picked fruit leaves the plant', () => {
    const s = initialState(Date.now(), false);
    const h = { id: 'hb1', name: 'Read', icon: '📖', color: '#000', schedule: { start: '2026-01-01', rec: { kind: 'daily' } } } as never;
    s.habits = [h];
    expect(growth(s, h).stage).toBe(0);
    let n = 0;
    const tick = (k: number) => { for (let i = 0; i < k; i++) s.completions[`habit:hb1@d${++n}`] = { at: 1 } as never; };
    tick(1); expect(growth(s, h).stage).toBe(1);
    tick(13); expect(growth(s, h)).toMatchObject({ stage: 5, ripe: 1 });
    tick(4); expect(growth(s, h).ripe).toBe(3);
    s.garden = { fruit: {}, picked: { hb1: 3 } };
    expect(growth(s, h)).toMatchObject({ ripe: 0, picked: 3 });
  });
});
