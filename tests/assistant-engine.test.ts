// Conversations against the real store: the assistant must write the
// same records the trackers read.
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { LocalStore, MemoryDB } from '../src/foundation/sync/store';

const local = new LocalStore(new MemoryDB());
vi.mock('../src/foundation', () => ({ local, useLocal: () => local }));
(globalThis as any).window ??= globalThis;
(globalThis as any).localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };

const store = await import('../src/store/store');
const E = await import('../src/assistant/engine');
const P = await import('../src/personal');
const { dateKey } = await import('../src/core/time');
const { agendaFor } = await import('../src/core/agenda');

const S = () => store.getState();
const t = () => dateKey(store.now());
const lastReceipt = () => [...E.snapshot().messages].reverse().find((m) => m.card?.kind === 'receipt')?.card as any;
const flush = () => new Promise((r) => setTimeout(r, 0));

beforeAll(() => {
  // Everything on, so no "module is off" questions in the basic tests.
  P.completeOnboarding({ modules: P.MODULES.map((m) => m.id), level: 2, accountability: 1, planning: 'flexible', gamification: 'balanced' });
  store.replaceState(store.getState());
});

describe('assistant writes to the real trackers', () => {
  it('several actions in one message, with undo', async () => {
    const tasks0 = S().tasks.length, tx0 = S().transactions.length, w0 = S().water[t()] ?? 0;
    await E.send('drank 2 glasses of water and spent $12 on lunch, also call mom tomorrow at 5pm');
    expect((S().water[t()] ?? 0) - w0).toBe(2 * (S().settings.waterUnit === 'glass' ? 1 : 250));
    expect(S().transactions.length).toBe(tx0 + 1);
    expect(S().transactions.slice(-1)[0]).toMatchObject({ amount: 12, type: 'expense', category: 'Eating out' });
    const task = S().tasks.slice(-1)[0]!;
    expect(task).toMatchObject({ title: 'Call mom', dueTime: '17:00' });
    expect(S().tasks.length).toBe(tasks0 + 1);
    const r = lastReceipt();
    expect(r.lines).toHaveLength(3);
    E.undoLine(r.lines[2]);
    expect(S().tasks.find((x) => x.id === task.id)).toBeUndefined();
  });

  it('asks for a missing amount, then saves', async () => {
    const tx0 = S().transactions.length;
    const p = E.send('spent money on an uber');
    await flush();
    expect(E.snapshot().pending?.kind).toBe('number');
    await E.send('23.40');
    await p;
    expect(S().transactions.length).toBe(tx0 + 1);
    expect(S().transactions.slice(-1)[0]).toMatchObject({ amount: 23.4, category: 'Transport' });
  });

  it('does not duplicate an open task', async () => {
    await E.send('add email landlord');
    const n = S().tasks.length;
    await E.send('add email landlord');
    expect(S().tasks.length).toBe(n);
  });

  it('marks a matching task done, and it shows done everywhere', async () => {
    await E.send('add finish history essay today');
    const task = S().tasks.find((x) => x.title === 'Finish history essay')!;
    await E.send('finished the history essay');
    expect(S().completions[`task:${task.id}@once`]).toBeTruthy();
    expect(agendaFor(S(), t(), t()).find((e) => e.id === task.id)?.done).toBe(true);
  });

  it('unknown text goes to the inbox, never lost', async () => {
    await E.send('the car thing before mom visits');
    expect(S().tasks.slice(-1)[0]).toMatchObject({ title: 'The car thing before mom visits', priority: 'low' });
  });

  it('a switched-off module asks before saving', async () => {
    P.setModulePref('hydration', { enabled: false });
    const w0 = S().water[t()] ?? 0;
    const p = E.send('drank a glass of water');
    await flush();
    expect(E.snapshot().pending?.kind).toBe('choice');
    E.answer('skip');
    await p;
    expect(S().water[t()] ?? 0).toBe(w0);
    P.setModulePref('hydration', { enabled: true });
  });

  it('night check-in ticks things off, defers the rest, saves colour and review', async () => {
    E.reset();
    await E.send('add water the plants today');
    await E.send('add pay rent online today');
    const flow = E.startNight();
    await flush();
    const ask1 = E.snapshot().pending as any;
    expect(ask1.kind).toBe('multi');
    const plantsKey = ask1.options.find((o: any) => o.label === 'Water the plants').value;
    E.answer([plantsKey]); await flush();
    expect(E.snapshot().pending?.kind).toBe('choice'); // move the rest?
    E.answer('yes'); await flush();
    // Remaining questions: answer whatever comes until the flow ends.
    for (let i = 0; i < 6 && E.snapshot().pending; i++) {
      const a = E.snapshot().pending as any;
      E.answer(a.kind === 'choice' ? a.options[0].value : a.kind === 'number' ? '6' : a.kind === 'text' ? 'Good day.' : []);
      await flush();
    }
    await flow;
    expect(S().completions[plantsKey]).toBeTruthy();
    const rent = S().tasks.find((x) => x.title === 'Pay rent online')!;
    expect(rent.due! > t()).toBe(true);
    expect(S().night[t()]?.completedAt).toBeTruthy();
    expect(S().colorOfDay[t()]).toBeTruthy();
  });
});

describe('assistant conversation safety', () => {
  it('a new message during a choice question is queued, not lost', async () => {
    P.setModulePref('hydration', { enabled: false });
    const tx0 = S().transactions.length;
    const p = E.send('drank a glass of water');
    await flush();
    expect(E.snapshot().pending?.kind).toBe('choice');
    await E.send('spent $5 on coffee');            // typed while the question is open
    expect(S().transactions.length).toBe(tx0);     // held, not yet filed
    E.answer('skip');
    await p; await flush(); await flush();
    expect(S().transactions.length).toBe(tx0 + 1); // filed right after
    P.setModulePref('hydration', { enabled: true });
  });
});
