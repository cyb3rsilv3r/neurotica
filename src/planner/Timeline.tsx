// Timeline: one thin line for the whole 24h day with glossy bubbles on it.
// Bubble height = duration (same scale all day). Labels alternate left and
// right; when the Inbox drawer leaves little room they all move to the right.
// Drag a bubble to move it, drag its ends to resize, drag from the drawer to
// schedule. Completed bubbles keep their colour and gain a silver glow.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ChevronDown, PanelLeftOpen, PanelLeftClose, Lock, GripVertical, ZoomIn, ZoomOut } from 'lucide-react';
import { now as clock, useApp, useNow } from '../store/store';
import { addDays, dateKey, fmtTime, fromMin, hhmm, relDay, startOfWeek, toMin, fmtDate } from '../core/time';
import { CheckCircle, cx } from '../ui/kit';
import type { DateKey } from '../core/types';
import { dayMarks, timelineFor, scheduleAt, unschedule, snap, type Item } from './model';
import { dragSource, useAutoScroll, useDrag, useDropTarget } from './dnd';
import { InboxPanel } from './Inbox';
import { FirstTip } from '../ui/Tip';
import { useCalendarsVersion } from '../features/calendars';
import { freeMinutes } from '../features/briefing';
const fmtH = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}` : `${m}m`);
import { toggleDone, undoToast } from './parts';

// Pixels per minute. Day view: 96px an hour. Zoomed: 240px an hour, for planning to the minute.
// Same scale for the whole day either way, so 60 min is always twice 30 min.
const PPM_DAY = 1.6, PPM_ZOOM = 4;
let PPM = PPM_DAY;
const DAY_MIN = 24 * 60;
const BW = 30;                  // bubble width
const NARROW = 330;             // below this the line moves left and labels go right

export function TimelinePanel({ accent, day, setDay, onOpen }: { accent: string; day: DateKey; setDay: (d: DateKey) => void; onOpen: (i: Item) => void }) {
  const s = useApp(); useNow(60_000);
  const today = dateKey(clock());
  const tf = s.settings.timeFormat;
  const [step, setStep] = useState<5 | 15 | 30>(() => { const v = Number(localStorage.getItem('sd.snap')); return v === 30 ? 30 : v === 5 ? 5 : 15; });
  const [zoom, setZoom] = useState(() => localStorage.getItem('sd.zoom') === '1');
  PPM = zoom ? PPM_ZOOM : PPM_DAY;
  const [drawer, setDrawer] = useState(() => { const v = localStorage.getItem('sd.drawer'); return v ? v === '1' : window.innerWidth >= 900; });
  const [width, setWidth] = useState(() => Number(localStorage.getItem('sd.drawerW')) || Math.round(Math.min(340, window.innerWidth * 0.42)));
  const [details, setDetails] = useState(false);
  const save = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* */ } };
  useCalendarsVersion(); // re-render when outside calendars refresh
  const tl = timelineFor(s, day, today);
  // Reality check: planned task time vs the free time actually left in the day.
  const [realityOff, setRealityOff] = useState<string | null>(null);
  const reality = (() => {
    if (realityOff === day || day < today) return null;
    const from = day === today ? toMin(hhmm(Date.now())) : toMin(s.settings.morningTime);
    const tasks = tl.blocks.filter((b) => b.kind === 'task' && !b.done && toMin(b.end!) > from).reduce((n, b) => n + toMin(b.end!) - Math.max(from, toMin(b.start!)), 0)
      + tl.unscheduled.filter((i) => i.kind === 'task' && !i.done).reduce((n, i) => n + (s.tasks.find((t) => t.id === i.id)?.estMin ?? 30), 0);
    const free = freeMinutes(s, day, from) ;
    return tasks > free + 15 ? { planned: tasks, free } : null;
  })();
  const scroller = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLDivElement>(null);
  useAutoScroll(scroller);
  // The line sits in the middle; when space is tight (drawer open, small phone) it moves left.
  const [gridW, setGridW] = useState(360);
  useLayoutEffect(() => {
    const el = grid.current; if (!el) return;
    const ro = new ResizeObserver(([e]) => setGridW(Math.round(e.contentRect.width)));
    ro.observe(el); setGridW(el.clientWidth || 360);
    return () => ro.disconnect();
  }, []);
  const narrow = gridW < NARROW;
  const lineX = narrow ? 58 : Math.round(gridW / 2);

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
          <button type="button" aria-pressed={zoom} onClick={() => { const z = !zoom; const el = scroller.current; const mid = el ? (el.scrollTop + el.clientHeight / 2) / PPM : 0; setZoom(z); save('sd.zoom', z ? '1' : '0'); requestAnimationFrame(() => { if (el) el.scrollTop = mid * (z ? PPM_ZOOM : PPM_DAY) - el.clientHeight / 2; }); }}
            aria-label={zoom ? 'Zoom out to the whole day' : 'Zoom in to plan minute by minute'} className="h-9 w-9 shrink-0 grid place-items-center rounded-full border-2 border-line text-muted">{zoom ? <ZoomOut size={16} /> : <ZoomIn size={16} />}</button>
          <div className="flex rounded-full border-2 border-line p-0.5" role="radiogroup" aria-label="Snap to">
            {([5, 15, 30] as const).map((v) => <button key={v} type="button" role="radio" aria-checked={step === v} onClick={() => { setStep(v); save('sd.snap', String(v)); }} className={cx('rounded-full px-2 min-h-7 text-[11px] font-bold', step === v ? 'text-white' : 'text-muted')} style={step === v ? { background: accent } : undefined}>{v}m</button>)}
          </div>
        </div>
        {reality && <div role="status" className="mt-1.5 mx-1 rounded-2xl border-2 border-warn/50 bg-warn/10 px-3 py-2 text-sm flex items-start gap-2">
          <span className="flex-1"><b>Reality check:</b> about {fmtH(reality.planned)} of tasks{day === today ? ' left' : ''} for {fmtH(reality.free)} of free time. Move one or two to another day?</span>
          <button type="button" onClick={() => setRealityOff(day)} aria-label="Dismiss" className="font-bold text-muted px-1">✕</button>
        </div>}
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
          <div className="px-2 pt-2"><FirstTip tracker="timeline" /></div>
          {tl.allDay.length > 0 && <div className="px-3 pb-1 flex flex-wrap gap-1.5" aria-label="All-day events">{tl.allDay.map((a, i) => <span key={i} className="rounded-full px-2.5 py-0.5 text-xs font-bold text-white" style={{ background: a.color }}>{a.title}</span>)}</div>}
          {tl.unscheduled.length > 0 && (
            <div className="sticky top-0 z-20 bg-bg/95 backdrop-blur border-b-2 border-line px-2 py-1.5 flex gap-1.5 overflow-x-auto no-scrollbar" data-noswipe>
              <span className="text-[11px] font-bold text-muted self-center shrink-0">No time yet:</span>
              {tl.unscheduled.map((i) => <Chip key={i.key} item={i} onOpen={onOpen} />)}
            </div>
          )}
          <div ref={grid} data-drop="timeline" className="relative" style={{ height: DAY_MIN * PPM }}>
            {/* the day's line, with faint hour marks */}
            <div className="absolute top-0 bottom-0 w-[2px] rounded-full pointer-events-none" style={{ left: lineX - 1, background: `linear-gradient(${accent}00, ${accent}55 4%, ${accent}55 96%, ${accent}00)` }} />
            {Array.from({ length: 24 }, (_, h) => (
              <div key={h} className="absolute pointer-events-none" style={{ top: h * 60 * PPM, left: 0, right: 0 }}>
                <span className="absolute -top-2 text-[10px] font-semibold text-muted/60 tabular-nums text-right w-12" style={{ left: lineX - 60 }}>{h === 0 ? '' : fmtTime(fromMin(h * 60), tf).replace(':00', '')}</span>
                <span className="absolute h-[5px] w-[5px] -top-[2px] rounded-full" style={{ left: lineX - 2.5, background: accent + '66' }} />
              </div>
            ))}
            {zoom && Array.from({ length: 96 }, (_, q) => q % 4 !== 0 && (
              <div key={`q${q}`} className="absolute pointer-events-none" style={{ top: q * 15 * PPM, left: lineX - 14, width: 28 }}>
                <span className="block h-px w-full" style={{ background: accent + '40' }} />
                {q % 2 === 0 && <span className="absolute text-[9px] font-semibold text-muted/60 tabular-nums" style={{ right: 32, top: -6 }}>:30</span>}
              </div>
            ))}
            {/* deadlines */}
            {tl.deadlines.map((d) => (
              <div key={d.key} className="absolute inset-x-0 z-10 pointer-events-none" style={{ top: toMin(d.dueTime!) * PPM }}>
                <div className="border-t border-dashed border-bad/70" style={{ marginLeft: narrow ? lineX : 8, marginRight: 8 }} />
                <span className="absolute right-2 -top-2.5 text-[10px] font-bold text-white bg-bad rounded-full px-1.5">⚑ {d.title} due</span>
              </div>
            ))}
            {/* now */}
            {day === today && (
              <div className="absolute inset-x-0 z-20 pointer-events-none" style={{ top: nowMin * PPM }}>
                <div className="h-px" style={{ marginLeft: 8, marginRight: 8, background: 'linear-gradient(90deg, transparent, rgb(var(--bad) / .55) 20%, rgb(var(--bad) / .55) 80%, transparent)' }} />
                <div className="absolute h-2.5 w-2.5 rounded-full bg-bad -top-[4.5px] ring-4 ring-bad/15" style={{ left: lineX - 5 }} />
              </div>
            )}
            {/* bubbles */}
            {laid.map(({ item, lane, lanes }, i) => <Bubble key={item.key} item={item} lane={lane} lanes={lanes} side={narrow ? 'right' : i % 2 === 0 ? 'right' : 'left'} lineX={lineX} width={gridW} day={day} step={step} tf={tf} onOpen={onOpen} dragging={drag.payload?.item.id === item.id} />)}
            {/* drop preview */}
            {preview && drag.payload && (
              <>
                <div className="absolute z-30 rounded-full border-2 border-dashed pointer-events-none" style={{ top: preview.start * PPM, height: Math.max(BW * 0.8, preview.dur * PPM), left: lineX - BW / 2, width: BW, borderColor: preview.color, background: preview.color + '40' }} />
                <div className="absolute z-30 pointer-events-none text-xs font-bold rounded-full px-2 py-0.5 bg-surface/90 border border-line" style={{ top: preview.start * PPM, left: lineX + BW / 2 + 10 }}>
                  {fmtTime(fromMin(preview.start), tf)} – {fmtTime(fromMin(Math.min(preview.start + preview.dur, DAY_MIN - 1)), tf)} · {drag.payload.item.title}
                </div>
              </>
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

function Bubble({ item, lane, lanes, side, lineX, width, day, step, tf, onOpen, dragging }: { item: Item; lane: number; lanes: number; side: 'left' | 'right'; lineX: number; width: number; day: DateKey; step: number; tf: '12h' | '24h'; onOpen: (i: Item) => void; dragging: boolean }) {
  const start = toMin(item.start!), end = Math.max(start + 10, toMin(item.end!));
  const [live, setLive] = useState<{ s: number; e: number } | null>(null);
  const grab = useRef(0);
  const el = useRef<HTMLDivElement>(null);
  // Sparkle burst only when it's checked off now, not when the page opens on a done item.
  const was = useRef(item.done);
  const [burst, setBurst] = useState(0);
  useEffect(() => { if (item.done && !was.current) setBurst(Date.now()); was.current = item.done; }, [item.done]);
  useEffect(() => { if (!burst) return; const t = setTimeout(() => setBurst(0), 1400); return () => clearTimeout(t); }, [burst]);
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
  const h = Math.max(BW * 0.8, (e0 - s0) * PPM - 2);
  // Overlaps sit side by side on the line.
  const offset = (lane - (lanes - 1) / 2) * (BW + 6);
  const cx0 = lineX + offset;
  // Labels start past the outermost bubble of an overlapping group, so they never cover a neighbour.
  const reach = ((lanes - 1) / 2) * (BW + 6) + BW / 2;
  const labelRoom = side === 'right' ? width - (lineX + reach) - 16 : lineX - reach - 16;
  const labelTop = s0 * PPM + Math.min(h, 44) / 2;
  const times = `${fmtTime(fromMin(s0), tf)} – ${fmtTime(fromMin(Math.min(e0, DAY_MIN - 1)), tf)}`;
  return (
    <>
      <div ref={el} {...src}
        onPointerDown={(e) => { const r = el.current!.getBoundingClientRect(); grab.current = (e.clientY - r.top) / PPM; src.onPointerDown(e); }}
        role="button" tabIndex={0} aria-label={`${item.title}, ${times}${item.locked ? ', fixed' : ''}${item.done ? ', done' : ''}`}
        onKeyDown={(e) => e.key === 'Enter' && onOpen(item)}
        className={cx('tl-bubble absolute z-10 select-none touch-pan-y', item.done && 'tl-done', item.locked ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing', dragging && 'opacity-40')}
        style={{ ...src.style, top: s0 * PPM + 1, height: h, left: cx0 - BW / 2, width: BW, ['--c' as string]: item.color, outline: live ? `2px solid ${item.color}` : undefined, outlineOffset: 3 }}>
        {!item.locked && <div data-nodrag onPointerDown={resize('top')} className="absolute -top-1.5 -inset-x-2 h-4 cursor-ns-resize touch-none z-10" aria-hidden />}
        {item.done && <Twinkles seed={item.key} />}
        {burst > 0 && <Burst key={burst} />}
        {!item.locked && <div data-nodrag onPointerDown={resize('bottom')} className="absolute -bottom-1.5 -inset-x-2 h-4 cursor-ns-resize touch-none z-10" aria-hidden />}
      </div>
      {/* label, hanging off the bubble like a charm tag */}
      <div className={cx('absolute z-20 flex items-center gap-1.5 -translate-y-1/2', side === 'left' && 'flex-row-reverse text-right')}
        style={{ top: labelTop, ...(side === 'right' ? { left: lineX + reach + 4 } : { right: width - (lineX - reach) + 4 }), maxWidth: Math.max(90, labelRoom) }}>
        <span className="h-px shrink-0" style={{ width: 12 + reach - BW / 2 - Math.abs(offset) * 0, background: item.color + '99' }} aria-hidden />
        {item.kind !== 'external' && <span data-nodrag onPointerDown={(e) => e.stopPropagation()} className="shrink-0"><CheckCircle done={item.done} onClick={() => toggleDone(item)} label={`${item.done ? 'Undo' : 'Complete'} ${item.title}`} color={item.color} size={20} /></span>}
        <button type="button" onClick={() => onOpen(item)} className={cx('min-w-0 leading-tight', side === 'left' && 'text-right')}>
          <span className="block font-bold text-[13px] text-ink line-clamp-2">{item.icon} {item.title}</span>
          <span className="block text-[11px] text-muted tabular-nums">{times}{(e0 - s0) >= 45 ? ` · ${fmtDur(e0 - s0)}` : ''}{item.locked && <Lock size={10} className="inline ml-1 -mt-0.5" />}</span>
        </button>
      </div>
    </>
  );
}

/** Tiny four-point stars that occasionally twinkle around a finished bubble. */
function Twinkles({ seed }: { seed: string }) {
  let n = 0; for (const ch of seed) n = (n * 31 + ch.charCodeAt(0)) >>> 0;
  const pts = [0, 1, 2].map((i) => ({ x: ((n >> (i * 5)) % 100) / 100, y: ((n >> (i * 7 + 3)) % 100) / 100, d: ((n >> (i * 3)) % 60) / 10 }));
  return <>{pts.map((p, i) => <Star key={i} className="tl-twinkle" style={{ left: p.x > 0.5 ? 'calc(100% + 3px)' : -9, top: `${10 + p.y * 80}%`, animationDelay: `${p.d}s` }} />)}</>;
}
/** A short burst of silver sparkles around the bubble's edge. */
function Burst() {
  return <>{Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * Math.PI * 2; return <Star key={i} className="tl-burst" style={{ left: '50%', top: '50%', ['--dx' as string]: `${Math.cos(a) * 30}px`, ['--dy' as string]: `${Math.sin(a) * 34}px`, animationDelay: `${(i % 3) * 40}ms` }} />; })}</>;
}
function Star({ className, style }: { className: string; style: React.CSSProperties }) {
  return <svg aria-hidden viewBox="0 0 10 10" className={cx('absolute h-[7px] w-[7px] pointer-events-none', className)} style={style}><path d="M5 0C5.4 3.6 6.4 4.6 10 5 6.4 5.4 5.4 6.4 5 10 4.6 6.4 3.6 5.4 0 5 3.6 4.6 4.6 3.6 5 0Z" fill="#fff" /></svg>;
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

