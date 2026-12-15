// Pieces shared across trackers: agenda rows, date navigation, list rows.
import React from 'react';
import { ChevronLeft, ChevronRight, Bell } from 'lucide-react';
import type { Entry } from '../core/agenda';
import { act, useApp } from '../store/store';
import * as A from '../core/actions';
import { addDays, fmtDate, fmtTime, relDay } from '../core/time';
import { Badge, CheckCircle, cx } from '../ui/kit';

export function EntryRow({ e, showDate, onOpen, compact }: { e: Entry; showDate?: boolean; onOpen?: () => void; compact?: boolean }) {
  const s = useApp();
  const tf = s.settings.timeFormat;
  return (
    <div className={cx('flex items-center gap-3', compact ? 'py-2' : 'py-2.5')}>
      <CheckCircle done={e.done} color={e.color} label={`${e.done ? 'Undo' : 'Complete'} ${e.title}`} onClick={() => act(A.toggleEntry, e)} />
      <button type="button" className="min-w-0 flex-1 text-left" onClick={onOpen ?? (() => act(A.go, e.route))}>
        <div className={cx('font-semibold leading-snug', e.done && 'line-through text-muted')}><span className="mr-1.5" aria-hidden>{e.icon}</span>{e.title}</div>
        <div className="text-xs text-muted flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
          {showDate && <span>{fmtDate(e.date)}</span>}
          {e.time && <span>{fmtTime(e.time, tf)}{e.endTime ? `–${fmtTime(e.endTime, tf)}` : ''}</span>}
          {e.detail && <span className="truncate">{e.detail}</span>}
          {e.overdue && <Badge tone="bad">Overdue</Badge>}
          {e.priority === 'high' && !e.done && <Badge tone="warn">High</Badge>}
          {e.alarm?.enabled && !e.done && <Bell size={12} aria-label="Alarm on" />}
          {e.blocksTime && <Badge>busy</Badge>}
        </div>
      </button>
    </div>
  );
}

export function EntryList({ entries, empty, showDate }: { entries: Entry[]; empty?: React.ReactNode; showDate?: boolean }) {
  if (!entries.length) return <>{empty}</>;
  return <div className="rounded-3xl border-2 border-line bg-surface px-4 py-1 divide-y-2 divide-line/60 shadow-cozy">{entries.map((e) => <EntryRow key={e.key + e.date} e={e} showDate={showDate} />)}</div>;
}

export function DateNav({ date, onChange, today, step = 1, label }: { date: string; onChange: (d: string) => void; today: string; step?: number; label?: string }) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-2xl border-2 border-line bg-surface px-2 py-1.5">
      <button aria-label="Previous" className="h-10 w-10 grid place-items-center rounded-xl hover:bg-surface2" onClick={() => onChange(addDays(date, -step))}><ChevronLeft /></button>
      <button className="font-display font-semibold text-lg" onClick={() => onChange(today)}>{label ?? `${relDay(date, today)}${relDay(date, today) !== fmtDate(date) ? ` · ${fmtDate(date, { month: 'short', day: 'numeric' })}` : ''}`}</button>
      <button aria-label="Next" className="h-10 w-10 grid place-items-center rounded-xl hover:bg-surface2" onClick={() => onChange(addDays(date, step))}><ChevronRight /></button>
    </div>
  );
}

export function Row({ title, sub, right, onClick, leading }: { title: React.ReactNode; sub?: React.ReactNode; right?: React.ReactNode; onClick?: () => void; leading?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 py-2.5">
      {leading}
      <button type="button" onClick={onClick} disabled={!onClick} className="min-w-0 flex-1 text-left disabled:cursor-default">
        <div className="font-semibold leading-snug truncate">{title}</div>
        {sub && <div className="text-xs text-muted mt-0.5">{sub}</div>}
      </button>
      {right}
    </div>
  );
}

export function ListCard({ children }: { children: React.ReactNode }) {
  return <div className="rounded-3xl border-2 border-line bg-surface px-4 py-1 divide-y-2 divide-line/60 shadow-cozy">{children}</div>;
}

export function AddButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return <button onClick={onClick} className="w-full mt-3 min-h-12 rounded-2xl border-2 border-dashed border-line text-muted font-bold hover:border-accent hover:text-accent transition">+ {children}</button>;
}
