// ─────────────────────────────────────────────────────────────
// Preference resolution for the Adaptive Complexity system.
// Shared by the app (what to show) and Edge Functions (what to
// generate / send), so the two always agree.
//
// Precedence (spec §12), highest first:
//   1. Essential functionality & safety requirements
//   2. Explicit feature / field overrides
//   3. Temporary simplicity mode (non-essential presentation only)
//   4. Module preferences
//   5. Global preferences
//   6. Application defaults
// Nothing here deletes or rewrites stored preferences: simplicity and
// level changes only change what is *resolved*.
// ─────────────────────────────────────────────────────────────
import { MODULES, type FeatureDef, type FieldDef, type Level, type ModuleDef } from './modules.ts';

export type Planning = 'spontaneous' | 'flexible' | 'structured' | 'highly_structured';
export type Gamification = 'off' | 'minimal' | 'balanced' | 'full';
export type Accountability = 0 | 1 | 2 | 3;

export interface UserPreferences {
  defaultDetailLevel: Level;
  accountabilityLevel: Accountability;
  planningLevel: Planning;
  gamificationLevel: Gamification;
  onboardingCompleted: boolean;
  reducedMotion: boolean;
  simplicityEnabled: boolean;
  simplicityExpiresAt?: string | null; // null = until turned off
  simplicityPausesEssential: boolean; // explicit permission to quiet essential reminders too
}

export interface ModulePreference {
  moduleId: string;
  enabled?: boolean | null; // null/undefined = default
  detailLevelOverride?: Level | null; // null = inherit global
  accountabilityOverride?: Accountability | null;
  planningOverride?: Planning | null;
  dashboardVisible?: boolean | null;
  notifications?: { muted?: boolean } | null;
}

export interface ItemPreference {
  moduleId: string;
  kind: 'field' | 'feature';
  itemId: string;
  visible?: boolean | null;
  displayOrder?: number | null;
  favorite?: boolean;
  required?: boolean | null;
}

export const APP_DEFAULTS: UserPreferences = {
  defaultDetailLevel: 2, accountabilityLevel: 1, planningLevel: 'flexible', gamificationLevel: 'balanced',
  onboardingCompleted: false, reducedMotion: false, simplicityEnabled: false, simplicityExpiresAt: null, simplicityPausesEssential: false,
};

export type Reason = 'essential' | 'quick' | 'override' | 'simplicity' | 'level' | 'opt-in' | 'gamification' | 'dependency' | 'module-off';

export interface ResolvedItem<T> { def: T; visible: boolean; reason: Reason; favorite: boolean; required: boolean; order: number }

export interface PlanningProfile { completionWindow: 'all_day' | 'part_of_day' | 'set_window' | 'exact'; showTimes: boolean; timeBlocking: boolean; firmDeadlines: boolean; conditionalScheduling: boolean }
export interface GameProfile { xp: boolean; coins: boolean; achievements: boolean; quests: boolean; questPrompts: boolean; garden: boolean; companions: boolean; animations: 'none' | 'subtle' | 'full'; apartmentProgression: boolean }

export interface ResolvedModule {
  id: string;
  def: ModuleDef;
  enabled: boolean;
  detailLevel: Level; // what the user chose (module override ?? global)
  inherited: boolean; // detail level comes from the global dial
  presentationLevel: Level; // after simplicity mode
  accountability: Accountability;
  planning: PlanningProfile;
  simplicity: boolean;
  dashboardVisible: boolean;
  features: Record<string, ResolvedItem<FeatureDef>>;
  fields: ResolvedItem<FieldDef>[]; // ordered: favourites, custom order, then definition order
  has: (featureId: string) => boolean;
  field: (fieldId: string) => ResolvedItem<FieldDef> | undefined;
}

export const PLANNING: Record<Planning, PlanningProfile> = {
  spontaneous: { completionWindow: 'all_day', showTimes: false, timeBlocking: false, firmDeadlines: false, conditionalScheduling: false },
  flexible: { completionWindow: 'part_of_day', showTimes: true, timeBlocking: false, firmDeadlines: false, conditionalScheduling: false },
  structured: { completionWindow: 'set_window', showTimes: true, timeBlocking: true, firmDeadlines: true, conditionalScheduling: false },
  highly_structured: { completionWindow: 'exact', showTimes: true, timeBlocking: true, firmDeadlines: true, conditionalScheduling: true },
};

const GAME: Record<Gamification, Omit<GameProfile, 'questPrompts'>> = {
  off: { xp: false, coins: false, achievements: false, quests: false, garden: false, companions: false, animations: 'none', apartmentProgression: false },
  minimal: { xp: true, coins: false, achievements: false, quests: false, garden: true, companions: false, animations: 'none', apartmentProgression: false },
  balanced: { xp: true, coins: true, achievements: true, quests: false, garden: true, companions: false, animations: 'subtle', apartmentProgression: true },
  full: { xp: true, coins: true, achievements: true, quests: true, garden: true, companions: true, animations: 'full', apartmentProgression: true },
};

export function simplicityActive(p: UserPreferences, now = Date.now()): boolean {
  return p.simplicityEnabled && (!p.simplicityExpiresAt || Date.parse(p.simplicityExpiresAt) > now);
}

export function gameProfile(p: UserPreferences, now = Date.now()): GameProfile {
  const g = GAME[p.gamificationLevel];
  const simple = simplicityActive(p, now);
  const animations = p.reducedMotion || simple ? 'none' : g.animations;
  return { ...g, animations, questPrompts: g.quests && !simple };
}

export function moduleEnabled(def: ModuleDef, p: UserPreferences, mp?: ModulePreference): boolean {
  if (mp?.enabled != null) return mp.enabled;
  return p.onboardingCompleted ? false : def.inMinimalSetup; // after onboarding, only what the user picked
}

export function resolveModule(def: ModuleDef, p: UserPreferences, mp: ModulePreference | undefined, items: ItemPreference[], now = Date.now()): ResolvedModule {
  const enabled = moduleEnabled(def, p, mp);
  const detailLevel = (mp?.detailLevelOverride ?? p.defaultDetailLevel) as Level;
  const simple = simplicityActive(p, now);
  const presentationLevel: Level = simple ? 1 : detailLevel;
  const game = GAME[p.gamificationLevel];
  const mine = items.filter((i) => i.moduleId === def.id);
  const pref = (kind: 'field' | 'feature', id: string) => mine.find((i) => i.kind === kind && i.itemId === id);

  // ── features ──
  const features: Record<string, ResolvedItem<FeatureDef>> = {};
  def.features.forEach((ft, idx) => {
    const o = pref('feature', ft.id);
    let visible: boolean, reason: Reason;
    if (!enabled) { visible = false; reason = 'module-off'; }
    else if (ft.essential) { visible = true; reason = 'essential'; } // 1
    else if (o?.visible != null) { visible = o.visible; reason = 'override'; } // 2
    else if (ft.layer === 'quick') { visible = true; reason = 'quick'; } // quick actions at every level
    else if (ft.gamified && !game.garden && !game.coins) { visible = false; reason = 'gamification'; }
    else if (simple) { visible = false; reason = 'simplicity'; } // 3 (non-essential, non-quick)
    else if (ft.defaultVisible === false) { visible = false; reason = 'opt-in'; }
    else { visible = ft.level <= detailLevel; reason = 'level'; } // 4/5/6
    features[ft.id] = { def: ft, visible, reason, favorite: !!o?.favorite, required: false, order: o?.displayOrder ?? idx };
  });
  // Dependencies: a feature needs the features it builds on.
  for (const r of Object.values(features)) {
    if (r.visible && r.reason !== 'essential' && r.def.deps?.some((d) => !features[d]?.visible)) { r.visible = false; r.reason = 'dependency'; }
  }

  // ── fields ──
  const fields = def.fields.map((fd, idx): ResolvedItem<FieldDef> => {
    const o = pref('field', fd.id);
    let visible: boolean, reason: Reason;
    if (!enabled) { visible = false; reason = 'module-off'; }
    else if (fd.essential) { visible = true; reason = 'essential'; }
    else if (o?.visible != null) { visible = o.visible; reason = 'override'; }
    else if (simple) { visible = !!o?.favorite; reason = 'simplicity'; }
    else if (fd.defaultVisible === false) { visible = false; reason = 'opt-in'; }
    else { visible = fd.level <= detailLevel; reason = 'level'; }
    const required = visible && (!!fd.essential || !!o?.required);
    return { def: fd, visible, reason, favorite: !!o?.favorite, required, order: o?.displayOrder ?? 1000 + idx };
  }).sort((x, y) => Number(y.favorite) - Number(x.favorite) || x.order - y.order);

  return {
    id: def.id, def, enabled, detailLevel, inherited: mp?.detailLevelOverride == null, presentationLevel,
    accountability: (mp?.accountabilityOverride ?? p.accountabilityLevel) as Accountability,
    planning: PLANNING[mp?.planningOverride ?? p.planningLevel],
    simplicity: simple,
    dashboardVisible: enabled && (mp?.dashboardVisible ?? true),
    features, fields,
    has: (id) => !!features[id]?.visible,
    field: (id) => fields.find((x) => x.def.id === id),
  };
}

export function resolveAll(p: UserPreferences, mps: ModulePreference[], items: ItemPreference[], now = Date.now()) {
  const out: Record<string, ResolvedModule> = {};
  for (const m of MODULES) out[m.id] = resolveModule(m, p, mps.find((x) => x.moduleId === m.id), items, now);
  return out;
}

/** Server-side delivery rule for a reminder. Dismissed ≠ done; this only decides whether to push now. */
export function reminderDelivery(moduleId: string, p: UserPreferences, mp: ModulePreference | undefined, opts: { essential?: boolean } = {}, now = Date.now()): 'send' | 'defer' | 'hold' {
  const def = MODULES.find((m) => m.id === moduleId);
  const essential = opts.essential ?? def?.essentialReminders ?? false;
  if (def && !moduleEnabled(def, p, mp)) return essential ? 'send' : 'hold'; // outstanding essentials still delivered safely
  if (mp?.notifications?.muted && !essential) return 'hold';
  if (simplicityActive(p, now) && (!essential || p.simplicityPausesEssential)) return 'defer';
  return 'send';
}

/** Should the server generate new occurrences for this module? */
export const generatesActivity = (moduleId: string, p: UserPreferences, mp?: ModulePreference) => {
  const def = MODULES.find((m) => m.id === moduleId);
  return def ? moduleEnabled(def, p, mp) : true;
};

// ── database row mappers (shared by the app and Edge Functions) ──
export function prefsFromRow(r: Record<string, any> | null | undefined): UserPreferences {
  if (!r) return { ...APP_DEFAULTS };
  return {
    defaultDetailLevel: r.default_detail_level ?? APP_DEFAULTS.defaultDetailLevel, accountabilityLevel: r.accountability_level ?? APP_DEFAULTS.accountabilityLevel,
    planningLevel: r.planning_level ?? APP_DEFAULTS.planningLevel, gamificationLevel: r.gamification_level ?? APP_DEFAULTS.gamificationLevel,
    onboardingCompleted: !!r.onboarding_completed, reducedMotion: !!r.reduced_motion,
    simplicityEnabled: !!r.temporary_simplicity_enabled, simplicityExpiresAt: r.temporary_simplicity_expires_at ?? null, simplicityPausesEssential: !!r.simplicity_pauses_essential,
  };
}
export function modulePrefFromRow(r: Record<string, any>): ModulePreference {
  return { moduleId: r.module_id, enabled: r.enabled, detailLevelOverride: r.detail_level_override, accountabilityOverride: r.accountability_override, planningOverride: r.planning_override, dashboardVisible: r.dashboard_visibility, notifications: r.notification_preferences };
}
export function itemPrefFromRow(r: Record<string, any>): ItemPreference {
  return { moduleId: r.module_id, kind: r.kind, itemId: r.field_identifier, visible: r.visibility_override, displayOrder: r.display_order, favorite: !!r.favorite, required: r.custom_required_status };
}
export function prefsToRow(p: Partial<UserPreferences>): Record<string, unknown> {
  const m: Record<string, string> = { defaultDetailLevel: 'default_detail_level', accountabilityLevel: 'accountability_level', planningLevel: 'planning_level', gamificationLevel: 'gamification_level', onboardingCompleted: 'onboarding_completed', reducedMotion: 'reduced_motion', simplicityEnabled: 'temporary_simplicity_enabled', simplicityExpiresAt: 'temporary_simplicity_expires_at', simplicityPausesEssential: 'simplicity_pauses_essential' };
  return Object.fromEntries(Object.entries(p).filter(([k]) => m[k]).map(([k, v]) => [m[k], v]));
}
