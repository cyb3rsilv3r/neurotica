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
    // Pin to midday so the test doesn't depend on the wall clock (it failed just after midnight).
    const noon = new Date(store.now()); noon.setHours(12, 0, 0, 0);
    store.act((st: { clockOffsetMs?: number }) => { st.clockOffsetMs = (st.clockOffsetMs || 0) + noon.getTime() - store.now(); });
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

describe('phase 2: goals, trophies, media reviews', () => {
  it('"I want to read more" makes a reading goal that counts finished books', async () => {
    void E.send('I want to read more'); await flush();
    expect(pending()?.kind).toBe('choice');
    await reply('12');
    for (let i = 0; i < 4 && pending(); i++) await reply(null as never); // skip extras
    const g = S().goals!.find((x) => x.source === 'books')!;
    expect(g).toMatchObject({ target: 12, type: 'number' });
    const GM = await import('../src/features/goals/model');
    const before = GM.progressOf(g).value;
    const day = g.startDate > t() ? g.startDate : t();
    store.act((s: any) => { s.books.push({ id: 'b1', title: 'Piranesi', status: 'finished', finishedOn: day }); });
    expect(GM.progressOf(S().goals!.find((x) => x.id === g.id)!).value).toBe(before + 1);
    store.act((s: any) => { s.books = s.books.filter((b: any) => b.id !== 'b1'); });
    expect(GM.progressOf(S().goals!.find((x) => x.id === g.id)!).value).toBe(before);   // deleting recalculates
  });

  it('"I need to buy milk" is a chore, not a goal', async () => {
    const n = S().goals?.length ?? 0;
    await E.send('I need to buy milk'); await flush();
    expect(S().goals?.length ?? 0).toBe(n);
  });

  it('driver’s licence goal starts from where you are and marks earlier steps done', async () => {
    void E.send("I want to get my driver's license this year"); await flush();
    await reply('2');            // have my permit
    await reply('year');
    for (let i = 0; i < 4 && pending()?.kind !== 'choice'; i++) await reply(null as never);
    if (pending()) await reply('none');
    const g = S().goals!.find((x) => /licen/i.test(x.title))!;
    expect(g.milestones.filter((m) => m.done).length).toBe(2);
    expect(g.milestones[0].title).toMatch(/check the requirements/i);
  });

  it('accomplishing a goal puts a trophy in the case', async () => {
    const GM = await import('../src/features/goals/model');
    const g = GM.saveGoal({ title: 'Run a 5k', type: 'once', difficulty: 4, futureMessage: 'You did it!' });
    const tr = GM.accomplish(g.id);
    expect(tr).toMatchObject({ title: 'Run a 5k', icon: '🏆', pastSelfMessage: 'You did it!' });
    expect(S().trophies!.some((x) => x.goalId === g.id)).toBe(true);
  });

  it('trophies are earned by finishing a goal, not given', async () => {
    const G = await import('../src/features/goals/model');
    const before = S().trophies?.length ?? 0;
    const g = G.saveGoal({ title: 'Run a 5k', type: 'open', startDate: addDays(t(), -21) });
    void E.send('give me a trophy'); await flush(); await flush();
    expect(pending().options.some((o: any) => o.value === g.id)).toBe(true);
    await reply(g.id);
    const tr = S().trophies!.find((x) => x.goalId === g.id)!;
    expect(tr.title).toBe('Run a 5k');
    expect(tr.date).toBe(t());
    expect(tr.startedOn).toBe(addDays(t(), -21));
    expect(tr.timeTaken).toBe('3 weeks');
    expect(S().goals!.find((x) => x.id === g.id)!.status).toBe('done');
    expect(S().trophies!.length).toBe(before + 1);
  });

  it('media interview builds a review from my answers', async () => {
    store.act((s: any) => { s.movies.push({ id: 'm1', title: 'Paddington 2', status: 'watched', kind: 'movie' }); });
    const R = await import('../src/assistant/reflect');
    const done = R.interviewMedia({ coll: 'movies', id: 'm1' }, 'quick'); await flush();
    await reply('5');
    void E.send('Perfect film honestly'); await flush(); await flush();
    expect(pending()?.kind).toBe('edit');
    await reply(pending().value); await done;
    const m = S().movies.find((x) => x.id === 'm1')!;
    expect(m.rating).toBe(5);
    expect(m.review?.text).toContain('Perfect film honestly');
  });
});

describe('phase 3: periods, bingo, archive', () => {
  it('bingo counts lines', async () => {
    const BG = await import('../src/features/bingo');
    const c = BG.newCard('Test', 3);
    expect(c.squares[4].free).toBe(true);
    expect(BG.lines(c)).toBe(0);
    c.squares[3].done = true; c.squares[5].done = true;
    expect(BG.lines(c)).toBe(1);
  });
  it('recap stats leave out things that were never logged', async () => {
    const PR = await import('../src/features/periods');
    const labels = PR.stats(S(), '2001-01-01', '2001-01-31').map(([l]) => l);
    expect(labels).toEqual([]);
  });
  it('reflections show up in the life archive', async () => {
    const AR = await import('../src/features/archive');
    const list = AR.archiveEntries(S(), t(), t());
    expect(list.some((e) => e.title === 'Dinner with Zara' && e.text?.includes('Birria'))).toBe(true);
  });
  it('monthly recap chat saves answers to the recap', async () => {
    void E.send('monthly recap'); await flush();
    void E.send('Finally sorted my planner'); await flush(); await flush();
    for (let i = 0; i < 12 && pending(); i++) await reply(null as never);
    const recaps = Object.values(S().periods ?? {}).flatMap((p) => p.recap ?? []);
    expect(recaps.some((r) => r.a === 'Finally sorted my planner')).toBe(true);
  });
});

describe('notepad', () => {
  it('"bug: …" saves a test note with the page attached', async () => {
    await E.send('bug: the save button is hidden behind the keyboard');
    const f = S().feedback![0];
    expect(f).toMatchObject({ type: 'bug', text: 'the save button is hidden behind the keyboard', status: 'new' });
    expect(f.context.page).toBeTruthy();
  });
  it('"bug: … fix: …" saves the problem and the solution', async () => {
    await E.send('bug: check-in card covers the nav. fix: make it smaller');
    expect(S().feedback![0]).toMatchObject({ text: 'check-in card covers the nav', hasSolution: 'yes', solution: 'make it smaller' });
  });
});

describe('start of day: briefing → plan → get moving', () => {
  it('walks the phases, saves progress, resumes, and commits a start time', async () => {
    const d = t();
    store.act((s: any) => { delete s.morning[d]; });
    void E.startMorning(); await flush();
    expect(S().morning[d]?.awakeAt).toBeTruthy();         // being up is its own state
    expect(pending()?.kind).toBe('choice');               // How are you feeling?
    await reply('🙂');
    if (/sleep/i.test(E.snapshot().messages.slice(-1)[0]?.text ?? '')) await reply('good');
    await reply('2');                                     // energy
    expect(S().morning[d]?.energy).toBe(2);
    expect(S().morning[d]?.briefedAt).toBeTruthy();
    expect(pending()?.options?.map((o: any) => o.value)).toContain('plan');
    E.cancel(); await flush();                            // leave mid-way
    expect(S().morning[d]?.committedAt).toBeUndefined();

    void E.startMorning(); await flush();                 // resume: no second briefing
    expect(E.snapshot().messages.some((m: any) => /pick(ing)? up where/i.test(m.text ?? ''))).toBe(true);
    // Work through planning, skipping everything
    for (let i = 0; i < 12 && pending() && !pending().options?.some((o: any) => o.value === '15'); i++) {
      const p = pending();
      if (p.kind === 'text') E.answer(null as any); else if (p.kind === 'multi') E.answer([]); else E.answer(p.options.find((o: any) => ['ok', 'leave', 'yes'].includes(o.value))?.value ?? p.options[0].value);
      await flush(); await flush();
    }
    expect(S().morning[d]?.plannedAt).toBeTruthy();
    expect(pending()?.options?.map((o: any) => o.value)).toEqual(['0', '5', '15', '30', 'time', 'later']);
    const before = store.now();
    await reply('15');
    const m = S().morning[d]!;
    expect(m.committedAt).toBeTruthy();
    expect(m.routineAt! - before).toBeGreaterThanOrEqual(14 * 60_000);
  });

  it('“remind me later” is a gentle nudge, not a commitment', async () => {
    const d = t();
    store.act((s: any) => { s.morning[d] = { date: d, priorities: [], order: [], deferred: [], awakeAt: store.now(), briefedAt: store.now(), plannedAt: store.now(), completedAt: store.now(), phase: 'ready' }; });
    void E.startMorning(); await flush();
    await reply('later');
    expect(S().morning[d]?.committedAt).toBeUndefined();
    expect(S().morning[d]?.nudgeAt).toBeGreaterThan(store.now());
  });

  it('later gets firmer, pushes are counted, and the latest start caps the time', async () => {
    const d = t(); const now = store.now();
    store.act((s: any) => { s.settings.strictMode = true; s.settings.latestStartHours = 2; s.morning[d] = { date: d, priorities: [], order: [], deferred: [], awakeAt: now, briefedAt: now, plannedAt: now, completedAt: now, phase: 'ready', laterCount: 2 }; });
    void E.startMorning(); await flush();
    expect(E.snapshot().messages.slice(-1)[0].text).toMatch(/put this off/);
    await reply('later');
    expect(S().morning[d]?.laterCount).toBe(3);
    expect(E.snapshot().messages.slice(-1)[0].text).toMatch(/number 3/);
    void E.startMorning(); await flush();
    await reply('30');
    const first = S().morning[d]!.routineAt!;
    void E.startMorning(); await flush();
    await reply('change'); await reply('time');
    await reply(pending().options.slice(-1)[0].value); // the latest slot offered, past the cap
    const m = S().morning[d]!;
    expect(m.pushes).toBe(1);
    expect(m.routineAt!).toBeGreaterThan(first);
    expect(m.routineAt!).toBeLessThanOrEqual(now + 2 * 3_600_000);
    store.act((s: any) => { s.settings.strictMode = false; delete s.settings.latestStartHours; });
  });
});

describe('setup: back, save for later, and change one section', () => {
  const lastText = () => [...E.snapshot().messages].reverse().find((m: any) => m.from === 'bot' && m.text)?.text ?? '';
  it('goes back, resumes after leaving, and edits only the chosen section', async () => {
    store.act((s: any) => { s.assist = { level: 2, byArea: {}, muted: [], shown: {} }; s.settings.name = ''; });
    void E.send('set me up'); await flush(); await flush();
    expect(pending().kind).toBe('text');                       // name
    await reply('Silver');
    expect(pending().kind).toBe('dial');
    expect(pending().controls).toContain('back');
    await reply('4');
    expect(pending().kind).toBe('multi');                      // struggles
    E.control('back'); await flush(); await flush();
    expect(pending().kind).toBe('dial');                       // back to the meter, answer kept
    expect(pending().value).toBe(4);
    await reply('3');
    await reply(['Mornings']);
    expect(pending().kind).toBe('choice');                     // wake
    E.control('later'); await flush(); await flush();
    expect(E.snapshot().mode).toBe('idle');
    const saved = (S() as any).assist.onboarding;
    expect(saved.answers.meter).toBe('3');
    expect(saved.answers.struggles).toEqual(['Mornings']);

    void E.send('set me up'); await flush(); await flush();   // resume at wake, no re-introduction
    expect(E.snapshot().messages.some((m: any) => /Welcome back, Silver/.test(m.text ?? ''))).toBe(true);
    expect(pending().options.some((o: any) => o.value === '08:00')).toBe(true);
    // Answer the rest quickly
    for (let i = 0; i < 20 && pending() && !pending().options?.some((o: any) => o.value === 'change'); i++) {
      const p = pending();
      if (p.kind === 'text') E.answer(null as any); else if (p.kind === 'multi') E.answer([]); else if (p.kind === 'dial') E.answer('2'); else E.answer(p.options[0].value);
      await flush(); await flush();
    }
    expect(pending().options.map((o: any) => o.value)).toEqual(['yes', 'change', 'later']);
    await reply('change');
    expect(lastText()).toMatch(/What would you like to change/);
    expect(pending().options.map((o: any) => o.label)).toContain('Wake-up and bedtime');
    await reply('sleep');
    expect(pending().current).toBe('06:00');                    // prefilled with the earlier answer
    await reply('07:00'); await reply('07:00'); await reply('22:00');
    expect(E.snapshot().messages.some((m: any) => /Updated wake-up and bedtime/.test(m.text ?? ''))).toBe(true);
    expect(pending().options.map((o: any) => o.value)).toEqual(['yes', 'change', 'later']); // back at the summary
    const ans = (S() as any).assist.onboarding.answers;
    expect(ans.wake).toBe('07:00');
    expect(ans.meter).toBe('3');                                // untouched
    expect(ans.struggles).toEqual(['Mornings']);
    E.cancel(); await flush();
  });

  it('typing a different request mid-setup offers to switch', async () => {
    void E.send('set me up'); await flush(); await flush();
    await E.send('what is left today'); await flush();
    const card = [...E.snapshot().messages].reverse().find((m: any) => m.card?.kind === 'suggest')?.card as any;
    expect(card?.text).toMatch(/pause setup/);
    E.cancel(); await flush();
  });
});

describe('Neura: events and Kill Time', () => {
  const lastCard = () => [...E.snapshot().messages].reverse().find((m: any) => m.card?.kind === 'suggest')?.card as any;
  it('#8 asks before dropping a step you already did this morning; nothing changes until you say so', async () => {
    const d = t(); const now = store.now();
    const hh = (ms: number) => new Date(ms).toTimeString().slice(0, 5);
    store.act((s: any) => {
      const shower = { id: 'm-sh', title: 'Shower', minutes: 15 };
      s.routines = s.routines.filter((r: any) => r.category !== 'morning');
      s.routines.push({ id: 'mr', name: 'Morning', icon: '☀️', color: '#fff', category: 'morning', schedule: { start: d, rec: { kind: 'daily' } }, active: true, steps: [shower] });
      s.completions[`routine:mr@${d}`] = { at: now };
      s.routines.push({ id: 'pr', name: 'Out', icon: '✨', color: '#fff', category: 'prep', schedule: { start: d, rec: { kind: 'none' } }, active: true, steps: [{ id: 'p-sh', title: 'Shower', minutes: 15 }, { id: 'p-dr', title: 'Get dressed', minutes: 10 }] });
      s.events.push({ id: 'evx', title: 'Lunch', kind: 'social', blocksTime: true, schedule: { start: d, time: hh(now + 5 * 3_600_000), rec: { kind: 'none' } }, travelMin: 20, prepRoutineIds: ['pr'] });
    });
    const P = await import('../src/assistant/prepChat');
    P.briefingEvents(); await flush();
    const card = E.snapshot().messages.map((m: any) => m.card).find((c: any) => c?.text?.includes('already did shower'));
    expect(card).toBeTruthy();
    expect((S() as any).events.find((e: any) => e.id === 'evx').prepSteps).toBeUndefined();
    await E.pickSuggestion(card, 'skip'); await flush();
    expect((S() as any).events.find((e: any) => e.id === 'evx').prepSteps.pr.map((x: any) => x.title)).toEqual(['Get dressed']);
    expect((S() as any).routines.find((r: any) => r.id === 'pr').steps.length).toBe(2); // template untouched
  });
  it('#11 via Neura: “5 minutes, no internet” suggests a fitting offline thing; “…whenever I’m bored” saves without a deadline', async () => {
    await E.send('remind me to delete my screenshots whenever I’m bored'); await flush();
    const tk = (S() as any).tasks.find((x: any) => /screenshots/i.test(x.title));
    expect(tk?.kt?.on).toBe(true); expect(tk.due).toBeUndefined();
    store.act((s: any) => { const x = s.tasks.find((y: any) => y.id === tk.id); x.kt = { ...x.kt, minutes: 5, net: 'offline' }; });
    await E.send('I have 5 minutes and no internet'); await flush();
    expect(lastCard()?.options.some((o: any) => /screenshots/i.test(o.label))).toBe(true);
  });
  it('running late from Neura shows the numbers', async () => {
    void E.send('I’m running late'); await flush(); await flush();
    const txt = E.snapshot().messages.slice(-3).map((m: any) => m.text ?? '').join(' ');
    expect(/before you need to leave|due to leave|arrive|don’t see anything/i.test(txt)).toBe(true);
    E.cancel(); await flush();
  });
});
