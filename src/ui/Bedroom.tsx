// The homepage: one wide illustrated room you swipe through.
import { useEffect, useRef, useState } from 'react';
import { act, useApp, useNow } from '../store/store';
import * as A from '../core/actions';
import { ZONES, sceneFor, type Hotspot, type Scene } from '../scene/bedroom';
import { useIsDeveloper } from '../foundation/auth';
import { binState } from '../core/chores';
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
import { Settings } from 'lucide-react';
import { usePhoto } from '../services/photos';

const fmtHHMM = (t: number) => { const d = new Date(t); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

export function Bedroom() {
  const s = useApp();
  const owner = useIsDeveloper();
  const BEDROOM = sceneFor(s.settings.sceneId, owner);
  const now = useNow(30_000);
  const scroller = useRef<HTMLDivElement>(null);
  const artRef = useRef<HTMLDivElement>(null);
  /** Art x (pixels) ↔ scroll position, allowing for the margins either side. */
  const artToScroll = (el: HTMLElement, x: number) => (artRef.current?.offsetLeft ?? 0) + (x / BEDROOM.width) * (artRef.current?.offsetWidth ?? el.scrollWidth);
  const today = dateKey(now);
  useEffect(() => {
    const el = scroller.current; if (!el) return;
    const saved = Number(sessionStorageGet('neurotica.roomScroll'));
    const z0 = ZONES.find((z) => z.id === BEDROOM.startZone) ?? ZONES[0];
    el.scrollLeft = Number.isFinite(saved) && saved > 0 ? saved : Math.max(0, artToScroll(el, (z0.x0 + z0.x1) / 2) - el.clientWidth / 2);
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
  const zoneAt = (el: HTMLElement) => {
    // At either end the end area is the one you're looking at, even if its middle can't reach the centre.
    if (el.scrollLeft <= 2) return ZONES[0].id;
    if (el.scrollLeft >= el.scrollWidth - el.clientWidth - 2) return ZONES[ZONES.length - 1].id;
    const w = artRef.current?.offsetWidth ?? el.scrollWidth; const x0 = artRef.current?.offsetLeft ?? 0;
    const art = ((el.scrollLeft + el.clientWidth / 2 - x0) / w) * BEDROOM.width;
    return (ZONES.find((z) => art >= z.x0 && art < z.x1) ?? (art < 0 ? ZONES[0] : ZONES[ZONES.length - 1])).id;
  };
  const [zone, setZone] = useState(BEDROOM.startZone);
  useEffect(() => { const el = scroller.current; if (el) setZone(zoneAt(el)); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const goZone = (z: (typeof ZONES)[number]) => { const el = scroller.current; if (!el) return; const mid = artToScroll(el, (z.x0 + z.x1) / 2); el.scrollTo({ left: Math.max(0, Math.min(el.scrollWidth - el.clientWidth, mid - el.clientWidth / 2)), behavior: 'smooth' }); setZone(z.id); };
  const [hideDemo, setHideDemo] = useState(() => sessionStorageGet('neurotica.hideDemo') === '1');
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
      <div ref={scroller} onScroll={(e) => { sessionStorageSet('neurotica.roomScroll', String(e.currentTarget.scrollLeft)); setZone(zoneAt(e.currentTarget)); }} className="flex-1 min-h-0 overflow-x-auto overflow-y-hidden no-scrollbar snap-x" aria-label="Apartment. Scroll sideways to see the whole room.">
        <div className="h-full flex w-max mx-auto">
        <div ref={artRef} className="relative h-full shrink-0" style={{ aspectRatio: `${BEDROOM.width} / ${BEDROOM.height}` }}>
          {/* 1. your wallpaper photo (optional)  2. the artwork  3. objects, labels and badges, drawn separately from the art */}
          {wall && BEDROOM.objectsImage && <div aria-hidden className="absolute inset-x-0 pointer-events-none overflow-hidden" style={{ top: `${(BEDROOM.wall.y0 / BEDROOM.height) * 100}%`, height: `${((BEDROOM.wall.y1 - BEDROOM.wall.y0) / BEDROOM.height) * 100}%`, background: '#3a2226' }}>
            <img src={wall} alt="" className="h-full w-full object-cover select-none" style={{ objectPosition: `50% ${s.settings.wallpaper?.focusY ?? 50}%` }} draggable={false} />
            <div className="absolute inset-0" style={{ background: `rgba(30, 12, 16, ${(s.settings.wallpaper?.dim ?? 25) / 100})` }} />
          </div>}
          <img src={wall && BEDROOM.objectsImage ? BEDROOM.objectsImage : BEDROOM.image} alt="" className="absolute inset-0 h-full w-full select-none pointer-events-none" style={{ imageRendering: BEDROOM.rendering === 'pixelated' ? 'pixelated' : undefined }} draggable={false} />
          {BEDROOM.hotspots.map((h) => {
            const n = h.badge && roomOn(h.cat) ? badges[h.badge] ?? 0 : 0;
            return <RoomObject key={h.id} sc={BEDROOM} h={h} n={n} labels={s.settings.showLabels} outline={s.settings.showHotspots} bin={h.sprite === 'bin' ? (s.settings.choresCalm ? 'empty' : binState(s, today)) : undefined} sparkle={h.sprite === 'bin' && !s.settings.choresCalm && !!s.choreSparkleAt && now - s.choreSparkleAt < 60_000} />;
          })}
        </div>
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

const pct = (v: number, of: number) => `${(v / of) * 100}%`;
function openObject(h: Hotspot) { if (h.tracker) act(A.go, { view: 'tracker', cat: h.cat, tracker: h.tracker }); else act(A.openCategory, h.cat); }

/** One tappable object: a transparent box over the art (at least 44×44), its label and badge. */
function RoomObject({ sc: BEDROOM, h, n, labels, outline, bin, sparkle }: { sc: Scene; h: Hotspot; n: number; labels: boolean; outline: boolean; bin?: 'empty' | 'part' | 'full' | 'over'; sparkle?: boolean }) {
  const meta = catMeta(h.cat);
  const cx0 = h.x + h.w / 2, cy0 = h.y + h.h / 2;
  const name = `${h.label}: ${meta.title}${n ? `, ${n} waiting` : ''}`;
  return (
    <>
      {bin && <div aria-hidden className={cx('absolute pointer-events-none', sparkle && 'bin-sparkle')} style={{ left: pct(h.x, BEDROOM.width), top: pct(h.y, BEDROOM.height), width: pct(h.w, BEDROOM.width), height: pct(h.h, BEDROOM.height) }}>
        <img src={`./art/props/bin-${bin}.png`} alt="" className="h-full w-full select-none" style={{ imageRendering: 'pixelated' }} draggable={false} />
      </div>}
      <button type="button" onClick={() => openObject(h)} aria-label={name}
        className={cx('room-obj absolute -translate-x-1/2 -translate-y-1/2 rounded-2xl', outline && 'outline outline-2 outline-dashed outline-[#e8836b] bg-[#e8836b]/10')}
        style={{ left: pct(cx0, BEDROOM.width), top: pct(cy0, BEDROOM.height), width: `max(44px, ${pct(h.w, BEDROOM.width)})`, height: `max(44px, ${pct(h.h, BEDROOM.height)})` }}>
        {n > 0 && !h.label_at && <Badge n={n} cat={h.cat} />}
      </button>
      {h.label_at && (
        <button type="button" tabIndex={-1} aria-hidden onClick={() => openObject(h)}
          className={cx('room-tag absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap select-none', !labels && 'room-tag-hidden')}
          style={{ left: pct(h.label_at.x, BEDROOM.width), top: pct(h.label_at.y, BEDROOM.height) }}>
          {labels && <span className="room-label">{h.label}</span>}
          {n > 0 && <Badge n={n} cat={h.cat} />}
        </button>
      )}
    </>
  );
}
function Badge({ n, cat }: { n: number; cat: Hotspot['cat'] }) {
  return <span className="badge-wiggle absolute -top-3 -right-3 min-w-5 h-5 px-1 rounded-full text-white text-[11px] font-bold grid place-items-center shadow pointer-events-none" style={{ background: cat === 'routines' ? 'rgb(var(--bad))' : catMeta(cat).color }}>{n}</span>;
}

function sessionStorageGet(k: string) { try { return sessionStorage.getItem(k); } catch { return null; } }
function sessionStorageSet(k: string, v: string) { try { sessionStorage.setItem(k, v); } catch { /* ignore */ } }
