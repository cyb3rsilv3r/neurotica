// Acceptance tests for appointment, preparation and travel planning.
import { describe, it, expect } from 'vitest';
import { initialState } from '../src/core/defaults';
import { planEvent, plansTouching, prepConflicts, runningLate, makePrepRoutine, stepsFor, prepMinutes, mapsLinks, rememberJourney, isPassenger } from '../src/core/prep';
import { at, MIN } from '../src/core/time';
import type { CalEvent } from '../src/core/types';

const D = '2026-11-23';
const hm = (ms: number) => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
function setup() {
  const s = initialState(at(D, '06:00') - 86_400_000, false);
  const r = makePrepRoutine(D, 'Get ready', '✨', [['Shower', 20], ['Dress', 25], ['Hair', 15, true]]);
  s.routines.push(r);
  const ev: CalEvent = { id: 'ev1', title: 'Doctor', kind: 'appointment', blocksTime: true, schedule: { start: D, time: '15:00', endTime: '15:30', rec: { kind: 'none' } }, travelMin: 60, departBufferMin: 15, arriveEarlyMin: 15, prepRoutineIds: [r.id], transport: 'transit' };
  s.events.push(ev);
  return { s, ev, r };
}

describe('backward scheduling', () => {
  it('#1 3pm, 1h prep, 1h travel, 15 buffer, 15 early → start getting ready 12:30', () => {
    const { s, ev } = setup();
    const p = planEvent(s, ev, D)!;
    expect(hm(p.arrive)).toBe('14:45');
    expect(hm(p.leave!)).toBe('13:45');
    expect(hm(p.readyBy!)).toBe('13:30');
    expect(hm(p.prepStart!)).toBe('12:30');
    expect(p.blocks.map((b) => b.kind)).toEqual(['prep', 'buffer', 'travel', 'early', 'event']);
    expect(p.missing).toEqual([]);
  });
  it('#2 changing the time moves every linked block; nothing is stored, so no duplicates', () => {
    const { s, ev } = setup();
    ev.schedule.time = '17:00'; ev.schedule.endTime = '17:30';
    const p = planEvent(s, ev, D)!;
    expect(hm(p.prepStart!)).toBe('14:30');
    expect(hm(p.leave!)).toBe('15:45');
    expect(plansTouching(s, D).filter((x) => x.ev.id === 'ev1').length).toBe(1);
  });
  it('#3 customising a prep routine for one event leaves the template alone', () => {
    const { s, ev, r } = setup();
    const before = JSON.stringify(r.steps);
    ev.prepSteps = { [r.id]: stepsFor(ev, r).filter((x) => x.title !== 'Shower').map((x) => ({ ...x })) };
    expect(prepMinutes(s, ev)).toBe(40);
    expect(JSON.stringify(r.steps)).toBe(before);
    const other: CalEvent = { ...ev, id: 'ev2', prepSteps: undefined };
    expect(prepMinutes(s, other)).toBe(60);
  });
  it('#4 maps links are plain external links (no API, no location needed)', () => {
    const l = mapsLinks('1 Main St, Bronx NY');
    expect(l.google).toContain('google.com/maps/search/?api=1&query=1%20Main%20St');
    expect(l.apple).toContain('maps.apple.com/?q=');
  });
  it('#5 an early event starts its prep the day before (across midnight)', () => {
    const { s, ev } = setup();
    ev.schedule.time = '00:30'; ev.schedule.endTime = '02:00';
    const p = planEvent(s, ev, D)!;
    expect(p.prepStart!).toBeLessThan(at(D));
    expect(hm(p.prepStart!)).toBe('22:00');
    expect(plansTouching(s, '2026-11-22').some((x) => x.ev.id === 'ev1')).toBe(true);
  });
  it('#6 finds prep/travel blocks that clash with another commitment', () => {
    const { s } = setup();
    s.events.push({ id: 'ev3', title: 'Team call', kind: 'work', blocksTime: true, schedule: { start: D, time: '13:00', endTime: '14:00', rec: { kind: 'none' } } });
    const c = prepConflicts(s, D);
    expect(c.some((x) => [x.a, x.b].includes('Team call'))).toBe(true);
  });
  it('#7 running late: remaining prep vs time to leave, and lateness against early arrival vs start', () => {
    const { s, ev } = setup();
    const r = runningLate(s, ev, D, at(D, '13:10'))!;
    expect(r.minutesToLeave).toBe(35);
    expect(r.remainingPrep).toBe(60);
    expect(r.optionalLeft).toBe(15);
    // ready 14:10 + 15 buffer → leave 14:25 → arrive 15:25
    expect(hm(r.arriveAt!)).toBe('15:25');
    expect(r.lateForEarly).toBe(40);
    expect(r.lateForStart).toBe(25);
  });
  it('never invents travel: missing time is reported; saved trips fill it in', () => {
    const { s, ev } = setup();
    delete ev.travelMin;
    s.locations = [{ id: 'home', name: 'Home' }, { id: 'doc', name: 'Doctor' }];
    ev.locationId = 'doc'; ev.fromId = 'home';
    expect(planEvent(s, ev, D)!.missing).toContain('travel time');
    rememberJourney(s, 'home', 'doc', 'transit', 45);
    const p = planEvent(s, ev, D)!;
    expect(p.travelMin).toBe(45); expect(p.travelSource).toBe('trip');
    expect(p.fromName).toBe('Home');
  });
  it('virtual events need no travel; overrides win', () => {
    const { s, ev } = setup();
    ev.transport = 'virtual';
    const p = planEvent(s, ev, D)!;
    expect(p.leave).toBeUndefined(); expect(p.missing).toEqual([]);
    ev.transport = 'transit'; ev.overrides = { leave: '13:30' };
    expect(hm(planEvent(s, ev, D)!.prepStart!)).toBe('12:15');
    expect(isPassenger('drive')).toBe(false); expect(isPassenger('transit')).toBe(true);
    void MIN;
  });
});

import { reconcile, type Fx } from '../src/core/engine';
import { upcomingNotes } from '../src/core/upcoming';
describe('progressive reminders', () => {
  it('sends each stage once, follows a time change, and stops when the event is deleted', () => {
    const { s, ev } = setup();
    const fx: Fx = [];
    reconcile(s, at(D, '12:00') + 60_000, fx);
    reconcile(s, at(D, '12:02'), fx);
    expect(s.inbox.filter((i) => i.title.startsWith('Get ready in 30')).length).toBe(1);
    reconcile(s, at(D, '12:31'), fx);
    expect(s.inbox.some((i) => i.title.startsWith('Time to get ready'))).toBe(true);
    // #2/#15: move it later → fresh times; delete → nothing more
    ev.schedule.time = '16:00'; ev.schedule.endTime = '16:30';
    expect(upcomingNotes(s, at(D, '12:35')).some((n) => n.title.startsWith('Time to head out') && n.at === at(D, '14:45'))).toBe(true);
    s.events = s.events.filter((x) => x.id !== ev.id);
    const before = s.inbox.length;
    reconcile(s, at(D, '14:46'), fx);
    expect(s.inbox.length).toBe(before);
    expect(upcomingNotes(s, at(D, '12:35')).some((n) => n.key.startsWith('evstage:ev1'))).toBe(false);
  });
});

import { learnDurations } from '../src/core/prep';
describe('learning real durations', () => {
  it('suggests a new estimate from clean timed runs only, and never changes it by itself', () => {
    const { s, r } = setup();
    const [a, b] = r.steps; // Shower 20, Dress 25
    s.stepTimes = {};
    for (let i = 0; i < 5; i++) {
      const t0 = at(`2026-11-1${i}`, '09:00');
      s.stepTimes[`routine:${r.id}@2026-11-1${i}`] = { __start: t0, [a.id]: t0 + 30 * MIN, [b.id]: t0 + 55 * MIN };
    }
    s.stepTimes[`routine:${r.id}@2026-11-19`] = { __start: at('2026-11-19', '09:00'), [a.id]: at('2026-11-19', '14:00') }; // a break: ignored
    const l = learnDurations(s, r);
    expect(l.map((x) => [x.title, x.average])).toEqual([['Shower', 30]]);
    expect(r.steps[0].minutes).toBe(20);
  });
});

import { itemsForDay, timelineFor } from '../src/planner/model';
describe('routines on the day', () => {
  it('routines show on the agenda and timeline automatically; untimed morning/evening ones use your morning/night time', () => {
    const s = initialState(at(D, '06:00') - 86_400_000, false);
    s.settings.morningTime = '07:30';
    s.routines.push({ id: 'm1', name: 'Morning', icon: '☀️', color: '#fff', category: 'morning', schedule: { start: D, rec: { kind: 'daily', every: 1 } }, active: true, steps: [{ id: 'a', title: 'Water', minutes: 5 }] });
    s.routines.push({ id: 'g1', name: 'Tidy', icon: '🧹', color: '#fff', category: 'general', schedule: { start: D, time: '18:00', rec: { kind: 'daily', every: 1 } }, active: true, steps: [{ id: 'b', title: 'Tidy', minutes: 15 }] });
    const agenda = itemsForDay(s, D, D).filter((i) => i.kind === 'routine').map((i) => [i.title, i.start]);
    expect(agenda).toEqual(expect.arrayContaining([['Morning', '07:30'], ['Tidy', '18:00']]));
    expect(timelineFor(s, D, D).blocks.filter((b) => b.kind === 'routine').length).toBe(2);
  });
});
