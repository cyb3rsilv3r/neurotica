import { usePersonal, TRACKER_MODULE, setModulePref, MODULES } from '../personal';
// Category page and tracker page frames.
import { ChevronLeft, Home } from 'lucide-react';
import type { CategoryId } from '../core/types';
import { act, useApp, useNow } from '../store/store';
import * as A from '../core/actions';
import { TRACKERS, catMeta, trackerMeta } from '../features/catalog';
import { COMPONENTS } from '../features/registry';
import { Button, Card, Empty } from './kit';

function TopBar({ title, color, onBack, backLabel }: { title: string; color: string; onBack: () => void; backLabel: string }) {
  return (
    <div className="sticky top-0 z-30 safe-top bg-bg/95 backdrop-blur border-b-2 border-line">
      <div className="mx-auto max-w-2xl flex items-center gap-2 px-3 h-14">
        <button onClick={onBack} className="flex items-center gap-0.5 h-10 pr-3 pl-1 rounded-xl font-bold text-muted hover:bg-surface2" aria-label={`Back to ${backLabel}`}><ChevronLeft size={22} />{backLabel}</button>
        <span className="flex-1 text-center font-display font-semibold truncate" style={{ color }}>{title}</span>
        <button onClick={() => act(A.home)} className="h-10 w-10 grid place-items-center rounded-xl text-muted hover:bg-surface2" aria-label="Back to bedroom"><Home size={21} /></button>
      </div>
    </div>
  );
}

function useVisibleTrackers(cat: CategoryId) {
  const s = useApp(); const P = usePersonal();
  // A tracker shows when its module is on (and the old per-tracker switch allows it).
  return TRACKERS.filter((t) => t.cat === cat && (t.required || (s.settings.enabledTrackers[t.id] !== false && (TRACKER_MODULE[t.id] == null || P.enabled(TRACKER_MODULE[t.id]!)))));
}
/** Objects that hold a single tracker open it straight away: one tap, no menu. */
function useSoloTracker(cat: CategoryId) { const v = useVisibleTrackers(cat); return v.length === 1 ? v[0].id : null; }

export function CategoryPage({ cat, openDev }: { cat: CategoryId; openDev: () => void }) {
  const s = useApp(); const now = useNow(30_000);
  const meta = catMeta(cat);
  const trackers = useVisibleTrackers(cat);
  if (trackers.length === 1) return <TrackerPage cat={cat} tracker={trackers[0].id} openDev={openDev} />;
  return (
    <div className="min-h-full">
      <TopBar title="" color={meta.color} onBack={() => act(A.home)} backLabel="Bedroom" />
      <div className="mx-auto max-w-2xl px-4 pb-16">
        <div className="rounded-4xl mt-4 p-5 border-2 border-line shadow-cozy paper" style={{ background: `linear-gradient(135deg, ${meta.color}33, ${meta.color}11)` }}>
          <div className="text-5xl" aria-hidden>{meta.emoji}</div>
          <p className="text-sm font-bold text-muted mt-2">{meta.object}</p>
          <h1 className="text-3xl font-semibold leading-tight">{meta.title}</h1>
          <p className="text-muted mt-1">{meta.blurb}</p>
        </div>
        <div className="grid grid-cols-2 gap-3 mt-5">
          {trackers.map((t) => (
            <Card key={t.id} onClick={() => act(A.go, { view: 'tracker', cat, tracker: t.id })} className="!p-3.5 min-h-[120px] flex flex-col">
              <span className="text-3xl" aria-hidden>{t.icon}</span>
              <span className="font-display font-semibold leading-tight mt-2">{t.title}</span>
              <span className="text-xs text-muted mt-0.5 flex-1">{t.summary?.(s, now) ?? t.blurb}</span>
            </Card>
          ))}
        </div>
        {!trackers.length && <SwitchedOff cat={cat} />}
      </div>
    </div>
  );
}

/** A tracker always lives under the object that owns it, even if an old link named another room. */
export const homeOf = (tracker: string, fallback: CategoryId): CategoryId => trackerMeta(tracker)?.cat ?? fallback;

export function TrackerPage({ cat: linked, tracker, param, openDev }: { cat: CategoryId; tracker: string; param?: string; openDev: () => void }) {
  const cat = homeOf(tracker, linked);
  const meta = catMeta(cat);
  const t = trackerMeta(tracker);
  const solo = useSoloTracker(cat) === tracker;
  const C = COMPONENTS[tracker];
  const title = tracker === 'run' ? 'Routine' : t?.title ?? 'Tracker';
  return (
    <div className="min-h-full">
      <TopBar title={solo ? meta.title : title} color={meta.color} onBack={() => (solo ? act(A.home) : act(A.openCategory, cat))} backLabel={solo ? 'Bedroom' : meta.object} />
      <div className="mx-auto max-w-2xl px-4 pt-4 pb-24">
        {C ? <C key={`${tracker}:${param ?? ''}`} param={param} openDev={openDev} /> : <Empty icon="🤔" title="Not found" />}
      </div>
    </div>
  );
}


/** A room whose modules are all off: one tap turns them back on. Nothing was deleted. */
function SwitchedOff({ cat }: { cat: CategoryId }) {
  const meta = catMeta(cat);
  const mods = [...new Set(TRACKERS.filter((t) => t.cat === cat).map((t) => TRACKER_MODULE[t.id]).filter((m): m is string => !!m))];
  const names = mods.map((m) => MODULES.find((x) => x.id === m)?.name ?? m);
  return (
    <Card className="mt-5 text-center">
      <div className="text-4xl" aria-hidden>{meta.emoji}</div>
      <h2 className="text-2xl mt-1">{meta.title} is switched off</h2>
      <p className="text-sm text-muted mt-1">Turn it on to start using it here. You can switch it off again any time; nothing gets deleted.</p>
      {mods.length > 0 && <Button variant="primary" className="mt-3" onClick={() => mods.forEach((m) => setModulePref(m, { enabled: true }))}>Turn on {names.join(' & ')}</Button>}
    </Card>
  );
}
