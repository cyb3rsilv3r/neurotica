// Phase 1 end-to-end: the planner on device A → real migrations & RPCs in
// Postgres (RLS on) → device B, and back again.
import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { randomUUID as id } from 'node:crypto';
import { asUser, freshDb } from './pg';
import { LocalStore, MemoryDB, type Row } from '../src/foundation/sync/store';
import { SyncEngine, SYNCED, type Remote } from '../src/foundation/sync/engine';

const prefStore = new LocalStore(new MemoryDB());
vi.mock('../src/foundation', () => ({ local: prefStore, useLocal: () => prefStore }));
// Start Postgres before faking `window` (PGlite treats a window as a browser).
const db: PGlite = await freshDb();
(globalThis as any).window ??= globalThis;
(globalThis as any).localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };

const store = await import('../src/store/store');
const A = await import('../src/core/actions');
const { startBridge, taskToRow, rowToTask } = await import('../src/foundation/bridge');
const { dateKey } = await import('../src/core/time');

const U = id();
const ser = (r: Record<string, unknown>) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v instanceof Date ? v.toISOString() : v])) as Row;
const CONFLICT: Record<string, string> = { planner_sections: 'user_id,key' };

function pgRemote(): Remote {
  return {
    async upsert(table, row) {
      const cols = Object.keys(row); const conflict = CONFLICT[table] ?? 'id'; const keys = conflict.split(',');
      await asUser(db, U, `insert into public.${table} (${cols.join(',')}) select ${cols.join(',')} from jsonb_populate_record(null::public.${table}, $1)
        on conflict (${conflict}) do update set ${cols.filter((c) => !keys.includes(c)).map((c) => `${c} = excluded.${c}`).join(',')}`, [JSON.stringify(row)]);
    },
    async rpc(fn, a) {
      const sql = fn === 'complete_occurrence'
        ? `select public.complete_occurrence($1, $2, $3, $4::public.source_type, $5, $6::date, $7::public.completion_status, $8::jsonb, $9, $10::jsonb, $11::timestamptz) as r`
        : `select public.void_completion($1, $2) as r`;
      const params = fn === 'complete_occurrence'
        ? [a.p_op_id, a.p_completion_id, a.p_occurrence_key, a.p_source_type, a.p_source_id, a.p_occurs_on, a.p_status, JSON.stringify(a.p_steps), a.p_low_energy, JSON.stringify(a.p_meta), a.p_completed_at]
        : [a.p_op_id, a.p_completion_id];
      return (await asUser(db, U, sql, params)).rows[0].r;
    },
    async pull(table, since, limit) {
      const col = SYNCED.find((x) => x.table === table)!.cursor;
      const r = await asUser(db, U, `select * from public.${table} ${since ? `where ${col} > $1::timestamptz` : ''} order by ${col} limit ${limit}`, since ? [since] : []);
      return r.rows.map(ser).map((x: any) => ({ ...x, id: x.id ?? x.user_id }));
    },
  };
}

const S = () => store.getState();
const today = dateKey(store.now());
const settle = () => new Promise((r) => setTimeout(r, 500));

beforeAll(async () => {
  await db.exec(`insert into auth.users (id) values ('${U}')`);
}, 60_000);

describe('planner sync (Phase 1)', () => {
  const deviceA = new LocalStore(new MemoryDB());
  const engineA = new SyncEngine(deviceA, pgRemote(), () => U);
  const deviceB = new LocalStore(new MemoryDB());
  const engineB = new SyncEngine(deviceB, pgRemote(), () => U);
  let bridge: ReturnType<typeof startBridge>;
  const taskId = id();

  it('task rows survive the round trip unchanged', () => {
    const t = { id: taskId, title: 'Essay', kind: 'homework' as const, priority: 'high' as const, due: '2026-12-20', dueTime: '17:00', estMin: 90, subtasks: [{ id: 's1', title: 'Outline', done: false }], createdAt: Date.parse('2026-12-01T10:00:00Z'), sectionId: 'school', color: '#aa3366', plan: { date: '2026-12-18', start: '14:00', dur: 90 }, courseId: 'c1' };
    expect(rowToTask({ ...taskToRow(t), due_time: '17:00:00', plan_start: '14:00:00' } as Row)).toEqual(t);
  });

  it('demo tasks stay on the device; real ones upload with their plan and section', async () => {
    bridge = startBridge(deviceA, () => true);
    store.act(A.upsert, 'tasks', { id: taskId, title: 'Write essay', kind: 'todo', priority: 'high', due: '2026-12-20', subtasks: [], createdAt: Date.now(), sectionId: 'errands', plan: { date: today, start: '14:00', dur: 60 } });
    bridge.pushNow();
    await engineA.sync();
    const rows = (await asUser(db, U, `select title, section_id, plan_date::text, plan_start::text, plan_minutes, due_date::text from public.tasks`)).rows as any[];
    expect(rows).toEqual([{ title: 'Write essay', section_id: 'errands', plan_date: today, plan_start: '14:00:00', plan_minutes: 60, due_date: '2026-12-20' }]);
    const secs = (await asUser(db, U, `select count(*)::int c from public.planner_sections`)).rows[0] as any;
    expect(secs.c).toBe(S().plannerSections.length);
  });

  it('ticking it off goes through the server (coins awarded) and reaches device B', async () => {
    store.act(A.toggleKey, `task:${taskId}@once`, true);
    bridge.pushNow();
    await engineA.sync();
    const c = (await asUser(db, U, `select status, voided_at from public.completions where source_id = $1`, [taskId])).rows as any[];
    expect(c).toEqual([{ status: 'full', voided_at: null }]);
    expect(((await asUser(db, U, `select coins from public.player_stats`)).rows[0] as any).coins).toBeGreaterThan(0);
    await engineB.sync();
    expect(deviceB.get('tasks', taskId)?.title).toBe('Write essay');
    expect(deviceB.all('completions').some((x) => x.source_id === taskId && !x.voided_at)).toBe(true);
  });

  it('an edit made on device B comes back into the planner on device A', async () => {
    deviceB.upsert('tasks', { ...deviceB.get('tasks', taskId)!, title: 'Write essay (final)', plan_start: '16:00' });
    await engineB.sync();
    await engineA.sync();
    bridge.pullNow();
    const t = S().tasks.find((x) => x.id === taskId)!;
    expect(t.title).toBe('Write essay (final)');
    expect(t.plan?.start).toBe('16:00');
    expect(S().tasks.filter((x) => x.id === taskId)).toHaveLength(1); // no duplicate
  });

  it('undo on A voids the server completion; delete on A removes it on B', async () => {
    store.act(A.toggleKey, `task:${taskId}@once`, false);
    bridge.pushNow(); await engineA.sync();
    expect(((await asUser(db, U, `select count(*)::int c from public.completions where source_id = $1 and voided_at is null`, [taskId])).rows[0] as any).c).toBe(0);
    store.act(A.remove, 'tasks', taskId);
    bridge.pushNow(); await engineA.sync(); await engineB.sync();
    expect(deviceB.all('tasks', true).find((x) => x.id === taskId)?.deleted_at).toBeTruthy();
    expect(deviceB.get('tasks', taskId)).toBeUndefined();
    await settle();
  });

  it('a task created and then deleted on device B appears, then disappears, on A', async () => {
    const other = id();
    deviceB.upsert('tasks', { id: other, title: 'From my laptop', priority: 'medium', kind: 'todo', subtasks: [], created_at: new Date().toISOString(), plan_date: today });
    await engineB.sync(); await engineA.sync(); bridge.pullNow();
    expect(S().tasks.find((x) => x.id === other)?.plan?.date).toBe(today);
    deviceB.remove('tasks', other);
    await engineB.sync(); await engineA.sync(); bridge.pullNow();
    expect(S().tasks.some((x) => x.id === other)).toBe(false);
    bridge.stop();
  });
});

describe('routines & habits sync (Phase 1)', () => {
  const A1 = new LocalStore(new MemoryDB());
  const E1 = new SyncEngine(A1, pgRemote(), () => U);
  const B1 = new LocalStore(new MemoryDB());
  const E2 = new SyncEngine(B1, pgRemote(), () => U);
  let br: ReturnType<typeof startBridge>;
  const rid = id(), s1 = id(), s2 = id(), hid = id();

  it('schedule/routine/steps round-trip through the relational rows', async () => {
    const { routineToRows, rowsToRoutine } = await import('../src/foundation/bridge');
    const rt = { id: rid, name: 'Morning', icon: '🌤️', color: '#f2b880', category: 'morning' as const, active: true, schedule: { start: '2026-12-01', time: '08:15', rec: { kind: 'weekly' as const, days: [1, 3, 5] } }, steps: [{ id: s1, title: 'Water', minutes: 1 }, { id: s2, title: 'Meds', medId: 'm1' }], alarm: { enabled: true, retryMin: 10 } };
    const rows = routineToRows(rt);
    expect(rowsToRoutine(rows.routine, { ...rows.schedule, times: ['08:15:00'] }, rows.steps)).toEqual(rt);
  });

  it('a new routine and habit upload; completing them awards coins; B sees all of it', async () => {
    br = startBridge(A1, () => true);
    store.act(A.upsert, 'routines', { id: rid, name: 'Evening reset', icon: '🌙', color: '#9d8bd1', category: 'evening', active: true, schedule: { start: today, time: '21:00', rec: { kind: 'daily', every: 1 } }, steps: [{ id: s1, title: 'Tidy' }, { id: s2, title: 'Charge phone' }] });
    store.act(A.upsert, 'habits', { id: hid, name: 'Stretch', icon: '🧘', color: '#8ab17d', schedule: { start: today, rec: { kind: 'weekly', days: [1, 3, 5] } } });
    br.pushNow(); await E1.sync();
    const coins0 = Number(((await asUser(db, U, `select coalesce(sum(coins),0)::int c from public.reward_ledger`)).rows[0] as any).c);
    store.act(A.toggleKey, `routine:${rid}@${today}`, true);
    store.act(A.toggleKey, `habit:${hid}@${today}`, true);
    br.pushNow(); await E1.sync();
    const coins1 = Number(((await asUser(db, U, `select coalesce(sum(coins),0)::int c from public.reward_ledger`)).rows[0] as any).c);
    expect(coins1).toBeGreaterThan(coins0);
    const steps = (await asUser(db, U, `select title from public.routine_steps where routine_id = $1 and deleted_at is null order by position`, [rid])).rows as any[];
    expect(steps.map((x) => x.title)).toEqual(['Tidy', 'Charge phone']);
    await E2.sync();
    expect(B1.get('routines', rid)?.name).toBe('Evening reset');
    expect(B1.get('habits', hid)?.name).toBe('Stretch');
  });

  it('B renames the routine and drops a step; A gets the change without duplicates', async () => {
    B1.upsert('routines', { ...B1.get('routines', rid)!, name: 'Evening wind-down' });
    B1.remove('routine_steps', s2);
    await E2.sync(); await E1.sync(); br.pullNow();
    const rt = S().routines.filter((x) => x.id === rid);
    expect(rt).toHaveLength(1);
    expect(rt[0].name).toBe('Evening wind-down');
    expect(rt[0].steps.map((x) => x.title)).toEqual(['Tidy']);
    expect(S().completions[`routine:${rid}@${today}`]).toBeTruthy();
  });

  it('undoing the habit check-in voids it on the server', async () => {
    store.act(A.toggleKey, `habit:${hid}@${today}`, false);
    br.pushNow(); await E1.sync();
    expect(((await asUser(db, U, `select count(*)::int c from public.completions where source_id = $1 and voided_at is null`, [hid])).rows[0] as any).c).toBe(0);
    br.stop();
  });
});
