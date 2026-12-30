// Getting somewhere on time: backward scheduling from an event's start.
//   arrive  = start − early-arrival buffer
//   leave   = arrive − travel
//   readyBy = leave − departure buffer
//   prep    = readyBy − getting-ready time
// Pure and local. Travel times are what you typed in (or saved for that
// trip), never live traffic. If something needed is missing, the plan says
// so in `missing` instead of guessing.
import type { AppState, CalEvent, DateKey, EventStage, Journey, Routine, RoutineStep, SavedLocation, Transport } from './types';
import { at, addDays, MIN } from './time';
import { occursOn } from './schedule';
import { uid } from './ids';

export const TRANSPORT: { value: Transport; label: string; icon: string; passenger: boolean }[] = [
  { value: 'walk', label: 'Walking', icon: '🚶', passenger: false },
  { value: 'drive', label: 'Driving', icon: '🚗', passenger: false },
  { value: 'transit', label: 'Public transport', icon: '🚆', passenger: true },
  { value: 'cycle', label: 'Cycling', icon: '🚲', passenger: false },
  { value: 'taxi', label: 'Taxi / rideshare', icon: '🚕', passenger: true },
  { value: 'pickup', label: 'Getting picked up', icon: '🚙', passenger: true },
  { value: 'multi', label: 'A mix', icon: '🔀', passenger: false },
  { value: 'other', label: 'Other', icon: '➡️', passenger: false },
  { value: 'none', label: 'No travel', icon: '🏠', passenger: false },
  { value: 'virtual', label: 'Virtual', icon: '💻', passenger: false },
];
export const transportOf = (t?: Transport) => TRANSPORT.find((x) => x.value === t);
/** True when your hands and eyes are free on the way (safe to suggest phone things). */
export const isPassenger = (t?: Transport) => !!transportOf(t)?.passenger;

export const STAGES: { id: EventStage; label: string }[] = [
  { id: 'nightBefore', label: 'The night before' },
  { id: 'prep30', label: '30 min before getting ready' },
  { id: 'prep15', label: '15 min before getting ready' },
  { id: 'prepStart', label: 'Time to get ready' },
  { id: 'leave15', label: '15 min before leaving' },
  { id: 'leave5', label: '5 min before leaving (checklist)' },
  { id: 'leave', label: 'Time to leave' },
  { id: 'arrive', label: 'Have you arrived?' },
  { id: 'start', label: 'Event starts' },
  { id: 'after', label: 'After: how did it go?' },
  { id: 'return', label: 'Time to head back' },
];
export const DEFAULT_STAGES: EventStage[] = ['prep30', 'prepStart', 'leave15', 'leave5', 'leave'];
export const stagesFor = (s: AppState, ev: CalEvent) => ev.stages ?? s.settings.eventStages ?? DEFAULT_STAGES;

// ── places & journeys ───────────────────────────────────────
export const placeById = (s: AppState, id?: string) => (id ? s.locations?.find((x) => x.id === id) : undefined);
export function journeysBetween(s: AppState, fromId?: string, toId?: string): Journey[] {
  if (!fromId || !toId) return [];
  return (s.journeys ?? []).filter((j) => j.fromId === fromId && j.toId === toId);
}
export function journeyMin(s: AppState, fromId?: string, toId?: string, t?: Transport) {
  const j = journeysBetween(s, fromId, toId).find((x) => x.transport === t);
  return j?.minutes;
}
/** Save (or update) the remembered time for this trip. */
export function rememberJourney(s: AppState, fromId: string, toId: string, transport: Transport, minutes: number) {
  const list = (s.journeys ??= []);
  const j = list.find((x) => x.fromId === fromId && x.toId === toId && x.transport === transport);
  if (j) j.minutes = minutes; else list.push({ id: uid('jr'), fromId, toId, transport, minutes });
}

export function mapsLinks(address: string) {
  const q = encodeURIComponent(address);
  return {
    google: `https://www.google.com/maps/search/?api=1&query=${q}`,
    googleDirections: `https://www.google.com/maps/dir/?api=1&destination=${q}`,
    apple: `https://maps.apple.com/?q=${q}`,
    appleDirections: `https://maps.apple.com/?daddr=${q}`,
  };
}

// ── getting-ready routines ──────────────────────────────────
export const prepRoutinesOf = (s: AppState, ev: CalEvent) => (ev.prepRoutineIds ?? []).map((id) => s.routines.find((r) => r.id === id)).filter(Boolean) as Routine[];
/** This event's steps for a routine: its own customised copy if it has one, else the template's. */
export const stepsFor = (ev: CalEvent, r: Routine): RoutineStep[] => ev.prepSteps?.[r.id] ?? r.steps;
export const stepsMinutes = (steps: RoutineStep[], includeOptional = true) => steps.reduce((m, x) => m + (includeOptional || !x.optional ? x.minutes ?? 0 : 0), 0);
export const prepMinutes = (s: AppState, ev: CalEvent) => prepRoutinesOf(s, ev).reduce((m, r) => m + stepsMinutes(stepsFor(ev, r)), 0) + (ev.extraPrepMin ?? 0);

const T = (name: string, icon: string, steps: [string, number, boolean?][]) => ({ name, icon, steps });
export const PREP_TEMPLATES = [
  T('Quick errand', '🏃', [['Get dressed', 5], ['Grab keys, phone, wallet', 2]]),
  T('Casual outing', '☕', [['Wash face', 5], ['Get dressed', 10], ['Hair', 10, true], ['Pack bag', 5]]),
  T('Work', '💼', [['Shower', 15], ['Get dressed', 10], ['Make lunch', 10, true], ['Pack bag', 5]]),
  T('School', '🎒', [['Shower', 15], ['Get dressed', 10], ['Pack books & laptop', 5], ['Breakfast', 10, true]]),
  T('Date night', '💘', [['Shower', 15], ['Skincare', 10], ['Makeup', 30], ['Hair', 20], ['Get dressed', 15], ['Perfume & accessories', 5]]),
  T('Night out', '🪩', [['Shower', 15], ['Skincare', 10], ['Makeup', 45], ['Hair', 30], ['Get dressed', 15], ['Perfume & accessories', 5], ['Pack bag', 5], ['Take pictures', 15, true]]),
  T('Formal event', '🎩', [['Shower', 20], ['Skincare', 10], ['Makeup', 45], ['Hair', 40], ['Get dressed', 20], ['Accessories', 10], ['Pack bag', 5]]),
  T('Gym', '🏋️', [['Change into gym clothes', 5], ['Fill water bottle', 2], ['Pack towel & headphones', 3]]),
  T('Medical appointment', '🩺', [['Shower', 15, true], ['Get dressed', 10], ['Gather insurance card & ID', 5], ['Write down questions', 10, true]]),
  T('Interview', '🤝', [['Shower', 15], ['Get dressed', 15], ['Hair & grooming', 15], ['Review notes', 15], ['Print CV', 5, true]]),
  T('Travel', '🧳', [['Shower', 15], ['Final pack', 20], ['Check documents', 5], ['Unplug & lock up', 5]]),
];
export function makePrepRoutine(today: DateKey, name: string, icon = '✨', steps: [string, number, boolean?][] = []): Routine {
  return { id: uid('rt'), name, icon, color: '#9d8bd1', category: 'prep', schedule: { start: today, rec: { kind: 'none' } }, active: true, steps: steps.map(([title, minutes, optional]) => ({ id: uid('st'), title, minutes, ...(optional ? { optional: true } : {}) })) };
}

export const CHECKLIST_TEMPLATES = [
  { name: 'Everyday essentials', items: ['Phone', 'Keys', 'Wallet', 'Headphones', 'Charger', 'Lip gloss', 'ID'] },
  { name: 'Medical appointment', items: ['Insurance card', 'ID', 'Appointment paperwork', 'Medication list'] },
  { name: 'Work', items: ['Work ID', 'Lunch', 'Water bottle', 'Laptop', 'Uniform'] },
  { name: 'Gym', items: ['Water bottle', 'Towel', 'Headphones', 'Gym shoes'] },
];
export const bringKey = (evId: string, date: DateKey, item: string) => `bring:${evId}@${date}:${item.toLowerCase()}`;

// ── the plan ────────────────────────────────────────────────
export type BlockKind = 'prep' | 'buffer' | 'travel' | 'early' | 'event' | 'return';
export interface PlanBlock { kind: BlockKind; label: string; from: number; to: number }
export interface EventPlan {
  date: DateKey;
  start: number; end?: number;
  arrive: number; earlyMin: number;
  travelMin?: number; travelSource?: 'event' | 'trip' | 'place';
  leave?: number; bufferMin: number;
  readyBy?: number; prepMin: number; prepStart?: number;
  returnStart?: number; returnEnd?: number;
  fromName?: string; toName?: string;
  noTravel: boolean;
  /** What's needed to finish the calculation. */
  missing: string[];
  blocks: PlanBlock[];
  overridden: { leave?: boolean; prepStart?: boolean };
}

/** Does this event have any planning details worth calculating? */
export const isPlanned = (ev: CalEvent) => !!(ev.travelMin || ev.transport || ev.locationId || ev.address || ev.prepRoutineIds?.length || ev.extraPrepMin || ev.arriveEarlyMin || ev.departBufferMin || ev.overrides);

/** Where you set off from: a saved place, or wherever your previous event that day was. */
export function originOf(s: AppState, ev: CalEvent, date: DateKey): { id?: string; name?: string } {
  if (ev.fromId === 'prev') {
    const prev = s.events.filter((x) => x.id !== ev.id && x.schedule.time && x.schedule.time < (ev.schedule.time ?? '99') && occursOn(x.schedule, date)).sort((a, b) => (b.schedule.time ?? '').localeCompare(a.schedule.time ?? ''))[0];
    if (prev) return { id: prev.locationId, name: placeById(s, prev.locationId)?.name ?? prev.location ?? prev.title };
    return {};
  }
  const p = placeById(s, ev.fromId ?? placeById(s, ev.locationId)?.fromId);
  return p ? { id: p.id, name: p.name } : {};
}

function travelOf(s: AppState, ev: CalEvent, date: DateKey): { min?: number; source?: EventPlan['travelSource'] } {
  if (ev.travelMin != null) return { min: ev.travelMin, source: 'event' };
  const from = originOf(s, ev, date).id;
  const trip = journeyMin(s, from, ev.locationId, ev.transport ?? placeById(s, ev.locationId)?.transport);
  if (trip != null) return { min: trip, source: 'trip' };
  const place: SavedLocation | undefined = placeById(s, ev.locationId);
  if (place?.travelMin != null && (!from || !place.fromId || place.fromId === from)) return { min: place.travelMin, source: 'place' };
  return {};
}

/** The full backward schedule for one occurrence of an event. Works across midnight. */
export function planEvent(s: AppState, ev: CalEvent, date: DateKey): EventPlan | null {
  if (!ev.schedule.time) return null;
  const start = at(date, ev.schedule.time);
  let end = ev.schedule.endTime ? at(date, ev.schedule.endTime) : undefined;
  if (end != null && end <= start) end += 24 * 60 * MIN; // ends after midnight
  const place = placeById(s, ev.locationId);
  const transport = ev.transport ?? place?.transport;
  const noTravel = transport === 'none' || transport === 'virtual';
  const earlyMin = ev.arriveEarlyMin ?? place?.arriveEarlyMin ?? 0;
  const bufferMin = ev.departBufferMin ?? 0;
  const arrive = start - earlyMin * MIN;
  const missing: string[] = [];
  const tr = noTravel ? { min: 0, source: undefined } : travelOf(s, ev, date);
  // An HH:MM override is the clock time on or before the event.
  const clock = (hm: string) => { let t = at(date, hm as never); while (t > start) t -= 24 * 60 * MIN; return t; };
  let leave = ev.overrides?.leave ? clock(ev.overrides.leave) : tr.min != null ? arrive - tr.min * MIN : undefined;
  if (leave == null && !noTravel) missing.push('travel time');
  if (noTravel) leave = undefined;
  const prepMin = prepMinutes(s, ev);
  const readyBy = noTravel ? arrive - bufferMin * MIN : leave != null ? leave - bufferMin * MIN : undefined;
  let prepStart = ev.overrides?.prepStart ? clock(ev.overrides.prepStart) : readyBy != null && prepMin > 0 ? readyBy - prepMin * MIN : undefined;
  if (!prepMin && !ev.overrides?.prepStart) prepStart = undefined;
  const fromName = noTravel ? undefined : originOf(s, ev, date).name;
  const toName = place?.name ?? ev.location;
  const blocks: PlanBlock[] = [];
  if (prepStart != null && readyBy != null) blocks.push({ kind: 'prep', label: `Get ready: ${ev.title}`, from: prepStart, to: readyBy });
  if (readyBy != null && bufferMin && leave != null) blocks.push({ kind: 'buffer', label: 'Final check before leaving', from: readyBy, to: leave });
  if (leave != null && tr.min) blocks.push({ kind: 'travel', label: `Travel${toName ? ` to ${toName}` : ''}`, from: leave, to: arrive });
  if (earlyMin) blocks.push({ kind: 'early', label: 'Arrive early', from: arrive, to: start });
  blocks.push({ kind: 'event', label: ev.title, from: start, to: end ?? start + 60 * MIN });
  let returnStart: number | undefined, returnEnd: number | undefined;
  if (ev.returnTrip && !noTravel) {
    const back = ev.returnTravelMin ?? tr.min;
    returnStart = end ?? start + 60 * MIN;
    if (back != null) { returnEnd = returnStart + back * MIN; blocks.push({ kind: 'return', label: `Head back${fromName ? ` to ${fromName}` : ''}`, from: returnStart, to: returnEnd }); }
    else missing.push('return travel time');
  }
  return { date, start, end, arrive, earlyMin, travelMin: tr.min, travelSource: tr.source, leave, bufferMin, readyBy, prepMin, prepStart, returnStart, returnEnd, fromName, toName, noTravel, missing, blocks, overridden: { leave: !!ev.overrides?.leave, prepStart: !!ev.overrides?.prepStart } };
}

/** Plans whose blocks touch this day (includes tomorrow's events that need you to start today). */
export function plansTouching(s: AppState, date: DateKey): { ev: CalEvent; plan: EventPlan }[] {
  const dayStart = at(date), dayEnd = at(addDays(date, 1));
  const out: { ev: CalEvent; plan: EventPlan }[] = [];
  for (const d of [date, addDays(date, 1)]) for (const ev of s.events) {
    if (!isPlanned(ev) || !occursOn(ev.schedule, d)) continue;
    const plan = planEvent(s, ev, d); if (!plan) continue;
    if (plan.blocks.some((b) => b.to > dayStart && b.from < dayEnd)) out.push({ ev, plan });
  }
  return out;
}

/** Running late: how far behind, and what each fix buys you. */
export interface LateReport {
  now: number; leave?: number; minutesToLeave?: number; remainingPrep: number; optionalLeft: number;
  arriveAt?: number; lateForEarly: number; lateForStart: number; quickSaves?: number;
}
export function runningLate(s: AppState, ev: CalEvent, date: DateKey, now: number, doneStepIds: string[] = []): LateReport | null {
  const p = planEvent(s, ev, date); if (!p) return null;
  const steps = prepRoutinesOf(s, ev).flatMap((r) => stepsFor(ev, r)).filter((x) => !doneStepIds.includes(x.id));
  const remainingPrep = stepsMinutes(steps) + (doneStepIds.length ? 0 : ev.extraPrepMin ?? 0);
  const optionalLeft = steps.filter((x) => x.optional).reduce((m, x) => m + (x.minutes ?? 0), 0);
  const readyAt = now + (remainingPrep + p.bufferMin) * MIN;
  const leaveAt = p.leave != null ? Math.max(readyAt, now) : undefined;
  const arriveAt = leaveAt != null && p.travelMin != null ? leaveAt + p.travelMin * MIN : p.noTravel ? readyAt : undefined;
  const late = (target: number) => (arriveAt != null ? Math.max(0, Math.round((arriveAt - target) / MIN)) : 0);
  return {
    now, leave: p.leave, minutesToLeave: p.leave != null ? Math.round((p.leave - now) / MIN) : undefined,
    remainingPrep, optionalLeft, arriveAt,
    lateForEarly: late(p.arrive), lateForStart: late(p.start),
  };
}

/** Prep, travel or event blocks that overlap another event or another plan on this day. */
export function prepConflicts(s: AppState, date: DateKey): { a: string; b: string; at: number }[] {
  const plans = plansTouching(s, date);
  const spans: { id: string; label: string; from: number; to: number }[] = [];
  for (const { ev, plan } of plans) for (const b of plan.blocks) spans.push({ id: ev.id, label: b.kind === 'event' ? ev.title : b.label, from: b.from, to: b.to });
  for (const ev of s.events) {
    if (isPlanned(ev) || !ev.schedule.time || !ev.blocksTime || !occursOn(ev.schedule, date)) continue;
    const from = at(date, ev.schedule.time); let to = ev.schedule.endTime ? at(date, ev.schedule.endTime) : from + 60 * MIN; if (to <= from) to += 24 * 60 * MIN;
    spans.push({ id: ev.id, label: ev.title, from, to });
  }
  const out: { a: string; b: string; at: number }[] = [];
  spans.sort((x, y) => x.from - y.from);
  for (let i = 0; i < spans.length; i++) for (let j = i + 1; j < spans.length; j++) {
    const x = spans[i], y = spans[j];
    if (y.from >= x.to) break;
    if (x.id !== y.id) out.push({ a: x.label, b: y.label, at: y.from });
  }
  return out;
}

/** Keep an event's earlier-day prep jobs as linked to-dos: same ids every time, so no duplicates. */
export function syncPrepTasks(s: AppState, ev: CalEvent, date: DateKey | undefined) {
  const want = new Map<string, { title: string; due: DateKey }>();
  if (date) (ev.prepTasks ?? []).forEach((p, i) => { if (p.title.trim()) want.set(`${ev.id}-prep${i}`, { title: p.title.trim(), due: addDays(date, -Math.max(0, p.daysBefore)) }); });
  s.tasks = s.tasks.filter((t) => t.eventId !== ev.id || want.has(t.id) || !!s.completions[`task:${t.id}@once`]);
  for (const [id, w] of want) {
    const t = s.tasks.find((x) => x.id === id);
    if (t) { t.title = w.title; t.due = w.due; }
    else s.tasks.push({ id, title: w.title, kind: 'todo', priority: 'medium', due: w.due, subtasks: [], createdAt: Date.now(), eventId: ev.id, notes: `For ${ev.title}` });
  }
}

// ── progressive reminders ───────────────────────────────────
export interface StageNote { key: string; stage: EventStage; at: number; title: string; body: string; alarm: boolean; until: number }
/** The reminders this event occurrence should send, each at most once (keyed). */
export function stageNotes(s: AppState, ev: CalEvent, plan: EventPlan): StageNote[] {
  const on = new Set(stagesFor(s, ev));
  const k = (st: EventStage, atMs: number) => `evstage:${ev.id}@${plan.date}:${st}:${Math.round(atMs / MIN)}`; // a moved time gets a fresh reminder, the same time never repeats
  const out: StageNote[] = [];
  const add = (st: EventStage, atMs: number | undefined, title: string, body: string, alarm = false, until?: number) => { if (atMs != null && on.has(st)) out.push({ key: k(st, atMs), stage: st, at: atMs, title, body, alarm, until: until ?? atMs + 30 * MIN }); };
  const hm = (ms: number) => { const d = new Date(ms); return `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}${d.getHours() < 12 ? 'am' : 'pm'}`; };
  const important = !!ev.alarm?.enabled;
  if (on.has('nightBefore')) { const nb = new Date(plan.start); nb.setDate(nb.getDate() - 1); nb.setHours(20, 0, 0, 0); add('nightBefore', nb.getTime(), `Tomorrow: ${ev.title}`, `${plan.prepStart != null ? `Start getting ready at ${hm(plan.prepStart)}. ` : ''}${plan.leave != null ? `Leave by ${hm(plan.leave)}.` : `Starts ${hm(plan.start)}.`}${ev.bring?.length ? ` Bring: ${ev.bring.slice(0, 4).join(', ')}.` : ''}`, false, plan.start); }
  if (plan.prepStart != null) {
    add('prep30', plan.prepStart - 30 * MIN, `Get ready in 30 min: ${ev.title}`, 'Wrap up what you’re doing.');
    add('prep15', plan.prepStart - 15 * MIN, `Get ready in 15 min: ${ev.title}`, 'Almost time.');
    add('prepStart', plan.prepStart, `Time to get ready ✨`, `${ev.title} at ${hm(plan.start)}.`, important);
  }
  if (plan.leave != null) {
    add('leave15', plan.leave - 15 * MIN, `15 min until you leave`, `${ev.title}${plan.toName ? ` at ${plan.toName}` : ''}.`);
    add('leave5', plan.leave - 5 * MIN, `Leaving in 5 minutes`, ev.bring?.length ? `Grab: ${ev.bring.join(', ')}.` : 'Grab your things.');
    add('leave', plan.leave, `Time to head out! 🚪`, `${ev.title} at ${hm(plan.start)}.${plan.travelMin ? ` About ${plan.travelMin} min to get there.` : ''}`, true);
  }
  if (!plan.noTravel) add('arrive', plan.arrive, `Have you arrived?`, ev.title, false, plan.start + 15 * MIN);
  add('start', plan.start, `Starting now: ${ev.title}`, plan.toName ?? '');
  if (plan.end != null) add('after', plan.end + 15 * MIN, `How did ${ev.title} go?`, 'Tap to jot a note, or ignore.', false, plan.end + 6 * 60 * MIN);
  if (ev.returnTrip && plan.returnStart != null) add('return', plan.returnStart, `Time to head back`, plan.returnEnd ? `About ${Math.round((plan.returnEnd - plan.returnStart) / MIN)} min.` : '');
  return out;
}

// ── learning how long steps really take ─────────────────────
export interface StepLearning { routineId: string; stepId: string; title: string; estimate: number; average: number; samples: number[] }
/** Compare each step's estimate with timed runs. Only clean sessions count: started in the runner,
 *  ticked in order, and no gap that looks like a break (over 3× the estimate or 3 hours). */
export function learnDurations(s: AppState, r: Routine, minSamples = 3): StepLearning[] {
  const sessions = Object.entries(s.stepTimes ?? {}).filter(([k, t]) => k.startsWith(`routine:${r.id}@`) && t.__start);
  const out: StepLearning[] = [];
  for (const st of r.steps) {
    if (!st.minutes) continue;
    const samples: number[] = [];
    for (const [, t] of sessions.slice(-10)) {
      const i = r.steps.findIndex((x) => x.id === st.id);
      const prev = i === 0 ? t.__start : t[r.steps[i - 1].id];
      const mine = t[st.id];
      if (!prev || !mine || mine <= prev) continue;
      const m = (mine - prev) / MIN;
      if (m < 0.5 || m > Math.max(st.minutes * 3, 5) || m > 180) continue;
      samples.push(Math.round(m));
    }
    const last = samples.slice(-5);
    if (last.length < minSamples) continue;
    const average = Math.round(last.reduce((a, b) => a + b, 0) / last.length);
    if (Math.abs(average - st.minutes) >= Math.max(5, st.minutes * 0.2)) out.push({ routineId: r.id, stepId: st.id, title: st.title, estimate: st.minutes, average, samples: last });
  }
  return out;
}
