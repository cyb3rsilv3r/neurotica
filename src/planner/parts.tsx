// Shared StrucDoist pieces: item rows, the editor sheet, quick add.
import { useEffect, useRef, useState } from 'react';
import { Flag, Lock, Repeat, Clock, Trash2, CalendarClock, Pencil } from 'lucide-react';
import { act, getState, now as clock, toast, useApp } from '../store/store';
import * as A from '../core/actions';
import * as C from '../core/commands';
import { Button, CheckCircle, Field, Segmented, Sheet, askConfirm, cx, Toggle } from '../ui/kit';
import { KtFields } from '../features/killtime';
import { ColorPicker, RecurrenceEditor } from '../ui/forms';
import { dateKey, fmtTime, toMin, fromMin, relDay } from '../core/time';
import { uid } from '../core/ids';
import type { DateKey, Priority, Task } from '../core/types';
import { takeDate, takeTime } from '../assistant/parse';
import { dragSource, type Payload } from './dnd';
import { sections, taskSection, eventSection, type Item, type Undo } from './model';

export const undoToast = (label: string, undo: Undo) => toast(label, 'info', { label: 'Undo', run: undo });

/** Tick an item off (same completion record the rest of the app uses). */
export function toggleDone(i: Item) {
  const was = !!getState().completions[i.key];
  act(A.toggleKey, i.key, !was);
  if (!was) undoToast(`Done: ${i.title}`, () => act(A.toggleKey, i.key, false));
}

/** Delete a task with an undo. Other kinds of item are deleted from their own page. */
export function deleteTask(item: Item) {
  const t = getState().tasks.find((x) => x.id === item.id); if (!t || item.kind !== 'task') return;
  const before = structuredClone(t);
  act(A.remove, 'tasks', t.id);
  undoToast(`Deleted “${t.title}”`, () => act(A.upsert, 'tasks', before));
}

/** Swipe a row left to show Edit / Delete behind it (touch). Desktop: tap opens the editor. */
function Swipeable({ item, onOpen, children }: { item: Item; onOpen?: (i: Item) => void; children: React.ReactNode }) {
  const canDelete = item.kind === 'task';
  const W = canDelete ? 124 : 64;                 // width of the hidden buttons
  const [x, setX] = useState(0);
  const [moving, setMoving] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {                                // tap anywhere else closes it
    if (!x) return;
    const off = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setX(0); };
    window.addEventListener('pointerdown', off); return () => window.removeEventListener('pointerdown', off);
  }, [x]);
  const down = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' || (e.target as HTMLElement).closest('[data-swipebtn]')) return;
    const sx = e.clientX, sy = e.clientY, x0 = x; let mode: 'none' | 'h' | 'v' = 'none'; let cur = x0;
    const mv = (ev: PointerEvent) => {
      const dx = ev.clientX - sx, dy = ev.clientY - sy;
      if (mode === 'none') { if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.3) { mode = 'h'; setMoving(true); } else if (Math.abs(dy) > 10) mode = 'v'; }
      if (mode === 'h') { cur = Math.max(-W - 30, Math.min(0, x0 + dx)); setX(cur); }
    };
    const up = () => {
      window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
      if (mode === 'h') { setMoving(false); setX(cur < -W / 2 ? -W : 0); }
    };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  };
  const btn = 'h-full flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold text-white';
  return (
    <div ref={box} data-noswipe className="relative overflow-hidden rounded-xl" onPointerDownCapture={down}>
      <div className="absolute inset-y-0 right-0 flex" style={{ width: W }} aria-hidden={!x}>
        <button data-swipebtn type="button" tabIndex={x ? 0 : -1} onClick={() => { setX(0); onOpen?.(item); }} className={cx(btn, 'flex-1 bg-accent')}><Pencil size={15} />Edit</button>
        {canDelete && <button data-swipebtn type="button" tabIndex={x ? 0 : -1} onClick={() => { setX(0); deleteTask(item); }} className={cx(btn, 'flex-1 bg-bad')}><Trash2 size={15} />Delete</button>}
      </div>
      <div style={{ transform: `translateX(${x}px)`, transition: moving ? 'none' : 'transform .2s ease' }}>{children}</div>
    </div>
  );
}

export function ItemRow(props: { item: Item; from: Payload['from']; onOpen?: (i: Item) => void; dim?: boolean; compact?: boolean; showDate?: boolean; swipe?: boolean }) {
  return props.swipe ? <Swipeable item={props.item} onOpen={props.onOpen}><Row {...props} /></Swipeable> : <Row {...props} />;
}

function Row({ item, from, onOpen, dim, compact, showDate }: { item: Item; from: Payload['from']; onOpen?: (i: Item) => void; dim?: boolean; compact?: boolean; showDate?: boolean }) {
  const s = useApp(); const today = dateKey(clock()); const tf = s.settings.timeFormat;
  const est = item.kind === 'task' ? (s.tasks.find((t) => t.id === item.id)?.estMin) : undefined;
  const dur = item.start && item.end ? toMin(item.end) - toMin(item.start) : est ?? 30;
  const src = dragSource(() => ({ item, dur, from }), { onTap: () => onOpen?.(item) });
  const late = item.overdue || (item.due && item.due < today && !item.done);
  return (
    <div {...src} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onOpen?.(item)}
      className={cx('group flex items-center touch-pan-y select-none cursor-grab active:cursor-grabbing transition-opacity bg-surface', compact ? 'gap-1.5 rounded-xl border border-line pl-1 pr-1.5 py-1 min-h-9' : 'gap-2.5 rounded-2xl border-2 border-line pl-1.5 pr-2.5 py-1.5 min-h-12', dim && 'opacity-35', item.done && 'opacity-60')}
      style={{ ...src.style, borderLeft: `${compact ? 4 : 6}px solid ${item.color}` }}>
      <span data-nodrag onPointerDown={(e) => e.stopPropagation()} className="shrink-0">
        <CheckCircle done={item.done} onClick={() => toggleDone(item)} label={`${item.done ? 'Undo' : 'Complete'} ${item.title}`} color={item.color} size={compact ? 18 : 24} hit={compact ? 34 : 40} />
      </span>
      <div className="flex-1 min-w-0">
        {/* Full names: wrap instead of cutting off */}
        <div className={cx('font-semibold leading-snug break-words [overflow-wrap:anywhere]', compact ? 'text-[12.5px]' : 'text-[15px]', item.done && 'line-through')}>{item.title}</div>
        {compact && (item.start || (item.due && item.kind === 'task')) && <div className="text-[10.5px] text-muted leading-tight">{item.start ? fmtTime(item.start, tf) : ''}{item.due && item.kind === 'task' && !item.start ? `due ${relDay(item.due, today).toLowerCase()}` : ''}</div>}
        {!compact && (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted mt-0.5">
            {showDate && item.date && <span>{relDay(item.date, today)}</span>}
            {item.start && <span className="inline-flex items-center gap-0.5 whitespace-nowrap"><Clock size={11} />{fmtTime(item.start, tf)}{item.end && `–${fmtTime(item.end, tf)}`}</span>}
            {item.due && (item.kind === 'task') && <span className={cx('inline-flex items-center gap-0.5 whitespace-nowrap', late ? 'text-bad font-semibold' : '')}><CalendarClock size={11} />due {relDay(item.due, today).toLowerCase()}{item.dueTime && ` ${fmtTime(item.dueTime, tf)}`}</span>}
            {est && !item.start && <span>~{est}m</span>}
            {item.recurring && <Repeat size={11} aria-label="repeats" />}
            {item.locked && item.kind !== 'bill' && <Lock size={11} aria-label="fixed" />}
          </div>
        )}
      </div>
      {item.priority === 'high' && item.kind === 'task' && <Flag size={14} className="text-bad shrink-0" aria-label="high priority" />}
    </div>
  );
}

// ── quick add: "dentist call fri 3pm !! #errands ~20m" ─────────
export function parseQuick(text: string, today: DateKey, defaultSection: string) {
  let rest = ` ${text} `;
  let priority: Priority = 'medium';
  if (/\s(!!!|p1)\s/i.test(rest) || /\s!!\s/.test(rest)) priority = 'high'; else if (/\s(p3|!low)\s/i.test(rest)) priority = 'low';
  rest = rest.replace(/\s(!!!|!!|!low|p[123])(?=\s)/gi, ' ');
  let est: number | undefined;
  const m = rest.match(/\s~(\d+)\s?(m|min|h|hr)?\b/i);
  if (m) { est = Number(m[1]) * (/h/i.test(m[2] ?? '') ? 60 : 1); rest = rest.replace(m[0], ' '); }
  let sectionId = defaultSection;
  const tag = rest.match(/\s#([\w-]+)/);
  if (tag) {
    const hit = sections(getState()).find((x) => x.name.toLowerCase().replace(/\s+/g, '').startsWith(tag[1].toLowerCase()) || x.id === tag[1].toLowerCase());
    if (hit && !['bills', 'shopping', 'wishlist'].includes(hit.id)) sectionId = hit.id;
    rest = rest.replace(tag[0], ' ');
  }
  const d = takeDate(rest.trim(), today);
  const t = takeTime(d.rest);
  const title = t.rest.replace(/\s+(by|on|at|due)$/i, '').trim();
  return { title: title ? title[0].toUpperCase() + title.slice(1) : '', due: d.date ?? (t.time ? today : undefined), dueTime: t.time, priority, estMin: est, sectionId };
}

const TYPES = [
  { id: 'todo', label: '✅ To-do' }, { id: 'appointment', label: '🩺 Appointment' }, { id: 'event', label: '🥂 Plans with people' }, { id: 'errand', label: '🏃 Quick errand' },
  { id: 'homework', label: '📚 Homework' }, { id: 'bill', label: '🧾 Bill' }, { id: 'shopping', label: '🛒 Shopping' },
  { id: 'killtime', label: '⏳ Whenever I’m free' }, { id: 'goal', label: '🎯 Goal' },
];

export function QuickAdd({ sectionId, onSection, accent }: { sectionId: string; onSection: (id: string) => void; accent: string }) {
  const s = useApp(); const [text, setText] = useState('');
  const today = dateKey(clock());
  const add = () => {
    const q = parseQuick(text, today, sectionId);
    if (!q.title) return;
    const id = uid('tk');
    const t: Task = { id, title: q.title, kind: 'todo', priority: q.priority, due: q.due, dueTime: q.dueTime, estMin: q.estMin, subtasks: [], createdAt: clock(), sectionId: q.sectionId === 'inbox' ? undefined : q.sectionId };
    act(A.upsert, 'tasks', t);
    setText('');
    undoToast(`Added “${q.title}”${q.due ? ` · due ${relDay(q.due, today).toLowerCase()}` : ''}`, () => act(A.remove, 'tasks', id));
  };
  // Typed something? Carry it over as the title.
  const openType = (id: string) => {
    const q = parseQuick(text, today, sectionId); const title = encodeURIComponent(q.title); const d = q.due ?? today;
    const go = (cat: string, tracker: string, param?: string) => act(A.go, { view: 'tracker', cat: cat as never, tracker, param });
    setText('');
    if (id === 'todo') go('planning', 'todos', `new:${q.due ?? ''}|${title}`);
    if (id === 'appointment') go('planning', 'events', `new:${d}|${title}|appointment|${q.dueTime ?? ''}`);
    if (id === 'event') go('planning', 'events', `new:${d}|${title}|social|${q.dueTime ?? ''}`);
    if (id === 'errand') go('planning', 'events', `new:${d}|${title}|errand|${q.dueTime ?? ''}`);
    if (id === 'homework') go('laptop', 'homework', `new:${q.due ?? ''}|${title}`);
    if (id === 'bill') go('wallet', 'bills', `new:${title}`);
    if (id === 'killtime') go('planning', 'killtime', `add:${title}`);
    if (id === 'shopping') { if (q.title) { const r = C.addShoppingItem(q.title.split(/,|\band\b/).map((x) => x.trim()).filter(Boolean)); if (r.ok) undoToast(r.summary, r.undo ?? (() => {})); setText(''); } else go('shopping', 'shopping'); }
    if (id === 'goal') go('planning', 'goals');
  };
  const opts = sections(s).filter((x) => !x.hidden && !['bills', 'shopping', 'wishlist', 'appointments', 'outings'].includes(x.builtin ?? ''));
  return (
    <form onSubmit={(e) => { e.preventDefault(); add(); }} className="rounded-3xl border-2 bg-surface p-2" style={{ borderColor: accent }} data-noswipe>
      <div className="flex gap-2">
        <label className="sr-only" htmlFor="sd-quick">Add a task</label>
        <input id="sd-quick" data-tour="quick-input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a task… e.g. “call vet fri 3pm !! ~15m”" className="flex-1 rounded-2xl border-0 bg-transparent px-2 min-h-11 text-base outline-none" autoComplete="off" enterKeyHint="done" />
        <button type="submit" data-tour="quick-add" disabled={!text.trim()} className="rounded-2xl px-4 min-h-11 font-bold text-white disabled:opacity-40" style={{ background: accent }}>Add</button>
      </div>
      <div className="mt-1.5 px-1">
        <div className="text-[11px] font-bold text-muted mb-1">Or add it with all the details:</div>
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {TYPES.map((x) => <button key={x.id} type="button" onClick={() => openType(x.id)} className="shrink-0 rounded-full px-2.5 min-h-9 text-xs font-bold border-2 bg-bg whitespace-nowrap" style={{ borderColor: accent + '66' }}>{x.label}</button>)}
        </div>
      </div>
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar mt-1.5 px-1">
        {opts.map((x) => (
          <button key={x.id} type="button" onClick={() => onSection(x.id)} aria-pressed={sectionId === x.id}
            className={cx('shrink-0 rounded-full px-2.5 min-h-8 text-xs font-bold border-2 whitespace-nowrap', sectionId === x.id ? 'text-white' : 'bg-bg')} style={sectionId === x.id ? { background: x.color, borderColor: x.color } : { borderColor: x.color + '66' }}>
            {x.icon} {x.name}
          </button>
        ))}
      </div>
      <p className="text-[11px] text-muted px-2 mt-1">Dates & times are understood. <b>!!</b> = high priority, <b>~20m</b> = estimate, <b>#errands</b> = section. Use your keyboard’s mic to talk.</p>
    </form>
  );
}

// ── editor ───────────────────────────────────────────────────
export function ItemEditor({ item, onClose }: { item: Item | null; onClose: () => void }) {
  const s = useApp();
  const task = item?.kind === 'task' ? s.tasks.find((t) => t.id === item.id) : undefined;
  const ev = item?.kind === 'event' ? s.events.find((e) => e.id === item.id) : undefined;
  const [d, setD] = useState<Task | undefined>(task);
  useEffect(() => setD(task ? structuredClone(task) : undefined), [item?.id]); // eslint-disable-line
  if (!item) return null;

  if (item.kind !== 'task' || !d) {
    const go = () => { onClose(); if (item.kind === 'bill') act(A.go, { view: 'tracker', cat: 'wallet', tracker: 'bills', param: item.id }); else if (item.kind === 'routine') act(A.go, { view: 'tracker', cat: 'routines', tracker: 'run', param: item.key }); else if (item.kind === 'habit') { const h = getState().habits.find((x) => x.id === item.id); act(A.go, h?.area === 'hygiene' ? { view: 'tracker', cat: 'mirror', tracker: 'hygiene' } : h?.area === 'skin' ? { view: 'tracker', cat: 'mirror', tracker: 'skinphotos' } : { view: 'tracker', cat: 'routines', tracker: 'habits' }); } else act(A.go, { view: 'tracker', cat: 'planning', tracker: 'events', param: item.id }); };
    return (
      <Sheet open onClose={onClose} title={item.title}>
        {item.kind === 'external' && <p className="text-sm">From your <b>{item.note || 'outside'}</b> calendar. It’s here so you can plan around it; change it in that calendar.</p>}
        {item.kind === 'prep' && <p className="text-sm">Worked out from the event’s start time, travel and getting-ready time ({item.note}). Change those in the event and this moves with it. Travel times are what you entered, not live traffic.</p>}
        {ev && (
          <div className="space-y-3">
            <Field label="Section"><SectionSelect value={eventSection(s, ev).id} onChange={(v) => act((st) => { const e = st.events.find((x) => x.id === ev.id); if (e) e.sectionId = v; })} events /></Field>
            <Field label="Colour"><ColorPicker value={ev.color ?? eventSection(s, ev).color} onChange={(c) => act((st) => { const e = st.events.find((x) => x.id === ev.id); if (e) e.color = c; })} /></Field>
            {item.recurring && <p className="text-sm text-muted">This repeats, so its time is changed from the Calendar.</p>}
          </div>
        )}
        {item.kind !== 'external' && <Button block className="mt-4" onClick={go}>Open in {item.kind === 'bill' ? 'Bills' : item.kind === 'routine' ? 'the routine (start it)' : item.kind === 'habit' ? 'Habits' : 'Calendar'}</Button>}
      </Sheet>
    );
  }

  const set = (p: Partial<Task>) => setD({ ...d, ...p });
  const plan = d.plan;
  const save = () => {
    const before = structuredClone(task!);
    const next = { ...d, title: d.title.trim() || before.title };
    if (next.plan && !next.plan.date) delete next.plan;
    act(A.upsert, 'tasks', next);
    onClose();
    undoToast('Saved', () => act(A.upsert, 'tasks', before));
  };
  const del = () => askConfirm(`Delete “${d.title}”?`, () => { onClose(); deleteTask(item!); });
  const sec = taskSection(s, d);

  return (
    <Sheet open onClose={onClose} title="Edit task">
      <div className="space-y-3">
        <Field label="Title"><input value={d.title} onChange={(e) => set({ title: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Section"><SectionSelect value={sec.id} onChange={(v) => set({ sectionId: v === 'inbox' ? undefined : v })} /></Field>
          <Field label="Priority"><Segmented size="sm" value={d.priority} onChange={(v) => set({ priority: v })} options={[{ value: 'low', label: 'Low' }, { value: 'medium', label: 'Med' }, { value: 'high', label: 'High' }]} /></Field>
        </div>
        <BreakDown task={d} onChange={(subtasks) => set({ subtasks })} />
        <div className="rounded-2xl border-2 border-line p-3">
          <div className="text-sm font-bold mb-2">⚑ Deadline <span className="font-normal text-muted">(when it’s due)</span></div>
          <div className="grid grid-cols-2 gap-2">
            <input type="date" aria-label="Due date" value={d.due ?? ''} onChange={(e) => set({ due: e.target.value || undefined })} />
            <input type="time" aria-label="Due time" value={d.dueTime ?? ''} onChange={(e) => set({ dueTime: e.target.value || undefined })} />
          </div>
        </div>
        <div className="rounded-2xl border-2 border-line p-3">
          <div className="text-sm font-bold mb-2">🗓️ Plan <span className="font-normal text-muted">(when you’ll do it)</span></div>
          <div className="grid grid-cols-3 gap-2">
            <input type="date" aria-label="Planned day" value={plan?.date ?? ''} onChange={(e) => set({ plan: e.target.value ? { ...(plan ?? {}), date: e.target.value } : undefined })} />
            <input type="time" aria-label="Start time" step={900} value={plan?.start ?? ''} disabled={!plan?.date} onChange={(e) => set({ plan: { ...plan!, start: e.target.value || undefined } })} />
            <select aria-label="Duration" value={plan?.dur ?? d.estMin ?? 30} disabled={!plan?.date} onChange={(e) => set({ plan: { ...plan!, dur: Number(e.target.value) } })}>
              {[15, 30, 45, 60, 90, 120, 180, 240].map((m) => <option key={m} value={m}>{m < 60 ? `${m}m` : `${m / 60}h`}</option>)}
            </select>
          </div>
          {plan?.start && plan.dur && <p className="text-xs text-muted mt-1">{fmtTime(plan.start, s.settings.timeFormat)} – {fmtTime(fromMin(Math.min(toMin(plan.start) + plan.dur, 1439)), s.settings.timeFormat)}</p>}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Estimate"><select value={d.estMin ?? ''} onChange={(e) => set({ estMin: e.target.value ? Number(e.target.value) : undefined })}><option value="">—</option>{[5, 10, 15, 20, 30, 45, 60, 90, 120].map((m) => <option key={m} value={m}>{m} min</option>)}</select></Field>
          <Field label="Repeats"><RecurrenceEditor value={d.repeat ?? { kind: 'none' }} start={d.due ?? dateKey(clock())} onChange={(r) => set({ repeat: r })} /></Field>
        </div>
        <Field label="Colour" hint={d.color ? 'Custom colour' : `Uses the ${sec.name} colour`}>
          <div className="flex items-center gap-2 flex-wrap"><ColorPicker value={d.color ?? sec.color} onChange={(c) => set({ color: c })} />{d.color && <Button size="sm" variant="ghost" onClick={() => set({ color: undefined })}>Use section colour</Button>}</div>
        </Field>
        <Field label="Notes"><textarea rows={3} value={d.notes ?? ''} onChange={(e) => set({ notes: e.target.value || undefined })} /></Field>
        <div className="rounded-2xl border-2 border-line p-3">
          <Toggle checked={!!d.kt?.on && !d.kt.removed} onChange={(v) => set({ kt: { ...(d.kt ?? { minutes: d.estMin ?? 10 }), on: v, removed: v ? false : d.kt?.removed } })} label="⏳ Whenever I’m free (Kill Time)" hint="Suggested in spare moments. Keeps its deadline (if any) and adds no new one." />
          {d.kt?.on && !d.kt.removed && <div className="mt-2"><KtFields kt={d.kt} set={(kt) => set({ kt })} /></div>}
        </div>
        <div className="flex gap-2 pt-1">
          <Button variant="ghost" onClick={del} aria-label="Delete task"><Trash2 size={18} /></Button>
          <Button variant="primary" block onClick={save}>Save</Button>
        </div>
      </div>
    </Sheet>
  );
}

export function SectionSelect({ value, onChange, events }: { value: string; onChange: (id: string) => void; events?: boolean }) {
  const s = useApp();
  const opts = sections(s).filter((x) => !['bills', 'shopping', 'wishlist'].includes(x.builtin ?? '') && (events || !['appointments', 'outings'].includes(x.builtin ?? '') || x.id === value));
  return <select value={value} onChange={(e) => onChange(e.target.value)} aria-label="Section">{opts.map((x) => <option key={x.id} value={x.id}>{x.icon} {x.name}</option>)}</select>;
}

// ── Break it down ───────────────────────────────────────────
// Big tasks get a few small first steps. Suggestions come from simple keyword
// templates (no AI); every step is editable, and the first open step shows up
// in Now/Next.
const TEMPLATES: [RegExp, string[]][] = [
  [/report|essay|paper|assignment|write|thesis|article|post/i, ['Open the doc and write the title', 'Bullet-point outline', 'Find 2–3 sources', 'Draft the first section', 'Finish the draft', 'Read it through once and fix']],
  [/clean|tidy|room|kitchen|bathroom|declutter/i, ['Put on music, set a 10-minute timer', 'Clear the surfaces', 'Dishes / laundry into place', 'Wipe down', 'Floor', 'Take the rubbish out']],
  [/study|revise|exam|test|quiz|homework/i, ['Gather notes and materials', '25 minutes on the hardest topic', 'Short break', 'Practice questions', 'Write down what’s still unclear']],
  [/email|message|reply|call|text/i, ['Open it and reread', 'Write a rough reply', 'Send it']],
  [/apply|application|job|cv|resume|cover letter/i, ['Find the posting and save it', 'Update CV for this role', 'Draft the cover letter', 'Fill in the form', 'Submit and note the date']],
  [/move|pack|trip|travel/i, ['Make a list of what’s needed', 'Get bags / boxes', 'Pack one category', 'Pack the rest', 'Final check']],
];
const GENERIC = ['Get everything you need in one place', 'Do just the first 10 minutes', 'Do the main part', 'Check it and finish up'];

function BreakDown({ task, onChange }: { task: Task; onChange: (s: Task['subtasks']) => void }) {
  const [open, setOpen] = useState(false); const [t, setT] = useState('');
  const subs = task.subtasks ?? [];
  const ideas = (TEMPLATES.find(([re]) => re.test(task.title))?.[1] ?? GENERIC).filter((x) => !subs.some((y) => y.title === x));
  const add = (title: string) => onChange([...subs, { id: uid('st'), title, done: false }]);
  return (
    <div className="rounded-2xl border-2 border-line p-3">
      <div className="flex items-center justify-between"><div className="text-sm font-bold">🪜 Steps {subs.length ? <span className="font-normal text-muted">({subs.filter((x) => x.done).length}/{subs.length})</span> : null}</div>
        {!open && <button type="button" onClick={() => setOpen(true)} className="text-sm font-bold text-accent min-h-9">{subs.length ? 'Edit steps' : 'Break it down'}</button>}</div>
      {subs.length > 0 && <ul className="mt-1 space-y-1">{subs.map((x) => (
        <li key={x.id} className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={x.done} onChange={() => onChange(subs.map((y) => (y.id === x.id ? { ...y, done: !y.done } : y)))} aria-label={x.title} className="h-5 w-5" />
          <span className={cx('flex-1', x.done && 'line-through text-muted')}>{x.title}</span>
          {open && <button type="button" aria-label={`Remove ${x.title}`} onClick={() => onChange(subs.filter((y) => y.id !== x.id))} className="text-muted px-2">✕</button>}
        </li>))}</ul>}
      {open && (
        <div className="mt-2">
          {ideas.length > 0 && <div className="flex flex-wrap gap-1.5 mb-2">{ideas.map((x) => <button key={x} type="button" onClick={() => add(x)} className="rounded-full border-2 border-dashed border-line px-2.5 min-h-9 text-xs font-semibold">+ {x}</button>)}</div>}
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (t.trim()) { add(t.trim()); setT(''); } }}>
            <input value={t} onChange={(e) => setT(e.target.value)} placeholder="Your own small step" aria-label="New step" className="flex-1" />
            <Button type="submit" size="sm">Add</Button>
          </form>
          <button type="button" onClick={() => setOpen(false)} className="text-xs font-bold text-muted mt-1 min-h-8">Done</button>
        </div>
      )}
    </div>
  );
}
