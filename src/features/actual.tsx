// Planned vs actual: what you really did, next to what you planned.
// The plan is never changed by this; actual entries live separately.
import { useState } from 'react';
import { Play, Square, Coffee, Zap } from 'lucide-react';
import type { ActualEntry, AppState, DateKey, HHMM } from '../core/types';
import { act, getState, now as clock, toast, useApp } from '../store/store';
import { uid } from '../core/ids';
import { addDays, dateKey, fmtTime, fromMin, hhmm, toMin } from '../core/time';
import { timelineFor } from '../planner/model';
import { Button, Card, Section, cx } from '../ui/kit';

const day = (s: AppState, d: DateKey) => s.actual?.[d] ?? [];
export const running = (s: AppState = getState()): ActualEntry | undefined => day(s, dateKey(clock())).find((e) => !e.end);
const durMin = (e: ActualEntry, nowMin: number) => Math.max(0, (e.end ? toMin(e.end) : nowMin) - toMin(e.start));

/** Start doing something now (closes whatever was running). */
export function startActivity(title: string, ref?: string, kind: ActualEntry['kind'] = ref ? 'planned' : 'unplanned') {
  const t = dateKey(clock()); const now = hhmm(clock());
  act((s: AppState) => {
    const list = ((s.actual ??= {})[t] ??= []);
    for (const e of list) if (!e.end) e.end = now;
    list.push({ id: uid('ac'), title, start: now, kind, ref });
  });
}
export function stopActivity(note?: string) {
  const t = dateKey(clock()); const now = hhmm(clock());
  act((s: AppState) => { for (const e of s.actual?.[t] ?? []) if (!e.end) { e.end = now; if (note) e.note = note; } });
}
/** Add something after the fact (filling a gap). */
export function logActual(d: DateKey, e: Omit<ActualEntry, 'id'>) {
  act((s: AppState) => { ((s.actual ??= {})[d] ??= []).push({ ...e, id: uid('ac') }); (s.actual[d]).sort((a, b) => a.start.localeCompare(b.start)); });
}
export function removeActual(d: DateKey, id: string) { act((s: AppState) => { if (s.actual?.[d]) s.actual[d] = s.actual[d].filter((x) => x.id !== id); }); }

/** How long tasks really take compared to the plan, over the last two weeks. */
export function estimateRatio(s: AppState = getState()): { ratio: number; n: number } | null {
  const pairs: number[] = []; const t = dateKey(clock());
  for (let i = 0; i < 14; i++) {
    const d = addDays(t, -i);
    for (const e of day(s, d)) {
      if (!e.end || !e.ref?.startsWith('task:')) continue;
      const task = s.tasks.find((x) => x.id === e.ref!.slice(5).split('@')[0]);
      const planned = task?.plan?.dur ?? task?.estMin; const real = durMin(e, 0);
      if (planned && real > 0) pairs.push(real / planned);
    }
  }
  if (pairs.length < 3) return null;
  return { ratio: Math.round((pairs.reduce((a, b) => a + b, 0) / pairs.length) * 10) / 10, n: pairs.length };
}

/** Gaps of 30+ minutes between logged things, within your waking day. */
function gaps(s: AppState, d: DateKey, list: ActualEntry[], nowMin: number): [number, number][] {
  if (!list.length) return [];
  const from = toMin(s.settings.morningTime); const to = d === dateKey(clock()) ? nowMin : toMin(s.settings.nightTime);
  const out: [number, number][] = []; let t = Math.max(from, toMin(list[0].start));
  for (const e of list) { const a = toMin(e.start); if (a - t >= 30) out.push([t, a]); t = Math.max(t, e.end ? toMin(e.end) : nowMin); }
  if (to - t >= 30) out.push([t, to]);
  return out;
}

export function ActualTracker() {
  const s = useApp(); const tf = s.settings.timeFormat;
  const [d, setD] = useState(dateKey(Date.now())); const isToday = d === dateKey(Date.now());
  const [what, setWhat] = useState(''); const [fill, setFill] = useState<{ a: number; b: number; title: string } | null>(null);
  const nowMin = toMin(hhmm(Date.now()));
  const list = [...day(s, d)].sort((a, b) => a.start.localeCompare(b.start));
  const plan = timelineFor(s, d, d).blocks.filter((b) => b.start && b.end && b.kind !== 'external');
  const cur = isToday ? running(s) : undefined;
  const ratio = estimateRatio(s);
  const gp = gaps(s, d, list, nowMin);
  const f = (t: HHMM) => fmtTime(t, tf);
  return (
    <div>
      <h2 className="text-3xl"><span className="serif-italic">What actually happened</span></h2>
      <p className="text-muted text-sm mt-1">Your plan stays as it was. This is the real version, so future plans get more realistic.</p>
      <div className="flex gap-2 mt-3">{[0, -1, -2].map((i) => { const x = addDays(dateKey(Date.now()), i); return <button key={i} type="button" aria-pressed={d === x} onClick={() => setD(x)} className={cx('rounded-full border-2 px-3 min-h-9 text-sm font-bold', d === x ? 'bg-accent text-accentInk border-accent' : 'border-line')}>{i === 0 ? 'Today' : i === -1 ? 'Yesterday' : x.slice(5)}</button>; })}</div>

      {isToday && <Card className="mt-3">
        {cur ? (<>
          <div className="text-xs font-bold uppercase text-muted">Doing now</div>
          <div className="font-bold text-lg">{cur.kind === 'break' ? '☕ ' : ''}{cur.title} <span className="text-muted text-sm font-semibold">· {durMin(cur, nowMin)} min</span></div>
          <div className="grid grid-cols-3 gap-2 mt-2">
            <Button size="sm" variant="primary" onClick={() => { stopActivity(); toast('Stopped', 'good'); }}><Square size={14} /> Stop</Button>
            <Button size="sm" onClick={() => startActivity('Break', undefined, 'break')}><Coffee size={14} /> Break</Button>
            <Button size="sm" onClick={() => startActivity('Interrupted', undefined, 'interruption')}><Zap size={14} /> Interrupted</Button>
          </div>
        </>) : (<>
          <div className="font-bold">What are you doing right now?</div>
          <form className="flex gap-2 mt-2" onSubmit={(e) => { e.preventDefault(); if (what.trim()) { startActivity(what.trim()); setWhat(''); } }}>
            <input value={what} onChange={(e) => setWhat(e.target.value)} placeholder="e.g. scrolling, cooking, reading" aria-label="What you're doing" className="flex-1" />
            <Button type="submit" size="sm" variant="primary"><Play size={14} /> Start</Button>
          </form>
          {plan.filter((b) => toMin(b.end!) > nowMin).slice(0, 4).map((b) => (
            <button key={b.key} type="button" onClick={() => startActivity(b.title, b.key)} className="mt-2 w-full text-left rounded-xl border-2 border-line px-3 min-h-11 text-sm font-semibold flex items-center gap-2"><Play size={14} /> {f(b.start!)} {b.title}</button>
          ))}
        </>)}
      </Card>}

      {ratio && <Card className="mt-3 !bg-accent/10"><div className="text-sm"><b>Planning tip:</b> over the last two weeks your tasks took about <b>{ratio.ratio}×</b> as long as planned ({ratio.n} tasks). {ratio.ratio > 1.15 ? `Try padding estimates by ${Math.round((ratio.ratio - 1) * 100)}%.` : ratio.ratio < 0.85 ? 'You’re faster than you think!' : 'Your estimates are spot on.'}</div></Card>}

      <Section title="Planned vs actual">
        <div className="grid grid-cols-2 gap-2 text-sm">
          <div><div className="text-xs font-bold uppercase text-muted mb-1">Planned</div>
            {plan.length ? plan.map((b) => <div key={b.key} className="rounded-lg border border-line px-2 py-1 mb-1"><span className="text-muted">{f(b.start!)}</span> {b.title}</div>) : <p className="text-muted">Nothing planned.</p>}</div>
          <div><div className="text-xs font-bold uppercase text-muted mb-1">Actual</div>
            {list.length ? list.map((e) => (
              <div key={e.id} className={cx('rounded-lg border px-2 py-1 mb-1', e.kind === 'unplanned' ? 'border-warn' : e.kind === 'break' || e.kind === 'interruption' ? 'border-line border-dashed' : 'border-accent/50')}>
                <span className="text-muted">{f(e.start)}{e.end ? `–${f(e.end)}` : '…'}</span> {e.title}
                {e.kind !== 'planned' && <span className="text-[10px] font-bold text-muted ml-1">{e.kind}</span>}
                <button type="button" aria-label={`Remove ${e.title}`} onClick={() => removeActual(d, e.id)} className="float-right text-muted px-1">✕</button>
              </div>)) : <p className="text-muted">Nothing logged yet. Start something above, or answer check-ins.</p>}</div>
        </div>
      </Section>

      {gp.length > 0 && <Section title="Gaps you can fill in">
        {gp.map(([a, b]) => (
          <div key={a} className="mb-2">
            {fill?.a === a ? (
              <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (fill.title.trim()) { logActual(d, { title: fill.title.trim(), start: fromMin(a), end: fromMin(b), kind: 'unplanned' }); setFill(null); } }}>
                <input autoFocus value={fill.title} onChange={(e) => setFill({ ...fill, title: e.target.value })} placeholder="What were you doing?" aria-label="What happened in this gap" className="flex-1" />
                <Button type="submit" size="sm" variant="primary">Save</Button>
              </form>
            ) : <button type="button" onClick={() => setFill({ a, b, title: '' })} className="w-full text-left rounded-xl border-2 border-dashed border-line px-3 min-h-11 text-sm">{f(fromMin(a))}–{f(fromMin(b))} · <span className="text-accent font-bold">What happened here?</span></button>}
          </div>
        ))}
      </Section>}
    </div>
  );
}
