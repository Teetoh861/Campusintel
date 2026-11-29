-- Orientation quiz, phase 2: polls take no row locks and read standings stored once per closed round.
--
-- Scores change only when a round closes, so the first request that needs a closed round's standings stores them
-- (orientation_tally) and every later poll, the host and End read the stored rows. A late joiner changes the roster,
-- so the standings are stored again for the new roster; nothing else recomputes them. After End the frozen results
-- (orientation_final_scores and any draw) are read as before.
--
-- Answers hold their round's advisory key shared from before their accepted time until they commit. Storing a
-- round's standings takes that key exclusively, so it waits for every answer accepted before the close and none can
-- be missed. The stored tables have no foreign key to events, rounds or players: a request storing standings must
-- never lock the event row (an FK check would), or it could deadlock with a host command waiting behind an answer.
-- Removing players (a practice reset, a purge, a deleted account) drops the event's stored standings by trigger.

create table private.orientation_tallies (
  id bigint generated always as identity primary key,
  event_id uuid not null,
  round_id uuid not null,
  players integer not null check (players >= 0),
  -- Players with at least one correct answer; a player with none is at position leaders + 1.
  leaders integer not null check (leaders >= 0 and leaders <= players),
  computed_at timestamptz not null default clock_timestamp(),
  unique (event_id, round_id, players)
);
create table private.orientation_tally_scores (
  tally_id bigint not null references private.orientation_tallies on delete cascade,
  player_id uuid not null,
  score integer not null check (score between 0 and 15),
  time_us bigint not null check (time_us >= 0),
  "position" integer not null check ("position" >= 1),
  primary key (tally_id, player_id)
);
create index orientation_tally_order on private.orientation_tally_scores(tally_id, "position", player_id);
-- After End, a poll reads its own frozen row and at most the rows ranked 1 to 5.
create index orientation_final_order on private.orientation_final_scores(event_id, "position", player_id);
do $$ declare t text; begin
  foreach t in array array['tallies','tally_scores'] loop
    execute format('alter table private.orientation_%I enable row level security', t);
    execute format('revoke all on table private.orientation_%I from public, anon, authenticated, service_role', t);
  end loop;
end $$;
revoke all on sequence private.orientation_tallies_id_seq from public, anon, authenticated, service_role;

create function private.orientation_forget_tallies() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from private.orientation_tallies t where t.event_id in (select distinct g.event_id from gone g);
  return null;
end $$;
create trigger orientation_players_forget_tallies after delete on private.orientation_players
  referencing old table as gone for each statement execute function private.orientation_forget_tallies();

-- One advisory key per round: answers hold it shared, storing that round's standings holds it exclusively.
create function private.orientation_round_key(p_round uuid) returns bigint
language sql immutable security definer set search_path = '' as $$
  select pg_catalog.hashtextextended('orientation-round:' || p_round::text, 0);
$$;

-- Phase 1's live computation, now bounded to the rounds numbered up to p_through. The default reproduces phase 1
-- exactly (every counted round already closed); tests compare the stored standings with it.
drop function private.orientation_standings(uuid);
create function private.orientation_standings(p_event uuid, p_through integer default 15)
returns table(player_id uuid, score integer, time_us bigint, "position" integer)
language sql security definer set search_path = '' as $$
  with totals as (
    select p.id, count(a.round_id) filter (where a.option = q.correct)::integer as score,
      coalesce(sum(a.elapsed_us) filter (where a.option = q.correct), 0)::bigint as time_us
    from private.orientation_players p
    left join private.orientation_rounds r on r.event_id = p.event_id and not r.voided
      and r.number <= p_through and r.closes_at <= clock_timestamp()
    left join private.orientation_questions q on q.id = r.question_id
    left join private.orientation_answers a on a.round_id = r.id and a.player_id = p.id
    where p.event_id = p_event group by p.id
  )
  select id, totals.score, totals.time_us, rank() over (order by totals.score desc, totals.time_us)::integer from totals;
$$;

-- The stored standings through a closed, counted round for the current roster, stored now if missing.
-- Returns null when the round is not (or no longer) counted and closed.
create function private.orientation_tally(p_event uuid, p_round uuid, p_players integer default null) returns bigint
language plpgsql security definer set search_path = '' as $$
declare found_id bigint; through integer;
begin
  if p_event is null or p_round is null then return null; end if;
  select t.id into found_id from private.orientation_tallies t
    where t.event_id = p_event and t.round_id = p_round
      and t.players = coalesce(p_players, (select count(*) from private.orientation_players p where p.event_id = p_event));
  if found_id is not null then return found_id; end if;
  -- Waits for answers to this round that are still being saved and for any other request storing it. No row lock.
  perform pg_advisory_xact_lock(private.orientation_round_key(p_round));
  select t.id into found_id from private.orientation_tallies t
    where t.event_id = p_event and t.round_id = p_round
      and t.players = (select count(*) from private.orientation_players p where p.event_id = p_event);
  if found_id is not null then return found_id; end if;
  select r.number into through from private.orientation_rounds r
    where r.id = p_round and r.event_id = p_event and not r.voided and r.closes_at <= clock_timestamp();
  if through is null then return null; end if;
  -- One statement, one snapshot: the roster count, the leaders and every row come from the same standings.
  with standings as materialized (
    select s.player_id, s.score, s.time_us, s.position from private.orientation_standings(p_event, through) s
  ), header as (
    insert into private.orientation_tallies(event_id, round_id, players, leaders)
      select p_event, p_round, count(*), count(*) filter (where standings.score > 0) from standings
      on conflict (event_id, round_id, players) do nothing
      returning id
  ), stored as (
    insert into private.orientation_tally_scores(tally_id, player_id, score, time_us, "position")
      select header.id, standings.player_id, standings.score, standings.time_us, standings.position
      from header cross join standings
  )
  select header.id into found_id from header;
  if found_id is null then
    select t.id into found_id from private.orientation_tallies t
      where t.event_id = p_event and t.round_id = p_round
        and t.players = (select count(*) from private.orientation_players p where p.event_id = p_event);
  end if;
  return found_id;
end $$;

-- Final positions that a recorded draw assigns, one row per drawn player.
create function private.orientation_drawn(p_event uuid) returns table(player_id uuid, drawn_position integer)
language sql stable security definer set search_path = '' as $$
  select o.value::uuid, ((g.value->>'position')::integer + o.ordinality - 1)::integer
  from private.orientation_draws d cross join lateral jsonb_array_elements(d.groups) g
  cross join lateral jsonb_array_elements_text(g.value->'order') with ordinality o(value, ordinality)
  where d.event_id = p_event;
$$;

-- Every player's score, time and shown position: frozen results (with any draw) after End, otherwise the stored
-- standings of the latest closed round, where a player who joined since has no correct answers yet.
create or replace function private.orientation_scores(p_event uuid)
returns table(player_id uuid, score integer, time_us bigint, "position" integer)
language plpgsql security definer set search_path = '' as $$
declare settled uuid; tally bigint; zero integer;
begin
  if exists (select 1 from private.orientation_final_scores f where f.event_id = p_event) then
    return query select f.player_id, f.score, f.time_us, coalesce(d.drawn_position, f.position)
      from private.orientation_final_scores f left join private.orientation_drawn(p_event) d on d.player_id = f.player_id
      where f.event_id = p_event;
    return;
  end if;
  select r.id into settled from private.orientation_rounds r
    where r.event_id = p_event and not r.voided and r.closes_at <= clock_timestamp() order by r.number desc limit 1;
  if settled is null then
    return query select p.id, 0, 0::bigint, 1 from private.orientation_players p where p.event_id = p_event;
    return;
  end if;
  tally := private.orientation_tally(p_event, settled);
  if tally is null then
    -- The round was voided while this ran: phase 1's live computation answers for this moment.
    return query select s.player_id, s.score, s.time_us, s.position from private.orientation_standings(p_event) s;
    return;
  end if;
  select t.leaders + 1 into zero from private.orientation_tallies t where t.id = tally;
  return query select p.id, coalesce(s.score, 0), coalesce(s.time_us, 0::bigint), coalesce(s.position, zero)
    from private.orientation_players p
    left join private.orientation_tally_scores s on s.tally_id = tally and s.player_id = p.id
    where p.event_id = p_event;
end $$;

-- One player's score and position plus the five leaders, from stored rows only (no full ranking per poll).
create function private.orientation_board(p_event uuid, p_settled uuid, p_player uuid, p_players integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare tally bigint; mine_score integer; mine_position integer; top jsonb;
begin
  if exists (select 1 from private.orientation_final_scores f where f.event_id = p_event) then
    select f.score, coalesce(d.drawn_position, f.position) into mine_score, mine_position
      from private.orientation_final_scores f left join private.orientation_drawn(p_event) d on d.player_id = f.player_id
      where f.event_id = p_event and f.player_id = p_player;
    -- A draw orders players inside their tie, never above its frozen rank, so the leaders are ranked 1 to 5.
    select coalesce(jsonb_agg(jsonb_build_object('position', x.position, 'score', x.score, 'name', x.name)
        order by x.position, x.player_id), '[]'::jsonb) into top
      from (select c.player_id, c.position, c.score,
          case when pl.hidden then 'Name hidden' else pl.first_name || ' ' || pl.surname end as name
        from (select f.player_id, f.score, coalesce(d.drawn_position, f.position) as position
            from private.orientation_final_scores f
            left join private.orientation_drawn(p_event) d on d.player_id = f.player_id
            where f.event_id = p_event and f.position <= 5) c
        join private.orientation_players pl on pl.id = c.player_id
        order by c.position, c.player_id limit 5) x;
    if mine_position is null then
      mine_score := 0;
      mine_position := 1 + (select count(*) from private.orientation_final_scores f where f.event_id = p_event and f.score > 0);
    end if;
  elsif p_settled is not null then
    tally := private.orientation_tally(p_event, p_settled, p_players);
    if tally is null then
      -- The round was voided while this poll ran: phase 1's live computation answers once.
      select s.score, s.position into mine_score, mine_position
        from private.orientation_standings(p_event) s where s.player_id = p_player;
      select coalesce(jsonb_agg(jsonb_build_object('position', x.position, 'score', x.score, 'name', x.name)
          order by x.position, x.player_id), '[]'::jsonb) into top
        from (select s.player_id, s.position, s.score,
            case when pl.hidden then 'Name hidden' else pl.first_name || ' ' || pl.surname end as name
          from private.orientation_standings(p_event) s join private.orientation_players pl on pl.id = s.player_id
          order by s.position, s.player_id limit 5) x;
    else
      select s.score, s.position into mine_score, mine_position
        from private.orientation_tally_scores s where s.tally_id = tally and s.player_id = p_player;
      if mine_position is null then
        mine_score := 0;
        select t.leaders + 1 into mine_position from private.orientation_tallies t where t.id = tally;
      end if;
      select coalesce(jsonb_agg(jsonb_build_object('position', x.position, 'score', x.score, 'name', x.name)
          order by x.position, x.player_id), '[]'::jsonb) into top
        from (select s.player_id, s.position, s.score,
            case when pl.hidden then 'Name hidden' else pl.first_name || ' ' || pl.surname end as name
          from private.orientation_tally_scores s join private.orientation_players pl on pl.id = s.player_id
          where s.tally_id = tally order by s.position, s.player_id limit 5) x;
    end if;
  else
    -- No closed round yet: everyone shares position 1 with no correct answers.
    mine_score := 0; mine_position := 1;
    select coalesce(jsonb_agg(jsonb_build_object('position', 1, 'score', 0, 'name', x.name) order by x.id), '[]'::jsonb) into top
      from (select pl.id, case when pl.hidden then 'Name hidden' else pl.first_name || ' ' || pl.surname end as name
        from private.orientation_players pl where pl.event_id = p_event order by pl.id limit 5) x;
  end if;
  return jsonb_build_object('score', coalesce(mine_score, 0), 'position', coalesce(mine_position, 1), 'top', top);
end $$;

-- A poll's account check without the auth.users row lock. That lock serializes writes against account deletion;
-- a poll only reads, exactly like the row-level policies that call has_live_account_session().
create function private.orientation_viewer() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare u uuid := auth.uid();
begin
  if not private.has_live_account_session() then
    raise exception 'Account session required' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles where id = u and first_name is not null
    and department_id is not null and academic_level_id is not null and academic_period_id is not null
    and selection_confirmed_at is not null) then
    raise exception 'Complete your profile to join.' using errcode = '42501';
  end if;
  return u;
end $$;

create function private.orientation_operator_viewer() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare u uuid := auth.uid();
begin
  if not private.has_live_account_session() then
    raise exception 'Account session required' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles where id = u and role = 'operator') then
    raise exception 'Operator authorization required' using errcode = '42501';
  end if;
  return u;
end $$;

-- One RPC per poll, no row locks. The event, its current round and question, and the latest closed counted round
-- come from one statement, measured against one clock reading: a question appears only once the host has moved to
-- it, its correct option only after it closes, and the shown standings include exactly the rounds already closed.
create or replace function public.orientation_poll(p_event uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.orientation_viewer(); now_at timestamptz := clock_timestamp();
  ev_id uuid; ev_title text; ev_kind text; ev_phase text; ev_starts timestamptz; ev_final boolean;
  r_id uuid; r_number integer; r_opens timestamptz; r_closes timestamptz; r_voided boolean;
  q_prompt text; q_options jsonb; q_correct integer; settled uuid;
  p private.orientation_players%rowtype; w private.orientation_winners%rowtype;
  mine integer; joined integer; question jsonb := null; board jsonb;
begin
  select x.id, x.title, x.kind, x.phase, x.starts_at, x.winners_finalized,
      cr.id, cr.number, cr.opens_at, cr.closes_at, cr.voided, cq.prompt, cq.options, cq.correct, done.id
    into ev_id, ev_title, ev_kind, ev_phase, ev_starts, ev_final,
      r_id, r_number, r_opens, r_closes, r_voided, q_prompt, q_options, q_correct, settled
    from private.orientation_events x
    left join private.orientation_rounds cr on cr.id = x.current_round
    left join private.orientation_questions cq on cq.id = cr.question_id
    left join lateral (select s.id from private.orientation_rounds s where s.event_id = x.id and not s.voided
      and s.closes_at <= now_at order by s.number desc limit 1) done on true
    where x.phase <> 'draft' and x.id = coalesce(p_event, (
      select y.id from private.orientation_events y
        left join private.orientation_players m on m.event_id = y.id and m.user_id = u
        where y.phase in ('lobby','live','ended')
        order by (y.phase in ('lobby','live')) desc, (y.kind = 'official') desc, (m.id is not null) desc, y.created_at desc
        limit 1));
  if ev_id is null then return jsonb_build_object('status','inactive'); end if;
  select * into p from private.orientation_players where event_id = ev_id and user_id = u;
  if p.id is null then
    if ev_phase in ('off','ended') then return jsonb_build_object('status','inactive'); end if;
    return jsonb_build_object('status','join','eventId',ev_id,'title',ev_title,'phase',ev_phase,
      'firstName',(select first_name from public.profiles where id = u));
  end if;
  if r_id is not null and not r_voided and ev_phase <> 'off' and now_at >= ev_starts then
    select a.option into mine from private.orientation_answers a where a.round_id = r_id and a.player_id = p.id;
    question := jsonb_build_object('id',r_id,'number',r_number,'prompt',q_prompt,'options',q_options,
      'opensAt',r_opens,'closesAt',r_closes,'selected',mine,
      'correct',case when now_at >= r_closes then q_correct else null end,
      'gotIt',case when now_at >= r_closes then coalesce(mine = q_correct,false) else null end);
  end if;
  select count(*) into joined from private.orientation_players where event_id = ev_id;
  board := private.orientation_board(ev_id, settled, p.id, joined);
  select * into w from private.orientation_winners where event_id = ev_id and player_id = p.id;
  return jsonb_build_object('status','ok','eventId',ev_id,'title',ev_title,'kind',ev_kind,'phase',ev_phase,
    'serverNow',now_at,'startsAt',ev_starts,'joined',joined,'question',question,
    'me',jsonb_build_object('name',p.first_name || ' ' || p.surname,'score',(board->>'score')::integer,
      'position',(board->>'position')::integer,'prize',w.prize_name,
      'prizePosition',case when w.player_id is null then null else (board->>'position')::integer end,
      'claimCode',w.claim_code,'collected',case when w.player_id is null then null else w.collected_at is not null end),
    'top',board->'top','drawPending',ev_phase = 'ended' and not ev_final);
end $$;

-- Unchanged except for the round key, taken before the accepted time so stored standings wait for this answer.
create or replace function public.orientation_answer(p_event uuid, p_question uuid, p_option integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.orientation_player_account(); e private.orientation_events%rowtype;
  p private.orientation_players%rowtype; r private.orientation_rounds%rowtype;
  a private.orientation_answers%rowtype; accepted timestamptz; option_count integer;
begin
  -- Shared event/round locks permit concurrent players, but serialize against host transitions.
  select * into e from private.orientation_events where id = p_event for share;
  select * into r from private.orientation_rounds where event_id = p_event and id = p_question for share;
  if r.id is not null then perform pg_advisory_xact_lock_shared(private.orientation_round_key(r.id)); end if;
  select * into p from private.orientation_players where event_id = p_event and user_id = u for update;
  if p.id is null or r.id is null then return jsonb_build_object('status','not-joined'); end if;
  -- Resolve an acknowledged or lost-response retry before testing the current deadline/phase.
  select * into a from private.orientation_answers where round_id = r.id and player_id = p.id;
  if a.round_id is not null then return jsonb_build_object('status','locked','selected',a.option); end if;
  accepted := clock_timestamp();
  if e.phase <> 'live' or e.current_round <> r.id or r.voided or not private.orientation_is_open(accepted,r.opens_at,r.closes_at) then
    return jsonb_build_object('status','closed');
  end if;
  select jsonb_array_length(options) into option_count from private.orientation_questions where id = r.question_id;
  if p_option is null or p_option < 0 or p_option >= option_count then return jsonb_build_object('status','invalid'); end if;
  insert into private.orientation_answers(event_id,round_id,player_id,option,accepted_at,elapsed_us)
    values(e.id,r.id,p.id,p_option,accepted,(extract(epoch from accepted - r.opens_at) * 1000000)::bigint);
  return jsonb_build_object('status','locked','selected',p_option);
end $$;

-- Phase 1's leaderboard projection is replaced by orientation_board.
drop function private.orientation_leaders(uuid);

-- Private helpers are callable only by their owner, through the narrow public entry points.
do $$ declare f record; begin
  for f in select p.oid::regprocedure as signature from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private' and p.proname like 'orientation_%' loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f.signature);
  end loop;
end $$;
