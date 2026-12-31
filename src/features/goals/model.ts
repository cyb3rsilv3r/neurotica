// Goals: progress is worked out from what you already log (books, savings,
// workouts, journal…) plus any manual adjustments. Nothing is counted
// twice because nothing is copied: progress is recalculated from the
// source every time, so editing or deleting an entry updates the goal.
import type { AppState, DateKey, Goal, GoalSource, Trophy } from '../../core/types';
import { act, getState, now as clock } from '../../store/store';
import { addDays, dateKey } from '../../core/time';
import { uid } from '../../core/ids';

export const CATEGORIES = ['Academic', 'Financial', 'Career', 'Personal growth', 'Self-care', 'Health & fitness', 'Relationships', 'Home & lifestyle', 'Travel & experiences', 'Creative', 'Hobbies', 'Habits', 'Bucket list'];
export const TIMEFRAMES: [Goal['timeframe'], string][] = [['week', 'This week'], ['month', 'This month'], ['quarter', 'This quarter'], ['year', 'This year'], ['5y', 'Five years'], ['lifetime', 'Lifetime'], ['custom', 'By a date'], ['someday', 'Someday']];
export const STATUSES: [Goal['status'], string][] = [['active', 'In progress'], ['planning', 'Planning'], ['someday', 'Someday'], ['paused', 'Paused'], ['reassessing', 'Reassessing'], ['done', 'Accomplished'], ['let-go', 'Let go'], ['archived', 'Archived']];
export const SOURCES: [GoalSource, string][] = [['books', 'Books finished'], ['media', 'Movies & shows watched'], ['workouts', 'Workouts done'], ['water', 'Days I hit my water goal'], ['journal', 'Journal entries'], ['savings', 'A savings goal'], ['habit', 'A habit’s check-ins'], ['skincare', 'Skincare routines done'], ['outfits', 'Outfits logged'], ['meals', 'Meals logged'], ['social', 'Social plans done'], ['tasks', 'Tasks completed'], ['homework', 'Homework done']];

const inWin = (d: string | undefined, a: DateKey, b?: DateKey) => !!d && d >= a && (!b || d <= b);
const keyDate = (k: string) => k.split('@')[1];

/** End of the window this goal counts over. Frequency goals count the current week. */
function window(g: Goal, today: DateKey): [DateKey, DateKey | undefined] {
  if (g.type === 'frequency') { const d = new Date(`${today}T12:00:00`); const back = (d.getDay() + 6) % 7; return [addDays(today, -back), addDays(today, 6 - back)]; }
  return [g.startDate, g.targetDate];
}

/** Count from the linked tracker. */
export function autoProgress(g: Goal, s: AppState = getState(), today = dateKey(clock())): number {
  if (!g.source) return 0;
  const [a, b] = window(g, today);
  const keys = Object.keys(s.completions);
  switch (g.source) {
    case 'books': return s.books.filter((x) => x.status === 'finished' && inWin(x.finishedOn, a, b)).length;
    case 'media': return s.movies.filter((x) => x.status === 'watched' && inWin(x.watchedOn, a, b) && (!g.sourceRef || x.kind === g.sourceRef)).length;
    case 'workouts': return keys.filter((k) => k.startsWith('workout:') && inWin(keyDate(k), a, b)).length;
    case 'water': return Object.entries(s.water).filter(([d, n]) => inWin(d, a, b) && n >= s.settings.waterGoal).length;
    case 'journal': return Object.entries(s.journal).filter(([d, j]) => inWin(d, a, b) && j.text?.trim()).length;
    case 'savings': return s.savingsTx.filter((x) => x.kind === 'allocate' && x.goalId === g.sourceRef).reduce((t, x) => t + x.amount, 0);
    case 'habit': return keys.filter((k) => k.startsWith(`habit:${g.sourceRef}@`) && inWin(keyDate(k), a, b)).length;
    case 'skincare': { const ids = new Set(s.routines.filter((r) => r.category.startsWith('skincare')).map((r) => r.id)); return keys.filter((k) => k.startsWith('routine:') && ids.has(k.slice(8).split('@')[0]) && inWin(keyDate(k), a, b)).length; }
    case 'outfits': return s.ootdLog.filter((x) => inWin(x.date, a, b)).length;
    case 'meals': return s.food.filter((x) => inWin(x.date, a, b)).length;
    case 'social': return s.events.filter((e) => e.kind === 'social' && e.schedule.rec.kind === 'none' && inWin(e.schedule.start, a, b) && e.schedule.start <= today).length;
    case 'tasks': case 'homework': {
      const ids = new Set(s.tasks.filter((x) => (g.source === 'homework' ? x.kind === 'homework' : true) && (!g.sourceRef || x.title.toLowerCase().includes(g.sourceRef.toLowerCase()))).map((x) => x.id));
      return keys.filter((k) => k.startsWith('task:') && ids.has(k.slice(5).split('@')[0]) && inWin(dateKey(s.completions[k].at), a, b)).length;
    }
  }
  return 0;
}

export function progressOf(g: Goal, s: AppState = getState()) {
  const manual = g.log.reduce((t, x) => t + x.amount, 0);
  if (g.type === 'milestones' || g.type === 'project') { const done = g.milestones.filter((m) => m.done).length; return { value: done, target: g.milestones.length || 1, pct: g.milestones.length ? done / g.milestones.length : 0, label: `${done}/${g.milestones.length} steps` }; }
  if (g.type === 'once' || g.type === 'experience') { const v = g.status === 'done' ? 1 : 0; return { value: v, target: 1, pct: v, label: v ? 'Done' : 'Not yet' }; }
  if (g.type === 'open') return { value: g.log.length, target: 0, pct: 0, label: `${g.log.length} update${g.log.length === 1 ? '' : 's'}` };
  const value = autoProgress(g, s) + manual + (g.baseline ?? 0);
  const target = g.target ?? 0;
  const unit = g.type === 'money' ? '' : g.unit ? ` ${g.unit}` : '';
  const fmt = (n: number) => (g.type === 'money' ? `$${Math.round(n).toLocaleString()}` : `${Math.round(n * 10) / 10}`);
  if (g.type === 'reduce') return { value, target, pct: target ? Math.min(1, value / target) : 0, label: `${fmt(value)} of max ${fmt(target)}${unit}`, over: value > target };
  return { value, target, pct: target ? Math.min(1, value / target) : 0, label: `${fmt(value)} / ${fmt(target)}${unit}${g.type === 'frequency' ? ' this week' : ''}` };
}

/** Parent goals count finished child goals as progress milestones. */
export const childrenOf = (g: Goal, s: AppState = getState()) => (s.goals ?? []).filter((x) => x.parentId === g.id);

export function saveGoal(g: Partial<Goal> & { title: string }): Goal {
  const full: Goal = { id: g.id ?? uid('gl'), icon: '🎯', categories: [], timeframe: 'year', type: 'open', status: 'active', startDate: dateKey(clock()), milestones: [], log: [], createdAt: clock(), ...g } as Goal;
  act((s: AppState) => { const list = (s.goals ??= []); const i = list.findIndex((x) => x.id === full.id); if (i >= 0) list[i] = full; else list.unshift(full); });
  return full;
}
export function updateGoal(id: string, f: (g: Goal) => void) { act((s: AppState) => { const g = s.goals?.find((x) => x.id === id); if (g) f(g); }); }
/** Changing a target or date keeps the old values in history. */
export function changeTarget(id: string, p: { target?: number; targetDate?: DateKey }) {
  updateGoal(id, (g) => { (g.changes ??= []).push({ at: clock(), target: g.target, targetDate: g.targetDate }); if (p.target !== undefined) g.target = p.target; if (p.targetDate !== undefined) g.targetDate = p.targetDate || undefined; });
}
export function addProgress(id: string, amount: number, note?: string) { updateGoal(id, (g) => { g.log.push({ id: uid('gp'), at: clock(), amount, note }); }); }

/** “3 weeks”, “2 months, 1 week”: how long from starting a goal to finishing it. */
export function timeTaken(from: DateKey, to: DateKey): string {
  const days = Math.max(1, Math.round((+new Date(to) - +new Date(from)) / 86_400_000));
  const p = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
  if (days < 14) return p(days, 'day');
  if (days < 60) { const w = Math.floor(days / 7), d = days % 7; return d ? `${p(w, 'week')}, ${p(d, 'day')}` : p(w, 'week'); }
  if (days < 365) { let m = Math.floor(days / 30.44), w = Math.round((days - m * 30.44) / 7); if (w >= 4) { m++; w = 0; } return w ? `${p(m, 'month')}, ${p(w, 'week')}` : p(m, 'month'); }
  let y = Math.floor(days / 365.25), m = Math.round((days - y * 365.25) / 30.44); if (m >= 12) { y++; m = 0; } return m ? `${p(y, 'year')}, ${p(m, 'month')}` : p(y, 'year');
}

/** Mark a goal accomplished and (optionally) give a trophy. Returns the trophy. */
export function accomplish(id: string, award = true): Trophy | undefined {
  const g = getState().goals?.find((x) => x.id === id); if (!g) return;
  const today = dateKey(clock());
  let trophy: Trophy | undefined;
  if (award) {
    trophy = { startedOn: g.startDate, id: uid('tr'), title: g.title, description: g.description, date: today, category: g.categories[0], kind: g.difficulty && g.difficulty >= 4 ? 'trophy' : g.type === 'frequency' ? 'medal' : 'badge', icon: g.difficulty && g.difficulty >= 4 ? '🏆' : g.type === 'frequency' ? '🥇' : '🎖️', goalId: g.id, timeTaken: timeTaken(g.startDate, today), motivation: g.motivation, reward: g.reward, pastSelfMessage: g.futureMessage, photoIds: g.photoIds };
  }
  act((s: AppState) => { const x = s.goals?.find((y) => y.id === id); if (x) { x.status = 'done'; x.completedOn = today; } if (trophy) (s.trophies ??= []).unshift(trophy); });
  return trophy;
}

/** Goals whose linked progress just reached the target. */
export function reachedGoals(s: AppState = getState()) {
  return (s.goals ?? []).filter((g) => g.status === 'active' && g.source && g.type !== 'frequency' && g.type !== 'reduce' && g.target && progressOf(g, s).value >= g.target);
}

export function saveTrophy(t: Partial<Trophy> & { title: string }) {
  const full: Trophy = { id: t.id ?? uid('tr'), date: dateKey(clock()), kind: 'trophy', icon: '🏆', ...t } as Trophy;
  act((s: AppState) => { const list = (s.trophies ??= []); const i = list.findIndex((x) => x.id === full.id); if (i >= 0) list[i] = full; else list.unshift(full); });
  return full;
}
