// Pet care: profiles, daily care jobs (on the calendar), vet visits,
// health log, supplies (shared shopping list). Never gives veterinary
// or dosing advice; doses are whatever the user typed from the label.
import { useMemo, useState } from 'react';
import { Plus, ShoppingCart, Trash2 } from 'lucide-react';
import type { AppState, Pet, PetCare, PetCareKind, PetSpecies, PetVisit } from '../core/types';
import { act, getState, useApp } from '../store/store';
import * as A from '../core/actions';
import { agendaFor, PET_CARE_ICON } from '../core/agenda';
import { addDays, daysBetween, fmtDate, fmtTime, hhmm, relLower } from '../core/time';
import { uid } from '../core/ids';
import { Badge, Button, Card, CheckCircle, Empty, Photo, Section, Sheet, askConfirm, cx } from '../ui/kit';
import { FormSheet, type FieldSpec } from '../ui/forms';
import { AddButton, ListCard, Row } from './shared';
import { useToday } from './planning';
import { toast } from '../store/store';
import { petCountToday } from '../core/petcount';

/** “Fed 3× · last 11:40am · walked 1×” for today. */
function TodayTally({ pet, day, tf, className }: { pet: Pet; day: string; tf: '12h' | '24h'; className?: string }) {
  const s = useApp();
  const kinds: [PetCareKind, string][] = [['feed', 'Fed'], ['walk', 'Walked'], ['meds', 'Meds'], ['litter', 'Litter'], ['play', 'Played'], ['groom', 'Groomed']];
  const parts = kinds.map(([k, l]) => ({ l, ...petCountToday(s, pet.id, k, day) })).filter((x) => x.count > 0);
  if (!parts.length) return null;
  return <div className={cx('text-xs text-muted', className)}>{parts.map((x, i) => <span key={x.l}>{i ? ' · ' : ''}<b className="text-ink">{x.l} {x.count}×</b>{x.last && i === 0 ? ` (last ${fmtTime(x.last, tf)})` : ''}</span>)}</div>;
}

const SPECIES: { value: PetSpecies; label: string; emoji: string }[] = [
  { value: 'dog', label: 'Dog', emoji: '🐶' }, { value: 'cat', label: 'Cat', emoji: '🐱' }, { value: 'bird', label: 'Bird', emoji: '🐦' },
  { value: 'fish', label: 'Fish', emoji: '🐠' }, { value: 'rabbit', label: 'Rabbit', emoji: '🐰' }, { value: 'reptile', label: 'Reptile', emoji: '🦎' },
  { value: 'small', label: 'Small pet', emoji: '🐹' }, { value: 'other', label: 'Other', emoji: '🐾' },
];
const KINDS: { value: PetCareKind; label: string }[] = [
  { value: 'feed', label: '🥣 Feed' }, { value: 'walk', label: '🦮 Walk' }, { value: 'meds', label: '💊 Meds' }, { value: 'litter', label: '🧹 Litter' },
  { value: 'groom', label: '🪮 Groom' }, { value: 'play', label: '🎾 Play' }, { value: 'clean', label: '🫧 Clean tank/cage' }, { value: 'other', label: '🐾 Other' },
];
/** Sensible starter jobs per species. Times and amounts are the user's to set. */
const STARTER: Record<PetSpecies, { title: string; kind: PetCareKind; time?: string }[]> = {
  dog: [{ title: 'Breakfast', kind: 'feed', time: '08:00' }, { title: 'Morning walk', kind: 'walk', time: '08:30' }, { title: 'Dinner', kind: 'feed', time: '18:00' }, { title: 'Evening walk', kind: 'walk', time: '19:00' }],
  cat: [{ title: 'Breakfast', kind: 'feed', time: '08:00' }, { title: 'Dinner', kind: 'feed', time: '18:00' }, { title: 'Scoop litter', kind: 'litter', time: '20:00' }],
  bird: [{ title: 'Food & water', kind: 'feed', time: '08:00' }], fish: [{ title: 'Feed', kind: 'feed', time: '09:00' }],
  rabbit: [{ title: 'Hay & veggies', kind: 'feed', time: '08:00' }, { title: 'Evening pellets', kind: 'feed', time: '18:00' }],
  reptile: [{ title: 'Feed', kind: 'feed' }], small: [{ title: 'Food & water', kind: 'feed', time: '08:00' }], other: [],
};
const daily = (start: string, time?: string) => ({ start, time, rec: { kind: 'daily' as const, every: 1 } });
const age = (b: string | undefined, today: string) => { if (!b) return ''; const d = daysBetween(b, today); const y = Math.floor(d / 365.25); return y >= 1 ? `${y} yr${y > 1 ? 's' : ''}` : `${Math.max(0, Math.floor(d / 30.4))} mo`; };

export function PetsTracker({ param }: { param?: string }) {
  const s = useApp(); const today = useToday();
  const pets = (s.pets ?? []).filter((p) => !p.archived);
  const [open, setOpen] = useState<string | null>(param ?? null);
  const [edit, setEdit] = useState<Pet | null>(null);
  const todayJobs = agendaFor(s, today, today).filter((e) => e.src === 'petcare' || e.src === 'petvisit');
  const pet = open ? pets.find((p) => p.id === open) : undefined;

  const newPet = (): Pet => ({ id: uid('pet'), name: '', species: 'dog', emoji: '🐶', weights: [], log: [], supplies: [] });
  const savePet = (p: Pet) => {
    const isNew = !getState().pets.some((x) => x.id === p.id);
    const emoji = SPECIES.find((x) => x.value === p.species)?.emoji ?? '🐾';
    act(A.upsert, 'pets', { ...p, emoji: p.emoji || emoji });
    if (isNew) for (const j of STARTER[p.species]) act(A.upsert, 'petCare', { id: uid('pc'), petId: p.id, title: j.title, kind: j.kind, schedule: daily(today, j.time), active: true } satisfies PetCare);
    if (isNew && STARTER[p.species].length) toast(`Added ${STARTER[p.species].length} starter care jobs. Edit times in ${p.name}’s profile.`, 'good');
  };

  return (
    <div>
      {pets.length > 0 && (
        <Card>
          <div className="font-display font-semibold mb-1">Today</div>
          {todayJobs.length ? todayJobs.map((e) => (
            <div key={e.key} className="flex items-center gap-3 py-1.5">
              <CheckCircle done={e.done} onClick={() => act(A.toggleKey, e.key, !e.done)} label={`${e.done ? 'Undo' : 'Done'}: ${e.title}`} />
              <span className="text-lg" aria-hidden>{e.icon}</span>
              <span className={cx('flex-1', e.done && 'line-through text-muted')}>{e.title}</span>
              {e.time && <span className="text-xs text-muted whitespace-nowrap">{fmtTime(e.time, s.settings.timeFormat)}</span>}
            </div>
          )) : <p className="text-sm text-muted">Nothing scheduled today. Add care jobs in a pet’s profile.</p>}
        </Card>
      )}
      <div className="grid grid-cols-2 gap-3 mt-3">
        {pets.map((p) => {
          const careIds = new Set((s.petCare ?? []).filter((c) => c.petId === p.id).map((c) => c.id)); const visitIds = new Set((s.petVisits ?? []).filter((v) => v.petId === p.id).map((v) => v.id));
          const jobs = todayJobs.filter((e) => careIds.has(e.id) || visitIds.has(e.id));
          const done = jobs.filter((e) => e.done).length;
          return (
            <Card key={p.id} onClick={() => setOpen(p.id)} className="!p-3">
              {p.photoId ? <Photo id={p.photoId} className="h-28 w-full rounded-2xl" /> : <div className="h-28 rounded-2xl bg-accent/10 grid place-items-center text-6xl" aria-hidden>{p.emoji}</div>}
              <div className="font-bold mt-2 truncate">{p.name}</div>
              <div className="text-xs text-muted truncate">{[p.breed || SPECIES.find((x) => x.value === p.species)?.label, age(p.birthday, today)].filter(Boolean).join(' · ')}</div>
              <div className="mt-1.5">{jobs.length ? <Badge tone={done === jobs.length ? 'good' : 'accent'}>{done}/{jobs.length} done today</Badge> : <Badge>No jobs today</Badge>}</div>
              <TodayTally pet={p} day={today} tf={s.settings.timeFormat} className="mt-1" />
            </Card>
          );
        })}
      </div>
      {!pets.length && <Empty icon="🐾" title="No pets yet" body="Add your pet and you’ll get starter care jobs (feeding, walks, litter) on your calendar. You can change every time and job." />}
      <AddButton onClick={() => setEdit(newPet())}>Add pet</AddButton>
      <p className="text-xs text-muted mt-3 px-1">Care jobs show in your agenda and check-ins. Tell the assistant “fed Luna” or “walked the dog”.</p>

      {edit && <FormSheet title={edit.name || 'New pet'} value={edit} fields={petFields} validate={(p) => (p.name.trim() ? null : 'Give your pet a name.')} onClose={() => setEdit(null)} onSave={savePet}
        onDelete={s.pets.some((p) => p.id === edit.id) ? () => askConfirm(`Remove ${edit.name}? Their care jobs and history are removed from this device.`, () => { act((st: AppState) => { st.pets = st.pets.filter((x) => x.id !== edit.id); st.petCare = st.petCare.filter((c) => c.petId !== edit.id); st.petVisits = st.petVisits.filter((v) => v.petId !== edit.id); }); setOpen(null); setEdit(null); }) : undefined} />}
      <Sheet open={!!pet} onClose={() => setOpen(null)} title={pet ? `${pet.emoji} ${pet.name}` : ''}>
        {pet && <PetDetail pet={pet} onEdit={() => setEdit(pet)} />}
      </Sheet>
    </div>
  );
}

const petFields: FieldSpec<Pet>[] = [
  { key: 'name', label: 'Name', type: 'text', required: true },
  { key: 'species', label: 'Species', type: 'chips', options: SPECIES.map((x) => ({ value: x.value, label: `${x.emoji} ${x.label}` })) },
  { key: 'emoji', label: 'Icon', type: 'emoji' },
  { key: 'photoId', label: 'Photo', type: 'photo' },
  { key: 'breed', label: 'Breed', type: 'text' },
  { key: 'birthday', label: 'Birthday or adoption day', type: 'date' },
  { key: 'allergies', label: 'Allergies & sensitivities', type: 'textarea' },
  { key: 'vet', label: 'Vet', type: 'text' },
  { key: 'vetPhone', label: 'Vet phone', type: 'text' },
  { key: 'microchip', label: 'Microchip number', type: 'text' },
  { key: 'notes', label: 'Notes', type: 'textarea' },
];

function PetDetail({ pet, onEdit }: { pet: Pet; onEdit: () => void }) {
  const s = useApp(); const today = useToday(); const tf = s.settings.timeFormat;
  const care = (s.petCare ?? []).filter((c) => c.petId === pet.id);
  const visits = (s.petVisits ?? []).filter((v) => v.petId === pet.id).sort((a, b) => a.date.localeCompare(b.date));
  const [job, setJob] = useState<PetCare | null>(null);
  const [visit, setVisit] = useState<PetVisit | null>(null);
  const [note, setNote] = useState('');
  const [w, setW] = useState('');
  const [supply, setSupply] = useState('');
  const update = (fn: (p: Pet) => void) => act((st: AppState) => { const p = st.pets.find((x) => x.id === pet.id); if (p) fn(p); });
  const log = (kind: Pet['log'][number]['kind'], text?: string) => update((p) => { p.log.push({ id: uid('pl'), date: today, time: hhmm(Date.now()), kind, note: text }); });

  const history = useMemo(() => {
    const done = Object.entries(s.completions).filter(([k]) => care.some((c) => k.startsWith(`petcare:${c.id}@`)))
      .map(([k, v]) => { const c = care.find((x) => k.startsWith(`petcare:${x.id}@`))!; return { id: k, date: k.split('@')[1], title: `${PET_CARE_ICON[c.kind]} ${c.title}`, at: v.at }; });
    const logs = pet.log.map((l) => ({ id: l.id, date: l.date, title: `${l.kind === 'note' ? '📝' : l.kind === 'symptom' ? '🤒' : PET_CARE_ICON[l.kind] ?? '🐾'} ${l.note ?? KINDS.find((k) => k.value === l.kind)?.label.slice(3) ?? l.kind}`, at: 0 }));
    return [...done, ...logs].sort((a, b) => b.date.localeCompare(a.date) || b.at - a.at).slice(0, 30);
  }, [s.completions, pet.log, care]);

  return (
    <div>
      {pet.photoId && <Photo id={pet.photoId} className="w-full h-48 rounded-2xl mb-3" />}
      <div className="text-sm text-muted">{[SPECIES.find((x) => x.value === pet.species)?.label, pet.breed, age(pet.birthday, today)].filter(Boolean).join(' · ')}</div>
      <TodayTally pet={pet} day={today} tf={tf} className="mt-2 text-sm" />
      {pet.allergies && <div className="mt-2 rounded-2xl border-2 border-bad/40 bg-bad/5 p-2.5 text-sm"><b>⚠️ Allergies:</b> {pet.allergies}</div>}

      <div className="grid grid-cols-4 gap-2 mt-3">
        {(['feed', 'walk', 'meds', pet.species === 'cat' ? 'litter' : 'play'] as PetCareKind[]).map((k) => (
          <Button key={k} size="sm" onClick={() => { log(k); toast(`Logged ${KINDS.find((x) => x.value === k)?.label.slice(3).toLowerCase()} for ${pet.name}`, 'good'); }}><span className="flex flex-col items-center leading-tight"><span aria-hidden>{PET_CARE_ICON[k]}</span><span className="text-[11px]">{({ feed: 'Fed', walk: 'Walked', meds: 'Meds', litter: 'Litter', play: 'Played' } as Record<string, string>)[k]}</span></span></Button>
        ))}
      </div>
      <p className="text-[11px] text-muted mt-1">Quick log for extras. Scheduled jobs are ticked off from the Today list.</p>

      <Section title="Care routine">
        {care.length > 0 && <ListCard>
          {care.map((c) => <Row key={c.id} onClick={() => setJob(c)} leading={<span className="text-xl">{PET_CARE_ICON[c.kind]}</span>} title={<span className={cx(!c.active && 'text-muted line-through')}>{c.title}</span>} sub={`${c.schedule.rec.kind === 'daily' ? 'Every day' : c.schedule.rec.kind === 'weekly' ? 'Weekly' : c.schedule.rec.kind === 'monthly' ? 'Monthly' : c.schedule.rec.kind === 'none' ? fmtDate(c.schedule.start) : 'Yearly'}${c.schedule.time ? ` · ${fmtTime(c.schedule.time, tf)}` : ''}${c.alarm?.enabled ? ' · 🔔' : ''}`} />)}
        </ListCard>}
        {!care.length && <p className="text-sm text-muted">No care jobs yet.</p>}
        <Button size="sm" className="mt-2" onClick={() => setJob({ id: uid('pc'), petId: pet.id, title: '', kind: 'feed', schedule: daily(today, '08:00'), active: true })}><Plus size={14} /> Add care job</Button>
      </Section>

      <Section title="Vet & appointments">
        {visits.length > 0 && <ListCard>
          {visits.map((v) => <Row key={v.id} onClick={() => setVisit(v)} leading={<span className="text-xl">{v.kind === 'vaccine' ? '💉' : v.kind === 'groomer' ? '✂️' : '🩺'}</span>} title={v.title} sub={`${relLower(v.date, today)}${v.time ? ` · ${fmtTime(v.time, tf)}` : ''}${v.notes ? ` · ${v.notes}` : ''}`} right={v.date < today ? <Badge>past</Badge> : undefined} />)}
        </ListCard>}
        {!visits.length && <p className="text-sm text-muted">No visits booked.</p>}
        <Button size="sm" className="mt-2" onClick={() => setVisit({ id: uid('pv'), petId: pet.id, title: 'Vet check-up', kind: 'vet', date: addDays(today, 7) })}><Plus size={14} /> Add visit</Button>
        {(pet.vet || pet.vetPhone) && <p className="text-sm mt-2">🏥 {pet.vet}{pet.vetPhone && <> · <a className="underline" href={`tel:${pet.vetPhone}`}>{pet.vetPhone}</a></>}</p>}
      </Section>

      <Section title="Health">
        <div className="flex gap-2">
          <input inputMode="decimal" value={w} onChange={(e) => setW(e.target.value)} placeholder="Weight" aria-label="Weight" className="flex-1" />
          <Button onClick={() => { const v = Number(w); if (v > 0) { update((p) => { p.weights.push({ id: uid('pw'), date: today, value: v, unit: s.settings.waterUnit === 'oz' ? 'lb' : 'kg' }); }); setW(''); } }}>Log weight</Button>
        </div>
        {pet.weights.length > 0 && <p className="text-sm text-muted mt-1">Latest: {pet.weights[pet.weights.length - 1].value} {pet.weights[pet.weights.length - 1].unit} ({relLower(pet.weights[pet.weights.length - 1].date, today)}){pet.weights.length > 1 && ` · was ${pet.weights[pet.weights.length - 2].value} ${pet.weights[pet.weights.length - 2].unit}`}</p>}
        <div className="flex gap-2 mt-2">
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note or symptom (ate less, limping…)" aria-label="Health note" className="flex-1" />
          <Button onClick={() => { if (note.trim()) { log(/sick|vomit|limp|letharg|diarr|scratch|cough|sneez|bleed|ate less|not eating/i.test(note) ? 'symptom' : 'note', note.trim()); setNote(''); } }}>Log</Button>
        </div>
        <p className="text-[11px] text-muted mt-1">For anything worrying, call your vet.</p>
      </Section>

      <Section title="Supplies">
        {pet.supplies.map((x) => (
          <div key={x.id} className="flex items-center gap-2 py-1">
            <span className="flex-1">{x.name}</span>
            {(['plenty', 'low', 'out'] as const).map((lv) => <button key={lv} type="button" aria-pressed={x.level === lv} onClick={() => update((p) => { const it = p.supplies.find((y) => y.id === x.id); if (it) it.level = lv; })} className={cx('rounded-full px-2.5 min-h-8 text-xs font-bold border-2', x.level === lv ? (lv === 'plenty' ? 'bg-good text-white border-good' : lv === 'low' ? 'bg-warn text-white border-warn' : 'bg-bad text-white border-bad') : 'border-line')}>{lv}</button>)}
            <button type="button" aria-label={`Add ${x.name} to shopping list`} onClick={() => { act((st: AppState) => { let l = st.shopping[0]; if (!l) { l = { id: uid('sh'), name: 'Shopping', items: [] }; st.shopping.push(l); } if (!l.items.some((i) => !i.checked && i.name.toLowerCase() === x.name.toLowerCase())) l.items.push({ id: uid('it'), name: x.name, qty: 1, price: 0, checked: false, category: 'Pets' }); }); toast(`${x.name} is on your shopping list`, 'good'); }} className="h-9 w-9 grid place-items-center rounded-full border-2 border-line"><ShoppingCart size={15} /></button>
            <button type="button" aria-label={`Remove ${x.name}`} onClick={() => update((p) => { p.supplies = p.supplies.filter((y) => y.id !== x.id); })} className="h-9 w-9 grid place-items-center text-muted"><Trash2 size={15} /></button>
          </div>
        ))}
        <form className="flex gap-2 mt-1" onSubmit={(e) => { e.preventDefault(); if (supply.trim()) { update((p) => { p.supplies.push({ id: uid('ps'), name: supply.trim(), level: 'plenty' }); }); setSupply(''); } }}>
          <input value={supply} onChange={(e) => setSupply(e.target.value)} placeholder="Food, litter, treats, meds…" aria-label="Add supply" className="flex-1" />
          <Button type="submit">Add</Button>
        </form>
      </Section>

      <Section title="History">
        {history.length > 0 && <ListCard>{history.map((h) => <Row key={h.id} title={h.title} sub={fmtDate(h.date)} />)}</ListCard>}
        {!history.length && <p className="text-sm text-muted">Nothing logged yet.</p>}
      </Section>

      <Button block variant="ghost" className="mt-3" onClick={onEdit}>Edit {pet.name}’s profile</Button>

      {job && <FormSheet title={job.title || 'New care job'} value={job} fields={careFields} validate={(j) => (j.title.trim() ? null : 'Name the job, e.g. “Dinner”.')} onClose={() => setJob(null)} onSave={(j) => act(A.upsert, 'petCare', j)} onDelete={care.some((c) => c.id === job.id) ? () => act(A.remove, 'petCare', job.id) : undefined} />}
      {visit && <FormSheet title={visit.title || 'New visit'} value={visit} fields={visitFields} onClose={() => setVisit(null)} onSave={(v) => act(A.upsert, 'petVisits', v)} onDelete={visits.some((v) => v.id === visit.id) ? () => act(A.remove, 'petVisits', visit.id) : undefined} />}
    </div>
  );
}

const careFields: FieldSpec<PetCare>[] = [
  { key: 'title', label: 'Job', type: 'text', required: true, placeholder: 'Dinner, evening walk, heartworm pill…' },
  { key: 'kind', label: 'Kind', type: 'chips', options: KINDS },
  { key: 'schedule', label: 'When', type: 'schedule' },
  { key: 'alarm', label: 'Reminder', type: 'alarm' },
  { key: 'active', label: 'Active', type: 'toggle', hint: 'Off = paused.' },
];
const visitFields: FieldSpec<PetVisit>[] = [
  { key: 'title', label: 'What', type: 'text', required: true },
  { key: 'kind', label: 'Kind', type: 'chips', options: [{ value: 'vet', label: '🩺 Vet' }, { value: 'vaccine', label: '💉 Vaccine' }, { value: 'groomer', label: '✂️ Groomer' }, { value: 'other', label: '🐾 Other' }] },
  { key: 'date', label: 'Date', type: 'date' },
  { key: 'time', label: 'Time', type: 'time' },
  { key: 'notes', label: 'Notes', type: 'textarea' },
];
