// The guided tour. A caption at the bottom says what to do while an on-screen
// cursor glides to the thing to tap. Steps move on when you actually do it
// (or tap Next on look-only steps). Along the way it logs a few starter
// things, filled in for you, that you can keep or delete.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { AppState } from '../core/types';
import { act, getState, subscribeApp } from '../store/store';
import * as A from '../core/actions';
import { dateKey } from '../core/time';

interface Step {
  text: string;
  /** What the cursor points at. Missing target = a caption-only step. */
  target?: () => Element | null;
  /** Moves on once this is true about the app. */
  until?: (s: AppState, start: AppState) => boolean;
  /** Moves on when the target itself is tapped. */
  tap?: boolean;
  /** Fills the target input with an example, as if typed. */
  fill?: string;
  /** Before the step: put the app in the right place. */
  before?: () => void;
}

const vis = (el: Element | null) => { if (!el) return null; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 ? el : null; };
const q = (sel: string) => () => [...document.querySelectorAll(sel)].map(vis).find(Boolean) ?? null;
const byText = (sel: string, text: string) => () => [...document.querySelectorAll(sel)].find((e) => e.textContent?.trim() === text && vis(e)) ?? null;
const today = () => dateKey(Date.now());

const STEPS: Step[] = [
  { text: 'Welcome home. This bedroom is your whole planner: every object opens one part of your life. Swipe sideways to see the rest of the room.', before: () => act(A.home) },
  { text: 'Let’s plan something. Tap the notebook on the desk.', target: q('button[aria-label^="Planner:"]'), until: (s) => s.route.view === 'category' && s.route.cat === 'planning' },
  { text: 'This is your Inbox. Tap the box and I’ll fill in an example task. Dates, times and how long it takes are all understood.', target: q('[data-tour="quick-input"]'), fill: 'Water the plants tomorrow 6pm ~10m', tap: true },
  { text: 'Now tap Add.', target: q('[data-tour="quick-add"]'), until: (s, st) => s.tasks.length > st.tasks.length },
  { text: 'Tap Timeline to see your day hour by hour.', target: byText('nav button, [role="tablist"] button, button', 'Timeline'), tap: true },
  { text: 'Things you plan sit on this line as bubbles, as tall as they take. Drag one from the Inbox drawer onto the line to schedule it. When you finish something it gets a soft silver glow, so your day lights up as you go.' },
  { text: 'The little house always takes you back to your room. Tap it.', target: q('button[aria-label="Home: bedroom"]'), until: (s) => s.route.view === 'home' },
  { text: 'Tap the water bottle.', target: q('button[aria-label^="Water:"]'), until: (s) => s.route.view !== 'home' },
  { text: 'Log a glass of water. One tap, done.', target: q('[data-tour="water-add"]'), until: (s, st) => (s.water[today()] ?? 0) > (st.water[today()] ?? 0) },
  { text: 'Every area has its own icons along the top. Tap the house again.', target: q('button[aria-label="Home: bedroom"]'), until: (s) => s.route.view === 'home' },
  { text: 'This is your assistant. Tell it what you did (“took my meds”, “fed Luna”) or ask “how do I…”. It works offline and nothing leaves your phone.', target: q('.asst-btn') },
  { text: 'Settings live down here: your features, reminders, account and calendar links.', target: q('[data-tour="settings"]') },
  { text: 'That’s the tour. The task and water you just logged are yours to keep or delete. You can replay this any time from Settings.' },
];

// ── tiny store ──────────────────────────────────────────────
let index = -1; const ls = new Set<() => void>();
const emit = () => ls.forEach((l) => l());
export function startTour() { index = 0; try { localStorage.setItem('neurotica.tourTaken', '1'); } catch { /* */ } emit(); }
function stop() { index = -1; try { localStorage.setItem('neurotica.tourDone', '1'); } catch { /* */ } emit(); }
export const tourSeen = () => { try { return localStorage.getItem('neurotica.tourDone') === '1'; } catch { return true; } };
const useIndex = () => useSyncExternalStore((l) => { ls.add(l); return () => ls.delete(l); }, () => index);

function fillInput(el: Element | null, value: string) {
  if (!(el instanceof HTMLInputElement) || el.value) return;
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  set.call(el, value); el.dispatchEvent(new Event('input', { bubbles: true }));
}

export function TourHost() {
  const i = useIndex();
  const step = i >= 0 ? STEPS[i] : null;
  const [rect, setRect] = useState<DOMRect | null>(null);
  const start = useRef<AppState | null>(null);
  const missing = useRef(0);
  const next = () => { index = index + 1 >= STEPS.length ? -1 : index + 1; if (index < 0) stop(); else emit(); };

  // Set up each step.
  useEffect(() => {
    if (!step) return;
    step.before?.();
    start.current = structuredClone(getState());
    missing.current = 0;
  }, [i]); // eslint-disable-line

  // Follow the target as the page moves; skip steps whose target never shows up.
  useEffect(() => {
    if (!step) return;
    let scrolled = false;
    const tick = () => {
      const el = step.target?.() ?? null;
      if (step.target && !el) { if (++missing.current > 25) next(); setRect(null); return; }
      if (el && !scrolled) {
        scrolled = true;
        // Only scroll when it's off screen, and never re-centre the planner's swipe pager.
        const r = el.getBoundingClientRect();
        if (r.right < 0 || r.left > innerWidth || r.bottom < 0 || r.top > innerHeight) (el as HTMLElement).scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
      }
      setRect(el ? el.getBoundingClientRect() : null);
    };
    tick(); const t = setInterval(tick, 200);
    return () => clearInterval(t);
  }, [i]); // eslint-disable-line

  // Advance when the app reaches the step's goal.
  useEffect(() => {
    if (!step?.until) return;
    const check = () => { if (start.current && step.until!(getState(), start.current)) setTimeout(next, 350); };
    const off = subscribeApp(check); return () => { off(); };
  }, [i]); // eslint-disable-line

  // Advance (or fill in an example) when the target is tapped.
  useEffect(() => {
    if (!step?.tap && !step?.fill) return;
    const on = (e: Event) => {
      const el = step.target?.(); if (!el || !el.contains(e.target as Node)) return;
      if (step.fill) { fillInput(el, step.fill); setTimeout(next, 500); } else setTimeout(next, 400);
    };
    document.addEventListener('click', on, true);
    return () => document.removeEventListener('click', on, true);
  }, [i]); // eslint-disable-line

  if (!step) return null;
  const pad = 8;
  const cx = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
  const cy = rect ? rect.top + rect.height / 2 : window.innerHeight * 0.4;
  const needsNext = !step.until && !step.tap && !step.fill;
  // Keep the caption out of the way: if the thing to tap is low on the screen, the caption moves to the top.
  const low = !!rect && rect.bottom > window.innerHeight - 230;
  return (
    <div className="fixed inset-0 z-[150] pointer-events-none" aria-live="polite">
      {rect ? (
        <div className="absolute rounded-2xl transition-all duration-500" style={{ left: rect.left - pad, top: rect.top - pad, width: rect.width + pad * 2, height: rect.height + pad * 2, boxShadow: '0 0 0 9999px rgb(10 5 8 / .55), 0 0 0 2px rgb(255 240 220 / .7), 0 0 24px 6px rgb(255 240 220 / .35)' }} />
      ) : <div className="absolute inset-0 bg-[rgb(10_5_8/.45)]" />}
      {rect && (
        <div className="absolute transition-all duration-700 ease-out" style={{ left: cx, top: cy }}>
          <span className="tour-ripple absolute -left-5 -top-5 h-10 w-10 rounded-full border-2 border-white/80" />
          <svg width="30" height="34" viewBox="0 0 30 34" className="tour-cursor absolute -left-1 -top-1 drop-shadow-[0_2px_4px_rgba(0,0,0,.5)]" aria-hidden>
            <path d="M3 2l22 14-10 2 6 12-4 2-6-12-8 7z" fill="#fff" stroke="#1d1216" strokeWidth="2" strokeLinejoin="round" />
          </svg>
        </div>
      )}
      <div className={`absolute inset-x-3 ${low ? 'top-3 mt-[env(safe-area-inset-top)]' : 'bottom-3 mb-[env(safe-area-inset-bottom)]'} pointer-events-auto mx-auto max-w-xl rounded-3xl border-2 border-accent/50 bg-surface shadow-cozy p-4`} role="dialog" aria-label="Tour">
        <div className="flex items-center justify-between text-xs text-muted font-bold"><span>Tour · {i + 1} of {STEPS.length}</span><button type="button" onClick={stop} className="underline px-2 min-h-8">Skip tour</button></div>
        <p className="mt-1 text-[15px] leading-snug">{step.text}</p>
        {step.fill && <p className="mt-1 text-xs text-muted">Example: “{step.fill}”. Change it if you like.</p>}
        <div className="mt-3 flex justify-end gap-2">
          {step.fill && <button type="button" onClick={() => { fillInput(step.target?.() ?? null, step.fill!); next(); }} className="rounded-full border-2 border-line px-4 min-h-10 text-sm font-bold">Fill it in for me</button>}
          {(needsNext || (step.target && !rect)) && <button type="button" onClick={next} className="rounded-full bg-accent text-accentInk px-5 min-h-10 text-sm font-bold">{i === STEPS.length - 1 ? 'Done' : 'Next'}</button>}
        </div>
      </div>
    </div>
  );
}
