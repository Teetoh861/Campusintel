-- Student payment emails: one confirmation per paid plan, and a reminder 7 days and 1 day before the plan's last day.
-- The promo report's queue pattern (20261213200000): a read returns a snapshot, the app renders it, and the queue write
-- compares it with a fresh snapshot under a per-email try-lock. Only that write queues anything, and it freezes the
-- recipient, subject, plain text and HTML together before any attempt. Every retry sends exactly the frozen email.
--
-- Payments never wait on emails: there is no foreign key to payment_orders or entitlement_grants (no key-share lock on a
-- payment row), payment rows are only read, and every lock here is an email-only advisory try-lock. No payment function
-- is replaced. Both kinds start off; an operator switches them on (scripts/entitlements/ops.cjs student-emails-switch).

-- ---------------------------------------------------------------------------------------------------------------------
-- 1. Settings and the queue.
-- ---------------------------------------------------------------------------------------------------------------------
create table private.student_email_policy (
  singleton boolean primary key default true check (singleton),
  confirmations_on boolean not null default false,
  reminders_on boolean not null default false,
  -- Set the first time confirmations are switched on and never moved: plans paid before it get no confirmation (no
  -- backfill). Reminders do not use it: every paid plan gets its reminders, whenever it was paid.
  starts_from timestamptz,
  -- Emails whose first attempt starts on one Lagos day: a guard against a fault sending far more than expected. 50 on
  -- Resend's paid plan (owner, 21 Dec 2026); the operator changes it with student-emails-switch --daily-cap.
  daily_cap integer not null default 50 check (daily_cap between 1 and 1000),
  updated_at timestamptz not null default clock_timestamp(),
  updated_by text not null default 'system:migration' check (char_length(updated_by) between 1 and 120)
);
insert into private.student_email_policy default values;

create table private.student_emails (
  id uuid primary key default gen_random_uuid(),
  -- confirmation:<order>, or ending-7d|ending-1d:<order>:<plan part>:<last day>. A moved end gives a new key, so the
  -- corrected reminder is a new email and the queued one is cancelled as end-moved.
  email_key text not null check (email_key ~ ('^(confirmation:[0-9a-f-]{36}|ending-(7d|1d):[0-9a-f-]{36}:[12]:'
    || '[0-9]{4}-[0-9]{2}-[0-9]{2})$')),
  kind text not null check (kind in ('confirmation', 'ending-7d', 'ending-1d')),
  order_id uuid not null,
  plan_part smallint not null check (plan_part in (1, 2)),
  user_id uuid not null references auth.users (id) on delete cascade,
  last_day date,
  recipient text not null check (char_length(recipient) <= 254
    and recipient ~ '^[^[:space:]@,<>"()]{1,64}@[A-Za-z0-9-]{1,63}(\.[A-Za-z0-9-]{1,63})+$'),
  subject text not null check (char_length(subject) between 1 and 200 and subject !~ '[[:cntrl:]]'),
  body_text text not null check (char_length(body_text) between 1 and 20000),
  -- A simple HTML version: no images, styles sheets, scripts, frames or forms.
  body_html text not null check (char_length(body_html) between 1 and 60000
    and body_html !~* '<(img|link|style|script|iframe|object|embed|form|video|audio|picture|source)[[:space:]>/]'),
  send_before timestamptz not null,
  created_at timestamptz not null default clock_timestamp(),
  attempts integer not null default 0 check (attempts >= 0),
  next_try_at timestamptz not null default clock_timestamp(),
  -- Resend's Idempotency-Key is id:key_version. A fresh key is used only after an attempt Resend definitely refused
  -- and never once any attempt was uncertain, so an email Resend may have taken is never sent under a second key.
  key_version integer not null default 1 check (key_version >= 1),
  first_attempt_at timestamptz,
  first_uncertain_at timestamptz,
  -- An uncertain send not confirmed within 23 hours (Resend keeps keys 24 hours) is held for a person, never resent.
  held_at timestamptz,
  lease_token uuid,
  lease_until timestamptz,
  sent_at timestamptz,
  provider_email_id text check (provider_email_id ~ '^[A-Za-z0-9_-]{1,100}$'),
  cancelled_at timestamptz,
  cancel_reason text check (cancel_reason in ('refunded', 'grant-revoked', 'account-deleting', 'address-changed',
    'end-moved', 'access-continues', 'window-passed', 'late', 'refused')),
  last_error text check (last_error ~ '^[a-z0-9_.:-]{1,60}$'),
  check ((lease_token is null) = (lease_until is null)),
  check ((cancelled_at is null) = (cancel_reason is null)),
  check (sent_at is null or cancelled_at is null),
  check ((kind = 'confirmation') = (last_day is null)),
  check (kind <> 'confirmation' or plan_part = 1)
);
-- One email per key. An email cancelled because the address changed leaves room for one to the new address.
create unique index student_emails_one_per_key on private.student_emails (email_key)
  where cancel_reason is distinct from 'address-changed';
create index student_emails_unsent on private.student_emails (next_try_at)
  where sent_at is null and cancelled_at is null and held_at is null;
create index student_emails_user on private.student_emails (user_id);
create index student_emails_order on private.student_emails (order_id);
create index student_emails_created on private.student_emails (created_at);
create index student_emails_first_attempt on private.student_emails (first_attempt_at) where first_attempt_at is not null;

comment on table private.student_emails is
  'Queued student payment emails (confirmation, 7-day and 1-day plan reminders): the address, subject and both bodies '
  'frozen at queue time. Removed 90 days after creation (campusintell-student-email-purge) and with the account.';

create function private.student_email_frozen() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (new.id, new.email_key, new.kind, new.order_id, new.plan_part, new.user_id, new.last_day, new.recipient,
      new.subject, new.body_text, new.body_html, new.send_before, new.created_at) is distinct from
      (old.id, old.email_key, old.kind, old.order_id, old.plan_part, old.user_id, old.last_day, old.recipient,
      old.subject, old.body_text, old.body_html, old.send_before, old.created_at)
      or (old.sent_at is not null and new.sent_at is distinct from old.sent_at) then
    raise exception 'Queued student email content is frozen' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger student_email_frozen before update on private.student_emails
  for each row execute function private.student_email_frozen();
create function private.student_email_no_truncate() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'Student emails cannot be truncated' using errcode = '42501';
end;
$$;
create trigger student_emails_no_truncate before truncate on private.student_emails
  for each statement execute function private.student_email_no_truncate();

alter table private.student_email_policy enable row level security;
alter table private.student_emails enable row level security;
revoke all on table private.student_email_policy, private.student_emails from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------------------------------
-- 2. Shared rules. Reads only.
-- ---------------------------------------------------------------------------------------------------------------------
-- The account's address while it can receive these emails: a confirmed address of an account that is not deleted and
-- has no deletion job. Null otherwise.
create function private.student_email_address(p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select u.email from auth.users u
  where u.id = p_user and u.email_confirmed_at is not null and u.deleted_at is null
    and not exists (select 1 from private.account_deletion_jobs j where j.user_id = u.id)
    and char_length(u.email) <= 254
    and u.email ~ '^[^[:space:]@,<>"()]{1,64}@[A-Za-z0-9-]{1,63}(\.[A-Za-z0-9-]{1,63})+$';
$$;

-- An end is the exclusive instant after the last day it covers, so its last day is the Lagos day just before it.
create function private.student_email_last_day(p_end timestamptz) returns date
language sql stable set search_path = '' as $$
  select ((p_end - interval '1 microsecond') at time zone 'Africa/Lagos')::date;
$$;

-- When a reminder is due (09:00 Lagos) and until when it may still go (20:00 Lagos): the 7-day reminder from 7 days
-- before the last day until 3 days before it; the day-before reminder on the day before only.
create function private.student_email_window(p_kind text, p_last_day date, out due_at timestamptz,
  out until_at timestamptz)
language sql stable set search_path = '' as $$
  select ((p_last_day - case p_kind when 'ending-7d' then 7 else 1 end) + time '09:00') at time zone 'Africa/Lagos',
    ((p_last_day - case p_kind when 'ending-7d' then 3 else 1 end) + time '20:00') at time zone 'Africa/Lagos';
$$;

-- Whether other full access (the grants private.has_full_access() counts, read as get_my_entitlement reads them, or
-- tester access) runs on past this end, so the plan's end is not the end of the student's access.
create function private.student_access_continues(p_user uuid, p_grant uuid, p_end timestamptz) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.entitlement_grants x
      where x.user_id = p_user and x.id <> p_grant and x.revoked_at is null
        and (x.source <> 'trial' or x.trial_policy = 'seven-day') and x.starts_at <= p_end
        and case when x.order_id is not null then private.grant_effective_end(x) else x.ends_at end > p_end)
    or private.tester_access_ends(p_user, p_end) is not null;
$$;

-- The one email an order may have of this kind now, as the app renders it and the queue stores it, or null when none
-- is due. Content holds only what the email shows; the account id is for the queue row alone.
create function private.student_email_snapshot(p_kind text, p_order_id uuid, p_now timestamptz) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  pol private.student_email_policy;
  o private.payment_orders;
  g1 public.entitlement_grants;
  g2 public.entitlement_grants;
  g public.entitlement_grants;
  v_to text;
  v_name text;
  v_end timestamptz;
  v_last date;
  v_due timestamptz;
  v_until timestamptz;
begin
  if p_kind is null or p_kind not in ('confirmation', 'ending-7d', 'ending-1d') then
    raise exception 'Unknown student email' using errcode = '22023';
  end if;
  select * into strict pol from private.student_email_policy;
  select * into o from private.payment_orders where id = p_order_id;
  if o.id is null or o.status <> 'paid' or o.paid_at is null or o.paid_at > p_now or o.user_id is null then
    return null;
  end if;
  v_to := private.student_email_address(o.user_id);
  if v_to is null then return null; end if;
  select * into g1 from public.entitlement_grants where order_id = o.id and plan_part = 1;
  select * into g2 from public.entitlement_grants where order_id = o.id and plan_part = 2;
  select first_name into v_name from public.profiles where id = o.user_id;

  if p_kind = 'confirmation' then
    if not pol.confirmations_on or pol.starts_from is null or o.paid_at < pol.starts_from
        or o.paid_at <= p_now - interval '48 hours' or g1.id is null or g1.revoked_at is not null
        or (o.period = 'session' and (g2.id is null or g2.revoked_at is not null)) then
      return null;
    end if;
    -- The receipt's rows (plan, amount, paid, reference) and the plan's dates as Plan & Access shows them.
    return jsonb_build_object('email_key', 'confirmation:' || o.id, 'kind', p_kind, 'order_id', o.id, 'plan_part', 1,
      'user_id', o.user_id, 'last_day', null, 'recipient', v_to, 'send_before', o.paid_at + interval '48 hours',
      'content', jsonb_build_object('first_name', v_name, 'tier', o.tier, 'period', o.period,
        'amount_kobo', o.amount_kobo, 'paid_at', o.paid_at, 'session_label', o.term_session_label,
        'department', (select d.display_name from public.departments d
          where d.id = coalesce(g1.course_department_id, o.department_id)),
        -- The level the plan was bought at when a promo use recorded it, otherwise the student's level now.
        'level', (select l.display_name from public.academic_levels l where l.id = coalesce(
          (select u.academic_level_id from private.promo_code_uses u where u.order_id = o.id),
          (select p.academic_level_id from public.profiles p where p.id = o.user_id))),
        'first_period', (select ap.display_name from public.academic_periods ap where ap.id = o.term_period_id),
        'first_ends_at', private.grant_effective_end(g1),
        'second_period', case when o.period = 'session' then
          (select ap.display_name from public.academic_periods ap where ap.id = g2.term_period_id) end,
        'second_starts_at', case when o.period = 'session' then g2.starts_at end,
        'second_ends_at', case when o.period = 'session' then private.grant_effective_end(g2) end));
  end if;

  -- A reminder is about the plan's own end: a Semester plan's only part, a Session plan's Second Semester (none while
  -- that semester is still to be entered).
  if o.period = 'session' then g := g2; else g := g1; end if;
  if not pol.reminders_on or g.id is null or g.revoked_at is not null or g.source <> 'paid' then return null; end if;
  v_end := private.grant_effective_end(g);
  if v_end is null or v_end <= p_now then return null; end if;
  v_last := private.student_email_last_day(v_end);
  select w.due_at, w.until_at into v_due, v_until from private.student_email_window(p_kind, v_last) w;
  if p_now < v_due or p_now >= v_until or v_due < o.paid_at + interval '48 hours'
      or private.student_access_continues(o.user_id, g.id, v_end) then
    return null;
  end if;
  return jsonb_build_object('email_key', p_kind || ':' || o.id || ':' || g.plan_part || ':' || v_last, 'kind', p_kind,
    'order_id', o.id, 'plan_part', g.plan_part, 'user_id', o.user_id, 'last_day', v_last, 'recipient', v_to,
    'send_before', least(v_until, v_end),
    'content', jsonb_build_object('first_name', v_name, 'tier', o.tier, 'period', o.period, 'ends_at', v_end));
end;
$$;

-- Why a queued, unsent email must not go now, or null. Checked under the email's lock just before it is leased.
create function private.student_email_stop_reason(r private.student_emails, p_now timestamptz) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  o private.payment_orders;
  g public.entitlement_grants;
  g2 public.entitlement_grants;
  v_end timestamptz;
begin
  select * into o from private.payment_orders where id = r.order_id;
  if o.id is null or o.status <> 'paid' then return 'refunded'; end if;
  if not exists (select 1 from auth.users u where u.id = r.user_id and u.deleted_at is null)
      or exists (select 1 from private.account_deletion_jobs j where j.user_id = r.user_id) then
    return 'account-deleting';
  end if;
  if private.student_email_address(r.user_id) is distinct from r.recipient then return 'address-changed'; end if;
  select * into g from public.entitlement_grants where order_id = r.order_id and plan_part = r.plan_part;
  if g.id is null or g.revoked_at is not null then return 'grant-revoked'; end if;
  if r.kind = 'confirmation' then
    if o.period = 'session' then
      select * into g2 from public.entitlement_grants where order_id = r.order_id and plan_part = 2;
      if g2.id is null or g2.revoked_at is not null then return 'grant-revoked'; end if;
    end if;
    return case when p_now >= r.send_before then 'late' end;
  end if;
  v_end := private.grant_effective_end(g);
  if v_end is null or private.student_email_last_day(v_end) <> r.last_day then return 'end-moved'; end if;
  if private.student_access_continues(r.user_id, g.id, v_end) then return 'access-continues'; end if;
  return case when p_now >= r.send_before or p_now >= v_end then 'window-passed' end;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- 3. The sender's four steps (service role only). The private versions take the clock for tests; no API role chooses it.
-- ---------------------------------------------------------------------------------------------------------------------
-- Due emails not yet queued: confirmations first, then reminders by the plan's end.
create function private.student_emails_due(p_limit integer, p_now timestamptz) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare pol private.student_email_policy;
begin
  if p_limit is null or p_limit not between 1 and 50 then
    raise exception 'Invalid email limit' using errcode = '22023';
  end if;
  select * into strict pol from private.student_email_policy;
  return coalesce((select jsonb_agg(c.snapshot order by c.priority, c.at, c.snapshot->>'email_key') from (
    select * from (
      select private.student_email_snapshot('confirmation', o.id, p_now) as snapshot, 0 as priority, o.paid_at as at
        from private.payment_orders o
        where pol.confirmations_on and pol.starts_from is not null and o.status = 'paid'
          and o.paid_at >= greatest(pol.starts_from, p_now - interval '48 hours') and o.paid_at <= p_now
      union all
      select private.student_email_snapshot(k.kind, g.order_id, p_now), 1, x.ends_at
        from public.entitlement_grants g
        join private.payment_orders o on o.id = g.order_id and o.status = 'paid'
          and g.plan_part = case when o.period = 'session' then 2 else 1 end
        cross join lateral (select private.grant_effective_end(g) as ends_at) x
        cross join (values ('ending-7d'), ('ending-1d')) k(kind)
        where pol.reminders_on and g.source = 'paid' and g.revoked_at is null and g.ends_at > p_now
          and x.ends_at > p_now and x.ends_at <= p_now + interval '8 days'
    ) candidates
    where candidates.snapshot is not null and not exists (select 1 from private.student_emails e
      where e.email_key = candidates.snapshot->>'email_key' and e.cancel_reason is distinct from 'address-changed')
    order by candidates.priority, candidates.at, candidates.snapshot->>'email_key' limit p_limit) c), '[]'::jsonb);
end;
$$;

create function public.due_student_emails(p_limit integer default 20) returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.student_emails_due(p_limit, clock_timestamp());
$$;

-- Queue one rendered email if its snapshot is still exactly what the database would give now.
create function private.enqueue_student_email(p_snapshot jsonb, p_subject text, p_text text, p_html text,
  p_now timestamptz) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_snapshot jsonb; v_id uuid;
begin
  if p_snapshot is null or jsonb_typeof(p_snapshot) <> 'object' or p_subject is null or p_text is null or p_html is null
      or char_length(p_subject) not between 1 and 200 or p_subject ~ '[[:cntrl:]]'
      or char_length(p_text) not between 1 and 20000 or char_length(p_html) not between 1 and 60000 then
    raise exception 'Student email content required' using errcode = '22023';
  end if;
  if (p_snapshot->>'kind') is null or (p_snapshot->>'kind') not in ('confirmation', 'ending-7d', 'ending-1d')
      or (p_snapshot->>'order_id') is null
      or (p_snapshot->>'order_id') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return jsonb_build_object('state', 'changed');
  end if;
  if not pg_try_advisory_xact_lock(hashtextextended('student-email:' || (p_snapshot->>'email_key'), 0)) then
    return jsonb_build_object('state', 'changed');
  end if;
  v_snapshot := private.student_email_snapshot(p_snapshot->>'kind', (p_snapshot->>'order_id')::uuid, p_now);
  if v_snapshot is null or v_snapshot <> p_snapshot then return jsonb_build_object('state', 'changed'); end if;
  insert into private.student_emails (email_key, kind, order_id, plan_part, user_id, last_day, recipient, subject,
      body_text, body_html, send_before)
    values (v_snapshot->>'email_key', v_snapshot->>'kind', (v_snapshot->>'order_id')::uuid,
      (v_snapshot->>'plan_part')::smallint, (v_snapshot->>'user_id')::uuid, (v_snapshot->>'last_day')::date,
      v_snapshot->>'recipient', p_subject, p_text, p_html, (v_snapshot->>'send_before')::timestamptz)
    on conflict (email_key) where cancel_reason is distinct from 'address-changed' do nothing
    returning id into v_id;
  return jsonb_build_object('state', case when v_id is null then 'changed' else 'queued' end);
end;
$$;

create function public.queue_student_email(p_snapshot jsonb, p_subject text, p_text text, p_html text) returns jsonb
language sql security definer set search_path = '' as $$
  select private.enqueue_student_email(p_snapshot, p_subject, p_text, p_html, clock_timestamp());
$$;

-- Lease the next email that may go now, or none. An email that must never go is cancelled on the way; one that may go
-- later (its kind switched off, reminders outside 08:00-20:00 Lagos, or the day's cap reached) waits.
create function private.claim_student_email_at(p_lease_token uuid, p_now timestamptz)
returns table (email_id uuid, idempotency_key text, recipient text, subject text, body_text text, body_html text)
language plpgsql security definer set search_path = '' as $$
declare
  pol private.student_email_policy;
  r private.student_emails;
  v_reason text;
  v_day_start timestamptz := date_trunc('day', p_now at time zone 'Africa/Lagos') at time zone 'Africa/Lagos';
  v_hour integer := extract(hour from p_now at time zone 'Africa/Lagos');
begin
  if p_lease_token is null or p_now is null then raise exception 'Email lease required' using errcode = '22023'; end if;
  -- Resend keeps idempotency keys 24 hours. An uncertain send still unconfirmed after 23 is held for a person.
  update private.student_emails e set held_at = p_now, last_error = 'delivery-unknown', lease_token = null,
      lease_until = null
    where e.sent_at is null and e.cancelled_at is null and e.held_at is null
      and e.first_uncertain_at <= p_now - interval '23 hours' and (e.lease_until is null or e.lease_until <= p_now);
  select * into strict pol from private.student_email_policy;
  if (select count(*) from private.student_emails e where e.first_attempt_at >= v_day_start
      and e.first_attempt_at < v_day_start + interval '1 day') >= pol.daily_cap then
    return;
  end if;
  for r in select q.* from private.student_emails q
    where q.sent_at is null and q.cancelled_at is null and q.held_at is null and q.next_try_at <= p_now
      and (q.lease_until is null or q.lease_until <= p_now)
      and case when q.kind = 'confirmation' then pol.confirmations_on
        else pol.reminders_on and v_hour between 8 and 19 end
    order by (q.kind = 'confirmation') desc, q.next_try_at, q.created_at, q.id
    for update of q skip locked
  loop
    if not pg_try_advisory_xact_lock(hashtextextended('student-email:' || r.email_key, 0)) then continue; end if;
    v_reason := private.student_email_stop_reason(r, p_now);
    if v_reason is not null then
      update private.student_emails e set cancelled_at = p_now, cancel_reason = v_reason, lease_token = null,
          lease_until = null
        where e.id = r.id;
      continue;
    end if;
    -- A lease that ran out without an answer may have sent: that attempt counts as uncertain from when it began.
    update private.student_emails e set lease_token = p_lease_token, lease_until = p_now + interval '2 minutes',
        attempts = e.attempts + 1, first_attempt_at = coalesce(e.first_attempt_at, p_now),
        first_uncertain_at = coalesce(e.first_uncertain_at,
          case when e.lease_token is not null then e.lease_until - interval '2 minutes' end)
      where e.id = r.id;
    return query select r.id, r.id::text || ':' || r.key_version, r.recipient, r.subject, r.body_text, r.body_html;
    return;
  end loop;
end;
$$;

create function public.claim_student_email(p_lease_token uuid)
returns table (email_id uuid, idempotency_key text, recipient text, subject text, body_text text, body_html text)
language sql security definer set search_path = '' as $$
  select * from private.claim_student_email_at(p_lease_token, clock_timestamp());
$$;

-- Record one attempt: sent; refused (Resend will never take it: cancelled); not-taken (Resend definitely did not take
-- it: retry, under a fresh key unless an earlier attempt was uncertain); uncertain (it may have: retry under the same key).
create function private.finish_student_email_at(p_email_id uuid, p_lease_token uuid, p_outcome text, p_error text,
  p_provider_email_id text, p_now timestamptz) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r private.student_emails;
begin
  if p_email_id is null or p_lease_token is null or p_now is null
      or p_outcome is null or p_outcome not in ('sent', 'uncertain', 'not-taken', 'refused')
      or (p_error is not null and (p_outcome = 'sent' or p_error !~ '^[a-z0-9_.:-]{1,60}$'))
      or (p_provider_email_id is not null and (p_outcome <> 'sent' or p_provider_email_id !~ '^[A-Za-z0-9_-]{1,100}$')) then
    raise exception 'Invalid email result' using errcode = '22023';
  end if;
  select * into r from private.student_emails where id = p_email_id for update;
  if r.id is null or r.sent_at is not null or r.cancelled_at is not null or r.lease_token is distinct from p_lease_token then
    return jsonb_build_object('state', 'lease-lost');
  end if;
  if p_outcome = 'sent' then
    update private.student_emails set sent_at = p_now, provider_email_id = p_provider_email_id, last_error = null,
        lease_token = null, lease_until = null
      where id = r.id;
    return jsonb_build_object('state', 'sent');
  end if;
  if p_outcome = 'refused' then
    update private.student_emails set cancelled_at = p_now, cancel_reason = 'refused',
        last_error = coalesce(p_error, 'refused'), lease_token = null, lease_until = null
      where id = r.id;
    return jsonb_build_object('state', 'refused');
  end if;
  update private.student_emails set last_error = coalesce(p_error, 'unknown'), lease_token = null, lease_until = null,
      first_uncertain_at = case when p_outcome = 'uncertain' then coalesce(r.first_uncertain_at, p_now)
        else r.first_uncertain_at end,
      key_version = r.key_version + case when p_outcome = 'not-taken' and r.first_uncertain_at is null then 1 else 0 end,
      next_try_at = p_now + least(interval '1 hour', interval '5 minutes' * greatest(r.attempts, 1))
    where id = r.id;
  return jsonb_build_object('state', 'retry');
end;
$$;

create function public.finish_student_email(p_email_id uuid, p_lease_token uuid, p_outcome text,
  p_error text default null, p_provider_email_id text default null) returns jsonb
language sql security definer set search_path = '' as $$
  select private.finish_student_email_at(p_email_id, p_lease_token, p_outcome, p_error, p_provider_email_id,
    clock_timestamp());
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- 4. Operator commands: the switches, the daily cap, and a status that never shows an address, name, subject or body.
-- ---------------------------------------------------------------------------------------------------------------------
create function public.admin_set_student_emails(p_kind text, p_on boolean, p_daily_cap integer, p_actor text,
  p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare before private.student_email_policy; after private.student_email_policy;
begin
  perform private.require_operator_note(p_actor, p_reason);
  if (p_kind is null) <> (p_on is null) or (p_kind is not null and p_kind not in ('confirmations', 'reminders', 'all'))
      or (p_on is null and p_daily_cap is null) or (p_daily_cap is not null and p_daily_cap not between 1 and 1000) then
    raise exception 'Choose confirmations, reminders or all with on or off, and/or a daily cap from 1 to 1000'
      using errcode = '22023';
  end if;
  select * into strict before from private.student_email_policy for update;
  update private.student_email_policy set
      confirmations_on = case when p_kind in ('confirmations', 'all') then p_on else confirmations_on end,
      reminders_on = case when p_kind in ('reminders', 'all') then p_on else reminders_on end,
      starts_from = case when p_kind in ('confirmations', 'all') and p_on then coalesce(starts_from, clock_timestamp())
        else starts_from end,
      daily_cap = coalesce(p_daily_cap, daily_cap)
    where singleton
    returning * into after;
  if (after.confirmations_on, after.reminders_on, after.starts_from, after.daily_cap)
      is not distinct from (before.confirmations_on, before.reminders_on, before.starts_from, before.daily_cap) then
    return jsonb_build_object('state', 'unchanged', 'confirmations_on', after.confirmations_on,
      'reminders_on', after.reminders_on, 'starts_from', after.starts_from, 'daily_cap', after.daily_cap);
  end if;
  update private.student_email_policy set updated_at = clock_timestamp(), updated_by = 'operator:' || btrim(p_actor)
    where singleton returning * into after;
  perform private.log_entitlement_event(null, null, 'student-email.settings', 'operator:' || btrim(p_actor),
    jsonb_build_object('reason', btrim(p_reason), 'kind', p_kind, 'on', p_on, 'daily_cap', p_daily_cap,
      'before', jsonb_build_object('confirmations_on', before.confirmations_on, 'reminders_on', before.reminders_on,
        'daily_cap', before.daily_cap)));
  return jsonb_build_object('state', 'changed', 'confirmations_on', after.confirmations_on,
    'reminders_on', after.reminders_on, 'starts_from', after.starts_from, 'daily_cap', after.daily_cap);
end;
$$;

create function public.admin_student_emails(p_order_id uuid default null, p_days integer default 7) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_now timestamptz := clock_timestamp();
  v_day_start timestamptz := date_trunc('day', clock_timestamp() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos';
begin
  if p_days is null or p_days not between 1 and 90 then
    raise exception 'Days must be from 1 to 90' using errcode = '22023';
  end if;
  return jsonb_build_object('state', 'ok',
    'settings', (select jsonb_build_object('confirmations_on', confirmations_on, 'reminders_on', reminders_on,
      'starts_from', starts_from, 'daily_cap', daily_cap, 'updated_at', updated_at, 'updated_by', updated_by)
      from private.student_email_policy),
    'started_today', (select count(*) from private.student_emails where first_attempt_at >= v_day_start
      and first_attempt_at < v_day_start + interval '1 day'),
    'waiting', (select count(*) from private.student_emails where sent_at is null and cancelled_at is null
      and held_at is null),
    'held', (select count(*) from private.student_emails where held_at is not null and sent_at is null
      and cancelled_at is null),
    'emails', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'kind', e.kind, 'order_id', e.order_id,
        'plan_part', e.plan_part, 'last_day', e.last_day, 'created_at', e.created_at, 'send_before', e.send_before,
        'attempts', e.attempts, 'next_try_at', e.next_try_at, 'sent_at', e.sent_at, 'provider_email_id', e.provider_email_id,
        'held_at', e.held_at, 'cancelled_at', e.cancelled_at, 'cancel_reason', e.cancel_reason, 'last_error', e.last_error)
        order by e.created_at desc, e.id)
      from (select * from private.student_emails x
        where case when p_order_id is null then x.created_at >= v_now - make_interval(days => p_days)
          else x.order_id = p_order_id end
        order by x.created_at desc, x.id limit 200) e), '[]'::jsonb));
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- 5. Retention: 90 days from creation, daily, independently of traffic. The account's own rows go with the account.
-- ---------------------------------------------------------------------------------------------------------------------
create function private.purge_student_emails() returns integer
language plpgsql security definer set search_path = '' as $$
declare v_rows integer;
begin
  delete from private.student_emails where created_at < clock_timestamp() - interval '90 days'
    and (lease_until is null or lease_until <= clock_timestamp());
  get diagnostics v_rows = row_count;
  return v_rows;
end;
$$;
select cron.schedule('campusintell-student-email-purge', '37 3 * * *', 'select private.purge_student_emails()');

-- ---------------------------------------------------------------------------------------------------------------------
-- 6. Privileges.
-- ---------------------------------------------------------------------------------------------------------------------
revoke all on function private.student_email_frozen(), private.student_email_no_truncate(),
  private.student_email_address(uuid), private.student_email_last_day(timestamptz),
  private.student_email_window(text, date), private.student_access_continues(uuid, uuid, timestamptz),
  private.student_email_snapshot(text, uuid, timestamptz),
  private.student_email_stop_reason(private.student_emails, timestamptz),
  private.student_emails_due(integer, timestamptz),
  private.enqueue_student_email(jsonb, text, text, text, timestamptz),
  private.claim_student_email_at(uuid, timestamptz),
  private.finish_student_email_at(uuid, uuid, text, text, text, timestamptz),
  private.purge_student_emails(),
  public.due_student_emails(integer), public.queue_student_email(jsonb, text, text, text),
  public.claim_student_email(uuid), public.finish_student_email(uuid, uuid, text, text, text),
  public.admin_set_student_emails(text, boolean, integer, text, text), public.admin_student_emails(uuid, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.due_student_emails(integer), public.queue_student_email(jsonb, text, text, text),
  public.claim_student_email(uuid), public.finish_student_email(uuid, uuid, text, text, text),
  public.admin_set_student_emails(text, boolean, integer, text, text), public.admin_student_emails(uuid, integer)
  to service_role;
