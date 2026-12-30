import { describe, expect, it } from 'vitest';
import { matchOption } from '../src/assistant/engine';

const o = (label: string, value = label) => ({ label, value });
describe('typed answers match the chips', () => {
  const times = ['06:00', '07:00', '08:00', '09:00'].map((v) => o(`${Number(v.slice(0, 2))}am`, v));
  it('times', () => {
    expect(matchOption(times, '8')?.value).toBe('08:00');
    expect(matchOption(times, '8am')?.value).toBe('08:00');
    expect(matchOption(times, '8:30')?.value).toBe('08:30');
    expect(matchOption(times, '7 am')?.value).toBe('07:00');
  });
  it('yes / no and numbers', () => {
    const yn = [o('Yes, set it up!', 'yes'), o('Change something', 'restart'), o('Finish later', 'later')];
    expect(matchOption(yn, 'yeah')?.value).toBe('yes');
    expect(matchOption(yn, 'ok')?.value).toBe('yes');
    expect(matchOption(yn, 'change')?.value).toBe('restart');
    const lv = [o('1. Independent', '1'), o('2. Light touch', '2'), o('3. Involved', '3')];
    expect(matchOption(lv, '3')?.value).toBe('3');
    expect(matchOption(lv, 'involved')?.value).toBe('3');
  });
  it('words', () => {
    const w = [o('Work', 'work'), o('School', 'school'), o('Both', 'both'), o('Neither right now', 'none')];
    expect(matchOption(w, 'school')?.value).toBe('school');
    expect(matchOption(w, 'neither')?.value).toBe('none');
    expect(matchOption(w, 'banana')).toBeUndefined();
  });
});
