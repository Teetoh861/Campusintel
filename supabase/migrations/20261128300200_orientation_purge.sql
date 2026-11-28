-- Orientation quiz retention: once an event is over, remove its personal records. Run by the operator with the
-- project's secret key (scripts/entitlements/ops.cjs orientation-purge); never reachable from the site.
--
-- Removed: players (with their answers, frozen results and claim codes), the recorded draw, stored standings, event
-- staff, and PIN attempts (those of the event's players, and every attempt whose five-minute window has passed; an
-- attempt names no event). Kept: the event, its questions, rounds and prizes, which hold no personal data. The event
-- is switched off and its PIN released. A purge records who ran it, why, and what it removed (counts only).

create table private.orientation_purges (
  id bigint generated always as identity primary key,
  event_id uuid not null,
  purged_at timestamptz not null default clock_timestamp(),
  actor text not null,
  reason text not null,
  removed jsonb not null
);
alter table private.orientation_purges enable row level security;
revoke all on table private.orientation_purges from public, anon, authenticated, service_role;
revoke all on sequence private.orientation_purges_id_seq from public, anon, authenticated, service_role;

create function public.admin_orientation_purge(p_event uuid, p_actor text, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare e private.orientation_events%rowtype; v_actor text; members uuid[]; removed jsonb;
  n_players integer; n_answers integer; n_results integer; n_codes integer; n_draws integer; n_staff integer;
  n_pins integer; n_tallies integer;
begin
  perform private.require_operator_note(p_actor, p_reason);
  if p_event is null then raise exception 'An event is required' using errcode = '22023'; end if;
  v_actor := left('operator:' || btrim(p_actor), 120);
  -- The host commands' lock: the purge waits for any command in progress and none runs during it.
  select * into e from private.orientation_events where id = p_event for update;
  if e.id is null then return jsonb_build_object('state','missing'); end if;
  if e.phase in ('lobby','live') then return jsonb_build_object('state','running','phase',e.phase,'title',e.title); end if;
  select coalesce(array_agg(p.user_id), '{}') into members from private.orientation_players p where p.event_id = p_event;
  select count(*) into n_answers from private.orientation_answers a where a.event_id = p_event;
  select count(*) into n_results from private.orientation_final_scores f where f.event_id = p_event;
  select count(*) into n_codes from private.orientation_winners w where w.event_id = p_event;
  select count(*) into n_tallies from private.orientation_tallies t where t.event_id = p_event;
  delete from private.orientation_draws d where d.event_id = p_event;
  get diagnostics n_draws = row_count;
  delete from private.orientation_staff s where s.event_id = p_event;
  get diagnostics n_staff = row_count;
  -- Answers, frozen results and claim codes go with their players; the trigger drops the stored standings.
  delete from private.orientation_players p where p.event_id = p_event;
  get diagnostics n_players = row_count;
  delete from private.orientation_tallies t where t.event_id = p_event;
  delete from private.orientation_pin_attempts a
    where a.user_id = any(members) or a.window_start <= clock_timestamp() - interval '5 minutes';
  get diagnostics n_pins = row_count;
  update private.orientation_events set phase = 'off', pin = null where id = p_event;
  removed := jsonb_build_object('players',n_players,'answers',n_answers,'results',n_results,'claimCodes',n_codes,
    'draws',n_draws,'staff',n_staff,'pinAttempts',n_pins,'storedStandings',n_tallies);
  insert into private.orientation_purges(event_id,actor,reason,removed) values(p_event,v_actor,btrim(p_reason),removed);
  return jsonb_build_object('state','purged','event',p_event,'title',e.title,'kind',e.kind,'removed',removed);
end $$;
revoke all on function public.admin_orientation_purge(uuid,text,text) from public, anon, authenticated, service_role;
grant execute on function public.admin_orientation_purge(uuid,text,text) to service_role;
