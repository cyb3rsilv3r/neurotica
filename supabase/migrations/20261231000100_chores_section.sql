-- Chores: a built-in "Chores" planner section. Chore details travel in tasks.extra.chore.
alter table public.planner_sections drop constraint if exists planner_sections_builtin_check;
alter table public.planner_sections add constraint planner_sections_builtin_check
  check (builtin in ('inbox', 'appointments', 'outings', 'bills', 'shopping', 'wishlist', 'chores'));
