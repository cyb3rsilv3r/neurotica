// The bigger assistant: follow-up questions, commands, guided sessions,
// levels and the central command registry, against the real store.
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { LocalStore, MemoryDB } from '../src/foundation/sync/store';

const local = new LocalStore(new MemoryDB());
vi.mock('../src/foundation', () => ({ local, useLocal: () => local }));
(globalThis as any).window ??= globalThis;
(globalThis as any).localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };

const store = await import('../src/store/store');
const E = await import('../src/assistant/engine');
const P = await import('../src/personal');
const C = await import('../src/core/commands');
const L = await import('../src/assistant/levels');
const { addDays, dateKey } = await import('../src/core/time');

const S = () => store.getState();
const t = () => dateKey(store.now());
const flush = () => new Promise((r) => setTimeout(r, 0));
const pending = () => E.snapshot().pending as any;
async function reply(v: string | string[]) { E.answer(v); await flush(); await flush(); }

beforeAll(() => {
  P.completeOnboarding({ modules: P.MODULES.map((m) => m.id), level: 2, accountability: 1, planning: 'flexible', gamification: 'balanced' });
  store.replaceState(store.getState());
});

describe('assistant conversations', () => {
  it('fills in a dentist appointment over several replies, with a reminder', async () => {
    const n0 = S().events.length;
    void E.send('I have a dentist appointment'); await flush();
    expect(pending()?.kind).toBe('text');               // When is it?
    void E.send('next tuesday'); await flush(); await flush();
    expect(pending()?.kind).toBe('text');               // What time?
    void E.send('3pm'); await flush(); await flush();
    expect(pending()?.kind).toBe('choice');             // Reminder?
    await reply('60');
    const ev = S().events.slice(-1)[0];
    expect(S().events.length).toBe(n0 + 1);
    expect(ev).toMatchObject({ title: 'Dentist appointment', kind: 'appointment' });
    expect(ev.schedule.time).toBe('15:00');
    expect(ev.alarm?.time).toBe('14:00');
  });

  it('checks ambiguous work hours', async () => {
    void E.send('I have work Friday from 3 to 9'); await flush();
    expect(pending()?.options.map((o: any) => o.value)).toEqual(['pm', 'am']);
    await reply('pm'); await reply('none');
    const ev = S().events.slice(-1)[0];
    expect(ev).toMatchObject({ title: 'Work', kind: 'work' });
    expect([ev.schedule.time, ev.schedule.endTime]).toEqual(['15:00', '21:00']);
  });

  it('"help me do laundry" starts a guided session', async () => {
    await E.send('help me do laundry'); await flush();
    expect(S().guided?.active?.name).toBe('Laundry');
    expect(S().guided?.active?.steps.length).toBeGreaterThan(5);
  });

  it('"I have 45 minutes free" suggests tasks that fit', async () => {
    C.createTask({ title: 'Reply to Sam', estMin: 10, due: t() });
    C.createTask({ title: 'Write essay', estMin: 120 });
    void E.send('I have 45 minutes free'); await flush();
    const labels = pending()?.options.map((o: any) => o.label) ?? [];
    expect(labels).toContain('Reply to Sam');
    expect(labels).not.toContain('Write essay');
    await reply('no');
  });

  it('pause and levels by voice', async () => {
    await E.send('leave me alone for 2 hours');
    expect(L.isQuiet()).toBe(true);
    await E.send("I'm back");
    expect(L.isQuiet()).toBe(false);
    await E.send('micromanage me');
    expect(L.levelOf()).toBe(5);
    await E.send('back off');
    expect(L.levelOf()).toBe(4);
  });

  it('plan tomorrow puts chosen tasks on tomorrow', async () => {
    const r = C.createTask({ title: 'Buy stamps' }); expect(r.ok).toBe(true);
    void E.send('help me plan tomorrow'); await flush();
    await reply(null as never);                       // nothing else happening
    const p = pending(); expect(p?.kind).toBe('multi');
    await reply([(r as any).id]);
    await reply('no');                                // no times
    expect(S().tasks.find((x) => x.id === (r as any).id)?.plan?.date).toBe(addDays(t(), 1));
  });
});

describe('central commands', () => {
  it('validates structured calls before running them', () => {
    expect(C.runCommand('createTask', { title: 'X', due: 'tomorrow' })).toMatchObject({ ok: false });
    expect(C.runCommand('deleteEverything', {})).toMatchObject({ ok: false });
    expect(C.runCommand('createTask', { title: 'Y', extra: 1 })).toMatchObject({ ok: false });
    const r = C.runCommand('addShoppingItem', { items: ['Toothpaste'] });
    expect(r.ok).toBe(true);
    expect(S().shopping[0].items.some((i) => i.name === 'Toothpaste')).toBe(true);
    (r as any).undo();
    expect(S().shopping[0]?.items.some((i) => i.name === 'Toothpaste') ?? false).toBe(false);
  });
  it('rescheduling counts postponements', () => {
    const r = C.createTask({ title: 'Call the bank', due: t() }) as any;
    C.rescheduleTask(r.id, addDays(t(), 1)); C.rescheduleTask(r.id, addDays(t(), 2));
    expect(S().tasks.find((x) => x.id === r.id)?.postponed).toBe(2);
  });
});

describe('phase 1: check-ins, reflections, actual, feedback', () => {
  it('check-ins come due for the scheduled activity, then wait the interval', async () => {
    const CK = await import('../src/assistant/checkins');
    const { toMin, hhmm, fromMin } = await import('../src/core/time');
    const now = store.now(); const m = toMin(hhmm(now));
    const start = fromMin(Math.max(0, m - 20)); const end = fromMin(Math.min(1439, m + 40));
    C.createTask({ title: 'Do laundry' });
    const task = S().tasks.slice(-1)[0];
    C.scheduleTask(task.id, t(), start, 60);
    CK.setCheckins({ enabled: true, every: { ...CK.DEFAULT.every, chores: 10 } });
    L.pauseFor(null);
    (await import('../src/features/guided/session')).guidedStop();
    const d = CK.dueCheckin(S(), now);
    expect(d?.kind).toBe('chores');
    expect(d?.block?.title).toBe('Do laundry');
    CK.setCheckins({ last: now, lastKey: d!.key });
    expect(CK.dueCheckin(S(), now + 5 * 60_000)).toBeNull();
    expect(CK.dueCheckin(S(), now + 11 * 60_000)?.key).toBe(d!.key);
    void end;
  });

  it('a reflection saves the answers, in my words, as the event notes', async () => {
    C.createEvent({ title: 'Dinner with Zara', date: t(), time: '19:00', kind: 'social' });
    void E.send('reflect on dinner with zara'); await flush();
    expect(pending()?.kind).toBe('choice');            // How was it?
    void E.send('Really good!'); await flush(); await flush();
    void E.send('A Mexican restaurant on Fordham'); await flush(); await flush();
    void E.send('Birria tacos'); await flush(); await flush();
    // keep answering/skipping until the edit box appears
    for (let i = 0; i < 6 && pending()?.kind !== 'edit'; i++) await reply(null as never);
    expect(pending()?.kind).toBe('edit');
    expect(pending().value).toContain('Birria tacos');
    await reply(pending().value);
    const ev = S().events.find((e) => e.title === 'Dinner with Zara')!;
    expect(ev.notes).toContain('A Mexican restaurant on Fordham');
    expect(ev.notes).toContain('Really good!');
  });

  it('actual timeline: start, switch, stop', async () => {
    const AC = await import('../src/features/actual');
    AC.startActivity('Cooking');
    AC.startActivity('Phone', undefined, 'unplanned');
    expect(AC.running()?.title).toBe('Phone');
    AC.stopActivity();
    const list = S().actual![t()];
    expect(list.map((x) => x.title)).toEqual(expect.arrayContaining(['Cooking', 'Phone']));
    expect(list.every((x) => x.end)).toBe(true);
  });
});
