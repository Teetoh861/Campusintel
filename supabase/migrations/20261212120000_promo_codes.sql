-- Promo codes: LEGACY500 (12 Dec 2026).
--
-- Owner brief: NGN 500 off any paid plan (Standard or Plus, Semester or Session), once per student account, until an
-- operator switches it off. A valid code shows the price struck through, the new price and a short note naming the
-- promo. Every paid use is recorded for a later report to the student association (the report itself is not built
-- here). The confirm-screen wording is approved as planned (D4). Owner decision (12 Dec 2026): LEGACY500 is for
-- Accounting students only, both for who can use it and for what is reported to the association.
--
--   - private.promo_codes: each code's discount, the plans it applies to, an optional department and its on/off switch.
--     A code without a department applies to every student. LEGACY500 is seeded on, NGN 500 off all four plans, for
--     Accounting only (looked up by its department key).
--   - create_payment_order gains p_promo_code (default null, so the app released before this migration keeps working).
--     A valid code is copied onto the order with the catalogue price and the discount, and the order's amount is the
--     price less the discount: Bachs asks for that amount, with its processing fee on top as before. An unknown, ended,
--     used or other-plan code, or one for another department, refuses the order and creates nothing. The department is
--     the one on the student's own profile, read on the server. Switching a code off never changes an order already
--     created.
--   - fulfil_payment records the use (private.promo_code_uses) when a promo order grants its plan. A code is once per
--     account: order creation refuses a code the account has used. A second promo order can only be paid after the
--     first was refunded (a refunded plan no longer makes the second a duplicate): its plan is still granted, since the
--     student paid what we asked, no second use is recorded, and the order is flagged promo-reused for support.
--   - promo_code_quote answers the confirm screen: whether the student's code takes money off this plan now.
--   - Operators switch a code on or off (admin_set_promo_code, audited) and read its paid uses
--     (admin_promo_code_uses): plan, department, level, prices, time and the order's status. Never a name, email or
--     student id. A code for one department reports only uses in that department.
-- A student whose department changes after ordering can still pay that order (the price was decided when it was made):
-- the plan is granted for the new department and the order is flagged selection-changed, as for any changed selection.
-- The use is recorded with the department the plan is granted for, so the report leaves it out and lists it apart for
-- support.
-- Refunds need no change: a plan refund returns what the order cost, the discounted price (20261212110000). Receipts,
-- the return page and Plan & Access already show the order's amount, which is what the student paid.
-- Only create_payment_order, fulfil_payment and payment_detail_ok change; they are copied from their latest definitions
-- (20261102190000, 20261212110000 and 20261102190000).

-- ---------------------------------------------------------------------------
-- Codes and their uses.
-- ---------------------------------------------------------------------------
create table private.promo_codes (
  code text primary key check (code ~ '^[A-Z0-9]{3,32}$'),
  discount_kobo integer not null check (discount_kobo between 100 and 100000000),
  -- The plans it takes money off.
  plan_keys text[] not null check (cardinality(plan_keys) between 1 and 4
    and plan_keys <@ array['standard_semester', 'standard_session', 'plus_semester', 'plus_session']),
  -- Only students whose profile is in this department may use it; null: every department.
  department_id uuid references public.departments (id) on delete restrict,
  -- Off: no new order takes the code. Orders already created keep their price.
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by text not null check (char_length(updated_by) between 1 and 120)
);
-- LEGACY500: Accounting students only. The department is found by its key; without it the migration stops, rather
-- than seed a code every student could use.
do $$
declare v_accounting uuid;
begin
  select id into strict v_accounting from public.departments where key = 'accounting';
  insert into private.promo_codes (code, discount_kobo, plan_keys, department_id, updated_by) values ('LEGACY500', 50000,
    array['standard_semester', 'standard_session', 'plus_semester', 'plus_session'], v_accounting,
    'migration:20261212120000');
end;
$$;

-- A promo order keeps the catalogue price and the discount beside its amount, which is what the student is asked to
-- pay. An order without a code has all three null.
alter table private.payment_orders
  add column list_price_kobo integer,
  add column promo_code text references private.promo_codes (code) on delete restrict,
  add column promo_discount_kobo integer,
  add constraint payment_orders_promo_check check ((promo_code is null) = (promo_discount_kobo is null)
    and (promo_code is null) = (list_price_kobo is null)
    and (promo_code is null or (promo_discount_kobo > 0 and amount_kobo = list_price_kobo - promo_discount_kobo)));
-- promo-reused: a promo order granted after the account had already used the code (see fulfil_payment).
alter table private.payment_orders drop constraint payment_orders_flags_check;
alter table private.payment_orders add constraint payment_orders_flags_check check (flags <@ array['selection-changed',
  'overpaid', 'account-deletion', 'extra-payment', 'account-deleted', 'term-ended', 'promo-reused']);

-- Paid uses: one per account and code, one per order, written by fulfil_payment only. user_id is here for the
-- once-per-account rule alone: it is cleared when the account is deleted and never reported.
create table private.promo_code_uses (
  id bigint generated always as identity primary key,
  code text not null references private.promo_codes (code) on delete restrict,
  order_id uuid not null unique references private.payment_orders (id) on delete restrict,
  user_id uuid references auth.users (id) on delete set null,
  plan_key text not null check (plan_key in ('standard_semester', 'standard_session', 'plus_semester', 'plus_session')),
  -- The department and level the plan was granted for.
  department_id uuid not null references public.departments (id) on delete restrict,
  academic_level_id uuid references public.academic_levels (id) on delete restrict,
  list_price_kobo integer not null check (list_price_kobo > 0),
  discount_kobo integer not null check (discount_kobo > 0),
  -- What the plan cost after the discount: the order's amount. Bachs' processing fee is not part of it.
  amount_kobo integer not null check (amount_kobo > 0),
  used_at timestamptz not null,
  constraint promo_code_uses_amount_check check (amount_kobo = list_price_kobo - discount_kobo)
);
create unique index promo_code_uses_once on private.promo_code_uses (code, user_id);
comment on table private.promo_code_uses is
  'Paid promo code uses, once per account and code, for the report to the student association. No name or email; user_id only enforces the once rule and is cleared when the account is deleted.';

-- Uses are append-only, so a spent code cannot be given back by changing a row. The one change allowed is the foreign
-- key's own set-null when an account is deleted, as for plan use (plan_use_events_guard).
create function private.promo_code_uses_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and old.user_id is not null and new.user_id is null
      and (new.id, new.code, new.order_id, new.plan_key, new.department_id, new.academic_level_id, new.list_price_kobo,
        new.discount_kobo, new.amount_kobo, new.used_at)
        is not distinct from (old.id, old.code, old.order_id, old.plan_key, old.department_id, old.academic_level_id,
          old.list_price_kobo, old.discount_kobo, old.amount_kobo, old.used_at)
      and not exists (select 1 from auth.users where id = old.user_id) then
    return new;
  end if;
  raise exception 'Promo code uses are append-only' using errcode = '42501';
end;
$$;
create trigger promo_code_uses_append_only before update or delete on private.promo_code_uses
  for each row execute function private.promo_code_uses_guard();

alter table private.promo_codes enable row level security;
alter table private.promo_code_uses enable row level security;
-- Deny by default, like every payment table: students check a code through promo_code_quote only.
revoke all on table private.promo_codes, private.promo_code_uses from public, anon, authenticated, service_role;

-- payment_detail_ok of 20261102190000 with three more keys, so an order's creation records its promo code, discount and
-- catalogue price.
create or replace function private.payment_detail_ok(p_detail jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(p_detail) = 'object' and octet_length(p_detail::text) <= 2048
    and not exists (select 1 from jsonb_each(p_detail) d where d.key not in ('state', 'from', 'to', 'outcome',
      'amount_kobo', 'expected_kobo', 'currency', 'provider_status', 'method', 'source', 'checkout_id', 'payment_id',
      'refund_id', 'refund_class', 'provider_refund_id', 'manual', 'request_id', 'grant_id', 'plan', 'part',
      'term_id', 'flag', 'reason_code', 'expires_at', 'event_type', 'promo_code', 'discount_kobo', 'list_price_kobo')
      or jsonb_typeof(d.value) not in ('string', 'number', 'boolean', 'null'))
    -- References are opaque ids. No email address anywhere, and no card, account or bank-session number (13+ digits)
    -- in any other field.
    and position('@' in p_detail::text) = 0
    and not exists (select 1 from jsonb_each_text(p_detail) d where d.value is not null and (case when d.key in
      ('checkout_id', 'payment_id', 'refund_id', 'provider_refund_id', 'request_id', 'grant_id', 'term_id')
      then d.value !~ '^[A-Za-z0-9_.:-]{1,128}$' else d.value ~ '[0-9]{13,}' end));
$$;

-- Whether a code takes money off this plan for this student now: 'valid' with the amounts, or why not (invalid, ended,
-- not-for-department with the department's name, used, not-for-plan). p_department is the department on the student's
-- own profile, which the caller reads on the server. Read only: create_payment_order holds the code's row while it
-- decides.
create function private.promo_code_offer(p_user uuid, p_plan text, p_code text, p_price_kobo integer,
  p_department uuid) returns jsonb
language sql stable set search_path = '' as $$
  select case
    when c.code is null then jsonb_build_object('state', 'invalid')
    when not c.active then jsonb_build_object('state', 'ended')
    -- A code for one department: a student in any other department, or none, is told which department it is for.
    when c.department_id is not null and c.department_id is distinct from p_department
      then jsonb_build_object('state', 'not-for-department', 'department', d.display_name)
    when exists (select 1 from private.promo_code_uses u where u.code = c.code and u.user_id = p_user)
      then jsonb_build_object('state', 'used')
    -- Narrowed to other plans, or it would leave less than NGN 1 to pay.
    when p_price_kobo is null or not (p_plan = any (c.plan_keys)) or p_price_kobo - c.discount_kobo < 100
      then jsonb_build_object('state', 'not-for-plan')
    else jsonb_build_object('state', 'valid', 'code', c.code, 'discount_kobo', c.discount_kobo,
      'list_price_kobo', p_price_kobo, 'amount_kobo', p_price_kobo - c.discount_kobo) end
  from (select upper(btrim(p_code)) as code) typed left join private.promo_codes c on c.code = typed.code
    left join public.departments d on d.id = c.department_id;
$$;

-- ---------------------------------------------------------------------------
-- Order creation: create_payment_order of 20261102190000 with p_promo_code. The new parameter changes the signature, so
-- the old function is dropped and its grant and comment restored below.
-- ---------------------------------------------------------------------------
drop function public.create_payment_order(uuid, text, bigint, uuid, text, text);
create function public.create_payment_order(p_session_id uuid, p_plan text, p_expected_profile_revision bigint,
  p_request_id uuid, p_return_path text, p_provider text, p_promo_code text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid;
  v_now timestamptz;
  v_policy private.payment_policy;
  v_plan private.plan_catalogue;
  v_bot private.campus_bot_tiers;
  v_profile public.profiles;
  v_scope jsonb;
  v_term private.academic_terms;
  v_second uuid;
  -- The code as typed, trimmed and in capitals; null when there is none.
  v_code text := nullif(upper(btrim(p_promo_code)), '');
  v_offer jsonb;
  o private.payment_orders;
begin
  if p_plan is null or p_plan not in ('standard_semester', 'standard_session', 'plus_semester', 'plus_session')
      or p_expected_profile_revision is null
      or p_request_id is null or p_provider is null or p_provider not in ('bachs', 'fake')
      or char_length(p_promo_code) > 64 then
    raise exception 'Invalid payment order' using errcode = '22023';
  end if;
  if not private.payment_return_path_ok(p_return_path) then
    raise exception 'Invalid return path' using errcode = '22023';
  end if;
  v_user := private.ai_practice_session_user(p_session_id);
  if v_user is null then return jsonb_build_object('state', 'signed-out'); end if;
  perform private.lock_course_access_scope(v_user);
  perform pg_advisory_xact_lock(hashtextextended('payment-request:' || p_request_id::text, 0));
  -- The code's row, shared: switching it off waits for this order, or this order sees it off.
  if v_code is not null then
    perform 1 from private.promo_codes where code = v_code for share;
  end if;
  -- Every lock is held: decide on the wall clock now.
  v_now := clock_timestamp();
  if private.ai_practice_session_user(p_session_id) is distinct from v_user then
    return jsonb_build_object('state', 'signed-out');
  end if;
  select * into o from private.payment_orders where request_id = p_request_id;
  if o.id is not null then
    if o.user_id is distinct from v_user or o.plan_key <> p_plan or o.provider <> p_provider
        or o.return_path is distinct from p_return_path or o.promo_code is distinct from v_code then
      return jsonb_build_object('state', 'request-conflict');
    end if;
    return jsonb_build_object('state', 'existing', 'order', private.payment_order_summary(o));
  end if;
  if exists (select 1 from private.account_deletion_jobs where user_id = v_user) then
    return jsonb_build_object('state', 'account-restricted');
  end if;
  select * into strict v_policy from private.payment_policy;
  select * into v_plan from private.plan_catalogue where plan_key = p_plan;
  select * into v_bot from private.campus_bot_tiers where tier = v_plan.tier;
  if not v_policy.sales_open then return jsonb_build_object('state', 'sales-closed'); end if;
  if not v_plan.active then return jsonb_build_object('state', 'plan-unavailable'); end if;
  v_scope := private.current_course_scope(v_user, v_now);
  if v_scope->>'state' = 'missing-calendar' then return jsonb_build_object('state', 'sales-closed'); end if;
  if v_scope->>'state' <> 'ready' then return jsonb_build_object('state', 'needs-selection'); end if;
  select * into v_profile from public.profiles where id = v_user;
  if v_profile.revision <> p_expected_profile_revision then
    return jsonb_build_object('state', 'selection-changed', 'revision', v_profile.revision);
  end if;
  if (v_scope->>'ends_at')::timestamptz - make_interval(days => v_policy.sales_close_days) <= v_now then
    return jsonb_build_object('state', 'sales-closed');
  end if;
  select * into v_term from private.academic_terms where id = (v_scope->>'term_id')::uuid;
  if v_plan.period = 'session' then
    if not exists (select 1 from public.academic_periods where id = v_term.academic_period_id
        and key = 'first-semester') then
      return jsonb_build_object('state', 'plan-unavailable');
    end if;
    select id into v_second from public.academic_periods where key = 'second-semester';
    if v_second is null then return jsonb_build_object('state', 'plan-unavailable'); end if;
  end if;
  if exists (select 1 from public.entitlement_grants g where g.user_id = v_user and g.order_id is not null
      and g.revoked_at is null and g.term_session_label = v_term.session_label
      and g.term_period_id in (v_term.academic_period_id, v_second)) then
    return jsonb_build_object('state', 'already-paid');
  end if;
  -- An unknown, ended, used or other-plan code, or one for a department other than the one on the student's profile
  -- (read above, under the account lock), refuses the order: nothing is created.
  if v_code is not null then
    v_offer := private.promo_code_offer(v_user, p_plan, v_code, v_plan.price_kobo, v_profile.department_id);
    if v_offer->>'state' <> 'valid' then return jsonb_build_object('state', 'promo-' || (v_offer->>'state')); end if;
  end if;
  select * into o from private.payment_orders where user_id = v_user and plan_key = p_plan and term_id = v_term.id
      and provider = p_provider and profile_revision = v_profile.revision and return_path is not distinct from p_return_path
      and promo_code is not distinct from v_code
      and ((status = 'created' and expires_at > v_now) or (status = 'pending' and checkout_expires_at > v_now))
    order by created_at desc limit 1;
  if o.id is not null then return jsonb_build_object('state', 'existing', 'order', private.payment_order_summary(o)); end if;

  insert into private.payment_orders (user_id, request_id, plan_key, tier, period, amount_kobo, currency, ai_sets,
      campus_bot_session_tokens, campus_bot_week_tokens, term_id, term_session_label, term_period_id, second_period_id, department_id, profile_revision, provider,
      return_path, expires_at, created_at, updated_at, list_price_kobo, promo_code, promo_discount_kobo)
    values (v_user, p_request_id, p_plan, v_plan.tier, v_plan.period,
      v_plan.price_kobo - coalesce((v_offer->>'discount_kobo')::integer, 0), v_plan.currency,
      v_plan.ai_sets_per_term, v_bot.session_tokens, v_bot.week_tokens, v_term.id, v_term.session_label, v_term.academic_period_id, v_second,
      v_profile.department_id, v_profile.revision, p_provider, p_return_path,
      v_now + make_interval(mins => v_policy.checkout_minutes), v_now, v_now,
      case when v_code is not null then v_plan.price_kobo end, v_code, (v_offer->>'discount_kobo')::integer)
    returning * into o;
  perform private.log_payment_event(o.id, 'order.created', 'system:checkout', jsonb_build_object('plan', o.plan_key,
    'amount_kobo', o.amount_kobo, 'currency', o.currency, 'term_id', o.term_id, 'expires_at', o.expires_at,
    'request_id', o.request_id, 'promo_code', o.promo_code, 'discount_kobo', o.promo_discount_kobo,
    'list_price_kobo', o.list_price_kobo));
  return jsonb_build_object('state', 'created', 'order', private.payment_order_summary(o));
end;
$$;

-- ---------------------------------------------------------------------------
-- Fulfilment: fulfil_payment of 20261212110000. A promo order that grants its plan records the code's use.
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
-- The confirm screen (student, live session only): whether the code they typed takes money off this plan now.
-- Nothing is written or held; the order checks the code again when they pay.
-- ---------------------------------------------------------------------------
create function public.promo_code_quote(p_plan text, p_code text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_price integer; v_department uuid;
begin
  if v_user is null or not private.has_live_account_session() then
    raise exception 'Account session required' using errcode = '42501';
  end if;
  if p_code is null or char_length(p_code) > 64 then return jsonb_build_object('state', 'invalid'); end if;
  select price_kobo into v_price from private.plan_catalogue where plan_key = p_plan and active;
  if v_price is null then return jsonb_build_object('state', 'not-for-plan'); end if;
  -- The department on the student's own profile: never anything the browser sends.
  select department_id into v_department from public.profiles where id = v_user;
  return private.promo_code_offer(v_user, p_plan, p_code, v_price, v_department);
end;
$$;

-- ---------------------------------------------------------------------------
-- Operators (service role). The switch is audited in entitlement_events with the actor and reason.
-- ---------------------------------------------------------------------------
create function public.admin_set_promo_code(p_code text, p_active boolean, p_actor text, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_code text := upper(btrim(p_code)); v_before boolean;
begin
  perform private.require_operator_note(p_actor, p_reason);
  if p_active is null then raise exception 'On or off required' using errcode = '22023'; end if;
  -- No key update: it waits for an order being created with the code, and never holds up a payment, whose use row
  -- only checks that the code exists.
  select active into v_before from private.promo_codes where code = v_code for no key update;
  if v_before is null then return jsonb_build_object('state', 'not-found'); end if;
  if v_before = p_active then return jsonb_build_object('state', 'unchanged', 'code', v_code, 'active', p_active); end if;
  update private.promo_codes set active = p_active, updated_at = now(), updated_by = left('operator:' || p_actor, 120)
    where code = v_code;
  perform private.log_entitlement_event(null, null, case when p_active then 'payment.promo-on' else 'payment.promo-off' end,
    left('operator:' || p_actor, 120), jsonb_build_object('reason', p_reason, 'code', v_code));
  return jsonb_build_object('state', 'changed', 'code', v_code, 'active', p_active);
end;
$$;

-- A code's setting and its paid uses, for the report: plan, department, level, prices, time and the order's status now
-- (refunds included). A code for one department reports only uses in that department; a use in another (the student's
-- department changed between ordering and paying) is listed apart, for support. Never a name, email or student id.
create function public.admin_promo_code_uses(p_code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when c.code is null then jsonb_build_object('state', 'not-found') else jsonb_build_object('state', 'ok',
    'code', c.code, 'active', c.active, 'discount_kobo', c.discount_kobo, 'plans', to_jsonb(c.plan_keys),
    'department', cd.display_name, 'updated_at', c.updated_at, 'updated_by', c.updated_by,
    'use_count', (select count(*) from private.promo_code_uses u where u.code = c.code
      and (c.department_id is null or u.department_id = c.department_id)),
    'uses', coalesce((select jsonb_agg(jsonb_build_object('order_id', u.order_id, 'plan', u.plan_key,
        'department', d.display_name, 'level', l.display_name, 'list_price_kobo', u.list_price_kobo,
        'discount_kobo', u.discount_kobo, 'amount_kobo', u.amount_kobo, 'used_at', u.used_at, 'order_status', o.status)
        order by u.used_at, u.id)
      from private.promo_code_uses u join private.payment_orders o on o.id = u.order_id
        join public.departments d on d.id = u.department_id
        left join public.academic_levels l on l.id = u.academic_level_id
      where u.code = c.code and (c.department_id is null or u.department_id = c.department_id)), '[]'::jsonb),
    'other_department_orders', coalesce((select jsonb_agg(jsonb_build_object('order_id', u.order_id, 'plan', u.plan_key,
        'department', d.display_name, 'status', o.status) order by u.used_at, u.id)
      from private.promo_code_uses u join private.payment_orders o on o.id = u.order_id
        join public.departments d on d.id = u.department_id
      where u.code = c.code and u.department_id <> c.department_id), '[]'::jsonb),
    -- Paid with the code again after a refund (no second use is recorded): for support.
    'reused_orders', coalesce((select jsonb_agg(jsonb_build_object('order_id', o.id, 'plan', o.plan_key,
        'status', o.status) order by o.created_at)
      from private.payment_orders o where o.promo_code = c.code and 'promo-reused' = any (o.flags)), '[]'::jsonb)) end
  from (select upper(btrim(p_code)) as code) typed left join private.promo_codes c on c.code = typed.code
    left join public.departments cd on cd.id = c.department_id;
$$;

comment on function public.create_payment_order(uuid, text, bigint, uuid, text, text, text) is
  'Service role. Creates (or returns) the order for the verified session''s student: sales open, courses confirmed at the shown revision, the semester not closing and not already paid. Price and allowances are copied from the catalogue; a valid promo code (p_promo_code) takes its discount off the price, and an unknown, ended, used or other-plan code, or one for another department than the student''s profile, refuses the order.';
comment on function public.promo_code_quote(text, text) is
  'The signed-in student''s check of a promo code for one plan (the confirm screen): valid with the amounts, or invalid, ended, not-for-department (with the department''s name, from the student''s own profile), used or not-for-plan. Nothing is written.';
comment on function public.admin_set_promo_code(text, boolean, text, text) is
  'Service role. Switches a promo code on or off for new orders, audited with the actor and reason. Orders already created keep their price.';
comment on function public.admin_promo_code_uses(text) is
  'Service role. A promo code''s setting and its paid uses: plan, department, level, prices, time and the order''s status. A code for one department reports only uses in it; others are listed apart for support. Never a name, email or student id.';

revoke all on function public.create_payment_order(uuid, text, bigint, uuid, text, text, text),
  public.promo_code_quote(text, text), public.admin_set_promo_code(text, boolean, text, text),
  public.admin_promo_code_uses(text), private.promo_code_offer(uuid, text, text, integer, uuid),
  private.promo_code_uses_guard()
  from public, anon, authenticated, service_role;
grant execute on function public.promo_code_quote(text, text) to authenticated;
grant execute on function public.create_payment_order(uuid, text, bigint, uuid, text, text, text),
  public.admin_set_promo_code(text, boolean, text, text), public.admin_promo_code_uses(text)
  to service_role;
