// Timeline (Structured-style): 24h day, blocks sized by duration,
// drag to move, drag edges to resize, free time shown, and a pull-out
// Inbox drawer with a draggable divider (the timeline resizes, it is
// never covered). Drag from the drawer into a slot to schedule.
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ChevronDown, PanelLeftOpen, PanelLeftClose, Lock, GripVertical } from 'lucide-react';
import { now as clock, useApp, useNow } from '../store/store';
import { addDays, dateKey, fmtTime, fromMin, hhmm, relDay, startOfWeek, toMin, fmtDate } from '../core/time';
import { CheckCircle, cx } from '../ui/kit';
import type { DateKey } from '../core/types';
import { dayMarks, timelineFor, scheduleAt, unschedule, snap, type Item } from './model';
import { dragSource, useAutoScroll, useDrag, useDropTarget } from './dnd';
import { InboxPanel } from './Inbox';
import { toggleDone, undoToast } from './parts';

const PPM = 1.25;               // pixels per minute (75px per hour)
const DAY_MIN = 24 * 60;
const GUTTER = 48;

export function TimelinePanel({ accent, day, setDay, onOpen }: { accent: string; day: DateKey; setDay: (d: DateKey) => void; onOpen: (i: Item) => void }) {
  const s = useApp(); useNow(60_000);
  const today = dateKey(clock());
  const tf = s.settings.timeFormat;
  const [step, setStep] = useState<15 | 30>(() => (Number(localStorage.getItem('sd.snap')) === 30 ? 30 : 15));
  const [drawer, setDrawer] = useState(() => { const v = localStorage.getItem('sd.drawer'); return v ? v === '1' : window.innerWidth >= 900; });
  const [width, setWidth] = useState(() => Number(localStorage.getItem('sd.drawerW')) || Math.round(Math.min(340, window.innerWidth * 0.42)));
  const [details, setDetails] = useState(false);
  const save = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* */ } };
  const tl = timelineFor(s, day, today);
  const scroller = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLDivElement>(null);
  useAutoScroll(scroller);

  // Start the view near "now" (today) or 8am.
  useLayoutEffect(() => {
    const el = scroller.current; if (!el) return;
    const m = day === today ? toMin(hhmm(clock())) - 90 : 7 * 60 + 30;
    el.scrollTop = Math.max(0, m * PPM);
  }, [day]); // eslint-disable-line

  // ── drop target: the grid ─────────────────────────────────
  const drag = useDrag();
  const [preview, setPreview] = useState<{ start: number; dur: number; color: string } | null>(null);
  const minuteAt = (y: number, grab = 0) => { const r = grid.current!.getBoundingClientRect(); return snap((y - r.top) / PPM - grab, step); };
  useDropTarget('timeline', {
    accepts: (p) => (p.item.kind === 'task' || p.item.kind === 'event') && !p.item.locked,
    hover: (p, _x, y) => setPreview({ start: minuteAt(y, p.grabMin ?? 0), dur: p.dur, color: p.item.color }),
    leave: () => setPreview(null),
    drop: (p, _x, y) => {
      setPreview(null);
      const start = minuteAt(y, p.grabMin ?? 0);
      const t = fromMin(Math.min(start, DAY_MIN - step));
      return { undo: scheduleAt(p.item, day, t, p.dur), label: `“${p.item.title}” → ${fmtTime(t, tf)}${day !== today ? `, ${fmtDate(day)}` : ''}` };
    },
  });
  // ── drop target: the drawer (unschedule) ──────────────────
  const [drawerHot, setDrawerHot] = useState(false);
  useDropTarget('drawer', {
    accepts: (p) => p.item.kind === 'task' && p.from !== 'drawer',
    hover: () => setDrawerHot(true), leave: () => setDrawerHot(false),
    drop: (p) => { setDrawerHot(false); return { undo: unschedule(p.item), label: `“${p.item.title}” back in the Inbox` }; },
  });

  // ── divider ───────────────────────────────────────────────
  const startResize = (e: React.PointerEvent) => {
    e.preventDefault(); e.stopPropagation();
    const total = row.current?.getBoundingClientRect().width ?? window.innerWidth;
    const sx = e.clientX, sw = width;
    const mv = (ev: PointerEvent) => { const w = Math.max(150, Math.min(total * 0.65, sw + ev.clientX - sx)); setWidth(w); };
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); setWidth((w) => { save('sd.drawerW', String(Math.round(w))); return w; }); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  };

  // ── layout: lanes for overlapping blocks, free gaps ───────
  const laid = useMemo(() => layout(tl.blocks), [tl.blocks]);
  const gaps = useMemo(() => freeGaps(tl.blocks), [tl.blocks]);
  const nowMin = toMin(hhmm(clock()));
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(day, s.settings.weekStart), i));
  const busyMin = tl.blocks.reduce((m, b) => m + (toMin(b.end!) - toMin(b.start!)), 0);

  return (
    <div className="h-full flex flex-col">
      {/* week selector */}
      <div className="shrink-0 px-2 pt-2 pb-1.5 border-b-2 border-line bg-bg" data-noswipe>
        <div className="flex items-center gap-1">
          <button type="button" aria-label="Previous week" onClick={() => setDay(addDays(day, -7))} className="h-9 w-8 grid place-items-center"><ChevronLeft size={18} /></button>
          <div className="flex-1 grid grid-cols-7 gap-1">
            {weekDays.map((d) => {
              const m = dayMarks(s, d, today); const sel = d === day;
              return (
                <button key={d} type="button" onClick={() => setDay(d)} aria-pressed={sel} aria-label={fmtDate(d)} className={cx('rounded-2xl py-1 flex flex-col items-center border-2', sel ? 'text-white' : d === today ? 'bg-surface' : 'border-transparent')} style={{ background: sel ? accent : undefined, borderColor: sel || d === today ? accent : 'transparent' }}>
                  <span className="text-[10px] font-bold uppercase opacity-80">{new Date(`${d}T12:00`).toLocaleDateString(undefined, { weekday: 'narrow' })}</span>
                  <span className="text-sm font-bold leading-tight">{Number(d.slice(8))}{m.urgent && <span className={sel ? '' : 'text-bad'}>!</span>}</span>
                  <span className="flex gap-0.5 h-1.5 mt-0.5">{m.colors.slice(0, 3).map((c) => <span key={c} className="h-1.5 w-1.5 rounded-full" style={{ background: sel ? '#fff' : c }} />)}</span>
                </button>
              );
            })}
          </div>
          <button type="button" aria-label="Next week" onClick={() => setDay(addDays(day, 7))} className="h-9 w-8 grid place-items-center"><ChevronRight size={18} /></button>
        </div>
        <div className="flex items-center gap-2 mt-1.5 px-1">
          <button type="button" onClick={() => { setDrawer(!drawer); save('sd.drawer', drawer ? '0' : '1'); }} aria-pressed={drawer} className="rounded-full border-2 px-2.5 min-h-9 text-xs font-bold flex items-center gap-1" style={{ borderColor: accent, color: drawer ? '#fff' : accent, background: drawer ? accent : undefined }}>
            {drawer ? <PanelLeftClose size={14} /> : <PanelLeftOpen size={14} />} Inbox
          </button>
          <button type="button" onClick={() => setDetails(!details)} aria-expanded={details} className="flex-1 min-w-0 text-left text-sm font-semibold flex items-center gap-1 min-h-9">
            <span className="truncate">{relDay(day, today)}{relDay(day, today) !== fmtDate(day) ? ` · ${fmtDate(day)}` : ''}</span>
            <ChevronDown size={16} className={cx('shrink-0 text-muted transition', !details && '-rotate-90')} />
          </button>
          <div className="flex rounded-full border-2 border-line p-0.5" role="radiogroup" aria-label="Snap to">
            {([15, 30] as const).map((v) => <button key={v} type="button" role="radio" aria-checked={step === v} onClick={() => { setStep(v); save('sd.snap', String(v)); }} className={cx('rounded-full px-2 min-h-7 text-[11px] font-bold', step === v ? 'text-white' : 'text-muted')} style={step === v ? { background: accent } : undefined}>{v}m</button>)}
          </div>
        </div>
        {details && (
          <div className="px-1 pt-1.5 text-xs text-muted flex flex-wrap gap-x-3 gap-y-1">
            <span><b className="text-ink">{tl.blocks.length}</b> blocks</span>
            <span><b className="text-ink">{Math.floor(busyMin / 60)}h {busyMin % 60}m</b> planned</span>
            <span><b className="text-ink">{gaps.filter((g) => g.from >= 7 * 60 && g.to <= 23 * 60).reduce((m, g) => m + g.to - g.from, 0) / 60 | 0}h</b> free (7am–11pm)</span>
            {tl.deadlines.length > 0 && <span className="text-bad font-semibold">⚑ {tl.deadlines.length} deadline{tl.deadlines.length > 1 ? 's' : ''}</span>}
            {tl.bills.filter((b) => !b.done).map((b) => <span key={b.key}>🧾 {b.title}</span>)}
          </div>
        )}
      </div>

      {/* drawer | divider | timeline */}
      <div ref={row} className="flex-1 min-h-0 flex">
        {drawer && (
          <>
            <aside data-drop="drawer" aria-label="Inbox drawer" className={cx('shrink-0 overflow-y-auto overscroll-contain border-r-2 border-line transition-colors', drawerHot && drag.payload ? 'bg-[var(--sd-soft)]' : 'bg-surface2/40')} style={{ width, ['--sd-soft' as string]: accent + '26' }}>
              <p className="text-[11px] text-muted px-3 pt-2">Long-press (or drag) a task onto a time. Drop a block here to unschedule it.</p>
              <InboxPanel accent={accent} onOpen={onOpen} compact from="drawer" />
            </aside>
            <div role="separator" aria-orientation="vertical" aria-label="Resize Inbox drawer" tabIndex={0} onPointerDown={startResize} data-noswipe
              onKeyDown={(e) => { if (e.key === 'ArrowLeft') setWidth((w) => Math.max(150, w - 24)); if (e.key === 'ArrowRight') setWidth((w) => w + 24); }}
              className="w-3 shrink-0 cursor-col-resize grid place-items-center bg-bg hover:bg-surface2 touch-none"><GripVertical size={14} className="text-muted" /></div>
          </>
        )}

        <div ref={scroller} className="flex-1 min-w-0 overflow-y-auto overscroll-contain relative">
          {tl.unscheduled.length > 0 && (
            <div className="sticky top-0 z-20 bg-bg/95 backdrop-blur border-b-2 border-line px-2 py-1.5 flex gap-1.5 overflow-x-auto no-scrollbar" data-noswipe>
              <span className="text-[11px] font-bold text-muted self-center shrink-0">No time yet:</span>
              {tl.unscheduled.map((i) => <Chip key={i.key} item={i} onOpen={onOpen} />)}
            </div>
          )}
          <div ref={grid} data-drop="timeline" className="relative" style={{ height: DAY_MIN * PPM }}>
            {/* hours */}
            {Array.from({ length: 24 }, (_, h) => (
              <div key={h} className="absolute inset-x-0" style={{ top: h * 60 * PPM }}>
                <div className="border-t border-line/80" style={{ marginLeft: GUTTER }} />
                <div className="border-t border-dashed border-line/40" style={{ marginLeft: GUTTER, marginTop: 30 * PPM - 1 }} />
                <span className="absolute left-1 -top-2 text-[10px] font-semibold text-muted w-10 text-right pr-1">{h === 0 ? '' : fmtTime(fromMin(h * 60), tf).replace(':00', '')}</span>
              </div>
            ))}
            {/* free time */}
            {gaps.filter((g) => g.to - g.from >= 30).map((g) => (
              <div key={g.from} className="absolute right-1.5 rounded-xl border-2 border-dashed border-good/30 bg-good/5 pointer-events-none flex items-start justify-end p-1" style={{ top: g.from * PPM + 2, height: (g.to - g.from) * PPM - 4, left: GUTTER + 6 }}>
                {g.to - g.from >= 45 && <span className="text-[10px] font-bold text-good/80 bg-bg/80 rounded-full px-1.5">{fmtDur(g.to - g.from)} free</span>}
              </div>
            ))}
            {/* deadlines */}
            {tl.deadlines.map((d) => (
              <div key={d.key} className="absolute inset-x-0 z-10 pointer-events-none" style={{ top: toMin(d.dueTime!) * PPM, marginLeft: GUTTER }}>
                <div className="border-t-2 border-bad" />
                <span className="absolute right-1 -top-2.5 text-[10px] font-bold text-white bg-bad rounded-full px-1.5">⚑ {d.title} due</span>
              </div>
            ))}
            {/* now */}
            {day === today && (
              <div className="absolute inset-x-0 z-20 pointer-events-none" style={{ top: nowMin * PPM }}>
                <div className="h-0.5 bg-bad" style={{ marginLeft: GUTTER - 6 }} /><div className="absolute h-3 w-3 rounded-full bg-bad -top-[5px]" style={{ left: GUTTER - 8 }} />
              </div>
            )}
            {/* blocks */}
            {laid.map(({ item, lane, lanes }) => <Block key={item.key} item={item} lane={lane} lanes={lanes} day={day} step={step} tf={tf} onOpen={onOpen} dragging={drag.payload?.item.id === item.id} />)}
            {/* drop preview */}
            {preview && drag.payload && (
              <div className="absolute z-30 rounded-xl border-2 border-dashed pointer-events-none flex items-start px-2 py-1 text-xs font-bold" style={{ top: preview.start * PPM, height: Math.max(18, preview.dur * PPM), left: GUTTER + 4, right: 6, borderColor: preview.color, background: preview.color + '33', color: '#3a2a35' }}>
                {fmtTime(fromMin(preview.start), tf)} – {fmtTime(fromMin(Math.min(preview.start + preview.dur, DAY_MIN - 1)), tf)} · {drag.payload.item.title}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Chip({ item, onOpen }: { item: Item; onOpen: (i: Item) => void }) {
  const s = useApp();
  const est = item.kind === 'task' ? s.tasks.find((t) => t.id === item.id)?.estMin : undefined;
  const src = dragSource(() => ({ item, dur: est ?? 30, from: 'timeline' }), { onTap: () => onOpen(item) });
  return <button type="button" {...src} className="shrink-0 rounded-full px-2.5 min-h-8 text-xs font-bold text-white touch-pan-x select-none" style={{ ...src.style, background: item.color }}>{item.title}</button>;
}

function Block({ item, lane, lanes, day, step, tf, onOpen, dragging }: { item: Item; lane: number; lanes: number; day: DateKey; step: number; tf: '12h' | '24h'; onOpen: (i: Item) => void; dragging: boolean }) {
  const start = toMin(item.start!), end = Math.max(start + 10, toMin(item.end!));
  const [live, setLive] = useState<{ s: number; e: number } | null>(null);
  const grab = useRef(0);
  const el = useRef<HTMLDivElement>(null);
  const s0 = live?.s ?? start, e0 = live?.e ?? end;
  const src = dragSource(() => ({ item, dur: end - start, grabMin: grab.current, from: 'timeline' }), { onTap: () => onOpen(item) });
  const resize = (edge: 'top' | 'bottom') => (e: React.PointerEvent) => {
    e.stopPropagation(); e.preventDefault();
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    const sy = e.clientY; let ns = start, ne = end;
    const mv = (ev: PointerEvent) => {
      const dm = (ev.clientY - sy) / PPM;
      if (edge === 'top') ns = Math.min(snap(start + dm, step), end - step); else ne = Math.max(snap(end + dm, step), start + step);
      setLive({ s: ns, e: Math.min(ne, DAY_MIN) });
    };
    const up = () => {
      window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up);
      setLive(null);
      if (ns !== start || ne !== end) undoToast(`“${item.title}” ${fmtTime(fromMin(ns), tf)}–${fmtTime(fromMin(Math.min(ne, DAY_MIN - 1)), tf)}`, scheduleAt(item, day, fromMin(ns), Math.min(ne, DAY_MIN) - ns));
    };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  };
  const h = (e0 - s0) * PPM;
  const w = `calc((100% - ${GUTTER + 10}px) / ${lanes})`;
  return (
    <div ref={el} {...src}
      onPointerDown={(e) => { const r = el.current!.getBoundingClientRect(); grab.current = (e.clientY - r.top) / PPM; src.onPointerDown(e); }}
      role="button" tabIndex={0} aria-label={`${item.title}, ${fmtTime(fromMin(s0), tf)} to ${fmtTime(fromMin(Math.min(e0, DAY_MIN - 1)), tf)}${item.locked ? ', fixed' : ''}`}
      onKeyDown={(e) => e.key === 'Enter' && onOpen(item)}
      className={cx('absolute z-10 rounded-xl overflow-hidden shadow-sm select-none touch-pan-y transition-opacity', item.locked ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing', dragging && 'opacity-40', item.done && 'opacity-60')}
      style={{ ...src.style, top: s0 * PPM + 1, height: Math.max(20, h - 2), left: `calc(${GUTTER + 4}px + ${w} * ${lane})`, width: `calc(${w} - 4px)`, background: item.color + (item.done ? '55' : 'dd'), color: '#fff', outline: live ? `3px solid ${item.color}` : undefined }}>
      {!item.locked && <div data-nodrag onPointerDown={resize('top')} className="absolute top-0 inset-x-0 h-2.5 cursor-ns-resize touch-none z-10" aria-hidden />}
      <div className="flex items-start gap-1.5 px-1.5 py-1 h-full">
        {h >= 26 && <span data-nodrag onPointerDown={(e) => e.stopPropagation()} className="shrink-0 -mt-0.5"><CheckCircle done={item.done} onClick={() => toggleDone(item)} label={`${item.done ? 'Undo' : 'Complete'} ${item.title}`} color="#ffffff" size={20} /></span>}
        <div className="min-w-0 flex-1 leading-tight">
          <div className={cx('font-bold truncate text-[13px]', item.done && 'line-through')}>{item.icon} {item.title}</div>
          {h >= 38 && <div className="text-[11px] opacity-90">{fmtTime(fromMin(s0), tf)} – {fmtTime(fromMin(Math.min(e0, DAY_MIN - 1)), tf)}{item.locked && <Lock size={10} className="inline ml-1" />}</div>}
        </div>
      </div>
      {!item.locked && <div data-nodrag onPointerDown={resize('bottom')} className="absolute bottom-0 inset-x-0 h-3 cursor-ns-resize touch-none flex justify-center items-end pb-0.5" aria-hidden><span className="h-1 w-8 rounded-full bg-white/70" /></div>}
    </div>
  );
}

// ── helpers ───────────────────────────────────────────────────
function layout(blocks: Item[]) {
  const sorted = [...blocks].sort((a, b) => a.start!.localeCompare(b.start!) || b.end!.localeCompare(a.end!));
  const out: { item: Item; lane: number; lanes: number }[] = [];
  let cluster: typeof out = []; let clusterEnd = -1; let laneEnds: number[] = [];
  const flush = () => { const n = Math.max(1, laneEnds.length); for (const c of cluster) c.lanes = n; out.push(...cluster); cluster = []; laneEnds = []; };
  for (const b of sorted) {
    const s = toMin(b.start!), e = Math.max(s + 10, toMin(b.end!));
    if (s >= clusterEnd) { flush(); clusterEnd = -1; }
    let lane = laneEnds.findIndex((end) => end <= s);
    if (lane < 0) { lane = laneEnds.length; laneEnds.push(e); } else laneEnds[lane] = e;
    cluster.push({ item: b, lane, lanes: 1 });
    clusterEnd = Math.max(clusterEnd, e);
  }
  flush();
  return out;
}
function freeGaps(blocks: Item[]) {
  const busy = blocks.map((b) => [toMin(b.start!), Math.max(toMin(b.start!) + 10, toMin(b.end!))]).sort((a, b) => a[0] - b[0]);
  const gaps: { from: number; to: number }[] = [];
  let cur = 6 * 60; const endDay = 23 * 60 + 30;
  for (const [s, e] of busy) { if (s > cur && s <= endDay) gaps.push({ from: cur, to: Math.min(s, endDay) }); cur = Math.max(cur, e); }
  if (cur < endDay) gaps.push({ from: cur, to: endDay });
  return gaps;
}
const fmtDur = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}` : `${m}m`);

