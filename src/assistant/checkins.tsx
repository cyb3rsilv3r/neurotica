// Recurring accountability check-ins: "You're scheduled to be doing
// laundry right now. How's it going?" Separate from task alarms: they
// never add strikes or consequences. They only run while Neurotica is
// open (or open in the background on some phones); a closed web app
// can't ring on its own.
import { useEffect, useState } from 'react';
import type { AppState, CheckinConfig } from '../core/types';
import { act, getState, now as clock, toast, useApp } from '../store/store';
import { addDays, dateKey, fromMin, hhmm, toMin } from '../core/time';
import { timelineFor, type Item } from '../planner/model';
import * as C from '../core/commands';
import { Button, cx } from '../ui/kit';
import { isQuiet, pauseFor } from './levels';
import { running, startActivity, stopActivity } from '../features/actual';
import { findTemplate, startGuidedSession } from '../features/guided/session';
import { breakdown } from './parse';
import { pick } from './voice';

export const KINDS: { id: keyof CheckinConfig['every']; name: string; icon: string }[] = [
  { id: 'routine', name: 'Routines', icon: '☀️' }, { id: 'chores', name: 'Chores & cleaning', icon: '🧺' }, { id: 'study', name: 'Studying & classes', icon: '📚' },
  { id: 'work', name: 'Work', icon: '💼' }, { id: 'other', name: 'Other tasks', icon: '📝' }, { id: 'free', name: 'Free time (nothing planned)', icon: '🌿' },
  { id: 'social', name: 'Social plans', icon: '🥂' }, { id: 'sleep', name: 'Sleeping', icon: '😴' },
];
export const INTERVALS = [0, 5, 10, 15, 20, 25, 30, 45, 60, 120, 180];
export const DEFAULT: CheckinConfig = { enabled: false, every: { routine: 10, chores: 10, study: 25, work: 120, other: 30, free: 60, social: 0, sleep: 0 }, askWhenFree: true };
export const configOf = (s: AppState = getState()): CheckinConfig => ({ ...DEFAULT, ...(s.assist?.checkins ?? {}), every: { ...DEFAULT.every, ...(s.assist?.checkins?.every ?? {}) } });
export function setCheckins(p: Partial<CheckinConfig>) {
  act((s: AppState) => { const a = (s.assist ??= { level: 2, byArea: {}, muted: [], shown: {} }); a.checkins = { ...configOf(s), ...p }; });
}

/** What kind of activity a planner block is. */
export function kindOf(b: Item | undefined, s: AppState, nowMin: number): keyof CheckinConfig['every'] {
  const wake = toMin(s.settings.morningTime), bed = toMin(s.settings.nightTime);
  if (!b) return nowMin >= bed + 60 || nowMin < wake - 30 ? 'sleep' : 'free';
  if (b.kind === 'routine') return 'routine';
  const t = b.title.toLowerCase();
  if (b.kind === 'event' || b.kind === 'external') {
    const ev = s.events.find((e) => e.id === b.id);
    if (ev?.kind === 'work' || /\b(work|shift)\b/.test(t)) return 'work';
    if (ev?.kind === 'class' || ev?.kind === 'study' || /\b(class|lecture|study)\b/.test(t)) return 'study';
    return 'social';
  }
  if (/\b(clean|laundry|dishes|tidy|hoover|vacuum|sweep|mop|trash|bins|declutter|organi[sz]e)\b/.test(t)) return 'chores';
  if (/\b(study|homework|essay|revise|assignment|exam|read for|lab)\b/.test(t) || s.tasks.find((x) => x.id === b.id)?.kind === 'homework') return 'study';
  if (/\b(work|email|report|meeting)\b/.test(t)) return 'work';
  return 'other';
}

export interface Due { block?: Item; kind: keyof CheckinConfig['every']; key: string }
/** Is a check-in due right now? Pure, for tests. */
export function dueCheckin(s: AppState, now: number): Due | null {
  const cfg = configOf(s);
  if (!cfg.enabled || isQuiet(s, now) || s.guided?.active && !s.guided.active.minimized) return null;
  const t = dateKey(now); const m = toMin(hhmm(now));
  const block = timelineFor(s, t, t).blocks.find((b) => b.start && b.end && toMin(b.start) <= m && m < toMin(b.end) && !b.done && b.kind !== 'habit');
  const kind = kindOf(block, s, m);
  if (!block && !cfg.askWhenFree && kind === 'free') return null;
  const wkend = [0, 6].includes(new Date(now).getDay());
  const every = kind === 'free' && wkend && cfg.weekendEvery != null ? cfg.weekendEvery : cfg.every[kind];
  if (!every) return null;
  const key = block?.key ?? `free@${t}`;
  const since = cfg.lastKey === key && cfg.last ? cfg.last : block ? now - (m - toMin(block.start!)) * 60_000 : cfg.last ?? 0;
  return now - since >= every * 60_000 ? { block, kind, key } : null;
}

/** Mounted once: checks every 30 s while the app is open and shows the card. */
export function CheckinHost() {
  const s = useApp(); const [due, setDue] = useState<Due | null>(null); const [more, setMore] = useState<'start' | 'stuck' | 'later' | null>(null); const [what, setWhat] = useState('');
  useEffect(() => {
    const tick = () => {
      if (due) return;
      const d = dueCheckin(getState(), clock());
      if (!d) return;
      setCheckins({ last: clock(), lastKey: d.key }); setDue(d); setMore(null);
      notify(d);
    };
    tick(); const i = setInterval(tick, 30_000); return () => clearInterval(i);
  }, [due]);
  if (!due) return null;
  const b = due.block; const task = b?.kind === 'task' ? s.tasks.find((x) => x.id === b.id) : undefined;
  const close = (msg?: string) => { setDue(null); setMore(null); if (msg) toast(msg, 'good'); };
  const wording = configOf(s).wording;
  return (
    <div className="fixed inset-x-0 bottom-0 z-[75] p-3 pb-[calc(env(safe-area-inset-bottom)+12px)]" role="dialog" aria-label="Check-in">
      <div className="rounded-3xl border-2 border-accent/40 bg-surface shadow-2xl p-4 max-w-lg mx-auto">
        <div className="text-xs font-bold uppercase tracking-wide text-muted">Check-in</div>
        {b ? <div className="font-bold text-lg mt-0.5">{wording ? wording.replace('{task}', b.title) : pick([`Hey! You’re scheduled to be doing ${b.title.toLowerCase()} right now. How’s it going?`, `Quick check: how’s “${b.title}” going?`, `Checking in on ${b.title.toLowerCase()} 👀 How’s it going?`])}</div>
          : <div className="font-bold text-lg mt-0.5">{pick(['Nothing’s planned right now. What are you up to?', 'Free time! What are you doing?'])}</div>}
        {!b ? (
          <form className="flex gap-2 mt-3" onSubmit={(e) => { e.preventDefault(); if (what.trim()) { startActivity(what.trim()); setWhat(''); close('Logged'); } }}>
            <input autoFocus value={what} onChange={(e) => setWhat(e.target.value)} placeholder="e.g. resting, cooking, on my phone" aria-label="What you're doing" className="flex-1" />
            <Button type="submit" size="sm" variant="primary">Log</Button>
          </form>
        ) : more === 'start' ? (
          <div className="grid gap-2 mt-3">
            <Button variant="primary" onClick={() => { startActivity(b.title, b.key); close('Started. You’ve got this!'); }}>Start now</Button>
            <Button onClick={() => { guide(b, task?.id); close(); }}>Do it with me</Button>
            <Button onClick={() => setMore('later')}>Move it</Button>
          </div>
        ) : more === 'stuck' ? (
          <div className="grid gap-2 mt-3">
            <Button variant="primary" onClick={() => { guide(b, task?.id); close(); }}>Walk me through it</Button>
            {task && <Button onClick={() => { act((st: AppState) => { const x = st.tasks.find((y) => y.id === task.id); if (x && !x.subtasks.length) x.subtasks = breakdown(x.title).map((t2, i) => ({ id: `st${Date.now()}${i}`, title: t2, done: false })); }); close('Broken into steps. First one’s on your Now card.'); }}>Break it into steps</Button>}
            <Button onClick={() => setMore('later')}>Reorganise: move it</Button>
          </div>
        ) : more === 'later' ? (
          <div className="grid grid-cols-2 gap-2 mt-3">
            {task ? <>
              <Button onClick={() => { const m = toMin(hhmm(clock())) + 60; C.scheduleTask(task.id, dateKey(clock()), fromMin(Math.min(m, 23 * 60)), task.plan?.dur); close('Moved an hour later'); }}>In an hour</Button>
              <Button onClick={() => { C.rescheduleTask(task.id, addDays(dateKey(clock()), 1)); close('Moved to tomorrow'); }}>Tomorrow</Button>
            </> : <p className="col-span-2 text-sm text-muted">Only tasks can be moved from here. Open the planner to change routines or events.</p>}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2 mt-3">
            <Button variant="primary" onClick={() => { if (running(s)?.ref !== b.key) startActivity(b.title, b.key); close(pick(['Love that! 💪', 'Keep going!', 'Nice, carry on ✨'])); }}>On track</Button>
            <Button variant="primary" onClick={() => { act((st: AppState) => { st.completions[b.key] = { at: clock() } as never; }); if (running(s)?.ref === b.key) stopActivity(); close(pick(['Done! 🎉', 'Ticked off ✓', 'Look at you go!'])); }}>Finished</Button>
            <Button onClick={() => setMore('start')}>Haven’t started</Button>
            <Button onClick={() => { startActivity('Got distracted', undefined, 'interruption'); setMore('stuck'); }}>Got distracted</Button>
            <Button onClick={() => setMore('stuck')}>I’m stuck</Button>
            <Button onClick={() => { if (task) act((st: AppState) => { const x = st.tasks.find((y) => y.id === task.id); if (x?.plan) x.plan.dur = (x.plan.dur ?? 30) + 15; }); close(task ? 'Added 15 minutes' : 'Okay, take your time'); }}>Need more time</Button>
            <Button onClick={() => { startActivity('Break', undefined, 'break'); pauseFor(10); close('Enjoy your break. I’ll check back in 10.'); }}>Taking a break</Button>
            <Button onClick={() => setMore('later')}>Reschedule</Button>
          </div>
        )}
        <div className="flex justify-between mt-3 text-sm">
          <button type="button" onClick={() => { pauseFor(60); close('Check-ins paused for an hour'); }} className="font-bold text-muted min-h-9">Pause check-ins</button>
          <button type="button" onClick={() => close()} className={cx('font-bold text-muted min-h-9')}>Dismiss</button>
        </div>
      </div>
    </div>
  );
}

function guide(b: Item, taskId?: string) {
  const tpl = findTemplate(b.title);
  startGuidedSession(tpl ? { template: tpl, taskId } : { name: b.title, steps: breakdown(b.title).map((x) => ({ title: x })), taskId });
}

/** A system notification too, if allowed and the app is in the background. */
function notify(d: Due) {
  try {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted' || document.visibilityState === 'visible') return;
    const body = d.block ? `You’re scheduled to be doing ${d.block.title.toLowerCase()} right now. How’s it going?` : 'What are you up to?';
    void navigator.serviceWorker?.ready.then((r) => r.showNotification('Neurotica check-in', { body, tag: 'checkin', icon: './icon.svg' }));
  } catch { /* not supported */ }
}
