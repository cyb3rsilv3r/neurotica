// Everything Neura can do, as buttons. The ＋ menu runs the same functions
// the chat uses: conversational commands, the parser, the command registry,
// or the module's own page. No decorative buttons.
import { act } from '../store/store';
import * as A from '../core/actions';
import * as C from '../core/commands';
import { readPrefs, setPrefs } from '../personal';
import { uid } from '../core/ids';
import * as E from './engine';

type Run =
  | { say: string }
  | { fn: () => unknown }
  | { open: [string, string] | [string, string, string] }
  | { prompt: string; placeholder?: string; to: (answer: string) => string | void };
export interface Action { id: string; label: string; icon: string; run: Run }
export interface Group { id: string; label: string; icon: string; actions: Action[] }

const toTask = (x: string) => x;
const ensure = (re: RegExp, prefix: string) => (x: string) => (re.test(x.trim()) ? x : `${prefix}${x}`);

export const MENU: Group[] = [
  { id: 'planner', label: 'Planner', icon: '🗓️', actions: [
    { id: 'plan-day', label: 'Plan my day', icon: '🗺️', run: { say: 'help me plan my day' } },
    { id: 'schedule', label: 'View my schedule', icon: '📅', run: { open: ['planning', 'calendar'] } },
    { id: 'add-task', label: 'Add a task', icon: '➕', run: { prompt: 'What’s the task? Add a day or time if you like.', placeholder: 'e.g. call the bank tomorrow at 10', to: toTask } },
    { id: 'add-many', label: 'Add multiple tasks', icon: '🧠', run: { fn: E.startDump } },
    { id: 'add-event', label: 'Schedule an event', icon: '📌', run: { prompt: 'What is it, and when?', placeholder: 'e.g. dentist friday at 2pm', to: (x) => x } },
    { id: 'move', label: 'Reschedule something', icon: '↪️', run: { prompt: 'What should move, and to when?', placeholder: 'e.g. laundry to saturday', to: ensure(/^(move|push|reschedule)\b/i, 'move ') } },
    { id: 'overdue', label: 'What’s left / overdue', icon: '📋', run: { fn: () => E.whatsLeft() } },
    { id: 'top3', label: 'Where do I start?', icon: '🎯', run: { fn: E.pickTop3 } },
    { id: 'late', label: 'I’m running late', icon: '🏃', run: { say: 'I’m running late' } },
    { id: 'places', label: 'Places & trip times', icon: '📍', run: { open: ['planning', 'places'] } },
    { id: 'events', label: 'Appointments & events', icon: '🩺', run: { open: ['planning', 'events'] } },
    { id: 'todos', label: 'Organize my to-do list', icon: '🗂️', run: { open: ['planning', 'todos'] } },
    { id: 'weekly', label: 'Weekly reset', icon: '🔄', run: { say: 'weekly reset' } },
    { id: 'month', label: 'Plan my month', icon: '🗓️', run: { say: 'plan my month' } },
  ] },
  { id: 'killtime', label: 'Kill Time', icon: '⏳', actions: [
    { id: 'kt-open', label: 'What do I have time for?', icon: '⏳', run: { open: ['planning', 'killtime'] } },
    { id: 'kt-setup', label: 'Make Neurotica yours (setup bits)', icon: '✨', run: { open: ['planning', 'killtime'] } },
    { id: 'kt-pick', label: 'Pick something for me', icon: '🎲', run: { say: 'pick something for me' } },
    { id: 'kt-5', label: '5 minutes, offline', icon: '📴', run: { say: 'I have 5 minutes offline' } },
    { id: 'kt-train', label: 'I’m on the train', icon: '🚆', run: { say: 'I’m on the train' } },
    { id: 'kt-easy', label: 'Something easy (no energy)', icon: '🪫', run: { say: 'I have no energy, something easy' } },
    { id: 'kt-add', label: 'Save something for later', icon: '➕', run: { prompt: 'What do you want to do when you’re free?', placeholder: 'e.g. organise my playlists', to: (x) => `${x} whenever I'm free` } },
  ] },
  { id: 'routines', label: 'Routines & check-ins', icon: '⏰', actions: [
    { id: 'morning', label: 'Morning check-in', icon: '☀️', run: { fn: E.startMorning } },
    { id: 'night', label: 'Night check-in', icon: '🌙', run: { fn: E.startNight } },
    { id: 'mk-morning', label: 'Create a morning routine', icon: '✨', run: { say: 'set up my morning routine' } },
    { id: 'mk-night', label: 'Create a night routine', icon: '🌜', run: { say: 'set up my night routine' } },
    { id: 'routines', label: 'View, edit, pause or retime routines', icon: '✏️', run: { open: ['routines', 'routines'] } },
    { id: 'guided', label: 'Do it with me (step by step)', icon: '🤝', run: { open: ['routines', 'guided'] } },
    { id: 'prep', label: 'Getting-ready routines & checklists', icon: '🪞', run: { open: ['routines', 'prep'] } },
  ] },
  { id: 'habits', label: 'Habits & accountability', icon: '🌱', actions: [
    { id: 'mk-habit', label: 'Create a habit', icon: '🌱', run: { say: 'help me set up habits' } },
    { id: 'habits', label: 'Log or edit habits', icon: '✅', run: { open: ['routines', 'habits'] } },
    { id: 'garden', label: 'View my garden', icon: '🪴', run: { open: ['plant', 'garden'] } },
    { id: 'fridge', label: 'Harvest fridge', icon: '🧺', run: { open: ['plant', 'fridge'] } },
    { id: 'alarms', label: 'Accountability alarms', icon: '⏰', run: { open: ['routines', 'alarms'] } },
    { id: 'micro', label: 'Check on me more', icon: '📣', run: { say: 'check on me more' } },
    { id: 'backoff', label: 'Back off a bit', icon: '🤫', run: { say: 'back off' } },
  ] },
  { id: 'chores', label: 'Chores', icon: '🧹', actions: [
    { id: 'chores', label: 'What needs cleaning?', icon: '🧹', run: { say: 'what needs cleaning today' } },
    { id: 'chore-log', label: 'I cleaned something', icon: '✨', run: { prompt: 'What did you clean?', placeholder: 'e.g. the litter box, sheets 3 days ago', to: (x) => `I cleaned ${x}` } },
    { id: 'chore-session', label: 'Start a cleaning session', icon: '🧽', run: { open: ['chores', 'chores', 'session'] } },
    { id: 'chore-pick', label: 'Pick one thing to clean', icon: '🎲', run: { say: 'pick one thing for me to clean' } },
    { id: 'chore-add', label: 'Add chores', icon: '➕', run: { open: ['chores', 'chores', 'ideas'] } },
  ] },
  { id: 'lists', label: 'Lists', icon: '🛍️', actions: [
    { id: 'shop', label: 'Add to shopping list', icon: '🛒', run: { prompt: 'What do you need? Separate with commas.', placeholder: 'e.g. milk, eggs, bin bags', to: (x) => { const r = C.addShoppingItem(x.split(/,|\band\b/).map((y) => y.trim()).filter(Boolean)); if (r.ok) E.io.receipt([E.io.line(r.summary, r.undo)]); } } },
    { id: 'wish', label: 'Add to wishlist', icon: '💝', run: { prompt: 'What do you want? Add a price if you know it.', placeholder: 'e.g. headphones $80', to: (x) => { const price = Number(x.match(/\$?(\d+(?:\.\d\d)?)/)?.[1]); const name = x.replace(/\$?\d+(?:\.\d\d)?/, '').trim() || x; const id = uid('wish'); act(A.upsert, 'wishlist', { id, name, price: Number.isFinite(price) ? price : undefined, priority: 'medium' }); E.io.receipt([E.io.line(`💝 Added “${name}” to your wishlist`, () => act(A.remove, 'wishlist', id))]); } } },
    { id: 'todo', label: 'Add to to-do list', icon: '📝', run: { prompt: 'What’s the to-do?', placeholder: 'e.g. return the parcel', to: toTask } },
    { id: 'lists', label: 'View, edit or create lists', icon: '📃', run: { open: ['shopping', 'shopping'] } },
    { id: 'wishlist', label: 'View wishlist', icon: '🎁', run: { open: ['shopping', 'wishlist'] } },
  ] },
  { id: 'money', label: 'Finances', icon: '🔐', actions: [
    { id: 'expense', label: 'Log an expense', icon: '💸', run: { prompt: 'What did you spend?', placeholder: 'e.g. $12 on lunch', to: ensure(/^(spent|paid|bought)\b/i, 'spent ') } },
    { id: 'income', label: 'Log income', icon: '💰', run: { prompt: 'How much came in?', placeholder: 'e.g. $500 from work', to: ensure(/^(got paid|earned|received|income)\b/i, 'got paid ') } },
    { id: 'bill', label: 'Add a bill', icon: '🧾', run: { open: ['wallet', 'bills'] } },
    { id: 'upcoming', label: 'View upcoming bills', icon: '📆', run: { open: ['wallet', 'upcoming'] } },
    { id: 'budget', label: 'Review budget', icon: '📊', run: { open: ['wallet', 'budget'] } },
    { id: 'mk-budget', label: 'Set up my budget with me', icon: '🧮', run: { say: 'help me set up my budget' } },
    { id: 'safe', label: 'Safe to spend', icon: '🟢', run: { open: ['wallet', 'safe'] } },
  ] },
  { id: 'health', label: 'Health & self-care', icon: '💧', actions: [
    { id: 'water', label: 'Log water', icon: '💧', run: { fn: logWaterAsk } },
    { id: 'meal', label: 'Log a meal', icon: '🍳', run: { prompt: 'What did you eat?', placeholder: 'e.g. eggs for breakfast', to: ensure(/^(had|ate|eating)\b/i, 'had ') } },
    { id: 'meds', label: 'Log medication', icon: '💊', run: { say: 'took my meds' } },
    { id: 'meds-set', label: 'Set up my meds', icon: '🗓️', run: { say: 'help me set up my meds' } },
    { id: 'skincare', label: 'Log skincare', icon: '🧴', run: { open: ['mirror', 'skincare'] } },
    { id: 'workout', label: 'Log a workout', icon: '🏋️', run: { open: ['fitness', 'workouts'] } },
    { id: 'mood', label: 'Check in with my mood', icon: '💭', run: { prompt: 'How are you feeling right now? I’ll put it in your journal.', placeholder: 'e.g. tired but okay', to: (x) => `journal: Mood: ${x}` } },
    { id: 'colour', label: 'Colour of the day', icon: '🎨', run: { open: ['routines', 'colors'] } },
  ] },
  { id: 'media', label: 'Reading & watching', icon: '📚', actions: [
    { id: 'reading', label: 'Started a book', icon: '📖', run: { prompt: 'Which book?', placeholder: 'Title', to: (x) => `started reading ${x}` } },
    { id: 'finished', label: 'Finished a book', icon: '✅', run: { prompt: 'Which book did you finish?', placeholder: 'Title', to: (x) => `finished reading ${x}` } },
    { id: 'watched', label: 'Watched a movie or show', icon: '🎬', run: { prompt: 'What did you watch?', placeholder: 'Title', to: (x) => `watched ${x}` } },
    { id: 'books', label: 'Books: progress, reviews, lists', icon: '📚', run: { open: ['bookshelf', 'books'] } },
    { id: 'movies', label: 'Movies & shows', icon: '🍿', run: { open: ['bookshelf', 'movies'] } },
  ] },
  { id: 'journal', label: 'Journal & reflection', icon: '📓', actions: [
    { id: 'journal', label: 'Journal entry', icon: '✍️', run: { prompt: 'What’s on your mind?', placeholder: 'Write as much as you like', to: (x) => `journal: ${x}` } },
    { id: 'note', label: 'Add a note', icon: '🗒️', run: { prompt: 'What’s the note?', placeholder: 'e.g. call mom about Sunday', to: (x) => `note: ${x}` } },
    { id: 'reflect', label: 'Reflect on something', icon: '🪞', run: { prompt: 'What do you want to reflect on?', placeholder: 'e.g. today, the interview', to: (x) => `reflect on ${x}` } },
    { id: 'actual', label: 'Review my day', icon: '📒', run: { open: ['planning', 'actual'] } },
    { id: 'mrecap', label: 'Monthly recap', icon: '🗓️', run: { say: 'monthly recap' } },
    { id: 'yrecap', label: 'Yearly recap', icon: '🎆', run: { say: 'yearly recap' } },
    { id: 'ycheck', label: 'New year check-in', icon: '✨', run: { say: 'new year check-in' } },
    { id: 'archive', label: 'Life archive', icon: '🗃️', run: { say: 'archive' } },
  ] },
  { id: 'goals', label: 'Goals', icon: '🎯', actions: [
    { id: 'goal', label: 'Create a goal', icon: '🎯', run: { prompt: 'What do you want to do?', placeholder: 'e.g. read 12 books this year', to: ensure(/^i want to\b/i, 'I want to ') } },
    { id: 'goals', label: 'Review or update goals', icon: '📈', run: { open: ['planning', 'goals'] } },
    { id: 'trophy', label: 'I finished a goal 🏆', icon: '🏆', run: { say: 'i finished a goal' } },
    { id: 'bingo', label: 'Bingo card', icon: '🔢', run: { say: 'bingo' } },
  ] },
  { id: 'other', label: 'Everything else', icon: '🏠', actions: [
    { id: 'closet', label: 'Closet', icon: '👚', run: { open: ['wardrobe', 'closet'] } },
    { id: 'dress', label: 'Outfits', icon: '👗', run: { open: ['wardrobe', 'dress'] } },
    { id: 'laundry', label: 'Laundry', icon: '🧺', run: { open: ['wardrobe', 'laundry'] } },
    { id: 'plants', label: 'Plant care', icon: '🪴', run: { open: ['plant', 'plants'] } },
    { id: 'pets', label: 'Pet care', icon: '🐾', run: { open: ['pets', 'pets'] } },
    { id: 'homework', label: 'Homework & study', icon: '💻', run: { open: ['laptop', 'homework'] } },
    { id: 'focus', label: 'Focus timer', icon: '⏱️', run: { open: ['laptop', 'focus'] } },
    { id: 'social', label: 'Social calendar link', icon: '🔗', run: { open: ['planning', 'social'] } },
  ] },
  { id: 'settings', label: 'Settings', icon: '⚙️', actions: [
    { id: 'meter', label: 'Change Neurometer', icon: '♡', run: { fn: meterAsk } },
    { id: 'involve', label: 'Neura’s involvement', icon: '🤝', run: { say: 'how involved' } },
    { id: 'wallpaper', label: 'Change room wallpaper', icon: '🖼️', run: { open: ['phone', 'appearance'] } },
    { id: 'style', label: 'Communication style', icon: '💬', run: { open: ['phone', 'assistant'] } },
    { id: 'reminders', label: 'Reminder preferences', icon: '🔔', run: { open: ['phone', 'reminders'] } },
    { id: 'accountability', label: 'Accountability settings', icon: '⚖️', run: { open: ['phone', 'alarmsettings'] } },
    { id: 'prefs', label: 'Personal preferences', icon: '🎚️', run: { open: ['phone', 'personalize'] } },
    { id: 'setup', label: 'Setup with Neura (finish or change)', icon: '🧭', run: { say: 'set me up' } },
    { id: 'manual', label: 'Manual: what can Neura do?', icon: '📖', run: { fn: E.openManual } },
  ] },
];

const ALL = MENU.flatMap((g) => g.actions);
export const findAction = (id: string) => ALL.find((a) => a.id === id);

// ── recents & favourites (this device) ──────────────────────
const get = (k: string): string[] => { try { return JSON.parse(localStorage.getItem(k) ?? '[]'); } catch { return []; } };
const put = (k: string, v: string[]) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* */ } };
export const recents = () => get('neura.recent').map(findAction).filter(Boolean) as Action[];
export const favourites = () => get('neura.fav');
export function toggleFav(id: string) { const f = favourites(); put('neura.fav', f.includes(id) ? f.filter((x) => x !== id) : [...f, id]); }

/** Run an action. Leaves any flow in progress first (its progress is saved). */
export async function runAction(a: Action, close: () => void) {
  put('neura.recent', [a.id, ...get('neura.recent').filter((x) => x !== a.id)].slice(0, 6));
  const r = a.run;
  const was = E.snapshot().mode;
  if (was !== 'idle' && !('open' in r)) { E.cancel(); if (was === 'setup' || was === 'morning') E.io.say(`${was === 'setup' ? 'Setup' : 'Your check-in'} is saved. Pick it back up any time.`); }
  if ('open' in r) { act(A.go, { view: 'tracker', cat: r.open[0] as never, tracker: r.open[1], ...(r.open[2] ? { param: r.open[2] } : {}) }); close(); return; }
  if ('say' in r) { await E.send(r.say); return; }
  if ('fn' in r) { await r.fn(); return; }
  E.io.setMode('wizard');
  const ans = await E.io.ask(r.prompt, { kind: 'text', placeholder: r.placeholder, skipLabel: 'Cancel', controls: ['other'] });
  E.io.idle();
  if (typeof ans !== 'string' || E.isCtl(ans)) return;
  const txt = String(ans).trim(); if (!txt) return;
  const out = r.to(txt);
  if (typeof out === 'string') await E.send(out, false);
}

async function logWaterAsk() {
  E.io.setMode('wizard');
  const a = await E.io.ask('How much water?', { kind: 'choice', options: [1, 2, 3, 4].map((n) => ({ label: `${n} glass${n > 1 ? 'es' : ''}`, value: String(n) })), controls: ['other'] });
  E.io.idle();
  if (typeof a === 'string' && Number(a)) { const r = C.logWater(Number(a)); if (r.ok) E.io.receipt([E.io.line(r.summary, r.undo)]); }
}

async function meterAsk() {
  E.io.setMode('wizard');
  const cur = Number(readPrefs().defaultDetailLevel ?? 2);
  const a = await E.io.ask('How neurotic are we? ♡', { kind: 'dial', value: cur, controls: ['other'] });
  E.io.idle();
  if (typeof a === 'string' && Number(a)) { setPrefs({ defaultDetailLevel: Number(a) as never }); E.io.say(`Neurometer set to ${a} ✨`); }
}
