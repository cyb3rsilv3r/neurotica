// Mirror / Vanity — health & self-care.
import { useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import type { FoodEntry, Medication, PhotoEntry, Product, Workout } from '../core/types';
import { act, useApp } from '../store/store';
import * as A from '../core/actions';
import { agendaFor } from '../core/agenda';
import { addDays, fmtDate, fmtTime, hhmm, relDay } from '../core/time';
import { describeRec, occursOn } from '../core/schedule';
import { productExpiry } from '../core/derive';
import { uid } from '../core/ids';
import { deletePhoto } from '../services/photos';
import { Badge, Bar, Button, Card, Empty, Photo, Section, Segmented, cx } from '../ui/kit';
import { FormSheet, type FieldSpec } from '../ui/forms';
import { AddButton, DateNav, EntryList, ListCard, Row } from './shared';
import { useToday } from './planning';
import { RoutineList } from './routines';

// ── Medication ──────────────────────────────────────────────
const medFields: FieldSpec<Medication>[] = [
  { key: 'name', label: 'Medication', type: 'text', required: true },
  { key: 'dosage', label: 'Dosage (as written on your label)', type: 'text' },
  { key: 'times', label: 'Times', type: 'custom', render: (d, set) => (
    <div className="py-1.5"><span className="block text-sm font-semibold text-muted mb-1">Times each day</span>
      <div className="space-y-2">{d.times.map((t, i) => <div key={i} className="flex gap-2"><input type="time" value={t} onChange={(e) => set({ times: d.times.map((x, j) => (j === i ? e.target.value : x)) })} aria-label={`Time ${i + 1}`} /><Button variant="quiet" aria-label="Remove time" onClick={() => set({ times: d.times.filter((_, j) => j !== i) })}>×</Button></div>)}
        <Button size="sm" onClick={() => set({ times: [...d.times, '20:00'] })}><Plus size={14} /> Add time</Button></div></div>
  ) },
  { key: 'schedule', label: 'Days', type: 'schedule', withTime: false },
  { key: 'alarm', label: 'Alarm', type: 'alarm' },
  { key: 'notes', label: 'Notes', type: 'textarea' },
  { key: 'active', label: 'Active', type: 'toggle' },
];

export function MedsTracker() {
  const s = useApp(); const today = useToday();
  const [edit, setEdit] = useState<Medication | null>(null);
  const doses = agendaFor(s, today, today).filter((e) => e.src === 'med');
  const linked = (id: string) => s.routines.filter((r) => r.steps.some((st) => st.medId === id)).map((r) => r.name);
  const days14 = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13));
  return (
    <div>
      <Section title="Today"><EntryList entries={doses} empty={<Empty icon="💊" title="No doses today" />} /></Section>
      <p className="text-xs text-muted mt-2 px-1">Logging and reminders only. Neurotica never suggests doses or what to do after a missed one. Ask your pharmacist or prescriber.</p>
      <Section title="Your medications">
        <div className="space-y-3">{s.meds.map((m) => {
          let due = 0, taken = 0;
          for (const d of days14) if (d <= today && d >= m.schedule.start && occursOn(m.schedule, d)) for (const t of m.times) { due++; if (s.completions[`med:${m.id}#${t}@${d}`]) taken++; }
          return (
            <Card key={m.id} onClick={() => setEdit(m)} className={cx(!m.active && 'opacity-60')}>
              <div className="flex justify-between gap-2"><span className="font-bold">💊 {m.name}</span><span className="font-display font-semibold">{due ? `${Math.round(taken / due * 100)}%` : '—'}</span></div>
              <div className="text-sm text-muted">{m.dosage} · {m.times.map((t) => fmtTime(t, s.settings.timeFormat)).join(', ')} · {describeRec(m.schedule.rec)}{m.alarm?.enabled ? ' · ⏰' : ''}</div>
              <div className="flex gap-1 mt-2" aria-label="Last 14 days">{days14.map((d) => { const on = d <= today && d >= m.schedule.start && occursOn(m.schedule, d); const all = on && m.times.every((t) => s.completions[`med:${m.id}#${t}@${d}`]); const some = on && m.times.some((t) => s.completions[`med:${m.id}#${t}@${d}`]); return <span key={d} title={d} className={cx('h-2 flex-1 rounded-full', !on ? 'bg-surface2' : all ? 'bg-good' : some ? 'bg-warn' : d === today ? 'bg-line' : 'bg-bad/50')} />; })}</div>
              <div className="text-xs text-muted mt-1">14-day log{linked(m.id).length ? ` · part of ${linked(m.id).join(', ')}` : ''}</div>
            </Card>
          );
        })}</div>
        {!s.meds.length && <Empty icon="💊" title="No medications" />}
      </Section>
      <AddButton onClick={() => setEdit({ id: uid('med'), name: '', dosage: '', times: ['08:00'], schedule: { start: today, rec: { kind: 'weekly', days: [0, 1, 2, 3, 4, 5, 6] } }, alarm: { enabled: true, retryMin: 10 }, active: true })}>Add medication</AddButton>
      {edit && <FormSheet title="Medication" value={edit} fields={medFields} validate={(m) => (m.times.length && m.times.every(Boolean) ? null : 'Add at least one time.')} onClose={() => setEdit(null)} onSave={(m) => act(A.upsert, 'meds', { ...m, times: [...new Set(m.times)].sort() })} onDelete={s.meds.some((m) => m.id === edit.id) ? () => act(A.remove, 'meds', edit.id) : undefined} />}
    </div>
  );
}

// ── Water ───────────────────────────────────────────────────
export function WaterTracker() {
  const s = useApp(); const today = useToday();
  const [date, setDate] = useState(today);
  const st = s.settings; const unit = st.waterUnit === 'glass' ? 'glasses' : st.waterUnit;
  const v = s.water[date] ?? 0;
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  return (
    <div>
      <DateNav date={date} onChange={setDate} today={today} />
      <Card className="mt-3 text-center">
        <div className="text-6xl" aria-hidden>💧</div>
        <div className="font-display text-5xl font-semibold mt-2 tabular-nums">{v}<span className="text-xl text-muted"> / {st.waterGoal} {unit}</span></div>
        <div className="mt-3"><Bar value={v / st.waterGoal} color="#7aa6c2" /></div>
        <div className="flex justify-center gap-3 mt-4">
          <Button size="lg" aria-label="Remove one" onClick={() => act(A.addWater, date, -st.waterStep)} disabled={!v}><Minus /></Button>
          <Button size="lg" variant="primary" data-tour="water-add" onClick={() => act(A.addWater, date, st.waterStep)}><Plus /> {st.waterStep} {st.waterUnit === 'glass' ? (st.waterStep === 1 ? 'glass' : 'glasses') : st.waterUnit}</Button>
        </div>
        {v >= st.waterGoal && <p className="mt-3 font-bold text-good">Goal reached 🎉</p>}
      </Card>
      <Section title="This week">
        <Card><div className="flex items-end gap-2 h-28">{week.map((d) => { const x = s.water[d] ?? 0; return <div key={d} className="flex-1 flex flex-col items-center justify-end h-full gap-1" title={`${d}: ${x}`}><div className="w-full rounded-t-md" style={{ height: `${Math.max(3, Math.min(1, x / st.waterGoal) * 100)}%`, background: x >= st.waterGoal ? '#7aa6c2' : '#7aa6c288' }} /><span className="text-[10px] text-muted">{fmtDate(d, { weekday: 'narrow' })}</span></div>; })}</div></Card>
      </Section>
      <p className="text-xs text-muted mt-3 px-1">Change your goal and units in Phone → Tracker settings.</p>
    </div>
  );
}

// ── Food diary ──────────────────────────────────────────────
const MEALS = [{ value: 'breakfast', label: '🍳 Breakfast' }, { value: 'lunch', label: '🥪 Lunch' }, { value: 'dinner', label: '🍲 Dinner' }, { value: 'snack', label: '🍎 Snack' }, { value: 'drink', label: '🧋 Drink' }];
export function FoodTracker() {
  const s = useApp(); const today = useToday();
  const [date, setDate] = useState(today);
  const [view, setView] = useState<'day' | 'history'>('day');
  const [edit, setEdit] = useState<FoodEntry | null>(null);
  const byTime = (a: FoodEntry, b: FoodEntry) => (a.time ?? '').localeCompare(b.time ?? '');
  const list = s.food.filter((f) => f.date === date).sort(byTime);
  const fields: FieldSpec<FoodEntry>[] = [
    { key: 'meal', label: 'Meal or snack', type: 'chips', options: MEALS }, { key: 'text', label: 'What did you have?', type: 'textarea', required: true },
    { key: 'date', label: 'Date', type: 'date' }, { key: 'time', label: 'Time', type: 'time' }, { key: 'photoId', label: 'Photo (optional)', type: 'photo' },
    { key: 'notes', label: 'Notes (optional)', type: 'textarea', placeholder: 'Where, who with, how you felt…' },
  ];
  const card = (f: FoodEntry) => (
    <Card key={f.id} onClick={() => setEdit(f)}>
      <div className="flex gap-3">
        {f.photoId && <Photo id={f.photoId} className="h-20 w-20 rounded-2xl shrink-0" />}
        <div className="min-w-0"><div className="text-xs font-bold text-muted">{MEALS.find((m) => m.value === f.meal)?.label}{f.time ? ` · ${fmtTime(f.time, s.settings.timeFormat)}` : ''}</div><div className="font-semibold whitespace-pre-wrap">{f.text}</div>{f.notes && <div className="text-sm text-muted whitespace-pre-wrap mt-0.5">{f.notes}</div>}</div>
      </div>
    </Card>
  );
  const days = [...new Set(s.food.map((f) => f.date))].sort().reverse().slice(0, 60);
  return (
    <div>
      <Segmented value={view} onChange={setView} options={[{ value: 'day', label: 'By day' }, { value: 'history', label: 'History' }]} />
      {view === 'day' ? (
        <>
          <div className="mt-3"><DateNav date={date} onChange={setDate} today={today} /></div>
          <div className="space-y-3 mt-3">
            {list.map(card)}
            {!list.length && <Empty icon="🍽️" title="Nothing logged" body="Just write what you ate. No counting." />}
          </div>
        </>
      ) : (
        <div className="mt-3 space-y-4">
          {days.map((d) => <div key={d}><h3 className="text-lg mb-1.5">{relDay(d, today)}</h3><div className="space-y-2">{s.food.filter((f) => f.date === d).sort(byTime).map(card)}</div></div>)}
          {!days.length && <Empty icon="🍽️" title="No history yet" />}
        </div>
      )}
      <AddButton onClick={() => setEdit({ id: uid('fd'), date: view === 'day' ? date : today, time: hhmm(Date.now()), meal: new Date().getHours() < 11 ? 'breakfast' : new Date().getHours() < 16 ? 'lunch' : 'dinner', text: '' })}>Log a meal or snack</AddButton>
      {edit && <FormSheet title="Food" value={edit} fields={fields} onClose={() => setEdit(null)} onSave={(f) => act(A.upsert, 'food', f)} onDelete={s.food.some((f) => f.id === edit.id) ? () => { void deletePhoto(edit.photoId); act(A.remove, 'food', edit.id); } : undefined} />}
    </div>
  );
}

// ── Workouts ────────────────────────────────────────────────
export function WorkoutsTracker() {
  const s = useApp(); const today = useToday();
  const [edit, setEdit] = useState<Workout | null>(null);
  const todays = agendaFor(s, today, today).filter((e) => e.src === 'workout');
  const days = Array.from({ length: 28 }, (_, i) => addDays(today, i - 27));
  const doneDays = new Set(days.filter((d) => s.workouts.some((w) => s.completions[`workout:${w.id}@${d}`])));
  return (
    <div>
      <Section title="Today"><EntryList entries={todays} empty={<Empty icon="🛋️" title="Rest day" body="Nothing scheduled. Rest counts too." />} /></Section>
      <Section title={`Last 4 weeks · ${doneDays.size} active days`}>
        <Card><div className="grid grid-cols-7 gap-1.5">{days.map((d) => <span key={d} title={d} className={cx('aspect-square rounded-lg grid place-items-center text-[10px] font-bold', doneDays.has(d) ? 'bg-good text-white' : 'bg-surface2 text-muted', d === today && 'ring-2 ring-accent')}>{Number(d.slice(8))}</span>)}</div></Card>
      </Section>
      <Section title="Planned workouts">
        <ListCard>{s.workouts.map((w) => <Row key={w.id} onClick={() => setEdit(w)} leading={<span className="text-xl">🏃</span>} title={w.name} sub={`${describeRec(w.schedule.rec)}${w.schedule.time ? ` · ${fmtTime(w.schedule.time, s.settings.timeFormat)}` : ''}${w.active ? '' : ' · paused'}`} />)}</ListCard>
      </Section>
      <AddButton onClick={() => setEdit({ id: uid('wo'), name: '', schedule: { start: today, time: '18:00', rec: { kind: 'weekly', days: [1, 3, 5] } }, active: true })}>Add workout</AddButton>
      <p className="text-xs text-muted mt-3 px-1">Just yes or no: did you move? Scheduled workouts appear in your morning plan.</p>
      {edit && <FormSheet title="Workout" value={edit} fields={[{ key: 'name', label: 'Workout', type: 'text', required: true, }, { key: 'schedule', label: 'When', type: 'schedule' }, { key: 'alarm', label: 'Alarm', type: 'alarm' }, { key: 'active', label: 'Active', type: 'toggle' }]} onClose={() => setEdit(null)} onSave={(w) => act(A.upsert, 'workouts', w)} onDelete={s.workouts.some((w) => w.id === edit.id) ? () => act(A.remove, 'workouts', edit.id) : undefined} />}
    </div>
  );
}

// ── Skincare routines ───────────────────────────────────────
export const SkincareTracker = ({ param }: { param?: string }) => <RoutineList skincare param={param} />;

// ── Skincare products ───────────────────────────────────────
export function ProductsTracker() {
  const s = useApp(); const today = useToday();
  const [edit, setEdit] = useState<Product | null>(null);
  const [tab, setTab] = useState<'using' | 'finished'>('using');
  const list = s.products.filter((p) => !!p.finished === (tab === 'finished'));
  return (
    <div>
      <Segmented value={tab} onChange={setTab} options={[{ value: 'using', label: 'Using' }, { value: 'finished', label: 'Finished' }]} />
      <div className="mt-3">{list.length ? <ListCard>{list.map((p) => {
        const exp = productExpiry(p);
        const soon = exp && exp <= addDays(today, 30);
        return <Row key={p.id} onClick={() => setEdit(p)} title={p.name} sub={<span className="flex flex-wrap gap-2 items-center">{p.brand && <span>{p.brand}</span>}<span>{p.type}</span>{p.use !== 'none' && <Badge>{p.use === 'both' ? 'AM + PM' : p.use.toUpperCase()}</Badge>}{exp && <Badge tone={exp < today ? 'bad' : soon ? 'warn' : 'muted'}>{exp < today ? 'Expired' : `Use by ${fmtDate(exp)}`}</Badge>}</span>} />;
      })}</ListCard> : <Empty icon="🧴" title="No products" />}</div>
      <AddButton onClick={() => setEdit({ id: uid('pr'), name: '', type: 'Moisturiser', use: 'both' })}>Add product</AddButton>
      {edit && <FormSheet title="Product" value={edit} fields={[
        { key: 'name', label: 'Product', type: 'text', required: true }, { key: 'brand', label: 'Brand', type: 'text' }, { key: 'type', label: 'Type', type: 'text', placeholder: 'Cleanser, serum, SPF…' },
        { key: 'use', label: 'Used in', type: 'chips', options: [{ value: 'am', label: 'AM' }, { value: 'pm', label: 'PM' }, { value: 'both', label: 'Both' }, { value: 'none', label: 'Occasionally' }] },
        { key: 'openedOn', label: 'Opened on', type: 'date' }, { key: 'paoMonths', label: 'Good for after opening', type: 'number', min: 1, max: 60, suffix: 'months', hint: 'The little open-jar symbol, e.g. 12M' },
        { key: 'notes', label: 'Notes (how your skin likes it)', type: 'textarea' }, { key: 'finished', label: 'Finished / stopped using', type: 'toggle' },
      ]} onClose={() => setEdit(null)} onSave={(p) => act(A.upsert, 'products', p)} onDelete={s.products.some((p) => p.id === edit.id) ? () => act(A.remove, 'products', edit.id) : undefined} />}
    </div>
  );
}

// ── Photo diaries (skin progress & outfit of the day) ───────
export const SkinPhotosTracker = () => <PhotoDiary kind="skin" />;
export const OotdTracker = () => <PhotoDiary kind="ootd" />;

export function PhotoDiary({ kind }: { kind: PhotoEntry['kind'] }) {
  const s = useApp(); const today = useToday();
  const [edit, setEdit] = useState<PhotoEntry | null>(null);
  const [view, setView] = useState<PhotoEntry | null>(null);
  const list = s.photos.filter((p) => p.kind === kind).sort((a, b) => b.date.localeCompare(a.date));
  return (
    <div>
      <p className="text-sm text-muted mb-3">{kind === 'skin' ? 'Same light, same angle each time makes progress easier to see.' : 'A diary of what you wore. Not a closet inventory.'} Photos stay on this device.</p>
      {list.length ? <div className="grid grid-cols-3 gap-2">{list.map((p) => <button key={p.id} onClick={() => setView(p)} className="relative aspect-[3/4] rounded-2xl overflow-hidden border-2 border-line"><Photo id={p.photoId} className="h-full w-full" alt={p.note ?? ''} /><span className="absolute bottom-0 inset-x-0 bg-black/45 text-white text-[11px] font-bold px-1.5 py-0.5">{relDay(p.date, today)}</span></button>)}</div>
        : <Empty icon={kind === 'skin' ? '🪞' : '👗'} title="No photos yet" />}
      <AddButton onClick={() => setEdit({ id: uid('ph'), kind, date: today, photoId: '' })}>{kind === 'skin' ? 'Add progress photo' : 'Add today’s outfit'}</AddButton>
      {edit && <FormSheet title={kind === 'skin' ? 'Progress photo' : 'Outfit'} value={edit} validate={(p) => (p.photoId ? null : 'Add a photo.')} fields={[{ key: 'photoId', label: 'Photo', type: 'photo' }, { key: 'date', label: 'Date', type: 'date' }, { key: 'note', label: 'Note', type: 'textarea' }]} onClose={() => setEdit(null)} onSave={(p) => act(A.upsert, 'photos', p)} onDelete={s.photos.some((p) => p.id === edit.id) ? () => { void deletePhoto(edit.photoId); act(A.remove, 'photos', edit.id); } : undefined} />}
      {view && (
        <div className="fixed inset-0 z-[70] bg-black/85 flex flex-col p-4 safe-top safe-bottom" role="dialog" aria-label="Photo">
          <div className="flex justify-between text-white"><span className="font-bold">{fmtDate(view.date, { weekday: 'long', month: 'long', day: 'numeric' })}</span><button onClick={() => setView(null)} className="font-bold">Close</button></div>
          <Photo id={view.photoId} className="flex-1 min-h-0 w-full object-contain my-3 rounded-2xl" />
          {view.note && <p className="text-white text-center">{view.note}</p>}
          <Button className="mt-3" onClick={() => { setEdit(view); setView(null); }}>Edit</Button>
        </div>
      )}
    </div>
  );
}

