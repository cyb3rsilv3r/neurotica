// ─────────────────────────────────────────────────────────────
// Neurotica shared data model.
// Every tracker stores its own records here, but anything that
// happens on a date is surfaced through ONE agenda (core/agenda.ts),
// completed through ONE completion map, and alarmed through ONE
// alarm engine (core/engine.ts). That's what keeps trackers in sync.
// All JSON-serialisable so a native Android layer can share it.
// ─────────────────────────────────────────────────────────────

export type ID = string;
/** Local calendar date 'YYYY-MM-DD'. */
export type DateKey = string;
/** 'HH:MM' 24h. */
export type HHMM = string;

export type Recurrence =
  | { kind: 'none' }
  | { kind: 'daily'; every: number } // every N days counted from schedule.start
  | { kind: 'weekly'; days: number[] } // 0=Sun … 6=Sat
  | { kind: 'monthly'; day: number } // 1–31, clamped to month length
  | { kind: 'yearly' };

export interface Schedule {
  start: DateKey;
  time?: HHMM;
  endTime?: HHMM;
  rec: Recurrence;
  until?: DateKey;
}

/** Pillo-style alarm attached to anything schedulable. */
export interface AlarmConfig {
  enabled: boolean;
  time?: HHMM; // defaults to the item's own time
  retryMin: number; // "No, I didn't" → ring again after this many minutes
}

export type CategoryId = 'planning' | 'laptop' | 'routines' | 'wallet' | 'shopping' | 'mirror' | 'wardrobe' | 'pillbox' | 'water' | 'fitness' | 'bookshelf' | 'plant' | 'pets' | 'phone' | 'chores';

// ── Planning ────────────────────────────────────────────────
export type Priority = 'low' | 'medium' | 'high';
export interface Subtask { id: ID; title: string; done: boolean }

// ── Chores ──────────────────────────────────────────────────
/** How the next due date is worked out. */
export type ChoreMode = 'fixed' | 'after' | 'uses' | 'asneeded' | 'once';
/** A fixed schedule's pattern, counted from the chore's start date. */
export type ChoreRule =
  | { kind: 'days'; every: number }                         // daily / every X days
  | { kind: 'weekdays'; days: number[]; everyWeeks: number } // specific days, every X weeks
  | { kind: 'monthday'; day: number; everyMonths: number }   // monthly / every X months
  | { kind: 'dates'; dates: string[] }                      // specific dates: 'YYYY-MM-DD' or yearly 'MM-DD'
  | { kind: 'yearly'; month: number; day: number };
export interface ChoreStep {
  id: ID; title: string;
  /** Active minutes (you're doing it). */
  minutes?: number;
  /** Passive minutes after this step (the machine is running): you're free meanwhile. */
  waitMin?: number;
}
export interface ChoreSupply { id: ID; name: string; level: 'plenty' | 'low' | 'out' }
export interface ChoreLog {
  id: ID; date: DateKey; at: number;
  /** Actual minutes, when known. */
  minutes?: number; note?: string;
  via?: 'chores' | 'planner' | 'killtime' | 'routine' | 'session' | 'neura';
  kind?: 'done' | 'skip' | 'use';
  /** The due date before this entry, so undo can put it back. */
  prevDue?: DateKey; prevUses?: number;
}
export type ChoreTrack = 'history' | 'gentle' | 'standard' | 'persistent' | 'accountable';
export interface ChoreInfo {
  rooms: ID[];
  mode: ChoreMode;
  /** 'after' mode: every N units from when you last did it. */
  every?: number; unit?: 'day' | 'week' | 'month';
  /** 'fixed' mode pattern, anchored at `start`. */
  rule?: ChoreRule; start?: DateKey;
  /** Times a day (fixed daily). */
  timesPerDay?: number;
  /** Only in these months (1–12), e.g. seasonal gutters. */
  months?: number[];
  /** 'uses' mode. */
  usesEvery?: number; uses?: number;
  window?: 'morning' | 'afternoon' | 'evening' | 'any';
  energy?: 1 | 2 | 3; effort?: 'sitting' | 'light' | 'active' | 'heavy';
  supplies?: ChoreSupply[];
  /** Waiting on supplies: kept out of cleaning sessions until restocked. */
  blocked?: boolean;
  steps?: ChoreStep[];
  track?: ChoreTrack;
  paused?: boolean;
  snoozedUntil?: DateKey;
  log: ChoreLog[];
  /** Past schedule descriptions, newest last. */
  freqHistory?: { at: number; desc: string }[];
  description?: string;
}
export interface ChoreRoom { id: ID; name: string; icon: string; hidden?: boolean; order: number; kind?: string }
/** A cleaning session in progress (or paused, saved for later). */
export interface ChoreSession {
  id: ID; startedAt: number; minutes: number; energy?: 1 | 2 | 3; room?: ID;
  items: { choreId: ID; state: 'todo' | 'done' | 'skipped'; minutes?: number }[];
  /** Index of the task in focus. */
  cur: number;
  /** Timer: when the current run started (null = paused) and time banked before. */
  runningSince: number | null; bankedMs: number;
  oneAtATime?: boolean; endedAt?: number;
}
/** A passive wait (washer, dryer…) with a reminder to come back. */
export interface ChoreTimer { id: ID; choreId?: ID; stepId?: ID; label: string; endsAt: number; startedAt: number; done?: boolean }

export interface Task {
  id: ID;
  title: string;
  notes?: string;
  kind: 'todo' | 'homework';
  courseId?: ID;
  assignmentType?: string; // essay, problem set, exam prep…
  priority: Priority;
  due?: DateKey; // one-off deadline (or start of recurrence)
  dueTime?: HHMM;
  repeat?: Recurrence; // recurring to-do
  estMin?: number;
  subtasks: Subtask[];
  alarm?: AlarmConfig;
  createdAt: number;
  /** StrucDoist: which Inbox section it lives in (missing = Inbox). */
  sectionId?: ID;
  /** Optional colour override; otherwise the section's colour. */
  color?: string;
  /** When you plan to DO it (separate from the `due` deadline). date only = on the Agenda; with start = a Timeline block. */
  plan?: { date: DateKey; start?: HHMM; dur?: number };
  /** Set when this to-do is a household chore (single source of truth: the chore IS this task). */
  chore?: ChoreInfo;
  /** How many times it has been pushed to another day (for “you keep moving this” nudges). */
  postponed?: number;
  /** Demo item from first launch; never uploaded. */
  sample?: boolean;
  /** Made for an event (e.g. “lay out clothes the night before”). */
  eventId?: ID;
  /** Kill Time: can be picked up in spare moments. Adds no deadline and no accountability. */
  kt?: KillTime;
}

export type KtDevice = 'phone' | 'tablet' | 'laptop' | 'desktop' | 'none' | 'any';
export type KtWhere = 'anywhere' | 'home' | 'outside' | 'commute' | 'waiting' | 'work' | 'school';
export type KtNet = 'required' | 'optional' | 'offline' | 'wifi';
export type KtLevel = 1 | 2 | 3 | 4; // energy: very low → high; attention: minimal → uninterrupted
export interface KillTime {
  on: boolean;
  /** Minutes for one sitting (or the whole thing if not in portions). */
  minutes?: number;
  /** Can be done a bit at a time. */
  portions?: boolean;
  device?: KtDevice[];
  where?: KtWhere[];
  net?: KtNet;
  energy?: KtLevel;
  attention?: KtLevel;
  body?: ('sit' | 'stand' | 'move' | 'special')[];
  privacy?: ('public' | 'private' | 'headphones')[];
  completion?: 'once' | 'incremental' | 'ongoing' | 'recurring' | 'open';
  fun?: boolean;
  category?: string;
  progress?: { unit: 'items' | 'percent' | 'time' | 'sessions' | 'checklist' | 'open'; label?: string; total?: number; done: number; sessions: number; minutes: number; last?: number };
  // suggestion bookkeeping (never penalties)
  lastSuggested?: number;
  hideUntil?: DateKey;
  lessOften?: boolean;
  removed?: boolean;
}

/** StrucDoist Inbox section. Built-ins draw from other trackers' data. */
export interface PlannerSection {
  id: ID;
  name: string;
  color: string;
  icon: string;
  builtin?: 'inbox' | 'appointments' | 'outings' | 'bills' | 'shopping' | 'wishlist' | 'chores';
  hidden?: boolean;
}

export interface Course { id: ID; name: string; color: string }

export type EventKind = 'appointment' | 'event' | 'class' | 'work' | 'study' | 'social' | 'errand';
export interface CalEvent {
  id: ID;
  title: string;
  kind: EventKind;
  schedule: Schedule; // needs time + endTime for availability
  location?: string;
  notes?: string;
  /** True = genuinely occupies time (you can't make plans). False = flexible. */
  blocksTime: boolean;
  /** Minutes to get there. Gives a “leave by” time and a heads-up before it. */
  travelMin?: number;
  courseId?: ID;
  alarm?: AlarmConfig;
  sectionId?: ID;
  color?: string;
  // ── Planning details (all optional; see core/prep.ts) ──
  address?: string;
  /** A saved place this event is at. */
  locationId?: ID;
  /** Where you're coming from: a saved place id, or 'prev' = wherever your previous event that day is. */
  fromId?: ID | 'prev';
  transport?: Transport;
  /** Minutes early you want to arrive. */
  arriveEarlyMin?: number;
  /** Minutes between finishing getting ready and walking out. */
  departBufferMin?: number;
  /** Getting-ready routines (category 'prep') attached to this event. */
  prepRoutineIds?: ID[];
  /** This event's own version of a prep routine's steps (the template is untouched). */
  prepSteps?: Record<ID, RoutineStep[]>;
  extraPrepMin?: number;
  bring?: string[];
  outfitId?: ID;
  taskIds?: ID[];
  contact?: string;
  links?: string[];
  /** Progressive reminder stages for this event (missing = your defaults). */
  stages?: EventStage[];
  /** Plan the trip back too. */
  returnTrip?: boolean;
  returnTravelMin?: number;
  /** Prep jobs on earlier days (“lay out clothes the night before”). Saved as linked to-dos. */
  prepTasks?: { title: string; daysBefore: number }[];
  /** Manually set times (HH:MM) that win over the calculation. */
  overrides?: { prepStart?: HHMM; leave?: HHMM };
}

export type Transport = 'walk' | 'drive' | 'transit' | 'cycle' | 'taxi' | 'pickup' | 'multi' | 'other' | 'none' | 'virtual';
export interface SavedLocation {
  id: ID; name: string; icon?: string; address?: string; notes?: string;
  transport?: Transport; fromId?: ID; travelMin?: number; arriveEarlyMin?: number;
}
export type EventStage = 'nightBefore' | 'prep30' | 'prep15' | 'prepStart' | 'leave15' | 'leave5' | 'leave' | 'arrive' | 'start' | 'after' | 'return';
export interface Checklist { id: ID; name: string; items: string[] }
/** A remembered trip time for one origin → destination by one way of travelling. Typed in by you, never live traffic. */
export interface Journey { id: ID; fromId: ID; toId: ID; transport: Transport; minutes: number; note?: string }

// ── Routines & accountability ───────────────────────────────
export interface RoutineStep { id: ID; title: string; minutes?: number; medId?: ID; productId?: ID; /** Doing this step counts as doing the chore. */ choreId?: ID; optional?: boolean; notes?: string }
export interface Routine {
  id: ID;
  name: string;
  icon: string;
  color: string;
  /** 'prep' = a getting-ready routine you attach to events (not on the daily schedule). */
  category: 'general' | 'morning' | 'evening' | 'skincare-am' | 'skincare-pm' | 'skincare-special' | 'prep';
  schedule: Schedule;
  steps: RoutineStep[];
  alarm?: AlarmConfig;
  active: boolean;
}

export interface Habit {
  id: ID;
  name: string;
  icon: string;
  color: string;
  schedule: Schedule;
  alarm?: AlarmConfig;
  archived?: boolean;
  /** Which hub shows it as well as Habits: 'hygiene' (Mirror → Hygiene), 'skin' (skin photo reminder). */
  area?: 'hygiene' | 'skin';
}

export interface DayColor { id: ID; hex: string; meaning: string }

export interface MorningPlan {
  date: DateKey;
  priorities: string[]; // agenda entry keys, in order
  order: string[]; // user's ordering of today's entries
  deferred: string[]; // entry keys pushed to tomorrow
  energy?: number; // 1–5
  note?: string;
  /** Briefing + planning finished (the check-in is done). */
  completedAt?: number;
  // ── Start of day, as separate states (none of these earn strikes) ──
  /** Said they're up / opened the morning check-in. Silences the check-in alarm. */
  awakeAt?: number;
  mood?: string;
  sleep?: string;
  briefedAt?: number;
  /** Where to pick up if they leave: briefing → planning → ready. */
  phase?: 'briefing' | 'planning' | 'ready';
  plannedAt?: number;
  planSkipped?: boolean;
  /** Committed to a start time: only from here do morning-routine alarms and strikes apply. */
  committedAt?: number;
  routineAt?: number;
  /** “Remind me later”: one gentle nudge, never a strike. */
  nudgeAt?: number;
  /** How many times “later” was chosen today (Neura gets firmer). */
  laterCount?: number;
  /** How many times the committed start time was moved later. */
  pushes?: number;
  /** Started automatically at the latest start time. */
  autoStarted?: boolean;
}
export interface NightReview { date: DateKey; completedAt?: number; mood?: string }

// ── Wallet ──────────────────────────────────────────────────
export interface Transaction {
  id: ID;
  /** Longer notes / reflection, separate from the short description. */
  notes?: string;
  date: DateKey;
  amount: number; // always positive
  type: 'income' | 'expense';
  category: string;
  note?: string;
  source?: { kind: 'shopping' | 'bill' | 'subscription' | 'wish' | 'savings'; id: ID };
  createdAt: number;
}

export interface BillPayment { id: ID; period: DateKey; amount: number; date: DateKey; txId?: ID }
export interface Bill {
  id: ID;
  name: string;
  amount: number;
  category: string;
  schedule: Schedule; // due dates
  remindDaysBefore: number;
  autopay: boolean;
  payments: BillPayment[];
  alarm?: AlarmConfig;
  active: boolean;
}

export interface Subscription {
  id: ID;
  name: string;
  cost: number;
  cycle: 'weekly' | 'monthly' | 'yearly';
  nextRenewal: DateKey;
  isTrial: boolean;
  category: string;
  remindDaysBefore: number;
  active: boolean;
  notes?: string;
}

export interface BudgetCategory { id: ID; name: string; limit: number; period: 'weekly' | 'monthly' }

export interface ShoppingItem { id: ID; name: string; qty: number; price: number; checked: boolean; category?: string }
export interface ShoppingList { id: ID; name: string; items: ShoppingItem[] }

// ── Savings ─────────────────────────────────────────────────
// Two pots (cash, digital). Goals don't hold money of their own: they are
// labels on part of the pots, so moving money into a goal never changes the
// total (no double counting).
export type SavingsPot = 'cash' | 'digital';
export interface SavingsGoal { id: ID; name: string; icon: string; color: string; target: number; targetDate?: DateKey; createdAt: number; archived?: boolean; /** The wishlist item it started as. */ wishId?: ID }
export interface SavingsTx {
  id: ID; date: DateKey; createdAt: number;
  /** deposit: +pot · withdraw: −pot · transfer: from→to · allocate: unassigned→goal (negative = back to unassigned) */
  kind: 'deposit' | 'withdraw' | 'transfer' | 'allocate';
  amount: number;
  pot?: SavingsPot; to?: SavingsPot;
  goalId?: ID;
  note?: string;
  /** The spending-money transaction this created, if it came from / went to the budget. */
  txId?: ID;
}

// ── Closet ──────────────────────────────────────────────────
/** Where a garment sits on the body in the dressing room. */
export type ClosetSlot = 'head' | 'top' | 'outer' | 'full' | 'bottom' | 'shoes' | 'accessory';
export type Laundry = 'clean' | 'worn' | 'dirty' | 'washing';
export type Season = 'spring' | 'summer' | 'autumn' | 'winter';
/** Placement over the base photo, as fractions of its width/height (x,y = centre). */
export interface Placement { x: number; y: number; w: number }
export interface ClothingItem {
  id: ID; createdAt: number;
  name?: string; category: string; sub?: string;
  color: string; colorName?: string;
  brand?: string; size?: string; seasons?: Season[]; price?: number;
  locationId?: ID; laundry: Laundry; wears: number; lastWorn?: DateKey;
  tags?: string[]; fav?: boolean;
  /** Garment on its own (transparent PNG when the background was removed). */
  garmentPhoto?: ID;
  /** Cropped from a photo of you wearing it, lined up with your base photo. */
  bodyPhoto?: ID;
  placement?: Placement;
}
/** Bags, drawers, shelves… nfcId / ledId are reserved for the future locator hardware. */
export interface StorageSpot { id: ID; name: string; kind: 'bag' | 'drawer' | 'shelf' | 'wardrobe' | 'box' | 'other'; parentId?: ID; nfcId?: string; ledId?: string }
export interface Outfit { id: ID; name: string; items: Partial<Record<ClosetSlot, ID>>; tags?: string[]; fav?: boolean; scheduled?: DateKey; photoId?: ID; createdAt: number }
export interface OotdLog { id: ID; date: DateKey; outfitId?: ID; itemIds: ID[]; photoId?: ID; note?: string }

export interface WishItem { id: ID; name: string; price?: number; link?: string; priority: Priority; notes?: string; bought?: boolean; /** Set when it grew into a savings goal. */ goalId?: ID }

export interface FinanceSettings {
  currency: string;
  balance: number; // available funds, user-entered
  balanceUpdatedAt: number; // transactions created after this adjust the balance
  nextPayday?: DateKey;
  expectedIncome: number; // expected on next payday
  buffer: number; // keep-aside cushion
}

// ── Mirror (health & self-care) ─────────────────────────────
export interface Medication {
  id: ID;
  name: string;
  dosage: string; // user's words, never interpreted
  times: HHMM[];
  schedule: Schedule; // days it's taken (time comes from `times`)
  alarm?: AlarmConfig;
  notes?: string;
  active: boolean;
}

export interface FoodEntry { id: ID; date: DateKey; time?: HHMM; meal: 'breakfast' | 'lunch' | 'dinner' | 'snack' | 'drink'; text: string; photoId?: ID; notes?: string; /** @deprecated legacy, never shown */ calories?: number }

export interface Workout { id: ID; name: string; schedule: Schedule; alarm?: AlarmConfig; active: boolean }

export interface Product {
  id: ID; name: string; brand?: string; type: string; use: 'am' | 'pm' | 'both' | 'none';
  openedOn?: DateKey; paoMonths?: number; notes?: string;
  /** Stopped using it (kept for the skin diary's product history). */
  finished?: boolean;
  photoId?: ID; purchasedOn?: DateKey; expiresOn?: DateKey;
  stock?: 'stocked' | 'low' | 'empty';
  startedOn?: DateKey; stoppedOn?: DateKey;
}

export interface PhotoEntry { id: ID; kind: 'skin' | 'ootd'; date: DateKey; /** '' for a notes-only skin diary entry */ photoId: ID; note?: string; tags?: string[] }

// ── Plant (lifestyle) ───────────────────────────────────────
export interface PlantLog { id: ID; date: DateKey; action: 'water' | 'fertilise' | 'repot' | 'prune' | 'note'; note?: string }
export interface Plant {
  id: ID; name: string; species?: string; location?: string; light?: string;
  waterEveryDays: number; photoId?: ID; notes?: string; log: PlantLog[]; alarm?: AlarmConfig; createdOn: DateKey;
}

// ── Pets ────────────────────────────────────────────────────
export type PetSpecies = 'dog' | 'cat' | 'bird' | 'fish' | 'rabbit' | 'reptile' | 'small' | 'other';
export type PetCareKind = 'feed' | 'walk' | 'meds' | 'litter' | 'groom' | 'play' | 'clean' | 'other';
export interface PetLog { id: ID; date: DateKey; time?: HHMM; kind: PetCareKind | 'note' | 'symptom'; note?: string }
export interface PetSupply { id: ID; name: string; level: 'plenty' | 'low' | 'out' }
export interface Pet {
  id: ID; name: string; species: PetSpecies; emoji: string; breed?: string; birthday?: DateKey; photoId?: ID;
  allergies?: string; vet?: string; vetPhone?: string; microchip?: string; notes?: string;
  weights: { id: ID; date: DateKey; value: number; unit: 'kg' | 'lb' }[];
  log: PetLog[]; supplies: PetSupply[]; archived?: boolean;
}
/** A recurring care job for one pet (feeding, walk, meds…). Shows on the calendar. */
export interface PetCare { id: ID; petId: ID; title: string; kind: PetCareKind; schedule: Schedule; alarm?: AlarmConfig; active: boolean }
export interface PetVisit { id: ID; petId: ID; title: string; kind: 'vet' | 'vaccine' | 'groomer' | 'other'; date: DateKey; time?: HHMM; notes?: string }

export interface Book {
  id: ID; title: string; author?: string; status: 'want' | 'reading' | 'finished' | 'dnf'; list?: string;
  pages?: number; page?: number; rating?: number; notes?: string; startedOn?: DateKey; finishedOn?: DateKey;
  review?: Review; audiobook?: boolean; photoIds?: ID[];
}
export type MediaKind = 'movie' | 'show' | 'episode' | 'documentary' | 'youtube' | 'podcast' | 'music' | 'album' | 'game' | 'audiobook' | 'other';
export interface Movie { id: ID; title: string; year?: number; status: 'watchlist' | 'watched'; list?: string; rating?: number; notes?: string; watchedOn?: DateKey; kind?: MediaKind; review?: Review; photoIds?: ID[] }
/** A review built from the user's own answers. `text` is the editable write-up. */
export interface Review { rating?: number; answers: { q: string; a: string }[]; text: string; updatedAt: number; history?: { at: number; rating?: number; text: string }[] }

// ── Shared runtime ──────────────────────────────────────────
export interface Completion { at: number; note?: string; minutes?: number }

export interface AlarmRuntime {
  key: string; // agenda entry key
  firstRingAt: number;
  nextRingAt: number;
  rings: number;
  noCount: number;
  notifiedFor?: number; // nextRingAt value we already notified for
  strikes: number;
}

export interface Lock { id: ID; key: string; title: string; strikes: number; activatedAt: number; releasedAt?: number; reason?: string }
export interface Override { id: ID; startedAt: number; endsAt: number; reason?: string; endedEarlyAt?: number; noted?: boolean }

export interface InboxItem {
  id: ID; at: number; title: string; body: string; read: boolean;
  kind: 'alarm' | 'bill' | 'subscription' | 'trial' | 'plant' | 'checkin' | 'lock' | 'info';
  route?: Route;
}

export interface AppEntry { id: ID; name: string; packageId: string; glyph: string; color: string; protected?: boolean; custom?: boolean }

export interface FocusSession {
  id: ID; label: string; plannedMin: number; startedAt: number; pausedAt: number | null; pausedTotalMs: number;
  checkInEveryMin: number; nextCheckInAt: number; prompt: string | null; distractions: { at: number; note: string }[];
  endedAt?: number;
}

export type Route =
  | { view: 'home' }
  | { view: 'category'; cat: CategoryId }
  | { view: 'tracker'; cat: CategoryId; tracker: string; param?: string };

export interface Settings {
  name: string;
  theme: 'academia' | 'noir' | 'cozy' | 'night';
  /** How the assistant talks. */
  assistTone?: 'calm' | 'cheerful' | 'hype';
  /** Personal test mode: shows the feedback button. */
  testMode?: boolean;
  /** True while the example data is still loaded, so the room can offer a fresh start. */
  demoData?: boolean;
  /** Getting-settled progress: skipped steps, and the day a step was last done. */
  settle?: { skipped: string[]; day?: string; finished?: string[]; count?: number };
  timeFormat: '12h' | '24h';
  weekStart: 0 | 1;
  showLabels: boolean;
  /** Your own photo as the bedroom wallpaper (kept on this device only). focusY 0–100 = which part of the photo shows; dim 0–60 %. */
  wallpaper?: { photoId: string; focusY: number; dim: number };
  /** Which apartment art to show ('starter' or a personal room). Missing = the default for this account. */
  sceneId?: string;
  /** Calm chores: no filling-up bin, no overdue colours (tracking still works). */
  choresCalm?: boolean;
  showHotspots: boolean; // outline hotspots to help line up new artwork
  enabledTrackers: Record<string, boolean>; // missing = enabled
  morningTime: HHMM;
  nightTime: HHMM;
  checkInAlarms: boolean;
  /** Default reminder stages for events with planning details. */
  eventStages?: EventStage[];
  /** Kill Time may suggest things on its own (e.g. before a train ride). Default on. */
  killTimeSuggest?: boolean;
  /** “Make Neurotica Yours” jobs you said not to show. */
  setupHidden?: string[];
  /** Per-job choices: later (until a date), satisfied, not applicable, dismissed; plus when you last worked on it. */
  setupState?: Record<string, { status?: 'later' | 'satisfied' | 'na' | 'dismissed'; until?: DateKey; last?: number }>;
  /** Areas you never want setup suggestions for. */
  setupAreasOff?: string[];
  /** Turn progressive setup suggestions off entirely. */
  setupOff?: boolean;
  /** Hide the setup overview. */
  setupOverviewOff?: boolean;
  /** Morning-routine alarms wait until you pick a start time in the morning check-in (default on). */
  holdMorningRoutine?: boolean;
  /** Hours after you're up before the morning routine starts anyway. 0 = never. Default: 3 in strict mode, otherwise off. */
  latestStartHours?: number;
  defaultRetryMin: number;
  alarmSound: boolean;
  vibration: boolean;
  voice: boolean;
  browserNotifications: boolean;
  quietEnabled: boolean;
  quietStart: HHMM;
  quietEnd: HHMM;
  billRemindDays: number;
  strictMode: boolean;
  strikeThreshold: number;
  restrictedAppIds: ID[];
  overrideMin: number;
  calorieLogging: boolean;
  waterGoal: number;
  waterUnit: 'glass' | 'ml' | 'oz';
  waterStep: number;
  availStart: HHMM; // waking hours used by the availability calendar
  availEnd: HHMM;
  devPanel: boolean;
}

export interface AppState {
  version: number;
  createdAt: number;
  clockOffsetMs: number;
  settings: Settings;
  // planning
  tasks: Task[];
  /** Chores: rooms you've set up, cleaning sessions, and running washer/dryer timers. */
  choreRooms?: ChoreRoom[];
  choreSessions?: ChoreSession[];
  choreTimers?: ChoreTimer[];
  /** When the last cleaning session finished (the bin sparkles briefly). */
  choreSparkleAt?: number;
  plannerSections: PlannerSection[];
  courses: Course[];
  events: CalEvent[];
  // routines
  routines: Routine[];
  habits: Habit[];
  pets: Pet[];
  petCare: PetCare[];
  petVisits: PetVisit[];
  stepProgress: Record<string, ID[]>; // routine entry key → done step ids
  /** When each step was ticked (and '__start' when the run began), for learning real durations. */
  stepTimes?: Record<string, Record<string, number>>;
  journal: Record<DateKey, { text: string; updatedAt: number }>;
  dayColors: DayColor[];
  colorOfDay: Record<DateKey, ID>;
  morning: Record<DateKey, MorningPlan>;
  night: Record<DateKey, NightReview>;
  focus: { active: FocusSession | null; history: FocusSession[] };
  // wallet
  finance: FinanceSettings;
  transactions: Transaction[];
  savingsGoals: SavingsGoal[];
  /** Weekly reset, keyed by the week's first day. */
  weeks: Record<string, { priorities: string[]; doneAt?: number }>;
  /** What actually happened, by day (the plan stays as it was). */
  actual?: Record<DateKey, ActualEntry[]>;
  /** Personal test mode: notes on bugs and ideas. Never leaves the device. */
  feedback?: FeedbackItem[];
  goals?: Goal[];
  trophies?: Trophy[];
  locations?: SavedLocation[];
  journeys?: Journey[];
  checklists?: Checklist[];
  /** Monthly and yearly planning + recaps, keyed "2027-01" / "2027". */
  periods?: Record<string, PeriodPlan>;
  bingo?: BingoCard[];
  /** Guided "do it with me" sessions: the one in progress, and templates you made. */
  guided?: { active?: GuidedSession; custom: GuidedTemplate[] };
  /** Assistant memory: onboarding progress, dismissed suggestions, cooldowns, assistance levels. */
  assist?: AssistState;
  /** Fruits of your labour: which fruit each habit grows, and how many have been picked. */
  garden?: GardenState;
  closet: ClothingItem[];
  closetSpots: StorageSpot[];
  outfits: Outfit[];
  ootdLog: OotdLog[];
  /** Your full-body base photo for the dressing room (private, on this device). */
  closetBase?: { photoId: ID; takenAt: number };
  savingsTx: SavingsTx[];
  bills: Bill[];
  subscriptions: Subscription[];
  budgets: BudgetCategory[];
  shopping: ShoppingList[];
  wishlist: WishItem[];
  // mirror
  meds: Medication[];
  water: Record<DateKey, number>;
  food: FoodEntry[];
  workouts: Workout[];
  products: Product[];
  photos: PhotoEntry[];
  // plant
  plants: Plant[];
  books: Book[];
  movies: Movie[];
  // shared runtime
  completions: Record<string, Completion>;
  alarms: Record<string, AlarmRuntime>;
  sentReminders: Record<string, number>; // dedupe keys for one-shot reminders
  inbox: InboxItem[];
  locks: Lock[];
  overrides: Override[];
  apps: AppEntry[];
  route: Route;
}

/** Side effects requested by the pure engine; executed by the store. */
export type Effect =
  | { type: 'notify'; title: string; body: string; tag: string }
  | { type: 'ring'; key: string }
  | { type: 'toast'; text: string; tone?: 'info' | 'good' | 'warn' | 'bad' }
  | { type: 'speak'; text: string }
  | { type: 'vibrate'; pattern: number[] }
  | { type: 'blockingChanged' };

// ── Guided task execution ("do it with me") ─────────────────
export interface GuidedStep { title: string; tip?: string; minutes?: number; smaller?: string[] }
export interface GuidedTemplate { id: ID; name: string; icon: string; area: string; steps: GuidedStep[]; custom?: boolean }
export interface GuidedSession {
  id: ID; name: string; icon: string; templateId?: ID; taskId?: ID;
  steps: (GuidedStep & { status: 'todo' | 'done' | 'skipped' })[];
  index: number; startedAt: number; minimized?: boolean;
  timerEndsAt?: number; timerLabel?: string; stuckCount?: number;
}

// ── Assistant memory & assistance levels ────────────────────
/** 1 Independent · 2 Gentle · 3 Involved · 4 Hands-on · 5 Micromanage me */
export type AssistLevel = 1 | 2 | 3 | 4 | 5;
export interface AssistState {
  level: AssistLevel;
  byArea: Record<string, AssistLevel>;
  /** Until this time, only answer when asked (a pause, not a setting change). */
  pausedUntil?: number;
  quiet?: { from: HHMM; to: HHMM };
  /** Recurring check-ins: minutes between them, per kind of activity (0 = off). */
  checkins?: CheckinConfig;
  /** Reflection prompts: which kinds, and how deep. */
  reflect?: { off: string[]; depth: 'quick' | 'regular' | 'detailed' | 'random'; when: 'after' | 'evening' | 'never' };
  /** A reflection in progress, so it can be resumed. */
  activeReflection?: { target: ReflectTarget; answers: { q: string; a: string }[] };
  /** Personality dials, 1–5 each. */
  dials?: { curiosity: number; encouragement: number; proactivity: number };
  /** Conversational setup: answers so far, so it can be resumed. */
  onboarding?: { step: number; done?: boolean; answers: Record<string, string | string[]> };
  /** Suggestion types the user said “don't suggest this” to. */
  muted: string[];
  /** Last time each suggestion was shown, for cooldowns. */
  shown: Record<string, number>;
}

// ── Planned vs actual ───────────────────────────────────────
export interface ActualEntry {
  id: ID; title: string; start: HHMM; end?: HHMM;
  kind: 'planned' | 'unplanned' | 'break' | 'interruption';
  /** The planner item this was (task:id, routine:id, event:id…). */
  ref?: string; note?: string;
}

// ── Reflections (notes written by conversation) ─────────────
export type ReflectTarget = { kind: 'event' | 'task' | 'food' | 'movie' | 'book' | 'goal' | 'habit' | 'day' | 'purchase' | 'workout' | 'outfit'; id: string; date?: DateKey; title: string };

// ── Personal test mode ──────────────────────────────────────
export interface FeedbackItem {
  id: ID; at: number; type: 'bug' | 'feature' | 'design' | 'navigation' | 'inconvenience' | 'missing' | 'idea' | 'observation';
  /** The problem. */
  text: string; priority: 'low' | 'medium' | 'high';
  /** Is there a fix in mind, and what is it? */
  hasSolution?: 'yes' | 'no' | 'unsure'; solution?: string;
  /** Set once it has been sent to the shared tester notes. */
  remoteId?: string;
  status: 'new' | 'considering' | 'planned' | 'in-progress' | 'fixed' | 'retest' | 'resolved';
  context: { page: string; module?: string; version: string; viewport: string; theme: string }; photoId?: ID;
}

// ── Goals & trophies ────────────────────────────────────────
export type GoalTimeframe = 'lifetime' | '5y' | 'year' | 'quarter' | 'month' | 'week' | 'custom' | 'someday';
export type GoalType = 'number' | 'money' | 'milestones' | 'frequency' | 'once' | 'reduce' | 'experience' | 'open' | 'project';
export type GoalStatus = 'someday' | 'planning' | 'active' | 'paused' | 'reassessing' | 'done' | 'archived' | 'let-go';
/** Where automatic progress comes from. */
export type GoalSource = 'books' | 'media' | 'workouts' | 'water' | 'journal' | 'savings' | 'habit' | 'skincare' | 'outfits' | 'meals' | 'social' | 'tasks' | 'homework';
export interface Goal {
  id: ID; title: string; description?: string; motivation?: string; icon: string;
  categories: string[]; timeframe: GoalTimeframe; type: GoalType; status: GoalStatus;
  startDate: DateKey; targetDate?: DateKey; priority?: 'low' | 'medium' | 'high'; difficulty?: 1 | 2 | 3 | 4 | 5;
  target?: number; unit?: string; baseline?: number;
  source?: GoalSource; sourceRef?: string;
  milestones: { id: ID; title: string; done: boolean; doneOn?: DateKey }[];
  /** Manual progress, kept as a history (never overwritten). */
  log: { id: ID; at: number; amount: number; note?: string }[];
  /** Earlier targets/deadlines, so changes keep history. */
  changes?: { at: number; target?: number; targetDate?: DateKey }[];
  parentId?: ID; habitIds?: ID[]; taskIds?: ID[];
  reward?: string; futureMessage?: string; notes?: string; photoIds?: ID[]; reflections?: string[];
  completedOn?: DateKey; createdAt: number;
}
export interface Trophy {
  id: ID; title: string; description?: string; date: DateKey; category?: string;
  kind: 'trophy' | 'medal' | 'plaque' | 'badge' | 'certificate' | 'custom'; icon: string;
  goalId?: ID; /** When the goal was started. */ startedOn?: DateKey; timeTaken?: string; motivation?: string; notes?: string; reflection?: string;
  reward?: string; pastSelfMessage?: string; photoIds?: ID[]; collection?: string;
}

// ── Monthly / yearly planning ───────────────────────────────
export interface PeriodPlan {
  key: string; kind: 'month' | 'year';
  /** Free-form sections: intentions, word, affirmation, priorities… */
  sections: Record<string, string>;
  letter?: string; letterOpenedAt?: number;
  /** End-of-period reflection answers. */
  recap?: { q: string; a: string }[]; recapDoneAt?: number;
  goalIds?: ID[]; createdAt: number;
}

// ── Bingo ───────────────────────────────────────────────────
export interface BingoSquare { id: ID; text: string; free?: boolean; done?: boolean; doneOn?: DateKey; goalId?: ID; note?: string; photoId?: ID }
export interface BingoCard { id: ID; title: string; size: 3 | 4 | 5; period?: string; squares: BingoSquare[]; reward?: string; archived?: boolean; createdAt: number }

export interface CheckinConfig {
  enabled: boolean;
  /** Minutes between check-ins for each kind of activity. 0 = never. */
  every: Record<'routine' | 'chores' | 'study' | 'work' | 'free' | 'social' | 'sleep' | 'other', number>;
  /** Ask what you're doing when nothing is scheduled. */
  askWhenFree: boolean;
  weekendEvery?: number;
  wording?: string;
  last?: number; lastKey?: string;
}

// ── Habit garden & harvest fridge ───────────────────────────
export interface PlantCfg {
  produce: string;            // key into the produce catalogue
  perBranch: number;          // healthy leaves that finish a branch (default 7)
  period: 'month' | '3m' | '6m' | 'year' | 'forever';
  start: DateKey;             // when this plant was sown
  pauses: { from: DateKey; to?: DateKey }[];
}
/** One harvested item. Never removed (except an accidental tick undone the same day). */
export interface Harvest { id: ID; habitId: ID; produce: string; date: DateKey; cycle: DateKey }
export interface GardenState {
  plants: Record<ID, PlantCfg>;
  harvests: Harvest[];
  /** @deprecated v1 fields, migrated into `plants`. */
  fruit?: Record<string, string>; picked?: Record<string, number>;
}
