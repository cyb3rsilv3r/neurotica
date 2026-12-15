# Neurotica – technical architecture (Phase 0)

**Stack:** React + TypeScript + Vite + Tailwind (PWA, Capacitor later) · Supabase (Postgres, Auth, Storage, Realtime, Edge Functions, Cron) · Vercel hosting · GitHub.

```
 Device (PWA)                                   Supabase
 ┌───────────────────────────────┐              ┌───────────────────────────────────────┐
 │ UI (React)                    │              │ Postgres                              │
 │   │ reads                     │   upserts    │  • relational tables + RLS            │
 │ LocalStore (IndexedDB mirror) │ ───────────▶ │  • service RPCs (transactional,       │
 │   │ writes → outbox (op ids)  │   RPCs       │    idempotent): complete_occurrence,  │
 │ SyncEngine ───────────────────┼────────────▶ │    void_completion, harvest_plant,    │
 │   ▲ pull by cursor, Realtime  │ ◀─────────── │    buy_item, mark_missed              │
 └───┼───────────────────────────┘              │ Realtime (own rows only)              │
     │ shared/schedule.ts  ◀── same file ──▶    │ Edge Functions (Deno):                │
     │                                           │  • generate-occurrences  (Cron 15m)  │
     │                                           │  • send-reminders → Web Push (Cron 1m)│
     │                                           │ Storage: private-media, documents     │
     └─────────── Supabase Auth (JWT) ─────────▶ └───────────────────────────────────────┘
```

## 1. Authentication

- **Supabase Auth**, email + password or emailed magic link (`src/foundation/auth.ts`). Google/Apple sign-in can be added in the dashboard later without code changes to data access.
- The browser holds only the **publishable key**. `src/foundation/supabase.ts` refuses to start if a secret/service-role key is supplied.
- **Every table has row-level security**: users can read and write only rows where `user_id = auth.uid()`. Reference tables are read-only.
- Rewards, completions, growth, harvests, ownership and strikes **cannot be written by clients at all**. They change only inside `security definer` Postgres functions that check `auth.uid()` and ownership first.
- The service-role key exists only as an Edge Function environment variable. Cron authenticates to Edge Functions with a separate `CRON_SECRET` held in Vault.
- Offline: supabase-js keeps the session; the app keeps working and queues changes. If the token expires while offline, the queue waits for the next sign-in.
- Planned: optional app lock (PIN/biometric), and the pending decision on client-side encryption for sensitive records (`src/foundation/cipher.ts`).

## 2. Storage

| Bucket | Public | Holds | Limits |
|---|---|---|---|
| `private-media` | no | skin, outfit, clothing, food, plant, pet, product photos | 10 MB, jpeg/png/webp/heic |
| `documents` | no | prescriptions, vet records, receipts | 20 MB, pdf + images |
| `public-assets` | yes (read) | apartment art, furniture, wallpapers | written only by service role |

Paths are `{user_id}/{kind}/{file}`; policies allow access only when the first folder equals `auth.uid()`. Files are shown through short-lived signed URLs. Metadata rows live in `photos` and `attachments` (attach any photo/document to any entity).

## 3. Shared backend services

| Service | Where | What it guarantees |
|---|---|---|
| **Completion** | `complete_occurrence`, `void_completion` | One live outcome per occurrence. Statuses: full, essential (low-energy), partial, skipped, rescheduled, missed. Undo never deletes. |
| **Routine** | `routines`, `routine_steps`, `step_logs` | Unlimited routines, ordered typed steps, essential vs optional, nested routines by reference, history survives edits (steps are referenced, titles snapshotted). |
| **Task** | `tasks`, `projects`, deps, tags | Subtasks, dependencies, brain-dump inbox, recurring via schedules. |
| **Scheduling** | `supabase/functions/_shared/schedule.ts` | One TypeScript engine for app and server: N days, weekdays every N weeks, monthly, yearly, chosen dates, **N days after last done**, several times a day, skips, extras, rest days, pauses, vacation, time zones/DST. |
| **Reminder** | `reminder_policies`, `reminders`, Edge Functions | Reminders stay until resolved by the completion log. Dismiss ≠ done. Escalation, quiet hours, lock-screen privacy. |
| **Inventory** | `inventory_items`, `inventory_events` | Quantity is the sum of events. Product/medication steps deduct stock once per occurrence; undo restores it. |
| **Activity** | `activity_log` | Append-only feed for history and analytics. |
| **Rewards** | `reward_ledger`, `reward_rules` | Values in a table (tunable). Paid once per occurrence; low-energy pays the same as full; as-needed meds pay nothing; missing never removes anything. |
| **Habit growth** | `habit_plants`, `growth_events`, `habit_plant_status` view | One point per habit per day however it was triggered (habit check-in or linked routine). Missed days pause, never shrink. |
| **Fruit harvesting** | `harvest_plant`, `harvests`, `fruit_ledger` | Only when ready; plant stays mature afterwards. |
| **Apartment customisation** | `rooms`, `catalog_items`, `owned_items`, `room_configs`, `buy_item` | All functional furniture owned from day one. Purchases check balance under a lock. Only owned items can be equipped. |
| **Accountability** | `strike_events`, `mark_missed` | Level 3 records strikes. Real app blocking is native-Android-only and **not simulated** on the web. |

### Transactions and idempotency

Every mutating RPC: (1) records `p_op_id` in `client_ops` and returns the stored result on replay; (2) takes an advisory lock on user + occurrence; (3) writes the completion and all side effects in one transaction, each deduplicated by occurrence key. Tested in `tests/db.test.ts` (same op replayed, same action from two screens, linked habit + routine same day, undo).

## 4. Offline logging and sync

`src/foundation/sync/`:
- **LocalStore**: in-memory mirror of the user's tables, persisted in IndexedDB. UI reads from here, so it works offline.
- **Outbox**: every write becomes an operation with a device-made id. Edits to the same row coalesce. IDs are UUIDs made on the device, so foreign keys line up before the server has seen anything.
- **SyncEngine**: pushes the outbox in order, then pulls each table since its cursor (server-set `updated_at`, so device clocks don't matter), then listens on Realtime. Offline → exponential backoff. A change the server rejects is parked as "failed", shown to the user, and doesn't block the rest.
- Rewards/growth arrive from the server; until then the UI shows them as pending.
- Tested end to end against the real migrations in `tests/sync.test.ts` (offline create + double-tap → reconnect → one award → second device pulls → undo propagates → rejected change parked).

## 5. Scheduled jobs (Supabase Cron)

| Job | Every | Does |
|---|---|---|
| `generate-occurrences` | 15 min | Expands schedules for the next 3 days in each user's time zone; upserts occurrences and reminders |
| `send-reminders` | 1 min | Sends due reminders by Web Push, escalates unresolved ones, respects quiet hours and privacy |
| `mark_missed()` | 30 min | Records missed occurrences (skipping vacations), resolves their reminders, optional strikes |

## 6. Honest limits

- Web Push works for installed PWAs on Android and desktop; iOS only for PWAs added to the home screen (iOS 16.4+). Ringing alarms, lock-screen actions and app blocking need the Android app (Phase 4).
- The Edge Functions were written against Supabase's documented APIs but couldn't be executed in this environment; they're verified on first deploy (see SETUP.md checklist).

## Adaptive complexity & personalisation

One data model for everyone; preferences only decide what is **generated** and **shown**.

- **Definitions** (`supabase/functions/_shared/modules.ts`) are the source of truth for the 24 modules, their features (quick / everyday / advanced) and fields. `npm run gen:defs` writes the SQL seed; a test fails if they drift.
- **Resolver** (`_shared/personalize.ts`) is shared by the app and Edge Functions. Precedence: module off → essential/safety → explicit feature/field override → simplicity mode → module level → global dial → defaults.
- **Tables**: `user_preferences`, `module_preferences`, `field_preferences`, `custom_field_definitions/values`, plus read-only `module_definitions`, `feature_definitions`, `tracking_field_definitions`. All owner-only RLS; visibility never replaces RLS.
- **Server enforcement**: `module_enabled()` (SQL, kept equal to the TS resolver by a test) stops `mark_missed`; `generate-occurrences` skips switched-off modules; `send-reminders` sends, defers (simplicity) or holds in-app (module off). Essential reminders (medication, finances, pets) keep sending unless the user explicitly allows pausing them.
- **Never destructive**: lowering a level, hiding a field, switching a module off or resetting preferences never deletes records. Rewards don't depend on how much is entered.
- **Client**: `src/personal` (usePersonal, writers, onboarding, Phone → How neurotic are we? ♡, simplicity banner, `AdaptiveFields` renderer for trackers).
