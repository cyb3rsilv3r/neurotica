import { describe, expect, it } from 'vitest';
import { initialState } from '../src/core/defaults';
import { upcomingNotes, noteId, FOLLOW_UPS } from '../src/core/upcoming';
import { at, dateKey, addDays } from '../src/core/time';

const T0 = new Date(2026, 10, 23, 7, 0).getTime();
const today = dateKey(T0);

describe('phone alarm plan', () => {
  it('lists sample alarms ahead of now with follow-ups, and none in the past', () => {
    const s = initialState(T0 - 86_400_000, true);
    const notes = upcomingNotes(s, T0);
    expect(notes.length).toBeGreaterThan(0);
    expect(notes.every((n) => n.at > T0)).toBe(true);
    const med = notes.filter((n) => n.key.startsWith('med:') && n.key.includes(today));
    expect(med.length % (FOLLOW_UPS + 1)).toBe(0);
    expect(notes.some((n) => n.key.includes(addDays(today, 1)))).toBe(true);
  });
  it('drops a ring once the item is done, and check-ins once completed', () => {
    const s = initialState(T0 - 86_400_000, true);
    const first = upcomingNotes(s, T0).find((n) => n.alarm && n.key.includes('@' + today) && !n.key.startsWith('checkin'))!;
    const entryKey = first.key.split('~')[0];
    s.completions[entryKey] = { at: T0 } as never;
    expect(upcomingNotes(s, T0).some((n) => n.key.startsWith(entryKey + '~'))).toBe(false);
    s.night[today] = { completedAt: T0 } as never;
    expect(upcomingNotes(s, T0).some((n) => n.key === `checkin:night@${today}`)).toBe(false);
  });
  it('respects quiet hours and gives stable numeric ids', () => {
    const s = initialState(T0 - 86_400_000, true);
    s.settings.quietEnabled = true; s.settings.quietStart = '00:00'; s.settings.quietEnd = '23:59';
    expect(upcomingNotes(s, T0).filter((n) => n.at < at(today, '23:59')).length).toBe(0);
    expect(noteId('a')).toBe(noteId('a'));
    expect(noteId('a')).not.toBe(noteId('b'));
    expect(noteId('x'.repeat(200))).toBeLessThan(2_147_483_647);
  });
});
