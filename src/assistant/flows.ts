// ─────────────────────────────────────────────────────────────
// Conversation flows on top of the engine: commands ("I just woke up",
// "I have 45 minutes", "help me plan tomorrow", "help me do laundry",
// "set up my budget"), conversational setup, assistance-level commands,
// proactive suggestions and section-aware help. All rule-based; every
// change goes through the central commands or store actions.
// ─────────────────────────────────────────────────────────────
import type { AppState, AssistLevel, DateKey, HHMM, Task } from '../core/types';
import { act, getState, now as clock } from '../store/store';
import * as A from '../core/actions';
import { YEAR_CHECKIN, yearCheckIn } from './yearChat';
import * as C from '../core/commands';
import { addDays, dateKey, fmtTime, fromMin, hhmm, toMin } from '../core/time';
import { agendaFor } from '../core/agenda';
import { uid } from '../core/ids';
import { io, startMorning, startNight, whatsLeft, pickTop3, send, isCtl, type Option, type Ctl } from './engine';
import { takeDate, takeRange, takeTime, takeMoney, breakdown } from './parse';
import { say as voice, pick } from './voice';
import { LEVELS, AREAS, levelOf, setLevel, pauseFor, isQuiet, markShown, assistOf } from './levels';
import { suggestions, maxShown, type Suggestion } from './proactive';
import { findTemplate, startGuidedSession } from '../features/guided/session';
import { freeWindows } from '../features/freeTime';
import { setModulePref, setSimplicity, setPrefs, TRACKER_MODULE } from '../personal';
import { reflect, reflectable, interviewMedia } from './reflect';
import { GOAL_RE, looksLikeGoal, goalChat } from './goalChat';
import { accomplish, saveGoal } from '../features/goals/model';
import { addFeedback } from '../features/feedback';
import { RECAP_Q, setPeriod, monthKey } from '../features/periods';
import { bestMatches } from './parse';
import { ACCOUNTABILITY, PLANNING_OPTS, GAME_OPTS } from '../personal/Onboarding';

const S = () => getState();
const today = () => dateKey(clock());
const fmt = (t: HHMM) => fmtTime(t, S().settings.timeFormat);
const choice = (options: Option[]) => ({ kind: 'choice' as const, options });
const opt = (label: string, value = label) => ({ label, value });
const isDone = (s: AppState, t: Task) => Object.keys(s.completions).some((k) => k.startsWith(`task:${t.id}@`));
const openTasks = (s: AppState) => s.tasks.filter((t) => !t.sample && !isDone(s, t) && (!t.repeat || t.repeat.kind === 'none'));
const go = (cat: string, tracker: string) => act(A.go, { view: 'tracker', cat: cat as never, tracker });
const enableTracker = (id: string) => { const mod = TRACKER_MODULE[id]; if (mod) setModulePref(mod, { enabled: true }); act(A.toggleTracker, id, true); };

// ── routing ─────────────────────────────────────────────────
export async function routeCommand(body: string): Promise<boolean> {
  const b = body.trim().replace(/[.!]+$/, '');
  let m: RegExpMatchArray | null;
  if (/^(?:i (?:just )?woke up|just woke up|i'?m (?:up|awake)|woke up|good morning)\b/i.test(b)) { await startMorning(); return true; }
  if (/^(?:i'?m going to bed|going to bed|good ?night|bed ?time|night night)\b/i.test(b)) { await startNight(); return true; }
  if (/^(?:what'?s (?:left|next|on)(?: for me)?(?: to do)?(?: today)?|what do i (?:have|need to do|still have)(?: left)?(?: to do)?(?: today)?|what else)\??$/i.test(b)) { whatsLeft(); return true; }
  if ((m = b.match(/\b(?:i (?:have|'ve got|got)|i've|got|have)\s+(?:like\s+|about\s+)?(\d+|an?|half an?|one|two|three)\s*(?:-\s*)?(min(?:ute)?s?|hours?|hrs?|h)\b(?:\s+(?:free|spare|to kill|before))?/i)) && /free|spare|kill|got|have/i.test(b)) { await freeTime(toMinutes(m[1], m[2])); return true; }
  if ((m = b.match(/^(?:can you )?(?:help me )?plan (my day|today|tomorrow|the day|my week|the week|(?:mon|tues|wednes|thurs|fri|satur|sun)day)\b/i))) { await planDay(m[1]); return true; }
  if (/^(?:i'?m |im |i feel |feeling )?(?:so |really |kinda )?(?:overwhelmed|stressed|drowning|frozen|paralysed|paralyzed)\b|^(?:too much|where do i (?:even )?start|i can'?t do this|everything is too much)/i.test(b)) { await overwhelmed(); return true; }
  if ((m = b.match(/^(bug|note|test note|idea|feedback|flaw|edit|fix)\s*[:\-–]\s*(.{2,})$/i))) {
    const kind = /bug|flaw|fix/i.test(m[1]) ? 'bug' : /idea|edit/i.test(m[1]) ? 'idea' : 'observation';
    const [prob, sol] = m[2].split(/\s*(?:[.;,]\s*)?\b(?:fix|solution|maybe fix|could fix)\s*[:\-–]\s*/i);
    const f = addFeedback(prob, kind as never, 'medium', undefined, sol ? { has: 'yes', text: sol } : undefined);
    io.receipt([io.line(`📝 Saved to your test notes${kind !== 'observation' ? ` (${kind})` : ''}`, () => act((s: AppState) => { s.feedback = s.feedback?.filter((x) => x.id !== f.id); }))]);
    return true;
  }
  if (/^(?:monthly reset|plan (?:my|this|next|the) month|month plan)$/i.test(b)) { go('planning', 'month'); io.say('Here’s your monthly reset. I’ve pulled in what’s already planned.'); return true; }
  if (/^(?:monthly (?:recap|reflection|review)|month in review|end of (?:the )?month)$/i.test(b)) { await recapChat('month'); return true; }
  if (/^(?:year(?:ly)? (?:recap|reflection|review)|year in review|end of (?:the )?year)$/i.test(b)) { await recapChat('year'); return true; }
  if (YEAR_CHECKIN.test(b)) { await yearCheckIn(); return true; }
  if (/^(?:new year(?:'s)? plan|plan (?:my|next|this|the) year|year plan|new year planning)$/i.test(b)) { go('planning', 'year'); io.say('Your year plan. Fill in what helps, skip the rest.'); return true; }
  if (/^(?:bingo|my bingo(?: card)?|make a bingo card)$/i.test(b)) { go('planning', 'bingo'); return true; }
  if (/^(?:archive|my archive|memories|life archive|scrapbook)$/i.test(b)) { go('bookshelf', 'archive'); return true; }
  if (/^(?:tour|take the tour|show me around|give me a tour|room tour)$/i.test(b)) { const { startTour } = await import('../ui/Tour'); window.dispatchEvent(new Event('neurotica:close-assistant')); setTimeout(startTour, 400); return true; }
  if (/^(?:what else do i need to set ?up|help me finish setting up(?: neurotica)?|what (?:information|info) am i missing|what haven'?t i (?:set up|configured)(?: yet)?|give me something quick to set ?up|let'?s (?:work on|finish) (?:my )?setup|make neurotica (?:mine|yours)|setup (?:jobs|activities|bits))\??$/i.test(b)) { const { setupChat } = await import('./ktChat'); setupChat(/quick/i.test(b) ? 5 : undefined); return true; }
  if ((m = b.match(/^(?:let'?s|help me) (?:work on|personali[sz]e|organi[sz]e) my (closet|wardrobe|planner|money|finances|bills|books|plants|routines|goals|skincare)\b/i))) { const { setupChat } = await import('./ktChat'); setupChat(undefined, m[1]); return true; }
  if (/^(?:weekly reset|reset my week|let'?s do (?:the|my) weekly reset|sunday reset)$/i.test(b)) { await weeklyChat(); return true; }
  if (/^(?:set me up|set up neurotica|start (?:the )?setup|onboarding|get me started|help me set up (?:my life|everything|the app|neurotica))$/i.test(b)) { await startSetup(); return true; }
  if ((m = b.match(/^(?:(?:can you )?help me |i want to |i need to |let'?s |i'?d like to )?(?:set ?up|start(?: doing| tracking)?|get started (?:with|on)|organi[sz]e|track|make|build)\s+(?:a |an |my |some )?(budget|money|finances?|spending|bills?|skin ?care(?: routine)?|plants?|plant care|meds|medications?|pills|pets?|habits?|morning routine|night routine|evening routine|bedtime routine|routines?|water|hydration|laundry|closet|wardrobe)\b/i))) { await wizard(m[1]); return true; }
  if ((m = b.match(/^(?:can you )?(?:help me|walk me through|guide me through|do it with me|body ?double(?: me)?(?: for| with| while i)?|let'?s do|keep me company while i|stay with me while i)\s*:?\s*(?:do |with |through |get |)?(?:the |my )?(.{3,})$/i)) && !/^(?:plan|set ?up|prioriti|decide|remember|think|understand|figure out)/i.test(m[1])) { await guided(m[1]); return true; }
  if ((m = b.match(/^(?:interview me about|review|let'?s talk about|rate)\s+(?:the |my )?(.{2,})$/i))) {
    const q = m[1].replace(/[?.!]+$/, ''); const s = S();
    const bk = bestMatches(q, s.books, (x) => x.title, 0.6)[0]; const mv = bestMatches(q, s.movies, (x) => x.title, 0.6)[0];
    if (bk || mv) { await interviewMedia(bk ? { coll: 'books', id: bk.id } : { coll: 'movies', id: mv!.id }, depthPref()); return true; }
  }
  if ((m = b.match(/^(?:reflect on|tell you about|let me tell you about|i want to remember)\s+(.{2,})$/i))) {
    const q = m[1].replace(/[?.!]+$/, ''); const s = S();
    const ev = bestMatches(q, s.events, (x) => x.title, 0.5)[0];
    if (ev) { io.setMode('wizard'); await reflect({ kind: 'event', id: ev.id, date: ev.schedule.start, title: ev.title }); io.idle(); return true; }
    if (/today|my day/i.test(q)) { io.setMode('wizard'); await reflect({ kind: 'day', id: today(), date: today(), title: 'Today' }); io.idle(); return true; }
  }
  if ((m = b.match(GOAL_RE)) && looksLikeGoal(m[1], b)) { io.setMode('wizard'); try { await goalChat(m[1]); } finally { io.idle(); } return true; }
  if (/^(?:give me |i (?:deserve|earned) )?(?:a )?trophy(?: for)?\b|^i (?:finished|completed|reached|hit|smashed) (?:a |my |one of my )?goals?\b/i.test(b)) { await trophyChat(b); return true; }
  if (/\bmicromanage me\b/i.test(b)) { setLevel(5); io.say(`Level 5: Micromanage me. ${LEVELS[4].desc} Say “back off” any time.`); return true; }
  if ((m = b.match(/^(?:leave me alone|stop (?:bugging|nagging|reminding) me|be quiet|shh+|quiet|pause(?: the assistant)?|do not disturb|dnd)(?: for (\d+|an?|half an?) ?(min(?:ute)?s?|hours?|h))?(?: please)?$/i))) { const mins = m[1] ? toMinutes(m[1], m[2]) : 120; pauseFor(mins); io.say(`Okay, I’ll stay quiet for ${mins >= 60 ? `${Math.round(mins / 60 * 10) / 10} hour${mins > 60 ? 's' : ''}` : `${mins} minutes`}. I’ll still answer if you talk to me. Say “I’m back” to undo.`); return true; }
  if (/^(?:i'?m back|unpause|resume|you can talk again)$/i.test(b)) { pauseFor(null); io.say(pick(['Welcome back! 👋', 'Hi again! I’m here.'])); return true; }
  if (/\b(?:be )?(?:more (?:involved|hands.?on|pushy|strict)|check (?:on|in with) me more|push me more)\b/i.test(b)) { const l = Math.min(5, levelOf() + 1) as AssistLevel; setLevel(l); io.say(`Turned it up to level ${l}: ${LEVELS[l - 1].name}. ${LEVELS[l - 1].desc}`); return true; }
  if (/\b(?:less (?:involved|pushy|strict)|back off|check (?:on|in with) me less|too (?:much|pushy|naggy))\b/i.test(b)) { const l = Math.max(1, levelOf() - 1) as AssistLevel; setLevel(l); io.say(`Turned it down to level ${l}: ${LEVELS[l - 1].name}. ${LEVELS[l - 1].desc}`); return true; }
  if (/^(?:how involved|assistance level|assistant settings|change (?:your|the assistant'?s?) level)/i.test(b)) { go('phone', 'assistant'); io.say('Opened Assistant settings. You can set one level for everything, or different levels per area.'); return true; }
  return false;
}

function toMinutes(n: string, unit: string) {
  const num = /^half/i.test(n) ? 0.5 : /^(an?|one)$/i.test(n) ? 1 : /^two$/i.test(n) ? 2 : /^three$/i.test(n) ? 3 : Number(n);
  return Math.round(/^h/i.test(unit) ? num * 60 : num);
}

// ── "I have 45 minutes free" ────────────────────────────────
async function freeTime(min: number) {
  const s = S(); const t = today();
  const cands = openTasks(s).filter((x) => (x.estMin ?? 30) <= min)
    .map((x) => ({ x, score: (x.due && x.due < t ? 100 : 0) + (x.due === t ? 60 : 0) + (x.plan?.date === t ? 40 : 0) + (x.priority === 'high' ? 30 : x.priority === 'medium' ? 10 : 0) + ((x.postponed ?? 0) * 5) }))
    .sort((a, b) => b.score - a.score).slice(0, 4).map((r) => r.x);
  if (!cands.length) {
    io.say(`Nothing on your list fits in ${min} minutes. Some ideas: a ${min >= 20 ? 'quick tidy' : '5-minute reset'}, a glass of water, or get ahead on tomorrow.`);
    const a = await io.ask('Want to do something with me?', choice([opt('Tidy my room', 'tidy room'), opt('Do the dishes', 'dishes'), opt('No thanks', 'no')]));
    if (a && a !== 'no') await guided(String(a));
    return;
  }
  io.say(`${min} minutes! Here’s what fits:\n${cands.map((x, i) => `${i + 1}. ${x.title}${x.estMin ? ` (~${x.estMin}m)` : ''}`).join('\n')}`);
  const a = await io.ask('Want to start one?', choice([...cands.slice(0, 3).map((x) => opt(x.title, x.id)), opt('Not now', 'no')]));
  const task = cands.find((x) => x.id === a); if (!task) return;
  const how = await io.ask(`Starting “${task.title}”. How?`, choice([opt('Do it with me (step by step)', 'guide'), opt(`Just set a ${Math.min(min, task.estMin ?? 25)}-minute timer`, 'timer'), opt('I’ve got it', 'go')]));
  if (how === 'guide') startTaskSession(task);
  else if (how === 'timer') { act(A.startFocus, task.title, Math.min(min, task.estMin ?? 25)); io.say('Timer’s running. Go go go! 🏃'); }
  else io.say(pick(['You’ve got this!', 'Go get it! ✨', 'Off you go! Tell me when it’s done.']));
}

export function startTaskSession(task: Task) {
  const tpl = findTemplate(task.title);
  const steps = task.subtasks?.filter((x) => !x.done).length ? task.subtasks.filter((x) => !x.done).map((x) => ({ title: x.title })) : undefined;
  startGuidedSession(tpl && !steps ? { template: tpl, taskId: task.id } : { name: task.title, steps: steps ?? breakdown(task.title).map((x) => ({ title: x })), taskId: task.id });
}

// ── "help me do laundry" ────────────────────────────────────
async function guided(what: string) {
  const q = what.replace(/[?.!]+$/, '').trim();
  const task = openTasks(S()).find((t) => t.title.toLowerCase().includes(q.toLowerCase()) || q.toLowerCase().includes(t.title.toLowerCase()));
  const tpl = findTemplate(q);
  if (tpl) { startGuidedSession({ template: tpl, taskId: task?.id }); io.say(`Let’s do “${tpl.name}” together. ${tpl.steps.length} steps, one at a time. Tap “I’m stuck” whenever.`); return; }
  if (task) { startTaskSession(task); io.say(`Okay! Walking you through “${task.title}”.`); return; }
  const a = await io.ask(`I don’t have steps for “${q}” yet. Shall I use simple steps, or do you want to write your own?`, choice([opt('Simple steps', 'simple'), opt('I’ll write them', 'own'), opt('Never mind', 'no')]));
  if (a === 'simple') startGuidedSession({ name: q[0].toUpperCase() + q.slice(1), steps: breakdown(q).map((x) => ({ title: x })) });
  else if (a === 'own') { const t = await io.ask('Type the steps, separated by commas or new lines.', { kind: 'text', placeholder: 'e.g. find the form, fill it in, post it' }); if (typeof t === 'string' && t.trim()) startGuidedSession({ name: q[0].toUpperCase() + q.slice(1), steps: t.split(/\n|,|;/).map((x) => x.trim()).filter(Boolean).map((x) => ({ title: x[0].toUpperCase() + x.slice(1) })) }); }
}

// ── "help me plan tomorrow" ─────────────────────────────────
async function planDay(word: string) {
  const t = today();
  const date: DateKey = /tomorrow/i.test(word) ? addDays(t, 1) : /today|my day|the day/i.test(word) ? t : takeDate(word, t).date ?? t;
  if (/week/i.test(word)) { await weeklyChat(); return; }
  io.setMode('plan');
  const s = S(); const label = date === t ? 'today' : date === addDays(t, 1) ? 'tomorrow' : date;
  const fixed = agendaFor(s, date, t).filter((e) => e.time && (e.src === 'event' || e.src === 'routine' || e.src === 'bill'));
  io.say(fixed.length ? `Here’s what’s fixed ${label}:\n${fixed.map((e) => `• ${fmt(e.time!)} ${e.title}`).join('\n')}` : `Nothing fixed ${label} yet. Blank page!`);
  await io.ask(`Anything else happening ${label}? Appointments, plans, things you must do.`, { kind: 'text', placeholder: 'e.g. gym at 6, call the bank', skipLabel: 'Nope' }).then(async (a) => { if (typeof a === 'string' && a.trim()) await send(a); });
  const pool = openTasks(S()).filter((x) => !x.plan || x.plan.date !== date).sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999')).slice(0, 10);
  let chosen: Task[] = [];
  if (pool.length) {
    const a = await io.ask(`Which of these should happen ${label}? (Pick a few, not everything.)`, { kind: 'multi', options: pool.map((x) => ({ label: x.title, value: x.id, hint: x.due ? `due ${x.due === t ? 'today' : x.due}` : undefined })), doneLabel: 'These' });
    chosen = pool.filter((x) => Array.isArray(a) && a.includes(x.id));
  }
  const lines = chosen.map((x) => C.scheduleTask(x.id, date)).filter((r): r is C.Result => r.ok).map((r) => io.line(r.summary, r.undo));
  if (chosen.length) {
    const a = await io.ask('Want me to give them times too, around what’s fixed?', choice([opt('Yes, slot them in', 'yes'), opt('No, just the day', 'no')]));
    if (a === 'yes') {
      const nowMin = date === t ? toMin(hhmm(clock())) : -1;
      const wins = freeWindows(S(), date, toMin(S().settings.morningTime), toMin(S().settings.nightTime), 15, nowMin);
      const placed: string[] = [];
      for (const x of chosen) {
        const dur = x.estMin ?? 30; const w = wins.find(([a2, b2]) => b2 - a2 >= dur); if (!w) break;
        C.scheduleTask(x.id, date, fromMin(w[0]), dur); placed.push(`${fmt(fromMin(w[0]))} ${x.title}`); w[0] += dur + 10;
      }
      if (placed.length) io.say(`Slotted in:\n${placed.join('\n')}${placed.length < chosen.length ? `\n${chosen.length - placed.length} didn’t fit. Maybe that’s a sign? 😅` : ''}`);
    }
  }
  io.receipt(lines);
  io.say(chosen.length ? `${label[0].toUpperCase() + label.slice(1)} is planned ✨` : 'Okay! Nothing extra planned.');
  io.idle();
}

// ── "I'm overwhelmed" ───────────────────────────────────────
async function overwhelmed() {
  io.say(voice('overwhelmed'));
  const a = await io.ask('What would help most right now?', choice([opt('Just tell me ONE thing', 'one'), opt('Move non-urgent stuff to tomorrow', 'move'), opt('Simple mode for today', 'simple'), opt('Do something with me', 'guide')]));
  const s = S(); const t = today();
  if (a === 'one') return pickTop3();
  if (a === 'move') {
    const urgent = (x: Task) => x.due === t || (x.due && x.due < t) || x.priority === 'high';
    const movable = openTasks(s).filter((x) => x.plan?.date === t && !urgent(x));
    if (!movable.length) { io.say('Everything left today is actually due today. Let’s just pick one.'); return pickTop3(); }
    const lines = movable.map((x) => C.rescheduleTask(x.id, addDays(t, 1))).filter((r): r is C.Result => r.ok).map((r) => io.line(r.summary, r.undo));
    io.receipt(lines); io.say(`Moved ${movable.length} thing${movable.length > 1 ? 's' : ''} to tomorrow. Today just got lighter. 🌿`);
    return;
  }
  if (a === 'simple') { setSimplicity('today'); io.say('Simple mode is on until midnight: fewer fields, fewer prompts. Only the essentials.'); return; }
  if (a === 'guide') { const top = openTasks(s).sort((x, y) => (x.due ?? '9999').localeCompare(y.due ?? '9999'))[0]; if (top) { startTaskSession(top); io.say(`Let’s do “${top.title}” together, one tiny step at a time.`); } else await guided('tidy room'); }
}

// ── module setup wizards ────────────────────────────────────
async function wizard(raw: string) {
  const w = raw.toLowerCase();
  io.setMode('wizard');
  try {
    if (/budget|money|financ|spending|bill/.test(w)) await budgetWizard();
    else if (/skin/.test(w)) await skincareWizard();
    else if (/plant/.test(w)) await plantWizard();
    else if (/med|pill/.test(w)) await medWizard();
    else if (/habit/.test(w)) await habitWizard();
    else if (/morning|night|evening|bedtime|routine/.test(w)) await routineWizard(/night|evening|bedtime/.test(w) ? 'evening' : /morning/.test(w) ? 'morning' : undefined);
    else if (/water|hydration/.test(w)) { enableTracker('water'); const a = await io.ask('How many glasses a day are you aiming for?', choice(['6', '8', '10'].map((x) => opt(`${x} glasses`, x)))); if (a) C.updateUserPreferences({ waterGoal: Number(a) }); io.say('Water tracking is on. Tap the water bottle, or tell me “drank a glass”.'); }
    else if (/pet/.test(w)) { enableTracker('pets'); go('pets', 'pets'); io.say('Pets are on! Add your pet here and I’ll remind you about feeding, walks and meds.'); }
    else { const tr = /laundry/.test(w) ? 'laundry' : 'closet'; enableTracker(tr); go('wardrobe', tr); io.say('Switched it on and opened it for you.'); }
  } finally { io.idle(); }
}

async function budgetWizard() {
  enableTracker('transactions'); enableTracker('bills'); enableTracker('budget');
  io.say('Let’s set up your money stuff. Three quick questions, skip any you like.');
  const inc = await io.ask('How much do you usually get paid each payday? (Just a number is fine.)', { kind: 'number', placeholder: 'e.g. 1200', skipLabel: 'Skip' });
  if (inc != null) act(A.updateFinance, { expectedIncome: Number(inc) });
  const bal = await io.ask('And roughly how much do you have available right now?', { kind: 'number', placeholder: 'e.g. 340', skipLabel: 'Skip' });
  if (bal != null) act(A.setBalance, Number(bal));
  const bills = await io.ask('What bills do you pay regularly? Write them like “rent 1200 on the 1st, phone 60 on the 15th”.', { kind: 'text', placeholder: 'rent 1200 on the 1st, phone 60', skipLabel: 'Skip' });
  const lines = [];
  if (typeof bills === 'string') for (const part of bills.split(/,|\n|;| and /)) {
    const p = part.trim(); if (!p) continue;
    const money = takeMoney(p.replace(/\b(\d+(?:\.\d{1,2})?)\b(?!\s*(st|nd|rd|th))/, '$$$1'));
    const day = Number(p.match(/\b(\d{1,2})(?:st|nd|rd|th)\b/)?.[1] ?? 1);
    const name = money.rest.replace(/\bon the\s*\d{1,2}(st|nd|rd|th)?\b/i, '').replace(/\b\d{1,2}(st|nd|rd|th)\b/, '').replace(/\s+/g, ' ').trim();
    if (!name) continue;
    const id = uid('bl');
    act(A.upsert, 'bills', { id, name: name[0].toUpperCase() + name.slice(1), amount: money.amount ?? 0, category: /rent|mortgage/i.test(name) ? 'Housing' : 'Utilities', schedule: { start: today(), rec: { kind: 'monthly', day: Math.min(31, Math.max(1, day)) } }, remindDaysBefore: 2, autopay: false, payments: [], active: true });
    lines.push(io.line(`🧾 ${name} ${money.amount ? `$${money.amount}` : ''} on the ${day}${['th', 'st', 'nd', 'rd'][day % 10 > 3 || Math.floor(day / 10) === 1 ? 0 : day % 10]}`, () => act(A.remove, 'bills', id)));
  }
  io.receipt(lines);
  const lvl = await io.ask('How much help with money do you want from me?', choice(LEVELS.map((l) => opt(`${l.n}. ${l.name}`, String(l.n)))));
  if (lvl) setLevel(Number(lvl) as AssistLevel, 'money');
  io.say('Money is set up ✨ Tell me “spent $12 on lunch” any time and I’ll log it. Bills will remind you 2 days before.');
}

async function skincareWizard() {
  enableTracker('skincare');
  const when = await io.ask('When do you want to do skincare?', choice([opt('Morning and night', 'both'), opt('Just morning', 'am'), opt('Just night', 'pm')]));
  if (!when) return;
  const steps = await io.ask('Which steps? (Start small. Two steps you actually do beat seven you don’t.)', { kind: 'multi', options: ['Cleanser', 'Toner', 'Serum', 'Moisturiser', 'Sunscreen (morning)', 'Eye cream', 'Lip balm'].map((x) => opt(x)), doneLabel: 'These' });
  const list = (Array.isArray(steps) && steps.length ? steps : ['Cleanser', 'Moisturiser']) as string[];
  const lines = [];
  if (when !== 'pm') { const r = C.createRoutine({ name: 'Morning skincare', icon: '🧴', category: 'skincare-am', time: S().settings.morningTime, steps: list.map((x) => x.replace(' (morning)', '')) }); if (r.ok) lines.push(io.line(r.summary, r.undo)); }
  if (when !== 'am') { const r = C.createRoutine({ name: 'Night skincare', icon: '🌙', category: 'skincare-pm', time: fromMin(Math.max(0, toMin(S().settings.nightTime) - 30)), steps: list.filter((x) => !/sunscreen/i.test(x)) }); if (r.ok) lines.push(io.line(r.summary, r.undo)); }
  io.receipt(lines);
  io.say('Your skincare routine is ready ✨ It shows up on your timeline, and the mirror is where you can tweak it or add products.');
}

async function plantWizard() {
  enableTracker('plants');
  const names = await io.ask('What plants do you have? List them, like “monstera, snake plant, basil”.', { kind: 'text', placeholder: 'monstera, snake plant, basil', skipLabel: 'Skip' });
  if (typeof names !== 'string') return;
  const every = await io.ask('Roughly how often do they need water?', choice([opt('Every 2–3 days', '3'), opt('About weekly', '7'), opt('Every 2 weeks', '14'), opt('Not sure', '7')]));
  const lines = names.split(/,|\n| and /).map((x) => x.trim()).filter(Boolean).map((n) => {
    const id = uid('pl'); act(A.upsert, 'plants', { id, name: n[0].toUpperCase() + n.slice(1), waterEveryDays: Number(every ?? 7), log: [], createdOn: today() });
    return io.line(`🪴 ${n}`, () => act(A.remove, 'plants', id));
  });
  io.receipt(lines); io.say('Plants added. I’ll remind you when they’re thirsty. Tell me “watered the plants” and I’ll tick them off.');
}

async function medWizard() {
  enableTracker('meds');
  const name = await io.ask('What’s the medication called? (Add more after.)', { kind: 'text', placeholder: 'Name', skipLabel: 'Skip' });
  if (typeof name !== 'string' || !name.trim()) return;
  const dose = await io.ask('Dose, in your own words?', { kind: 'text', placeholder: 'e.g. 1 tablet', skipLabel: 'Skip' });
  const when = await io.ask('What time do you take it?', { kind: 'text', placeholder: 'e.g. 8am, or 8am and 8pm' });
  const times = typeof when === 'string' ? when.split(/,| and /).map((x) => takeTime(/\d/.test(x) && !/at /i.test(x) ? `at ${x}` : x).time).filter((x): x is HHMM => !!x) : [];
  const id = uid('md');
  act(A.upsert, 'meds', { id, name: name.trim(), dosage: typeof dose === 'string' ? dose : '', times: times.length ? times : [S().settings.morningTime], schedule: { start: today(), rec: { kind: 'daily', every: 1 } }, alarm: { enabled: true, retryMin: S().settings.defaultRetryMin }, active: true });
  io.receipt([io.line(`💊 ${name.trim()} at ${(times.length ? times : [S().settings.morningTime]).map(fmt).join(', ')}`, () => act(A.remove, 'meds', id))]);
  const more = await io.ask('Got another one?', choice([opt('Yes', 'yes'), opt('That’s all', 'no')]));
  if (more === 'yes') await medWizard();
}

async function habitWizard() {
  const a = await io.ask('Which habits? Pick a couple, or type your own after.', { kind: 'multi', options: ['Drink water', 'Read 10 pages', 'Stretch', 'Walk outside', 'Journal', 'No phone in bed', 'Floss'].map((x) => opt(x)), doneLabel: 'These' });
  const lines = (Array.isArray(a) ? a : []).map((n) => C.createHabit({ name: n })).filter((r): r is C.Result => r.ok).map((r) => io.line(r.summary, r.undo));
  io.receipt(lines);
  if (lines.length) io.say('Planted! 🌱 Each habit grows into a fruit plant in your window as you check in.');
}

async function routineWizard(kind?: 'morning' | 'evening') {
  const k = kind ?? ((await io.ask('Which routine?', choice([opt('Morning', 'morning'), opt('Night', 'evening')]))) as 'morning' | 'evening' | null);
  if (!k) return;
  const opts = k === 'morning' ? ['Drink water', 'Brush teeth', 'Wash face', 'Skincare', 'Get dressed', 'Breakfast', 'Take meds', 'Make bed', 'Check today’s plan'] : ['Tidy for 5 min', 'Lay out clothes', 'Brush teeth', 'Skincare', 'Take meds', 'Charge phone', 'Pyjamas on', 'Read', 'Lights off'];
  const steps = await io.ask('Pick the steps (fewer is better):', { kind: 'multi', options: opts.map((x) => opt(x)), doneLabel: 'Make it' });
  const time = await io.ask('What time should it start?', choice((k === 'morning' ? ['06:30', '07:00', '07:30', '08:00', '09:00'] : ['21:00', '21:30', '22:00', '22:30', '23:00']).map((x) => opt(fmt(x), x))));
  const r = C.createRoutine({ name: k === 'morning' ? 'Morning routine' : 'Night routine', icon: k === 'morning' ? '☀️' : '🌙', category: k, time: (time as HHMM) ?? undefined, alarm: levelOf('hygiene') >= 3, steps: (Array.isArray(steps) && steps.length ? steps : opts.slice(0, 3)) as string[] });
  io.receipt(r.ok ? [io.line(r.summary, r.undo)] : []);
}

// ── conversational setup ("set me up") ──────────────────────
// Steps are grouped into sections. Every question has Back, Skip, Save for
// later, Progress and Do something else; answers save as you go, so you can
// leave and come back. "Change something" on the summary opens one section
// with your answers filled in, then returns to the summary.
type Ans = Record<string, string | string[]>;
interface Step { k: string; when?: (a: Ans) => boolean }
const SECTIONS: { id: string; label: string; steps: Step[]; editOnly?: boolean }[] = [
  { id: 'personal', label: 'Personal information', steps: [{ k: 'name' }] },
  { id: 'meter', label: 'Neurometer', steps: [{ k: 'meter' }] },
  { id: 'struggles', label: 'Areas I struggle with', steps: [{ k: 'struggles' }] },
  { id: 'sleep', label: 'Wake-up and bedtime', steps: [{ k: 'wake' }, { k: 'wantWake' }, { k: 'bed' }] },
  { id: 'life', label: 'Lifestyle and schedule', steps: [{ k: 'work' }, { k: 'workDays', when: (x) => ['work', 'school', 'both'].includes(String(x.work)) }, { k: 'workHours', when: (x) => ['work', 'school', 'both'].includes(String(x.work)) }, { k: 'responsibilities' }] },
  { id: 'habits', label: 'Habits and daily reminders', steps: [{ k: 'remember' }] },
  { id: 'morningRoutine', label: 'Morning routine', steps: [{ k: 'morningSteps' }], editOnly: true },
  { id: 'nightRoutine', label: 'Night routine', steps: [{ k: 'nightSteps' }], editOnly: true },
  { id: 'accountability', label: 'Accountability', steps: [{ k: 'firm' }] },
  { id: 'planning', label: 'Planning preferences', steps: [{ k: 'plan' }] },
  { id: 'reminders', label: 'Reminder preferences', steps: [{ k: 'checkinAlarms' }], editOnly: true },
  { id: 'games', label: 'Gamification', steps: [{ k: 'games' }] },
  { id: 'tone', label: 'Communication style', steps: [{ k: 'tone' }], editOnly: true },
  { id: 'involvement', label: 'Neura’s involvement', steps: [{ k: 'level' }] },
];
const MAIN_STEPS = SECTIONS.filter((x) => !x.editOnly).flatMap((x) => x.steps);
const FLOW_CTLS: Ctl[] = ['back', 'later', 'progress', 'other'];
const saveAnswers = (ans: Ans, step: number) => act((s: AppState) => { const a = (s.assist ??= { level: 2, byArea: {}, muted: [], shown: {} }); a.onboarding = { ...(a.onboarding ?? { answers: {} }), step, answers: { ...ans } }; });
const listOf = (ans: Ans, k: string) => (Array.isArray(ans[k]) ? (ans[k] as string[]) : []);
const strOf = (ans: Ans, k: string) => (typeof ans[k] === 'string' ? (ans[k] as string) : undefined);

function morningStepsFor(ans: Ans) {
  if (Array.isArray(ans.morningSteps) && ans.morningSteps.length) return ans.morningSteps as string[];
  const r = listOf(ans, 'remember'), st = listOf(ans, 'struggles');
  return ['Drink water', ...(r.includes('Brush teeth') || st.includes('Hygiene') ? ['Brush teeth', 'Wash face'] : []), ...(r.includes('Take meds') ? ['Take meds'] : []), ...(r.includes('Skincare') ? ['Skincare'] : []), 'Get dressed', 'Check today’s plan'];
}
function nightStepsFor(ans: Ans) {
  if (Array.isArray(ans.nightSteps) && ans.nightSteps.length) return ans.nightSteps as string[];
  const r = listOf(ans, 'remember'), st = listOf(ans, 'struggles');
  return [...(st.includes('Keeping my space clean') || r.includes('Tidy up') ? ['Tidy for 5 minutes'] : []), 'Lay out tomorrow’s clothes', 'Brush teeth', ...(r.includes('Take meds') ? ['Take meds'] : []), 'Phone on charge'];
}

/** Ask one step. Returns the answer, null (skipped), or a control token. */
async function askStep(k: string, ans: Ans, controls: Ctl[]): Promise<string | string[] | null> {
  const c = { controls };
  const cur = strOf(ans, k);
  const ch = (q: string, options: Option[]) => io.ask(q, { kind: 'choice', options, current: cur, ...c });
  const multi = (q: string, options: Option[], doneLabel: string, selected = listOf(ans, k)) => io.ask(q, { kind: 'multi', options, doneLabel, selected, ...c });
  const nm = strOf(ans, 'name');
  switch (k) {
    case 'name': return io.ask('What should I call you?', { kind: 'text', placeholder: 'Your name or nickname', skipLabel: 'Skip', value: cur ?? S().settings.name ?? '', ...c });
    case 'meter': return io.ask(`How neurotic are we? ♡ This is how much detail you see everywhere. Tap a number to preview it.`, { kind: 'dial', value: Number(cur ?? 2), ...c });
    case 'struggles': return multi(`${nm && !cur && !listOf(ans, k).length ? `Nice to meet you, ${nm}! ` : ''}What are you struggling with most? Pick any.`, ['Remembering things', 'Getting started', 'Mornings', 'Keeping my space clean', 'Money', 'Hygiene', 'Deadlines', 'Sleep', 'Taking meds', 'Eating regularly'].map((x) => opt(x)), 'That’s me');
    case 'wake': return ch('What time do you usually wake up?', ['06:00', '07:00', '08:00', '09:00', '10:00', '11:00'].map((x) => opt(fmt(x), x)));
    case 'wantWake': return ch('And what time would you LIKE to wake up?', [opt('Same, that’s fine', String(ans.wake ?? '08:00')), ...['06:00', '06:30', '07:00', '07:30', '08:00', '09:00'].map((x) => opt(fmt(x), x))]);
    case 'bed': return ch('When do you want to start winding down for bed?', ['21:00', '21:30', '22:00', '22:30', '23:00', '23:30', '00:00'].map((x) => opt(fmt(x), x)));
    case 'work': return ch('Do you work or go to school?', [opt('Work', 'work'), opt('School', 'school'), opt('Both', 'both'), opt('Neither right now', 'none')]);
    case 'workDays': return multi(`Which days do you usually ${ans.work === 'school' ? 'have school' : 'work'}?`, ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((x, j) => opt(x, String((j + 1) % 7))), 'Those days');
    case 'workHours': return io.ask('What hours, usually? (e.g. 9 to 5)', { kind: 'text', placeholder: '9 to 5', skipLabel: 'It changes', value: cur ?? '', ...c });
    case 'responsibilities': return multi('What do you regularly look after? I’ll switch on just those parts.', ['Pets', 'Plants', 'Meds', 'Bills', 'Cooking', 'Laundry', 'Groceries', 'Skincare', 'Workouts'].map((x) => opt(x)), 'That’s it');
    case 'remember': return multi('What would you like help remembering every day?', ['Drink water', 'Take meds', 'Brush teeth', 'Eat meals', 'Skincare', 'Bills due', 'Tidy up'].map((x) => opt(x)), 'Those');
    case 'morningSteps': { const base = morningStepsFor(ans); const all = [...new Set([...base, 'Drink water', 'Brush teeth', 'Wash face', 'Take meds', 'Skincare', 'Shower', 'Make bed', 'Breakfast', 'Get dressed', 'Stretch', 'Check today’s plan'])]; return multi('Which steps go in your morning routine? (You can add your own later in Routines.)', all.map((x) => opt(x)), 'Save', base); }
    case 'nightSteps': { const base = nightStepsFor(ans); const all = [...new Set([...base, 'Tidy for 5 minutes', 'Lay out tomorrow’s clothes', 'Brush teeth', 'Take meds', 'Skincare', 'Shower', 'Phone on charge', 'Plan tomorrow', 'Read'])]; return multi('Which steps go in your night routine?', all.map((x) => opt(x)), 'Save', base); }
    case 'firm': return ch('When you miss something, how firm should I be?', ACCOUNTABILITY.map((o) => ({ label: o.label, value: String(o.value), hint: o.hint })));
    case 'plan': return ch('How do you like to plan?', PLANNING_OPTS.map((o) => ({ label: o.label, value: o.value, hint: o.hint })));
    case 'checkinAlarms': return ch('Should your morning and night check-ins ring like alarms?', [opt('Yes, ring', 'yes'), opt('Just a quiet reminder', 'no')]);
    case 'games': return ch('Games and rewards: coins, the garden, little quests?', GAME_OPTS.map((o) => ({ label: o.label, value: o.value, hint: o.hint })));
    case 'tone': return ch('How should I talk to you?', [opt('Calm', 'calm'), opt('Cheerful', 'cheerful'), opt('Hype me up', 'hype')]);
    case 'level': return ch('How involved should I be?', LEVELS.map((l) => ({ label: `${l.n}. ${l.name}`, value: String(l.n), hint: l.short })));
  }
  return null;
}

/** Apply answers that take effect straight away (so the preview matches). */
function applyNow(k: string, v: string | string[]) {
  if (k === 'name' && typeof v === 'string' && v.trim()) C.updateUserPreferences({ name: v.trim() });
  if (k === 'meter' && typeof v === 'string') setPrefs({ defaultDetailLevel: Number(v) as never });
  if (k === 'tone' && typeof v === 'string') act(A.updateSettings, { assistTone: v as never });
}

function showProgress(ans: Ans, i: number) {
  const steps = MAIN_STEPS.filter((x) => !x.when || x.when(ans));
  const done = SECTIONS.filter((x) => !x.editOnly).map((x) => `${x.steps.every((y) => (y.when && !y.when(ans)) || ans[y.k] !== undefined) ? '✅' : '⬜'} ${x.label}`);
  io.say(`You’re ${Math.min(i, steps.length)} of ${steps.length} questions in.\n${done.join('\n')}`);
}

/** Run some steps. Returns 'done', 'later', 'cancel' or 'restart'. Back steps within the list. */
async function runSteps(steps: Step[], ans: Ans, from: number, opts: { controls: Ctl[]; save?: boolean; saveFrom?: number }): Promise<'done' | 'later' | 'cancel' | 'restart' | 'summary'> {
  let i = from;
  const hist: number[] = [];
  while (i < steps.length) {
    const st = steps[i];
    if (st.when && !st.when(ans)) { i++; continue; }
    const ctls = opts.controls.filter((x) => x !== 'back' || hist.length > 0 || i > 0);
    const a = await askStep(st.k, ans, ctls);
    if (a === null && io.mode() !== 'setup') return 'cancel';
    if (isCtl(a, 'back')) { i = hist.length ? hist.pop()! : Math.max(0, i - 1); continue; }
    if (isCtl(a, 'later')) { if (opts.save) saveAnswers(ans, (opts.saveFrom ?? 0) + i); return 'later'; }
    if (isCtl(a, 'restart')) return 'restart';
    if (isCtl(a, 'summary')) return 'summary';
    if (isCtl(a, 'progress')) { showProgress(ans, i); continue; }
    if (a !== null) { ans[st.k] = a; applyNow(st.k, a); }
    hist.push(i); i++;
    if (opts.save) saveAnswers(ans, (opts.saveFrom ?? 0) + i);
  }
  return 'done';
}

export async function startSetup() {
  io.setMode('setup');
  const prev = assistOf().onboarding;
  const ans: Ans = { ...(prev?.answers ?? {}) };
  if (!ans.name && S().settings.name) ans.name = S().settings.name;
  let i = prev && !prev.done ? Math.min(prev.step, MAIN_STEPS.length) : 0;
  const met = !!(prev?.step || prev?.done || S().settings.name);
  if (i > 0) io.say(`Welcome back${ans.name ? `, ${ans.name}` : ''}! Picking up where we left off. Tap “Progress” to see where we are, or “← Back” to change an answer.`);
  else if (!met) io.say(`Hi! I’m Neura, your assistant ✨ I’ll set Neurotica up with you, one question at a time. Skip anything, go back any time, and I’ll save as we go. Tap ＋ whenever you want to do something else.`);
  else io.say(pick(['Let’s set things up. Skip anything, go back any time.', 'Okay, setup time. I’ll save as we go.']));
  for (;;) {
    const r = await runSteps(MAIN_STEPS, ans, i, { controls: FLOW_CTLS, save: true });
    if (r === 'cancel') return;
    if (r === 'later') { io.say('Saved. Say “set me up” or tap ＋ → Settings → Finish setup to carry on.'); io.idle(); return; }
    if (r === 'restart') { i = 0; continue; }
    break;
  }
  saveAnswers(ans, MAIN_STEPS.length);
  const res = await reviewSetup(ans);
  if (res === 'cancel') return;
  if (res === 'later') { io.say('Saved. Your answers are kept for whenever you want to finish.'); io.idle(); return; }
  act((s: AppState) => { if (s.assist?.onboarding) s.assist.onboarding.done = true; });
  io.idle();
}

/** "Change something": a menu of sections; each opens with answers filled in, then back to the summary. */
async function changeSection(ans: Ans): Promise<'summary' | 'cancel'> {
  const pickS = await io.ask('Of course! What would you like to change?', { kind: 'choice', options: [...SECTIONS.map((x) => opt(x.label, x.id)), opt('Return to summary', '__summary')], controls: ['other'] });
  if (pickS === null && io.mode() !== 'setup') return 'cancel';
  const sec = SECTIONS.find((x) => x.id === pickS);
  if (!sec) return 'summary';
  const before = JSON.stringify(ans);
  const r = await runSteps(sec.steps, ans, 0, { controls: ['back', 'summary', 'other'] });
  if (r === 'cancel') return 'cancel';
  if (JSON.stringify(ans) !== before) { saveAnswers(ans, MAIN_STEPS.length); io.say(`Updated ${sec.label.toLowerCase()} ✨`); }
  return 'summary';
}

async function reviewSetup(ans: Ans): Promise<'yes' | 'later' | 'cancel'> {
  const list = (k: string) => listOf(ans, k);
  let wantWake = '08:00', bed = '22:30', morningSteps: string[] = [], nightSteps: string[] = [], habits: string[] = [], lvl = 2 as AssistLevel;
  for (;;) {
    wantWake = (typeof ans.wantWake === 'string' && ans.wantWake) || (typeof ans.wake === 'string' && ans.wake) || '08:00';
    bed = (typeof ans.bed === 'string' && ans.bed) || '22:30';
    morningSteps = morningStepsFor(ans); nightSteps = nightStepsFor(ans);
    habits = list('remember').filter((x) => ['Drink water', 'Eat meals'].includes(x));
    lvl = Number(ans.level ?? 2) as AssistLevel;
    const summary = [
      ans.name ? `👋 ${ans.name}` : '',
      `☀️ Morning routine at ${fmt(wantWake as HHMM)}: ${morningSteps.join(', ')}`,
      `🌙 Night routine at ${fmt(bed as HHMM)}: ${nightSteps.join(', ')}`,
      Array.isArray(ans.workDays) && ans.workDays.length ? `💼 ${ans.work === 'school' ? 'School' : 'Work'} on your days${typeof ans.workHours === 'string' ? `, ${ans.workHours}` : ''}` : '',
      habits.length ? `🌱 Habits: ${habits.join(', ')}` : '',
      list('responsibilities').length ? `🔌 Switch on: ${list('responsibilities').join(', ')}` : '',
      ans.meter ? `♡ Neurometer at ${ans.meter}` : '',
      ans.firm !== undefined && ans.firm !== '' ? `⚖️ Accountability: ${ACCOUNTABILITY.find((o) => String(o.value) === String(ans.firm))?.label ?? ans.firm}` : '',
      `🤝 Me at level ${lvl}: ${LEVELS[lvl - 1].name}`,
    ].filter(Boolean);
    io.say(`Here’s what I’ll set up:\n${summary.join('\n')}`);
    const a = await io.ask('Look good?', { kind: 'choice', options: [opt('Yes, set it up!', 'yes'), opt('Change something', 'change'), opt('Finish later', 'later')], controls: ['other'] });
    if (a === null && io.mode() !== 'setup') return 'cancel';
    if (a === 'change') { const r = await changeSection(ans); if (r === 'cancel') return 'cancel'; continue; }
    if (a !== 'yes') return 'later';
    break;
  }
  const lines = [];
  C.updateUserPreferences({ morningTime: wantWake as HHMM, nightTime: bed as HHMM });
  for (const [name, cat, time, steps] of [['Morning routine', 'morning', wantWake, morningSteps], ['Night routine', 'evening', bed, nightSteps]] as const) {
    if (S().routines.some((r) => r.category === cat && r.active)) continue;
    const r = C.createRoutine({ name, icon: cat === 'morning' ? '☀️' : '🌙', category: cat, time: time as HHMM, alarm: lvl >= 3, steps: [...steps] }); if (r.ok) lines.push(io.line(r.summary, r.undo));
  }
  for (const h of habits) { const r = C.createHabit({ name: h }); if (r.ok) lines.push(io.line(r.summary, r.undo)); }
  if (Array.isArray(ans.workDays) && ans.workDays.length) {
    const rg = typeof ans.workHours === 'string' ? takeRange(ans.workHours) : { time: undefined, endTime: undefined };
    const id = uid('ev');
    act(A.upsert, 'events', { id, title: ans.work === 'school' ? 'School' : 'Work', kind: ans.work === 'school' ? 'class' : 'work', blocksTime: true, schedule: { start: today(), time: rg.time, endTime: rg.endTime, rec: { kind: 'weekly', days: (ans.workDays as string[]).map(Number) } } });
    lines.push(io.line(`💼 ${ans.work === 'school' ? 'School' : 'Work'} added to your calendar`, () => act(A.remove, 'events', id)));
  }
  const map: Record<string, string> = { Pets: 'pets', Plants: 'plants', Meds: 'meds', Bills: 'bills', Cooking: 'food', Laundry: 'laundry', Groceries: 'shopping', Skincare: 'skincare', Workouts: 'workouts' };
  for (const r of list('responsibilities')) if (map[r]) enableTracker(map[r]);
  if (list('remember').includes('Drink water')) enableTracker('water');
  if (ans.checkinAlarms === 'yes' || ans.checkinAlarms === 'no') act(A.updateSettings, { checkInAlarms: ans.checkinAlarms === 'yes' });
  setLevel(lvl);
  // The intern sets the dials for you, from your answer.
  setPrefs({
    defaultDetailLevel: (ans.meter ? Number(ans.meter) : lvl) as never,
    accountabilityLevel: (ans.firm !== undefined && ans.firm !== '' ? Number(ans.firm) : ([0, 0, 1, 2, 3] as const)[lvl - 1]) as never,
    ...(typeof ans.plan === 'string' && ans.plan ? { planningLevel: ans.plan as never } : {}),
    ...(typeof ans.games === 'string' && ans.games ? { gamificationLevel: ans.games as never } : {}),
  });
  if (lvl >= 3) { const { setCheckins } = await import('./checkins'); setCheckins({ enabled: true }); }
  io.receipt(lines);
  const next = list('responsibilities').find((r) => ['Bills', 'Plants', 'Meds', 'Skincare'].includes(r));
  io.say(`All set ✨ You can start using Neurotica now. Everything else can wait: whenever you have a spare minute, Kill Time has small “Make Neurotica yours” jobs.${lvl >= 3 ? '\nI’ll check in on you during the day. Say “back off” if it’s too much.' : ''}${next ? `\nWhen you’re ready, say “set up my ${next.toLowerCase()}” and I’ll walk you through it.` : ''}`);
  const tour = await io.ask('Want a quick tour of your room?', choice([opt('Show me around', 'yes'), opt('I’ll explore', 'no')]));
  if (tour === null && io.mode() !== 'setup') return 'yes';
  if (tour === 'yes') { const { startTour } = await import('../ui/Tour'); document.querySelector<HTMLButtonElement>('[aria-label="Close assistant"], [aria-label*="lose"]')?.click(); setTimeout(startTour, 400); }
  return 'yes';
}

// ── proactive suggestions & section-aware help ──────────────
const CONTEXT: Record<string, Option[]> = {
  wallet: [opt('Help me set up my budget', 'say:help me set up my budget'), opt('Log spending', 'say:'), opt('What bills are due?', 'say:how do bills work')],
  routines: [opt('Make a morning routine', 'say:set up my morning routine'), opt('Do it with me', 'say:help me do laundry'), opt('Plan my day', 'say:help me plan my day')],
  planning: [opt('Plan my day', 'say:help me plan my day'), opt('What’s left?', 'say:what’s left'), opt('I have 30 minutes', 'say:I have 30 minutes free')],
  mirror: [opt('Set up skincare', 'say:help me set up skincare'), opt('Walk me through a shower', 'say:help me shower')],
  plant: [opt('Set up my plants', 'say:help me set up my plants'), opt('Add a habit', 'say:help me set up habits')],
  pillbox: [opt('Add my meds', 'say:help me set up my meds')],
  wardrobe: [opt('Help me do laundry', 'say:help me do laundry'), opt('Get ready with me', 'say:help me get ready')],
  shopping: [opt('Run errands with me', 'say:help me run errands')],
};

export function greetExtras() {
  const s = S();
  const route = s.route as { view: string; cat?: string };
  // First time: offer the chat setup instead of settings screens.
  if (!assistOf(s).onboarding?.done && !s.settings.demoData && s.routines.filter((r) => r.active).length === 0 && !assistOf(s).onboarding?.step) {
    io.show({ kind: 'suggest', text: 'Want me to set things up with you? A few quick questions and your routines, reminders and settings are done for you.', options: [opt('Set me up', 'setup'), opt('Not now', '__later')], onPick: () => startSetup() });
    return;
  }
  if (assistOf(s).onboarding && !assistOf(s).onboarding?.done && (assistOf(s).onboarding?.step ?? 0) > 0) {
    io.show({ kind: 'suggest', text: 'We didn’t finish setting you up. Carry on where we left off?', options: [opt('Carry on', 'go'), opt('Later', '__later')], onPick: () => startSetup() });
  }
  if (route.cat && CONTEXT[route.cat]) io.show({ kind: 'suggest', text: 'Since you’re in here, I can help with:', options: CONTEXT[route.cat], onPick: (v) => (v === 'say:' ? io.say('Just tell me, like “spent $12 on lunch”.') : send(v.slice(4))) });
  if (isQuiet(s)) return;
  const act0 = assistOf(s).activeReflection;
  if (act0) { io.show({ kind: 'suggest', text: `We were in the middle of a note about “${act0.target.title}”. Finish it?`, options: [opt('Carry on', 'go'), opt('Drop it', '__later')], onPick: async () => { io.setMode('wizard'); await reflect(act0.target, act0.answers); io.idle(); } }); return; }
  const rt = (assistOf(s).dials?.curiosity ?? 3) >= 2 ? reflectable(s) : null;
  if (rt && !assistOf(s).shown[`reflect:${rt.id}`]) {
    markShown(`reflect:${rt.id}`);
    io.show({ kind: 'suggest', text: pick([`How was ${rt.title}?`, `${rt.title} just finished. Want to jot down how it went?`]), mutable: 'reflect', options: [opt('Tell you about it', 'go'), opt('Not now', '__later'), opt('Don’t ask about these', '__mute')], onPick: async () => { io.setMode('wizard'); await reflect(rt); io.idle(); } });
    return;
  }
  const sug = suggestions(s).slice(0, maxShown(levelOf()));
  for (const x of sug) { markShown(x.type); io.show(suggestCard(x)); }
}

function suggestCard(x: Suggestion) {
  return { kind: 'suggest' as const, text: x.text, mutable: x.type.split(/[:@]/)[0], options: [...x.options, opt('Not now', '__later'), opt('Don’t suggest this', '__mute')], onPick: (v: string) => runSuggestion(x, v) };
}

async function runSuggestion(x: Suggestion, v: string) {
  const s = S(); const t = today();
  const task = x.ref ? s.tasks.find((y) => y.id === x.ref) : undefined;
  if (v === 'guide' && task) { startTaskSession(task); return; }
  if (v === 'steps' && task) { act((st: AppState) => { const y = st.tasks.find((z) => z.id === task.id); if (y && !y.subtasks.length) y.subtasks = breakdown(y.title).map((b) => ({ id: uid('st'), title: b, done: false })); }); io.say(`Added steps to “${task.title}”. The first one shows on your Now card.`); return; }
  if (v === 'drop' && task) { act(A.remove, 'tasks', task.id); io.receipt([io.line(`🗑️ Let go of “${task.title}”`, () => act(A.upsert, 'tasks', task))]); return; }
  if (v === 'today' && task) { const r = C.scheduleTask(task.id, t); if (r.ok) io.receipt([io.line(r.summary, r.undo)]); return; }
  if (v === 'spread') {
    const od = agendaFor(s, t, t).filter((e) => e.overdue && !e.done && e.src === 'task');
    const lines = od.map((e, i) => C.rescheduleTask(e.id, addDays(t, 1 + Math.floor(i / 2)))).filter((r): r is C.Result => r.ok).map((r) => io.line(r.summary, r.undo));
    io.receipt(lines); io.say('Spread out, two a day. Much calmer.'); return;
  }
  if (v === 'show') { whatsLeft(); return; }
  if (v === 'ready') { const tpl = findTemplate('get ready'); if (tpl) startGuidedSession({ template: tpl }); return; }
  if (v === 'morning') { await startMorning(); return; }
  if (v.startsWith('setup:')) { await wizard(v.slice(6)); return; }
  if (v === 'rate-books') { const b = S().books.find((y) => y.status === 'finished' && !y.review && y.finishedOn?.startsWith(t.slice(0, 7))); if (b) { io.setMode('wizard'); await interviewMedia({ coll: 'books', id: b.id }, 'quick'); io.idle(); } return; }
  if (v.startsWith('color:')) { act(A.setColorOfDay, t, v.slice(6)); io.say('Colour saved 🎨'); return; }
  if (v.startsWith('say:')) { await send(v.slice(4)); return; }
  if (v.startsWith('open:')) { const [, cat, tr] = v.split(':'); go(cat, tr); return; }
  if (v === 'celebrate' && x.ref) { const g = S().goals?.find((y) => y.id === x.ref); if (g) { io.setMode('wizard'); await reflect({ kind: 'goal', id: g.id, title: g.title }); const last = S().goals?.find((y) => y.id === g.id)?.reflections?.slice(-1)[0]; if (last) act((st: AppState) => { const tr = st.trophies?.find((y) => y.goalId === g.id); if (tr) tr.reflection = last; }); io.idle(); } return; }
  if (v === 'bill' && x.ref) {
    const tx = s.transactions.filter((y) => y.note && y.note.toLowerCase().replace(/[^a-z ]/g, '').trim() === x.ref).slice(-1)[0];
    const id = uid('bl'); const day = Number(tx?.date.slice(8, 10) ?? 1);
    act(A.upsert, 'bills', { id, name: tx?.note ?? x.ref, amount: tx?.amount ?? 0, category: tx?.category ?? 'Other', schedule: { start: t, rec: { kind: 'monthly', day } }, remindDaysBefore: 2, autopay: false, payments: [], active: true });
    io.receipt([io.line(`🧾 New monthly bill: ${tx?.note ?? x.ref}, around the ${day}th`, () => act(A.remove, 'bills', id))]);
  }
}

export { AREAS };

const depthPref = () => (assistOf().reflect?.depth ?? 'regular');
/** After logging a book/movie: offer a quick log, rating, review or interview. */
export function offerMediaReview(coll: 'books' | 'movies', id: string) {
  const s = S(); const item = (coll === 'books' ? s.books : s.movies).find((x) => x.id === id); if (!item) return;
  io.show({ kind: 'suggest', text: `Logged “${item.title}”. Want to say more?`, options: [opt('Just log it', '__later'), opt('Rate it', 'rate'), opt('Interview me', 'interview'), opt('Remind me later', 'later')], onPick: async (v) => {
    io.setMode('wizard');
    if (v === 'rate') await interviewMedia({ coll, id }, 'quick');
    else if (v === 'interview') await interviewMedia({ coll, id }, depthPref());
    else if (v === 'later') { C.createTask({ title: `Review “${item.title}”`, due: addDays(today(), 1) }); io.say('I’ll remind you tomorrow.'); }
    io.idle();
  } });
}

/** "Give me a trophy" / "I finished a goal": trophies are earned by finishing a goal, never handed out. */
async function trophyChat(b: string) {
  io.setMode('wizard');
  try {
    const what = b.replace(/^(?:give me |i (?:deserve|earned) )?(?:a )?trophy(?: for)?\s*|^i (?:finished|completed|reached|hit|smashed) (?:a |my |one of my )?goals?\s*/i, '').trim();
    const goals = (S().goals ?? []).filter((g) => g.status === 'active');
    const low = what.toLowerCase();
    const match = what ? goals.find((g) => g.title.toLowerCase().includes(low) || low.includes(g.title.toLowerCase())) : undefined;
    let id = match?.id;
    if (!id) {
      if (!goals.length) {
        io.say(`Trophies are earned by finishing a goal 🏆 You don’t have any goals on the go yet.${what ? ` Want “${what}” to be one?` : ''}`);
        if (what) { const a = await io.ask('Make it a goal?', choice([opt('Yes, make it a goal', 'yes'), opt('No thanks', 'no')])); if (a === 'yes') { const g = saveGoal({ title: what[0].toUpperCase() + what.slice(1), type: 'open' }); io.receipt([io.line(`🎯 New goal: “${g.title}”. Finish it to earn the trophy.`, () => act((s: AppState) => { s.goals = s.goals?.filter((x) => x.id !== g.id); }))]); } }
        return;
      }
      const a = await io.ask('Trophies come from finishing a goal 🏆 Which one did you finish?', { kind: 'choice', options: [...goals.slice(0, 8).map((g) => opt(g.title, g.id)), opt('None of these', 'none')] });
      if (typeof a !== 'string' || a === 'none') { io.say('Okay! When you finish one, tell me “I finished a goal” or tap “I did it! 🏆” on it.'); return; }
      id = a;
    }
    const t = accomplish(id, true); if (!t) return;
    io.receipt([io.line(`${t.icon} Trophy earned: “${t.title}”${t.timeTaken ? `, took ${t.timeTaken}` : ''}`, () => act((s: AppState) => { s.trophies = s.trophies?.filter((x) => x.id !== t.id); const g = s.goals?.find((x) => x.id === id); if (g) { g.status = 'active'; g.completedOn = undefined; } }))]);
    io.say(voice('finished'));
  } finally { io.idle(); }
}

/** A conversational weekly reset: look back, look ahead, then plan. */
async function weeklyChat() {
  io.setMode('plan');
  try {
    const s = S(); const t = today(); const from = addDays(t, -7);
    const ts = (k: string) => dateKey(s.completions[k].at);
    const keys = Object.keys(s.completions);
    const tasksDone = keys.filter((k) => k.startsWith('task:') && ts(k) >= from).length;
    const habitDone = keys.filter((k) => k.startsWith('habit:') && (k.split('@')[1] ?? '') >= from).length;
    const habitPossible = s.habits.filter((h) => !h.archived).length * 7;
    const spent = s.transactions.filter((x) => x.type === 'expense' && x.date >= from && x.date <= t).reduce((a, x) => a + x.amount, 0);
    const trophies = (s.trophies ?? []).filter((x) => x.date >= from).length;
    const lines = [tasksDone ? `✅ ${tasksDone} task${tasksDone > 1 ? 's' : ''} done` : '', habitPossible ? `🌱 Habits: ${Math.round((habitDone / habitPossible) * 100)}% of check-ins` : '', s.transactions.some((x) => x.date >= from) ? `💸 Spent $${Math.round(spent).toLocaleString()}` : '', trophies ? `🏆 ${trophies} new troph${trophies > 1 ? 'ies' : 'y'}` : ''].filter(Boolean);
    io.say(lines.length ? `Last 7 days:\n${lines.join('\n')}` : 'Let’s look at the week ahead.');
    const overdue = agendaFor(s, t, t).filter((e) => e.overdue && !e.done && e.src === 'task');
    if (overdue.length) {
      const a = await io.ask(`${overdue.length} thing${overdue.length > 1 ? 's are' : ' is'} overdue. Spread them over this week?`, choice([opt('Yes, spread them', 'yes'), opt('Leave them', 'no')]));
      if (a === 'yes') { const r = overdue.map((e, i) => C.rescheduleTask(e.id, addDays(t, Math.floor(i / 2)))).filter((x): x is C.Result => x.ok); io.receipt(r.map((x) => io.line(x.summary, x.undo))); }
    }
    const ahead = Array.from({ length: 7 }, (_, i) => addDays(t, i)).flatMap((d) => agendaFor(S(), d, t).filter((e) => e.src === 'event' || e.src === 'bill').map((e) => `• ${d === t ? 'Today' : new Date(`${d}T12:00:00`).toLocaleDateString([], { weekday: 'short' })}${e.time ? ` ${fmt(e.time)}` : ''}: ${e.title}`));
    if (ahead.length) io.say(`Coming up:\n${ahead.slice(0, 10).join('\n')}${ahead.length > 10 ? `\n…and ${ahead.length - 10} more` : ''}`);
    const goals = (S().goals ?? []).filter((g) => g.status === 'active').slice(0, 4);
    if (goals.length) { const { progressOf } = await import('../features/goals/model'); io.say(`Your goals:\n${goals.map((g) => `${g.icon} ${g.title}: ${progressOf(g).label}`).join('\n')}`); }
    const fun = await io.ask('Anything fun you want to make time for this week?', { kind: 'text', placeholder: 'e.g. movie night Friday 8pm', skipLabel: 'Not this week' });
    if (typeof fun === 'string' && fun.trim()) await send(fun);
    const a = await io.ask('Last bit: give your to-dos a day?', choice([opt('Open the weekly planner', 'open'), opt('I’m done', 'no')]));
    if (a === 'open') go('planning', 'weekly');
    io.say('Week reset ✨');
  } finally { io.idle(); }
}

/** A chat version of the monthly/yearly recap; answers are saved to the recap page. */
async function recapChat(kind: 'month' | 'year') {
  io.setMode('plan');
  try {
    const d = new Date(clock());
    // Early in a month, recap the one that just ended.
    const key = kind === 'month' ? (d.getDate() <= 7 ? monthKey(new Date(d.getFullYear(), d.getMonth() - 1, 1)) : monthKey(d)) : String(d.getMonth() === 0 ? d.getFullYear() - 1 : d.getFullYear());
    const depth = assistOf().reflect?.depth ?? 'regular';
    const qs = depth === 'quick' ? RECAP_Q.filter((_, i) => [0, 4, 9].includes(i)) : depth === 'regular' ? RECAP_Q.filter((_, i) => [0, 2, 3, 4, 7, 10, 11].includes(i)) : depth === 'random' ? [...RECAP_Q].sort(() => Math.random() - 0.5).slice(0, 5) : RECAP_Q;
    io.say(`Let’s look back on ${kind === 'month' ? new Date(`${key}-01T12:00:00`).toLocaleDateString([], { month: 'long' }) : key}. Skip anything.`);
    for (const q of qs) {
      const a = await io.ask(q, { kind: 'text', placeholder: 'Type or talk…', skipLabel: 'Skip' });
      if (a == null) { if (io.mode() === 'idle') return; continue; }
      const v = String(a).trim(); if (!v) continue;
      setPeriod(key, kind, (p) => { const r = [...(p.recap ?? [])]; const j = r.findIndex((x) => x.q === q); if (j >= 0) r[j] = { q, a: v }; else r.push({ q, a: v }); p.recap = r; });
    }
    setPeriod(key, kind, (p) => { p.recapDoneAt = clock(); });
    io.say(`Saved to your ${kind === 'month' ? 'monthly' : 'yearly'} recap and your life archive 📔`);
    const a = await io.ask('Want to see the numbers too?', choice([opt('Show me', 'go'), opt('That’s enough', 'no')]));
    if (a === 'go') go('planning', kind);
  } finally { io.idle(); }
}
