// Metadata for the six categories and every tracker (no components here,
// so any module can import it without circular imports).
import type { AppState, CategoryId } from '../core/types';
import { agendaFor } from '../core/agenda';
import { dateKey, addDays } from '../core/time';
import { plantDueDate, safeToSpend, money, commitments } from '../core/derive';
import { savingsSummary } from '../core/savings';
import { ringing } from '../core/engine';

export interface CategoryMeta { id: CategoryId; title: string; object: string; emoji: string; color: string; blurb: string }
export const CATEGORIES: CategoryMeta[] = [
  { id: 'planning', title: 'Planner', object: 'Calendar', emoji: '🗓️', color: '#e8836b', blurb: 'Your days, deadlines and appointments.' },
  { id: 'laptop', title: 'Study', object: 'Laptop', emoji: '💻', color: '#6c8ebf', blurb: 'Homework, study sessions and focus.' },
  { id: 'wallet', title: 'Money', object: 'Safe', emoji: '🔐', color: '#c9894f', blurb: 'Budget, bills, spending, savings and what’s safe to spend.' },
  { id: 'shopping', title: 'Shopping', object: 'Corkboard & fridge', emoji: '🛍️', color: '#d9a441', blurb: 'Shopping lists and wishlists.' },
  { id: 'bookshelf', title: 'Reading & watching', object: 'Bookshelf', emoji: '📚', color: '#9d8bd1', blurb: 'Books, films and shows.' },
  { id: 'plant', title: 'Plant care', object: 'Windowsill plant', emoji: '🪴', color: '#6f9e5b', blurb: 'Watering, care and plant profiles.' },
  { id: 'routines', title: 'Routines & habits', object: 'Bed', emoji: '⏰', color: '#9d8bd1', blurb: 'Morning and night, routines, habits and alarms.' },
  { id: 'water', title: 'Water & food', object: 'Water bottle & fridge', emoji: '💧', color: '#5aa2c2', blurb: 'Hydration and what you ate.' },
  { id: 'pillbox', title: 'Medication', object: 'Medicine bottle', emoji: '💊', color: '#d98aa6', blurb: 'Schedules, reminders and your log.' },
  { id: 'phone', title: 'Phone', object: 'Phone', emoji: '📱', color: '#6c8ebf', blurb: 'Social plans, notifications and settings.' },
  { id: 'pets', title: 'Pet care', object: 'Cat', emoji: '🐾', color: '#9d8bd1', blurb: 'Feeding, walks, vet visits and supplies.' },
  { id: 'fitness', title: 'Fitness', object: 'Weight rack', emoji: '🏋️', color: '#7fae6b', blurb: 'Workouts and movement.' },
  { id: 'wardrobe', title: 'Wardrobe', object: 'Wardrobe', emoji: '👗', color: '#c98f63', blurb: 'Outfits and what you own.' },
  { id: 'mirror', title: 'Beauty & hygiene', object: 'Mirror', emoji: '🪞', color: '#d98aa6', blurb: 'Products, skincare routines, hygiene and your skin diary.' },
  { id: 'chores', title: 'Chores', object: 'Trash can', emoji: '🧹', color: '#6aa6b8', blurb: 'What needs cleaning, when you last did it, and what fits your energy.' },
];
export const catMeta = (id: CategoryId) => CATEGORIES.find((c) => c.id === id)!;

export interface TrackerMeta { id: string; cat: CategoryId; title: string; icon: string; blurb: string; required?: boolean; summary?: (s: AppState, now: number) => string | undefined }

const today = (n: number) => dateKey(n);
const countToday = (s: AppState, n: number, pred: (e: ReturnType<typeof agendaFor>[number]) => boolean) => { const es = agendaFor(s, today(n), today(n)).filter(pred); return `${es.filter((e) => e.done).length}/${es.length} done today`; };

export const TRACKERS: TrackerMeta[] = [
  // Planning
  { id: 'calendar', cat: 'planning', title: 'Calendar', icon: '🗓️', blurb: 'Day, week and month', summary: (s, n) => `${agendaFor(s, today(n), today(n)).filter((e) => !e.done).length} things left today` },
  { id: 'social', cat: 'planning', title: 'Free-time link', icon: '🔗', blurb: 'Let friends see when you’re free, nothing else', required: true },
  { id: 'goals', cat: 'planning', title: 'Goals', icon: '🎯', blurb: 'Things you’re working towards, with automatic progress', required: true },
  { id: 'trophies', cat: 'planning', title: 'Trophy case', icon: '🏆', blurb: 'Celebrate what you’ve done', required: true },
  { id: 'month', cat: 'planning', title: 'This month', icon: '🗓️', blurb: 'Monthly reset and recap', required: true },
  { id: 'year', cat: 'planning', title: 'This year', icon: '⭐', blurb: 'New year plan and year in review', required: true },
  { id: 'bingo', cat: 'planning', title: 'Bingo', icon: '🎲', blurb: 'Bingo cards of things to do and try', required: true },
  { id: 'actual', cat: 'planning', title: 'What I did', icon: '⏱️', blurb: 'Planned vs actual: log what really happened', required: true },
  { id: 'weekly', cat: 'planning', title: 'Weekly reset', icon: '🗓️', blurb: 'Five minutes to plan the week', required: true },
  { id: 'todos', cat: 'planning', title: 'To-do list', icon: '✅', blurb: 'Priorities and deadlines', summary: (s) => `${s.tasks.filter((t) => t.kind === 'todo' && !s.completions[`task:${t.id}@once`]).length} open` },
  { id: 'homework', cat: 'laptop', title: 'Homework', icon: '📚', blurb: 'Assignments by class', summary: (s, n) => { const k = s.tasks.filter((t) => t.kind === 'homework' && t.due && t.due <= addDays(today(n), 7) && !s.completions[`task:${t.id}@once`]).length; return `${k} due this week`; } },
  { id: 'study', cat: 'laptop', title: 'Study planner', icon: '📖', blurb: 'Plan work time', summary: (s, n) => `${s.events.filter((e) => e.kind === 'study' && e.schedule.start >= today(n)).length} sessions ahead` },
  { id: 'availability', cat: 'phone', title: 'Social availability', icon: '🥂', blurb: 'When you’re actually free' },
  { id: 'killtime', cat: 'planning', title: 'Kill Time', icon: '⏳', blurb: 'Things to do in spare moments: waiting, commuting, bored', summary: (s) => `${s.tasks.filter((t) => t.kt?.on && !t.kt.removed && !s.completions[`task:${t.id}@once`]).length} saved` },
  { id: 'places', cat: 'planning', title: 'Places & trip times', icon: '📍', blurb: 'Saved places, addresses and how long trips take', summary: (s) => `${(s.locations ?? []).length} places` },
  { id: 'events', cat: 'planning', title: 'Appointments & events', icon: '🩺', blurb: 'Things with a time and place', summary: (s, n) => `${s.events.filter((e) => e.kind !== 'study' && e.schedule.start >= today(n)).length} upcoming` },
  // Routines
  { id: 'briefing', cat: 'routines', title: 'Today’s briefing', icon: '☀️', blurb: 'Your day at a glance, then plan it', required: true },
  { id: 'morning', cat: 'routines', title: 'Morning check-in', icon: '🌤️', blurb: 'Plan and prioritise today', summary: (s, n) => (s.morning[today(n)]?.completedAt ? 'Done today ✓' : 'Not yet today') },
  { id: 'night', cat: 'routines', title: 'Nightly check-in', icon: '🌙', blurb: 'What got done, journal, colour', summary: (s, n) => (s.night[today(n)]?.completedAt ? 'Done today ✓' : 'Not yet today') },
  { id: 'routines', cat: 'routines', title: 'Routines', icon: '🔁', blurb: 'Step-by-step recurring routines', summary: (s, n) => countToday(s, n, (e) => e.src === 'routine' && e.cat === 'routines') },
  { id: 'habits', cat: 'routines', title: 'Habits', icon: '🌱', blurb: 'Streaks without pressure', summary: (s, n) => countToday(s, n, (e) => e.src === 'habit') },
  { id: 'alarms', cat: 'routines', title: 'Accountability alarms', icon: '⏰', blurb: 'Yes, I did it / No, I didn’t', summary: (s, n) => { const r = ringing(s, n).length; return r ? `${r} ringing now` : `${Object.keys(s.alarms).length} active`; } },
  { id: 'journal', cat: 'routines', title: 'Daily journal', icon: '📓', blurb: 'A few lines a day', summary: (s, n) => (s.journal[today(n)] ? 'Written today ✓' : `${Object.keys(s.journal).length} entries`) },
  { id: 'colors', cat: 'routines', title: 'Colour of the day', icon: '🎨', blurb: 'Your colours, your meanings' },
  { id: 'pixels', cat: 'routines', title: 'Year in pixels', icon: '🟪', blurb: 'Your year at a glance', summary: (s, n) => `${Object.keys(s.colorOfDay).filter((d) => d.startsWith(today(n).slice(0, 4))).length} days coloured` },
  { id: 'focus', cat: 'laptop', title: 'Focus timer', icon: '⏳', blurb: 'Gentle check-ins while you work', summary: (s) => (s.focus.active ? 'Session running' : undefined) },
  // Wallet
  { id: 'safe', cat: 'wallet', title: 'Safe to spend', icon: '🛟', blurb: 'After bills and buffer', summary: (s, n) => money(safeToSpend(s, today(n)).safe, s.finance.currency) },
  { id: 'budget', cat: 'wallet', title: 'Budget', icon: '🧮', blurb: 'Weekly and monthly limits' },
  { id: 'transactions', cat: 'wallet', title: 'Income & expenses', icon: '🪙', blurb: 'Log money in and out' },
  { id: 'bills', cat: 'wallet', title: 'Bills', icon: '🧾', blurb: 'Recurring and partial payments', summary: (s, n) => { const c = commitments(s, today(n), addDays(today(n), 7)).filter((x) => x.kind === 'bill'); return c.length ? `${c.length} due within a week` : 'Nothing due this week'; } },
  { id: 'subscriptions', cat: 'wallet', title: 'Subscriptions & trials', icon: '🔁', blurb: 'Renewals and trial ends', summary: (s) => `${s.subscriptions.filter((x) => x.active).length} tracked` },
  { id: 'upcoming', cat: 'wallet', title: 'Upcoming payments', icon: '📬', blurb: 'Everything due soon' },
  { id: 'shopping', cat: 'shopping', title: 'Shopping lists', icon: '🛒', blurb: 'Quantities, prices, totals', summary: (s) => `${s.shopping.reduce((a, l) => a + l.items.length, 0)} items` },
  { id: 'wishlist', cat: 'shopping', title: 'Wishlist', icon: '🎁', blurb: 'Things you’re saving for' },
  { id: 'savings', cat: 'wallet', title: 'Savings', icon: '🐖', blurb: 'Cash, digital and goals', summary: (s) => { const t = savingsSummary(s).total; return t ? `${money(t, s.finance.currency)} saved` : 'Start saving'; } },
  { id: 'overview', cat: 'wallet', title: 'Spending overview', icon: '📊', blurb: 'Where it all went' },
  // Mirror
  { id: 'meds', cat: 'pillbox', title: 'Medication', icon: '💊', blurb: 'Schedules, reminders, log', summary: (s, n) => countToday(s, n, (e) => e.src === 'med') },
  { id: 'water', cat: 'water', title: 'Water', icon: '💧', blurb: 'Glasses today', summary: (s, n) => `${s.water[today(n)] ?? 0} / ${s.settings.waterGoal} ${s.settings.waterUnit === 'glass' ? 'glasses' : s.settings.waterUnit}` },
  { id: 'food', cat: 'water', title: 'Food diary', icon: '🍽️', blurb: 'What you actually ate', summary: (s, n) => `${s.food.filter((f) => f.date === today(n)).length} logged today` },
  { id: 'workouts', cat: 'fitness', title: 'Workouts', icon: '🏃', blurb: 'Did you move? Yes/no', summary: (s, n) => countToday(s, n, (e) => e.src === 'workout') },
  { id: 'hygiene', cat: 'mirror', title: 'Daily hygiene', icon: '🪥', blurb: 'Teeth, shower and the basics' },
  { id: 'skincare', cat: 'mirror', title: 'Skincare routines', icon: '🧴', blurb: 'Morning and evening', summary: (s, n) => countToday(s, n, (e) => e.src === 'routine' && e.cat === 'mirror') },
  { id: 'products', cat: 'mirror', title: 'Products', icon: '🫙', blurb: 'What you use and when it expires' },
  { id: 'skinphotos', cat: 'mirror', title: 'Skin diary', icon: '🤳', blurb: 'See change over time' },
  { id: 'closet', cat: 'wardrobe', title: 'Closet', icon: '👚', blurb: 'Everything you own', summary: (s) => (s.closet?.length ? `${s.closet.length} pieces` : 'Add your first piece') },
  { id: 'closetadd', cat: 'wardrobe', title: 'Add clothing', icon: '➕', blurb: 'Describe it or take a photo' },
  { id: 'dress', cat: 'wardrobe', title: 'Dressing room', icon: '🪞', blurb: 'Try outfits on your own photo' },
  { id: 'outfits', cat: 'wardrobe', title: 'Saved outfits', icon: '💾', blurb: 'Saved and planned looks' },
  { id: 'ootd', cat: 'wardrobe', title: 'OOTD history', icon: '📸', blurb: 'What you wore, by day', summary: (s, n) => (s.ootdLog?.some((o) => o.date === today(n)) || s.photos.some((p) => p.kind === 'ootd' && p.date === today(n)) ? 'Logged today ✓' : 'Not logged today') },
  { id: 'laundry', cat: 'wardrobe', title: 'Laundry', icon: '🧺', blurb: 'Clean, worn, dirty, washing', summary: (s) => { const d = (s.closet ?? []).filter((i) => i.laundry === 'dirty').length; return d ? `${d} dirty` : undefined; } },
  { id: 'storage', cat: 'wardrobe', title: 'Storage spots', icon: '🗄️', blurb: 'Drawers, shelves, boxes' },
  // Plant
  { id: 'chores', cat: 'chores', title: 'Chores', icon: '🧹', blurb: 'Cleaning schedule, history and sessions', required: true, summary: (s, n) => { const k = s.tasks.filter((t) => t.chore && !t.chore.paused && t.due && t.due <= today(n)).length; return k ? `${k} due` : 'All caught up'; } },
  { id: 'pets', cat: 'pets', title: 'Pet care', icon: '🐾', blurb: 'Feeding, walks, vet visits, supplies', summary: (s, n) => { const t = today(n); const jobs = agendaFor(s, t, t).filter((e) => e.src === 'petcare' && !e.done).length; return !(s.pets ?? []).length ? 'Add your pet' : jobs ? `${jobs} job${jobs > 1 ? 's' : ''} left today` : 'All cared for today'; } },
  { id: 'prep', cat: 'routines', title: 'Getting ready', icon: '🪞', blurb: 'Getting-ready routines and things-to-bring checklists for events', summary: (s) => `${s.routines.filter((r) => r.category === 'prep').length} routines` },
  { id: 'guided', cat: 'routines', title: 'Do it with me', icon: '🫶', blurb: 'Step-by-step help actually doing a task', required: true },
  { id: 'fridge', cat: 'plant', title: 'Harvest fridge', icon: '🧊', blurb: 'Everything your habits have grown, by month' },
  { id: 'garden', cat: 'plant', title: 'Fruits of your labour', icon: '🍓', blurb: 'Habits grow into fruit plants in your window' },
  { id: 'plants', cat: 'plant', title: 'Plants', icon: '🪴', blurb: 'Profiles, watering, care log', summary: (s, n) => { const k = s.plants.filter((p) => plantDueDate(p) <= today(n)).length; return k ? `${k} need water` : 'Everyone’s happy'; } },
  { id: 'archive', cat: 'bookshelf', title: 'Life archive', icon: '📖', blurb: 'Every day you documented, searchable', required: true },
  { id: 'books', cat: 'bookshelf', title: 'Books', icon: '📚', blurb: 'Lists, progress, ratings', summary: (s) => `${s.books.filter((b) => b.status === 'reading').length} reading` },
  { id: 'movies', cat: 'bookshelf', title: 'Movies & shows', icon: '🎬', blurb: 'Watchlists and ratings', summary: (s) => `${s.movies.filter((m) => m.status === 'watchlist').length} on the list` },
  // Phone
  { id: 'personalize', cat: 'phone', title: 'How neurotic are we? ♡', icon: '🎚️', blurb: 'Detail level, modules, simplicity mode', required: true },
  { id: 'account', cat: 'phone', title: 'Account, sync & build status', icon: '☁️', blurb: 'Sign in, sync, what’s built', required: true },
  { id: 'areasettings', cat: 'phone', title: 'Settings for each area', icon: '🧩', blurb: 'Water goal, money, check-in times…', required: true },
  { id: 'feedback', cat: 'phone', title: 'Test notes', icon: '🐞', blurb: 'Jot down bugs and ideas while you test', required: true },
  { id: 'assistant', cat: 'phone', title: 'Your assistant', icon: '💬', blurb: 'How involved it is, how it talks, quiet hours', required: true },
  { id: 'calendars', cat: 'phone', title: 'Calendar links', icon: '🔗', blurb: 'Google & iPhone calendars, both ways', required: true },
  { id: 'inbox', cat: 'phone', title: 'Notification inbox', icon: '📥', blurb: 'Everything I’ve nudged you about', required: true, summary: (s) => { const u = s.inbox.filter((i) => !i.read).length; return u ? `${u} unread` : 'All read'; } },
  { id: 'reminders', cat: 'phone', title: 'Reminder preferences', icon: '🔔', blurb: 'Notifications, quiet hours', required: true },
  { id: 'alarmsettings', cat: 'phone', title: 'Alarm settings', icon: '⏰', blurb: 'Sound, retries, strict mode', required: true },
  { id: 'appearance', cat: 'phone', title: 'Appearance', icon: '🎨', blurb: 'Theme, room labels and wallpaper', required: true },
  { id: 'trackers', cat: 'phone', title: 'Tracker customisation', icon: '🧩', blurb: 'Turn trackers on or off', required: true },
  { id: 'general', cat: 'phone', title: 'General', icon: '⚙️', blurb: 'Name, times, data', required: true },
];
export const trackerMeta = (id: string) => TRACKERS.find((t) => t.id === id);
