import { MODULES } from '../supabase/functions/_shared/modules.ts';

const s = (v: string) => `'${v.replace(/'/g, "''")}'`;
const arr = (a: string[] = []) => (a.length ? `'{${a.map((x) => `"${x.replace(/"/g, '\\"').replace(/'/g, "''")}"`).join(',')}}'` : `'{}'`);
const b = (x: boolean | undefined) => (x ? 'true' : 'false');
const upd = (cols: string[]) => cols.map((c) => `${c}=excluded.${c}`).join(', ');

export function definitionsSql(): string {
  const mCols = ['module_name', 'description', 'icon', 'associated_room', 'associated_furniture', 'in_minimal_setup', 'essential_reminders', 'sensitive', 'available_features', 'sort'];
  const fCols = ['feature_name', 'layer', 'recommended_detail_level', 'default_visibility', 'dependencies', 'essential_status', 'gamified', 'sort'];
  const tCols = ['field_name', 'data_type', 'recommended_detail_level', 'default_visibility', 'validation_rules', 'options', 'essential_status', 'sort'];
  const mods = MODULES.map((m, i) => `(${s(m.id)},${s(m.name)},${s(m.description)},${s(m.icon)},${s(m.room)},${s(m.furniture)},${b(m.inMinimalSetup)},${b(m.essentialReminders)},${b(m.sensitive)},${arr(m.features.map((f) => f.id))},${i})`);
  const feats = MODULES.flatMap((m) => m.features.map((f, i) => `(${s(m.id)},${s(f.id)},${s(f.label)},${s(f.layer)},${f.level},${b(f.defaultVisible !== false)},${arr(f.deps)},${b(f.essential)},${b(f.gamified)},${i})`));
  const fields = MODULES.flatMap((m) => m.fields.map((f, i) => `(${s(m.id)},${s(f.id)},${s(f.label)},${s(f.type)},${f.level},${b(f.defaultVisible !== false)},${s(JSON.stringify(f.validation ?? {}))},${arr(f.options)},${b(f.essential)},${i})`));
  return [
    '-- NEUROTICA · 0006c · Module / feature / field definitions',
    '-- GENERATED from supabase/functions/_shared/modules.ts by `npm run gen:defs`. Do not edit by hand.',
    '-- Upserts, so re-running after adding modules or fields is safe.',
    `insert into public.module_definitions (module_id,${mCols.join(',')}) values\n${mods.join(',\n')}\non conflict (module_id) do update set ${upd(mCols)};`,
    `insert into public.feature_definitions (module_id,feature_id,${fCols.join(',')}) values\n${feats.join(',\n')}\non conflict (module_id,feature_id) do update set ${upd(fCols)};`,
    `insert into public.tracking_field_definitions (module_id,field_id,${tCols.join(',')}) values\n${fields.join(',\n')}\non conflict (module_id,field_id) do update set ${upd(tCols)};`,
  ].join('\n\n') + '\n';
}
