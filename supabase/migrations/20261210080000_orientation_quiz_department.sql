-- One official quiz can be limited to one department (the Accounting quiz on 11 Dec 2026). EST sets it after import, in
-- the SQL editor, while the quiz is in draft or lobby:
--   select private.orientation_set_department('<event id>', 'accounting');
-- and clears it with null in place of the key. Join refuses a student from another department with the department's
-- name, and the Dashboard card and the quiz banner never show them the quiz. A student of that department who fails the
-- 100/200-level rule keeps today's refusal. A quiz with no department, practice quizzes, staff and hosts are unchanged,
-- and so are orientation_poll, scoring, timing, questions, prizes and reset.
-- orientation_join and orientation_notice are copied verbatim from their current definitions; only the eligibility
-- lines differ (lib/orientation/quiz-department.test.cjs and supabase/tests/orientation_quiz_department.test.sql).
-- Deploy the app before setting a department: today's phone can't read the refusal's department name. The migration
-- itself is safe in either order, as nothing changes until a department is set.

-- Nullable, no default: existing quizzes keep no department and no row is written.
alter table private.orientation_events add column department_id uuid references public.departments,
  add constraint orientation_events_department_official check (department_id is null or kind = 'official');

-- Source: 20261204100000_orientation_admission_codes.sql (only the department check before the level check).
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
  if e.department_id is not null and e.department_id is distinct from (select department_id from public.profiles where id = u) then
    return jsonb_build_object('status','ineligible','department',(select display_name from public.departments where id = e.department_id));
  end if;
  if not private.orientation_can_play(u,e.kind) then return jsonb_build_object('status','ineligible'); end if;
  insert into private.orientation_players(event_id,user_id,first_name,surname,department_id,department_name)
    select e.id,u,btrim(p_first_name),btrim(p_surname),p.department_id,d.display_name
    from public.profiles p join public.departments d on d.id = p.department_id where p.id = u on conflict(event_id,user_id) do nothing;
  return public.orientation_poll(e.id);
end $$;

-- Source: 20261204120000_orientation_notice.sql (only the department in the open-quiz choice and its short recheck).
create or replace function public.orientation_notice() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := private.require_live_account();
  now_at timestamptz := clock_timestamp();
  used integer;
  recheck integer := 300;
  playable boolean;
  selected record;
  collection jsonb := null;
  result jsonb;
begin
  -- Per account, never per hall/network address. Thirty checks/minute leaves room for page navigation.
  insert into private.orientation_notice_checks as n values (actor,now_at,1)
  on conflict (user_id) do update set
    window_start = case when n.window_start <= now_at - interval '1 minute' then now_at else n.window_start end,
    checks = case when n.window_start <= now_at - interval '1 minute' then 1 else n.checks + 1 end
  returning checks into used;
  if used > 30 then raise exception 'Too many quiz checks' using errcode = 'PT429'; end if;

  result := jsonb_build_object('status','none','recheckAfter',recheck,'staff',null);
  if not exists (select 1 from public.profiles where id = actor and first_name is not null
    and department_id is not null and academic_level_id is not null and academic_period_id is not null
    and selection_confirmed_at is not null) then
    return result;
  end if;

  playable := private.orientation_can_play(actor,'official');
  -- Staff keep checking through End, even when they cannot enter the game.
  if exists (select 1 from private.orientation_events e where e.kind = 'official' and (
    (playable and e.phase in ('draft','lobby','live')
      and (e.department_id is null or e.department_id = (select department_id from public.profiles where id = actor))) or
    (e.phase in ('draft','lobby','live','ended') and exists (
      select 1 from private.orientation_staff s where s.event_id = e.id and s.user_id = actor
    ))
  )) then
    recheck := 20;
  end if;

  -- Collection is scoped separately: a staff member can collect a finished quiz while another lobby is open.
  select jsonb_build_object('eventId',e.id,'title',e.title) into collection
    from private.orientation_events e join private.orientation_staff s on s.event_id = e.id and s.user_id = actor
    where e.kind = 'official' and e.phase in ('ended','off') and e.winners_finalized
      and exists (select 1 from private.orientation_winners w where w.event_id = e.id)
    order by e.created_at desc,e.id limit 1;

  if not playable then
    return jsonb_build_object('status','none','recheckAfter',recheck,'staff',collection);
  end if;

  select e.id,e.title,e.phase,(p.user_id is not null) as joined into selected
    from private.orientation_events e
    left join private.orientation_players p on p.event_id = e.id and p.user_id = actor
    where e.kind = 'official' and (e.phase in ('lobby','live') or (e.phase = 'ended' and p.user_id is not null))
      and (e.department_id is null or e.department_id = (select department_id from public.profiles where id = actor))
    order by (e.phase in ('lobby','live')) desc,(p.user_id is not null) desc,e.created_at desc,e.id limit 1;

  -- A concurrent import/open between the two reads must still give an open quiz its short hint.
  if selected.id is not null and selected.phase in ('lobby','live') then recheck := 20; end if;
  result := jsonb_build_object('status','none','recheckAfter',recheck,'staff',collection);
  if selected.id is not null then
    result := result || jsonb_build_object('status',case when selected.joined then 'joined' else 'open' end,
      'eventId',selected.id,'title',selected.title);
    if selected.joined then result := result || jsonb_build_object('phase',selected.phase); end if;
  end if;
  return result;
end $$;

-- For the database owner in the SQL editor; no API role can run it. Returns the quiz and who it is now for.
create function private.orientation_set_department(p_event uuid, p_department text) returns text
language plpgsql set search_path = '' as $$
declare e private.orientation_events%rowtype; chosen public.departments%rowtype;
begin
  select * into e from private.orientation_events where id = p_event for update;
  if e.id is null then raise exception 'No quiz has this id' using errcode = '22023'; end if;
  if e.kind <> 'official' then
    raise exception 'Only an official quiz can be limited to a department' using errcode = '22023';
  end if;
  if e.phase not in ('draft','lobby') then
    raise exception 'Set the department while the quiz is in draft or lobby' using errcode = '55000';
  end if;
  if p_department is not null then
    select * into chosen from public.departments where key = p_department;
    if chosen.id is null then
      raise exception 'Unknown department key: %', p_department using errcode = '22023',
        hint = 'Use one of: ' || (select string_agg(key, ', ' order by sort_order) from public.departments);
    end if;
  end if;
  update private.orientation_events set department_id = chosen.id where id = e.id;
  return e.title || ' (' || e.phase || '): ' || coalesce(chosen.display_name || ' students only', 'no department limit');
end $$;
revoke all on function private.orientation_set_department(uuid,text) from public, anon, authenticated, service_role;
