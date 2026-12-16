// Metadata for the six categories and every tracker (no components here,
// so any module can import it without circular imports).
import type { AppState, CategoryId } from '../core/types';
import { agendaFor } from '../core/agenda';
import { dateKey, addDays } from '../core/time';
import { plantDueDate, safeToSpend, money, commitments } from '../core/derive';
import { ringing } from '../core/engine';

export interface CategoryMeta { id: CategoryId; title: string; object: string; emoji: string; color: string; blurb: string }
export const CATEGORIES: CategoryMeta[] = [
  { id: 'planning', title: 'Planning', object: 'Wall Calendar', emoji: '🗓️', color: '#e8836b', blurb: 'Your days, deadlines and free time.' },
  { id: 'routines', title: 'Routines & Accountability', object: 'Alarm Clock', emoji: '⏰', color: '#9d8bd1', blurb: 'Check-ins, routines, habits and alarms.' },
  { id: 'wallet', title: 'Finances & Shopping', object: 'Wallet', emoji: '👛', color: '#c9894f', blurb: 'Money in, money out, and what’s safe to spend.' },
  { id: 'mirror', title: 'Health & Self-Care', object: 'Mirror', emoji: '🪞', color: '#d98aa6', blurb: 'Meds, water, food, movement and skin.' },
  { id: 'plant', title: 'Lifestyle', object: 'Plant', emoji: '🪴', color: '#6f9e5b', blurb: 'Plants, books and movies.' },
  { id: 'phone', title: 'Settings & Notifications', object: 'Phone', emoji: '📱', color: '#6c8ebf', blurb: 'Inbox, alarms, appearance and setup.' },
];
export const catMeta = (id: CategoryId) => CATEGORIES.find((c) => c.id === id)!;

export interface TrackerMeta { id: string; cat: CategoryId; title: string; icon: string; blurb: string; required?: boolean; summary?: (s: AppState, now: number) => string | undefined }

const today = (n: number) => dateKey(n);
const countToday = (s: AppState, n: number, pred: (e: ReturnType<typeof agendaFor>[number]) => boolean) => { const es = agendaFor(s, today(n), today(n)).filter(pred); return `${es.filter((e) => e.done).length}/${es.length} done today`; };

export const TRACKERS: TrackerMeta[] = [
  // Planning
  { id: 'calendar', cat: 'planning', title: 'Calendar', icon: '🗓️', blurb: 'Day, week and month', summary: (s, n) => `${agendaFor(s, today(n), today(n)).filter((e) => !e.done).length} things left today` },
  { id: 'todos', cat: 'planning', title: 'To-do list', icon: '✅', blurb: 'Priorities and deadlines', summary: (s) => `${s.tasks.filter((t) => t.kind === 'todo' && !s.completions[`task:${t.id}@once`]).length} open` },
  { id: 'homework', cat: 'planning', title: 'Homework', icon: '📚', blurb: 'Assignments by class', summary: (s, n) => { const k = s.tasks.filter((t) => t.kind === 'homework' && t.due && t.due <= addDays(today(n), 7) && !s.completions[`task:${t.id}@once`]).length; return `${k} due this week`; } },
  { id: 'study', cat: 'planning', title: 'Study planner', icon: '📖', blurb: 'Plan work time', summary: (s, n) => `${s.events.filter((e) => e.kind === 'study' && e.schedule.start >= today(n)).length} sessions ahead` },
  { id: 'availability', cat: 'planning', title: 'Social availability', icon: '🥂', blurb: 'When you’re actually free' },
  { id: 'events', cat: 'planning', title: 'Appointments & events', icon: '🩺', blurb: 'Things with a time and place', summary: (s, n) => `${s.events.filter((e) => e.kind !== 'study' && e.schedule.start >= today(n)).length} upcoming` },
  // Routines
  { id: 'morning', cat: 'routines', title: 'Morning check-in', icon: '🌤️', blurb: 'Plan and prioritise today', summary: (s, n) => (s.morning[today(n)]?.completedAt ? 'Done today ✓' : 'Not yet today') },
  { id: 'night', cat: 'routines', title: 'Nightly check-in', icon: '🌙', blurb: 'What got done, journal, colour', summary: (s, n) => (s.night[today(n)]?.completedAt ? 'Done today ✓' : 'Not yet today') },
  { id: 'routines', cat: 'routines', title: 'Routines', icon: '🔁', blurb: 'Step-by-step recurring routines', summary: (s, n) => countToday(s, n, (e) => e.src === 'routine' && e.cat === 'routines') },
  { id: 'habits', cat: 'routines', title: 'Habits', icon: '🌱', blurb: 'Streaks without pressure', summary: (s, n) => countToday(s, n, (e) => e.src === 'habit') },
  { id: 'alarms', cat: 'routines', title: 'Accountability alarms', icon: '⏰', blurb: 'Yes, I did it / No, I didn’t', summary: (s, n) => { const r = ringing(s, n).length; return r ? `${r} ringing now` : `${Object.keys(s.alarms).length} active`; } },
  { id: 'journal', cat: 'routines', title: 'Daily journal', icon: '📓', blurb: 'A few lines a day', summary: (s, n) => (s.journal[today(n)] ? 'Written today ✓' : `${Object.keys(s.journal).length} entries`) },
  { id: 'colors', cat: 'routines', title: 'Colour of the day', icon: '🎨', blurb: 'Your colours, your meanings' },
  { id: 'pixels', cat: 'routines', title: 'Year in pixels', icon: '🟪', blurb: 'Your year at a glance', summary: (s, n) => `${Object.keys(s.colorOfDay).filter((d) => d.startsWith(today(n).slice(0, 4))).length} days coloured` },
  { id: 'focus', cat: 'routines', title: 'Focus timer', icon: '⏳', blurb: 'Gentle check-ins while you work', summary: (s) => (s.focus.active ? 'Session running' : undefined) },
  // Wallet
  { id: 'safe', cat: 'wallet', title: 'Safe to spend', icon: '🛟', blurb: 'After bills and buffer', summary: (s, n) => money(safeToSpend(s, today(n)).safe, s.finance.currency) },
  { id: 'budget', cat: 'wallet', title: 'Budget', icon: '🧮', blurb: 'Weekly and monthly limits' },
  { id: 'transactions', cat: 'wallet', title: 'Income & expenses', icon: '🪙', blurb: 'Log money in and out' },
  { id: 'bills', cat: 'wallet', title: 'Bills', icon: '🧾', blurb: 'Recurring and partial payments', summary: (s, n) => { const c = commitments(s, today(n), addDays(today(n), 7)).filter((x) => x.kind === 'bill'); return c.length ? `${c.length} due within a week` : 'Nothing due this week'; } },
  { id: 'subscriptions', cat: 'wallet', title: 'Subscriptions & trials', icon: '🔁', blurb: 'Renewals and trial ends', summary: (s) => `${s.subscriptions.filter((x) => x.active).length} tracked` },
  { id: 'upcoming', cat: 'wallet', title: 'Upcoming payments', icon: '📬', blurb: 'Everything due soon' },
  { id: 'shopping', cat: 'wallet', title: 'Shopping lists', icon: '🛒', blurb: 'Quantities, prices, totals', summary: (s) => `${s.shopping.reduce((a, l) => a + l.items.length, 0)} items` },
  { id: 'wishlist', cat: 'wallet', title: 'Wishlist', icon: '🎁', blurb: 'Things you’re saving for' },
  { id: 'overview', cat: 'wallet', title: 'Spending overview', icon: '📊', blurb: 'Where it all went' },
  // Mirror
  { id: 'meds', cat: 'mirror', title: 'Medication', icon: '💊', blurb: 'Schedules, reminders, log', summary: (s, n) => countToday(s, n, (e) => e.src === 'med') },
  { id: 'water', cat: 'mirror', title: 'Water', icon: '💧', blurb: 'Glasses today', summary: (s, n) => `${s.water[today(n)] ?? 0} / ${s.settings.waterGoal} ${s.settings.waterUnit === 'glass' ? 'glasses' : s.settings.waterUnit}` },
  { id: 'food', cat: 'mirror', title: 'Food diary', icon: '🍽️', blurb: 'What you actually ate', summary: (s, n) => `${s.food.filter((f) => f.date === today(n)).length} logged today` },
  { id: 'workouts', cat: 'mirror', title: 'Workouts', icon: '🏃', blurb: 'Did you move? Yes/no', summary: (s, n) => countToday(s, n, (e) => e.src === 'workout') },
  { id: 'skincare', cat: 'mirror', title: 'Skincare routines', icon: '🧴', blurb: 'Morning and evening', summary: (s, n) => countToday(s, n, (e) => e.src === 'routine' && e.cat === 'mirror') },
  { id: 'products', cat: 'mirror', title: 'Skincare products', icon: '🫙', blurb: 'What you use and when it expires' },
  { id: 'skinphotos', cat: 'mirror', title: 'Skin progress photos', icon: '🤳', blurb: 'See change over time' },
  { id: 'ootd', cat: 'mirror', title: 'Outfit of the day', icon: '👗', blurb: 'A photo diary', summary: (s, n) => (s.photos.some((p) => p.kind === 'ootd' && p.date === today(n)) ? 'Logged today ✓' : undefined) },
  // Plant
  { id: 'pets', cat: 'plant', title: 'Pet care', icon: '🐾', blurb: 'Feeding, walks, vet visits, supplies', summary: (s, n) => { const t = today(n); const jobs = agendaFor(s, t, t).filter((e) => e.src === 'petcare' && !e.done).length; return !(s.pets ?? []).length ? 'Add your pet' : jobs ? `${jobs} job${jobs > 1 ? 's' : ''} left today` : 'All cared for today'; } },
  { id: 'plants', cat: 'plant', title: 'Plants', icon: '🪴', blurb: 'Profiles, watering, care log', summary: (s, n) => { const k = s.plants.filter((p) => plantDueDate(p) <= today(n)).length; return k ? `${k} need water` : 'Everyone’s happy'; } },
  { id: 'books', cat: 'plant', title: 'Books', icon: '📚', blurb: 'Lists, progress, ratings', summary: (s) => `${s.books.filter((b) => b.status === 'reading').length} reading` },
  { id: 'movies', cat: 'plant', title: 'Movies & shows', icon: '🎬', blurb: 'Watchlists and ratings', summary: (s) => `${s.movies.filter((m) => m.status === 'watchlist').length} on the list` },
  // Phone
  { id: 'personalize', cat: 'phone', title: 'How neurotic are we? ♡', icon: '🎚️', blurb: 'Detail level, modules, simplicity mode', required: true },
  { id: 'account', cat: 'phone', title: 'Account, sync & build status', icon: '☁️', blurb: 'Sign in, sync, what’s built', required: true },
  { id: 'inbox', cat: 'phone', title: 'Notification inbox', icon: '📥', blurb: 'Everything I’ve nudged you about', required: true, summary: (s) => { const u = s.inbox.filter((i) => !i.read).length; return u ? `${u} unread` : 'All read'; } },
  { id: 'reminders', cat: 'phone', title: 'Reminder preferences', icon: '🔔', blurb: 'Notifications, quiet hours', required: true },
  { id: 'alarmsettings', cat: 'phone', title: 'Alarm settings', icon: '⏰', blurb: 'Sound, retries, strict mode', required: true },
  { id: 'appearance', cat: 'phone', title: 'Appearance', icon: '🎨', blurb: 'Theme and room labels', required: true },
  { id: 'trackers', cat: 'phone', title: 'Tracker customisation', icon: '🧩', blurb: 'Turn trackers on or off', required: true },
  { id: 'general', cat: 'phone', title: 'General', icon: '⚙️', blurb: 'Name, times, data', required: true },
];
export const trackerMeta = (id: string) => TRACKERS.find((t) => t.id === id);
