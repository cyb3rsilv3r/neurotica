// "Make Neurotica Yours": small optional setup jobs for spare moments.
// Worked out from what you've switched on and what's still empty, so
// nothing is stored and each one disappears by itself once it's done.
// No deadlines, no strikes, no nagging.
import type { AppState } from './types';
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
  { id: 'places', area: 'Planner', icon: '📍', title: 'Save places you go often', minutes: 3, order: 40, relevant: () => true, ...count(3, (s) => (s.locations ?? []).length), go: { open: ['planning', 'places'] } },
  { id: 'trips', area: 'Planner', icon: '🚆', title: 'Add your usual travel times', minutes: 3, order: 45, relevant: (s) => (s.locations ?? []).length >= 2, done: (s) => (s.journeys ?? []).length > 0, go: { open: ['planning', 'places'] } },
  { id: 'weekly', area: 'Planner', icon: '🗓️', title: 'Try a weekly reset', minutes: 10, order: 60, relevant: on('weekly'), done: (s) => Object.keys(s.weeks ?? {}).length > 0, go: { say: 'weekly reset' } },
  // Routines
  { id: 'morning', area: 'Routines', icon: '☀️', title: 'Customise your morning routine', minutes: 5, order: 5, relevant: on('routines'), done: (s) => routine(s, 'morning'), go: { say: 'set up my morning routine' } },
  { id: 'evening', area: 'Routines', icon: '🌙', title: 'Customise your evening routine', minutes: 5, order: 6, relevant: on('routines'), done: (s) => routine(s, 'evening'), go: { say: 'set up my night routine' } },
  { id: 'prep', area: 'Routines', icon: '🪞', title: 'Create a getting-ready routine', minutes: 3, order: 35, relevant: () => true, done: (s) => routine(s, 'prep'), go: { open: ['routines', 'prep'] } },
  { id: 'durations', area: 'Routines', icon: '⏱️', title: 'Add how long routine steps take', minutes: 5, order: 50, relevant: (s) => s.routines.length > 0, done: (s) => s.routines.filter((r) => r.category !== 'prep').every((r) => r.steps.every((x) => x.minutes != null)), go: { open: ['routines', 'routines'] } },
  { id: 'checklist', area: 'Routines', icon: '🎒', title: 'Make a things-to-bring checklist', minutes: 2, order: 55, relevant: () => true, done: (s) => (s.checklists ?? []).length > 0, go: { open: ['routines', 'prep'] } },
  // Habits
  { id: 'habit', area: 'Habits', icon: '🌱', title: 'Add your first habit', minutes: 2, order: 8, relevant: on('habits'), done: (s) => s.habits.some((h) => !h.archived && !h.area), go: { say: 'help me set up habits' } },
  { id: 'garden', area: 'Habits', icon: '🍓', title: 'Choose plants for your habit garden', minutes: 3, order: 25, relevant: (s) => trackerOn(s, 'garden') && s.habits.some((h) => !h.archived), done: (s) => Object.keys(s.garden?.plants ?? {}).length > 0, go: { open: ['plant', 'garden'] } },
  { id: 'accountability', area: 'Habits', icon: '⚖️', title: 'Choose how firm accountability should be', minutes: 2, order: 15, relevant: () => true, done: (s) => !!s.settings.strictMode || !!s.assist?.onboarding?.answers?.firm, go: { open: ['phone', 'alarmsettings'] } },
  // Money
  { id: 'bills', area: 'Money', icon: '🧾', title: 'Add your recurring bills', minutes: 5, order: 12, relevant: on('bills'), done: (s) => s.bills.some((b) => b.active), go: { open: ['wallet', 'bills'] } },
  { id: 'subs', area: 'Money', icon: '🔁', title: 'Enter your subscriptions', minutes: 5, order: 32, relevant: on('subscriptions'), done: (s) => s.subscriptions.length > 0, go: { open: ['wallet', 'subscriptions'] } },
  { id: 'budget', area: 'Money', icon: '📊', title: 'Create a monthly budget', minutes: 10, order: 42, relevant: on('budget'), done: (s) => s.budgets.length > 0, go: { say: 'help me set up my budget' } },
  { id: 'savings', area: 'Money', icon: '🐷', title: 'Add a savings goal', minutes: 3, order: 52, relevant: on('savings'), done: (s) => s.savingsGoals.length > 0, go: { open: ['wallet', 'savings'] } },
  // Closet
  { id: 'clothes5', area: 'Closet', icon: '👚', title: 'Add five clothing items', minutes: 10, order: 22, relevant: on('closet'), ...count(5, (s) => s.closet.filter((c) => slotOf(c) !== 'accessory').length), go: { open: ['wardrobe', 'closetadd'] } },
  { id: 'acc5', area: 'Closet', icon: '👜', title: 'Add five accessories', minutes: 10, order: 48, relevant: (s) => trackerOn(s, 'closet') && s.closet.length >= 5, ...count(5, (s) => s.closet.filter((c) => slotOf(c) === 'accessory').length), go: { open: ['wardrobe', 'closetadd'] } },
  { id: 'photos', area: 'Closet', icon: '📸', title: 'Add photos to your clothes', minutes: 10, order: 58, relevant: (s) => s.closet.length >= 3, done: (s) => s.closet.every((c) => c.garmentPhoto || c.bodyPhoto), progress: (s) => ({ done: s.closet.filter((c) => c.garmentPhoto || c.bodyPhoto).length, of: s.closet.length }), go: { open: ['wardrobe', 'closet'] } },
  { id: 'seasons', area: 'Closet', icon: '🍂', title: 'Tag clothes by season', minutes: 5, order: 70, relevant: (s) => s.closet.length >= 5, done: (s) => s.closet.every((c) => c.seasons?.length), progress: (s) => ({ done: s.closet.filter((c) => c.seasons?.length).length, of: s.closet.length }), go: { open: ['wardrobe', 'closet'] } },
  { id: 'outfit', area: 'Closet', icon: '👗', title: 'Create your first outfit', minutes: 5, order: 46, relevant: (s) => s.closet.length >= 2, done: (s) => (s.outfits ?? []).length > 0, go: { open: ['wardrobe', 'dress'] } },
  { id: 'favoutfit', area: 'Closet', icon: '💖', title: 'Save a favourite outfit', minutes: 2, order: 66, relevant: (s) => (s.outfits ?? []).length > 0, done: (s) => (s.outfits ?? []).some((o) => o.fav), go: { open: ['wardrobe', 'outfits'] } },
  { id: 'wishlist', area: 'Closet', icon: '🎁', title: 'Start a wishlist', minutes: 3, order: 64, relevant: on('wishlist'), done: (s) => s.wishlist.length > 0, go: { open: ['shopping', 'wishlist'] } },
  // Health & self-care
  { id: 'skincare', area: 'Self-care', icon: '🧴', title: 'Create a skincare routine', minutes: 5, order: 28, relevant: on('skincare'), done: (s) => s.routines.some((r) => r.category.startsWith('skincare') && r.steps.length > 0), go: { say: 'help me set up skincare' } },
  { id: 'products', area: 'Self-care', icon: '🫧', title: 'Add your skincare products', minutes: 5, order: 38, relevant: on('products'), ...count(3, (s) => s.products.length), go: { open: ['mirror', 'products'] } },
  { id: 'meds', area: 'Self-care', icon: '💊', title: 'Add your medications', minutes: 3, order: 14, relevant: on('meds'), done: (s) => s.meds.length > 0, go: { say: 'help me set up my meds' } },
  { id: 'plants', area: 'Home', icon: '🪴', title: 'Add your houseplants', minutes: 5, order: 44, relevant: on('plants'), done: (s) => s.plants.length > 0, go: { say: 'help me set up my plants' } },
  { id: 'pets', area: 'Home', icon: '🐾', title: 'Add your pets', minutes: 3, order: 18, relevant: on('pets'), done: (s) => s.pets.length > 0, go: { say: 'help me set up my pets' } },
];

const hidden = (s: AppState) => new Set(s.settings.setupHidden ?? []);
/** Jobs that apply to you, still to do, soonest first. */
export function setupJobs(s: AppState): SetupJob[] {
  const h = hidden(s);
  return SETUP_JOBS.filter((j) => !h.has(j.id) && j.relevant(s) && !j.done(s)).sort((a, b) => a.order - b.order);
}
/** How set up you are, across the jobs that apply. */
export function setupScore(s: AppState) {
  const rel = SETUP_JOBS.filter((j) => j.relevant(s) && !hidden(s).has(j.id));
  const done = rel.filter((j) => j.done(s)).length;
  return { done, of: rel.length };
}
/** Early on (or when lots is left), setup jobs come first in Kill Time. */
export const setupFirst = (s: AppState) => { const sc = setupScore(s); return sc.of > 0 && sc.done / sc.of < 0.6; };
