// Getting settled in: one small setup step at a time instead of logging your
// whole life on day one. Each step offers a ready-made starter (one tap, all
// editable), a “set it up myself” link, or Skip. After a step is done the card
// rests until tomorrow, unless you ask for another.
import { useEffect } from 'react';
import type { AppState, Habit, Route, Routine } from '../core/types';
import { act, getState, toast } from '../store/store';
import * as A from '../core/actions';
import { dateKey } from '../core/time';
import { uid } from '../core/ids';
import { Button } from './kit';

type Go = Route;
interface StepDef { id: string; title: string; why: string; done: (s: AppState) => boolean; starter?: { label: string; run: () => string }; myself?: { label: string; route: Go } }

const daily = (start: string, time?: string) => ({ start, time, rec: { kind: 'daily' as const, every: 1 } });
const st = (t: string) => ({ id: uid('st'), title: t });

const STEPS: StepDef[] = [
  { id: 'tasks', title: 'Empty your head', why: 'Three things that are on your mind. Messy is fine.', done: (s) => s.tasks.filter((t) => !t.sample).length >= 3,
    myself: { label: 'Open the planner', route: { view: 'category', cat: 'planning' } } },
  { id: 'morning', title: 'A morning routine', why: 'A short list you run through after waking. Finishing it opens your day’s briefing.', done: (s) => s.routines.some((r) => r.category === 'morning'),
    starter: { label: 'Add a 4-step starter', run: () => { act(A.upsert, 'routines', { id: uid('rt'), name: 'Morning routine', icon: '🌤️', color: '#e9a23b', category: 'morning', schedule: daily(dateKey(Date.now()), '08:00'), active: true, steps: [st('Drink a glass of water'), st('Brush teeth'), st('Get dressed'), st('Look at today')] } satisfies Routine); return 'Morning routine added for 8:00. Change anything in the alarm clock.'; } },
    myself: { label: 'Make my own', route: { view: 'tracker', cat: 'routines', tracker: 'routines' } } },
  { id: 'evening', title: 'A wind-down routine', why: 'A few steps that close the day so tomorrow-you is set up.', done: (s) => s.routines.some((r) => r.category === 'evening'),
    starter: { label: 'Add a 3-step starter', run: () => { act(A.upsert, 'routines', { id: uid('rt'), name: 'Wind-down', icon: '🌙', color: '#9d8bd1', category: 'evening', schedule: daily(dateKey(Date.now()), '22:00'), active: true, steps: [st('Phone on charge'), st('Brush teeth'), st('Glance at tomorrow')] } satisfies Routine); return 'Wind-down added for 10pm.'; } },
    myself: { label: 'Make my own', route: { view: 'tracker', cat: 'routines', tracker: 'routines' } } },
  { id: 'habit', title: 'One habit to build', why: 'Just one. More can come later.', done: (s) => s.habits.some((h) => !h.area),
    starter: { label: 'Drink water, daily', run: () => { act(A.upsert, 'habits', { id: uid('hb'), name: 'Drink water', icon: '💧', color: '#5aa2c2', schedule: { start: dateKey(Date.now()), rec: { kind: 'weekly', days: [0, 1, 2, 3, 4, 5, 6] } } } satisfies Habit); return 'Habit added. Tick it in the alarm clock or tell the assistant.'; } },
    myself: { label: 'Pick another', route: { view: 'tracker', cat: 'routines', tracker: 'habits' } } },
  { id: 'meds', title: 'Medication', why: 'If you take something daily, add it once and it’s tracked everywhere.', done: (s) => s.meds.length > 0,
    myself: { label: 'Add medication', route: { view: 'tracker', cat: 'pillbox', tracker: 'meds' } } },
  { id: 'calendar', title: 'Your other calendar', why: 'See your Google or iPhone events on your timeline so you plan around them.', done: () => { try { return JSON.parse(localStorage.getItem('neurotica.calendars') ?? '[]').length > 0; } catch { return false; } },
    myself: { label: 'Connect a calendar', route: { view: 'tracker', cat: 'phone', tracker: 'calendars' } } },
  { id: 'bills', title: 'One bill', why: 'Rent, phone, a subscription: whatever you’d hate to miss.', done: (s) => s.bills.length > 0 || s.subscriptions.length > 0,
    myself: { label: 'Add a bill', route: { view: 'tracker', cat: 'wallet', tracker: 'bills' } } },
];

const settle = (s: AppState) => s.settings.settle ?? { skipped: [] as string[] };
const save = (p: Partial<NonNullable<AppState['settings']['settle']>>) => act(A.updateSettings, { settle: { ...settle(getState()), ...p } });

export function SettleCard({ s }: { s: AppState }) {
  const today = dateKey(Date.now());
  const st0 = settle(s);
  const doneNow = STEPS.filter((x) => x.done(s)).length;
  // Progress is remembered in settings, so steps done anywhere (even with the room closed) count.
  useEffect(() => {
    if (st0.count === undefined) save({ count: doneNow });
    else if (doneNow > st0.count) save(st0.day === today ? { count: doneNow } : { count: doneNow, day: today, finished: ['x'] });
  }, [doneNow]); // eslint-disable-line
  const todo = STEPS.filter((x) => !x.done(s) && !st0.skipped.includes(x.id));
  if (!todo.length || s.settings.demoData) return null;
  const doneCount = STEPS.length - todo.length;
  // One step a day: once something got done today, the card rests.
  const resting = st0.day === today && (st0.finished ?? []).length > 0;
  if (resting) return (
    <div className="mx-4 mb-2 flex items-center gap-2 text-sm text-muted px-1">
      <span className="flex-1">✓ Today’s setup step is done. {todo.length} more, one a day.</span>
      <button type="button" onClick={() => save({ day: '' })} className="font-bold underline min-h-8">Do another now</button>
    </div>
  );
  const step = todo[0];
  const finish = () => save({ day: today, finished: [step.id], count: doneNow + 1 });
  return (
    <div className="mx-4 mb-2 rounded-3xl border-2 border-dashed border-accent/50 bg-surface/80 px-3.5 py-2.5" aria-label="Getting settled">
      <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider"><span className="text-accent">Getting settled · {doneCount + 1} of {STEPS.length}</span>
        <button type="button" onClick={() => save({ skipped: [...st0.skipped, step.id] })} className="text-muted normal-case tracking-normal underline min-h-8 px-1">Skip</button></div>
      <div className="font-bold">{step.title}</div>
      <p className="text-sm text-muted">{step.why}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {step.starter && <Button size="sm" variant="primary" onClick={() => { toast(step.starter!.run(), 'good'); finish(); }}>{step.starter.label}</Button>}
        {step.myself && <Button size="sm" variant={step.starter ? 'secondary' : 'primary'} onClick={() => { act(A.go, step.myself!.route); }}>{step.myself.label}</Button>}
      </div>
    </div>
  );
}

