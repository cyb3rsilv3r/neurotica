// External store: immutable AppState (immer), reconciled after every
// action and every second, persisted through the StorageService.
import { produce, setAutoFreeze } from 'immer';
import { useSyncExternalStore, useEffect, useState } from 'react';
import type { AppState, Effect } from '../core/types';
import { reconcile, type Fx } from '../core/engine';
import { initialState, migrate } from '../core/defaults';
import { services, setServicePrefs, buildBlockingSnapshot } from '../services';

setAutoFreeze(false);
const KEY = 'neurotica.state.v2';
let state: AppState = initialState();
let ready = false;
const listeners = new Set<() => void>();
export const now = () => Date.now() + (state?.clockOffsetMs || 0);
export const getState = () => state;
const emit = () => listeners.forEach((l) => l());

// ── toasts ──────────────────────────────────────────────────
export type Toast = { id: number; text: string; tone: 'info' | 'good' | 'warn' | 'bad'; action?: { label: string; run: () => void } };
let toasts: Toast[] = []; const tl = new Set<() => void>(); let tid = 0;
export function toast(text: string, tone: Toast['tone'] = 'info', action?: { label: string; run: () => void }) {
  const t = { id: ++tid, text, tone, action }; toasts = [...toasts.slice(-2), t]; tl.forEach((l) => l());
  setTimeout(() => { toasts = toasts.filter((x) => x.id !== t.id); tl.forEach((l) => l()); }, action ? 6000 : 3500);
}
export function dismissToast(id: number) { toasts = toasts.filter((x) => x.id !== id); tl.forEach((l) => l()); }
export const useToasts = () => useSyncExternalStore((cb) => { tl.add(cb); return () => tl.delete(cb); }, () => toasts);

// ── effects ─────────────────────────────────────────────────
function runEffects(fx: Effect[]) {
  let sync = false;
  for (const e of fx) {
    try {
      if (e.type === 'toast') toast(e.text, e.tone);
      else if (e.type === 'notify') void services.notifications.show({ ...e, urgent: e.tag.startsWith('alarm') });
      else if (e.type === 'speak') services.speech.speak(e.text);
      else if (e.type === 'vibrate') services.vibration.vibrate(e.pattern);
      else if (e.type === 'ring') services.vibration.vibrate([300, 150, 300, 150, 300]);
      else if (e.type === 'blockingChanged') sync = true;
    } catch (err) { console.warn('effect failed', err); }
  }
  if (sync) syncBlocking();
}
export function syncBlocking() { void services.blocking.sync(buildBlockingSnapshot(state, now())); }

// ── persistence ─────────────────────────────────────────────
let saveTimer: number | undefined; let lastSaved: AppState | null = null;
const BACKUP = 'neurotica.backup';
function schedulePersist() { if (saveTimer) clearTimeout(saveTimer); saveTimer = window.setTimeout(persistNow, 60); }
export async function persistNow() {
  if (!ready || lastSaved === state) return;
  lastSaved = state;
  const at = Date.now();
  try {
    await services.storage.save(KEY, state);
    try { localStorage.setItem('neurotica.savedAt', String(at)); } catch { /* ignore */ }
  } catch (e) { console.error(e); toast('Couldn’t save on this device.', 'bad'); }
}
/** Synchronous safety net for when the page closes mid-save. */
function backupSync() {
  try { localStorage.setItem(BACKUP, JSON.stringify({ at: Date.now(), state })); } catch { /* too big or blocked */ }
}
function readBackup(): { at: number; state: AppState } | null {
  try { const raw = localStorage.getItem(BACKUP); return raw ? JSON.parse(raw) : null; } catch { return null; }
}

export function act<Args extends unknown[]>(fn: ((s: AppState, now: number, fx: Fx, ...a: Args) => void) | null, ...args: Args) {
  const fx: Fx = []; const t = now(); let next: AppState;
  try {
    next = produce(state, (d) => { if (fn) fn(d as AppState, t, fx, ...args); reconcile(d as AppState, t, fx); });
  } catch (e) { console.error('Action failed', e); toast('Something went wrong. Nothing was lost.', 'bad'); return; }
  const changed = next !== state; state = next;
  setServicePrefs({ notifications: state.settings.browserNotifications, vibration: state.settings.vibration, voice: state.settings.voice });
  if (changed) { emit(); schedulePersist(); }
  if (fx.length) runEffects(fx);
}

export function replaceState(next: AppState, msg?: string) {
  state = migrate(next); lastSaved = null; emit(); schedulePersist(); act(null); syncBlocking();
  if (msg) toast(msg, 'good');
}

export async function init() {
  try {
    let saved = await services.storage.load<AppState>(KEY);
    const b = readBackup();
    const savedAt = Number((() => { try { return localStorage.getItem('neurotica.savedAt'); } catch { return 0; } })() || 0);
    if (b && b.at > savedAt) saved = b.state; // page closed before the last save finished
    state = saved ? migrate(saved) : initialState();
  }
  catch (e) { console.error(e); state = initialState(); }
  ready = true; lastSaved = null;
  act(null); syncBlocking(); emit();
  window.setInterval(() => act(null), 1000);
  services.scheduler.onResume(() => act(null));
  window.addEventListener('pagehide', () => { backupSync(); void persistNow(); });
  window.addEventListener('beforeunload', backupSync);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { backupSync(); void persistNow(); } });
}

// ── hooks ───────────────────────────────────────────────────
const sub = (cb: () => void) => { listeners.add(cb); return () => listeners.delete(cb); };
export const useApp = () => useSyncExternalStore(sub, () => state);
/** Non-React subscription (used by the sync bridge). */
export const subscribeApp = sub;
export function useNow(ms = 1000) {
  const [, set] = useState(0);
  useEffect(() => { const i = setInterval(() => set((x) => x + 1), ms); return () => clearInterval(i); }, [ms]);
  useApp();
  return now();
}
