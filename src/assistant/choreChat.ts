// Neura + chores: "what needs cleaning?", "I washed my sheets 3 days ago",
// "when did I last clean the bathroom?", "help me clean for 20 minutes",
// "I started the washing machine". Everything goes through core/chores, so a
// chore logged here is the same record the tracker, planner and Kill Time see.
import { act, getState as S, now as clock } from '../store/store';
import * as A from '../core/actions';
import type { AppState, ChoreInfo, Task } from '../core/types';
import { addDays, dateKey, daysBetween, fmtDate, fmtTime, relLower } from '../core/time';
import {
  buildSession, choreMinutes, choreStatus, choreTasks, completeChore, describeChore, lastDone, makeChore, matchChore, neglected, rooms, setSchedule, startSession, startWait, undoChoreLog,
} from '../core/chores';
import { io } from './engine';

const NUM: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, ten: 10, fifteen: 15, twenty: 20, thirty: 30 };
const n = (x: string) => NUM[x.toLowerCase()] ?? Number(x);
const go = (param?: string) => act(A.go, { view: 'tracker', cat: 'chores' as never, tracker: 'chores', ...(param ? { param } : {}) });
const list = (ts: Task[]) => ts.map((t) => `• ${t.title} — ${choreMinutes(t)} min`).join('\n');
const today = () => dateKey(clock());

/** "3 days ago", "yesterday", "last week" → a date (today if none). Returns the text without it. */
export function takeWhen(text: string, day = today()): { date: string; rest: string } {
  let m = text.match(/\s*\b(yesterday|last night)\b\s*/i);
  if (m) return { date: addDays(day, -1), rest: text.replace(m[0], ' ').trim() };
  m = text.match(/\s*\b(\d+|a|an|one|two|three|four|five|six|seven|ten)\s+(day|week)s?\s+ago\b\s*/i);
  if (m) return { date: addDays(day, -n(m[1]) * (m[2].toLowerCase() === 'week' ? 7 : 1)), rest: text.replace(m[0], ' ').trim() };
  m = text.match(/\s*\blast (week)\b\s*/i);
  if (m) return { date: addDays(day, -7), rest: text.replace(m[0], ' ').trim() };
  m = text.match(/\s*\b(this morning|earlier( today)?|today|just now)\b\s*/i);
  if (m) return { date: day, rest: text.replace(m[0], ' ').trim() };
  return { date: day, rest: text };
}

function logIt(t: Task, date: string) {
  let logId = '';
  act((s: AppState) => { logId = completeChore(s, t.id, clock(), { date, via: 'neura' })?.id ?? ''; });
  const after = S().tasks.find((x) => x.id === t.id)!;
  const next = after.chore!.mode === 'uses' ? '' : after.due ? ` Next: ${fmtDate(after.due)}.` : '';
  io.receipt([io.line(`✨ ${t.title}: logged${date !== today() ? ` for ${fmtDate(date)}` : ''}.${next}`, () => act((s: AppState) => undoChoreLog(s, t.id, logId)))]);
}

function offerSession(ts: Task[], minutes: number, lead: string) {
  io.show({ kind: 'suggest', text: `${lead}\n${list(ts)}`, options: [{ label: '🧽 Start session', value: 'start' }, { label: 'Show chores', value: 'show' }, { label: 'Not now', value: '__later' }], onPick: (v) => {
    if (v === 'show') return go();
    act((s: AppState) => { const x = startSession(s, { minutes }, today(), clock()); if (x) x.items = ts.map((t) => ({ choreId: t.id, state: 'todo' })); });
    go('session');
  } });
}

export async function choreChat(raw: string): Promise<boolean> {
  const text = raw.trim().replace(/[?!.]+$/, '').replace(/’/g, "'");
  const low = text.toLowerCase();
  const s = S(); const day = today();
  const chores = choreTasks(s);
  const due = chores.filter((t) => ['overdue', 'today'].includes(choreStatus(t, day)) && !t.chore!.blocked);

  // What needs doing
  if (/^(what needs (cleaning|doing)( today)?|what chores (are due|do i have)( today)?|chores( today)?|any chores( today)?|what should i clean)$/i.test(text)) {
    if (!chores.length) { io.show({ kind: 'suggest', text: 'You haven’t added any chores yet. Want to pick a few from the ideas?', options: [{ label: '💡 Chore ideas', value: 'ideas' }, { label: 'Later', value: '__later' }], onPick: () => go('ideas') }); return true; }
    if (!due.length) { io.say('Nothing’s due today ✨'); return true; }
    const mins = due.reduce((a, t) => a + choreMinutes(t), 0);
    io.show({ kind: 'suggest', text: `You have ${due.length} chore${due.length > 1 ? 's' : ''} due${due.some((t) => choreStatus(t, day) === 'overdue') ? ' (some overdue)' : ''}, about ${mins} minutes altogether.\n${list(due)}`, options: [{ label: 'Put them on today', value: 'plan' }, { label: 'Show chores', value: 'show' }, { label: 'Pick one', value: 'pick' }, { label: '🧽 Start cleaning', value: 'start' }, { label: 'Decide later', value: '__later' }], onPick: (v) => {
      if (v === 'show') return go();
      if (v === 'pick') { const t = [...due].sort((a, b) => choreMinutes(a) - choreMinutes(b))[0]; io.say(`Start with “${t.title}” (${choreMinutes(t)} min). Tell me when it’s done.`); return; }
      if (v === 'start') { offerSession(due, mins, 'Here’s the session:'); return; }
      act((st: AppState) => { for (const t of due) { const x = st.tasks.find((y) => y.id === t.id); if (x && !x.plan) x.plan = { date: day }; } });
      io.say('They’re on today’s agenda. Drag them onto the timeline when you know when.');
    } });
    return true;
  }
  if (/^(what chores am i behind on|what am i behind on|overdue chores|which chores are overdue)$/i.test(text)) {
    const od = chores.filter((t) => choreStatus(t, day) === 'overdue');
    io.say(od.length ? `Behind on ${od.length}:\n${od.map((t) => `• ${t.title} (due ${relLower(t.due!, day)})`).join('\n')}\nNo stress. One at a time.` : 'You’re not behind on anything 🎉');
    return true;
  }

  // History questions
  let m = text.match(/^(?:when did i last|when was the last time i|last time i)\s+(.+)$/i) ?? text.match(/^how long (?:has it been )?since i\s+(.+)$/i);
  if (m) {
    const t = matchChore(s, m[1]);
    if (!t) { if (!chores.length) return false; io.say(`I don’t have a chore like “${m[1]}” yet. Add it in Chores and I’ll keep track from now on.`); return true; }
    const l = lastDone(t);
    io.say(l ? `${t.title}: ${fmtDate(l.date)}${l.date === day ? ` at ${fmtTime(l.at, s.settings.timeFormat)}` : ''}, ${daysBetween(l.date, day) === 0 ? 'today' : `${daysBetween(l.date, day)} day${daysBetween(l.date, day) > 1 ? 's' : ''} ago`}.${t.due ? ` Next one ${relLower(t.due, day)}.` : ''}` : `No record of ${t.title.toLowerCase()} yet.`);
    return true;
  }
  m = text.match(/^what (?:haven'?t i|have i not) (?:cleaned|done) in (?:a |an |over a )?(\d+|week|month|two weeks)(?: (days?|weeks?|months?))?$/i);
  if (m) {
    const days = /month/.test(m[1] + (m[2] ?? '')) ? 30 * (Number(m[1]) || 1) : /week/.test(m[1] + (m[2] ?? '')) ? 7 * (Number(m[1]) || (m[1] === 'two weeks' ? 2 : 1)) : Number(m[1]);
    const l = neglected(s, day, days);
    io.say(l.length ? `Not done in ${days} days or more:\n${l.map((t) => `• ${t.title}${lastDone(t) ? ` (last ${fmtDate(lastDone(t)!.date)})` : ' (never logged)'}`).join('\n')}` : `Everything’s been done in the last ${days} days ✨`);
    return true;
  }

  // "I cleaned everything except the bathroom"
  m = text.match(/^i (?:cleaned|did) everything (?:except|but) (?:the |my )?(.+)$/i);
  if (m) {
    const r = rooms(s).find((x) => x.name.toLowerCase().includes(m![1].toLowerCase()) || m![1].toLowerCase().includes(x.name.toLowerCase()));
    const ts = due.filter((t) => (r ? !t.chore!.rooms.includes(r.id) : !t.title.toLowerCase().includes(m![1].toLowerCase())));
    if (!ts.length) { io.say('Nothing else was due, so there’s nothing to tick off.'); return true; }
    io.show({ kind: 'suggest', text: `Tick these off?\n${list(ts)}`, options: [{ label: `Yes, all ${ts.length}`, value: 'yes' }, { label: 'No', value: '__later' }], onPick: () => { for (const t of ts) act((st: AppState) => { completeChore(st, t.id, clock(), { via: 'neura' }); }); io.say(`Done: ${ts.length} chores ✨${r ? ` ${r.name} is still there when you’re ready.` : ''}`); } });
    return true;
  }

  // Waiting timers: washer, dryer, dishwasher, or "remind me to … in 45 minutes" for laundry-ish things
  m = text.match(/^i(?: just)? (?:started|put on|turned on|ran) (?:the |a )?(washing machine|washer|wash|load of laundry|laundry|dryer|dishwasher)(?: for (\d+) ?(?:min|minutes))?$/i);
  if (m) {
    const what = m[1].toLowerCase(); const mins = m[2] ? Number(m[2]) : /dryer/.test(what) ? 50 : /dish/.test(what) ? 90 : 45;
    const label = /dryer/.test(what) ? 'Take clothes out of the dryer' : /dish/.test(what) ? 'Unload the dishwasher' : 'Move clothes to the dryer';
    const laundry = matchChore(s, /dish/.test(what) ? 'dishes' : 'laundry');
    act((st: AppState) => { startWait(st, label, mins, clock(), laundry ? { choreId: laundry.id } : undefined); });
    io.show({ kind: 'suggest', text: `⏰ I’ll remind you in ${mins} minutes: ${label.toLowerCase()}. You’re free till then. Want something to do meanwhile?`, options: [{ label: 'Suggest something', value: 'kt' }, { label: 'I’m good', value: '__later' }], onPick: () => act(A.go, { view: 'tracker', cat: 'planning', tracker: 'killtime' }) });
    return true;
  }
  m = text.match(/^remind me to (.+?) in (\d+) ?(min|mins|minutes|hours?|hrs?)$/i);
  if (m && /\b(dryer|washer|washing|laundry|clothes|dishwasher|dishes|oven|soak|bleach)\b/i.test(m[1])) {
    const mins = Number(m[2]) * (/^h/i.test(m[3]) ? 60 : 1);
    act((st: AppState) => { startWait(st, m![1][0].toUpperCase() + m![1].slice(1), mins, clock()); });
    io.say(`⏰ Okay, in ${mins} minutes: ${m[1]}.`);
    return true;
  }

  // "Remind me to change my sheets every 7 days" / "take out the trash every tuesday and friday"
  m = text.match(/^(?:remind me to|i want to|i need to)\s+(.+?)\s+every\s+(.+)$/i);
  if (m && /\b(clean|wash|change|vacuum|mop|dust|scrub|empty|take out|tidy|organi[sz]e|water|sweep|laundry|sheets|trash|litter|wipe|replace|restock|declutter)\b/i.test(m[1])) {
    const what = m[1].replace(/^my /i, ''); const when = m[2].toLowerCase();
    const W = ['sun(day)?', 'mon(day)?', 'tue(s|sday)?', 'wed(nesday)?', 'thu(rs|rsday)?', 'fri(day)?', 'sat(urday)?'];
    const days = W.map((d, i) => (new RegExp(`\\b(${d})s?\\b`).test(when) ? i : -1)).filter((i) => i >= 0);
    const iv = when.match(/^(\d+|other|two|three)?\s*(day|week|month)s?$/);
    let info: Partial<ChoreInfo> | null = null;
    if (days.length) info = { mode: 'fixed', rule: { kind: 'weekdays', days, everyWeeks: 1 }, start: day };
    else if (iv) info = { mode: 'after', every: iv[1] === 'other' ? 2 : iv[1] ? n(iv[1]) : 1, unit: iv[2] as 'day' };
    else if (/^day$/.test(when)) info = { mode: 'after', every: 1, unit: 'day' };
    if (!info) return false;
    const existing = matchChore(s, what);
    if (existing) {
      act((st: AppState) => setSchedule(st, existing.id, info!, clock()));
      io.say(`Got it: ${existing.title}, ${describeChore({ ...existing.chore!, ...info })}. Your history stays.`);
    } else {
      const title = what[0].toUpperCase() + what.slice(1);
      let id = '';
      act((st: AppState) => { const t = makeChore(day, title, { ...info, rooms: guessRooms(what) }); id = t.id; st.tasks.push(t); });
      const t = S().tasks.find((x) => x.id === id)!;
      io.receipt([io.line(`🧹 New chore: ${title}, ${describeChore(t.chore!)}${t.due ? `. First one ${relLower(t.due, day)}` : ''}.`, () => act(A.remove, 'tasks', id))]);
    }
    return true;
  }

  // Picking something
  m = text.match(/^(?:give me|pick|find me|suggest)(?: me)? (?:a |an )?(\d+|five|ten|fifteen|two|three)[- ]?min(?:ute)?s? (?:chore|clean|cleaning task|thing to clean)$/i);
  const pickOne = /^(pick (?:one|something|a)(?: thing)?(?: for me)? to clean|pick one thing for me to clean|what should i clean first|give me a chore)$/i.test(text);
  if (m || pickOne) {
    const mins = m ? n(m[1]) : 15;
    const t = buildSession(s, { minutes: mins }, day)[0];
    if (!t) { io.say(chores.length ? `Nothing on your list fits ${mins} minutes. Rest counts too 🌙` : 'Add a few chores first and I’ll pick for you.'); return true; }
    io.show({ kind: 'suggest', text: `Try: ${t.title} (${choreMinutes(t)} min).`, options: [{ label: 'Done it!', value: 'done' }, { label: 'Something else', value: 'other' }, { label: 'Not now', value: '__later' }], onPick: (v) => {
      if (v === 'done') return logIt(t, day);
      const alt = buildSession(S(), { minutes: mins, exclude: [t.id] }, day)[0];
      io.say(alt ? `How about ${alt.title} (${choreMinutes(alt)} min)?` : 'That was the only one that fits. Rest is fine too.');
    } });
    return true;
  }
  if (/\b(no|low|zero|little) energy\b.*\bclean|\bclean\b.*\b(sitting|sit down|from the couch|from bed)|^what can i clean while sitting( down)?$/i.test(low)) {
    const sit = /sit|couch|bed/.test(low);
    const ts = buildSession(s, { minutes: 15, energy: 1, effort: sit ? 'sitting' : 'any' }, day).slice(0, 4);
    if (!ts.length) { io.say(sit ? 'Nothing on your list is a sit-down job yet. Phone chores (photos, email) work: check Kill Time.' : 'Nothing easy enough is due. Honestly? Resting is allowed.'); return true; }
    offerSession(ts, ts.reduce((a, t) => a + choreMinutes(t), 0), `Low energy, so just these small ones${sit ? ' you can do sitting down' : ''}:`);
    return true;
  }
  m = text.match(/^(?:let'?s|help me|i want to|time to) clean(?: up)?(?: (?:my|the) ([a-z ]+?))?(?: for (\d+) ?(?:min|mins|minutes))?$/i);
  if (m && (m[1] || m[2])) {
    const r = m[1] ? rooms(s).find((x) => x.name.toLowerCase().includes(m![1].trim()) || m![1].includes(x.name.toLowerCase())) : undefined;
    const mins = m[2] ? Number(m[2]) : 30;
    const ts = buildSession(s, { minutes: mins, room: r?.id }, day);
    if (!ts.length) { io.say(r ? `Nothing in ${r.name} is due. It might already be fine!` : `Nothing fits ${mins} minutes right now.`); return true; }
    offerSession(ts, mins, `${mins} minutes${r ? ` in the ${r.name.toLowerCase()}` : ''}. Let’s start with these:`);
    return true;
  }

  // "I just cleaned the litter box", "I washed my sheets 3 days ago", "I did laundry yesterday"
  m = text.match(/^(?:i |i've |ive )?(?:just |finally |already )?(cleaned|washed|changed|did|vacuumed|mopped|swept|scrubbed|emptied|took out|dusted|wiped|tidied|organi[sz]ed|scooped|replaced|restocked|deep cleaned)\s+(.+)$/i);
  if (m && chores.length) {
    const w = takeWhen(`${m[1]} ${m[2]}`, day);
    const t = matchChore(s, w.rest);
    if (!t) return false; // not a chore: let the to-do / pet parsers have it
    logIt(t, w.date);
    return true;
  }
  return false;
}

function guessRooms(what: string): string[] {
  const w = what.toLowerCase();
  const map: [RegExp, string][] = [[/sheet|bed|pillow/, 'bedroom'], [/toilet|shower|bath|sink|towel/, 'bathroom'], [/dish|kitchen|fridge|stove|oven|microwave|counter/, 'kitchen'], [/laundry|clothes/, 'laundry'], [/litter|pet|bowl/, 'pets'], [/email|photo|screenshot|file|inbox/, 'digital'], [/trash|bin|recycling/, 'kitchen']];
  return map.filter(([re]) => re.test(w)).map(([, r]) => r).slice(0, 1);
}
