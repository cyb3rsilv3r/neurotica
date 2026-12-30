import { isSavingsMove } from '../core/savings';
// Wallet — finances & shopping.
import { relLower } from '../core/time';
import { useMemo, useState } from 'react';
import { Plus, ShoppingCart, ExternalLink, Trash2 } from 'lucide-react';
import type { Bill, BudgetCategory, ShoppingItem, Subscription, Transaction, WishItem } from '../core/types';
import { act, useApp } from '../store/store';
import * as A from '../core/actions';
import { availableFunds, billPaidFor, commitments, money, periodRange, safeToSpend, shoppingTotal, spendingByCategory, spentIn } from '../core/derive';
import { subSchedule } from '../core/agenda';
import { addDays, dateKey, fmtDate, relDay, monthKey } from '../core/time';
import { describeRec, occurrences, nextOccurrence } from '../core/schedule';
import { uid } from '../core/ids';
import { Badge, Bar, Button, Card, CheckCircle, Empty, Field, NumberInput, Section, Segmented, Sheet, Stat, askConfirm, cx } from '../ui/kit';
import { FormSheet, currencySymbol, type FieldSpec } from '../ui/forms';
import { AddButton, ListCard, Row } from './shared';
import { useToday } from './planning';

const useMoney = () => { const s = useApp(); return (n: number) => money(n, s.finance.currency); };
const CATS = ['Groceries', 'Eating out', 'Housing', 'Utilities', 'Transport', 'Shopping', 'Health', 'Fun', 'Subscriptions', 'School', 'Gifts', 'Other'];
export function categories(s: ReturnType<typeof useApp>) {
  return [...new Set([...CATS, ...s.budgets.map((b) => b.name), ...s.transactions.map((t) => t.category)])];
}

// ── Budget ──────────────────────────────────────────────────
export function BudgetTracker() {
  const s = useApp(); const today = useToday(); const m = useMoney();
  const [period, setPeriod] = useState<'weekly' | 'monthly'>('monthly');
  const [edit, setEdit] = useState<BudgetCategory | null>(null);
  const [from, to] = periodRange(period, today, s.settings.weekStart);
  const list = s.budgets.filter((b) => b.period === period);
  const total = list.reduce((a, b) => a + b.limit, 0);
  const spent = list.reduce((a, b) => a + spentIn(s, from, to, b.name), 0);
  return (
    <div>
      <Segmented value={period} onChange={setPeriod} options={[{ value: 'weekly', label: 'Weekly' }, { value: 'monthly', label: 'Monthly' }]} />
      <Card className="mt-3">
        <div className="text-sm text-muted">{fmtDate(from, { month: 'short', day: 'numeric' })} – {fmtDate(to, { month: 'short', day: 'numeric' })}</div>
        <div className="font-display text-3xl font-semibold mt-1">{m(Math.max(0, total - spent))} <span className="text-base text-muted font-sans">left of {m(total)}</span></div>
        <div className="mt-2"><Bar value={total ? spent / total : 0} color={spent > total ? 'rgb(var(--bad))' : undefined} /></div>
      </Card>
      <div className="space-y-3 mt-4">
        {list.map((b) => {
          const sp = spentIn(s, from, to, b.name);
          return (
            <Card key={b.id} onClick={() => setEdit(b)}>
              <div className="flex justify-between font-bold"><span>{b.name}</span><span className={cx('tabular-nums', sp > b.limit && 'text-bad')}>{m(sp)} / {m(b.limit)}</span></div>
              <div className="mt-2"><Bar value={b.limit ? sp / b.limit : 0} color={sp > b.limit ? 'rgb(var(--bad))' : sp > b.limit * 0.8 ? 'rgb(var(--warn))' : 'rgb(var(--good))'} /></div>
              <div className="text-xs text-muted mt-1">{sp > b.limit ? `Over by ${m(sp - b.limit)}` : `${m(b.limit - sp)} left`}</div>
            </Card>
          );
        })}
        {!list.length && <Empty icon="🧮" title={`No ${period} budgets`} />}
      </div>
      <AddButton onClick={() => setEdit({ id: uid('bd'), name: 'Groceries', limit: 100, period })}>Add budget category</AddButton>
      <p className="text-xs text-muted mt-3 px-1">Spending is counted from your Income & expenses log, including shopping check-outs and bill payments.</p>
      {edit && <FormSheet title="Budget" value={edit} fields={[
        { key: 'name', label: 'Category', type: 'select', options: categories(s).map((c) => ({ value: c, label: c })) },
        { key: 'limit', label: 'Limit', type: 'money' },
        { key: 'period', label: 'Period', type: 'chips', options: [{ value: 'weekly', label: 'Weekly' }, { value: 'monthly', label: 'Monthly' }] },
      ]} onClose={() => setEdit(null)} onSave={(b) => act(A.upsert, 'budgets', b)} onDelete={s.budgets.some((b) => b.id === edit.id) ? () => act(A.remove, 'budgets', edit.id) : undefined} />}
    </div>
  );
}

// ── Income & expenses ───────────────────────────────────────
export function TransactionsTracker() {
  const s = useApp(); const today = useToday(); const m = useMoney();
  const [month, setMonth] = useState(monthKey(today));
  const [edit, setEdit] = useState<Transaction | null>(null);
  const list = s.transactions.filter((t) => t.date.startsWith(month)).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  const inc = list.filter((t) => t.type === 'income' && !isSavingsMove(t)).reduce((a, t) => a + t.amount, 0);
  const exp = list.filter((t) => t.type === 'expense' && !isSavingsMove(t)).reduce((a, t) => a + t.amount, 0);
  const shift = (n: number) => { const d = new Date(month + '-15T12:00'); d.setMonth(d.getMonth() + n); setMonth(dateKey(d.getTime()).slice(0, 7)); };
  const blank = (type: Transaction['type']): Transaction => ({ id: uid('tx'), date: today, amount: 0, type, category: type === 'income' ? 'Income' : 'Other', createdAt: Date.now() });
  return (
    <div>
      <div className="flex items-center justify-between rounded-2xl border-2 border-line bg-surface px-2 py-1.5"><Button size="sm" variant="ghost" onClick={() => shift(-1)} aria-label="Previous month">‹</Button><span className="font-display font-semibold">{new Date(month + '-15T12:00').toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</span><Button size="sm" variant="ghost" onClick={() => shift(1)} aria-label="Next month">›</Button></div>
      <div className="grid grid-cols-3 gap-2 mt-3"><Stat label="In" value={m(inc)} color="rgb(var(--good))" /><Stat label="Out" value={m(exp)} color="rgb(var(--bad))" /><Stat label="Net" value={m(inc - exp)} /></div>
      <div className="grid grid-cols-2 gap-2 mt-3"><Button variant="primary" onClick={() => setEdit(blank('expense'))}><Plus size={16} /> Expense</Button><Button onClick={() => setEdit(blank('income'))}><Plus size={16} /> Income</Button></div>
      <Section title="Log">
        {list.length ? <ListCard>{list.map((t) => <Row key={t.id} onClick={() => setEdit(t)} title={t.note || t.category} sub={`${fmtDate(t.date)} · ${t.category}${t.source ? ` · from ${t.source.kind}` : ''}`} right={<span className={cx('font-bold tabular-nums', t.type === 'income' ? 'text-good' : '')}>{t.type === 'income' ? '+' : '−'}{m(t.amount)}</span>} />)}</ListCard> : <Empty icon="🪙" title="Nothing logged this month" />}
      </Section>
      {edit && <FormSheet title={edit.type === 'income' ? 'Income' : 'Expense'} value={edit} validate={(t) => (t.amount > 0 ? null : 'Enter an amount.')} fields={[
        { key: 'amount', label: 'Amount', type: 'money' },
        { key: 'type', label: 'Type', type: 'chips', options: [{ value: 'expense', label: 'Expense' }, { value: 'income', label: 'Income' }] },
        { key: 'category', label: 'Category', type: 'select', options: [...(edit.type === 'income' ? ['Income', 'Pay', 'Gift', 'Refund'] : []), ...categories(s)].map((c) => ({ value: c, label: c })) },
        { key: 'date', label: 'Date', type: 'date' }, { key: 'note', label: 'Note', type: 'text' },
      ]} onClose={() => setEdit(null)} onSave={(t) => act(A.upsert, 'transactions', t)} onDelete={s.transactions.some((t) => t.id === edit.id) ? () => act(A.remove, 'transactions', edit.id) : undefined} />}
    </div>
  );
}

// ── Bills (recurring, partial payments) ─────────────────────
const billFields: FieldSpec<Bill>[] = [
  { key: 'name', label: 'Bill', type: 'text', required: true }, { key: 'amount', label: 'Amount due', type: 'money' },
  { key: 'category', label: 'Category', type: 'text' }, { key: 'schedule', label: 'Due', type: 'schedule', withTime: false, startLabel: 'First due date' },
  { key: 'remindDaysBefore', label: 'Remind me', type: 'number', min: 0, max: 30, suffix: 'days before' }, { key: 'autopay', label: 'Autopay', type: 'toggle', hint: 'Still reminds you so you can check it went through.' },
  { key: 'alarm', label: 'Alarm', type: 'alarm' }, { key: 'active', label: 'Active', type: 'toggle' },
];

export function BillsTracker({ param }: { param?: string }) {
  const s = useApp(); const today = useToday(); const m = useMoney();
  const [edit, setEdit] = useState<Bill | null>(() => (param?.startsWith('new:') ? { id: uid('bl'), name: decodeURIComponent(param.slice(4)), amount: 0, category: 'Utilities', schedule: { start: today, rec: { kind: 'monthly', day: Number(today.slice(8)) } }, remindDaysBefore: s.settings.billRemindDays, autopay: false, payments: [], active: true } : null));
  const [payFor, setPayFor] = useState<{ bill: Bill; period: string } | null>(null);
  const [open, setOpen] = useState<string | null>(param && !param.startsWith('new:') ? param : null);
  return (
    <div>
      <div className="space-y-3">
        {s.bills.map((b) => {
          const periods = occurrences(b.schedule, addDays(today, -62), addDays(today, 40)).filter((d) => d >= dateKey(s.createdAt) || billPaidFor(b, d) > 0);
          const unpaid = periods.filter((d) => billPaidFor(b, d) < b.amount - 0.005);
          const next = unpaid[0] ?? nextOccurrence(b.schedule, today);
          const paid = next ? billPaidFor(b, next) : 0;
          return (
            <Card key={b.id} className={cx(!b.active && 'opacity-60')}>
              <div className="flex items-start gap-3">
                <button onClick={() => setOpen(open === b.id ? null : b.id)} className="flex-1 text-left min-w-0">
                  <div className="font-bold">🧾 {b.name} {b.autopay && <Badge>autopay</Badge>}</div>
                  <div className="text-sm text-muted">{m(b.amount)} · {describeRec(b.schedule.rec)}</div>
                  {next && <div className={cx('text-sm font-bold mt-1', next < today ? 'text-bad' : 'text-ink')}>{next < today ? 'Overdue' : 'Next'}: {relDay(next, today)}{paid > 0 ? ` · ${m(paid)} paid, ${m(b.amount - paid)} left` : ''}</div>}
                </button>
                {next && <Button size="sm" variant="primary" onClick={() => setPayFor({ bill: b, period: next })}>Pay</Button>}
              </div>
              {next && paid > 0 && <div className="mt-2"><Bar value={paid / b.amount} color="rgb(var(--good))" /></div>}
              {open === b.id && (
                <div className="mt-3 border-t-2 border-line pt-2 text-sm">
                  <div className="font-bold mb-1">Payment history</div>
                  {b.payments.length ? [...b.payments].reverse().map((p) => <div key={p.id} className="flex justify-between items-center py-1"><span>{fmtDate(p.date)} · for {fmtDate(p.period, { month: 'short', day: 'numeric' })}</span><span className="flex items-center gap-2 font-bold">{m(p.amount)}<button aria-label="Delete payment" className="text-muted" onClick={() => askConfirm('Remove this payment? Its expense is removed too.', () => act(A.deletePayment, b.id, p.id))}><Trash2 size={14} /></button></span></div>) : <p className="text-muted">No payments yet.</p>}
                  <Button size="sm" variant="quiet" onClick={() => setEdit(b)}>Edit bill</Button>
                </div>
              )}
            </Card>
          );
        })}
        {!s.bills.length && <Empty icon="🧾" title="No bills yet" />}
      </div>
      <AddButton onClick={() => setEdit({ id: uid('bl'), name: '', amount: 0, category: 'Utilities', schedule: { start: today, rec: { kind: 'monthly', day: Number(today.slice(8)) } }, remindDaysBefore: s.settings.billRemindDays, autopay: false, payments: [], active: true })}>Add bill</AddButton>
      <p className="text-xs text-muted mt-3 px-1">Due dates appear on your calendar and in the morning plan. Reminders land in the Phone inbox. Payments are logged as expenses.</p>
      {edit && <FormSheet title="Bill" value={edit} fields={billFields} validate={(b) => (b.amount > 0 ? null : 'Enter the amount due.')} onClose={() => setEdit(null)} onSave={(b) => act(A.upsert, 'bills', b)} onDelete={s.bills.some((b) => b.id === edit.id) ? () => act(A.remove, 'bills', edit.id) : undefined} />}
      {payFor && <PaySheet bill={payFor.bill} period={payFor.period} onClose={() => setPayFor(null)} />}
    </div>
  );
}

function PaySheet({ bill, period, onClose }: { bill: Bill; period: string; onClose: () => void }) {
  const s = useApp(); const m = useMoney();
  const remaining = Math.round((bill.amount - billPaidFor(bill, period)) * 100) / 100;
  const [amt, setAmt] = useState(remaining);
  return (
    <Sheet open onClose={onClose} title={`Pay ${bill.name}`}>
      <p className="text-sm text-muted">For the {fmtDate(period, { month: 'long', day: 'numeric' })} due date · {m(remaining)} left</p>
      <Field label="Amount paid" hint="Pay part now and the rest later; it tracks what’s left."><NumberInput value={amt} min={0} max={remaining} prefix={currencySymbol(s.finance.currency)} onChange={setAmt} /></Field>
      <div className="flex gap-2 mt-1"><Button size="sm" onClick={() => setAmt(remaining)}>Full</Button><Button size="sm" onClick={() => setAmt(Math.round(remaining / 2 * 100) / 100)}>Half</Button></div>
      <Button block size="lg" variant="primary" className="mt-4" disabled={amt <= 0} onClick={() => { act(A.payBill, bill.id, period, amt); onClose(); }}>Record {m(amt)}</Button>
    </Sheet>
  );
}

// ── Subscriptions & trials ──────────────────────────────────
export function SubscriptionsTracker({ param }: { param?: string }) {
  const s = useApp(); const today = useToday(); const m = useMoney();
  const [edit, setEdit] = useState<Subscription | null>(() => (param && s.subscriptions.find((x) => x.id === param)) || null);
  const monthly = s.subscriptions.filter((x) => x.active && !x.isTrial).reduce((a, x) => a + (x.cycle === 'monthly' ? x.cost : x.cycle === 'yearly' ? x.cost / 12 : x.cost * 52 / 12), 0);
  return (
    <div>
      <Card><div className="text-sm text-muted">Subscriptions cost about</div><div className="font-display text-3xl font-semibold">{m(monthly)}<span className="text-base text-muted font-sans"> / month</span></div><div className="text-sm text-muted">{m(monthly * 12)} a year</div></Card>
      <div className="space-y-3 mt-4">
        {s.subscriptions.map((x) => {
          const next = nextOccurrence(subSchedule(x), today);
          return (
            <Card key={x.id} onClick={() => setEdit(x)} className={cx(!x.active && 'opacity-60')}>
              <div className="flex justify-between gap-2"><span className="font-bold">{x.isTrial ? '⏳' : '🔁'} {x.name}</span><span className="font-bold tabular-nums">{m(x.cost)}<span className="text-xs text-muted">/{x.cycle.replace('ly', '')}</span></span></div>
              <div className="text-sm mt-1">{x.isTrial ? <Badge tone="warn">Trial ends {next ? relDay(next, today) : '—'}</Badge> : <span className="text-muted">Renews {next ? relDay(next, today) : '—'}</span>}</div>
            </Card>
          );
        })}
        {!s.subscriptions.length && <Empty icon="🔁" title="No subscriptions tracked" />}
      </div>
      <AddButton onClick={() => setEdit({ id: uid('sb'), name: '', cost: 0, cycle: 'monthly', nextRenewal: addDays(today, 30), isTrial: false, category: 'Subscriptions', remindDaysBefore: 2, active: true })}>Add subscription or trial</AddButton>
      <p className="text-xs text-muted mt-3 px-1">Renewals show on your calendar. Tick a renewal there to log it as an expense.</p>
      {edit && <FormSheet title="Subscription" value={edit} fields={[
        { key: 'name', label: 'Name', type: 'text', required: true }, { key: 'cost', label: 'Cost', type: 'money' },
        { key: 'cycle', label: 'Billed', type: 'chips', options: [{ value: 'weekly', label: 'Weekly' }, { value: 'monthly', label: 'Monthly' }, { value: 'yearly', label: 'Yearly' }] },
        { key: 'nextRenewal', label: 'Next renewal / trial end', type: 'date' }, { key: 'isTrial', label: 'Free trial', type: 'toggle', hint: 'You’ll get a heads-up before it converts to paid.' },
        { key: 'remindDaysBefore', label: 'Remind me', type: 'number', min: 0, max: 30, suffix: 'days before' }, { key: 'category', label: 'Category', type: 'text' },
        { key: 'notes', label: 'Notes (how to cancel, etc.)', type: 'textarea' }, { key: 'active', label: 'Active', type: 'toggle' },
      ]} onClose={() => setEdit(null)} onSave={(x) => act(A.upsert, 'subscriptions', x)} onDelete={s.subscriptions.some((x) => x.id === edit.id) ? () => act(A.remove, 'subscriptions', edit.id) : undefined} />}
    </div>
  );
}

// ── Upcoming payments ───────────────────────────────────────
export function UpcomingTracker() {
  const s = useApp(); const today = useToday(); const m = useMoney();
  const [days, setDays] = useState<'14' | '30' | '60'>('30');
  const items = commitments(s, today, addDays(today, Number(days)));
  const total = items.reduce((a, c) => a + c.amount, 0);
  return (
    <div>
      <Segmented value={days} onChange={setDays} options={[{ value: '14', label: '2 weeks' }, { value: '30', label: '30 days' }, { value: '60', label: '60 days' }]} />
      <Card className="mt-3"><div className="text-sm text-muted">Coming up</div><div className="font-display text-3xl font-semibold">{m(total)}</div></Card>
      <Section title="Payments">
        {items.length ? <ListCard>{items.map((c) => <Row key={c.key} onClick={() => act(A.go, { view: 'tracker', cat: 'wallet', tracker: c.kind === 'bill' ? 'bills' : 'subscriptions', param: c.key.split(':')[1].split('@')[0] })} title={`${c.kind === 'bill' ? '🧾' : '🔁'} ${c.label}`} sub={c.date < today ? `Overdue · ${fmtDate(c.date)}` : relDay(c.date, today)} right={<span className={cx('font-bold tabular-nums', c.date < today && 'text-bad')}>{m(c.amount)}</span>} />)}</ListCard> : <Empty icon="🎉" title="Nothing due" />}
      </Section>
    </div>
  );
}

// ── Shopping lists ──────────────────────────────────────────
export function ShoppingTracker() {
  const s = useApp(); const m = useMoney();
  const [listId, setListId] = useState(s.shopping[0]?.id ?? '');
  const list = s.shopping.find((l) => l.id === listId) ?? s.shopping[0];
  const [name, setName] = useState(''); const [qty, setQty] = useState(1); const [price, setPrice] = useState(0);
  const [newList, setNewList] = useState(false);
  const setItems = (items: ShoppingItem[]) => list && act(A.updateShopping, list.id, items);
  const checked = list?.items.filter((i) => i.checked) ?? [];
  return (
    <div>
      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
        {s.shopping.map((l) => <button key={l.id} onClick={() => setListId(l.id)} className={cx('shrink-0 min-h-10 px-4 rounded-full border-2 font-bold', list?.id === l.id ? 'border-accent bg-surface' : 'border-line')}>{l.name} <span className="text-muted">{l.items.length}</span></button>)}
        <button onClick={() => setNewList(true)} className="shrink-0 min-h-10 px-4 rounded-full border-2 border-dashed border-line text-muted font-bold">+ List</button>
      </div>
      {list ? (<>
        <Card className="mt-3"><div className="flex justify-between items-end"><div><div className="text-sm text-muted">List total</div><div className="font-display text-3xl font-semibold">{m(shoppingTotal(list.items))}</div></div><div className="text-right text-sm text-muted">In cart<br /><b className="text-ink">{m(shoppingTotal(checked))}</b></div></div></Card>
        <div className="mt-3 rounded-3xl border-2 border-line bg-surface px-3 py-1 divide-y-2 divide-line/60">
          {list.items.map((it) => (
            <div key={it.id} className="flex items-center gap-2 py-2">
              <CheckCircle done={it.checked} label={it.name} onClick={() => setItems(list.items.map((x) => (x.id === it.id ? { ...x, checked: !x.checked } : x)))} />
              <span className={cx('flex-1 font-semibold min-w-0 truncate', it.checked && 'line-through text-muted')}>{it.name}</span>
              <input aria-label="Quantity" inputMode="numeric" className="!w-14 !px-2 !py-1.5 text-center" value={it.qty} onChange={(e) => setItems(list.items.map((x) => (x.id === it.id ? { ...x, qty: Math.max(0, Number(e.target.value) || 0) } : x)))} />
              <span className="text-muted">×</span>
              <input aria-label="Price" inputMode="decimal" className="!w-20 !px-2 !py-1.5 text-right" value={it.price} onChange={(e) => setItems(list.items.map((x) => (x.id === it.id ? { ...x, price: Math.max(0, Number(e.target.value) || 0) } : x)))} />
              <button aria-label={`Remove ${it.name}`} className="text-muted p-1" onClick={() => setItems(list.items.filter((x) => x.id !== it.id))}>×</button>
            </div>
          ))}
          {!list.items.length && <p className="text-muted text-sm py-3">List is empty.</p>}
        </div>
        <form className="grid grid-cols-[1fr_64px_88px_auto] gap-2 mt-3" onSubmit={(e) => { e.preventDefault(); if (!name.trim()) return; setItems([...list.items, { id: uid('it'), name: name.trim(), qty, price, checked: false, category: list.name === 'Groceries' ? 'Groceries' : 'Shopping' }]); setName(''); setQty(1); setPrice(0); }}>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Item" aria-label="Item name" />
          <input inputMode="numeric" value={qty} onChange={(e) => setQty(Number(e.target.value) || 1)} aria-label="Quantity" className="text-center" />
          <input inputMode="decimal" value={price || ''} onChange={(e) => setPrice(Number(e.target.value) || 0)} placeholder="Price" aria-label="Price" />
          <Button type="submit" aria-label="Add item"><Plus size={18} /></Button>
        </form>
        <Button block size="lg" variant="primary" className="mt-4" disabled={!checked.length} onClick={() => act(A.checkout, list.id)}><ShoppingCart size={18} /> Bought it: log {m(shoppingTotal(checked))}</Button>
        <p className="text-xs text-muted mt-2 px-1">Ticked items become an expense in your spending and leave the list.</p>
        <Button variant="quiet" size="sm" className="mt-2" onClick={() => askConfirm(`Delete the “${list.name}” list?`, () => act(A.remove, 'shopping', list.id))}>Delete this list</Button>
      </>) : <div className="mt-4"><Empty icon="🛒" title="No shopping lists" /></div>}
      {newList && <FormSheet title="New list" value={{ id: uid('sh'), name: '', items: [] }} fields={[{ key: 'name', label: 'List name', type: 'text', required: true }]} onClose={() => setNewList(false)} onSave={(l) => { act(A.upsert, 'shopping', l); setListId(l.id); }} />}
    </div>
  );
}

// ── Wishlist ────────────────────────────────────────────────
export function WishlistTracker() {
  const s = useApp(); const m = useMoney();
  const [edit, setEdit] = useState<WishItem | null>(null);
  const items = [...s.wishlist].sort((a, b) => Number(!!a.bought) - Number(!!b.bought) || (b.priority === 'high' ? 1 : 0) - (a.priority === 'high' ? 1 : 0));
  return (
    <div>
      {items.length ? <ListCard>{items.map((w) => (
        <Row key={w.id} onClick={() => setEdit(w)} title={<span className={cx(w.bought && 'line-through text-muted')}>{w.name}</span>}
          sub={<span className="flex gap-2 items-center">{w.price != null && <span>{m(w.price)}</span>}{w.priority === 'high' && <Badge tone="warn">Really want</Badge>}{w.link && <a href={w.link} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="text-accent inline-flex items-center gap-0.5">link <ExternalLink size={11} /></a>}</span>}
          right={!w.bought && (w.goalId && s.savingsGoals.some((g) => g.id === w.goalId)
            ? <Button size="sm" onClick={() => act(A.go, { view: 'tracker', cat: 'wallet', tracker: 'savings', param: `goal:${w.goalId}` })}>🐖 Saving</Button>
            : <span className="flex gap-1.5"><Button size="sm" onClick={() => act(A.go, { view: 'tracker', cat: 'wallet', tracker: 'savings', param: `wish:${w.id}` })} aria-label={`Start saving for ${w.name}`}>🐖 Save</Button><Button size="sm" onClick={() => act(A.wishToShopping, w.id)}>To list</Button></span>)} />
      ))}</ListCard> : <Empty icon="🎁" title="Wishlist is empty" />}
      <AddButton onClick={() => setEdit({ id: uid('ws'), name: '', priority: 'medium' })}>Add wish</AddButton>
      {edit && <FormSheet title="Wish" value={edit} fields={[
        { key: 'name', label: 'What', type: 'text', required: true }, { key: 'price', label: 'Price', type: 'money' }, { key: 'link', label: 'Link', type: 'url' },
        { key: 'priority', label: 'How much do you want it?', type: 'chips', options: [{ value: 'low', label: 'Someday' }, { value: 'medium', label: 'Would be nice' }, { value: 'high', label: 'Really want' }] },
        { key: 'notes', label: 'Notes', type: 'textarea' }, { key: 'bought', label: 'Got it', type: 'toggle' },
      ]} onClose={() => setEdit(null)} onSave={(w) => act(A.upsert, 'wishlist', w)} onDelete={s.wishlist.some((w) => w.id === edit.id) ? () => act(A.remove, 'wishlist', edit.id) : undefined} />}
    </div>
  );
}

// ── Spending overview ───────────────────────────────────────
export function OverviewTracker() {
  const s = useApp(); const today = useToday(); const m = useMoney();
  const [period, setPeriod] = useState<'weekly' | 'monthly'>('monthly');
  const [from, to] = periodRange(period, today, s.settings.weekStart);
  const cats = spendingByCategory(s, from, to);
  const total = cats.reduce((a, c) => a + c.amount, 0);
  const max = Math.max(1, ...cats.map((c) => c.amount));
  const months = useMemo(() => Array.from({ length: 6 }, (_, i) => { const d = new Date(today + 'T12:00'); d.setDate(1); d.setMonth(d.getMonth() - (5 - i)); const k = dateKey(d.getTime()).slice(0, 7); return { k, v: s.transactions.filter((t) => t.type === 'expense' && !isSavingsMove(t) && t.date.startsWith(k)).reduce((a, t) => a + t.amount, 0) }; }), [s.transactions, today]);
  const mmax = Math.max(1, ...months.map((x) => x.v));
  return (
    <div>
      <Segmented value={period} onChange={setPeriod} options={[{ value: 'weekly', label: 'This week' }, { value: 'monthly', label: 'This month' }]} />
      <Card className="mt-3"><div className="text-sm text-muted">Spent</div><div className="font-display text-3xl font-semibold">{m(total)}</div></Card>
      <Section title="By category">
        {cats.length ? <Card><div className="space-y-2.5">{cats.map((c) => (
          <div key={c.category}><div className="flex justify-between text-sm font-semibold"><span>{c.category}</span><span className="tabular-nums">{m(c.amount)} <span className="text-muted">· {Math.round(c.amount / total * 100)}%</span></span></div>
            <div className="h-3 mt-1 rounded-full bg-surface2 overflow-hidden"><div className="h-full rounded-full bg-accent" style={{ width: `${c.amount / max * 100}%` }} /></div></div>
        ))}</div></Card> : <Empty icon="🌱" title="No spending yet" />}
      </Section>
      <Section title="Last 6 months">
        <Card>
          <div className="flex items-end gap-2 h-36">{months.map((x) => <div key={x.k} className="flex-1 flex flex-col items-center justify-end h-full gap-1" title={`${x.k}: ${m(x.v)}`}><span className="text-[10px] text-muted tabular-nums">{x.v ? m(x.v) : ''}</span><div className="w-full rounded-t-md bg-accent/70" style={{ height: `${Math.max(2, x.v / mmax * 100)}%` }} /></div>)}</div>
          <div className="flex gap-2 mt-1">{months.map((x) => <span key={x.k} className="flex-1 text-center text-xs text-muted">{new Date(x.k + '-15T12:00').toLocaleDateString(undefined, { month: 'short' })}</span>)}</div>
        </Card>
      </Section>
    </div>
  );
}

// ── Safe to spend ───────────────────────────────────────────
export function SafeTracker() {
  const s = useApp(); const today = useToday(); const m = useMoney();
  const r = safeToSpend(s, today);
  const [bal, setBal] = useState(Math.round(availableFunds(s) * 100) / 100);
  const sym = currencySymbol(s.finance.currency);
  return (
    <div>
      <Card className={cx('text-center', r.safe < 0 ? '!border-bad/50' : '!border-good/50')}>
        <div className="text-sm text-muted">Safe to spend until {relLower(r.until, today)}</div>
        <div className={cx('font-display text-5xl font-semibold mt-1', r.safe < 0 && 'text-bad')}>{m(r.safe)}</div>
        <div className="text-sm text-muted mt-1">≈ {m(Math.max(0, r.perDay))} a day for {r.days} days</div>
      </Card>
      <Section title="How it’s worked out">
        <Card className="text-sm space-y-1.5">
          <div className="flex justify-between"><span>Available now</span><b className="tabular-nums">{m(r.available)}</b></div>
          <div className="flex justify-between"><span>− Bills & renewals before {fmtDate(r.until)}</span><b className="tabular-nums">{m(r.committed)}</b></div>
          <div className="flex justify-between"><span>− Safety buffer</span><b className="tabular-nums">{m(r.buffer)}</b></div>
          <div className="flex justify-between border-t-2 border-line pt-1.5"><span className="font-bold">= Safe to spend</span><b className="tabular-nums">{m(r.safe)}</b></div>
          <p className="text-xs text-muted pt-1">An estimate, not financial advice. “Available now” is the balance you entered, plus income and minus expenses you’ve logged since.</p>
        </Card>
      </Section>
      {r.items.length > 0 && <Section title="Already spoken for"><ListCard>{r.items.map((c) => <Row key={c.key} title={c.label} sub={relDay(c.date, today)} right={<b className="tabular-nums">{m(c.amount)}</b>} />)}</ListCard></Section>}
      <Section title="Your numbers">
        <Card>
          <Field label="Current balance (all spending accounts)"><NumberInput value={bal} prefix={sym} min={-1e9} onChange={setBal} /></Field>
          <Button size="sm" variant="primary" onClick={() => act(A.setBalance, bal)}>Update balance</Button>
          <Field label="Next payday"><input type="date" value={s.finance.nextPayday ?? ''} onChange={(e) => act(A.updateFinance, { nextPayday: e.target.value || undefined })} /></Field>
          <Field label="Safety buffer"><NumberInput value={s.finance.buffer} prefix={sym} onChange={(buffer) => act(A.updateFinance, { buffer })} /></Field>
          <Field label="Currency"><select value={s.finance.currency} onChange={(e) => act(A.updateFinance, { currency: e.target.value })}>{['USD', 'NGN', 'GBP', 'EUR', 'CAD', 'AUD', 'GHS', 'KES', 'ZAR', 'INR', 'JPY'].map((c) => <option key={c}>{c}</option>)}</select></Field>
        </Card>
      </Section>
    </div>
  );
}
