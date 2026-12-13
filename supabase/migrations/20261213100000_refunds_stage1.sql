-- supabase/migrations/20261213100000_refunds_stage1.sql — Refunds stage 1.
-- 1. A card refund Bachs can't make is paid by hand, once a person has routed it there: Bachs said the card can't take
--    it before ever being asked (is_refundable false, read by the command that has just created the payment's first
--    refund), or Bachs refused or failed it. The route is decided once, under the refund lock, so a refund sent to Bachs
--    never goes by hand and a by-hand refund is never sent. Paying it needs an approver other than the operator.
-- 2. Bachs accepting a refund is recorded ('accepted'), and so are its refusal's status, code and words (cleaned: no
--    email address, control character or long number), so the student can be told where their money is.
-- 3. Bachs reporting on a refund we never sent it, contradicting a final one, or refunding our payment for someone else
--    changes nothing: the order is flagged refund-conflict and one alert is queued.
-- 4. Alerts: one row per event in private.payment_alerts, written in the same transaction as the refund event. The
--    5-minute reconcile job sends them (lib/payments/alerts.ts); unsent ones are listed by payments-health.
-- 5. The student's refund (get_my_payment_order and get_my_entitlement's receipts gain `refund`): to-card, to-account,
--    delayed or refunded, with the refund's own amount and the day it was paid. Never Bachs' words, the approver, our
--    reference or account digits.
-- Additive only: new columns have no default, so no row is rewritten, and no existing order or refund changes.
-- record_refund_result gains arguments, all defaulted, so the app from before this migration keeps calling it.

-- ---------------------------------------------------------------------------
-- Refund columns. Null route: not decided yet, which covers every refund made before this migration.
-- ---------------------------------------------------------------------------
alter table private.payment_refunds
  add column route text check (route in ('bachs', 'by-hand')),
  add column by_hand_reason text check (by_hand_reason in ('not-refundable', 'bachs-refused')),
  add column provider_accepted_at timestamptz,
  add column provider_error_status smallint check (provider_error_status between 400 and 499),
  add column provider_error_code text check (provider_error_code ~ '^[A-Za-z0-9_.:-]{1,80}$'),
  add column provider_error_message text check (char_length(provider_error_message) between 1 and 200
    and provider_error_message !~ '[@[:cntrl:]]' and provider_error_message !~ '[0-9]{7}'),
  add column approved_by text check (char_length(btrim(approved_by)) between 1 and 120),
  add constraint payment_refunds_route_reason_check check ((route is not distinct from 'by-hand') = (by_hand_reason is not null)),
  -- Only a refund paid by hand names an approver, and never the operator who recorded it.
  add constraint payment_refunds_approver_check check (approved_by is null
    or (manual_reference is not null and lower(btrim(approved_by)) <> lower(settled_by)));

-- payment_orders_flags_check of 20261212120000 with refund-conflict.
alter table private.payment_orders drop constraint payment_orders_flags_check;
alter table private.payment_orders add constraint payment_orders_flags_check check (flags <@ array['selection-changed',
  'overpaid', 'account-deletion', 'extra-payment', 'account-deleted', 'term-ended', 'promo-reused', 'refund-conflict']);

-- ---------------------------------------------------------------------------
-- Alerts for the team: one row per event (its key), sent at most once. Kind and ids only: no name, email, amount or
-- bank detail. A lease stops two senders taking the same row; a failed send waits 5 minutes per attempt, at most 1 hour.
-- ---------------------------------------------------------------------------
create table private.payment_alerts (
  id uuid primary key default gen_random_uuid(),
  alert_key text not null unique check (alert_key ~ '^[a-z-]{1,40}:[A-Za-z0-9_.:-]{1,160}$'),
  kind text not null check (kind in ('refund-failed', 'refund-needs-person', 'refund-conflict')),
  order_id uuid not null references private.payment_orders (id) on delete restrict,
  refund_id uuid references private.payment_refunds (id) on delete restrict,
  created_at timestamptz not null default clock_timestamp(),
  attempts integer not null default 0 check (attempts >= 0),
  next_try_at timestamptz not null default clock_timestamp(),
  lease_token uuid,
  lease_until timestamptz,
  sent_at timestamptz,
  -- A short code (an HTTP status or the sender's error name), never the provider's text.
  last_error text check (last_error ~ '^[a-z0-9_.:-]{1,60}$'),
  constraint payment_alerts_lease_check check ((lease_token is null) = (lease_until is null))
);
create index payment_alerts_unsent_idx on private.payment_alerts (next_try_at) where sent_at is null;
alter table private.payment_alerts enable row level security;
revoke all on table private.payment_alerts from public, anon, authenticated, service_role;

create function private.queue_payment_alert(p_kind text, p_key text, p_order_id uuid, p_refund_id uuid) returns void
language sql set search_path = '' as $$
  insert into private.payment_alerts (alert_key, kind, order_id, refund_id)
    values (p_kind || ':' || p_key, p_kind, p_order_id, p_refund_id)
    on conflict (alert_key) do nothing;
$$;

-- Bachs' words, as the team may keep them: whitespace collapsed, at most 200 characters, and nothing at all when they
-- hold an email address, a control character or a long number (seven digits, single spaces, dots or dashes between).
create function private.safe_provider_message(p_message text) returns text
language sql immutable set search_path = '' as $$
  select case when m = '' or m ~ '[@[:cntrl:]]' or m ~ '[0-9]([ .-]?[0-9]){6}' then null else btrim(left(m, 200)) end
  from (select btrim(regexp_replace(p_message, '\s+', ' ', 'g')) as m) x;
$$;

-- ---------------------------------------------------------------------------
-- The student's refund, from the order's latest plan refund (the one that sets the order's status). Money is said to
-- be on its way only when it is: Bachs accepted the card refund, or the team is sending a bank transfer back. Anything
-- else that is still open (refused, failed, waiting for a person, or no answer from Bachs yet) is delayed.
-- ---------------------------------------------------------------------------
create function private.student_refund(p_order_id uuid) returns jsonb
language sql stable set search_path = '' as $$
  select case when o.status in ('refund-pending', 'refund-failed', 'refunded') then jsonb_build_object(
      'stage', case when o.status = 'refunded' then 'refunded'
        when o.status = 'refund-failed' or r.route = 'by-hand' then 'delayed'
        when f.method = 'bank_transfer' then 'to-account'
        when r.provider_accepted_at is not null then 'to-card'
        else 'delayed' end,
      'amount_kobo', coalesce(r.amount_kobo, o.amount_kobo),
      'refunded_at', case when o.status = 'refunded' then coalesce(r.settled_at, o.updated_at) end) end
  from private.payment_orders o
  left join lateral (select x.* from private.payment_refunds x join private.payment_fulfilments y on y.id = x.payment_id
    where x.order_id = o.id and x.refund_class <> 'excess' and y.outcome <> 'extra-payment'
    order by x.created_at desc, x.id desc limit 1) r on true
  left join private.payment_fulfilments f on f.id = r.payment_id
  where o.id = p_order_id;
$$;

-- ---------------------------------------------------------------------------
-- Where a card refund goes (service role), decided once under the refund lock. p_route 'bachs': send it, unless this
-- command has just created the payment's first refund of its kind (p_created) and Bachs says the card can't take it
-- (p_refundable false); then it goes by hand, before Bachs has ever been asked, and the team is alerted. p_route
-- 'by-hand': only a refund this command has just created, renewing one Bachs refused (400) or accepted and then failed.
-- Answers: send, by-hand, sent-to-bachs (already sent: by hand is refused), may-be-at-bachs (created earlier and not
-- routed: an older command may have sent it), not-refused-by-bachs, bank-transfer, already-final, not-found.
-- ---------------------------------------------------------------------------
create function public.route_refund(p_refund_id uuid, p_route text, p_refundable boolean, p_created boolean,
  p_actor text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_user uuid; v_order uuid; v_now timestamptz; o private.payment_orders; r private.payment_refunds;
  f private.payment_fulfilments; v_last private.payment_refunds; v_reason text;
begin
  if p_refund_id is null or p_route is null or p_route not in ('bachs', 'by-hand') or p_created is null
      or p_actor is null or char_length(btrim(p_actor)) not between 1 and 120 then
    raise exception 'Invalid refund route' using errcode = '22023';
  end if;
  select order_id, user_id into v_order, v_user from private.payment_refunds where id = p_refund_id;
  if v_user is not null then perform private.lock_course_access_scope(v_user); end if;
  select * into o from private.payment_orders where id = v_order for update;
  select * into r from private.payment_refunds where id = p_refund_id for update;
  v_now := clock_timestamp();
  if r.id is null then return jsonb_build_object('state', 'not-found'); end if;
  if r.status <> 'pending' then return jsonb_build_object('state', 'already-final', 'refund_status', r.status); end if;
  select * into f from private.payment_fulfilments where id = r.payment_id;
  if f.method <> 'card' then return jsonb_build_object('state', 'bank-transfer'); end if;
  if r.route = 'by-hand' then return jsonb_build_object('state', 'by-hand', 'reason', r.by_hand_reason); end if;
  if r.route = 'bachs' then
    return jsonb_build_object('state', case p_route when 'bachs' then 'send' else 'sent-to-bachs' end);
  end if;
  -- The payment's newest earlier refund of the same kind, if any.
  select * into v_last from private.payment_refunds where payment_id = r.payment_id and id <> r.id
    and (refund_class = 'excess') = (r.refund_class = 'excess') order by created_at desc, id desc limit 1;
  if p_route = 'bachs' then
    if not p_created or p_refundable is distinct from false or v_last.id is not null then
      update private.payment_refunds set route = 'bachs' where id = r.id;
      return jsonb_build_object('state', 'send');
    end if;
  elsif not p_created then
    return jsonb_build_object('state', 'may-be-at-bachs');
  elsif v_last.status is distinct from 'failed'
      or not (v_last.provider_error_status is not distinct from 400 or v_last.provider_refund_id is not null) then
    return jsonb_build_object('state', 'not-refused-by-bachs');
  end if;
  v_reason := case p_route when 'bachs' then 'not-refundable' else 'bachs-refused' end;
  update private.payment_refunds set route = 'by-hand', by_hand_reason = v_reason where id = r.id;
  perform private.log_payment_event(o.id, 'refund.by-hand', left('operator:' || btrim(p_actor), 120),
    jsonb_build_object('refund_id', r.id, 'reason_code', v_reason));
  if p_route = 'bachs' then perform private.queue_payment_alert('refund-needs-person', r.id::text, o.id, r.id); end if;
  return jsonb_build_object('state', 'by-hand', 'reason', v_reason);
end;
$$;

-- ---------------------------------------------------------------------------
-- A Bachs refund that isn't one of ours (no reference, or not our refund id), on a payment of ours (service role).
-- Logged once per refund and outcome; a pending or paid one also flags the order refund-conflict and alerts once per
-- Bachs refund id. A payment that isn't ours changes nothing.
-- ---------------------------------------------------------------------------
create function public.record_foreign_refund(p_provider text, p_provider_payment_id text, p_provider_refund_id text,
  p_outcome text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_user uuid; v_order uuid; v_now timestamptz; o private.payment_orders;
begin
  if p_provider is null or p_provider not in ('bachs', 'fake') or p_provider_payment_id is null
      or p_provider_payment_id !~ '^[A-Za-z0-9_.:-]{1,128}$' or p_provider_refund_id is null
      or p_provider_refund_id !~ '^[A-Za-z0-9_.:-]{1,128}$' or p_outcome is null
      or p_outcome not in ('pending', 'refunded', 'failed') then
    raise exception 'Invalid foreign refund' using errcode = '22023';
  end if;
  select f.order_id, x.user_id into v_order, v_user from private.payment_fulfilments f
    join private.payment_orders x on x.id = f.order_id
    where f.provider = p_provider and f.provider_payment_id = p_provider_payment_id;
  if v_user is not null then perform private.lock_course_access_scope(v_user); end if;
  select * into o from private.payment_orders where id = v_order for update;
  v_now := clock_timestamp();
  if o.id is null then return jsonb_build_object('state', 'not-ours'); end if;
  -- One of ours after all: Bachs has already told us this refund's id.
  if exists (select 1 from private.payment_refunds where order_id = o.id and provider_refund_id = p_provider_refund_id) then
    return jsonb_build_object('state', 'ours');
  end if;
  if exists (select 1 from private.payment_events where order_id = o.id and event = 'refund.foreign'
      and detail->>'provider_refund_id' = p_provider_refund_id and detail->>'outcome' = p_outcome) then
    return jsonb_build_object('state', 'unchanged');
  end if;
  perform private.log_payment_event(o.id, 'refund.foreign', 'system:webhook',
    jsonb_build_object('outcome', p_outcome, 'provider_refund_id', p_provider_refund_id));
  if p_outcome = 'failed' then return jsonb_build_object('state', 'logged'); end if;
  update private.payment_orders set flags = array_append(flags, 'refund-conflict'), updated_at = v_now
    where id = o.id and not 'refund-conflict' = any(flags);
  perform private.queue_payment_alert('refund-conflict', p_provider || ':' || p_provider_refund_id, o.id, null);
  return jsonb_build_object('state', 'flagged');
end;
$$;

-- ---------------------------------------------------------------------------
-- record_refund_result of 20261102190000 (its only definition), replaced: a second function of the same name would
-- leave two for the API to choose from. New: 'accepted' (Bachs took the refund: its id and when, once); a card paid by
-- hand only once routed by hand, with an approver other than the operator; a refusal's status, code and words; a
-- conflict branch; and an alert for every failure. The six arguments from before keep their meaning.
-- ---------------------------------------------------------------------------
drop function public.record_refund_result(uuid, text, text, text, text, text);
create function public.record_refund_result(p_refund_id uuid, p_outcome text, p_provider_refund_id text,
  p_manual_reference text, p_actor text, p_account_last4 text default null, p_approved_by text default null,
  p_error_code text default null, p_error_status integer default null, p_error_message text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_user uuid; v_order uuid; v_now timestamptz; o private.payment_orders; r private.payment_refunds;
  f private.payment_fulfilments; v_code text; v_status smallint;
begin
  if p_refund_id is null or p_outcome is null or p_outcome not in ('accepted', 'refunded', 'failed')
      or (p_provider_refund_id is not null and p_provider_refund_id !~ '^[A-Za-z0-9_.:-]{1,128}$')
      or (p_manual_reference is not null and char_length(btrim(p_manual_reference)) not between 1 and 128)
      or (p_outcome = 'refunded' and p_provider_refund_id is null and p_manual_reference is null)
      or (p_outcome = 'accepted' and (p_provider_refund_id is null or p_manual_reference is not null))
      or (p_manual_reference is null) <> (p_account_last4 is null) or p_account_last4 !~ '^[0-9]{4}$'
      or (p_manual_reference is not null and (p_outcome <> 'refunded' or p_provider_refund_id is not null))
      or (p_approved_by is not null and (p_manual_reference is null
        or char_length(btrim(p_approved_by)) not between 1 and 120 or lower(btrim(p_approved_by)) = lower(btrim(p_actor))))
      or ((p_error_code is not null or p_error_status is not null or p_error_message is not null) and p_outcome <> 'failed')
      or p_actor is null or char_length(btrim(p_actor)) not between 1 and 120 then
    raise exception 'Invalid refund result' using errcode = '22023';
  end if;
  -- Kept only when they are what a refusal carries: an odd answer from Bachs never blocks recording it.
  v_code := case when p_error_code ~ '^[A-Za-z0-9_.:-]{1,80}$' and p_error_code !~ '[0-9]{7}' then p_error_code end;
  v_status := case when p_error_status between 400 and 499 then p_error_status end;
  select order_id, user_id into v_order, v_user from private.payment_refunds where id = p_refund_id;
  if v_user is not null then perform private.lock_course_access_scope(v_user); end if;
  select * into o from private.payment_orders where id = v_order for update;
  select * into r from private.payment_refunds where id = p_refund_id for update;
  v_now := clock_timestamp();
  if r.id is null then return jsonb_build_object('state', 'not-found'); end if;
  select * into f from private.payment_fulfilments where id = r.payment_id;
  if p_manual_reference is not null and f.method <> 'bank_transfer' and (r.route is distinct from 'by-hand'
      or p_approved_by is null) then
    raise exception 'A card refund is paid by hand only when routed by hand, with another approver' using errcode = '22023';
  end if;
  -- Bachs reporting on a refund we never sent it, contradicting a final one, or naming another refund for it: nothing
  -- changes, the order is flagged and one alert goes out.
  if p_manual_reference is null and (r.route = 'by-hand'
      or (r.status <> 'pending' and p_outcome <> 'accepted' and r.status <> p_outcome)
      or (p_provider_refund_id is not null and r.provider_refund_id is not null
        and r.provider_refund_id <> p_provider_refund_id)) then
    update private.payment_orders set flags = array_append(flags, 'refund-conflict'), updated_at = v_now
      where id = o.id and not 'refund-conflict' = any(flags);
    perform private.log_payment_event(o.id, 'refund.conflict', left('operator:' || btrim(p_actor), 120),
      jsonb_build_object('refund_id', r.id, 'outcome', p_outcome, 'provider_refund_id', p_provider_refund_id));
    perform private.queue_payment_alert('refund-conflict', r.id::text, o.id, r.id);
    return jsonb_build_object('state', 'conflict', 'refund_status', r.status);
  end if;
  if r.status <> 'pending' then
    return jsonb_build_object('state', case when r.status = p_outcome
        and r.provider_refund_id is not distinct from coalesce(p_provider_refund_id, r.provider_refund_id)
        and r.manual_reference is not distinct from btrim(p_manual_reference)
        and r.manual_account_last4 is not distinct from p_account_last4
        and r.approved_by is not distinct from btrim(p_approved_by) then 'unchanged' else 'already-final' end,
      'refund_status', r.status);
  end if;
  if p_outcome = 'accepted' then
    if r.provider_accepted_at is not null then
      return jsonb_build_object('state', 'unchanged', 'refund_status', 'pending');
    end if;
    update private.payment_refunds set route = 'bachs', provider_refund_id = p_provider_refund_id,
        provider_accepted_at = v_now
      where id = r.id;
    perform private.log_payment_event(o.id, 'refund.accepted', left('operator:' || btrim(p_actor), 120),
      jsonb_build_object('refund_id', r.id, 'provider_refund_id', p_provider_refund_id));
    return jsonb_build_object('state', 'recorded', 'refund_status', 'pending');
  end if;
  update private.payment_refunds set status = p_outcome,
      provider_refund_id = coalesce(p_provider_refund_id, r.provider_refund_id),
      manual_reference = btrim(p_manual_reference), manual_account_last4 = p_account_last4, settled_at = v_now,
      settled_by = btrim(p_actor), approved_by = btrim(p_approved_by), provider_error_status = v_status,
      provider_error_code = v_code, provider_error_message = private.safe_provider_message(p_error_message)
    where id = r.id;
  if f.outcome <> 'extra-payment' and r.refund_class <> 'excess' then
    update private.payment_orders set status = case p_outcome when 'refunded' then 'refunded' else 'refund-failed' end,
        updated_at = v_now where id = o.id;
  end if;
  perform private.log_payment_event(o.id, 'refund.' || p_outcome, left('operator:' || btrim(p_actor), 120),
    jsonb_build_object('from', o.status, 'refund_id', r.id, 'provider_refund_id', p_provider_refund_id,
      'manual', p_manual_reference is not null, 'reason_code', v_code));
  if p_outcome = 'failed' then perform private.queue_payment_alert('refund-failed', r.id::text, o.id, r.id); end if;
  return jsonb_build_object('state', 'recorded', 'refund_status', p_outcome);
end;
$$;

-- ---------------------------------------------------------------------------
-- Sending (service role, the reconcile job): unsent alerts that are due, each leased for 2 minutes, then marked sent,
-- or failed with a short code and tried again after 5 minutes per attempt, at most 1 hour.
-- ---------------------------------------------------------------------------
create function public.claim_payment_alerts(p_limit integer, p_lease_token uuid)
returns table (alert_id uuid, kind text, order_id uuid, refund_id uuid, attempts integer)
language plpgsql security definer set search_path = '' as $$
begin
  if p_limit is null or p_limit not between 1 and 20 or p_lease_token is null then
    raise exception 'Invalid alert claim' using errcode = '22023';
  end if;
  return query
    with due as (
      select a.id from private.payment_alerts a
      where a.sent_at is null and a.next_try_at <= clock_timestamp()
        and (a.lease_until is null or a.lease_until <= clock_timestamp())
      order by a.next_try_at, a.created_at, a.id limit p_limit
      for update skip locked)
    update private.payment_alerts a set lease_token = p_lease_token,
        lease_until = clock_timestamp() + interval '2 minutes', attempts = a.attempts + 1
      from due where a.id = due.id
      returning a.id, a.kind, a.order_id, a.refund_id, a.attempts;
end;
$$;

create function public.finish_payment_alert(p_alert_id uuid, p_lease_token uuid, p_sent boolean,
  p_error text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a private.payment_alerts;
begin
  if p_alert_id is null or p_lease_token is null or p_sent is null
      or (p_error is not null and (p_sent or p_error !~ '^[a-z0-9_.:-]{1,60}$')) then
    raise exception 'Invalid alert result' using errcode = '22023';
  end if;
  select * into a from private.payment_alerts where id = p_alert_id for update;
  if a.id is null or a.sent_at is not null or a.lease_token is distinct from p_lease_token then
    return jsonb_build_object('state', 'lease-lost');
  end if;
  if p_sent then
    update private.payment_alerts set sent_at = clock_timestamp(), lease_token = null, lease_until = null where id = a.id;
    return jsonb_build_object('state', 'sent');
  end if;
  update private.payment_alerts set last_error = coalesce(p_error, 'unknown'), lease_token = null, lease_until = null,
      next_try_at = clock_timestamp() + least(interval '1 hour', interval '5 minutes' * greatest(a.attempts, 1))
    where id = a.id;
  return jsonb_build_object('state', 'retry');
end;
$$;

-- ---------------------------------------------------------------------------
-- get_my_payment_order of 20261105120000 with the student's refund. The states are unchanged (a failed refund still
-- reads refund-pending), so a build from before this migration reads the answer as it did.
-- ---------------------------------------------------------------------------
create or replace function public.get_my_payment_order(p_order_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); o private.payment_orders; g1 public.entitlement_grants; g2 public.entitlement_grants;
  f private.payment_fulfilments;
begin
  if v_user is null or not private.has_live_account_session() then
    raise exception 'Account session required' using errcode = '42501';
  end if;
  select * into o from private.payment_orders where id = p_order_id and user_id = v_user;
  -- Another student's order and an unknown id look the same.
  if o.id is null then return jsonb_build_object('state', 'not-found'); end if;
  select * into g1 from public.entitlement_grants where order_id = o.id and plan_part = 1 and revoked_at is null;
  select * into g2 from public.entitlement_grants where order_id = o.id and plan_part = 2 and revoked_at is null;
  select * into f from private.payment_fulfilments where order_id = o.id and outcome = 'amount-mismatch';
  return jsonb_build_object('state', case
      when o.status in ('created', 'pending', 'unfulfilled') then 'confirming'
      when o.status in ('cancelled', 'expired') then 'cancelled'
      when o.status in ('refund-pending', 'refund-failed') then 'refund-pending'
      else o.status end,
    'order_id', o.id, 'plan', o.plan_key, 'tier', o.tier, 'period', o.period, 'amount_kobo', o.amount_kobo, 'currency', o.currency,
    'return_path', o.return_path, 'created_at', o.created_at, 'expires_at', o.expires_at, 'paid_at', o.paid_at,
    'ends_at', case when g1.id is not null then private.grant_effective_end(g1) end,
    'second_starts_at', g2.starts_at,
    'second_ends_at', case when g2.id is not null then private.grant_effective_end(g2) end,
    'received_kobo', f.amount_kobo, 'received_currency', f.currency,
    'refund', private.student_refund(o.id));
end;
$$;

-- ---------------------------------------------------------------------------
-- get_my_entitlement of 20261126100000, copied byte for byte; each receipt gains the student's refund.
-- ---------------------------------------------------------------------------
create or replace function public.get_my_entitlement() returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_policy private.entitlement_policy;
  v_access public.entitlement_grants;
  v_access_ends timestamptz;
  v_sales_open boolean;
  v_term record;
  v_trial public.entitlement_grants;
  v_early_grant public.entitlement_grants;
  v_early jsonb;
  v_trial_status text;
  v_tester_ends timestamptz;
begin
  if v_user_id is null or not private.has_live_account_session() then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;
  v_early := private.early_access_status(v_user_id);
  if v_early->>'status' = 'eligible' then
    perform private.reconcile_early_access(v_user_id, 'system:plan-read');
    v_early := private.early_access_status(v_user_id);
  end if;
  select * into strict v_policy from private.entitlement_policy;
  -- The same grants private.has_full_access() counts: a seven-day trial is full access, a Discovery Pass is not.
  -- Part 3: a paid plan's grant counts within its effective end (its semester), never in the stored slack.
  select g.* into v_access from public.entitlement_grants g
    where g.user_id = v_user_id and (g.source <> 'trial' or g.trial_policy = 'seven-day') and g.revoked_at is null
      and g.starts_at <= clock_timestamp() and g.ends_at > clock_timestamp()
      and (g.order_id is null or private.grant_effective_end(g) > clock_timestamp())
    order by coalesce(private.grant_effective_end(g), g.ends_at) desc limit 1;
  v_access_ends := case when v_access.order_id is not null then private.grant_effective_end(v_access) else v_access.ends_at end;
  -- Owner tester access (20261125200000): full access until it ends, and no plans on offer.
  v_tester_ends := private.tester_access_ends(v_user_id, clock_timestamp());
  select sales_open into v_sales_open from private.payment_policy;
  -- The semester the student is in now, by their department's calendar (whether or not their courses are confirmed).
  select at.session_label, ap.key as period_key, ap.display_name as period_name, t.ends_at into v_term
    from public.profiles p cross join lateral private.access_term_at(p.department_id, clock_timestamp()) t
    join private.academic_terms at on at.id = t.term_id join public.academic_periods ap on ap.id = t.academic_period_id
    where p.id = v_user_id and p.department_id is not null;
  select * into v_trial from public.entitlement_grants where user_id = v_user_id and source = 'trial';
  select * into v_early_grant from public.entitlement_grants
    where user_id = v_user_id and source = 'early_access' and revoked_at is null;

  v_trial_status := case
    when v_trial.id is not null then
      case when v_trial.revoked_at is null and v_trial.starts_at <= clock_timestamp() and v_trial.ends_at > clock_timestamp()
        then 'active' else 'ended' end
    when private.discovery_early_access_bars(v_user_id) then 'not-offered'
    else 'available' end;

  return jsonb_build_object(
    'now', clock_timestamp(),
    'planned_launch_at', v_policy.planned_launch_at,
    'actual_launch_at', v_policy.actual_launch_at,
    'trial_hours', v_policy.discovery_hours,
    'trial_days', ceil(v_policy.discovery_hours / 24.0)::integer,
    'expiry_notice_hours', v_policy.expiry_notice_hours,
    'tier', case when v_access.id is null and v_tester_ends is null then 'free' else 'full' end,
    'access', case when v_tester_ends is not null then jsonb_build_object('source', 'tester', 'ends_at', v_tester_ends)
      when v_access.id is null then null
      else jsonb_build_object('source', v_access.source, 'ends_at', v_access_ends) end,
    'trial', jsonb_build_object('status', v_trial_status, 'policy', v_trial.trial_policy,
      'starts_at', v_trial.starts_at, 'ends_at', v_trial.ends_at,
      'available_from', case when v_trial_status = 'after-early-access' then v_early_grant.ends_at end),
    'discovery', jsonb_build_object(
      'cbt_questions', v_policy.discovery_cbt_questions,
      'ai_sets', coalesce(case when v_trial.trial_policy = 'discovery' then v_trial.ai_units end,
        v_policy.discovery_ai_generations),
      'previews', coalesce((select jsonb_agg(jsonb_build_object('kind', p.kind, 'content_key', c.content_key,
          'submitted', p.submitted_at is not null) order by p.kind)
        from private.discovery_previews p join public.courses c on c.id = p.course_id
        where p.grant_id = v_trial.id), '[]'::jsonb)),
    'early_access', jsonb_build_object(
      'status', case when v_early->>'status' = 'eligible' then 'pending' else v_early->>'status' end,
      'starts_at', v_early->'starts_at', 'ends_at', v_early->'ends_at',
      'enrollment_closes_at', v_policy.early_access_claim_closes_at),
    -- Rollout compatibility only: builds from before this migration require the key. There is no code any more.
    'otp', null,
    -- Part 3: the copy switch (payment_policy.sales_open), the plans on sale with their catalogue prices, the semester
    -- they are for, the student's paid plan and their receipts. Plans and prices are offered only while sales are open;
    -- a Session plan only during a First Semester.
    'plans_on_sale', coalesce(v_sales_open, false),
    'term', case when v_term.session_label is null then null else jsonb_build_object('session_label', v_term.session_label,
      'period_key', v_term.period_key, 'period_name', v_term.period_name, 'ends_at', v_term.ends_at) end,
    'plans', case when coalesce(v_sales_open, false) and v_tester_ends is null then coalesce((select jsonb_agg(jsonb_build_object('plan', c.plan_key,
        'tier', c.tier, 'period', c.period, 'price_kobo', c.price_kobo) order by c.tier desc, c.period desc)
      from private.plan_catalogue c where c.active
        and (c.period = 'semester' or v_term.period_key is null or v_term.period_key = 'first-semester')), '[]'::jsonb)
      else '[]'::jsonb end,
    'paid', (select jsonb_build_object('plan', o.plan_key, 'tier', o.tier, 'period', o.period, 'order_id', o.id,
        'amount_kobo', o.amount_kobo, 'paid_at', o.paid_at, 'first_ends_at', private.grant_effective_end(g1),
        'second_starts_at', g2.starts_at, 'second_ends_at', private.grant_effective_end(g2),
        'term_session_label', o.term_session_label,
        -- The semester this plan was bought for (a Semester plan can be for the First or the Second Semester).
        'period_key', (select ap.key from public.academic_periods ap where ap.id = o.term_period_id),
        'period_name', (select ap.display_name from public.academic_periods ap where ap.id = o.term_period_id))
      from private.payment_orders o
      join public.entitlement_grants g1 on g1.order_id = o.id and g1.plan_part = 1 and g1.revoked_at is null
      left join public.entitlement_grants g2 on g2.order_id = o.id and g2.plan_part = 2 and g2.revoked_at is null
      where o.user_id = v_user_id and o.status = 'paid'
        and coalesce(private.grant_effective_end(g2), g2.ends_at, private.grant_effective_end(g1)) > clock_timestamp()
      order by o.paid_at desc limit 1),
    'receipts', coalesce((select jsonb_agg(jsonb_build_object('order_id', o.id, 'plan', o.plan_key, 'amount_kobo', o.amount_kobo,
        'paid_at', o.paid_at, 'status', case when o.status = 'refund-failed' then 'refund-pending' else o.status end,
        'refund', private.student_refund(o.id))
        order by o.paid_at desc)
      from (select * from private.payment_orders where user_id = v_user_id
        and status in ('paid', 'paid-duplicate', 'refund-pending', 'refund-failed', 'refunded')
        order by paid_at desc limit 20) o), '[]'::jsonb));
end;
$$;

-- ---------------------------------------------------------------------------
-- admin_payments_health of 20261212110000 with two lists: refunds that need a person (a card routed by hand, or the
-- latest refund of its kind that failed, with Bachs' status, code and words), and alerts not yet sent.
-- ---------------------------------------------------------------------------
create or replace function public.admin_payments_health() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'pending_over_30_min', (select count(*) from private.payment_orders where status in ('created', 'pending')
      and created_at < clock_timestamp() - interval '30 minutes'),
    'needs_support', coalesce((select jsonb_agg(jsonb_build_object('order_id', id, 'status', status, 'flags', flags)
      order by created_at) from private.payment_orders where status in ('amount-mismatch', 'paid-duplicate',
        'unfulfilled', 'refund-failed') or cardinality(array_remove(flags, 'overpaid')) > 0), '[]'::jsonb),
    -- Paid more than Bachs asked for (its processing fee is no excess): listed until the excess, or a plan refund that
    -- returned it, has been paid.
    'overpaid_excess_due', coalesce((select jsonb_agg(jsonb_build_object('order_id', o.id, 'payment_id', f.id,
        'excess_kobo', x.excess_kobo, 'currency', f.currency, 'method', f.method) order by o.created_at)
      from private.payment_orders o join private.payment_fulfilments f on f.order_id = o.id
        cross join lateral private.payment_fee_and_excess(o, f) x
      where f.outcome = 'fulfilled' and x.excess_kobo > 0 and f.method <> 'card'
        and not exists (select 1 from private.payment_refunds r where r.payment_id = f.id and r.status = 'refunded')),
      '[]'::jsonb),
    -- Card excess is never refunded here: it goes through Bachs support.
    'card_excess_contact_bachs_support', coalesce((select jsonb_agg(jsonb_build_object('order_id', o.id, 'payment_id', f.id,
        'excess_kobo', x.excess_kobo, 'currency', f.currency, 'action', 'contact Bachs support')
        order by o.created_at)
      from private.payment_orders o join private.payment_fulfilments f on f.order_id = o.id
        cross join lateral private.payment_fee_and_excess(o, f) x
      where f.outcome = 'fulfilled' and x.excess_kobo > 0 and f.method = 'card'
        -- The bank-transfer queue's settlement filter: a paid plan refund returned whatever excess was left.
        and not exists (select 1 from private.payment_refunds r where r.payment_id = f.id and r.status = 'refunded')),
      '[]'::jsonb),
    'checks_overdue_6h', (select count(*) from private.payment_orders o
      where private.payment_check_overdue(o, clock_timestamp() - interval '6 hours')),
    'checks_stopped_for_review', coalesce((select jsonb_agg(jsonb_build_object('order_id', id, 'status', status,
        'stopped_at', checks_stopped_at) order by checks_stopped_at)
      from private.payment_orders where checks_stopped_at is not null and status in ('created', 'pending', 'failed',
        'cancelled', 'expired')), '[]'::jsonb),
    'refunds_pending', (select count(*) from private.payment_refunds where status = 'pending'),
    'refunds_need_person', coalesce((select jsonb_agg(jsonb_build_object('order_id', r.order_id, 'refund_id', r.id,
        'class', r.refund_class, 'method', f.method, 'state', case r.status when 'failed' then 'failed' else 'by-hand' end,
        'by_hand_reason', r.by_hand_reason, 'bachs_status', r.provider_error_status, 'bachs_code', r.provider_error_code,
        'bachs_message', r.provider_error_message, 'since', coalesce(r.settled_at, r.created_at)) order by r.created_at)
      from private.payment_refunds r join private.payment_fulfilments f on f.id = r.payment_id
      where (r.status = 'pending' and r.route = 'by-hand') or (r.status = 'failed' and not exists (select 1
        from private.payment_refunds n where n.payment_id = r.payment_id
          and (n.refund_class = 'excess') = (r.refund_class = 'excess') and n.created_at > r.created_at))), '[]'::jsonb),
    'alerts_unsent', coalesce((select jsonb_agg(jsonb_build_object('kind', kind, 'order_id', order_id,
        'refund_id', refund_id, 'attempts', attempts, 'last_error', last_error, 'since', created_at) order by created_at)
      from private.payment_alerts where sent_at is null), '[]'::jsonb),
    'paid_grants_unbound', coalesce((select jsonb_agg(jsonb_build_object('order_id', order_id, 'grant_id', id,
      'part', plan_part, 'starts_at', starts_at)) from public.entitlement_grants where order_id is not null
      and revoked_at is null and course_term_id is null and starts_at < clock_timestamp() - interval '7 days'), '[]'::jsonb));
$$;

-- ---------------------------------------------------------------------------
-- Privileges. Students: nothing new (their refund comes through get_my_payment_order and get_my_entitlement, whose
-- grants are kept). The new public functions are service role only; the helpers are closed to every API role.
-- ---------------------------------------------------------------------------
revoke all on function private.queue_payment_alert(text, text, uuid, uuid), private.safe_provider_message(text),
  private.student_refund(uuid), public.route_refund(uuid, text, boolean, boolean, text),
  public.record_foreign_refund(text, text, text, text), public.claim_payment_alerts(integer, uuid),
  public.finish_payment_alert(uuid, uuid, boolean, text),
  public.record_refund_result(uuid, text, text, text, text, text, text, text, integer, text)
  from public, anon, authenticated, service_role;
grant execute on function public.route_refund(uuid, text, boolean, boolean, text),
  public.record_foreign_refund(text, text, text, text), public.claim_payment_alerts(integer, uuid),
  public.finish_payment_alert(uuid, uuid, boolean, text),
  public.record_refund_result(uuid, text, text, text, text, text, text, text, integer, text)
  to service_role;

comment on function public.route_refund(uuid, text, boolean, boolean, text) is
  'Service role. Decides once, under the refund lock, whether a pending card refund goes to Bachs or to a person. By hand only for a refund the caller has just created: the payment''s first refund when Bachs says the card can''t take it, or a renewal of one Bachs refused (400) or accepted and then failed. A refund sent to Bachs never goes by hand.';
comment on function public.record_refund_result(uuid, text, text, text, text, text, text, text, integer, text) is
  'Service role. Records Bachs accepting, paying or failing a refund, or a refund paid by hand (bank transfers; a card only once routed by hand, with an approver other than the operator). A report that contradicts the record changes nothing: the order is flagged refund-conflict and one alert is queued.';
comment on function public.record_foreign_refund(text, text, text, text) is
  'Service role. A Bachs refund on one of our payments that is not ours: logged, and when pending or paid the order is flagged refund-conflict and one alert is queued.';
comment on table private.payment_alerts is
  'Alerts for the team, one per event (alert_key), sent by the reconcile job. Kind and ids only.';
