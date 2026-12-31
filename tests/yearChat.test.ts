// New year check-in: Neura asks motto / start / finish / stop / strive and files it.
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { LocalStore, MemoryDB } from '../src/foundation/sync/store';

const local = new LocalStore(new MemoryDB());
vi.mock('../src/foundation', () => ({ local, useLocal: () => local }));
(globalThis as any).window ??= globalThis;
(globalThis as any).localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };
(globalThis as any).dispatchEvent ??= () => true;

const store = await import('../src/store/store');
const E = await import('../src/assistant/engine');
const P = await import('../src/personal');
const Y = await import('../src/assistant/yearChat');
const { getPeriod } = await import('../src/features/periods');

const flush = () => new Promise((r) => setTimeout(r, 0));
async function reply(v: string | string[] | null) { E.answer(v as any); await flush(); await flush(); }

beforeAll(() => {
  P.completeOnboarding({ modules: P.MODULES.map((m) => m.id), level: 2, accountability: 1, planning: 'flexible', gamification: 'balanced' });
});

describe('new year check-in', () => {
  it('understands how people ask for it', () => {
    for (const t of ['new year check-in', "new year's check in", 'resolutions', 'year check in']) expect(Y.YEAR_CHECKIN.test(t)).toBe(true);
    expect(Y.YEAR_CHECKIN.test('buy milk')).toBe(false);
  });
  it('plans next year in late December', () => {
    expect(Y.checkInYear('2026-12-31')).toBe('2027');
    expect(Y.checkInYear('2027-01-03')).toBe('2027');
  });
  it('splits answers and files them without duplicates', () => {
    expect(Y.lines('Pottery\n- Running; Spanish')).toEqual(['Pottery', 'Running', 'Spanish']);
    Y.addLines('2090', 'start', ['Pottery', 'Running']);
    Y.addLines('2090', 'start', ['running', 'Spanish']);
    expect(getPeriod(store.getState(), '2090', 'year').sections.start).toBe('Pottery\nRunning\nSpanish');
  });
  it('asks one question at a time and saves motto, start, finish and goals', async () => {
    const year = Y.checkInYear(); const goalsBefore = (store.getState().goals ?? []).length;
    void E.send('new year check-in'); await flush(); await flush();
    await reply('go');
    await reply('Soft but unstoppable');           // motto
    await reply('Pottery'); await reply('Running'); await reply(null); // start (two), then "That's all"
    await reply('My quilt'); await reply(null);      // finish
    await reply(null);                               // stop: skip
    await reply(null);                               // strive: skip
    await reply(['Pottery']);                        // make a goal
    const p = getPeriod(store.getState(), year, 'year');
    expect(p.sections.word).toBe('Soft but unstoppable');
    expect(p.sections.start).toBe('Pottery\nRunning');
    expect(p.sections.finish).toBe('My quilt');
    expect((store.getState().goals ?? []).length).toBe(goalsBefore + 1);
  });
});

describe('trophy time taken', () => {
  it('reads naturally', async () => {
    const { timeTaken } = await import('../src/features/goals/model');
    expect(timeTaken('2026-12-01', '2026-12-05')).toBe('4 days');
    expect(timeTaken('2026-12-01', '2026-12-22')).toBe('3 weeks');
    expect(timeTaken('2026-03-02', '2026-12-31')).toBe('10 months');
    expect(timeTaken('2025-01-01', '2026-12-31')).toBe('2 years');
  });
});
