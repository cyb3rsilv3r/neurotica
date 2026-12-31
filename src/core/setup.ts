// "Make Neurotica Yours": small optional setup jobs for spare moments.
// Worked out from what you've switched on and what's still empty, so
// nothing is stored and each one disappears by itself once it's done.
// No deadlines, no strikes, no nagging.
import type { AppState, DateKey } from './types';
import { trackerOn } from './agenda';
import { slotOf } from './closet';

export interface SetupJob {
  id: string; area: string; icon: string; title: string; minutes: number;
  /** Shown only when this applies to you. */
  relevant: (s: AppState) => boolean;
  /** Finished, judged from your data. */
  done: (s: AppState) => boolean;
  /** How far along, for count-based jobs. */
  progress?: (s: AppState) => { done: number; of: number };
  /** Where it opens: a page, or something to say to Neura. */
  go: { open: [string, string] } | { say: string };
  /** Lower = suggested sooner. */
  order: number;
  /** One short line on why it helps. */
  why?: string;
  /** 'config' = done once; 'collection' = add a bit at a time, never "incomplete" forever. */
  kind?: 'config' | 'collection';
  /** Only offered at this Neurometer level or above (detailed personalisation). */
  minLevel?: number;
  /** Circumstances: needs to be at home (photos, physical things), internet, how much energy. */
  home?: boolean; net?: boolean; energy?: 1 | 2 | 3;
}

const on = (id: string) => (s: AppState) => trackerOn(s, id);
const count = (n: number, f: (s: AppState) => number) => ({ done: (s: AppState) => f(s) >= n, progress: (s: AppState) => ({ done: Math.min(n, f(s)), of: n }) });
const routine = (s: AppState, cat: string) => s.routines.some((r) => r.category === cat && r.steps.length >= 2 && !r.id.startsWith('sample'));

export const SETUP_JOBS: SetupJob[] = [
  // Planner & schedule
  { id: 'appts', area: 'Planner', icon: '🩺', title: 'Add your upcoming appointments', minutes: 5, order: 10, relevant: on('events'), done: (s) => s.events.some((e) => !['work', 'class', 'study'].includes(e.kind) && e.schedule.rec.kind === 'none'), go: { open: ['planning', 'events'] } },
  { id: 'recurring', area: 'Planner', icon: '🔁', title: 'Add your recurring commitments', minutes: 5, order: 30, relevant: on('events'), done: (s) => s.events.some((e) => e.schedule.rec.kind !== 'none'), go: { open: ['planning', 'events'] } },
  { id: 'work', area: 'Planner', icon: '💼', title: 'Enter your work schedule', minutes: 3, order: 20, relevant: (s) => s.assist?.onboarding?.answers?.work === 'work' || s.assist?.onboarding?.answers?.work === 'both', done: (s) => s.events.some((e) => e.kind === 'work'), go: { open: ['planning', 'events'] } },
  { id: 'classes', area: 'Planner', icon: '🎓', title: 'Enter your class schedule', minutes: 5, order: 20, relevant: (s) => s.assist?.onboarding?.answers?.work === 'school' || s.assist?.onboarding?.answers?.work === 'both' || trackerOn(s, 'homework'), done: (s) => s.events.some((e) => e.kind === 'class'), go: { open: ['laptop', 'homework'] } },
  { id: 'places', kind: 'collection', area: 'Planner', icon: '📍', title: 'Save places you go often', minutes: 3, order: 40, relevant: () => true, ...count(3, (s) => (s.locations ?? []).length), go: { open: ['planning', 'places'] } },
  { id: 'trips', minLevel: 2, area: 'Planner', icon: '🚆', title: 'Add your usual travel times', minutes: 3, order: 45, relevant: (s) => (s.locations ?? []).length >= 2, done: (s) => (s.journeys ?? []).length > 0, go: { open: ['planning', 'places'] } },
  { id: 'weekly', minLevel: 3, area: 'Planner', icon: '🗓️', title: 'Try a weekly reset', minutes: 10, order: 60, relevant: on('weekly'), done: (s) => Object.keys(s.weeks ?? {}).length > 0, go: { say: 'weekly reset' } },
  // Routines
  { id: 'morning', area: 'Routines', icon: '☀️', title: 'Customise your morning routine', minutes: 5, order: 5, relevant: on('routines'), done: (s) => routine(s, 'morning'), go: { say: 'set up my morning routine' } },
  { id: 'evening', area: 'Routines', icon: '🌙', title: 'Customise your evening routine', minutes: 5, order: 6, relevant: on('routines'), done: (s) => routine(s, 'evening'), go: { say: 'set up my night routine' } },
  { id: 'prep', area: 'Routines', icon: '🪞', title: 'Create a getting-ready routine', minutes: 3, order: 35, relevant: () => true, done: (s) => routine(s, 'prep'), go: { open: ['routines', 'prep'] } },
  { id: 'durations', minLevel: 3, area: 'Routines', icon: '⏱️', title: 'Add how long routine steps take', minutes: 5, order: 50, relevant: (s) => s.routines.length > 0, done: (s) => s.routines.filter((r) => r.category !== 'prep').every((r) => r.steps.every((x) => x.minutes != null)), go: { open: ['routines', 'routines'] } },
  { id: 'checklist', minLevel: 2, area: 'Routines', icon: '🎒', title: 'Make a things-to-bring checklist', minutes: 2, order: 55, relevant: () => true, done: (s) => (s.checklists ?? []).length > 0, go: { open: ['routines', 'prep'] } },
  // Habits
  { id: 'habit', area: 'Habits', icon: '🌱', title: 'Add your first habit', minutes: 2, order: 8, relevant: on('habits'), done: (s) => s.habits.some((h) => !h.archived && !h.area), go: { say: 'help me set up habits' } },
  { id: 'garden', area: 'Habits', icon: '🍓', title: 'Choose plants for your habit garden', minutes: 3, order: 25, relevant: (s) => trackerOn(s, 'garden') && s.habits.some((h) => !h.archived), done: (s) => Object.keys(s.garden?.plants ?? {}).length > 0, go: { open: ['plant', 'garden'] } },
  { id: 'accountability', area: 'Habits', icon: '⚖️', title: 'Choose how firm accountability should be', minutes: 2, order: 15, relevant: () => true, done: (s) => !!s.settings.strictMode || !!s.assist?.onboarding?.answers?.firm, go: { open: ['phone', 'alarmsettings'] } },
  // Chores (all optional; each one ticks itself off once your data shows it)
  { id: 'chore1', area: 'Chores', icon: '🧹', title: 'Add your first household chore', minutes: 2, order: 14, relevant: on('chores'), done: (s) => s.tasks.some((t) => t.chore), go: { open: ['chores', 'chores'] } },
  { id: 'chorebed', area: 'Chores', icon: '🛏️', title: 'Set up your bedroom cleaning schedule', minutes: 3, order: 34, relevant: on('chores'), done: (s) => s.tasks.filter((t) => t.chore?.rooms.includes('bedroom')).length >= 2, go: { open: ['chores', 'chores'] } },
  { id: 'chorelaundry', area: 'Chores', icon: '🧺', title: 'Add your laundry routine', minutes: 2, order: 36, relevant: on('chores'), done: (s) => s.tasks.some((t) => t.chore && /laundry|wash clothes/i.test(t.title)), go: { say: 'remind me to do laundry every week' } },
  { id: 'chorepets', area: 'Chores', icon: '🐾', title: 'Add pet care chores', minutes: 2, order: 38, relevant: (s) => trackerOn(s, 'chores') && (s.pets ?? []).length > 0, done: (s) => s.tasks.some((t) => t.chore?.rooms.includes('pets')), go: { open: ['chores', 'chores'] } },
  { id: 'choredigital', area: 'Chores', icon: '📱', title: 'Add digital housekeeping (photos, email)', minutes: 2, order: 44, relevant: on('chores'), done: (s) => s.tasks.some((t) => t.chore?.rooms.includes('digital')), go: { open: ['chores', 'chores'] }, home: false, energy: 1 },
  { id: 'chore5', area: 'Chores', icon: '⏱️', title: 'Make a five-minute cleaning list', minutes: 3, order: 46, relevant: on('chores'), ...count(3, (s) => s.tasks.filter((t) => t.chore && (t.estMin ?? 10) <= 5).length), kind: 'collection', go: { open: ['chores', 'chores'] } },
  { id: 'chorerooms', minLevel: 2, area: 'Chores', icon: '🏠', title: 'Customise your rooms', minutes: 2, order: 58, relevant: (s) => trackerOn(s, 'chores') && s.tasks.some((t) => t.chore), done: (s) => !!s.choreRooms?.length, go: { open: ['chores', 'chores'] } },
  { id: 'choresupplies', minLevel: 2, area: 'Chores', icon: '🧴', title: 'Set up household supply reminders', minutes: 3, order: 62, relevant: (s) => s.tasks.some((t) => t.chore), done: (s) => s.tasks.some((t) => t.chore?.supplies?.length), go: { open: ['chores', 'chores'] } },
  // Money
  { id: 'bills', area: 'Money', icon: '🧾', title: 'Add your recurring bills', minutes: 5, order: 12, relevant: on('bills'), done: (s) => s.bills.some((b) => b.active), go: { open: ['wallet', 'bills'] } },
  { id: 'subs', minLevel: 2, area: 'Money', icon: '🔁', title: 'Enter your subscriptions', minutes: 5, order: 32, relevant: on('subscriptions'), done: (s) => s.subscriptions.length > 0, go: { open: ['wallet', 'subscriptions'] } },
  { id: 'budget', area: 'Money', icon: '📊', title: 'Create a monthly budget', minutes: 10, order: 42, relevant: on('budget'), done: (s) => s.budgets.length > 0, go: { say: 'help me set up my budget' } },
  { id: 'savings', minLevel: 2, area: 'Money', icon: '🐷', title: 'Add a savings goal', minutes: 3, order: 52, relevant: on('savings'), done: (s) => s.savingsGoals.length > 0, go: { open: ['wallet', 'savings'] } },
  // Closet
  { id: 'clothes5', kind: 'collection', home: true, area: 'Closet', icon: '👚', title: 'Add five clothing items', minutes: 10, order: 22, relevant: on('closet'), ...count(5, (s) => s.closet.filter((c) => slotOf(c) !== 'accessory').length), go: { open: ['wardrobe', 'closetadd'] } },
  { id: 'acc5', kind: 'collection', minLevel: 3, home: true, area: 'Closet', icon: '👜', title: 'Add five accessories', minutes: 10, order: 48, relevant: (s) => trackerOn(s, 'closet') && s.closet.length >= 5, ...count(5, (s) => s.closet.filter((c) => slotOf(c) === 'accessory').length), go: { open: ['wardrobe', 'closetadd'] } },
  { id: 'photos', kind: 'collection', minLevel: 3, home: true, area: 'Closet', icon: '📸', title: 'Add photos to your clothes', minutes: 10, order: 58, relevant: (s) => s.closet.length >= 3, done: (s) => s.closet.every((c) => c.garmentPhoto || c.bodyPhoto), progress: (s) => ({ done: s.closet.filter((c) => c.garmentPhoto || c.bodyPhoto).length, of: s.closet.length }), go: { open: ['wardrobe', 'closet'] } },
  { id: 'seasons', kind: 'collection', minLevel: 4, energy: 1, area: 'Closet', icon: '🍂', title: 'Tag clothes by season', minutes: 5, order: 70, relevant: (s) => s.closet.length >= 5, done: (s) => s.closet.every((c) => c.seasons?.length), progress: (s) => ({ done: s.closet.filter((c) => c.seasons?.length).length, of: s.closet.length }), go: { open: ['wardrobe', 'closet'] } },
  { id: 'outfit', area: 'Closet', icon: '👗', title: 'Create your first outfit', minutes: 5, order: 46, relevant: (s) => s.closet.length >= 2, done: (s) => (s.outfits ?? []).length > 0, go: { open: ['wardrobe', 'dress'] } },
  { id: 'favoutfit', minLevel: 3, energy: 1, area: 'Closet', icon: '💖', title: 'Save a favourite outfit', minutes: 2, order: 66, relevant: (s) => (s.outfits ?? []).length > 0, done: (s) => (s.outfits ?? []).some((o) => o.fav), go: { open: ['wardrobe', 'outfits'] } },
  { id: 'wishlist', area: 'Closet', icon: '🎁', title: 'Start a wishlist', minutes: 3, order: 64, relevant: on('wishlist'), done: (s) => s.wishlist.length > 0, go: { open: ['shopping', 'wishlist'] } },
  // Health & self-care
  { id: 'skincare', area: 'Self-care', icon: '🧴', title: 'Create a skincare routine', minutes: 5, order: 28, relevant: on('skincare'), done: (s) => s.routines.some((r) => r.category.startsWith('skincare') && r.steps.length > 0), go: { say: 'help me set up skincare' } },
  { id: 'products', kind: 'collection', home: true, area: 'Self-care', icon: '🫧', title: 'Add your skincare products', minutes: 5, order: 38, relevant: on('products'), ...count(3, (s) => s.products.length), go: { open: ['mirror', 'products'] } },
  { id: 'meds', area: 'Self-care', icon: '💊', title: 'Add your medications', minutes: 3, order: 14, relevant: on('meds'), done: (s) => s.meds.length > 0, go: { say: 'help me set up my meds' } },
  { id: 'plants', home: true, area: 'Home', icon: '🪴', title: 'Add your houseplants', minutes: 5, order: 44, relevant: on('plants'), done: (s) => s.plants.length > 0, go: { say: 'help me set up my plants' } },
  { id: 'pets', area: 'Home', icon: '🐾', title: 'Add your pets', minutes: 3, order: 18, relevant: on('pets'), done: (s) => s.pets.length > 0, go: { say: 'help me set up my pets' } },
  // Health & self-care (more)
  { id: 'water', area: 'Self-care', icon: '💧', title: 'Set a daily water goal', minutes: 1, order: 26, energy: 1, relevant: on('water'), done: (s) => s.settings.waterGoal != null && s.settings.waterGoal !== 8 || Object.keys(s.water).length > 0, go: { say: 'help me set up water' } },
  { id: 'workouts', area: 'Self-care', icon: '🏋️', title: 'Log a workout', minutes: 2, order: 62, relevant: on('workouts'), done: (s) => s.workouts.length > 0, go: { open: ['fitness', 'workouts'] }, kind: 'collection' },
  { id: 'meals', area: 'Self-care', icon: '🍳', title: 'Log a few meals you eat often', minutes: 3, order: 68, energy: 1, relevant: on('food'), ...count(3, (s) => s.food.length), go: { open: ['water', 'food'] }, kind: 'collection' },
  // Media
  { id: 'reading', area: 'Reading & watching', icon: '📖', title: 'Add books you’re reading', minutes: 3, order: 54, energy: 1, relevant: on('books'), done: (s) => s.books.length > 0, go: { open: ['bookshelf', 'books'] }, kind: 'collection' },
  { id: 'watching', area: 'Reading & watching', icon: '📺', title: 'Add shows or movies you’re watching', minutes: 3, order: 56, energy: 1, relevant: on('movies'), done: (s) => s.movies.length > 0, go: { open: ['bookshelf', 'movies'] }, kind: 'collection' },
  { id: 'readgoal', area: 'Reading & watching', icon: '🎯', title: 'Set a reading goal', minutes: 2, order: 74, minLevel: 3, relevant: on('books'), done: (s) => (s.goals ?? []).some((g) => /read|book/i.test(g.title)), go: { say: 'I want to read 12 books this year' } },
  // Shopping
  { id: 'groceries', area: 'Shopping', icon: '🛒', title: 'Add groceries you buy often', minutes: 3, order: 36, energy: 1, relevant: on('shopping'), ...count(5, (s) => s.shopping.length), go: { open: ['shopping', 'shopping'] }, kind: 'collection' },
  // Study & work
  { id: 'courses', area: 'Study & work', icon: '🎓', title: 'Add your courses', minutes: 3, order: 24, relevant: (s) => trackerOn(s, 'homework') && (s.assist?.onboarding?.answers?.work === 'school' || s.assist?.onboarding?.answers?.work === 'both' || s.courses.length > 0), done: (s) => s.courses.length > 0, go: { open: ['laptop', 'homework'] } },
  { id: 'deadlines', area: 'Study & work', icon: '📚', title: 'Enter assignment deadlines', minutes: 5, order: 34, relevant: (s) => s.courses.length > 0, done: (s) => s.tasks.some((t) => t.kind === 'homework'), go: { open: ['laptop', 'homework'] }, kind: 'collection' },
  { id: 'study', area: 'Study & work', icon: '🗓️', title: 'Plan a study session', minutes: 3, order: 64, minLevel: 3, relevant: (s) => s.courses.length > 0, done: (s) => s.events.some((e) => e.kind === 'study'), go: { open: ['laptop', 'study'] } },
  // Goals & reflection
  { id: 'goal', area: 'Goals', icon: '🎯', title: 'Set your first goal', minutes: 5, order: 33, relevant: on('goals'), done: (s) => (s.goals ?? []).length > 0, go: { open: ['planning', 'goals'] } },
  { id: 'goalmoney', area: 'Goals', icon: '💰', title: 'Set a money goal', minutes: 3, order: 72, minLevel: 4, relevant: (s) => trackerOn(s, 'goals') && (s.goals ?? []).length > 0, done: (s) => (s.goals ?? []).some((g) => g.categories.includes('Financial')), go: { open: ['planning', 'goals'] } },
  { id: 'goalcare', area: 'Goals', icon: '🫶', title: 'Set a self-care goal', minutes: 3, order: 73, minLevel: 4, relevant: (s) => trackerOn(s, 'goals') && (s.goals ?? []).length > 0, done: (s) => (s.goals ?? []).some((g) => g.categories.includes('Self-care')), go: { open: ['planning', 'goals'] } },
  { id: 'journal', area: 'Goals', icon: '✍️', title: 'Write your first journal entry', minutes: 5, order: 59, energy: 1, relevant: on('journal'), done: (s) => Object.keys(s.journal).length > 0, go: { open: ['routines', 'journal'] } },
  { id: 'reflect', area: 'Goals', icon: '🪞', title: 'Choose how often Neura asks you to reflect', minutes: 1, order: 76, energy: 1, minLevel: 3, relevant: () => true, done: (s) => !!s.assist?.reflect, go: { open: ['phone', 'assistant'] } },
  // Personalisation
  { id: 'theme', area: 'Make it yours', icon: '🎨', title: 'Pick your colours', minutes: 1, order: 16, energy: 1, relevant: () => true, done: (s) => s.settings.theme !== 'academia', go: { open: ['phone', 'appearance'] } },
  { id: 'neura', area: 'Make it yours', icon: '💬', title: 'Set Neura’s personality', minutes: 2, order: 27, energy: 1, relevant: () => true, done: (s) => !!s.settings.assistTone || !!s.assist?.dials, go: { open: ['phone', 'assistant'] } },
  { id: 'tour', area: 'Make it yours', icon: '🧭', title: 'Take the tour of your room', minutes: 2, order: 7, energy: 1, relevant: () => true, done: () => { try { return localStorage.getItem('neurotica.tourTaken') === '1'; } catch { return true; } }, go: { say: 'tour' } },
];


export type SetupStatus = 'not-started' | 'in-progress' | 'completed' | 'later' | 'dismissed' | 'na' | 'satisfied';
const level = (s: AppState) => Number((s as AppState & { __level?: number }).__level ?? 3);
/** Neurometer level 1–5 (from personalisation). Set by callers that can read prefs. */
export function withLevel<T extends AppState>(s: T, lvl: number): T { return Object.assign(Object.create(Object.getPrototypeOf(s)), s, { __level: lvl }); }

export function statusOf(s: AppState, j: SetupJob, today: DateKey): SetupStatus {
  if (!j.relevant(s) || (s.settings.setupAreasOff ?? []).includes(j.area)) return 'na';
  const st = s.settings.setupState?.[j.id];
  if (j.done(s)) return j.kind === 'collection' && st?.status !== 'satisfied' ? 'completed' : st?.status === 'satisfied' ? 'satisfied' : 'completed';
  if ((s.settings.setupHidden ?? []).includes(j.id) || st?.status === 'dismissed') return 'dismissed';
  if (st?.status === 'na') return 'na';
  if (st?.status === 'satisfied') return 'satisfied';
  if (st?.status === 'later' && st.until && st.until > today) return 'later';
  const p = j.progress?.(s);
  return (p && p.done > 0) || st?.last ? 'in-progress' : 'not-started';
}

export interface SetupCtx { minutes?: number; home?: boolean; offline?: boolean; energy?: 1 | 2 | 3 }
/** Jobs to suggest now: relevant, not done or set aside, fitting your level and situation. In-progress first. */
export function setupJobs(s: AppState, ctx: SetupCtx = {}, today: DateKey = new Date().toISOString().slice(0, 10)): SetupJob[] {
  if (s.settings.setupOff) return [];
  const lvl = level(s);
  return SETUP_JOBS.filter((j) => {
    const st = statusOf(s, j, today);
    if (st !== 'not-started' && st !== 'in-progress') return false;
    if ((j.minLevel ?? 1) > lvl) return false;
    if (ctx.minutes != null && j.minutes > ctx.minutes) return false;
    if (ctx.home === false && j.home) return false;
    if (ctx.offline && j.net) return false;
    if (ctx.energy != null && (j.energy ?? 2) > ctx.energy) return false;
    return true;
  }).sort((a, b) => (statusOf(s, b, today) === 'in-progress' ? 1 : 0) - (statusOf(s, a, today) === 'in-progress' ? 1 : 0) || a.order - b.order);
}
/** How many to show at once: fewer at low Neurometer levels. */
export const setupShowCount = (s: AppState) => (level(s) <= 2 ? 3 : level(s) === 3 ? 4 : 5);

/** Progress across clearly defined one-time setup jobs for parts you use. Collections never count as "incomplete". */
export function setupScore(s: AppState, today: DateKey = new Date().toISOString().slice(0, 10)) {
  const rel = SETUP_JOBS.filter((j) => j.kind !== 'collection' && (j.minLevel ?? 1) <= level(s) && !['na', 'dismissed'].includes(statusOf(s, j, today)));
  const done = rel.filter((j) => ['completed', 'satisfied'].includes(statusOf(s, j, today))).length;
  return { done, of: rel.length };
}
/** Setup leads in Kill Time only until you've added your own ideas or done most of it. */
export const setupFirst = (s: AppState) => { if (s.settings.setupOff) return false; const own = s.tasks.some((t) => t.kt?.on && !t.kt.removed); const sc = setupScore(s); return !own && sc.of > 0 && sc.done / sc.of < 0.6; };

export const AREA_ICON: Record<string, string> = Object.fromEntries([...SETUP_JOBS].reverse().map((j) => [j.area, j.icon])); // first job's icon per area
export function areaStatus(s: AppState, area: string, today: DateKey): 'Ready to use' | 'Partially set up' | 'More you can add' | 'Not set up' | 'Turned off' | 'Finished for now' {
  if ((s.settings.setupAreasOff ?? []).includes(area)) return 'Turned off';
  const jobs = SETUP_JOBS.filter((j) => j.area === area && j.relevant(s));
  if (!jobs.length) return 'Turned off';
  const st = jobs.map((j) => statusOf(s, j, today));
  if (st.every((x) => x === 'satisfied' || x === 'dismissed' || x === 'na')) return 'Finished for now';
  const done = st.filter((x) => x === 'completed' || x === 'satisfied').length;
  if (done === jobs.length) return 'Ready to use';
  if (done === 0 && !st.includes('in-progress')) return 'Not set up';
  return jobs.filter((j) => j.kind !== 'collection').every((j) => ['completed', 'satisfied'].includes(statusOf(s, j, today))) ? 'More you can add' : 'Partially set up';
}
export function setSetupState(s: AppState, id: string, p: { status?: 'later' | 'satisfied' | 'na' | 'dismissed' | undefined; until?: DateKey; last?: number }) {
  const m = (s.settings.setupState ??= {});
  m[id] = { ...m[id], ...p };
  if (p.status === undefined && 'status' in p) { delete m[id].status; delete m[id].until; s.settings.setupHidden = (s.settings.setupHidden ?? []).filter((x) => x !== id); }
}
