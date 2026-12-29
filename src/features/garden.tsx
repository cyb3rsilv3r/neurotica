// Fruits of your labour: every habit is a plant in the window box.
// Each check-in grows it. It sprouts, gets leafy, flowers, then bears
// fruit you can pick. Missed days pause growth; nothing ever wilts or dies.
import { useState } from 'react';
import type { AppState, Habit } from '../core/types';
import { act, toast, useApp } from '../store/store';
import * as A from '../core/actions';
import { useToday } from './planning';
import { occursOn } from '../core/schedule';
import { Button, Card, Empty, Section, Sheet, cx } from '../ui/kit';

export const FRUITS: Record<string, { emoji: string; name: string; color: string; leaf: string }> = {
  strawberry: { emoji: '🍓', name: 'Strawberries', color: '#e0445b', leaf: '#5e9b4e' },
  lemon: { emoji: '🍋', name: 'Lemons', color: '#f2cf3a', leaf: '#4f8a4a' },
  tomato: { emoji: '🍅', name: 'Tomatoes', color: '#e5533c', leaf: '#5a9246' },
  blueberry: { emoji: '🫐', name: 'Blueberries', color: '#4f5fb8', leaf: '#4e8657' },
  cherry: { emoji: '🍒', name: 'Cherries', color: '#b8223f', leaf: '#5b8f45' },
  orange: { emoji: '🍊', name: 'Oranges', color: '#f08a2c', leaf: '#4a8648' },
  peach: { emoji: '🍑', name: 'Peaches', color: '#f4a07a', leaf: '#63984c' },
  pepper: { emoji: '🌶️', name: 'Chillies', color: '#d6332e', leaf: '#4e8f40' },
};
const KEYS = Object.keys(FRUITS);
/** Check-ins needed to reach each stage: seed, sprout, seedling, leafy, flowering, fruiting. */
export const STAGES = [0, 1, 3, 6, 10, 14] as const;
export const STAGE_NAMES = ['Seed', 'Sprout', 'Seedling', 'Leafy', 'Flowering', 'Fruiting'];
const PER_FRUIT = 2; // a new fruit every 2 check-ins once it's fruiting

export function fruitOf(s: AppState, h: Habit) {
  const k = s.garden?.fruit?.[h.id];
  if (k && FRUITS[k]) return k;
  let n = 0; for (const c of h.id) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  return KEYS[n % KEYS.length];
}
export function growth(s: AppState, h: Habit) {
  const pre = `habit:${h.id}@`;
  let done = 0; for (const k in s.completions) if (k.startsWith(pre)) done++;
  let stage = 0; for (let i = 0; i < STAGES.length; i++) if (done >= STAGES[i]) stage = i;
  const grown = stage === 5 ? 1 + Math.floor((done - STAGES[5]) / PER_FRUIT) : 0;
  const picked = Math.min(grown, s.garden?.picked?.[h.id] ?? 0);
  const next = stage < 5 ? STAGES[stage + 1] - done : PER_FRUIT - ((done - STAGES[5]) % PER_FRUIT);
  return { done, stage, ripe: grown - picked, picked, next };
}
export function basket(s: AppState) {
  const out: Record<string, number> = {};
  for (const h of s.habits) { const n = growth(s, h).picked; if (n) { const f = fruitOf(s, h); out[f] = (out[f] ?? 0) + n; } }
  return out;
}

/** One plant, drawn at a stage. Viewbox 100×140; it sits in a pot or window box. */
export function Plant({ stage, fruit, ripe, className, onClick, label }: { stage: number; fruit: string; ripe: number; className?: string; onClick?: () => void; label?: string }) {
  const f = FRUITS[fruit] ?? FRUITS.strawberry;
  const h = [6, 26, 48, 74, 96, 110][stage];
  const top = 140 - h;
  const leaves: [number, number, number][] = [[50, 128, -40], [50, 128, 40], [50, 112, -55], [50, 104, 50], [50, 92, -35], [50, 82, 40], [50, 70, -50], [50, 60, 45], [50, 50, -30], [50, 42, 35]];
  const nLeaves = [0, 2, 4, 6, 8, 10][stage];
  const spots: [number, number][] = [[30, 70], [70, 64], [38, 92], [64, 88], [24, 104], [76, 100]];
  const svg = (
    <svg viewBox="0 0 100 140" preserveAspectRatio="xMidYMax meet" className={cx('overflow-visible', !onClick && className)} aria-hidden>
      {stage === 0 ? <ellipse cx="50" cy="134" rx="7" ry="4" fill="#8a5a3c" /> : <>
        <path d={`M50 140 C 48 ${140 - h * .5}, 53 ${140 - h * .7}, 50 ${top}`} stroke={f.leaf} strokeWidth={stage > 2 ? 4 : 3} fill="none" strokeLinecap="round" />
        {leaves.slice(0, nLeaves).filter(([, y]) => y >= top).map(([x, y, a], i) => (
          <ellipse key={i} cx={x + (a < 0 ? -9 : 9)} cy={y} rx="11" ry="5.5" fill={f.leaf} opacity={.92} transform={`rotate(${a} ${x} ${y})`} />
        ))}
        {stage === 1 && <><ellipse cx="44" cy={top + 4} rx="7" ry="3.5" fill={f.leaf} transform={`rotate(-30 50 ${top + 4})`} /><ellipse cx="56" cy={top + 4} rx="7" ry="3.5" fill={f.leaf} transform={`rotate(30 50 ${top + 4})`} /></>}
        {stage >= 4 && [[50, top], [32, top + 30], [68, top + 26]].map(([x, y], i) => (
          <g key={i}>{[0, 72, 144, 216, 288].map((r) => <ellipse key={r} cx={x} cy={y - 4} rx="2.6" ry="4.2" fill="#fff6f0" transform={`rotate(${r} ${x} ${y})`} />)}<circle cx={x} cy={y} r="2.4" fill="#f2c94c" /></g>
        ))}
        {stage === 5 && spots.slice(0, Math.min(6, ripe)).map(([x, y], i) => (
          <g key={i} className="fruit-pop" style={{ animationDelay: `${i * 0.12}s` }}>
            <circle cx={x} cy={y} r="7.5" fill={f.color} stroke="rgb(0 0 0 / .2)" strokeWidth="1" />
            <circle cx={x - 2.5} cy={y - 2.5} r="2" fill="#fff" opacity=".55" />
            <path d={`M${x} ${y - 7}l-3-4M${x} ${y - 7}l3-4`} stroke={f.leaf} strokeWidth="1.6" strokeLinecap="round" />
          </g>
        ))}
      </>}
    </svg>
  );
  return onClick ? <button type="button" onClick={onClick} aria-label={label} className={cx('block', className)}>{svg}</button> : svg;
}

/** The plants as they appear in the bedroom window box. */
export function WindowGarden({ s }: { s: AppState }) {
  const hs = s.habits.filter((h) => !h.archived).slice(0, 5);
  if (!hs.length) return null;
  return (
    <div className="absolute inset-0 flex items-end gap-[2%] px-[2%] pointer-events-none">
      {hs.map((h) => { const g = growth(s, h); return <Plant key={h.id} stage={g.stage} fruit={fruitOf(s, h)} ripe={g.ripe} className="h-full flex-1 min-w-0" />; })}
    </div>
  );
}

export function GardenTracker() {
  const s = useApp(); const today = useToday();
  const [open, setOpen] = useState<string | null>(null);
  const hs = s.habits.filter((h) => !h.archived);
  const b = basket(s);
  const h = hs.find((x) => x.id === open);
  const pick = (hb: Habit) => {
    const g = growth(s, hb);
    if (!g.ripe) return;
    act((st: AppState) => { st.garden ??= { fruit: {}, picked: {} }; st.garden.picked[hb.id] = (st.garden.picked[hb.id] ?? 0) + g.ripe; });
    toast(`Picked ${g.ripe} ${FRUITS[fruitOf(s, hb)].emoji}. That’s yours.`, 'good');
  };
  return (
    <div>
      <h2 className="text-3xl"><span className="serif-italic">Fruits of your labour</span></h2>
      <p className="text-muted text-sm mt-1">Every habit is a plant. Each check-in helps it grow, flower, then fruit. Missed days just pause it. Nothing dies here.</p>

      {!hs.length ? <Empty icon="🌱" title="Nothing planted yet" body="Add a habit and it becomes a seed in your window box." action={<Button variant="primary" onClick={() => act(A.go, { view: 'tracker', cat: 'routines', tracker: 'habits' })}>Add a habit</Button>} /> : <>
        <div className="mt-4 rounded-3xl border-2 border-line overflow-hidden" style={{ background: 'linear-gradient(#cfe4f1, #eef1ee 70%, #6f9a6a 70%, #5c8558)' }}>
          <div className="grid grid-cols-3 gap-x-2 gap-y-1 px-3 pt-4">
            {hs.map((hb) => { const g = growth(s, hb); const f = fruitOf(s, hb); return (
              <div key={hb.id} className="flex flex-col items-center">
                <Plant stage={g.stage} fruit={f} ripe={g.ripe} className="h-28 w-20" onClick={() => setOpen(hb.id)} label={`${hb.name}: ${STAGE_NAMES[g.stage]}${g.ripe ? `, ${g.ripe} ripe` : ''}`} />
                <div className="-mt-1 h-4 w-20 rounded-b-xl bg-[#c96f52] border-t-4 border-[#d9825f]" aria-hidden />
                <div className="text-xs font-bold text-center mt-1 truncate w-full" style={{ color: '#2a1a1d' }}>{hb.icon} {hb.name}</div>
                {g.ripe > 0 && <div className="text-[11px] font-bold" style={{ color: '#8c223a' }}>{g.ripe} ripe!</div>}
              </div>); })}
          </div>
          <div className="h-3" />
        </div>
        <p className="text-xs text-muted mt-2">Tap a plant to look after it.</p>

        <Section title="Your basket">
          <Card>{Object.keys(b).length ? <div className="flex flex-wrap gap-3">{Object.entries(b).map(([k, n]) => <span key={k} className="text-lg font-bold">{FRUITS[k].emoji} {n}</span>)}</div> : <p className="text-sm text-muted">Pick ripe fruit and it lands here. Proof you showed up.</p>}</Card>
        </Section>
      </>}

      <Sheet open={!!h} onClose={() => setOpen(null)} title={h ? `${h.icon} ${h.name}` : ''}>
        {h && (() => { const g = growth(s, h); const f = fruitOf(s, h); const due = occursOn(h.schedule, today); const doneToday = !!s.completions[`habit:${h.id}@${today}`]; return (
          <div>
            <div className="flex items-center gap-3">
              <Plant stage={g.stage} fruit={f} ripe={g.ripe} className="h-32 w-24 shrink-0" />
              <div className="text-sm">
                <div className="font-bold text-base">{STAGE_NAMES[g.stage]}</div>
                <div className="text-muted">{g.done} check-in{g.done === 1 ? '' : 's'} so far</div>
                <div>{g.stage < 5 ? `${g.next} more to ${STAGE_NAMES[g.stage + 1].toLowerCase()}` : `Next ${FRUITS[f].emoji} in ${g.next} check-in${g.next === 1 ? '' : 's'}`}</div>
                {g.picked > 0 && <div className="text-muted">Picked so far: {FRUITS[f].emoji} {g.picked}</div>}
              </div>
            </div>
            <div className="grid gap-2 mt-4">
              {due && <Button variant={doneToday ? 'ghost' : 'primary'} onClick={() => act(A.toggleKey, `habit:${h.id}@${today}`, !doneToday)}>{doneToday ? 'Done today ✓ (tap to undo)' : 'Did it today'}</Button>}
              {g.ripe > 0 && <Button variant="primary" onClick={() => pick(h)}>Pick {g.ripe} {FRUITS[f].emoji}</Button>}
            </div>
            <Section title="What does it grow?">
              <div className="grid grid-cols-4 gap-2">{KEYS.map((k) => (
                <button key={k} type="button" aria-pressed={k === f} onClick={() => act((st: AppState) => { st.garden ??= { fruit: {}, picked: {} }; st.garden.fruit[h.id] = k; })}
                  className={cx('rounded-2xl border-2 min-h-14 text-2xl', k === f ? 'border-accent bg-accent/10' : 'border-line')} aria-label={FRUITS[k].name}>{FRUITS[k].emoji}</button>))}
              </div>
            </Section>
          </div>); })()}
      </Sheet>
    </div>
  );
}
