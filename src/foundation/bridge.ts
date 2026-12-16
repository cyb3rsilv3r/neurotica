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
//   • Demo tasks from first launch (sample: true) never upload.
// ─────────────────────────────────────────────────────────────
import { act, getState, subscribeApp } from '../store/store';
import type { AppState, PlannerSection, Task } from '../core/types';
import { dateKey } from '../core/time';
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
  const { id, title, notes, kind, priority, due, dueTime, repeat, estMin, subtasks, alarm, createdAt, sectionId, color, plan, courseId, assignmentType } = t;
  return {
    id, title, notes: notes ?? null, kind, priority, due_date: due ?? null, due_time: dueTime ?? null,
    est_minutes: estMin ?? null, subtasks: subtasks ?? [], repeat: repeat && repeat.kind !== 'none' ? repeat : null, alarm: alarm ?? null,
    section_id: sectionId ?? null, color: color ?? null,
    plan_date: plan?.date ?? null, plan_start: plan?.date ? plan.start ?? null : null, plan_minutes: plan?.date ? plan.dur ?? null : null,
    module_id: kind === 'homework' ? 'school_work' : 'tasks',
    extra: { ...(courseId ? { courseId } : {}), ...(assignmentType ? { assignmentType } : {}) },
    created_at: iso(createdAt),
  } as Row;
}

export function rowToTask(r: Row): Task {
  const extra = (r.extra ?? {}) as { courseId?: string; assignmentType?: string };
  const t: Task = {
    id: String(r.id), title: String(r.title), kind: r.kind === 'homework' ? 'homework' : 'todo', priority: (r.priority as Task['priority']) ?? 'medium',
    subtasks: (r.subtasks as Task['subtasks']) ?? [], createdAt: r.created_at ? Date.parse(String(r.created_at)) : Date.now(),
  };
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

/** Comparable form, so a row and the task it came from compare equal. */
const canon = (t: Task) => JSON.stringify(taskToRow(t));
const canonSec = (s: PlannerSection, i: number) => JSON.stringify(sectionToRow(s, i));

// App completion key ⇄ server completion
const appKeyFor = (c: Row, tasks: Map<string, Task>): string | null => {
  const t = tasks.get(String(c.source_id));
  if (!t) return null;
  return isRecurring(t) ? `task:${t.id}@${dayOf(c.occurs_on)}` : `task:${t.id}@once`;
};
const taskIdOfKey = (k: string) => k.match(/^task:([0-9a-f-]{36})@/i)?.[1];

// ── the bridge ────────────────────────────────────────────────
export function startBridge(local: LocalStore, signedIn: () => boolean) {
  const sentTasks = new Map<string, string>();    // id → canon last agreed with the mirror
  const sentSecs = new Map<string, string>();
  let lastAppDone = new Set<string>();
  let lastServerDone = new Set<string>();
  let applying = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  // Seed "already agreed" from what the mirror holds, so a reload doesn't re-upload everything.
  for (const r of local.all('tasks')) if (!r.deleted_at) sentTasks.set(String(r.id), canon(rowToTask(r)));
  for (const r of local.all('planner_sections')) if (!r.deleted_at) sentSecs.set(String(r.key), JSON.stringify(sectionToRow(rowToSection(r), Number(r.position ?? 0))));

  const liveTaskCompletions = () => {
    const tasks = new Map(getState().tasks.map((t) => [t.id, t]));
    const out = new Map<string, Row>();
    for (const c of local.all('completions')) {
      if (c.source_type !== 'task' || c.voided_at || !['full', 'essential'].includes(String(c.status))) continue;
      const k = appKeyFor(c, tasks); if (k) out.set(k, c);
    }
    return out;
  };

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

    // Completions: only react to what changed in the app since last time.
    const done = new Set(Object.keys(s.completions).filter((k) => { const id = taskIdOfKey(k); return !!id && ids.has(id); }));
    const live = liveTaskCompletions();
    for (const k of done) if (!lastAppDone.has(k) && !live.has(k)) {
      const id = taskIdOfKey(k)!;
      const date = k.endsWith('@once') ? dateKey(s.completions[k].at) : k.split('@')[1];
      completeOccurrence(local, { sourceType: 'task', sourceId: id, date, status: 'full', now: s.completions[k].at, meta: { from: 'planner' } });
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
    const live = liveTaskCompletions();
    const serverDone = new Set(live.keys());
    const addDone = [...serverDone].filter((k) => !lastServerDone.has(k) && !s.completions[k]);
    const removeDone = [...lastServerDone].filter((k) => !serverDone.has(k) && s.completions[k]);
    lastServerDone = serverDone;

    if (!upserts.length && !deletes.length && !secUps.length && !secDel.length && !addDone.length && !removeDone.length) return;
    applying = true;
    try {
      act((st: AppState) => {
        for (const t of upserts) { const i = st.tasks.findIndex((x) => x.id === t.id); if (i >= 0) st.tasks[i] = t; else st.tasks.push(t); }
        if (deletes.length) st.tasks = st.tasks.filter((t) => !deletes.includes(t.id));
        for (const { sec, pos } of secUps) {
          const i = st.plannerSections.findIndex((x) => x.id === sec.id);
          if (i >= 0) st.plannerSections.splice(i, 1);
          st.plannerSections.splice(Math.min(pos, st.plannerSections.length), 0, sec);
        }
        if (secDel.length) st.plannerSections = st.plannerSections.filter((x) => !secDel.includes(x.id) || x.builtin === 'inbox');
        for (const k of addDone) { const c = live.get(k)!; st.completions[k] = { at: Date.parse(String(c.completed_at ?? c.created_at ?? new Date().toISOString())) }; }
        for (const k of removeDone) delete st.completions[k];
      });
    } finally { applying = false; }
    lastAppDone = new Set(Object.keys(getState().completions).filter((k) => !!taskIdOfKey(k)));
  }

  const schedule = () => { if (timer) clearTimeout(timer); timer = setTimeout(pushApp, 400); };
  const unsubApp = subscribeApp(() => { if (!applying) schedule(); });
  const unsubLocal = local.subscribe(() => { if (signedIn()) pullMirror(); });
  lastAppDone = new Set(Object.keys(getState().completions).filter((k) => !!taskIdOfKey(k)));
  lastServerDone = new Set(liveTaskCompletions().keys());
  pushApp();
  return { stop() { unsubApp(); unsubLocal(); if (timer) clearTimeout(timer); }, pushNow: pushApp, pullNow: pullMirror };
}
