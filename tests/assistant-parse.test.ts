import { describe, it, expect } from 'vitest';
import { parseMessage, splitClauses, takeDate, takeTime, matchScore } from '../src/assistant/parse';

const today = '2026-12-03'; // a Thursday
const p = (m: string) => parseMessage(m, { today });

describe('assistant parser (no AI)', () => {
  it('splits several actions in one message, but not lists', () => {
    expect(splitClauses('drank 2 glasses of water and spent $12 on lunch, also call mom tomorrow')).toHaveLength(3);
    expect(splitClauses('buy eggs and milk')).toHaveLength(1);
  });
  it('dates and times', () => {
    expect(takeDate('dentist tomorrow', today).date).toBe('2026-12-04');
    expect(takeDate('essay due friday', today).date).toBe('2026-12-04');
    expect(takeDate('call on monday', today).date).toBe('2026-12-07');
    expect(takeDate('party dec 20', today).date).toBe('2026-12-20');
    expect(takeDate('trip jan 5', today).date).toBe('2027-01-05');
    expect(takeDate('in 3 days', today).date).toBe('2026-12-06');
    expect(takeTime('at 3pm').time).toBe('15:00');
    expect(takeTime('at 3').time).toBe('15:00');
    expect(takeTime('at 9').time).toBe('09:00');
    expect(takeTime('10:30am').time).toBe('10:30');
  });
  it('water', () => {
    expect(p('drank 2 glasses of water')[0]).toMatchObject({ k: 'water', amount: 2, unit: 'glass' });
    expect(p('had 500ml water')[0]).toMatchObject({ k: 'water', amount: 500, unit: 'ml' });
    expect(p('drank a bottle of water')[0]).toMatchObject({ k: 'water', amount: 2 });
  });
  it('money', () => {
    expect(p('spent $12 on lunch')[0]).toMatchObject({ k: 'expense', amount: 12, note: 'Lunch', category: 'Eating out' });
    expect(p('paid 40 bucks for gas')[0]).toMatchObject({ k: 'expense', amount: 40, category: 'Transport' });
    expect(p('$6.50 coffee')[0]).toMatchObject({ k: 'expense', amount: 6.5 });
    expect(p('spent money on uber')[0]).toMatchObject({ k: 'expense', amount: undefined });
    expect(p('got paid $800')[0]).toMatchObject({ k: 'income', amount: 800 });
  });
  it('tasks, reminders and events', () => {
    expect(p('remind me to call the pharmacy tomorrow at 10am')[0]).toMatchObject({ k: 'task', title: 'Call the pharmacy', due: '2026-12-04', time: '10:00', remind: true });
    expect(p('add email landlord')[0]).toMatchObject({ k: 'task', title: 'Email landlord', due: undefined });
    expect(p('need to finish my essay by friday')[0]).toMatchObject({ k: 'task', due: '2026-12-04', homework: true });
    expect(p('dentist appointment tuesday at 2')[0]).toMatchObject({ k: 'event', kind: 'appointment', date: '2026-12-08', time: '14:00' });
    expect(p('call mom')[0]).toMatchObject({ k: 'task', title: 'Call mom' });
  });
  it('completions, meds, plants, shopping, food, journal, media, moves', () => {
    expect(p('finished the essay')[0]).toMatchObject({ k: 'done', query: 'essay' });
    expect(p('laundry done')[0]).toMatchObject({ k: 'done', query: 'laundry' });
    expect(p('took my meds')[0]).toMatchObject({ k: 'meds' });
    expect(p('took my vitamin d')[0]).toMatchObject({ k: 'meds' });
    expect(p('took a nap')[0].k).not.toBe('meds');
    expect(p('watered the monstera')[0]).toMatchObject({ k: 'plant', query: 'monstera' });
    expect(p('buy eggs, milk and bread')[0]).toMatchObject({ k: 'shop', items: ['Eggs', 'Milk', 'Bread'] });
    expect(p("we're out of oat milk")[0]).toMatchObject({ k: 'shop', items: ['Oat milk'] });
    expect(p('ate a bagel for breakfast')[0]).toMatchObject({ k: 'food', what: 'Bagel', meal: 'breakfast' });
    expect(p('journal: today was a lot but I got through it')[0]).toMatchObject({ k: 'journal' });
    expect(p('watched dune')[0]).toMatchObject({ k: 'watched', title: 'Dune' });
    expect(p('move laundry to saturday')[0]).toMatchObject({ k: 'move', query: 'laundry', to: '2026-12-05' });
  });
  it('anything it cannot place goes to the inbox', () => {
    expect(p('the car thing before mom visits')[0].k).toBe('inbox');
  });
  it('fuzzy matching', () => {
    expect(matchScore('essay', 'Finish history essay')).toBeGreaterThan(0.5);
    expect(matchScore('laundry', 'Do laundry')).toBe(1);
    expect(matchScore('dishes', 'Do laundry')).toBe(0);
  });
});
