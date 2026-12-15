// Runs the real migrations on an in-process Postgres (PGlite) with small
// stand-ins for Supabase's auth/storage schemas, then exercises the
// shared services: idempotency, rewards, growth, inventory, RLS.
import { describe, it, expect, beforeAll } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { randomUUID as id } from 'node:crypto';
import { asUser, freshDb } from './pg';

let db: PGlite;
const A = id(), B = id();
const as = (user: string | null, sql: string, params: unknown[] = []) => asUser(db, user, sql, params);
const one = async (user: string | null, sql: string, params: unknown[] = []) => (await as(user, sql, params)).rows[0];

// fixture ids
const sched = id(), routine = id(), stepEss = id(), stepOpt = id(), item = id(), habit = id(), plant = id(), task = id();
const today = '2026-11-27';
const key = `routine:${routine}@${today}#08:00`;
const complete = (user: string, op: string, cid: string, status: string, steps: string[], k = key, type = 'routine', src = routine, date = today, extra = '') =>
  one(user, `select public.complete_occurrence($1, $2, $3, $4::public.source_type, $5, $6::date, $7::public.completion_status, $8::jsonb ${extra}) as r`,
    [op, cid, k, type, src, date, status, JSON.stringify(steps.map((s) => ({ step_id: s })))]);
const xp = async (user: string) => Number((await one(user, `select coalesce(sum(xp),0) as x from public.reward_ledger`)).x);

beforeAll(async () => {
  db = await freshDb();
  await db.exec(`insert into auth.users (id, email) values ('${A}', 'a@x.test'), ('${B}', 'b@x.test');`);
  // Fixtures for user A, created through RLS as A.
  await as(A, `insert into public.schedules (id, user_id, repeat, weekdays, times, start_date) values ('${sched}', '${A}', 'weekly', '{0,1,2,3,4,5,6}', '{08:00}', '2026-11-01')`);
  await as(A, `insert into public.inventory_items (id, user_id, kind, name, quantity) values ('${item}', '${A}', 'skincare', 'Serum', 30)`);
  await as(A, `insert into public.routines (id, user_id, name, schedule_id) values ('${routine}', '${A}', 'AM skincare', '${sched}')`);
  await as(A, `insert into public.routine_steps (id, user_id, routine_id, position, title, essential) values ('${stepEss}', '${A}', '${routine}', 1, 'Cleanse', true)`);
  await as(A, `insert into public.routine_steps (id, user_id, routine_id, position, title, type, essential, linked_item_id) values ('${stepOpt}', '${A}', '${routine}', 2, 'Serum', 'product', false, '${item}')`);
  await as(A, `insert into public.habits (id, user_id, name, linked_routine_id) values ('${habit}', '${A}', 'Skincare habit', '${routine}')`);
  await as(A, `insert into public.habit_plants (id, user_id, habit_id, variety_id) values ('${plant}', '${A}', '${habit}', 'strawberry')`);
  await as(A, `insert into public.tasks (id, user_id, title) values ('${task}', '${A}', 'Email professor')`);
}, 60_000);

describe('bootstrap', () => {
  it('new users get a profile, every functional furniture piece and 7 rooms', async () => {
    expect((await one(A, `select count(*)::int c from public.profiles`)).c).toBe(1);
    expect((await one(A, `select count(*)::int c from public.room_configs`)).c).toBe(7);
    expect((await one(A, `select count(*)::int c from public.owned_items`)).c).toBeGreaterThanOrEqual(14);
  });
});

describe('complete_occurrence', () => {
  const op1 = id(), c1 = id();
  it('records once, awards once, grows once, uses stock once', async () => {
    const r = await complete(A, op1, c1, 'full', [stepEss, stepOpt]);
    expect(r.r.rewards_added).toBe(3); // 2 steps + routine
    expect(await xp(A)).toBe(5 + 5 + 20);
    expect((await one(A, `select count(*)::int c from public.growth_events where voided_at is null`)).c).toBe(1);
    expect(Number((await one(A, `select quantity q from public.inventory_items where id = '${item}'`)).q)).toBe(29);
  });
  it('replaying the same op returns the stored result', async () => {
    const r = await complete(A, op1, c1, 'full', [stepEss, stepOpt]);
    expect(r.r.replayed).toBe(true);
    expect(await xp(A)).toBe(30);
  });
  it('the same activity from another screen (new op + new id) does not double anything', async () => {
    await complete(A, id(), id(), 'full', [stepEss, stepOpt]);
    expect(await xp(A)).toBe(30);
    expect((await one(A, `select count(*)::int c from public.completions where occurrence_key = $1 and voided_at is null`, [key])).c).toBe(1);
    expect((await one(A, `select count(*)::int c from public.growth_events where voided_at is null`)).c).toBe(1);
    expect(Number((await one(A, `select quantity q from public.inventory_items where id = '${item}'`)).q)).toBe(29);
  });
  it('completing the linked habit directly the same day adds no second growth point', async () => {
    await complete(A, id(), id(), 'full', [], `habit:${habit}@${today}`, 'habit', habit);
    expect((await one(A, `select count(*)::int c from public.growth_events where voided_at is null`)).c).toBe(1);
  });
  it('undo reverses rewards, growth and stock but keeps history', async () => {
    const live = await one(A, `select id from public.completions where occurrence_key = $1 and voided_at is null`, [key]);
    const before = await xp(A);
    await one(A, `select public.void_completion($1, $2)`, [id(), live.id]);
    expect(await xp(A)).toBe(before - 30);
    expect(Number((await one(A, `select quantity q from public.inventory_items where id = '${item}'`)).q)).toBe(30);
    expect((await one(A, `select count(*)::int c from public.completions where occurrence_key = $1`, [key])).c).toBeGreaterThanOrEqual(2);
  });
  it('low-energy completion needs every essential step and counts as success', async () => {
    const k2 = `routine:${routine}@2026-11-26#08:00`;
    await expect(complete(A, id(), id(), 'essential', [], k2, 'routine', routine, '2026-11-26')).rejects.toThrow(/essential/);
    const before = await xp(A);
    await complete(A, id(), id(), 'essential', [stepEss], k2, 'routine', routine, '2026-11-26');
    expect(await xp(A)).toBe(before + 5 + 20);
  });
  it('rejects keys that don’t match the source', async () => {
    await expect(complete(A, id(), id(), 'full', [], `task:${task}@${today}`)).rejects.toThrow(/does not match/);
  });
});

describe('security', () => {
  it('row level security hides other users’ data', async () => {
    expect((await one(B, `select count(*)::int c from public.completions`)).c).toBe(0);
    expect((await one(B, `select count(*)::int c from public.routines`)).c).toBe(0);
  });
  it('cannot complete someone else’s routine', async () => {
    await expect(complete(B, id(), id(), 'full', [], key)).rejects.toThrow(/not found/);
  });
  it('clients cannot write rewards directly', async () => {
    await expect(as(A, `insert into public.reward_ledger (user_id, idem_key, ref, xp, coins, reason) values ('${A}', 'cheat', 'cheat', 999, 999, 'cheat')`)).rejects.toThrow();
  });
  it('cannot equip furniture you don’t own', async () => {
    await expect(as(A, `update public.room_configs set decor = '[{"item":"plush_bunny","x":0.5,"y":0.5}]' where room_id = 'bedroom'`)).rejects.toThrow(/not owned/);
  });
});

describe('habit garden & shop', () => {
  it('grows by completions (not streaks), harvests once, stays mature', async () => {
    await expect(one(A, `select public.harvest_plant($1, $2, $3)`, [id(), plant, id()])).rejects.toThrow(/not ready/);
    // 10 non-consecutive days (gaps don't destroy anything).
    for (let d = 1; d <= 20; d += 2) {
      const date = `2026-10-${String(d).padStart(2, '0')}`;
      await complete(A, id(), id(), 'full', [], `habit:${habit}@${date}`, 'habit', habit, date);
    }
    const st = await one(A, `select * from public.habit_plant_status where id = $1`, [plant]);
    expect(st.stage).toBe('ready');
    const h = await one(A, `select public.harvest_plant($1, $2, $3) as r`, [id(), plant, id()]);
    expect(h.r.quantity).toBe(5);
    const after = await one(A, `select * from public.habit_plant_status where id = $1`, [plant]);
    expect(after.stage).toBe('mature');
    expect((await one(A, `select sum(delta)::int s from public.fruit_ledger`)).s).toBe(5);
  });
  it('buying needs enough coins and never charges twice', async () => {
    await expect(one(A, `select public.buy_item($1, 'wall_gothic_damask')`, [id()])).rejects.toThrow(/not enough coins/);
    await db.exec(`insert into public.reward_ledger (user_id, idem_key, ref, xp, coins, reason) values ('${A}', 'test-gift', 'gift', 0, 100, 'test')`);
    const op = id();
    const r = await one(A, `select public.buy_item($1, 'plush_bunny') as r`, [op]);
    expect((await one(A, `select public.buy_item($1, 'plush_bunny') as r`, [op])).r.replayed).toBe(true);
    expect(r.r.coins_spent).toBe(40);
    const again = await one(A, `select public.buy_item($1, 'plush_bunny') as r`, [id()]);
    expect(again.r.already_owned).toBe(true);
    await as(A, `update public.room_configs set decor = '[{"item":"plush_bunny","x":0.5,"y":0.5}]' where room_id = 'bedroom'`);
  });
});

describe('server jobs', () => {
  it('mark_missed records misses without touching XP', async () => {
    const before = await xp(A);
    await db.exec(`insert into public.occurrences (user_id, occurrence_key, source_type, source_id, occurs_on, deadline_at) values ('${A}', 'task:${task}@2026-11-20', 'task', '${task}', '2026-11-20', '2026-11-20 23:00+00')`);
    expect((await db.query<any>(`select public.mark_missed(now()) as n`)).rows[0].n).toBe(1);
    expect((await db.query<any>(`select public.mark_missed(now()) as n`)).rows[0].n).toBe(0);
    expect(await xp(A)).toBe(before);
  });
});
