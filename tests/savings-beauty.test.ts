import { describe, it, expect } from 'vitest';
import { savingsSummary, savingsProblem, recordSavings, deleteSavings, deleteGoal, isSavingsMove } from '../src/core/savings';
import { initialState } from '../src/core/defaults';
import { timelineFor } from '../src/planner/model';
import { spentIn as spent } from '../src/core/derive';
const spentIn = (s: any) => spent(s, '2000-01-01', '2100-01-01');

const base = () => { const s = initialState(Date.now(), false); s.transactions = []; return s; };
const tx = (o: object) => ({ id: Math.random().toString(36).slice(2), date: '2026-12-15', createdAt: Date.now(), amount: 0, ...o }) as any;

describe('savings', () => {
  it('pots, transfers and goals never double count', () => {
    const s = base();
    recordSavings(s, tx({ kind: 'deposit', amount: 100, pot: 'digital' }), true);
    recordSavings(s, tx({ kind: 'deposit', amount: 40, pot: 'cash' }), false);
    s.savingsGoals.push({ id: 'g1', name: 'Trip', icon: '✈️', color: '#000', target: 500, createdAt: 1 });
    s.savingsTx.push(tx({ kind: 'allocate', amount: 60, goalId: 'g1' }));
    recordSavings(s, tx({ kind: 'transfer', amount: 30, pot: 'digital', to: 'cash' }), false);
    const sum = savingsSummary(s);
    expect(sum).toMatchObject({ cash: 70, digital: 70, total: 140, unassigned: 80 });
    expect(sum.goals.get('g1')).toBe(60);
  });
  it('money from spending lowers the balance but is not spending', () => {
    const s = base();
    recordSavings(s, tx({ kind: 'deposit', amount: 25, pot: 'digital' }), true);
    expect(s.transactions).toHaveLength(1);
    expect(isSavingsMove(s.transactions[0])).toBe(true);
    expect(spentIn(s)).toBe(0);
  });
  it('blocks taking out more than you have, or money set aside for goals', () => {
    const s = base();
    recordSavings(s, tx({ kind: 'deposit', amount: 50, pot: 'cash' }), false);
    s.savingsGoals.push({ id: 'g', name: 'G', icon: '🎯', color: '#000', target: 100, createdAt: 1 });
    s.savingsTx.push(tx({ kind: 'allocate', amount: 40, goalId: 'g' }));
    expect(savingsProblem(s, tx({ kind: 'withdraw', amount: 60, pot: 'cash' }))).toMatch(/only have/);
    expect(savingsProblem(s, tx({ kind: 'withdraw', amount: 20, pot: 'cash' }))).toMatch(/set aside/);
    expect(savingsProblem(s, tx({ kind: 'withdraw', amount: 20, pot: 'cash', goalId: 'g' }))).toBeNull();
    expect(savingsProblem(s, tx({ kind: 'allocate', amount: 20, goalId: 'g' }))).toMatch(/Only/);
  });
  it('deleting an entry removes its budget twin; deleting a goal keeps the money', () => {
    const s = base();
    const d = tx({ kind: 'deposit', amount: 10, pot: 'cash', goalId: 'g' });
    s.savingsGoals.push({ id: 'g', name: 'G', icon: '🎯', color: '#000', target: 100, createdAt: 1 });
    recordSavings(s, d, true);
    deleteGoal(s, 'g');
    expect(savingsSummary(s)).toMatchObject({ total: 10, unassigned: 10 });
    deleteSavings(s, d.id);
    expect(s.transactions).toHaveLength(0);
    expect(savingsSummary(s).total).toBe(0);
  });
});

describe('hygiene on the timeline', () => {
  it('a timed hygiene habit is a block, and completing it is the same key everywhere', () => {
    const s = base();
    s.habits = [{ id: 'h1', name: 'Floss', icon: '🦷', color: '#6fb3c9', area: 'hygiene', schedule: { start: '2026-12-01', time: '22:05', rec: { kind: 'weekly', days: [0, 1, 2, 3, 4, 5, 6] } } }];
    const b = timelineFor(s, '2026-12-15', '2026-12-15').blocks.find((x) => x.id === 'h1')!;
    expect(b.key).toBe('habit:h1@2026-12-15');
    s.completions['habit:h1@2026-12-15'] = { at: 1 } as any;
    expect(timelineFor(s, '2026-12-15', '2026-12-15').blocks.find((x) => x.id === 'h1')!.done).toBe(true);
  });
});
