import { useEffect, useRef, useState } from 'react';
import { Wrench } from 'lucide-react';
import { act, toast, useApp } from './store/store';
import * as A from './core/actions';
import type { Route } from './core/types';
import { Bedroom } from './ui/Bedroom';
import { CategoryPage, TrackerPage, homeOf } from './ui/Pages';
import { TRACKERS } from './features/catalog';
import { AlarmRinger, DevPanel, LockBanner } from './ui/Overlays';
import { ConfirmHost, Toasts, setPhotoErrorHandler } from './ui/kit';
import { useLocal } from './foundation';
import { readPrefs } from './personal';
import { Onboarding } from './personal/Onboarding';
import { SimplicityBanner } from './personal/Settings';
import { AssistantButton } from './assistant/Assistant';
import { StrucDoist } from './planner/StrucDoist';

setPhotoErrorHandler((t) => toast(t, 'bad'));

const parent = (r: Route): Route | null => {
  if (r.view === 'tracker') { const cat = homeOf(r.tracker, r.cat); return TRACKERS.filter((t) => t.cat === cat).length === 1 ? { view: 'home' } : { view: 'category', cat }; }
  return r.view === 'category' ? { view: 'home' } : null;
};

export default function App() {
  const s = useApp();
  const r = s.route;
  const [dev, setDev] = useState(false);
  const depth = useRef(0);
  const store = useLocal();
  const prefs = readPrefs();

  useEffect(() => {
    document.documentElement.className = `theme-${s.settings.theme}${prefs.reducedMotion ? ' reduce-motion' : ''}`;
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', s.settings.theme === 'night' ? '#1e1a2b' : '#f6ece0');
  }, [s.settings.theme, prefs.reducedMotion]);

  // Hardware/browser back goes up one level (tracker → category → bedroom).
  useEffect(() => {
    const onPop = () => { const p = parent(useAppRoute()); if (p) { depth.current = Math.max(0, depth.current - 1); act(A.go, p); } };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const key = JSON.stringify(r);
  useEffect(() => {
    window.scrollTo({ top: 0 });
    if (r.view !== 'home' && depth.current < 2) { try { history.pushState({ n: ++depth.current }, ''); } catch { /* sandboxed */ } }
    if (r.view === 'home') depth.current = 0;
  }, [key]); // eslint-disable-line

  return (
    <div className="h-full">
      {r.view === 'home' && <div className="h-[100dvh]"><Bedroom /></div>}
      {r.view === 'category' && (r.cat === 'planning' ? <StrucDoist /> : <CategoryPage cat={r.cat} openDev={() => setDev(true)} />)}
      {r.view === 'tracker' && <TrackerPage cat={r.cat} tracker={r.tracker} param={r.param} openDev={() => setDev(true)} />}
      {s.settings.devPanel && r.view === 'home' && <button onClick={() => setDev(true)} aria-label="Open test panel" className="fixed z-40 right-3 bottom-3 h-11 w-11 rounded-full bg-surface border-2 border-line grid place-items-center text-muted shadow-cozy mb-[env(safe-area-inset-bottom)]"><Wrench size={18} /></button>}
      {store.ready && !prefs.onboardingCompleted && <Onboarding />}
      <SimplicityBanner />
      {store.ready && prefs.onboardingCompleted && <AssistantButton />}
      <LockBanner />
      <AlarmRinger />
      <DevPanel open={dev} onClose={() => setDev(false)} />
      <ConfirmHost />
      <Toasts />
    </div>
  );
}

import { getState } from './store/store';
function useAppRoute() { return getState().route; }
