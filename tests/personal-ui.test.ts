// Client personalisation layer against an in-memory store.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { LocalStore, MemoryDB } from '../src/foundation/sync/store';

const store = new LocalStore(new MemoryDB());
vi.mock('../src/foundation', () => ({ local: store, useLocal: () => store }));
const P = await import('../src/personal');
const { resolveAll, reminderDelivery, prefsFromRow, modulePrefFromRow } = await import('../supabase/functions/_shared/personalize.ts');
const resolved = () => resolveAll(P.readPrefs(), store.all('module_preferences').map(modulePrefFromRow), []);

describe('client personalisation', () => {
  beforeEach(async () => { await new MemoryDB().clear(); });
  it('skipping onboarding gives the minimal setup at level 1', () => {
    P.skipOnboarding();
    const r = resolved();
    expect(P.readPrefs().onboardingCompleted).toBe(true);
    expect(Object.values(r).filter((m) => m.enabled).map((m) => m.id).sort()).toEqual(['apartment', 'habits', 'routines', 'tasks']);
    expect(r.tasks.detailLevel).toBe(1);
  });
  it('module override survives a global level change', () => {
    P.completeOnboarding({ modules: ['skincare', 'tasks'], level: 2, accountability: 1, planning: 'flexible', gamification: 'balanced' });
    P.setModulePref('skincare', { detail_level_override: 5 });
    P.setPrefs({ defaultDetailLevel: 1 });
    const r = resolved();
    expect(r.skincare.detailLevel).toBe(5);
    expect(r.tasks.detailLevel).toBe(1);
  });
  it('simplicity mode is temporary and never rewrites the dial', () => {
    P.setSimplicity({ hours: 1 });
    const p = P.readPrefs();
    expect(p.defaultDetailLevel).toBe(1);
    expect(resolved().skincare.presentationLevel).toBe(1);
    expect(reminderDelivery('medication', p, { moduleId: 'medication', enabled: true })).toBe('send');
    expect(resolveAll(p, store.all('module_preferences').map(modulePrefFromRow), [], Date.now() + 2 * 3600e3).skincare.simplicity).toBe(false);
    P.setSimplicity('off');
    expect(P.readPrefs().simplicityEnabled).toBe(false);
  });
  it('preferences queue for sync with composite keys', () => {
    const ops = store.ops.filter((o) => o.kind === 'upsert').map((o: any) => o.table);
    expect(ops).toContain('user_preferences');
    expect(ops).toContain('module_preferences');
    expect(prefsFromRow(store.get('user_preferences', 'me')).planningLevel).toBe('flexible');
  });
  it('reset keeps modules on and onboarding done', () => {
    P.resetPreferences('all');
    const r = resolved();
    expect(r.skincare.enabled).toBe(true);
    expect(r.skincare.inherited).toBe(true);
    expect(P.readPrefs().onboardingCompleted).toBe(true);
  });
});
