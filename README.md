# Neurotica — For the Love of Planning

> **Phase 0 (foundation) is in place.** The cloud backend (Supabase schema, services, sync, auth, storage, jobs) lives in `supabase/` and `src/foundation/`. See `docs/ROADMAP.md`, `docs/ARCHITECTURE.md`, `docs/ERD.md` and `docs/SETUP.md`. The trackers described below are the earlier on-device **prototype**; they move onto the foundation phase by phase.

A cozy, mobile-first life planner. The homepage is an illustrated bedroom; six objects open six categories, each holding a set of trackers. Everything shares one data model, so a thing done anywhere is done everywhere.

Built with React + TypeScript + Vite + Tailwind. Runs offline in the browser, installs as a PWA, and is structured to be wrapped with Capacitor for Android.

## Run it

Node 18+.

```bash
npm install
npm run dev            # http://localhost:5173  (add -- --host to open it on your phone over Wi-Fi)
npm test               # core logic tests
npm run build          # typecheck + static build in dist/
npm run preview        # serve dist/
```

## Navigation

**Bedroom → Category → Tracker.** Back arrows go up one level; the house icon always returns to the bedroom. Android/browser back does the same.

| Object | Category | Trackers |
|---|---|---|
| Wall calendar | Planning | Calendar (day/week/month), To-dos, Homework, Study planner, Social availability, Appointments & events |
| Alarm clock | Routines & Accountability | Morning check-in, Nightly check-in, Routines, Habits, Accountability alarms, Journal, Colour of the day, Year in pixels, Focus timer |
| Wallet | Finances & Shopping | Safe to spend, Budget, Income & expenses, Bills (recurring + partial payments), Subscriptions & trials, Upcoming payments, Shopping lists, Wishlist, Spending overview |
| Mirror | Health & Self-Care | Medication, Water, Food diary (photos, optional calories), Workouts, Skincare routines, Skincare products, Skin progress photos, Outfit of the day |
| Plant | Lifestyle | Plants (profiles, watering, care log), Books, Movies & shows |
| Phone | Settings & Notifications | Inbox, Reminder preferences, Alarm settings, Appearance, Tracker customisation, General |

## How the pieces connect

```
src/core/
  types.ts      One AppState holding every tracker's records
  schedule.ts   Shared recurrence rules (once, days of week, every N days, monthly, yearly)
  agenda.ts     agendaFor(date): turns tasks, homework, events, routines, habits, meds,
                workouts, bills, renewals and plant watering into Entries with stable keys
  engine.ts     setEntryDone(): the single path for "done"; alarms; reminders → inbox
  derive.ts     Money maths (available, commitments, safe-to-spend), streaks, plant due dates
  actions.ts    Every user action
```

- Calendar, morning plan, nightly checklist and alarms all read `agendaFor()`.
- Every checkbox calls `setEntryDone()`, which writes to one `completions` map (or, for bills and plants, records a payment or a watering). That's why ticking a dose in the nightly check-in also shows it done in Medication, and why a med step inside a routine logs the dose.
- Bill payments, shopping check-outs and subscription renewals create transactions, so budgets, spending overview and safe-to-spend update automatically.
- Hiding a tracker in Phone → Tracker customisation also removes its items from the calendar and check-ins.

### Alarms

Any task, event, routine, habit, medication, workout, bill or plant can have an **accountability alarm**: at its time it rings and stays on screen until you answer **Yes, I did it** (marks it done everywhere) or **No, I didn't** (rings again after that item's retry interval). Check-ins can ring too. Optional **Strict mode** (Phone → Alarm settings, off by default) turns each "No" into a strike and locks distracting apps (simulated) at the limit.

## Replacing the artwork

`public/art/bedroom.svg` is a placeholder. To swap it, put your image in `public/art/`, then edit `src/scene/bedroom.ts`: set `image`, `width`, `height`, and move each hotspot box (same units as the image). Hotspots are stored as image coordinates and converted to percentages, so they stay on their objects at every screen size. Turn on **Phone → Appearance → Show hotspot outlines** to line them up.

## Design system

`src/ui/kit.tsx` (buttons, cards, sheets, toggles, chips, checkboxes, stars, photo picker, toasts, confirm dialog) and `src/ui/forms.tsx` (schema-driven `FormSheet`, schedule/recurrence/alarm editors). Colours are CSS variables in `src/index.css` with a cozy day and a cozy night theme. Fonts: Nunito + Fredoka, bundled for offline use.

## Adding a tracker

1. Write the component in `src/features/<category>.tsx`.
2. Add metadata to `src/features/catalog.ts`.
3. Register it in `src/features/registry.tsx`.
4. If it creates dated items, add a source to `agendaFor()` so the calendar, check-ins and alarms pick it up.

## Data

Stored on the device in IndexedDB (photos stored separately, downscaled), with a synchronous localStorage safety copy if the page closes mid-save. Export/import a JSON backup (including photos) in Phone → General.

## Status

| | Status |
|---|---|
| Bedroom homepage, 6 hotspots, category pages, all 41 trackers | Working |
| Shared agenda, completions, reminders, inbox, persistence | Working |
| Alarms with Yes/No and retry | Working **while the app is open** |
| Browser notifications, vibration, voice | Partial (open app only; vibration Android only) |
| App blocking in Strict mode | Simulated |
| Ringing when closed, lock-screen answers, background scheduling, reboot recovery, installed-app list | Needs the Android app |

## Browser limits, honestly

A browser can't run alarms while closed, wake the phone, show on the lock screen, or see other apps. Neurotica stores everything as timestamps and reconciles on open: an alarm whose time passed while closed rings once when you return, and bill/renewal/plant reminders are de-duplicated so you never get a pile.

## Android later (Capacitor)

```bash
npm i @capacitor/core @capacitor/cli @capacitor/android
cp capacitor.config.example.json capacitor.config.json
npm run build && npx cap add android && npx cap sync android
```

`vite.config.ts` uses `base: './'` so the build loads from the WebView. Platform access goes through `src/services/types.ts` (notifications, scheduler, storage, app blocking, installed apps, vibration, speech, permissions); swap the browser implementations in `src/services/index.ts` for native ones:

- **Alarms:** after each action, compute the next ring time from `state.alarms` and the agenda and schedule exact alarms (`AlarmManager.setExactAndAllowWhileIdle`) with a full-screen intent and Yes/No notification actions that call `answerAlarm`. Re-schedule on `BOOT_COMPLETED`.
- **Notifications:** `@capacitor/local-notifications`. Galaxy Watch mirrors them automatically.
- **Strict mode blocking:** `src/services/nativeContract.ts` defines the `BlockingSnapshot` a native accessibility/usage-stats service consumes (package IDs, locks, override expiry, protected apps).
- **Storage:** keep IndexedDB in the WebView, or move to SQLite/Preferences.
