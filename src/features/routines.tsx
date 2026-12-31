// Alarm Clock — routines & accountability trackers.
import { leftovers, rollToTomorrow, backToInbox } from '../planner/model';
import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Star, Play, Pause, Square, Plus, CalendarArrowUp } from 'lucide-react';
import type { AppState, DayColor, Habit, MorningPlan, Routine, RoutineStep } from '../core/types';
import { act, toast, useApp, useNow } from '../store/store';
import * as A from '../core/actions';
import { agendaFor, findEntry, type Entry } from '../core/agenda';
import type { HHMM } from '../core/types';
import { addDays, dateKey, daysInMonth, fmtDate, fmtDuration, fmtTime, MIN } from '../core/time';
import { describeRec, occursOn } from '../core/schedule';
import { habitStreak, stepDone } from '../core/derive';
import { ringing } from '../core/engine';
import { uid } from '../core/ids';
import { Badge, Bar, Button, Card, CheckCircle, Chips, Empty, Field, NativeTag, Section, Sheet, Toggle, cx } from '../ui/kit';
import { FormSheet, type FieldSpec } from '../ui/forms';
import { AddButton, DateNav, EntryList, EntryRow, ListCard, Row } from './shared';
import { useToday } from './planning';

// ── Morning check-in ────────────────────────────────────────
export function MorningTracker() {
  const s = useApp();
  const today = useToday();
  const saved = s.morning[today];
  const plan: MorningPlan = saved ?? { date: today, priorities: [], order: [], deferred: [] };
  const save = (p: Partial<MorningPlan>) => act(A.saveMorning, { ...plan, ...p });
  const entries = agendaFor(s, today, today);
  const ordered = [...entries].sort((a, b) => idx(plan.order, a.key) - idx(plan.order, b.key));
  const undated = s.tasks.filter((t) => !t.due && (!t.repeat || t.repeat.kind === 'none') && !s.completions[`task:${t.id}@once`]);
  const [quick, setQuick] = useState('');
  const move = (key: string, d: -1 | 1) => {
    const keys = ordered.map((e) => e.key); const i = keys.indexOf(key); const j = i + d;
    if (j < 0 || j >= keys.length) return; [keys[i], keys[j]] = [keys[j], keys[i]]; save({ order: keys });
  };
  const star = (key: string) => save({ priorities: plan.priorities.includes(key) ? plan.priorities.filter((k) => k !== key) : [...plan.priorities, key].slice(-3) });
  const morningRoutine = s.routines.find((r) => r.category === 'morning' && r.active && occursOn(r.schedule, today));
  return (
    <div>
      {saved?.completedAt && <Card className="mb-4 !bg-good/10 !border-good/40"><b>Day planned ✓</b> <span className="text-muted text-sm">You can keep adjusting anytime.</span></Card>}
      <Section title="How’s your energy?">
        <Chips value={plan.energy} onChange={(energy: number) => save({ energy })} options={[1, 2, 3, 4, 5].map((n) => ({ value: n, label: ['🪫 Low', '😴 Meh', '🙂 Okay', '⚡ Good', '🚀 Great'][n - 1] }))} />
        {plan.energy && plan.energy <= 2 && <p className="text-sm text-muted mt-2">Low-energy day. Star the essentials and push the rest to tomorrow. That’s planning, not failing.</p>}
      </Section>
      <Section title={`Today’s lineup · ${entries.length}`}>
        <p className="text-xs text-muted mb-2 px-1">★ up to 3 priorities · arrows to reorder · 📅 push a to-do to tomorrow</p>
        {ordered.length ? (
          <div className="rounded-3xl border-2 border-line bg-surface px-3 py-1 divide-y-2 divide-line/60">
            {ordered.map((e, i) => (
              <div key={e.key} className="flex items-center gap-1.5">
                <div className="flex-1 min-w-0"><EntryRow e={e} compact /></div>
                <button aria-label={`Prioritise ${e.title}`} aria-pressed={plan.priorities.includes(e.key)} onClick={() => star(e.key)} className="p-1.5"><Star size={20} className={plan.priorities.includes(e.key) ? 'text-warn' : 'text-line'} fill={plan.priorities.includes(e.key) ? 'currentColor' : 'none'} /></button>
                {e.src === 'task' && !e.done && <button aria-label={`Move ${e.title} to tomorrow`} onClick={() => act(A.deferEntry, e)} className="p-1.5 text-muted"><CalendarArrowUp size={18} /></button>}
                <div className="flex flex-col"><button aria-label="Move up" disabled={i === 0} onClick={() => move(e.key, -1)} className="text-muted disabled:opacity-20"><ArrowUp size={15} /></button><button aria-label="Move down" disabled={i === ordered.length - 1} onClick={() => move(e.key, 1)} className="text-muted disabled:opacity-20"><ArrowDown size={15} /></button></div>
              </div>
            ))}
          </div>
        ) : <Empty icon="🌤️" title="Nothing scheduled today" />}
      </Section>
      {undated.length > 0 && (
        <Section title="Undated to-dos">
          <ListCard>{undated.slice(0, 8).map((t) => <Row key={t.id} title={t.title} sub={t.priority === 'high' ? 'High priority' : undefined} right={<Button size="sm" onClick={() => act(A.upsert, 'tasks', { ...t, due: today })}>Do today</Button>} />)}</ListCard>
        </Section>
      )}
      <Section title="Add something for today">
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (!quick.trim()) return; act(A.upsert, 'tasks', { id: uid('tk'), title: quick.trim(), kind: 'todo', priority: 'medium', due: today, subtasks: [], createdAt: Date.now() }); setQuick(''); }}>
          <input value={quick} onChange={(e) => setQuick(e.target.value)} placeholder="e.g. Email professor" aria-label="New task for today" /><Button type="submit" aria-label="Add"><Plus size={18} /></Button>
        </form>
      </Section>
      <Section title="Your top 3">
        <Card>{plan.priorities.length ? plan.priorities.map((k, i) => <div key={k} className="py-1 font-semibold">{i + 1}. {entries.find((e) => e.key === k)?.title ?? 'Moved'}</div>) : <p className="text-muted text-sm">Star up to three things above.</p>}</Card>
      </Section>
      <Field label="Note to self (optional)"><textarea rows={2} value={plan.note ?? ''} onChange={(e) => save({ note: e.target.value })} placeholder="What would make today feel good?" /></Field>
      <div className="grid gap-2 mt-4">
        <Button size="lg" variant="primary" onClick={() => { save({ completedAt: Date.now(), order: ordered.map((e) => e.key) }); if (morningRoutine) act(A.go, { view: 'tracker', cat: 'routines', tracker: 'run', param: `routine:${morningRoutine.id}@${today}` }); }}>{morningRoutine ? `Start my day: ${morningRoutine.name}` : 'Start my day'}</Button>
      </div>
    </div>
  );
}
const idx = (arr: string[], k: string) => { const i = arr.indexOf(k); return i < 0 ? 999 : i; };

// ── Nightly check-in ────────────────────────────────────────
/** Unfinished one-off tasks: roll them forward or put them back, so nothing silently piles up. */
function Leftovers() {
  const s = useApp(); const today = useToday();
  const left = leftovers(s, today);
  if (!left.length) return null;
  const ids = left.map((t) => t.id);
  return (
    <Card className="mb-4">
      <div className="font-bold">Didn’t get to {left.length === 1 ? 'this' : `these ${left.length}`}? That’s fine.</div>
      <ul className="text-sm mt-1 space-y-0.5">{left.map((t) => <li key={t.id}>• {t.title}</li>)}</ul>
      <div className="grid grid-cols-2 gap-2 mt-3">
        <Button variant="primary" onClick={() => { act((st: AppState) => rollToTomorrow(st, ids, today)); toast(`Moved ${ids.length} to tomorrow`, 'good'); }}>Move to tomorrow</Button>
        <Button onClick={() => { act((st: AppState) => backToInbox(st, ids)); toast('Back in your inbox', 'good'); }}>Back to inbox</Button>
      </div>
    </Card>
  );
}

export function NightTracker() {
  const s = useApp();
  const today = useToday();
  const entries = agendaFor(s, today, today);
  const done = entries.filter((e) => e.done).length;
  const n = s.night[today];
  const [text, setText] = useState(s.journal[today]?.text ?? '');
  return (
    <div>
      {n?.completedAt && <Card className="mb-4 !bg-good/10 !border-good/40"><b>Day closed ✓</b> <span className="text-muted text-sm">Sleep well.</span></Card>}
      <Leftovers />
      <Section title={`What got done? · ${done}/${entries.length}`}>
        <Bar value={entries.length ? done / entries.length : 0} />
        <div className="mt-3"><EntryList entries={entries} empty={<Empty icon="🌙" title="Nothing was scheduled today" />} /></div>
        <p className="text-xs text-muted mt-2 px-1">Ticking here updates the item everywhere: calendar, meds, bills, plants.</p>
      </Section>
      <Section title="Journal (optional)">
        <textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} onBlur={() => act(A.saveJournal, today, text)} placeholder="How did today go?" aria-label="Journal entry" />
      </Section>
      <Section title="Colour of the day">
        <ColorChooser date={today} />
      </Section>
      <Button block size="lg" variant="primary" className="mt-5" onClick={() => { act(A.saveJournal, today, text); act(A.saveNight, { date: today, completedAt: Date.now() }); const r = s.routines.find((x) => x.category === 'evening' && x.active && occursOn(x.schedule, today)); if (r && !s.completions[`routine:${r.id}@${today}`]) act(A.go, { view: 'tracker', cat: 'routines', tracker: 'run', param: `routine:${r.id}@${today}` }); }}>Close out the day</Button>
    </div>
  );
}

export function ColorChooser({ date }: { date: string }) {
  const s = useApp();
  const cur = s.colorOfDay[date];
  return (
    <div className="grid grid-cols-2 gap-2">
      {s.dayColors.map((c) => (
        <button key={c.id} aria-pressed={cur === c.id} onClick={() => act(A.setColorOfDay, date, cur === c.id ? null : c.id)} className={cx('flex items-center gap-2 rounded-2xl border-2 p-2 text-left font-semibold', cur === c.id ? 'border-ink bg-surface' : 'border-line bg-surface')}>
          <span className="h-8 w-8 shrink-0 rounded-xl" style={{ background: c.hex }} /><span className="truncate">{c.meaning || 'No meaning yet'}</span>
        </button>
      ))}
    </div>
  );
}

// ── Routines (shared with Mirror → skincare) ────────────────
export const newRoutine = (category: Routine['category'], today: string): Routine => ({ id: uid('rt'), name: '', icon: category.startsWith('skincare') ? '🧴' : '✨', color: '#9d8bd1', category, schedule: { start: today, time: category === 'skincare-pm' || category === 'evening' ? '21:30' : '08:00', rec: { kind: 'weekly', days: [0, 1, 2, 3, 4, 5, 6] } }, steps: [], active: true });

export function StepsEditor({ value, onChange, skincare }: { value: RoutineStep[]; onChange: (v: RoutineStep[]) => void; skincare: boolean }) {
  const s = useApp();
  const [t, setT] = useState('');
  const add = () => { if (t.trim()) { onChange([...value, { id: uid('st'), title: t.trim() }]); setT(''); } };
  const mv = (i: number, d: number) => { const v = [...value]; const j = i + d; if (j < 0 || j >= v.length) return; [v[i], v[j]] = [v[j], v[i]]; onChange(v); };
  return (
    <Field label="Steps">
      <div className="space-y-2">
        {value.map((st, i) => (
          <div key={st.id} className="rounded-2xl border-2 border-line bg-surface p-2">
            <div className="flex gap-1 items-center">
              <input value={st.title} onChange={(e) => onChange(value.map((x) => (x.id === st.id ? { ...x, title: e.target.value } : x)))} aria-label={`Step ${i + 1}`} className="!py-2" />
              <button type="button" aria-label="Up" onClick={() => mv(i, -1)} className="p-1 text-muted"><ArrowUp size={16} /></button>
              <button type="button" aria-label="Down" onClick={() => mv(i, 1)} className="p-1 text-muted"><ArrowDown size={16} /></button>
              <button type="button" aria-label="Remove" onClick={() => onChange(value.filter((x) => x.id !== st.id))} className="p-1 text-bad">×</button>
            </div>
            <div className="flex gap-2 mt-1.5 items-center flex-wrap">
              <label className="flex items-center gap-1 text-xs font-semibold"><input type="number" min={0} max={600} value={st.minutes ?? ''} placeholder="min" onChange={(e) => onChange(value.map((x) => (x.id === st.id ? { ...x, minutes: e.target.value === '' ? undefined : Number(e.target.value) } : x)))} className="!w-16 !py-1 !text-sm" aria-label={`Minutes for step ${i + 1}`} /> min</label>
              <label className="flex items-center gap-1 text-xs font-semibold"><input type="checkbox" checked={!!st.optional} onChange={(e) => onChange(value.map((x) => (x.id === st.id ? { ...x, optional: e.target.checked || undefined } : x)))} /> Optional</label>
              {s.meds.length > 0 && <select value={st.medId ?? ''} onChange={(e) => onChange(value.map((x) => (x.id === st.id ? { ...x, medId: e.target.value || undefined } : x)))} className="!py-1.5 !text-sm" aria-label="Link medication"><option value="">No medication link</option>{s.meds.map((m) => <option key={m.id} value={m.id}>💊 {m.name}</option>)}</select>}
              {skincare && s.products.length > 0 && <select value={st.productId ?? ''} onChange={(e) => onChange(value.map((x) => (x.id === st.id ? { ...x, productId: e.target.value || undefined } : x)))} className="!py-1.5 !text-sm" aria-label="Link product"><option value="">No product</option>{s.products.filter((p) => !p.finished).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>}
            </div>
          </div>
        ))}
        {skincare && s.products.some((p) => !p.finished && !value.some((x) => x.productId === p.id)) && (
          <div>
            <p className="text-xs font-bold text-muted mb-1">Add from your products (in the order you apply them):</p>
            <div className="flex flex-wrap gap-1.5">{s.products.filter((p) => !p.finished && !value.some((x) => x.productId === p.id)).map((p) => (
              <button key={p.id} type="button" onClick={() => onChange([...value, { id: uid('st'), title: `${p.type}: ${p.name}`, productId: p.id }])} className={cx('rounded-full border-2 px-2.5 min-h-9 text-xs font-semibold bg-surface', p.stock === 'empty' ? 'border-bad/40 text-muted' : 'border-line')}>+ {p.name}{p.stock === 'empty' ? ' (empty)' : ''}</button>
            ))}</div>
          </div>
        )}
        <div className="flex gap-2"><input value={t} onChange={(e) => setT(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} placeholder="Add a step" /><Button onClick={add} aria-label="Add step"><Plus size={18} /></Button></div>
        {s.meds.length > 0 && <p className="text-xs text-muted">Link a medication and ticking that step logs the dose in your Medication tracker.</p>}
      </div>
    </Field>
  );
}

export function routineFields(skincare: boolean): FieldSpec<Routine>[] {
  return [
    { key: 'name', label: 'Name', type: 'text', required: true },
    { key: 'icon', label: 'Icon', type: 'emoji' },
    { key: 'color', label: 'Colour', type: 'color' },
    { key: 'category', label: 'Kind', type: 'chips', options: skincare ? [{ value: 'skincare-am', label: '☀️ Morning' }, { value: 'skincare-pm', label: '🌙 Evening' }, { value: 'skincare-special', label: '✨ Special (exfoliate, mask, recovery…)' }] : [{ value: 'general', label: 'General' }, { value: 'morning', label: 'Morning' }, { value: 'evening', label: 'Evening' }] },
    { key: 'schedule', label: 'When', type: 'schedule' },
    { key: 'steps', label: 'Steps', type: 'custom', render: (d, set) => <StepsEditor value={d.steps} skincare={skincare} onChange={(steps) => set({ steps })} /> },
    { key: 'alarm', label: 'Alarm', type: 'alarm' },
    { key: 'active', label: 'Active', type: 'toggle', hint: 'Off = paused (hidden from the calendar).' },
  ];
}

export function RoutineList({ skincare, param }: { skincare: boolean; param?: string }) {
  const s = useApp();
  const today = useToday();
  const [edit, setEdit] = useState<Routine | null>(() => (param && s.routines.find((r) => r.id === param)) || null);
  const list = s.routines.filter((r) => r.category !== 'prep' && r.category.startsWith('skincare') === skincare);
  return (
    <div>
      <div className="space-y-3">
        {list.map((r) => {
          const key = `routine:${r.id}@${today}`;
          const todayOn = r.active && occursOn(r.schedule, today);
          const n = r.steps.filter((st) => stepDone(s, r, key, st.id)).length;
          return (
            <Card key={r.id} className={cx(!r.active && 'opacity-60')}>
              <div className="flex items-center gap-3">
                <button onClick={() => setEdit(r)} className="h-12 w-12 shrink-0 rounded-2xl grid place-items-center text-2xl" style={{ background: r.color + '33' }} aria-label={`Edit ${r.name}`}>{r.icon}</button>
                <button onClick={() => setEdit(r)} className="flex-1 min-w-0 text-left">
                  <div className="font-bold">{r.name} {!r.active && <Badge>Paused</Badge>}</div>
                  <div className="text-xs text-muted">{r.schedule.time ? fmtTime(r.schedule.time, s.settings.timeFormat) + ' · ' : ''}{describeRec(r.schedule.rec)} · {r.steps.length} steps{r.alarm?.enabled ? ' · ⏰' : ''}</div>
                </button>
                {todayOn && (s.completions[key] ? <Badge tone="good">Done</Badge> : <Button size="sm" variant="primary" onClick={() => act(A.go, { view: 'tracker', cat: skincare ? 'mirror' : 'routines', tracker: 'run', param: key })}><Play size={14} /> {n ? `${n}/${r.steps.length}` : 'Start'}</Button>)}
              </div>
              <History routine={r} today={today} />
            </Card>
          );
        })}
        {!list.length && <Empty icon={skincare ? '🧴' : '🔁'} title="No routines yet" body={skincare ? 'Try a morning and an evening routine, plus special ones like exfoliating on Tuesdays and Fridays.' : undefined} />}
      </div>
      <AddButton onClick={() => setEdit(newRoutine(skincare ? 'skincare-am' : 'general', today))}>{skincare ? 'Add skincare routine' : 'Add routine'}</AddButton>
      {edit && <FormSheet title={edit.name || 'New routine'} value={edit} fields={routineFields(skincare)} validate={(r) => (r.steps.length ? null : 'Add at least one step.')} onClose={() => setEdit(null)} onSave={(r) => act(A.upsert, 'routines', r)} onDelete={s.routines.some((r) => r.id === edit.id) ? () => act(A.remove, 'routines', edit.id) : undefined} />}
    </div>
  );
}
/** Last two weeks at a glance: filled = done, ring = scheduled but missed, blank = not scheduled. */
function History({ routine: r, today }: { routine: Routine; today: string }) {
  const s = useApp();
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13));
  const on = days.filter((d) => occursOn(r.schedule, d) && d <= today);
  if (!on.length) return null;
  const done = on.filter((d) => s.completions[`routine:${r.id}@${d}`]).length;
  return (
    <div className="mt-2.5 flex items-center gap-2">
      <div className="flex gap-1 flex-1" aria-label={`Done ${done} of ${on.length} times in the last two weeks`}>
        {days.map((d) => { const sch = occursOn(r.schedule, d); const ok = !!s.completions[`routine:${r.id}@${d}`]; return <span key={d} title={fmtDate(d)} className="h-2.5 flex-1 rounded-full" style={{ background: ok ? r.color : 'transparent', border: sch && d <= today && !ok ? `1.5px solid ${r.color}66` : sch ? `1.5px dashed ${r.color}33` : '1.5px solid transparent' }} />; })}
      </div>
      <span className="text-[11px] text-muted font-bold tabular-nums">{done}/{on.length}</span>
    </div>
  );
}
export const RoutinesTracker = ({ param }: { param?: string }) => <RoutineList skincare={false} param={param} />;

export function RoutineRunner({ param }: { param?: string }) {
  const s = useApp();
  const today = useToday();
  const key = param ?? '';
  const r = s.routines.find((x) => key.startsWith(`routine:${x.id}@`));
  useEffect(() => { if (key) act(A.startRun, key); }, [key]); // starts the clock for learning real step times
  if (!r) return <Empty icon="🤷" title="Routine not found" />;
  const done = r.steps.filter((st) => stepDone(s, r, key, st.id)).length;
  const complete = !!s.completions[key];
  const e = findEntry(s, key, today);
  return (
    <div>
      <Card style={{ borderColor: r.color }}>
        <div className="flex items-center gap-3"><span className="text-4xl">{r.icon}</span><div><h2 className="text-2xl font-semibold">{r.name}</h2><p className="text-sm text-muted">{fmtDate(key.slice(key.lastIndexOf('@') + 1), { weekday: 'long', month: 'short', day: 'numeric' })}</p></div></div>
        <div className="mt-3"><Bar value={done / Math.max(1, r.steps.length)} color={r.color} /></div>
        <p className="text-sm text-muted mt-1">{done} of {r.steps.length} steps</p>
      </Card>
      <div className="mt-4 rounded-3xl border-2 border-line bg-surface px-4 py-1 divide-y-2 divide-line/60">
        {r.steps.map((st, i) => {
          const d = stepDone(s, r, key, st.id);
          const med = st.medId ? s.meds.find((m) => m.id === st.medId) : undefined;
          const prod = st.productId ? s.products.find((p) => p.id === st.productId) : undefined;
          return (
            <div key={st.id} className="flex items-center gap-3 py-3">
              <CheckCircle size={34} done={d} color={r.color} label={`${d ? 'Undo' : 'Done'}: ${st.title}`} onClick={() => act(A.toggleStep, key, st.id)} />
              <div className="flex-1"><div className={cx('font-bold text-lg', d && 'line-through text-muted')}>{i + 1}. {st.title}</div>{(med || prod) && <div className="text-xs text-muted">{med && `💊 logs ${med.name}`}{prod && `🧴 ${prod.name}`}</div>}</div>
            </div>
          );
        })}
      </div>
      {complete ? <Card className="mt-4 text-center !bg-good/10 !border-good/40"><p className="text-2xl">🎉</p><p className="font-bold">Routine done. It’s checked off everywhere.</p></Card>
        : e && <Button block className="mt-4" onClick={() => act(A.toggleEntry, e, true)}>Mark whole routine done</Button>}
    </div>
  );
}

// ── Habits ──────────────────────────────────────────────────
/** Everyday time slots people often want on their timeline. */
const MEALS: { name: string; icon: string; color: string; time: HHMM; end: HHMM; days?: number[] }[] = [
  { name: 'Breakfast', icon: '🍳', color: '#e0a458', time: '08:00', end: '08:30' },
  { name: 'Lunch', icon: '🥪', color: '#8ab17d', time: '12:30', end: '13:00' },
  { name: 'Dinner', icon: '🍝', color: '#c96f7b', time: '18:30', end: '19:15' },
  { name: 'Meal prep', icon: '🥗', color: '#5f9ea6', time: '16:00', end: '17:00', days: [0] },
];

export function HabitsTracker() {
  const s = useApp();
  const today = useToday();
  const [edit, setEdit] = useState<Habit | null>(null);
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  return (
    <div>
      <div className="space-y-3">
        {s.habits.filter((h) => !h.archived).map((h) => (
          <Card key={h.id}>
            <div className="flex items-center justify-between gap-2">
              <button onClick={() => setEdit(h)} className="text-left min-w-0"><div className="font-bold truncate">{h.icon} {h.name}</div><div className="text-xs text-muted">{describeRec(h.schedule.rec)}{h.schedule.time ? ` · ${fmtTime(h.schedule.time, s.settings.timeFormat)}${h.schedule.endTime ? `–${fmtTime(h.schedule.endTime, s.settings.timeFormat)}` : ''}` : ''} · 🔥 {habitStreak(s, h, today)} streak</div></button>
            </div>
            <div className="grid grid-cols-7 gap-1.5 mt-3">
              {days.map((d) => {
                const on = occursOn(h.schedule, d);
                const k = `habit:${h.id}@${d}`;
                const done = !!s.completions[k];
                return (
                  <div key={d} className="flex flex-col items-center gap-1">
                    <span className="text-[10px] font-bold text-muted">{fmtDate(d, { weekday: 'narrow' })}</span>
                    {on ? <CheckCircle size={32} done={done} color={h.color} label={`${h.name} ${fmtDate(d)}`} onClick={() => act(A.toggleKey, k, !done)} /> : <span className="h-8 w-8 rounded-full bg-surface2" aria-hidden />}
                  </div>
                );
              })}
            </div>
          </Card>
        ))}
        {!s.habits.length && <Empty icon="🌱" title="No habits yet" />}
      </div>
      <div className="mt-4">
        <div className="text-xs font-bold uppercase tracking-wide text-muted mb-1.5">Quick add (with a time slot on your timeline)</div>
        <div className="flex flex-wrap gap-1.5">
          {MEALS.filter((m) => !s.habits.some((h) => !h.archived && h.name === m.name)).map((m) => (
            <button key={m.name} type="button" onClick={() => setEdit({ id: uid('hb'), name: m.name, icon: m.icon, color: m.color, schedule: { start: today, time: m.time, endTime: m.end, rec: m.days ? { kind: 'weekly', days: m.days } : { kind: 'weekly', days: [0, 1, 2, 3, 4, 5, 6] } } })} className="rounded-full border-2 border-line bg-surface px-3 min-h-10 text-sm font-semibold">{m.icon} {m.name} <span className="font-normal text-muted">{fmtTime(m.time, s.settings.timeFormat)}</span></button>
          ))}
        </div>
      </div>
      <AddButton onClick={() => setEdit({ id: uid('hb'), name: '', icon: '✨', color: '#8ab17d', schedule: { start: today, rec: { kind: 'weekly', days: [0, 1, 2, 3, 4, 5, 6] } } })}>Add habit</AddButton>
      {edit && <FormSheet title="Habit" value={edit} fields={[
        { key: 'name', label: 'Habit', type: 'text', required: true }, { key: 'icon', label: 'Icon', type: 'emoji' }, { key: 'color', label: 'Colour', type: 'color' },
        { key: 'schedule', label: 'When', type: 'schedule', withEnd: true }, { key: 'alarm', label: 'Alarm', type: 'alarm' }, { key: 'archived', label: 'Archived', type: 'toggle' },
      ]} onClose={() => setEdit(null)} onSave={(h) => act(A.upsert, 'habits', h)} onDelete={s.habits.some((h) => h.id === edit.id) ? () => act(A.remove, 'habits', edit.id) : undefined} />}
    </div>
  );
}

// ── Accountability alarms overview ──────────────────────────
export function AlarmsTracker() {
  const s = useApp();
  const now = useNow(1000);
  const today = dateKey(now);
  const ring = ringing(s, now);
  const withAlarms: Entry[] = [];
  for (let i = 0; i < 7; i++) for (const e of agendaFor(s, addDays(today, i), today)) if (e.alarm?.enabled && !withAlarms.some((x) => x.id === e.id && x.src === e.src)) withAlarms.push(e);
  const pending = Object.values(s.alarms).filter((a) => a.nextRingAt > now);
  return (
    <div>
      <Card className="!bg-warn/10 !border-warn/40 text-sm">
        <b>How alarms work:</b> at the set time an alarm rings and stays on screen until you answer <b>“Yes, I did it”</b> or <b>“No, I didn’t”</b>. “No” silences it and it rings again after that item’s retry interval.
        <div className="mt-2 flex flex-wrap gap-2 items-center"><NativeTag /> <span className="text-muted">In the browser it can only ring while Neurotica is open. Ringing with the app closed and on the lock screen needs the Android app.</span></div>
      </Card>
      {ring.length > 0 && <Section title="Ringing now"><ListCard>{ring.map((k) => <Row key={k} title={findEntry(s, k, today)?.title ?? (k.startsWith('checkin') ? 'Check-in' : k)} sub="Waiting for your answer" />)}</ListCard></Section>}
      {pending.length > 0 && <Section title="Asking again soon"><ListCard>{pending.map((a) => <Row key={a.key} title={findEntry(s, a.key, today)?.title ?? 'Check-in'} sub={`Next ring in ${fmtDuration(a.nextRingAt - now)} · said “No” ${a.noCount}×`} />)}</ListCard></Section>}
      <Section title="Check-in alarms">
        <Card><Toggle checked={s.settings.checkInAlarms} onChange={(v) => act(A.updateSettings, { checkInAlarms: v })} label="Ring for morning and nightly check-ins" hint={`${fmtTime(s.settings.morningTime, s.settings.timeFormat)} and ${fmtTime(s.settings.nightTime, s.settings.timeFormat)}. The morning one stops once you’ve opened your check-in.`} />
          <Toggle checked={s.settings.holdMorningRoutine !== false} onChange={(v) => act(A.updateSettings, { holdMorningRoutine: v })} label="Morning routine waits for my start time" hint="Its alarms and strikes begin only after you pick a start time in the morning check-in. Off: they ring at the routine’s set time." />
          {s.settings.holdMorningRoutine !== false && <div className="py-2">
            <div className="font-semibold text-sm">Latest start</div>
            <div className="text-xs text-muted mb-1.5">If you’re up but haven’t picked a time, your routine starts anyway this long after you open the check-in.</div>
            <div className="flex gap-1.5 flex-wrap">{[0, 1, 2, 3, 4].map((h) => { const cur = s.settings.latestStartHours ?? (s.settings.strictMode ? 3 : 0); return <button key={h} type="button" onClick={() => act(A.updateSettings, { latestStartHours: h })} className={`rounded-full border-2 px-3 min-h-9 text-sm font-semibold ${cur === h ? 'border-accent bg-accent/10' : 'border-line bg-surface'}`}>{h ? `${h}h` : 'Never'}</button>; })}</div>
          </div>}</Card>
      </Section>
      <Section title="Alarms this week">
        {withAlarms.length ? <ListCard>{withAlarms.map((e) => <Row key={e.key} onClick={() => act(A.go, e.route)} leading={<span className="text-xl">{e.icon}</span>} title={e.title} sub={`${fmtDate(e.date)} · rings ${fmtTime(e.alarm!.time ?? e.time ?? '09:00', s.settings.timeFormat)} · retry every ${e.alarm!.retryMin} min`} />)}</ListCard>
          : <Empty icon="⏰" title="No alarms set" body="Turn on “Accountability alarm” when editing any task, routine, habit, medication, workout, bill or plant." />}
      </Section>
    </div>
  );
}

// ── Journal ─────────────────────────────────────────────────
export function JournalTracker() {
  const s = useApp();
  const today = useToday();
  const [date, setDate] = useState(today);
  const [text, setText] = useState(s.journal[date]?.text ?? '');
  useEffect(() => setText(s.journal[date]?.text ?? ''), [date]); // eslint-disable-line
  const past = Object.entries(s.journal).filter(([d]) => d !== date).sort((a, b) => b[0].localeCompare(a[0])).slice(0, 20);
  const color = s.dayColors.find((c) => c.id === s.colorOfDay[date]);
  return (
    <div>
      <DateNav date={date} onChange={(d) => { act(A.saveJournal, date, text); setDate(d); }} today={today} />
      <textarea className="mt-3 paper" rows={10} value={text} onChange={(e) => setText(e.target.value)} onBlur={() => act(A.saveJournal, date, text)} placeholder="Write anything. No one else sees this." aria-label="Journal entry" style={color ? { borderColor: color.hex } : undefined} />
      <p className="text-xs text-muted mt-1">Saves when you leave the box.{color ? ` Day colour: ${color.meaning}.` : ''}</p>
      <Section title="Earlier entries">
        {past.length ? <ListCard>{past.map(([d, j]) => <Row key={d} onClick={() => { act(A.saveJournal, date, text); setDate(d); }} title={fmtDate(d, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })} sub={j.text.slice(0, 90) + (j.text.length > 90 ? '…' : '')} />)}</ListCard> : <Empty icon="📓" title="No entries yet" />}
      </Section>
    </div>
  );
}

// ── Colour of the day & year in pixels ──────────────────────
export function ColorsTracker() {
  const s = useApp();
  const today = useToday();
  const [edit, setEdit] = useState<DayColor | null>(null);
  return (
    <div>
      <Section title="Today’s colour"><ColorChooser date={today} /></Section>
      <Section title="Your colours & what they mean">
        <ListCard>{s.dayColors.map((c) => <Row key={c.id} onClick={() => setEdit(c)} leading={<span className="h-8 w-8 rounded-xl" style={{ background: c.hex }} />} title={c.meaning || 'Untitled'} sub="Tap to change" />)}</ListCard>
        <AddButton onClick={() => setEdit({ id: uid('col'), hex: '#e9c46a', meaning: '' })}>Add colour</AddButton>
      </Section>
      {edit && <FormSheet title="Colour" value={edit} fields={[{ key: 'meaning', label: 'What it means to you', type: 'text', required: true }, { key: 'hex', label: 'Colour', type: 'color' }]} onClose={() => setEdit(null)} onSave={(c) => act(A.upsert, 'dayColors', c)} onDelete={s.dayColors.some((c) => c.id === edit.id) ? () => act(A.remove, 'dayColors', edit.id) : undefined} />}
    </div>
  );
}

export function PixelsTracker() {
  const s = useApp();
  const today = useToday();
  const [year, setYear] = useState(Number(today.slice(0, 4)));
  const [pick, setPick] = useState<string | null>(null);
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const [d, id] of Object.entries(s.colorOfDay)) if (d.startsWith(String(year))) m.set(id, (m.get(id) ?? 0) + 1);
    return m;
  }, [s.colorOfDay, year]);
  return (
    <div>
      <div className="flex items-center justify-between rounded-2xl border-2 border-line bg-surface px-2 py-1.5"><Button size="sm" variant="ghost" onClick={() => setYear(year - 1)} aria-label="Previous year">‹</Button><span className="font-display font-semibold text-lg">{year}</span><Button size="sm" variant="ghost" onClick={() => setYear(year + 1)} aria-label="Next year">›</Button></div>
      <div className="mt-3 rounded-3xl border-2 border-line bg-surface p-3 overflow-x-auto">
        <div className="grid gap-[3px] min-w-[300px]" style={{ gridTemplateColumns: '18px repeat(12, minmax(0,1fr))' }}>
          <span />{'JFMAMJJASOND'.split('').map((m, i) => <span key={i} className="text-[10px] font-bold text-muted text-center">{m}</span>)}
          {Array.from({ length: 31 }, (_, di) => (
            <Row31 key={di} di={di} year={year} today={today} onPick={setPick} />
          ))}
        </div>
      </div>
      <Section title="Legend">
        <div className="grid grid-cols-2 gap-2">{s.dayColors.map((c) => <div key={c.id} className="flex items-center gap-2 text-sm"><span className="h-5 w-5 rounded-md" style={{ background: c.hex }} />{c.meaning} <span className="text-muted">· {counts.get(c.id) ?? 0}</span></div>)}</div>
      </Section>
      <Sheet open={!!pick} onClose={() => setPick(null)} title={pick ? fmtDate(pick, { weekday: 'long', month: 'long', day: 'numeric' }) : ''}>
        {pick && <ColorChooser date={pick} />}
      </Sheet>
    </div>
  );
}
function Row31({ di, year, today, onPick }: { di: number; year: number; today: string; onPick: (d: string) => void }) {
  const s = useApp();
  return (
    <>
      <span className="text-[9px] text-muted text-right pr-0.5 leading-[14px]">{di + 1}</span>
      {Array.from({ length: 12 }, (_, m) => {
        if (di >= daysInMonth(year, m)) return <span key={m} />;
        const d = `${year}-${String(m + 1).padStart(2, '0')}-${String(di + 1).padStart(2, '0')}`;
        const c = s.dayColors.find((x) => x.id === s.colorOfDay[d]);
        const future = d > today;
        return <button key={m} disabled={future} onClick={() => onPick(d)} aria-label={`${d}${c ? `: ${c.meaning}` : ''}`} title={c?.meaning} className={cx('h-3.5 rounded-[3px] border', d === today ? 'border-ink' : 'border-line/60', future && 'opacity-40')} style={{ background: c?.hex ?? 'rgb(var(--surface-2))' }} />;
      })}
    </>
  );
}

// ── Focus timer ─────────────────────────────────────────────
export function FocusTracker() {
  const s = useApp();
  const now = useNow(1000);
  const f = s.focus.active;
  const [label, setLabel] = useState('');
  const [mins, setMins] = useState(25);
  if (!f) {
    const recent = [...s.focus.history].reverse().slice(0, 5);
    return (
      <div>
        <Card>
          <Field label="Working on"><input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Essay intro, inbox…" /></Field>
          <Field label="Minutes"><Chips value={mins} onChange={setMins} options={[10, 25, 45, 60].map((n) => ({ value: n, label: `${n}` }))} /></Field>
          <Button block size="lg" variant="primary" className="mt-3" onClick={() => act(A.startFocus, label.trim() || 'Focus', mins)}><Play size={18} /> Start</Button>
          <p className="text-xs text-muted mt-2">I’ll check in every 10 minutes. The timer survives page refreshes.</p>
        </Card>
        {recent.length > 0 && <Section title="Recent"><ListCard>{recent.map((x) => <Row key={x.id} title={x.label} sub={`${Math.round(((x.endedAt ?? x.startedAt) - x.startedAt - x.pausedTotalMs) / MIN)} min · ${fmtDate(dateKey(x.startedAt))}`} />)}</ListCard></Section>}
      </div>
    );
  }
  const elapsed = (f.pausedAt ?? now) - f.startedAt - f.pausedTotalMs;
  return (
    <div className="text-center">
      <p className="text-muted font-semibold">{f.label}</p>
      <p className="font-display text-6xl font-semibold tabular-nums mt-4">{fmtDuration(f.plannedMin * MIN - elapsed)}</p>
      <div className="max-w-xs mx-auto mt-4"><Bar value={elapsed / (f.plannedMin * MIN)} /></div>
      {f.prompt && <Card className="mt-6 text-left"><p className="font-bold text-lg">{f.prompt}</p><div className="grid grid-cols-2 gap-2 mt-3"><Button variant="primary" onClick={() => act(A.focusAnswer)}>Still on it</Button><Button onClick={() => act(A.focusAnswer, 'Got distracted')}>Got distracted</Button></div></Card>}
      <div className="grid grid-cols-2 gap-2 mt-6">
        {f.pausedAt ? <Button variant="primary" onClick={() => act(A.pauseFocus, false)}><Play size={16} /> Resume</Button> : <Button onClick={() => act(A.pauseFocus, true)}><Pause size={16} /> Pause</Button>}
        <Button variant="danger" onClick={() => act(A.endFocus)}><Square size={16} /> End</Button>
      </div>
    </div>
  );
}

