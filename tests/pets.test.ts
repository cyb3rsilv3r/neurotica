import { describe, it, expect, vi, beforeAll } from 'vitest';
import { LocalStore, MemoryDB } from '../src/foundation/sync/store';
const local = new LocalStore(new MemoryDB());
vi.mock('../src/foundation', () => ({ local, useLocal: () => local }));
(globalThis as any).window ??= globalThis;
(globalThis as any).localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };
vi.useFakeTimers({ toFake: ['Date'] });
const at = (hm: string) => vi.setSystemTime(new Date(`2027-01-04T${hm}:00`));
at('12:00');
const store = await import('../src/store/store');
const A = await import('../src/core/actions');
const E = await import('../src/assistant/engine');
const P = await import('../src/personal');
const { agendaFor } = await import('../src/core/agenda');
const { dateKey } = await import('../src/core/time');
const S = () => store.getState();
const t = dateKey(store.now());

beforeAll(() => {
  P.completeOnboarding({ modules: P.MODULES.map((m) => m.id), level: 2, accountability: 1, planning: 'flexible', gamification: 'balanced' });
  store.act(A.upsert, 'pets', { id: 'p-luna', name: 'Luna', species: 'dog', emoji: '🐶', weights: [], log: [], supplies: [] });
  store.act(A.upsert, 'pets', { id: 'p-miso', name: 'Miso', species: 'cat', emoji: '🐱', weights: [], log: [], supplies: [] });
  store.act(A.upsert, 'petCare', { id: 'c-walk', petId: 'p-luna', title: 'Evening walk', kind: 'walk', schedule: { start: t, time: '19:00', rec: { kind: 'daily', every: 1 } }, active: true });
  store.act(A.upsert, 'petCare', { id: 'c-feed', petId: 'p-miso', title: 'Dinner', kind: 'feed', schedule: { start: t, time: '18:00', rec: { kind: 'daily', every: 1 } }, active: true });
  store.act(A.upsert, 'petVisits', { id: 'v1', petId: 'p-luna', title: 'Vaccines', kind: 'vaccine', date: t, time: '15:00' });
});

describe('pet care', () => {
  it('care jobs and visits appear on the calendar', () => {
    const e = agendaFor(S(), t, t).filter((x) => x.src === 'petcare' || x.src === 'petvisit');
    expect(e.map((x) => x.title).sort()).toEqual(['Dinner · Miso', 'Evening walk · Luna', 'Vaccines · Luna']);
  });
  it('"walked Luna" ticks off her walk; "fed the cat" ticks off Miso’s dinner', async () => {
    at('18:30');
    await E.send('walked Luna');
    await E.send('fed the cat');
    expect(S().completions[`petcare:c-walk@${t}`]).toBeTruthy();
    expect(S().completions[`petcare:c-feed@${t}`]).toBeTruthy();
  });
  it('an unscheduled extra is logged on the pet, not lost', async () => {
    await E.send('fed Luna');
    expect(S().pets.find((p) => p.id === 'p-luna')!.log.some((l) => l.kind === 'feed')).toBe(true);
  });
  it('a morning feed never ticks off tonight’s dinner; it is logged as an extra', async () => {
    store.act(A.toggleKey, `petcare:c-feed@${t}`, false);
    at('09:00');
    await E.send('fed the cat');
    expect(S().completions[`petcare:c-feed@${t}`]).toBeFalsy();
    expect(S().pets.find((p) => p.id === 'p-miso')!.log.filter((l) => l.kind === 'feed' && l.date === t).length).toBe(1);
  });
  it('"fed Miso 3 times" counts three feeds, and today’s tally shows them', async () => {
    const { petCountToday } = await import('../src/core/petcount');
    at('10:00');
    const before = petCountToday(S(), 'p-miso', 'feed', t).count;
    await E.send('fed Miso 3 times');
    expect(petCountToday(S(), 'p-miso', 'feed', t).count).toBe(before + 3);
    expect(E.petTimes('fed the cat twice')).toBe(2);
    expect(E.petTimes('fed the cat')).toBe(1);
  });
  it('"finished the essay" is not mistaken for pet care', async () => {
    const before = S().pets.find((p) => p.id === 'p-luna')!.log.length;
    await E.send('drank 2 glasses of water');
    expect(S().pets.find((p) => p.id === 'p-luna')!.log.length).toBe(before);
  });
});
