// ─────────────────────────────────────────────────────────────
// Local-first data store.
// • Reads come from an in-memory mirror of the user's tables, kept on
//   the device in IndexedDB, so the app works offline.
// • Writes apply locally at once and join an ordered outbox of
//   operations. Each operation carries an id made on the device; the
//   server applies each id once, so replaying the outbox is safe.
// • Rewards, habit growth and harvests are never computed here: they
//   come back from the server. Until then the UI can show "pending".
// ─────────────────────────────────────────────────────────────
import { newId } from '../ids';

export type Row = { id: string; [k: string]: unknown };
export type Op =
  | { opId: string; kind: 'upsert'; table: string; row: Row; createdAt: number; attempts: number; error?: string; failed?: boolean }
  | { opId: string; kind: 'rpc'; fn: string; args: Record<string, unknown>; createdAt: number; attempts: number; error?: string; failed?: boolean };

/** Persistence for the mirror + outbox. */
export interface LocalDB {
  load(): Promise<{ tables: Record<string, Row[]>; ops: Op[]; meta: Record<string, unknown> }>;
  putRows(table: string, rows: Row[]): Promise<void>;
  setOps(ops: Op[]): Promise<void>;
  setMeta(meta: Record<string, unknown>): Promise<void>;
  clear(): Promise<void>;
}

export class MemoryDB implements LocalDB {
  tables: Record<string, Map<string, Row>> = {}; ops: Op[] = []; meta: Record<string, unknown> = {};
  async load() { return { tables: Object.fromEntries(Object.entries(this.tables).map(([k, m]) => [k, [...m.values()]])), ops: [...this.ops], meta: { ...this.meta } }; }
  async putRows(t: string, rows: Row[]) { const m = (this.tables[t] ??= new Map()); for (const r of rows) m.set(r.id, structuredClone(r)); }
  async setOps(ops: Op[]) { this.ops = structuredClone(ops); }
  async setMeta(m: Record<string, unknown>) { this.meta = { ...m }; }
  async clear() { this.tables = {}; this.ops = []; this.meta = {}; }
}

export class IdbDB implements LocalDB {
  private db: Promise<IDBDatabase>;
  constructor(name = 'neurotica-local-v1') {
    this.db = new Promise((res, rej) => {
      const r = indexedDB.open(name, 1);
      r.onupgradeneeded = () => { r.result.createObjectStore('rows'); r.result.createObjectStore('kv'); };
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
  }
  private async run<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
    const db = await this.db;
    return new Promise<T>((res, rej) => {
      const tx = db.transaction(store, mode); const req = fn(tx.objectStore(store)) as IDBRequest<T> | undefined;
      tx.oncomplete = () => res(req?.result as T); tx.onerror = () => rej(tx.error);
    });
  }
  async load() {
    const keys = await this.run<IDBValidKey[]>('rows', 'readonly', (s) => s.getAllKeys());
    const vals = await this.run<Row[]>('rows', 'readonly', (s) => s.getAll());
    const tables: Record<string, Row[]> = {};
    keys.forEach((k, i) => { const t = String(k).split('|')[0]; (tables[t] ??= []).push(vals[i]); });
    const ops = (await this.run<Op[]>('kv', 'readonly', (s) => s.get('ops'))) ?? [];
    const meta = (await this.run<Record<string, unknown>>('kv', 'readonly', (s) => s.get('meta'))) ?? {};
    return { tables, ops, meta };
  }
  async putRows(t: string, rows: Row[]) { await this.run('rows', 'readwrite', (s) => { for (const r of rows) s.put(r, `${t}|${r.id}`); }); }
  async setOps(ops: Op[]) { await this.run('kv', 'readwrite', (s) => s.put(ops, 'ops')); }
  async setMeta(m: Record<string, unknown>) { await this.run('kv', 'readwrite', (s) => s.put(m, 'meta')); }
  async clear() { await this.run('rows', 'readwrite', (s) => s.clear()); await this.run('kv', 'readwrite', (s) => s.clear()); }
}

/** Composite-key tables use a synthetic id locally. */
export const PK: Record<string, (r: Row) => string> = {
  profiles: () => 'me', // one per user
  user_preferences: () => 'me',
  module_preferences: (r) => String(r.module_id),
  field_preferences: (r) => `${r.module_id}:${r.kind}:${r.field_identifier}`,
  task_dependencies: (r) => `${r.task_id}:${r.depends_on_id}`,
  task_tags: (r) => `${r.task_id}:${r.tag_id}`,
  owned_items: (r) => String(r.item_id),
  planner_sections: (r) => `sec:${r.key}`,
  free_windows: () => 'me',
  life_records: (r) => `${r.collection}:${r.key}`,
};

export class LocalStore {
  private tables = new Map<string, Map<string, Row>>();
  ops: Op[] = [];
  meta: Record<string, unknown> = {};
  private ls = new Set<() => void>();
  private v = 0;
  private chain: Promise<unknown> = Promise.resolve();
  onEnqueue?: () => void;

  constructor(private db: LocalDB, private clock: () => number = Date.now) {}

  ready = false; // true once the device copy has been read (or found unavailable)
  markReady() { if (!this.ready) { this.ready = true; this.emit(); } }

  async load() {
    const d = await this.db.load();
    this.tables = new Map(Object.entries(d.tables).map(([t, rows]) => [t, new Map(rows.map((r) => [r.id, r]))]));
    this.ops = d.ops; this.meta = d.meta; this.emit();
  }
  subscribe = (l: () => void) => { this.ls.add(l); return () => this.ls.delete(l); };
  version = () => this.v;
  private emit() { this.v++; this.ls.forEach((l) => l()); }
  private persist(fn: () => Promise<unknown>) { this.chain = this.chain.then(fn).catch((e) => console.error('local persist failed', e)); }
  flush() { return this.chain; }

  // ── reads ──
  all(table: string, includeDeleted = false): Row[] {
    const m = this.tables.get(table);
    return m ? [...m.values()].filter((r) => includeDeleted || !r.deleted_at) : [];
  }
  get(table: string, id: string): Row | undefined { const r = this.tables.get(table)?.get(id); return r && !r.deleted_at ? r : undefined; }
  pendingCount() { return this.ops.filter((o) => !o.failed).length; }
  failedOps() { return this.ops.filter((o) => o.failed); }

  // ── local writes (queued for the server) ──
  private setRow(table: string, row: Row) {
    let m = this.tables.get(table); if (!m) { m = new Map(); this.tables.set(table, m); }
    m.set(row.id, row);
    this.persist(() => this.db.putRows(table, [row]));
  }
  private enqueue(op: Op) {
    if (op.kind === 'upsert') {
      // Coalesce repeated edits of the same row into its first queued op (keeps FK order).
      const prev = this.ops.find((o) => o.kind === 'upsert' && o.table === op.table && o.row.id === op.row.id && !o.failed) as Extract<Op, { kind: 'upsert' }> | undefined;
      if (prev) prev.row = { ...prev.row, ...op.row }; else this.ops.push(op);
    } else this.ops.push(op);
    const ops = [...this.ops];
    this.persist(() => this.db.setOps(ops));
    this.emit();
    this.onEnqueue?.();
  }

  /** Insert or update a row. `id` is generated on the device if absent. */
  upsert(table: string, row: Partial<Row>): Row {
    const id = (row.id as string) ?? newId();
    const prev = this.tables.get(table)?.get(id);
    const next = { ...(prev ?? {}), ...row, id } as Row;
    this.setRow(table, next);
    this.enqueue({ opId: newId(), kind: 'upsert', table, row: next, createdAt: this.clock(), attempts: 0 });
    return next;
  }

  /** Soft delete (a tombstone that syncs to other devices). */
  remove(table: string, id: string) {
    const prev = this.tables.get(table)?.get(id);
    if (!prev) return;
    this.upsert(table, { id, deleted_at: new Date(this.clock()).toISOString() });
  }

  /** Call a server service. `optimistic` updates the local mirror immediately. */
  rpc(fn: string, args: Record<string, unknown>, optimistic?: (s: LocalStore) => void): string {
    const opId = newId();
    optimistic?.(this);
    this.enqueue({ opId, kind: 'rpc', fn, args: { p_op_id: opId, ...args }, createdAt: this.clock(), attempts: 0 });
    return opId;
  }

  /** Optimistic local write that is NOT queued (server will send the truth). */
  shadow(table: string, row: Row) { this.setRow(table, { ...row, _pending: true }); this.emit(); }

  // ── used by the sync engine ──
  applyRemote(table: string, rows: Row[]) {
    if (!rows.length) return;
    const pendingIds = new Set(this.ops.filter((o) => o.kind === 'upsert' && o.table === table && !o.failed).map((o) => (o as Extract<Op, { kind: 'upsert' }>).row.id));
    const changed: Row[] = [];
    let m = this.tables.get(table); if (!m) { m = new Map(); this.tables.set(table, m); }
    for (const raw of rows) {
      const r = { ...raw, id: PK[table] ? PK[table](raw as Row) : String(raw.id) } as Row;
      if (pendingIds.has(r.id)) continue; // our newer local edit will be pushed shortly
      m.set(r.id, r); changed.push(r);
    }
    this.persist(() => this.db.putRows(table, changed));
    this.emit();
  }
  completeOp(opId: string) { this.ops = this.ops.filter((o) => o.opId !== opId); const ops = [...this.ops]; this.persist(() => this.db.setOps(ops)); this.emit(); }
  failOp(opId: string, error: string, permanent: boolean) {
    const o = this.ops.find((x) => x.opId === opId); if (!o) return;
    o.attempts++; o.error = error; if (permanent) o.failed = true;
    const ops = [...this.ops]; this.persist(() => this.db.setOps(ops)); this.emit();
  }
  retryFailed() { for (const o of this.ops) if (o.failed) { o.failed = false; o.error = undefined; } const ops = [...this.ops]; this.persist(() => this.db.setOps(ops)); this.emit(); this.onEnqueue?.(); }
  discardOp(opId: string) { this.completeOp(opId); }
  setMeta(k: string, v: unknown) { this.meta = { ...this.meta, [k]: v }; const m = this.meta; this.persist(() => this.db.setMeta(m)); this.emit(); }
  async wipe() { await this.db.clear(); this.tables.clear(); this.ops = []; this.meta = {}; this.emit(); }
}

