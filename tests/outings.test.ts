// Outing kinds behave differently; habits can hold a real time slot.
import { describe, it, expect } from 'vitest';
import { initialState } from '../src/core/defaults';
import { at } from '../src/core/time';
import { timelineFor } from '../src/planner/model';
import { parseMessage } from '../src/assistant/parse';

describe('outing kinds', () => {
  it('errands are short and flexible; parties get a gift to bring; appointments arrive early', async () => {
    (globalThis as any).window ??= globalThis;
    const { kindDefaults } = await import('../src/features/planning');
    const base = { id: 'e', title: 'Get milk', kind: 'appointment' as const, schedule: { start: '2027-01-02', time: '15:00' as never, endTime: '16:00' as never, rec: { kind: 'none' as const } }, blocksTime: true };
    const errand = kindDefaults(base, 'errand');
    expect(errand.blocksTime).toBe(false);
    expect(errand.schedule?.endTime).toBe('15:20');
    expect(errand.arriveEarlyMin).toBe(0);
    const party = kindDefaults({ ...base, title: 'Ada’s birthday party' }, 'social');
    expect(party.bring).toContain('🎁 Gift');
    expect(party.arriveEarlyMin).toBe(0);
    expect(kindDefaults(base, 'appointment').arriveEarlyMin).toBe(10);
  });
  it('tells kinds apart from how you say it', () => {
    const k = (t: string) => (parseMessage(t, { today: '2027-01-02' } as any) as any[]).find((x) => x.k === 'event')?.kind;
    expect(k('dentist tomorrow at 3pm')).toBe('appointment');
    expect(k('party at Ada saturday at 2pm')).toBe('social');
  });
});

describe('habit time slots', () => {
  it('a habit with a from–to time fills that slot on the timeline', () => {
    const D = '2027-01-04';
    const s = initialState(at(D, '07:00'), false);
    s.habits.push({ id: 'hb1', name: 'Dinner', icon: '🍝', color: '#c96f7b', schedule: { start: D, time: '18:30', endTime: '19:15', rec: { kind: 'weekly', days: [0, 1, 2, 3, 4, 5, 6] } } } as never);
    const b = timelineFor(s, D, D).blocks.find((x) => x.id === 'hb1')!;
    expect(b.start).toBe('18:30');
    expect(b.end).toBe('19:15');
  });
});

describe('telling Neura about outings', () => {
  const k = (t: string) => (parseMessage(t, { today: '2027-01-02' } as any) as any[])[0];
  it('plans with people, errands and appointments become the right kind', () => {
    expect(k('hang out with Sam saturday at 2pm')).toMatchObject({ k: 'event', kind: 'social', title: 'Hang out with Sam' });
    expect(k('see Ada friday at 7pm')).toMatchObject({ k: 'event', kind: 'social' });
    expect(k('grab coffee with Jo at 10am')).toMatchObject({ k: 'event', kind: 'social', title: 'Grab coffee with Jo' });
    expect(k('run to the pharmacy tomorrow at 3pm')).toMatchObject({ k: 'event', kind: 'errand' });
    expect(k('pick up milk at 3pm')).toMatchObject({ k: 'event', kind: 'errand', title: 'Pick up milk' });
    expect(k('dentist tomorrow at 3pm')).toMatchObject({ k: 'event', kind: 'appointment' });
  });
  it('leaves to-dos and shopping alone', () => {
    expect(k('call mom at 3pm').k).toBe('task');
    expect(k('buy milk').k).toBe('shop');
  });
});
