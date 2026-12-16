// Settings that belong to one object live with that object (the ⚙ in its
// header). The same panels are also listed together in Settings → Settings
// for each area, so everything is findable in one place too.
import type { CategoryId, Settings } from '../core/types';
import { act, useApp } from '../store/store';
import * as A from '../core/actions';
import { CATEGORIES, TRACKERS } from './catalog';
import { usePersonal, setModulePref, MODULES, TRACKER_MODULE, isBuilt } from '../personal';
import { Card, Field, NumberInput, Section, Segmented, Toggle } from '../ui/kit';

const set = (p: Partial<Settings>) => act(A.updateSettings, p);
const CURRENCIES = ['USD', 'NGN', 'GBP', 'EUR', 'CAD', 'AUD', 'GHS', 'KES', 'ZAR', 'INR', 'JPY'];

function Water() {
  const st = useApp().settings;
  return (
    <div className="grid grid-cols-3 gap-2">
      <Field label="Daily goal"><NumberInput value={st.waterGoal} min={1} max={5000} onChange={(n) => set({ waterGoal: n })} /></Field>
      <Field label="Unit"><select value={st.waterUnit} onChange={(e) => set({ waterUnit: e.target.value as Settings['waterUnit'], waterStep: e.target.value === 'glass' ? 1 : e.target.value === 'ml' ? 250 : 8, waterGoal: e.target.value === 'glass' ? 8 : e.target.value === 'ml' ? 2000 : 64 })}><option value="glass">glasses</option><option value="ml">ml</option><option value="oz">oz</option></select></Field>
      <Field label="Per tap"><NumberInput value={st.waterStep} min={1} max={2000} onChange={(n) => set({ waterStep: n })} /></Field>
    </div>
  );
}
function Routines() {
  const st = useApp().settings;
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Morning check-in"><input type="time" value={st.morningTime} onChange={(e) => e.target.value && set({ morningTime: e.target.value })} /></Field>
        <Field label="Nightly check-in"><input type="time" value={st.nightTime} onChange={(e) => e.target.value && set({ nightTime: e.target.value })} /></Field>
      </div>
      <Toggle checked={st.checkInAlarms} onChange={(v) => set({ checkInAlarms: v })} label="Alarms for check-ins" hint="Doing your morning or evening routine counts, so it stops asking." />
      <Field label="When you say “not yet”, ask again after"><NumberInput value={st.defaultRetryMin} min={1} max={240} suffix="min" onChange={(n) => set({ defaultRetryMin: n })} /></Field>
      <Toggle checked={st.alarmSound} onChange={(v) => set({ alarmSound: v })} label="Alarm sound" />
    </>
  );
}
function Money() {
  const s = useApp();
  return (
    <>
      <Field label="Currency"><select value={s.finance.currency} onChange={(e) => act(A.updateFinance, { currency: e.target.value })}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></Field>
      <Field label="Safety buffer" hint="Kept out of “safe to spend”."><NumberInput value={s.finance.buffer} onChange={(buffer) => act(A.updateFinance, { buffer })} /></Field>
      <Field label="Next payday"><input type="date" value={s.finance.nextPayday ?? ''} onChange={(e) => act(A.updateFinance, { nextPayday: e.target.value || undefined })} /></Field>
      <Field label="Remind me about bills"><NumberInput value={s.settings.billRemindDays} min={0} max={30} suffix="days before" onChange={(n) => set({ billRemindDays: n })} /></Field>
    </>
  );
}
function Phone() {
  const st = useApp().settings;
  return (
    <div className="grid grid-cols-2 gap-3">
      <Field label="Awake from" hint="For when you’re free"><input type="time" value={st.availStart} onChange={(e) => e.target.value && set({ availStart: e.target.value })} /></Field>
      <Field label="Until"><input type="time" value={st.availEnd} onChange={(e) => e.target.value && set({ availEnd: e.target.value })} /></Field>
    </div>
  );
}
function Planner() {
  const st = useApp().settings;
  return (
    <>
      <Field label="Week starts"><Segmented value={String(st.weekStart) as '0' | '1'} onChange={(v) => set({ weekStart: Number(v) as 0 | 1 })} options={[{ value: '1', label: 'Monday' }, { value: '0', label: 'Sunday' }]} /></Field>
      <Field label="Time format"><Segmented value={st.timeFormat} onChange={(timeFormat) => set({ timeFormat })} options={[{ value: '12h', label: '12-hour' }, { value: '24h', label: '24-hour' }]} /></Field>
    </>
  );
}

const PANELS: Partial<Record<CategoryId, () => JSX.Element>> = { water: Water, routines: Routines, wallet: Money, shopping: Money, phone: Phone, planning: Planner };

// Display names that differ from the server's module catalogue (no calorie talk in the food log).
const LABEL: Record<string, [string, string]> = { meals: ['Food log', 'What you ate and when, with optional photos and notes. No counting.'] };

/** Turn the features inside one object on or off. */
function Features({ cat }: { cat: CategoryId }) {
  const P = usePersonal();
  const mods = [...new Set(TRACKERS.filter((t) => t.cat === cat).map((t) => TRACKER_MODULE[t.id]).filter((m): m is string => !!m && isBuilt(m)))];
  if (!mods.length) return null;
  return (
    <>
      {mods.map((m) => { const d = MODULES.find((x) => x.id === m); return <Toggle key={m} checked={P.enabled(m)} onChange={(v) => setModulePref(m, { enabled: v })} label={LABEL[m]?.[0] ?? d?.name ?? m} hint={LABEL[m]?.[1] ?? d?.description} />; })}
      <p className="text-xs text-muted">Switching something off hides it; nothing is deleted.</p>
    </>
  );
}

export function AreaSettings({ cat }: { cat: CategoryId }) {
  const Panel = PANELS[cat];
  return (
    <div className="space-y-3">
      {Panel && <Card><Panel /></Card>}
      <Card><div className="font-bold mb-1">Features in here</div><Features cat={cat} /></Card>
    </div>
  );
}

/** Settings → Settings for each area: every object's settings, one after another. */
export function AllAreaSettingsTracker() {
  return (
    <div>
      {CATEGORIES.map((c) => (
        <details key={c.id} className="mb-2 rounded-2xl border-2 border-line bg-surface">
          <summary className="cursor-pointer list-none flex items-center gap-3 p-3 min-h-14"><span className="text-xl" aria-hidden>{c.emoji}</span><span className="flex-1"><span className="font-bold block">{c.object}</span><span className="text-xs text-muted">{c.title}</span></span><span className="text-muted" aria-hidden>▾</span></summary>
          <div className="px-3 pb-3"><AreaSettings cat={c.id} /></div>
        </details>
      ))}
      <Section title=""><p className="text-xs text-muted px-1">You can also open these from the ⚙ at the top of each area.</p></Section>
    </div>
  );
}
