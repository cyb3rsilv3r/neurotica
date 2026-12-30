// StrucDoist: Inbox → Agenda → Timeline, swiping in a loop, with a
// fixed bottom bar. All three panels read the same records, so any
// change shows everywhere at once.
import { AreaSettings } from '../features/areaSettings';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Inbox as InboxIcon, CalendarDays, AlignStartVertical, MoreHorizontal, Home } from 'lucide-react';
import { act, now as clock, useApp } from '../store/store';
import type { AppState } from '../core/types';
import * as A from '../core/actions';
import { dateKey } from '../core/time';
import { Sheet, cx } from '../ui/kit';
import { TRACKERS } from '../features/catalog';
import { PANELS, type Item } from './model';
import { isDragging, setDropHandler, useDrag } from './dnd';
import { ItemEditor, undoToast } from './parts';
import { InboxPanel } from './Inbox';
import { AgendaPanel } from './Agenda';
import { TimelinePanel } from './Timeline';
import { SyncBadge } from './SyncBadge';

const ICONS = { inbox: InboxIcon, agenda: CalendarDays, timeline: AlignStartVertical };

export function StrucDoist() {
  const [cur, setCur] = useState(() => { const v = Number(localStorage.getItem('sd.panel')); return v >= 0 && v < 3 ? v : 0; });
  const [dx, setDx] = useState(0);
  const [day, setDay] = useState(() => dateKey(clock()));
  const [editing, setEditing] = useState<Item | null>(null);
  const [tools, setTools] = useState(false);
  const prevPos = useRef<number[]>([0, 1, -1]);
  const panel = PANELS[cur];

  const go = (i: number) => { const n = ((i % 3) + 3) % 3; setCur(n); try { localStorage.setItem('sd.panel', String(n)); } catch { /* */ } };
  useEffect(() => { setDropHandler((r) => undoToast(r.label, r.undo)); return () => setDropHandler(null); }, []);
  useEffect(() => { document.body.classList.add('sd-open'); return () => document.body.classList.remove('sd-open'); }, []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input,textarea,select,[contenteditable=true],[role=dialog]')) return;
      if (e.key === 'ArrowRight') go(cur + 1); else if (e.key === 'ArrowLeft') go(cur - 1);
    };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [cur]); // eslint-disable-line

  // Circular swipe (touch & pen; mouse uses the bar or arrow keys).
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' || isDragging()) return;
    if ((e.target as HTMLElement).closest('[data-noswipe],input,textarea,select,[role=separator]')) return;
    const sx = e.clientX, sy = e.clientY; let mode: 'none' | 'swipe' | 'abort' = 'none'; let last = 0;
    const width = (e.currentTarget as HTMLElement).clientWidth;
    const mv = (ev: PointerEvent) => {
      if (isDragging()) { mode = 'abort'; setDx(0); return; }
      const ddx = ev.clientX - sx, ddy = ev.clientY - sy;
      if (mode === 'none') { if (Math.abs(ddx) > 14 && Math.abs(ddx) > Math.abs(ddy) * 1.4) mode = 'swipe'; else if (Math.abs(ddy) > 14) mode = 'abort'; }
      if (mode === 'swipe') { last = ddx; setDx(ddx); }
    };
    const up = () => {
      window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
      if (mode === 'swipe' && Math.abs(last) > Math.min(90, width * 0.22)) go(cur + (last < 0 ? 1 : -1));
      setDx(0);
    };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  };

  const positions = PANELS.map((_, i) => { const rel = (((i - cur) % 3) + 3) % 3; return rel === 2 ? -1 : rel; });
  const jumped = positions.map((p, i) => Math.abs(p - prevPos.current[i]) > 1);
  useEffect(() => { prevPos.current = positions; });

  const planningTools = TRACKERS.filter((t) => t.cat === 'planning');

  return (
    <div className="fixed inset-0 flex flex-col bg-bg sd-paper" style={{ ['--sd' as string]: panel.color }}>
      <header className="shrink-0 flex items-center gap-0.5 px-1 pt-[max(0.5rem,env(safe-area-inset-top))] pb-1.5 border-b-2" style={{ borderColor: panel.color + '55', background: panel.soft }}>
        <button type="button" onClick={() => act(A.home)} aria-label="Back to bedroom" className="h-10 w-10 shrink-0 grid place-items-center rounded-full hover:bg-surface2"><ArrowLeft size={22} /></button>
        <div className="flex-1 min-w-0">
          <div className="font-display text-lg font-semibold leading-tight truncate" style={{ color: panel.color }}>{panel.label}</div>
          <div className="text-[10.5px] text-muted -mt-0.5 truncate">StrucDoist · swipe to switch</div>
        </div>
        <SyncBadge compact />
        <button type="button" onClick={() => setTools(true)} aria-label="More planning tools" className="h-10 w-10 shrink-0 grid place-items-center rounded-full hover:bg-surface2"><MoreHorizontal size={22} /></button>
        <button type="button" onClick={() => act(A.home)} aria-label="Home: bedroom" className="h-10 w-10 shrink-0 grid place-items-center rounded-full text-muted hover:bg-surface2"><Home size={21} /></button>
      </header>

      <main className="relative flex-1 min-h-0 overflow-hidden touch-pan-y" onPointerDown={onPointerDown}>
        {PANELS.map((p, i) => (
          <section key={p.id} aria-label={p.label} aria-hidden={i !== cur}
            className={cx('absolute inset-0', p.id === 'timeline' ? 'overflow-hidden' : 'overflow-y-auto overscroll-contain')}
            style={{ transform: `translateX(calc(${positions[i] * 100}% + ${dx}px))`, transition: dx || jumped[i] ? 'none' : 'transform 260ms cubic-bezier(.2,.8,.2,1)', visibility: positions[i] !== 0 && !dx ? 'hidden' : undefined }}>
            {p.id === 'inbox' && <InboxPanel accent={p.color} onOpen={setEditing} />}
            {p.id === 'agenda' && <AgendaPanel accent={p.color} day={day} setDay={setDay} onOpen={setEditing} />}
            {p.id === 'timeline' && <div className="h-full pb-[calc(64px+env(safe-area-inset-bottom))]"><TimelinePanel accent={p.color} day={day} setDay={setDay} onOpen={setEditing} /></div>}
          </section>
        ))}
      </main>

      <nav aria-label="Planner views" className="fixed bottom-0 inset-x-0 z-30 border-t-2 bg-bg/95 backdrop-blur pb-[env(safe-area-inset-bottom)]" style={{ borderColor: panel.color + '55' }}>
        <div className="mx-auto max-w-xl grid grid-cols-3">
          {PANELS.map((p, i) => {
            const Icon = ICONS[p.id]; const on = i === cur;
            return (
              <button key={p.id} type="button" onClick={() => go(i)} aria-current={on ? 'page' : undefined} className="flex flex-col items-center justify-center gap-0.5 min-h-16">
                <span className="h-9 w-14 rounded-full grid place-items-center transition-all" style={on ? { background: p.color, color: '#fff', boxShadow: `0 0 18px ${p.color}aa` } : { color: p.color + 'aa' }}><Icon size={22} /></span>
                <span className={cx('text-[11px] font-bold', !on && 'text-muted')} style={on ? { color: p.color } : undefined}>{p.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <DragGhost />
      <ItemEditor item={editing} onClose={() => setEditing(null)} />
      <Sheet open={tools} onClose={() => setTools(false)} title="Planning tools & settings">
        <DemoCleanup onDone={() => setTools(false)} />
        <div className="grid grid-cols-2 gap-2">
          {planningTools.map((t) => (
            <button key={t.id} type="button" onClick={() => { setTools(false); act(A.go, { view: 'tracker', cat: 'planning', tracker: t.id }); }} className="rounded-2xl border-2 border-line bg-surface p-3 text-left min-h-16">
              <div className="font-semibold">{t.icon} {t.title}</div><div className="text-xs text-muted line-clamp-2">{t.blurb}</div>
            </button>
          ))}
        </div>
        <h3 className="text-lg mt-5 mb-2">Planner settings</h3>
        <AreaSettings cat="planning" />
      </Sheet>
    </div>
  );
}

/** Removes the first-launch demo tasks (they never sync). */
function DemoCleanup({ onDone }: { onDone: () => void }) {
  const s = useApp();
  const demo = s.tasks.filter((t) => t.sample);
  if (!demo.length) return null;
  const remove = () => {
    const before = structuredClone(demo);
    act((st: AppState) => { st.tasks = st.tasks.filter((t) => !t.sample); });
    onDone();
    undoToast(`Removed ${before.length} demo task${before.length > 1 ? 's' : ''}`, () => act((st: AppState) => { st.tasks.push(...before); }));
  };
  return (
    <div className="rounded-2xl border-2 border-line bg-surface2/60 p-3 mb-3">
      <div className="font-semibold">🧹 {demo.length} demo task{demo.length > 1 ? 's' : ''} from first launch</div>
      <p className="text-xs text-muted">They stay on this device and never sync to your account.</p>
      <button type="button" onClick={remove} className="mt-2 rounded-full border-2 border-line px-3 min-h-9 text-sm font-bold">Remove demo tasks</button>
    </div>
  );
}

function DragGhost() {
  const d = useDrag();
  if (!d.payload) return null;
  return (
    <div className="fixed z-[80] pointer-events-none -translate-x-1/2 -translate-y-[120%] rounded-2xl px-3 py-2 text-sm font-bold text-white shadow-cozy max-w-[70vw] truncate" style={{ left: d.x, top: d.y, background: d.payload.item.color, opacity: 0.95 }}>
      {d.payload.item.icon} {d.payload.item.title}{d.over ? '' : ' · drop on a day or time'}
    </div>
  );
}
