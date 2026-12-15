import { describe, it, expect } from 'vitest';
import { MODULES, moduleById } from '../supabase/functions/_shared/modules.ts';
import { APP_DEFAULTS, resolveModule, resolveAll, reminderDelivery, gameProfile, generatesActivity, type UserPreferences } from '../supabase/functions/_shared/personalize.ts';

const P = (x: Partial<UserPreferences> = {}): UserPreferences => ({ ...APP_DEFAULTS, onboardingCompleted: true, ...x });
const skin = moduleById('skincare')!;
const vis = (r: ReturnType<typeof resolveModule>) => Object.values(r.features).filter((x) => x.visible).map((x) => x.def.id);
const fields = (r: ReturnType<typeof resolveModule>) => r.fields.filter((x) => x.visible).map((x) => x.def.id);

describe('definitions', () => {
  it('cover all 24 spec modules with unique ids and valid deps', () => {
    expect(MODULES).toHaveLength(24);
    for (const m of MODULES) {
      const ids = m.features.map((x) => x.id);
      expect(new Set(ids).size, `${m.id} duplicate feature`).toBe(ids.length);
      const fids = m.fields.map((x) => x.id);
      expect(new Set(fids).size, `${m.id} duplicate field`).toBe(fids.length);
      for (const ft of m.features) for (const d of ft.deps ?? []) expect(ids, `${m.id}.${ft.id} dep ${d}`).toContain(d);
      expect(m.features.some((x) => x.layer === 'quick') || m.id === 'apartment', `${m.id} needs a quick action`).toBe(true);
    }
  });
});

describe('Neuroticism Dial', () => {
  it('skincare matches the spec example level by level', () => {
    const at = (l: 1 | 2 | 3 | 4 | 5) => vis(resolveModule(skin, P({ defaultDetailLevel: l }), { moduleId: 'skincare', enabled: true }, []));
    expect(at(1)).toEqual(['am', 'pm', 'reminders']);
    expect(at(2)).toEqual(expect.arrayContaining(['products', 'steps', 'history']));
    expect(at(2)).not.toContain('inventory');
    expect(at(3)).toEqual(expect.arrayContaining(['inventory', 'weekday_routines', 'usage', 'photos']));
    expect(at(4)).toEqual(expect.arrayContaining(['ingredients', 'expiry', 'reactions', 'concerns', 'compare']));
    expect(at(4)).not.toContain('cost');
    expect(at(5)).toEqual(expect.arrayContaining(['custom_fields', 'timeline', 'usage_analytics', 'cost', 'cross_tracker']));
  });
  it('one-tap actions exist at every level, including 5', () => {
    for (const l of [1, 2, 3, 4, 5] as const) for (const m of MODULES) {
      const r = resolveModule(m, P({ defaultDetailLevel: l }), { moduleId: m.id, enabled: true }, []);
      for (const ft of m.features.filter((x) => x.layer === 'quick')) expect(r.has(ft.id), `${m.id}.${ft.id}@${l}`).toBe(true);
    }
  });
  it('module override beats global; changing global keeps the override', () => {
    const mp = { moduleId: 'skincare', enabled: true, detailLevelOverride: 5 as const };
    expect(resolveModule(skin, P({ defaultDetailLevel: 1 }), mp, []).detailLevel).toBe(5);
    expect(resolveModule(skin, P({ defaultDetailLevel: 3 }), mp, []).detailLevel).toBe(5);
    expect(resolveModule(skin, P({ defaultDetailLevel: 3 }), { moduleId: 'skincare', enabled: true }, []).inherited).toBe(true);
  });
  it('field overrides work at any level; essential fields can’t be hidden', () => {
    const items = [
      { moduleId: 'skincare', kind: 'field' as const, itemId: 'product.price', visible: true, favorite: true },
      { moduleId: 'skincare', kind: 'field' as const, itemId: 'product.brand', visible: false },
      { moduleId: 'skincare', kind: 'field' as const, itemId: 'product.name', visible: false },
    ];
    const r = resolveModule(skin, P({ defaultDetailLevel: 2 }), { moduleId: 'skincare', enabled: true }, items);
    expect(fields(r)[0]).toBe('product.price'); // favourite first
    expect(fields(r)).not.toContain('product.brand');
    expect(fields(r)).toContain('product.name');
    expect(r.field('product.name')!.required).toBe(true);
  });
  it('opt-in items stay off until chosen, even at level 5', () => {
    const cyc = moduleById('cycle')!;
    const r = resolveModule(cyc, P({ defaultDetailLevel: 5 }), { moduleId: 'cycle', enabled: true }, []);
    expect(r.has('sexual_activity')).toBe(false);
    const r2 = resolveModule(cyc, P({ defaultDetailLevel: 1 }), { moduleId: 'cycle', enabled: true }, [{ moduleId: 'cycle', kind: 'feature', itemId: 'sexual_activity', visible: true }]);
    expect(r2.has('sexual_activity')).toBe(true);
  });
  it('dependencies hide features whose base is hidden', () => {
    const r = resolveModule(skin, P({ defaultDetailLevel: 5 }), { moduleId: 'skincare', enabled: true }, [{ moduleId: 'skincare', kind: 'feature', itemId: 'photos', visible: false }]);
    expect(r.has('compare')).toBe(false);
    expect(r.features.compare.reason).toBe('dependency');
  });
});

describe('simplicity mode', () => {
  const on = P({ defaultDetailLevel: 5, simplicityEnabled: true, simplicityExpiresAt: new Date(Date.now() + 3600e3).toISOString() });
  it('shows quick + essential only, keeps favourites and explicit overrides, changes nothing stored', () => {
    const items = [{ moduleId: 'skincare', kind: 'field' as const, itemId: 'product.brand', favorite: true }, { moduleId: 'skincare', kind: 'feature' as const, itemId: 'photos', visible: true }];
    const r = resolveModule(skin, on, { moduleId: 'skincare', enabled: true, detailLevelOverride: 5 }, items);
    expect(vis(r).sort()).toEqual(['am', 'photos', 'pm'].sort());
    expect(fields(r)).toEqual(['product.brand', 'product.name']);
    expect(r.detailLevel).toBe(5);
    expect(r.presentationLevel).toBe(1);
  });
  it('expires by itself', () => {
    const past = P({ simplicityEnabled: true, simplicityExpiresAt: new Date(Date.now() - 1000).toISOString() });
    expect(resolveModule(skin, past, { moduleId: 'skincare', enabled: true }, []).simplicity).toBe(false);
  });
  it('defers non-essential reminders but keeps medication and bills unless explicitly allowed', () => {
    expect(reminderDelivery('reading', on, { moduleId: 'reading', enabled: true })).toBe('defer');
    expect(reminderDelivery('medication', on, { moduleId: 'medication', enabled: true })).toBe('send');
    expect(reminderDelivery('finances', on, { moduleId: 'finances', enabled: true })).toBe('send');
    expect(reminderDelivery('medication', { ...on, simplicityPausesEssential: true }, { moduleId: 'medication', enabled: true })).toBe('defer');
  });
  it('turns off animations and quest prompts', () => {
    const g = gameProfile({ ...on, gamificationLevel: 'full' });
    expect(g.animations).toBe('none');
    expect(g.questPrompts).toBe(false);
    expect(g.quests).toBe(true);
  });
});

describe('modules on/off', () => {
  it('skipping onboarding gives the minimal setup', () => {
    const all = resolveAll({ ...APP_DEFAULTS }, [], []);
    expect(Object.values(all).filter((m) => m.enabled).map((m) => m.id).sort()).toEqual(['apartment', 'habits', 'routines', 'tasks']);
  });
  it('a disabled module shows nothing and generates nothing, but outstanding essential reminders still deliver', () => {
    const p = P();
    const r = resolveModule(moduleById('pets')!, p, { moduleId: 'pets', enabled: false }, []);
    expect(vis(r)).toEqual([]);
    expect(r.dashboardVisible).toBe(false);
    expect(generatesActivity('pets', p, { moduleId: 'pets', enabled: false })).toBe(false);
    expect(reminderDelivery('reading', p, { moduleId: 'reading', enabled: false })).toBe('hold');
    expect(reminderDelivery('medication', p, { moduleId: 'medication', enabled: false })).toBe('send');
  });
  it('the four settings are independent', () => {
    const p = P({ defaultDetailLevel: 5, accountabilityLevel: 0, planningLevel: 'spontaneous', gamificationLevel: 'off' });
    const r = resolveModule(moduleById('routines')!, p, { moduleId: 'routines', enabled: true }, []);
    expect(r.detailLevel).toBe(5);
    expect(r.accountability).toBe(0);
    expect(r.planning.showTimes).toBe(false);
    expect(gameProfile(p).xp).toBe(false);
    expect(r.has('nested')).toBe(true);
  });
});
