// Weekly reset: a 5-minute look at the week ahead that ends in a rough plan.
// Shows what's fixed or due each day, lets you drop inbox tasks onto days
// with one tap, and holds three priorities for the week.
import { useState } from 'react';
import type { AppState } from '../core/types';
import { act, useApp } from '../store/store';
import * as A from '../core/actions';
import { agendaFor } from '../core/agenda';
import { outsideEventsOn } from './calendars';
import { addDays, dateKey, fmtDate, fmtTime } from '../core/time';
import { Button, Card, Section, cx } from '../ui/kit';
import { useToday } from './planning';

/** First day of the week containing `d`, respecting Monday/Sunday start. */
export function weekStartOf(d: string, weekStart: 0 | 1) {
  const [y, m, dd] = d.split('-').map(Number); const x = new Date(y, m - 1, dd);
  const back = (x.getDay() - weekStart + 7) % 7; x.setDate(x.getDate() - back); return dateKey(+x);
}
/** The reset is for the coming week: from the last day of a week (e.g. Sunday) it plans the next one. */
export function resetWeekFor(today: string, weekStart: 0 | 1) {
  const ws = weekStartOf(today, weekStart);
  return addDays(ws, 6) === today ? addDays(ws, 7) : ws;
}

export function WeeklyTracker() {
  const s = useApp(); const today = useToday(); const tf = s.settings.timeFormat;
  const start = resetWeekFor(today, s.settings.weekStart);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i)).filter((d) => d >= today);
  const wk = s.weeks?.[start] ?? { priorities: ['', '', ''] };
  const [pri, setPri] = useState<string[]>(() => [...wk.priorities, '', '', ''].slice(0, 3));
  const inbox = s.tasks.filter((t) => !t.sample && !t.plan && (!t.repeat || t.repeat.kind === 'none') && !s.completions[`task:${t.id}@once`]).slice(0, 12);
  const plan = (id: string, date: string) => act((st: AppState) => { const t = st.tasks.find((x) => x.id === id); if (t) t.plan = { date, dur: t.estMin ?? 30 }; });
  const save = (done = false) => act((st: AppState) => { st.weeks = { ...(st.weeks ?? {}), [start]: { priorities: pri.map((x) => x.trim()), doneAt: done ? Date.now() : st.weeks?.[start]?.doneAt } }; });
  const short = (d: string) => fmtDate(d, { weekday: 'short' }).slice(0, 2);
  return (
    <div>
      <h2 className="text-3xl"><span className="serif-italic">Week of {fmtDate(start, { month: 'short', day: 'numeric' })}</span></h2>
      <p className="text-muted text-sm mt-1">Five minutes: see what’s coming, place a few things, pick what matters.</p>

      <Section title="What’s coming">
        <Card className="!p-0">
          {days.map((d) => {
            const e = agendaFor(s, d, d).filter((x) => x.src === 'event' || x.src === 'bill' || (x.src === 'task' && !x.done && s.tasks.find((t) => t.id === x.id)?.due === d));
            const ext = outsideEventsOn(d); const outfit = (s.outfits ?? []).find((o) => o.scheduled === d);
            return (
              <div key={d} className="flex gap-3 px-3 py-2 border-t border-line first:border-0">
                <div className="w-12 shrink-0"><div className="text-xs font-bold text-muted uppercase">{fmtDate(d, { weekday: 'short' })}</div><div className="font-display text-xl leading-none">{fmtDate(d, { day: 'numeric' })}</div></div>
                <div className="flex-1 min-w-0 text-sm">
                  {[...e.map((x) => `${x.time ? fmtTime(x.time, tf) + ' ' : ''}${x.icon} ${x.src === 'task' ? 'Due: ' : ''}${x.title}`), ...ext.map((x) => `${x.start ? fmtTime(x.start, tf) + ' ' : ''}🗓️ ${x.title}`), ...(outfit ? [`👗 ${outfit.name}`] : [])].map((l, i) => <div key={i} className="truncate">{l}</div>)}
                  {!e.length && !ext.length && !outfit && <span className="text-muted">Open</span>}
                </div>
              </div>
            );
          })}
        </Card>
      </Section>

      {inbox.length > 0 && (
        <Section title="Give these a day">
          <div className="space-y-2">
            {inbox.map((t) => (
              <Card key={t.id} className="!p-2.5">
                <div className="text-sm font-bold truncate">{t.title}{t.due ? <span className="text-muted font-semibold"> · due {fmtDate(t.due, { weekday: 'short' })}</span> : null}</div>
                <div className="flex gap-1 mt-1.5">{days.map((d) => <button key={d} type="button" onClick={() => plan(t.id, d)} aria-label={`Plan ${t.title} for ${fmtDate(d)}`} className={cx('flex-1 rounded-lg min-h-9 text-xs font-bold border-2', t.due === d ? 'border-warn' : 'border-line')}>{short(d)}</button>)}</div>
              </Card>
            ))}
          </div>
        </Section>
      )}

      <Section title="Three things that matter this week">
        <Card>{pri.map((p, i) => <input key={i} value={p} onChange={(e) => setPri(pri.map((x, j) => (j === i ? e.target.value : x)))} onBlur={() => save()} placeholder={['Most important', 'Also important', 'Nice to get done'][i]} aria-label={`Priority ${i + 1}`} className="mb-2 w-full" />)}</Card>
      </Section>
      <Button block size="lg" variant="primary" className="mt-3" onClick={() => { save(true); act(A.openCategory, 'planning'); }}>Done, show my planner</Button>
      {wk.doneAt && <p className="text-xs text-muted text-center mt-2">Reset done {fmtDate(dateKey(wk.doneAt))}.</p>}
    </div>
  );
}

/** A quiet nudge on the last day of the week (or the first, if you missed it). */
export function WeeklyNudge({ s }: { s: AppState }) {
  const today = dateKey(Date.now());
  const ws = weekStartOf(today, s.settings.weekStart);
  const lastDay = addDays(ws, 6) === today; const firstDay = ws === today;
  const target = resetWeekFor(today, s.settings.weekStart);
  if (!(lastDay || firstDay) || s.weeks?.[target]?.doneAt || s.settings.demoData) return null;
  return (
    <button type="button" onClick={() => act(A.go, { view: 'tracker', cat: 'planning', tracker: 'weekly' })} className="mx-4 mb-2 w-[calc(100%-2rem)] text-left rounded-2xl border-2 border-line bg-surface px-3 py-2 text-sm">
      🗓️ <b>{lastDay ? 'Weekly reset' : 'Plan this week'}</b> <span className="text-muted">· 5 minutes to see what’s coming →</span>
    </button>
  );
}
