-- Event upgrade 3: display-only statistics are stored at the existing closed-question tally step.
-- No helper here rewrites score, time_us, position, a prize, or a recorded draw.
alter table private.orientation_tallies add column event_stats_ready boolean not null default false;
alter table private.orientation_tally_scores
  add column streak integer not null default 0,
  add column movement integer,
  add column movement_two integer,
  add column top_movement integer;
alter table private.orientation_events
  add column podium jsonb,
  add column final_top jsonb,
  add column public_winners jsonb,
  add column ratings_summary jsonb;

create table private.orientation_round_stats (
  round_id uuid primary key,
  event_id uuid not null,
  tally_id bigint not null references private.orientation_tallies on delete cascade,
  players integer not null,
  answered integer not null,
  right_count integer not null,
  counts jsonb not null,
  fastest jsonb,
  closed_early boolean not null,
  moments jsonb not null,
  facts jsonb not null,
  public_facts jsonb not null,
  top jsonb not null,
  public_top jsonb not null default '[]'::jsonb,
  legacy_top jsonb not null default '[]'::jsonb,
  top_members jsonb not null default '{}'::jsonb,
  computed_at timestamptz not null default clock_timestamp()
);
-- Leader projections are whitelisted once and refreshed whenever a hidden name changes the raw leaders.
create function private.orientation_cache_leaders() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  select coalesce(jsonb_agg(jsonb_build_object('name',x.value->>'name','position',(x.value->>'position')::integer,
      'score',(x.value->>'score')::integer,'movement',(x.value->>'movement')::integer,'isMe',false) order by x.ordinality),'[]'::jsonb),
    coalesce(jsonb_agg(jsonb_build_object('name',x.value->>'name','position',(x.value->>'position')::integer,
      'score',(x.value->>'score')::integer) order by x.ordinality) filter(where x.ordinality <= 5),'[]'::jsonb),
    coalesce(jsonb_object_agg(x.value->>'playerId',x.ordinality - 1) filter(where x.value->>'playerId' is not null),'{}'::jsonb)
    into new.public_top,new.legacy_top,new.top_members
    from jsonb_array_elements(coalesce(new.top,'[]'::jsonb)) with ordinality x(value,ordinality);
  return new;
end $$;
create trigger orientation_cache_leaders before insert or update of top on private.orientation_round_stats
  for each row execute function private.orientation_cache_leaders();

-- A tally already has no event/player FK. Its stats must likewise never acquire an event row lock.
alter table private.orientation_round_stats enable row level security;
revoke all on table private.orientation_round_stats from public, anon, authenticated, service_role;
create index orientation_round_stats_event on private.orientation_round_stats(event_id);

create table private.orientation_ratings (
  event_id uuid not null,
  player_id uuid not null,
  rating text not null check (rating in ('loved','okay','not-for-me')),
  updated_at timestamptz not null default clock_timestamp(),
  primary key(event_id,player_id),
  foreign key(event_id,player_id) references private.orientation_players(event_id,id) on delete cascade
);
alter table private.orientation_ratings enable row level security;
revoke all on table private.orientation_ratings from public, anon, authenticated, service_role;

-- Existing phase-2 callers now receive the same standings plus a once-only stats step.
alter function private.orientation_tally(uuid,uuid,integer) rename to orientation_tally_base;
create function private.orientation_tally(p_event uuid,p_round uuid,p_players integer default null) returns bigint
language plpgsql security definer set search_path = '' as $$
declare tally bigint;
begin
  if p_event is null or p_round is null or coalesce(p_players,(select count(*) from private.orientation_players where event_id = p_event)) = 0 then return null; end if;
  tally := private.orientation_tally_base(p_event,p_round,p_players);
  if tally is not null and not (select t.event_stats_ready from private.orientation_tallies t where t.id = tally) then
    perform private.orientation_store_event_stats(p_event,p_round,tally);
  end if;
  return tally;
end $$;

create function private.orientation_store_event_stats(p_event uuid,p_round uuid,p_tally bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare r private.orientation_rounds%rowtype; prev_round uuid; prev_two uuid; prev_top uuid;
  prev_tally bigint; two_tally bigint; top_tally bigint; counted integer; longest integer; sharing integer;
  correct_count integer; answered_count integer; option_counts jsonb; fastest jsonb; leaders jsonb;
  facts jsonb := '[]'::jsonb; moments jsonb := '[]'::jsonb; dept record; climbers jsonb; first_row jsonb; tied integer;
begin
  perform pg_advisory_xact_lock(private.orientation_round_key(p_round));
  if (select event_stats_ready from private.orientation_tallies where id = p_tally) then return; end if;
  select * into r from private.orientation_rounds where id = p_round and event_id = p_event
    and not voided and closes_at <= clock_timestamp();
  if r.id is null then return; end if;
  select id into prev_round from private.orientation_rounds where event_id = p_event and not voided
    and number < r.number and closes_at <= clock_timestamp() order by number desc limit 1;
  select id into prev_two from private.orientation_rounds where event_id = p_event and not voided
    and number < r.number and closes_at <= clock_timestamp() order by number desc offset 1 limit 1;
  select id into prev_top from private.orientation_rounds where event_id = p_event and not voided
    and number = case when r.number > 10 then 10 when r.number > 5 then 5 else 0 end
    and closes_at <= clock_timestamp();
  if prev_round is not null then prev_tally := private.orientation_tally(p_event,prev_round); end if;
  if prev_two is not null then two_tally := private.orientation_tally(p_event,prev_two); end if;
  if prev_top is not null then top_tally := private.orientation_tally(p_event,prev_top); end if;
  select count(*) into counted from private.orientation_rounds where event_id = p_event and not voided
    and number <= r.number and closes_at <= clock_timestamp();

  -- A correct counted answer extends the previous counted streak; a miss or no answer resets it.
  -- The previous tally is already stored above, so the full answer history is not scanned again.
  with display as (
    select s.player_id,
      case when a.option = q.correct then coalesce(p.streak,0) + 1 else 0 end as streak,
      p.position - s.position as movement, t.position - s.position as movement_two,
      b.position - s.position as top_movement
    from private.orientation_tally_scores s
    join private.orientation_questions q on q.id = r.question_id
    left join private.orientation_answers a on a.round_id = r.id and a.player_id = s.player_id
    left join private.orientation_tally_scores p on p.tally_id = prev_tally and p.player_id = s.player_id
    left join private.orientation_tally_scores t on t.tally_id = two_tally and t.player_id = s.player_id
    left join private.orientation_tally_scores b on b.tally_id = top_tally and b.player_id = s.player_id
    where s.tally_id = p_tally
  )
  update private.orientation_tally_scores s set streak = d.streak, movement = d.movement,
    movement_two = d.movement_two, top_movement = d.top_movement
    from display d where s.tally_id = p_tally and s.player_id = d.player_id;
  update private.orientation_tallies set event_stats_ready = true where id = p_tally;
  -- Roster changes can require another phase-2 tally; the closed question's room stats stay frozen.
  if exists(select 1 from private.orientation_round_stats where round_id = r.id) then return; end if;

  select count(*),count(*) filter(where a.option = q.correct) into answered_count,correct_count
    from private.orientation_answers a join private.orientation_questions q on q.id = r.question_id where a.round_id = r.id;
  select jsonb_agg(coalesce(c.total,0) order by opt.n) into option_counts
    from generate_series(0,(select jsonb_array_length(options) - 1 from private.orientation_questions where id = r.question_id)) opt(n)
    left join (select option,count(*) as total from private.orientation_answers where round_id = r.id group by option) c on c.option = opt.n;
  select jsonb_build_object('playerId',p.id,'name',case when p.hidden then 'Name hidden' else p.first_name || ' ' || p.surname end,
      'seconds',round(a.elapsed_us::numeric / 1000000,2)) into fastest
    from private.orientation_answers a join private.orientation_questions q on q.id = r.question_id
    join private.orientation_players p on p.id = a.player_id
    where a.round_id = r.id and a.option = q.correct order by a.elapsed_us,p.id limit 1;
  select coalesce(jsonb_agg(x.row order by x.position,x.player_id),'[]'::jsonb) into leaders from (
    select s.player_id,s.position,jsonb_build_object('playerId',p.id,'name',case when p.hidden then 'Name hidden' else p.first_name || ' ' || p.surname end,
      'score',s.score,'position',s.position,'movement',s.top_movement) as row
    from private.orientation_tally_scores s join private.orientation_players p on p.id = s.player_id
    where s.tally_id = p_tally order by s.position,s.player_id limit 10
  ) x;

  if r.participant_count > 0 and correct_count = r.participant_count then
    moments := moments || jsonb_build_array('Everyone got it!');
  elsif r.participant_count > 0 and correct_count * 100.0 / r.participant_count < 40 then
    moments := moments || jsonb_build_array('Tough one! Only ' || floor(correct_count * 100.0 / r.participant_count)::integer || '% got it');
  end if;
  if r.closed_early then
    moments := moments || jsonb_build_array('Everyone answered in ' || ceil(extract(epoch from r.closes_at - r.opens_at))::integer || ' s');
  end if;

  if r.number = 14 then
    first_row := leaders->0;
    select count(*) into tied from private.orientation_tally_scores where tally_id = p_tally and position = 1;
    if tied > 1 then facts := facts || jsonb_build_array(jsonb_build_object('kind','text','text',tied || ' players are tied at the top going into the final question'));
    elsif first_row is not null then facts := facts || jsonb_build_array(first_row || jsonb_build_object('kind','stakes')); end if;
  end if;

  -- On-a-roll compares the share of submitted, counted answers that are correct, rounded to one decimal;
  -- equal shares are alphabetical, never advantaged by the number of players.
  select p.department_name as name,round(100.0 * count(*) filter(where a.option = q.correct) / count(*),1) as share into dept
    from private.orientation_answers a
    join private.orientation_rounds rd on rd.id = a.round_id and not rd.voided and rd.number <= r.number and rd.closes_at <= clock_timestamp()
    join private.orientation_questions q on q.id = rd.question_id join private.orientation_players p on p.id = a.player_id
    where a.event_id = p_event and p.department_name is not null
    group by p.department_id,p.department_name order by share desc,p.department_name limit 1;
  if dept.name is not null then
    facts := facts || jsonb_build_array(jsonb_build_object('kind','text','text',dept.name || ' students are on a roll: ' ||
      trim(trailing '.' from trim(trailing '0' from dept.share::text)) || '% correct so far'));
  end if;
  select coalesce(jsonb_agg(x.row order by x.movement desc,x.position,x.player_id),'[]'::jsonb) into climbers from (
    select s.player_id,s.position,s.movement_two as movement,
      jsonb_build_object('playerId',p.id,'name',case when p.hidden then 'Name hidden' else p.first_name || ' ' || p.surname end,'movement',s.movement_two) as row
      from private.orientation_tally_scores s join private.orientation_players p on p.id = s.player_id
      where s.tally_id = p_tally and s.movement_two >= 3 order by s.movement_two desc,s.position,s.player_id limit 3
  ) x;
  if jsonb_array_length(climbers) > 0 then facts := facts || jsonb_build_array(jsonb_build_object('kind','climbers','players',climbers)); end if;
  select max(streak) into longest from private.orientation_tally_scores where tally_id = p_tally;
  if longest >= 2 then
    select count(*) into sharing from private.orientation_tally_scores where tally_id = p_tally and streak = longest;
    facts := facts || jsonb_build_array(jsonb_build_object('kind','text','text',
      case when longest = counted then sharing || case when sharing = 1 then ' player is still perfect' else ' players are still perfect' end
      else sharing || case when sharing = 1 then ' player has ' else ' players have ' end || longest || ' in a row' end));
  end if;
  if fastest is not null then facts := facts || jsonb_build_array(fastest || jsonb_build_object('kind','fastest')); end if;
  select coalesce(jsonb_agg(f.value order by f.ordinality),'[]'::jsonb) into facts
    from jsonb_array_elements(facts) with ordinality f(value,ordinality) where f.ordinality <= 3;
  insert into private.orientation_round_stats(round_id,event_id,tally_id,players,answered,right_count,counts,fastest,closed_early,moments,facts,public_facts,top)
    values(r.id,p_event,p_tally,r.participant_count,answered_count,correct_count,option_counts,fastest,r.closed_early,moments,facts,
      (select coalesce(jsonb_agg(private.orientation_fact_text(f.value) order by f.ordinality),'[]'::jsonb)
        from jsonb_array_elements(facts) with ordinality f(value,ordinality)),leaders);
end $$;

create function private.orientation_fact_text(p_fact jsonb) returns text
language sql immutable security definer set search_path = '' as $$
  select case p_fact->>'kind'
    when 'text' then p_fact->>'text'
    when 'stakes' then (p_fact->>'name') || ' has ' || (p_fact->>'score') || ' correct going into the final question'
    when 'fastest' then 'Fastest: ' || (p_fact->>'name') || ' · ' || (p_fact->>'seconds') || ' s'
    when 'climbers' then 'Biggest climbers: ' || (select string_agg((x.value->>'name') || ' ▲ ' || (x.value->>'movement'),', ' order by x.ordinality)
      from jsonb_array_elements(p_fact->'players') with ordinality x(value,ordinality))
    else '' end;
$$;

create function private.orientation_department_board(p_event uuid) returns jsonb
language sql security definer set search_path = '' as $$
  with active as (
    select p.id,p.department_id,p.department_name,s.score
    from private.orientation_players p join private.orientation_final_scores s on s.event_id = p.event_id and s.player_id = p.id
    where p.event_id = p_event and p.department_name is not null and exists (
      select 1 from private.orientation_answers a join private.orientation_rounds r on r.id = a.round_id and not r.voided
      where a.event_id = p_event and a.player_id = p.id)
  ), averages as (
    select department_id,department_name,count(*)::integer as players,round(avg(score),1) as average
      from active group by department_id,department_name
  ), ranked as (
    select department_id,department_name,players,average,rank() over(order by average desc)::integer as position from averages
  )
  select coalesce(jsonb_agg(jsonb_build_object('departmentId',department_id,'name',department_name,'players',players,'average',average,'position',position)
    order by position,department_name),'[]'::jsonb) from ranked;
$$;

alter function private.orientation_finalize(uuid,boolean) rename to orientation_finalize_base;
create function private.orientation_finalize(p_event uuid,p_draw boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare e private.orientation_events%rowtype; v_podium jsonb; v_leaders jsonb; v_winners jsonb;
begin
  perform private.orientation_finalize_base(p_event,p_draw);
  select * into e from private.orientation_events where id = p_event for update;
  if e.phase not in ('ended','off') then return; end if;
  if e.department_board is null then
    update private.orientation_events set department_board = private.orientation_department_board(p_event) where id = p_event;
  end if;
  if not e.winners_finalized or e.finalized_at is not null then return; end if;
  with ranked as materialized (
    select s.player_id,s.score,s.position,
      (select old.position - s.position from private.orientation_tally_scores old join private.orientation_tallies t on t.id = old.tally_id
        join private.orientation_rounds r on r.id = t.round_id and r.number = 10 and not r.voided
        where t.event_id = p_event and old.player_id = s.player_id order by t.computed_at desc limit 1) as movement,
      case when p.hidden then 'Name hidden' else p.first_name || ' ' || p.surname end as name
      from private.orientation_scores(p_event) s join private.orientation_players p on p.id = s.player_id
  ), top as (
    select * from ranked order by position,player_id limit 10
  )
  select (select coalesce(jsonb_agg(jsonb_build_object('playerId',player_id,'name',name,'position',position,'score',score) order by position,player_id),'[]'::jsonb)
      from top where position <= 3),
    (select coalesce(jsonb_agg(jsonb_build_object('playerId',x.player_id,'name',x.name,'position',x.position,'score',x.score,'movement',x.movement) order by x.position,x.player_id),'[]'::jsonb) from top x),
    (select coalesce(jsonb_agg(jsonb_build_object('playerId',x.player_id,'name',x.name,'position',x.position,'prize',w.prize_name) order by w.prize),'[]'::jsonb)
      from private.orientation_winners w join ranked x on x.player_id = w.player_id where w.event_id = p_event)
    into v_podium,v_leaders,v_winners;
  update private.orientation_events set podium = v_podium,final_top = v_leaders,public_winners = v_winners,finalized_at = clock_timestamp()
    where id = p_event;
end $$;

create function private.orientation_rating_summary(p_event uuid) returns jsonb
language sql security definer set search_path = '' as $$
  with counts as (select rating,count(*)::integer as total from private.orientation_ratings where event_id = p_event group by rating),
    total as (select sum(total) as total from counts)
  select jsonb_agg(jsonb_build_object('rating',choice.rating,'count',coalesce(c.total,0),
      'percentage',case when total.total > 0 then round(100.0 * coalesce(c.total,0) / total.total,1) else 0 end) order by choice.n)
    from (values(1,'loved'),(2,'okay'),(3,'not-for-me')) choice(n,rating)
    left join counts c on c.rating = choice.rating cross join total;
$$;

-- Mask cached public names without another pass over the answer ledger.
create function private.orientation_mask_rows(p_rows jsonb,p_player uuid) returns jsonb
language sql immutable strict security definer set search_path = '' as $$
  select coalesce(jsonb_agg(case when x.value->>'playerId' = p_player::text
      then jsonb_set(x.value,'{name}',to_jsonb('Name hidden'::text)) else x.value end order by x.ordinality),'[]'::jsonb)
    from jsonb_array_elements(p_rows) with ordinality x(value,ordinality);
$$;
create function private.orientation_mask_player() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.hidden and not old.hidden then
    update private.orientation_round_stats s set top = private.orientation_mask_rows(s.top,new.id),
      fastest = case when s.fastest->>'playerId' = new.id::text then jsonb_set(s.fastest,'{name}',to_jsonb('Name hidden'::text)) else s.fastest end,
      facts = (select coalesce(jsonb_agg(case when f.value->>'kind' = 'climbers' then
          jsonb_set(f.value,'{players}',private.orientation_mask_rows(f.value->'players',new.id))
        when f.value->>'playerId' = new.id::text then jsonb_set(f.value,'{name}',to_jsonb('Name hidden'::text))
        else f.value end order by f.ordinality),'[]'::jsonb) from jsonb_array_elements(s.facts) with ordinality f(value,ordinality))
      where s.event_id = new.event_id;
    update private.orientation_round_stats s set public_facts = (
      select coalesce(jsonb_agg(private.orientation_fact_text(f.value) order by f.ordinality),'[]'::jsonb)
      from jsonb_array_elements(s.facts) with ordinality f(value,ordinality)) where s.event_id = new.event_id;
    update private.orientation_events set podium = private.orientation_mask_rows(podium,new.id),
      final_top = private.orientation_mask_rows(final_top,new.id),public_winners = private.orientation_mask_rows(public_winners,new.id)
      where id = new.event_id;
  end if;
  return null;
end $$;
create trigger orientation_mask_player after update of hidden on private.orientation_players
  for each row execute function private.orientation_mask_player();

create function private.orientation_clear_event_cache() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.phase = 'draft' and old.phase <> 'draft' then
    new.podium := null; new.final_top := null; new.public_winners := null; new.ratings_summary := null;
  end if;
  return new;
end $$;
create trigger orientation_clear_event_cache before update of phase on private.orientation_events
  for each row execute function private.orientation_clear_event_cache();

create function private.orientation_forget_display() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update private.orientation_events e set
    podium = case when e.podium is null then null else (select coalesce(jsonb_agg(x.value order by x.ordinality),'[]'::jsonb)
      from jsonb_array_elements(e.podium) with ordinality x(value,ordinality)
      where not exists(select 1 from gone g where g.id::text = x.value->>'playerId')) end,
    final_top = case when e.final_top is null then null else (select coalesce(jsonb_agg(x.value order by x.ordinality),'[]'::jsonb)
      from jsonb_array_elements(e.final_top) with ordinality x(value,ordinality)
      where not exists(select 1 from gone g where g.id::text = x.value->>'playerId')) end,
    public_winners = case when e.public_winners is null then null else (select coalesce(jsonb_agg(x.value order by x.ordinality),'[]'::jsonb)
      from jsonb_array_elements(e.public_winners) with ordinality x(value,ordinality)
      where not exists(select 1 from gone g where g.id::text = x.value->>'playerId')) end,
    ratings_summary = private.orientation_rating_summary(e.id)
    where e.id in (select distinct event_id from gone);
  return null;
end $$;
create trigger orientation_forget_display after delete on private.orientation_players
  referencing old table as gone for each statement execute function private.orientation_forget_display();

-- The compatibility board uses the same stored leaders as the event display when its roster matches.
-- Frozen results and roster changes keep the original phase-2 path and its draw/late-join behavior.
alter function private.orientation_board(uuid,uuid,uuid,integer) rename to orientation_board_base;
create function private.orientation_board(p_event uuid,p_settled uuid,p_player uuid,p_players integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare cached private.orientation_round_stats%rowtype; mine record;
begin
  if p_settled is not null and not exists(select 1 from private.orientation_final_scores where event_id = p_event) then
    select * into cached from private.orientation_round_stats
      where event_id = p_event and round_id = p_settled and players = p_players;
    if cached.round_id is not null then
      select score,position into mine from private.orientation_tally_scores
        where tally_id = cached.tally_id and player_id = p_player;
      if found then
        return jsonb_build_object('score',mine.score,'position',mine.position,'top',cached.legacy_top);
      end if;
    end if;
  end if;
  return private.orientation_board_base(p_event,p_settled,p_player,p_players);
end $$;

-- Restate the private-helper boundary, including renamed phase-2 functions.
do $$ declare f record; begin
  for f in select p.oid::regprocedure as signature from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private' and p.proname like 'orientation_%' loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role',f.signature);
  end loop;
end $$;

-- Existing completed events enter the new presentation at their historical result time.
do $$ declare event record; begin
  for event in select id,ended_at from private.orientation_events where phase in ('ended','off') and winners_finalized loop
    perform private.orientation_finalize(event.id);
    update private.orientation_events set finalized_at = coalesce(
      (select started_at from private.orientation_draws where event_id = event.id),event.ended_at,finalized_at)
      where id = event.id;
  end loop;
end $$;
