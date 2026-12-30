// ─────────────────────────────────────────────────────────────
// Client side of the Adaptive Complexity system. Preferences live in
// the synced local store (works offline, follows you across devices);
// every component asks `usePersonal()` what to show instead of having
// its own per-level code.
// ─────────────────────────────────────────────────────────────
import { useMemo, useEffect, useState } from 'react';
import { local, useLocal } from '../foundation';
import { MODULES, type Level } from '../../supabase/functions/_shared/modules.ts';
import {
  APP_DEFAULTS, resolveAll, gameProfile, simplicityActive, prefsFromRow, modulePrefFromRow, itemPrefFromRow, prefsToRow,
  type UserPreferences, type ResolvedModule, type Planning, type Accountability,
} from '../../supabase/functions/_shared/personalize.ts';

export { MODULES, type Level };

export function readPrefs(): UserPreferences {
  return prefsFromRow(local.get('user_preferences', 'me') as Record<string, unknown> | undefined);
}

/** Resolved personalisation for every module, recomputed when prefs change (and each minute, for simplicity expiry). */
export function usePersonal() {
  const store = useLocal();
  const [tick, setTick] = useState(0);
  useEffect(() => { const i = setInterval(() => setTick((x) => x + 1), 60_000); return () => clearInterval(i); }, []);
  const v = store.version();
  return useMemo(() => personalNow(), [v, tick]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Same as usePersonal(), for code outside React (e.g. the assistant). */
export function personalNow() {
  const prefs = readPrefs();
  const mps = local.all('module_preferences').map(modulePrefFromRow);
  const items = local.all('field_preferences').map(itemPrefFromRow);
  const now = Date.now();
  const modules = resolveAll(prefs, mps, items, now);
  return {
    prefs, modules, mps, items,
    game: gameProfile(prefs, now),
    simplicity: simplicityActive(prefs, now),
    module: (id: string): ResolvedModule => modules[id],
    enabled: (id: string) => !!modules[id]?.enabled,
  };
}

// ── writers (all reversible; none touch tracked data) ──
export function setPrefs(patch: Partial<UserPreferences>) {
  const cur = local.get('user_preferences', 'me');
  local.upsert('user_preferences', { ...(cur ?? { user_id: 'local' }), id: 'me', ...prefsToRow(patch) });
}

export function setModulePref(moduleId: string, patch: { enabled?: boolean | null; detail_level_override?: Level | null; accountability_override?: Accountability | null; planning_override?: Planning | null; dashboard_visibility?: boolean | null; dashboard_order?: number | null }) {
  const cur = local.get('module_preferences', moduleId);
  local.upsert('module_preferences', { ...(cur ?? { user_id: 'local', module_id: moduleId }), id: moduleId, ...patch });
}

export function setItemPref(moduleId: string, kind: 'field' | 'feature', itemId: string, patch: { visibility_override?: boolean | null; favorite?: boolean; custom_required_status?: boolean | null; display_order?: number | null }) {
  const id = `${moduleId}:${kind}:${itemId}`;
  const cur = local.get('field_preferences', id);
  local.upsert('field_preferences', { ...(cur ?? { user_id: 'local', module_id: moduleId, kind, field_identifier: itemId, favorite: false }), id, ...patch });
}

/** Temporary simplicity mode: today, for N hours, or until turned off. Never changes saved preferences. */
export function setSimplicity(mode: 'off' | 'today' | { hours: number } | 'until_off', pauseEssential = false) {
  if (mode === 'off') return setPrefs({ simplicityEnabled: false, simplicityExpiresAt: null, simplicityPausesEssential: false });
  let expires: string | null = null;
  if (mode === 'today') { const d = new Date(); d.setHours(23, 59, 59, 999); expires = d.toISOString(); }
  else if (typeof mode === 'object') expires = new Date(Date.now() + mode.hours * 3600e3).toISOString();
  setPrefs({ simplicityEnabled: true, simplicityExpiresAt: expires, simplicityPausesEssential: pauseEssential });
}

/** Reset to defaults: overrides only. Mirrors the server's reset_preferences(). */
export function resetPreferences(scope: 'all' | 'fields' | 'modules' = 'all') {
  if (scope === 'all' || scope === 'fields') for (const r of local.all('field_preferences')) local.upsert('field_preferences', { ...r, visibility_override: null, favorite: false, custom_required_status: null, display_order: null });
  if (scope === 'all' || scope === 'modules') for (const r of local.all('module_preferences')) local.upsert('module_preferences', { ...r, detail_level_override: null, accountability_override: null, planning_override: null, dashboard_visibility: null, dashboard_order: null });
  if (scope === 'all') { const keep = readPrefs(); setPrefs({ ...APP_DEFAULTS, onboardingCompleted: keep.onboardingCompleted, reducedMotion: keep.reducedMotion }); }
}

/** Finish onboarding with the chosen modules and settings. */
export function completeOnboarding(o: { modules: string[]; level: Level; accountability: Accountability; planning: Planning; gamification: UserPreferences['gamificationLevel'] }) {
  for (const m of MODULES) setModulePref(m.id, { enabled: o.modules.includes(m.id) });
  setPrefs({ defaultDetailLevel: o.level, accountabilityLevel: o.accountability, planningLevel: o.planning, gamificationLevel: o.gamification, onboardingCompleted: true });
}

/** Skip: minimal configuration, nothing else asked. */
export function skipOnboarding() {
  for (const m of MODULES) setModulePref(m.id, { enabled: m.inMinimalSetup });
  setPrefs({ ...APP_DEFAULTS, defaultDetailLevel: 1, onboardingCompleted: true });
}

// ── bridge to the on-device prototype trackers (until each is ported) ──
export const TRACKER_MODULE: Record<string, string | null> = {
  calendar: null, todos: 'tasks', homework: 'school_work', study: 'school_work', availability: 'social', events: null,
  morning: 'routines', night: 'routines', routines: 'routines', habits: 'habits', garden: 'habits', fridge: 'habits', guided: null, places: null, prep: null, killtime: null, assistant: null, feedback: null, actual: null, goals: null, trophies: null, month: null, year: null, bingo: null, archive: null, alarms: 'routines', journal: 'journal', colors: 'journal', pixels: 'journal', focus: 'tasks', run: null,
  safe: 'finances', budget: 'finances', transactions: 'finances', bills: 'finances', subscriptions: 'finances', upcoming: 'finances', shopping: 'groceries', wishlist: 'finances', overview: 'finances',
  meds: 'medication', water: 'hydration', food: 'meals', workouts: 'routines', skincare: 'skincare', products: 'skincare', skinphotos: 'skincare', hygiene: 'routines', savings: 'finances', ootd: 'outfits', closet: 'wardrobe', closetadd: 'wardrobe', storage: 'wardrobe', dress: 'outfits', outfits: 'outfits', laundry: 'laundry',
  plants: 'plants', pets: 'pets', books: 'reading', movies: 'media',
  inbox: null, reminders: null, alarmsettings: null, appearance: null, trackers: null, general: null, account: null, personalize: null,
};

/** Modules that have a working screen today. The rest show "Coming soon". */
export const BUILT_MODULES = new Set<string>([...Object.values(TRACKER_MODULE).filter((x): x is string => !!x), 'apartment']);
export const isBuilt = (moduleId: string) => BUILT_MODULES.has(moduleId);
