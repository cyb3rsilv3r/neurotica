// How involved the assistant is. Five levels, overall or per area, plus
// temporary pauses and quiet hours that never change saved preferences.
import type { AppState, AssistLevel, AssistState, HHMM } from '../core/types';
import { act, getState, now as clock } from '../store/store';
import { hhmm, toMin } from '../core/time';
import { personalNow } from '../personal';

export const LEVELS: { n: AssistLevel; name: string; short: string; desc: string }[] = [
  { n: 1, name: 'Independent', short: 'Only when I ask', desc: 'I stay quiet unless you talk to me.' },
  { n: 2, name: 'Gentle', short: 'Light touch', desc: 'Occasional reminders and suggestions you can ignore.' },
  { n: 3, name: 'Involved', short: 'Daily check-ins', desc: 'Morning and evening check-ins, planning help, follow-ups.' },
  { n: 4, name: 'Hands-on', short: 'I’ll spot things', desc: 'I notice what’s slipping, suggest schedules, break tasks down and check in.' },
  { n: 5, name: 'Micromanage me', short: 'All in', desc: 'Step-by-step guidance, frequent check-ins, persistent reminders and accountability all day.' },
];

/** Areas you can set separately. Trackers map onto these. */
export const AREAS: { id: string; name: string; icon: string; trackers: string[] }[] = [
  { id: 'planning', name: 'Tasks & planning', icon: '🗓️', trackers: ['todos', 'calendar', 'events', 'focus'] },
  { id: 'chores', name: 'Chores & home', icon: '🧺', trackers: ['laundry', 'shopping'] },
  { id: 'hygiene', name: 'Hygiene & routines', icon: '🪥', trackers: ['routines', 'morning', 'night', 'hygiene', 'skincare'] },
  { id: 'health', name: 'Meds, water & food', icon: '💊', trackers: ['meds', 'water', 'food'] },
  { id: 'money', name: 'Money', icon: '💸', trackers: ['transactions', 'bills', 'budget', 'savings', 'subscriptions'] },
  { id: 'school', name: 'School & work', icon: '📚', trackers: ['homework', 'study'] },
  { id: 'habits', name: 'Habits', icon: '🌱', trackers: ['habits', 'garden'] },
  { id: 'care', name: 'Pets & plants', icon: '🐾', trackers: ['pets', 'plants'] },
];
export const areaOf = (tracker: string) => AREAS.find((a) => a.trackers.includes(tracker))?.id;

const fallback = (): AssistLevel => { try { return (personalNow().prefs.defaultDetailLevel as AssistLevel) ?? 2; } catch { return 2; } };
export const assistOf = (s: AppState = getState()): AssistState => s.assist ?? { level: fallback(), byArea: {}, muted: [], shown: {} };
const ensure = (s: AppState): AssistState => (s.assist ??= { level: fallback(), byArea: {}, muted: [], shown: {} });

/** The level for an area (or overall). */
export function levelOf(area?: string, s: AppState = getState()): AssistLevel {
  const a = assistOf(s); return (area && a.byArea[area]) || a.level;
}
export function setLevel(level: AssistLevel, area?: string) {
  act((s: AppState) => { const a = ensure(s); if (area) a.byArea[area] = level; else a.level = level; });
}
export function clearAreaLevel(area: string) { act((s: AppState) => { delete ensure(s).byArea[area]; }); }
export function pauseFor(minutes: number | null) { act((s: AppState) => { ensure(s).pausedUntil = minutes ? clock() + minutes * 60_000 : undefined; }); }
export function setQuiet(q: { from: HHMM; to: HHMM } | null) { act((s: AppState) => { const a = ensure(s); if (q) a.quiet = q; else delete a.quiet; }); }

/** True while paused or inside quiet hours: only answer when spoken to. */
export function isQuiet(s: AppState = getState(), now = clock()): boolean {
  const a = assistOf(s);
  if (a.pausedUntil && a.pausedUntil > now) return true;
  if (a.quiet) { const m = toMin(hhmm(now)), f = toMin(a.quiet.from), t = toMin(a.quiet.to); return f <= t ? m >= f && m < t : m >= f || m < t; }
  return false;
}

// ── suggestion bookkeeping ──────────────────────────────────
export function canSuggest(type: string, cooldownH: number, s: AppState = getState(), now = clock()) {
  const a = assistOf(s);
  return !a.muted.includes(type) && (!a.shown[type] || now - a.shown[type] > cooldownH * 3600_000);
}
export const markShown = (type: string) => act((s: AppState) => { ensure(s).shown[type] = clock(); });
export const mute = (type: string) => act((s: AppState) => { const a = ensure(s); if (!a.muted.includes(type)) a.muted.push(type); });
export const unmuteAll = () => act((s: AppState) => { ensure(s).muted = []; });
