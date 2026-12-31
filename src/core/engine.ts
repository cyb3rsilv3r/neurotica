// ─────────────────────────────────────────────────────────────
// Central completion + alarm + reminder engine.
// Pure functions over an immer draft. Idempotent: running
// reconcile() every second, or once after the app was closed for a
// day, gives the same result (alarms ring once per cycle, one-shot
// reminders are de-duplicated by key).
// ─────────────────────────────────────────────────────────────
import { completeChore } from './chores';
import type { AppState, DateKey, Effect, InboxItem, Lock } from './types';
import { isPassenger, plansTouching, stageNotes } from './prep';
import { lastDayStartActivity, latestHours, latestStartAt, morningInProgress, morningRingAt, morningRoutineDone, STILL_THERE_MIN } from './dayStart';
import { agendaFor, findEntry, subSchedule, type Entry } from './agenda';
import { at, addDays, dateKey, inWindow, MIN, fmtDate } from './time';
import { billPaidFor, plantDueDate } from './derive';
import { occurrences } from './schedule';
import { uid } from './ids';

export type Fx = Effect[];

// ── inbox ───────────────────────────────────────────────────
export function pushInbox(s: AppState, fx: Fx, now: number, item: Omit<InboxItem, 'id' | 'at' | 'read'>, notify = true) {
  s.inbox.unshift({ id: uid('in'), at: now, read: false, ...item });
  if (s.inbox.length > 300) s.inbox.length = 300;
  if (notify && !quiet(s, now)) fx.push({ type: 'notify', title: item.title, body: item.body, tag: item.kind });
}
const quiet = (s: AppState, now: number) => s.settings.quietEnabled && inWindow(now, s.settings.quietStart, s.settings.quietEnd);

// ── completion (the single write path for "done") ──────────
export function setEntryDone(s: AppState, fx: Fx, now: number, e: Entry, done: boolean, meta?: { note?: string; minutes?: number }) {
  const today = dateKey(now);
  switch (e.src) {
    case 'bill': {
      const b = s.bills.find((x) => x.id === e.id); if (!b) return;
      const period = e.key.slice(e.key.lastIndexOf('@') + 1);
      if (done) {
        const remaining = b.amount - billPaidFor(b, period);
        if (remaining > 0) payBill(s, now, b.id, period, remaining);
      } else {
        const ids = new Set(b.payments.filter((p) => p.period === period).map((p) => p.txId));
        b.payments = b.payments.filter((p) => p.period !== period);
        s.transactions = s.transactions.filter((t) => !ids.has(t.id));
      }
      break;
    }
    case 'plant': {
      const p = s.plants.find((x) => x.id === e.id); if (!p) return;
      const date = e.overdue ? today : e.date;
      if (done) p.log.push({ id: uid('pl'), date: date > today ? today : date, action: 'water' });
      else p.log = p.log.filter((l) => !(l.action === 'water' && l.date === e.date));
      break;
    }
    case 'sub': {
      const sub = s.subscriptions.find((x) => x.id === e.id); if (!sub) return;
      if (done) {
        s.completions[e.key] = { at: now };
        if (!sub.isTrial) s.transactions.push({ id: uid('tx'), date: e.date > today ? today : e.date, amount: sub.cost, type: 'expense', category: sub.category, note: `${sub.name} renewal`, source: { kind: 'subscription', id: sub.id }, createdAt: now });
      } else {
        delete s.completions[e.key];
        s.transactions = s.transactions.filter((t) => !(t.source?.kind === 'subscription' && t.source.id === sub.id && t.date === e.date));
      }
      break;
    }
    case 'routine': {
      const r = s.routines.find((x) => x.id === e.id);
      if (done) { const had = new Set(s.stepProgress[e.key] ?? []); s.completions[e.key] = { at: now }; if (r) s.stepProgress[e.key] = r.steps.map((x) => x.id); markLinkedMeds(s, now, r?.steps ?? [], e.date); for (const st of r?.steps ?? []) if (st.choreId && !had.has(st.id)) completeChore(s, st.choreId, now, { via: 'routine' }); }
      else delete s.completions[e.key];
      break;
    }
    default:
      if (done) s.completions[e.key] = { at: now, ...meta };
      else delete s.completions[e.key];
  }
  if (done) {
    delete s.alarms[e.key];
    releaseLock(s, fx, now, e.key);
  }
}

function markLinkedMeds(s: AppState, now: number, steps: { medId?: string }[], date: DateKey) {
  for (const st of steps) {
    const m = st.medId && s.meds.find((x) => x.id === st.medId);
    if (!m) continue;
    const t = m.times.find((tm) => !s.completions[`med:${m.id}#${tm}@${date}`]);
    if (t) s.completions[`med:${m.id}#${t}@${date}`] = { at: now };
  }
}

export function payBill(s: AppState, now: number, billId: string, period: DateKey, amount: number, date?: DateKey) {
  const b = s.bills.find((x) => x.id === billId); if (!b || amount <= 0) return;
  const txId = uid('tx');
  const d = date ?? dateKey(now);
  s.transactions.push({ id: txId, date: d, amount, type: 'expense', category: b.category, note: `${b.name} payment`, source: { kind: 'bill', id: b.id }, createdAt: now });
  b.payments.push({ id: uid('pay'), period, amount, date: d, txId });
}

// ── locks (optional Strict mode) ────────────────────────────
export const activeLocks = (s: AppState) => s.locks.filter((l) => !l.releasedAt);
export const activeOverride = (s: AppState, now: number) => s.overrides.find((o) => !o.endedEarlyAt && o.endsAt > now) || null;
export const isBlocking = (s: AppState, now: number) => s.settings.strictMode && activeLocks(s).length > 0 && !activeOverride(s, now);

function releaseLock(s: AppState, fx: Fx, now: number, key: string) {
  let n = 0;
  for (const l of s.locks) if (l.key === key && !l.releasedAt) { l.releasedAt = now; l.reason = 'completed'; n++; }
  if (n) { fx.push({ type: 'blockingChanged' }); fx.push({ type: 'toast', text: 'Done. Your apps are unlocked.', tone: 'good' }); }
}

// ── alarm answers ───────────────────────────────────────────
export function answerAlarm(s: AppState, fx: Fx, now: number, key: string, yes: boolean) {
  const rt = s.alarms[key];
  const today = dateKey(now);
  if (key.startsWith('checkin:')) {
    if (rt) { rt.nextRingAt = now + s.settings.defaultRetryMin * MIN; rt.noCount++; }
    return;
  }
  const e = findEntry(s, key, today);
  if (yes) {
    if (e) setEntryDone(s, fx, now, e, true);
    delete s.alarms[key];
    fx.push({ type: 'toast', text: 'Nice. Logged everywhere.', tone: 'good' });
    return;
  }
  if (!rt) return;
  const retry = e?.alarm?.retryMin ?? s.settings.defaultRetryMin;
  rt.noCount++;
  rt.nextRingAt = now + Math.max(1, retry) * MIN;
  fx.push({ type: 'toast', text: `Okay. I'll ask again in ${retry} min.` });
  if (s.settings.strictMode) {
    rt.strikes++;
    if (rt.strikes >= s.settings.strikeThreshold && !s.locks.some((l) => l.key === key && !l.releasedAt)) {
      const lock: Lock = { id: uid('lock'), key, title: e?.title ?? 'Unfinished item', strikes: rt.strikes, activatedAt: now };
      s.locks.push(lock);
      pushInbox(s, fx, now, { kind: 'lock', title: 'Distraction Lock on', body: `Finish "${lock.title}" to unlock (simulated).` });
      fx.push({ type: 'blockingChanged' });
    } else fx.push({ type: 'toast', text: `Strike ${rt.strikes} of ${s.settings.strikeThreshold}.`, tone: 'warn' });
  }
}

export function startOverride(s: AppState, fx: Fx, now: number, minutes: number, reason?: string) {
  for (const o of s.overrides) if (!o.endedEarlyAt && o.endsAt > now) o.endedEarlyAt = now;
  s.overrides.push({ id: uid('ovr'), startedAt: now, endsAt: now + minutes * MIN, reason });
  fx.push({ type: 'blockingChanged' });
}

/** Keys of alarms ringing right now. */
export function ringing(s: AppState, now: number): string[] {
  return Object.values(s.alarms).filter((a) => a.nextRingAt <= now).sort((a, b) => a.nextRingAt - b.nextRingAt).map((a) => a.key);
}

// ── reconcile ───────────────────────────────────────────────
export function reconcile(s: AppState, now: number, fx: Fx) {
  const today = dateKey(now);
  const entries = agendaFor(s, today, today);

  // Alarms: only today's undone entries; past days never re-ring.
  const live = new Set<string>();
  for (const e of entries) {
    if (!e.alarm?.enabled || e.done || s.sentReminders[`dismissed:${e.key}`]) continue;
    // Morning routine: held until you commit to a start time in the morning check-in.
    const held = morningRingAt(s, e, today);
    if (held === null) continue;
    const ringAt = held ?? at(today, e.alarm.time ?? e.time ?? '09:00');
    if (now < ringAt || (held == null && ringAt < s.createdAt)) continue;
    live.add(e.key);
    const rt = (s.alarms[e.key] ??= { key: e.key, firstRingAt: ringAt, nextRingAt: Math.max(ringAt, now - 1), rings: 0, noCount: 0, strikes: 0 });
    ringOnce(s, fx, now, rt, e.title, e.overdue ? 'Overdue. Did you do it?' : 'Did you do it?');
  }
  // Check-in alarms
  if (s.settings.checkInAlarms) {
    for (const [type, time] of [['morning', s.settings.morningTime], ['night', s.settings.nightTime]] as const) {
      // Doing your morning (or evening) routine counts: no nagging about a check-in after you've clearly started the day.
      const routineDone = s.routines.some((r) => r.category === (type === 'morning' ? 'morning' : 'evening') && s.completions[`routine:${r.id}@${today}`]);
      // Once you're up (you opened the morning check-in), the check-in alarm stops: no pressure while you ease in.
      const done = (type === 'morning' ? s.morning[today]?.completedAt || s.morning[today]?.awakeAt : s.night[today]?.completedAt || morningInProgress(s, today, now)) || routineDone;
      const key = `checkin:${type}@${today}`;
      const ringAt = at(today, time);
      if (done || now < ringAt || ringAt < s.createdAt || !trackerEnabled(s, type) || s.sentReminders[`dismissed:${key}`]) continue;
      live.add(key);
      const rt = (s.alarms[key] ??= { key, firstRingAt: ringAt, nextRingAt: Math.max(ringAt, now - 1), rings: 0, noCount: 0, strikes: 0 });
      ringOnce(s, fx, now, rt, type === 'morning' ? 'Morning check-in' : 'Nightly check-in', type === 'morning' ? 'Time to plan your day.' : 'Time to close out the day.');
    }
  }
  // Drop alarms that are done, from another day, or whose alarm was switched off.
  for (const k of Object.keys(s.alarms)) if (!live.has(k)) delete s.alarms[k];

  oneShotReminders(s, fx, now, today);
  startOfDayNudges(s, fx, now, today);

  for (const o of s.overrides) if (!o.noted && !o.endedEarlyAt && now >= o.endsAt) {
    o.noted = true;
    if (s.settings.strictMode && activeLocks(s).length) pushInbox(s, fx, now, { kind: 'lock', title: 'Override ended', body: 'Restrictions are back on (simulated).' });
    fx.push({ type: 'blockingChanged' });
  }

  const f = s.focus.active;
  if (f && !f.pausedAt) {
    const elapsed = now - f.startedAt - f.pausedTotalMs;
    if (elapsed >= f.plannedMin * MIN) {
      f.endedAt = f.startedAt + f.pausedTotalMs + f.plannedMin * MIN; f.prompt = null;
      s.focus.history.push(f); s.focus.active = null;
      fx.push({ type: 'toast', text: `Focus session done: ${f.plannedMin} minutes.`, tone: 'good' });
      fx.push({ type: 'notify', title: 'Focus session done', body: f.label, tag: 'focus' });
    } else if (!f.prompt && now >= f.nextCheckInAt) {
      const prompts = ['Still working?', 'What are you doing right now?', 'What’s the next small step?'];
      f.prompt = prompts[Math.floor(elapsed / MIN) % prompts.length];
      fx.push({ type: 'vibrate', pattern: [60] });
    }
  }
}

/** Start of day: the gentle “remind me later” nudge, and “time to start” at the committed time. Never strikes. */
function startOfDayNudges(s: AppState, fx: Fx, now: number, today: string) {
  const p = s.morning[today]; if (!p) return;
  const done = morningRoutineDone(s, today);
  // Latest start: up for N hours without committing, so the routine starts anyway (accountability applies from here).
  const latest = latestStartAt(s, today);
  if (latest && !p.committedAt && !done && now >= latest) {
    p.committedAt = now; p.routineAt = now; p.autoStarted = true; p.nudgeAt = undefined;
    once(s, `daystart:go@${today}:${now}`, now);
    pushInbox(s, fx, now, { kind: 'alarm', title: 'Time to get moving ☀️', body: `You’ve been up ${latestHours(s)}h, so your morning routine starts now.`, route: { view: 'tracker', cat: 'routines', tracker: 'routines' } });
    fx.push({ type: 'vibrate', pattern: [80, 60, 80, 60, 80] });
    return;
  }
  // Still with me? Opened the check-in, then nothing for a while: one soft nudge per quiet stretch.
  if (p.awakeAt && !p.committedAt && !done && !(p.nudgeAt && p.nudgeAt > now)) {
    const last = lastDayStartActivity(p);
    if (now - last >= STILL_THERE_MIN * MIN && once(s, `daystart:still@${today}:${last}`, now))
      pushInbox(s, fx, now, { kind: 'checkin', title: 'Still with me? 👀', body: p.briefedAt ? 'Let’s pick up your morning where we left off.' : 'Your morning check-in is waiting. No pressure, just checking you didn’t drift off.', route: { view: 'home' } });
  }
  if (p.nudgeAt && !p.committedAt && now >= p.nudgeAt && once(s, `daystart:nudge@${today}:${p.nudgeAt}`, now))
    pushInbox(s, fx, now, { kind: 'checkin', title: 'Ready when you are', body: p.plannedAt || p.planSkipped ? 'Your day’s planned. Want to pick a start time for your morning routine?' : 'Want to finish planning your day?', route: { view: 'home' } });
  if (p.committedAt && p.routineAt && now >= p.routineAt && !morningRoutineDone(s, today) && once(s, `daystart:go@${today}:${p.routineAt}`, now)) {
    pushInbox(s, fx, now, { kind: 'alarm', title: 'Time to get moving ☀️', body: 'Your morning routine starts now.', route: { view: 'tracker', cat: 'routines', tracker: 'routines' } });
    fx.push({ type: 'vibrate', pattern: [80, 60, 80] });
  }
}

/** “Remind me in…”: push the next ring out without counting it as a “No”. */
export function snoozeAlarm(s: AppState, fx: Fx, now: number, key: string, minutes: number) {
  const rt = s.alarms[key]; if (!rt) return;
  rt.nextRingAt = now + minutes * MIN;
  fx.push({ type: 'toast', text: minutes >= 60 ? `Okay, I’ll ask again in ${minutes / 60} hour${minutes > 60 ? 's' : ''}.` : `Okay, I’ll ask again in ${minutes} min.` });
}
/** “Not today”: this alarm stays quiet until tomorrow. The item itself isn’t marked done. */
export function dismissAlarmToday(s: AppState, fx: Fx, now: number, key: string) {
  s.sentReminders[`dismissed:${key}`] = now;
  delete s.alarms[key];
  fx.push({ type: 'toast', text: 'Okay, no more reminders for this today.' });
}

function ringOnce(s: AppState, fx: Fx, now: number, rt: AppState['alarms'][string], title: string, body: string) {
  if (rt.nextRingAt > now || rt.notifiedFor === rt.nextRingAt) return;
  rt.notifiedFor = rt.nextRingAt;
  rt.rings++;
  pushInbox(s, fx, now, { kind: rt.key.startsWith('checkin') ? 'checkin' : 'alarm', title, body }, false);
  if (!quiet(s, now)) {
    fx.push({ type: 'ring', key: rt.key });
    fx.push({ type: 'notify', title, body, tag: `alarm-${rt.key}` });
    if (s.settings.voice) fx.push({ type: 'speak', text: `${title}. ${body}` });
  }
}

const trackerEnabled = (s: AppState, id: string) => s.settings.enabledTrackers[id] !== false;

function once(s: AppState, key: string, now: number) {
  if (s.sentReminders[key]) return false;
  s.sentReminders[key] = now;
  return true;
}

/** Bill, renewal, trial and watering reminders – each fires once. */
function oneShotReminders(s: AppState, fx: Fx, now: number, today: DateKey) {
  const createdDay = dateKey(s.createdAt);
  if (trackerEnabled(s, 'bills')) for (const b of s.bills) {
    if (!b.active) continue;
    const lead = b.remindDaysBefore ?? s.settings.billRemindDays;
    for (const d of occurrences(b.schedule, today, addDays(today, lead))) {
      if (billPaidFor(b, d) >= b.amount - 0.005 || d < createdDay) continue;
      const soon = d === today ? 'due today' : `due ${fmtDate(d)}`;
      if (once(s, `bill:${b.id}@${d}:${d === today ? 'due' : 'soon'}`, now))
        pushInbox(s, fx, now, { kind: 'bill', title: `${b.name} ${soon}`, body: `${b.amount.toFixed(2)} ${s.finance.currency}${b.autopay ? ' (autopay)' : ''}`, route: { view: 'tracker', cat: 'wallet', tracker: 'bills', param: b.id } });
    }
  }
  if (trackerEnabled(s, 'subscriptions')) for (const sub of s.subscriptions) {
    if (!sub.active) continue;
    for (const d of occurrences(subSchedule(sub), today, addDays(today, sub.remindDaysBefore))) {
      if (once(s, `sub:${sub.id}@${d}`, now))
        pushInbox(s, fx, now, { kind: sub.isTrial ? 'trial' : 'subscription', title: sub.isTrial ? `${sub.name} trial ends ${d === today ? 'today' : fmtDate(d)}` : `${sub.name} renews ${d === today ? 'today' : fmtDate(d)}`, body: sub.isTrial ? 'Cancel before then if you don’t want to be charged.' : `${sub.cost.toFixed(2)} ${s.finance.currency}`, route: { view: 'tracker', cat: 'wallet', tracker: 'subscriptions', param: sub.id } });
    }
  }
  // Events with planning details: progressive reminders (get ready, leave, arrive…), each once.
  for (const { ev, plan } of plansTouching(s, today)) {
    if (s.completions[`event:${ev.id}@${plan.date}`]) continue;
    for (const n of stageNotes(s, ev, plan)) {
      if (now < n.at || now > n.until || (!n.alarm && quiet(s, now)) || !once(s, n.key, now)) continue;
      pushInbox(s, fx, now, { kind: n.alarm ? 'alarm' : 'info', title: n.title, body: n.body, route: { view: 'tracker', cat: 'planning', tracker: 'events', param: ev.id } });
      if (n.alarm) fx.push({ type: 'vibrate', pattern: [120, 80, 120] });
    }
    // A ride where you're a passenger: offer Kill Time ideas (never while driving, cycling or walking).
    if (s.settings.killTimeSuggest !== false && plan.leave != null && plan.travelMin && plan.travelMin >= 15 && isPassenger(ev.transport) && s.tasks.some((t) => t.kt?.on && !t.kt.removed)
      && now >= plan.leave && now < plan.arrive && once(s, `ktride:${ev.id}@${plan.date}`, now))
      pushInbox(s, fx, now, { kind: 'info', title: `About ${plan.travelMin} min on the way`, body: 'Want something to do on the ride? Or just chill.', route: { view: 'tracker', cat: 'planning', tracker: 'killtime', param: `commute:${plan.travelMin}` } });
  }
  if (trackerEnabled(s, 'plants')) for (const p of s.plants) {
    const due = plantDueDate(p);
    if (due <= today && once(s, `plant:${p.id}@${due}`, now))
      pushInbox(s, fx, now, { kind: 'plant', title: `${p.name} is thirsty`, body: due < today ? 'Watering is overdue.' : 'Watering day.', route: { view: 'tracker', cat: 'plant', tracker: 'plants', param: p.id } });
  }
  if (!s.settings.checkInAlarms) for (const [type, time] of [['morning', s.settings.morningTime], ['night', s.settings.nightTime]] as const) {
    if (now >= at(today, time) && at(today, time) >= s.createdAt && !(type === 'morning' ? s.morning[today]?.completedAt : s.night[today]?.completedAt) && once(s, `checkin:${type}@${today}`, now))
      pushInbox(s, fx, now, { kind: 'checkin', title: type === 'morning' ? 'Morning check-in' : 'Nightly check-in', body: 'Ready when you are.', route: { view: 'tracker', cat: 'routines', tracker: type } });
  }
  // Trim old dedupe keys (> 120 days)
  const cutoff = now - 120 * 86_400_000;
  for (const [k, t] of Object.entries(s.sentReminders)) if (t < cutoff) delete s.sentReminders[k];
}
