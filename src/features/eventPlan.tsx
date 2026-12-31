// The event form's "Planning details": where, how you get there, getting
// ready, things to bring, reminders, and the worked-out timeline. All of it
// optional and folded away until you open it.
import { useState } from 'react';
import { ChevronDown, Copy, MapPin, Navigation } from 'lucide-react';
import type { CalEvent, EventStage, RoutineStep, SavedLocation } from '../core/types';
import { act, getState, toast, useApp } from '../store/store';
import * as A from '../core/actions';
import { uid } from '../core/ids';
import { fmtTime, hhmm, dateKey, fmtDate } from '../core/time';
import { nextOccurrence } from '../core/schedule';
import { Button, Field, NumberInput, Toggle, cx, askConfirm } from '../ui/kit';
import { CHECKLIST_TEMPLATES, STAGES, TRANSPORT, isPlanned, journeysBetween, mapsLinks, makePrepRoutine, originOf, planEvent, placeById, prepRoutinesOf, stagesFor, stepsFor, stepsMinutes, transportOf, type EventPlan } from '../core/prep';

const chip = (on: boolean) => cx('rounded-full border-2 px-3 min-h-9 text-sm font-semibold', on ? 'border-accent bg-accent text-accentInk' : 'border-line bg-surface');
const dur = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}` : `${m} min`);

/** Copy / Google Maps / Apple Maps / Directions for an address. External links only. */
export function AddressButtons({ address }: { address: string }) {
  const l = mapsLinks(address);
  const copy = async () => { try { await navigator.clipboard.writeText(address); toast('Address copied', 'good'); } catch { toast('Couldn’t copy. Long-press the address to copy it.', 'warn'); } };
  return (
    <div>
      <div className="flex flex-wrap gap-1.5">
        <button type="button" onClick={copy} className={chip(false)}><Copy size={13} className="inline -mt-0.5" /> Copy</button>
        <a href={l.google} target="_blank" rel="noreferrer" className={chip(false)}><MapPin size={13} className="inline -mt-0.5" /> Google Maps</a>
        <a href={l.apple} target="_blank" rel="noreferrer" className={chip(false)}> Apple Maps</a>
        <a href={l.googleDirections} target="_blank" rel="noreferrer" className={chip(false)}><Navigation size={13} className="inline -mt-0.5" /> Directions</a>
      </div>
      <p className="text-[11px] text-muted mt-1">Opens the maps app or site. It may use your location and see this address; Neurotica sends nothing itself. Check the trip time there and type it in below.</p>
    </div>
  );
}

/** The worked-out schedule, step by step. */
export function PlanBreakdown({ plan, tf }: { plan: EventPlan; tf: '12h' | '24h' }) {
  const t = (ms: number) => { const day = dateKey(ms) !== plan.date ? ` (${fmtDate(dateKey(ms))})` : ''; return `${fmtTime(hhmm(ms), tf)}${day}`; };
  const rows: [string, string][] = [];
  if (plan.prepStart != null) rows.push([t(plan.prepStart), `Start getting ready (${dur(plan.prepMin)})`]);
  if (plan.readyBy != null && plan.prepStart != null) rows.push([t(plan.readyBy), 'Finish getting ready']);
  if (plan.bufferMin && plan.readyBy != null && plan.leave != null) rows.push([`${t(plan.readyBy)}–${t(plan.leave)}`, 'Final check before leaving']);
  if (plan.leave != null) rows.push([t(plan.leave), `Leave${plan.fromName ? ` ${plan.fromName.toLowerCase() === 'home' ? 'home' : `from ${plan.fromName}`}` : ''}${plan.overridden.leave ? ' (set by you)' : ''}`]);
  if (plan.leave != null && plan.travelMin) rows.push([`${t(plan.leave)}–${t(plan.arrive)}`, `Travel, ${dur(plan.travelMin)}${plan.travelSource === 'trip' ? ' (your saved trip time)' : plan.travelSource === 'place' ? ' (saved for this place)' : ''}`]);
  if (plan.earlyMin) rows.push([t(plan.arrive), 'Arrive']);
  rows.push([t(plan.start), 'Starts']);
  if (plan.returnStart != null && plan.returnEnd != null) rows.push([`${t(plan.returnStart)}–${t(plan.returnEnd)}`, 'Head back']);
  return (
    <div className="rounded-2xl border-2 border-line bg-surface p-3">
      <div className="font-bold text-sm mb-1.5">Your timeline</div>
      <ol className="space-y-1">{rows.map(([a, b], i) => <li key={i} className="flex gap-3 text-sm"><span className="w-36 shrink-0 tabular-nums font-semibold">{a}</span><span>{b}</span></li>)}</ol>
      {plan.missing.length > 0 && <p className="text-sm text-warn font-semibold mt-2">Not complete yet: add {plan.missing.join(' and ')} to work out when to leave.</p>}
      {plan.travelMin != null && !plan.noTravel && <p className="text-[11px] text-muted mt-1.5">Travel is your own estimate, not live traffic or transit times.</p>}
    </div>
  );
}

export function EventPlanning({ d, set }: { d: CalEvent; set: (p: Partial<CalEvent>) => void }) {
  const s = useApp();
  const [open, setOpen] = useState(isPlanned(d) || ['appointment', 'social', 'errand', 'event'].includes(d.kind));
  const [newPlace, setNewPlace] = useState('');
  const [item, setItem] = useState('');
  const [customise, setCustomise] = useState<string | null>(null);
  const tf = s.settings.timeFormat;
  const places = s.locations ?? [];
  const place = placeById(s, d.locationId);
  const prepAll = s.routines.filter((r) => r.category === 'prep');
  const date = nextOccurrence(d.schedule, dateKey(Date.now())) ?? d.schedule.start;
  const plan = d.schedule.time ? planEvent({ ...s, events: s.events.map((e) => (e.id === d.id ? d : e)) }, d, date) : null;
  const origin = originOf(s, d, date);
  const transport = d.transport ?? place?.transport;
  const trips = journeysBetween(s, origin.id, d.locationId);
  const address = d.address ?? place?.address ?? '';

  const pickPlace = (p: SavedLocation) => set({ locationId: p.id, location: d.location || p.name, address: undefined, transport: d.transport ?? p.transport, arriveEarlyMin: d.arriveEarlyMin ?? p.arriveEarlyMin, fromId: d.fromId ?? p.fromId });
  const savePlace = () => {
    const name = (newPlace || d.location || '').trim(); if (!name) return toast('Give the place a name first.', 'warn');
    const p: SavedLocation = { id: uid('loc'), name, address: d.address || undefined, transport: d.transport, travelMin: d.travelMin, fromId: d.fromId && d.fromId !== 'prev' ? d.fromId : undefined, arriveEarlyMin: d.arriveEarlyMin };
    act((st) => { (st.locations ??= []).push(p); });
    set({ locationId: p.id, address: undefined, location: d.location || name }); setNewPlace(''); toast(`Saved “${name}” to your places`, 'good');
  };
  const rememberTrip = () => {
    if (!origin.id || !d.locationId || !transport || d.travelMin == null) return toast('Pick where you’re coming from, the place, how you’re getting there and the minutes first.', 'warn');
    act((st) => { const list = (st.journeys ??= []); const j = list.find((x) => x.fromId === origin.id && x.toId === d.locationId && x.transport === transport); if (j) j.minutes = d.travelMin!; else list.push({ id: uid('jr'), fromId: origin.id!, toId: d.locationId!, transport, minutes: d.travelMin! }); });
    toast('Trip time saved for next time', 'good');
  };
  const toggleRoutine = (id: string) => { const cur = d.prepRoutineIds ?? []; set({ prepRoutineIds: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id] }); };
  const bring = d.bring ?? [];

  return (
    <div className="rounded-2xl border-2 border-line">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="w-full flex items-center gap-2 px-3 min-h-12 font-bold text-left">
        <span className="flex-1">Planning details <span className="font-normal text-sm text-muted">(where, travel, getting ready, things to bring)</span></span>
        <ChevronDown size={18} className={cx('transition', open && 'rotate-180')} />
      </button>
      {plan && isPlanned(d) && <div className="px-3 pb-3"><PlanBreakdown plan={plan} tf={tf} /></div>}
      {open && (
        <div className="px-3 pb-3 space-y-4">
          {/* Where */}
          <Field group label="Where">
            {places.length > 0 && <div className="flex flex-wrap gap-1.5 mb-2">{places.map((p) => <button key={p.id} type="button" onClick={() => (d.locationId === p.id ? set({ locationId: undefined }) : pickPlace(p))} className={chip(d.locationId === p.id)}>{p.icon ?? '📍'} {p.name}</button>)}</div>}
            <input value={address} onChange={(e) => set({ address: e.target.value })} placeholder="Address (optional)" aria-label="Address" />
            {address.trim() && <div className="mt-2"><AddressButtons address={address.trim()} /></div>}
            {!d.locationId && (d.location || address) && (
              <div className="flex gap-2 mt-2"><input value={newPlace} onChange={(e) => setNewPlace(e.target.value)} placeholder={`Save as a place, e.g. “${d.location || 'Doctor'}”`} aria-label="Place name" /><Button onClick={savePlace}>Save place</Button></div>
            )}
          </Field>

          {/* How */}
          <Field group label="Getting there">
            <div className="flex flex-wrap gap-1.5">{TRANSPORT.map((t) => <button key={t.value} type="button" onClick={() => set({ transport: d.transport === t.value ? undefined : t.value })} className={chip(transport === t.value)}>{t.icon} {t.label}</button>)}</div>
          </Field>
          {transport !== 'none' && transport !== 'virtual' && (<>
            <Field group label="Coming from" hint="Not always home: pick a place, or wherever your previous event that day is.">
              <div className="flex flex-wrap gap-1.5">
                {places.filter((p) => p.id !== d.locationId).map((p) => <button key={p.id} type="button" onClick={() => set({ fromId: d.fromId === p.id ? undefined : p.id })} className={chip(d.fromId === p.id || (!d.fromId && origin.id === p.id))}>{p.icon ?? '📍'} {p.name}</button>)}
                <button type="button" onClick={() => set({ fromId: d.fromId === 'prev' ? undefined : 'prev' })} className={chip(d.fromId === 'prev')}>↩️ My previous event</button>
              </div>
              {d.fromId === 'prev' && <p className="text-xs text-muted mt-1">{origin.name ? `That’s ${origin.name}.` : 'No earlier event that day yet.'}</p>}
            </Field>
            <Field group label="Travel time" hint="Your own estimate. Neurotica never claims it’s live traffic.">
              <NumberInput value={d.travelMin} onChange={(n) => set({ travelMin: n || undefined })} max={1440} suffix="min" />
              {trips.length > 0 && <div className="flex flex-wrap gap-1.5 mt-2">{trips.map((j) => <button key={j.id} type="button" onClick={() => set({ travelMin: j.minutes, transport: j.transport })} className={chip(d.travelMin === j.minutes && transport === j.transport)}>{transportOf(j.transport)?.icon} {j.minutes} min (saved)</button>)}</div>}
              {d.travelMin != null && origin.id && d.locationId && transport && <button type="button" onClick={rememberTrip} className="text-xs underline text-muted mt-1.5">Remember {d.travelMin} min for {origin.name} → {place?.name} by {transportOf(transport)?.label.toLowerCase()}</button>}
            </Field>
            <Toggle checked={!!d.returnTrip} onChange={(v) => set({ returnTrip: v })} label="Plan the trip back too" />
            {d.returnTrip && <Field group label="Trip back"><NumberInput value={d.returnTravelMin ?? d.travelMin} onChange={(n) => set({ returnTravelMin: n || undefined })} max={1440} suffix="min" /></Field>}
          </>)}
          <div className="grid grid-cols-2 gap-2">
            <Field group label="Arrive early by"><NumberInput value={d.arriveEarlyMin} onChange={(n) => set({ arriveEarlyMin: n || undefined })} max={240} suffix="min" /></Field>
            <Field group label="Buffer before leaving"><NumberInput value={d.departBufferMin} onChange={(n) => set({ departBufferMin: n || undefined })} max={240} suffix="min" /></Field>
          </div>

          {/* Getting ready */}
          <Field group label="Getting ready" hint={prepAll.length ? 'Tap to attach. You can attach more than one.' : 'Make getting-ready routines in Routines → Getting ready.'}>
            <div className="flex flex-wrap gap-1.5">
              {prepAll.map((r) => { const on = (d.prepRoutineIds ?? []).includes(r.id); return <button key={r.id} type="button" onClick={() => toggleRoutine(r.id)} className={chip(on)}>{r.icon} {r.name} · {dur(stepsMinutes(stepsFor(d, r)))}{d.prepSteps?.[r.id] ? ' ✎' : ''}</button>; })}
              {!prepAll.length && <Button size="sm" onClick={() => act(A.go, { view: 'tracker', cat: 'routines', tracker: 'prep' })}>Set up getting-ready routines</Button>}
            </div>
            {prepRoutinesOf(s, d).map((r) => (
              <div key={r.id} className="mt-2">
                <button type="button" onClick={() => setCustomise(customise === r.id ? null : r.id)} className="text-xs underline text-muted">{customise === r.id ? 'Done customising' : `Customise ${r.name} for this event only`}</button>
                {customise === r.id && <StepTweaker d={d} set={set} routineId={r.id} />}
              </div>
            ))}
          </Field>
          <Field group label="Extra prep time"><NumberInput value={d.extraPrepMin} onChange={(n) => set({ extraPrepMin: n || undefined })} max={600} suffix="min" /></Field>

          {/* Bring */}
          <Field group label="Things to bring" hint="Ticked off per occurrence, so it resets next time.">
            <div className="flex flex-wrap gap-1.5 mb-2">{bring.map((x) => <button key={x} type="button" onClick={() => set({ bring: bring.filter((y) => y !== x) })} className={chip(false)}>{x} ✕</button>)}</div>
            <div className="flex gap-2"><input value={item} onChange={(e) => setItem(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} placeholder="Add items (commas for several)" aria-label="Add item" /><Button onClick={add}>Add</Button></div>
            <div className="flex flex-wrap gap-1.5 mt-2">{[...(s.checklists ?? []), ...CHECKLIST_TEMPLATES.filter((t) => !(s.checklists ?? []).some((c) => c.name === t.name))].map((c) => <button key={c.name} type="button" onClick={() => set({ bring: [...new Set([...bring, ...c.items])] })} className={chip(false)}>+ {c.name}</button>)}</div>
            {bring.length > 1 && <button type="button" onClick={() => { const name = prompt('Name this checklist'); if (name?.trim()) { act((st) => { (st.checklists ??= []).push({ id: uid('cl'), name: name.trim(), items: [...bring] }); }); toast('Checklist saved', 'good'); } }} className="text-xs underline text-muted mt-1.5">Save these as a checklist</button>}
          </Field>

          {/* Earlier days */}
          <Field group label="Prep on earlier days" hint="Become to-dos on the right day, linked to this event.">
            {(d.prepTasks ?? []).map((p, i) => (
              <div key={i} className="flex gap-2 mb-1.5">
                <input value={p.title} onChange={(e) => set({ prepTasks: (d.prepTasks ?? []).map((x, j) => (j === i ? { ...x, title: e.target.value } : x)) })} aria-label="Prep job" />
                <select value={p.daysBefore} onChange={(e) => set({ prepTasks: (d.prepTasks ?? []).map((x, j) => (j === i ? { ...x, daysBefore: Number(e.target.value) } : x)) })} aria-label="When" className="!w-36">{[0, 1, 2, 3, 7].map((n) => <option key={n} value={n}>{n === 0 ? 'Same day' : n === 1 ? 'Day before' : `${n} days before`}</option>)}</select>
                <button type="button" aria-label="Remove" onClick={() => set({ prepTasks: (d.prepTasks ?? []).filter((_, j) => j !== i) })} className="px-2 text-muted">✕</button>
              </div>
            ))}
            <div className="flex flex-wrap gap-1.5">{['Lay out clothes', 'Charge phone', 'Print documents', 'Wash outfit'].map((x) => <button key={x} type="button" onClick={() => set({ prepTasks: [...(d.prepTasks ?? []), { title: x, daysBefore: x === 'Wash outfit' ? 2 : 1 }] })} className={chip(false)}>+ {x}</button>)}<button type="button" onClick={() => set({ prepTasks: [...(d.prepTasks ?? []), { title: '', daysBefore: 1 }] })} className={chip(false)}>+ Other</button></div>
          </Field>

          {/* Linked things */}
          {(s.outfits ?? []).length > 0 && <Field label="Outfit"><select value={d.outfitId ?? ''} onChange={(e) => set({ outfitId: e.target.value || undefined })}><option value="">None</option>{(s.outfits ?? []).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></Field>}
          <Field label="Contact"><input value={d.contact ?? ''} onChange={(e) => set({ contact: e.target.value || undefined })} placeholder="Name, phone or email" /></Field>
          <Field label="Links" hint="One per line."><textarea rows={2} value={(d.links ?? []).join('\n')} onChange={(e) => set({ links: e.target.value.split('\n').map((x) => x.trim()).filter(Boolean) })} /></Field>

          {/* Reminders */}
          <Field group label="Reminders" hint="Each one at most once. Quiet hours are respected.">
            <div className="flex flex-wrap gap-1.5">{STAGES.map((st) => { const cur = stagesFor(getState(), d); const on = cur.includes(st.id); return <button key={st.id} type="button" onClick={() => set({ stages: on ? cur.filter((x) => x !== st.id) : [...cur, st.id] as EventStage[] })} className={chip(on)}>{st.label}</button>; })}</div>
          </Field>

          {/* Overrides */}
          {plan && (plan.leave != null || plan.prepStart != null || d.overrides) && (
            <Field group label="Set times yourself" hint="Wins over the calculation. Clear it to go back to automatic.">
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs font-semibold">Start getting ready<input type="time" value={d.overrides?.prepStart ?? ''} onChange={(e) => set({ overrides: { ...d.overrides, prepStart: (e.target.value || undefined) as never } })} /></label>
                <label className="text-xs font-semibold">Leave at<input type="time" value={d.overrides?.leave ?? ''} onChange={(e) => set({ overrides: { ...d.overrides, leave: (e.target.value || undefined) as never } })} /></label>
              </div>
            </Field>
          )}
        </div>
      )}
    </div>
  );
  function add() { const xs = item.split(',').map((x) => x.trim()).filter(Boolean); if (xs.length) set({ bring: [...new Set([...bring, ...xs])] }); setItem(''); }
}

/** Customise a getting-ready routine for one event; optionally save as new or update the template. */
function StepTweaker({ d, set, routineId }: { d: CalEvent; set: (p: Partial<CalEvent>) => void; routineId: string }) {
  const s = useApp();
  const r = s.routines.find((x) => x.id === routineId)!;
  const steps: RoutineStep[] = d.prepSteps?.[routineId] ?? r.steps;
  const put = (next: RoutineStep[]) => set({ prepSteps: { ...(d.prepSteps ?? {}), [routineId]: next } });
  const excluded = r.steps.filter((x) => !steps.some((y) => y.id === x.id));
  return (
    <div className="mt-2 rounded-2xl bg-surface2 p-2 space-y-1.5">
      {steps.map((st) => (
        <div key={st.id} className="flex items-center gap-2 text-sm">
          <span className="flex-1">{st.title}{st.optional ? <span className="text-muted"> (optional)</span> : ''}</span>
          <input type="number" min={0} value={st.minutes ?? 0} onChange={(e) => put(steps.map((x) => (x.id === st.id ? { ...x, minutes: Number(e.target.value) } : x)))} className="!w-16 !py-1" aria-label={`${st.title} minutes`} />
          <span className="text-xs text-muted">min</span>
          <button type="button" onClick={() => put(steps.filter((x) => x.id !== st.id))} aria-label={`Skip ${st.title} this time`} className="px-1 text-muted">✕</button>
        </div>
      ))}
      {excluded.length > 0 && <div className="flex flex-wrap gap-1">{excluded.map((x) => <button key={x.id} type="button" onClick={() => put([...steps, x])} className="text-xs rounded-full border border-line px-2 py-0.5">+ {x.title}</button>)}</div>}
      <p className="text-xs text-muted">Only this event changes. {dur(stepsMinutes(steps))} total.</p>
      <div className="flex flex-wrap gap-1.5">
        <Button size="sm" onClick={() => { const { [routineId]: _, ...rest } = d.prepSteps ?? {}; set({ prepSteps: Object.keys(rest).length ? rest : undefined }); }}>Use as saved</Button>
        <Button size="sm" onClick={() => { const copy = { ...makePrepRoutine(r.schedule.start, `${r.name} (copy)`, r.icon), steps: steps.map((x) => ({ ...x, id: uid('st') })) }; act(A.upsert, 'routines', copy); const { [routineId]: _, ...rest } = d.prepSteps ?? {}; set({ prepRoutineIds: (d.prepRoutineIds ?? []).map((x) => (x === routineId ? copy.id : x)), prepSteps: Object.keys(rest).length ? rest : undefined }); toast(`Saved as “${copy.name}”`, 'good'); }}>Save as new routine</Button>
        <Button size="sm" onClick={() => askConfirm(`Update “${r.name}” for every event that uses it?`, () => { act(A.upsert, 'routines', { ...r, steps }); const { [routineId]: _, ...rest } = d.prepSteps ?? {}; set({ prepSteps: Object.keys(rest).length ? rest : undefined }); toast('Template updated', 'good'); })}>Update the original</Button>
      </div>
    </div>
  );
}
