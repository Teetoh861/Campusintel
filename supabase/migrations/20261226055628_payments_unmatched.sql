-- supabase/migrations/20261226055628_payments_unmatched.sql — Payments Bachs has and we don't: the cases, and the daily check
-- that finds them. Switched off: nothing here runs until the daily check itself is released and switched on.
--   private.payment_day_checks  one row per Lagos day: how far that day's check got, and what it counted
--   private.payments_unmatched  one row per payment at Bachs that our records don't account for, until a person closes it
-- A check claims the day (claim_payment_day_check), hands over Bachs' payments a page at a time, newest first
-- (record_payment_day_page), and finishes (finish_payment_day_check). The database compares them; it never calls Bachs.
-- What always holds:
-- 1. After a page is recorded, every payment on it that holds money is in payment_fulfilments or is a case.
-- 2. The check gives no plan: it reads orders and payments and writes only cases, their alerts and its own run. Only
--    fulfil_payment records a payment or grants a plan.
-- 3. A case and its alert are written together, once: the same payment, seen again any day, adds nothing.
-- 4. A day is complete only when its pages came in order and reached the end of the window. A complete day never changes.
-- 5. A case is closed once, with a name and a reason; money we returned also needs our transfer reference and the
--    account's last four digits. A closed case never changes.
-- 6. No personal data: only ids, amounts, states and times are accepted, and a page with any other field is refused.
-- Additive only: no payment, order, refund, plan or existing alert changes.

-- ---------------------------------------------------------------------------
-- The switch (off) and how far back a check reads.
-- ---------------------------------------------------------------------------
create table private.payment_day_check_settings (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false,
  window_days integer not null default 30 check (window_days between 1 and 366)
);
insert into private.payment_day_check_settings default values;

-- ---------------------------------------------------------------------------
-- The daily run record. A lease stops two runs working on one day; a run that stops part way starts again from page 1.
-- ---------------------------------------------------------------------------
create table private.payment_day_checks (
  day date primary key,
  window_from timestamptz not null,
  attempts integer not null default 0 check (attempts >= 0),
  started_at timestamptz not null default clock_timestamp(),
  lease_token uuid,
  lease_until timestamptz,
  pages integer not null default 0 check (pages >= 0),
  -- The last page ended Bachs' list or went past window_from.
  reached_end boolean not null default false,
  payments_read integer not null default 0 check (payments_read >= 0),
  matched integer not null default 0 check (matched >= 0),
  unmatched integer not null default 0 check (unmatched >= 0),
  completed_at timestamptz,
  -- A short code, never Bachs' text.
  last_error text check (last_error ~ '^[a-z0-9_.:-]{1,60}$'),
  constraint payment_day_checks_lease_check check ((lease_token is null) = (lease_until is null)),
  constraint payment_day_checks_counts_check check (matched + unmatched <= payments_read),
  constraint payment_day_checks_complete_check check (completed_at is null
    or (reached_end and pages > 0 and lease_token is null and last_error is null))
);

create function private.payment_day_checks_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op <> 'UPDATE' or old.completed_at is not null then
    raise exception 'A daily payment check is never removed, and a complete one never changes' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger payment_day_checks_guard before update or delete on private.payment_day_checks
  for each row execute function private.payment_day_checks_guard();
create trigger payment_day_checks_no_truncate before truncate on private.payment_day_checks
  for each statement execute function private.payment_day_checks_guard();

-- ---------------------------------------------------------------------------
-- The cases.
--   no-order        money that names no order of ours
--   not-recorded    money that names one of our orders, and that we have no record of
--   amount-changed  a payment we recorded, for which Bachs now shows more than we recorded
--   stuck           a payment Bachs has been processing for over a day
--   unknown-status  a status we don't know, on a payment we have no record of
-- order_id has no foreign key on purpose: one would lock the order's row while a payment may be writing it. Orders are
-- never deleted, and the id is only ever kept after it is found.
-- ---------------------------------------------------------------------------
create table private.payments_unmatched (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('no-order', 'not-recorded', 'amount-changed', 'stuck', 'unknown-status')),
  provider text not null check (provider in ('bachs', 'fake')),
  provider_payment_id text not null check (provider_payment_id ~ '^[A-Za-z0-9_.:-]{1,128}$'),
  checkout_id text check (checkout_id ~ '^[A-Za-z0-9_.:-]{1,128}$'),
  provider_status text not null check (provider_status ~ '^[a-z_]{1,40}$'),
  order_id uuid,
  -- What Bachs shows as received (null: it didn't say), and what we had recorded for the same payment, if anything.
  amount_kobo bigint check (amount_kobo >= 0),
  recorded_kobo bigint check (recorded_kobo > 0),
  currency text check (currency ~ '^[A-Z]{3}$'),
  method text check (method ~ '^[a-z0-9_]{1,40}$'),
  payment_created_at timestamptz not null,
  payment_completed_at timestamptz,
  found_on date not null references private.payment_day_checks (day) on delete restrict,
  created_at timestamptz not null default clock_timestamp(),
  -- How it was closed: matched (now in our records), returned (we sent it back), returned-by-bachs, or nothing-due (our
  -- own test, or no money arrived after all).
  resolution text check (resolution in ('matched', 'returned', 'returned-by-bachs', 'nothing-due')),
  closed_by text check (char_length(btrim(closed_by)) between 1 and 120 and closed_by !~ '(@|[0-9]{7})'),
  close_reason text check (char_length(btrim(close_reason)) between 3 and 500 and close_reason !~ '(@|[0-9]{7})'),
  manual_reference text check (char_length(btrim(manual_reference)) between 1 and 128 and manual_reference !~ '@'),
  manual_account_last4 text check (manual_account_last4 ~ '^[0-9]{4}$'),
  closed_at timestamptz,
  constraint payments_unmatched_closed_check check ((closed_at is null) = (resolution is null)
    and (closed_at is null) = (closed_by is null) and (closed_at is null) = (close_reason is null)),
  constraint payments_unmatched_returned_check check (
    (resolution is not distinct from 'returned') = (manual_reference is not null)
    and (resolution is not distinct from 'returned') = (manual_account_last4 is not null)),
  constraint payments_unmatched_recorded_check check ((kind = 'amount-changed') = (recorded_kobo is not null))
);
-- One case per payment and kind; a different amount is a new case, so money added after a case was closed is not missed.
create unique index payments_unmatched_once on private.payments_unmatched
  (provider, provider_payment_id, kind, coalesce(amount_kobo, -1));
create index payments_unmatched_open_idx on private.payments_unmatched (created_at) where closed_at is null;

create function private.payments_unmatched_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op <> 'UPDATE' or old.closed_at is not null
      or (new.id, new.kind, new.provider, new.provider_payment_id, new.checkout_id, new.provider_status, new.order_id,
          new.amount_kobo, new.recorded_kobo, new.currency, new.method, new.payment_created_at, new.payment_completed_at,
          new.found_on, new.created_at)
        is distinct from (old.id, old.kind, old.provider, old.provider_payment_id, old.checkout_id, old.provider_status,
          old.order_id, old.amount_kobo, old.recorded_kobo, old.currency, old.method, old.payment_created_at,
          old.payment_completed_at, old.found_on, old.created_at) then
    raise exception 'An unmatched payment is only ever closed, once' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger payments_unmatched_guard before update or delete on private.payments_unmatched
  for each row execute function private.payments_unmatched_guard();
create trigger payments_unmatched_no_truncate before truncate on private.payments_unmatched
  for each statement execute function private.payments_unmatched_guard();

alter table private.payment_day_check_settings enable row level security;
alter table private.payment_day_checks enable row level security;
alter table private.payments_unmatched enable row level security;
revoke all on table private.payment_day_check_settings, private.payment_day_checks, private.payments_unmatched
  from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- One alert per case, of a new kind that names no order: the case may have none. No app can read it yet, and none is given
-- it: claim_payment_alerts returns only the kinds its caller names (20261225130000).
-- ---------------------------------------------------------------------------
alter table private.payment_alerts
  drop constraint payment_alerts_kind_check,
  add constraint payment_alerts_kind_check check (kind in ('refund-failed', 'refund-needs-person', 'refund-conflict',
    'payment-unfulfilled', 'payment-duplicate', 'payment-extra', 'payment-overpaid', 'payment-amount-mismatch',
    'payment-unmatched')),
  alter column order_id drop not null,
  add constraint payment_alerts_order_check check ((order_id is null) = (kind = 'payment-unmatched'));

-- ---------------------------------------------------------------------------
-- Claim today's check (service role). One complete check a Lagos day, from 07:00. Answers: off, not-due, done, busy
-- (another run holds it), or claimed with the day and how far back to read. The lease lasts two minutes.
-- Only the owner/test connection can choose p_now; the public function always reads the clock.
-- ---------------------------------------------------------------------------
create function private.claim_payment_day_check_at(p_lease_token uuid, p_now timestamptz) returns jsonb
language plpgsql set search_path = '' set lock_timeout = '1s' as $$
declare s private.payment_day_check_settings; r private.payment_day_checks; v_local timestamp; v_day date; v_from timestamptz;
begin
  if p_lease_token is null or p_now is null then raise exception 'Invalid daily check claim' using errcode = '22023'; end if;
  select * into strict s from private.payment_day_check_settings;
  if not s.enabled then return jsonb_build_object('state', 'off'); end if;
  v_local := p_now at time zone 'Africa/Lagos';
  v_day := v_local::date;
  if v_local::time < time '07:00' then return jsonb_build_object('state', 'not-due'); end if;
  v_from := p_now - make_interval(days => s.window_days);
  insert into private.payment_day_checks (day, window_from) values (v_day, v_from) on conflict (day) do nothing;
  select * into r from private.payment_day_checks where day = v_day for update;
  if r.completed_at is not null then return jsonb_build_object('state', 'done', 'day', v_day); end if;
  if r.lease_until > clock_timestamp() then return jsonb_build_object('state', 'busy', 'day', v_day); end if;
  update private.payment_day_checks set window_from = v_from, attempts = r.attempts + 1, started_at = clock_timestamp(),
      lease_token = p_lease_token, lease_until = clock_timestamp() + interval '2 minutes', pages = 0, reached_end = false,
      payments_read = 0, matched = 0, unmatched = 0
    where day = v_day;
  return jsonb_build_object('state', 'claimed', 'day', v_day, 'window_from', v_from);
end;
$$;

create function public.claim_payment_day_check(p_lease_token uuid) returns jsonb
language sql security definer set search_path = '' as $$
  select private.claim_payment_day_check_at(p_lease_token, clock_timestamp());
$$;

-- ---------------------------------------------------------------------------
-- One page of Bachs' payments, newest first (service role, the run that holds the lease). p_payments: up to 100 objects of
--   payment_id, status, created_at, and when Bachs gives them reference (our order id, or null when it isn't one),
--   checkout_id, amount_kobo (received), currency, method, completed_at.
-- Any other field refuses the page, so a name or an email address can never arrive here. The page is compared and stored
-- in one transaction, or not at all. The caller first has unconfirmed orders verified the usual way (verifyOrder), so what
-- is still missing here is a case. Answers: off, lease-lost, out-of-order (with the page expected), or recorded.
-- ---------------------------------------------------------------------------
create function public.record_payment_day_page(p_day date, p_lease_token uuid, p_provider text, p_page integer,
  p_has_more boolean, p_payments jsonb) returns jsonb
language plpgsql security definer set search_path = '' set lock_timeout = '1s' as $$
declare r private.payment_day_checks; v_now timestamptz; v_read integer; v_matched integer; v_unmatched integer;
  v_new integer; v_oldest timestamptz; v_end boolean;
begin
  if p_day is null or p_lease_token is null or p_provider is null or p_provider not in ('bachs', 'fake')
      or p_page is null or p_page < 1 or p_has_more is null or p_payments is null or jsonb_typeof(p_payments) <> 'array'
      or jsonb_array_length(p_payments) > 100 or (p_has_more and jsonb_array_length(p_payments) = 0) then
    raise exception 'Invalid payments page' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(p_payments) e where jsonb_typeof(e) <> 'object') then
    raise exception 'Invalid payment on the page' using errcode = '22023';
  end if;
  -- The field is not named in the error: it could be anything.
  if exists (select 1 from jsonb_array_elements(p_payments) e cross join lateral jsonb_object_keys(e) k
      where k not in ('payment_id', 'reference', 'checkout_id', 'status', 'amount_kobo', 'currency', 'method', 'created_at',
        'completed_at')) then
    raise exception 'A payment on the page has a field that is not kept' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_to_recordset(p_payments) as x(payment_id text, checkout_id text, status text,
        amount_kobo bigint, currency text, method text, created_at timestamptz)
      where x.payment_id is null or x.payment_id !~ '^[A-Za-z0-9_.:-]{1,128}$' or x.checkout_id !~ '^[A-Za-z0-9_.:-]{1,128}$'
        or x.status is null or x.status !~ '^[a-z_]{1,40}$' or x.amount_kobo < 0 or x.currency !~ '^[A-Z]{3}$'
        or x.method !~ '^[a-z0-9_]{1,40}$' or x.created_at is null) then
    raise exception 'Invalid payment on the page' using errcode = '22023';
  end if;
  if not (select s.enabled from private.payment_day_check_settings s) then return jsonb_build_object('state', 'off'); end if;
  select * into r from private.payment_day_checks where day = p_day for update;
  v_now := clock_timestamp();
  if r.day is null or r.completed_at is not null or r.lease_token is distinct from p_lease_token or r.lease_until <= v_now then
    return jsonb_build_object('state', 'lease-lost');
  end if;
  if p_page <> r.pages + 1 then return jsonb_build_object('state', 'out-of-order', 'next_page', r.pages + 1); end if;

  with seen as materialized (
    select x.*, o.id as order_id, f.amount_kobo as recorded_kobo, m.money,
      case when m.money and f.id is null then case when o.id is null then 'no-order' else 'not-recorded' end
        when m.money and x.amount_kobo > f.amount_kobo then 'amount-changed'
        when f.id is not null then null
        when x.status = 'processing' then case when x.created_at < v_now - interval '1 day' then 'stuck' end
        -- No money, or all of it already sent back.
        when x.status in ('created', 'open', 'incomplete', 'failed', 'expired', 'cancelled', 'refunded', 'auto_refunded')
          then null
        when not m.money then 'unknown-status' end as kind
    from jsonb_to_recordset(p_payments) as x(payment_id text, reference uuid, checkout_id text, status text,
        amount_kobo bigint, currency text, method text, created_at timestamptz, completed_at timestamptz)
      cross join lateral (select x.status in ('succeeded', 'accepted', 'overpaid', 'underpaid', 'partially_refunded')
        as money) m
      left join private.payment_orders o on o.id = x.reference and o.provider = p_provider
      left join private.payment_fulfilments f on f.provider = p_provider and f.provider_payment_id = x.payment_id
  ), added as (
    insert into private.payments_unmatched (kind, provider, provider_payment_id, checkout_id, provider_status, order_id,
        amount_kobo, recorded_kobo, currency, method, payment_created_at, payment_completed_at, found_on)
      select s.kind, p_provider, s.payment_id, s.checkout_id, s.status, s.order_id, s.amount_kobo,
        case when s.kind = 'amount-changed' then s.recorded_kobo end, s.currency, s.method, s.created_at, s.completed_at, p_day
      from seen s where s.kind is not null
      on conflict do nothing
      returning id
  ), alerted as (
    insert into private.payment_alerts (alert_key, kind)
      select 'payment-unmatched:' || a.id, 'payment-unmatched' from added a
  )
  select count(*), count(*) filter (where s.money and s.kind is null), count(*) filter (where s.kind is not null),
      min(s.created_at), (select count(*) from added)
    into v_read, v_matched, v_unmatched, v_oldest, v_new
    from seen s;
  v_end := not p_has_more or v_oldest < r.window_from;
  update private.payment_day_checks set pages = p_page, reached_end = r.reached_end or v_end,
      payments_read = r.payments_read + v_read, matched = r.matched + v_matched, unmatched = r.unmatched + v_unmatched
    where day = p_day;
  return jsonb_build_object('state', 'recorded', 'read', v_read, 'matched', v_matched, 'unmatched', v_unmatched,
    'new_cases', v_new, 'reached_end', r.reached_end or v_end);
end;
$$;

-- ---------------------------------------------------------------------------
-- Finish the day (service role, the run that holds the lease). Complete only when the whole window was read and nothing
-- went wrong; otherwise the lease is released and a later run starts the day again.
-- ---------------------------------------------------------------------------
create function public.finish_payment_day_check(p_day date, p_lease_token uuid, p_error text default null) returns jsonb
language plpgsql security definer set search_path = '' set lock_timeout = '1s' as $$
declare r private.payment_day_checks; v_complete boolean;
begin
  if p_day is null or p_lease_token is null or p_error !~ '^[a-z0-9_.:-]{1,60}$' then
    raise exception 'Invalid daily check result' using errcode = '22023';
  end if;
  select * into r from private.payment_day_checks where day = p_day for update;
  if r.day is null or r.completed_at is not null or r.lease_token is distinct from p_lease_token
      or r.lease_until <= clock_timestamp() then
    return jsonb_build_object('state', 'lease-lost');
  end if;
  v_complete := p_error is null and r.reached_end;
  update private.payment_day_checks set lease_token = null, lease_until = null,
      completed_at = case when v_complete then clock_timestamp() end,
      last_error = case when not v_complete then coalesce(p_error, 'window-not-read') end
    where day = p_day;
  return jsonb_build_object('state', case when v_complete then 'complete' else 'incomplete' end, 'pages', r.pages,
    'read', r.payments_read, 'matched', r.matched, 'unmatched', r.unmatched);
end;
$$;

-- Whether our records now hold a case's payment, for at least what Bachs shows.
create function private.unmatched_payment_recorded(p_case private.payments_unmatched) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from private.payment_fulfilments f where f.provider = p_case.provider
    and f.provider_payment_id = p_case.provider_payment_id and f.amount_kobo >= coalesce(p_case.amount_kobo, 0));
$$;

-- ---------------------------------------------------------------------------
-- The operator's list: open cases, oldest first, or the 50 closed last. recorded_now says the payment has since been
-- recorded in full, so the case can be closed as matched.
-- ---------------------------------------------------------------------------
create function public.admin_unmatched_payments(p_state text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_state is null or p_state not in ('open', 'closed') then
    raise exception 'Open or closed required' using errcode = '22023';
  end if;
  return jsonb_build_object(
    'daily_check', (select case when s.enabled then 'on' else 'off' end from private.payment_day_check_settings s),
    'last_complete_day', (select max(d.day) from private.payment_day_checks d where d.completed_at is not null),
    'open_cases', (select count(*) from private.payments_unmatched u where u.closed_at is null),
    p_state, coalesce((select jsonb_agg(jsonb_build_object('case_id', u.id, 'kind', u.kind, 'provider', u.provider,
        'provider_payment_id', u.provider_payment_id, 'checkout_id', u.checkout_id, 'provider_status', u.provider_status,
        'order_id', u.order_id, 'amount_kobo', u.amount_kobo, 'recorded_kobo', u.recorded_kobo, 'currency', u.currency,
        'method', u.method, 'paid_at', u.payment_completed_at, 'found_on', u.found_on)
        || case when p_state = 'closed' then jsonb_build_object('closed_as', u.resolution, 'closed_by', u.closed_by,
            'closed_at', u.closed_at, 'reason', u.close_reason, 'manual_reference', u.manual_reference,
            'account_last4', u.manual_account_last4)
          else jsonb_build_object('recorded_now', u.recorded_now) end
        order by u.place)
      from (select c.*, private.unmatched_payment_recorded(c) as recorded_now,
          row_number() over (order by c.closed_at desc, c.created_at, c.id) as place
        from private.payments_unmatched c where (c.closed_at is null) = (p_state = 'open')
        order by place limit case when p_state = 'closed' then 50 end) u), '[]'::jsonb));
end;
$$;

-- ---------------------------------------------------------------------------
-- Close one case (service role, the operator's command). Closing it again the same way changes nothing and answers with the
-- first closing; another way is refused. Matched is refused until our records hold the payment, in full.
-- ---------------------------------------------------------------------------
create function public.admin_close_unmatched_payment(p_case_id uuid, p_resolution text, p_manual_reference text,
  p_account_last4 text, p_actor text, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u private.payments_unmatched;
begin
  perform private.require_operator_note(p_actor, p_reason);
  if p_actor ~ '(@|[0-9]{7})' or p_reason ~ '(@|[0-9]{7})' then
    raise exception 'Leave email addresses and long numbers out of the name and reason' using errcode = '22023';
  end if;
  if p_case_id is null or p_resolution is null
      or p_resolution not in ('matched', 'returned', 'returned-by-bachs', 'nothing-due') then
    raise exception 'A case and how it is closed are required' using errcode = '22023';
  end if;
  if p_resolution = 'returned' and (p_manual_reference is null or char_length(btrim(p_manual_reference)) not between 1 and 128
      or p_manual_reference ~ '@' or p_account_last4 is null or p_account_last4 !~ '^[0-9]{4}$') then
    raise exception 'Returned needs our transfer reference and the account''s last four digits' using errcode = '22023';
  end if;
  if p_resolution <> 'returned' and (p_manual_reference is not null or p_account_last4 is not null) then
    raise exception 'A transfer reference and account digits are for returned only' using errcode = '22023';
  end if;
  select * into u from private.payments_unmatched where id = p_case_id for update;
  if u.id is null then return jsonb_build_object('state', 'not-found'); end if;
  if u.closed_at is not null then
    return jsonb_build_object('state', case when u.resolution = p_resolution
        and u.manual_reference is not distinct from btrim(p_manual_reference)
        and u.manual_account_last4 is not distinct from p_account_last4 then 'unchanged' else 'already-closed' end,
      'case_id', u.id, 'closed_as', u.resolution, 'closed_by', u.closed_by, 'closed_at', u.closed_at);
  end if;
  if p_resolution = 'matched' and not private.unmatched_payment_recorded(u) then
    return jsonb_build_object('state', 'not-recorded', 'case_id', u.id);
  end if;
  update private.payments_unmatched set resolution = p_resolution, closed_by = btrim(p_actor), close_reason = btrim(p_reason),
      manual_reference = btrim(p_manual_reference), manual_account_last4 = p_account_last4, closed_at = clock_timestamp()
    where id = u.id returning * into u;
  perform private.log_entitlement_event(null, null, 'payment.unmatched-closed', left('operator:' || btrim(p_actor), 120),
    jsonb_build_object('case_id', u.id, 'closed_as', u.resolution, 'reason', u.close_reason));
  return jsonb_build_object('state', 'closed', 'case_id', u.id, 'closed_as', u.resolution, 'closed_by', u.closed_by,
    'closed_at', u.closed_at);
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges: the server and the operators' secret key only, through these functions. No API role reaches a table.
-- ---------------------------------------------------------------------------
revoke all on function private.payment_day_checks_guard(), private.payments_unmatched_guard(),
  private.claim_payment_day_check_at(uuid, timestamptz),
  private.unmatched_payment_recorded(private.payments_unmatched), public.claim_payment_day_check(uuid),
  public.record_payment_day_page(date, uuid, text, integer, boolean, jsonb),
  public.finish_payment_day_check(date, uuid, text), public.admin_unmatched_payments(text),
  public.admin_close_unmatched_payment(uuid, text, text, text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.claim_payment_day_check(uuid),
  public.record_payment_day_page(date, uuid, text, integer, boolean, jsonb),
  public.finish_payment_day_check(date, uuid, text), public.admin_unmatched_payments(text),
  public.admin_close_unmatched_payment(uuid, text, text, text, text, text) to service_role;

comment on table private.payment_day_checks is
  'The daily check of Bachs against our records: one row per Lagos day. Complete only when the whole window was read.';
comment on table private.payments_unmatched is
  'Payments at Bachs that our records do not account for. Ids, amounts, states and times only: never a name, an email address or a full account number. Closed once, by a person.';
comment on function public.record_payment_day_page(date, uuid, text, integer, boolean, jsonb) is
  'Service role, the daily check. Compares one page of Bachs'' payments with our records and stores a case and an alert for each payment they do not account for. Never records a payment or gives a plan.';
comment on function public.admin_close_unmatched_payment(uuid, text, text, text, text, text) is
  'Service role, the operator''s command. Closes one unmatched payment, once, with a name and a reason; returned also needs our transfer reference and the account''s last four digits.';
