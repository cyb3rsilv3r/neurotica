// End-to-end: offline queue on a device → real migrations/RPCs in Postgres → pull to a second device.
import { describe, it, expect, beforeAll } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { randomUUID as id } from 'node:crypto';
import { asUser, freshDb } from './pg';
import { LocalStore, MemoryDB, type Row } from '../src/foundation/sync/store';
import { SyncEngine, SYNCED, TransientError, type Remote } from '../src/foundation/sync/engine';
import { completeOccurrence, createRoutine, playerStats, undoCompletion } from '../src/foundation/services';

let db: PGlite;
const U = id();
let online = false;

const ser = (r: Record<string, unknown>) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v instanceof Date ? v.toISOString() : v])) as Row;

/** A Remote backed by PGlite, acting as user U (RLS on), with an on/off network switch. */
function pgRemote(): Remote {
  const net = () => { if (!online) throw new TransientError('offline'); };
  return {
    async upsert(table, row) {
      net();
      const cols = Object.keys(row);
      const conflict = table === 'profiles' ? 'user_id' : 'id';
      await asUser(db, U, `insert into public.${table} (${cols.join(',')}) select ${cols.join(',')} from jsonb_populate_record(null::public.${table}, $1)
        on conflict (${conflict}) do update set ${cols.filter((c) => c !== conflict).map((c) => `${c} = excluded.${c}`).join(',') || `${conflict} = excluded.${conflict}`}`, [JSON.stringify(row)]);
    },
    async rpc(fn, a) {
      net();
      const sql = fn === 'complete_occurrence'
        ? `select public.complete_occurrence($1, $2, $3, $4::public.source_type, $5, $6::date, $7::public.completion_status, $8::jsonb, $9, $10::jsonb, $11::timestamptz) as r`
        : `select public.void_completion($1, $2) as r`;
      const params = fn === 'complete_occurrence'
        ? [a.p_op_id, a.p_completion_id, a.p_occurrence_key, a.p_source_type, a.p_source_id, a.p_occurs_on, a.p_status, JSON.stringify(a.p_steps), a.p_low_energy, JSON.stringify(a.p_meta), a.p_completed_at]
        : [a.p_op_id, a.p_completion_id];
      return (await asUser(db, U, sql, params)).rows[0].r;
    },
    async pull(table, since, limit) {
      net();
      const col = SYNCED.find((x) => x.table === table)!.cursor;
      const r = await asUser(db, U, `select * from public.${table} ${since ? `where ${col} > $1::timestamptz` : ''} order by ${col} limit ${limit}`, since ? [since] : []);
      return r.rows.map(ser).map((x: any) => ({ ...x, id: x.id ?? x.user_id }));
    },
  };
}

beforeAll(async () => {
  db = await freshDb();
  await db.exec(`insert into auth.users (id) values ('${U}')`);
}, 60_000);

describe('offline-first sync', () => {
  const phone = new LocalStore(new MemoryDB());
  const engine = new SyncEngine(phone, pgRemote(), () => U);
  let routineId = '', stepId = '';

  it('works fully offline: creates a routine and logs it, twice, from two screens', async () => {
    online = false;
    const r = createRoutine(phone, { name: 'Morning', schedule: { repeat: 'daily', start_date: '2026-11-01', times: ['08:00'] }, steps: [{ title: 'Water' }] });
    routineId = r.id; stepId = phone.all('routine_steps')[0].id;
    const a = completeOccurrence(phone, { sourceType: 'routine', sourceId: routineId, date: '2026-11-27', time: '08:00', status: 'full', steps: [{ step_id: stepId }] });
    const b = completeOccurrence(phone, { sourceType: 'routine', sourceId: routineId, date: '2026-11-27', time: '08:00', status: 'full', steps: [{ step_id: stepId }] });
    expect(b).toBe(a); // second screen: no new op
    expect(phone.all('completions').filter((c) => !c.voided_at)).toHaveLength(1);
    await engine.sync();
    expect(engine.state.status).toBe('offline');
    expect(phone.pendingCount()).toBe(4); // schedule, routine, step, completion
    expect(playerStats(phone).pending).toBe(1);
  });

  it('back online: pushes in order, server awards once, rewards flow back', async () => {
    online = true;
    await engine.sync();
    expect(engine.state.status).toBe('idle');
    expect(phone.pendingCount()).toBe(0);
    expect(playerStats(phone).xp).toBe(5 + 20);
    const server = await asUser(db, U, `select count(*)::int c from public.completions where voided_at is null`);
    expect(server.rows[0].c).toBe(1);
  });

  it('replaying an already-applied op (crash before ack) changes nothing', async () => {
    const remote = pgRemote();
    const k = `routine:${routineId}@2026-11-28#08:00`;
    const op = id(), cid = id();
    const args = { p_op_id: op, p_completion_id: cid, p_occurrence_key: k, p_source_type: 'routine', p_source_id: routineId, p_occurs_on: '2026-11-28', p_status: 'full', p_steps: [], p_low_energy: false, p_meta: {}, p_completed_at: new Date().toISOString() };
    await remote.rpc('complete_occurrence', args);
    const again: any = await remote.rpc('complete_occurrence', args);
    expect(again.replayed).toBe(true);
    await engine.sync();
    expect(playerStats(phone).xp).toBe(25 + 20);
  });

  it('a second device pulls everything; undo on one shows on the other', async () => {
    const laptop = new LocalStore(new MemoryDB());
    const e2 = new SyncEngine(laptop, pgRemote(), () => U);
    await e2.sync();
    expect(laptop.all('routines').map((r) => r.name)).toEqual(['Morning']);
    expect(playerStats(laptop).xp).toBe(45);
    const live = laptop.all('completions').find((c) => c.occurrence_key === `routine:${routineId}@2026-11-27#08:00` && !c.voided_at)!;
    undoCompletion(laptop, live.id);
    await e2.sync();
    await engine.sync();
    expect(playerStats(phone).xp).toBe(20); // the 11-27 routine (25) was undone
    expect(phone.all('completions').find((c) => c.id === live.id)!.voided_at).toBeTruthy();
  });

  it('a change the server rejects is parked, not blocking the queue', async () => {
    phone.upsert('routine_steps', { user_id: 'local', routine_id: id(), position: 1, title: 'orphan' }); // FK fails
    phone.upsert('tags', { user_id: 'local', name: 'school' });
    await engine.sync();
    expect(phone.failedOps()).toHaveLength(1);
    expect(phone.pendingCount()).toBe(0);
    const tags = await asUser(db, U, `select name from public.tags`);
    expect(tags.rows.map((r: any) => r.name)).toEqual(['school']);
  });
});
