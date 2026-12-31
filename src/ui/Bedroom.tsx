// The homepage: one wide illustrated room you swipe through.
import { useEffect, useRef, useState } from 'react';
import { act, useApp, useNow } from '../store/store';
import * as A from '../core/actions';
import { ZONES, BEDROOM } from '../scene/bedroom';
import { catMeta, TRACKERS } from '../features/catalog';
import { usePersonal, TRACKER_MODULE } from '../personal';
import { agendaFor } from '../core/agenda';
import { ringing } from '../core/engine';
import { dateKey, fmtDate, fmtTime } from '../core/time';
import { Button, askConfirm, cx } from './kit';
import { startFresh } from '../store/fresh';
import { NowNextCard } from './NowNext';
import { SettleCard } from './Settle';
import { WeeklyNudge } from '../features/weekly';
import { WindowGarden } from '../features/garden';
import { Settings } from 'lucide-react';
import { usePhoto } from '../services/photos';

const fmtHHMM = (t: number) => { const d = new Date(t); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

export function Bedroom() {
  const s = useApp();
  const now = useNow(30_000);
  const scroller = useRef<HTMLDivElement>(null);
  const today = dateKey(now);
  useEffect(() => {
    const el = scroller.current; if (!el) return;
    const saved = Number(sessionStorageGet('neurotica.roomScroll'));
    el.scrollLeft = Number.isFinite(saved) && saved > 0 ? saved : (el.scrollWidth - el.clientWidth) * BEDROOM.initialScroll;
  }, []);
  const open = agendaFor(s, today, today).filter((e) => !e.done).length;
  const badges: Record<string, number> = {
    planning: open,
    routines: ringing(s, now).length,
    phone: s.inbox.filter((i) => !i.read).length,
    pillbox: agendaFor(s, today, today).filter((e) => e.src === 'med' && !e.done && (!e.time || e.time <= fmtHHMM(now))).length,
    pets: agendaFor(s, today, today).filter((e) => e.src === 'petcare' && !e.done && (!e.time || e.time <= fmtHHMM(now))).length,
  };
  const P = usePersonal();
  const wall = usePhoto(s.settings.wallpaper?.photoId);
  const zoneAt = (el: HTMLElement) => { const art = (el.scrollLeft + el.clientWidth / 2) / el.scrollWidth * BEDROOM.width; return (ZONES.find((z) => art >= z.x0 && art < z.x1) ?? ZONES[ZONES.length - 1]).id; };
  const [zone, setZone] = useState('desk');
  useEffect(() => { const el = scroller.current; if (el) setZone(zoneAt(el)); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const goZone = (z: (typeof ZONES)[number]) => { const el = scroller.current; if (!el) return; const mid = ((z.x0 + z.x1) / 2 / BEDROOM.width) * el.scrollWidth; el.scrollTo({ left: Math.max(0, mid - el.clientWidth / 2), behavior: 'smooth' }); setZone(z.id); };
  const [hideDemo, setHideDemo] = useState(() => sessionStorageGet('neurotica.hideDemo') === '1');
  const hour = new Date(now).getHours();
  const sky = hour >= 5 && hour < 8 ? 'linear-gradient(#6f7fbf, #e9a98f)'
    : hour >= 8 && hour < 16 ? 'linear-gradient(#7fb4e6, #cfe6f5)'
    : hour >= 16 && hour < 20 ? null
    : 'linear-gradient(rgb(8 10 36 / .75), rgb(20 18 50 / .55))';
  const roomOn = (cat: string) => TRACKERS.some((t) => t.cat === cat && (t.required || TRACKER_MODULE[t.id] == null || P.enabled(TRACKER_MODULE[t.id]!)));
  const greet = new Date(now).getHours() < 12 ? 'Good morning' : new Date(now).getHours() < 18 ? 'Good afternoon' : 'Good evening';
  return (
    <div className="h-full flex flex-col">
      <header className="safe-top px-4 pt-3 pb-2 flex items-end justify-between">
        <div>
          <p className="serif-italic text-base text-accent leading-none">Neurotica</p>
          <h1 className="text-[2rem] mt-1"><span className="serif-italic font-semibold">{greet}</span>{s.settings.name ? `, ${s.settings.name}` : ''}</h1>
          <p className="text-sm text-muted font-semibold">{fmtDate(today, { weekday: 'long', month: 'long', day: 'numeric' })} · {fmtTime(now, s.settings.timeFormat)}</p>
        </div>
        <span className="text-xs text-muted font-semibold md:hidden" aria-hidden>swipe →</span>
      </header>
      <NowNextCard s={s} now={now} />
      <SettleCard s={s} />
      <WeeklyNudge s={s} />
      {s.settings.demoData && !hideDemo && (
        <div className="mx-4 mb-2 flex items-center gap-3 rounded-2xl border-2 border-accent/40 bg-surface px-3 py-2">
          <p className="flex-1 text-sm"><b>This is example data.</b> <span className="text-muted">Clear it to start with your own.</span></p>
          <Button size="sm" variant="primary" onClick={() => askConfirm('Clear the example data and start empty? Your settings, theme and name stay.', startFresh)}>Start fresh</Button>
          <button type="button" aria-label="Hide for now" onClick={() => { setHideDemo(true); sessionStorageSet('neurotica.hideDemo', '1'); }} className="h-8 w-8 grid place-items-center rounded-full text-muted">✕</button>
        </div>
      )}
      <div ref={scroller} onScroll={(e) => { sessionStorageSet('neurotica.roomScroll', String(e.currentTarget.scrollLeft)); setZone(zoneAt(e.currentTarget)); }} className="flex-1 min-h-0 overflow-x-auto overflow-y-hidden no-scrollbar snap-x" aria-label="Bedroom. Scroll sideways to see the whole room.">
        <div className="relative h-full mx-auto" style={{ aspectRatio: `${BEDROOM.width} / ${BEDROOM.height}` }}>
          {wall && <div aria-hidden className="absolute inset-x-0 pointer-events-none overflow-hidden" style={{ top: `${(BEDROOM.wall.y0 / BEDROOM.height) * 100}%`, height: `${((BEDROOM.wall.y1 - BEDROOM.wall.y0) / BEDROOM.height) * 100}%`, background: '#3a2226' }}>
            <img src={wall} alt="" className="h-full w-full object-cover select-none" style={{ objectPosition: `50% ${s.settings.wallpaper?.focusY ?? 50}%` }} draggable={false} />
            {/* a soft wash so the room's objects and labels still read on any photo */}
            <div className="absolute inset-0" style={{ background: `rgba(30, 12, 16, ${(s.settings.wallpaper?.dim ?? 25) / 100})` }} />
          </div>}
          <img src={wall ? BEDROOM.objectsImage : BEDROOM.image} alt="" className="absolute inset-0 h-full w-full select-none pointer-events-none" draggable={false} />
          {/* The window follows your real time of day (the painted sky is dusk). */}
          {sky && <div aria-hidden className="absolute pointer-events-none transition-[background] duration-[2000ms]" style={{ left: `${((698 + 650) / BEDROOM.width) * 100}%`, top: `${(156 / BEDROOM.height) * 100}%`, width: `${(324 / BEDROOM.width) * 100}%`, height: `${(290 / BEDROOM.height) * 100}%`, background: sky, borderRadius: '0.4%' }} />}
          {/* Fruits of your labour: habit plants growing in the window box */}
          <div aria-hidden className="absolute pointer-events-none" style={{ left: `${((706 + 650) / BEDROOM.width) * 100}%`, top: `${(300 / BEDROOM.height) * 100}%`, width: `${(308 / BEDROOM.width) * 100}%`, height: `${(248 / BEDROOM.height) * 100}%` }}><WindowGarden s={s} /></div>
          {BEDROOM.hotspots.map((h) => {
            const meta = catMeta(h.cat);
            const n = roomOn(h.cat) ? badges[h.cat] ?? 0 : 0;
            return (
              <button key={h.label} onClick={() => (h.tracker ? act(A.go, { view: 'tracker', cat: h.cat, tracker: h.tracker }) : act(A.openCategory, h.cat))} aria-label={`${h.label}: ${meta.title}${n ? `, ${n} waiting` : ''}`}
                className={cx('room-obj absolute rounded-3xl', s.settings.showHotspots && 'outline outline-2 outline-dashed outline-[#e8836b] bg-[#e8836b]/10')}
                style={{ left: `${(h.x / BEDROOM.width) * 100}%`, top: `${(h.y / BEDROOM.height) * 100}%`, width: `${(h.w / BEDROOM.width) * 100}%`, height: `${(h.h / BEDROOM.height) * 100}%` }}>
                {n > 0 && <span className="badge-wiggle absolute -top-1 -right-1 min-w-6 h-6 px-1.5 rounded-full text-white text-xs font-bold grid place-items-center shadow" style={{ background: h.cat === 'routines' ? 'rgb(var(--bad))' : meta.color }}>{n}</span>}
                {s.settings.showLabels && <span className={cx('room-label absolute whitespace-nowrap select-none', h.labelAt === 'right' ? 'left-full ml-1.5 top-[35%]' : cx('left-1/2 -translate-x-1/2', h.labelAt === 'top' ? '-top-6' : '-bottom-6'))}>{h.label}</span>}
              </button>
            );
          })}
        </div>
      </div>
      <button type="button" data-tour="settings" onClick={() => act(A.go, { view: 'tracker', cat: 'phone', tracker: 'settings' })} aria-label="Settings"
        className="fixed z-40 left-3 bottom-[calc(env(safe-area-inset-bottom)+3.75rem)] h-12 w-12 rounded-full bg-surface border-2 border-line text-muted shadow-cozy grid place-items-center active:scale-95 transition"><Settings size={22} /></button>
      {/* Jump to an area of the apartment; scrolling updates the selected tab. */}
      <nav aria-label="Areas of the room" className="shrink-0 flex justify-around border-t-2 border-line bg-surface/95 pb-[env(safe-area-inset-bottom)]">
        {ZONES.map((z) => (
          <button key={z.id} type="button" aria-current={zone === z.id ? 'true' : undefined} onClick={() => goZone(z)} className={cx('flex-1 min-h-14 flex flex-col items-center justify-center text-[11px] font-bold', zone === z.id ? 'text-accent' : 'text-muted')}>
            <span className={cx('text-lg leading-none', zone !== z.id && 'opacity-70')}>{z.icon}</span>{z.label}
          </button>))}
      </nav>
    </div>
  );
}

function sessionStorageGet(k: string) { try { return sessionStorage.getItem(k); } catch { return null; } }
function sessionStorageSet(k: string, v: string) { try { sessionStorage.setItem(k, v); } catch { /* ignore */ } }
