// Shared personalisation widgets: the Neuroticism Dial, the realistic
// preview, and the adaptive form renderer every tracker will use.
import { MODULES, LEVELS, moduleById, type Level, type FieldDef } from '../../supabase/functions/_shared/modules.ts';
import { resolveModule, APP_DEFAULTS, type ResolvedModule, type ResolvedItem, type UserPreferences } from '../../supabase/functions/_shared/personalize.ts';
import { Badge, cx } from '../ui/kit';

export const DIAL_TITLE = 'How neurotic are we? ♡';

export function Dial({ value, onChange, compact }: { value: Level; onChange: (l: Level) => void; compact?: boolean }) {
  const cur = LEVELS.find((l) => l.level === value)!;
  return (
    <div>
      <div className="flex gap-1.5" role="radiogroup" aria-label={DIAL_TITLE}>
        {LEVELS.map((l) => (
          <button key={l.level} type="button" role="radio" aria-checked={l.level === value} onClick={() => onChange(l.level)}
            className={cx('flex-1 rounded-2xl border-2 py-2 font-display font-semibold transition', l.level === value ? 'bg-accent text-accentInk border-accent scale-[1.03]' : 'bg-surface border-line', l.level < value && 'bg-accent/15')}>
            {l.level}
          </button>
        ))}
      </div>
      <div className="mt-3">
        <div className="font-display text-lg font-semibold">{cur.name}</div>
        <p className="text-sm text-muted italic">“{cur.quote}”</p>
        {!compact && <div className="flex flex-wrap gap-1.5 mt-2">{cur.bullets.map((b) => <Badge key={b} tone="accent">{b}</Badge>)}</div>}
      </div>
    </div>
  );
}

/** Read-only mock of what a module looks like at a given level. */
export function Preview({ moduleId, level }: { moduleId: string; level: Level }) {
  const def = moduleById(moduleId)!;
  const prefs: UserPreferences = { ...APP_DEFAULTS, defaultDetailLevel: level, onboardingCompleted: true };
  const r = resolveModule(def, prefs, { moduleId, enabled: true }, []);
  const feats = Object.values(r.features).filter((f) => f.visible);
  return (
    <div className="rounded-3xl border-2 border-line bg-surface p-3.5" aria-label={`${def.name} preview at level ${level}`}>
      <div className="flex items-center gap-2 font-display font-semibold"><span aria-hidden>{def.icon}</span>{def.name}<span className="text-xs text-muted font-sans ml-auto">preview</span></div>
      <div className="flex flex-wrap gap-1.5 mt-2">
        {feats.filter((f) => f.def.layer === 'quick').map((f) => <span key={f.def.id} className="rounded-xl bg-accent text-accentInk text-xs font-bold px-2.5 py-1.5">✓ {f.def.label}</span>)}
      </div>
      {r.fields.some((f) => f.visible) && (
        <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5">
          {r.fields.filter((f) => f.visible).slice(0, 10).map((f) => (
            <div key={f.def.id} className="text-xs"><div className="text-muted font-semibold">{f.def.label}{f.required && ' *'}</div><div className="h-6 rounded-lg bg-surface2 border border-line mt-0.5" /></div>
          ))}
          {r.fields.filter((f) => f.visible).length > 10 && <div className="text-xs text-muted col-span-2">+ {r.fields.filter((f) => f.visible).length - 10} more fields</div>}
        </div>
      )}
      <div className="text-xs text-muted mt-3">{feats.filter((f) => f.def.layer !== 'quick').map((f) => f.def.label).join(' · ') || 'Nothing else. Just tap and go.'}</div>
    </div>
  );
}

/** Renders the visible fields of a module, in the user's order. Unseen fields keep their saved values. */
export function AdaptiveFields({ module, values, onChange, entity }: { module: ResolvedModule; values: Record<string, unknown>; onChange: (fieldId: string, v: unknown) => void; entity?: string }) {
  const fields = module.fields.filter((f) => f.visible && (!entity || f.def.id.startsWith(`${entity}.`)));
  return <div>{fields.map((f) => <FieldInput key={f.def.id} item={f} value={values[f.def.id]} onChange={(v) => onChange(f.def.id, v)} />)}</div>;
}

function FieldInput({ item, value, onChange }: { item: ResolvedItem<FieldDef>; value: unknown; onChange: (v: unknown) => void }) {
  const d = item.def;
  const base = 'w-full rounded-2xl border-2 border-line bg-surface px-3 min-h-11';
  const label = <span className="block text-sm font-semibold text-muted mb-1">{d.label}{item.required && <span aria-label="required"> *</span>}</span>;
  let input: React.ReactNode;
  switch (d.type) {
    case 'longtext': input = <textarea className={cx(base, 'py-2')} rows={3} value={String(value ?? '')} required={item.required} onChange={(e) => onChange(e.target.value)} />; break;
    case 'number': case 'money': case 'measurement': input = <input className={base} type="number" inputMode="decimal" value={value == null ? '' : String(value)} required={item.required} onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))} />; break;
    case 'date': input = <input className={base} type="date" value={String(value ?? '')} required={item.required} onChange={(e) => onChange(e.target.value || null)} />; break;
    case 'time': input = <input className={base} type="time" value={String(value ?? '')} onChange={(e) => onChange(e.target.value || null)} />; break;
    case 'boolean': input = <input type="checkbox" className="h-6 w-6" checked={!!value} onChange={(e) => onChange(e.target.checked)} />; break;
    case 'select': input = <select className={base} value={String(value ?? '')} required={item.required} onChange={(e) => onChange(e.target.value || null)}><option value="">—</option>{d.options?.map((o) => <option key={o}>{o}</option>)}</select>; break;
    case 'rating': input = <div className="flex gap-1">{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" aria-label={`${n} of 5`} onClick={() => onChange(n)} className="text-2xl">{Number(value) >= n ? '★' : '☆'}</button>)}</div>; break;
    default: input = <input className={base} value={Array.isArray(value) ? value.join(', ') : String(value ?? '')} required={item.required} onChange={(e) => onChange(d.type === 'tags' || d.type === 'multiselect' ? e.target.value.split(',').map((x) => x.trim()).filter(Boolean) : e.target.value)} />;
  }
  return <label className="block py-1.5">{label}{input}</label>;
}

export const ROOM_LABEL: Record<string, string> = { bedroom: 'Bedroom', bathroom: 'Bathroom', kitchen: 'Kitchen', living: 'Living room', office: 'Study', balcony: 'Balcony', utility: 'Utility room', any: 'Everywhere' };
export const byRoom = () => {
  const g: Record<string, typeof MODULES> = {};
  for (const m of MODULES) (g[m.room] ??= []).push(m);
  return g;
};
