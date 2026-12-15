// Client-side service API used by the UI. Thin wrappers that (1) update the
// local mirror optimistically and (2) queue the matching server operation.
// The server function is the authority for rewards, growth and inventory.
import type { LocalStore, Row } from './sync/store';
import { newId } from './ids';
import { occurrenceKey } from '../../supabase/functions/_shared/schedule.ts';

export type Status = 'full' | 'essential' | 'partial' | 'skipped' | 'rescheduled' | 'missed';
export const SUCCESS = new Set<Status>(['full', 'essential']);

export function liveCompletion(store: LocalStore, key: string): Row | undefined {
  return store.all('completions').find((c) => c.occurrence_key === key && !c.voided_at);
}

export interface CompleteArgs {
  sourceType: 'routine' | 'task' | 'habit';
  sourceId: string;
  date: string;
  time?: string;
  status: Status;
  steps?: { step_id: string; value?: number; value_text?: string; duration_seconds?: number }[];
  lowEnergy?: boolean;
  meta?: Record<string, unknown>;
  now?: number;
}

/** Record an outcome. Calling it twice from two screens is harmless. */
export function completeOccurrence(store: LocalStore, a: CompleteArgs) {
  const key = occurrenceKey(a.sourceType, a.sourceId, a.date, a.time);
  const prev = liveCompletion(store, key);
  if (prev && prev.status === a.status && JSON.stringify(prev._steps ?? []) === JSON.stringify(a.steps ?? [])) return prev.id as string;
  const id = newId();
  const at = new Date(a.now ?? Date.now()).toISOString();
  store.rpc('complete_occurrence', {
    p_completion_id: id, p_occurrence_key: key, p_source_type: a.sourceType, p_source_id: a.sourceId, p_occurs_on: a.date,
    p_status: a.status, p_steps: a.steps ?? [], p_low_energy: !!a.lowEnergy, p_meta: a.meta ?? {}, p_completed_at: at,
  }, (s) => {
    if (prev) s.shadow('completions', { ...prev, voided_at: at, void_reason: 'replaced' });
    s.shadow('completions', { id, occurrence_key: key, source_type: a.sourceType, source_id: a.sourceId, occurs_on: a.date, status: a.status, low_energy: !!a.lowEnergy, meta: a.meta ?? {}, completed_at: at, voided_at: null, _steps: a.steps ?? [] });
  });
  return id;
}

export function undoCompletion(store: LocalStore, completionId: string, now = Date.now()) {
  const c = store.get('completions', completionId);
  store.rpc('void_completion', { p_completion_id: completionId }, (s) => { if (c) s.shadow('completions', { ...c, voided_at: new Date(now).toISOString(), void_reason: 'undo' }); });
}

export function harvestPlant(store: LocalStore, plantId: string) {
  return store.rpc('harvest_plant', { p_plant_id: plantId, p_harvest_id: newId() });
}

export function buyItem(store: LocalStore, itemId: string) {
  return store.rpc('buy_item', { p_item_id: itemId });
}

/** Totals from the server ledger, plus how many completions are still waiting to sync. */
export function playerStats(store: LocalStore) {
  let xp = 0, coins = 0;
  for (const l of store.all('reward_ledger')) { xp += Number(l.xp); coins += Number(l.coins); }
  const pending = store.ops.filter((o) => o.kind === 'rpc' && o.fn === 'complete_occurrence' && !o.failed).length;
  return { xp, coins, level: levelFor(xp), pending };
}

/** Gentle curve: reaching level n+1 needs 100·n·(n+1)/2 total XP. Tunable. */
export function levelFor(xp: number) {
  let level = 1;
  while (xp >= (100 * level * (level + 1)) / 2) level++;
  const floor = (100 * (level - 1) * level) / 2, ceil = (100 * level * (level + 1)) / 2;
  return { level, into: xp - floor, needed: ceil - floor };
}

/** Create a routine with its schedule and steps in FK-safe order. */
export function createRoutine(store: LocalStore, r: { name: string; category?: string; schedule: Record<string, unknown>; steps: { title: string; essential?: boolean; type?: string; linked_item_id?: string }[] }) {
  const sched = store.upsert('schedules', { user_id: 'local', ...r.schedule });
  const routine = store.upsert('routines', { user_id: 'local', name: r.name, category: r.category ?? 'general', schedule_id: sched.id });
  r.steps.forEach((s, i) => store.upsert('routine_steps', { user_id: 'local', routine_id: routine.id, position: i + 1, title: s.title, essential: s.essential ?? true, type: s.type ?? 'check', linked_item_id: s.linked_item_id ?? null }));
  return routine;
}
