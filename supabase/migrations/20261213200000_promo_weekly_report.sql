-- Anonymous weekly promo reports. A read produces a candidate; the sender renders it with planName/naira, then the
-- queue write compares it with a fresh database snapshot under a report-only lock. Only that write queues anything:
-- the anonymous content, subject and body are frozen together, before any attempt. No payment/check/alert lock is used.
create table private.promo_report_recipients (
  code text not null references private.promo_codes (code) on delete restrict,
  email text not null check (email = lower(btrim(email)) and char_length(email) <= 254
    and email ~ '^[^[:space:]@,<>"()]{1,64}@[A-Za-z0-9-]{1,63}(\.[A-Za-z0-9-]{1,63})+$'),
  enabled boolean not null default true,
  primary key (code, email)
);

-- Separate from append-only uses. Automatic entries preserve the classification of a deleted operator/tester account,
-- whose profile/tester row and use.user_id would otherwise disappear. No student identifier is copied here.
create table private.promo_report_exclusions (
  order_id uuid primary key references private.promo_code_uses (order_id) on delete restrict,
  kind text not null check (kind in ('manual', 'operator', 'tester')),
  excluded_at timestamptz not null default clock_timestamp(),
  actor text not null check (char_length(btrim(actor)) between 1 and 120),
  reason text not null check (char_length(btrim(reason)) between 3 and 500)
);

create table private.promo_reports (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  recipient text not null,
  week_start date not null check (extract(isodow from week_start) = 1),
  content jsonb not null check (jsonb_typeof(content) = 'object'),
  subject text not null check (char_length(subject) between 1 and 200 and subject !~ '[[:cntrl:]@]'),
  body text not null check (char_length(body) > 0 and position('@' in body) = 0),
  -- Internal reconciliation of changes to earlier totals. These ids never enter content or the email.
  counted_use_ids bigint[] not null,
  created_at timestamptz not null default clock_timestamp(),
  attempts integer not null default 0 check (attempts >= 0),
  next_try_at timestamptz not null default clock_timestamp(),
  first_attempt_at timestamptz,
  lease_token uuid,
  lease_until timestamptz,
  sent_at timestamptz,
  cancelled_at timestamptz,
  last_error text check (last_error ~ '^[a-z0-9_.:-]{1,60}$'),
  foreign key (code, recipient) references private.promo_report_recipients (code, email) on delete restrict,
  unique (code, recipient, week_start),
  check ((lease_token is null) = (lease_until is null))
);
create index promo_reports_unsent on private.promo_reports (next_try_at) where sent_at is null and cancelled_at is null;

create function private.promo_report_frozen() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op <> 'UPDATE' or (new.id, new.code, new.recipient, new.week_start, new.content, new.subject, new.body,
      new.counted_use_ids, new.created_at) is distinct from (old.id, old.code, old.recipient, old.week_start, old.content,
      old.subject, old.body, old.counted_use_ids, old.created_at) then
    raise exception 'Queued report content is frozen' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger promo_report_frozen before update or delete on private.promo_reports
  for each row execute function private.promo_report_frozen();
create function private.promo_report_no_truncate() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'Promo reports cannot be truncated' using errcode = '42501';
end;
$$;
create trigger promo_reports_no_truncate before truncate on private.promo_reports
  for each statement execute function private.promo_report_no_truncate();

alter table private.promo_report_recipients enable row level security;
alter table private.promo_report_exclusions enable row level security;
alter table private.promo_reports enable row level security;
revoke all on table private.promo_report_recipients, private.promo_report_exclusions, private.promo_reports
  from public, anon, authenticated, service_role;

create function private.promo_report_account_kind(p_user uuid) returns text
language sql stable set search_path = '' as $$
  select case
    when exists (select 1 from public.profiles where id = p_user and role = 'operator') then 'operator'
    when exists (select 1 from private.tester_accounts where user_id = p_user) then 'tester' end;
$$;

create function private.promo_report_keep_account_exclusions() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_kind text := private.promo_report_account_kind(old.id);
begin
  if v_kind is not null then
    insert into private.promo_report_exclusions (order_id, kind, actor, reason)
      select order_id, v_kind, 'system:account-deletion', 'Operator or tester account removed'
      from private.promo_code_uses where user_id = old.id on conflict (order_id) do nothing;
  end if;
  return old;
end;
$$;
create trigger promo_report_keep_account_exclusions before delete on auth.users
  for each row execute function private.promo_report_keep_account_exclusions();

create function private.promo_report_omissions(p_use private.promo_code_uses) returns text[]
language sql stable set search_path = '' as $$
  select array_remove(array[
    case when c.department_id is not null and c.department_id <> p_use.department_id then 'other-department' end,
    case when o.status = 'refunded' then 'refunded' end,
    private.promo_report_account_kind(p_use.user_id), x.kind], null)
  from private.promo_codes c join private.payment_orders o on o.id = p_use.order_id
    left join private.promo_report_exclusions x on x.order_id = p_use.order_id where c.code = p_use.code;
$$;

create function public.admin_set_promo_report_to(p_code text, p_to text[], p_actor text, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_code text := upper(btrim(p_code)); v_to text[]; v_before text[];
begin
  perform private.require_operator_note(p_actor, p_reason);
  if p_to is null or cardinality(p_to) > 5 or array_ndims(p_to) > 1 then
    raise exception 'Up to five report addresses required' using errcode = '22023';
  end if;
  select coalesce(array_agg(lower(btrim(e)) order by lower(btrim(e))), '{}'::text[]) into v_to from unnest(p_to) e;
  if exists (select 1 from unnest(v_to) e where e is null or char_length(e) > 254
      or e !~ '^[^[:space:]@,<>"()]{1,64}@[A-Za-z0-9-]{1,63}(\.[A-Za-z0-9-]{1,63})+$')
      or cardinality(v_to) <> (select count(distinct e) from unnest(v_to) e) then
    raise exception 'Invalid or duplicate report address' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('promo-report:' || v_code, 0));
  if not exists (select 1 from private.promo_codes where code = v_code) then
    return jsonb_build_object('state', 'not-found');
  end if;
  select coalesce(array_agg(email order by email), '{}'::text[]) into v_before
    from private.promo_report_recipients where code = v_code and enabled;
  if v_before = v_to then return jsonb_build_object('state', 'unchanged', 'code', v_code, 'to', v_to); end if;
  -- Removal cannot overtake an admitted send. The command waits and repeats this transaction; until it succeeds the
  -- old list remains in place. Claims use this same report-only lock, so no send can slip between this check and removal.
  if exists (select 1 from private.promo_reports where code = v_code and not (recipient = any (v_to))
      and sent_at is null and cancelled_at is null and lease_until > clock_timestamp()) then
    return jsonb_build_object('state', 'sending');
  end if;
  update private.promo_report_recipients set enabled = false where code = v_code and not (email = any (v_to));
  insert into private.promo_report_recipients (code, email) select v_code, e from unnest(v_to) e
    on conflict (code, email) do update set enabled = true where not promo_report_recipients.enabled;
  update private.promo_reports set cancelled_at = clock_timestamp(), lease_token = null, lease_until = null
    where code = v_code and not (recipient = any (v_to)) and sent_at is null and cancelled_at is null;
  perform private.log_entitlement_event(null, null, 'payment.promo-report-to', left('operator:' || p_actor, 120),
    jsonb_build_object('code', v_code, 'before', v_before, 'to', v_to, 'reason', p_reason));
  return jsonb_build_object('state', 'changed', 'code', v_code, 'to', v_to);
end;
$$;

create function public.admin_exclude_promo_report_order(p_order_id uuid, p_actor text, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_operator_note(p_actor, p_reason);
  if not exists (select 1 from private.promo_code_uses where order_id = p_order_id) then
    raise exception 'Order has no recorded promo use' using errcode = '22023';
  end if;
  insert into private.promo_report_exclusions (order_id, kind, actor, reason)
    values (p_order_id, 'manual', left('operator:' || p_actor, 120), p_reason) on conflict (order_id) do nothing;
  if not found then return jsonb_build_object('state', 'unchanged'); end if;
  perform private.log_entitlement_event(null, null, 'payment.promo-report-exclude', left('operator:' || p_actor, 120),
    jsonb_build_object('order_id', p_order_id, 'reason', p_reason));
  return jsonb_build_object('state', 'excluded');
end;
$$;

-- Only the owner/test connection can choose p_now. Public wrappers always read the database clock. A candidate is
-- not a queued report; if uses, exclusions, recipients or the last sent report change before enqueue, it is refused.
create function private.promo_report_snapshot(p_code text, p_to text, p_now timestamptz) returns jsonb
language sql stable set search_path = '' as $$
  with scope as (
    select c.*, d.display_name as department,
      date_trunc('week', (p_now at time zone 'Africa/Lagos') - interval '8 hours')::date - 7 as week_start
    from private.promo_codes c join private.promo_report_recipients r on r.code = c.code and r.enabled and r.email = p_to
      left join public.departments d on d.id = c.department_id where c.code = p_code
  ), previous as (
    select r.id, r.counted_use_ids from private.promo_reports r where r.code = p_code and r.recipient = p_to
      and r.sent_at is not null order by r.week_start desc limit 1
  ), uses as (
    select u.*, private.promo_report_omissions(u) as omissions from private.promo_code_uses u cross join scope s
      where u.code = s.code and u.used_at < ((s.week_start + 7)::timestamp at time zone 'Africa/Lagos')
  ), counted as (select * from uses where cardinality(omissions) = 0)
  select jsonb_build_object('code', s.code, 'recipient', p_to, 'week_start', s.week_start,
    'previous_report_id', (select id from previous),
    'counted_use_ids', coalesce((select jsonb_agg(id order by id) from counted), '[]'::jsonb),
    'content', jsonb_build_object('code', s.code, 'department', s.department, 'week_start', s.week_start,
      'started_on', (s.created_at at time zone 'Africa/Lagos')::date, 'first_report', not exists (select 1 from previous),
      'week_count', (select count(*) from counted where used_at >= (s.week_start::timestamp at time zone 'Africa/Lagos')),
      'total_count', (select count(*) from counted),
      'week_discount_kobo', (select coalesce(sum(discount_kobo), 0) from counted
        where used_at >= (s.week_start::timestamp at time zone 'Africa/Lagos')),
      'total_discount_kobo', (select coalesce(sum(discount_kobo), 0) from counted),
      'earlier_refunded', (select count(*) from uses where id = any (coalesce((select counted_use_ids from previous), '{}'))
        and 'refunded' = any (omissions)),
      'earlier_removed', (select count(*) from uses where id = any (coalesce((select counted_use_ids from previous), '{}'))
        and cardinality(omissions) > 0 and not ('refunded' = any (omissions))),
      'payments', coalesce((select jsonb_agg(jsonb_build_object('day', (used_at at time zone 'Africa/Lagos')::date,
          'plan', plan_key, 'amount_kobo', amount_kobo) order by used_at, id) from counted
        where not exists (select 1 from previous) or used_at >= (s.week_start::timestamp at time zone 'Africa/Lagos')),
        '[]'::jsonb)))
  from scope s where s.week_start + 7 > (s.created_at at time zone 'Africa/Lagos')::date
    and not exists (select 1 from private.promo_reports r where r.code = s.code and r.recipient = p_to
      and (r.week_start >= s.week_start or (r.sent_at is null and r.cancelled_at is null
        and r.last_error is distinct from 'delivery-unknown')));
$$;

create function public.due_promo_reports(p_limit integer default 5) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if p_limit is null or p_limit not between 1 and 5 then
    raise exception 'Invalid report limit' using errcode = '22023';
  end if;
  return coalesce((select jsonb_agg(snapshot order by code, email) from (
    select * from (select r.code, r.email, private.promo_report_snapshot(r.code, r.email, clock_timestamp()) as snapshot
      from private.promo_report_recipients r where enabled) candidates
    where snapshot is not null order by code, email limit p_limit) due), '[]'::jsonb);
end;
$$;

create function private.enqueue_promo_report(p_snapshot jsonb, p_subject text, p_body text, p_now timestamptz) returns jsonb
language plpgsql set search_path = '' as $$
declare v_snapshot jsonb; v_id uuid;
begin
  if p_snapshot is null or p_subject is null or p_body is null then
    raise exception 'Report content required' using errcode = '22023';
  end if;
  if not pg_try_advisory_xact_lock(hashtextextended('promo-report:' || (p_snapshot->>'code'), 0)) then
    return jsonb_build_object('state', 'changed');
  end if;
  v_snapshot := private.promo_report_snapshot(p_snapshot->>'code', p_snapshot->>'recipient', p_now);
  if v_snapshot is null or v_snapshot <> p_snapshot then return jsonb_build_object('state', 'changed'); end if;
  insert into private.promo_reports (code, recipient, week_start, content, subject, body, counted_use_ids)
    values (v_snapshot->>'code', v_snapshot->>'recipient', (v_snapshot->>'week_start')::date, v_snapshot->'content',
      p_subject, p_body, array(select jsonb_array_elements_text(v_snapshot->'counted_use_ids')::bigint))
    on conflict (code, recipient, week_start) do nothing returning id into v_id;
  return jsonb_build_object('state', case when v_id is null then 'changed' else 'queued' end);
end;
$$;

create function public.queue_promo_report(p_snapshot jsonb, p_subject text, p_body text) returns jsonb
language sql security definer set search_path = '' as $$
  select private.enqueue_promo_report(p_snapshot, p_subject, p_body, clock_timestamp());
$$;

create function public.claim_promo_report(p_lease_token uuid)
returns table (report_id uuid, recipient text, subject text, body text)
language plpgsql security definer set search_path = '' as $$
declare r private.promo_reports;
begin
  if p_lease_token is null then raise exception 'Report lease required' using errcode = '22023'; end if;
  -- Resend retains keys for 24 h. An uncertain delivery is held for review before that expires, never retried with a
  -- forgotten key. This affects reports alone; alerts keep their existing behaviour.
  update private.promo_reports set last_error = 'delivery-unknown', lease_token = null, lease_until = null
    where sent_at is null and cancelled_at is null and first_attempt_at <= clock_timestamp() - interval '23 hours'
      and (lease_until is null or lease_until <= clock_timestamp()) and last_error is distinct from 'delivery-unknown';
  for r in select q.* from private.promo_reports q join private.promo_report_recipients a
      on a.code = q.code and a.email = q.recipient and a.enabled
    where q.sent_at is null and q.cancelled_at is null and q.next_try_at <= clock_timestamp()
      and q.last_error is distinct from 'delivery-unknown'
      and (q.lease_until is null or q.lease_until <= clock_timestamp())
    order by q.next_try_at, q.created_at, q.id for update of q skip locked
  loop
    if not pg_try_advisory_xact_lock(hashtextextended('promo-report:' || r.code, 0)) then continue; end if;
    -- The recipient is read again after the lock (the setter may have removed it while we waited on the row).
    if not exists (select 1 from private.promo_report_recipients where code = r.code and email = r.recipient and enabled)
      then continue; end if;
    update private.promo_reports set lease_token = p_lease_token, lease_until = clock_timestamp() + interval '2 minutes',
      attempts = attempts + 1, first_attempt_at = coalesce(first_attempt_at, clock_timestamp()) where id = r.id;
    return query select r.id, r.recipient, r.subject, r.body;
    return;
  end loop;
end;
$$;

create function public.finish_promo_report(p_report_id uuid, p_lease_token uuid, p_sent boolean, p_error text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r private.promo_reports;
begin
  if p_report_id is null or p_lease_token is null or p_sent is null
      or (p_error is not null and (p_sent or p_error !~ '^[a-z0-9_.:-]{1,60}$')) then
    raise exception 'Invalid report result' using errcode = '22023';
  end if;
  select * into r from private.promo_reports where id = p_report_id for update;
  if r.id is null or r.sent_at is not null or r.cancelled_at is not null or r.lease_token is distinct from p_lease_token then
    return jsonb_build_object('state', 'lease-lost');
  end if;
  if p_sent then
    update private.promo_reports set sent_at = clock_timestamp(), lease_token = null, lease_until = null where id = r.id;
    return jsonb_build_object('state', 'sent');
  end if;
  update private.promo_reports set last_error = coalesce(p_error, 'unknown'), lease_token = null, lease_until = null,
      next_try_at = clock_timestamp() + least(interval '1 hour', interval '5 minutes' * greatest(r.attempts, 1))
    where id = r.id;
  return jsonb_build_object('state', 'retry');
end;
$$;

-- admin_promo_code_uses of 20261212120000, with additional top-level keys only. Existing support output is unchanged.
create or replace function public.admin_promo_code_uses(p_code text) returns jsonb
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
      from private.payment_orders o where o.promo_code = c.code and 'promo-reused' = any (o.flags)), '[]'::jsonb),
    'report_to', coalesce((select jsonb_agg(email order by email) from private.promo_report_recipients
      where code = c.code and enabled), '[]'::jsonb),
    'report_last_sent', coalesce((select jsonb_agg(to_jsonb(x)) from (select distinct on (recipient)
      recipient, week_start, sent_at from private.promo_reports where code = c.code and sent_at is not null
      order by recipient, week_start desc) x), '[]'::jsonb),
    'reports_unsent', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'recipient', recipient,
      'week_start', week_start, 'attempts', attempts, 'last_error', last_error, 'next_try_at', next_try_at)
      order by week_start, recipient) from private.promo_reports
      where code = c.code and sent_at is null and cancelled_at is null), '[]'::jsonb),
    'report_excluded_uses', coalesce((select jsonb_agg(jsonb_build_object('order_id', u.order_id,
      'reasons', private.promo_report_omissions(u)) order by u.used_at, u.id) from private.promo_code_uses u
      where u.code = c.code and cardinality(private.promo_report_omissions(u)) > 0), '[]'::jsonb)) end
  from (select upper(btrim(p_code)) as code) typed left join private.promo_codes c on c.code = typed.code
    left join public.departments cd on cd.id = c.department_id;
$$;

revoke all on function private.promo_report_account_kind(uuid), private.promo_report_keep_account_exclusions(),
  private.promo_report_frozen(), private.promo_report_no_truncate(),
  private.promo_report_omissions(private.promo_code_uses), private.promo_report_snapshot(text, text, timestamptz),
  private.enqueue_promo_report(jsonb, text, text, timestamptz),
  public.admin_set_promo_report_to(text, text[], text, text), public.admin_exclude_promo_report_order(uuid, text, text),
  public.due_promo_reports(integer), public.queue_promo_report(jsonb, text, text), public.claim_promo_report(uuid),
  public.finish_promo_report(uuid, uuid, boolean, text) from public, anon, authenticated, service_role;
grant execute on function public.admin_set_promo_report_to(text, text[], text, text),
  public.admin_exclude_promo_report_order(uuid, text, text), public.due_promo_reports(integer),
  public.queue_promo_report(jsonb, text, text), public.claim_promo_report(uuid),
  public.finish_promo_report(uuid, uuid, boolean, text) to service_role;
