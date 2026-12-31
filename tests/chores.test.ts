// Chores: recurrence maths, one record shared by planner / Kill Time / routines / Neura,
// back-dated history, sessions, waiting timers.
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { LocalStore, MemoryDB } from '../src/foundation/sync/store';
const local = new LocalStore(new MemoryDB());
vi.mock('../src/foundation', () => ({ local, useLocal: () => local }));
(globalThis as any).window ??= globalThis;
(globalThis as any).localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };
vi.useFakeTimers({ toFake: ['Date'] });
const at = (d: string, hm = '10:00') => vi.setSystemTime(new Date(`${d}T${hm}:00`));
at('2027-01-04'); // a Monday
const store = await import('../src/store/store');
const A = await import('../src/core/actions');
const E = await import('../src/assistant/engine');
const P = await import('../src/personal');
const C = await import('../src/core/chores');
const { agendaFor } = await import('../src/core/agenda');
const { ktTasks, finishKt } = await import('../src/core/killtime');
const { upcomingNotes } = await import('../src/core/upcoming');
const S = () => store.getState();
const chore = (title: string) => S().tasks.find((t) => t.title === title)!;
const flush = () => new Promise((r) => setTimeout(r, 0));

beforeAll(() => {
  P.completeOnboarding({ modules: P.MODULES.map((m) => m.id), level: 2, accountability: 1, planning: 'flexible', gamification: 'balanced' });
});

describe('recurrence', () => {
  it('fixed schedule keeps its days whenever you do it (trash Tue & Fri)', () => {
    const c = { rooms: [], mode: 'fixed' as const, rule: { kind: 'weekdays' as const, days: [2, 5], everyWeeks: 1 }, start: '2027-01-04', log: [] };
    expect(C.firstDue(c, '2027-01-04')).toBe('2027-01-05');           // Tue
    expect(C.nextDue(c, '2027-01-06', '2027-01-05')).toBe('2027-01-08'); // done late Wed → Fri
    expect(C.nextDue(c, '2027-01-04', '2027-01-05')).toBe('2027-01-08'); // done early Mon counts for Tue → Fri
  });
  it('completion-based counts from when you did it (sheets every 7 days)', () => {
    const c = { rooms: [], mode: 'after' as const, every: 7, unit: 'day' as const, log: [] };
    expect(C.nextDue(c, '2027-01-06')).toBe('2027-01-13'); // due Sunday, done Wednesday → next Wednesday
    expect(C.nextDue({ ...c, every: 1, unit: 'month' }, '2027-01-31')).toBe('2027-02-28');
  });
  it('every X weeks, monthly, yearly, specific dates and seasonal', () => {
    const base = { rooms: [], mode: 'fixed' as const, start: '2027-01-04', log: [] };
    expect(C.nextDue({ ...base, rule: { kind: 'weekdays', days: [1], everyWeeks: 2 } }, '2027-01-04')).toBe('2027-01-18');
    expect(C.nextDue({ ...base, rule: { kind: 'monthday', day: 31, everyMonths: 1 } }, '2027-01-31')).toBe('2027-02-28');
    expect(C.nextDue({ ...base, rule: { kind: 'yearly', month: 3, day: 1 } }, '2027-01-04')).toBe('2027-03-01');
    expect(C.nextDue({ ...base, rule: { kind: 'dates', dates: ['2027-02-14', '12-25'] } }, '2027-01-04')).toBe('2027-02-14');
    expect(C.nextDue({ ...base, rule: { kind: 'days', every: 1 }, months: [4, 5] }, '2027-01-04')).toBe('2027-04-01');
  });
  it('usage-based is due after enough uses; as-needed never nags', () => {
    at('2027-01-04');
    store.act((s) => { s.tasks.push(C.makeChore('2027-01-04', 'Wash makeup brushes', { mode: 'uses', usesEvery: 3, uses: 0 }), C.makeChore('2027-01-04', 'Sort donations', { mode: 'asneeded' })); });
    const id = chore('Wash makeup brushes').id;
    store.act((s) => { C.logUse(s, id, Date.now(), 2); });
    expect(C.choreStatus(chore('Wash makeup brushes'), '2027-01-04')).toBe('none');
    store.act((s) => { C.logUse(s, id, Date.now()); });
    expect(C.choreStatus(chore('Wash makeup brushes'), '2027-01-04')).toBe('today');
    store.act((s) => { C.completeChore(s, id, Date.now()); });
    expect(chore('Wash makeup brushes').chore!.uses).toBe(0);
    expect(C.choreStatus(chore('Sort donations'), '2027-01-04')).toBe('none');
  });
});

describe('one record everywhere', () => {
  it('ticking it on the planner logs it and moves the date; only one overdue copy ever shows', () => {
    at('2027-01-04');
    store.act((s) => { const t = C.makeChore('2027-01-01', 'Change bedsheets', { mode: 'after', every: 7, unit: 'day', rooms: ['bedroom'] }); t.due = '2026-12-20'; s.tasks.push(t); });
    const t = chore('Change bedsheets');
    const rows = agendaFor(S(), '2027-01-04', '2027-01-04').filter((e) => e.id === t.id);
    expect(rows).toHaveLength(1); expect(rows[0].overdue).toBe(true);
    store.act(A.toggleKey, `task:${t.id}@once`, true);
    expect(chore('Change bedsheets').chore!.log).toHaveLength(1);
    expect(chore('Change bedsheets').due).toBe('2027-01-11');
    store.act(A.toggleKey, `task:${t.id}@once`, false); // undo puts it back
    expect(chore('Change bedsheets').due).toBe('2026-12-20');
    expect(chore('Change bedsheets').chore!.log).toHaveLength(0);
  });
  it('done in Kill Time updates the same chore; saying not now never counts', () => {
    at('2027-01-04');
    store.act((s) => { s.tasks.push(C.makeChore('2027-01-04', 'Delete screenshots', { mode: 'after', every: 7, unit: 'day', rooms: ['digital'], phone: true, minutes: 5 })); });
    const t = chore('Delete screenshots');
    expect(ktTasks(S()).some((x) => x.id === t.id)).toBe(true);
    store.act((s) => finishKt(s, t.id, Date.now()));
    expect(chore('Delete screenshots').chore!.log[0].via).toBe('killtime');
    expect(chore('Delete screenshots').due).toBe('2027-01-11');
    expect(ktTasks(S()).some((x) => x.id === t.id)).toBe(false); // not due for a week: not suggested
    expect(S().tasks.filter((x) => x.title === 'Delete screenshots')).toHaveLength(1);
  });
  it('a routine step linked to a chore counts once for both', () => {
    at('2027-01-04', '08:00');
    store.act((s) => { s.tasks.push(C.makeChore('2027-01-04', 'Clean litter box', { mode: 'after', every: 1, unit: 'day', rooms: ['pets'] })); });
    const c = chore('Clean litter box');
    store.act(A.upsert, 'routines', { id: 'r-m', name: 'Morning', icon: '☀️', color: '#fc0', category: 'morning', schedule: { start: '2027-01-01', rec: { kind: 'daily', every: 1 } }, steps: [{ id: 'st1', title: 'Clean litter box', choreId: c.id }] } as never);
    store.act(A.toggleStep, 'routine:r-m@2027-01-04', 'st1');
    expect(chore('Clean litter box').chore!.log).toHaveLength(1);
    expect(chore('Clean litter box').chore!.log[0].via).toBe('routine');
    expect(chore('Clean litter box').due).toBe('2027-01-05');
  });
});

describe('history', () => {
  it('logs a past date and recalculates from it; redating and undo work', () => {
    at('2027-01-10');
    store.act((s) => { s.tasks.push(C.makeChore('2027-01-01', 'Wash towels', { mode: 'after', every: 7, unit: 'day' })); });
    const id = chore('Wash towels').id;
    let logId = '';
    store.act((s) => { logId = C.completeChore(s, id, Date.now(), { date: '2027-01-07' })!.id; });
    expect(chore('Wash towels').due).toBe('2027-01-14');
    store.act((s) => C.redateChoreLog(s, id, logId, '2027-01-08'));
    expect(chore('Wash towels').due).toBe('2027-01-15');
    expect(C.lastDone(chore('Wash towels'))!.date).toBe('2027-01-08');
    store.act((s) => C.undoChoreLog(s, id, logId));
    expect(C.lastDone(chore('Wash towels'))).toBeUndefined();
  });
  it('skipping and changing the schedule keep the history', () => {
    at('2027-01-10');
    const id = chore('Wash towels').id;
    store.act((s) => { C.completeChore(s, id, Date.now()); });
    store.act((s) => C.setSchedule(s, id, { mode: 'after', every: 3, unit: 'day' }, Date.now()));
    expect(chore('Wash towels').chore!.log.length).toBe(1);
    expect(chore('Wash towels').due).toBe('2027-01-13');
    expect(chore('Wash towels').chore!.freqHistory![0].desc).toContain('7 days');
    store.act((s) => C.skipChore(s, id, Date.now()));
    expect(chore('Wash towels').chore!.log.filter((l) => l.kind === 'done')).toHaveLength(1);
  });
});

describe('cleaning sessions', () => {
  it('builds a session that fits time and energy, skips blocked chores, and never ticks things off by the clock', () => {
    at('2027-01-12');
    store.act((s) => {
      s.tasks.push(C.makeChore('2027-01-12', 'Collect trash', { mode: 'after', every: 1, unit: 'day', minutes: 3, energy: 1 }));
      s.tasks.push(C.makeChore('2027-01-12', 'Scrub shower', { mode: 'after', every: 7, unit: 'day', minutes: 20, energy: 3 }));
      const b = C.makeChore('2027-01-12', 'Do laundry', { mode: 'after', every: 7, unit: 'day', minutes: 5, energy: 1, supplies: [{ id: 'sp1', name: 'Laundry detergent', level: 'out' }] }); b.chore!.blocked = true; s.tasks.push(b);
    });
    const picks = C.buildSession(S(), { minutes: 15, energy: 1 }, '2027-01-12').map((t) => t.title);
    expect(picks).toContain('Collect trash');
    expect(picks).not.toContain('Scrub shower');
    expect(picks).not.toContain('Do laundry');
    store.act((s) => { C.startSession(s, { minutes: 15, energy: 1 }, '2027-01-12', Date.now()); });
    at('2027-01-12', '11:00'); // an hour later, way over time
    const sess = C.activeSession(S())!;
    expect(C.sessionElapsedMs(sess, Date.now())).toBe(3_600_000); // from the clock, right after reopening
    expect(sess.items.every((i) => i.state === 'todo')).toBe(true);
    store.act((s) => { const x = C.activeSession(s)!; C.sessionDone(s, x, 0, Date.now()); C.endSession(s, x, Date.now()); });
    expect(C.lastDone(chore(S().choreSessions!.slice(-1)[0].items[0].choreId ? S().tasks.find((t) => t.id === S().choreSessions!.slice(-1)[0].items[0].choreId)!.title : ''))!.via).toBe('session');
    expect(S().choreSparkleAt).toBeTruthy();
  });
});

describe('waiting steps and timers', () => {
  it('a washer timer reminds you to come back, even with the app closed', () => {
    at('2027-01-12', '12:00');
    store.act((s) => { C.startWait(s, 'Move clothes to the dryer', 45, Date.now()); });
    const n = upcomingNotes(S(), Date.now()).find((x) => x.key.startsWith('choretimer:'));
    expect(n?.at).toBe(Date.now() + 45 * 60_000);
    at('2027-01-12', '12:50');
    expect(C.dueTimers(S(), Date.now()).length).toBeGreaterThan(0);
  });
});

describe('Neura', () => {
  it('"I washed my sheets 3 days ago" logs it on the right date', async () => {
    at('2027-01-14');
    await E.send('I changed my sheets 3 days ago'); await flush();
    expect(C.lastDone(chore('Change bedsheets'))!.date).toBe('2027-01-11');
    expect(chore('Change bedsheets').due).toBe('2027-01-18');
  });
  it('"remind me to change the water filter every 2 months" makes a chore', async () => {
    at('2027-01-14');
    await E.send('remind me to replace the water filter every 2 months'); await flush();
    const t = S().tasks.find((x) => /water filter/i.test(x.title))!;
    expect(t.chore!.mode).toBe('after'); expect(t.chore!.every).toBe(2); expect(t.chore!.unit).toBe('month');
  });
  it('"I started the washing machine" starts a 45-minute timer', async () => {
    at('2027-01-14', '09:00');
    const before = (S().choreTimers ?? []).length;
    await E.send('I started the washing machine'); await flush();
    expect((S().choreTimers ?? []).length).toBe(before + 1);
  });
  it('plain to-dos are left for the to-do list (not mistaken for chores)', async () => {
    const { choreChat } = await import('../src/assistant/choreChat');
    expect(await choreChat('I did the essay')).toBe(false);
    expect(await choreChat('I cleaned the litter box')).toBe(true);
  });
});
