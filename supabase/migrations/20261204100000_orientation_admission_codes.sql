-- Event upgrade 1: official admission and short, event-scoped prize codes.
alter table private.orientation_players add column department_id uuid, add column department_name text;
update private.orientation_players p set department_id = pr.department_id,department_name = d.display_name
  from public.profiles pr join public.departments d on d.id = pr.department_id where pr.id = p.user_id;

create function private.orientation_can_play(p_user uuid,p_kind text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_kind = 'practice' or exists (
    select 1 from public.profiles p join public.academic_levels l on l.id = p.academic_level_id
    where p.id = p_user and l.key in ('100-level','200-level'));
$$;

-- Keep the phase-2 score projection unchanged; the wrapper adds the admission state.
alter function public.orientation_poll(uuid) set schema private;
alter function private.orientation_poll(uuid) rename to orientation_poll_legacy;
revoke all on function private.orientation_poll_legacy(uuid) from public, anon, authenticated, service_role;
create function public.orientation_poll(p_event uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare state jsonb := private.orientation_poll_legacy(p_event); kind text;
begin
  if state->>'status' = 'join' then
    select e.kind into kind from private.orientation_events e where e.id = (state->>'eventId')::uuid;
    if not private.orientation_can_play(auth.uid(),kind) then return jsonb_build_object('status','ineligible'); end if;
  end if;
  return state;
end $$;
revoke all on function public.orientation_poll(uuid) from public, anon, authenticated, service_role;
grant execute on function public.orientation_poll(uuid) to authenticated;

create or replace function public.orientation_join(p_pin text, p_first_name text, p_surname text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.orientation_player_account(); e private.orientation_events%rowtype;
  pin_window private.orientation_pin_attempts%rowtype; at_time timestamptz;
begin
  at_time := clock_timestamp();
  select * into e from private.orientation_events where pin = p_pin and phase <> 'draft' for update;
  if e.id is not null and exists(select 1 from private.orientation_players where event_id = e.id and user_id = u) then
    return public.orientation_poll(e.id);
  end if;
  insert into private.orientation_pin_attempts values(u,at_time,0) on conflict do nothing;
  select * into pin_window from private.orientation_pin_attempts where user_id = u for update;
  if pin_window.window_start <= at_time - interval '5 minutes' then
    update private.orientation_pin_attempts set window_start = at_time, attempts = 0 where user_id = u;
    pin_window.attempts := 0;
  end if;
  if pin_window.attempts >= 5 then return jsonb_build_object('status','limited'); end if;
  if e.id is null then
    update private.orientation_pin_attempts set attempts = attempts + 1 where user_id = u;
    return jsonb_build_object('status','wrong-pin');
  end if;
  if e.phase not in ('lobby','live') then return jsonb_build_object('status','inactive'); end if;
  if p_first_name is null or p_surname is null or char_length(btrim(p_first_name)) not between 1 and 80
    or char_length(btrim(p_surname)) not between 1 and 80
    or (p_first_name || p_surname) ~ '[[:cntrl:]]' then return jsonb_build_object('status','invalid'); end if;
  if not private.orientation_can_play(u,e.kind) then return jsonb_build_object('status','ineligible'); end if;
  insert into private.orientation_players(event_id,user_id,first_name,surname,department_id,department_name)
    select e.id,u,btrim(p_first_name),btrim(p_surname),p.department_id,d.display_name
    from public.profiles p join public.departments d on d.id = p.department_id where p.id = u on conflict(event_id,user_id) do nothing;
  return public.orientation_poll(e.id);
end $$;

create function private.orientation_claim_code() returns text
language sql volatile security definer set search_path = '' as $$
  select string_agg(substr('23456789ABCDEFGHJKMNPQRSTUVWXYZ',
    1 + get_byte(decode(replace(gen_random_uuid()::text,'-',''),'hex'),n) % 31,1),'' order by n)
    from generate_series(0,5) n;
$$;
alter table private.orientation_winners drop constraint orientation_winners_claim_code_key;
alter table private.orientation_winners add constraint orientation_winners_event_code_key unique(event_id,claim_code);
alter table private.orientation_winners alter column claim_code set default private.orientation_claim_code();

create or replace function private.orientation_finalize(p_event uuid, p_draw boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare e private.orientation_events%rowtype; plan jsonb; g jsonb; drawn jsonb := '[]'::jsonb;
  ordered uuid[]; actor uuid; winner record; code_candidate text;
begin
  select * into e from private.orientation_events where id = p_event for update;
  if e.phase <> 'ended' or e.winners_finalized then return; end if;
  plan := private.orientation_ties(p_event);
  if (plan->>'needed')::boolean then
    if not p_draw then return; end if;
    actor := private.require_live_operator();
    for g in select value from jsonb_array_elements(plan->'groups') loop
      -- One random key per candidate; freeze the complete order, including any non-winners.
      select array_agg(candidate order by lottery,candidate) into ordered from (
        select value::uuid as candidate,gen_random_uuid() as lottery
        from jsonb_array_elements_text(g->'candidates')
      ) shuffled;
      drawn := drawn || jsonb_build_array(g || jsonb_build_object('order',ordered));
    end loop;
    insert into private.orientation_draws(event_id,started_by,groups) values(p_event,actor,drawn);
  end if;
  for winner in
    select ranked.player_id,ranked.place::integer as place,e.frozen_prizes->>(ranked.place::integer - 1) as prize_name
    from (
      select s.player_id,row_number() over (order by s.position,s.player_id) as place
      from private.orientation_scores(p_event) s order by s.position,s.player_id limit e.winner_count
    ) ranked
  loop
    -- The event lock serializes finalization; only a claim-code conflict is retried.
    loop
      code_candidate := private.orientation_claim_code();
      insert into private.orientation_winners(event_id,player_id,prize,prize_name,claim_code)
        values(p_event,winner.player_id,winner.place,winner.prize_name,code_candidate)
        on conflict (event_id,claim_code) do nothing;
      if found then exit; end if;
    end loop;
  end loop;
  update private.orientation_events set winners_finalized = true where id = p_event;
end $$;

create or replace function public.orientation_staff_claim(p_event uuid, p_code text, p_collect boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare actor uuid := private.require_live_account(); e private.orientation_events%rowtype;
  w private.orientation_winners%rowtype; normalized text;
begin
  -- Same event-first order as host commands; revocation and collection serialize on this row.
  select * into e from private.orientation_events where id = p_event for share;
  if e.id is null or not (exists(select 1 from public.profiles where id = actor and role = 'operator') or
    exists(select 1 from private.orientation_staff where event_id = p_event and user_id = actor)) then
    raise exception 'Event staff authorization required' using errcode = '42501';
  end if;
  if e.phase not in ('ended','off') then return jsonb_build_object('status','missing'); end if;
  if p_code is null or char_length(p_code) > 80 then return jsonb_build_object('status','missing'); end if;
  normalized := regexp_replace(upper(btrim(p_code)),'[[:space:]-]','','g');
  if normalized !~ '^([23456789ABCDEFGHJKMNPQRSTUVWXYZ]{6}|[0-9A-F]{16})$' then return jsonb_build_object('status','missing'); end if;
  if p_collect then
    select * into w from private.orientation_winners where event_id = p_event and claim_code = normalized for update;
  else
    select * into w from private.orientation_winners where event_id = p_event and claim_code = normalized;
  end if;
  if w.player_id is null then return jsonb_build_object('status','missing'); end if;
  if p_collect and w.collected_at is null then
    update private.orientation_winners set collected_at = clock_timestamp(),collected_by = actor
      where event_id = p_event and player_id = w.player_id and collected_at is null returning * into w;
  end if;
  return jsonb_build_object('status','ok','winner',jsonb_build_object(
    'name',(select first_name || ' ' || surname from private.orientation_players where id = w.player_id),
    'position',(select s.position from private.orientation_scores(p_event) s where s.player_id = w.player_id),'prize',w.prize_name,'collectedAt',w.collected_at));
end $$;
revoke all on function private.orientation_can_play(uuid,text),private.orientation_claim_code() from public, anon, authenticated, service_role;
