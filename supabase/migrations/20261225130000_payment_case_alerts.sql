-- supabase/migrations/20261225130000_payment_case_alerts.sql — Tell the team about payments that need a person.
-- Until now only refunds sent alerts (20261213100000). A payment recorded without a plan, or for more than Bachs asked
-- for, was listed by payments-health and nobody was told. Each of these now queues one alert:
--   payment-unfulfilled  paid after the semester ended, or after the account was deleted: no plan was given
--   payment-duplicate    the semester already had a plan from another order: no second plan was given
--   payment-extra        another payment on an order that already had one: no second plan was given
--   payment-overpaid     the plan was given, and more arrived than Bachs asked for
--   payment-amount-mismatch  less than the price arrived, or another currency: no plan was given
-- The 5-minute reconcile job queues them by reading what is already recorded (queue_payment_case_alerts), then sends
-- them as it sends refund alerts. Nothing changes where payments are recorded: no trigger on the payment tables, and
-- fulfil_payment and the webhook are as they were.
-- Only cases recorded after this migration are alerted. Older ones stay listed by payments-health.
-- The app and this migration can be released, or the app rolled back, in either order: claim_payment_alerts as an older app
-- calls it only ever returns the three refund kinds, and this app asks for the new kinds only once the queue has answered.
-- Additive only: no payment, order, refund or existing alert changes.

-- ---------------------------------------------------------------------------
-- The alert kinds of 20261213100000, with the five payment cases.
-- ---------------------------------------------------------------------------
alter table private.payment_alerts
  drop constraint payment_alerts_kind_check,
  add constraint payment_alerts_kind_check check (kind in ('refund-failed', 'refund-needs-person', 'refund-conflict',
    'payment-unfulfilled', 'payment-duplicate', 'payment-extra', 'payment-overpaid', 'payment-amount-mismatch'));

-- ---------------------------------------------------------------------------
-- When these alerts began: the moment this migration ran. One row, which nothing updates.
-- ---------------------------------------------------------------------------
create table private.payment_case_alerts_start (
  singleton boolean primary key default true check (singleton),
  starts_at timestamptz not null default clock_timestamp()
);
insert into private.payment_case_alerts_start default values;
alter table private.payment_case_alerts_start enable row level security;
revoke all on table private.payment_case_alerts_start from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Queue one alert for each case that has none yet (service role, the reconcile job), and answer how many were added.
-- A case is one recorded payment, and its alert_key names the kind and that payment, so a later run, two runs at once
-- or an alert already sent adds nothing. Every payment since the start is read each time, so one that commits late is
-- never missed. An alert names the order, so adding it holds that order's row for a moment: an order another payment
-- call is writing is left for the next run, and this never waits for a payment. At most 100 a run.
-- ---------------------------------------------------------------------------
create function public.queue_payment_case_alerts() returns integer
language plpgsql security definer set search_path = '' set lock_timeout = '1s' as $$
declare v_queued integer;
begin
  with due as (
    select k.kind, f.id as payment_id, o.id as order_id
    from private.payment_fulfilments f
      join private.payment_orders o on o.id = f.order_id
      cross join lateral (select case f.outcome
        when 'unfulfilled' then 'payment-unfulfilled'
        when 'paid-duplicate' then 'payment-duplicate'
        when 'extra-payment' then 'payment-extra'
        when 'amount-mismatch' then 'payment-amount-mismatch'
        -- The rule payments-health lists an excess by: more than Bachs asked for, its processing fee included.
        when 'fulfilled' then
          case when (private.payment_fee_and_excess(o, f)).excess_kobo > 0 then 'payment-overpaid' end
        end as kind) k
    where f.created_at > (select s.starts_at from private.payment_case_alerts_start s) and k.kind is not null
      and not exists (select 1 from private.payment_alerts a where a.alert_key = k.kind || ':' || f.id)
    order by f.created_at, f.id
    limit 100
    for key share of o skip locked)
  insert into private.payment_alerts (alert_key, kind, order_id)
    select d.kind || ':' || d.payment_id, d.kind, d.order_id from due d
    on conflict (alert_key) do nothing;
  get diagnostics v_queued = row_count;
  return v_queued;
end;
$$;

-- ---------------------------------------------------------------------------
-- Claiming, by kind. claim_payment_alerts of 20261213100000 with the kinds the caller can read: only those are leased, so
-- no caller is handed, or held up by, an alert it doesn't know. Kinds this database doesn't know match nothing.
-- p_kinds has no default: with one, a call without it could mean either function.
-- ---------------------------------------------------------------------------
create function public.claim_payment_alerts(p_limit integer, p_lease_token uuid, p_kinds text[])
returns table (alert_id uuid, kind text, order_id uuid, refund_id uuid, attempts integer)
language plpgsql security definer set search_path = '' as $$
begin
  if p_limit is null or p_limit not between 1 and 20 or p_lease_token is null or coalesce(cardinality(p_kinds), 0) = 0 then
    raise exception 'Invalid alert claim' using errcode = '22023';
  end if;
  return query
    with due as (
      select a.id from private.payment_alerts a
      where a.sent_at is null and a.next_try_at <= clock_timestamp() and a.kind = any (p_kinds)
        and (a.lease_until is null or a.lease_until <= clock_timestamp())
      order by a.next_try_at, a.created_at, a.id limit p_limit
      for update skip locked)
    update private.payment_alerts a set lease_token = p_lease_token,
        lease_until = clock_timestamp() + interval '2 minutes', attempts = a.attempts + 1
      from due where a.id = due.id
      returning a.id, a.kind, a.order_id, a.refund_id, a.attempts;
end;
$$;

-- The call every app released before this migration makes. It returns the three refund kinds and never any other: those
-- apps refuse an answer with a kind they don't know. Never add a kind here.
create or replace function public.claim_payment_alerts(p_limit integer, p_lease_token uuid)
returns table (alert_id uuid, kind text, order_id uuid, refund_id uuid, attempts integer)
language sql security definer set search_path = '' as $$
  select c.alert_id, c.kind, c.order_id, c.refund_id, c.attempts
    from public.claim_payment_alerts(p_limit, p_lease_token,
      array['refund-failed', 'refund-needs-person', 'refund-conflict']) c;
$$;

-- The two-argument claim keeps the grants it had.
revoke all on function public.queue_payment_case_alerts(), public.claim_payment_alerts(integer, uuid, text[])
  from public, anon, authenticated, service_role;
grant execute on function public.queue_payment_case_alerts(), public.claim_payment_alerts(integer, uuid, text[])
  to service_role;

comment on function public.queue_payment_case_alerts() is
  'Service role, the reconcile job. Queues one alert per recorded payment that gave no plan (unfulfilled, a duplicate, an extra payment or the wrong amount) or was overpaid, for payments recorded since 20261225130000. Reads payments and orders only; repeating it adds nothing.';
comment on function public.claim_payment_alerts(integer, uuid) is
  'Service role, for apps released before 20261225130000. Leases due refund alerts only: never another kind.';
comment on function public.claim_payment_alerts(integer, uuid, text[]) is
  'Service role, the reconcile job. Leases due alerts of the kinds the caller names, and no others.';
comment on table private.payment_case_alerts_start is
  'When payment case alerts began (20261225130000). Payments recorded before it are listed by payments-health and never alerted.';
