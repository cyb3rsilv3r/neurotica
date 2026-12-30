// Saved places & trip times, and getting-ready routines & checklists.
import { useState } from 'react';
import type { Checklist, Routine, SavedLocation } from '../core/types';
import { act, toast, useApp } from '../store/store';
import * as A from '../core/actions';
import { uid } from '../core/ids';
import { Button, Card, Empty, Field, NumberInput, Section, askConfirm, cx } from '../ui/kit';
import { FormSheet, type FieldSpec } from '../ui/forms';
import { AddButton, ListCard, Row } from './shared';
import { CHECKLIST_TEMPLATES, PREP_TEMPLATES, TRANSPORT, learnDurations, makePrepRoutine, placeById, stepsMinutes, transportOf } from '../core/prep';
import { AddressButtons } from './eventPlan';
import { StepsEditor } from './routines';
import { useToday } from './planning';

const dur = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}` : `${m} min`);
const PLACE_IDEAS: [string, string][] = [['Home', '🏠'], ['Work', '💼'], ['School', '🎓'], ['Gym', '🏋️'], ['Doctor', '🩺'], ['Hairdresser', '💇'], ['Grocery store', '🛒']];

export function PlacesTracker() {
  const s = useApp();
  const places = s.locations ?? [];
  const [edit, setEdit] = useState<SavedLocation | null>(null);
  const fields: FieldSpec<SavedLocation>[] = [
    { key: 'name', label: 'Name', type: 'text', required: true },
    { key: 'icon', label: 'Icon', type: 'emoji' },
    { key: 'address', label: 'Address', type: 'custom', render: (d, set) => <Field label="Address"><input value={d.address ?? ''} onChange={(e) => set({ address: e.target.value || undefined })} />{d.address && <div className="mt-2"><AddressButtons address={d.address} /></div>}</Field> },
    { key: 'transport', label: 'Usually getting there by', type: 'chips', options: TRANSPORT.map((t) => ({ value: t.value, label: `${t.icon} ${t.label}` })) },
    { key: 'fromId', label: 'Usually coming from', type: 'select', options: [{ value: '', label: 'Varies' }, ...places.map((p) => ({ value: p.id, label: p.name }))] },
    { key: 'travelMin', label: 'Typical travel time', type: 'number', min: 0, max: 1440, suffix: 'min', hint: 'Your estimate, not live traffic.' },
    { key: 'arriveEarlyMin', label: 'Like to arrive early by', type: 'number', min: 0, max: 240, suffix: 'min' },
    { key: 'notes', label: 'Notes', type: 'textarea' },
  ];
  return (
    <div>
      <Section title="Your places">
        {places.length ? <ListCard>{places.map((p) => <Row key={p.id} onClick={() => setEdit(p)} leading={<span className="text-xl">{p.icon ?? '📍'}</span>} title={p.name} sub={[p.address, p.travelMin != null ? `~${p.travelMin} min${p.transport ? ` by ${transportOf(p.transport)?.label.toLowerCase()}` : ''}` : ''].filter(Boolean).join(' · ')} />)}</ListCard>
          : <Empty icon="📍" title="No saved places yet" body="Save the places you go often, and events there fill in the address, travel and buffers for you." />}
        <div className="flex flex-wrap gap-1.5 mt-2">{PLACE_IDEAS.filter(([n]) => !places.some((p) => p.name === n)).map(([n, i]) => <button key={n} type="button" onClick={() => setEdit({ id: uid('loc'), name: n, icon: i })} className="rounded-full border-2 border-line bg-surface px-3 min-h-9 text-sm font-semibold">+ {i} {n}</button>)}</div>
      </Section>
      <Section title="Saved trip times">
        <JourneyEditor />
      </Section>
      <AddButton onClick={() => setEdit({ id: uid('loc'), name: '' })}>Add a place</AddButton>
      {edit && <FormSheet title={edit.name || 'New place'} value={edit} fields={fields} onClose={() => setEdit(null)} onSave={(p) => act((st) => { const list = (st.locations ??= []); const i = list.findIndex((x) => x.id === p.id); const clean = { ...p, fromId: p.fromId || undefined }; if (i >= 0) list[i] = clean; else list.push(clean); })} onDelete={places.some((p) => p.id === edit.id) ? () => act((st) => { st.locations = (st.locations ?? []).filter((x) => x.id !== edit.id); st.journeys = (st.journeys ?? []).filter((j) => j.fromId !== edit.id && j.toId !== edit.id); }) : undefined} />}
    </div>
  );
}

function JourneyEditor() {
  const s = useApp();
  const places = s.locations ?? [];
  const [from, setFrom] = useState(''); const [to, setTo] = useState(''); const [tr, setTr] = useState<string>('transit'); const [min, setMin] = useState<number | undefined>();
  const list = s.journeys ?? [];
  const add = () => {
    if (!from || !to || from === to || !min) return toast('Pick two different places and the minutes.', 'warn');
    act((st) => { const js = (st.journeys ??= []); const j = js.find((x) => x.fromId === from && x.toId === to && x.transport === tr); if (j) j.minutes = min; else js.push({ id: uid('jr'), fromId: from, toId: to, transport: tr as never, minutes: min }); });
    setMin(undefined);
  };
  if (places.length < 2) return <p className="text-sm text-muted">Save at least two places to remember how long trips between them take.</p>;
  return (
    <div>
      {list.length > 0 && <ListCard>{list.map((j) => <Row key={j.id} title={`${placeById(s, j.fromId)?.name ?? '?'} → ${placeById(s, j.toId)?.name ?? '?'}`} sub={`${transportOf(j.transport)?.icon} ${transportOf(j.transport)?.label}: ${j.minutes} min`} onClick={() => askConfirm('Remove this trip time?', () => act((st) => { st.journeys = (st.journeys ?? []).filter((x) => x.id !== j.id); }))} />)}</ListCard>}
      <Card className="mt-2">
        <div className="grid grid-cols-2 gap-2">
          <select value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From"><option value="">From…</option>{places.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
          <select value={to} onChange={(e) => setTo(e.target.value)} aria-label="To"><option value="">To…</option>{places.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
          <select value={tr} onChange={(e) => setTr(e.target.value)} aria-label="How">{TRANSPORT.filter((t) => t.value !== 'none' && t.value !== 'virtual').map((t) => <option key={t.value} value={t.value}>{t.icon} {t.label}</option>)}</select>
          <NumberInput value={min} onChange={setMin} max={1440} suffix="min" />
        </div>
        <Button block className="mt-2" onClick={add}>Save trip time</Button>
        <p className="text-[11px] text-muted mt-1">Different times for different ways of getting there, e.g. train 45, car 25, walking 90.</p>
      </Card>
    </div>
  );
}

// ── Getting ready ───────────────────────────────────────────
export function PrepTracker() {
  const s = useApp();
  const today = useToday();
  const list = s.routines.filter((r) => r.category === 'prep');
  const [edit, setEdit] = useState<Routine | null>(null);
  const fields: FieldSpec<Routine>[] = [
    { key: 'name', label: 'Name', type: 'text', required: true },
    { key: 'icon', label: 'Icon', type: 'emoji' },
    { key: 'steps', label: 'Steps', type: 'custom', render: (d, set) => <><StepsEditor value={d.steps} skincare={false} onChange={(steps) => set({ steps })} /><p className="text-sm font-semibold mt-1">Total: {dur(stepsMinutes(d.steps))} ({dur(stepsMinutes(d.steps, false))} without optional steps)</p></> },
  ];
  const usedBy = (id: string) => s.events.filter((e) => e.prepRoutineIds?.includes(id)).length;
  return (
    <div>
      <p className="text-sm text-muted mb-3">Routines for getting ready to go somewhere. Attach them to events and Neurotica works out when to start. They don’t go on your daily schedule.</p>
      <div className="space-y-2">
        {list.map((r) => (
          <Card key={r.id}>
            <div className="flex items-center gap-3">
              <button type="button" onClick={() => setEdit(r)} className="h-11 w-11 shrink-0 rounded-2xl grid place-items-center text-2xl bg-surface2" aria-label={`Edit ${r.name}`}>{r.icon}</button>
              <button type="button" onClick={() => setEdit(r)} className="flex-1 text-left min-w-0"><div className="font-bold">{r.name}</div><div className="text-xs text-muted">{r.steps.length} steps · {dur(stepsMinutes(r.steps))}{usedBy(r.id) ? ` · used by ${usedBy(r.id)} event${usedBy(r.id) > 1 ? 's' : ''}` : ''}</div></button>
            </div>
            {learnDurations(s, r).map((l) => (
              <div key={l.stepId} className="mt-2 rounded-2xl bg-surface2 p-2 text-sm">
                You give yourself {l.estimate} min for {l.title.toLowerCase()}, but your last {l.samples.length} times averaged {l.average} min.
                <div className="flex flex-wrap gap-1.5 mt-1.5">
                  <Button size="sm" onClick={() => act((st) => { const x = st.routines.find((y) => y.id === r.id)?.steps.find((y) => y.id === l.stepId); if (x) x.minutes = l.average; })}>Use {l.average} min</Button>
                  <Button size="sm" onClick={() => act((st) => { const x = st.routines.find((y) => y.id === r.id)?.steps.find((y) => y.id === l.stepId); if (x) x.minutes = l.average + 5; })}>{l.average + 5} min (with a buffer)</Button>
                  <Button size="sm" onClick={() => act((st) => { const t = st.stepTimes ?? {}; for (const k of Object.keys(t)) if (k.startsWith(`routine:${r.id}@`)) delete t[k][l.stepId]; })}>Keep {l.estimate}</Button>
                </div>
              </div>
            ))}
            <div className="flex gap-1.5 mt-2 flex-wrap">
              <Button size="sm" variant="primary" onClick={() => act(A.go, { view: 'tracker', cat: 'routines', tracker: 'run', param: `routine:${r.id}@${today}` })}>Start (timed)</Button>
              <Button size="sm" onClick={() => act(A.upsert, 'routines', { ...r, id: uid('rt'), name: `${r.name} (copy)`, steps: r.steps.map((x) => ({ ...x, id: uid('st') })) })}>Duplicate</Button>
              {r.steps.some((x) => x.optional) && <Button size="sm" onClick={() => act(A.upsert, 'routines', { ...r, id: uid('rt'), name: `${r.name} (quick)`, steps: r.steps.filter((x) => !x.optional).map((x) => ({ ...x, id: uid('st') })) })}>Make a quick version</Button>}
            </div>
          </Card>
        ))}
        {!list.length && <Empty icon="🪞" title="No getting-ready routines yet" body="Start from a template below, or build your own." />}
      </div>
      <Section title="Start from a template">
        <div className="flex flex-wrap gap-1.5">{PREP_TEMPLATES.map((t) => <button key={t.name} type="button" onClick={() => setEdit(makePrepRoutine(today, t.name, t.icon, t.steps))} className="rounded-full border-2 border-line bg-surface px-3 min-h-9 text-sm font-semibold">{t.icon} {t.name} · {dur(t.steps.reduce((m, x) => m + x[1], 0))}</button>)}</div>
      </Section>
      <AddButton onClick={() => setEdit(makePrepRoutine(today, ''))}>New getting-ready routine</AddButton>
      <ChecklistManager />
      {edit && <FormSheet title={edit.name || 'Getting ready'} value={edit} fields={fields} validate={(r) => (r.steps.length ? null : 'Add at least one step.')} onClose={() => setEdit(null)} onSave={(r) => act(A.upsert, 'routines', r)} onDelete={list.some((r) => r.id === edit.id) ? () => askConfirm(usedBy(edit.id) ? `Delete “${edit.name}”? ${usedBy(edit.id)} event(s) use it and will lose it.` : `Delete “${edit.name}”?`, () => act((st) => { st.routines = st.routines.filter((x) => x.id !== edit.id); for (const e of st.events) if (e.prepRoutineIds?.includes(edit.id)) e.prepRoutineIds = e.prepRoutineIds.filter((x) => x !== edit.id); })) : undefined} />}
    </div>
  );
}

function ChecklistManager() {
  const s = useApp();
  const lists = s.checklists ?? [];
  const [edit, setEdit] = useState<Checklist | null>(null);
  return (
    <Section title="Things-to-bring checklists">
      {lists.length > 0 && <ListCard>{lists.map((c) => <Row key={c.id} onClick={() => setEdit(c)} title={c.name} sub={c.items.join(', ')} />)}</ListCard>}
      <div className="flex flex-wrap gap-1.5 mt-2">{CHECKLIST_TEMPLATES.filter((t) => !lists.some((c) => c.name === t.name)).map((t) => <button key={t.name} type="button" onClick={() => act((st) => { (st.checklists ??= []).push({ id: uid('cl'), name: t.name, items: [...t.items] }); })} className={cx('rounded-full border-2 border-line bg-surface px-3 min-h-9 text-sm font-semibold')}>+ {t.name}</button>)}</div>
      <Button className="mt-2" onClick={() => setEdit({ id: uid('cl'), name: '', items: [] })}>New checklist</Button>
      {edit && <FormSheet title={edit.name || 'Checklist'} value={edit} fields={[{ key: 'name', label: 'Name', type: 'text', required: true }, { key: 'items', label: 'Items', type: 'custom', render: (d, set) => <Field label="Items" hint="One per line."><textarea rows={6} value={d.items.join('\n')} onChange={(e) => set({ items: e.target.value.split('\n').map((x) => x.trim()).filter(Boolean) })} /></Field> }]} onClose={() => setEdit(null)} onSave={(c) => act((st) => { const ls = (st.checklists ??= []); const i = ls.findIndex((x) => x.id === c.id); if (i >= 0) ls[i] = c; else ls.push(c); })} onDelete={lists.some((c) => c.id === edit.id) ? () => act((st) => { st.checklists = (st.checklists ?? []).filter((x) => x.id !== edit.id); }) : undefined} />}
    </Section>
  );
}
