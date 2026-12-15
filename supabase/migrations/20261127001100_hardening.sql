-- NEUROTICA · 0011 · Hardening from the Supabase security advisor.
-- Fixed search_path on helpers; trigger functions are never callable over the API.
alter function public.touch_updated_at() set search_path = public;
alter function public.neuro_standard_table(regclass) set search_path = public;
alter function public.plant_stage(integer, integer, integer, integer) set search_path = public;
alter function public.neuro_uid() set search_path = public;
revoke execute on function public.apply_inventory_event(), public.check_field_preference(), public.check_room_config_owned(), public.handle_new_user(), public.touch_updated_at(), public.neuro_standard_table(regclass) from public, anon, authenticated;
