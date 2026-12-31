import type { AppEntry, AppState, PlannerSection, Recurrence, Schedule, Settings } from './types';
import { isUuid, uid, uuid } from './ids';
import { addDays, dateKey } from './time';

export const STATE_VERSION = 2;

const every = (): Recurrence => ({ kind: 'weekly', days: [0, 1, 2, 3, 4, 5, 6] });
const sched = (start: string, time?: string, rec: Recurrence = every(), endTime?: string): Schedule => ({ start, time, endTime, rec });

export const DEFAULT_SETTINGS: Settings = {
  name: '', theme: 'academia', timeFormat: '12h', weekStart: 1, showLabels: true, showHotspots: false, enabledTrackers: {},
  morningTime: '08:00', nightTime: '21:30', checkInAlarms: true, defaultRetryMin: 10,
  alarmSound: true, vibration: true, voice: false, browserNotifications: false,
  quietEnabled: false, quietStart: '23:00', quietEnd: '07:00', billRemindDays: 3,
  strictMode: false, strikeThreshold: 3, restrictedAppIds: ['instagram', 'tiktok', 'youtube', 'x', 'reddit'], overrideMin: 30,
  calorieLogging: false, waterGoal: 8, waterUnit: 'glass', waterStep: 1, availStart: '09:00', availEnd: '22:00', devPanel: true,
};

/** Stylised placeholders, not official logos. packageId is for the future native blocker. */
export const DEFAULT_APPS: AppEntry[] = [
  { id: 'instagram', name: 'Instagram', packageId: 'com.instagram.android', glyph: 'Ig', color: '#d6249f' },
  { id: 'tiktok', name: 'TikTok', packageId: 'com.zhiliaoapp.musically', glyph: 'Tt', color: '#25c4be' },
  { id: 'youtube', name: 'YouTube', packageId: 'com.google.android.youtube', glyph: '▶', color: '#e5483e' },
  { id: 'x', name: 'X / Twitter', packageId: 'com.twitter.android', glyph: 'X', color: '#555' },
  { id: 'reddit', name: 'Reddit', packageId: 'com.reddit.frontpage', glyph: 'r/', color: '#ff5700' },
  { id: 'phone', name: 'Phone', packageId: 'com.android.dialer', glyph: '📞', color: '#34c759', protected: true },
  { id: 'messages', name: 'Messages', packageId: 'com.google.android.apps.messaging', glyph: '💬', color: '#0a84ff', protected: true },
  { id: 'maps', name: 'Maps', packageId: 'com.google.android.apps.maps', glyph: '🧭', color: '#30a050', protected: true },
];

export const DEFAULT_COLORS = [
  ['#f4a261', 'Productive'], ['#e9c46a', 'Happy'], ['#8ab17d', 'Calm'], ['#7aa6c2', 'Tired'],
  ['#9d8bd1', 'Creative'], ['#e07a8f', 'Stressed'], ['#b0a8a0', 'Meh'], ['#5b5f97', 'Sad'],
];

export const DEFAULT_SECTIONS: PlannerSection[] = [
  { id: 'inbox', name: 'Inbox', color: '#8e88b8', icon: '📥', builtin: 'inbox' },
  { id: 'errands', name: 'Errands', color: '#e0a43a', icon: '🛍️' },
  { id: 'home', name: 'Home', color: '#5fae7d', icon: '🏠' },
  { id: 'school', name: 'School & work', color: '#4f9bd8', icon: '🎒' },
  { id: 'appointments', name: 'Appointments', color: '#5b6fe0', icon: '🩺', builtin: 'appointments' },
  { id: 'outings', name: 'Outings', color: '#e0679f', icon: '🥂', builtin: 'outings' },
  { id: 'bills', name: 'Bills', color: '#d9574a', icon: '🧾', builtin: 'bills' },
  { id: 'shopping', name: 'Shopping', color: '#25a99c', icon: '🛒', builtin: 'shopping' },
  { id: 'wishlist', name: 'Wishlist', color: '#a07ad8', icon: '✨', builtin: 'wishlist' },
  { id: 'chores', name: 'Chores', color: '#6aa6b8', icon: '🧹', builtin: 'chores' },
];

// New people start with an empty planner. Example data is opt-in (setup or Settings → General).
export function initialState(now = Date.now(), withSamples = false): AppState {
  const today = dateKey(now);
  const s: AppState = {
    version: STATE_VERSION, createdAt: now, clockOffsetMs: 0, settings: { ...DEFAULT_SETTINGS, enabledTrackers: {} },
    tasks: [], plannerSections: DEFAULT_SECTIONS.map((x) => ({ ...x })), courses: [], events: [], routines: [], habits: [], pets: [], petCare: [], petVisits: [], savingsGoals: [], savingsTx: [], weeks: {}, closet: [], closetSpots: [], outfits: [], ootdLog: [], stepProgress: {}, journal: {},
    dayColors: DEFAULT_COLORS.map(([hex, meaning]) => ({ id: uid('col'), hex, meaning })), colorOfDay: {}, morning: {}, night: {},
    focus: { active: null, history: [] },
    finance: { currency: 'USD', balance: 0, balanceUpdatedAt: now, expectedIncome: 0, buffer: 50 },
    transactions: [], bills: [], subscriptions: [], budgets: [], shopping: [], wishlist: [],
    meds: [], water: {}, food: [], workouts: [], products: [], photos: [], plants: [], books: [], movies: [],
    completions: {}, alarms: {}, sentReminders: {}, inbox: [], locks: [], overrides: [], apps: DEFAULT_APPS.map((a) => ({ ...a })),
    route: { view: 'home' },
  };
  if (!withSamples) return s;
  s.settings.demoData = true;

  // Sample data so every tracker has something to show. All editable/deletable.
  const med = { id: uid('med'), name: 'Morning medication', dosage: 'As prescribed', times: ['08:30'], schedule: sched(today), alarm: { enabled: true, retryMin: 10 }, active: true };
  s.meds.push(med);
  const bio = { id: uid('crs'), name: 'Biology 101', color: '#7fae6b' };
  const lit = { id: uid('crs'), name: 'Literature', color: '#c98bb9' };
  s.courses.push(bio, lit);
  s.routines.push(
    { id: uid('rt'), name: 'Morning routine', icon: '🌤️', color: '#f2b880', category: 'morning', schedule: sched(today, '08:15'), active: true, alarm: { enabled: false, retryMin: 10 },
      steps: [{ id: uid('st'), title: 'Drink water' }, { id: uid('st'), title: 'Take medication', medId: med.id }, { id: uid('st'), title: 'Brush teeth' }, { id: uid('st'), title: 'Get dressed' }] },
    { id: uid('rt'), name: 'Wind-down', icon: '🌙', color: '#9d8bd1', category: 'evening', schedule: sched(today, '22:00'), active: true, alarm: { enabled: false, retryMin: 15 },
      steps: [{ id: uid('st'), title: 'Tidy for 10 minutes' }, { id: uid('st'), title: 'Lay out tomorrow’s clothes' }, { id: uid('st'), title: 'Phone on charger' }] },
    { id: uid('rt'), name: 'AM skincare', icon: '🧴', color: '#e7a6b8', category: 'skincare-am', schedule: sched(today, '08:20'), active: true,
      steps: [{ id: uid('st'), title: 'Cleanser' }, { id: uid('st'), title: 'Moisturiser' }, { id: uid('st'), title: 'Sunscreen' }] },
    { id: uid('rt'), name: 'PM skincare', icon: '🌜', color: '#c9a7e0', category: 'skincare-pm', schedule: sched(today, '21:45'), active: true,
      steps: [{ id: uid('st'), title: 'Cleanser' }, { id: uid('st'), title: 'Serum' }, { id: uid('st'), title: 'Night cream' }] },
  );
  s.habits.push(
    { id: uid('hb'), name: 'Read 10 pages', icon: '📖', color: '#9d8bd1', schedule: sched(today) },
    { id: uid('hb'), name: 'Stretch', icon: '🧘', color: '#8ab17d', schedule: sched(today, undefined, { kind: 'weekly', days: [1, 3, 5] }) },
    { id: uid('hb'), name: 'Walk outside', icon: '🚶', color: '#e9a23b', schedule: sched(today) },
  );
  // A little history so the window garden shows plants at different stages.
  {
    const [read, stretch, walk] = s.habits.slice(-3);
    const past = (h: { id: string; schedule: { start: string } }, n: number) => { h.schedule.start = addDays(today, -30); for (let i = 1; i <= n; i++) s.completions[`habit:${h.id}@${addDays(today, -i)}`] = { at: now - i * 86_400_000 }; };
    past(read, 19); past(stretch, 7); past(walk, 11);
    const cfg = (produce: string) => ({ produce, perBranch: 7, period: 'forever' as const, start: addDays(today, -30), pauses: [] });
    s.garden = { plants: { [read.id]: cfg('strawberry'), [stretch.id]: cfg('sunflower'), [walk.id]: cfg('tomato') }, harvests: [] };
  }
  s.tasks.push(
    { id: uid('tk'), title: 'Reply to landlord', kind: 'todo', priority: 'high', due: today, dueTime: '12:00', subtasks: [], createdAt: now, sample: true, sectionId: 'home', estMin: 20, plan: { date: today, start: '10:30', dur: 30 } },
    { id: uid('tk'), title: 'Book dentist cleaning', kind: 'todo', priority: 'medium', subtasks: [], createdAt: now, sample: true, sectionId: 'errands', estMin: 15 },
    { id: uid('tk'), title: 'Lab report: enzymes', kind: 'homework', courseId: bio.id, assignmentType: 'Lab report', priority: 'high', due: addDays(today, 3), dueTime: '23:59', subtasks: [{ id: uid('sb'), title: 'Graph results', done: false }, { id: uid('sb'), title: 'Write discussion', done: false }], createdAt: now, sample: true },
    { id: uid('tk'), title: 'Read chapters 4–5', kind: 'homework', courseId: lit.id, assignmentType: 'Reading', priority: 'medium', due: addDays(today, 1), subtasks: [], createdAt: now, sample: true },
  );
  s.events.push(
    { id: uid('ev'), title: 'Biology lecture', kind: 'class', schedule: sched(today, '10:00', { kind: 'weekly', days: [1, 3] }, '11:30'), location: 'Hall B', blocksTime: true, courseId: bio.id },
    { id: uid('ev'), title: 'Study: lab report', kind: 'study', schedule: sched(addDays(today, 1), '15:00', { kind: 'none' }, '16:30'), blocksTime: true, courseId: bio.id },
    { id: uid('ev'), title: 'Dentist', kind: 'appointment', schedule: sched(addDays(today, 4), '14:00', { kind: 'none' }, '15:00'), location: 'Smile Clinic', blocksTime: true, alarm: { enabled: true, time: '13:15', retryMin: 5 } },
    { id: uid('ev'), title: 'Work shift', kind: 'work', schedule: sched(today, '17:00', { kind: 'weekly', days: [2, 4, 6] }, '21:00'), blocksTime: true },
  );
  s.workouts.push({ id: uid('wo'), name: 'Evening walk', schedule: sched(today, '18:30', { kind: 'weekly', days: [1, 3, 5, 0] }), active: true });
  const dueDay = Math.min(28, Number(addDays(today, 5).slice(8)));
  s.bills.push(
    { id: uid('bl'), name: 'Rent', amount: 1200, category: 'Housing', schedule: sched(today.slice(0, 8) + '01', undefined, { kind: 'monthly', day: 1 }), remindDaysBefore: 3, autopay: false, payments: [], active: true },
    { id: uid('bl'), name: 'Phone bill', amount: 45, category: 'Utilities', schedule: sched(today.slice(0, 8) + '01', undefined, { kind: 'monthly', day: dueDay }), remindDaysBefore: 3, autopay: false, payments: [], active: true },
  );
  s.subscriptions.push(
    { id: uid('sb'), name: 'Music streaming', cost: 10.99, cycle: 'monthly', nextRenewal: addDays(today, 9), isTrial: false, category: 'Subscriptions', remindDaysBefore: 2, active: true },
    { id: uid('sb'), name: 'Design app trial', cost: 12, cycle: 'monthly', nextRenewal: addDays(today, 2), isTrial: true, category: 'Subscriptions', remindDaysBefore: 2, active: true },
  );
  s.budgets.push(
    { id: uid('bd'), name: 'Groceries', limit: 80, period: 'weekly' },
    { id: uid('bd'), name: 'Eating out', limit: 120, period: 'monthly' },
    { id: uid('bd'), name: 'Fun', limit: 100, period: 'monthly' },
  );
  s.finance = { currency: 'USD', balance: 1850, balanceUpdatedAt: now, nextPayday: addDays(today, 10), expectedIncome: 1600, buffer: 100 };
  s.transactions.push({ id: uid('tx'), date: today, amount: 14.5, type: 'expense', category: 'Eating out', note: 'Lunch', createdAt: now - 1 });
  s.shopping.push({ id: uid('sh'), name: 'Groceries', items: [
    { id: uid('it'), name: 'Oat milk', qty: 2, price: 3.49, checked: false, category: 'Groceries' },
    { id: uid('it'), name: 'Eggs', qty: 1, price: 4.2, checked: false, category: 'Groceries' },
    { id: uid('it'), name: 'Spinach', qty: 1, price: 2.99, checked: false, category: 'Groceries' },
  ] });
  s.wishlist.push({ id: uid('ws'), name: 'Desk lamp', price: 45, priority: 'medium' });
  s.products.push(
    { id: uid('pr'), name: 'Gentle cleanser', brand: 'Placeholder Co.', type: 'Cleanser', use: 'both', openedOn: addDays(today, -40), paoMonths: 12 },
    { id: uid('pr'), name: 'SPF 50', type: 'Sunscreen', use: 'am', openedOn: addDays(today, -200), paoMonths: 6 },
  );
  s.plants.push(
    { id: uid('pt'), name: 'Monty', species: 'Monstera', location: 'By the window', light: 'Bright indirect', waterEveryDays: 7, log: [{ id: uid('pl'), date: addDays(today, -6), action: 'water' }], createdOn: today },
    { id: uid('pt'), name: 'Pothos', species: 'Epipremnum', location: 'Bookshelf', light: 'Medium', waterEveryDays: 5, log: [{ id: uid('pl'), date: addDays(today, -6), action: 'water' }], createdOn: today },
  );
  s.books.push({ id: uid('bk'), title: 'A cosy mystery', author: 'Placeholder Author', status: 'reading', pages: 320, page: 112, startedOn: addDays(today, -10) }, { id: uid('bk'), title: 'Next on the pile', status: 'want', list: 'To read' });
  s.movies.push({ id: uid('mv'), title: 'A feel-good film', status: 'watchlist', list: 'Weekend' });
  return s;
}

/** Fill gaps from older saves. */
export function migrate(raw: any): AppState {
  if (!raw || typeof raw !== 'object' || raw.version !== STATE_VERSION) return initialState();
  const base = initialState(Date.now(), false);
  const s = { ...base, ...raw, settings: { ...base.settings, ...(raw.settings || {}) }, finance: { ...base.finance, ...(raw.finance || {}) }, focus: { ...base.focus, ...(raw.focus || {}) } } as AppState;
  for (const a of DEFAULT_APPS) if (!s.apps.find((x) => x.id === a.id)) s.apps.push({ ...a });
  if (s.settings.demoData === undefined && s.tasks.some((t) => t.sample)) s.settings.demoData = true;
  // Dark academia became the house style: move people off the old default once.
  if (!(s.settings as { academiaSeen?: boolean }).academiaSeen) { if (s.settings.theme === 'cozy') s.settings.theme = 'academia'; (s.settings as { academiaSeen?: boolean }).academiaSeen = true; }
  // Task ids become UUIDs (they sync to Postgres). Old ids are rewritten
  // everywhere they appear (completion keys, alarms, plans) in one pass.
  const legacy = [
    ...s.tasks.map((t) => t.id), ...s.routines.flatMap((r) => [r.id, ...r.steps.map((x) => x.id)]), ...s.habits.map((h) => h.id),
  ].filter((id) => !isUuid(id));
  if (legacy.length) {
    let json = JSON.stringify(s);
    for (const id of legacy) json = json.split(id).join(uuid());
    Object.assign(s, JSON.parse(json));
  }
  // Demo tasks from before the `sample` flag existed: same titles, created
  // in the same instant at first launch. Flag them so they never upload.
  const DEMO = new Set(["Reply to landlord", "Book dentist cleaning", "Lab report: enzymes", "Read chapters 4–5"]);
  const demo = s.tasks.filter((t) => DEMO.has(t.title));
  if (demo.length >= 2 && demo.every((t) => t.createdAt === demo[0].createdAt)) for (const t of demo) if (t.sample === undefined) t.sample = true;
  // StrucDoist: make sure every built-in section exists (older saves have none).
  if (!Array.isArray(s.plannerSections)) s.plannerSections = [];
  for (const d of DEFAULT_SECTIONS) if (d.builtin && !s.plannerSections.find((x) => x.id === d.id)) s.plannerSections.push({ ...d });
  if (!raw.plannerSections) for (const d of DEFAULT_SECTIONS) if (!d.builtin && !s.plannerSections.find((x) => x.id === d.id)) s.plannerSections.push({ ...d });
  return s;
}
