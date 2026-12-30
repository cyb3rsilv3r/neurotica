// ─────────────────────────────────────────────────────────────
// Everything-else ⇄ Supabase (life_records).
// Mirrors the app's other areas (events, bills, savings, pets, meds,
// products, closet metadata, journal, water, …) as one record per
// item, keyed by the app's own id. Same rules as the planner bridge:
// last write wins, unsent local edits win until they upload, demo
// items (sample: true) never upload. Image bytes never leave the
// device here; records only carry photo ids.
// ─────────────────────────────────────────────────────────────
import { act, getState, subscribeApp } from '../store/store';
import type { AppState } from '../core/types';
import type { LocalStore, Row } from './sync/store';

const T = 'life_records';
const MAX = 60_000; // stay under the server's 64 KB per-record cap

/** Areas stored as arrays of items with an `id`. */
export const LISTS = ['courses', 'events', 'pets', 'petCare', 'petVisits', 'dayColors', 'transactions', 'savingsGoals', 'savingsTx',
  'bills', 'subscriptions', 'budgets', 'shopping', 'wishlist', 'meds', 'food', 'workouts', 'products', 'photos',
  'plants', 'books', 'movies', 'closet', 'closetSpots', 'outfits', 'ootdLog', 'goals', 'trophies', 'bingo', 'locations', 'journeys', 'checklists'] as const;
/** Areas stored as records keyed by date (or week). */
export const MAPS = ['journal', 'morning', 'night', 'water', 'weeks', 'colorOfDay', 'periods', 'actual'] as const;
/** Single objects stored under collection 'single'. */
const SINGLES = ['finance', 'closetBase', 'garden', 'guided', 'assist'] as const;
/** Completions the planner bridge already syncs (uuid tasks, routines, habits). */
const PLANNER_KEY = /^(task|routine|habit):[0-9a-f-]{36}@/i;

type Entry = { col: string; key: string; data: unknown };
const rid = (col: string, key: string) => `${col}:${key}`;

/** Every syncable item in the app, flattened. Exported for tests. */
export function entriesOf(s: AppState): Entry[] {
  const out: Entry[] = [];
  const st = s as unknown as Record<string, unknown>;
  for (const col of LISTS) for (const it of (st[col] as { id: string; sample?: boolean }[] | undefined) ?? []) if (it?.id && !it.sample) out.push({ col, key: String(it.id), data: it });
  for (const col of MAPS) for (const [k, v] of Object.entries((st[col] as Record<string, unknown> | undefined) ?? {})) out.push({ col, key: k, data: v });
  for (const k of SINGLES) if (st[k] !== undefined) out.push({ col: 'single', key: k, data: st[k] });
  for (const [k, v] of Object.entries(s.completions)) if (!PLANNER_KEY.test(k)) out.push({ col: 'done', key: k, data: v });
  return out.filter((e) => e.key.length <= 120);
}

/** Write one pulled record into the app state (immer draft). */
export function applyEntry(st: AppState, col: string, key: string, data: unknown, deleted: boolean) {
  const s = st as unknown as Record<string, unknown>;
  if ((LISTS as readonly string[]).includes(col)) {
    const arr = ((s[col] as { id: string }[] | undefined) ?? (s[col] = [])) as { id: string }[];
    const i = arr.findIndex((x) => x.id === key);
    if (deleted) { if (i >= 0) arr.splice(i, 1); } else if (i >= 0) arr[i] = data as { id: string }; else arr.push(data as { id: string });
  } else if ((MAPS as readonly string[]).includes(col)) {
    const m = ((s[col] as Record<string, unknown> | undefined) ?? (s[col] = {})) as Record<string, unknown>;
    if (deleted) delete m[key]; else m[key] = data;
  } else if (col === 'done') {
    if (deleted) delete st.completions[key]; else st.completions[key] = data as AppState['completions'][string];
  } else if (col === 'single' && (SINGLES as readonly string[]).includes(key)) {
    if (deleted) { if (key !== 'finance') delete s[key]; } else s[key] = data;
  }
}

export function startLifeBridge(local: LocalStore, signedIn: () => boolean) {
  const sent = new Map<string, string>(); // record id → JSON last sent/seen
  let applying = false; let timer: ReturnType<typeof setTimeout> | undefined;
  // Seed from the mirror so a reload doesn't re-upload everything.
  for (const r of local.all(T, true)) if (!r.deleted_at) sent.set(String(r.id), JSON.stringify(r.data));
  // Settings-like singles start as defaults on a new device. Don't upload those
  // defaults over the real ones; only upload once they've actually been changed.
  const startSingles = new Map(entriesOf(getState()).filter((e) => e.col === 'single').map((e) => [rid(e.col, e.key), JSON.stringify(e.data)]));

  function push() {
    timer = undefined;
    if (getState().settings.demoData) return; // example data never uploads
    const now = new Map<string, Entry>();
    for (const e of entriesOf(getState())) now.set(rid(e.col, e.key), e);
    for (const [id, e] of now) {
      const c = JSON.stringify(e.data);
      if (c === undefined || c.length > MAX || sent.get(id) === c) continue;
      if (e.col === 'single' && !sent.has(id) && startSingles.get(id) === c) continue;
      local.upsert(T, { id, collection: e.col, key: e.key, data: e.data, deleted_at: null } as Partial<Row>);
      sent.set(id, c);
    }
    for (const id of [...sent.keys()]) if (!now.has(id) && !id.startsWith('single:')) { local.remove(T, id); sent.delete(id); }
  }

  function pull() {
    const s = getState(); const mine = new Map(entriesOf(s).map((e) => [rid(e.col, e.key), JSON.stringify(e.data)]));
    const changes: { col: string; key: string; data: unknown; deleted: boolean }[] = [];
    for (const r of local.all(T, true)) {
      if (r._pending) continue;
      const id = String(r.id); const col = String(r.collection); const key = String(r.key);
      if (r.deleted_at) { if (sent.has(id) && mine.has(id)) { changes.push({ col, key, data: null, deleted: true }); sent.delete(id); } continue; }
      const c = JSON.stringify(r.data);
      if (sent.get(id) === c) continue;
      const m = mine.get(id);
      if (m === c) { sent.set(id, c); continue; }
      if (m !== undefined && sent.has(id) && m !== sent.get(id)) continue; // unsent local edit wins
      changes.push({ col, key, data: r.data, deleted: false }); sent.set(id, c);
    }
    if (!changes.length) return;
    applying = true;
    try { act((st: AppState) => { for (const ch of changes) applyEntry(st, ch.col, ch.key, ch.data, ch.deleted); }); } finally { applying = false; }
  }

  const unsubApp = subscribeApp(() => { if (!applying) { if (timer) clearTimeout(timer); timer = setTimeout(push, 600); } });
  const unsubLocal = local.subscribe(() => { if (signedIn()) pull(); });
  push();
  return { stop() { unsubApp(); unsubLocal(); if (timer) clearTimeout(timer); }, pushNow: push, pullNow: pull };
}
