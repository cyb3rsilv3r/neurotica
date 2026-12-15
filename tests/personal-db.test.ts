import { describe, it, expect, beforeAll } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { randomUUID as id } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { asUser, freshDb } from './pg';
import { definitionsSql } from '../scripts/defs-sql';
import { MODULES } from '../supabase/functions/_shared/modules.ts';
import { moduleEnabled, prefsFromRow, modulePrefFromRow } from '../supabase/functions/_shared/personalize.ts';

let db: PGlite;
const A = id(), B = id();
const as = (u: string | null, sql: string, p: unknown[] = []) => asUser(db, u, sql, p);
const one = async (u: string | null, sql: string, p: unknown[] = []) => (await as(u, sql, p)).rows[0];

beforeAll(async () => {
  db = await freshDb();
  await db.exec(`insert into auth.users (id) values ('${A}'), ('${B}')`);
}, 60_000);

describe('personalisation schema', () => {
  it('seed file is exactly what modules.ts generates', () => {
    expect(readFileSync('supabase/migrations/20261127000660_definitions_seed.sql', 'utf8')).toBe(definitionsSql());
  });
  it('seeds all modules, features and fields', async () => {
    expect((await one(A, `select count(*)::int c from public.module_definitions`)).c).toBe(24);
    const nf = MODULES.reduce((n, m) => n + m.features.length, 0);
    expect((await one(A, `select count(*)::int c from public.feature_definitions`)).c).toBe(nf);
  });
  it('new users get default preferences (level 2, minimal setup, not onboarded)', async () => {
    const r = await one(A, `select * from public.user_preferences`);
    expect(r.default_detail_level).toBe(2);
    expect(r.onboarding_completed).toBe(false);
  });
  it('SQL module_enabled() agrees with the TypeScript resolver in every case', async () => {
    const cases: [boolean, boolean | null][] = [[false, null], [true, null], [true, true], [true, false], [false, false], [false, true]];
    for (const [onboarded, enabled] of cases) {
      await as(A, `update public.user_preferences set onboarding_completed = $1`, [onboarded]);
      await as(A, `delete from public.module_preferences`);
      for (const m of MODULES) if (enabled !== null) await as(A, `insert into public.module_preferences (user_id, module_id, enabled) values ($1, $2, $3)`, [A, m.id, enabled]);
      const up = await one(A, `select * from public.user_preferences`);
      const mps = (await as(A, `select * from public.module_preferences`)).rows;
      for (const m of MODULES) {
        const sql = (await db.query<any>(`select public.module_enabled($1, $2) as e`, [A, m.id])).rows[0].e;
        const mp = mps.find((x: any) => x.module_id === m.id);
        expect(sql, `${m.id} onboarded=${onboarded} enabled=${enabled}`).toBe(moduleEnabled(m, prefsFromRow(up), mp ? modulePrefFromRow(mp) : undefined));
      }
    }
  });
  it('field/feature preferences must point at real definitions', async () => {
    await as(A, `insert into public.field_preferences (user_id, module_id, kind, field_identifier, visibility_override, favorite) values ($1, 'skincare', 'field', 'product.price', true, true)`, [A]);
    await as(A, `insert into public.field_preferences (user_id, module_id, kind, field_identifier, visibility_override) values ($1, 'skincare', 'feature', 'cost', true)`, [A]);
    await expect(as(A, `insert into public.field_preferences (user_id, module_id, kind, field_identifier) values ($1, 'skincare', 'field', 'product.nope')`, [A])).rejects.toThrow(/unknown field/);
    await expect(as(A, `insert into public.field_preferences (user_id, module_id, kind, field_identifier) values ($1, 'skincare', 'field', 'custom:${id()}')`, [A])).rejects.toThrow(/unknown custom field/);
    const cf = id();
    await as(A, `insert into public.custom_field_definitions (id, user_id, module_id, entity, name, data_type) values ($1, $2, 'skincare', 'product', 'Texture', 'text')`, [cf, A]);
    await as(A, `insert into public.field_preferences (user_id, module_id, kind, field_identifier, visibility_override) values ($1, 'skincare', 'field', $2, true)`, [A, `custom:${cf}`]);
  });
  it('preferences are private', async () => {
    expect((await one(B, `select count(*)::int c from public.field_preferences`)).c).toBe(0);
    expect((await one(B, `select count(*)::int c from public.user_preferences`)).c).toBe(1); // only B's own
    await expect(as(B, `update public.user_preferences set default_detail_level = 5 where user_id = $1 returning 1`, [A]).then((r) => { if (!r.rows.length) throw new Error('blocked'); })).rejects.toThrow('blocked');
  });
  it('reset to defaults clears overrides and keeps records', async () => {
    const t = id();
    await as(A, `insert into public.tasks (id, user_id, title) values ($1, $2, 'Keep me')`, [t, A]);
    await as(A, `update public.user_preferences set default_detail_level = 5, gamification_level = 'full'`);
    await as(A, `update public.module_preferences set detail_level_override = 4 where module_id = 'skincare'`);
    await as(A, `select public.reset_preferences('all')`);
    expect((await one(A, `select default_detail_level d from public.user_preferences`)).d).toBe(2);
    expect((await one(A, `select count(*)::int c from public.field_preferences`)).c).toBe(0);
    expect((await one(A, `select detail_level_override o from public.module_preferences where module_id = 'skincare'`)).o).toBeNull();
    expect((await one(A, `select title from public.tasks where id = $1`, [t])).title).toBe('Keep me');
  });
  it('switching a module off keeps its data and stops missed-marking', async () => {
    const t = id();
    await as(A, `insert into public.tasks (id, user_id, title) values ($1, $2, 'Old task')`, [t, A]);
    await as(A, `insert into public.module_preferences (user_id, module_id, enabled) values ($1, 'tasks', false) on conflict (user_id, module_id) do update set enabled = false`, [A]);
    await db.exec(`insert into public.occurrences (user_id, occurrence_key, source_type, source_id, module_id, occurs_on, deadline_at) values ('${A}', 'task:${t}@2026-11-20', 'task', '${t}', 'tasks', '2026-11-20', '2026-11-20 23:00+00')`);
    expect((await db.query<any>(`select public.mark_missed(now()) as n`)).rows[0].n).toBe(0);
    expect((await one(A, `select count(*)::int c from public.tasks where id = $1`, [t])).c).toBe(1);
    await as(A, `update public.module_preferences set enabled = true where module_id = 'tasks'`);
    expect((await db.query<any>(`select public.mark_missed(now()) as n`)).rows[0].n).toBe(1);
  });
  it('privileges follow RLS: anon gets nothing, nobody can truncate', async () => {
    const r = (await db.query<any>(`select count(*)::int c from information_schema.role_table_grants where table_schema = 'public' and grantee = 'anon'`)).rows[0];
    expect(r.c).toBe(0);
    const t = (await db.query<any>(`select count(*)::int c from information_schema.role_table_grants where table_schema = 'public' and grantee = 'authenticated' and privilege_type = 'TRUNCATE'`)).rows[0];
    expect(t.c).toBe(0);
    await expect(as(A, `insert into public.reward_ledger (user_id, idem_key, ref, reason, coins) values ($1, 'x', 'x', 'cheat', 999)`, [A])).rejects.toThrow(/permission denied/);
    await expect(as(A, `update public.reminders set title = 'x'`)).rejects.toThrow(/permission denied/);
  });
});
