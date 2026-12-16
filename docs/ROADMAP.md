# Neurotica – roadmap

The master spec is the source of truth; this is the build order. Live status for every feature is in `src/foundation/features.ts` (shown in-app under Phone → Account, sync & build status).

| Phase | Scope | State |
|---|---|---|
| **0 Foundation** | Relational schema (37 tables, RLS), shared services as transactional idempotent RPCs, scheduler, offline queue + sync + Realtime, auth, storage policies, Cron + Edge Functions, docs | **Done in code**, tested on real Postgres. Goes live when the Supabase project exists. |
| **1 MVP** | 7-room side-scrolling apartment (layered, anchor-based) + minimap + list navigation + search; Today dashboard; universal tasks & brain dump; universal routines with templates & low-energy mode; reminder inbox; habits with fruit growth; XP/coins display; basic customisation | Next |
| **2 Trackers** | 2a inventory/photo UIs → skincare, medication, finances · 2b sleep, cycle, journal & mood · 2c wardrobe, outfits, laundry, household · 2d groceries, meals, water, shopping · 2e reading, TV, plants, pets, social, office | |
| **3 Game** | Harvest UI, fruit inventory/encyclopedia, crafting, shop & edit mode, achievements, quests, companions, dynamic apartment | Server services for harvest & purchases already exist |
| **4 Integrations** | Android (Capacitor): native notifications, app blocking, widgets, NFC · calendar sync · Open Library/TMDB · WLED · shared households | |

## Decisions still open

1. **Client-side encryption** for health, cycle, journal and money records (hides them from the server too; costs search and password recovery). Hook ready in `src/foundation/cipher.ts`; records are already flagged sensitive in the schema design.
2. **Strict accountability**: inside Neurotica or a separate app. Kept modular (`strike_events` + native contract).
3. **Reward numbers, harvest thresholds and level curve**: in `reward_rules`, `fruit_varieties` and `levelFor()`; tune during testing.
4. **Prototype data**: the current on-device prototype (`src/core`, `src/features`) keeps working; each tracker is ported onto the foundation in its phase. Decide whether to import prototype data or start fresh when Phase 1 ships.

## Personalisation (done, before trackers)
- [x] Module/feature/field definitions + generated seed
- [x] Preference tables, RLS, module_enabled(), reset_preferences()
- [x] Server respects module off and simplicity mode
- [x] Onboarding (skippable), Neuroticism Dial with live preview, four style settings
- [x] Settings page: per-module on/off and level, advanced feature/field overrides, pinning, simplicity mode, reset
- [ ] Each tracker ported to `AdaptiveFields` + `module.has()` as it moves onto Supabase (Phase 1+)
- [ ] Today dashboard and apartment indicators driven by `dashboardVisible` and the game profile

## Assistant (done, no AI)
- [x] Rule-based parser: multi-action messages, dates/times/money, inbox fallback
- [x] Writes through tracker actions; receipts with undo; duplicate guard; module-aware
- [x] Morning & night check-ins adapted to level and enabled trackers
- [x] Brain dump, What's left (done / tomorrow / break down), Where do I start
- [ ] Teach it more phrasings from real use (add tests first)
- [ ] Optional AI for brain-dump sorting (off by default, server-side key, consent)

## StrucDoist planner (done)
- [x] Inbox / Agenda / Timeline in a swipe loop with bottom bar and panel colours
- [x] Sections (custom + built-in), shared Shopping/Wishlist with Wallet
- [x] Agenda calendar (week/2w/month), dots, "!", filters, overdue, drop-to-date
- [x] Timeline: 24h, drag/resize, 15/30 snapping, free time, deadlines, locked recurring items
- [x] Resizable Inbox drawer with drag-to-schedule and edge auto-scroll; undo everywhere
- [x] Sync tasks/sections/plans to Supabase (Phase 1)

## Phase 1: sync (in progress)
- [x] Planner tasks, sections, plans and task completions sync (bridge: src/foundation/bridge.ts)
- [x] Completions go through complete_occurrence (server awards coins); undo voids them
- [x] Offline outbox, last-write-wins, remote deletes, demo tasks never upload
- [x] Routines (+ steps, schedules) & habits, with completions through the server
- [ ] Events, bills, shopping, wishlist
- [ ] Server reminders (deploy Edge Functions + cron)
