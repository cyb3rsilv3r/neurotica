# The assistant (no AI)

A small conversational layer over the trackers. It never calls an AI model and nothing leaves the device.

## How it works
- `src/assistant/parse.ts`: rule-based understanding. Splits a message into clauses, then matches patterns for water, spending/income, tasks and reminders, appointments, "done" statements, meds, plants, shopping, food, journal, books/films and reschedules. Pulls out dates ("friday", "dec 20", "in 3 days"), times ("at 3", "10:30am", "tonight") and money. Anything it can't place becomes a low-priority to-do in the inbox, so nothing is lost.
- `src/assistant/engine.ts`: the conversation. Writes through the **same store actions the trackers use** (`act(A.upsert…)`, `toggleKey`, `addWater`, `saveMorning`, `saveNight`…), so chat entries and manual entries are the same data.
  - Asks when something is missing (amount, which task, reminder time, event time) with tappable answers.
  - Duplicate guard: open tasks and shopping items aren't added twice; water/money/food repeated within 10 minutes asks first.
  - Every change goes on a receipt with Undo; "undo" undoes the last receipt.
  - Respects modules: if a tracker is switched off it asks to turn it on, put the item in the inbox, or skip.
  - Check-ins read today's agenda and only ask about enabled trackers that aren't logged yet; the Neuroticism level decides how many questions (level 1: done list, colour; 2: + priorities, mood; 3+: + energy, food, longer reflection).
  - Accountability: "What's left?" lists open items with Done / Tomorrow / Break into steps (breakdowns are keyword templates). Alarms, escalation and quiet hours stay in the existing reminder engine; accountability level 0 never nags on open.
  - "Where do I start?" ranks open items deterministically (overdue, due today, starting soon, priority) and can pin the top 3 as today's priorities.
- `src/assistant/Assistant.tsx`: the floating button (dot when a check-in is due) and chat panel. Voice = the keyboard's own dictation; no web speech service, so no audio leaves the device.

## Where AI would help (not built, optional later)
Only free-form brain dumps with unusual phrasing. If added: a server-side Edge Function holding the key, opt-in per message, never for sensitive modules without consent, and it may only *propose* intents that the same engine validates and saves. The assistant must keep working with it switched off.

## Storage
Conversation text lives in memory only. Preferences (check-in times, levels, modules) are the existing structured settings. When trackers move to Supabase (Phase 1) the engine's writes move with the store actions; the assistant itself doesn't change.
