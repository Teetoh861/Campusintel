-- supabase/migrations/20261222100000_pay_with_opay.sql — Pay with OPay beside bank transfer (22 Dec 2026).
-- Checkout offers Bachs' OPay method (NGN_OPAY) as well as bank transfer. The student approves the payment in OPay, so
-- what arrives is exactly what Bachs asked for. It is recorded as its own method, 'opay'.
-- 1. private.payment_fulfilments and fulfil_payment take 'opay'.
-- 2. Bachs can't refund an OPay payment, so the team pays its refund by hand, only to the OPay account that paid. Like a
--    bank transfer's, it is recorded with our transfer reference and the account's last four digits, needs no card route
--    or approver, and the student reads that the money is going back to the account they paid from.
-- Three functions are replaced, each copied from its latest definition with only the lines about the method changed:
-- fulfil_payment (20261212120000), record_refund_result and student_refund (20261213100000). Their arguments and grants
-- stay, so the app from before this migration keeps calling them.
-- Unchanged, because they already treat every payment that isn't a card like a bank transfer: route_refund (never sent
-- to Bachs), refund_order, refund_assessment and admin_payments_health (an excess is offered, and listed as due).
-- No stored payment, order or refund changes.

alter table private.payment_fulfilments
  drop constraint payment_fulfilments_method_check,
  add constraint payment_fulfilments_method_check check (method in ('card', 'bank_transfer', 'opay'));

-- ---------------------------------------------------------------------------
-- fulfil_payment of 20261212120000, for a card, bank-transfer or OPay payment.
-- ---------------------------------------------------------------------------
create or replace function public.fulfil_payment(p_order_id uuid, p_provider text, p_provider_payment_id text,
  p_provider_status text, p_amount_kobo bigint, p_currency text, p_method text, p_provider_paid_at timestamptz,
  p_source text, p_actor text, p_requested_kobo bigint default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid;
  v_now timestamptz;
  o private.payment_orders;
  f private.payment_fulfilments;
  v_policy private.payment_policy;
  v_profile public.profiles;
  v_department uuid;
  v_term private.academic_terms;
  v_term_end timestamptz;
  v_second private.academic_terms;
  v_second_end timestamptz;
  v_outcome text;
  v_reason text;
  v_flags text[] := '{}';
  v_part1 public.entitlement_grants;
  v_part2 public.entitlement_grants;
  v_result jsonb;
begin
  if p_order_id is null or p_provider is null or p_provider not in ('bachs', 'fake') or p_provider_payment_id is null
      or p_provider_payment_id !~ '^[A-Za-z0-9_.:-]{1,128}$' or p_provider_status is null
      or p_provider_status not in ('succeeded', 'accepted', 'overpaid') or p_amount_kobo is null or p_amount_kobo <= 0
      or (p_requested_kobo is not null and p_requested_kobo <= 0)
      or p_currency is null or p_currency !~ '^[A-Z]{3}$' or p_method is null or p_method not in ('card', 'bank_transfer', 'opay')
      or p_source is null or p_source not in ('webhook', 'return', 'reconcile', 'operator')
      or p_actor is null or char_length(btrim(p_actor)) not between 1 and 120 then
    raise exception 'Only a provider-verified card, bank-transfer or OPay success can be fulfilled' using errcode = '22023';
  end if;
  select user_id into v_user from private.payment_orders where id = p_order_id;
  if v_user is not null then perform private.lock_course_access_scope(v_user); end if;
  select * into o from private.payment_orders where id = p_order_id for update;
  perform pg_advisory_xact_lock(hashtextextended('payment-provider:' || p_provider || ':' || p_provider_payment_id, 0));
  -- Every lock is held: the outcome is decided on this clock, and nothing below waits.
  v_now := clock_timestamp();
  if o.id is null then return jsonb_build_object('state', 'not-found'); end if;
  if o.provider <> p_provider then return jsonb_build_object('state', 'provider-mismatch'); end if;

  -- A replay from any source (webhook, return page, catch-up, operator) returns the first answer unchanged.
  select * into f from private.payment_fulfilments where provider = p_provider and provider_payment_id = p_provider_payment_id;
  if f.id is not null then
    if f.order_id <> o.id then return jsonb_build_object('state', 'payment-conflict'); end if;
    return f.result;
  end if;

  v_outcome := 'fulfilled';
  if exists (select 1 from private.payment_fulfilments where order_id = o.id and outcome <> 'extra-payment') then
    v_outcome := 'extra-payment';
  elsif p_currency <> o.currency or p_amount_kobo < o.amount_kobo then
    v_outcome := 'amount-mismatch';
  elsif o.user_id is null then
    v_outcome := 'unfulfilled'; v_reason := 'account-deleted';
  end if;
  if v_outcome = 'fulfilled' then
    select * into strict v_policy from private.payment_policy;
    select * into v_profile from public.profiles where id = o.user_id;
    v_department := coalesce(v_profile.department_id, o.department_id);
    select * into v_term from private.academic_terms where id = o.term_id;
    select ends_at into v_term_end from private.academic_term_ends(v_department) where term_id = o.term_id;
    if v_term_end <= v_now then
      v_outcome := 'unfulfilled'; v_reason := 'term-ended';
    elsif exists (select 1 from public.entitlement_grants g where g.user_id = o.user_id and g.order_id is not null
        and g.order_id <> o.id and g.revoked_at is null and g.term_session_label = o.term_session_label
        and g.term_period_id in (o.term_period_id, o.second_period_id)) then
      v_outcome := 'paid-duplicate';
    end if;
  end if;

  if v_outcome = 'fulfilled' then
    -- Bachs' processing fee is on top of the price: only more than Bachs asked for is an overpayment.
    if p_amount_kobo > private.payment_due_kobo(o.amount_kobo, p_provider_status, p_amount_kobo, p_requested_kobo) then
      v_flags := v_flags || 'overpaid'::text;
    end if;
    if v_profile.revision is distinct from o.profile_revision or v_profile.department_id is distinct from o.department_id then
      v_flags := v_flags || 'selection-changed'::text;
    end if;
    if exists (select 1 from private.account_deletion_jobs where user_id = o.user_id) then
      v_flags := v_flags || 'account-deletion'::text;
    end if;
    -- A promo order spends its code for this account, with the department and level the plan is granted for. A use
    -- already recorded means an earlier promo order was refunded before this one was paid: the plan is still granted
    -- (the student paid what we asked), no second use is recorded, and support sees promo-reused.
    if o.promo_code is not null then
      insert into private.promo_code_uses (code, order_id, user_id, plan_key, department_id, academic_level_id,
          list_price_kobo, discount_kobo, amount_kobo, used_at)
        values (o.promo_code, o.id, o.user_id, o.plan_key, v_department, v_profile.academic_level_id, o.list_price_kobo,
          o.promo_discount_kobo, o.amount_kobo, v_now)
        on conflict do nothing;
      if not found then v_flags := v_flags || 'promo-reused'::text; end if;
    end if;
    insert into public.entitlement_grants (user_id, source, starts_at, ends_at, ai_terms, ai_units, reference,
        created_by, paid_plan, plan_part, order_id, term_session_label, term_period_id, campus_bot_tier,
        campus_bot_session_tokens, campus_bot_week_tokens)
      values (o.user_id, 'paid', v_now, greatest(private.academic_day_end(v_term.last_day), v_term_end)
          + make_interval(days => v_policy.grant_slack_days), 'capped', o.ai_sets,
        jsonb_build_object('order_id', o.id), 'system:payment', o.plan_key, 1, o.id, o.term_session_label,
        o.term_period_id, o.tier, o.campus_bot_session_tokens, o.campus_bot_week_tokens)
      returning * into v_part1;
    if o.period = 'session' then
      -- The second half starts where the first ends for this department and binds only to the Second Semester of the
      -- same session (pending until the team enters it). It opens nothing before it starts.
      select * into v_second from private.academic_terms
        where session_label = o.term_session_label and academic_period_id = o.second_period_id;
      select ends_at into v_second_end from private.academic_term_ends(v_department) where term_id = v_second.id;
      insert into public.entitlement_grants (user_id, source, starts_at, ends_at, ai_terms, ai_units, reference,
          created_by, paid_plan, plan_part, order_id, term_session_label, term_period_id, campus_bot_tier,
        campus_bot_session_tokens, campus_bot_week_tokens)
        values (o.user_id, 'paid', v_term_end, case when v_second.id is null then v_term_end + interval '12 months'
            else greatest(private.academic_day_end(v_second.last_day), v_second_end)
              + make_interval(days => v_policy.grant_slack_days) end, 'capped', o.ai_sets,
          jsonb_build_object('order_id', o.id), 'system:payment', o.plan_key, 2, o.id, o.term_session_label,
          o.second_period_id, o.tier, o.campus_bot_session_tokens, o.campus_bot_week_tokens)
        returning * into v_part2;
    end if;
    perform private.log_entitlement_event(o.user_id, v_part1.id, 'payment.granted', 'system:payment',
      jsonb_build_object('order_id', o.id, 'plan', o.plan_key, 'part', 1));
    if v_part2.id is not null then
      perform private.log_entitlement_event(o.user_id, v_part2.id, 'payment.granted', 'system:payment',
        jsonb_build_object('order_id', o.id, 'plan', o.plan_key, 'part', 2));
    end if;
  end if;

  v_result := jsonb_build_object('state', 'recorded', 'order_id', o.id, 'outcome', v_outcome,
    'order_status', case v_outcome when 'fulfilled' then 'paid' when 'extra-payment' then o.status else v_outcome end,
    'grant_ids', to_jsonb(array_remove(array[v_part1.id, v_part2.id], null)),
    'flags', to_jsonb(v_flags || case when v_reason is null then '{}'::text[] else array[v_reason] end));
  insert into private.payment_fulfilments (order_id, provider, provider_payment_id, provider_status, amount_kobo,
      requested_kobo, currency, method, provider_paid_at, source, actor, outcome, result, created_at)
    values (o.id, p_provider, p_provider_payment_id, p_provider_status, p_amount_kobo, p_requested_kobo, p_currency,
      p_method, p_provider_paid_at, p_source, p_actor, v_outcome, v_result, v_now)
    returning * into f;
  if v_outcome = 'extra-payment' then
    update private.payment_orders set flags = array(select distinct unnest(flags || 'extra-payment'::text) order by 1),
        updated_at = v_now where id = o.id;
  else
    update private.payment_orders set status = v_result->>'order_status', paid_at = v_now, updated_at = v_now,
        flags = array(select distinct unnest(flags || v_flags || case when v_reason is null then '{}'::text[]
          else array[v_reason] end) order by 1)
      where id = o.id;
  end if;
  perform private.log_payment_event(o.id, 'payment.' || v_outcome, 'system:' || p_source, jsonb_build_object(
    'from', o.status, 'to', v_result->>'order_status', 'payment_id', p_provider_payment_id,
    'provider_status', p_provider_status, 'amount_kobo', p_amount_kobo, 'expected_kobo', o.amount_kobo,
    'currency', p_currency, 'method', p_method, 'source', p_source, 'reason_code', v_reason));
  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------
-- record_refund_result of 20261213100000: an OPay refund, like a bank transfer's, is paid by hand without a card route or
-- an approver.
-- ---------------------------------------------------------------------------
create or replace function public.record_refund_result(p_refund_id uuid, p_outcome text, p_provider_refund_id text,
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
  if p_manual_reference is not null and f.method not in ('bank_transfer', 'opay') and (r.route is distinct from 'by-hand'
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

comment on function public.record_refund_result(uuid, text, text, text, text, text, text, text, integer, text) is
  'Service role. Records Bachs accepting, paying or failing a refund, or a refund paid by hand (bank transfers and OPay payments; a card only once routed by hand, with an approver other than the operator). A report that contradicts the record changes nothing: the order is flagged refund-conflict and one alert is queued.';

-- ---------------------------------------------------------------------------
-- student_refund of 20261213100000: an OPay refund, like a bank transfer's, is being sent back to the account.
-- ---------------------------------------------------------------------------
create or replace function private.student_refund(p_order_id uuid) returns jsonb
language sql stable set search_path = '' as $$
  select case when o.status in ('refund-pending', 'refund-failed', 'refunded') then jsonb_build_object(
      'stage', case when o.status = 'refunded' then 'refunded'
        when o.status = 'refund-failed' or r.route = 'by-hand' then 'delayed'
        when f.method in ('bank_transfer', 'opay') then 'to-account'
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
