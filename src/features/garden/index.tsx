// Habit garden + harvest fridge screens. The plant drawing is a simple
// placeholder (SVG + emoji) that takes the same data the final artwork will.
import { useEffect, useState } from 'react';
import type { AppState, Habit } from '../../core/types';
import { act, toast, useApp } from '../../store/store';
import * as A from '../../core/actions';
import * as C from '../../core/commands';
import { dateKey } from '../../core/time';
import { occursOn } from '../../core/schedule';
import { Button, Card, Empty, Section, Sheet, cx } from '../../ui/kit';
import { PERIODS, PRODUCE, applyHarvests, baskets, cfgOf, growthOf, setPlant, type Branch, type Kind } from './model';

export { growthOf };

/** Records new harvests whenever check-ins change. Mounted once. */
export function GardenWatcher() {
  const s = useApp();
  useEffect(() => { act((st: AppState) => applyHarvests(st)); }, [s.completions, s.habits]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

/** Placeholder plant: a stem with branches; leaves green or brown; produce on finished branches. */
export function Plant({ branches, produce, perBranch, className, paused }: { branches: Branch[]; produce: string; perBranch: number; className?: string; paused?: boolean }) {
  const P = PRODUCE[produce] ?? PRODUCE.strawberry;
  const shown = branches.slice(-6);
  const H = 40 + shown.length * 26;
  return (
    <svg viewBox={`0 0 120 ${Math.max(90, H + 10)}`} preserveAspectRatio="xMidYMax meet" className={cx('overflow-visible', className, paused && 'opacity-60')} aria-hidden>
      <path d={`M60 ${Math.max(90, H + 10)} C 58 ${H * 0.6}, 62 ${H * 0.3}, 60 ${Math.max(90, H + 10) - H}`} stroke={P.leaf} strokeWidth="4" fill="none" strokeLinecap="round" />
      {!shown.length && <ellipse cx="60" cy={Math.max(90, H + 10) - 4} rx="7" ry="4" fill="#8a5a3c" />}
      {shown.map((b, i) => {
        const base = Math.max(90, H + 10) - 22 - i * 26; const dir = i % 2 ? -1 : 1;
        const tipX = 60 + dir * 42; const tipY = base - 12;
        const leaves = [...Array(b.healthy).fill(P.leaf), ...Array(b.brown).fill('#9a6b3f')] as string[];
        return (
          <g key={i}>
            <path d={`M60 ${base} Q ${60 + dir * 20} ${base - 2}, ${tipX} ${tipY}`} stroke={P.leaf} strokeWidth="2.5" fill="none" strokeLinecap="round" />
            {leaves.slice(0, perBranch).map((c, j) => { const t = (j + 1) / (perBranch + 1); const x = 60 + dir * 42 * t; const y = base - 12 * t - (j % 2 ? 6 : -4); return <ellipse key={j} cx={x} cy={y} rx="5" ry="2.6" fill={c} transform={`rotate(${dir * (j % 2 ? -30 : 30)} ${x} ${y})`} />; })}
            {b.produce && <text x={tipX} y={tipY + 5} fontSize="15" textAnchor="middle" className="fruit-pop">{P.emoji}</text>}
          </g>
        );
      })}
    </svg>
  );
}

/** The plants in the bedroom window box. */
export function WindowGarden({ s }: { s: AppState }) {
  const hs = s.habits.filter((h) => !h.archived).slice(0, 5);
  if (!hs.length) return null;
  return (
    <div className="absolute inset-0 flex items-end gap-[2%] px-[2%] pointer-events-none">
      {hs.map((h) => { const c = cfgOf(h, s); const g = growthOf(h, s); return <Plant key={h.id} branches={g.branches} produce={c.produce} perBranch={c.perBranch} paused={g.paused} className="h-full flex-1 min-w-0" />; })}
    </div>
  );
}

export function GardenTracker() {
  const s = useApp(); const [open, setOpen] = useState<string | null>(null); const [newName, setNewName] = useState('');
  const hs = s.habits.filter((h) => !h.archived);
  const h = hs.find((x) => x.id === open);
  return (
    <div>
      <h2 className="text-3xl"><span className="serif-italic">Fruits of your labour</span></h2>
      <p className="text-muted text-sm mt-1">Each habit is a plant. Every check-in grows a leaf; {7} healthy leaves make a branch bear fruit, and that goes in your harvest fridge for good. Missing days browns leaves, but coming back heals them. Rest days and pauses don’t count against you.</p>
      {!hs.length ? <Empty icon="🌱" title="Nothing planted yet" body="Add a habit below and it becomes a seed in your window box." /> : (
        <div className="grid grid-cols-2 gap-2 mt-3">
          {hs.map((hb) => { const c = cfgOf(hb, s); const g = growthOf(hb, s); const P = PRODUCE[c.produce]; const cur = g.branches[g.branches.length - 1]; const fruits = g.branches.filter((b) => b.produce).length; return (
            <button key={hb.id} type="button" onClick={() => setOpen(hb.id)} className="rounded-2xl border-2 border-line bg-surface p-2 text-left">
              <div className="h-36 rounded-xl" style={{ background: 'linear-gradient(#d3e6f2, #eef2ee 80%, #c96f52 80%)' }}><Plant branches={g.branches} produce={c.produce} perBranch={c.perBranch} paused={g.paused} className="h-full w-full" /></div>
              <div className="font-bold text-sm mt-1 truncate">{P.emoji} {hb.name}</div>
              <div className="text-xs text-muted">{g.paused ? 'Paused 💤' : !g.branches.length ? 'Seed' : `${fruits} ${P.kind === 'flower' ? 'in bloom' : 'ripe'} · branch ${cur?.done ? 'done' : `${cur?.healthy ?? 0}/${c.perBranch}`}`}{cur && cur.brown ? ` · ${cur.brown} brown` : ''}</div>
            </button>); })}
        </div>
      )}
      <Section title="Plant a new habit">
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (newName.trim()) { const r = C.createHabit({ name: newName.trim() }); if (r.ok && r.id) setOpen(r.id); setNewName(''); } }}>
          <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="e.g. Stretch, Read 10 pages" aria-label="New habit" className="flex-1" /><Button type="submit" variant="primary">Plant</Button>
        </form>
      </Section>
      <Button block className="mt-3" onClick={() => act(A.go, { view: 'tracker', cat: 'plant', tracker: 'fridge' })}>🧊 Open the harvest fridge</Button>
      {h && <PlantSheet h={h} onClose={() => setOpen(null)} />}
    </div>
  );
}

function PlantSheet({ h, onClose }: { h: Habit; onClose: () => void }) {
  const s = useApp(); const c = cfgOf(h, s); const g = growthOf(h, s); const today = dateKey(Date.now());
  const used = new Set(s.habits.filter((x) => !x.archived && x.id !== h.id).map((x) => cfgOf(x, s).produce));
  const due = occursOn(h.schedule, today); const done = !!s.completions[`habit:${h.id}@${today}`];
  const [kind, setKind] = useState<Kind>(PRODUCE[c.produce]?.kind ?? 'fruit');
  return (
    <Sheet open onClose={onClose} title={`${PRODUCE[c.produce].emoji} ${h.name}`} wide>
      <div className="h-48 rounded-2xl" style={{ background: 'linear-gradient(#d3e6f2, #eef2ee 82%, #c96f52 82%)' }}><Plant branches={g.branches} produce={c.produce} perBranch={c.perBranch} paused={g.paused} className="h-full w-full" /></div>
      <div className="grid gap-2 mt-3">
        {due && !g.paused && <Button variant={done ? 'ghost' : 'primary'} onClick={() => act(A.toggleKey, `habit:${h.id}@${today}`, !done)}>{done ? 'Done today ✓ (tap to undo)' : 'Did it today'}</Button>}
        {!due && !g.paused && <p className="text-sm text-muted text-center">Rest day today. Nothing to do. 🌿</p>}
        <Button onClick={() => { setPlant(h.id, { pauses: g.paused ? c.pauses.map((p) => (!p.to || p.to >= today ? { ...p, to: dateKey(Date.now() - 86_400_000) } : p)) : [...c.pauses, { from: today }] }); toast(g.paused ? 'Growing again 🌱' : 'Paused. Missed days won’t count.', 'good'); }}>{g.paused ? 'Resume this habit' : 'Pause (holiday, sick, busy…)'}</Button>
      </div>
      <Section title="What does it grow?">
        <div className="grid grid-cols-3 gap-1.5 mb-2">{(['fruit', 'veg', 'flower'] as Kind[]).map((k) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={cx('rounded-xl border-2 min-h-9 text-sm font-bold capitalize', kind === k ? 'border-accent text-accent' : 'border-line')}>{k === 'veg' ? 'Veg' : k === 'flower' ? 'Flowers' : 'Fruit'}</button>)}</div>
        <div className="grid grid-cols-6 gap-1.5">{Object.entries(PRODUCE).filter(([, p]) => p.kind === kind).map(([k, p]) => (
          <button key={k} type="button" disabled={used.has(k)} aria-pressed={c.produce === k} aria-label={`${p.name}${used.has(k) ? ' (used by another habit)' : ''}`} onClick={() => setPlant(h.id, { produce: k })}
            className={cx('rounded-xl border-2 aspect-square text-2xl disabled:opacity-25', c.produce === k ? 'border-accent bg-accent/10' : 'border-line')}>{p.emoji}</button>))}</div>
        <p className="text-xs text-muted mt-1">Each habit grows something different, so you can tell them apart.</p>
      </Section>
      <Section title="Growing rules">
        <label className="flex items-center justify-between text-sm font-bold">Leaves per branch<select value={c.perBranch} onChange={(e) => setPlant(h.id, { perBranch: Number(e.target.value) })} className="!w-auto">{[3, 4, 5, 6, 7, 10, 14, 21, 30].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
        <label className="flex items-center justify-between text-sm font-bold mt-2">Growing season<select value={c.period} onChange={(e) => setPlant(h.id, { period: e.target.value as never, start: today })} className="!w-auto">{PERIODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        <p className="text-xs text-muted mt-1">When a season ends, the plant starts again from a seed. Everything you harvested stays in the fridge.</p>
        <p className="text-xs text-muted mt-2">How often: {h.schedule.rec.kind === 'daily' ? 'every day' : h.schedule.rec.kind === 'weekly' ? `on ${h.schedule.rec.days.map((d) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d]).join(', ')}` : h.schedule.rec.kind}. Change it in Alarm clock → Habits.</p>
      </Section>
    </Sheet>
  );
}

/** The harvest fridge: monthly baskets of everything you've grown. Positive only. */
export function FridgeTracker() {
  const s = useApp(); const list = baskets(s); const [open, setOpen] = useState<string | null>(null);
  const isFlower = (p: string) => PRODUCE[p]?.kind === 'flower';
  const food = list.map((b) => ({ ...b, items: b.items.filter((x) => !isFlower(x.produce)) })).filter((b) => b.items.length);
  const flowers = list.map((b) => ({ ...b, items: b.items.filter((x) => isFlower(x.produce)) })).filter((b) => b.items.length);
  const label = (m: string) => new Date(`${m}-01T12:00:00`).toLocaleDateString([], { month: 'long', year: 'numeric' });
  const sel = list.find((b) => b.month === open);
  const count = (items: { produce: string; habitId: string }[]) => Object.values(items.reduce<Record<string, { produce: string; habitId: string; n: number }>>((a, x) => { const k = `${x.produce}|${x.habitId}`; (a[k] ??= { ...x, n: 0 }).n++; return a; }, {}));
  return (
    <div>
      <h2 className="text-3xl"><span className="serif-italic">Harvest fridge</span></h2>
      <p className="text-muted text-sm mt-1">Everything your habits have grown. It only ever fills up: nothing here goes off or gets taken away.</p>
      <div className="mt-3 rounded-3xl border-4 border-[#d8dde3] bg-gradient-to-b from-[#f4f7fa] to-[#e6ecf1] p-3 min-h-40">
        {food.length ? <div className="grid grid-cols-2 gap-2">{food.map((b) => (
          <button key={b.month} type="button" onClick={() => setOpen(b.month)} className="rounded-2xl bg-white/80 border-2 border-[#d8dde3] p-2 text-left">
            <div className="text-2xl leading-tight">🧺 {[...new Set(b.items.map((x) => PRODUCE[x.produce]?.emoji))].slice(0, 4).join('')}</div>
            <div className="text-sm font-bold" style={{ color: '#2a1a1d' }}>{label(b.month)}</div>
            <div className="text-xs" style={{ color: '#6b5a56' }}>{b.items.length} item{b.items.length > 1 ? 's' : ''}</div>
          </button>))}</div>
          : <p className="text-sm text-center py-8" style={{ color: '#6b5a56' }}>Empty for now. Your first finished branch goes in here. 🍓</p>}
      </div>
      {flowers.length > 0 && <Section title="Pressed flowers">
        <div className="grid grid-cols-3 gap-2">{flowers.map((b) => (
          <button key={b.month} type="button" onClick={() => setOpen(b.month)} className="aspect-[3/4] rounded-lg border-[6px] border-[#b98a62] bg-[#fbf6ee] p-1 flex flex-col items-center justify-center shadow">
            <div className="text-2xl">{[...new Set(b.items.map((x) => PRODUCE[x.produce]?.emoji))].slice(0, 3).join('')}</div>
            <div className="text-[10px] font-bold mt-1" style={{ color: '#2a1a1d' }}>{label(b.month)}</div>
          </button>))}</div>
      </Section>}
      <Sheet open={!!sel} onClose={() => setOpen(null)} title={sel ? label(sel.month) : ''}>
        {sel && <div className="space-y-2">{count(sel.items).map((x) => { const hb = s.habits.find((y) => y.id === x.habitId); return (
          <Card key={`${x.produce}${x.habitId}`} className="!p-3 flex items-center gap-3"><span className="text-3xl">{PRODUCE[x.produce]?.emoji}</span><div><div className="font-bold">{x.n} × {PRODUCE[x.produce]?.name}</div><div className="text-xs text-muted">from “{hb?.name ?? 'a habit'}”</div></div></Card>); })}</div>}
      </Sheet>
    </div>
  );
}
