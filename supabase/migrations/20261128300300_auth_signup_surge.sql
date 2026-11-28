-- Sign-up surge: during a window set here by the operator (scripts/entitlements/ops.cjs signup-surge), the
-- per-network allowances for sign-up, confirmation and sign-in rise, because one venue network or one mobile
-- carrier address can carry a whole hall of students. Per-account allowances never change, every other action keeps
-- its normal allowance, and outside a window nothing changes. The app keeps sending the normal policy; the database
-- substitutes the raised network allowance itself, so the values below are the only ones a window can apply.
--
--   action               normal network allowance   during a window   (same rolling period)
--   LOGIN                30 per 5 minutes           300 per 5 minutes
--   REGISTER             20 per hour                600 per hour
--   RESEND_CONFIRMATION  20 per hour                300 per hour
--   CONFIRM_EMAIL        20 per 15 minutes          400 per 15 minutes

create table private.auth_surge_windows (
  id bigint generated always as identity primary key,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  set_by text not null,
  reason text not null,
  created_at timestamptz not null default clock_timestamp(),
  ended_at timestamptz,
  ended_by text,
  end_reason text,
  check (ends_at > starts_at and ends_at - starts_at <= interval '12 hours'),
  check ((ended_at is null) = (ended_by is null) and (ended_at is null) = (end_reason is null))
);
create index auth_surge_windows_period on private.auth_surge_windows(ends_at, starts_at);
alter table private.auth_surge_windows enable row level security;
revoke all on table private.auth_surge_windows from public, anon, authenticated, service_role;
revoke all on sequence private.auth_surge_windows_id_seq from public, anon, authenticated, service_role;

create function private.auth_surge_active(p_at timestamptz) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.auth_surge_windows w
    where w.starts_at <= p_at and p_at < w.ends_at and (w.ended_at is null or p_at < w.ended_at));
$$;
revoke all on function private.auth_surge_active(timestamptz) from public, anon, authenticated, service_role;

-- The raised network allowance for an action during a window, or null when the action is never raised.
create function private.auth_surge_origin_limit(p_action text) returns integer
language sql immutable security definer set search_path = '' as $$
  select case p_action when 'LOGIN' then 300 when 'REGISTER' then 600
    when 'RESEND_CONFIRMATION' then 300 when 'CONFIRM_EMAIL' then 400 else null end;
$$;
revoke all on function private.auth_surge_origin_limit(text) from public, anon, authenticated, service_role;

-- The limiter of 20261016130000, unchanged except for the network allowance during a window.
create or replace function public.consume_auth_rate_limit(
  p_action text, p_account text, p_origin text,
  p_account_limit integer, p_account_window integer,
  p_origin_limit integer, p_origin_window integer
) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v_now timestamptz;
  v_account_count integer;
  v_origin_count integer;
  v_origin_limit integer;
  v_expected integer[];
begin
  v_expected := case p_action
    when 'LOGIN' then array[20,900,30,300]
    when 'REGISTER' then array[3,3600,20,3600]
    when 'RESEND_CONFIRMATION' then array[3,3600,20,3600]
    when 'PASSWORD_RESET_REQUEST' then array[3,3600,20,3600]
    when 'PASSWORD_RESET_SUBMIT' then array[5,900,20,900]
    when 'ACCOUNT_DELETION' then array[5,900,20,900]
    when 'CONFIRM_EMAIL' then array[5,900,20,900]
    else null end;
  if v_expected is null or p_account is null or p_origin is null
    or p_account !~ '^[a-f0-9]{64}$' or p_origin !~ '^[a-f0-9]{64}$'
    or array[p_account_limit,p_account_window,p_origin_limit,p_origin_window] is distinct from v_expected
  then raise exception using errcode = '22023', message = 'Invalid auth rate-limit arguments'; end if;

  -- Every call locks account then origin. Kind is part of the lock namespace, so no cycles.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_action || ':account:' || p_account, 0));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_action || ':origin:' || p_origin, 1));
  v_now := pg_catalog.clock_timestamp();
  v_origin_limit := p_origin_limit;
  if private.auth_surge_origin_limit(p_action) is not null and private.auth_surge_active(v_now) then
    v_origin_limit := private.auth_surge_origin_limit(p_action);
  end if;
  -- Maximum window is one hour. Opportunistic cleanup bounds retention without a new scheduler.
  -- SKIP LOCKED avoids cleanup deadlocks across unrelated concurrent buckets.
  delete from public.auth_rate_limit_events where id in (
    select id from public.auth_rate_limit_events
    where created_at <= v_now - interval '1 hour'
    for update skip locked
  );
  select count(*) into v_account_count from public.auth_rate_limit_events
    where action = p_action and kind = 'account' and bucket = p_account
      and created_at > v_now - pg_catalog.make_interval(secs => p_account_window);
  select count(*) into v_origin_count from public.auth_rate_limit_events
    where action = p_action and kind = 'origin' and bucket = p_origin
      and created_at > v_now - pg_catalog.make_interval(secs => p_origin_window);

  -- Charge each bucket that still has capacity even when its partner is exhausted:
  -- repeated attempts at one exhausted account must not bypass the origin limit.
  if v_account_count < p_account_limit then
    insert into public.auth_rate_limit_events(action,kind,bucket,created_at)
      values(p_action,'account',p_account,v_now);
  end if;
  if v_origin_count < v_origin_limit then
    insert into public.auth_rate_limit_events(action,kind,bucket,created_at)
      values(p_action,'origin',p_origin,v_now);
  end if;
  return v_account_count < p_account_limit and v_origin_count < v_origin_limit;
end;
$$;

-- Operator commands (secret key only). A window lasts at most 12 hours and cannot be set in the past.
create function public.admin_set_auth_surge(p_starts_at timestamptz, p_ends_at timestamptz, p_actor text, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_now timestamptz := clock_timestamp(); v_row private.auth_surge_windows;
begin
  perform private.require_operator_note(p_actor, p_reason);
  if p_starts_at is null or p_ends_at is null or p_ends_at <= p_starts_at
    or p_ends_at - p_starts_at > interval '12 hours' or p_ends_at <= v_now or p_starts_at > v_now + interval '60 days' then
    raise exception 'A window must end after it starts, last at most 12 hours, end in the future and start within 60 days'
      using errcode = '22023';
  end if;
  insert into private.auth_surge_windows(starts_at, ends_at, set_by, reason)
    values (p_starts_at, p_ends_at, left('operator:' || btrim(p_actor), 120), btrim(p_reason)) returning * into v_row;
  return jsonb_build_object('state','set','id',v_row.id,'starts_at',v_row.starts_at,'ends_at',v_row.ends_at,
    'active_now',private.auth_surge_active(v_now));
end $$;

create function public.admin_end_auth_surge(p_actor text, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_now timestamptz := clock_timestamp(); v_count integer;
begin
  perform private.require_operator_note(p_actor, p_reason);
  update private.auth_surge_windows set ended_at = v_now, ended_by = left('operator:' || btrim(p_actor), 120),
    end_reason = btrim(p_reason)
    where ended_at is null and ends_at > v_now;
  get diagnostics v_count = row_count;
  return jsonb_build_object('state','ended','windows_ended',v_count,'active_now',private.auth_surge_active(v_now));
end $$;

create function public.admin_auth_surge_status() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('active_now', private.auth_surge_active(clock_timestamp()),
    'raised_network_allowances', jsonb_build_object('LOGIN','300 per 5 minutes','REGISTER','600 per hour',
      'RESEND_CONFIRMATION','300 per hour','CONFIRM_EMAIL','400 per 15 minutes'),
    'windows', coalesce((select jsonb_agg(jsonb_build_object('id',w.id,'starts_at',w.starts_at,'ends_at',w.ends_at,
        'set_by',w.set_by,'reason',w.reason,'ended_at',w.ended_at,'ended_by',w.ended_by) order by w.starts_at)
      from private.auth_surge_windows w where w.ends_at > clock_timestamp() - interval '7 days'), '[]'::jsonb));
$$;

revoke all on function public.admin_set_auth_surge(timestamptz,timestamptz,text,text),
  public.admin_end_auth_surge(text,text), public.admin_auth_surge_status() from public, anon, authenticated, service_role;
grant execute on function public.admin_set_auth_surge(timestamptz,timestamptz,text,text),
  public.admin_end_auth_surge(text,text), public.admin_auth_surge_status() to service_role;
