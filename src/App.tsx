import { useEffect, useRef, useState } from 'react';
import { Wrench } from 'lucide-react';
import { act, getState, subscribeApp, toast, useApp } from './store/store';
import { dateKey } from './core/time';
import * as A from './core/actions';
import type { Route } from './core/types';
import { Bedroom } from './ui/Bedroom';
import { TrackerPage, homeOf } from './ui/Pages';
import { SectionPage, SECTION_TABS } from './ui/SectionPage';
import { refreshCalendars } from './features/calendars';
import { publishFree, syncRequests } from './features/social';
import { local } from './foundation';
import { TourHost, startTour, tourSeen } from './ui/Tour';
import { GuidedHost } from './features/guided';
import { FeedbackButton } from './features/feedback';
import { CheckinHost } from './assistant/checkins';
import { GoalWatcher } from './features/goals';
import { BingoWatcher } from './features/bingo';
import { GardenWatcher } from './features/garden';
import type { CategoryId } from './core/types';
import { AlarmRinger, DevPanel, LockBanner } from './ui/Overlays';
import { ConfirmHost, Toasts, setPhotoErrorHandler } from './ui/kit';
import { useLocal } from './foundation';
import { useIsDeveloper } from './foundation/auth';
import { readPrefs } from './personal';
import { FirstRun } from './personal/Welcome';
import { SimplicityBanner } from './personal/Settings';
import { AssistantButton } from './assistant/Assistant';
import { StrucDoist } from './planner/StrucDoist';

setPhotoErrorHandler((t) => toast(t, 'bad'));

const SETTINGS_IDS = new Set(['feedback', 'assistant', 'personalize', 'account', 'calendars', 'areasettings', 'reminders', 'alarmsettings', 'appearance', 'trackers', 'general']);
const parent = (r: Route): Route | null => {
  if (r.view === 'tracker' && SETTINGS_IDS.has(r.tracker)) return { view: 'tracker', cat: 'phone', tracker: 'settings' };
  if (r.view === 'tracker' && (r.tracker === 'run' || r.cat === 'planning')) return { view: 'category', cat: r.cat };
  return r.view === 'home' ? null : { view: 'home' };
};
/** Which section shows a tracker: the linked one if it has that tab, otherwise the tracker's home. */
const sectionFor = (tracker: string, linked: CategoryId): CategoryId => (SECTION_TABS[linked]?.some((t) => t.id === tracker) || (linked === 'phone' && SETTINGS_IDS.has(tracker)) ? linked : homeOf(tracker, linked));

export default function App() {
  const s = useApp();
  const r = s.route;
  const [dev, setDev] = useState(false);
  const developer = useIsDeveloper(); // only the owner account gets the test tools
  const depth = useRef(0);
  const store = useLocal();
  const prefs = readPrefs();

  // First time in the room after setup: offer the guided tour once.
  useEffect(() => { if (store.ready && prefs.onboardingCompleted && !tourSeen()) { const t = setTimeout(startTour, 900); return () => clearTimeout(t); } }, [store.ready, prefs.onboardingCompleted]);
  // Finishing your morning routine opens today's briefing, once a day.
  useEffect(() => { const off = subscribeApp(() => {
    const st = getState(); const d = dateKey(Date.now());
    const done = st.routines.some((r) => r.category === 'morning' && st.completions[`routine:${r.id}@${d}`]);
    if (!done || st.morning[d]?.briefedAt || st.morning[d]?.completedAt) return; // already briefed in the morning check-in
    try { if (localStorage.getItem('neurotica.briefed') === d) return; localStorage.setItem('neurotica.briefed', d); } catch { return; }
    setTimeout(() => act(A.go, { view: 'tracker', cat: 'routines', tracker: 'briefing' }), 600);
  }); return () => { off(); }; }, []);
  // Outside calendars: refresh on open and when you come back to the app (at most every 30 min).
  // Social calendar: refresh shared free times and pick up new requests.
  useEffect(() => {
    const run = () => { try { publishFree(); syncRequests(); } catch (e) { console.warn(e); } };
    const t = setTimeout(run, 3000); const unsub = local.subscribe(() => syncRequests());
    const v = () => { if (document.visibilityState === 'visible') run(); };
    document.addEventListener('visibilitychange', v);
    return () => { clearTimeout(t); unsub(); document.removeEventListener('visibilitychange', v); };
  }, []);
  useEffect(() => { void refreshCalendars(); const v = () => { if (document.visibilityState === 'visible') void refreshCalendars(); }; document.addEventListener('visibilitychange', v); return () => document.removeEventListener('visibilitychange', v); }, []);
  useEffect(() => {
    document.documentElement.className = `theme-${s.settings.theme}${prefs.reducedMotion ? ' reduce-motion' : ''}`;
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', s.settings.theme === 'night' ? '#1e1a2b' : s.settings.theme === 'noir' ? '#1d1216' : s.settings.theme === 'academia' ? '#f0e6da' : '#f6ece0');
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
      {r.view === 'category' && (r.cat === 'planning' ? <StrucDoist /> : <SectionPage cat={r.cat} openDev={() => setDev(true)} />)}
      {r.view === 'tracker' && (r.tracker === 'run' ? <TrackerPage cat={r.cat} tracker={r.tracker} param={r.param} openDev={() => setDev(true)} /> : <SectionPage cat={sectionFor(r.tracker, r.cat)} tracker={r.tracker} param={r.param} openDev={() => setDev(true)} />)}
      {developer && s.settings.devPanel && r.view === 'home' && <button onClick={() => setDev(true)} aria-label="Open test panel" className="fixed z-40 right-3 bottom-[calc(env(safe-area-inset-bottom)+7.75rem)] h-11 w-11 rounded-full bg-surface border-2 border-line grid place-items-center text-muted shadow-cozy"><Wrench size={18} /></button>}
      {store.ready && !prefs.onboardingCompleted && <FirstRun />}
      <SimplicityBanner />
      {store.ready && prefs.onboardingCompleted && <AssistantButton />}
      <LockBanner />
      <AlarmRinger />
      {developer && <DevPanel open={dev} onClose={() => setDev(false)} />}
      <ConfirmHost />
      <Toasts />
      <TourHost />
      <GuidedHost />
      <FeedbackButton />
      <CheckinHost />
      <GoalWatcher />
      <BingoWatcher />
      <GardenWatcher />
    </div>
  );
}

function useAppRoute() { return getState().route; }
