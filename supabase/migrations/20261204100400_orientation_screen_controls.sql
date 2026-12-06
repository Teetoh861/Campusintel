-- Presentation commands return a status only; host-only data never enters this page's responses.
create or replace function public.orientation_screen(p_event uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); is_operator boolean; picked record; now_at timestamptz := clock_timestamp(); joined integer;
  e private.orientation_events%rowtype; r private.orientation_rounds%rowtype; q private.orientation_questions%rowtype;
begin
  if not private.has_live_account_session() then raise exception 'Account session required' using errcode = '42501'; end if;
  is_operator := exists(select 1 from public.profiles where id = actor and role = 'operator');
  select x as ev,cr as rd,cq as qu,done.id as settled into picked
    from private.orientation_events x left join private.orientation_rounds cr on cr.id = x.current_round
    left join private.orientation_questions cq on cq.id = cr.question_id
    left join lateral (select s.id from private.orientation_rounds s where s.event_id = x.id and not s.voided
      and s.closes_at <= now_at order by s.number desc limit 1) done on true
    where (p_event is null or x.id = p_event) and (is_operator or exists(
      select 1 from private.orientation_staff m where m.event_id = x.id and m.user_id = actor))
    order by x.created_at desc limit 1;
  e := picked.ev; r := picked.rd; q := picked.qu;
  if e.id is null then
    if is_operator and p_event is null then return jsonb_build_object('status','empty','operator',true,'room',null); end if;
    raise exception 'Event staff authorization required' using errcode = '42501';
  end if;
  select count(*) into joined from private.orientation_players where event_id = e.id;
  return jsonb_build_object('status','ok','operator',is_operator,'questionId',case when is_operator then e.current_round else null end,'room',private.orientation_room(e,r,q,picked.settled,null,joined,now_at));
end $$;
create function public.orientation_screen_command(p_event uuid,p_action text,p_question uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare actor uuid := private.require_live_operator(); result jsonb;
begin
  if p_action is null or p_action not in ('lobby','start','next','skip','end','draw','off','reset',
    'big-screen-on','big-screen-off','sound-on','sound-off') then return jsonb_build_object('status','invalid'); end if;
  result := public.orientation_host_command(p_event,p_action,p_question);
  return jsonb_build_object('status',result->>'status');
end $$;
revoke all on function public.orientation_screen_command(uuid,text,uuid) from public, anon, authenticated, service_role;
grant execute on function public.orientation_screen_command(uuid,text,uuid) to authenticated;
notify pgrst, 'reload schema';
