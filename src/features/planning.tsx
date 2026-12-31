// Wall Calendar — planning trackers.
import { relLower } from '../core/time';
import { useMemo, useState } from 'react';
import { Copy, Plus } from 'lucide-react';
import type { CalEvent, Course, Task } from '../core/types';
import { act, toast, useApp, useNow } from '../store/store';
import * as A from '../core/actions';
import { agendaFor, EVENT_ICONS, type Entry } from '../core/agenda';
import { addDays, dateKey, daysInMonth, fmtDate, fmtTime, fromMin, parseDate, relDay, startOfWeek, toMin, weekday } from '../core/time';
import { describeRec, nextOccurrence } from '../core/schedule';
import { syncPrepTasks } from '../core/prep';
import { EventPlanning } from './eventPlan';
import { uid } from '../core/ids';
import { Badge, Button, Card, CheckCircle, Empty, Field, Section, Segmented, Sheet, cx } from '../ui/kit';
import { FormSheet, RecurrenceEditor, type FieldSpec } from '../ui/forms';
import { AddButton, DateNav, EntryList, EntryRow, ListCard, Row } from './shared';

export const useToday = () => dateKey(useNow(30_000));
const taskKey = (t: Task, today: string) => (t.repeat && t.repeat.kind !== 'none' ? `task:${t.id}@${today}` : `task:${t.id}@once`);

// ── Calendar ────────────────────────────────────────────────
export function CalendarTracker() {
  const s = useApp();
  const today = useToday();
  const [view, setView] = useState<'day' | 'week' | 'month'>('day');
  const [date, setDate] = useState(today);
  const [adding, setAdding] = useState(false);
  return (
    <div>
      <Segmented value={view} onChange={setView} options={[{ value: 'day', label: 'Day' }, { value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }]} />
      <div className="mt-3">
        {view === 'day' && (<>
          <DateNav date={date} onChange={setDate} today={today} />
          <div className="mt-3"><EntryList entries={agendaFor(s, date, today)} empty={<Empty icon="🌿" title="Nothing scheduled" body="A free day. Or add something below." />} /></div>
        </>)}
        {view === 'week' && <WeekView anchor={date} setAnchor={setDate} today={today} />}
        {view === 'month' && <MonthView anchor={date} setAnchor={setDate} today={today} onPick={(d) => { setDate(d); setView('day'); }} />}
      </div>
      <AddButton onClick={() => setAdding(true)}>Add to {view === 'day' ? relLower(date, today) : 'calendar'}</AddButton>
      <Sheet open={adding} onClose={() => setAdding(false)} title="Add what?">
        <div className="grid grid-cols-2 gap-2">
          {[['✅ To-do', 'todos'], ['📚 Homework', 'homework'], ['🩺 Appointment / event', 'events'], ['📖 Study session', 'study']].map(([l, t]) => <Button key={t} onClick={() => { setAdding(false); act(A.go, { view: 'tracker', cat: 'planning', tracker: t, param: `new:${date}` }); }}>{l}</Button>)}
        </div>
        <p className="text-xs text-muted mt-3">Bills, meds, plants and routines show up here automatically from their own trackers.</p>
      </Sheet>
    </div>
  );
}

function WeekView({ anchor, setAnchor, today }: { anchor: string; setAnchor: (d: string) => void; today: string }) {
  const s = useApp();
  const start = startOfWeek(anchor, s.settings.weekStart);
  return (
    <div>
      <DateNav date={start} onChange={setAnchor} today={today} step={7} label={`${fmtDate(start, { month: 'short', day: 'numeric' })} – ${fmtDate(addDays(start, 6), { month: 'short', day: 'numeric' })}`} />
      <div className="space-y-3 mt-3">
        {Array.from({ length: 7 }, (_, i) => addDays(start, i)).map((d) => {
          const es = agendaFor(s, d, today);
          return (
            <div key={d} className={cx('rounded-3xl border-2 bg-surface px-4 py-2', d === today ? 'border-accent' : 'border-line')}>
              <div className="flex justify-between items-center"><span className="font-display font-semibold">{fmtDate(d, { weekday: 'long', day: 'numeric' })}</span><span className="text-xs text-muted">{es.filter((e) => e.done).length}/{es.length}</span></div>
              {es.length ? es.map((e) => <EntryRow key={e.key} e={e} compact />) : <p className="text-sm text-muted py-1">Free</p>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function MonthView({ anchor, setAnchor, today, onPick }: { anchor: string; setAnchor: (d: string) => void; today: string; onPick: (d: string) => void }) {
  const s = useApp();
  const first = anchor.slice(0, 8) + '01';
  const d0 = parseDate(first);
  const n = daysInMonth(d0.getFullYear(), d0.getMonth());
  const pad = (weekday(first) - s.settings.weekStart + 7) % 7;
  const prev = dateKey(new Date(d0.getFullYear(), d0.getMonth() - 1, 1, 12).getTime());
  const next = dateKey(new Date(d0.getFullYear(), d0.getMonth() + 1, 1, 12).getTime());
  const heads = s.settings.weekStart === 1 ? 'MTWTFSS' : 'SMTWTFS';
  return (
    <div>
      <div className="flex items-center justify-between rounded-2xl border-2 border-line bg-surface px-2 py-1.5">
        <Button variant="ghost" size="sm" onClick={() => setAnchor(prev)} aria-label="Previous month">‹</Button>
        <span className="font-display font-semibold text-lg">{d0.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</span>
        <Button variant="ghost" size="sm" onClick={() => setAnchor(next)} aria-label="Next month">›</Button>
      </div>
      <div className="grid grid-cols-7 gap-1 mt-3 text-center">
        {heads.split('').map((h, i) => <div key={i} className="text-xs font-bold text-muted py-1">{h}</div>)}
        {Array.from({ length: pad }).map((_, i) => <div key={`p${i}`} />)}
        {Array.from({ length: n }, (_, i) => addDays(first, i)).map((d) => {
          const es = agendaFor(s, d, today);
          const open = es.filter((e) => !e.done).length;
          return (
            <button key={d} onClick={() => onPick(d)} aria-label={`${fmtDate(d)}: ${es.length} items`} className={cx('aspect-square rounded-xl border-2 flex flex-col items-center justify-center', d === today ? 'border-accent bg-accent/10' : 'border-line bg-surface')}>
              <span className="text-sm font-bold">{Number(d.slice(8))}</span>
              <span className="flex gap-0.5 mt-0.5 h-1.5">{es.slice(0, 3).map((e) => <span key={e.key} className="h-1.5 w-1.5 rounded-full" style={{ background: e.done ? 'rgb(var(--line))' : e.color ?? 'rgb(var(--accent))' }} />)}</span>
              {open > 3 && <span className="text-[9px] text-muted leading-none">+{open - 3}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ── To-dos & homework ───────────────────────────────────────
const PRIORITY = [{ value: 'low', label: 'Low' }, { value: 'medium', label: 'Medium' }, { value: 'high', label: 'High' }];

function taskFields(courses: Course[], kind: Task['kind']): FieldSpec<Task>[] {
  return [
    { key: 'title', label: kind === 'homework' ? 'Assignment' : 'What needs doing?', type: 'text', required: true },
    ...(kind === 'homework' ? [
      { key: 'courseId', label: 'Class', type: 'select', options: [{ value: '', label: 'No class' }, ...courses.map((c) => ({ value: c.id, label: c.name }))] } as FieldSpec<Task>,
      { key: 'assignmentType', label: 'Type', type: 'text', placeholder: 'Essay, problem set, exam…' } as FieldSpec<Task>,
    ] : []),
    { key: 'priority', label: 'Priority', type: 'chips', options: PRIORITY },
    { key: 'due', label: kind === 'homework' ? 'Due date' : 'Deadline (optional)', type: 'date', required: kind === 'homework' },
    { key: 'dueTime', label: 'Time (optional)', type: 'time' },
    { key: 'repeat', label: 'Repeats', type: 'custom', render: (d, set) => kind === 'homework' ? null : <Field label="Repeats"><RecurrenceEditor value={d.repeat ?? { kind: 'none' }} start={d.due ?? dateKey(Date.now())} onChange={(repeat) => set({ repeat })} /></Field> },
    { key: 'estMin', label: 'Estimated time', type: 'number', min: 0, max: 1440, suffix: 'min' },
    { key: 'subtasks', label: 'Steps', type: 'custom', render: (d, set) => <SubtaskEditor value={d.subtasks} onChange={(subtasks) => set({ subtasks })} /> },
    { key: 'notes', label: 'Notes', type: 'textarea' },
    { key: 'alarm', label: 'Alarm', type: 'alarm' },
  ];
}

function SubtaskEditor({ value, onChange }: { value: Task['subtasks']; onChange: (v: Task['subtasks']) => void }) {
  const [t, setT] = useState('');
  const add = () => { if (t.trim()) { onChange([...value, { id: uid('sb'), title: t.trim(), done: false }]); setT(''); } };
  return (
    <Field label="Break it into steps">
      <div className="space-y-1.5">
        {value.map((x) => <div key={x.id} className="flex items-center gap-2"><CheckCircle size={24} done={x.done} label={x.title} onClick={() => onChange(value.map((y) => (y.id === x.id ? { ...y, done: !y.done } : y)))} /><span className={cx('flex-1', x.done && 'line-through text-muted')}>{x.title}</span><button type="button" aria-label={`Remove ${x.title}`} className="text-muted px-2" onClick={() => onChange(value.filter((y) => y.id !== x.id))}>×</button></div>)}
        <div className="flex gap-2"><input value={t} onChange={(e) => setT(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} placeholder="Add a step" /><Button onClick={add} aria-label="Add step"><Plus size={18} /></Button></div>
      </div>
    </Field>
  );
}

const newTask = (kind: Task['kind'], due?: string): Task => ({ id: uid('tk'), title: '', kind, priority: 'medium', subtasks: [], createdAt: Date.now(), due });

function TaskRowItem({ t, today, onEdit }: { t: Task; today: string; onEdit: () => void }) {
  const s = useApp();
  const key = taskKey(t, today);
  const done = !!s.completions[key];
  const course = s.courses.find((c) => c.id === t.courseId);
  const overdue = !done && t.due && t.due < today && (!t.repeat || t.repeat.kind === 'none');
  const sub = t.subtasks.length ? `${t.subtasks.filter((x) => x.done).length}/${t.subtasks.length} steps` : undefined;
  return (
    <Row onClick={onEdit}
      leading={<CheckCircle done={done} color={course?.color} label={`${done ? 'Undo' : 'Complete'} ${t.title}`} onClick={() => act(A.toggleKey, key, !done)} />}
      title={<span className={cx(done && 'line-through text-muted')}>{t.title}</span>}
      sub={<span className="flex flex-wrap gap-x-2 gap-y-1 items-center">
        {course && <span style={{ color: course.color }} className="font-bold">{course.name}</span>}
        {t.assignmentType && <span>{t.assignmentType}</span>}
        {t.due && <span className={cx(overdue && 'text-bad font-bold')}>{relDay(t.due, today)}{t.dueTime ? ` ${fmtTime(t.dueTime, s.settings.timeFormat)}` : ''}</span>}
        {t.repeat && t.repeat.kind !== 'none' && <span>↻ {describeRec(t.repeat)}</span>}
        {sub && <span>{sub}</span>}
        {t.priority === 'high' && <Badge tone="warn">High</Badge>}
        {t.alarm?.enabled && <span>⏰</span>}
      </span>} />
  );
}

export function TodosTracker({ param }: { param?: string }) { return <TaskTracker kind="todo" param={param} />; }
export function HomeworkTracker({ param }: { param?: string }) { return <TaskTracker kind="homework" param={param} />; }

function TaskTracker({ kind, param }: { kind: Task['kind']; param?: string }) {
  const s = useApp();
  const today = useToday();
  const [edit, setEdit] = useState<Task | null>(() => { if (param?.startsWith('new:')) { const [d, title] = param.slice(4).split('|'); return { ...newTask(kind, d || undefined), title: decodeURIComponent(title ?? '') }; } return (param && s.tasks.find((t) => t.id === param)) || null; });
  const [filter, setFilter] = useState<'open' | 'done'>('open');
  const [course, setCourse] = useState<string>('all');
  const [courses, setCourses] = useState(false);
  const list = s.tasks.filter((t) => t.kind === kind && (course === 'all' || t.courseId === course));
  const isDone = (t: Task) => !!s.completions[taskKey(t, today)] && (!t.repeat || t.repeat.kind === 'none');
  const open = list.filter((t) => !isDone(t)).sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999') || (b.priority === 'high' ? 1 : 0) - (a.priority === 'high' ? 1 : 0));
  const done = list.filter(isDone);
  const groups: [string, Task[]][] = [
    ['Overdue', open.filter((t) => t.due && t.due < today && (!t.repeat || t.repeat.kind === 'none'))],
    ['Today', open.filter((t) => t.due === today || (t.repeat && t.repeat.kind !== 'none'))],
    ['This week', open.filter((t) => t.due && t.due > today && t.due <= addDays(today, 7) && (!t.repeat || t.repeat.kind === 'none'))],
    ['Later', open.filter((t) => t.due && t.due > addDays(today, 7) && (!t.repeat || t.repeat.kind === 'none'))],
    ['No date', open.filter((t) => !t.due && (!t.repeat || t.repeat.kind === 'none'))],
  ];
  return (
    <div>
      {kind === 'homework' && (
        <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
          {[{ id: 'all', name: 'All classes', color: 'rgb(var(--muted))' }, ...s.courses].map((c) => <button key={c.id} onClick={() => setCourse(c.id)} className={cx('shrink-0 min-h-10 px-3 rounded-full border-2 font-bold text-sm', course === c.id ? 'bg-surface border-accent' : 'border-line')}><span className="inline-block h-2.5 w-2.5 rounded-full mr-1.5" style={{ background: c.color }} />{c.name}</button>)}
          <button onClick={() => setCourses(true)} className="shrink-0 min-h-10 px-3 rounded-full border-2 border-dashed border-line text-muted text-sm font-bold">Edit classes</button>
        </div>
      )}
      <div className="mt-3"><Segmented value={filter} onChange={setFilter} options={[{ value: 'open', label: `To do (${open.length})` }, { value: 'done', label: `Done (${done.length})` }]} /></div>
      {filter === 'open' ? groups.filter(([, ts]) => ts.length).map(([label, ts]) => (
        <Section key={label} title={label}><ListCard>{ts.map((t) => <TaskRowItem key={t.id} t={t} today={today} onEdit={() => setEdit(t)} />)}</ListCard></Section>
      )) : <div className="mt-4"><ListCard>{done.map((t) => <TaskRowItem key={t.id} t={t} today={today} onEdit={() => setEdit(t)} />)}</ListCard></div>}
      {filter === 'open' && !open.length && <div className="mt-4"><Empty icon={kind === 'homework' ? '🎒' : '🪶'} title={kind === 'homework' ? 'No assignments due' : 'Nothing on your list'} /></div>}
      <AddButton onClick={() => setEdit(newTask(kind))}>{kind === 'homework' ? 'Add assignment' : 'Add to-do'}</AddButton>
      {kind === 'homework' && <p className="text-xs text-muted mt-3 px-1">Assignments show on your calendar on their due date. Plan work time for them in the Study planner.</p>}
      {edit && <FormSheet title={s.tasks.some((t) => t.id === edit.id) ? 'Edit' : kind === 'homework' ? 'New assignment' : 'New to-do'} value={edit} fields={taskFields(s.courses, kind)} onClose={() => setEdit(null)} onSave={(t) => act(A.upsert, 'tasks', t)} onDelete={s.tasks.some((t) => t.id === edit.id) ? () => act(A.remove, 'tasks', edit.id) : undefined} />}
      {courses && <CourseManager onClose={() => setCourses(false)} />}
    </div>
  );
}

function CourseManager({ onClose }: { onClose: () => void }) {
  const s = useApp();
  const [edit, setEdit] = useState<Course | null>(null);
  return (
    <Sheet open onClose={onClose} title="Classes">
      <ListCard>{s.courses.map((c) => <Row key={c.id} onClick={() => setEdit(c)} leading={<span className="h-4 w-4 rounded-full" style={{ background: c.color }} />} title={c.name} />)}</ListCard>
      <AddButton onClick={() => setEdit({ id: uid('crs'), name: '', color: '#9d8bd1' })}>Add class</AddButton>
      {edit && <FormSheet title="Class" value={edit} fields={[{ key: 'name', label: 'Name', type: 'text', required: true }, { key: 'color', label: 'Colour', type: 'color' }]} onClose={() => setEdit(null)} onSave={(c) => act(A.upsert, 'courses', c)} onDelete={s.courses.some((c) => c.id === edit.id) ? () => act(A.remove, 'courses', edit.id) : undefined} />}
    </Sheet>
  );
}

// ── Events & study sessions ─────────────────────────────────
/** The kinds of outing, and what each one changes. */
export const KIND_INFO: { value: CalEvent['kind']; label: string; eg: string; does: string }[] = [
  { value: 'appointment', label: '🩺 Appointment', eg: 'doctor, dentist, interview, haircut', does: 'Fixed time. Arrive 10 min early, getting-ready time, reminders to leave.' },
  { value: 'social', label: '🥂 Plans with people', eg: 'hanging out, birthday party, dinner with friends', does: 'You’re busy. No need to be early. Things to bring (a gift for a party).' },
  { value: 'errand', label: '🏃 Quick errand', eg: 'getting milk, pharmacy, post office', does: 'Short (20 min) and flexible. Just the trip there and back, no getting ready.' },
  { value: 'event', label: '🎟️ Event', eg: 'concert, show, game, workshop', does: 'Fixed start. Arrive 15 min early for doors or tickets.' },
  { value: 'class', label: '🏫 Class', eg: 'lecture, lesson', does: 'Fixed time, usually repeats.' },
  { value: 'work', label: '💼 Work', eg: 'shift, meeting', does: 'Fixed time, you’re busy.' },
];
/** Sensible defaults when you pick a kind (only where you haven't set your own). */
export function kindDefaults(e: CalEvent, kind: CalEvent['kind']): Partial<CalEvent> {
  const p: Partial<CalEvent> = { kind };
  const t = e.schedule.time;
  const len = (m: number) => (t ? { schedule: { ...e.schedule, endTime: fromMin(Math.min(toMin(t) + m, 1439)) } } : {});
  if (kind === 'errand') Object.assign(p, { blocksTime: false, arriveEarlyMin: 0, prepRoutineIds: [], returnTrip: true }, len(20));
  else if (kind === 'appointment') Object.assign(p, { blocksTime: true, arriveEarlyMin: e.arriveEarlyMin || 10 }, e.kind === 'errand' ? len(60) : {});
  else if (kind === 'event') Object.assign(p, { blocksTime: true, arriveEarlyMin: e.arriveEarlyMin || 15 }, e.kind === 'errand' ? len(120) : {});
  else if (kind === 'social') {
    Object.assign(p, { blocksTime: true, arriveEarlyMin: 0 }, e.kind === 'errand' ? len(180) : {});
    if (/birthday|party|bday|shower|wedding/i.test(e.title) && !(e.bring ?? []).some((b) => /gift|present/i.test(b))) p.bring = [...(e.bring ?? []), '🎁 Gift'];
  } else Object.assign(p, { blocksTime: true });
  return p;
}
function KindPicker({ d, set }: { d: CalEvent; set: (p: Partial<CalEvent>) => void }) {
  const cur = KIND_INFO.find((k) => k.value === d.kind);
  return (
    <Field group label="What kind of thing is it?">
      <div className="flex flex-wrap gap-1.5">
        {KIND_INFO.map((k) => <button key={k.value} type="button" aria-pressed={d.kind === k.value} onClick={() => set(kindDefaults(d, k.value))} className={cx('rounded-full border-2 px-3 min-h-10 text-sm font-semibold', d.kind === k.value ? 'bg-accent text-accentInk border-accent' : 'border-line bg-surface')}>{k.label}</button>)}
      </div>
      {cur && <p className="text-xs text-muted mt-1.5"><b className="text-ink">{cur.eg[0].toUpperCase() + cur.eg.slice(1)}.</b> {cur.does}</p>}
    </Field>
  );
}
const newEvent = (kind: CalEvent['kind'], date: string): CalEvent => ({ id: uid('ev'), title: '', kind, schedule: { start: date, time: '12:00', endTime: '13:00', rec: { kind: 'none' } }, blocksTime: true });

function eventFields(courses: Course[], study: boolean): FieldSpec<CalEvent>[] {
  return [
    { key: 'title', label: study ? 'What are you studying?' : 'Title', type: 'text', required: true },
    ...(study ? [] : [{ key: 'kind', label: '', type: 'custom', render: (d, set) => <KindPicker d={d} set={set} /> } as FieldSpec<CalEvent>]),
    { key: 'schedule', label: 'When', type: 'schedule', withEnd: true, startLabel: 'Date' },
    ...(study || courses.length ? [{ key: 'courseId', label: 'Class', type: 'select', options: [{ value: '', label: 'None' }, ...courses.map((c) => ({ value: c.id, label: c.name }))] } as FieldSpec<CalEvent>] : []),
    { key: 'location', label: 'Where', type: 'text' },
    ...(study ? [{ key: 'travelMin', label: 'Travel time', type: 'number', min: 0, max: 600, suffix: 'min' } as FieldSpec<CalEvent>] : [{ key: 'address', label: '', type: 'custom', render: (d, set) => <EventPlanning d={d} set={set} /> } as FieldSpec<CalEvent>]),
    { key: 'blocksTime', label: 'Occupies my time', type: 'toggle', hint: 'On: you’re unavailable (shows as busy). Off: flexible, you could still make plans.' },
    { key: 'notes', label: 'Notes', type: 'textarea' },
    { key: 'alarm', label: 'Alarm', type: 'alarm' },
  ];
}
const validateEvent = (e: CalEvent) => (!e.schedule.time ? 'Add a start time.' : e.schedule.endTime && e.schedule.endTime <= e.schedule.time ? 'End time should be after the start.' : null);

export function EventsTracker({ param }: { param?: string }) { return <EventList study={false} param={param} />; }
export function StudyTracker({ param }: { param?: string }) { return <EventList study param={param} />; }

function EventList({ study, param }: { study: boolean; param?: string }) {
  const s = useApp();
  const today = useToday();
  const [edit, setEdit] = useState<CalEvent | null>(() => { if (param?.startsWith('new:')) { const [d, title, kind, tm] = param.slice(4).split('|'); const ev = newEvent(study ? 'study' : ((kind as CalEvent['kind']) || 'appointment'), d || today); if (tm) ev.schedule = { ...ev.schedule, time: tm as never, endTime: fromMin(Math.min(toMin(tm) + 60, 1439)) as never }; const e0 = { ...ev, title: decodeURIComponent(title ?? '') }; return { ...e0, ...kindDefaults({ ...e0, kind: 'appointment' }, e0.kind) }; } return (param && s.events.find((e) => e.id === param)) || null; });
  const mine = s.events.filter((e) => (e.kind === 'study') === study);
  const upcoming = useMemo(() => {
    const out: Entry[] = [];
    for (let i = 0; i < 30; i++) for (const e of agendaFor(s, addDays(today, i), today)) if (e.src === 'event' && mine.some((m) => m.id === e.id)) out.push(e);
    return out;
  }, [s, today, mine]);
  const openTasks = s.tasks.filter((t) => t.kind === 'homework' && !s.completions[`task:${t.id}@once`]);
  return (
    <div>
      {study && openTasks.length > 0 && (
        <Section title="Assignments to plan for">
          <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
            {openTasks.slice(0, 8).map((t) => <button key={t.id} onClick={() => setEdit({ ...newEvent('study', t.due && t.due > today ? addDays(t.due, -1) : today), title: t.title, courseId: t.courseId })} className="shrink-0 rounded-2xl border-2 border-line bg-surface px-3 py-2 text-left"><div className="font-bold text-sm">{t.title}</div><div className="text-xs text-muted">{t.due ? `Due ${relDay(t.due, today)}` : 'No date'} · tap to plan</div></button>)}
          </div>
        </Section>
      )}
      <Section title="Next 30 days">
        <EntryList entries={upcoming} showDate empty={<Empty icon={study ? '📖' : '🗓️'} title={study ? 'No study sessions planned' : 'Nothing coming up'} />} />
      </Section>
      {mine.some((e) => e.schedule.rec.kind !== 'none') && (
        <Section title="Repeating">
          <ListCard>{mine.filter((e) => e.schedule.rec.kind !== 'none').map((e) => <Row key={e.id} onClick={() => setEdit(e)} leading={<span className="text-xl">{EVENT_ICONS[e.kind]}</span>} title={e.title} sub={`${describeRec(e.schedule.rec)} · ${e.schedule.time ? fmtTime(e.schedule.time, s.settings.timeFormat) : ''}${e.blocksTime ? ' · busy' : ' · flexible'}`} />)}</ListCard>
        </Section>
      )}
      <Section title="All">
        <ListCard>{mine.map((e) => <Row key={e.id} onClick={() => setEdit(e)} leading={<span className="text-xl">{EVENT_ICONS[e.kind]}</span>} title={e.title} sub={`${KIND_INFO.find((k) => k.value === e.kind)?.label.slice(3) ?? ''} · ${fmtDate(e.schedule.start)} · ${describeRec(e.schedule.rec)}`} />)}</ListCard>
      </Section>
      <AddButton onClick={() => setEdit(newEvent(study ? 'study' : 'appointment', today))}>{study ? 'Plan a study session' : 'Add appointment or event'}</AddButton>
      {edit && <FormSheet title={study ? 'Study session' : 'Event'} value={edit} fields={eventFields(s.courses, study)} validate={validateEvent} onClose={() => setEdit(null)} onSave={(e) => { act(A.upsert, 'events', e); act((st) => syncPrepTasks(st, e, nextOccurrence(e.schedule, today) ?? undefined)); }} onDelete={s.events.some((e) => e.id === edit.id) ? () => { act(A.remove, 'events', edit.id); act((st) => syncPrepTasks(st, { ...edit, prepTasks: [] }, undefined)); } : undefined} />}
    </div>
  );
}

// ── Social availability ─────────────────────────────────────
interface Slot { from: number; to: number }
function freeSlots(busy: Slot[], start: number, end: number, minLen = 60): Slot[] {
  const b = busy.map((x) => ({ from: Math.max(start, x.from), to: Math.min(end, x.to) })).filter((x) => x.to > x.from).sort((a, c) => a.from - c.from);
  const out: Slot[] = []; let cur = start;
  for (const x of b) { if (x.from - cur >= minLen) out.push({ from: cur, to: x.from }); cur = Math.max(cur, x.to); }
  if (end - cur >= minLen) out.push({ from: cur, to: end });
  return out;
}

export function AvailabilityTracker() {
  const s = useApp();
  const today = useToday();
  const [anchor, setAnchor] = useState(today);
  const start = startOfWeek(anchor, s.settings.weekStart);
  const a = toMin(s.settings.availStart), z = toMin(s.settings.availEnd);
  const tf = s.settings.timeFormat;
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i)).map((d) => {
    const es = agendaFor(s, d, today);
    const busy = es.filter((e) => e.blocksTime && e.time).map((e) => ({ from: toMin(e.time!), to: e.endTime ? toMin(e.endTime) : toMin(e.time!) + 60, title: e.title }));
    const flexible = es.filter((e) => !e.blocksTime && !e.done);
    return { d, busy, flexible, free: freeSlots(busy, a, z) };
  });
  const text = days.filter((x) => x.d >= today && x.free.length).map((x) => `${fmtDate(x.d, { weekday: 'short', month: 'short', day: 'numeric' })}: ${x.free.map((f) => `${fmtTime(fromMin(f.from), tf)}–${fmtTime(fromMin(f.to), tf)}`).join(', ')}`).join('\n');
  const copy = async () => { try { await navigator.clipboard.writeText(`I'm free:\n${text}`); toast('Copied. Paste it to your friends.', 'good'); } catch { toast('Couldn’t copy here. Select the text below instead.', 'warn'); } };
  return (
    <div>
      <p className="text-sm text-muted mb-3">Only things that <b>occupy your time</b> count as busy (classes, work, appointments). To-dos, routines and other flexible items don’t block plans. Waking hours: {fmtTime(s.settings.availStart, tf)}–{fmtTime(s.settings.availEnd, tf)} (change in Phone → General).</p>
      <DateNav date={start} onChange={setAnchor} today={today} step={7} label={`Week of ${fmtDate(start, { month: 'short', day: 'numeric' })}`} />
      <div className="space-y-3 mt-3">
        {days.map(({ d, busy, flexible, free }) => (
          <Card key={d} className={cx(d < today && 'opacity-60')}>
            <div className="flex justify-between items-baseline"><span className="font-display font-semibold">{fmtDate(d, { weekday: 'long', day: 'numeric' })}</span><span className="text-xs text-muted">{free.length ? `${free.length} free window${free.length > 1 ? 's' : ''}` : 'Fully booked'}</span></div>
            <div className="relative h-5 mt-2 rounded-full bg-good/20 border border-line overflow-hidden" aria-hidden>
              {busy.map((b, i) => <span key={i} title={b.title} className="absolute inset-y-0 bg-bad/60" style={{ left: `${(Math.max(a, b.from) - a) / (z - a) * 100}%`, width: `${Math.max(0, Math.min(z, b.to) - Math.max(a, b.from)) / (z - a) * 100}%` }} />)}
            </div>
            <div className="flex justify-between text-[10px] text-muted mt-0.5"><span>{fmtTime(s.settings.availStart, tf)}</span><span>{fmtTime(s.settings.availEnd, tf)}</span></div>
            <div className="mt-2 text-sm space-y-1">
              {free.map((f, i) => <div key={i} className="text-good font-bold">Free {fmtTime(fromMin(f.from), tf)}–{fmtTime(fromMin(f.to), tf)}</div>)}
              {busy.map((b, i) => <div key={i} className="text-muted">Busy {fmtTime(fromMin(b.from), tf)}–{fmtTime(fromMin(b.to), tf)} · {b.title}</div>)}
              {flexible.length > 0 && <div className="text-xs text-muted">+ {flexible.length} flexible item{flexible.length > 1 ? 's' : ''} (don’t block plans)</div>}
            </div>
          </Card>
        ))}
      </div>
      <Button block variant="primary" className="mt-4" onClick={copy} disabled={!text}><Copy size={18} /> Copy my free times</Button>
      {text && <pre className="mt-3 text-xs whitespace-pre-wrap rounded-2xl bg-surface2 p-3 select-all">{text}</pre>}
    </div>
  );
}

