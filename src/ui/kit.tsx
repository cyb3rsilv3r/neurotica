// Neurotica component library. Every tracker builds from these.
import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { X, Check, Star, Camera, FlaskConical, Smartphone, ImageOff } from 'lucide-react';
import { useToasts, dismissToast } from '../store/store';
import { savePhoto, usePhoto } from '../services/photos';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'quiet'; size?: 'sm' | 'md' | 'lg'; block?: boolean };
export function Button({ variant = 'secondary', size = 'md', block, className, ...p }: BtnProps) {
  const v = {
    primary: 'bg-accent text-accentInk shadow-[0_3px_0_rgb(var(--ink)/.25)] hover:brightness-105',
    secondary: 'bg-surface text-ink border-2 border-line shadow-[0_2px_0_rgb(var(--line))] hover:bg-surface2',
    ghost: 'text-ink hover:bg-surface2',
    danger: 'bg-bad/10 text-bad border-2 border-bad/30',
    quiet: 'text-muted hover:text-ink',
  }[variant];
  const s = { sm: 'min-h-10 px-3 text-sm rounded-xl', md: 'min-h-12 px-4 rounded-2xl', lg: 'min-h-14 px-5 text-lg rounded-2xl' }[size];
  return <button type="button" {...p} className={cx('inline-flex items-center justify-center gap-2 font-bold transition active:translate-y-[1px] disabled:opacity-40 disabled:pointer-events-none select-none', v, s, block && 'w-full', className)} />;
}

export function Card({ className, children, onClick, style }: { className?: string; children: React.ReactNode; onClick?: () => void; style?: React.CSSProperties }) {
  const C: any = onClick ? 'button' : 'div';
  return <C type={onClick ? 'button' : undefined} onClick={onClick} style={style} className={cx('block w-full text-left rounded-3xl border-2 border-line bg-surface p-4 shadow-cozy', onClick && 'transition active:translate-y-[1px] hover:border-accent/50', className)}>{children}</C>;
}

export function Section({ title, action, children }: { title: React.ReactNode; action?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <section className="mt-6">
      <div className="flex items-center justify-between mb-2 px-1"><h2 className="text-[15px] font-semibold text-muted">{title}</h2>{action}</div>
      {children}
    </section>
  );
}

export function Sheet({ open, onClose, title, children, dismissable = true, z = 'z-[60]', wide }: { open: boolean; onClose: () => void; title?: React.ReactNode; children: React.ReactNode; dismissable?: boolean; z?: string; wide?: boolean }) {
  useEffect(() => {
    if (!open || !dismissable) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [open, dismissable, onClose]);
  if (!open) return null;
  return (
    <div className={cx('fixed inset-0 flex items-end md:items-center justify-center', z)} role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-[rgb(40_25_20/.45)] backdrop-blur-[2px]" onClick={dismissable ? onClose : undefined} />
      <div className={cx('relative w-full bg-bg border-2 border-line rounded-t-4xl md:rounded-4xl p-5 pb-6 safe-bottom animate-up overflow-y-auto no-scrollbar max-h-[90vh]', wide ? 'md:max-w-2xl' : 'md:max-w-lg')}>
        <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-line md:hidden" />
        {(title || dismissable) && (
          <div className="flex items-start justify-between gap-3 mb-3">
            <h2 className="text-xl font-semibold leading-snug">{title}</h2>
            {dismissable && <button aria-label="Close" onClick={onClose} className="p-2 -m-2 text-muted"><X size={22} /></button>}
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

export function Toggle({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: React.ReactNode; hint?: React.ReactNode; disabled?: boolean }) {
  return (
    <label className={cx('flex items-center justify-between gap-4 py-2.5', disabled && 'opacity-50')}>
      <span className="min-w-0"><span className="block font-semibold">{label}</span>{hint && <span className="block text-sm text-muted">{hint}</span>}</span>
      <button type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)} className={cx('relative h-8 w-14 shrink-0 rounded-full border-2 transition', checked ? 'bg-accent border-accent' : 'bg-surface2 border-line')}>
        <span className={cx('absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all', checked ? 'left-[26px]' : 'left-0.5')} />
      </button>
    </label>
  );
}

export function Field({ label, children, hint, error, group }: { label: React.ReactNode; children: React.ReactNode; hint?: React.ReactNode; error?: string | null; /** Holds buttons/chips: a <div role=group>, so tapping the label doesn't press the first button. */ group?: boolean }) {
  if (group) return (
    <div role="group" aria-label={typeof label === 'string' ? label : undefined} className="block py-1.5">
      <span className="block text-sm font-semibold text-muted mb-1">{label}</span>
      {children}
      {hint && !error && <span className="block text-xs text-muted mt-1">{hint}</span>}
      {error && <span className="block text-xs text-bad mt-1 font-semibold" role="alert">{error}</span>}
    </div>
  );
  return (
    <label className="block py-1.5">
      <span className="block text-sm font-semibold text-muted mb-1">{label}</span>
      {children}
      {hint && !error && <span className="block text-xs text-muted mt-1">{hint}</span>}
      {error && <span className="block text-xs text-bad mt-1 font-semibold" role="alert">{error}</span>}
    </label>
  );
}

export function NumberInput({ value, onChange, min = 0, max = 1e9, step = 1, suffix, prefix }: { value: number | undefined; onChange: (n: number) => void; min?: number; max?: number; step?: number; suffix?: string; prefix?: string }) {
  const [raw, setRaw] = useState(value == null ? '' : String(value));
  useEffect(() => setRaw(value == null ? '' : String(value)), [value]);
  const commit = (s: string) => { const n = Number(s.replace(/[^0-9.\-]/g, '')); if (s.trim() === '' || !Number.isFinite(n)) setRaw(value == null ? '' : String(value)); else onChange(Math.min(max, Math.max(min, n))); };
  return (
    <div className="relative">
      {prefix && <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted pointer-events-none">{prefix}</span>}
      <input inputMode="decimal" value={raw} onChange={(e) => setRaw(e.target.value)} onBlur={(e) => commit(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && commit((e.target as HTMLInputElement).value)} className={cx('tabular-nums', prefix && '!pl-8', suffix && '!pr-14')} />
      {suffix && <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted text-sm pointer-events-none">{suffix}</span>}
      <input type="hidden" data-step={step} />
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange, size = 'md' }: { value: T; options: { value: T; label: React.ReactNode }[]; onChange: (v: T) => void; size?: 'sm' | 'md' }) {
  return (
    <div className="flex p-1 rounded-2xl bg-surface2 border-2 border-line" role="tablist">
      {options.map((o) => <button key={o.value} type="button" role="tab" aria-selected={value === o.value} onClick={() => onChange(o.value)} className={cx('flex-1 rounded-xl font-bold transition', size === 'sm' ? 'h-8 text-xs' : 'h-10 text-sm', value === o.value ? 'bg-surface text-ink shadow' : 'text-muted')}>{o.label}</button>)}
    </div>
  );
}

export function Chips<T extends string | number>({ value, options, onChange, multi }: { value: T | T[] | null | undefined; options: { value: T; label: React.ReactNode }[]; onChange: (v: any) => void; multi?: boolean }) {
  const arr = (Array.isArray(value) ? value : []) as T[];
  const sel = (v: T) => (multi ? arr.includes(v) : value === v);
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button key={String(o.value)} type="button" aria-pressed={sel(o.value)} onClick={() => onChange(multi ? (sel(o.value) ? arr.filter((x) => x !== o.value) : [...arr, o.value]) : o.value)}
          className={cx('min-h-11 px-4 rounded-2xl border-2 font-semibold transition', sel(o.value) ? 'bg-accent text-accentInk border-accent' : 'bg-surface border-line')}>{o.label}</button>
      ))}
    </div>
  );
}

export function CheckCircle({ done, onClick, label, color, size = 30, hit }: { done: boolean; onClick: () => void; label: string; color?: string; size?: number; /** Bigger invisible touch area around a small circle. */ hit?: number }) {
  const pad = hit && hit > size ? (hit - size) / 2 : 0;
  return (
    <button type="button" role="checkbox" aria-checked={done} aria-label={label} onClick={onClick} className="shrink-0 grid place-items-center" style={pad ? { padding: pad, margin: -pad } : undefined}>
      <span className={cx('rounded-full grid place-items-center transition active:scale-90', size < 22 ? 'border-2' : 'border-[2.5px]', done ? 'text-white' : 'bg-surface')} style={{ width: size, height: size, borderColor: color ?? 'rgb(var(--accent))', background: done ? color ?? 'rgb(var(--accent))' : undefined }}>
        {done && <Check size={size * 0.6} strokeWidth={3.5} />}
      </span>
    </button>
  );
}

export function Bar({ value, color }: { value: number; color?: string }) {
  return <div className="h-2.5 rounded-full bg-surface2 border border-line overflow-hidden" role="progressbar" aria-valuenow={Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100}><div className="h-full rounded-full transition-all duration-500" style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%`, background: color ?? 'rgb(var(--accent))' }} /></div>;
}

export function Badge({ children, tone = 'muted', className }: { children: React.ReactNode; tone?: 'muted' | 'accent' | 'good' | 'warn' | 'bad'; className?: string }) {
  const t = { muted: 'bg-surface2 text-muted border-line', accent: 'bg-accent/15 text-accent border-accent/30', good: 'bg-good/15 text-good border-good/30', warn: 'bg-warn/15 text-warn border-warn/30', bad: 'bg-bad/15 text-bad border-bad/30' }[tone];
  return <span className={cx('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-bold whitespace-nowrap', t, className)}>{children}</span>;
}
export const SimTag = () => <Badge tone="warn"><FlaskConical size={11} /> Simulated</Badge>;
export const NativeTag = ({ label = 'Needs Android app' }: { label?: string }) => <Badge><Smartphone size={11} /> {label}</Badge>;

export function Empty({ icon, title, body, action }: { icon?: React.ReactNode; title: string; body?: string; action?: React.ReactNode }) {
  return <div className="text-center py-8 px-4 rounded-3xl border-2 border-dashed border-line"><div className="text-4xl mb-2">{icon}</div><p className="font-bold">{title}</p>{body && <p className="text-sm text-muted mt-1">{body}</p>}{action && <div className="mt-4">{action}</div>}</div>;
}

export function Stat({ label, value, sub, color }: { label: string; value: React.ReactNode; sub?: React.ReactNode; color?: string }) {
  return <div className="rounded-2xl bg-surface border-2 border-line p-3"><div className="text-xs font-semibold text-muted">{label}</div><div className="text-2xl font-display font-semibold mt-0.5 tabular-nums" style={{ color }}>{value}</div>{sub && <div className="text-xs text-muted mt-0.5">{sub}</div>}</div>;
}

export function Stars({ value, onChange, size = 24 }: { value?: number; onChange?: (n: number) => void; size?: number }) {
  return (
    <div className="flex gap-0.5" role={onChange ? 'radiogroup' : undefined} aria-label={`${value ?? 0} of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => {
        const on = (value ?? 0) >= n;
        const C: any = onChange ? 'button' : 'span';
        return <C key={n} type={onChange ? 'button' : undefined} aria-label={onChange ? `${n} star${n > 1 ? 's' : ''}` : undefined} onClick={onChange ? () => onChange(value === n ? 0 : n) : undefined} className={cx(onChange && 'p-0.5')}><Star size={size} className={on ? 'text-warn' : 'text-line'} fill={on ? 'currentColor' : 'none'} /></C>;
      })}
    </div>
  );
}

export function Photo({ id, className, alt = '' }: { id?: string; className?: string; alt?: string }) {
  const src = usePhoto(id);
  if (!id) return null;
  return src ? <img src={src} alt={alt} className={cx('object-cover', className)} /> : <div className={cx('grid place-items-center bg-surface2 text-muted', className)}><ImageOff size={20} /></div>;
}

export function PhotoPicker({ value, onChange, label = 'Add photo' }: { value?: string; onChange: (id: string | undefined) => void; label?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex items-center gap-3">
      {value ? <Photo id={value} className="h-20 w-20 rounded-2xl border-2 border-line" /> : <div className="h-20 w-20 rounded-2xl border-2 border-dashed border-line grid place-items-center text-muted"><Camera size={22} /></div>}
      <div className="flex flex-col gap-1.5">
        <Button size="sm" disabled={busy} onClick={() => ref.current?.click()}><Camera size={15} /> {busy ? 'Saving…' : value ? 'Replace' : label}</Button>
        {value && <Button size="sm" variant="quiet" onClick={() => onChange(undefined)}>Remove</Button>}
      </div>
      <input ref={ref} type="file" accept="image/*" capture="environment" className="hidden" onChange={async (e) => {
        const f = e.target.files?.[0]; e.target.value = '';
        if (!f) return;
        setBusy(true);
        try { onChange(await savePhoto(f)); } catch { alertToast('Couldn’t read that photo.'); } finally { setBusy(false); }
      }} />
    </div>
  );
}
let alertToast: (t: string) => void = () => {};
export function setPhotoErrorHandler(fn: (t: string) => void) { alertToast = fn; }

export function Toasts() {
  const toasts = useToasts();
  return (
    <div className="fixed z-[95] inset-x-0 top-0 safe-top pointer-events-none flex flex-col items-center gap-2 px-4 pt-3" aria-live="polite">
      {toasts.map((t) => <div key={t.id} className={cx('pointer-events-auto max-w-md w-full rounded-2xl px-4 py-3 font-semibold shadow-cozy border-2 animate-up', t.tone === 'bad' ? 'bg-[#fbe3e0] border-bad/40 text-[#7a2a2a]' : t.tone === 'warn' ? 'bg-[#fbeed8] border-warn/40 text-[#6b4510]' : t.tone === 'good' ? 'bg-[#e6f1df] border-good/40 text-[#2f4f25]' : 'bg-surface border-line', t.action && 'flex items-center gap-3')}><span className="flex-1">{t.text}</span>{t.action && <button type="button" onClick={() => { t.action!.run(); dismissToast(t.id); }} className="shrink-0 rounded-full border-2 border-current px-3 min-h-9 text-sm font-bold">{t.action.label}</button>}</div>)}
    </div>
  );
}

// ── in-app confirm (native confirm() is blocked in some WebViews) ──
type Req = { message: string; resolve: (ok: boolean) => void } | null;
let req: Req = null; const cl = new Set<() => void>(); const cemit = () => cl.forEach((l) => l());
export function askConfirm(message: string, onYes: () => void) { req?.resolve(false); req = { message, resolve: (ok) => { req = null; cemit(); if (ok) onYes(); } }; cemit(); }
export function ConfirmHost() {
  const r = useSyncExternalStore((cb) => { cl.add(cb); return () => cl.delete(cb); }, () => req);
  if (!r) return null;
  return (
    <Sheet open onClose={() => r.resolve(false)} title="Are you sure?" z="z-[90]">
      <p>{r.message}</p>
      <div className="grid grid-cols-2 gap-2 mt-5"><Button onClick={() => r.resolve(false)}>Cancel</Button><Button variant="danger" onClick={() => r.resolve(true)}>Yes</Button></div>
    </Sheet>
  );
}
