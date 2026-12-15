# StrucDoist (the planner)

Opening the wall calendar shows three panels in a loop: **Inbox → Agenda → Timeline → Inbox**. Swipe (touch), tap the bottom bar, or use ←/→ keys. Each panel has its own colour (pink, teal, violet).

## One set of records
All panels read the existing `tasks`, `events`, `bills`, `routines`, `shopping` and `wishlist`. Nothing is copied. A task has:
- `due` / `dueTime` = the **deadline** (never changed by dragging)
- `plan.date` = the day you'll do it (Agenda)
- `plan.start` + `plan.dur` = its **block** on the Timeline
- `sectionId`, optional `color` override (defaults to the section colour)
Completion uses the same `completions` keys as the rest of the app, so ticking anywhere ticks everywhere (and the assistant sees it).

## Panels
- **Inbox**: quick add ("call vet fri 3pm !! ~20m #errands"), colour-coded sections (custom ones can be added, renamed, recoloured, reordered, hidden). Built-ins: Inbox, Appointments, Outings (events), Bills, Shopping and Wishlist (the Wallet's own lists). Drag a task onto a section to file it.
- **Agenda**: week / 2 weeks / month calendar with colour dots and "!" for high-priority deadlines; filter to highlight categories; overdue section with Today/Tomorrow/Next week/Pick; "Not planned yet" tray; chronological list. Drop a task on a date (or a day heading) to plan it.
- **Timeline**: 24-hour day for any date, week strip with dots, 15 or 30-minute snapping, blocks sized by duration, free time shown, deadlines as red lines. Drag blocks to move, drag top/bottom edges to resize. Recurring events, routines and bills are shown but locked.
- **Inbox drawer** (Timeline): pull out on the left, resize with the divider (the timeline shrinks, it isn't covered). Drag tasks into slots; the timeline auto-scrolls near its edges. Drop a block back on the drawer to unschedule it. Open by default on tablets.

## Interactions
Touch: long-press to drag (normal scrolling and swiping still work). Mouse: just drag. Every drop, resize, move, completion and edit has Undo. Code: `src/planner/` (`model.ts` rules, `dnd.ts` drag engine, panels). Tests: `tests/planner.test.ts`.
