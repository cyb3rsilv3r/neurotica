// Agenda: compact week calendar (expand to 2 weeks or a month), coloured
// dots, "!" for high-priority deadlines, filters, overdue, and a
// chronological list. Drop a task on a date to plan it for that day.
import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, ChevronDown, Filter, AlertTriangle, Check } from 'lucide-react';
import { now as clock, useApp } from '../store/store';
import { addDays, addMonths, dateKey, fmtDate, relDay, startOfWeek } from '../core/time';
import { cx } from '../ui/kit';
import type { DateKey } from '../core/types';
import { dayMarks, itemsForDay, overdueItems, inboxFor, rescheduleOverdue, sections, setDay, type Item } from './model';
import { useDropTarget, useDrag } from './dnd';
import { ItemRow, undoToast, toggleDone } from './parts';

type Span = '1w' | '2w' | 'month';

export function AgendaPanel({ accent, day, setDay: pickDay, onOpen }: { accent: string; day: DateKey; setDay: (d: DateKey) => void; onOpen: (i: Item) => void }) {
  const s = useApp(); const today = dateKey(clock());
  const ws = s.settings.weekStart;
  const [span, setSpan] = useState<Span>(() => (localStorage.getItem('sd.span') as Span) || '1w');
  const [filter, setFilter] = useState<Set<string>>(new Set());
  const [showFilter, setShowFilter] = useState(false);
  const [overdueOpen, setOverdueOpen] = useState(true);
  const [trayOpen, setTrayOpen] = useState(false);
  const setSpanP = (v: Span) => { setSpan(v); try { localStorage.setItem('sd.span', v); } catch { /* */ } };

  // Visible range
  const { days } = useMemo(() => {
    if (span === 'month') {
      const first = `${day.slice(0, 7)}-01`;
      const st = startOfWeek(first, ws);
      const lastOfMonth = addDays(addMonths(first, 1), -1);
      const end = addDays(startOfWeek(lastOfMonth, ws), 6);
      const out: DateKey[] = []; for (let d = st; d <= end; d = addDays(d, 1)) out.push(d);
      return { start: st, days: out };
    }
    const st = startOfWeek(day, ws);
    return { start: st, days: Array.from({ length: span === '2w' ? 14 : 7 }, (_, i) => addDays(st, i)) };
  }, [day, span, ws]);
  const shift = (dir: number) => pickDay(span === 'month' ? addMonths(day, dir) : addDays(day, dir * (span === '2w' ? 14 : 7)));

  const overdue = overdueItems(s, today);
  const unscheduled = (inboxFor(s, today).get('inbox') ?? []).concat(...[...inboxFor(s, today).entries()].filter(([k]) => k !== 'inbox' && k !== 'bills').map(([, v]) => v)).filter((i) => i.kind === 'task' && !i.date && !i.recurring);
  const matches = (i: Item) => filter.size === 0 || filter.has(i.sectionId) || (filter.has('!high') && i.kind === 'task' && i.priority === 'high' && !!i.due);
  const listDays = days.filter((d) => span === 'month' ? d.slice(0, 7) === day.slice(0, 7) : true);
  const secs = sections(s).filter((x) => !x.hidden && !['shopping', 'wishlist'].includes(x.builtin ?? ''));
  const labels = ws === 1 ? ['M', 'T', 'W', 'T', 'F', 'S', 'S'] : ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

  return (
    <div className="pb-28">
      <div className="sticky top-0 z-10 bg-bg/95 backdrop-blur px-3 pt-3 pb-2 border-b-2 border-line" data-noswipe>
        <div className="flex items-center gap-1.5">
          <button type="button" onClick={() => shift(-1)} aria-label="Previous" className="h-10 w-10 grid place-items-center rounded-full hover:bg-surface2"><ChevronLeft size={20} /></button>
          <div className="flex-1 text-center font-display font-semibold">{new Date(`${day}T12:00`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</div>
          <button type="button" onClick={() => shift(1)} aria-label="Next" className="h-10 w-10 grid place-items-center rounded-full hover:bg-surface2"><ChevronRight size={20} /></button>
        </div>
        <div className="flex items-center gap-1.5 mt-1">
          <div className="flex rounded-full border-2 border-line p-0.5 bg-surface" role="radiogroup" aria-label="Calendar size">
            {(['1w', '2w', 'month'] as Span[]).map((v) => <button key={v} type="button" role="radio" aria-checked={span === v} onClick={() => setSpanP(v)} className={cx('rounded-full px-3 min-h-8 text-xs font-bold', span === v ? 'text-white' : 'text-muted')} style={span === v ? { background: accent } : undefined}>{v === '1w' ? 'Week' : v === '2w' ? '2 weeks' : 'Month'}</button>)}
          </div>
          <button type="button" onClick={() => pickDay(today)} className="rounded-full border-2 border-line px-3 min-h-9 text-xs font-bold">Today</button>
          <div className="relative ml-auto">
            <button type="button" onClick={() => setShowFilter(!showFilter)} aria-expanded={showFilter} className={cx('rounded-full border-2 px-3 min-h-9 text-xs font-bold flex items-center gap-1', filter.size ? 'text-white' : 'border-line')} style={filter.size ? { background: accent, borderColor: accent } : undefined}>
              <Filter size={13} /> {filter.size ? `${filter.size} filter${filter.size > 1 ? 's' : ''}` : 'Filter'}
            </button>
            {showFilter && (
              <div className="absolute right-0 top-11 z-30 w-60 rounded-2xl border-2 border-line bg-bg shadow-cozy p-2" role="group" aria-label="Highlight categories">
                {[{ id: '!high', name: 'High-priority deadlines', color: '#d9574a', icon: '❗' }, ...secs].map((x) => {
                  const on = filter.has(x.id);
                  return <button key={x.id} type="button" aria-pressed={on} onClick={() => { const n = new Set(filter); on ? n.delete(x.id) : n.add(x.id); setFilter(n); }} className="w-full flex items-center gap-2 rounded-xl px-2 min-h-10 text-sm hover:bg-surface2 text-left">
                    <span className="h-5 w-5 rounded-md border-2 grid place-items-center" style={{ borderColor: x.color, background: on ? x.color : 'transparent' }}>{on && <Check size={13} className="text-white" />}</span>
                    <span className="flex-1">{x.icon} {x.name}</span>
                  </button>;
                })}
                {filter.size > 0 && <button type="button" onClick={() => setFilter(new Set())} className="w-full text-xs font-bold text-muted underline mt-1 min-h-8">Clear filters</button>}
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-7 gap-1 mt-2 text-center">
          {labels.map((l, i) => <div key={i} className="text-[11px] font-bold text-muted">{l}</div>)}
          {days.map((d) => <DayCell key={d} d={d} today={today} selected={d === day} out={span === 'month' && d.slice(0, 7) !== day.slice(0, 7)} filter={filter} accent={accent} onPick={() => pickDay(d)} />)}
        </div>
      </div>

      <div className="px-3 pt-3 space-y-3">
        {overdue.length > 0 && (
          <section className="rounded-3xl border-2 border-bad/40 bg-bad/5">
            <button type="button" onClick={() => setOverdueOpen(!overdueOpen)} aria-expanded={overdueOpen} className="w-full flex items-center gap-2 px-3.5 py-2.5 text-left">
              <AlertTriangle size={18} className="text-bad" /><span className="font-display font-semibold flex-1">Overdue</span>
              <span className="text-xs font-bold rounded-full px-2 py-0.5 bg-bad text-white">{overdue.length}</span>
              <ChevronDown size={18} className={cx('text-muted transition', !overdueOpen && '-rotate-90')} />
            </button>
            {overdueOpen && <div className="px-2 pb-2 space-y-1.5">
              {overdue.map((i) => (
                <div key={i.key} className="space-y-1">
                  <ItemRow item={i} from="agenda" onOpen={onOpen} dim={!matches(i)} />
                  {i.kind === 'task' && <div className="flex gap-1.5 pl-3">
                    {[['Today', today], ['Tomorrow', addDays(today, 1)], ['Next week', addDays(today, 7)]].map(([l, d]) => <button key={l} type="button" onClick={() => undoToast(`“${i.title}” → ${l.toLowerCase()}`, rescheduleOverdue(i, d))} className="rounded-full border-2 border-line px-2.5 min-h-8 text-xs font-bold">{l}</button>)}
                    <label className="rounded-full border-2 border-line px-2.5 min-h-8 text-xs font-bold flex items-center relative overflow-hidden">Pick…<input type="date" aria-label={`New date for ${i.title}`} className="absolute inset-0 opacity-0" onChange={(e) => e.target.value && undoToast(`“${i.title}” rescheduled`, rescheduleOverdue(i, e.target.value))} /></label>
                  </div>}
                  {i.kind === 'bill' && <div className="pl-3"><button type="button" onClick={() => toggleDone(i)} className="rounded-full border-2 border-line px-2.5 min-h-8 text-xs font-bold">Mark paid</button></div>}
                </div>
              ))}
            </div>}
          </section>
        )}

        {unscheduled.length > 0 && (
          <section className="rounded-3xl border-2 border-line bg-surface2/50">
            <button type="button" onClick={() => setTrayOpen(!trayOpen)} aria-expanded={trayOpen} className="w-full flex items-center gap-2 px-3.5 py-2.5 text-left">
              <span className="font-display font-semibold flex-1">📥 Not planned yet <span className="text-xs font-sans text-muted">· drag onto a date</span></span>
              <span className="text-xs font-bold rounded-full px-2 py-0.5 text-white" style={{ background: accent }}>{unscheduled.length}</span>
              <ChevronDown size={18} className={cx('text-muted transition', !trayOpen && '-rotate-90')} />
            </button>
            {trayOpen && <div className="px-2 pb-2 space-y-1.5">{unscheduled.map((i) => <ItemRow key={i.key} item={i} from="agenda" onOpen={onOpen} compact dim={!matches(i)} />)}</div>}
          </section>
        )}

        {listDays.map((d) => {
          const items = itemsForDay(s, d, today);
          if (!items.length && d !== day && d !== today) return null;
          return (
            <section key={d} id={`ag-${d}`} data-drop={`daylist:${d}`}>
              <DayListTarget d={d} />
              <h3 className={cx('flex items-center gap-2 font-display font-semibold mb-1.5 px-1', d === day && 'underline underline-offset-4')} style={d === today ? { color: accent } : undefined}>
                {relDay(d, today)}{relDay(d, today) !== fmtDate(d) && <span className="text-xs font-sans text-muted font-normal">{fmtDate(d)}</span>}
              </h3>
              <div className="space-y-1.5">
                {items.length ? items.map((i) => <ItemRow key={i.key + (i.isDeadlineRow ? 'dl' : '')} item={i.isDeadlineRow ? { ...i, title: `⚑ ${i.title}`, locked: false } : i} from="agenda" onOpen={onOpen} dim={!matches(i)} />) : <p className="text-sm text-muted px-2">Nothing planned. Drag something here or onto the calendar.</p>}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

function DayCell({ d, today, selected, out, filter, accent, onPick }: { d: DateKey; today: DateKey; selected: boolean; out: boolean; filter: Set<string>; accent: string; onPick: () => void }) {
  const s = useApp(); const drag = useDrag();
  const [hot, setHot] = useState(false);
  const m = dayMarks(s, d, today, filter);
  useDropTarget(`day:${d}`, {
    accepts: (p) => p.item.kind === 'task' || (p.item.kind === 'event' && !p.item.locked),
    hover: () => setHot(true), leave: () => setHot(false),
    drop: (p) => { setHot(false); return { undo: setDay(p.item, d), label: `“${p.item.title}” → ${fmtDate(d)}` }; },
  });
  const isToday = d === today;
  return (
    <button type="button" data-drop={`day:${d}`} onClick={onPick} aria-label={`${fmtDate(d)}${m.count ? `, ${m.count} items` : ''}${m.urgent ? ', high-priority deadline' : ''}`} aria-pressed={selected}
      className={cx('relative rounded-2xl min-h-14 flex flex-col items-center justify-start pt-1.5 border-2 transition', out && 'opacity-40', selected ? 'text-white' : isToday ? 'bg-surface' : 'border-transparent', hot && drag.payload && 'scale-110 ring-4')}
      style={{ background: selected ? accent : hot && drag.payload ? accent + '33' : undefined, borderColor: selected || isToday ? accent : 'transparent', ['--tw-ring-color' as string]: accent + '55' }}>
      <span className="text-sm font-bold leading-none">{Number(d.slice(8))}</span>
      {m.urgent && <span className={cx('absolute top-0.5 right-1 text-[11px] font-black', selected ? 'text-white' : 'text-bad')} aria-hidden>!</span>}
      <span className="flex gap-0.5 mt-1.5" aria-hidden>{m.colors.map((c) => <span key={c} className="h-1.5 w-1.5 rounded-full" style={{ background: selected ? '#fff' : c }} />)}</span>
    </button>
  );
}

/** The day headings in the list also accept drops. */
function DayListTarget({ d }: { d: DateKey }) {
  useDropTarget(`daylist:${d}`, {
    accepts: (p) => p.item.kind === 'task' || (p.item.kind === 'event' && !p.item.locked),
    drop: (p) => ({ undo: setDay(p.item, d), label: `“${p.item.title}” → ${fmtDate(d)}` }),
  });
  return null;
}
