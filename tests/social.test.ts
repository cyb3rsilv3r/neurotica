import { describe, expect, it } from 'vitest';
import { freeWindows } from '../src/features/freeTime';
import { initialState } from '../src/core/defaults';

describe('free windows', () => {
  it('blocks appointments, rounds to 30 minutes, drops short gaps', () => {
    const s = initialState(Date.now(), false);
    s.routines = [];
    s.events.push({ id: 'e1', title: 'Dentist', kind: 'appointment', schedule: { start: '2027-01-05', time: '12:10', endTime: '13:00', rec: { kind: 'none' } } } as never);
    s.events.push({ id: 'e2', title: 'Class', kind: 'class', schedule: { start: '2027-01-05', time: '13:40', endTime: '15:00', rec: { kind: 'none' } } } as never);
    const w = freeWindows(s, '2027-01-05', 10 * 60, 21 * 60);
    expect(w).toEqual([[600, 720], [900, 1260]]); // 13:00–13:40 is too short; 12:10 rounds down to 12:00
  });
});
