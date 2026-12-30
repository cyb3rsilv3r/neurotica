// Neura + events: plan getting somewhere, running late, and the briefing's
// "where you need to be today". Uses core/prep.ts for every number.
import { act, getState as S, now as clock } from '../store/store';
import * as A from '../core/actions';
import { addDays, dateKey, fmtTime, hhmm, MIN, toMin } from '../core/time';
import type { AppState, CalEvent, RoutineStep } from '../core/types';
import { TRANSPORT, journeysBetween, mapsLinks, originOf, placeById, planEvent, plansTouching, prepConflicts, prepRoutinesOf, runningLate, stepsFor, stepsMinutes, transportOf, type EventPlan } from '../core/prep';
import { io, isCtl, type Option } from './engine';
import { timelineFor } from '../planner/model';

const tf = () => S().settings.timeFormat;
const hm = (ms: number) => fmtTime(hhmm(ms), tf());
const dur = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}` : `${m} min`);
const patchEv = (id: string, p: Partial<CalEvent>) => act((s: AppState) => { const e = s.events.find((x) => x.id === id); if (e) Object.assign(e, p); });
const evById = (id: string) => S().events.find((x) => x.id === id);

export function describePlan(ev: CalEvent, p: EventPlan) {
  const bits = [`${ev.title} at ${hm(p.start)}.`];
  if (p.earlyMin) bits.push(`Arrive by ${hm(p.arrive)}.`);
  if (p.leave != null) bits.push(`Leave${p.fromName ? ` ${p.fromName.toLowerCase() === 'home' ? 'home' : `from ${p.fromName}`}` : ''} by ${hm(p.leave)}.`);
  if (p.prepStart != null) bits.push(`Getting ready takes ${dur(p.prepMin)}, so start at ${hm(p.prepStart)}.`);
  if (p.missing.length) bits.push(`(I still need ${p.missing.join(' and ')} to work out when to leave.)`);
  return bits.join(' ');
}

/** Offer after an event is created by chat. */
export function offerPlanning(evId: string) {
  io.show({ kind: 'suggest', text: 'Want me to work out when to get ready and leave?', options: [{ label: 'Plan getting there', value: 'go' }, { label: 'Not now', value: '__later' }], onPick: () => planEventChat(evId) });
}

/** Guided: place, way of getting there, travel time, getting ready, things to bring. Skip anything. */
export async function planEventChat(evId: string) {
  io.setMode('wizard');
  const ctl = { controls: ['other' as const] };
  try {
    let ev = evById(evId); if (!ev) return;
    const s = S(); const places = s.locations ?? [];
    // Where
    const a = await io.ask(`Where is ${ev.title}?`, { kind: 'choice', options: [...places.map((p) => ({ label: `${p.icon ?? '📍'} ${p.name}`, value: p.id })), { label: 'Somewhere else', value: '__new' }, { label: 'Virtual', value: '__virtual' }, { label: 'No travel needed', value: '__none' }], free: true, ...ctl });
    if (a === null && io.mode() !== 'wizard') return;
    if (a === '__virtual' || a === '__none') patchEv(evId, { transport: a === '__virtual' ? 'virtual' : 'none' });
    else if (typeof a === 'string' && places.some((p) => p.id === a)) { const p = placeById(s, a)!; patchEv(evId, { locationId: p.id, location: ev.location || p.name, transport: ev.transport ?? p.transport, arriveEarlyMin: ev.arriveEarlyMin ?? p.arriveEarlyMin }); }
    else if (typeof a === 'string' && a !== '__new' && !isCtl(a)) patchEv(evId, { location: a });
    else if (a === '__new') { const n = await io.ask('What’s the address or place name?', { kind: 'text', placeholder: 'e.g. 12 Main St', skipLabel: 'Skip', ...ctl }); if (typeof n === 'string' && !isCtl(n)) patchEv(evId, /\d/.test(n) ? { address: n } : { location: n }); }
    ev = evById(evId)!;
    if (ev.transport !== 'virtual' && ev.transport !== 'none') {
      // Coming from
      const from = await io.ask('Where are you coming from?', { kind: 'choice', options: [...places.filter((p) => p.id !== ev!.locationId).map((p) => ({ label: `${p.icon ?? '📍'} ${p.name}`, value: p.id })), { label: '↩️ My previous event', value: 'prev' }], ...ctl });
      if (from === null && io.mode() !== 'wizard') return;
      if (typeof from === 'string' && !isCtl(from)) patchEv(evId, { fromId: from });
      ev = evById(evId)!;
      // How
      if (!ev.transport) {
        const t = await io.ask('How are you getting there?', { kind: 'choice', options: TRANSPORT.filter((x) => x.value !== 'none' && x.value !== 'virtual').map((x) => ({ label: `${x.icon} ${x.label}`, value: x.value })), ...ctl });
        if (t === null && io.mode() !== 'wizard') return;
        if (typeof t === 'string' && !isCtl(t)) patchEv(evId, { transport: t as never });
      }
      ev = evById(evId)!;
      // Travel time: saved trips first, never a guess.
      const date = ev.schedule.start;
      const p0 = planEvent(S(), ev, date);
      if (p0?.travelMin != null) io.say(`I’ve got ${dur(p0.travelMin)} saved for that trip. You can change it in the event.`);
      else {
        const trips = journeysBetween(S(), originOf(S(), ev, date).id, ev.locationId);
        const opts: Option[] = [...trips.map((j) => ({ label: `${transportOf(j.transport)?.icon} ${j.minutes} min (saved)`, value: String(j.minutes) })), ...[15, 30, 45, 60].map((m) => ({ label: `${m} min`, value: String(m) }))];
        const addr = ev.address ?? placeById(S(), ev.locationId)?.address;
        if (addr) io.say(`Not sure how long it takes? Check in your maps app (it may use your location), then come back: ${mapsLinks(addr).googleDirections}`);
        const m = await io.ask('How long does it take to get there? (Your estimate, not live traffic.)', { kind: 'choice', options: opts, free: true, ...ctl });
        if (m === null && io.mode() !== 'wizard') return;
        const n = typeof m === 'string' ? Number(m.match(/\d+/)?.[0]) : NaN;
        if (n > 0) patchEv(evId, { travelMin: n });
      }
      const early = await io.ask('Arrive early by…?', { kind: 'choice', options: [0, 5, 10, 15, 30].map((x) => ({ label: x ? `${x} min` : 'On time is fine', value: String(x) })), ...ctl });
      if (early === null && io.mode() !== 'wizard') return;
      if (typeof early === 'string' && !isCtl(early)) patchEv(evId, { arriveEarlyMin: Number(early) || undefined });
    }
    // Getting ready
    const preps = S().routines.filter((r) => r.category === 'prep');
    if (preps.length) {
      const r = await io.ask('Which getting-ready routine?', { kind: 'multi', options: preps.map((x) => ({ label: `${x.icon} ${x.name}`, value: x.id, hint: dur(stepsMinutes(x.steps)) })), doneLabel: 'These', ...ctl });
      if (r === null && io.mode() !== 'wizard') return;
      if (Array.isArray(r) && r.length) patchEv(evId, { prepRoutineIds: r });
    } else {
      const m = await io.ask('How long do you need to get ready?', { kind: 'choice', options: [10, 20, 30, 45, 60, 90].map((x) => ({ label: dur(x), value: String(x) })), free: true, ...ctl });
      if (m === null && io.mode() !== 'wizard') return;
      const n = typeof m === 'string' ? Number(m.match(/\d+/)?.[0]) : NaN;
      if (n > 0) patchEv(evId, { extraPrepMin: n });
    }
    // Bring
    const lists = S().checklists ?? [];
    if (lists.length) {
      const b = await io.ask('Anything to bring?', { kind: 'multi', options: lists.map((c) => ({ label: c.name, value: c.id })), doneLabel: 'Add', ...ctl });
      if (Array.isArray(b) && b.length) { const items = lists.filter((c) => b.includes(c.id)).flatMap((c) => c.items); patchEv(evId, { bring: [...new Set([...(evById(evId)?.bring ?? []), ...items])] }); }
    }
    ev = evById(evId)!;
    const p = planEvent(S(), ev, ev.schedule.start);
    if (p) io.say(`Here’s the plan ✨ ${describePlan(ev, p)} I’ll remind you when it’s time. Everything’s editable in the event.`);
  } finally { if (io.mode() === 'wizard') io.idle(); }
}

/** Briefing: where you need to be today, when to leave, and how much time you have before getting ready. */
export function briefingEvents(): void {
  const s = S(); const t = dateKey(clock()); const now = clock();
  const today = plansTouching(s, t).filter((x) => x.plan.start > now - 30 * MIN);
  if (!today.length) return;
  for (const { ev, plan } of today.slice(0, 3)) {
    io.say(describePlan(ev, plan));
    const firstNeed = plan.prepStart ?? plan.leave ?? plan.start;
    if (firstNeed < now && plan.start > now) {
      io.show({ kind: 'suggest', text: plan.prepStart != null && plan.prepStart < now ? `You’re past your get-ready time for ${ev.title}. Want running-late options?` : `It’s nearly time to go for ${ev.title}.`, options: [{ label: 'Running late help', value: 'late' }, { label: 'I’m fine', value: '__later' }], onPick: () => runningLateChat(ev.id) });
      continue;
    }
    // Free time before getting ready, minus other blocks
    const free = freeBetween(s, t, now, firstNeed, ev.id);
    if (free >= 15) io.say(`You have ${dur(free)} free before you need to start getting ready.`);
    overlapCheck(ev, plan);
    io.show({ kind: 'suggest', text: `${ev.title}:`, options: [
      { label: 'View appointment', value: 'view' }, { label: 'Getting-ready routine', value: 'prep' }, { label: 'Adjust travel time', value: 'travel' },
      { label: 'Change departure time', value: 'leave' }, ...(ev.bring?.length ? [{ label: 'Things to bring', value: 'bring' }] : []),
      ...(ev.address || placeById(s, ev.locationId)?.address ? [{ label: 'Open in Maps', value: 'maps' }] : []), { label: 'Continue', value: '__later' }],
      onPick: (v) => eventAction(ev.id, plan.date, v) });
  }
  const c = prepConflicts(s, t)[0];
  if (c) io.say(`Heads up: “${c.a}” and “${c.b}” overlap around ${hm(c.at)}.`);
}

function freeBetween(s: AppState, date: string, from: number, to: number, skipEv: string) {
  if (to <= from) return 0;
  let busy = 0;
  for (const b of timelineFor(s, date, date).blocks) {
    if (!b.start || !b.end || b.done || b.id === skipEv) continue;
    const bs = new Date(`${date}T${b.start}:00`).getTime(), be = new Date(`${date}T${b.end}:00`).getTime();
    busy += Math.max(0, Math.min(be, to) - Math.max(bs, from));
  }
  return Math.max(0, Math.round((to - from - busy) / MIN));
}

/** Already did a step this morning (e.g. showered)? Ask before skipping it for this event. Never automatic. */
function overlapCheck(ev: CalEvent, plan: EventPlan) {
  if (ev.schedule.rec.kind !== 'none') return; // per-event customisations would apply to every occurrence
  const s = S(); const t = plan.date;
  const morning = s.routines.find((r) => r.category === 'morning' && r.active);
  if (!morning) return;
  const doneTitles = morning.steps.filter((x) => s.completions[`routine:${morning.id}@${t}`] || s.completions[`step:${morning.id}:${x.id}@${t}`]).map((x) => x.title.toLowerCase());
  for (const r of prepRoutinesOf(s, ev)) {
    const dupes = stepsFor(ev, r).filter((x) => doneTitles.includes(x.title.toLowerCase()));
    if (!dupes.length) continue;
    io.show({ kind: 'suggest', text: `You already did ${dupes.map((x) => x.title.toLowerCase()).join(' and ')} this morning. Skip ${dupes.length > 1 ? 'them' : 'it'} before ${ev.title}?`, options: [{ label: 'Yes, skip for this event', value: 'skip' }, { label: 'No, keep', value: '__later' }], onPick: () => {
      act((st: AppState) => { const e = st.events.find((x) => x.id === ev.id); if (!e) return; const cur = stepsFor(e, r); (e.prepSteps ??= {})[r.id] = cur.filter((x) => !dupes.some((d) => d.id === x.id)); });
      const p2 = planEvent(S(), evById(ev.id)!, plan.date); if (p2) io.say(`Done. ${describePlan(evById(ev.id)!, p2)}`);
    } });
    return;
  }
}

async function eventAction(evId: string, date: string, v: string) {
  const ev = evById(evId); if (!ev) return;
  if (v === 'view') { act(A.go, { view: 'tracker', cat: 'planning', tracker: 'events', param: evId }); window.dispatchEvent(new Event('neurotica:close-assistant')); return; }
  if (v === 'prep') { const rs = prepRoutinesOf(S(), ev); io.say(rs.length ? rs.map((r) => `${r.icon} ${r.name}: ${stepsFor(ev, r).map((x) => `${x.title}${x.minutes ? ` (${x.minutes}m)` : ''}${x.optional ? ' (optional)' : ''}`).join(', ')}`).join('\n') : 'No getting-ready routine on this one yet. Add one in the event’s planning details.'); return; }
  if (v === 'bring') { io.say(`Bring: ${(ev.bring ?? []).join(', ')}`); return; }
  if (v === 'maps') { const addr = ev.address ?? placeById(S(), ev.locationId)?.address; if (addr) { window.open(mapsLinks(addr).googleDirections, '_blank', 'noopener'); io.say('Opened your maps app. It may use your location. Come back and tell me the trip time if it’s different.'); } return; }
  io.setMode('wizard');
  try {
    if (v === 'travel') {
      const m = await io.ask('How many minutes does the trip take? (Your estimate.)', { kind: 'number', placeholder: 'minutes', skipLabel: 'Cancel' });
      const n = Number(m); if (n > 0) { patchEv(evId, { travelMin: n }); const p = planEvent(S(), evById(evId)!, date); if (p) io.say(`Updated. ${describePlan(evById(evId)!, p)}`); }
    }
    if (v === 'leave') {
      const m = await io.ask('What time do you want to leave?', { kind: 'text', placeholder: 'e.g. 1:30pm', skipLabel: 'Cancel' });
      if (typeof m === 'string') { const { takeTime } = await import('./parse'); const t = takeTime(/at /i.test(m) ? m : `at ${m}`).time; if (t) { patchEv(evId, { overrides: { ...evById(evId)?.overrides, leave: t } }); const p = planEvent(S(), evById(evId)!, date); if (p) io.say(`Got it, leaving at ${fmtTime(t, tf())}. ${describePlan(evById(evId)!, p)}`); } }
    }
  } finally { io.idle(); }
}

/** Running late: show the numbers, offer fixes with their effect, never skip anything silently. */
export async function runningLateChat(evId?: string) {
  const s = S(); const now = clock(); const t = dateKey(now);
  const next = evId ? plansTouching(s, t).find((x) => x.ev.id === evId) : plansTouching(s, t).filter((x) => x.plan.start > now).sort((a, b) => a.plan.start - b.plan.start)[0];
  if (!next) { io.say('I don’t see anything coming up today with a time and place. Tell me what you’re late for and I’ll help, or add travel and getting-ready details to the event.'); return; }
  io.setMode('wizard');
  try {
    let { ev } = next; const date = next.plan.date;
    for (let round = 0; round < 6; round++) {
      ev = evById(ev.id)!;
      const r = runningLate(S(), ev, date, clock()); if (!r) break;
      const p = planEvent(S(), ev, date)!;
      const lines: string[] = [];
      if (r.minutesToLeave != null) lines.push(r.minutesToLeave >= 0 ? `You have ${r.minutesToLeave} min before you need to leave, and your getting ready takes about ${r.remainingPrep + p.bufferMin} min.` : `You were due to leave ${-r.minutesToLeave} min ago.`);
      if (r.arriveAt != null) lines.push(r.lateForStart > 0 ? `If you finish everything, you’d arrive around ${hm(r.arriveAt)}: ${r.lateForStart} min after it starts.` : r.lateForEarly > 0 ? `You’d arrive around ${hm(r.arriveAt)}: after your arrive-early time, but before it starts.` : `You’d still arrive on time (${hm(r.arriveAt)}).`);
      else lines.push('I don’t have a travel time for this, so I can’t say when you’d arrive.');
      io.say(lines.join(' '));
      const opts: Option[] = [];
      if (r.optionalLeft) { const arr = r.arriveAt != null ? r.arriveAt - r.optionalLeft * MIN : undefined; opts.push({ label: `Skip optional steps (saves ${r.optionalLeft} min)`, value: 'optional', hint: arr != null ? `arrive ~${hm(arr)}` : undefined }); }
      if (prepRoutinesOf(S(), ev).length) opts.push({ label: 'Choose steps to skip', value: 'pick' });
      opts.push({ label: 'Leave now', value: 'now', hint: p.travelMin != null ? `arrive ~${hm(clock() + p.travelMin * MIN)}` : undefined });
      opts.push({ label: 'Update travel time', value: 'travel' });
      if (ev.address || placeById(S(), ev.locationId)?.address) opts.push({ label: 'Open directions', value: 'maps' });
      opts.push({ label: 'That’s all, thanks', value: 'done' });
      const a0 = await io.ask('What would help?', { kind: 'choice', options: opts, controls: ['other'] });
      const a = typeof a0 === 'string' ? a0 : null;
      if (a === null || a === 'done' || isCtl(a)) break;
      if (a === 'optional' || a === 'pick') {
        const all: { rid: string; st: RoutineStep }[] = prepRoutinesOf(S(), ev).flatMap((rt) => stepsFor(ev, rt).map((st) => ({ rid: rt.id, st })));
        let skip: string[] = all.filter((x) => x.st.optional).map((x) => x.st.id);
        if (a === 'pick') {
          const pk = await io.ask('Which steps should I skip this time?', { kind: 'multi', options: all.map((x) => ({ label: x.st.title, value: x.st.id, hint: `${x.st.minutes ?? 0}m${x.st.optional ? ', optional' : ''}` })), doneLabel: 'Preview' });
          skip = Array.isArray(pk) ? pk : [];
        }
        if (!skip.length) continue;
        const saves = all.filter((x) => skip.includes(x.st.id)).reduce((m, x) => m + (x.st.minutes ?? 0), 0);
        const arr = r.arriveAt != null ? hm(r.arriveAt - saves * MIN) : null;
        const ok = await io.ask(`Skipping ${all.filter((x) => skip.includes(x.st.id)).map((x) => x.st.title).join(', ')} saves ${saves} min${arr ? `, so you’d arrive around ${arr}` : ''}. Do it?`, { kind: 'choice', options: [{ label: 'Yes, skip them', value: 'yes' }, { label: 'No', value: 'no' }] });
        if (ok === 'yes') act((st: AppState) => { const e = st.events.find((x) => x.id === ev.id); if (!e) return; for (const rt of prepRoutinesOf(st, e)) (e.prepSteps ??= {})[rt.id] = stepsFor(e, rt).filter((x) => !skip.includes(x.id)); });
        continue;
      }
      if (a === 'now') { const tt = hhmm(clock()); patchEv(ev.id, { overrides: { ...ev.overrides, leave: tt } }); io.say(`Go go go 🏃 Leaving now${p.travelMin != null ? `, you should get there around ${hm(clock() + p.travelMin * MIN)}` : ''}. Travel safe, being a few minutes late is okay.`); if (ev.bring?.length) io.say(`Don’t forget: ${ev.bring.join(', ')}`); break; }
      if (a === 'travel') { const m = await io.ask('How many minutes is the trip, really?', { kind: 'number', placeholder: 'minutes', skipLabel: 'Cancel' }); const n = Number(m); if (n > 0) patchEv(ev.id, { travelMin: n }); continue; }
      if (a === 'maps') { const addr = ev.address ?? placeById(S(), ev.locationId)?.address!; window.open(mapsLinks(addr).googleDirections, '_blank', 'noopener'); io.say('Opened directions (your maps app may use your location).'); continue; }
    }
  } finally { if (io.mode() === 'wizard') io.idle(); }
}

/** Tomorrow's events that need prep the day before, for the night check-in. */
export function tomorrowHeadsUp(): string | null {
  const s = S(); const t = addDays(dateKey(clock()), 1);
  const plans = plansTouching(s, t).filter((x) => x.plan.date === t);
  if (!plans.length) return null;
  return plans.map(({ ev, plan }) => `Tomorrow: ${describePlan(ev, plan)}${ev.bring?.length ? ` Bring: ${ev.bring.join(', ')}.` : ''}`).join('\n');
}
void toMin;
