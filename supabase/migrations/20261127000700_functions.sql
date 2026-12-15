-- ═════════════════════════════════════════════════════════════
-- NEUROTICA · 0007 · Shared backend services (transactional RPCs)
--
-- Every mutating RPC:
--   • takes p_op_id generated on the device → replays return the
--     stored result instead of re-applying (offline queue safety)
--   • runs in one transaction
--   • serialises per user+occurrence with an advisory lock
--   • writes side effects keyed by OCCURRENCE, so completing the
--     same thing from two screens can't double rewards, growth or
--     inventory use.
-- ═════════════════════════════════════════════════════════════

-- ── plumbing ────────────────────────────────────────────────
create or replace function public.neuro_uid() returns uuid
language plpgsql stable as $$
declare u uuid := auth.uid();
begin
  if u is null then raise exception 'not signed in' using errcode = '28000'; end if;
  return u;
end $$;

-- Returns the stored result if this op already ran; null if it's new.
create or replace function public.neuro_begin_op(p_op uuid, p_name text, p_uid uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb; owner uuid;
begin
  insert into client_ops (op_id, user_id, name) values (p_op, p_uid, p_name) on conflict (op_id) do nothing;
  if found then return null; end if;
  select user_id, result into owner, r from client_ops where op_id = p_op;
  if owner <> p_uid then raise exception 'op id belongs to another user' using errcode = '42501'; end if;
  return coalesce(r, '{"replayed": true}'::jsonb) || '{"replayed": true}'::jsonb;
end $$;

create or replace function public.neuro_finish_op(p_op uuid, p_result jsonb) returns jsonb
language sql security definer set search_path = public as $$
  update client_ops set result = p_result where op_id = p_op returning p_result
$$;

-- Ownership check for polymorphic sources. Extend as trackers are added.
create or replace function public.neuro_assert_owns(p_uid uuid, p_type public.source_type, p_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare t text;
begin
  case p_type
    when 'routine' then select name into t from routines where id = p_id and user_id = p_uid and deleted_at is null;
    when 'task' then select title into t from tasks where id = p_id and user_id = p_uid and deleted_at is null;
    when 'habit' then select name into t from habits where id = p_id and user_id = p_uid and deleted_at is null;
    else raise exception 'source type % is not implemented yet', p_type using errcode = '0A000';
  end case;
  if t is null then raise exception '% % not found', p_type, p_id using errcode = 'P0002'; end if;
  return t;
end $$;

-- Award once per ref: only if the ref's net XP is not already positive.
create or replace function public.neuro_award_net(p_uid uuid, p_ref text, p_rule text, p_reason text) returns boolean
language plpgsql security definer set search_path = public as $$
declare net int; n int; r record;
begin
  select xp, coins into r from reward_rules where key = p_rule;
  if r is null or (r.xp = 0 and r.coins = 0) then return false; end if;
  select coalesce(sum(xp), 0), count(*) into net, n from reward_ledger where user_id = p_uid and ref = p_ref;
  if net > 0 then return false; end if;
  insert into reward_ledger (user_id, idem_key, ref, xp, coins, reason)
  values (p_uid, p_ref || '#' || n, p_ref, r.xp, r.coins, p_reason) on conflict do nothing;
  return found;
end $$;

-- Bring a ref's net back to zero (undo). Never used for missed things.
create or replace function public.neuro_reverse_net(p_uid uuid, p_ref text) returns void
language plpgsql security definer set search_path = public as $$
declare x int; c int; n int;
begin
  select coalesce(sum(xp), 0), coalesce(sum(coins), 0), count(*) into x, c, n from reward_ledger where user_id = p_uid and ref = p_ref;
  if x > 0 or c > 0 then
    insert into reward_ledger (user_id, idem_key, ref, xp, coins, reason)
    values (p_uid, p_ref || '#' || n, p_ref, -x, -c, 'undo') on conflict do nothing;
  end if;
end $$;

-- Plants that grow from a completion: the habit's own plant, plus plants
-- of habits linked to a completed routine.
create or replace function public.neuro_growth_targets(p_uid uuid, p_type public.source_type, p_id uuid)
returns table (plant_id uuid, habit_id uuid)
language sql stable security definer set search_path = public as $$
  select p.id, p.habit_id from habit_plants p
  join habits h on h.id = p.habit_id and h.deleted_at is null and h.archived_at is null
  where p.user_id = p_uid and p.deleted_at is null
    and ((p_type = 'habit' and h.id = p_id) or (p_type = 'routine' and h.linked_routine_id = p_id))
$$;

-- Undo every side effect that hangs off an occurrence.
create or replace function public.neuro_unwind(p_uid uuid, p_key text, p_include_steps boolean, p_include_inventory boolean) returns void
language plpgsql security definer set search_path = public as $$
declare ref text; ev record;
begin
  perform neuro_reverse_net(p_uid, 'completion:' || p_key);
  if p_include_steps then
    for ref in select distinct l.ref from reward_ledger l where l.user_id = p_uid and l.ref like 'step:' || p_key || ':%' loop
      perform neuro_reverse_net(p_uid, ref);
    end loop;
  end if;
  update growth_events set voided_at = now() where user_id = p_uid and occurrence_key = p_key and voided_at is null;
  if p_include_inventory then
    for ev in select * from inventory_events where user_id = p_uid and occurrence_key = p_key and reason = 'use' and undone_at is null loop
      update inventory_events set undone_at = now() where id = ev.id;
      insert into inventory_events (user_id, item_id, delta, reason, completion_id, note)
      values (p_uid, ev.item_id, -ev.delta, 'undo', ev.completion_id, 'completion undone');
    end loop;
  end if;
end $$;

-- ── complete_occurrence: THE completion service ─────────────
-- p_steps: [{ "step_id": uuid, "value": n, "value_text": s, "duration_seconds": n, "done_at": ts }]
create or replace function public.complete_occurrence(
  p_op_id uuid,
  p_completion_id uuid,
  p_occurrence_key text,
  p_source_type public.source_type,
  p_source_id uuid,
  p_occurs_on date,
  p_status public.completion_status,
  p_steps jsonb default '[]',
  p_low_energy boolean default false,
  p_meta jsonb default '{}',
  p_completed_at timestamptz default now()
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := neuro_uid();
  prior jsonb; title text; cur completions; success boolean := p_status in ('full', 'essential');
  step record; t record; rule text; awarded int := 0; grew int := 0; used int := 0; result jsonb;
begin
  prior := neuro_begin_op(p_op_id, 'complete_occurrence', uid);
  if prior is not null then return prior; end if;

  -- Integrity: the key must belong to this source and date.
  if p_occurrence_key not like p_source_type || ':' || p_source_id || '@' || to_char(p_occurs_on, 'YYYY-MM-DD') || '%' then
    raise exception 'occurrence key does not match source/date' using errcode = '22023';
  end if;
  title := neuro_assert_owns(uid, p_source_type, p_source_id);
  perform pg_advisory_xact_lock(hashtextextended(uid::text || p_occurrence_key, 0));

  -- Low-energy success needs every essential step.
  if p_status = 'essential' and p_source_type = 'routine' then
    if exists (select 1 from routine_steps s where s.routine_id = p_source_id and s.essential and s.deleted_at is null
               and not exists (select 1 from jsonb_array_elements(p_steps) j where (j->>'step_id')::uuid = s.id)) then
      raise exception 'essential steps are not all done' using errcode = '22023';
    end if;
  end if;

  select * into cur from completions where user_id = uid and occurrence_key = p_occurrence_key and voided_at is null;
  if cur.id = p_completion_id then
    return neuro_finish_op(p_op_id, jsonb_build_object('completion_id', cur.id, 'status', cur.status, 'unchanged', true));
  end if;
  if cur.id is not null then
    -- A different outcome replaces the old one; side effects are keyed by occurrence so nothing doubles.
    update completions set voided_at = now(), void_reason = 'replaced' where id = cur.id;
  end if;

  insert into completions (id, user_id, occurrence_key, source_type, source_id, occurs_on, status, low_energy, meta, title_snapshot, completed_at)
  values (p_completion_id, uid, p_occurrence_key, p_source_type, p_source_id, p_occurs_on, p_status, p_low_energy, coalesce(p_meta, '{}'), title, p_completed_at)
  on conflict (id) do nothing;

  -- Steps (routines only), each validated against the routine.
  if p_source_type = 'routine' then
    for step in
      select s.*, j.value as j from jsonb_array_elements(p_steps) j
      join routine_steps s on s.id = (j.value->>'step_id')::uuid and s.routine_id = p_source_id and s.user_id = uid
    loop
      insert into step_logs (user_id, completion_id, step_id, done_at, value, value_text, duration_seconds)
      values (uid, p_completion_id, step.id, coalesce((step.j->>'done_at')::timestamptz, p_completed_at),
              (step.j->>'value')::numeric, step.j->>'value_text', (step.j->>'duration_seconds')::int)
      on conflict (completion_id, step_id) do nothing;
      if neuro_award_net(uid, 'step:' || p_occurrence_key || ':' || step.id, 'step', 'routine step') then awarded := awarded + 1; end if;
      -- Product / medication steps use stock once per occurrence.
      if step.type in ('product', 'medication') and step.linked_item_id is not null and p_status <> 'skipped' then
        insert into inventory_events (user_id, item_id, delta, reason, completion_id, occurrence_key)
        select uid, step.linked_item_id, -step.usage_amount, 'use', p_completion_id, p_occurrence_key
        where not exists (select 1 from inventory_events e where e.user_id = uid and e.occurrence_key = p_occurrence_key
                          and e.item_id = step.linked_item_id and e.reason = 'use' and e.undone_at is null);
        if found then used := used + 1; end if;
      end if;
    end loop;
  end if;

  if success then
    rule := case p_source_type
      when 'routine' then 'routine' when 'task' then 'task' when 'habit' then 'habit' when 'chore' then 'chore'
      when 'medication' then case when coalesce((p_meta->>'as_needed')::boolean, false) then null else 'medication' end
      else null end;
    if rule is not null and neuro_award_net(uid, 'completion:' || p_occurrence_key, rule, rule || ' ' || p_status) then awarded := awarded + 1; end if;
    for t in select * from neuro_growth_targets(uid, p_source_type, p_source_id) loop
      insert into growth_events (user_id, plant_id, completion_id, occurrence_key, growth_key)
      select uid, t.plant_id, p_completion_id, p_occurrence_key, 'habit:' || t.habit_id || '@' || to_char(p_occurs_on, 'YYYY-MM-DD')
      where not exists (select 1 from growth_events g where g.plant_id = t.plant_id and g.voided_at is null
                        and g.growth_key = 'habit:' || t.habit_id || '@' || to_char(p_occurs_on, 'YYYY-MM-DD'));
      if found then grew := grew + 1; end if;
    end loop;
    update strike_events set cleared_at = now() where user_id = uid and occurrence_key = p_occurrence_key and cleared_at is null;
  else
    -- Moving away from success (e.g. done → skipped) undoes the success-only effects.
    perform neuro_unwind(uid, p_occurrence_key, false, p_status in ('skipped', 'rescheduled', 'missed'));
  end if;

  if p_status <> 'partial' then
    update reminders set status = 'resolved', resolved_at = now(), resolution = p_status::text
    where user_id = uid and occurrence_key = p_occurrence_key and status <> 'resolved';
  end if;

  insert into activity_log (user_id, kind, source_type, source_id, ref, detail)
  values (uid, 'completion', p_source_type::text, p_source_id, p_occurrence_key,
          jsonb_build_object('status', p_status, 'low_energy', p_low_energy, 'replaced', cur.id));

  result := jsonb_build_object('completion_id', p_completion_id, 'status', p_status, 'rewards_added', awarded, 'growth_added', grew, 'items_used', used);
  return neuro_finish_op(p_op_id, result);
end $$;

-- ── void_completion: explicit undo ──────────────────────────
create or replace function public.void_completion(p_op_id uuid, p_completion_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := neuro_uid(); prior jsonb; c completions;
begin
  prior := neuro_begin_op(p_op_id, 'void_completion', uid);
  if prior is not null then return prior; end if;
  select * into c from completions where id = p_completion_id and user_id = uid;
  if c.id is null then raise exception 'completion not found' using errcode = 'P0002'; end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text || c.occurrence_key, 0));
  if c.voided_at is not null then return neuro_finish_op(p_op_id, jsonb_build_object('completion_id', c.id, 'already_voided', true)); end if;
  update completions set voided_at = now(), void_reason = 'undo' where id = c.id;
  perform neuro_unwind(uid, c.occurrence_key, true, true);
  update reminders set status = 'scheduled', resolved_at = null, resolution = null
  where user_id = uid and occurrence_key = c.occurrence_key and status = 'resolved';
  insert into activity_log (user_id, kind, source_type, source_id, ref, detail)
  values (uid, 'undo', c.source_type::text, c.source_id, c.occurrence_key, jsonb_build_object('completion_id', c.id));
  return neuro_finish_op(p_op_id, jsonb_build_object('completion_id', c.id, 'voided', true));
end $$;

-- ── harvest_plant ───────────────────────────────────────────
create or replace function public.harvest_plant(p_op_id uuid, p_plant_id uuid, p_harvest_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := neuro_uid(); prior jsonb; p habit_plants; st record; v fruit_varieties; n int;
begin
  prior := neuro_begin_op(p_op_id, 'harvest_plant', uid);
  if prior is not null then return prior; end if;
  select * into p from habit_plants where id = p_plant_id and user_id = uid and deleted_at is null for update;
  if p.id is null then raise exception 'plant not found' using errcode = 'P0002'; end if;
  select * into st from habit_plant_status where id = p.id;
  if st.stage <> 'ready' then raise exception 'not ready: % more to go', st.remaining using errcode = 'P0001'; end if;
  select * into v from fruit_varieties where id = p.variety_id;
  n := p.harvest_count + 1;
  insert into harvests (id, user_id, plant_id, variety_id, quantity, harvest_number) values (p_harvest_id, uid, p.id, p.variety_id, v.yield, n);
  update habit_plants set harvest_count = n, points_at_last_harvest = st.total_points where id = p.id;
  insert into fruit_ledger (user_id, variety_id, delta, reason, idem_key) values (uid, p.variety_id, v.yield, 'harvest', 'harvest:' || p_harvest_id);
  insert into activity_log (user_id, kind, source_type, source_id, detail) values (uid, 'harvest', 'habit', p.habit_id, jsonb_build_object('variety', p.variety_id, 'quantity', v.yield, 'number', n));
  return neuro_finish_op(p_op_id, jsonb_build_object('harvest_id', p_harvest_id, 'variety', p.variety_id, 'quantity', v.yield, 'harvest_number', n));
end $$;

-- ── buy_item: furniture shop purchase ───────────────────────
create or replace function public.buy_item(p_op_id uuid, p_item_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := neuro_uid(); prior jsonb; it catalog_items; bal int;
begin
  prior := neuro_begin_op(p_op_id, 'buy_item', uid);
  if prior is not null then return prior; end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text || ':coins', 0));
  select * into it from catalog_items where id = p_item_id;
  if it.id is null then raise exception 'no such item' using errcode = 'P0002'; end if;
  if exists (select 1 from owned_items where user_id = uid and item_id = p_item_id) then
    return neuro_finish_op(p_op_id, jsonb_build_object('item_id', p_item_id, 'already_owned', true));
  end if;
  if it.unlock_rule is not null then raise exception 'item is locked (unlock rules arrive in Phase 3)' using errcode = 'P0001'; end if;
  select coalesce(sum(coins), 0) into bal from reward_ledger where user_id = uid;
  if bal < it.price_coins then raise exception 'not enough coins (% of %)', bal, it.price_coins using errcode = 'P0001'; end if;
  if it.price_coins > 0 then
    insert into reward_ledger (user_id, idem_key, ref, xp, coins, reason) values (uid, 'buy:' || p_item_id, 'buy:' || p_item_id, 0, -it.price_coins, 'shop: ' || it.name);
  end if;
  insert into owned_items (user_id, item_id, source) values (uid, p_item_id, 'purchase');
  insert into activity_log (user_id, kind, ref, detail) values (uid, 'purchase', p_item_id, jsonb_build_object('coins', it.price_coins));
  return neuro_finish_op(p_op_id, jsonb_build_object('item_id', p_item_id, 'coins_spent', it.price_coins, 'balance', bal - it.price_coins));
end $$;

-- ── server-only: mark overdue occurrences as missed (Cron) ──
-- Missing never removes XP, plants or decorations. At accountability
-- level 3 it records a strike (blocking itself is native-Android-only).
create or replace function public.mark_missed(p_before timestamptz default now()) returns integer
language plpgsql security definer set search_path = public as $$
declare o record; n int := 0; lvl int;
begin
  for o in
    select oc.* from occurrences oc
    where oc.deadline_at is not null and oc.deadline_at < p_before
      and not exists (select 1 from completions c where c.user_id = oc.user_id and c.occurrence_key = oc.occurrence_key and c.voided_at is null)
      and not exists (select 1 from vacations v where v.user_id = oc.user_id and v.deleted_at is null and oc.occurs_on between v.starts_on and coalesce(v.ends_on, oc.occurs_on))
      and (oc.module_id is null or public.module_enabled(oc.user_id, oc.module_id))  -- switched-off modules are never marked missed
  loop
    insert into completions (id, user_id, occurrence_key, source_type, source_id, occurs_on, status, title_snapshot)
    values (gen_random_uuid(), o.user_id, o.occurrence_key, o.source_type, o.source_id, o.occurs_on, 'missed', null)
    on conflict do nothing;
    if found then
      n := n + 1;
      select coalesce(r.accountability, mp.accountability_override, up.accountability_level, 1) into lvl
      from (select o.user_id as user_id) u
      left join user_preferences up on up.user_id = u.user_id
      left join module_preferences mp on mp.user_id = u.user_id and mp.module_id = o.module_id
      left join routines r on r.id = o.source_id and o.source_type = 'routine';
      if lvl = 3 then
        insert into strike_events (user_id, occurrence_key, reason, idem_key) values (o.user_id, o.occurrence_key, 'missed', 'missed:' || o.occurrence_key) on conflict do nothing;
      end if;
      update reminders set status = 'resolved', resolved_at = now(), resolution = 'missed' where user_id = o.user_id and occurrence_key = o.occurrence_key and status <> 'resolved';
      insert into activity_log (user_id, kind, source_type, source_id, ref) values (o.user_id, 'missed', o.source_type::text, o.source_id, o.occurrence_key);
    end if;
  end loop;
  return n;
end $$;

-- ── new user bootstrap: profile + all functional furniture ──
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  insert into profiles (user_id) values (new.id) on conflict do nothing;
  insert into user_preferences (user_id) values (new.id) on conflict do nothing;
  insert into owned_items (user_id, item_id, source) select new.id, id, 'default' from catalog_items where is_default on conflict do nothing;
  for r in select * from rooms loop
    insert into room_configs (id, user_id, room_id, anchors, wallpaper_id, floor_id)
    values (gen_random_uuid(), new.id, r.id,
            coalesce((select jsonb_object_agg(anchor, id) from catalog_items where room_id = r.id and is_default and anchor is not null), '{}'),
            'wall_cream', 'floor_oak');
  end loop;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- ── permissions ─────────────────────────────────────────────
revoke all on function public.complete_occurrence, public.void_completion, public.harvest_plant, public.buy_item, public.mark_missed from public;
revoke all on function public.neuro_begin_op, public.neuro_finish_op, public.neuro_assert_owns, public.neuro_award_net, public.neuro_reverse_net, public.neuro_growth_targets, public.neuro_unwind from public;
grant execute on function public.complete_occurrence, public.void_completion, public.harvest_plant, public.buy_item to authenticated;
grant execute on function public.mark_missed to service_role;

-- Supabase grants anon/authenticated EXECUTE on new functions directly
-- (not via PUBLIC), so close everything that isn't a client RPC.
revoke execute on function public.complete_occurrence, public.void_completion, public.harvest_plant, public.buy_item, public.reset_preferences from anon;
revoke execute on function public.mark_missed, public.module_enabled from anon, authenticated;
grant execute on function public.module_enabled to service_role;
revoke execute on function public.neuro_uid, public.neuro_begin_op, public.neuro_finish_op, public.neuro_assert_owns, public.neuro_award_net, public.neuro_reverse_net, public.neuro_growth_targets, public.neuro_unwind, public.handle_new_user, public.neuro_standard_table, public.check_field_preference, public.check_room_config_owned, public.apply_inventory_event from anon, authenticated;
