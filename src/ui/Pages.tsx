import { usePersonal, TRACKER_MODULE } from '../personal';
// Category page and tracker page frames.
import { ChevronLeft, Home } from 'lucide-react';
import type { CategoryId } from '../core/types';
import { act, useApp, useNow } from '../store/store';
import * as A from '../core/actions';
import { TRACKERS, catMeta, trackerMeta } from '../features/catalog';
import { COMPONENTS } from '../features/registry';
import { Card, Empty } from './kit';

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

export function CategoryPage({ cat }: { cat: CategoryId }) {
  const s = useApp(); const now = useNow(30_000);
  const P = usePersonal();
  const meta = catMeta(cat);
  // A tracker shows when its module is on (and the old per-tracker switch allows it).
  const trackers = TRACKERS.filter((t) => t.cat === cat && (t.required || (s.settings.enabledTrackers[t.id] !== false && (TRACKER_MODULE[t.id] == null || P.enabled(TRACKER_MODULE[t.id]!)))));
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
        {!trackers.length && <Empty icon="🙈" title="All trackers here are hidden" body="Turn modules on in Phone → How neurotic are we?" />}
      </div>
    </div>
  );
}

export function TrackerPage({ cat, tracker, param, openDev }: { cat: CategoryId; tracker: string; param?: string; openDev: () => void }) {
  const meta = catMeta(cat);
  const t = trackerMeta(tracker);
  const C = COMPONENTS[tracker];
  const title = tracker === 'run' ? 'Routine' : t?.title ?? 'Tracker';
  return (
    <div className="min-h-full">
      <TopBar title={title} color={meta.color} onBack={() => act(A.openCategory, cat)} backLabel={meta.object} />
      <div className="mx-auto max-w-2xl px-4 pt-4 pb-24">
        {C ? <C key={`${tracker}:${param ?? ''}`} param={param} openDev={openDev} /> : <Empty icon="🤔" title="Not found" />}
      </div>
    </div>
  );
}

