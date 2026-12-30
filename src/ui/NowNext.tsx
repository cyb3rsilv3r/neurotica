// The one card that answers “what do I do right now?”. Now = whatever is
// scheduled at this moment (or the most pressing thing for today); Next = the
// next timed thing. Tap the circle to finish Now; it moves on by itself.
import { running, startActivity, stopActivity } from '../features/actual';
import type { AppState } from '../core/types';
import { act } from '../store/store';
import * as A from '../core/actions';
import { agendaFor, type Entry } from '../core/agenda';
import { timelineFor } from '../planner/model';
import { dateKey, fmtTime, hhmm } from '../core/time';
import { CheckCircle } from './kit';

const toMin = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const rank = (e: Entry) => (e.overdue ? 0 : 1) * 10 + (e.priority === 'high' ? 0 : e.priority === 'medium' ? 1 : 2);

export function nowNext(s: AppState, now: number) {
  const today = dateKey(now); const m = toMin(hhmm(now));
  const blocks = timelineFor(s, today, today).blocks;
  const cur = blocks.find((b) => !b.done && toMin(b.start!) <= m && m < toMin(b.end!));
  const next = blocks.find((b) => toMin(b.start!) > m && (!cur || b.key !== cur.key));
  const open = agendaFor(s, today, today).filter((e) => !e.done && (!e.time || toMin(e.time) <= m) && e.src !== 'petvisit');
  const pick = cur ? null : open.sort((a, b) => rank(a) - rank(b) || (a.time ?? '99').localeCompare(b.time ?? '99'))[0] ?? null;
  return { cur, next, pick };
}

export function NowNextCard({ s, now }: { s: AppState; now: number }) {
  const { cur, next, pick } = nowNext(s, now);
  const tf = s.settings.timeFormat;
  const nowItem = cur ? { key: cur.key, title: cur.title, icon: cur.icon, color: cur.color, sub: `until ${fmtTime(cur.end!, tf)}`, ext: cur.kind === 'external' }
    : pick ? { key: pick.key, title: pick.title, icon: pick.icon, color: pick.color ?? 'rgb(var(--accent))', sub: pick.overdue ? 'overdue' : pick.time ? `since ${fmtTime(pick.time, tf)}` : 'today', ext: false } : null;
  const mins = next ? toMin(next.start!) - toMin(hhmm(now)) : 0;
  const taskId = cur?.kind === 'task' ? cur.id : pick?.src === 'task' ? pick.id : undefined;
  const step = taskId ? s.tasks.find((t) => t.id === taskId)?.subtasks?.find((x) => !x.done) : undefined;
  const doing = running(s);
  return (
    <div className="mx-4 mb-2 rounded-3xl border-2 border-line bg-surface px-3.5 py-2.5" aria-label="Now and next">
      {nowItem ? (
        <div className="flex items-center gap-3">
          {!nowItem.ext && <CheckCircle done={false} color={nowItem.color} onClick={() => act(A.toggleKey, nowItem.key, true)} label={`Done: ${nowItem.title}`} />}
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-bold uppercase tracking-wider text-accent">Now</div>
            <div className="font-bold truncate">{nowItem.icon} {nowItem.title} <span className="font-semibold text-muted text-sm">· {nowItem.sub}</span></div>
            {step && <div className="text-sm truncate">↳ Next step: <b>{step.title}</b></div>}
          </div>
          {!nowItem.ext && (doing?.ref === nowItem.key
            ? <button type="button" onClick={() => stopActivity()} className="shrink-0 rounded-full border-2 border-accent text-accent px-3 min-h-9 text-xs font-bold">■ Stop</button>
            : <button type="button" onClick={() => startActivity(nowItem.title, nowItem.key)} className="shrink-0 rounded-full bg-accent text-accentInk px-3 min-h-9 text-xs font-bold">▶ Start</button>)}
        </div>
      ) : (
        <button type="button" onClick={() => act(A.openCategory, 'planning')} className="w-full text-left">
          <div className="text-[11px] font-bold uppercase tracking-wider text-accent">Now</div>
          <div className="font-bold">Nothing scheduled. <span className="text-muted font-semibold">Pick something from your inbox →</span></div>
        </button>
      )}
      {doing && doing.ref !== nowItem?.key && (
        <div className="mt-1.5 pt-1.5 border-t border-line flex items-center gap-2 text-sm">
          <span className="text-[11px] font-bold uppercase tracking-wider text-muted">Doing</span>
          <span className="truncate flex-1">{doing.title}</span>
          <button type="button" onClick={() => stopActivity()} className="text-xs font-bold text-accent min-h-8">Stop</button>
        </div>
      )}
      {next && (
        <div className="mt-1.5 pt-1.5 border-t border-line flex items-center gap-2 text-sm">
          <span className="text-[11px] font-bold uppercase tracking-wider text-muted w-9">Next</span>
          <span className="truncate flex-1">{next.icon} {next.title}</span>
          <span className="text-muted font-semibold whitespace-nowrap">{mins < 60 ? `in ${mins} min` : fmtTime(next.start!, tf)}</span>
        </div>
      )}
    </div>
  );
}
