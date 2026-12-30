// Schema-driven forms so every tracker's add/edit sheet is consistent.
import React, { useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { AlarmConfig, Recurrence, Schedule } from '../core/types';
import { useApp } from '../store/store';
import { Button, Chips, Field, NumberInput, PhotoPicker, Sheet, Stars, Toggle, askConfirm, cx } from './kit';
import { describeRec } from '../core/schedule';

const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function DayPicker({ value, onChange }: { value: number[]; onChange: (d: number[]) => void }) {
  const s = useApp();
  const order = s.settings.weekStart === 1 ? [1, 2, 3, 4, 5, 6, 0] : [0, 1, 2, 3, 4, 5, 6];
  return (
    <div className="flex gap-1.5">
      {order.map((d) => { const on = value.includes(d); return <button key={d} type="button" aria-pressed={on} aria-label={DAY_NAMES[d]} onClick={() => onChange(on ? value.filter((x) => x !== d) : [...value, d].sort())} className={cx('h-11 flex-1 rounded-xl font-bold border-2', on ? 'bg-accent text-accentInk border-accent' : 'bg-surface border-line text-muted')}>{DAY_LETTERS[d]}</button>; })}
    </div>
  );
}

export function RecurrenceEditor({ value, onChange, start }: { value: Recurrence; onChange: (r: Recurrence) => void; start: string }) {
  const kinds: { value: Recurrence['kind']; label: string }[] = [{ value: 'none', label: 'Once' }, { value: 'weekly', label: 'Days of week' }, { value: 'daily', label: 'Every N days' }, { value: 'monthly', label: 'Monthly' }, { value: 'yearly', label: 'Yearly' }];
  const set = (k: Recurrence['kind']) => onChange(k === 'none' ? { kind: 'none' } : k === 'weekly' ? { kind: 'weekly', days: [0, 1, 2, 3, 4, 5, 6] } : k === 'daily' ? { kind: 'daily', every: 1 } : k === 'monthly' ? { kind: 'monthly', day: Number(start.slice(8)) || 1 } : { kind: 'yearly' });
  return (
    <div className="space-y-2">
      <select value={value.kind} onChange={(e) => set(e.target.value as Recurrence['kind'])} aria-label="Repeats">{kinds.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}</select>
      {value.kind === 'weekly' && <DayPicker value={value.days} onChange={(days) => onChange({ kind: 'weekly', days })} />}
      {value.kind === 'daily' && <NumberInput value={value.every} min={1} max={365} suffix="days" onChange={(every) => onChange({ kind: 'daily', every })} />}
      {value.kind === 'monthly' && <NumberInput value={value.day} min={1} max={31} suffix="day of month" onChange={(day) => onChange({ kind: 'monthly', day })} />}
      <p className="text-xs text-muted">{describeRec(value, start)}</p>
    </div>
  );
}

export function ScheduleEditor({ value, onChange, withTime = true, withEnd, startLabel = 'Starts' }: { value: Schedule; onChange: (s: Schedule) => void; withTime?: boolean; withEnd?: boolean; startLabel?: string }) {
  return (
    <div>
      <div className={cx('grid gap-3', withTime ? (withEnd ? 'grid-cols-3' : 'grid-cols-2') : 'grid-cols-1')}>
        <Field label={startLabel}><input type="date" value={value.start} onChange={(e) => e.target.value && onChange({ ...value, start: e.target.value })} /></Field>
        {withTime && <Field label={withEnd ? 'From' : 'Time'}><input type="time" value={value.time ?? ''} onChange={(e) => onChange({ ...value, time: e.target.value || undefined })} /></Field>}
        {withEnd && <Field label="To"><input type="time" value={value.endTime ?? ''} onChange={(e) => onChange({ ...value, endTime: e.target.value || undefined })} /></Field>}
      </div>
      <Field group label="Repeats"><RecurrenceEditor value={value.rec} start={value.start} onChange={(rec) => onChange({ ...value, rec })} /></Field>
    </div>
  );
}

export function AlarmEditor({ value, onChange, hasOwnTime = true }: { value?: AlarmConfig; onChange: (a: AlarmConfig) => void; hasOwnTime?: boolean }) {
  const s = useApp();
  const a = value ?? { enabled: false, retryMin: s.settings.defaultRetryMin };
  return (
    <div className="rounded-2xl border-2 border-line bg-surface px-3 py-1">
      <Toggle checked={a.enabled} onChange={(enabled) => onChange({ ...a, enabled })} label="⏰ Accountability alarm" hint="Rings until you answer “Yes, I did it” or “No, I didn’t”." />
      {a.enabled && (
        <div className="grid grid-cols-2 gap-3 pb-2">
          <Field label="Ring at" hint={hasOwnTime ? 'Blank = item’s time' : undefined}><input type="time" value={a.time ?? ''} onChange={(e) => onChange({ ...a, time: e.target.value || undefined })} /></Field>
          <Field label="If “No”, ask again in"><NumberInput value={a.retryMin} min={1} max={240} suffix="min" onChange={(retryMin) => onChange({ ...a, retryMin })} /></Field>
        </div>
      )}
    </div>
  );
}

const PALETTE = ['#e8836b', '#f2b880', '#e9c46a', '#8ab17d', '#7fae6b', '#7aa6c2', '#9d8bd1', '#c98bb9', '#e7a6b8', '#b0a8a0'];
export function ColorPicker({ value, onChange }: { value?: string; onChange: (c: string) => void }) {
  return <div className="flex flex-wrap gap-2">{PALETTE.map((c) => <button key={c} type="button" aria-label={`Colour ${c}`} onClick={() => onChange(c)} className={cx('h-9 w-9 rounded-full border-2 border-white', value === c && 'ring-[3px] ring-ink')} style={{ background: c }} />)}<input type="color" value={value ?? '#9d8bd1'} onChange={(e) => onChange(e.target.value)} className="h-9 w-12 rounded-xl border-2 border-line p-0.5" aria-label="Custom colour" /></div>;
}
const EMOJI = ['✨', '🌤️', '🌙', '🧴', '💊', '📖', '🧘', '🏃', '💧', '🧹', '🍳', '🪴', '🎨', '🎧', '✍️', '🐾', '🛏️', '💼', '📚', '🧺'];
export function EmojiPicker({ value, onChange }: { value?: string; onChange: (e: string) => void }) {
  return <div className="flex flex-wrap gap-1.5">{EMOJI.map((e) => <button key={e} type="button" onClick={() => onChange(e)} className={cx('h-10 w-10 rounded-xl text-xl border-2', value === e ? 'border-accent bg-accent/15' : 'border-transparent bg-surface2')}>{e}</button>)}</div>;
}

export function currencySymbol(code: string) {
  try { return new Intl.NumberFormat(undefined, { style: 'currency', currency: code }).formatToParts(0).find((p) => p.type === 'currency')?.value ?? code; } catch { return code; }
}

// ── generic form ────────────────────────────────────────────
type Base<T> = { key: keyof T & string; label: React.ReactNode; hint?: string; show?: (d: T) => boolean; required?: boolean };
export type FieldSpec<T> = Base<T> & (
  | { type: 'text' | 'textarea' | 'date' | 'time' | 'url'; placeholder?: string }
  | { type: 'number'; min?: number; max?: number; suffix?: string }
  | { type: 'money' }
  | { type: 'select'; options: { value: string; label: string }[] }
  | { type: 'chips'; options: { value: string | number; label: string }[] }
  | { type: 'toggle' }
  | { type: 'rating' | 'photo' | 'color' | 'emoji' }
  | { type: 'schedule'; withTime?: boolean; withEnd?: boolean; startLabel?: string }
  | { type: 'alarm' }
  | { type: 'custom'; render: (d: T, set: (patch: Partial<T>) => void) => React.ReactNode }
);

export function FormSheet<T extends { id: string }>({ title, value, fields, onSave, onDelete, onClose, validate, saveLabel = 'Save' }: {
  title: string; value: T; fields: FieldSpec<T>[]; onSave: (d: T) => void; onDelete?: () => void; onClose: () => void; validate?: (d: T) => string | null; saveLabel?: string;
}) {
  const s = useApp();
  const [d, setD] = useState<T>(() => structuredClone(value));
  const [err, setErr] = useState<Record<string, string>>({});
  const set = (patch: Partial<T>) => setD((p) => ({ ...p, ...patch }));
  const save = () => {
    const e: Record<string, string> = {};
    for (const f of fields) {
      if (f.show && !f.show(d)) continue;
      const v = (d as any)[f.key];
      if (f.required && (v == null || (typeof v === 'string' && !v.trim()))) e[f.key] = 'Required';
    }
    const custom = validate?.(d);
    if (custom) e._ = custom;
    setErr(e);
    if (Object.keys(e).length) return;
    const clean: any = { ...d };
    for (const f of fields) if (typeof clean[f.key] === 'string' && f.type !== 'textarea') clean[f.key] = clean[f.key].trim() || (f.required ? clean[f.key] : undefined);
    onSave(clean); onClose();
  };
  const sym = currencySymbol(s.finance.currency);
  return (
    <Sheet open onClose={onClose} title={title}>
      <form onSubmit={(e) => { e.preventDefault(); save(); }}>
        {fields.filter((f) => !f.show || f.show(d)).map((f) => {
          const v: any = (d as any)[f.key];
          const e = err[f.key];
          switch (f.type) {
            case 'text': case 'url': case 'date': case 'time':
              return <Field key={f.key} label={f.label} hint={f.hint} error={e}><input type={f.type === 'url' ? 'url' : f.type} value={v ?? ''} placeholder={f.placeholder} maxLength={f.type === 'text' ? 120 : undefined} onChange={(ev) => set({ [f.key]: ev.target.value || (f.type === 'text' ? '' : undefined) } as any)} /></Field>;
            case 'textarea':
              return <Field key={f.key} label={f.label} hint={f.hint} error={e}><textarea rows={3} value={v ?? ''} placeholder={f.placeholder} onChange={(ev) => set({ [f.key]: ev.target.value } as any)} /></Field>;
            case 'number':
              return <Field key={f.key} label={f.label} hint={f.hint} error={e}><NumberInput value={v} min={f.min} max={f.max} suffix={f.suffix} onChange={(n) => set({ [f.key]: n } as any)} /></Field>;
            case 'money':
              return <Field key={f.key} label={f.label} hint={f.hint} error={e}><NumberInput value={v} min={0} prefix={sym} onChange={(n) => set({ [f.key]: Math.round(n * 100) / 100 } as any)} /></Field>;
            case 'select':
              return <Field key={f.key} label={f.label} hint={f.hint} error={e}><select value={v ?? ''} onChange={(ev) => set({ [f.key]: ev.target.value || undefined } as any)}>{f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></Field>;
            case 'chips':
              return <Field group key={f.key} label={f.label} hint={f.hint} error={e}><Chips value={v} options={f.options} onChange={(x) => set({ [f.key]: x } as any)} /></Field>;
            case 'toggle':
              return <Toggle key={f.key} checked={!!v} onChange={(x) => set({ [f.key]: x } as any)} label={f.label} hint={f.hint} />;
            case 'rating':
              return <Field group key={f.key} label={f.label}><Stars value={v} onChange={(n) => set({ [f.key]: n || undefined } as any)} size={30} /></Field>;
            case 'photo':
              return <Field group key={f.key} label={f.label}><PhotoPicker value={v} onChange={(id) => set({ [f.key]: id } as any)} /></Field>;
            case 'color':
              return <Field group key={f.key} label={f.label}><ColorPicker value={v} onChange={(c) => set({ [f.key]: c } as any)} /></Field>;
            case 'emoji':
              return <Field group key={f.key} label={f.label}><EmojiPicker value={v} onChange={(c) => set({ [f.key]: c } as any)} /></Field>;
            case 'schedule':
              return <div key={f.key} className="py-1"><ScheduleEditor value={v} withTime={f.withTime} withEnd={f.withEnd} startLabel={f.startLabel} onChange={(sc) => set({ [f.key]: sc } as any)} /></div>;
            case 'alarm':
              return <div key={f.key} className="py-2"><AlarmEditor value={v} onChange={(a) => set({ [f.key]: a } as any)} /></div>;
            case 'custom':
              return <React.Fragment key={f.key}>{f.render(d, set)}</React.Fragment>;
          }
        })}
        {err._ && <p className="text-sm text-bad font-semibold mt-2" role="alert">{err._}</p>}
        <div className="flex gap-2 mt-5">
          {onDelete && <Button variant="danger" aria-label="Delete" onClick={() => askConfirm('Delete this? It can’t be undone.', () => { onDelete(); onClose(); })}><Trash2 size={18} /></Button>}
          <Button className="flex-1" onClick={onClose}>Cancel</Button>
          <Button type="submit" className="flex-1" variant="primary">{saveLabel}</Button>
        </div>
      </form>
    </Sheet>
  );
}
