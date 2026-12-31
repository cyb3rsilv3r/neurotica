// Kill Time: things to pick up in spare moments. Any task can be eligible
// (no copies). Suggestions are a few local rules you can read in plain
// words. Nothing here adds deadlines, strikes, overdue warnings or garden
// damage; declining is always fine and rest is a valid choice.
import { choreStatus, completeChore } from './chores';
import type { AppState, DateKey, KillTime, KtDevice, KtLevel, KtWhere, Task, Transport } from './types';
import { uid } from './ids';
import { dateKey } from './time';
import { isPassenger } from './prep';

export interface KtContext {
  minutes?: number;
  device?: KtDevice;          // what you have on you
  offline?: boolean;
  where?: KtWhere;
  energy?: KtLevel;           // 1 very low … 4 high
  sitting?: boolean;
  want?: 'productive' | 'fun' | 'mindless' | 'finish' | 'continue';
  travel?: Transport;         // if you're on the move
  exclude?: string[];         // already shown this round
}

const P = (minutes: number, extra: Partial<KillTime> = {}): KillTime => ({ on: true, minutes, ...extra });
const phone = { device: ['phone'] as KtDevice[] }, any = { device: ['any'] as KtDevice[] }, none = { device: ['none'] as KtDevice[] };
export const KT_STARTERS: { category: string; icon: string; items: [string, KillTime][] }[] = [
  { category: 'Digital housekeeping', icon: '🧹', items: [
    ['Delete unnecessary emails', P(10, { ...phone, portions: true, completion: 'incremental', net: 'required', energy: 1, attention: 1, progress: { unit: 'items', label: 'emails', done: 0, sessions: 0, minutes: 0 } })],
    ['Unsubscribe from mailing lists', P(5, { ...phone, portions: true, completion: 'incremental', net: 'required', energy: 1, attention: 1 })],
    ['Organize camera roll', P(10, { ...phone, portions: true, completion: 'incremental', net: 'offline', energy: 1, attention: 2, progress: { unit: 'items', label: 'photos', done: 0, sessions: 0, minutes: 0 } })],
    ['Delete screenshots', P(5, { ...phone, portions: true, net: 'offline', energy: 1, attention: 1 })],
    ['Clear browser tabs', P(5, { ...any, net: 'optional', energy: 1, attention: 1 })],
    ['Delete unused apps', P(5, { ...phone, net: 'offline', energy: 1, attention: 1 })],
    ['Organize playlists', P(15, { ...phone, completion: 'open', net: 'required', energy: 1, attention: 1, fun: true })],
  ] },
  { category: 'Life admin', icon: '🗂️', items: [
    ['Respond to messages', P(10, { ...phone, completion: 'recurring', net: 'required', energy: 2, attention: 2 })],
    ['Check application statuses', P(10, { ...any, net: 'required', energy: 2, attention: 2 })],
    ['Schedule appointments', P(15, { ...phone, net: 'required', energy: 2, attention: 3, privacy: ['private'] })],
    ['Review subscriptions', P(15, { ...any, net: 'required', energy: 2, attention: 3 })],
    ['Complete forms', P(20, { device: ['laptop'], net: 'required', energy: 3, attention: 3, body: ['sit'] })],
  ] },
  { category: 'Personal projects', icon: '🎨', items: [
    ['Log clothing into the digital closet', P(10, { ...phone, portions: true, completion: 'incremental', energy: 2, attention: 2, where: ['home'], progress: { unit: 'items', label: 'items', done: 0, sessions: 0, minutes: 0 } })],
    ['Update my wishlist', P(5, { ...phone, energy: 1, attention: 1, fun: true })],
    ['Plan outfits', P(15, { ...phone, energy: 2, attention: 2, fun: true })],
    ['Write media reviews', P(10, { ...phone, net: 'offline', energy: 2, attention: 2, fun: true })],
    ['Brainstorm project ideas', P(15, { ...any, net: 'offline', energy: 2, attention: 2, fun: true, completion: 'open' })],
  ] },
  { category: 'Learning', icon: '📖', items: [
    ['Read a chapter', P(20, { device: ['none', 'phone', 'tablet'], net: 'offline', energy: 2, attention: 3, body: ['sit'] })],
    ['Practice a language', P(10, { ...phone, completion: 'ongoing', energy: 2, attention: 3, privacy: ['headphones'] })],
    ['Review class notes', P(15, { ...any, net: 'offline', energy: 2, attention: 3 })],
  ] },
  { category: 'Leisure', icon: '🛋️', items: [
    ['Listen to a podcast', P(30, { ...phone, energy: 1, attention: 1, fun: true, privacy: ['headphones'], completion: 'open' })],
    ['Find new music', P(10, { ...phone, net: 'required', energy: 1, attention: 1, fun: true })],
    ['Journal', P(10, { ...none, net: 'offline', energy: 2, attention: 2, privacy: ['private'] })],
    ['Do a puzzle', P(15, { ...phone, net: 'offline', energy: 1, attention: 2, fun: true })],
  ] },
];

export const KT_PRESETS: { label: string; kt: Partial<KillTime> }[] = [
  { label: '📱 Quick phone thing', kt: { minutes: 5, device: ['phone'], energy: 1, attention: 1 } },
  { label: '🚆 Good for commutes', kt: { minutes: 15, device: ['phone'], where: ['commute', 'waiting'], net: 'offline', attention: 2 } },
  { label: '💻 Needs my laptop', kt: { minutes: 30, device: ['laptop'], attention: 3, body: ['sit'] } },
  { label: '🧩 A bit at a time', kt: { minutes: 10, portions: true, completion: 'incremental' } },
];

export const isDone = (s: AppState, t: Task) => !!s.completions[`task:${t.id}@once`];
export const ktTasks = (s: AppState) => {
  const today = dateKey(Date.now() + (s.clockOffsetMs || 0));
  // Chores show up when they're due, overdue, within 3 days, or as-needed; never when paused or waiting on supplies.
  return s.tasks.filter((t) => t.kt?.on && !t.kt.removed && !isDone(s, t) && (!t.chore || (!t.chore.paused && !t.chore.blocked && (t.chore.mode === 'asneeded' || ['overdue', 'today', 'soon'].includes(choreStatus(t, today))))));
};
/** Finish a Kill Time task. A chore is logged and rescheduled rather than finished for good. */
export function finishKt(s: AppState, id: string, now: number) {
  if (s.tasks.find((t) => t.id === id)?.chore) completeChore(s, id, now, { via: 'killtime' });
  else s.completions[`task:${id}@once`] = { at: now };
}

/** Make an existing task eligible (the same task, no copy). */
export function setKillTime(s: AppState, taskId: string, on: boolean, kt: Partial<KillTime> = {}) {
  const t = s.tasks.find((x) => x.id === taskId); if (!t) return;
  t.kt = { ...(t.kt ?? { on }), ...kt, on, removed: on ? false : t.kt?.removed };
}
export function addKillTimeTask(s: AppState, title: string, kt: Partial<KillTime> = {}): Task {
  const t: Task = { id: uid('tk'), title, kind: 'todo', priority: 'low', subtasks: [], createdAt: Date.now(), kt: { on: true, minutes: 10, ...kt } };
  s.tasks.push(t); // no due date, no plan: it never goes overdue and never takes a timeline slot
  return t;
}

/** Credit for partial progress, without pretending the whole thing is finished. */
export function logProgress(s: AppState, taskId: string, p: { units?: number; minutes?: number; percent?: number }, now: number) {
  const t = s.tasks.find((x) => x.id === taskId); if (!t?.kt) return;
  const pr = (t.kt.progress ??= { unit: t.kt.completion === 'open' ? 'open' : 'sessions', done: 0, sessions: 0, minutes: 0 });
  if (p.units) pr.done += p.units;
  if (p.percent != null) { pr.unit = 'percent'; pr.done = Math.min(100, p.percent); }
  pr.minutes += p.minutes ?? 0;
  pr.sessions += 1;
  pr.last = now;
}

export const progressText = (kt?: KillTime) => {
  const p = kt?.progress; if (!p || (!p.sessions && !p.done)) return '';
  const main = p.unit === 'percent' ? `${p.done}%` : p.unit === 'items' ? `${p.done}${p.total ? ` of ${p.total}` : ''} ${p.label ?? 'done'}` : '';
  return [main, `${p.sessions} session${p.sessions === 1 ? '' : 's'}`, p.minutes ? `${p.minutes} min` : ''].filter(Boolean).join(' · ');
};

export interface KtPick { task: Task; score: number; why: string[] }
/** Rule-based picks for right now. Explainable: each pick carries its reasons. */
export function recommend(s: AppState, ctx: KtContext, today: DateKey, now: number): KtPick[] {
  const moving = ctx.travel && !isPassenger(ctx.travel) && ctx.travel !== 'none' && ctx.travel !== 'virtual';
  const out: KtPick[] = [];
  for (const t of ktTasks(s)) {
    const k = t.kt!;
    if (ctx.exclude?.includes(t.id)) continue;
    if (k.hideUntil && k.hideUntil >= today) continue;
    const why: string[] = [];
    const devs = k.device ?? ['any'];
    // Safety first: driving, cycling or walking → nothing that needs your eyes or hands.
    if (moving && !(devs.includes('none') && (k.attention ?? 2) <= 1) && !(k.privacy?.includes('headphones') && (k.attention ?? 2) <= 1)) continue;
    const len = k.minutes ?? 15;
    const bits = k.portions || k.completion === 'incremental' || k.completion === 'open' || k.completion === 'ongoing';
    if (ctx.minutes != null) {
      if (len <= ctx.minutes) why.push(`fits in ${ctx.minutes} min`);
      else if (bits && ctx.minutes >= 5) why.push(`a bit at a time`);
      else continue;
    }
    if (ctx.device && !devs.includes('any') && !devs.includes(ctx.device) && !(devs.includes('none'))) continue;
    if (ctx.device === 'phone' && devs.includes('phone')) why.push('on your phone');
    if (ctx.offline && (k.net === 'required' || k.net === 'wifi')) continue;
    if (ctx.offline && k.net === 'offline') why.push('works offline');
    if (ctx.where && k.where?.length && !k.where.includes('anywhere') && !k.where.includes(ctx.where)) continue;
    if (ctx.energy != null && (k.energy ?? 2) > ctx.energy) continue;
    if (ctx.sitting === false && k.body?.includes('sit') && !k.body.includes('stand')) continue;
    if (ctx.want === 'fun' && !k.fun) continue;
    if (ctx.want === 'productive' && k.fun) continue;
    if (ctx.want === 'mindless' && (k.attention ?? 2) > 1) continue;
    if ((ctx.want === 'finish' || ctx.want === 'continue') && !k.progress?.sessions) continue;
    let score = 0;
    if (t.priority === 'high') { score += 3; why.push('high priority'); } else if (t.priority === 'medium') score += 1;
    if (t.due) { const d = (Date.parse(t.due) - Date.parse(today)) / 86_400_000; if (d <= 3) { score += 4 - Math.max(0, d); why.push(d < 0 ? 'past its date' : 'due soon'); } }
    if (k.progress?.sessions) { score += 2; why.push(`you’ve started it (${progressText(k)})`); }
    const idle = k.progress?.last ? (now - k.progress.last) / 86_400_000 : 7;
    score += Math.min(3, idle / 3);
    if (k.lastSuggested && now - k.lastSuggested < 2 * 3_600_000) score -= 4; // just shown, give it a rest
    if (k.lessOften) score -= 3;
    if (ctx.energy === 1 && (k.energy ?? 2) <= 1) score += 1;
    out.push({ task: t, score, why });
  }
  return out.sort((a, b) => b.score - a.score);
}

/** Dismissals never count against you; they only tune what shows up. */
export function dismiss(s: AppState, taskId: string, how: 'notnow' | 'today' | 'less' | 'remove', today: DateKey, now: number) {
  const t = s.tasks.find((x) => x.id === taskId); if (!t?.kt) return;
  t.kt.lastSuggested = now;
  if (how === 'today') t.kt.hideUntil = today;
  if (how === 'less') t.kt.lessOften = true;
  if (how === 'remove') t.kt.removed = true;
}
export const markSuggested = (s: AppState, ids: string[], now: number) => { for (const t of s.tasks) if (ids.includes(t.id) && t.kt) t.kt.lastSuggested = now; };

/** Read context out of what someone typed ("15 minutes on the train, no wifi"). */
export function readContext(text: string): KtContext {
  const b = text.toLowerCase(); const ctx: KtContext = {};
  const m = b.match(/(\d+)\s*(?:min|minutes|mins|m\b)/); const h = b.match(/(\d+|an?)\s*(?:hour|hr)/);
  if (m) ctx.minutes = Number(m[1]); else if (h) ctx.minutes = (h[1].startsWith('a') ? 1 : Number(h[1])) * 60;
  else if (/\bcouple (of )?minutes|\bquick\b/.test(b)) ctx.minutes = 5;
  if (/train|bus|subway|commut|metro|tube/.test(b)) { ctx.where = 'commute'; ctx.travel = 'transit'; ctx.device ??= 'phone'; }
  if (/waiting|waiting room|in line|queue/.test(b)) { ctx.where = 'waiting'; ctx.device ??= 'phone'; }
  if (/driving|in the car|behind the wheel/.test(b)) ctx.travel = 'drive';
  if (/phone/.test(b)) ctx.device = 'phone';
  if (/laptop|computer/.test(b)) ctx.device = 'laptop';
  if (/offline|no (internet|wifi|wi-fi|signal|data)|without (internet|wifi)/.test(b)) ctx.offline = true;
  if (/no energy|tired|exhausted|low energy|easy|easier/.test(b)) ctx.energy = 1;
  if (/productive|useful|get something done/.test(b)) ctx.want = 'productive';
  if (/\bfun\b|entertain|relax/.test(b)) ctx.want = 'fun';
  if (/mindless|brainless|zone out/.test(b)) ctx.want = 'mindless';
  if (/continue|where i left off|finish something/.test(b)) ctx.want = 'continue';
  if (/sitting|sat down|on the couch/.test(b)) ctx.sitting = true;
  return ctx;
}
