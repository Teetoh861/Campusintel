-- Bachs' processing fee is not an overpayment (12 Dec 2026).
--
-- Since 1 Dec 2026 students pay Bachs' processing fee on top of the price (Bachs' account setting customer_pays_fee:
-- "added on top of the price", docs.bachs.io connect/reference/money). fulfil_payment flagged 'overpaid' whenever more
-- than the order amount arrived, and refund_assessment and both payments-health lists counted everything above the
-- order amount as excess. So every payment since 1 Dec was listed as excess due, and a plan refund returned the fee.
-- The 12 Dec order: a NGN 7,000 Standard Session paid by bank transfer, NGN 7,105 received, Bachs status succeeded,
-- listed with NGN 105 excess (Bachs' 1.5%).
--
-- The rule (docs.bachs.io guides/payments/statuses and the payment object, read 12 Dec 2026): Bachs' status says
-- whether the student paid more than Bachs asked for, and the charge's requested amount says what it asked for.
--   succeeded          "The payment was successfully collected": exactly what Bachs asked for (more is overpaid).
--   overpaid, accepted What Bachs asked for is the charge's "Requested amount" (charge.amount), recorded from now on in
--                      payment_fulfilments.requested_kobo. A payment recorded without it counts from the order amount.
-- What Bachs asked for is never less than the order amount, and less than the order amount is still amount-mismatch.
--   fee     what the student paid above the order amount, up to what Bachs asked for;
--   excess  what the student paid above what Bachs asked for. Only a fulfilled payment has either.
--
-- Refunds (owner, 12 Dec 2026): a standard refund returns the plan price and keeps the fee (Payment terms: "The
-- processing fee isn't refunded"); an our-fault refund returns everything the student paid, fee included; a payment
-- that granted no plan is refunded in full, as before. Each still subtracts an excess already refunded.
--
-- No row changes. A succeeded payment, the 12 Dec one included, has no excess from now on: it leaves both health lists
-- and is offered no excess refund. Its 'overpaid' label stays as history, and nothing acts on it.
-- fulfil_payment gains p_requested_kobo (default null), so the app released before this migration keeps working.
-- Only fulfil_payment, refund_assessment, refund_order and admin_payments_health change; two private helpers are added.

alter table private.payment_fulfilments add column requested_kobo bigint
  constraint payment_fulfilments_requested_kobo_check check (requested_kobo is null or requested_kobo > 0);
comment on column private.payment_fulfilments.requested_kobo is
  'What Bachs asked for (the charge''s requested amount, its processing fee included), as Bachs reported it when the payment was verified. Null for payments recorded before 20261212110000, or when Bachs reported none.';

-- What Bachs asked for: all of a succeeded payment, otherwise the requested amount Bachs reported (the order amount
-- when it reported none). Never less than the order amount.
create function private.payment_due_kobo(p_order_kobo bigint, p_provider_status text, p_received_kobo bigint,
  p_requested_kobo bigint) returns bigint
language sql immutable set search_path = '' as $$
  select greatest(p_order_kobo, case when p_provider_status = 'succeeded' then p_received_kobo
    else coalesce(p_requested_kobo, p_order_kobo) end);
$$;

-- A payment's fee (what the student paid above the order amount, up to what Bachs asked for) and excess (what the
-- student paid above what Bachs asked for). Only a fulfilled payment in the order's currency has either: any other
-- payment granted no plan and is refunded in full.
create function private.payment_fee_and_excess(p_order private.payment_orders, p_payment private.payment_fulfilments,
  out fee_kobo bigint, out excess_kobo bigint)
language sql immutable set search_path = '' as $$
  select case when x.counted then greatest(least(p_payment.amount_kobo, x.due_kobo) - p_order.amount_kobo, 0) else 0 end,
    case when x.counted then greatest(p_payment.amount_kobo - x.due_kobo, 0) else 0 end
  from (select p_payment.outcome = 'fulfilled' and p_payment.currency = p_order.currency as counted,
    private.payment_due_kobo(p_order.amount_kobo, p_payment.provider_status, p_payment.amount_kobo,
      p_payment.requested_kobo) as due_kobo) x;
$$;

-- fulfil_payment of 20261102190000 with p_requested_kobo: stored on the payment, and 'overpaid' only above what Bachs
-- asked for. The new parameter changes the signature, so the old function is dropped and its grants restored below.
drop function public.fulfil_payment(uuid, text, text, text, bigint, text, text, timestamptz, text, text);
create function public.fulfil_payment(p_order_id uuid, p_provider text, p_provider_payment_id text,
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
      or p_currency is null or p_currency !~ '^[A-Z]{3}$' or p_method is null or p_method not in ('card', 'bank_transfer')
      or p_source is null or p_source not in ('webhook', 'return', 'reconcile', 'operator')
      or p_actor is null or char_length(btrim(p_actor)) not between 1 and 120 then
    raise exception 'Only a provider-verified card or bank-transfer success can be fulfilled' using errcode = '22023';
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

-- The refund assessment of 20261117100000, with the fee and the excess of private.payment_fee_and_excess: Bachs'
-- processing fee is no excess, and fee_kobo is what a standard refund keeps.
create or replace function private.refund_assessment(p_order private.payment_orders, p_payment private.payment_fulfilments,
  p_identity_hashes text[], p_requested_at timestamptz) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_policy private.payment_policy;
  v_paid timestamptz := p_order.paid_at;
  v_now timestamptz := clock_timestamp();
  v_excess bigint := (private.payment_fee_and_excess(p_order, p_payment)).excess_kobo;
  v_fee bigint := (private.payment_fee_and_excess(p_order, p_payment)).fee_kobo;
  v_sets integer := 0; v_messages integer := 0; v_exams integer := 0; v_answers integer := 0; v_reveals integer := 0;
  v_topics integer := 0;
  v_used integer;
  v_reasons text[] := '{}';
  v_classes text[];
begin
  select * into strict v_policy from private.payment_policy;
  if p_payment.outcome = 'fulfilled' then
    -- Card excess goes through Bachs support, so only a bank-transfer excess is offered here.
    v_classes := array['standard', 'our-fault']
      || case when v_excess > 0 and p_payment.method <> 'card' then array['excess'] else '{}'::text[] end;
    select count(*) filter (where kind = 'campus-bot-reply'), count(*) filter (where kind = 'campus-bot-message'),
        count(*) filter (where kind = 'theory-reveal'),
        count(distinct coalesce(course_id::text, '') || ':' || ref) filter (where kind = 'notes-topic')
      into v_sets, v_messages, v_reveals, v_topics
      from private.plan_use_events u
      where u.order_id = p_order.id and u.occurred_at >= v_paid and u.occurred_at <= v_now
        and not private.payment_course_is_free(u.course_id);
    select count(*) into v_exams from public.quiz_attempts q
      where q.user_id = p_order.user_id and q.mode = 'exam' and q.created_at >= v_paid
        and q.created_at <= v_now and not private.payment_course_is_free(q.course_id);
    select count(*) into v_answers from public.quiz_attempt_answers a join public.quiz_attempts q on q.id = a.attempt_id
      where q.user_id = p_order.user_id and q.mode is distinct from 'exam' and a.answered_at >= v_paid
        and a.answered_at <= v_now and not private.payment_course_is_free(q.course_id);
    v_answers := v_answers + v_reveals;
    if p_requested_at > v_paid + make_interval(hours => v_policy.refund_window_hours) then
      v_reasons := v_reasons || 'window'::text;
    end if;
    if v_sets > v_policy.refund_campus_bot_replies_allowed then v_reasons := v_reasons || 'campus-bot'::text; end if;
    if v_messages > v_policy.refund_campus_bot_messages_allowed then
      v_reasons := v_reasons || 'campus-bot-messages'::text;
    end if;
    if v_exams > v_policy.refund_exams_allowed then v_reasons := v_reasons || 'exam'::text; end if;
    if v_answers > v_policy.refund_practice_answers_allowed then v_reasons := v_reasons || 'practice'::text; end if;
    if v_topics > v_policy.refund_notes_topics_allowed then v_reasons := v_reasons || 'notes'::text; end if;
  else
    v_classes := array['our-fault', 'duplicate'];
    v_reasons := array['no-plan'];
  end if;
  select count(*) into v_used from private.payment_refunds r
    where r.refund_class = 'standard' and r.status <> 'failed'
      and ((p_order.user_id is not null and r.user_id = p_order.user_id) or r.identity_hashes && p_identity_hashes);
  if p_payment.outcome = 'fulfilled' and v_used >= v_policy.refunds_per_student then
    v_reasons := v_reasons || 'limit'::text;
  end if;
  return jsonb_build_object('classes_allowed', to_jsonb(v_classes),
    'standard_allowed', cardinality(v_reasons) = 0, 'standard_refused', to_jsonb(v_reasons),
    'requested_at', p_requested_at, 'window_ends_at', v_paid + make_interval(hours => v_policy.refund_window_hours),
    'use_counted_until', v_now, 'excess_kobo', v_excess, 'fee_kobo', v_fee,
    'counts', jsonb_build_object('campus_bot_sets', v_sets, 'campus_bot_messages', v_messages,
      'exams_started', v_exams, 'practice_answers', v_answers, 'notes_topics', v_topics),
    'allowed', jsonb_build_object('campus_bot_sets', v_policy.refund_campus_bot_replies_allowed,
      'campus_bot_messages', v_policy.refund_campus_bot_messages_allowed,
      'exams_started', v_policy.refund_exams_allowed, 'practice_answers', v_policy.refund_practice_answers_allowed,
      'notes_topics', v_policy.refund_notes_topics_allowed),
    'refunds_used', v_used, 'refund_limit', v_policy.refunds_per_student,
    'amount_kobo', p_payment.amount_kobo, 'currency', p_payment.currency, 'method', p_payment.method);
end;
$$;

-- refund_order of 20261102200000. A standard refund returns the plan price: the payment less the fee and any excess
-- already refunded. Our-fault, duplicate and every refund of a payment that granted no plan return everything the
-- student paid, less any excess already refunded.
create or replace function public.refund_order(p_order_id uuid, p_class text, p_request_id uuid, p_identity_hashes text[],
  p_actor text, p_reason text, p_requested_at timestamptz default now(), p_payment_id uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid;
  v_now timestamptz;
  o private.payment_orders;
  f private.payment_fulfilments;
  r private.payment_refunds;
  v_hash text;
  v_assessment jsonb;
  v_revoked uuid[];
  v_result jsonb;
  v_amount bigint;
  v_excess private.payment_refunds;
begin
  perform private.require_operator_note(p_actor, p_reason);
  if p_order_id is null or p_class is null or p_class not in ('standard', 'our-fault', 'duplicate', 'excess')
      or p_request_id is null or p_requested_at is null or not private.refund_identity_ok(p_identity_hashes) then
    raise exception 'Invalid refund' using errcode = '22023';
  end if;
  select user_id into v_user from private.payment_orders where id = p_order_id;
  if v_user is not null then perform private.lock_course_access_scope(v_user); end if;
  select * into o from private.payment_orders where id = p_order_id for update;
  select * into f from private.payment_fulfilments where order_id = p_order_id
    and (case when p_payment_id is null then outcome <> 'extra-payment' else id = p_payment_id end) for update;
  perform 1 from public.entitlement_grants where order_id = p_order_id order by id for update;
  for v_hash in select distinct h from unnest(p_identity_hashes) h order by 1 loop
    perform pg_advisory_xact_lock(hashtextextended('refund-identity:' || v_hash, 0));
  end loop;
  perform pg_advisory_xact_lock(hashtextextended('refund-request:' || p_request_id::text, 0));
  -- Every lock is held: decide now, and nothing below waits.
  v_now := clock_timestamp();
  if p_class = 'excess' and f.method = 'card' then
    return jsonb_build_object('state', 'card-excess-support');
  end if;
  select * into r from private.payment_refunds where request_id = p_request_id;
  if r.id is not null then
    if r.order_id is distinct from p_order_id or r.refund_class <> p_class
        or (p_payment_id is not null and r.payment_id <> p_payment_id) then
      return jsonb_build_object('state', 'request-conflict');
    end if;
    return r.result || jsonb_build_object('refund_status', r.status);
  end if;
  if o.id is null then return jsonb_build_object('state', 'not-found'); end if;
  if f.id is null then return jsonb_build_object('state', 'not-paid', 'order_status', o.status); end if;
  if p_requested_at < f.created_at or p_requested_at > v_now then
    raise exception 'The request time must be between payment and now' using errcode = '22023';
  end if;
  select * into r from private.payment_refunds where payment_id = f.id and status <> 'failed'
    and (refund_class = 'excess') = (p_class = 'excess');
  if r.id is not null then return jsonb_build_object('state', 'already-refunding', 'refund_id', r.id); end if;
  -- A pending or failed excess must be settled before the plan can be refunded. Otherwise a failed excess
  -- could be stranded behind a refund that returned only the price. The settled excess alone is subtracted.
  select * into v_excess from private.payment_refunds where payment_id = f.id
    and (refund_class = 'excess') <> (p_class = 'excess')
    and (p_class <> 'excess' or status <> 'failed') order by created_at desc, id limit 1;
  if v_excess.id is not null then
    if p_class = 'excess' then
      return jsonb_build_object('state', 'already-refunding', 'refund_id', v_excess.id);
    elsif v_excess.status <> 'refunded' then
      return jsonb_build_object('state', 'excess-unsettled', 'refund_id', v_excess.id);
    elsif f.method = 'card' then
      -- Protect any historical card excess record; new card excess requests are refused above.
      return jsonb_build_object('state', 'provider-refund-used', 'refund_id', v_excess.id);
    end if;
  end if;
  v_assessment := private.refund_assessment(o, f, p_identity_hashes, p_requested_at);
  if not (v_assessment->'classes_allowed') ? p_class then
    return jsonb_build_object('state', 'class-not-allowed', 'assessment', v_assessment);
  end if;
  if p_class = 'standard' and not (v_assessment->>'standard_allowed')::boolean then
    return jsonb_build_object('state', 'refused', 'assessment', v_assessment);
  end if;
  v_amount := case when p_class = 'excess' then (v_assessment->>'excess_kobo')::bigint
    when p_class = 'standard' then f.amount_kobo - (v_assessment->>'fee_kobo')::bigint - coalesce(v_excess.amount_kobo, 0)
    else f.amount_kobo - coalesce(v_excess.amount_kobo, 0) end;

  if f.outcome = 'fulfilled' and p_class <> 'excess' then
    with revoked as (
      update public.entitlement_grants set revoked_at = v_now, revoked_by = left('refund:' || btrim(p_actor), 120),
          revoke_reason = btrim(p_reason)
        where order_id = o.id and revoked_at is null returning id)
    select coalesce(array_agg(id order by id), '{}') into v_revoked from revoked;
  else
    v_revoked := '{}';
  end if;
  insert into private.payment_refunds (payment_id, order_id, user_id, identity_hashes, refund_class, amount_kobo,
      currency, request_id, requested_at, actor, reason, result, created_at)
    values (f.id, o.id, o.user_id, p_identity_hashes, p_class, v_amount, f.currency, p_request_id,
      p_requested_at, btrim(p_actor), btrim(p_reason), '{}'::jsonb, v_now)
    returning * into r;
  v_result := jsonb_build_object('state', 'refund-pending', 'refund_id', r.id, 'order_id', o.id, 'payment_id', f.id,
    'refund_class', p_class, 'amount_kobo', v_amount, 'currency', f.currency, 'method', f.method,
    'provider', f.provider, 'provider_payment_id', f.provider_payment_id, 'idempotency_key', p_request_id,
    'payment_amount_kobo', f.amount_kobo, 'revoked_grant_ids', to_jsonb(v_revoked));
  update private.payment_refunds set result = v_result where id = r.id;
  perform private.log_entitlement_event(o.user_id, revoked_id, 'payment.refund-revoked',
      left('refund:' || btrim(p_actor), 120), jsonb_build_object('order_id', o.id, 'refund_id', r.id))
    from unnest(v_revoked) revoked_id;
  if f.outcome <> 'extra-payment' and p_class <> 'excess' then
    update private.payment_orders set status = 'refund-pending', updated_at = v_now where id = o.id;
  end if;
  perform private.log_payment_event(o.id, 'refund.requested', left('operator:' || btrim(p_actor), 120),
    jsonb_build_object('from', o.status, 'to', case when f.outcome = 'extra-payment' or p_class = 'excess' then o.status
        else 'refund-pending' end,
      'refund_id', r.id, 'refund_class', p_class, 'amount_kobo', v_amount, 'currency', f.currency,
      'payment_id', f.provider_payment_id, 'request_id', p_request_id));
  return v_result;
end;
$$;

-- admin_payments_health of 20261102210000. Both excess lists count only what was paid above what Bachs asked for, and
-- leave a payment once any refund of it has been paid: a plan refund returns whatever excess was not refunded first.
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
    'paid_grants_unbound', coalesce((select jsonb_agg(jsonb_build_object('order_id', order_id, 'grant_id', id,
      'part', plan_part, 'starts_at', starts_at)) from public.entitlement_grants where order_id is not null
      and revoked_at is null and course_term_id is null and starts_at < clock_timestamp() - interval '7 days'), '[]'::jsonb));
$$;

comment on function public.fulfil_payment(uuid, text, text, text, bigint, text, text, timestamptz, text, text, bigint) is
  'Service role only. The database cannot call Bachs: the caller must report a payment it has just verified with the provider (retrieved by API, never from webhook fields alone) whose status is succeeded, accepted or overpaid, with the amount Bachs asked for (p_requested_kobo, its processing fee included) when Bachs reports it. Grants only when the amount covers the order in its currency, and flags overpaid only above what Bachs asked for; one grant set per order and per provider payment, and every replay returns the first answer.';
comment on function public.refund_order(uuid, text, uuid, text[], text, text, timestamptz, uuid) is
  'Service role. Revokes every grant of the order and records the refund in one transaction, before any money moves. Standard: judged at p_requested_at, returns the plan price (Bachs'' processing fee is kept); our-fault and duplicate: any time, never counted, return everything paid. Every refund subtracts an excess already refunded.';

revoke all on function public.fulfil_payment(uuid, text, text, text, bigint, text, text, timestamptz, text, text, bigint),
  private.payment_due_kobo(bigint, text, bigint, bigint),
  private.payment_fee_and_excess(private.payment_orders, private.payment_fulfilments)
  from public, anon, authenticated, service_role;
grant execute on function public.fulfil_payment(uuid, text, text, text, bigint, text, text, timestamptz, text, text, bigint)
  to service_role;
