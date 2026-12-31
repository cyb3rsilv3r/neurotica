// ─────────────────────────────────────────────────────────────
// The assistant's brain: a small state machine, no AI.
// • Messages are parsed by rules (parse.ts) and written through the
//   same store actions the trackers use, so manual and chat entries
//   are one and the same data.
// • When something's missing it asks a question with tappable answers.
// • Every batch of changes gets a receipt with Undo.
// • Check-ins are scripted flows that read today's agenda and only ask
//   about what is enabled and not yet logged.
// Conversation text is kept in memory only; preferences live in the
// structured settings tables, not in chat history.
// ─────────────────────────────────────────────────────────────
import { choreChat } from './choreChat';
import { petCountToday } from '../core/petcount';
import { isHowQuestion, searchManual, type Topic } from './manual';
import { act, getState, now as clock } from '../store/store';
import * as A from '../core/actions';
import { agendaFor, findEntry, trackerOn, type Entry } from '../core/agenda';
import { dateKey, addDays, hhmm, toMin, fromMin, fmtTime } from '../core/time';
import { uid } from '../core/ids';
import { money } from '../core/derive';
import type { AppState, DateKey, HHMM, MorningPlan, PetCareKind, Task } from '../core/types';
import { personalNow, TRACKER_MODULE, setModulePref } from '../personal';
import { parseMessage, parseClause, bestMatches, breakdown, takeTime, takeDate, takeRange, type Intent } from './parse';
import * as C from '../core/commands';
import { pick } from './voice';
import { routeCommand, greetExtras, offerMediaReview } from './flows';
import { mute as muteType, assistOf } from './levels';
import { reflect } from './reflect';
import { dayState, latestStartAt, morningInProgress, type DayState } from '../core/dayStart';
import { freeMinutes } from '../features/briefing';
import { outsideEventsOn } from '../features/calendars';
import { timelineFor } from '../planner/model';
import { briefingEvents, offerPlanning, runningLateChat, tomorrowHeadsUp } from './prepChat';
import { KT_ASK, KT_SAVE, killTimeChat, saveForLater } from './ktChat';

// ── conversation model ──────────────────────────────────────
export interface Option { label: string; value: string; hint?: string; color?: string }
/** Navigation buttons shown under a question (only the ones that apply). */
export type Ctl = 'back' | 'later' | 'restart' | 'progress' | 'summary' | 'other';
export const CTL_LABEL: Record<Ctl, string> = { back: '← Back', later: 'Save for later', restart: 'Start over', progress: 'Progress', summary: 'Back to summary', other: 'Do something else' };
/** Pressing a control resolves the question with this token. */
export const ctl = (c: Ctl) => `__ctl:${c}`;
export const isCtl = (a: unknown, c?: Ctl): a is string => typeof a === 'string' && (c ? a === ctl(c) : a.startsWith('__ctl:'));
type Common = { controls?: Ctl[] };
export type Ask = Common & (
  | { kind: 'choice'; options: Option[]; /** Typed text is also an answer. */ free?: boolean; /** Already-chosen answer, highlighted. */ current?: string }
  | { kind: 'photo'; skipLabel?: string }
  | { kind: 'edit'; value: string; saveLabel?: string }
  | { kind: 'multi'; options: Option[]; doneLabel?: string; /** Pre-ticked. */ selected?: string[] }
  | { kind: 'text'; placeholder?: string; skipLabel?: string; /** Prefilled in the message box. */ value?: string }
  | { kind: 'number'; placeholder?: string; skipLabel?: string }
  /** The neurometer: “How neurotic are we?” 1–5 with a live preview. */
  | { kind: 'dial'; value: number });

export interface ReceiptLine { id: string; text: string; undo?: () => void; undone?: boolean }
export type Card =
  | { kind: 'help'; topics: Topic[] }
  | { kind: 'manual' }
  | { kind: 'suggest'; text: string; options: Option[]; onPick: (value: string) => void | Promise<void>; picked?: string; mutable?: string }
  | { kind: 'receipt'; lines: ReceiptLine[] }
  | { kind: 'review'; rows: ReviewRow[]; state: 'open' | 'saved' | 'cancelled' }
  | { kind: 'agenda'; title: string; entries: { key: string; title: string; time?: string; icon: string; overdue?: boolean; done: boolean }[] }
  | { kind: 'nudges'; entries: { key: string; title: string; icon: string; overdue?: boolean; taskId?: string }[] };

/** One line of a "Here's what I heard" card. `auto` keeps what the parser found (water, event, shopping…). */
export type Choice = 'todo' | 'note' | 'skip' | 'auto';
export interface ReviewRow { id: string; text: string; choice: Choice; auto?: { label: string; intent: Intent } }
export interface Msg { id: string; from: 'me' | 'bot'; text?: string; card?: Card; at: number }

type Answer = string | string[] | null;
interface Pending { ask: Ask; resolve: (a: Answer) => void }

let messages: Msg[] = [];
let pending: Pending | null = null;
const queue: string[] = [];
function drain() { if (pending || busy || mode !== 'idle') return; const next = queue.shift(); if (next) void handleText(next); }
let busy = false;
type Mode = 'idle' | 'morning' | 'night' | 'dump' | 'setup' | 'plan' | 'wizard';
let mode = 'idle' as Mode;
const listeners = new Set<() => void>();
let snap = { messages, pending: null as Ask | null, busy, mode: mode as typeof mode };
const emit = () => { messages = [...messages]; snap = { messages, pending: pending?.ask ?? null, busy, mode }; listeners.forEach((l) => l()); };
export const subscribe = (cb: () => void) => { listeners.add(cb); return () => listeners.delete(cb); };
export const snapshot = () => snap;

const say = (text: string, card?: Card) => { messages.push({ id: uid('m'), from: 'bot', text, card, at: Date.now() }); if (messages.length > 80) messages = messages.slice(-80); emit(); };
const show = (card: Card) => say('', card);
const ask = (text: string, a: Ask): Promise<Answer> => new Promise((resolve) => { say(text); pending = { ask: a, resolve }; emit(); });

const S = () => getState();
/** Pieces the conversation flows (flows.ts) build on. */
export const io = {
  ask: (text: string, a: Ask) => ask(text, a), say: (text: string, card?: Card) => say(text, card), show: (card: Card) => show(card),
  line: (text: string, undo?: () => void) => line(text, undo), receipt: (lines: ReceiptLine[]) => { if (lines.length) show({ kind: 'receipt', lines }); },
  apply: (it: Intent) => apply(it), setMode: (m: Mode) => { mode = m; emit(); }, idle: () => { mode = 'idle'; emit(); drain(); },
  mode: () => mode,
};
/** Someone tapped an option on a suggestion card. */
export async function pickSuggestion(card: Extract<Card, { kind: 'suggest' }>, value: string) {
  if (card.picked) return; card.picked = value; emit();
  const label = card.options.find((o) => o.value === value)?.label ?? value;
  messages.push({ id: uid('m'), from: 'me', text: label, at: Date.now() }); emit();
  if (value === '__mute' && card.mutable) { muteType(card.mutable); say('Got it, I won’t suggest that again. (You can undo this in Assistant settings.)'); return; }
  if (value === '__later') { say('No problem.'); return; }
  if (value === '__stay') return;
  await card.onPick(value);
}
const today = () => dateKey(clock());
const name = () => S().settings.name?.trim();

// ── module & level awareness ────────────────────────────────
/** A tracker is usable when its old switch and its module are both on. */
export function trackerEnabled(tracker: string): boolean {
  const mod = TRACKER_MODULE[tracker];
  return trackerOn(S(), tracker) && (mod == null || personalNow().enabled(mod));
}
const levelFor = (tracker: string) => { const mod = TRACKER_MODULE[tracker]; const P = personalNow(); return (mod && P.modules[mod]?.detailLevel) || P.prefs.defaultDetailLevel; };
const accountability = () => personalNow().prefs.accountabilityLevel;

// ── duplicate guard ─────────────────────────────────────────
const recent = new Map<string, number>();
const sig = (i: Intent) => `${i.k}:${i.text.toLowerCase().replace(/\s+/g, ' ')}`;

// ── public API used by the UI ───────────────────────────────
export function greet() {
  if (messages.length) return;
  const st = S(); const t = today();
  let seen = false; try { seen = localStorage.getItem('neura.greeted') === '1'; localStorage.setItem('neura.greeted', '1'); } catch { /* */ }
  const hi = seen ? pick([`Hey${name() ? ` ${name()}` : ''}! What’s up?`, `Hi${name() ? ` ${name()}` : ''}! What do you need?`, `Hey${name() ? ` ${name()}` : ''} 👋`]) : `Hi${name() ? ` ${name()}` : ''}! Tell me what you did or need to do and I’ll file it. Type, talk, or tap ＋ to see everything I can do.`;
  say(hi);
  const due = checkInDue();
  const mp = st.morning[t];
  const morningDue = due === 'morning';
  const nightDue = due === 'night';
  if (morningDue) say(mp?.briefedAt ? 'Want to pick up your morning where we left off?' : 'Your morning check-in is ready whenever you are. Say “good morning” or tap below.');
  else if (mp?.completedAt && !mp.committedAt && trackerEnabled('morning') && dayState(st, t, clock()) === 'planned') say('Your day’s planned. Ready to pick a start time for your morning routine?');
  else if (nightDue) say('Ready for your night check-in?');
  else if (accountability() >= 1) {
    const overdue = agendaFor(st, t, t).filter((e) => e.overdue && !e.done);
    if (overdue.length) say(`Heads up: ${overdue.length} thing${overdue.length > 1 ? 's are' : ' is'} overdue. Tap “What’s left?” to sort ${overdue.length > 1 ? 'them' : 'it'}.`);
  }
  greetExtras();
}

export function checkInDue(): 'morning' | 'night' | null {
  const st = S(); const t = today(); const m = toMin(hhmm(clock()));
  const now = clock();
  // Night waits while a (late) day has only just started.
  if (trackerEnabled('night') && !st.night[t]?.completedAt && m >= toMin(st.settings.nightTime) && !morningInProgress(st, t, now)) return 'night';
  // Morning = start of day, whatever the clock says: due once you're up, or from your morning time.
  const mp = st.morning[t];
  if (trackerEnabled('morning') && !mp?.completedAt && (mp?.awakeAt || (m >= toMin(st.settings.morningTime) && m < toMin(st.settings.nightTime)))) return 'morning';
  return null;
}

const YES = /^(y|ya|yah|yeah|yes|yep|yup|ok|okay|sure|sounds good|looks good|perfect|do it|go|good|correct|right)\b/i;
const NO = /^(n|no|nah|nope|not now|later|no thanks)\b/i;
const norm = (x: string) => x.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9: ]/g, ' ').replace(/\s+/g, ' ').trim();
/** Read a typed answer against the chips: exact, number ("3"), time ("8", "8:30am"), yes/no, or a close word match. */
export function matchOption(options: Option[], typed: string): Option | undefined {
  const t = norm(typed); if (!t) return;
  const exact = options.find((o) => norm(o.label) === t || o.value.toLowerCase() === typed.trim().toLowerCase());
  if (exact) return exact;
  const num = t.match(/^(\d)\b/)?.[1];
  if (num) { const byNum = options.find((o) => norm(o.label).startsWith(num + ' ') || o.value === num); if (byNum && !/[:apm]/.test(t.slice(1))) return byNum; }
  if (options.some((o) => /^\d\d:\d\d$/.test(o.value))) {
    const tm = takeTime(/^\d{1,2}(:\d\d)?$/.test(t) ? `at ${t}${Number(t.split(':')[0]) < 12 && Number(t.split(':')[0]) >= 5 && !/pm/.test(t) ? 'am' : ''}` : typed).time;
    if (tm) { const hit = options.find((o) => o.value === tm); return hit ?? { label: typed, value: tm }; }
  }
  if (YES.test(t)) { const y = options.find((o) => /^(yes|y)$/.test(o.value) || /^(yes|yep|sure|do it|show me)/i.test(o.label)); if (y) return y; }
  if (NO.test(t)) { const n = options.find((o) => /^(no|later|skip|leave)$/.test(o.value) || /^(no|not now|later|i.?ll)/i.test(o.label)); if (n) return n; }
  const starts = options.filter((o) => norm(o.label).startsWith(t) || norm(o.label).replace(/^\d+ /, '').startsWith(t));
  if (starts.length === 1) return starts[0];
  const words = t.split(' ').filter((w) => w.length > 2);
  const scored = options.map((o) => ({ o, n: words.filter((w) => norm(o.label).includes(w)).length })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
  if (scored.length && (scored.length === 1 || scored[0].n > scored[1].n)) return scored[0].o;
  return undefined;
}

/** The user typed or dictated something. */
export async function send(text: string, echo = true) {
  const body = text.trim(); if (!body) return;
  if (echo) { messages.push({ id: uid('m'), from: 'me', text: body, at: Date.now() }); emit(); }
  if (pending) {
    const p = pending; const a = p.ask;
    // Typed navigation words work like the control buttons.
    const typedCtl: [Ctl, RegExp][] = [['back', /^(back|go back|previous|undo that answer|change (my |that |the )?(last )?answer)$/i], ['later', /^(save for later|finish later|pause|later)$/i], ['restart', /^(start over|restart|from the top)$/i], ['progress', /^(progress|how far (along )?am i|where are we)$/i], ['summary', /^(summary|back to (the )?summary|return to summary)$/i]];
    for (const [c, re] of typedCtl) if (a.controls?.includes(c) && re.test(body)) { pending = null; emit(); p.resolve(ctl(c)); return; }
    // Typing “skip” (or the skip button's words) works like tapping Skip.
    const skipWords = 'skipLabel' in a && a.skipLabel ? norm(a.skipLabel) : '';
    if (/^(skip|skip it|skip this|pass)$/i.test(body) || (skipWords && norm(body) === skipWords)) { pending = null; emit(); p.resolve(null); return; }
    if (a.kind === 'multi' && a.doneLabel && norm(body) === norm(a.doneLabel)) { pending = null; emit(); p.resolve([]); return; }
    if (a.kind === 'text') { pending = null; emit(); p.resolve(body); return; }
    if (a.kind === 'number') { const n = Number(body.replace(/[^0-9.]/g, '')); if (body && !Number.isNaN(n) && /\d/.test(body)) { pending = null; emit(); p.resolve(String(n)); return; } }
    if (a.kind === 'choice') { const o = a.free ? a.options.find((x) => x.label.toLowerCase() === body.toLowerCase() || x.value === body.toLowerCase()) : matchOption(a.options, body); if (o) { pending = null; emit(); p.resolve(o.value); return; } if (a.free && !/^(skip|never ?mind|cancel|stop)$/i.test(body)) { pending = null; emit(); p.resolve(body); return; } }
    if (a.kind === 'multi' && !/^(skip|never ?mind|cancel|stop)$/i.test(body)) {
      const parts = body.split(/,|\band\b|&|\+|\n/i).map((x) => x.trim()).filter(Boolean);
      const picked = parts.map((x) => matchOption(a.options, x)?.value ?? null);
      if (/^(none|nothing|no|nope)$/i.test(body)) { pending = null; emit(); p.resolve([]); return; }
      if (/^(all|all of (them|it|these)|everything)$/i.test(body)) { pending = null; emit(); p.resolve(a.options.map((x) => x.value)); return; }
      if (picked.some(Boolean)) { pending = null; emit(); p.resolve([...new Set(picked.map((v, i) => v ?? parts[i]))]); return; }
    }
    if (a.kind === 'dial') { const n = Number(body.match(/[1-5]/)?.[0]); if (n) { pending = null; emit(); p.resolve(String(n)); return; } }
    if (a.kind === 'edit' && !/^(skip|cancel)$/i.test(body)) { pending = null; emit(); p.resolve(body); return; }
    if (/^(skip|never ?mind|cancel|stop)$/i.test(body)) { pending = null; emit(); p.resolve(null); return; }
    if (mode === 'setup' || ((mode === 'morning' || mode === 'night') && (a.kind === 'choice' || a.kind === 'multi'))) {
      // Not an answer. Maybe they want to do something else: offer to pause (progress is saved) and do that.
      if (body.split(/\s+/).length >= 2) {
        show({ kind: 'suggest', text: `That doesn’t look like an answer to the question. Want me to pause ${mode === 'setup' ? 'setup' : 'the check-in'} and do “${body.length > 40 ? `${body.slice(0, 40)}…` : body}” instead? Your progress is saved.`, options: [{ label: 'Yes, do that', value: 'go' }, { label: 'No, back to the question', value: '__stay' }], onPick: async (v) => { if (v !== 'go') return; cancel(); await send(body); } });
      } else say(`I didn’t catch that one. Tap an answer above, type one of them, or say “skip”.`);
      return;
    }
    // Not an answer: hold it and file it once this question is settled.
    queue.push(body);
    say('Noted, I’ll file that next. First, the question above 👆');
    return;
  }
  const plain = body.replace(/[’‘]/g, "'"); // phone keyboards type curly apostrophes
  if (await choreChat(plain)) return;
  if (KT_SAVE.test(plain.replace(/[.!]+$/, ''))) { saveForLater(plain); return; }
  if (KT_ASK.test(plain)) { killTimeChat(plain); return; }
  if (/^(i'?m |im |i am )?(running late|late)\b|^help,? i'?m late|^running behind/i.test(plain)) return runningLateChat();
  if (await routeCommand(body)) return;
  if (/^(morning|morning check.?in|good morning)$/i.test(body)) return startMorning();
  if (/^(night|night check.?in|nightly|good ?night|evening check.?in)$/i.test(body)) return startNight();
  if (/^(brain ?dump|dump)$/i.test(body)) return startDump();
  if (/^(what'?s left|whats left|what do i have|today|overdue|what'?s next)\??$/i.test(body)) return whatsLeft();
  if (/^(undo|undo that|oops)$/i.test(body)) return undoLast();
  if (/^(help|\?)$/i.test(body)) return help();
  if (/^(manual|the manual|guide|user guide|instructions|how does this work|how do i use this)\??$/i.test(body)) { show({ kind: 'manual' }); return; }
  if (isHowQuestion(body)) {
    const found = searchManual(body);
    if (found.length) { show({ kind: 'help', topics: found }); return; }
    say('I don’t have a guide for that yet. Here’s the manual to browse:'); show({ kind: 'manual' }); return;
  }
  if (/^(i'?m |im )?(overwhelmed|stressed|too much|where do i start|what first|help me prioriti[sz]e)/i.test(body)) return pickTop3();
  await handleText(body);
}

/** The user tapped an answer chip (or Done on a multi-select). */
export function answer(value: Answer, label?: string) {
  if (!pending) return;
  const p = pending; pending = null;
  const opts = 'options' in p.ask ? p.ask.options : [];
  const shown = label ?? (Array.isArray(value) ? (value.length ? value.map((v) => opts.find((o) => o.value === v)?.label ?? v).join(', ') : 'None') : value ?? 'Skip');
  messages.push({ id: uid('m'), from: 'me', text: shown, at: Date.now() }); emit();
  p.resolve(value);
}

/** A navigation control under a question was tapped. “Do something else” leaves the flow (progress is kept). */
export function control(c: Ctl) {
  if (!pending) return;
  if (c === 'other') { messages.push({ id: uid('m'), from: 'me', text: 'Do something else', at: Date.now() }); cancel(); say('Sure. Your progress is saved. What do you want to do? Tap ＋ for everything I can help with.'); return; }
  answer(ctl(c), CTL_LABEL[c]);
}

export function cancel() { if (pending) { const p = pending; pending = null; p.resolve(null); } mode = 'idle'; emit(); }
export function reset() { cancel(); queue.length = 0; messages = []; emit(); }

// ── data entry ──────────────────────────────────────────────
async function handleText(text: string, sideNote = false) {
  busy = true; emit();
  const intents = parseMessage(text, { today: today() });
  // Several things at once, or anything unclear: show what I heard first and let them fix it.
  const unclear = intents.some((i) => i.k === 'chat' || i.k === 'inbox');
  if (intents.length >= 4 || (intents.length >= 2 && unclear)) {
    busy = false;
    show({ kind: 'review', rows: intents.map(toRow), state: 'open' });
    return;
  }
  if (intents.length === 1 && intents[0].k === 'chat') { busy = false; say(isHowQuestion(text) ? 'Try asking “how do I…” and I’ll find it in the manual.' : 'I’m listening. Tell me what you need to do, or what you did, and I’ll sort it.'); drain(); return; }
  const lines: ReceiptLine[] = [];
  for (const it of intents) {
    try { const l = await apply(it); lines.push(...l); }
    catch (e) { console.error(e); lines.push({ id: uid('r'), text: `Couldn't save “${it.text}”. Nothing changed.` }); }
  }
  busy = false;
  if (lines.length) show({ kind: 'receipt', lines });
  else if (!sideNote) say('Got it, nothing to change there.');
  emit();
  drain();
}

const line = (text: string, undo?: () => void): ReceiptLine => ({ id: uid('r'), text, undo });

const AUTO_LABEL: Partial<Record<Intent['k'], string>> = { water: '💧 Water', expense: '💸 Spending', income: '💵 Income', event: '📅 Event', done: '✅ Mark done', meds: '💊 Meds', shop: '🛒 Shopping', food: '🍽️ Food', journal: '📔 Journal', plant: '🪴 Plant', watched: '🎬 Watched', reading: '📚 Reading', move: '↪️ Move' };
function rowText(i: Intent) {
  switch (i.k) {
    case 'task': return i.title + (i.due ? ` (${i.due === today() ? 'today' : i.due === addDays(today(), 1) ? 'tomorrow' : i.due})` : '');
    case 'inbox': return i.body;
    case 'shop': return i.items.join(', ');
    case 'event': return i.title;
    default: return i.text;
  }
}
function toRow(i: Intent): ReviewRow {
  const label = AUTO_LABEL[i.k];
  return { id: uid('rv'), text: rowText(i), choice: i.k === 'task' ? 'todo' : i.k === 'chat' ? 'skip' : i.k === 'inbox' ? 'note' : 'auto', auto: label ? { label, intent: i } : undefined };
}
/** Turn a reviewed row back into something to save. */
function rowIntent(r: ReviewRow): Intent | null {
  if (r.choice === 'skip' || !r.text.trim()) return null;
  const text = r.text.trim().replace(/\s*\((today|tomorrow|\d{4}-\d{2}-\d{2})\)$/i, ' $1');
  if (r.choice === 'note') return { k: 'inbox', body: text, text };
  if (r.choice === 'auto' && r.auto) return r.text === rowText(r.auto.intent) ? r.auto.intent : parseClause(text, { today: today() });
  const p = parseClause(text, { today: today() });
  if (p.k === 'task') return p;
  const d = takeDate(text, today()); const t = takeTime(d.rest);
  const title = t.rest.replace(/\s+/g, ' ').replace(/^(to|i need to|need to)\s+/i, '').trim();
  return { k: 'task', title: title ? title[0].toUpperCase() + title.slice(1) : text, due: d.date ?? (t.time ? today() : undefined), time: t.time, remind: false, homework: /\b(essay|homework|assignment|paper|study)\b/i.test(text), text };
}
/** Save the rows from a review card. */
export async function saveReview(card: Extract<Card, { kind: 'review' }>, rows: ReviewRow[]) {
  if (card.state !== 'open' || busy) return;
  card.state = 'saved'; card.rows = rows; busy = true; emit();
  const lines: ReceiptLine[] = [];
  for (const r of rows) {
    const it = rowIntent(r); if (!it) continue;
    try { lines.push(...(await apply(it))); }
    catch (e) { console.error(e); lines.push(line(`Couldn't save “${r.text}”. Nothing changed.`)); }
  }
  busy = false;
  if (lines.length) show({ kind: 'receipt', lines }); else say('Nothing saved.');
  drain();
}
export function cancelReview(card: Extract<Card, { kind: 'review' }>) { card.state = 'cancelled'; say('Okay, nothing saved.'); }
export function undoLine(l: ReceiptLine) { if (l.undone || !l.undo) return; l.undo(); l.undone = true; emit(); }
function undoLast() {
  const r = [...messages].reverse().find((m) => m.card?.kind === 'receipt' && m.card.lines.some((x) => x.undo && !x.undone));
  if (!r || r.card?.kind !== 'receipt') return say('Nothing recent to undo.');
  for (const l of r.card.lines) undoLine(l);
  say('Undone.');
}

const TRACKER_FOR: Partial<Record<Intent['k'], string>> = { water: 'water', expense: 'transactions', income: 'transactions', event: 'events', meds: 'meds', shop: 'shopping', food: 'food', journal: 'journal', plant: 'plants', watched: 'movies', reading: 'books' };

async function ensureOn(tracker: string, what: string): Promise<'on' | 'inbox' | 'skip'> {
  if (trackerEnabled(tracker)) return 'on';
  const a = await ask(`${what} is switched off right now. What should I do with it?`, { kind: 'choice', options: [{ label: 'Turn it on and save', value: 'on' }, { label: 'Put it in my inbox', value: 'inbox' }, { label: 'Skip it', value: 'skip' }] });
  if (a === 'on') {
    const mod = TRACKER_MODULE[tracker]; if (mod) setModulePref(mod, { enabled: true });
    act(A.toggleTracker, tracker, true);
    return 'on';
  }
  return a === 'inbox' ? 'inbox' : 'skip';
}

const LABEL: Record<string, string> = { water: 'Hydration', transactions: 'Spending', events: 'Calendar', meds: 'Medication', shopping: 'Shopping list', food: 'Food log', journal: 'Journal', plants: 'Plant care', movies: 'Movies & TV', books: 'Books', todos: 'To-dos', homework: 'Homework' };

/** Write one intent. Returns receipt lines (with undo) or [] if skipped. */
async function apply(it: Intent): Promise<ReceiptLine[]> {
  const t = today(); const st = S();
  const petLines = petAction(it.text);
  if (petLines) return petLines;
  // Duplicate guard for things that are easy to double-log.
  if (['water', 'expense', 'income', 'food', 'shop'].includes(it.k)) {
    const last = recent.get(sig(it));
    if (last && Date.now() - last < 10 * 60_000) {
      const a = await ask(`You logged “${it.text}” a few minutes ago. Log it again?`, { kind: 'choice', options: [{ label: 'Yes, again', value: 'yes' }, { label: 'No, that was a repeat', value: 'no' }] });
      if (a !== 'yes') return [line(`Skipped repeat: “${it.text}”.`)];
    }
  }
  const tracker = it.k === 'task' || it.k === 'inbox' ? (it.k === 'task' && it.homework ? 'homework' : 'todos') : TRACKER_FOR[it.k];
  if (tracker) {
    const on = await ensureOn(tracker, LABEL[tracker] ?? tracker);
    if (on === 'skip') return [line(`Skipped “${it.text}”.`)];
    if (on === 'inbox') return addInbox(it.text);
  }
  recent.set(sig(it), Date.now());

  switch (it.k) {
    case 'water': {
      const u = st.settings.waterUnit;
      const ml = it.unit === 'ml' ? it.amount : it.unit === 'oz' ? it.amount * 29.57 : it.amount * 250;
      const amt = u === it.unit ? it.amount : Math.max(1, Math.round(u === 'glass' ? ml / 250 : u === 'oz' ? ml / 29.57 : ml));
      act(A.addWater, t, amt);
      const total = S().water[t] ?? 0;
      const unitLabel = u === 'glass' ? (amt === 1 ? 'glass' : 'glasses') : u;
      return [line(`💧 Water +${amt} ${unitLabel} (${total}/${st.settings.waterGoal} today)`, () => act(A.addWater, t, -amt))];
    }
    case 'expense': case 'income': {
      let amount = it.amount;
      if (amount == null) {
        const a = await ask(`How much was ${it.k === 'income' ? 'it' : `“${it.note}”`}?`, { kind: 'number', placeholder: 'e.g. 12.50', skipLabel: "Don't log it" });
        if (a == null) return [line(`Didn't log “${it.text}”.`)];
        amount = Number(a);
      }
      let category = it.k === 'income' ? 'Income' : it.category;
      if (it.k === 'expense' && category === 'Other' && levelFor('transactions') >= 3) {
        const cats = ['Groceries', 'Eating out', 'Transport', 'Shopping', 'Health', 'Fun', 'Housing', 'Utilities', 'Other'];
        const a = await ask(`What kind of spending was “${it.note}”?`, { kind: 'choice', options: cats.map((c) => ({ label: c, value: c })) });
        if (typeof a === 'string') category = a;
      }
      const id = uid('tx');
      act(A.upsert, 'transactions', { id, date: it.date, amount: Math.round(amount * 100) / 100, type: it.k, category, note: it.note, createdAt: clock() });
      const cur = st.finance.currency;
      return [line(it.k === 'income' ? `💵 Income ${money(amount, cur)}: ${it.note}` : `💸 Spent ${money(amount, cur)} on ${it.note} (${category})`, () => act(A.remove, 'transactions', id))];
    }
    case 'task': {
      const dup = st.tasks.find((x) => x.title.toLowerCase() === it.title.toLowerCase() && !isTaskDone(st, x));
      if (dup) return [line(`📝 “${dup.title}” is already on your list${dup.due ? ` (${dup.due === t ? 'today' : dup.due})` : ''}.`)];
      let due = it.due, time = it.time;
      if (it.remind && !time) {
        const a = await ask(`When should I remind you to ${it.title.toLowerCase()}?`, { kind: 'choice', options: [{ label: 'In an hour', value: 'hour' }, { label: 'This evening', value: 'evening' }, { label: 'Tomorrow morning', value: 'tmrw' }, { label: 'No reminder', value: 'none' }] });
        const nowMin = toMin(hhmm(clock()));
        if (a === 'hour') { due = due ?? t; time = fromMin(Math.min(nowMin + 60, 23 * 60 + 59)); }
        else if (a === 'evening') { due = due ?? t; time = '18:30'; }
        else if (a === 'tmrw') { due = addDays(t, 1); time = S().settings.morningTime; }
      }
      const id = uid('tk');
      const task: Task = { id, title: it.title, kind: it.homework && trackerEnabled('homework') ? 'homework' : 'todo', priority: 'medium', due, dueTime: time, subtasks: [], createdAt: clock(), ...(time ? { alarm: { enabled: it.remind || levelFor('todos') >= 3, retryMin: st.settings.defaultRetryMin, time } } : {}) };
      act(A.upsert, 'tasks', task);
      const when = due ? ` for ${relWord(due)}${time ? ` at ${fmtTime(time, st.settings.timeFormat)}` : ''}` : '';
      return [line(`${task.kind === 'homework' ? '📚' : '✅'} Added “${it.title}”${when}${task.alarm?.enabled ? ' with a reminder' : ''}`, () => act(A.remove, 'tasks', id))];
    }
    case 'event': {
      // Fill in what's missing, one question at a time (date → time → reminder).
      let date = it.date, time = it.time, endTime = it.endTime;
      if (!date) {
        const a = await ask(pick(['When is it?', 'What day is that?', 'When’s that happening?']), { kind: 'text', placeholder: 'e.g. next Tuesday', skipLabel: 'Not sure yet' });
        if (typeof a !== 'string') { return addInbox(it.title); }
        const d = takeDate(a, t); date = d.date ?? t;
        const rr = takeRange(d.rest); if (rr.time) { time = rr.time; endTime = rr.endTime; } else time = takeTime(d.rest).time ?? time;
      }
      if (!time) {
        const a = await ask(`What time is “${it.title}”?`, { kind: 'text', placeholder: 'e.g. 3pm', skipLabel: 'All day / not sure' });
        if (typeof a === 'string') { const r = takeRange(a); if (r.time) { time = r.time; endTime = r.endTime; } else time = takeTime(/\d/.test(a) && !/at /i.test(a) ? `at ${a}` : a).time; }
      } else if (it.ambiguous && endTime) {
        const pm = `${fmtTime(time, st.settings.timeFormat)}–${fmtTime(endTime, st.settings.timeFormat)}`;
        const am = `${fmtTime(fromMin(toMin(time) % 720), st.settings.timeFormat)}–${fmtTime(fromMin(toMin(endTime) % 720), st.settings.timeFormat)}`;
        if (pm !== am) {
          const a = await ask(`Just checking: ${pm}?`, { kind: 'choice', options: [{ label: pm, value: 'pm' }, { label: am, value: 'am' }] });
          if (a === 'am') { time = fromMin(toMin(time) % 720); endTime = fromMin(toMin(endTime) % 720); }
        }
      }
      let remindMin: number | null = null;
      if (time) {
        const a = await ask(pick(['Want a reminder beforehand?', 'Should I remind you before it?', 'Reminder before it?']), { kind: 'choice', options: [{ label: '30 min before', value: '30' }, { label: 'An hour before', value: '60' }, { label: '2 hours before', value: '120' }, { label: 'The day before', value: '1440' }, { label: 'No reminder', value: 'none' }] });
        remindMin = a == null || a === 'none' ? null : Math.min(Number(a), toMin(time));
      }
      const r = C.createEvent({ title: it.title, date, time, endTime, kind: it.kind, remindMin });
      if (!r.ok) return [line(r.error)];
      const when = `${relWord(date)}${time ? ` at ${fmtTime(time, st.settings.timeFormat)}` : ''}${endTime && time ? `–${fmtTime(endTime, st.settings.timeFormat)}` : ''}`;
      const rem = remindMin == null ? '' : remindMin >= 1440 ? ' · reminder the day before' : ` · reminder ${remindMin >= 60 ? `${remindMin / 60} hour${remindMin > 60 ? 's' : ''}` : `${remindMin} min`} before`;
      if (time && r.id && it.kind !== 'class') setTimeout(() => offerPlanning(r.id!), 0);
      return [line(`📅 ${it.title}, ${when}${rem}`, r.undo)];
    }
    case 'done': return markDone(it.query, it.text);
    case 'meds': return takeMeds(it.query);
    case 'shop': { const r = C.addShoppingItem(it.items); return [line(r.ok ? r.summary : r.error, r.ok ? r.undo : undefined)]; }
    case 'food': {
      const id = uid('fd');
      act(A.upsert, 'food', { id, date: t, time: hhmm(clock()), meal: it.meal, text: it.what });
      return [line(`🍽️ ${cap(it.meal)}: ${it.what}`, () => act(A.remove, 'food', id))];
    }
    case 'journal': {
      const prev = st.journal[t]?.text;
      act(A.saveJournal, t, prev ? `${prev}\n\n${it.body}` : it.body);
      return [line(`📓 Added to today's journal`, () => act(A.saveJournal, t, prev ?? ''))];
    }
    case 'plant': {
      const hits = bestMatches(it.query, st.plants, (p) => `${p.name} ${p.species ?? ''}`);
      let plant = hits[0];
      if (!st.plants.length) return [line(`🪴 You don't have any plants set up yet, so I couldn't log “${it.query}”.`)];
      if (hits.length !== 1) {
        const a = await ask(hits.length ? 'Which plant?' : `Which plant is “${it.query}”?`, { kind: 'choice', options: (hits.length ? hits : st.plants).slice(0, 8).map((p) => ({ label: p.name, value: p.id })) });
        plant = st.plants.find((p) => p.id === a)!; if (!plant) return [];
      }
      const logId = uid('pl');
      act((s: AppState) => { const p = s.plants.find((x) => x.id === plant.id); if (p) p.log.push({ id: logId, date: t, action: 'water' }); delete s.alarms[`plant:${plant.id}@${t}`]; });
      return [line(`🪴 Watered ${plant.name}`, () => act((s: AppState) => { const p = s.plants.find((x) => x.id === plant.id); if (p) p.log = p.log.filter((l) => l.id !== logId); }))];
    }
    case 'watched': {
      const ex = bestMatches(it.title, st.movies, (m) => m.title, 0.8)[0];
      if (ex) {
        const before = { ...ex };
        act(A.upsert, 'movies', { ...ex, status: 'watched', watchedOn: t });
        setTimeout(() => offerMediaReview('movies', ex.id), 0);
        return [line(`📺 Marked “${ex.title}” watched`, () => act(A.upsert, 'movies', before))];
      }
      const id = uid('mv');
      act(A.upsert, 'movies', { id, title: it.title, status: 'watched', watchedOn: t });
      setTimeout(() => offerMediaReview('movies', id), 0);
      return [line(`📺 Logged “${it.title}” as watched`, () => act(A.remove, 'movies', id))];
    }
    case 'reading': {
      const ex = bestMatches(it.title, st.books, (b) => b.title, 0.8)[0];
      const status = it.finished ? 'finished' : 'reading';
      if (ex) {
        const before = { ...ex };
        act(A.upsert, 'books', { ...ex, status, ...(it.finished ? { finishedOn: t } : { startedOn: ex.startedOn ?? t }) });
        if (it.finished) setTimeout(() => offerMediaReview('books', ex.id), 0);
        return [line(`📚 “${ex.title}” → ${status}`, () => act(A.upsert, 'books', before))];
      }
      const id = uid('bk');
      act(A.upsert, 'books', { id, title: it.title, status, startedOn: t, ...(it.finished ? { finishedOn: t } : {}) });
      if (it.finished) setTimeout(() => offerMediaReview('books', id), 0);
      return [line(`📚 Added “${it.title}” (${status})`, () => act(A.remove, 'books', id))];
    }
    case 'move': {
      const open = st.tasks.filter((x) => !isTaskDone(st, x) && (!x.repeat || x.repeat.kind === 'none'));
      let hits = bestMatches(it.query, open, (x) => x.title);
      if (hits.length > 1) {
        const a = await ask('Which one?', { kind: 'choice', options: hits.slice(0, 6).map((x) => ({ label: x.title, value: x.id })) });
        hits = hits.filter((x) => x.id === a);
      }
      const task = hits[0];
      if (!task) return [line(`I couldn't find a one-off task matching “${it.query}”. Recurring things can be skipped from their tracker.`)];
      const before = task.due;
      act((s: AppState) => { const x = s.tasks.find((y) => y.id === task.id); if (x) x.due = it.to; });
      return [line(`↪️ Moved “${task.title}” to ${relWord(it.to)}`, () => act((s: AppState) => { const x = s.tasks.find((y) => y.id === task.id); if (x) x.due = before; }))];
    }
    case 'inbox': return addInbox(it.body);
    case 'chat': return [];
  }
}

// ── pets: "fed Luna", "walked the dog", "gave Max his meds" ──
const PET_KIND: [RegExp, PetCareKind][] = [
  [/\b(gave|give|given)\b.*\b(meds?|pills?|medicine|dose|tablets?|flea|heartworm|drops)\b|\bmeds?\b/i, 'meds'],
  [/\b(fed|feed|fed up|breakfast|dinner|ate)\b/i, 'feed'],
  [/\b(walked|walk|walkies)\b/i, 'walk'],
  [/\b(litter|scooped|scoop)\b/i, 'litter'],
  [/\b(brushed|groomed|bathed|bath|nails?)\b/i, 'groom'],
  [/\b(played|play)\b/i, 'play'],
  [/\b(cleaned|changed)\b.*\b(tank|cage|bowl|hutch|enclosure)\b/i, 'clean'],
];
const SPECIES_WORDS: [RegExp, string][] = [[/\b(dogs?|puppy|pup|doggo)\b/i, 'dog'], [/\b(cats?|kitty|kitten)\b/i, 'cat'], [/\b(fish)\b/i, 'fish'], [/\b(birds?)\b/i, 'bird'], [/\b(rabbits?|bunny|bunnies)\b/i, 'rabbit']];
const PET_WINDOW_MIN = 120;
const PET_VERB: Partial<Record<PetCareKind, string>> = { feed: 'fed', walk: 'walked', meds: 'meds', litter: 'litter scooped', groom: 'groomed', play: 'played', clean: 'cleaned' };
/** "fed the cat 3 times", "twice", "three times" → 3. Capped at 10 so a typo can't flood the log. */
export function petTimes(text: string): number {
  const W: Record<string, number> = { once: 1, twice: 2, thrice: 3, two: 2, three: 3, four: 4, five: 5, six: 6 };
  const m = text.match(/\b(\d+|two|three|four|five|six)\s*(?:x|times)\b|\b(once|twice|thrice)\b/i);
  if (!m) return 1;
  const v = m[1] ? (W[m[1].toLowerCase()] ?? Number(m[1])) : W[m[2].toLowerCase()];
  return Math.max(1, Math.min(10, v || 1));
}
function petAction(text: string): ReceiptLine[] | null {
  const st = S(); const pets = (st.pets ?? []).filter((p) => !p.archived);
  if (!pets.length || !trackerEnabled('pets')) return null;
  const kind = PET_KIND.find(([re]) => re.test(text))?.[1];
  if (!kind) return null;
  const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let targets = pets.filter((p) => new RegExp(`\\b${esc(p.name)}\\b`, 'i').test(text));
  if (!targets.length) for (const [re, sp] of SPECIES_WORDS) if (re.test(text)) targets.push(...pets.filter((p) => p.species === sp));
  if (!targets.length && /\b(the pets|the animals|everyone|all of them)\b/i.test(text)) targets = pets;
  if (!targets.length) return null;
  const t = today(); const nowMin = toMin(hhmm(clock()));
  const times = petTimes(text);
  const lines: ReceiptLine[] = [];
  for (const pet of targets) {
    for (let n = 0; n < times; n++) {
      const careIds = new Set((S().petCare ?? []).filter((c) => c.petId === pet.id && c.kind === kind).map((c) => c.id));
      // Only tick off a scheduled job that's due around now (within 2 hours), so a 9am feed never ticks off dinner.
      const open = agendaFor(S(), t, t).filter((e) => e.src === 'petcare' && careIds.has(e.id) && !e.done && (!e.time || Math.abs(toMin(e.time) - nowMin) <= PET_WINDOW_MIN))
        .sort((a, b) => Math.abs(toMin(a.time ?? '12:00') - nowMin) - Math.abs(toMin(b.time ?? '12:00') - nowMin));
      if (open[0]) { lines.push(complete(open[0].key, open[0].title)); continue; }
      const logId = uid('pl');
      act((s: AppState) => { const p = s.pets.find((x) => x.id === pet.id); if (p) p.log.push({ id: logId, date: t, time: hhmm(clock()), kind }); });
      lines.push(line(`🐾 Logged ${kind === 'feed' ? 'a feed' : kind === 'meds' ? 'meds' : `a ${kind}`} for ${pet.name}`, () => act((s: AppState) => { const p = s.pets.find((x) => x.id === pet.id); if (p) p.log = p.log.filter((l) => l.id !== logId); })));
    }
    const c = petCountToday(S(), pet.id, kind, t);
    if (times > 1 || c.count > 1) lines.push(line(`${pet.emoji ?? '🐾'} ${pet.name}: ${PET_VERB[kind] ?? kind} ${c.count}× today`));
  }
  return lines;
}

function addInbox(text: string): ReceiptLine[] {
  const st = S();
  const dup = st.tasks.find((x) => x.title.toLowerCase() === text.toLowerCase() && !isTaskDone(st, x));
  if (dup) return [line(`📥 “${dup.title}” is already in your to-dos.`)];
  const id = uid('tk');
  act(A.upsert, 'tasks', { id, title: cap(text), notes: 'From the assistant (brain dump). Add a date when you know it.', kind: 'todo', priority: 'low', subtasks: [], createdAt: clock() } satisfies Task);
  return [line(`📥 Saved to your to-do inbox: “${cap(text)}”`, () => act(A.remove, 'tasks', id))];
}

function isTaskDone(s: AppState, t: Task) {
  if (t.repeat && t.repeat.kind !== 'none') return false;
  return !!s.completions[`task:${t.id}@once`];
}

/** Things that can be ticked off today: today's agenda plus undated to-dos. */
function doable(): Entry[] {
  const st = S(); const t = today();
  const ag = agendaFor(st, t, t).filter((e) => !e.done && e.src !== 'bill' && e.src !== 'sub');
  const undated = st.tasks.filter((x) => !x.due && (!x.repeat || x.repeat.kind === 'none') && !st.completions[`task:${x.id}@once`])
    .map((x): Entry => ({ key: `task:${x.id}@once`, src: 'task', id: x.id, date: t, title: x.title, cat: 'planning', tracker: 'todos', icon: '✅', blocksTime: false, done: false, route: { view: 'tracker', cat: 'planning', tracker: 'todos' } }));
  return [...ag, ...undated];
}

function complete(key: string, title: string): ReceiptLine {
  act(A.toggleKey, key, true);
  return line(`✔️ Done: ${title}`, () => act(A.toggleKey, key, false));
}

async function markDone(query: string, raw: string): Promise<ReceiptLine[]> {
  const opts = doable();
  let hits = bestMatches(query, opts, (e) => e.title);
  // Prefer one entry per item (meds can have several doses).
  hits = hits.filter((e, i) => hits.findIndex((x) => x.id === e.id) === i);
  if (hits.length > 1) {
    const a = await ask('Which one did you finish?', { kind: 'multi', options: hits.slice(0, 8).map((e) => ({ label: e.title, value: e.key, hint: e.overdue ? 'overdue' : e.time })), doneLabel: 'Mark done' });
    if (!Array.isArray(a) || !a.length) return [];
    return a.map((k) => complete(k, opts.find((e) => e.key === k)?.title ?? k));
  }
  if (hits.length === 1) return [complete(hits[0].key, hits[0].title)];
  const already = agendaFor(S(), today(), today()).find((e) => e.done && bestMatches(query, [e], (x) => x.title).length);
  if (already) return [line(`“${already.title}” is already ticked off today.`)];
  const a = await ask(`I couldn't find “${query}” on today's list. Log it as something you got done?`, { kind: 'choice', options: [{ label: 'Yes, log it', value: 'yes' }, { label: 'No', value: 'no' }] });
  if (a !== 'yes') return [];
  const id = uid('tk'); const t = today();
  act(A.upsert, 'tasks', { id, title: cap(query), kind: 'todo', priority: 'low', due: t, subtasks: [], createdAt: clock() } satisfies Task);
  act(A.toggleKey, `task:${id}@once`, true);
  return [line(`✔️ Logged “${cap(query)}” as done`, () => act(A.remove, 'tasks', id))];
}

async function takeMeds(query?: string): Promise<ReceiptLine[]> {
  const st = S(); const t = today();
  if (!st.meds.some((m) => m.active)) return [line('💊 You have no medications set up yet. Add them in the bathroom cabinet and I can log doses.')];
  let doses = agendaFor(st, t, t).filter((e) => e.src === 'med' && !e.done);
  if (query && !/^(meds?|medication|medicine|pills?)$/i.test(query.replace(/^(my|the|all my)\s+/i, ''))) {
    const ids = new Set(bestMatches(query, st.meds.filter((m) => m.active), (m) => m.name).map((m) => m.id));
    doses = doses.filter((d) => ids.has(d.id));
    if (!ids.size) return [line(`💊 I couldn't match “${query}” to one of your medications. Nothing logged.`)];
  }
  if (!doses.length) return [line('💊 All your doses for today are already logged.')];
  const nowMin = toMin(hhmm(clock()));
  // Log the earliest open dose per medication that's due by roughly now.
  const due = doses.filter((d) => !d.time || toMin(d.time) <= nowMin + 90);
  const pick = (due.length ? due : doses).filter((d, i, arr) => arr.findIndex((x) => x.id === d.id) === i);
  if (!due.length || pick.length > 3) {
    const a = await ask('Which doses did you take?', { kind: 'multi', options: doses.map((d) => ({ label: `${d.title}${d.time ? ` · ${fmtTime(d.time, st.settings.timeFormat)}` : ''}`, value: d.key })), doneLabel: 'Log them' });
    if (!Array.isArray(a)) return [];
    return a.map((k) => complete(k, doses.find((d) => d.key === k)?.title ?? 'dose'));
  }
  return pick.map((d) => complete(d.key, `${d.title}${d.time ? ` (${fmtTime(d.time, st.settings.timeFormat)} dose)` : ''}`));
}

// ── check-ins ───────────────────────────────────────────────
const relWord = (d: DateKey) => { const t = today(); return d === t ? 'today' : d === addDays(t, 1) ? 'tomorrow' : new Date(`${d}T12:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' }); };
const cap = (x: string) => (x ? x[0].toUpperCase() + x.slice(1) : x);
const agendaCard = (title: string, entries: Entry[]): Card => ({ kind: 'agenda', title, entries: entries.map((e) => ({ key: e.key, title: e.title, time: e.time ? fmtTime(e.time, S().settings.timeFormat) : undefined, icon: e.icon, overdue: e.overdue, done: e.done })) });

async function freeEntryLoop(prompt: string, doneLabel: string) {
  for (;;) {
    const a = await ask(prompt, { kind: 'text', placeholder: 'Type or dictate…', skipLabel: doneLabel });
    if (a == null || /^(no|nope|nah|nothing|nothing (else|to add)|no thanks|that'?s (it|all|everything)|thats it|done|all good|i'?m good|skip)\.?$/i.test(String(a).trim())) return;
    await handleText(String(a));
    prompt = 'Anything else?';
  }
}

// ── Start of day: briefing → plan → get moving ──────────────
// Three gentle phases. Progress is saved after each, so closing the app
// and coming back picks up where you were. Nothing here earns a strike:
// accountability for the morning routine starts only once you pick a
// start time (see core/dayStart.ts).
/** A one-off appointment that has finished (not a recurring block like work, not one still going on). */
function isMissed(e: Entry, nowMin: number) {
  if (!e.time) return false;
  if (e.src === 'event') { const ev = S().events.find((x) => x.id === e.id); if (!ev || ev.schedule.rec.kind !== 'none') return false; }
  const end = e.endTime ? toMin(e.endTime) : toMin(e.time) + 60;
  return end < nowMin;
}
const patchDay = (p: Partial<MorningPlan>) => act(A.patchMorning, today(), p);
const still = () => mode === 'morning';
const hm = (ms: number) => fmtTime(hhmm(ms), S().settings.timeFormat);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
function listJoin(xs: string[]) { return xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`; }

export async function startMorning() {
  if (mode !== 'idle') cancel();
  mode = 'morning'; emit();
  const t = today();
  if (!S().morning[t]?.awakeAt) patchDay({ awakeAt: clock() });
  const ds = dayState(S(), t, clock());
  if (ds === 'committed' || ds === 'active' || ds === 'done') { await committedCheck(ds); return endMorning(); }
  const p = S().morning[t];
  if (p?.briefedAt) say(pick(['Welcome back! Let’s pick up where we left off.', 'Hey again! Picking up where we were.']));
  else if (!(await briefing())) return endMorning();
  const p2 = S().morning[t];
  if (!(p2?.plannedAt || p2?.planSkipped || p2?.completedAt)) {
    const r = await planning();
    if (r !== 'done') return endMorning();
  }
  await getMoving();
  endMorning();
}
function endMorning() { if (mode === 'morning') { mode = 'idle'; emit(); drain(); } }

/** Phase 1: lying-in-bed friendly. Feelings, then the day at a glance. No pressure. */
async function briefing(): Promise<boolean> {
  const t = today(); const now = clock(); const nowMin = toMin(hhmm(now)); const L = levelFor('morning');
  const late = nowMin >= 12 * 60;
  say(late ? `Hey${name() ? ` ${name()}` : ''}! Good morning, whenever your morning is ☀️` : `Good morning${name() ? `, ${name()}` : ''}! ☀️`);
  const mood = await ask('How are you feeling?', { kind: 'choice', options: [['😫', 'Rough'], ['😕', 'Meh'], ['😐', 'Okay'], ['🙂', 'Good'], ['😄', 'Great']].map(([e, l]) => ({ label: `${e} ${l}`, value: e })) });
  if (!still()) return false;
  let sleep: string | undefined; let energy: number | undefined;
  if (L >= 2) {
    const a = await ask('How did you sleep?', { kind: 'choice', options: [{ label: 'Badly', value: 'bad' }, { label: 'So-so', value: 'ok' }, { label: 'Well', value: 'good' }] });
    if (!still()) return false;
    if (typeof a === 'string') sleep = a;
  }
  const e = await ask('And your energy?', { kind: 'choice', options: ['1 🪫', '2', '3', '4', '5 ⚡'].map((x, i) => ({ label: x, value: String(i + 1) })) });
  if (!still()) return false;
  if (e) energy = Number(e);
  patchDay({ mood: typeof mood === 'string' ? mood : undefined, sleep, energy });
  if ((energy && energy <= 2) || sleep === 'bad' || mood === '😫') say(pick(['Thanks for telling me. We’ll keep today gentle.', 'Noted. Light day, then. We’ll focus on what really matters.']));

  // The day at a glance
  const st = S(); const all = agendaFor(st, t, t);
  const kindOf = (x: Entry) => (x.src === 'event' ? st.events.find((v) => v.id === x.id)?.kind : undefined);
  const blocks = all.filter((x) => x.src === 'event' && ['work', 'class', 'study'].includes(kindOf(x) ?? '') && !x.done);
  const appts = all.filter((x) => (x.src === 'event' || x.src === 'petvisit') && !x.done && !blocks.includes(x));
  const outside = outsideEventsOn(t);
  const missed = appts.filter((x) => isMissed(x, nowMin));
  const isChore = (x: Entry) => x.src === 'task' && !!st.tasks.find((y) => y.id === x.id)?.chore;
  const tasks = all.filter((x) => x.src === 'task' && !x.done && !isChore(x));
  const choresDue = all.filter((x) => isChore(x) && !x.done);
  const overdue = tasks.filter((x) => x.overdue).length;
  const bills = [...all, ...agendaFor(st, addDays(t, 1), t)].filter((x) => (x.src === 'bill' || x.src === 'sub') && !x.done);
  const bits: string[] = [];
  const nAppt = appts.length + outside.length;
  if (blocks.length) bits.push(listJoin(blocks.map((x) => `${x.title.toLowerCase()}${x.time ? ` from ${fmtTime(x.time, st.settings.timeFormat)}` : ''}`)));
  if (nAppt) bits.push(plural(nAppt, 'appointment'));
  if (tasks.length) bits.push(`${plural(tasks.length, 'outstanding task')}${overdue ? ` (${overdue} overdue)` : ''}`);
  if (bills.length) bits.push(bills.length === 1 ? `a bill due ${bills[0].date === t ? 'today' : 'tomorrow'}` : `${bills.length} bills due by tomorrow`);
  say(bits.length ? `You’ve got ${listJoin(bits)}.` : 'Nothing’s booked today. A clean slate.');
  const show1 = [...blocks, ...appts, ...tasks.filter((x) => x.overdue || x.priority === 'high'), ...tasks.filter((x) => !x.overdue && x.priority !== 'high'), ...bills].slice(0, 10);
  if (show1.length) show(agendaCard('Today', show1));
  const meds = all.filter((x) => x.src === 'med' && !x.done).length;
  const care = all.filter((x) => (x.src === 'plant' || x.src === 'petcare') && !x.done).map((x) => x.title);
  const remind = [meds ? `${plural(meds, 'dose')} of meds` : '', ...care.slice(0, 3)].filter(Boolean);
  if (remind.length) say(`Also on your radar: ${listJoin(remind)}.`);
  if (choresDue.length) {
    const ids = choresDue.map((x) => x.id); const mins = ids.reduce((a, id) => a + (st.tasks.find((y) => y.id === id)?.estMin ?? 10), 0);
    show({ kind: 'suggest', text: `🧹 ${plural(ids.length, 'chore')} due today, about ${mins} minutes altogether. Want to fit ${ids.length > 1 ? 'them' : 'it'} in?`, options: [{ label: 'Put on today', value: 'plan' }, { label: 'Show chores', value: 'show' }, { label: 'Pick one', value: 'pick' }, { label: 'Start cleaning', value: 'start' }, { label: 'Decide later', value: '__later' }], onPick: (v) => {
      if (v === 'show' || v === 'start') { act(A.go, { view: 'tracker', cat: 'chores' as never, tracker: 'chores', ...(v === 'start' ? { param: 'session' } : {}) }); return; }
      if (v === 'pick') { const one = [...ids].map((id) => S().tasks.find((y) => y.id === id)!).sort((a, b) => (a.estMin ?? 10) - (b.estMin ?? 10))[0]; say(`Start with “${one.title}”. Tell me when it’s done.`); return; }
      act((s2: AppState) => { for (const id of ids) { const x = s2.tasks.find((y) => y.id === id); if (x && !x.plan) x.plan = { date: t }; } }); say('On today’s agenda.');
    } });
  }
  if (missed.length) say(`${missed.map((x) => `“${x.title}”`).join(', ')} ${missed.length > 1 ? 'were' : 'was'} earlier. We’ll sort ${missed.length > 1 ? 'those' : 'that'} out when we plan. No stress.`);
  // Where you need to be, when to leave and start getting ready, free time before then.
  briefingEvents();
  const prev = S().morning[t];
  if (prev?.priorities?.length) { const pr = prev.priorities.map((k) => all.find((x) => x.key === k)?.title).filter(Boolean); if (pr.length) say(`Last night you picked: ${pr.join(', ')}.`); }
  patchDay({ briefedAt: clock(), phase: 'planning' });

  const go = await ask('Let’s take a look at your day?', { kind: 'choice', options: [{ label: 'Let’s plan', value: 'plan' }, { label: 'It’s already planned', value: 'skip' }, { label: 'Later', value: 'later' }] });
  if (!still()) return false;
  if (go === 'skip') { patchDay({ planSkipped: true, phase: 'ready', completedAt: clock() }); return true; }
  if (go === 'later' || go == null) { remindLater('No rush. Open me when you’re ready and we’ll pick up from here.'); return false; }
  return true;
}

/** Phase 2: plan with the existing planner. Skippable at every step. */
async function planning(): Promise<'done' | 'paused'> {
  const t = today(); const nowMin = toMin(hhmm(clock())); const L = levelFor('morning');
  const p = S().morning[t];
  const deferred: string[] = [];

  // Came back from the timeline?
  if (p?.phase === 'planning' && p.priorities?.length) {
    const a = await ask('Happy with your plan?', { kind: 'choice', options: [{ label: 'Yes, I’m done', value: 'yes' }, { label: 'Open the timeline', value: 'tl' }, { label: 'Plan with me', value: 'again' }] });
    if (!still()) return 'paused';
    if (a === 'yes') return finishPlan();
    if (a === 'tl') return openTimeline();
  }

  // Missed commitments: just a quick review, no judgement.
  const all = agendaFor(S(), t, t);
  const missed = all.filter((x) => (x.src === 'event' || x.src === 'petvisit') && !x.done && isMissed(x, nowMin)).slice(0, 3);
  for (const m of missed) {
    const a = await ask(`“${m.title}” was at ${fmtTime(m.time!, S().settings.timeFormat)}. What happened?`, { kind: 'choice', options: [{ label: 'It’s done', value: 'done' }, { label: 'Missed it', value: 'missed' }, { label: 'Still happening', value: 'later' }] });
    if (!still()) return 'paused';
    if (a === 'done') act(A.toggleKey, m.key, true);
    if (a === 'missed') say(pick(['Okay. Want to rebook it? Just tell me when, like “dentist friday at 2”.', 'Got it. If it needs rebooking, tell me the new time any time.']));
  }

  // Overdue to-dos
  const overdue = agendaFor(S(), t, t).filter((e) => e.overdue && e.src === 'task' && !e.done);
  if (overdue.length) {
    const a = await ask(`${plural(overdue.length, 'overdue task')}. What should we do?`, { kind: 'choice', options: [{ label: 'Do them today', value: 'today' }, { label: 'Move to tomorrow', value: 'tmrw' }, { label: 'Let me pick', value: 'pick' }, { label: 'Leave them', value: 'leave' }] });
    if (!still()) return 'paused';
    if (a === 'today') act((s: AppState) => { for (const e of overdue) { const x = s.tasks.find((y) => y.id === e.id); if (x) x.due = t; } });
    else if (a === 'tmrw') { for (const e of overdue) act(A.deferEntry, e); deferred.push(...overdue.map((e) => e.key)); say(`Moved ${overdue.length} to tomorrow.`); }
    else if (a === 'pick') {
      const pk = await ask('Which ones are happening today? The rest move to tomorrow.', { kind: 'multi', options: overdue.map((e) => ({ label: e.title, value: e.key })), doneLabel: 'Save' });
      if (!still()) return 'paused';
      const keep = new Set(Array.isArray(pk) ? pk : []);
      act((s: AppState) => { for (const e of overdue) { const x = s.tasks.find((y) => y.id === e.id); if (x && keep.has(e.key)) x.due = t; } });
      for (const e of overdue) if (!keep.has(e.key)) { act(A.deferEntry, e); deferred.push(e.key); }
    }
  }

  await freeEntryLoop('Anything to add? Tasks, errands, appointments. Type or talk.', 'Nothing to add');
  if (!still()) return 'paused';

  // Priorities
  const todayList = agendaFor(S(), t, t).filter((e) => !e.done && e.src !== 'med' && e.src !== 'routine');
  let priorities = S().morning[t]?.priorities ?? [];
  if (todayList.length >= 2) {
    const a = await ask(L >= 2 ? 'What are today’s must-dos? Up to 3.' : 'What matters most today?', L >= 2 ? { kind: 'multi', options: todayList.slice(0, 12).map((e) => ({ label: e.title, value: e.key, hint: e.time })), doneLabel: 'These' } : { kind: 'choice', options: todayList.slice(0, 8).map((e) => ({ label: e.title, value: e.key })) });
    if (!still()) return 'paused';
    const chosen = (Array.isArray(a) ? a : a ? [a] : []).slice(0, 3);
    if (chosen.length) priorities = chosen;
  } else if (todayList.length === 1) priorities = [todayList[0].key];
  patchDay({ priorities, deferred: [...(S().morning[t]?.deferred ?? []), ...deferred] });

  // Is it realistic? To-dos vs free time, scaled by energy.
  const st = S();
  const todos = st.tasks.filter((x) => (x.due === t || (x.due && x.due < t)) && !st.completions[`task:${x.id}@once`] && !st.completions[`task:${x.id}@${t}`] && (!x.repeat || x.repeat.kind === 'none'));
  const load = todos.reduce((n, x) => n + (x.estMin ?? 30), 0);
  const free = freeMinutes(st, t, Math.max(nowMin, 0));
  const energy = st.morning[t]?.energy ?? 3;
  const room = Math.round(free * (energy <= 2 ? 0.5 : 0.8));
  if (load > room && todos.length > 1) {
    const hrs = (m: number) => (m >= 60 ? `${Math.round(m / 30) / 2}h` : `${m} min`);
    const movable = todos.filter((x) => !priorities.includes(`task:${x.id}@once`) && !priorities.some((k) => k.includes(x.id)));
    if (movable.length) {
      const a = await ask(`That’s about ${hrs(load)} of to-dos and roughly ${hrs(free)} free${energy <= 2 ? ', on a low-energy day' : ''}. Move some to tomorrow?`, { kind: 'multi', options: movable.slice(0, 10).map((x) => ({ label: x.title, value: x.id, hint: x.estMin ? `${x.estMin} min` : undefined })), doneLabel: 'Move these' });
      if (!still()) return 'paused';
      const ids = Array.isArray(a) ? a : [];
      if (ids.length) { act((s: AppState) => { for (const x of s.tasks) if (ids.includes(x.id)) { x.due = addDays(t, 1); x.postponed = (x.postponed ?? 0) + 1; } }); say(`Moved ${ids.length} to tomorrow. Much more doable.`); }
    }
  }

  // Overlaps on the timeline
  const blocks = timelineFor(S(), t, t).blocks.filter((b) => b.start && b.end && !b.done && b.kind !== 'habit').sort((x, y) => toMin(x.start!) - toMin(y.start!));
  for (let i = 1; i < blocks.length; i++) if (toMin(blocks[i].start!) < toMin(blocks[i - 1].end!) && toMin(blocks[i].end!) > nowMin) {
    say(`Heads up: “${blocks[i - 1].title}” and “${blocks[i].title}” overlap around ${fmtTime(blocks[i].start!, S().settings.timeFormat)}.`); break;
  }

  if (L >= 3 && trackerEnabled('food') && !S().food.some((f) => f.date === t)) {
    const a = await ask('Any idea what you’ll eat today? (Helps you not skip meals.)', { kind: 'text', placeholder: 'e.g. eggs, leftovers, takeout', skipLabel: 'Skip' });
    if (!still()) return 'paused';
    if (typeof a === 'string' && a.trim()) patchDay({ note: `${S().morning[t]?.note ? `${S().morning[t]?.note}\n` : ''}Meals: ${a.trim()}` });
  }

  const a = await ask('Want to fine-tune on the timeline? Drag things in, change how long they take.', { kind: 'choice', options: [{ label: 'Looks good', value: 'ok' }, { label: 'Open the timeline', value: 'tl' }] });
  if (!still()) return 'paused';
  if (a === 'tl') return openTimeline();
  return finishPlan();
}

function openTimeline(): 'paused' {
  patchDay({ phase: 'planning' });
  try { localStorage.setItem('sd.panel', '2'); localStorage.setItem('sd.drawer', '1'); } catch { /* */ }
  say('Take your time. Open me when you’re done and we’ll pick a start time.');
  act(A.openCategory, 'planning');
  window.dispatchEvent(new Event('neurotica:close-assistant'));
  return 'paused';
}

function finishPlan(): 'done' {
  const t = today(); const st = S(); const all = agendaFor(st, t, t);
  const pr = (st.morning[t]?.priorities ?? []).map((k) => all.find((e) => e.key === k)?.title).filter(Boolean);
  const nextFixed = all.filter((e) => (e.src === 'event' || e.src === 'petvisit') && e.time && toMin(e.time) > toMin(hhmm(clock())) && !e.done).sort((x, y) => toMin(x.time!) - toMin(y.time!))[0];
  patchDay({ plannedAt: clock(), phase: 'ready', completedAt: clock() });
  say(`Perfect, your day’s planned ✨${pr.length ? ` Focus: ${pr.join(', ')}.` : ''}${nextFixed ? ` First fixed thing: ${nextFixed.title} at ${fmtTime(nextFixed.time!, st.settings.timeFormat)}.` : ''}`);
  return 'done';
}

function remindLater(text: string) {
  const n = (S().morning[today()]?.laterCount ?? 0) + 1;
  const min = n >= 3 ? 15 : 30;
  patchDay({ nudgeAt: clock() + min * 60_000, laterCount: n });
  const latest = latestStartAt(S(), today());
  const cap = latest ? ` Heads up: at ${hm(latest)} your routine starts either way.` : '';
  if (n <= 1) say(`${text} I’ll check back in ${min} min. No strikes, promise.${cap}`);
  else if (n === 2) say(`Okay, one more. I’ll check back in ${min} min.${cap}`);
  else say(`That’s “later” number ${n}. Still no strikes, but I’m checking back in ${min} minutes, and then let’s actually pick a time. 💪${cap}`);
}

/** Phase 3: commit to a start time. Only now does morning accountability switch on. */
async function getMoving() {
  const t = today(); const st = S();
  const routine = st.routines.find((r) => r.category === 'morning' && r.active);
  const later = st.morning[t]?.laterCount ?? 0;
  const q = later >= 2 ? 'Okay, we’ve put this off a couple of times. Let’s pick a time?' : routine ? 'Alright, we’ve got a plan! Ready to get moving?' : 'Alright, we’ve got a plan! When do you want to get going?';
  const a = await ask(q, { kind: 'choice', options: [
    { label: 'Start now', value: '0' }, { label: 'Give me 5 min', value: '5' }, { label: 'Give me 15 min', value: '15' }, { label: 'Give me 30 min', value: '30' }, { label: 'Pick a time', value: 'time' }, { label: later ? 'Later (again)' : 'Remind me later', value: 'later' }] });
  if (!still()) return;
  if (a === 'later' || a == null) return remindLater('Okay.');
  let at = clock();
  if (a === 'time') {
    const base = Math.ceil((toMin(hhmm(clock())) + 10) / 15) * 15;
    const opts = [0, 15, 30, 60, 90].map((d) => fromMin(Math.min(base + d, 1439)));
    const b = await ask('What time?', { kind: 'choice', options: opts.map((x) => ({ label: fmtTime(x, st.settings.timeFormat), value: x })) });
    if (!still()) return;
    if (typeof b !== 'string' || !/^\d\d:\d\d$/.test(b)) return remindLater('No worries.');
    at = new Date(`${t}T${b}:00`).getTime();
    if (at < clock()) at = clock();
  } else at = clock() + Number(a) * 60_000;
  commitStart(at, routine?.name);
}

function commitStart(at: number, routineName?: string) {
  const st = S(); const t = today(); const prev = st.morning[t];
  // Latest start caps how far it can be pushed.
  const latest = latestStartAt(st, t);
  if (latest && at > latest && !prev?.autoStarted) { at = Math.max(clock(), latest); say(`Your latest start is ${hm(latest)}, so let’s say ${hm(at)}.`); }
  // Moving an existing start time later is tracked.
  const pushed = !!(prev?.committedAt && prev.routineAt != null && at > prev.routineAt + 60_000);
  const pushes = (prev?.pushes ?? 0) + (pushed ? 1 : 0);
  patchDay({ committedAt: prev?.committedAt ?? clock(), routineAt: at, nudgeAt: undefined, pushes });
  if (pushed && pushes >= 2) say(`Noted: that’s the ${pushes === 2 ? 'second' : pushes === 3 ? 'third' : `${pushes}th`} time moving it today.`);
  const strict = st.settings.strictMode;
  if (at - clock() < 60_000) {
    say(pick(['Let’s go! ☀️', 'Love it. Let’s go! ☀️']));
    if (routineName) { const r = st.routines.find((x) => x.name === routineName); if (r?.steps?.length) say(`${r.name}:\n${r.steps.map((x, i) => `${i + 1}. ${x.title}`).join('\n')}\nTick them off in Routines, or tell me “done with my morning routine”.`); }
  } else say(`Locked in for ${hm(at)}. Until then, no pressure.${strict ? ' From then on your strict-mode alarms and strikes apply as usual.' : ' I’ll nudge you then.'}`);
}

/** Already committed today: just a light status, with an easy way to adjust. */
async function committedCheck(ds: DayState) {
  const t = today(); const p = S().morning[t];
  if (ds === 'done') { say(pick(['Morning routine done ✅ You’re all set.', 'You’ve already done your morning routine. Nice.'])); return; }
  const when = p?.routineAt ? hm(p.routineAt) : 'now';
  const a = await ask(ds === 'committed' ? `You’re set to start your morning routine at ${when}.` : `Your morning routine started at ${when}. How’s it going?`, { kind: 'choice', options: ds === 'committed'
    ? [{ label: 'Start now', value: 'now' }, { label: 'Change the time', value: 'change' }, { label: 'That’s fine', value: 'ok' }]
    : [{ label: 'Done!', value: 'done' }, { label: 'Give me 5 min', value: '5' }, { label: 'On it', value: 'ok' }] });
  if (!still()) return;
  if (a === 'now') commitStart(clock());
  else if (a === 'change') await getMoving();
  else if (a === 'done') { const r = S().routines.find((x) => x.category === 'morning' && x.active); if (r) show({ kind: 'receipt', lines: [complete(`routine:${r.id}@${t}`, r.name)] }); }
  else if (a === '5') {
    // A snooze after the start time: tracked like any alarm snooze (no strike for asking).
    const r = S().routines.find((x) => x.category === 'morning' && x.active);
    if (r) act((s: AppState) => { const rt = s.alarms[`routine:${r.id}@${t}`]; if (rt) { rt.nextRingAt = clock() + 5 * 60_000; rt.noCount++; } });
    patchDay({ routineAt: clock() + 5 * 60_000, pushes: (S().morning[t]?.pushes ?? 0) + 1 });
    say('Okay, 5 minutes. Then let’s go.');
  }
}

export async function startNight() {
  if (mode !== 'idle') cancel();
  mode = 'night'; emit();
  const st = S(); const t = today(); const L = levelFor('night');
  say(`Hey${name() ? ` ${name()}` : ''}, let's close out the day 🌙`);
  { const tm = tomorrowHeadsUp(); if (tm) say(tm); }

  const open = agendaFor(st, t, t).filter((e) => !e.done && e.src !== 'bill' && e.src !== 'sub');
  if (open.length) {
    const a = await ask('Which of these did you get done?', { kind: 'multi', options: open.slice(0, 15).map((e) => ({ label: e.title, value: e.key, hint: e.overdue ? 'overdue' : e.time })), doneLabel: 'Save' });
    const done = Array.isArray(a) ? a : [];
    for (const k of done) act(A.toggleKey, k, true);
    if (done.length) say(`Nice, ${done.length} ticked off.`);
    const leftTasks = open.filter((e) => !done.includes(e.key) && e.src === 'task');
    if (leftTasks.length) {
      const b = await ask(`${leftTasks.length} task${leftTasks.length > 1 ? 's' : ''} still open. Move ${leftTasks.length > 1 ? 'them' : 'it'} to tomorrow?`, { kind: 'choice', options: [{ label: 'Yes, tomorrow', value: 'yes' }, { label: 'Let me pick', value: 'pick' }, { label: 'Leave as is', value: 'no' }] });
      let move = b === 'yes' ? leftTasks : [];
      if (b === 'pick') { const c = await ask('Which ones move to tomorrow?', { kind: 'multi', options: leftTasks.map((e) => ({ label: e.title, value: e.key })), doneLabel: 'Move' }); move = leftTasks.filter((e) => Array.isArray(c) && c.includes(e.key)); }
      for (const e of move) act(A.deferEntry, e);
      if (move.length) say(`Moved ${move.length} to tomorrow. Future you says thanks.`);
    }
  } else say('Everything on today’s list is done. 🎉');

  // Only ask about trackers that are on and not already logged today.
  const s2 = S();
  if (trackerEnabled('water') && !(s2.water[t] > 0)) {
    const u = s2.settings.waterUnit === 'glass' ? 'glasses' : s2.settings.waterUnit;
    const a = await ask(`How much water today (${u})?`, { kind: 'number', placeholder: String(s2.settings.waterGoal), skipLabel: 'Skip' });
    if (a != null && Number(a) > 0) act(A.addWater, t, Number(a));
  }
  if (trackerEnabled('food') && L >= 3 && !s2.food.some((f) => f.date === t)) {
    const a = await ask('Want to note what you ate today? One line is fine.', { kind: 'text', placeholder: 'e.g. oatmeal, pasta, leftovers', skipLabel: 'Skip' });
    if (typeof a === 'string' && a.trim()) act(A.upsert, 'food', { id: uid('fd'), date: t, meal: 'snack', text: cap(a.trim()) });
  }
  // Reflections on today's plans, if they're on.
  const rset = assistOf().reflect;
  if (rset?.when !== 'never') {
    const evs = S().events.filter((e) => e.schedule.start === t && e.schedule.rec.kind === 'none' && !e.notes && !(rset?.off ?? []).includes(e.kind)).slice(0, 2);
    for (const e of evs) {
      const a = await ask(`Want to jot down how “${e.title}” went?`, { kind: 'choice', options: [{ label: 'Yes', value: 'yes' }, { label: 'No thanks', value: 'no' }] });
      if (a === 'yes') await reflect({ kind: 'event', id: e.id, date: t, title: e.title });
    }
  }
  let mood: string | undefined;
  if (L >= 2) {
    const a = await ask('How did today feel?', { kind: 'choice', options: ['😞', '😕', '😐', '🙂', '😄'].map((x) => ({ label: x, value: x })) });
    if (typeof a === 'string') mood = a;
  }
  if (trackerEnabled('journal') && !s2.journal[t]?.text) {
    const a = await ask(L >= 3 ? 'Reflection time: what went well, what was hard, anything to remember?' : 'Anything you want to remember about today?', { kind: 'text', placeholder: 'A sentence or two…', skipLabel: 'Skip' });
    if (typeof a === 'string' && a.trim()) act(A.saveJournal, t, a.trim());
  }
  if (trackerEnabled('colors') && !s2.colorOfDay[t]) {
    const a = await ask('Pick a colour for today 🎨', { kind: 'choice', options: s2.dayColors.map((c) => ({ label: c.meaning, value: c.id, color: c.hex })) });
    if (typeof a === 'string') act(A.setColorOfDay, t, a);
  }
  if ((assistOf().dials?.curiosity ?? 3) >= 3) {
    const p = await ask('Any photo from today worth keeping?', { kind: 'photo', skipLabel: 'No photo' });
    if (typeof p === 'string') act((s: AppState) => { s.photos.push({ id: uid('ph'), kind: 'ootd', date: t, photoId: p, note: 'Memory', tags: ['memory', 'day'] }); });
  }
  const tmrList = agendaFor(S(), addDays(t, 1), t).filter((e) => !e.done && e.src !== 'med' && e.src !== 'routine');
  if (tmrList.length >= 2 && L >= 2) {
    const a = await ask('What’s the ONE thing for tomorrow?', { kind: 'choice', options: tmrList.slice(0, 6).map((e) => ({ label: e.title, value: e.key })) });
    if (typeof a === 'string') { const d2 = addDays(t, 1); const prev = S().morning[d2]; act(A.saveMorning, { date: d2, priorities: [a], order: prev?.order ?? [], deferred: prev?.deferred ?? [], energy: prev?.energy, note: prev?.note, completedAt: prev?.completedAt }); }
  }
  act(A.saveNight, { date: t, mood, completedAt: clock() });
  const tomorrow = agendaFor(S(), addDays(t, 1), t).filter((e) => !e.done);
  say(tomorrow.length ? `Saved. Tomorrow has ${tomorrow.length} thing${tomorrow.length > 1 ? 's' : ''} lined up${tomorrow[0]?.time ? `, starting ${fmtTime(tomorrow[0].time, S().settings.timeFormat)}` : ''}. Sleep well 💤` : 'Saved. Tomorrow is wide open. Sleep well 💤');
  mode = 'idle'; emit();
}

export async function startDump() {
  if (mode !== 'idle') cancel();
  mode = 'dump'; emit();
  say("Brain dump mode 🧠 Pour it all out: chores, errands, worries, purchases, plans. Send as many messages as you like and I'll sort each one into the right place. Anything I can't place goes to your to-do inbox.");
  const before = S().tasks.length;
  await freeEntryLoop('Go ahead…', 'That’s everything');
  const added = S().tasks.length - before;
  const a = await ask(added > 2 ? `That's ${added} new things on your plate. Want me to pick where to start?` : 'All sorted. Want help picking where to start?', { kind: 'choice', options: [{ label: 'Yes, pick for me', value: 'yes' }, { label: "I'm good", value: 'no' }] });
  mode = 'idle'; emit(); drain();
  if (a === 'yes') await pickTop3();
}

// ── accountability ──────────────────────────────────────────
export function whatsLeft() {
  const st = S(); const t = today();
  const open = doable().filter((e) => e.date === t || e.overdue).filter((e) => e.src !== 'med' || !e.time || toMin(e.time) <= toMin(hhmm(clock())) + 120);
  if (!open.length) return say('Nothing left for today. 🎉');
  say(`${open.length} thing${open.length > 1 ? 's' : ''} left. Tap to finish, push to tomorrow, or break one down.`);
  show({ kind: 'nudges', entries: open.slice(0, 15).map((e) => ({ key: e.key, title: e.title, icon: e.icon, overdue: e.overdue, taskId: e.src === 'task' ? e.id : undefined })) });
  void st;
}

export function nudgeDone(key: string, title: string) { show({ kind: 'receipt', lines: [complete(key, title)] }); }
export function nudgeTomorrow(key: string) {
  const st = S(); const e = findEntry(st, key, today()) ?? doable().find((x) => x.key === key);
  const task = e?.src === 'task' ? st.tasks.find((x) => x.id === e.id) : undefined;
  if (!e || !task || (task.repeat && task.repeat.kind !== 'none')) return say('That one repeats, so I can only skip it from its tracker.');
  const before = task.due;
  act((s: AppState) => { const x = s.tasks.find((y) => y.id === task.id); if (x) x.due = addDays(today(), 1); });
  show({ kind: 'receipt', lines: [line(`↪️ “${task.title}” moved to tomorrow`, () => act((s: AppState) => { const x = s.tasks.find((y) => y.id === task.id); if (x) x.due = before; }))] });
}
export function nudgeBreakdown(taskId: string) {
  const task = S().tasks.find((x) => x.id === taskId); if (!task) return;
  if (task.subtasks.length) return say(`“${task.title}” already has ${task.subtasks.length} steps. Open it in To-dos to tick them off.`);
  const steps = breakdown(task.title).map((title) => ({ id: uid('st'), title, done: false }));
  act((s: AppState) => { const x = s.tasks.find((y) => y.id === taskId); if (x) x.subtasks = steps; });
  say(`Broke “${task.title}” into small steps. Start with just the first one:`);
  show({ kind: 'receipt', lines: [line(steps.map((x, i) => `${i + 1}. ${x.title}`).join('\n'), () => act((s: AppState) => { const x = s.tasks.find((y) => y.id === taskId); if (x) x.subtasks = []; }))] });
}

/** Deterministic "where do I start": overdue, due today, soon, high priority. */
export async function pickTop3() {
  const st = S(); const t = today(); const nowMin = toMin(hhmm(clock()));
  const items = doable().filter((e) => e.src !== 'med' && e.src !== 'routine');
  if (!items.length) return say("There's nothing open right now. Breathe. 🌿");
  const score = (e: Entry) => {
    const task = e.src === 'task' ? st.tasks.find((x) => x.id === e.id) : undefined;
    let s = 0;
    if (e.overdue) s += 100;
    if (e.date === t && task?.due === t) s += 60;
    if (e.time) { const d = toMin(e.time) - nowMin; if (d >= -30 && d <= 180) s += 40; }
    if (e.priority === 'high') s += 30; else if (e.priority === 'medium') s += 10;
    if (task?.notes?.startsWith('From the assistant')) s -= 10;
    if (task?.estMin && task.estMin <= 15) s += 5;
    return s;
  };
  const top = [...items].sort((a, b) => score(b) - score(a)).slice(0, 3);
  say(`Start here:\n${top.map((e, i) => `${i + 1}. ${e.title}${e.overdue ? ' (overdue)' : ''}`).join('\n')}\nJust the first one. The rest can wait.`);
  const a = await ask('Make these today’s priorities?', { kind: 'choice', options: [{ label: 'Yes', value: 'yes' }, { label: 'No thanks', value: 'no' }] });
  if (a === 'yes') {
    const prev = S().morning[t];
    act(A.saveMorning, { date: t, priorities: top.map((e) => e.key), order: prev?.order ?? [], deferred: prev?.deferred ?? [], energy: prev?.energy, note: prev?.note, completedAt: prev?.completedAt });
    say('Done. They’re pinned on your planner.');
  }
}

export function openManual() { show({ kind: 'manual' }); }
export function showTopic(t: Topic) { messages.push({ id: uid('m'), from: 'me', text: t.title, at: Date.now() }); show({ kind: 'help', topics: [t] }); }

function help() {
  say([
    'Ask me how anything works (“how do I move a task?”), or say “manual” to browse the guide.',
    '',
    'Things you can say:',
    '• “drank 2 glasses of water and spent $8 on lunch”',
    '• “remind me to call the pharmacy tomorrow at 10”',
    '• “dentist appointment tuesday at 2”',
    '• “finished the essay”, “took my meds”, “watered the monstera”',
    '• “buy eggs, milk and bread”',
    '• “move laundry to saturday”, “journal: …”',
    'Or tap a button below for check-ins, brain dump and what’s left.',
  ].join('\n'));
}

// Re-exported for tests.
export const _test = { apply, doable, handleText };
export type { HHMM };

/** First run: skip the usual greeting and go straight into the chat setup. */
export async function beginSetup() { const { startSetup } = await import('./flows'); messages = []; emit(); await startSetup(); }
