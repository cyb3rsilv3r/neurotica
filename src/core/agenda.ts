// ─────────────────────────────────────────────────────────────
// The unified agenda. Every dated thing from every tracker becomes
// an Entry with a stable key. Calendar, morning plan, nightly
// checklist, alarms and reminders all read from here, and every
// "done" checkbox anywhere writes through setEntryDone(), so a
// completion shows up everywhere at once.
// ─────────────────────────────────────────────────────────────
import type { AlarmConfig, AppState, CategoryId, DateKey, HHMM, Priority, Route } from './types';
import { occursOn } from './schedule';
import { addDays, daysBetween } from './time';
import { billPaidFor, plantDueDate } from './derive';

export const PET_CARE_ICON: Record<string, string> = { feed: '🥣', walk: '🦮', meds: '💊', litter: '🧹', groom: '🪮', play: '🎾', clean: '🫧', other: '🐾' };

export type Source = 'task' | 'event' | 'routine' | 'habit' | 'med' | 'workout' | 'bill' | 'sub' | 'plant' | 'petcare' | 'petvisit';

export interface Entry {
  key: string;
  src: Source;
  id: string;
  date: DateKey;
  time?: HHMM;
  endTime?: HHMM;
  title: string;
  detail?: string;
  cat: CategoryId;
  tracker: string;
  icon: string;
  color?: string;
  blocksTime: boolean;
  done: boolean;
  overdue?: boolean;
  priority?: Priority;
  alarm?: AlarmConfig;
  route: Route;
}

/** HH:MM minus travel time. */
export const leaveBy = (t: string, min: number) => { const [h, m] = t.split(':').map(Number); const x = Math.max(0, h * 60 + m - min); return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`; };
export const trackerOn = (s: AppState, id: string) => s.settings.enabledTrackers[id] !== false;
const route = (cat: CategoryId, tracker: string, param?: string): Route => ({ view: 'tracker', cat, tracker, param });

export function isDone(s: AppState, key: string) { return !!s.completions[key]; }

/** All entries for one date. `today` decides overdue carry-over. */
export function agendaFor(s: AppState, date: DateKey, today: DateKey): Entry[] {
  const out: Entry[] = [];
  const isToday = date === today;

  // Tasks & homework
  for (const t of s.tasks) {
    const tracker = t.chore ? 'chores' : t.kind === 'homework' ? 'homework' : 'todos';
    if (!trackerOn(s, tracker)) continue;
    if (t.chore && (t.chore.paused || (t.chore.snoozedUntil && t.chore.snoozedUntil > today))) continue;
    const course = t.courseId ? s.courses.find((c) => c.id === t.courseId) : undefined;
    const base = {
      src: 'task' as const, id: t.id, title: t.title, cat: (t.chore ? 'chores' : 'planning') as 'planning', tracker, icon: t.chore ? '🧹' : t.kind === 'homework' ? '📚' : '✅',
      color: course?.color, blocksTime: false, priority: t.priority, alarm: t.alarm, route: t.chore ? route('chores', 'chores', t.id) : route('planning', tracker, t.id),
      detail: [course?.name, t.assignmentType].filter(Boolean).join(' · ') || undefined,
    };
    if (t.repeat && t.repeat.kind !== 'none') {
      const start = t.due ?? new Date(t.createdAt).toISOString().slice(0, 10);
      if (occursOn({ start, rec: t.repeat }, date)) {
        const key = `task:${t.id}@${date}`;
        out.push({ ...base, key, date, time: t.dueTime, done: isDone(s, key) });
      }
    } else if (t.due) {
      const key = `task:${t.id}@once`;
      const done = isDone(s, key);
      if (t.due === date) out.push({ ...base, key, date, time: t.dueTime, done });
      else if (isToday && t.due < today && !done) out.push({ ...base, key, date, time: t.dueTime, done, overdue: true });
    }
  }

  // Calendar events (appointments, classes, study blocks…)
  for (const e of s.events) {
    const tracker = e.kind === 'study' ? 'study' : 'events';
    if (!trackerOn(s, tracker) || !occursOn(e.schedule, date)) continue;
    const key = `event:${e.id}@${date}`;
    const course = e.courseId ? s.courses.find((c) => c.id === e.courseId) : undefined;
    out.push({
      key, src: 'event', id: e.id, date, time: e.schedule.time, endTime: e.schedule.endTime, title: e.title,
      detail: [e.travelMin && e.schedule.time ? `leave by ${leaveBy(e.schedule.time, e.travelMin)}` : '', e.location, course?.name].filter(Boolean).join(' · ') || undefined, cat: 'planning', tracker,
      icon: EVENT_ICONS[e.kind], color: course?.color, blocksTime: e.blocksTime, done: isDone(s, key), alarm: e.alarm, route: route('planning', tracker, e.id),
    });
  }

  // Routines (skincare routines live under Mirror)
  for (const r of s.routines) {
    if (r.category === 'prep') continue; // getting-ready routines belong to events, not the daily list
    const skincare = r.category.startsWith('skincare');
    const tracker = skincare ? 'skincare' : 'routines';
    if (!r.active || !trackerOn(s, tracker) || !occursOn(r.schedule, date)) continue;
    const key = `routine:${r.id}@${date}`;
    const doneSteps = s.stepProgress[key]?.length ?? 0;
    out.push({
      key, src: 'routine', id: r.id, date, time: r.schedule.time, title: r.name, detail: `${Math.min(doneSteps, r.steps.length)}/${r.steps.length} steps`,
      cat: skincare ? 'mirror' : 'routines', tracker, icon: r.icon, color: r.color, blocksTime: false, done: isDone(s, key), alarm: r.alarm,
      route: route(skincare ? 'mirror' : 'routines', 'run', key),
    });
  }

  // Habits
  if (trackerOn(s, 'habits')) for (const h of s.habits) {
    if (h.archived || !occursOn(h.schedule, date)) continue;
    const key = `habit:${h.id}@${date}`;
    out.push({ key, src: 'habit', id: h.id, date, time: h.schedule.time, title: h.name, cat: 'routines', tracker: 'habits', icon: h.icon, color: h.color, blocksTime: false, done: isDone(s, key), alarm: h.alarm, route: route('routines', 'habits') });
  }

  // Pet care jobs and vet/groomer visits
  if (trackerOn(s, 'pets')) {
    const pets = new Map((s.pets ?? []).filter((p) => !p.archived).map((p) => [p.id, p]));
    for (const c of s.petCare ?? []) {
      const pet = pets.get(c.petId);
      if (!pet || !c.active || !occursOn(c.schedule, date)) continue;
      const key = `petcare:${c.id}@${date}`;
      out.push({ key, src: 'petcare', id: c.id, date, time: c.schedule.time, title: `${c.title} · ${pet.name}`, cat: 'pets', tracker: 'pets', icon: PET_CARE_ICON[c.kind] ?? pet.emoji, blocksTime: false, done: isDone(s, key), alarm: c.alarm, route: route('pets', 'pets', pet.id) });
    }
    for (const v of s.petVisits ?? []) {
      const pet = pets.get(v.petId);
      if (!pet || v.date !== date) continue;
      const key = `petvisit:${v.id}@${date}`;
      out.push({ key, src: 'petvisit', id: v.id, date, time: v.time, title: `${v.title} · ${pet.name}`, cat: 'pets', tracker: 'pets', icon: v.kind === 'vaccine' ? '💉' : v.kind === 'groomer' ? '✂️' : '🩺', blocksTime: !!v.time, done: isDone(s, key), alarm: v.time ? { enabled: true, retryMin: 15, time: v.time } : undefined, route: route('pets', 'pets', pet.id) });
    }
  }

  // Medication doses
  if (trackerOn(s, 'meds')) for (const m of s.meds) {
    if (!m.active || !occursOn(m.schedule, date)) continue;
    for (const time of m.times) {
      const key = `med:${m.id}#${time}@${date}`;
      out.push({ key, src: 'med', id: m.id, date, time, title: m.name, detail: m.dosage || undefined, cat: 'pillbox', tracker: 'meds', icon: '💊', blocksTime: false, done: isDone(s, key), alarm: m.alarm ? { ...m.alarm, time } : undefined, route: route('pillbox', 'meds') });
    }
  }

  // Workouts
  if (trackerOn(s, 'workouts')) for (const w of s.workouts) {
    if (!w.active || !occursOn(w.schedule, date)) continue;
    const key = `workout:${w.id}@${date}`;
    out.push({ key, src: 'workout', id: w.id, date, time: w.schedule.time, title: w.name, cat: 'fitness', tracker: 'workouts', icon: '🏃', blocksTime: false, done: isDone(s, key), alarm: w.alarm, route: route('fitness', 'workouts') });
  }

  // Bills (due dates; done = fully paid). Unpaid past bills carry to today.
  if (trackerOn(s, 'bills')) for (const b of s.bills) {
    if (!b.active) continue;
    const mk = (period: DateKey, overdue?: boolean): Entry => {
      const paid = billPaidFor(b, period);
      return {
        key: `bill:${b.id}@${period}`, src: 'bill', id: b.id, date: overdue ? date : period, time: b.schedule.time, title: `Pay ${b.name}`,
        detail: paid > 0 && paid < b.amount ? `partly paid` : undefined, cat: 'wallet', tracker: 'bills', icon: '🧾', blocksTime: false,
        done: paid >= b.amount - 0.005, overdue, alarm: b.alarm, route: route('wallet', 'bills', b.id),
      };
    };
    if (occursOn(b.schedule, date) && (date >= isoDay(s.createdAt) || billPaidFor(b, date) > 0)) out.push(mk(date));
    if (isToday) for (let d = addDays(today, -60); d < today; d = addDays(d, 1)) {
      if (occursOn(b.schedule, d) && billPaidFor(b, d) < b.amount - 0.005 && d >= isoDay(s.createdAt)) out.push(mk(d, true));
    }
  }

  // Subscription / trial renewals
  if (trackerOn(s, 'subscriptions')) for (const sub of s.subscriptions) {
    if (!sub.active || !occursOn(subSchedule(sub), date)) continue;
    const key = `sub:${sub.id}@${date}`;
    out.push({ key, src: 'sub', id: sub.id, date, title: sub.isTrial ? `${sub.name} trial ends` : `${sub.name} renews`, detail: undefined, cat: 'wallet', tracker: 'subscriptions', icon: sub.isTrial ? '⏳' : '🔁', blocksTime: false, done: isDone(s, key), route: route('wallet', 'subscriptions', sub.id) });
  }

  // Plant watering (recurring tasks generated from each plant's schedule)
  if (trackerOn(s, 'plants')) for (const p of s.plants) {
    const wateredToday = p.log.some((l) => l.action === 'water' && l.date === date);
    const due = plantDueDate(p);
    const base = { src: 'plant' as const, id: p.id, title: `Water ${p.name}`, cat: 'plant' as const, tracker: 'plants', icon: '🪴', blocksTime: false, alarm: p.alarm, route: route('plant', 'plants', p.id) };
    if (wateredToday) out.push({ ...base, key: `plant:${p.id}@${date}`, date, done: true });
    else if (due === date || (isToday && due < today)) out.push({ ...base, key: `plant:${p.id}@${date}`, date, done: false, overdue: due < date });
    else if (date > today && due < date && daysBetween(due, date) % Math.max(1, p.waterEveryDays) === 0) out.push({ ...base, key: `plant:${p.id}@${date}`, date, done: false });
  }

  return out.sort((a, b) => (a.time ?? '99') .localeCompare(b.time ?? '99') || Number(a.done) - Number(b.done));
}

export const EVENT_ICONS: Record<string, string> = { appointment: '🩺', event: '🎟️', class: '🏫', work: '💼', study: '📖', social: '🥂', errand: '🏃' };

export function subSchedule(sub: { nextRenewal: DateKey; cycle: 'weekly' | 'monthly' | 'yearly' }) {
  const day = Number(sub.nextRenewal.slice(8));
  return { start: sub.nextRenewal, rec: sub.cycle === 'weekly' ? { kind: 'daily' as const, every: 7 } : sub.cycle === 'monthly' ? { kind: 'monthly' as const, day } : { kind: 'yearly' as const } };
}

function isoDay(ms: number) { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }

/** Find one entry by key on its date (used by alarms and deep links). */
export function findEntry(s: AppState, key: string, today: DateKey): Entry | undefined {
  const date = key.endsWith('@once') ? today : key.slice(key.lastIndexOf('@') + 1);
  return agendaFor(s, date, today).find((e) => e.key === key) ?? (date !== today ? agendaFor(s, today, today).find((e) => e.key === key) : undefined);
}
