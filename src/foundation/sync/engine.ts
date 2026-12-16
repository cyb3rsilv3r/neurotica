// ─────────────────────────────────────────────────────────────
// Sync engine: push the outbox in order, then pull changes since the
// last cursor for each table, and listen to Realtime while signed in.
// Network trouble pauses and retries with backoff; a change the server
// rejects is parked as "failed" (shown to the user) instead of blocking
// everything behind it.
// ─────────────────────────────────────────────────────────────
import type { LocalStore, Op, Row } from './store';
import { PK } from './store';

export interface Remote {
  upsert(table: string, row: Row): Promise<void>;
  rpc(fn: string, args: Record<string, unknown>): Promise<unknown>;
  /** Rows changed after `since` (exclusive), oldest first. */
  pull(table: string, since: string | null, limit: number): Promise<Row[]>;
  subscribe?(tables: string[], onRow: (table: string, row: Row) => void): () => void;
}

/** Thrown for errors worth retrying (offline, timeouts, 5xx). */
export class TransientError extends Error {}

/** Tables mirrored to the device and the column used as their sync cursor. */
export const SYNCED: { table: string; cursor: string }[] = [
  { table: 'profiles', cursor: 'updated_at' }, { table: 'user_preferences', cursor: 'updated_at' },
  { table: 'module_preferences', cursor: 'updated_at' }, { table: 'field_preferences', cursor: 'updated_at' },
  { table: 'custom_field_definitions', cursor: 'updated_at' }, { table: 'custom_field_values', cursor: 'updated_at' }, { table: 'vacations', cursor: 'updated_at' },
  { table: 'schedules', cursor: 'updated_at' }, { table: 'schedule_pauses', cursor: 'updated_at' },
  { table: 'tags', cursor: 'updated_at' }, { table: 'projects', cursor: 'updated_at' },
  { table: 'tasks', cursor: 'updated_at' }, { table: 'planner_sections', cursor: 'updated_at' }, { table: 'task_dependencies', cursor: 'updated_at' }, { table: 'task_tags', cursor: 'updated_at' },
  { table: 'routines', cursor: 'updated_at' }, { table: 'routine_steps', cursor: 'updated_at' }, { table: 'habits', cursor: 'updated_at' },
  { table: 'completions', cursor: 'updated_at' }, { table: 'step_logs', cursor: 'updated_at' },
  { table: 'reminder_policies', cursor: 'updated_at' }, { table: 'reminders', cursor: 'updated_at' },
  { table: 'inventory_items', cursor: 'updated_at' }, { table: 'inventory_events', cursor: 'updated_at' },
  { table: 'photos', cursor: 'updated_at' }, { table: 'attachments', cursor: 'updated_at' },
  { table: 'reward_ledger', cursor: 'created_at' }, { table: 'habit_plants', cursor: 'updated_at' },
  { table: 'growth_events', cursor: 'updated_at' }, { table: 'harvests', cursor: 'created_at' },
  { table: 'fruit_ledger', cursor: 'created_at' }, { table: 'owned_items', cursor: 'acquired_at' },
  { table: 'room_configs', cursor: 'updated_at' }, { table: 'life_records', cursor: 'updated_at' }, { table: 'free_windows', cursor: 'updated_at' }, { table: 'share_links', cursor: 'updated_at' }, { table: 'slot_requests', cursor: 'updated_at' }, { table: 'strike_events', cursor: 'created_at' },
];
/** Rows from these tables are only ever written by server functions. */
export const SERVER_ONLY = new Set(['completions', 'step_logs', 'reward_ledger', 'growth_events', 'harvests', 'fruit_ledger', 'owned_items', 'strike_events', 'occurrences', 'slot_requests']);

export type SyncState = { status: 'idle' | 'syncing' | 'offline' | 'error' | 'signed-out' | 'local-only'; lastSyncAt?: number; lastError?: string };

export class SyncEngine {
  state: SyncState = { status: 'idle' };
  private timer: ReturnType<typeof setTimeout> | undefined;
  private backoff = 2000;
  private running: Promise<void> | null = null;
  private unsub?: () => void;
  private listeners = new Set<() => void>();

  constructor(private store: LocalStore, private remote: Remote | null, private userId: () => string | null) {
    store.onEnqueue = () => this.soon(300);
  }
  subscribe = (l: () => void) => { this.listeners.add(l); return () => this.listeners.delete(l); };
  getState = () => this.state;
  private set(s: Partial<SyncState>) { this.state = { ...this.state, ...s }; this.listeners.forEach((l) => l()); }

  soon(ms = 0) { if (this.timer) clearTimeout(this.timer); this.timer = setTimeout(() => void this.sync(), ms); }

  /** One full push + pull cycle. Safe to call any time; concurrent calls share one run. */
  sync(): Promise<void> {
    if (!this.remote) { this.set({ status: 'local-only' }); return Promise.resolve(); }
    if (!this.userId()) { this.set({ status: 'signed-out' }); return Promise.resolve(); }
    this.running ??= this.run().finally(() => { this.running = null; });
    return this.running;
  }

  private async run() {
    this.set({ status: 'syncing' });
    try {
      await this.push();
      await this.pull();
      this.backoff = 2000;
      this.set({ status: 'idle', lastSyncAt: Date.now(), lastError: undefined });
      this.listen();
    } catch (e) {
      const transient = e instanceof TransientError;
      this.set({ status: transient ? 'offline' : 'error', lastError: (e as Error).message });
      if (transient) { this.soon(this.backoff); this.backoff = Math.min(this.backoff * 2, 5 * 60_000); }
    }
  }

  private async push() {
    const uid = this.userId()!;
    for (const op of [...this.store.ops]) {
      if (op.failed) continue;
      try {
        if (op.kind === 'upsert') await this.remote!.upsert(op.table, toServerRow(op.table, op.row, uid));
        else await this.remote!.rpc(op.fn, op.args);
        this.store.completeOp(op.opId);
      } catch (e) {
        if (e instanceof TransientError) { this.store.failOp(op.opId, e.message, false); throw e; }
        this.store.failOp(op.opId, (e as Error).message, true); // park it, keep going
      }
    }
  }

  private async pull() {
    const cursors = { ...((this.store.meta.cursors as Record<string, string>) ?? {}) };
    for (const { table, cursor } of SYNCED) {
      for (let page = 0; page < 20; page++) {
        let rows: Row[];
        try { rows = await this.remote!.pull(table, cursors[table] ?? null, 500); }
        catch (e) {
          // A table the server doesn't have yet (app deployed before its migration) shouldn't stop the rest syncing.
          if (!(e instanceof TransientError) && /PGRST205|42P01|does not exist|schema cache/i.test((e as Error).message)) break;
          throw e;
        }
        if (!rows.length) break;
        this.store.applyRemote(table, rows);
        cursors[table] = String(rows[rows.length - 1][cursor]);
        if (rows.length < 500) break;
      }
    }
    this.store.setMeta('cursors', cursors);
  }

  private listen() {
    if (this.unsub || !this.remote?.subscribe) return;
    this.unsub = this.remote.subscribe(['completions', 'reminders', 'reward_ledger', 'growth_events', 'tasks', 'routines', 'planner_sections', 'life_records', 'slot_requests'], (t, r) => this.store.applyRemote(t, [r]));
  }
  stop() { this.unsub?.(); this.unsub = undefined; if (this.timer) clearTimeout(this.timer); }
}

/** Shape a local row for the server: owner id, no local-only fields, no synthetic ids. */
export function toServerRow(table: string, row: Row, uid: string): Row {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) if (!k.startsWith('_')) out[k] = v;
  if (!out.user_id || out.user_id === 'local') out.user_id = uid;
  if (PK[table]) delete out.id;
  return out as Row;
}

export type { Op };
