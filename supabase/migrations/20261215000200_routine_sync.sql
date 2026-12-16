-- NEUROTICA · 0014 · Fields the app's routines & habits need to round-trip.
alter table public.routines add column active boolean not null default true, add column alarm jsonb;
alter table public.habits add column alarm jsonb;
alter table public.routine_steps add column extra jsonb not null default '{}';
