// StrucDoist shares one set of records across Inbox, Agenda and Timeline.
import { describe, it, expect, vi } from 'vitest';
import { LocalStore, MemoryDB } from '../src/foundation/sync/store';
const local = new LocalStore(new MemoryDB());
vi.mock('../src/foundation', () => ({ local, useLocal: () => local }));
(globalThis as any).window ??= globalThis;
(globalThis as any).localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };

const store = await import('../src/store/store');
const M = await import('../src/planner/model');
const { parseQuick } = await import('../src/planner/parts');
const { dateKey, addDays } = await import('../src/core/time');
const A = await import('../src/core/actions');
const D = await import('../src/core/defaults');

const S = () => store.getState();
const today = dateKey(store.now());
const add = (t: any) => store.act(A.upsert, 'tasks', { kind: 'todo', priority: 'medium', subtasks: [], createdAt: 0, ...t });

describe('StrucDoist model', () => {
  it('old saves get the built-in sections without losing data', () => {
    const old = { ...S(), plannerSections: undefined } as any;
    const m = D.migrate(old);
    expect(m.plannerSections.map((x) => x.id)).toEqual(expect.arrayContaining(['inbox', 'appointments', 'outings', 'bills', 'shopping', 'wishlist']));
    expect(m.tasks.length).toBe(S().tasks.length);
  });

  it('scheduling on the Timeline keeps the deadline and makes no copies', () => {
    add({ id: 'p1', title: 'Essay', due: addDays(today, 3), dueTime: '17:00' });
    const n = S().tasks.length;
    const undo = M.scheduleAt({ kind: 'task', id: 'p1' }, today, '14:00', 90);
    const t = S().tasks.find((x) => x.id === 'p1')!;
    expect(t.plan).toEqual({ date: today, start: '14:00', dur: 90 });
    expect(t.due).toBe(addDays(today, 3));               // deadline untouched
    expect(S().tasks.length).toBe(n);                    // same record
    const block = M.timelineFor(S(), today, today).blocks.find((b) => b.id === 'p1')!;
    expect([block.start, block.end]).toEqual(['14:00', '15:30']);
    // Shown on its plan day as a block and on its deadline day as a deadline row.
    expect(M.itemsForDay(S(), addDays(today, 3), today).find((i) => i.id === 'p1')?.isDeadlineRow).toBe(true);
    undo();
    expect(S().tasks.find((x) => x.id === 'p1')!.plan).toBeUndefined();
  });

  it('dropping on an Agenda day sets the day, unschedule sends it back', () => {
    add({ id: 'p2', title: 'Groceries' });
    M.setDay({ kind: 'task', id: 'p2' }, addDays(today, 1));
    expect(M.itemsForDay(S(), addDays(today, 1), today).some((i) => i.id === 'p2')).toBe(true);
    expect(M.timelineFor(S(), addDays(today, 1), today).unscheduled.some((i) => i.id === 'p2')).toBe(true);
    M.unschedule({ kind: 'task', id: 'p2' });
    expect(S().tasks.find((x) => x.id === 'p2')!.plan).toBeUndefined();
  });

  it('completion is shared: ticking in one view ticks everywhere', () => {
    add({ id: 'p3', title: 'Call bank', due: today });
    const row = M.itemsForDay(S(), today, today).find((i) => i.id === 'p3')!;
    store.act(A.toggleKey, row.key, true);
    expect(M.itemsForDay(S(), today, today).find((i) => i.id === 'p3')!.done).toBe(true);
    expect([...M.inboxFor(S(), today).values()].flat().some((i) => i.id === 'p3')).toBe(false);
  });

  it('sections: moving files a task; homework defaults to School', () => {
    add({ id: 'p4', title: 'Lab report', kind: 'homework' });
    expect(M.taskSection(S(), S().tasks.find((x) => x.id === 'p4')!).id).toBe('school');
    M.moveToSection({ kind: 'task', id: 'p4' }, 'errands');
    expect(M.inboxFor(S(), today).get('errands')!.some((i) => i.id === 'p4')).toBe(true);
  });

  it('calendar marks: dots by colour and "!" for high-priority deadlines', () => {
    add({ id: 'p5', title: 'Tax form', priority: 'high', due: addDays(today, 2), sectionId: 'home' });
    const m = M.dayMarks(S(), addDays(today, 2), today);
    expect(m.urgent).toBe(true);
    expect(m.colors).toContain(M.sectionById(S(), 'home').color);
  });

  it('overdue lists late tasks and rescheduling clears them', () => {
    add({ id: 'p6', title: 'Return library book', due: addDays(today, -2) });
    const o = M.overdueItems(S(), today).find((i) => i.id === 'p6')!;
    expect(o).toBeTruthy();
    M.rescheduleOverdue(o, addDays(today, 1));
    expect(M.overdueItems(S(), today).some((i) => i.id === 'p6')).toBe(false);
  });

  it('quick add understands dates, priority, estimate and section', () => {
    const q = parseQuick('call vet fri 3pm !! ~20m #errands', '2026-12-15', 'inbox');
    expect(q).toMatchObject({ title: 'Call vet', due: '2026-12-18', dueTime: '15:00', priority: 'high', estMin: 20, sectionId: 'errands' });
  });

  it('old saves: legacy task ids become UUIDs everywhere; demo tasks are flagged', () => {
    const base = D.initialState(Date.parse('2026-12-01T12:00:00Z'), true) as any;
    const t0 = base.tasks[0];
    base.tasks = base.tasks.map((t: any) => ({ ...t, id: `tk_old${t.title.length}`, sample: undefined }));
    base.completions = { [`task:tk_old${t0.title.length}@once`]: { at: 1 } };
    const m = D.migrate(base);
    const fixed = m.tasks.find((t) => t.title === t0.title)!;
    expect(fixed.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(m.completions[`task:${fixed.id}@once`]).toBeTruthy();
    expect(m.tasks.filter((t) => t.sample).length).toBeGreaterThanOrEqual(2);
  });

  it('snapping', () => {
    expect(M.snap(607, 15)).toBe(600);
    expect(M.snap(623, 15)).toBe(630);
    expect(M.snap(640, 30)).toBe(630);
  });
});
