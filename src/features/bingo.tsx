// Personal bingo cards: squares can be anything, or linked to a goal so
// they tick themselves when the goal is done. Lines and full cards can
// carry a reward; finished cards are archived as memories.
import { useEffect, useState } from 'react';
import type { AppState, BingoCard, BingoSquare } from '../core/types';
import { act, toast, useApp } from '../store/store';
import { dateKey } from '../core/time';
import { uid } from '../core/ids';
import { Button, Card, Section, Sheet, cx } from '../ui/kit';

/** Completed rows, columns and diagonals. */
export function lines(c: BingoCard): number {
  const n = c.size; const d = (i: number) => c.squares[i]?.done || c.squares[i]?.free;
  let k = 0;
  for (let r = 0; r < n; r++) if ([...Array(n).keys()].every((x) => d(r * n + x))) k++;
  for (let col = 0; col < n; col++) if ([...Array(n).keys()].every((x) => d(x * n + col))) k++;
  if ([...Array(n).keys()].every((x) => d(x * n + x))) k++;
  if ([...Array(n).keys()].every((x) => d(x * n + (n - 1 - x)))) k++;
  return k;
}
export function newCard(title: string, size: 3 | 4 | 5, period?: string): BingoCard {
  const squares: BingoSquare[] = Array.from({ length: size * size }, (_, i) => ({ id: uid('bq'), text: '', free: size % 2 === 1 && i === Math.floor((size * size) / 2) }));
  return { id: uid('bc'), title, size, period, squares, createdAt: Date.now() };
}

/** Ticks squares linked to goals that are done. Mounted once. */
export function BingoWatcher() {
  const s = useApp();
  useEffect(() => {
    const done = new Set((s.goals ?? []).filter((g) => g.status === 'done').map((g) => g.id));
    const hit = (s.bingo ?? []).some((c) => c.squares.some((q) => q.goalId && done.has(q.goalId) && !q.done));
    if (hit) act((st: AppState) => { for (const c of st.bingo ?? []) for (const q of c.squares) if (q.goalId && done.has(q.goalId) && !q.done) { q.done = true; q.doneOn = dateKey(Date.now()); } });
  }, [s.goals, s.bingo]);
  return null;
}

export function BingoTracker() {
  const s = useApp(); const cards = s.bingo ?? [];
  const [open, setOpen] = useState<string | null>(cards.find((c) => !c.archived)?.id ?? null);
  const [sq, setSq] = useState<string | null>(null); const [editing, setEditing] = useState(false);
  const card = cards.find((c) => c.id === open);
  const set = (f: (c: BingoCard) => void) => card && act((st: AppState) => { const c = st.bingo?.find((x) => x.id === card.id); if (c) f(c); });
  const toggle = (q: BingoSquare) => {
    if (!card) return;
    const before = lines(card);
    set((c) => { const x = c.squares.find((y) => y.id === q.id); if (x && !x.free) { x.done = !x.done; x.doneOn = x.done ? dateKey(Date.now()) : undefined; } });
    const after = lines({ ...card, squares: card.squares.map((y) => (y.id === q.id ? { ...y, done: !y.done } : y)) });
    if (after > before) toast(card.squares.every((y) => y.done || y.free || y.id === q.id) ? `🎉 FULL CARD!${card.reward ? ` Reward: ${card.reward}` : ''}` : `BINGO! ${after} line${after > 1 ? 's' : ''}${card.reward ? ` · ${card.reward}` : ''}`, 'good');
  };
  const square = card?.squares.find((x) => x.id === sq);
  return (
    <div>
      <h2 className="text-3xl"><span className="serif-italic">Bingo</span></h2>
      <p className="text-muted text-sm mt-1">A card of things you want to do, try or see happen. Link a square to a goal and it ticks itself.</p>
      <div className="flex gap-2 mt-3 overflow-x-auto no-scrollbar">
        {cards.filter((c) => !c.archived).map((c) => <button key={c.id} type="button" aria-pressed={open === c.id} onClick={() => setOpen(c.id)} className={cx('shrink-0 rounded-full border-2 px-3 min-h-9 text-sm font-bold', open === c.id ? 'bg-accent text-accentInk border-accent' : 'border-line')}>{c.title}</button>)}
        <button type="button" onClick={() => { const y = new Date().getFullYear() + (new Date().getMonth() === 11 ? 1 : 0); const c = newCard(`${y} bingo`, 5, String(y)); act((st: AppState) => { (st.bingo ??= []).unshift(c); }); setOpen(c.id); setEditing(true); }} className="shrink-0 rounded-full border-2 border-dashed border-line px-3 min-h-9 text-sm font-bold">+ New card</button>
      </div>
      {card ? (<>
        <div className="flex items-center gap-2 mt-3">
          {editing ? <input value={card.title} onChange={(e) => set((c) => { c.title = e.target.value; })} aria-label="Card name" className="flex-1 font-bold" /> : <div className="flex-1 font-bold">{card.title} <span className="text-muted text-sm font-semibold">· {lines(card)} line{lines(card) === 1 ? '' : 's'}</span></div>}
          <Button size="sm" onClick={() => setEditing(!editing)}>{editing ? 'Done editing' : 'Edit squares'}</Button>
        </div>
        {editing && <div className="flex gap-2 mt-2">{([3, 4, 5] as const).map((n) => <button key={n} type="button" aria-pressed={card.size === n} onClick={() => { if (n !== card.size && confirm('Change size? Squares will be reset.')) { const fresh = newCard(card.title, n, card.period); set((c) => { c.size = n; c.squares = fresh.squares; }); } }} className={cx('rounded-xl border-2 px-3 min-h-9 text-sm font-bold', card.size === n ? 'border-accent text-accent' : 'border-line')}>{n}×{n}</button>)}</div>}
        <div className="grid gap-1 mt-3" style={{ gridTemplateColumns: `repeat(${card.size}, minmax(0, 1fr))` }}>
          {card.squares.map((q) => (
            <button key={q.id} type="button" onClick={() => (editing || !q.text ? setSq(q.id) : toggle(q))} aria-pressed={!!q.done}
              className={cx('aspect-square rounded-lg border-2 p-1 text-[10px] leading-tight font-semibold overflow-hidden flex items-center justify-center text-center', q.free ? 'bg-accent/15 border-accent/40' : q.done ? 'bg-accent text-accentInk border-accent' : 'bg-surface border-line')}>
              {q.free ? 'FREE' : q.text || <span className="text-muted">+</span>}{q.goalId && !q.free ? ' 🎯' : ''}
            </button>))}
        </div>
        <p className="text-xs text-muted mt-1">{editing ? 'Tap a square to write in it.' : 'Tap a square to tick it. Tap an empty one to fill it in.'}</p>
        <Section title="Reward">
          <input value={card.reward ?? ''} onChange={(e) => set((c) => { c.reward = e.target.value; })} placeholder="For a line / full card…" aria-label="Reward" className="w-full" />
        </Section>
        <Button block className="mt-3" onClick={() => { set((c) => { c.archived = true; }); setOpen(null); toast('Card archived as a memory', 'good'); }}>Archive this card</Button>
      </>) : <Card className="mt-3"><p className="text-sm text-muted">No card yet. Make one for the year, a month, a season or a challenge.</p></Card>}
      {cards.some((c) => c.archived) && <Section title="Archived cards">{cards.filter((c) => c.archived).map((c) => <div key={c.id} className="text-sm py-1">{c.title} · {c.squares.filter((q) => q.done).length}/{c.squares.length} done · {lines(c)} lines</div>)}</Section>}

      <Sheet open={!!square} onClose={() => setSq(null)} title="Square">
        {square && card && (<>
          <textarea rows={2} autoFocus value={square.text} onChange={(e) => set((c) => { const x = c.squares.find((y) => y.id === square.id); if (x) { x.text = e.target.value; x.free = false; } })} placeholder="e.g. Try a pottery class" className="w-full" aria-label="Square" />
          <label className="block text-sm font-bold mt-2">Link to a goal<select value={square.goalId ?? ''} onChange={(e) => set((c) => { const x = c.squares.find((y) => y.id === square.id); if (x) x.goalId = e.target.value || undefined; })}><option value="">None</option>{(s.goals ?? []).map((g) => <option key={g.id} value={g.id}>{g.icon} {g.title}</option>)}</select></label>
          <textarea rows={2} value={square.note ?? ''} onChange={(e) => set((c) => { const x = c.squares.find((y) => y.id === square.id); if (x) x.note = e.target.value; })} placeholder="Note" className="w-full mt-2" aria-label="Note" />
          <div className="grid grid-cols-2 gap-2 mt-3">
            <Button variant="primary" onClick={() => { if (square.text) toggle(square); setSq(null); }}>{square.done ? 'Untick' : 'Tick it'}</Button>
            <Button onClick={() => { set((c) => { const x = c.squares.find((y) => y.id === square.id); if (x) { x.free = !x.free; x.text = ''; } }); setSq(null); }}>{square.free ? 'Not free' : 'Make free space'}</Button>
          </div>
        </>)}
      </Sheet>
    </div>
  );
}
