// Shared test harness: real migrations on in-process Postgres (PGlite)
// with small stand-ins for Supabase's auth & storage schemas.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';

export const STUBS = `
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth; create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to authenticated, service_role; grant execute on function auth.uid() to authenticated, service_role;
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as $$ select string_to_array(name, '/') $$;
grant usage on schema storage to authenticated; grant select, insert, update, delete on storage.objects to authenticated;
`;
export const GRANTS = `
-- Mirrors a fresh Supabase project: no table CRUD for anon/authenticated
-- unless a migration grants it (0012_grants). Only schema usage here.
grant usage on schema public to authenticated, service_role;
`;


export async function freshDb() {
  const db = new PGlite();
  await db.exec(STUBS);
  const dir = 'supabase/migrations';
  for (const f of readdirSync(dir).sort()) {
    if (f.includes('cron')) continue; // needs pg_cron/pg_net (Supabase only)
    try { await db.exec(readFileSync(`${dir}/${f}`, 'utf8')); } catch (e) { throw new Error(`${f}: ${(e as Error).message}`); }
  }
  await db.exec(GRANTS);
  return db;
}

/** Run SQL as a signed-in user (RLS applies) or as the server (user = null). */
export async function asUser(db: PGlite, user: string | null, sql: string, params: unknown[] = []) {
  await db.exec(user ? `set role authenticated; select set_config('request.jwt.claim.sub', '${user}', false);` : `reset role; select set_config('request.jwt.claim.sub', '', false);`);
  try { return await db.query<any>(sql, params); } finally { await db.exec(`reset role;`); }
}
