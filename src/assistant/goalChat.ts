// Turning "I want to…" into a real goal, one question at a time, using
// editable milestone templates. Nothing about local laws, money or health
// is presented as verified: those steps say "check" instead.
import type { Goal } from '../core/types';
import { getState, now as clock } from '../store/store';
import { addDays, dateKey } from '../core/time';
import { uid } from '../core/ids';
import * as C from '../core/commands';
import * as A from '../core/actions';
import { act } from '../store/store';
import { io, type Option } from './engine';
import { takeDate, takeMoney } from './parse';
import { saveGoal } from '../features/goals/model';
import { assistOf } from './levels';

const opt = (label: string, value = label): Option => ({ label, value });
const today = () => dateKey(clock());
/** Late in the year, "this year" really means next year. */
const lateInYear = () => today().slice(5) >= '11-15';
const yearEnd = () => `${Number(today().slice(0, 4)) + (lateInYear() ? 1 : 0)}-12-31`;
const monthEnd = () => { const d = new Date(clock()); return dateKey(+new Date(d.getFullYear(), d.getMonth() + 1, 0)); };
const ms = (titles: string[], doneUpTo = 0) => titles.map((t, i) => ({ id: uid('ms'), title: t, done: i < doneUpTo, doneOn: i < doneUpTo ? today() : undefined }));

export const GOAL_RE = /^(?:i (?:want|would like|'d like|wanna|need|plan|hope|really want) to|my goal is to|my goal is|new goal:?|goal:|i'?m going to|this year i(?:'ll| will) )\s*(.{3,})$/i;
/** Only treat it as a goal when it sounds like one, not a chore ("I need to buy milk"). */
export function looksLikeGoal(rest: string, raw: string) {
  if (/^(?:i need to|i want to)\s/i.test(raw) && !/\b(more|less|start|learn|get (my|a|better|fit|into)|become|save|read|run|lose|finally|this (year|month)|by (the end|next|20\d\d)|every (day|week)|habit|quit|stop|travel|visit|finish (my|the) (degree|book|course)|licen[cs]e|pass)\b/i.test(rest)) return false;
  return true;
}

async function when(defaultTf: Goal['timeframe'] = 'year'): Promise<{ timeframe: Goal['timeframe']; targetDate?: string }> {
  const a = await io.ask('By when?', { kind: 'choice', options: [opt('This month', 'month'), opt(lateInYear() ? `By end of ${Number(today().slice(0, 4)) + 1}` : 'This year', 'year'), opt('Pick a date', 'date'), opt('Someday', 'someday')], free: true });
  if (a === 'month') return { timeframe: 'month', targetDate: monthEnd() };
  if (a === 'year' || a == null) return { timeframe: defaultTf, targetDate: defaultTf === 'year' ? yearEnd() : undefined };
  if (a === 'someday') return { timeframe: 'someday' };
  const txt = a === 'date' ? await io.ask('What date? (e.g. “June 1” or “next March”)', { kind: 'text', placeholder: 'June 1' }) : a;
  const d = typeof txt === 'string' ? takeDate(txt, today()).date : undefined;
  return { timeframe: 'custom', targetDate: d };
}

async function extras(g: Partial<Goal>) {
  const cur = assistOf().dials?.curiosity ?? 3;
  if (cur >= 3) { const w = await io.ask('Why does this matter to you? (Skip if you like.)', { kind: 'text', placeholder: 'In your own words…', skipLabel: 'Skip' }); if (typeof w === 'string' && w.trim()) g.motivation = w.trim(); }
  if (cur >= 4) { const r = await io.ask('How will you reward yourself?', { kind: 'text', placeholder: 'e.g. a new book', skipLabel: 'Skip' }); if (typeof r === 'string' && r.trim()) g.reward = r.trim(); }
  if (cur >= 4) { const m = await io.ask('Want to leave a message for future you, to read when you finish?', { kind: 'text', placeholder: 'Dear me…', skipLabel: 'Skip' }); if (typeof m === 'string' && m.trim()) g.futureMessage = m.trim(); }
}

async function nextStep(goal: Goal) {
  const first = goal.milestones.find((m) => !m.done);
  if (!first) return;
  const a = await io.ask(`First step: “${first.title}”. When do you want to do it?`, { kind: 'choice', options: [opt('Today', 'today'), opt('Tomorrow', 'tmrw'), opt('This weekend', 'wkend'), opt('Just add it', 'none')] });
  if (a == null) return;
  const t = today(); const wd = new Date(clock()).getDay();
  const due = a === 'today' ? t : a === 'tmrw' ? addDays(t, 1) : a === 'wkend' ? addDays(t, (6 - wd + 7) % 7 || 7) : undefined;
  const r = C.createTask({ title: first.title, due });
  if (r.ok) act((s) => { const g = s.goals?.find((x) => x.id === goal.id); if (g && r.id) (g.taskIds ??= []).push(r.id); });
}

/** Have a short conversation and create the goal. */
export async function goalChat(rest: string) {
  const text = rest.replace(/[.!]+$/, '').trim();
  const low = text.toLowerCase();
  const done = (g: Goal) => io.receipt([io.line(`🎯 New goal: ${g.title}${g.targetDate ? ` (by ${g.targetDate})` : ''}`, () => act((s) => { s.goals = s.goals?.filter((x) => x.id !== g.id); }))]);

  // Driver's licence
  if (/driv(?:er'?s?|ing) licen[cs]e|learn(?:ing)? to drive|pass my (?:driving|road) test/.test(low)) {
    const stage = await io.ask('Where are we starting from?', { kind: 'choice', options: [opt('Haven’t started', '0'), opt('Already have my permit', '2'), opt('Taking driving lessons', '3'), opt('Ready for my road test', '5')] });
    const w = await when('year');
    const g: Partial<Goal> = { title: 'Get my driver’s licence', icon: '🚗', categories: ['Personal growth'], type: 'milestones', ...w,
      milestones: ms(['Check the requirements where you live (they vary, so look at your official licensing website)', 'Get your learner’s permit', 'Book lessons or a practice plan', 'Practise regularly (track your hours)', 'Book the road test', 'Pass the road test'], Number(stage ?? 0)) };
    await extras(g); const goal = saveGoal({ ...g, title: g.title! }); done(goal);
    io.say('I added a “check the requirements” step because the rules depend on where you live, and I can’t verify them for you.');
    await nextStep(goal); return;
  }
  // Reading
  if (/\bread\b|\bbooks?\b/.test(low)) {
    const a = await io.ask('How much would you like to read?', { kind: 'choice', options: [opt('One book a month', '12'), opt('Two books a month', '24'), opt('Custom target', 'custom'), opt('Help me decide', 'help')] });
    let n = Number(a);
    if (a === 'custom') { const c = await io.ask('How many books this year?', { kind: 'number', placeholder: '10' }); n = Number(c ?? 12); }
    if (a === 'help') { const h = await io.ask('How many did you read last year, roughly?', { kind: 'choice', options: [opt('0–2', '2'), opt('3–6', '6'), opt('7–12', '12'), opt('More', '20')] }); n = Math.max(4, Math.round(Number(h ?? 6) * 1.5)); io.say(`Let’s aim for ${n}: a bit more than last year, still doable.`); }
    const g: Partial<Goal> = { title: `Read ${n} books ${lateInYear() ? `in ${yearEnd().slice(0, 4)}` : 'this year'}`, icon: '📚', categories: ['Hobbies', 'Personal growth'], type: 'number', target: n, unit: 'books', source: 'books', timeframe: 'year', startDate: lateInYear() ? `${yearEnd().slice(0, 4)}-01-01` : `${today().slice(0, 4)}-01-01`, targetDate: yearEnd() };
    await extras(g); const goal = saveGoal({ ...g, title: g.title! }); done(goal);
    io.say('Every book you mark finished counts automatically. Want a reading habit too? Say “set up habits”.'); return;
  }
  // Saving money
  if (/\bsave\b|\bsavings\b|emergency fund/.test(low)) {
    const m = takeMoney(text.replace(/\b(\d{3,})\b/, '$$$1')).amount;
    const amount = m ?? Number(await io.ask('How much do you want to save?', { kind: 'number', placeholder: '1000' }) ?? 0);
    if (!amount) return io.say('Okay, tell me the amount when you know it.');
    const w = await when('year');
    const name = (text.match(/for (?:a |an |my )?(.+)$/i)?.[1] ?? 'Savings').replace(/\$?\d+/, '').trim() || 'Savings';
    const sgId = uid('sg');
    act(A.upsert, 'savingsGoals', { id: sgId, name: name[0].toUpperCase() + name.slice(1), icon: '💰', color: '#d9a441', target: amount, targetDate: w.targetDate, createdAt: clock() });
    const g: Partial<Goal> = { title: `Save $${amount.toLocaleString()}${name !== 'Savings' ? ` for ${name}` : ''}`, icon: '💰', categories: ['Financial'], type: 'money', target: amount, source: 'savings', sourceRef: sgId, ...w };
    if (w.targetDate) { const months = Math.max(1, Math.round((+new Date(w.targetDate) - clock()) / (30 * 86_400_000))); io.say(`That’s about $${Math.ceil(amount / months).toLocaleString()} a month.`); }
    await extras(g); const goal = saveGoal({ ...g, title: g.title! }); done(goal);
    io.say('I made a matching savings goal in your Safe. Money you put towards it counts automatically.'); return;
  }
  // Exercise
  if (/work ?out|exercise|gym|\brun(ning)?\b|fit(ness)?|yoga|walk more|move more/.test(low)) {
    const a = await io.ask('How many times a week?', { kind: 'choice', options: ['2', '3', '4', '5'].map((x) => opt(`${x} times`, x)), free: true });
    const n = Number(String(a ?? '3').match(/\d+/)?.[0] ?? 3);
    const g: Partial<Goal> = { title: `Work out ${n}× a week`, icon: '💪', categories: ['Health & fitness'], type: 'frequency', target: n, unit: 'workouts', source: 'workouts', timeframe: 'someday' };
    await extras(g); const goal = saveGoal({ ...g, title: g.title! }); done(goal);
    io.say(getState().workouts.length ? 'Every workout you tick off counts.' : 'Add your workouts in the fitness area and each one you tick off counts.'); return;
  }
  // Journaling
  if (/journal|diary|write (more|every day)/.test(low)) {
    const a = await io.ask('How often?', { kind: 'choice', options: [opt('Every day', '7'), opt('A few times a week', '3'), opt('Once a week', '1')] });
    const n = Number(a ?? 3);
    const goal = saveGoal({ title: n === 7 ? 'Journal every day' : `Journal ${n}× a week`, icon: '📔', categories: ['Self-care'], type: 'frequency', target: n, unit: 'entries', source: 'journal', timeframe: 'someday' });
    done(goal); io.say('Your night check-in and reflections count automatically.'); return;
  }
  // Learning a skill
  const skill = low.match(/^(?:learn(?: how)? to |learn |get better at |pick up )(.+)$/)?.[1];
  if (skill) {
    const w = await when('year');
    const g: Partial<Goal> = { title: `Learn ${skill}`, icon: '🧠', categories: ['Personal growth'], type: 'milestones', ...w, milestones: ms(['Pick one resource or class', 'Do a first session', 'Practise every week for a month', 'Make something or test yourself', 'Decide what level comes next']) };
    await extras(g); const goal = saveGoal({ ...g, title: g.title! }); done(goal);
    const h = await io.ask(`Want a weekly practice habit for ${skill}? It’ll grow in your window garden.`, { kind: 'choice', options: [opt('Yes', 'yes'), opt('No thanks', 'no')] });
    if (h === 'yes') { const r = C.createHabit({ name: `Practise ${skill}` }); if (r.ok) act((s) => { const x = s.goals?.find((y) => y.id === goal.id); if (x && r.id) x.habitIds = [r.id]; }); }
    await nextStep(goal); return;
  }
  // Anything else
  const title = text[0].toUpperCase() + text.slice(1);
  const kind = await io.ask(`“${title}”. How will you know you’ve done it?`, { kind: 'choice', options: [opt('A number to hit', 'number'), opt('A list of steps', 'milestones'), opt('Just do it once', 'once'), opt('Keep doing it regularly', 'frequency'), opt('It’s more of a direction', 'open')] });
  const g: Partial<Goal> = { title, icon: '🎯', categories: [], type: (kind as Goal['type']) ?? 'open' };
  if (kind === 'number') { const n = await io.ask('What number?', { kind: 'number', placeholder: '10' }); g.target = Number(n ?? 0) || undefined; const u = await io.ask('Of what? (e.g. km, pages, applications)', { kind: 'text', skipLabel: 'Skip' }); if (typeof u === 'string') g.unit = u.trim(); }
  if (kind === 'frequency') { const n = await io.ask('How many times a week?', { kind: 'number', placeholder: '3' }); g.target = Number(n ?? 3); }
  if (kind === 'milestones') { const st = await io.ask('List the steps, separated by commas. (Rough is fine, you can edit them later.)', { kind: 'text', placeholder: 'research, plan, do it, celebrate' }); g.milestones = typeof st === 'string' ? ms(st.split(/,|\n/).map((x) => x.trim()).filter(Boolean).map((x) => x[0].toUpperCase() + x.slice(1))) : []; }
  Object.assign(g, await when(kind === 'frequency' ? 'someday' : 'year'));
  const cat = await io.ask('Which part of life is it?', { kind: 'multi', options: ['Academic', 'Financial', 'Career', 'Personal growth', 'Self-care', 'Health & fitness', 'Relationships', 'Home & lifestyle', 'Travel & experiences', 'Creative', 'Hobbies', 'Bucket list'].map((x) => opt(x)), doneLabel: 'These' });
  g.categories = Array.isArray(cat) ? cat : [];
  await extras(g);
  const goal = saveGoal({ ...g, title }); done(goal);
  if (goal.milestones.length) await nextStep(goal);
  io.say('It’s on your goals board. Tap it there to fine-tune anything.');
}

