import type { SupabaseClient } from '@supabase/supabase-js';
import type { Remote } from './engine';
import { SYNCED, TransientError } from './engine';
import type { Row } from './store';

const CONFLICT: Record<string, string> = { profiles: 'user_id', user_preferences: 'user_id', module_preferences: 'user_id,module_id', field_preferences: 'user_id,module_id,kind,field_identifier', task_dependencies: 'task_id,depends_on_id', task_tags: 'task_id,tag_id', planner_sections: 'user_id,key', life_records: 'user_id,collection,key', free_windows: 'user_id' };

function wrap(e: { message: string; code?: string } | null, status?: number) {
  if (!e) return;
  if (!status || status >= 500 || status === 408 || status === 429 || /fetch|network|Failed to fetch|timeout/i.test(e.message)) throw new TransientError(e.message);
  throw new Error(e.code ? `${e.code}: ${e.message}` : e.message);
}

export function supabaseRemote(sb: SupabaseClient): Remote {
  return {
    async upsert(table, row) {
      const r = await sb.from(table).upsert(row, { onConflict: CONFLICT[table] ?? 'id' });
      wrap(r.error, r.status);
    },
    async rpc(fn, args) {
      const r = await sb.rpc(fn, args);
      wrap(r.error, r.status);
      return r.data;
    },
    async pull(table, since, limit) {
      const col = SYNCED.find((x) => x.table === table)?.cursor ?? 'updated_at';
      let q = sb.from(table).select('*').order(col, { ascending: true }).limit(limit);
      if (since) q = q.gt(col, since);
      const r = await q;
      wrap(r.error, r.status);
      return (r.data ?? []) as Row[];
    },
    subscribe(tables, onRow) {
      const ch = sb.channel('neurotica-sync');
      for (const t of tables) ch.on('postgres_changes', { event: '*', schema: 'public', table: t }, (p) => { if (p.new && Object.keys(p.new).length) onRow(t, p.new as Row); });
      ch.subscribe();
      return () => { void sb.removeChannel(ch); };
    },
  };
}
