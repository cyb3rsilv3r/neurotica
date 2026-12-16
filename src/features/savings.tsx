// Wallet → Savings: cash and digital pots, goals, and every movement.
// Money is only counted once: goals are labels on money already in a pot.
import { useState } from 'react';
import { ArrowDownToLine, ArrowLeftRight, ArrowUpFromLine, Plus } from 'lucide-react';
import type { AppState, SavingsGoal, SavingsPot, SavingsTx } from '../core/types';
import { act, getState, useApp } from '../store/store';
import { money } from '../core/derive';
import { deleteGoal, deleteSavings, recordSavings, savingsProblem, savingsSummary } from '../core/savings';
import { dateKey, daysBetween, fmtDate } from '../core/time';
import { uid } from '../core/ids';
import { Bar, Button, Card, Empty, Section, Sheet } from '../ui/kit';
import { FormSheet, type FieldSpec } from '../ui/forms';
import { ListCard, Row } from './shared';
import { useToday } from './planning';

type MoneyForm = SavingsTx & { viaBudget: boolean };
type GoalForm = SavingsGoal & { start: number; startFrom: 'existing' | 'cash' | 'digital' };
const POTS = [{ value: 'cash', label: '💵 Cash' }, { value: 'digital', label: '🏦 Digital' }];

export function SavingsTracker({ param }: { param?: string }) {
  const s = useApp(); const today = useToday();
  const m = (n: number) => money(n, s.finance.currency);
  const sum = savingsSummary(s);
  const goals = (s.savingsGoals ?? []).filter((g) => !g.archived);
  const [form, setForm] = useState<MoneyForm | null>(null);
  // Arriving from the wishlist ("Start saving for this") opens a goal already filled in.
  const [goalForm, setGoalForm] = useState<GoalForm | null>(() => {
    const w = param?.startsWith('wish:') ? s.wishlist.find((x) => x.id === param.slice(5)) : undefined;
    return w ? { id: uid('sg'), name: w.name, icon: '🎁', color: '#d98aa6', target: w.price ?? 0, createdAt: Date.now(), start: 0, startFrom: 'existing', wishId: w.id } : null;
  });
  const [openGoal, setOpenGoal] = useState<string | null>(() => (param?.startsWith('goal:') ? param.slice(5) : null));
  const history = [...(s.savingsTx ?? [])].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  const blank = (kind: SavingsTx['kind'], extra: Partial<MoneyForm> = {}): MoneyForm => ({ id: uid('sv'), date: today, createdAt: Date.now(), kind, amount: 0, pot: 'digital', to: kind === 'transfer' ? 'cash' : undefined, viaBudget: kind !== 'transfer' && kind !== 'allocate', ...extra });
  const goal = openGoal ? goals.find((g) => g.id === openGoal) : undefined;

  return (
    <div>
      <Card className="text-center">
        <p className="text-sm font-bold text-muted">Total savings</p>
        <p className="font-display text-5xl mt-1 tabular-nums">{m(sum.total)}</p>
        <div className="grid grid-cols-3 gap-2 mt-4 text-sm">
          <div className="rounded-2xl bg-surface2 p-2"><div className="text-muted font-bold text-xs">💵 Cash</div><div className="font-bold tabular-nums">{m(sum.cash)}</div></div>
          <div className="rounded-2xl bg-surface2 p-2"><div className="text-muted font-bold text-xs">🏦 Digital</div><div className="font-bold tabular-nums">{m(sum.digital)}</div></div>
          <div className="rounded-2xl bg-surface2 p-2"><div className="text-muted font-bold text-xs">Not in a goal</div><div className="font-bold tabular-nums">{m(sum.unassigned)}</div></div>
        </div>
        <div className="grid grid-cols-3 gap-2 mt-3">
          <Button size="sm" variant="primary" onClick={() => setForm(blank('deposit'))}><ArrowDownToLine size={15} /> Add</Button>
          <Button size="sm" onClick={() => setForm(blank('withdraw'))} disabled={sum.total <= 0}><ArrowUpFromLine size={15} /> Take out</Button>
          <Button size="sm" onClick={() => setForm(blank('transfer'))} disabled={sum.total <= 0}><ArrowLeftRight size={15} /> Move</Button>
        </div>
      </Card>

      <Section title="Goals">
        <div className="space-y-2.5">
          {goals.map((g) => {
            const have = sum.goals.get(g.id) ?? 0;
            const left = Math.max(0, g.target - have);
            const days = g.targetDate ? daysBetween(today, g.targetDate) : null;
            return (
              <Card key={g.id} onClick={() => setOpenGoal(g.id)} className="!p-3.5">
                <div className="flex items-center gap-3">
                  <span className="h-11 w-11 shrink-0 rounded-2xl grid place-items-center text-2xl" style={{ background: g.color + '30' }}>{g.icon}</span>
                  <div className="flex-1 min-w-0">
                    <div className="flex justify-between gap-2"><span className="font-bold truncate">{g.name}</span><span className="text-sm font-bold tabular-nums whitespace-nowrap">{m(have)} <span className="text-muted font-semibold">/ {m(g.target)}</span></span></div>
                    <div className="mt-1.5"><Bar value={g.target ? have / g.target : 0} color={g.color} /></div>
                    <div className="text-xs text-muted mt-1">{left ? `${m(left)} to go` : 'Reached 🎉'}{g.targetDate ? ` · by ${fmtDate(g.targetDate)}${days != null && days >= 0 && left ? ` (${days} days)` : ''}` : ''}</div>
                  </div>
                </div>
              </Card>
            );
          })}
          {!goals.length && <p className="text-sm text-muted">No goals yet. You can save without one; money stays “not in a goal”.</p>}
        </div>
        <Button size="sm" className="mt-2" onClick={() => setGoalForm({ id: uid('sg'), name: '', icon: '🎯', color: '#9d8bd1', target: 0, createdAt: Date.now(), start: 0, startFrom: sum.unassigned > 0 ? 'existing' : 'digital' })}><Plus size={14} /> New goal</Button>
      </Section>

      <Section title="History">
        {history.length ? <ListCard>{history.map((t) => <Row key={t.id} onClick={() => t.kind !== 'allocate' && setForm({ ...t, viaBudget: !!t.txId })} title={describe(t, s)} sub={`${fmtDate(t.date)}${t.note ? ` · ${t.note}` : ''}${t.txId ? ' · from/to spending money' : ''}`} right={<span className="font-bold tabular-nums whitespace-nowrap">{sign(t)}{m(Math.abs(t.amount))}</span>} />)}</ListCard>
          : <Empty icon="🐖" title="Nothing saved yet" body="Add money to start. Cash in a jar counts too." />}
      </Section>
      <p className="text-xs text-muted mt-3 px-1">Adding money “from spending money” lowers your safe-to-spend balance but doesn’t count as spending in your budget.</p>

      {form && <MoneySheet form={form} onClose={() => setForm(null)} />}
      {goalForm && <GoalSheet form={goalForm} onClose={() => setGoalForm(null)} />}
      <Sheet open={!!goal} onClose={() => setOpenGoal(null)} title={goal ? `${goal.icon} ${goal.name}` : ''}>
        {goal && <GoalDetail goal={goal} onEdit={() => { setGoalForm({ ...goal, start: 0, startFrom: 'existing' }); setOpenGoal(null); }} onMoney={(f) => setForm(f)} blank={blank} />}
      </Sheet>
    </div>
  );
}

const sign = (t: SavingsTx) => (t.kind === 'deposit' ? '+' : t.kind === 'withdraw' ? '−' : t.kind === 'allocate' ? (t.amount >= 0 ? '→' : '←') : '⇄');
function describe(t: SavingsTx, s: AppState) {
  const goal = t.goalId ? s.savingsGoals.find((g) => g.id === t.goalId) : undefined;
  const pot = (p?: SavingsPot) => (p === 'cash' ? 'cash' : 'digital');
  if (t.kind === 'deposit') return `Added to ${pot(t.pot)}${goal ? ` for ${goal.name}` : ''}`;
  if (t.kind === 'withdraw') return `Took from ${pot(t.pot)}${goal ? ` (${goal.name})` : ''}`;
  if (t.kind === 'transfer') return `Moved ${pot(t.pot)} → ${pot(t.to)}`;
  return t.amount >= 0 ? `Set aside for ${goal?.name ?? 'a goal'}` : `Released from ${goal?.name ?? 'a goal'}`;
}

function MoneySheet({ form, onClose }: { form: MoneyForm; onClose: () => void }) {
  const s = useApp(); const m = (n: number) => money(n, s.finance.currency);
  const goals = s.savingsGoals.filter((g) => !g.archived);
  const k = form.kind;
  const fields: FieldSpec<MoneyForm>[] = [
    { key: 'amount', label: 'Amount', type: 'money' },
    ...(k === 'transfer'
      ? [{ key: 'pot', label: 'From', type: 'chips', options: POTS } as FieldSpec<MoneyForm>, { key: 'to', label: 'To', type: 'chips', options: POTS } as FieldSpec<MoneyForm>]
      : [{ key: 'pot', label: k === 'deposit' ? 'Into' : 'From', type: 'chips', options: POTS } as FieldSpec<MoneyForm>]),
    ...(k !== 'transfer' && goals.length ? [{ key: 'goalId', label: k === 'deposit' ? 'For a goal? (optional)' : 'From a goal? (optional)', type: 'select', options: [{ value: '', label: 'No goal' }, ...goals.map((g) => ({ value: g.id, label: `${g.icon} ${g.name}` }))] } as FieldSpec<MoneyForm>] : []),
    ...(k !== 'transfer' ? [{ key: 'viaBudget', label: k === 'deposit' ? 'Came from my spending money' : 'Goes back into my spending money', type: 'toggle', hint: k === 'deposit' ? 'Off for money that was never in your budget, like a cash gift.' : 'Off if you spent it straight from savings.' } as FieldSpec<MoneyForm>] : []),
    { key: 'date', label: 'Date', type: 'date' },
    { key: 'note', label: 'Note', type: 'text' },
  ];
  const exists = s.savingsTx.some((t) => t.id === form.id);
  return (
    <FormSheet title={k === 'deposit' ? 'Add to savings' : k === 'withdraw' ? 'Take out of savings' : 'Move between cash and digital'} value={form} fields={fields}
      validate={(f) => savingsProblem(getState(), stripForm(f), m)}
      onClose={onClose}
      onSave={(f) => act((st: AppState) => recordSavings(st, stripForm(f), f.viaBudget))}
      onDelete={exists ? () => act((st: AppState) => deleteSavings(st, form.id)) : undefined} />
  );
}
const stripForm = ({ viaBudget: _v, ...t }: MoneyForm): SavingsTx => ({ ...t, goalId: t.goalId || undefined, to: t.kind === 'transfer' ? t.to : undefined });

function GoalSheet({ form, onClose }: { form: GoalForm; onClose: () => void }) {
  const s = useApp(); const m = (n: number) => money(n, s.finance.currency);
  const isNew = !s.savingsGoals.some((g) => g.id === form.id);
  const sum = savingsSummary(s);
  const fields: FieldSpec<GoalForm>[] = [
    { key: 'name', label: 'Goal', type: 'text', required: true, placeholder: 'New laptop, trip, emergency fund…' },
    { key: 'icon', label: 'Icon', type: 'emoji' }, { key: 'color', label: 'Colour', type: 'color' },
    { key: 'target', label: 'Target amount', type: 'money' },
    { key: 'targetDate', label: 'Target date (optional)', type: 'date' },
    ...(isNew ? [
      { key: 'start', label: 'Already saved towards it', type: 'money' } as FieldSpec<GoalForm>,
      { key: 'startFrom', label: 'Where is that money?', type: 'chips', options: [{ value: 'existing', label: `Already in my savings here (${m(sum.unassigned)} free)` }, { value: 'cash', label: 'New: add to cash' }, { value: 'digital', label: 'New: add to digital' }] } as FieldSpec<GoalForm>,
    ] : []),
  ];
  return (
    <FormSheet title={isNew ? 'New savings goal' : 'Edit goal'} value={form} fields={fields}
      validate={(f) => (!(f.target > 0) ? 'Set a target amount.' : f.start > 0 && f.startFrom === 'existing' && f.start > sum.unassigned + 0.001 ? `Only ${m(sum.unassigned)} isn’t already in a goal. Choose “New” to add the rest.` : null)}
      onClose={onClose}
      onSave={({ start, startFrom, ...g }) => act((st: AppState) => {
        const prev = st.savingsGoals.find((x) => x.id === g.id);
        if (prev) Object.assign(prev, g); else st.savingsGoals.push(g);
        if (g.wishId) { const w = st.wishlist.find((x) => x.id === g.wishId); if (w) w.goalId = g.id; }
        if (isNew && start > 0) {
          const base = { id: uid('sv'), date: dateKey(Date.now()), createdAt: Date.now(), amount: start, goalId: g.id, note: 'Starting amount' };
          if (startFrom === 'existing') st.savingsTx.push({ ...base, kind: 'allocate' });
          else recordSavings(st, { ...base, kind: 'deposit', pot: startFrom }, false);
        }
      })}
      onDelete={!isNew ? () => act((st: AppState) => deleteGoal(st, form.id)) : undefined} />
  );
}

function GoalDetail({ goal, onEdit, onMoney, blank }: { goal: SavingsGoal; onEdit: () => void; onMoney: (f: MoneyForm) => void; blank: (k: SavingsTx['kind'], extra?: Partial<MoneyForm>) => MoneyForm }) {
  const s = useApp(); const m = (n: number) => money(n, s.finance.currency);
  const sum = savingsSummary(s);
  const have = sum.goals.get(goal.id) ?? 0;
  const [move, setMove] = useState<'in' | 'out' | null>(null);
  const [amt, setAmt] = useState('');
  const hist = s.savingsTx.filter((t) => t.goalId === goal.id).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  const n = Number(amt);
  const tx: SavingsTx = { id: uid('sv'), date: dateKey(Date.now()), createdAt: Date.now(), kind: 'allocate', amount: move === 'out' ? -n : n, goalId: goal.id };
  const problem = move && n > 0 ? savingsProblem(s, tx, m) : null;
  return (
    <div>
      <p className="font-display text-4xl tabular-nums">{m(have)} <span className="text-lg text-muted">of {m(goal.target)}</span></p>
      <div className="mt-2"><Bar value={goal.target ? have / goal.target : 0} color={goal.color} /></div>
      {goal.targetDate && <p className="text-sm text-muted mt-1">Target date {fmtDate(goal.targetDate)}</p>}
      <div className="grid grid-cols-2 gap-2 mt-4">
        <Button variant="primary" onClick={() => onMoney(blank('deposit', { goalId: goal.id }))}>Add new money</Button>
        <Button onClick={() => { setMove('in'); setAmt(''); }} disabled={sum.unassigned <= 0}>Use saved money</Button>
        <Button onClick={() => { setMove('out'); setAmt(''); }} disabled={have <= 0}>Release to savings</Button>
        <Button onClick={() => onMoney(blank('withdraw', { goalId: goal.id }))} disabled={have <= 0}>Spend from goal</Button>
      </div>
      {move && (
        <Card className="mt-3">
          <p className="text-sm font-bold">{move === 'in' ? `Set aside some of your ${m(sum.unassigned)} that isn’t in a goal` : 'Send money back to “not in a goal”'}</p>
          <p className="text-xs text-muted">Your total savings don’t change.</p>
          <div className="flex gap-2 mt-2">
            <input inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value)} placeholder="Amount" aria-label="Amount" className="flex-1" />
            <Button variant="primary" disabled={!(n > 0) || !!problem} onClick={() => { act((st: AppState) => { st.savingsTx.push(tx); }); setMove(null); }}>Done</Button>
          </div>
          {problem && <p className="text-xs text-bad mt-1">{problem}</p>}
        </Card>
      )}
      <Section title="Contributions">
        {hist.length ? <ListCard>{hist.map((t) => <Row key={t.id} title={describe(t, s)} sub={`${fmtDate(t.date)}${t.note ? ` · ${t.note}` : ''}`} right={<span className="font-bold tabular-nums">{(t.kind === 'withdraw' || (t.kind === 'allocate' && t.amount < 0)) ? '−' : '+'}{m(Math.abs(t.amount))}</span>} />)}</ListCard> : <p className="text-sm text-muted">Nothing yet.</p>}
      </Section>
      <Button block variant="ghost" className="mt-3" onClick={onEdit}>Edit goal</Button>
    </div>
  );
}
