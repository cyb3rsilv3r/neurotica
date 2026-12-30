// ─────────────────────────────────────────────────────────────
// Feature registry: every feature in the master spec, its phase and
// honest status. UI uses it to show "Coming in Phase N" instead of
// buttons that silently do nothing.
//   built      – on the new foundation (server-backed)
//   prototype  – exists in the earlier local-only prototype; will be
//                ported onto the foundation in its phase
//   planned    – not built yet
//   native     – needs the Android app; never simulated on the web
// ─────────────────────────────────────────────────────────────
export type FeatureStatus = 'built' | 'prototype' | 'planned' | 'native';
export interface Feature { id: string; title: string; area: string; phase: 0 | 1 | 2 | 3 | 4; status: FeatureStatus; note?: string }

export const FEATURES: Feature[] = [
  // Phase 0 – foundation
  { id: 'schema', title: 'Relational database, RLS, migrations', area: 'Foundation', phase: 0, status: 'built' },
  { id: 'auth', title: 'Accounts (Supabase Auth)', area: 'Foundation', phase: 0, status: 'built', note: 'Active once the project is connected' },
  { id: 'sync', title: 'Offline queue + sync + Realtime', area: 'Foundation', phase: 0, status: 'built' },
  { id: 'completion-engine', title: 'Completion log (full / essential / partial / skipped / rescheduled / missed)', area: 'Foundation', phase: 0, status: 'built' },
  { id: 'rewards-engine', title: 'Idempotent XP & coin ledger', area: 'Foundation', phase: 0, status: 'built' },
  { id: 'growth-engine', title: 'Habit growth & harvest services', area: 'Foundation', phase: 0, status: 'built' },
  { id: 'inventory-engine', title: 'Shared inventory engine', area: 'Foundation', phase: 0, status: 'built' },
  { id: 'scheduler', title: 'Scheduling engine (incl. "N days after last done")', area: 'Foundation', phase: 0, status: 'built' },
  { id: 'reminder-jobs', title: 'Server reminders & web push (Cron + Edge Functions)', area: 'Foundation', phase: 0, status: 'built', note: 'Written; first run happens after deploy' },
  { id: 'storage', title: 'Private photo & document storage', area: 'Foundation', phase: 0, status: 'built' },
  { id: 'encryption', title: 'Extra client-side encryption for sensitive data', area: 'Foundation', phase: 0, status: 'planned', note: 'Decision pending' },
  // Phase 1 – MVP
  { id: 'apartment', title: 'Side-scrolling 7-room apartment + minimap', area: 'Apartment', phase: 1, status: 'planned' },
  { id: 'list-nav', title: 'List-based navigation & global search', area: 'Navigation', phase: 1, status: 'planned' },
  { id: 'today', title: 'Today dashboard', area: 'Navigation', phase: 1, status: 'prototype' },
  { id: 'tasks', title: 'Universal tasks + brain-dump inbox', area: 'Office', phase: 1, status: 'prototype' },
  { id: 'routines', title: 'Universal routines, templates, low-energy mode', area: 'Routines', phase: 1, status: 'prototype' },
  { id: 'reminder-inbox', title: 'Reminder inbox (overdue / today / upcoming / snoozed / resolved)', area: 'Reminders', phase: 1, status: 'prototype' },
  { id: 'habits', title: 'Habits with fruit-plant growth', area: 'Balcony', phase: 1, status: 'prototype' },
  { id: 'xp', title: 'XP, levels, NeuroCoins', area: 'Game', phase: 1, status: 'planned' },
  { id: 'customize-basic', title: 'Basic apartment customisation', area: 'Apartment', phase: 1, status: 'planned' },
  { id: 'accountability', title: 'Accountability levels 0–3 + strikes', area: 'Routines', phase: 1, status: 'prototype' },
  // Phase 2 – trackers
  { id: 'skincare', title: 'Skincare products, routines, progress photos', area: 'Bathroom', phase: 2, status: 'prototype' },
  { id: 'medication', title: 'Medication tracker', area: 'Bathroom', phase: 2, status: 'prototype' },
  { id: 'finances', title: 'Finances (budgets, bills, debts, goals)', area: 'Office', phase: 2, status: 'prototype' },
  { id: 'sleep', title: 'Sleep', area: 'Bedroom', phase: 2, status: 'planned' },
  { id: 'cycle', title: 'Menstrual cycle', area: 'Bathroom', phase: 2, status: 'planned' },
  { id: 'journal', title: 'Journal & mood', area: 'Living room', phase: 2, status: 'prototype' },
  { id: 'wardrobe', title: 'Wardrobe & outfits', area: 'Bedroom', phase: 2, status: 'planned' },
  { id: 'household', title: 'Laundry & cleaning', area: 'Utility', phase: 2, status: 'planned' },
  { id: 'kitchen', title: 'Groceries, meals, water, shopping', area: 'Kitchen', phase: 2, status: 'prototype' },
  { id: 'media', title: 'Books, movies & TV', area: 'Living room', phase: 2, status: 'prototype' },
  { id: 'plants', title: 'Real plant care', area: 'Balcony', phase: 2, status: 'prototype' },
  { id: 'pets', title: 'Real pet care', area: 'Living room', phase: 2, status: 'planned' },
  { id: 'social', title: 'Social life', area: 'Living room', phase: 2, status: 'planned' },
  { id: 'office', title: 'School, work, projects, goals', area: 'Office', phase: 2, status: 'planned' },
  // Phase 3 – game
  { id: 'harvest-ui', title: 'Harvesting, fruit inventory & encyclopedia', area: 'Game', phase: 3, status: 'planned', note: 'Server side already built' },
  { id: 'shop', title: 'Furniture shop & edit mode', area: 'Game', phase: 3, status: 'planned', note: 'Purchase service already built' },
  { id: 'achievements', title: 'Achievements & quests', area: 'Game', phase: 3, status: 'planned' },
  { id: 'companions', title: 'Virtual pets & companions', area: 'Game', phase: 3, status: 'planned' },
  // Phase 4 – integrations
  { id: 'android', title: 'Android app (Capacitor): real alarms when closed', area: 'Integrations', phase: 4, status: 'built' },
  { id: 'app-blocking', title: 'System-wide app blocking', area: 'Integrations', phase: 4, status: 'native' },
  { id: 'nfc', title: 'NFC clothing storage', area: 'Integrations', phase: 4, status: 'native' },
  { id: 'wled', title: 'WLED storage lights', area: 'Integrations', phase: 4, status: 'planned' },
  { id: 'cal-sync', title: 'External calendar sync', area: 'Integrations', phase: 4, status: 'planned' },
  { id: 'metadata', title: 'Book & TV metadata (Open Library / TMDB)', area: 'Integrations', phase: 4, status: 'planned' },
  { id: 'households', title: 'Shared households & pet care', area: 'Integrations', phase: 4, status: 'planned' },
];

export const featureStatus = (id: string) => FEATURES.find((f) => f.id === id);
