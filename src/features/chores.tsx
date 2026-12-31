// Chore tracker (the bin in the room). Each chore is a to-do with chore
// details, so ticking it here, on the timeline, in Kill Time, in a routine
// or by telling Neura is the same single record.
import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, Pause, Play, Plus, SkipForward, Shuffle, Timer, Trash2, Undo2 } from 'lucide-react';
import type { AppState, ChoreInfo, ChoreMode, ChoreRoom, ChoreRule, ChoreSession, Task } from '../core/types';
import { act, getState, now as clock, toast, useApp, useNow } from '../store/store';
import * as A from '../core/actions';
import { addDays, dateKey, daysBetween, fmtDate, fmtTime, relLower } from '../core/time';
import { uid } from '../core/ids';
import {
  CHORE_IDEAS, activeSession, addToShopping, bulkChores, choreElapsed, choreFromIdea, choreMinutes, choreStatus, choreTasks, completeChore, describeChore, duplicateRoom, endSession, ensureRooms,
  lastDone, logUse, makeChore, pauseSession, redateChoreLog, resumeSession, roomById, rooms, runningTimers, dueTimers, sessionAddTime, sessionDone, sessionElapsedMs, sessionReplace, sessionSkip,
  setSchedule, setSupply, skipChore, snoozeChore, startSession, startWait, undoChoreLog, type ChoreStatus, type SessionAsk,
} from '../core/chores';
import { Badge, Button, Card, CheckCircle, Empty, Field, NumberInput, Sheet, Toggle, askConfirm, cx } from '../ui/kit';

const today0 = () => dateKey(clock());
type View = 'today' | 'upcoming' | 'recent' | 'all' | 'rooms' | 'history' | 'sessions';
const VIEWS: [View, string][] = [['today', 'Due & overdue'], ['upcoming', 'Upcoming'], ['recent', 'Recently done'], ['all', 'All chores'], ['rooms', 'By room'], ['history', 'History'], ['sessions', 'Sessions']];
type Sort = 'due' | 'last' | 'minutes' | 'energy' | 'priority' | 'frequency' | 'status';
const ENERGY = ['', '🔋 Low', '🔋🔋 Medium', '🔋🔋🔋 High'];
const EFFORT: [NonNullable<ChoreInfo['effort']>, string][] = [['sitting', '🪑 Sitting down'], ['light', '🚶 Light'], ['active', '🧽 Active'], ['heavy', '💪 Heavy']];

export function ChoresTracker({ param }: { param?: string }) {
  const s = useApp(); const now = useNow(30_000); const today = dateKey(now);
  const [view, setView] = useState<View>('today');
  const [open, setOpen] = useState<string | null>(param && s.tasks.some((t) => t.id === param) ? param : null);
  const [edit, setEdit] = useState<Task | null>(null);
  const [sheet, setSheet] = useState<'bulk' | 'ideas' | 'rooms' | 'session' | 'log' | null>(param === 'session' ? 'session' : param === 'ideas' ? 'ideas' : param === 'rooms' ? 'rooms' : null);
  const [room, setRoom] = useState(''); const [sort, setSort] = useState<Sort>('due'); const [filters, setFilters] = useState(false);
  const [energyF, setEnergyF] = useState(0); const [effortF, setEffortF] = useState('');
  const all = choreTasks(s);
  const sess = activeSession(s);
  const timers = runningTimers(s, now);

  const sorted = useMemo(() => {
    const st: Record<ChoreStatus, number> = { overdue: 0, today: 1, soon: 2, later: 3, none: 4, paused: 5 };
    const freq = (t: Task) => t.chore!.mode === 'after' ? (t.chore!.every ?? 7) * (t.chore!.unit === 'month' ? 30 : t.chore!.unit === 'week' ? 7 : 1) : t.chore!.mode === 'fixed' ? 7 : 999;
    return all.filter((t) => (!room || t.chore!.rooms.includes(room)) && (!energyF || (t.chore!.energy ?? 2) <= energyF) && (!effortF || t.chore!.effort === effortF)).sort((a, b) => {
      switch (sort) {
        case 'last': return (lastDone(a)?.at ?? 0) - (lastDone(b)?.at ?? 0);
        case 'minutes': return choreMinutes(a) - choreMinutes(b);
        case 'energy': return (a.chore!.energy ?? 2) - (b.chore!.energy ?? 2);
        case 'priority': return (b.priority === 'high' ? 2 : b.priority === 'medium' ? 1 : 0) - (a.priority === 'high' ? 2 : a.priority === 'medium' ? 1 : 0);
        case 'frequency': return freq(a) - freq(b);
        case 'status': return st[choreStatus(a, today)] - st[choreStatus(b, today)];
        default: return (a.due ?? '9999').localeCompare(b.due ?? '9999');
      }
    });
  }, [all, room, sort, energyF, effortF, today]);
  const by = (f: (st: ChoreStatus) => boolean) => sorted.filter((t) => f(choreStatus(t, today)));
  const overdue = by((x) => x === 'overdue'), dueToday = by((x) => x === 'today'), upcoming = by((x) => x === 'soon' || x === 'later');
  const mins = [...overdue, ...dueToday].reduce((a, t) => a + choreMinutes(t), 0);

  const Q = ({ label, onClick }: { label: string; onClick: () => void }) => <button type="button" onClick={onClick} className="shrink-0 rounded-full border-2 border-line bg-surface px-3 min-h-10 text-sm font-semibold">{label}</button>;
  return (
    <div>
      <h2 className="text-3xl"><span className="serif-italic">Chores</span></h2>
      <p className="text-muted text-sm mt-1">{overdue.length + dueToday.length ? `${overdue.length + dueToday.length} to do${mins ? `, about ${mins} min` : ''}.` : all.length ? 'Nothing due. Nice.' : 'What needs doing around the house, and when you last did it.'}</p>

      {/* in progress: session, washer/dryer timers */}
      {sess && <Card className="mt-3 !bg-accent/10"><div className="flex items-center gap-2"><span className="text-xl">🧽</span><div className="flex-1"><b>Cleaning session</b><div className="text-xs text-muted">{sess.items.filter((i) => i.state === 'done').length}/{sess.items.length} done · {Math.round(sessionElapsedMs(sess, now) / 60000)} of {sess.minutes} min{sess.runningSince ? '' : ' · paused'}</div></div><Button size="sm" variant="primary" onClick={() => setSheet('session')}>Open</Button></div></Card>}
      {timers.map((t) => <TimerRow key={t.id} id={t.id} now={now} onOpen={() => t.choreId && setOpen(t.choreId)} />)}

      <div className="flex gap-2 overflow-x-auto no-scrollbar mt-3 pb-1" data-noswipe>
        <Q label="＋ Add chore" onClick={() => setEdit(makeChore(today, '', { rooms: room ? [room] : [] }))} />
        <Q label="＋ Add several" onClick={() => setSheet('bulk')} />
        <Q label="✓ Log a chore" onClick={() => setSheet('log')} />
        <Q label="🧽 Start cleaning" onClick={() => setSheet('session')} />
        <Q label="🎲 Pick for me" onClick={() => { const pick = [...overdue, ...dueToday, ...upcoming].filter((t) => !t.chore!.blocked).sort((a, b) => choreMinutes(a) - choreMinutes(b))[0] ?? all.find((t) => !t.chore!.blocked && !t.chore!.paused); if (pick) setOpen(pick.id); else toast('Nothing to pick yet. Add a chore first.', 'info'); }} />
        <Q label="🕘 History" onClick={() => setView('history')} />
        <Q label="🏠 Rooms" onClick={() => setSheet('rooms')} />
        <Q label="💡 Ideas" onClick={() => setSheet('ideas')} />
      </div>

      <div className="flex gap-1.5 overflow-x-auto no-scrollbar mt-2" data-noswipe>
        {VIEWS.map(([v, l]) => <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className={cx('shrink-0 rounded-full px-3 min-h-9 text-xs font-bold border-2', view === v ? 'bg-accent text-accentInk border-accent' : 'border-line')}>{l}</button>)}
      </div>

      <button type="button" onClick={() => setFilters(!filters)} className="mt-2 text-xs font-bold text-muted flex items-center gap-1" aria-expanded={filters}>Filter & sort <ChevronDown size={14} className={cx('transition', filters && 'rotate-180')} /></button>
      {filters && <div className="grid grid-cols-2 gap-2 mt-1 text-sm">
        <select aria-label="Room" value={room} onChange={(e) => setRoom(e.target.value)}><option value="">All rooms</option>{rooms(s).filter((r) => !r.hidden).map((r) => <option key={r.id} value={r.id}>{r.icon} {r.name}</option>)}</select>
        <select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>{([['due', 'Due date'], ['last', 'Longest since done'], ['minutes', 'Quickest first'], ['energy', 'Least energy'], ['priority', 'Priority'], ['frequency', 'Most frequent'], ['status', 'Status']] as [Sort, string][]).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <select aria-label="Energy" value={energyF} onChange={(e) => setEnergyF(Number(e.target.value))}><option value={0}>Any energy</option><option value={1}>Low energy only</option><option value={2}>Low or medium</option></select>
        <select aria-label="Effort" value={effortF} onChange={(e) => setEffortF(e.target.value)}><option value="">Any effort</option>{EFFORT.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      </div>}

      <div className="mt-3 space-y-4">
        {view === 'today' && <>
          <Group title="Overdue" list={overdue} today={today} onOpen={setOpen} calm={s.settings.choresCalm} />
          <Group title="Due today" list={dueToday} today={today} onOpen={setOpen} />
          {!overdue.length && !dueToday.length && <Empty icon="✨" title={all.length ? 'All caught up' : 'No chores yet'} />}
          {!all.length && <Button block variant="primary" onClick={() => setSheet('ideas')}>💡 Browse chore ideas</Button>}
        </>}
        {view === 'upcoming' && <Group title="Coming up" list={upcoming} today={today} onOpen={setOpen} empty="Nothing scheduled ahead." />}
        {view === 'recent' && <Recent s={s} today={today} onOpen={setOpen} />}
        {view === 'all' && <Group title={`All chores (${sorted.length})`} list={sorted} today={today} onOpen={setOpen} empty="No chores yet." />}
        {view === 'rooms' && rooms(s).filter((r) => !r.hidden).map((r) => { const l = sorted.filter((t) => t.chore!.rooms.includes(r.id)); return l.length ? <Group key={r.id} title={`${r.icon} ${r.name}`} list={l} today={today} onOpen={setOpen} /> : null; })}
        {view === 'history' && <History s={s} today={today} onOpen={setOpen} />}
        {view === 'sessions' && <Sessions s={s} now={now} onNew={() => setSheet('session')} />}
      </div>

      <ChoreSheet id={open} onClose={() => setOpen(null)} onEdit={(t) => { setOpen(null); setEdit(t); }} />
      {edit && <ChoreEditor value={edit} onClose={() => setEdit(null)} />}
      <BulkSheet open={sheet === 'bulk'} onClose={() => setSheet(null)} />
      <IdeasSheet open={sheet === 'ideas'} onClose={() => setSheet(null)} />
      <RoomsSheet open={sheet === 'rooms'} onClose={() => setSheet(null)} />
      <LogSheet open={sheet === 'log'} onClose={() => setSheet(null)} />
      <SessionSheet open={sheet === 'session'} onClose={() => setSheet(null)} />
    </div>
  );
}

// ── rows ────────────────────────────────────────────────────
function statusBadge(t: Task, today: string, calm?: boolean) {
  const st = choreStatus(t, today); const c = t.chore!;
  if (c.blocked) return <Badge tone="warn">Needs supplies</Badge>;
  if (st === 'paused') return <Badge>Paused</Badge>;
  if (c.mode === 'uses') return <Badge tone={st === 'today' ? 'accent' : 'muted'}>{c.uses ?? 0}/{c.usesEvery} uses</Badge>;
  if (st === 'overdue') return <Badge tone={calm ? 'muted' : 'bad'}>{calm ? 'When you can' : `${daysBetween(t.due!, today)}d overdue`}</Badge>;
  if (st === 'today') return <Badge tone="accent">Today</Badge>;
  if (t.due) return <Badge>{relLower(t.due, today)}</Badge>;
  return <Badge>As needed</Badge>;
}
function ChoreRow({ t, today, onOpen, calm }: { t: Task; today: string; onOpen: (id: string) => void; calm?: boolean }) {
  const s = getState(); const last = lastDone(t); const c = t.chore!;
  return (
    <div className="flex items-center gap-2.5 rounded-2xl border-2 border-line bg-surface px-2 py-1.5 min-h-12">
      <CheckCircle done={false} size={24} hit={40} label={`Done: ${t.title}`} onClick={() => { act((st: AppState) => completeChore(st, t.id, clock(), { via: 'chores' })); toast(`✨ ${t.title}: done`, 'good', { label: 'Undo', run: () => act((st: AppState) => { const l = st.tasks.find((x) => x.id === t.id)?.chore?.log.slice(-1)[0]; if (l) undoChoreLog(st, t.id, l.id); }) }); }} />
      <button type="button" onClick={() => onOpen(t.id)} className="flex-1 min-w-0 text-left">
        <div className="font-semibold leading-snug break-words">{t.title}</div>
        <div className="text-[11px] text-muted">{c.rooms.map((r) => roomById(s, r)?.icon).filter(Boolean).join('')} {choreMinutes(t)} min{last ? ` · last ${relLower(last.date, today)}` : ' · never logged'}</div>
      </button>
      {statusBadge(t, today, calm)}
    </div>
  );
}
function Group({ title, list, today, onOpen, empty, calm }: { title: string; list: Task[]; today: string; onOpen: (id: string) => void; empty?: string; calm?: boolean }) {
  if (!list.length && !empty) return null;
  return <section><h3 className="text-sm font-bold uppercase tracking-wide text-muted mb-1.5">{title}</h3><div className="space-y-1.5">{list.map((t) => <ChoreRow key={t.id} t={t} today={today} onOpen={onOpen} calm={calm} />)}</div>{!list.length && <p className="text-sm text-muted">{empty}</p>}</section>;
}
function Recent({ s, today, onOpen }: { s: AppState; today: string; onOpen: (id: string) => void }) {
  const items = choreTasks(s).flatMap((t) => t.chore!.log.filter((l) => (l.kind ?? 'done') === 'done').map((l) => ({ t, l }))).sort((a, b) => b.l.at - a.l.at).slice(0, 20);
  if (!items.length) return <Empty icon="🕘" title="Nothing logged yet" />;
  return <div className="space-y-1.5">{items.map(({ t, l }) => <button key={l.id} type="button" onClick={() => onOpen(t.id)} className="w-full text-left rounded-2xl border-2 border-line bg-surface px-3 py-2"><div className="font-semibold">{t.title}</div><div className="text-xs text-muted">{fmtDate(l.date)} ({relLower(l.date, today)}){l.minutes ? ` · took ${l.minutes} min` : ''}{l.via && l.via !== 'chores' ? ` · via ${l.via === 'killtime' ? 'Kill Time' : l.via}` : ''}</div></button>)}</div>;
}
function History({ s, today, onOpen }: { s: AppState; today: string; onOpen: (id: string) => void }) {
  const [q, setQ] = useState(''); const [stale, setStale] = useState(0);
  const list = choreTasks(s).filter((t) => (!q || t.title.toLowerCase().includes(q.toLowerCase())) && (!stale || !lastDone(t) || daysBetween(lastDone(t)!.date, today) >= stale));
  return (
    <div>
      <div className="flex gap-2"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search, e.g. sheets" aria-label="Search history" className="flex-1" />
        <select aria-label="Not done in" value={stale} onChange={(e) => setStale(Number(e.target.value))}><option value={0}>Any time</option><option value={7}>Not done in a week</option><option value={30}>Not done in a month</option><option value={90}>Not done in 3 months</option></select></div>
      <div className="space-y-1.5 mt-2">{list.map((t) => { const l = lastDone(t); return <button key={t.id} type="button" onClick={() => onOpen(t.id)} className="w-full text-left rounded-2xl border-2 border-line bg-surface px-3 py-2"><div className="font-semibold">{t.title}</div><div className="text-xs text-muted">{l ? `Last ${fmtDate(l.date)} · ${daysBetween(l.date, today)} days ago · ${t.chore!.log.filter((x) => (x.kind ?? 'done') === 'done').length} times logged` : 'Never logged'}</div></button>; })}</div>
    </div>
  );
}
function Sessions({ s, now, onNew }: { s: AppState; now: number; onNew: () => void }) {
  const list = [...(s.choreSessions ?? [])].reverse().slice(0, 15);
  return <div>
    <Button block variant="primary" onClick={onNew}>🧽 Start a cleaning session</Button>
    <div className="space-y-1.5 mt-3">{list.map((x) => <div key={x.id} className="rounded-2xl border-2 border-line bg-surface px-3 py-2"><div className="font-semibold">{fmtDate(dateKey(x.startedAt))} · {Math.round(sessionElapsedMs(x, now) / 60000)} min</div><div className="text-xs text-muted">{x.items.filter((i) => i.state === 'done').length} of {x.items.length} done{x.endedAt ? '' : ' · still open'}</div></div>)}</div>
    {!list.length && <p className="text-sm text-muted mt-2">No sessions yet.</p>}
  </div>;
}
function TimerRow({ id, now, onOpen }: { id: string; now: number; onOpen: () => void }) {
  const s = useApp(); const t = s.choreTimers?.find((x) => x.id === id); if (!t) return null;
  const left = Math.max(0, Math.round((t.endsAt - now) / 60000)); const due = t.endsAt <= now;
  return <Card className={cx('mt-2', due && '!border-accent')}><div className="flex items-center gap-2"><Timer size={18} /><button type="button" className="flex-1 text-left" onClick={onOpen}><b>{due ? `Time to: ${t.label}` : t.label}</b><div className="text-xs text-muted">{due ? 'Ready now' : `in ${left} min · ${fmtTime(t.endsAt, s.settings.timeFormat)}`}</div></button>
    {!due && <Button size="sm" onClick={() => act((st: AppState) => { const x = st.choreTimers?.find((y) => y.id === id); if (x) x.endsAt += 10 * 60000; })}>+10</Button>}
    <Button size="sm" onClick={() => act((st: AppState) => { const x = st.choreTimers?.find((y) => y.id === id); if (x) x.done = true; })}>{due ? 'Got it' : 'Stop'}</Button></div></Card>;
}

// ── one chore ───────────────────────────────────────────────
function ChoreSheet({ id, onClose, onEdit }: { id: string | null; onClose: () => void; onEdit: (t: Task) => void }) {
  const s = useApp(); const now = useNow(30_000); const today = dateKey(now);
  const t = id ? s.tasks.find((x) => x.id === id && x.chore) : undefined;
  const [earlier, setEarlier] = useState(''); const [mins, setMins] = useState<number | undefined>(); const [note, setNote] = useState('');
  const [planDay, setPlanDay] = useState(today); const [planAt, setPlanAt] = useState('');
  useEffect(() => { setEarlier(''); setMins(undefined); setNote(''); }, [id]);
  if (!t) return null;
  const c = t.chore!; const last = lastDone(t); const tf = s.settings.timeFormat;
  const log = [...c.log].sort((a, b) => b.at - a.at);
  const done = (date?: string) => { act((st: AppState) => completeChore(st, t.id, clock(), { date, minutes: mins, note: note || undefined, via: 'chores' })); toast(date ? `Logged for ${fmtDate(date)}` : `✨ ${t.title}: done`, 'good'); setEarlier(''); setNote(''); setMins(undefined); };
  const routinesList = s.routines.filter((r) => r.category !== 'prep');
  return (
    <Sheet open onClose={onClose} title={`🧹 ${t.title}`} wide>
      <div className="flex flex-wrap gap-1.5 items-center">{statusBadge(t, today, s.settings.choresCalm)}<span className="text-sm text-muted">{describeChore(c)}</span></div>
      <div className="grid grid-cols-2 gap-2 mt-3 text-sm">
        <Info label="Last done">{last ? `${fmtDate(last.date)}${last.date === today ? ` ${fmtTime(last.at, tf)}` : ''} · ${relLower(last.date, today)}` : 'Not yet'}</Info>
        <Info label="Next due">{c.mode === 'uses' ? `after ${Math.max(0, (c.usesEvery ?? 1) - (c.uses ?? 0))} more uses` : t.due ? `${fmtDate(t.due)} (${relLower(t.due, today)})` : c.mode === 'asneeded' ? 'When you need to' : '—'}</Info>
        <Info label="Takes">{choreMinutes(t)} min active{choreElapsed(t) > choreMinutes(t) ? ` · ${choreElapsed(t)} min start to finish` : ''}</Info>
        <Info label="Actual (avg)">{(() => { const m = c.log.filter((l) => l.minutes); return m.length ? `${Math.round(m.reduce((a, l) => a + (l.minutes ?? 0), 0) / m.length)} min` : 'not timed yet'; })()}</Info>
      </div>
      {c.description && <p className="text-sm mt-2">{c.description}</p>}

      <Button block size="lg" variant="primary" className="mt-3" onClick={() => done()}>✓ Done</Button>
      <div className="grid grid-cols-3 gap-2 mt-2">
        <Button size="sm" onClick={() => { act((st: AppState) => skipChore(st, t.id, clock())); toast('Skipped this time. No harm done.', 'info'); }}>Skip</Button>
        <Button size="sm" onClick={() => { act((st: AppState) => snoozeChore(st, t.id, addDays(today, 1))); toast('Moved to tomorrow', 'info'); }}>Tomorrow</Button>
        <Button size="sm" onClick={() => act((st: AppState) => { const x = st.tasks.find((y) => y.id === t.id); if (x?.chore) x.chore.paused = !x.chore.paused; })}>{c.paused ? 'Resume' : 'Pause'}</Button>
      </div>
      {c.mode === 'uses' && <Button block className="mt-2" onClick={() => { act((st: AppState) => logUse(st, t.id, clock())); toast('Use logged', 'good'); }}>＋ Log a use ({c.uses ?? 0}/{c.usesEvery})</Button>}

      <details className="mt-3 rounded-2xl border-2 border-line p-3"><summary className="font-bold cursor-pointer">Did it earlier, or log the time it took</summary>
        <div className="grid grid-cols-2 gap-2 mt-2">
          <Field label="When"><input type="date" max={today} value={earlier || today} onChange={(e) => setEarlier(e.target.value)} /></Field>
          <Field label="Minutes it took"><NumberInput value={mins} onChange={(n) => setMins(n || undefined)} max={600} suffix="min" /></Field>
        </div>
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional)" aria-label="Note" className="mt-2" />
        <Button block className="mt-2" onClick={() => done(earlier && earlier !== today ? earlier : undefined)}>Log it</Button>
      </details>

      {c.steps?.length ? <Steps t={t} now={now} /> : null}

      {c.supplies?.length ? <section className="mt-4"><h4 className="font-bold text-sm mb-1">Supplies</h4>
        {c.supplies.map((sp) => <div key={sp.id} className="flex items-center gap-1.5 py-1"><span className="flex-1 text-sm">{sp.name}</span>
          {(['plenty', 'low', 'out'] as const).map((lv) => <button key={lv} type="button" aria-pressed={sp.level === lv} onClick={() => { const name = getState().tasks.find((x) => x.id === t.id)?.chore?.supplies?.find((x) => x.id === sp.id)?.name; act((st: AppState) => setSupply(st, t.id, sp.id, lv)); if (lv !== 'plenty' && name) toast(`${name}: ${lv === 'out' ? 'out' : 'running low'}`, 'info', { label: 'Add to shopping', run: () => act((st: AppState) => addToShopping(st, name)) }); }} className={cx('rounded-full border-2 px-2 min-h-8 text-xs font-bold', sp.level === lv ? (lv === 'plenty' ? 'bg-good text-surface border-good' : lv === 'low' ? 'bg-warn text-surface border-warn' : 'bg-bad text-surface border-bad') : 'border-line')}>{lv === 'plenty' ? 'Have it' : lv === 'low' ? 'Low' : 'Out'}</button>)}
        </div>)}
        <Toggle checked={!!c.blocked} onChange={(v) => act((st: AppState) => { const x = st.tasks.find((y) => y.id === t.id); if (x?.chore) x.chore.blocked = v; })} label="Can’t do it until I restock" hint="Kept out of cleaning sessions and Kill Time until you turn this off." />
      </section> : null}

      <section className="mt-4"><h4 className="font-bold text-sm mb-1">Put it on the timeline</h4>
        <div className="grid grid-cols-3 gap-2"><input type="date" value={planDay} min={today} onChange={(e) => setPlanDay(e.target.value)} aria-label="Day" /><input type="time" value={planAt} onChange={(e) => setPlanAt(e.target.value)} aria-label="Time" />
          <Button onClick={() => { act((st: AppState) => { const x = st.tasks.find((y) => y.id === t.id); if (x) x.plan = { date: planDay, ...(planAt ? { start: planAt as never, dur: choreMinutes(x) } : {}) }; }); toast(planAt ? 'On your timeline' : 'On your agenda', 'good'); }}>Plan</Button></div>
        {routinesList.length > 0 && <div className="flex gap-2 mt-2"><select aria-label="Add to routine" defaultValue="" onChange={(e) => { const rid = e.target.value; if (!rid) return; act((st: AppState) => { const r = st.routines.find((x) => x.id === rid); if (r && !r.steps.some((x) => x.choreId === t.id)) r.steps.push({ id: uid('st'), title: t.title, minutes: choreMinutes(t), choreId: t.id }); }); toast('Added to the routine. Ticking it there counts here too.', 'good'); e.target.value = ''; }}><option value="">Add to a routine…</option>{routinesList.map((r) => <option key={r.id} value={r.id}>{r.icon} {r.name}</option>)}</select></div>}
      </section>

      <section className="mt-4"><h4 className="font-bold text-sm mb-1">History</h4>
        {log.length ? <div className="space-y-1">{log.slice(0, 25).map((l) => <div key={l.id} className="flex items-center gap-2 text-sm py-0.5">
          <span className="flex-1">{(l.kind ?? 'done') === 'done' ? '✓' : l.kind === 'skip' ? '⏭' : '＋'} {fmtDate(l.date)}{l.minutes ? ` · ${l.minutes} min` : ''}{l.note ? ` · ${l.note}` : ''}{l.via && l.via !== 'chores' ? ` · ${l.via === 'killtime' ? 'Kill Time' : l.via}` : ''}{l.kind === 'use' ? ' (use)' : l.kind === 'skip' ? ' (skipped)' : ''}</span>
          {(l.kind ?? 'done') === 'done' && <input type="date" aria-label="Change date" className="!w-auto !py-0.5 text-xs" max={today} value={l.date} onChange={(e) => e.target.value && act((st: AppState) => redateChoreLog(st, t.id, l.id, e.target.value))} />}
          <button type="button" aria-label="Undo this entry" onClick={() => act((st: AppState) => undoChoreLog(st, t.id, l.id))} className="h-8 w-8 grid place-items-center text-muted"><Undo2 size={15} /></button></div>)}</div> : <p className="text-sm text-muted">Nothing yet.</p>}
        {c.freqHistory?.length ? <p className="text-xs text-muted mt-2">Used to be: {c.freqHistory.map((f) => `${f.desc} (until ${fmtDate(dateKey(f.at))})`).join('; ')}</p> : null}
      </section>
      <div className="grid grid-cols-2 gap-2 mt-4"><Button onClick={() => onEdit(t)}>Edit</Button><Button variant="danger" onClick={() => askConfirm(`Delete “${t.title}” and its history?`, () => { act(A.remove, 'tasks', t.id); onClose(); })}><Trash2 size={16} /> Delete</Button></div>
    </Sheet>
  );
}
const Info = ({ label, children }: { label: string; children: React.ReactNode }) => <div className="rounded-xl bg-surface2/60 px-3 py-2"><div className="text-[11px] font-bold uppercase tracking-wide text-muted">{label}</div><div className="font-semibold">{children}</div></div>;

/** Multi-step chores (laundry): tick steps, start a timer for the waiting parts. */
function Steps({ t, now }: { t: Task; now: number }) {
  const s = useApp(); const steps = t.chore!.steps!;
  const key = `chore-steps:${t.id}@${dateKey(now)}`;
  const doneIds = s.stepProgress[key] ?? [];
  const timer = runningTimers(s, now).find((x) => x.choreId === t.id);
  const tick = (id: string) => act((st: AppState) => { const l = (st.stepProgress[key] ??= []); const i = l.indexOf(id); if (i >= 0) l.splice(i, 1); else l.push(id); });
  const allDone = steps.every((x) => doneIds.includes(x.id));
  return (
    <section className="mt-4"><h4 className="font-bold text-sm mb-1">Steps</h4>
      {steps.map((st, i) => { const d = doneIds.includes(st.id); const next = steps[i + 1]; return (
        <div key={st.id} className="py-1">
          <div className="flex items-center gap-2"><CheckCircle size={20} hit={36} done={d} label={st.title} onClick={() => tick(st.id)} /><span className={cx('flex-1 text-sm', d && 'line-through text-muted')}>{st.title}{st.minutes ? ` · ${st.minutes} min` : ''}</span></div>
          {st.waitMin && d && !timer && next && !doneIds.includes(next.id) && <div className="ml-9 mt-1 rounded-xl bg-accent/10 p-2 text-sm">⏳ About {st.waitMin} min of waiting. You’re free meanwhile.
            <div className="flex gap-2 mt-1.5"><Button size="sm" variant="primary" onClick={() => { act((x: AppState) => { startWait(x, `${next.title} (${t.title})`, st.waitMin!, clock(), { choreId: t.id, stepId: next.id }); }); toast(`I’ll remind you in ${st.waitMin} min`, 'good'); }}>Start {st.waitMin}-min timer</Button>
              <Button size="sm" onClick={() => act(A.go, { view: 'tracker', cat: 'planning', tracker: 'killtime' })}>What can I do meanwhile?</Button></div></div>}
        </div>); })}
      {timer && <p className="text-sm mt-1">⏰ {timer.endsAt > now ? `Back in ${Math.round((timer.endsAt - now) / 60000)} min: ${timer.label}` : `Time to: ${timer.label}`}</p>}
      {allDone && <Button block variant="primary" className="mt-2" onClick={() => act((st: AppState) => { completeChore(st, t.id, clock(), { via: 'chores' }); delete st.stepProgress[key]; })}>All steps done: log it</Button>}
    </section>
  );
}

// ── editor ──────────────────────────────────────────────────
const MODES: [ChoreMode, string, string][] = [
  ['after', 'Every so often', 'Counted from when you last did it (sheets every 7 days).'],
  ['fixed', 'On set days', 'Stays on its days whenever you do it (trash Tue & Fri).'],
  ['uses', 'After some uses', 'Due after a number of uses (brushes after 5).'],
  ['asneeded', 'As needed', 'Just keeps the history.'],
  ['once', 'One time', 'Do it once, then it’s finished.'],
];
const DAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
export function ChoreEditor({ value, onClose }: { value: Task; onClose: () => void }) {
  const s = useApp(); const today = today0();
  const [d, setD] = useState<Task>(() => structuredClone(value));
  const c = d.chore!;
  const set = (p: Partial<Task>) => setD((x) => ({ ...x, ...p }));
  const setC = (p: Partial<ChoreInfo>) => setD((x) => ({ ...x, chore: { ...x.chore!, ...p } }));
  const rule = c.rule ?? { kind: 'weekdays', days: [parseInt(String(new Date().getDay()))], everyWeeks: 1 } as ChoreRule;
  const isNew = !s.tasks.some((t) => t.id === d.id);
  const save = () => {
    if (!d.title.trim()) return toast('Give it a name first', 'warn');
    act((st: AppState) => {
      const exists = st.tasks.find((t) => t.id === d.id);
      const next = { ...d, chore: { ...c, rule: c.mode === 'fixed' ? rule : c.rule } };
      if (next.kt) next.kt = { ...next.kt, minutes: next.estMin };
      if (exists) { const sched = { mode: next.chore.mode, every: next.chore.every, unit: next.chore.unit, rule: next.chore.rule, usesEvery: next.chore.usesEvery, months: next.chore.months, timesPerDay: next.chore.timesPerDay }; Object.assign(exists, { ...next, chore: exists.chore }); Object.assign(exists.chore!, { ...next.chore, log: exists.chore!.log }); setSchedule(st, d.id, sched, clock()); }
      else { const fresh = makeChore(today, next.title, { ...next.chore, minutes: next.estMin, priority: next.priority }); fresh.id = d.id; if (!next.kt) delete fresh.kt; st.tasks.push(fresh); }
    });
    toast(isNew ? 'Chore added' : 'Saved', 'good'); onClose();
  };
  const ktOn = !!d.kt?.on;
  return (
    <Sheet open onClose={onClose} title={isNew ? 'New chore' : 'Edit chore'} wide>
      <Field label="Chore"><input autoFocus value={d.title} onChange={(e) => set({ title: e.target.value })} placeholder="e.g. Change bedsheets" /></Field>
      <Field group label="Room or category (pick any)">
        <div className="flex flex-wrap gap-1.5">{rooms(s).filter((r) => !r.hidden).map((r) => { const on = c.rooms.includes(r.id); return <button key={r.id} type="button" aria-pressed={on} onClick={() => setC({ rooms: on ? c.rooms.filter((x) => x !== r.id) : [...c.rooms, r.id] })} className={cx('rounded-full border-2 px-2.5 min-h-9 text-sm font-semibold', on ? 'bg-accent text-accentInk border-accent' : 'border-line')}>{r.icon} {r.name}</button>; })}</div>
      </Field>
      <Field group label="How often">
        <div className="grid gap-1.5">{MODES.map(([m, l, hint]) => <button key={m} type="button" aria-pressed={c.mode === m} onClick={() => setC({ mode: m, ...(m === 'after' && !c.every ? { every: 7, unit: 'day' as const } : {}), ...(m === 'uses' && !c.usesEvery ? { usesEvery: 3, uses: c.uses ?? 0 } : {}), ...(m === 'fixed' ? { start: c.start ?? today } : {}) })} className={cx('rounded-xl border-2 px-3 py-2 text-left', c.mode === m ? 'border-accent bg-accent/10' : 'border-line')}><b className="text-sm">{l}</b><div className="text-xs text-muted">{hint}</div></button>)}</div>
      </Field>
      {c.mode === 'after' && <div className="grid grid-cols-2 gap-2"><Field label="Every"><NumberInput value={c.every} onChange={(n) => setC({ every: Math.max(1, n) })} min={1} max={365} /></Field><Field label="Unit"><select value={c.unit ?? 'day'} onChange={(e) => setC({ unit: e.target.value as 'day' })}><option value="day">days</option><option value="week">weeks</option><option value="month">months</option></select></Field></div>}
      {c.mode === 'uses' && <Field label="Due after this many uses"><NumberInput value={c.usesEvery} onChange={(n) => setC({ usesEvery: Math.max(1, n) })} min={1} max={100} suffix="uses" /></Field>}
      {c.mode === 'fixed' && <div className="rounded-2xl border-2 border-line p-3 space-y-2">
        <select aria-label="Pattern" value={rule.kind} onChange={(e) => { const k = e.target.value; setC({ rule: k === 'days' ? { kind: 'days', every: 1 } : k === 'weekdays' ? { kind: 'weekdays', days: [new Date().getDay()], everyWeeks: 1 } : k === 'monthday' ? { kind: 'monthday', day: Number(today.slice(8, 10)), everyMonths: 1 } : k === 'yearly' ? { kind: 'yearly', month: Number(today.slice(5, 7)), day: Number(today.slice(8, 10)) } : { kind: 'dates', dates: [today] } }); }}>
          <option value="days">Every day / every X days</option><option value="weekdays">Certain days of the week</option><option value="monthday">Monthly / every X months</option><option value="yearly">Once a year</option><option value="dates">Specific dates</option></select>
        {rule.kind === 'days' && <Field label="Every"><NumberInput value={rule.every} onChange={(n) => setC({ rule: { ...rule, every: Math.max(1, n) } })} min={1} max={365} suffix="days" /></Field>}
        {rule.kind === 'weekdays' && <><div className="flex gap-1">{DAYS.map((x, i) => { const on = rule.days.includes(i); return <button key={i} type="button" aria-pressed={on} aria-label={['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][i]} onClick={() => setC({ rule: { ...rule, days: on ? rule.days.filter((y) => y !== i) : [...rule.days, i].sort() } })} className={cx('h-10 w-10 rounded-full border-2 font-bold', on ? 'bg-accent text-accentInk border-accent' : 'border-line')}>{x}</button>; })}</div>
          <Field label="Every"><NumberInput value={rule.everyWeeks} onChange={(n) => setC({ rule: { ...rule, everyWeeks: Math.max(1, n) } })} min={1} max={12} suffix="weeks" /></Field></>}
        {rule.kind === 'monthday' && <div className="grid grid-cols-2 gap-2"><Field label="Day of month"><NumberInput value={rule.day} onChange={(n) => setC({ rule: { ...rule, day: Math.min(31, Math.max(1, n)) } })} min={1} max={31} /></Field><Field label="Every"><NumberInput value={rule.everyMonths} onChange={(n) => setC({ rule: { ...rule, everyMonths: Math.max(1, n) } })} min={1} max={24} suffix="months" /></Field></div>}
        {rule.kind === 'yearly' && <input type="date" aria-label="Date each year" value={`${today.slice(0, 4)}-${String(rule.month).padStart(2, '0')}-${String(rule.day).padStart(2, '0')}`} onChange={(e) => e.target.value && setC({ rule: { kind: 'yearly', month: Number(e.target.value.slice(5, 7)), day: Number(e.target.value.slice(8, 10)) } })} />}
        {rule.kind === 'dates' && <><div className="flex flex-wrap gap-1.5">{rule.dates.map((x) => <span key={x} className="rounded-full border-2 border-line px-2 text-sm">{x} <button type="button" aria-label={`Remove ${x}`} onClick={() => setC({ rule: { ...rule, dates: rule.dates.filter((y) => y !== x) } })}>✕</button></span>)}</div><input type="date" aria-label="Add a date" onChange={(e) => e.target.value && setC({ rule: { ...rule, dates: [...new Set([...rule.dates, e.target.value])] } })} /></>}
      </div>}
      <div className="grid grid-cols-2 gap-2 mt-2">
        <Field label="Minutes"><NumberInput value={d.estMin} onChange={(n) => set({ estMin: n || undefined })} max={600} suffix="min" /></Field>
        <Field label="Energy"><select value={c.energy ?? 2} onChange={(e) => setC({ energy: Number(e.target.value) as 1 })}>{[1, 2, 3].map((n) => <option key={n} value={n}>{ENERGY[n]}</option>)}</select></Field>
      </div>

      <details className="mt-3 rounded-2xl border-2 border-line p-3"><summary className="font-bold cursor-pointer">More settings</summary>
        <div className="space-y-2 mt-2">
          <Field label="Description"><textarea rows={2} value={c.description ?? ''} onChange={(e) => setC({ description: e.target.value || undefined })} /></Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Effort"><select value={c.effort ?? 'light'} onChange={(e) => setC({ effort: e.target.value as 'light' })}>{EFFORT.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
            <Field label="Priority"><select value={d.priority} onChange={(e) => set({ priority: e.target.value as Task['priority'] })}><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></Field>
            <Field label="Best time"><select value={c.window ?? 'any'} onChange={(e) => setC({ window: e.target.value as 'any' })}><option value="any">Any time</option><option value="morning">Morning</option><option value="afternoon">Afternoon</option><option value="evening">Evening</option></select></Field>
            <Field label="Times a day"><NumberInput value={c.timesPerDay ?? 1} onChange={(n) => setC({ timesPerDay: n > 1 ? n : undefined })} min={1} max={10} /></Field>
          </div>
          <Field group label="Only in these months (seasonal)"><div className="flex flex-wrap gap-1">{['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'].map((m, i) => { const on = c.months?.includes(i + 1); return <button key={i} type="button" aria-pressed={!!on} aria-label={['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][i]} onClick={() => { const cur = c.months ?? []; const nx = on ? cur.filter((x) => x !== i + 1) : [...cur, i + 1].sort((a, b) => a - b); setC({ months: nx.length ? nx : undefined }); }} className={cx('h-9 w-9 rounded-full border-2 text-xs font-bold', on ? 'bg-accent text-accentInk border-accent' : 'border-line')}>{m}</button>; })}</div></Field>
          <Field label="Reminders">
            <select value={c.track ?? 'gentle'} onChange={(e) => { const tr = e.target.value as ChoreInfo['track']; setC({ track: tr }); set({ alarm: tr === 'history' || tr === 'gentle' ? undefined : { enabled: true, retryMin: tr === 'persistent' || tr === 'accountable' ? 15 : 60, time: c.window === 'morning' ? '09:00' : c.window === 'evening' ? '19:00' : '17:00' } }); }}>
              <option value="history">History only, no reminders</option><option value="gentle">Gentle: shows on your day</option><option value="standard">Standard: a reminder</option><option value="persistent">Persistent: reminds again until done</option><option value="accountable">Accountability: like your alarms</option></select>
          </Field>
          <Toggle checked={ktOn} onChange={(v) => set({ kt: v ? { ...(d.kt ?? { on: true, minutes: d.estMin, where: ['home'], device: ['none'], net: 'offline', energy: (c.energy ?? 1) as 1, attention: 1, completion: 'recurring', category: 'Chores' }), on: true } : d.kt ? { ...d.kt, on: false } : undefined })} label="⏳ Suggest it in spare moments (Kill Time)" hint="Doing it there counts here. Saying “not now” never counts against you." />
          <SupplyEditor list={c.supplies ?? []} onChange={(supplies) => setC({ supplies })} />
          <StepEditor list={c.steps ?? []} onChange={(steps) => setC({ steps: steps.length ? steps : undefined })} />
          <Field label="Notes"><textarea rows={2} value={d.notes ?? ''} onChange={(e) => set({ notes: e.target.value || undefined })} /></Field>
        </div>
      </details>
      <div className="grid grid-cols-2 gap-2 mt-4"><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></div>
    </Sheet>
  );
}
function SupplyEditor({ list, onChange }: { list: NonNullable<ChoreInfo['supplies']>; onChange: (l: NonNullable<ChoreInfo['supplies']>) => void }) {
  const [n, setN] = useState('');
  return <Field group label="Supplies it needs"><div className="flex flex-wrap gap-1.5">{list.map((x) => <span key={x.id} className="rounded-full border-2 border-line px-2.5 min-h-8 text-sm flex items-center gap-1">{x.name}<button type="button" aria-label={`Remove ${x.name}`} onClick={() => onChange(list.filter((y) => y.id !== x.id))}>✕</button></span>)}</div>
    <div className="flex gap-2 mt-1.5"><input value={n} onChange={(e) => setN(e.target.value)} placeholder="e.g. Laundry detergent" aria-label="Supply" /><Button onClick={() => { if (n.trim()) { onChange([...list, { id: uid('sp'), name: n.trim(), level: 'plenty' }]); setN(''); } }}><Plus size={16} /></Button></div></Field>;
}
function StepEditor({ list, onChange }: { list: NonNullable<ChoreInfo['steps']>; onChange: (l: NonNullable<ChoreInfo['steps']>) => void }) {
  const up = (i: number, p: Partial<(typeof list)[number]>) => onChange(list.map((x, j) => (j === i ? { ...x, ...p } : x)));
  return <Field group label="Steps (optional)" hint="Waiting time is when the machine does the work and you’re free.">
    {list.map((x, i) => <div key={x.id} className="grid grid-cols-[1fr_64px_72px_32px] gap-1.5 mb-1.5 items-center"><input value={x.title} onChange={(e) => up(i, { title: e.target.value })} aria-label="Step" /><input inputMode="numeric" value={x.minutes ?? ''} onChange={(e) => up(i, { minutes: Number(e.target.value) || undefined })} placeholder="min" aria-label="Active minutes" /><input inputMode="numeric" value={x.waitMin ?? ''} onChange={(e) => up(i, { waitMin: Number(e.target.value) || undefined })} placeholder="wait" aria-label="Waiting minutes after" /><button type="button" aria-label="Remove step" onClick={() => onChange(list.filter((_, j) => j !== i))}>✕</button></div>)}
    <Button size="sm" onClick={() => onChange([...list, { id: uid('cs'), title: '' }])}><Plus size={14} /> Add step</Button></Field>;
}

// ── sheets ──────────────────────────────────────────────────
function BulkSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const s = useApp(); const [text, setText] = useState(''); const [room, setRoom] = useState('');
  return <Sheet open={open} onClose={onClose} title="Add several chores">
    <textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder={'One per line:\nWash dishes\nClean sink\nVacuum'} aria-label="Chores" />
    <select className="mt-2" aria-label="Room" value={room} onChange={(e) => setRoom(e.target.value)}><option value="">No room</option>{rooms(s).filter((r) => !r.hidden).map((r) => <option key={r.id} value={r.id}>{r.icon} {r.name}</option>)}</select>
    <p className="text-xs text-muted mt-1">Names that match a chore idea get its usual timing. Fine-tune any of them later.</p>
    <Button block variant="primary" className="mt-3" onClick={() => { const list = bulkChores(today0(), text, room || undefined); if (!list.length) return; act((st: AppState) => { st.tasks.push(...list); }); toast(`Added ${list.length} chores`, 'good'); setText(''); onClose(); }}>Add them</Button>
  </Sheet>;
}
function IdeasSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const s = useApp(); const [pick, setPick] = useState<Set<string>>(new Set());
  const have = new Set(choreTasks(s).map((t) => t.title.toLowerCase()));
  const groups = rooms(s).map((r) => ({ r, ideas: CHORE_IDEAS.filter((i) => i.room === r.id || (r.kind && i.room === r.kind)) })).filter((g) => g.ideas.length);
  const k = (room: string, title: string) => `${room}|${title}`;
  return <Sheet open={open} onClose={onClose} title="Chore ideas" wide>
    <p className="text-sm text-muted">Pick what applies. Nothing is added until you tap Add.</p>
    {groups.map(({ r, ideas }) => <details key={r.id} className="mt-2 rounded-2xl border-2 border-line p-2"><summary className="font-bold cursor-pointer">{r.icon} {r.name}</summary>
      <button type="button" className="text-xs underline text-muted mt-1" onClick={() => setPick((p) => { const n = new Set(p); ideas.forEach((i) => n.add(k(r.id, i.title))); return n; })}>Pick all</button>
      <div className="flex flex-wrap gap-1.5 mt-1.5">{ideas.map((i) => { const id = k(r.id, i.title); const on = pick.has(id); const dup = have.has(i.title.toLowerCase()); return <button key={id} type="button" aria-pressed={on} disabled={dup} onClick={() => setPick((p) => { const n = new Set(p); if (on) n.delete(id); else n.add(id); return n; })} className={cx('rounded-full border-2 px-2.5 min-h-9 text-sm font-semibold', on ? 'bg-accent text-accentInk border-accent' : 'border-line', dup && 'opacity-40')}>{dup ? '✓ ' : ''}{i.title} <span className="font-normal opacity-70">{i.minutes}m</span></button>; })}</div></details>)}
    <Button block variant="primary" className="mt-3 sticky bottom-0" onClick={() => { const today = today0(); const list = [...pick].map((id) => { const [room, title] = id.split('|'); const idea = CHORE_IDEAS.find((i) => i.title === title && (i.room === room || roomById(getState(), room)?.kind === i.room))!; return choreFromIdea(today, idea, room); }); if (!list.length) return; act((st: AppState) => { st.tasks.push(...list); }); toast(`Added ${list.length} chores`, 'good'); setPick(new Set()); onClose(); }}>Add {pick.size || ''} chore{pick.size === 1 ? '' : 's'}</Button>
  </Sheet>;
}
function RoomsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const s = useApp(); const list = rooms(s); const [name, setName] = useState('');
  const edit = (f: (r: ChoreRoom[]) => void) => act((st: AppState) => f(ensureRooms(st)));
  return <Sheet open={open} onClose={onClose} title="Rooms & categories">
    {list.map((r, i) => <div key={r.id} className="flex items-center gap-1.5 py-1">
      <input className="!w-14 text-center" value={r.icon} aria-label="Icon" onChange={(e) => edit((l) => { const x = l.find((y) => y.id === r.id); if (x) x.icon = e.target.value; })} />
      <input value={r.name} aria-label="Name" onChange={(e) => edit((l) => { const x = l.find((y) => y.id === r.id); if (x) x.name = e.target.value; })} className={cx(r.hidden && 'opacity-50')} />
      <button type="button" aria-label="Move up" disabled={!i} onClick={() => edit((l) => { const a = l.find((y) => y.id === r.id)!, b = l.find((y) => y.id === list[i - 1].id)!; [a.order, b.order] = [b.order, a.order]; })} className="h-9 w-8">↑</button>
      <button type="button" aria-label={r.hidden ? 'Show' : 'Hide'} onClick={() => edit((l) => { const x = l.find((y) => y.id === r.id); if (x) x.hidden = !x.hidden; })} className="h-9 w-8">{r.hidden ? '🙈' : '👁️'}</button>
      <button type="button" aria-label="Add another" onClick={() => act((st: AppState) => { duplicateRoom(st, r.id); })} className="h-9 w-8">＋</button>
      <button type="button" aria-label="Remove" onClick={() => askConfirm(`Remove “${r.name}”? Chores in it stay.`, () => act((st: AppState) => { st.choreRooms = ensureRooms(st).filter((x) => x.id !== r.id); for (const t of st.tasks) if (t.chore) t.chore.rooms = t.chore.rooms.filter((x) => x !== r.id); }))} className="h-9 w-8">🗑️</button>
    </div>)}
    <div className="flex gap-2 mt-2"><input value={name} onChange={(e) => setName(e.target.value)} placeholder="New room or category" aria-label="New room" /><Button onClick={() => { if (!name.trim()) return; act((st: AppState) => { const l = ensureRooms(st); l.push({ id: uid('room'), name: name.trim(), icon: '📌', order: Math.max(0, ...l.map((x) => x.order)) + 1 }); }); setName(''); }}>Add</Button></div>
    <p className="text-xs text-muted mt-2">＋ makes another of the same, like Bathroom 2.</p>
  </Sheet>;
}
function LogSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const s = useApp(); const [q, setQ] = useState(''); const [date, setDate] = useState(today0());
  const list = choreTasks(s).filter((t) => !q || t.title.toLowerCase().includes(q.toLowerCase()));
  return <Sheet open={open} onClose={onClose} title="Log a chore">
    <div className="grid grid-cols-2 gap-2"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find…" aria-label="Find chore" /><input type="date" max={today0()} value={date} onChange={(e) => setDate(e.target.value)} aria-label="When" /></div>
    <div className="space-y-1.5 mt-2">{list.map((t) => <button key={t.id} type="button" onClick={() => { act((st: AppState) => completeChore(st, t.id, clock(), { date, via: 'chores' })); toast(`Logged ${t.title}${date !== today0() ? ` for ${fmtDate(date)}` : ''}`, 'good'); }} className="w-full text-left rounded-2xl border-2 border-line bg-surface px-3 py-2 font-semibold">{t.title}</button>)}</div>
    {!list.length && <p className="text-sm text-muted mt-2">No chores match.</p>}
  </Sheet>;
}

// ── cleaning session ────────────────────────────────────────
const QUICK: [string, number, Partial<SessionAsk>?][] = [['Just one thing', 10], ['5-minute reset', 5], ['10-minute refresh', 10], ['15-minute tidy', 15], ['30-minute clean', 30], ['One hour', 60], ['Deep clean', 120, { deep: true }], ['Until I stop', 240]];
function SessionSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const s = useApp(); const now = useNow(1000); const today = dateKey(now);
  const sess = activeSession(s);
  const [mins, setMins] = useState(15); const [energy, setEnergy] = useState<1 | 2 | 3>(2); const [room, setRoom] = useState(''); const [sit, setSit] = useState(false); const [one, setOne] = useState(false); const [single, setSingle] = useState(false); const [deep, setDeep] = useState(false);
  if (!open) return null;
  if (!sess) return <Sheet open onClose={onClose} title="Cleaning session">
    <Field group label="How long have you got?"><div className="flex flex-wrap gap-1.5">{QUICK.map(([l, m, x]) => <button key={l} type="button" aria-pressed={mins === m && single === (l === 'Just one thing') && deep === !!x?.deep} onClick={() => { setMins(m); setSingle(l === 'Just one thing'); setDeep(!!x?.deep); }} className={cx('rounded-full border-2 px-3 min-h-9 text-sm font-semibold', mins === m && single === (l === 'Just one thing') && deep === !!x?.deep ? 'bg-accent text-accentInk border-accent' : 'border-line')}>{l}</button>)}</div>
      <div className="mt-2"><NumberInput value={mins} onChange={(n) => setMins(Math.max(1, n))} max={480} suffix="min" /></div></Field>
    <Field group label="Energy right now"><div className="flex gap-1.5">{([1, 2, 3] as const).map((n) => <button key={n} type="button" aria-pressed={energy === n} onClick={() => setEnergy(n)} className={cx('rounded-full border-2 px-3 min-h-9 text-sm font-semibold', energy === n ? 'bg-accent text-accentInk border-accent' : 'border-line')}>{ENERGY[n]}</button>)}</div></Field>
    <select aria-label="Room" value={room} onChange={(e) => setRoom(e.target.value)}><option value="">Anywhere</option>{rooms(s).filter((r) => !r.hidden).map((r) => <option key={r.id} value={r.id}>{r.icon} {r.name}</option>)}</select>
    <Toggle checked={sit} onChange={setSit} label="Only things I can do sitting down" />
    <Toggle checked={one} onChange={setOne} label="Show one task at a time" hint="Hides the rest of the list so it’s less to look at." />
    <Button block size="lg" variant="primary" className="mt-3" onClick={() => {
      let made: ChoreSession | undefined;
      act((st: AppState) => { made = startSession(st, { minutes: mins, energy, room: room || undefined, effort: sit ? 'sitting' : 'any', deep }, today, clock(), one); if (made && single) made.items = made.items.slice(0, 1); });
      if (!made) toast('Nothing fits that right now. Try more time, more energy, or anywhere.', 'info');
    }}>Build my session</Button>
  </Sheet>;
  const items = sess.items.map((it) => ({ it, t: s.tasks.find((x) => x.id === it.choreId) })).filter((x) => x.t);
  const elapsed = Math.round(sessionElapsedMs(sess, now) / 1000);
  const over = elapsed > sess.minutes * 60;
  const mm = (x: number) => `${Math.floor(x / 60)}:${String(x % 60).padStart(2, '0')}`;
  const cur = sess.cur;
  const Row = ({ i }: { i: number }) => { const { it, t } = items[i] ?? {}; if (!t || !it) return null; return (
    <div className={cx('rounded-2xl border-2 px-3 py-2', i === cur && it.state === 'todo' ? 'border-accent bg-accent/5' : 'border-line', it.state !== 'todo' && 'opacity-60')}>
      <div className="flex items-center gap-2"><span className="flex-1 font-semibold">{it.state === 'done' ? '✓ ' : it.state === 'skipped' ? '⏭ ' : ''}{t.title} <span className="text-xs font-normal text-muted">· {choreMinutes(t)} min</span></span></div>
      {it.state === 'todo' && <div className="flex gap-1.5 mt-1.5">
        <Button size="sm" variant="primary" onClick={() => act((st: AppState) => { const x = activeSession(st)!; sessionDone(st, x, i, clock()); })}>Done</Button>
        <Button size="sm" onClick={() => act((st: AppState) => { sessionSkip(activeSession(st)!, i); })}><SkipForward size={14} /> Skip</Button>
        <Button size="sm" onClick={() => { let ok = false; act((st: AppState) => { ok = sessionReplace(st, activeSession(st)!, i, today); }); if (!ok) toast('Nothing else fits that slot.', 'info'); }}><Shuffle size={14} /> Swap</Button>
      </div>}
    </div>); };
  return <Sheet open onClose={onClose} title="Cleaning session" wide>
    <div className="text-center">
      <div className={cx('text-4xl font-bold tabular-nums', over && 'text-warn')}>{mm(elapsed)}</div>
      <div className="text-xs text-muted">of {sess.minutes} min{over ? ' · over time, finish whenever (nothing gets ticked off on its own)' : ''}</div>
      <div className="flex justify-center gap-2 mt-2">
        {sess.runningSince ? <Button size="sm" onClick={() => act((st: AppState) => pauseSession(activeSession(st)!, clock()))}><Pause size={14} /> Pause</Button> : <Button size="sm" variant="primary" onClick={() => act((st: AppState) => resumeSession(activeSession(st)!, clock()))}><Play size={14} /> Resume</Button>}
        <Button size="sm" onClick={() => act((st: AppState) => sessionAddTime(st, activeSession(st)!, 10, today))}>+10 min</Button>
        <Button size="sm" onClick={() => act((st: AppState) => { const x = activeSession(st)!; x.oneAtATime = !x.oneAtATime; })}>{sess.oneAtATime ? 'Show all' : 'One at a time'}</Button>
      </div>
    </div>
    <div className="space-y-1.5 mt-3">{sess.oneAtATime ? <Row i={items[cur]?.it.state === 'todo' ? cur : items.findIndex((x) => x.it.state === 'todo')} /> : items.map((_, i) => <Row key={i} i={i} />)}</div>
    {items.every((x) => x.it.state !== 'todo') && <p className="text-center font-bold mt-3">That’s everything in this session ✨</p>}
    <div className="grid grid-cols-2 gap-2 mt-4">
      <Button onClick={() => { act((st: AppState) => pauseSession(activeSession(st)!, clock())); onClose(); }}>Save for later</Button>
      <Button variant="primary" onClick={() => { let n = 0; act((st: AppState) => { n = endSession(st, activeSession(st)!, clock()); }); toast(n ? `Session done: ${n} chore${n > 1 ? 's' : ''} ✨` : 'Session ended. Nothing ticked off, and that’s okay.', n ? 'good' : 'info'); onClose(); }}>End session</Button>
    </div>
  </Sheet>;
}

export { dueTimers };
