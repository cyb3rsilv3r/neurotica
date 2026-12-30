import { describe, it, expect } from 'vitest';
import { isHowQuestion, searchManual, MANUAL } from '../src/assistant/manual';

describe('manual', () => {
  it('answers how-to questions with the right topic', () => {
    expect(searchManual('how do I move a task?')[0].id).toBe('move-task');
    expect(searchManual('where are my savings?')[0].id).toBe('savings');
    expect(searchManual('how do I turn on skincare, it says switched off')[0].id).toBe('modules');
    expect(searchManual('how do i get back home')[0].id).toBe('home');
    expect(searchManual('how does the candle work')[0].id).toBe('timeline');
  });
  it('does not mistake logging for a question', () => {
    for (const t of ['drank 2 glasses of water', 'fed Luna', 'dentist tuesday at 2', 'what’s left?']) expect(isHowQuestion(t)).toBe(false);
    for (const t of ['how do I add a bill?', 'where is my wishlist?', 'can i sync my phone and laptop?']) expect(isHowQuestion(t)).toBe(true);
  });
  it('every topic with a tip names a tracker, and ids are unique', () => {
    expect(new Set(MANUAL.map((t) => t.id)).size).toBe(MANUAL.length);
    for (const t of MANUAL) if (t.tip) expect(t.tipFor).toBeTruthy();
  });
});
