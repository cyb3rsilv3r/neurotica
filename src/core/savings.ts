// Savings maths. Money lives in two pots (cash, digital). Goals are labels
// on part of that money, so allocating to a goal or moving between pots
// never changes the total. Only deposits and withdrawals do.
import type { AppState, SavingsPot, SavingsTx, Transaction } from './types';
import { uid } from './ids';

export interface SavingsSummary { cash: number; digital: number; total: number; goals: Map<string, number>; unassigned: number }

const r2 = (n: number) => Math.round(n * 100) / 100;

export function savingsSummary(s: Pick<AppState, 'savingsTx' | 'savingsGoals'>): SavingsSummary {
  const pots: Record<SavingsPot, number> = { cash: 0, digital: 0 };
  const goals = new Map<string, number>();
  const addGoal = (id: string | undefined, n: number) => { if (id) goals.set(id, (goals.get(id) ?? 0) + n); };
  for (const t of s.savingsTx ?? []) {
    if (t.kind === 'deposit' && t.pot) { pots[t.pot] += t.amount; addGoal(t.goalId, t.amount); }
    else if (t.kind === 'withdraw' && t.pot) { pots[t.pot] -= t.amount; addGoal(t.goalId, -t.amount); }
    else if (t.kind === 'transfer' && t.pot && t.to) { pots[t.pot] -= t.amount; pots[t.to] += t.amount; }
    else if (t.kind === 'allocate') addGoal(t.goalId, t.amount);
  }
  for (const [k, v] of goals) goals.set(k, r2(v));
  const total = r2(pots.cash + pots.digital);
  const assigned = [...goals.values()].reduce((a, b) => a + b, 0);
  return { cash: r2(pots.cash), digital: r2(pots.digital), total, goals, unassigned: r2(total - assigned) };
}

/** Transactions that only move money into or out of savings aren't spending or income. */
export const isSavingsMove = (t: Transaction) => t.source?.kind === 'savings';

/** Why a savings entry can't be recorded, or null if it can. Checked against the summary without it. */
export function savingsProblem(s: Pick<AppState, 'savingsTx' | 'savingsGoals'>, tx: SavingsTx, fmt: (n: number) => string = String): string | null {
  if (!(tx.amount > 0) && tx.kind !== 'allocate') return 'Enter an amount.';
  if (tx.kind === 'allocate' && !tx.amount) return 'Enter an amount.';
  const sum = savingsSummary({ ...s, savingsTx: (s.savingsTx ?? []).filter((t) => t.id !== tx.id) });
  const name = (p?: SavingsPot) => (p === 'cash' ? 'cash' : 'digital');
  if ((tx.kind === 'withdraw' || tx.kind === 'transfer') && tx.pot && tx.amount > sum[tx.pot] + 0.001) return `You only have ${fmt(sum[tx.pot])} in ${name(tx.pot)} savings.`;
  if (tx.kind === 'transfer' && tx.pot === tx.to) return 'Pick two different places.';
  if (tx.kind === 'withdraw' && tx.goalId && tx.amount > (sum.goals.get(tx.goalId) ?? 0) + 0.001) return 'That’s more than this goal holds.';
  if (tx.kind === 'withdraw' && !tx.goalId && tx.amount > sum.unassigned + 0.001) return 'That money is set aside for goals. Take it from a goal instead, or move it out of the goal first.';
  if (tx.kind === 'allocate' && tx.amount > 0 && tx.amount > sum.unassigned + 0.001) return `Only ${fmt(sum.unassigned)} isn’t already set aside for a goal.`;
  if (tx.kind === 'allocate' && tx.amount < 0 && -tx.amount > (sum.goals.get(tx.goalId!) ?? 0) + 0.001) return 'That’s more than this goal holds.';
  return null;
}

/** Records a savings entry. If it came from (or goes to) spending money, a linked
 *  budget transaction is created so the balance stays right, without counting as spending. */
export function recordSavings(s: AppState, tx: SavingsTx, viaBudget: boolean) {
  const prev = s.savingsTx.find((t) => t.id === tx.id);
  if (prev?.txId) s.transactions = s.transactions.filter((t) => t.id !== prev.txId);
  const next: SavingsTx = { ...tx, txId: undefined };
  if (viaBudget && (tx.kind === 'deposit' || tx.kind === 'withdraw')) {
    const id = uid('tx');
    s.transactions.push({ id, date: tx.date, amount: tx.amount, type: tx.kind === 'deposit' ? 'expense' : 'income', category: 'Savings', note: tx.note || (tx.kind === 'deposit' ? 'Moved to savings' : 'Taken from savings'), source: { kind: 'savings', id: tx.id }, createdAt: Date.now() });
    next.txId = id;
  }
  if (prev) Object.assign(prev, next); else s.savingsTx.push(next);
}

export function deleteSavings(s: AppState, id: string) {
  const t = s.savingsTx.find((x) => x.id === id);
  if (t?.txId) s.transactions = s.transactions.filter((x) => x.id !== t.txId);
  s.savingsTx = s.savingsTx.filter((x) => x.id !== id);
}

/** Deleting a goal sends its money back to unassigned (nothing leaves your savings). */
export function deleteGoal(s: AppState, id: string) {
  s.savingsTx = s.savingsTx.map((t) => (t.goalId === id ? (t.kind === 'allocate' ? null : { ...t, goalId: undefined }) : t)).filter((t): t is SavingsTx => !!t);
  s.savingsGoals = s.savingsGoals.filter((g) => g.id !== id);
}
