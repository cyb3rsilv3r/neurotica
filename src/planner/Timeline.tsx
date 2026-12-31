// Timeline: a candle clock for the whole 24h day. Scheduled blocks are
// coloured wax layers (height = duration, same scale all day); the candle
// burns down by the real clock. Labels sit to the right, each confined to its
// own block's height, so neighbours never overlap. Drag a wax layer or its
// label to move it, drag the layer's ends to resize, drag from the drawer to
// schedule.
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
import { Candle, CandleFoot, type WaxBlock } from './candle/Candle';
import { useCalendarsVersion } from '../features/calendars';
import { freeMinutes } from '../features/briefing';
const fmtH = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}` : `${m}m`);
import { toggleDone, undoToast } from './parts';

// Pixels per minute. Day view: 96px an hour. Zoomed: 240px an hour, for planning to the minute.
// Same scale for the whole day either way, so 60 min is always twice 30 min.
const PPM_DAY = 1.6, PPM_ZOOM = 4;
let PPM = PPM_DAY;
const DAY_MIN = 24 * 60;
const CW = 14;                  // candle width
const CANDLE_X = 46;            // candle centre (hour labels sit to its left)
const LABEL_X = CANDLE_X + CW / 2 + 8;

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
    let last = sw;
    const mv = (ev: PointerEvent) => { last = Math.max(40, Math.min(total - 120, sw + ev.clientX - sx)); setWidth(last); };
    const up = () => {
      window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up);
      // Dragged almost all the way left: tuck the drawer away and give the timeline the whole width.
      if (last < 110) { setDrawer(false); save('sd.drawer', '0'); setWidth(sw >= 150 ? sw : 220); return; }
      save('sd.drawerW', String(Math.round(last)));
    };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  };

  // ── layout: lanes for overlapping blocks, free gaps ───────
  const laid = useMemo(() => layout(tl.blocks), [tl.blocks]);
  const colors = useMemo(() => waxColors(laid.map((l) => l.item)), [laid]);
  const wax: WaxBlock[] = useMemo(() => laid.map(({ item, lane, lanes }) => ({ key: item.key, start: toMin(item.start!), end: Math.max(toMin(item.start!) + 10, toMin(item.end!)), color: colors[item.key], lane, lanes })), [laid, colors]);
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
              <DrawerHint />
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
            {/* hour lines stay visible even where the candle has burned away */}
            {Array.from({ length: 24 }, (_, h) => (
              <div key={h} className="absolute pointer-events-none" style={{ top: h * 60 * PPM, left: 0, right: 0 }}>
                <span className="absolute -top-[7px] text-[10px] font-semibold text-muted/70 tabular-nums text-right" style={{ left: 0, width: CANDLE_X - CW / 2 - 6 }}>{h === 0 ? '' : fmtTime(fromMin(h * 60), tf).replace(':00', '').replace(' ', '')}</span>
                <span className="absolute h-px" style={{ left: CANDLE_X - CW / 2 - 4, right: 6, background: 'rgb(var(--line) / .55)' }} />
              </div>
            ))}
            {zoom && Array.from({ length: 96 }, (_, q) => q % 4 !== 0 && (
              <div key={`q${q}`} className="absolute pointer-events-none" style={{ top: q * 15 * PPM, left: LABEL_X - 4, right: 6 }}>
                <span className="block h-px w-full" style={{ background: 'rgb(var(--line) / .3)' }} />
                {q % 2 === 0 && <span className="absolute text-[9px] font-semibold text-muted/60 tabular-nums" style={{ left: -(LABEL_X - 4), width: CANDLE_X - CW / 2 - 6, textAlign: 'right', top: -6 }}>:30</span>}
              </div>
            ))}
            <Candle blocks={wax} ppm={PPM} x={CANDLE_X} width={CW} state={day < today ? 'past' : day > today ? 'future' : 'today'} nowMin={nowMin + (clock() % 60_000) / 60_000} />
            {/* deadlines */}
            {tl.deadlines.map((d) => (
              <div key={d.key} className="absolute inset-x-0 z-10 pointer-events-none" style={{ top: toMin(d.dueTime!) * PPM }}>
                <div className="border-t border-dashed border-bad/70" style={{ marginLeft: LABEL_X - 4, marginRight: 8 }} />
                <span className="absolute right-2 -top-2.5 text-[10px] font-bold text-white bg-bad rounded-full px-1.5 truncate" style={{ maxWidth: `calc(100% - ${LABEL_X + 8}px)` }}>⚑ {d.title} due</span>
              </div>
            ))}
            {/* now: the flame marks it; a faint line carries it across */}
            {day === today && (
              <div className="absolute z-20 pointer-events-none h-px" style={{ top: nowMin * PPM, left: CANDLE_X + CW / 2 + 2, right: 8, background: 'linear-gradient(90deg, rgb(var(--bad) / .5), rgb(var(--bad) / .15))' }} />
            )}
            {/* bubbles */}
            {laid.map(({ item, lane, lanes }) => <Activity key={item.key} item={item} color={colors[item.key]} lane={lane} lanes={lanes} width={gridW} day={day} step={step} tf={tf} onOpen={onOpen} dragging={drag.payload?.item.id === item.id} />)}
            {/* drop preview */}
            {preview && drag.payload && (
              <>
                <div className="absolute z-30 border-2 border-dashed pointer-events-none" style={{ top: preview.start * PPM, height: Math.max(10, preview.dur * PPM), left: CANDLE_X - CW / 2 - 2, width: CW + 4, borderColor: preview.color, background: preview.color + '55' }} />
                <div className="absolute z-30 pointer-events-none text-[11px] font-bold rounded-md px-1.5 py-0.5 bg-surface/95 border border-line" style={{ top: preview.start * PPM, left: LABEL_X, right: 8 }}>
                  {fmtTime(fromMin(preview.start), tf)} – {fmtTime(fromMin(Math.min(preview.start + preview.dur, DAY_MIN - 1)), tf)} · {drag.payload.item.title}
                </div>
              </>
            )}
          </div>
          <CandleFoot x={CANDLE_X} width={CW} burnedOut={day < today} />
        </div>
      </div>
    </div>
  );
}

function DrawerHint() {
  const [open, setOpen] = useState(() => { try { return localStorage.getItem('sd.hint') !== '0'; } catch { return true; } });
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="block ml-auto mr-1.5 mt-1 h-6 w-6 rounded-full border border-line text-[11px] font-bold text-muted" aria-label="How the drawer works">?</button>;
  return (
    <p className="text-[10.5px] text-muted px-2 pt-1.5 flex gap-1 items-start">
      <span className="flex-1">Drag a task onto a time. Drop a block here to unschedule it.</span>
      <button type="button" aria-label="Hide tip" onClick={() => { setOpen(false); try { localStorage.setItem('sd.hint', '0'); } catch { /* */ } }} className="font-bold px-1">✕</button>
    </p>
  );
}

function Chip({ item, onOpen }: { item: Item; onOpen: (i: Item) => void }) {
  const s = useApp();
  const est = item.kind === 'task' ? s.tasks.find((t) => t.id === item.id)?.estMin : undefined;
  const src = dragSource(() => ({ item, dur: est ?? 30, from: 'timeline' }), { onTap: () => onOpen(item) });
  return <button type="button" {...src} className="shrink-0 rounded-full px-2.5 min-h-8 text-xs font-bold text-white touch-pan-x select-none" style={{ ...src.style, background: item.color }}>{item.title}</button>;
}

function Activity({ item, color: col, lane, lanes, width, day, step, tf, onOpen, dragging }: { item: Item; color: string; lane: number; lanes: number; width: number; day: DateKey; step: number; tf: '12h' | '24h'; onOpen: (i: Item) => void; dragging: boolean }) {
  const start = toMin(item.start!), end = Math.max(start + 10, toMin(item.end!));
  const [live, setLive] = useState<{ s: number; e: number } | null>(null);
  const grab = useRef(0);
  const el = useRef<HTMLDivElement>(null);
  const lab = useRef<HTMLDivElement>(null);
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
  const top = s0 * PPM, h = Math.max(14, (e0 - s0) * PPM - 1);
  const times = `${fmtTime(fromMin(s0), tf)}–${fmtTime(fromMin(Math.min(e0, DAY_MIN - 1)), tf)}`;
  // Labels share the space to the right of the candle; overlapping blocks get side-by-side columns.
  const colW = (width - LABEL_X - 6) / lanes;
  const roomy = h >= 38, mid = h >= 24;
  const lines = Math.max(1, Math.floor((h - (roomy ? 15 : 4)) / 15));
  const grabAt = (ref: React.RefObject<HTMLDivElement>) => (e: React.PointerEvent) => { const r = ref.current!.getBoundingClientRect(); grab.current = (e.clientY - r.top) / PPM; src.onPointerDown(e); };
  const w = CW / lanes;
  return (
    <>
      {/* the wax layer itself: grab to move, ends to resize (the colour is drawn by the candle) */}
      <div ref={el} {...src} onPointerDown={grabAt(el)}
        role="button" tabIndex={0} aria-label={`${item.title}, ${times}${item.locked ? ', fixed' : ''}${item.done ? ', done' : ''}`}
        onKeyDown={(e) => e.key === 'Enter' && onOpen(item)}
        className={cx('absolute z-10 select-none touch-pan-y', item.locked ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing', dragging && 'opacity-40')}
        style={{ ...src.style, top, height: h, left: CANDLE_X - CW / 2 + lane * w - 4, width: w + 8, outline: live ? `2px solid ${col}` : undefined, outlineOffset: 1 }}>
        {!item.locked && <div data-nodrag onPointerDown={resize('top')} className="absolute -top-2 inset-x-0 h-4 cursor-ns-resize touch-none z-10" aria-hidden />}
        {!item.locked && <div data-nodrag onPointerDown={resize('bottom')} className="absolute -bottom-2 inset-x-0 h-4 cursor-ns-resize touch-none z-10" aria-hidden />}
        {live && <div className="absolute inset-x-1 inset-y-0" style={{ background: col + '66' }} />}
      </div>
      {/* label: kept inside its own block's height so it can't run into the next one */}
      <div ref={lab} {...src} onPointerDown={grabAt(lab)}
        className={cx('absolute z-20 flex gap-1 overflow-hidden rounded-md select-none touch-pan-y', mid ? 'items-start pt-0.5' : 'items-center', dragging && 'opacity-40')}
        style={{ ...src.style, top, height: h, left: LABEL_X + lane * colW, width: colW - 3, paddingLeft: 4, borderLeft: `2px solid ${col}`, background: item.done ? 'transparent' : col + '12' }}>
        {item.kind !== 'external' && <span data-nodrag onPointerDown={(e) => e.stopPropagation()} className="shrink-0 relative">
          <CheckCircle done={item.done} onClick={() => toggleDone(item)} label={`${item.done ? 'Undo' : 'Complete'} ${item.title}`} color={col} size={mid ? 15 : 12} hit={26} />
          {burst > 0 && <Burst key={burst} />}
        </span>}
        <button type="button" onClick={() => onOpen(item)} className="min-w-0 flex-1 text-left leading-tight">
          <span className={cx('block font-semibold text-ink break-words [overflow-wrap:anywhere]', mid ? 'text-[12px]' : 'text-[11px] truncate', item.done && 'line-through opacity-70')} style={mid ? { display: '-webkit-box', WebkitLineClamp: lines, WebkitBoxOrient: 'vertical', overflow: 'hidden' } : undefined}>{item.icon} {item.title}{!roomy && mid ? <span className="font-normal text-muted"> · {fmtTime(fromMin(s0), tf)}</span> : null}</span>
          {roomy && <span className="block text-[10.5px] text-muted tabular-nums truncate">{times}{(e0 - s0) >= 45 ? ` · ${fmtDur(e0 - s0)}` : ''}{item.locked && <Lock size={9} className="inline ml-1 -mt-0.5" />}</span>}
        </button>
        {!item.locked && <>
          <div data-nodrag onPointerDown={resize('top')} className="absolute -top-1.5 inset-x-0 h-3 cursor-ns-resize touch-none" aria-hidden />
          <div data-nodrag onPointerDown={resize('bottom')} className="absolute -bottom-1.5 inset-x-0 h-4 cursor-ns-resize touch-none flex items-end justify-center" aria-label="Drag to change how long it takes">
            <span className="mb-1 h-1 w-7 rounded-full" style={{ background: col, opacity: 0.55 }} />
          </div>
        </>}
      </div>
    </>
  );
}

/** Wax colours: every block gets its own, in order down the day, so neighbours never look alike. */
const WAX = ['#c96f7b', '#7fa37a', '#d9a441', '#6d84b8', '#d1805a', '#5f9ea6', '#a184c9', '#a9b35c', '#e39fb0', '#8a6a55'];
export function waxColors(items: Item[]): Record<string, string> {
  const out: Record<string, string> = {};
  [...items].sort((a, b) => (a.start ?? '').localeCompare(b.start ?? '') || a.key.localeCompare(b.key)).forEach((it, i) => { out[it.key] = WAX[i % WAX.length]; });
  return out;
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

