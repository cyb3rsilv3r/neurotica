import { describe, it, expect } from 'vitest';
import { burnedMinutes, surfaceColor } from '../src/planner/candle/Candle';
import { IVORY } from '../src/planner/candle/parts';

describe('candle clock', () => {
  it('burns by the clock: past days burned out, future days untouched', () => {
    expect(burnedMinutes('past', 300)).toBe(1440);
    expect(burnedMinutes('future', 300)).toBe(0);
    expect(burnedMinutes('today', 600)).toBe(600);
    expect(burnedMinutes('today', -5)).toBe(0);
  });
  it('the top surface is the colour of the wax burning now, ivory only in free time', () => {
    const blocks = [{ key: 'a', start: 540, end: 600, color: '#c33', lane: 0, lanes: 1 }];
    expect(surfaceColor(blocks, 560)).toBe('#c33');
    expect(surfaceColor(blocks, 600)).toBe(IVORY);
    expect(surfaceColor(blocks, 500)).toBe(IVORY);
  });
});

describe('wax colours', () => {
  it('gives every block its own colour, neighbours never matching', async () => {
    const { waxColors } = await import('../src/planner/Timeline');
    const items = ['09:00', '10:00', '11:00', '12:00'].map((start, i) => ({ key: `k${i}`, id: `i${i}`, start, color: '#888' })) as never[];
    const c = waxColors(items);
    expect(new Set(Object.values(c)).size).toBe(4);
  });
});
