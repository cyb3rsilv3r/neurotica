-- NEUROTICA · 0018 · More synced collections (goals, trophies, bingo, periods, actual timeline)
alter table public.life_records drop constraint if exists life_records_collection_check;
alter table public.life_records add constraint life_records_collection_check check (collection in (
  'courses','events','pets','petCare','petVisits','dayColors','transactions','savingsGoals','savingsTx',
  'bills','subscriptions','budgets','shopping','wishlist','meds','food','workouts','products','photos',
  'plants','books','movies','closet','closetSpots','outfits','ootdLog',
  'journal','morning','night','water','weeks','colorOfDay','done','single',
  'goals','trophies','bingo','periods','actual'));
