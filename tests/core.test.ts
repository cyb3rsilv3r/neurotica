import { describe, it, expect } from 'vitest';
import { produce } from 'immer';
import type { AppState } from '../src/core/types';
import { initialState } from '../src/core/defaults';
import { reconcile, ringing, type Fx } from '../src/core/engine';
import { agendaFor } from '../src/core/agenda';
import { safeToSpend, availableFunds, stepDone } from '../src/core/derive';
import * as A from '../src/core/actions';
import { at, dateKey, addDays, MIN } from '../src/core/time';

const T0 = new Date(2026, 10, 23, 7, 0).getTime(); // Mon 07:00
const today = dateKey(T0);
function run(s: AppState, t: number, fn?: (d: AppState, t: number, fx: Fx) => void) {
  const fx: Fx = [];
  return { s: produce(s, (d) => { fn?.(d, t, fx); reconcile(d, t, fx); }), fx };
}
const fresh = () => { const s = initialState(T0 - 86_400_000, true); s.settings.checkInAlarms = false; return s; };

describe('agenda & interconnection', () => {
  it('pulls homework, bills, meds, routines, plants, events into one agenda', () => {
    const s = fresh();
    const srcs = new Set(agendaFor(s, today, today).map((e) => e.src));
    for (const x of ['task', 'event', 'routine', 'med', 'habit', 'plant', 'workout']) expect(srcs.has(x as any)).toBe(true);
    const hw = s.tasks.find((t) => t.kind === 'homework')!;
    expect(agendaFor(s, hw.due!, today).some((e) => e.id === hw.id)).toBe(true);
  });

  it('completing a med step in a routine logs the dose everywhere', () => {
    let s = fresh();
    const r = s.routines[0]; const key = `routine:${r.id}@${today}`;
    const medStep = r.steps.find((x) => x.medId)!;
    s = run(s, T0, (d, n, fx) => A.toggleStep(d, n, fx, key, medStep.id)).s;
    const dose = agendaFor(s, today, today).find((e) => e.src === 'med')!;
    expect(dose.done).toBe(true);
    // and the reverse: dose logged elsewhere shows the step done
    let s2 = fresh(); const r2 = s2.routines[0];
    const d2 = agendaFor(s2, today, today).find((e) => e.src === 'med')!;
    s2 = run(s2, T0, (d, n, fx) => A.toggleEntry(d, n, fx, d2, true)).s;
    expect(stepDone(s2, r2, `routine:${r2.id}@${today}`, r2.steps.find((x) => x.medId)!.id)).toBe(true);
  });

  it('partial bill payments update spending and only complete when fully paid', () => {
    let s = fresh(); s.createdAt = T0 - 40 * 86_400_000;
    const bill = s.bills[0];
    const period = `${today.slice(0, 8)}01`;
    const before = availableFunds(s);
    s = run(s, T0, (d, n, fx) => A.payBill(d, n, fx, bill.id, period, 500)).s;
    expect(availableFunds(s)).toBe(before - 500);
    let e = agendaFor(s, today, today).find((x) => x.key === `bill:${bill.id}@${period}`);
    expect(e?.done).toBe(false);
    s = run(s, T0, (d, n, fx) => A.payBill(d, n, fx, bill.id, period, 700)).s;
    e = agendaFor(s, period, today).find((x) => x.key === `bill:${bill.id}@${period}`);
    expect(e?.done).toBe(true);
  });

  it('watering from the agenda moves the plant schedule forward', () => {
    let s = fresh();
    const e = agendaFor(s, today, today).find((x) => x.src === 'plant')!;
    s = run(s, T0, (d, n, fx) => A.toggleEntry(d, n, fx, e, true)).s;
    const after = agendaFor(s, today, today).find((x) => x.key === e.key)!;
    expect(after.done).toBe(true);
    expect(agendaFor(s, addDays(today, 1), today).some((x) => x.id === e.id)).toBe(false);
  });

  it('shopping checkout becomes spending', () => {
    let s = fresh();
    const l = s.shopping[0];
    s = run(s, T0, (d, n, fx) => A.updateShopping(d, n, fx, l.id, l.items.map((i) => ({ ...i, checked: true })))).s;
    const n0 = s.transactions.length;
    s = run(s, T0, (d, n, fx) => A.checkout(d, n, fx, l.id)).s;
    expect(s.transactions.length).toBe(n0 + 1);
    expect(s.shopping[0].items.length).toBe(0);
  });

  it('safe-to-spend subtracts upcoming commitments and buffer', () => {
    const s = fresh();
    const r = safeToSpend(s, today);
    expect(r.safe).toBeCloseTo(r.available - r.committed - r.buffer);
    expect(r.items.length).toBeGreaterThan(0);
  });
});

describe('alarms', () => {
  it('rings at the time, "No" retries after the interval, "Yes" completes everywhere', () => {
    let s = fresh();
    const t = at(today, '08:30');
    let r = run(s, t); s = r.s;
    const key = ringing(s, t).find((k) => k.startsWith('med:'))!;
    expect(key).toBeTruthy();
    expect(r.fx.some((e) => e.type === 'ring')).toBe(true);
    s = run(s, t + MIN, (d, n, fx) => A.answerAlarm(d, n, fx, key, false)).s;
    expect(ringing(s, t + 5 * MIN)).not.toContain(key);
    r = run(s, t + 12 * MIN); s = r.s;
    expect(ringing(s, t + 12 * MIN)).toContain(key);
    expect(s.alarms[key].rings).toBe(2);
    // no duplicate ring when reconciling again
    const again = run(s, t + 12 * MIN + 1000);
    expect(again.fx.filter((e) => e.type === 'ring').length).toBe(0);
    s = run(s, t + 13 * MIN, (d, n, fx) => A.answerAlarm(d, n, fx, key, true)).s;
    expect(ringing(s, t + 60 * MIN)).not.toContain(key);
    expect(agendaFor(s, today, today).find((e) => e.key === key)!.done).toBe(true);
  });

  it('strict mode locks after repeated "No"', () => {
    let s = fresh(); s.settings.strictMode = true;
    const t = at(today, '08:30');
    s = run(s, t).s;
    const key = ringing(s, t)[0];
    for (let i = 0; i < 3; i++) s = run(s, t + (i * 11 + 1) * MIN, (d, n, fx) => A.answerAlarm(d, n, fx, key, false)).s;
    expect(s.locks.filter((l) => !l.releasedAt).length).toBe(1);
    s = run(s, t + 40 * MIN, (d, n, fx) => A.answerAlarm(d, n, fx, key, true)).s;
    expect(s.locks.filter((l) => !l.releasedAt).length).toBe(0);
  });

  it('bill reminders land in the inbox once', () => {
    let s = fresh();
    s = run(s, T0).s;
    const n = s.inbox.length;
    s = run(s, T0 + MIN).s;
    expect(s.inbox.length).toBe(n);
  });
});

describe('alarm snooze and skip', () => {
  it('snooze pushes the ring out; "not today" silences it until tomorrow', async () => {
    const E = await import('../src/core/engine');
    const s = initialState(T0 - 86_400_000, false);
    s.settings.checkInAlarms = true; s.settings.morningTime = '08:00';
    const fx: any[] = [];
    const nine = new Date(T0); nine.setHours(9, 0, 0, 0);
    E.reconcile(s, +nine, fx);
    const key = Object.keys(s.alarms).find((k) => k.startsWith('checkin:morning'))!;
    expect(key).toBeTruthy();
    E.snoozeAlarm(s, fx, +nine, key, 60);
    expect(E.ringing(s, +nine + 30 * 60000)).not.toContain(key);
    expect(E.ringing(s, +nine + 61 * 60000)).toContain(key);
    E.dismissAlarmToday(s, fx, +nine, key);
    E.reconcile(s, +nine + 3 * 3600000, fx);
    expect(E.ringing(s, +nine + 3 * 3600000)).not.toContain(key);
  });
});
