-- A small, account-scoped discovery projection. Game polls and prize collection stay unchanged.
create table private.orientation_notice_checks (
  user_id uuid primary key references auth.users on delete cascade,
  window_start timestamptz not null,
  checks integer not null
);
alter table private.orientation_notice_checks enable row level security;
revoke all on table private.orientation_notice_checks from public, anon, authenticated, service_role;

create function public.orientation_notice() returns jsonb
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
    (playable and e.phase in ('draft','lobby','live')) or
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
revoke all on function public.orientation_notice() from public, anon, authenticated, service_role;
grant execute on function public.orientation_notice() to authenticated;
