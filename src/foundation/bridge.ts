// ─────────────────────────────────────────────────────────────
// Planner ⇄ Supabase bridge (Phase 1).
// The planner keeps working from the app store; this module mirrors
// its tasks, sections and task completions into the synced local
// store (IndexedDB + outbox), which uploads when signed in and pulls
// changes from other devices. Changes from the server are written
// back into the app store. Each record exists once: same UUID in the
// app, on the device mirror and in Postgres.
//   • Edits: last write wins (the server's updated_at).
//   • Completions go through complete_occurrence / void_completion,
//     so coins and history stay server-authoritative.
//   • Also routines (+ steps + schedule) and habits (+ schedule).
//   • Demo tasks from first launch (sample: true) never upload.
// ─────────────────────────────────────────────────────────────
import { act, getState, subscribeApp } from '../store/store';
import type { AppState, Habit, PlannerSection, Routine, Schedule, Task } from '../core/types';
import { dateKey, toMin, fromMin } from '../core/time';
import { isUuid } from '../core/ids';
import type { LocalStore, Row } from './sync/store';
import { completeOccurrence, undoCompletion } from './services';

const iso = (ms: number) => new Date(ms).toISOString();
const hhmmOf = (t?: unknown) => (typeof t === 'string' && t ? t.slice(0, 5) : undefined);
/** Dates may arrive as '2026-12-15' or a full timestamp, depending on the client. */
const dayOf = (d: unknown) => String(d).slice(0, 10);
const isRecurring = (t: Pick<Task, 'repeat'>) => !!t.repeat && t.repeat.kind !== 'none';

// ── row mapping ───────────────────────────────────────────────
export function taskToRow(t: Task): Row {
  const { id, title, notes, kind, priority, due, dueTime, repeat, estMin, subtasks, alarm, createdAt, sectionId, color, plan, courseId, assignmentType, kt, eventId, chore } = t;
  return {
    id, title, notes: notes ?? null, kind, priority, due_date: due ?? null, due_time: dueTime ?? null,
    est_minutes: estMin ?? null, subtasks: subtasks ?? [], repeat: repeat && repeat.kind !== 'none' ? repeat : null, alarm: alarm ?? null,
    section_id: sectionId ?? null, color: color ?? null,
    plan_date: plan?.date ?? null, plan_start: plan?.date ? plan.start ?? null : null, plan_minutes: plan?.date ? plan.dur ?? null : null,
    module_id: kind === 'homework' ? 'school_work' : 'tasks',
    extra: { ...(courseId ? { courseId } : {}), ...(assignmentType ? { assignmentType } : {}), ...(kt ? { kt } : {}), ...(eventId ? { eventId } : {}), ...(chore ? { chore } : {}) },
    created_at: iso(createdAt),
  } as Row;
}

export function rowToTask(r: Row): Task {
  const extra = (r.extra ?? {}) as { courseId?: string; assignmentType?: string; kt?: Task['kt']; eventId?: string; chore?: Task['chore'] };
  const t: Task = {
    id: String(r.id), title: String(r.title), kind: r.kind === 'homework' ? 'homework' : 'todo', priority: (r.priority as Task['priority']) ?? 'medium',
    subtasks: (r.subtasks as Task['subtasks']) ?? [], createdAt: r.created_at ? Date.parse(String(r.created_at)) : Date.now(),
  };
  if (extra.chore) t.chore = extra.chore;
  if (r.notes) t.notes = String(r.notes);
  if (r.due_date) t.due = dayOf(r.due_date);
  if (r.due_time) t.dueTime = hhmmOf(r.due_time);
  if (r.repeat) t.repeat = r.repeat as Task['repeat'];
  if (r.est_minutes != null) t.estMin = Number(r.est_minutes);
  if (r.alarm) t.alarm = r.alarm as Task['alarm'];
  if (r.section_id) t.sectionId = String(r.section_id);
  if (r.color) t.color = String(r.color);
  if (r.plan_date) t.plan = { date: dayOf(r.plan_date), ...(r.plan_start ? { start: hhmmOf(r.plan_start) } : {}), ...(r.plan_minutes != null ? { dur: Number(r.plan_minutes) } : {}) };
  if (extra.courseId) t.courseId = extra.courseId;
  if (extra.assignmentType) t.assignmentType = extra.assignmentType;
  if (extra.kt) t.kt = extra.kt;
  if (extra.eventId) t.eventId = extra.eventId;
  return t;
}

export function sectionToRow(sec: PlannerSection, position: number): Row {
  return { id: `sec:${sec.id}`, key: sec.id, name: sec.name.slice(0, 60) || 'Section', color: /^#[0-9a-f]{6}$/i.test(sec.color) ? sec.color : '#9d8bd1', icon: sec.icon, builtin: sec.builtin ?? null, hidden: !!sec.hidden, position } as Row;
}
export function rowToSection(r: Row): PlannerSection {
  const s: PlannerSection = { id: String(r.key), name: String(r.name), color: String(r.color), icon: String(r.icon ?? '📌') };
  if (r.builtin) s.builtin = r.builtin as PlannerSection['builtin'];
  if (r.hidden) s.hidden = true;
  return s;
}

// ── schedules, routines, habits ───────────────────────────────
// A routine/habit's schedule row reuses the routine/habit id (separate table).
export function scheduleToRow(id: string, sc: Schedule): Row {
  const r = sc.rec;
  return {
    id, repeat: r.kind === 'none' ? 'once' : r.kind, every_n: r.kind === 'daily' ? Math.max(1, r.every || 1) : 1,
    weekdays: r.kind === 'weekly' ? r.days : [], month_day: r.kind === 'monthly' ? r.day : null, dates: [],
    times: sc.time ? [sc.time] : [], start_date: sc.start, until_date: sc.until ?? null,
    window_start_min: null, window_end_min: sc.endTime ? toMin(sc.endTime) : null,
  } as Row;
}
export function rowToSchedule(r: Row): Schedule {
  const kind = String(r.repeat);
  const rec: Schedule['rec'] = kind === 'daily' ? { kind: 'daily', every: Number(r.every_n ?? 1) }
    : kind === 'weekly' ? { kind: 'weekly', days: ((r.weekdays as number[]) ?? []).map(Number) }
    : kind === 'monthly' ? { kind: 'monthly', day: Number(r.month_day ?? 1) }
    : kind === 'yearly' ? { kind: 'yearly' } : { kind: 'none' };
  const sc: Schedule = { start: dayOf(r.start_date), rec };
  const t = (r.times as string[] | undefined)?.[0]; if (t) sc.time = hhmmOf(t);
  if (r.window_end_min != null) sc.endTime = fromMin(Number(r.window_end_min));
  if (r.until_date) sc.until = dayOf(r.until_date);
  return sc;
}
export function routineToRows(rt: Routine) {
  return {
    schedule: scheduleToRow(rt.id, rt.schedule),
    routine: { id: rt.id, name: rt.name.slice(0, 120) || 'Routine', icon: rt.icon, color: rt.color, category: rt.category, schedule_id: rt.id, active: rt.active, alarm: rt.alarm ?? null, module_id: 'routines' } as Row,
    steps: rt.steps.map((x, i) => ({ id: x.id, routine_id: rt.id, position: i, title: x.title || 'Step', minutes: x.minutes ?? null, type: x.medId ? 'medication' : x.productId ? 'product' : 'check', essential: true, extra: { ...(x.medId ? { medId: x.medId } : {}), ...(x.productId ? { productId: x.productId } : {}), ...(x.optional ? { optional: true } : {}), ...(x.notes ? { notes: x.notes } : {}), ...(x.choreId ? { choreId: x.choreId } : {}) } }) as Row),
  };
}
export function rowsToRoutine(r: Row, sched: Row, steps: Row[]): Routine {
  const rt: Routine = {
    id: String(r.id), name: String(r.name), icon: String(r.icon ?? '✨'), color: String(r.color ?? '#9d8bd1'), category: (r.category as Routine['category']) ?? 'general',
    schedule: rowToSchedule(sched), active: r.active !== false,
    steps: [...steps].sort((a, b) => Number(a.position) - Number(b.position)).map((x) => {
      const e = (x.extra ?? {}) as { medId?: string; productId?: string; optional?: boolean; notes?: string; choreId?: string };
      return { id: String(x.id), title: String(x.title), ...(x.minutes != null ? { minutes: Number(x.minutes) } : {}), ...(e.medId ? { medId: e.medId } : {}), ...(e.productId ? { productId: e.productId } : {}), ...(e.optional ? { optional: true } : {}), ...(e.notes ? { notes: e.notes } : {}), ...(e.choreId ? { choreId: e.choreId } : {}) };
    }),
  };
  if (r.alarm) rt.alarm = r.alarm as Routine['alarm'];
  return rt;
}
export function habitToRows(h: Habit) {
  return { schedule: scheduleToRow(h.id, h.schedule), habit: { id: h.id, name: h.name.slice(0, 120) || 'Habit', icon: h.icon, color: h.color, schedule_id: h.id, alarm: h.alarm ?? null, archived_at: h.archived ? new Date(0).toISOString() : null, category: h.area ?? null, module_id: 'habits' } as Row };
}
export function rowsToHabit(r: Row, sched: Row): Habit {
  const h: Habit = { id: String(r.id), name: String(r.name), icon: String(r.icon ?? '🌱'), color: String(r.color ?? '#8ab17d'), schedule: rowToSchedule(sched) };
  if (r.alarm) h.alarm = r.alarm as Habit['alarm'];
  if (r.archived_at) h.archived = true;
  if (r.category === 'hygiene' || r.category === 'skin') h.area = r.category;
  return h;
}
/** Canonical forms for comparing an app object with what came back from the server. */
const canonRoutine = (rt: Routine) => JSON.stringify(rowsToRoutine(routineToRows(rt).routine, routineToRows(rt).schedule, routineToRows(rt).steps));
const canonHabit = (h: Habit) => JSON.stringify(rowsToHabit(habitToRows(h).habit, habitToRows(h).schedule));

/** Comparable form, so a row and the task it came from compare equal. */
const canon = (t: Task) => JSON.stringify(taskToRow(t));
const canonSec = (s: PlannerSection, i: number) => JSON.stringify(sectionToRow(s, i));

// App completion key ⇄ server completion
const appKeyFor = (c: Row, tasks: Map<string, Task>, known: Set<string>): string | null => {
  if (c.source_type === 'routine' || c.source_type === 'habit') return known.has(String(c.source_id)) ? `${c.source_type}:${c.source_id}@${dayOf(c.occurs_on)}` : null;
  const t = tasks.get(String(c.source_id));
  if (!t) return null;
  return isRecurring(t) ? `task:${t.id}@${dayOf(c.occurs_on)}` : `task:${t.id}@once`;
};
const KEY_RE = /^(task|routine|habit):([0-9a-f-]{36})@(once|\d{4}-\d{2}-\d{2})$/i;
const parseKey = (k: string) => { const m = k.match(KEY_RE); return m ? { type: m[1] as 'task' | 'routine' | 'habit', id: m[2], when: m[3] } : null; };

// ── the bridge ────────────────────────────────────────────────
export function startBridge(local: LocalStore, signedIn: () => boolean) {
  const sentTasks = new Map<string, string>();    // id → canon last agreed with the mirror
  const sentSecs = new Map<string, string>();
  const sentRoutines = new Map<string, string>();
  const sentHabits = new Map<string, string>();
  let lastAppDone = new Set<string>();
  let lastServerDone = new Set<string>();
  let applying = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  // Seed "already agreed" from what the mirror holds, so a reload doesn't re-upload everything.
  for (const r of local.all('tasks')) if (!r.deleted_at) sentTasks.set(String(r.id), canon(rowToTask(r)));
  for (const r of local.all('planner_sections')) if (!r.deleted_at) sentSecs.set(String(r.key), JSON.stringify(sectionToRow(rowToSection(r), Number(r.position ?? 0))));
  const stepsOf = (id: string) => local.all('routine_steps').filter((x) => x.routine_id === id);
  for (const r of local.all('routines')) { const sc = local.get('schedules', String(r.id)); if (sc) sentRoutines.set(String(r.id), JSON.stringify(rowsToRoutine(r, sc, stepsOf(String(r.id))))); }
  for (const r of local.all('habits')) { const sc = local.get('schedules', String(r.id)); if (sc) sentHabits.set(String(r.id), JSON.stringify(rowsToHabit(r, sc))); }

  const liveTaskCompletions = () => {
    const st = getState();
    const tasks = new Map(st.tasks.map((t) => [t.id, t]));
    const known = new Set([...st.routines.map((r) => r.id), ...st.habits.map((h) => h.id)]);
    const out = new Map<string, Row>();
    for (const c of local.all('completions')) {
      if (!['task', 'routine', 'habit'].includes(String(c.source_type)) || c.voided_at || !['full', 'essential'].includes(String(c.status))) continue;
      const k = appKeyFor(c, tasks, known); if (k) out.set(k, c);
    }
    return out;
  };
  const syncedIds = () => { const st = getState(); return new Set([...st.tasks.filter((t) => !t.sample && isUuid(t.id)).map((t) => t.id), ...st.routines.filter((r) => isUuid(r.id)).map((r) => r.id), ...st.habits.filter((h) => isUuid(h.id)).map((h) => h.id)]); };
  const isSyncedKey = (k: string, ids: Set<string>) => { const p = parseKey(k); return !!p && ids.has(p.id); };

  /** App → mirror. */
  function pushApp() {
    if (applying) return;
    const s = getState();
    const uploadable = s.tasks.filter((t) => !t.sample && isUuid(t.id));
    const ids = new Set(uploadable.map((t) => t.id));
    for (const t of uploadable) {
      const c = canon(t);
      if (sentTasks.get(t.id) !== c) { local.upsert('tasks', taskToRow(t)); sentTasks.set(t.id, c); }
    }
    for (const id of [...sentTasks.keys()]) if (!ids.has(id) && !s.tasks.some((t) => t.id === id)) { local.remove('tasks', id); sentTasks.delete(id); }

    const secs = s.plannerSections ?? [];
    secs.forEach((sec, i) => { const c = canonSec(sec, i); if (sentSecs.get(sec.id) !== c) { local.upsert('planner_sections', sectionToRow(sec, i)); sentSecs.set(sec.id, c); } });
    for (const key of [...sentSecs.keys()]) if (!secs.some((x) => x.id === key)) { local.remove('planner_sections', `sec:${key}`); sentSecs.delete(key); }

    // Routines (schedule → routine → steps, in that order for the foreign keys).
    const rtIds = new Set<string>();
    for (const rt of s.routines) {
      if (!isUuid(rt.id) || rt.steps.some((x) => !isUuid(x.id))) continue;
      rtIds.add(rt.id);
      const c = canonRoutine(rt); if (sentRoutines.get(rt.id) === c) continue;
      const rows = routineToRows(rt);
      local.upsert('schedules', rows.schedule); local.upsert('routines', rows.routine);
      const keep = new Set(rows.steps.map((x) => String(x.id)));
      for (const x of rows.steps) local.upsert('routine_steps', x);
      for (const old of stepsOf(rt.id)) if (!keep.has(String(old.id))) local.remove('routine_steps', String(old.id));
      sentRoutines.set(rt.id, c);
    }
    for (const id of [...sentRoutines.keys()]) if (!rtIds.has(id) && !s.routines.some((r) => r.id === id)) {
      for (const x of stepsOf(id)) local.remove('routine_steps', String(x.id));
      local.remove('routines', id); local.remove('schedules', id); sentRoutines.delete(id);
    }
    // Habits
    const hbIds = new Set<string>();
    for (const h of s.habits) {
      if (!isUuid(h.id)) continue;
      hbIds.add(h.id);
      const c = canonHabit(h); if (sentHabits.get(h.id) === c) continue;
      const rows = habitToRows(h);
      local.upsert('schedules', rows.schedule); local.upsert('habits', rows.habit);
      sentHabits.set(h.id, c);
    }
    for (const id of [...sentHabits.keys()]) if (!hbIds.has(id) && !s.habits.some((h) => h.id === id)) { local.remove('habits', id); local.remove('schedules', id); sentHabits.delete(id); }

    // Completions: only react to what changed in the app since last time.
    const synced = syncedIds();
    const done = new Set(Object.keys(s.completions).filter((k) => isSyncedKey(k, synced)));
    const live = liveTaskCompletions();
    for (const k of done) if (!lastAppDone.has(k) && !live.has(k)) {
      const p = parseKey(k)!;
      const date = p.when === 'once' ? dateKey(s.completions[k].at) : p.when;
      completeOccurrence(local, { sourceType: p.type, sourceId: p.id, date, status: 'full', now: s.completions[k].at, meta: { from: 'app' } });
    }
    for (const k of lastAppDone) if (!done.has(k)) { const c = live.get(k); if (c) undoCompletion(local, String(c.id)); }
    lastAppDone = done;
    lastServerDone = new Set(liveTaskCompletions().keys());
  }

  /** Mirror → app (changes pulled from the server or other devices). */
  function pullMirror() {
    const s = getState();
    const byId = new Map(s.tasks.map((t) => [t.id, t]));
    const upserts: Task[] = []; const deletes: string[] = [];
    for (const r of local.all('tasks', true)) {
      if (r._pending) continue;
      const id = String(r.id);
      if (r.deleted_at) { if (byId.has(id) && sentTasks.has(id)) { deletes.push(id); sentTasks.delete(id); } continue; }
      const incoming = rowToTask(r); const c = canon(incoming);
      if (sentTasks.get(id) === c) continue;            // nothing new
      const mine = byId.get(id);
      if (mine && canon(mine) === c) { sentTasks.set(id, c); continue; }
      // Unsent local edits win until they upload; otherwise take the server's version.
      if (mine && sentTasks.has(id) && canon(mine) !== sentTasks.get(id)) continue;
      upserts.push(incoming); sentTasks.set(id, c);
    }
    const secRows = local.all('planner_sections', true).filter((r) => !r._pending);
    const secUps: { sec: PlannerSection; pos: number }[] = []; const secDel: string[] = [];
    for (const r of secRows) {
      const key = String(r.key);
      if (r.deleted_at) { if (sentSecs.has(key)) { secDel.push(key); sentSecs.delete(key); } continue; }
      const sec = rowToSection(r); const c = JSON.stringify(sectionToRow(sec, Number(r.position ?? 0)));
      if (sentSecs.get(key) === c) continue;
      secUps.push({ sec, pos: Number(r.position ?? 0) }); sentSecs.set(key, c);
    }
    const rtUps: Routine[] = []; const rtDel: string[] = [];
    for (const r of local.all('routines', true)) {
      if (r._pending) continue;
      const id = String(r.id);
      if (r.deleted_at) { if (sentRoutines.has(id)) { rtDel.push(id); sentRoutines.delete(id); } continue; }
      const sc = local.get('schedules', id); if (!sc) continue;
      const incoming = rowsToRoutine(r, sc, stepsOf(id)); const c = JSON.stringify(incoming);
      if (sentRoutines.get(id) === c) continue;
      const mine = s.routines.find((x) => x.id === id);
      if (mine && canonRoutine(mine) === c) { sentRoutines.set(id, c); continue; }
      if (mine && sentRoutines.has(id) && canonRoutine(mine) !== sentRoutines.get(id)) continue;
      rtUps.push(incoming); sentRoutines.set(id, c);
    }
    const hbUps: Habit[] = []; const hbDel: string[] = [];
    for (const r of local.all('habits', true)) {
      if (r._pending) continue;
      const id = String(r.id);
      if (r.deleted_at) { if (sentHabits.has(id)) { hbDel.push(id); sentHabits.delete(id); } continue; }
      const sc = local.get('schedules', id); if (!sc) continue;
      const incoming = rowsToHabit(r, sc); const c = JSON.stringify(incoming);
      if (sentHabits.get(id) === c) continue;
      const mine = s.habits.find((x) => x.id === id);
      if (mine && canonHabit(mine) === c) { sentHabits.set(id, c); continue; }
      if (mine && sentHabits.has(id) && canonHabit(mine) !== sentHabits.get(id)) continue;
      hbUps.push(incoming); sentHabits.set(id, c);
    }
    const live = liveTaskCompletions();
    const serverDone = new Set(live.keys());
    const addDone = [...serverDone].filter((k) => !lastServerDone.has(k) && !s.completions[k]);
    const removeDone = [...lastServerDone].filter((k) => !serverDone.has(k) && s.completions[k]);
    lastServerDone = serverDone;

    if (!upserts.length && !deletes.length && !secUps.length && !secDel.length && !addDone.length && !removeDone.length && !rtUps.length && !rtDel.length && !hbUps.length && !hbDel.length) return;
    applying = true;
    try {
      act((st: AppState) => {
        for (const t of upserts) { const i = st.tasks.findIndex((x) => x.id === t.id); if (i >= 0) st.tasks[i] = { ...t, ...(st.tasks[i].postponed ? { postponed: st.tasks[i].postponed } : {}) }; /* keep the device-only postpone counter */ else st.tasks.push(t); }
        if (deletes.length) st.tasks = st.tasks.filter((t) => !deletes.includes(t.id));
        for (const { sec, pos } of secUps) {
          const i = st.plannerSections.findIndex((x) => x.id === sec.id);
          if (i >= 0) st.plannerSections.splice(i, 1);
          st.plannerSections.splice(Math.min(pos, st.plannerSections.length), 0, sec);
        }
        if (secDel.length) st.plannerSections = st.plannerSections.filter((x) => !secDel.includes(x.id) || x.builtin === 'inbox');
        for (const rt of rtUps) { const i = st.routines.findIndex((x) => x.id === rt.id); if (i >= 0) st.routines[i] = rt; else st.routines.push(rt); }
        if (rtDel.length) st.routines = st.routines.filter((x) => !rtDel.includes(x.id));
        for (const h of hbUps) { const i = st.habits.findIndex((x) => x.id === h.id); if (i >= 0) st.habits[i] = h; else st.habits.push(h); }
        if (hbDel.length) st.habits = st.habits.filter((x) => !hbDel.includes(x.id));
        for (const k of addDone) { const c = live.get(k)!; st.completions[k] = { at: Date.parse(String(c.completed_at ?? c.created_at ?? new Date().toISOString())) }; }
        for (const k of removeDone) delete st.completions[k];
      });
    } finally { applying = false; }
    lastAppDone = new Set(Object.keys(getState().completions).filter((k) => isSyncedKey(k, syncedIds())));
  }

  const schedule = () => { if (timer) clearTimeout(timer); timer = setTimeout(pushApp, 400); };
  const unsubApp = subscribeApp(() => { if (!applying) schedule(); });
  const unsubLocal = local.subscribe(() => { if (signedIn()) pullMirror(); });
  lastAppDone = new Set(Object.keys(getState().completions).filter((k) => isSyncedKey(k, syncedIds())));
  lastServerDone = new Set(liveTaskCompletions().keys());
  pushApp();
  return { stop() { unsubApp(); unsubLocal(); if (timer) clearTimeout(timer); }, pushNow: pushApp, pullNow: pullMirror };
}
