-- supabase/migrations/20261209184428_work_access.sql — Admin site PR 3a (docs/admin-site/PLAN.md, sections 3, 5 and 7):
-- the database side of dedicated work accounts.
--   * The capability map's database copy, generated from lib/work/capabilities.ts by scripts/work/capability-sql.cjs.
--   * One guard every work function runs first: a live Auth session that passed the code step with an authenticator
--     added on the work pages, an active Admin membership (locked), and an open work session: idle after 30 minutes,
--     over after 12 hours.
--   * Codes used once, step-up proofs bound to one request and payload, and requests that run once.
--   * Invitations: the owner's statement (the first Admin, and the way back when no Admin is left) and Admin invitations.
--   * Bounded rate limits, and audit records for sign-in, codes, authenticators, sessions, invitations and the team.
-- Closed like PR 2: every new table is private with RLS on and no policy, every new function is revoked from PUBLIC and
-- every API role, and nothing calls any of it. PR 3b grants the work_* entry points in public with the routes that
-- call them: the server-only ones to service_role, the signed-in ones to authenticated. Only PR 2's records
-- (20261209154500) gain columns, checks and guards; no other existing table, function, policy, grant or trigger
-- changes, and students see no difference. Session IDs given to the server-only functions come from validated Auth
-- responses.
-- Errors: CW401 sign in to the work account again; CW440 idle, enter a code to continue; CW428 a fresh code is needed;
-- CW409 already used for something else; 55000 not now; 42501 not allowed; 22023 invalid input.

-- ---------------------------------------------------------------------------
-- PR 2's records. Invitations now say who issued them: 'member' ones come from an Admin; 'bootstrap' (the first Admin)
-- and 'restore' (an Admin again when no Admin is left, D10) come from the database owner's statement, without an
-- inviter. principal_id is the work account created when its join starts; revoked_at ends an invitation early.
-- ---------------------------------------------------------------------------
alter table private.team_invitations
  alter column invited_by drop not null,
  add column kind text not null default 'member' constraint team_invitations_kind_check
    check (kind in ('member', 'bootstrap', 'restore')),
  add column principal_id uuid unique references private.admin_principals (id) on delete restrict,
  add column revoked_at timestamptz,
  add column revoked_by uuid references private.admin_principals (id) on delete restrict,
  add constraint team_invitations_issuer_check check (case when kind = 'member' then invited_by is not null
    else invited_by is null and account_class = 'admin' end),
  add constraint team_invitations_revoked_check check ((revoked_by is null or revoked_at is not null)
    and (revoked_at is null or (revoked_at >= created_at and consumed_at is null)));
create index team_invitations_email_idx on private.team_invitations (email);

create function private.team_invitations_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Invitations are kept; revoking is a state' using errcode = '42501';
  elsif tg_op = 'INSERT' then
    if new.consumed_at is not null or new.revoked_at is not null or new.revoked_by is not null
        or new.principal_id is not null then
      raise exception 'An invitation starts unused' using errcode = '42501';
    end if;
  elsif (new.id, new.token_hash, new.email, new.account_class, new.roles, new.invited_by, new.created_at,
        new.expires_at, new.kind)
      is distinct from (old.id, old.token_hash, old.email, old.account_class, old.roles, old.invited_by,
        old.created_at, old.expires_at, old.kind)
      or (old.principal_id is not null and new.principal_id is distinct from old.principal_id)
      or (old.consumed_at is not null and new.consumed_at is distinct from old.consumed_at)
      or (old.revoked_at is not null
        and (new.revoked_at, new.revoked_by) is distinct from (old.revoked_at, old.revoked_by)) then
    raise exception 'An invitation keeps its terms and is linked, used or revoked once' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger team_invitations_guard before insert or update or delete on private.team_invitations
  for each row execute function private.team_invitations_guard();
create trigger team_invitations_no_truncate before truncate on private.team_invitations
  for each statement execute function private.refuse_change();

-- A 'restore' membership comes from a restore invitation. Like the bootstrap Admin it has no inviter; unlike it, there
-- may be more than one over time. PR 2's guard still makes the bootstrap Admin the first member.
alter table private.team_memberships
  add column restore boolean not null default false,
  drop constraint team_memberships_inviter_check,
  add constraint team_memberships_inviter_check check (case
    when bootstrap then invited_by is null and account_class = 'admin' and not restore
    when restore then invited_by is null and account_class = 'admin'
    else invited_by is not null and invited_by <> principal_id end);

create function private.team_memberships_restore_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.restore is distinct from old.restore then
    raise exception 'A membership keeps its restore mark' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger team_memberships_restore_guard before update on private.team_memberships
  for each row execute function private.team_memberships_restore_guard();

-- A request keeps what it binds and finishes once.
create function private.action_requests_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Action requests are kept' using errcode = '42501';
  end if;
  if old.status <> 'pending'
      or (new.id, new.actor_id, new.request_id, new.session_id, new.capability, new.target_kind, new.target_id,
        new.payload_hash, new.needs_approval, new.created_at, new.expires_at)
      is distinct from (old.id, old.actor_id, old.request_id, old.session_id, old.capability, old.target_kind,
        old.target_id, old.payload_hash, old.needs_approval, old.created_at, old.expires_at) then
    raise exception 'A request keeps what it binds and finishes once' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger action_requests_guard before update or delete on private.action_requests
  for each row execute function private.action_requests_guard();
create trigger action_requests_no_truncate before truncate on private.action_requests
  for each statement execute function private.refuse_change();

-- A proof records when Auth verified the code it follows (auth.mfa_amr_claims.updated_at for that session): one
-- verification gives one proof. It keeps what it binds and is used once.
alter table private.step_up_proofs
  add column verified_at timestamptz,
  add constraint step_up_proofs_one_per_verification unique (session_id, verified_at);

create function private.step_up_proofs_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Step-up proofs are kept' using errcode = '42501';
  end if;
  if old.consumed_at is not null
      or (new.id, new.proof_hash, new.actor_id, new.session_id, new.request_id, new.capability, new.target_kind,
        new.target_id, new.payload_hash, new.created_at, new.expires_at, new.verified_at)
      is distinct from (old.id, old.proof_hash, old.actor_id, old.session_id, old.request_id, old.capability,
        old.target_kind, old.target_id, old.payload_hash, old.created_at, old.expires_at, old.verified_at) then
    raise exception 'A proof keeps what it binds and is used once' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger step_up_proofs_guard before update or delete on private.step_up_proofs
  for each row execute function private.step_up_proofs_guard();
create trigger step_up_proofs_no_truncate before truncate on private.step_up_proofs
  for each statement execute function private.refuse_change();

-- ---------------------------------------------------------------------------
-- New records.
-- ---------------------------------------------------------------------------
-- Authenticators added on the work pages. Only these count: a factor enrolled any other way (the Auth API directly,
-- the dashboard) never opens work access. Removal is a state; the row stays.
create table private.work_factors (
  factor_id uuid primary key,
  principal_id uuid not null references private.admin_principals (id) on delete restrict,
  added_at timestamptz not null default clock_timestamp(),
  removed_at timestamptz,
  constraint work_factors_removed_check check (removed_at is null or removed_at >= added_at)
);
create index work_factors_principal_idx on private.work_factors (principal_id) where removed_at is null;

create function private.work_factors_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Work authenticators are kept; removal is a state' using errcode = '42501';
  end if;
  if old.removed_at is not null
      or (new.factor_id, new.principal_id, new.added_at) is distinct from (old.factor_id, old.principal_id, old.added_at) then
    raise exception 'A work authenticator keeps its account and is removed once' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger work_factors_guard before update or delete on private.work_factors
  for each row execute function private.work_factors_guard();
create trigger work_factors_no_truncate before truncate on private.work_factors
  for each statement execute function private.refuse_change();

-- Work sessions (D6, D7): one per Auth session that passed the code step on the work pages. Idle after 30 minutes
-- without a page or an action (background checks do not count), then a code continues it; over after 12 hours, then a
-- full sign-in. last_code_at is when Auth last verified a code in it, so each verification is used once. A new
-- sign-in ends the account's other work session ('replaced').
create table private.work_sessions (
  session_id uuid primary key,
  principal_id uuid not null references private.admin_principals (id) on delete restrict,
  started_at timestamptz not null default clock_timestamp(),
  last_activity_at timestamptz not null default clock_timestamp(),
  last_code_at timestamptz not null,
  ends_at timestamptz not null,
  ended_at timestamptz,
  end_reason text constraint work_sessions_end_reason_check check (end_reason in ('signed_out', 'replaced')),
  constraint work_sessions_length_check check (ends_at = started_at + interval '12 hours'),
  constraint work_sessions_end_check check ((ended_at is null) = (end_reason is null)
    and (ended_at is null or ended_at >= started_at))
);
create index work_sessions_open_idx on private.work_sessions (principal_id) where ended_at is null;

create function private.work_sessions_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Work sessions are kept' using errcode = '42501';
  end if;
  if old.ended_at is not null
      or (new.session_id, new.principal_id, new.started_at, new.ends_at)
        is distinct from (old.session_id, old.principal_id, old.started_at, old.ends_at)
      or new.last_activity_at < old.last_activity_at or new.last_code_at < old.last_code_at then
    raise exception 'A work session keeps its account and times, and ends once' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger work_sessions_guard before update or delete on private.work_sessions
  for each row execute function private.work_sessions_guard();
create trigger work_sessions_no_truncate before truncate on private.work_sessions
  for each statement execute function private.refuse_change();

-- Codes already entered (PR 3 condition 4): Auth accepts the same authenticator code again for about 90 seconds with a
-- new challenge, so the server claims each code here first, in the Auth session it is entered in, as a digest keyed
-- with its own secret, never the code. A repeat within 3 minutes is refused, in any session. A verification Auth
-- records in that session then uses the claim. Older rows are deleted as the account claims codes.
create table private.work_code_claims (
  principal_id uuid not null references private.admin_principals (id) on delete restrict,
  code_digest text not null check (code_digest ~ '^[0-9a-f]{64}$'),
  session_id uuid not null,
  claimed_at timestamptz not null default clock_timestamp(),
  used_at timestamptz,
  primary key (principal_id, code_digest)
);

-- Rate limits (D12, PR 3 condition 6): one row per counted attempt, plus one marker when a limit first refuses in its
-- window, the only refusal that is audited, so a flood adds nothing. Buckets are digests: the server's keyed ones for
-- an email or a network address, or digests of internal IDs. Rows older than their window are deleted as the same
-- limit is used.
create table private.work_rate_events (
  id bigint generated always as identity primary key,
  action text not null check (action in ('sign_in.origin', 'sign_in.email', 'code.failure', 'invite.admin',
    'join.origin', 'join.step', 'join.email')),
  bucket text not null check (bucket ~ '^[0-9a-f]{64}$'),
  refused boolean not null default false,
  created_at timestamptz not null default clock_timestamp()
);
create index work_rate_events_bucket_idx on private.work_rate_events (action, bucket, created_at);
create index work_rate_events_age_idx on private.work_rate_events (action, created_at);

-- Devices that signed in to each work account, by a digest the server keys from the work device cookie (D9: a new
-- device is a security event for every Admin). No fingerprint or address.
create table private.work_devices (
  principal_id uuid not null references private.admin_principals (id) on delete restrict,
  device_digest text not null check (device_digest ~ '^[0-9a-f]{64}$'),
  first_seen_at timestamptz not null default clock_timestamp(),
  last_seen_at timestamptz not null default clock_timestamp(),
  primary key (principal_id, device_digest)
);

alter table private.work_factors enable row level security;
alter table private.work_sessions enable row level security;
alter table private.work_code_claims enable row level security;
alter table private.work_rate_events enable row level security;
alter table private.work_devices enable row level security;
revoke all on table private.work_factors, private.work_sessions, private.work_code_claims, private.work_rate_events,
  private.work_devices
  from public, anon, authenticated, service_role;
revoke all on sequence private.work_rate_events_id_seq from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- The capability map.
-- ---------------------------------------------------------------------------
-- BEGIN GENERATED (scripts/work/capability-sql.cjs): lib/work/capabilities.ts, map version 1. Do not edit by hand.
create or replace function private.work_capability_map_version() returns integer
language sql immutable set search_path = '' as $$
  select 1;
$$;

-- An Admin holds every capability; staff hold the union of their roles' capabilities; anything else holds nothing.
create or replace function private.work_capability_allowed(p_capability text, p_account_class text, p_roles text[])
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(case p_account_class
    when 'admin' then p_capability = any (array[
      'security.view_events',
      'self.authenticators.change',
      'self.authenticators.view',
      'team.invite_admin',
      'team.revoke_invitation',
      'team.view',
      'work.enter'
    ]::text[])
    when 'staff' then case p_capability
      when 'work.enter' then p_roles && array['content', 'host', 'support']::text[]
      else false end
    else false end, false);
$$;

create or replace function private.work_capability_fresh_code(p_capability text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(p_capability = any (array[
    'self.authenticators.change',
    'team.invite_admin',
    'team.revoke_invitation'
  ]::text[]), false);
$$;

create or replace function private.work_capability_approval(p_capability text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(p_capability = any (array[]::text[]), false);
$$;

-- What the server hands to work pages, in code-point order like the map.
create or replace function private.work_capability_list(p_account_class text, p_roles text[]) returns text[]
language sql immutable set search_path = '' as $$
  select coalesce(array_agg(c order by c collate "C"), '{}'::text[])
    from unnest(array[
      'security.view_events',
      'self.authenticators.change',
      'self.authenticators.view',
      'team.invite_admin',
      'team.revoke_invitation',
      'team.view',
      'work.enter'
    ]::text[]) c
    where private.work_capability_allowed(c, p_account_class, p_roles);
$$;

revoke all on function private.work_capability_map_version(), private.work_capability_allowed(text, text, text[]),
  private.work_capability_fresh_code(text), private.work_capability_approval(text),
  private.work_capability_list(text, text[])
  from public, anon, authenticated, service_role;
-- END GENERATED (scripts/work/capability-sql.cjs)

-- ---------------------------------------------------------------------------
-- Helpers. None is callable by an API role; the work_* functions below run them as their owner.
-- ---------------------------------------------------------------------------
-- A random 256-bit token: two version-4 UUIDs (244 random bits from the server's strong random source), as URL-safe
-- base64 without padding, 43 characters. Invitation links and step-up proofs; only their sha256 is ever stored.
create function private.work_token() returns text
language sql volatile set search_path = '' as $$
  select translate(rtrim(encode(uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid()), 'base64'), '='),
    '+/', '-_');
$$;

create function private.work_sha256(p_text text) returns text
language sql stable set search_path = '' as $$
  select encode(sha256(convert_to(p_text, 'UTF8')), 'hex');
$$;

-- A work email as invitations keep it: trimmed, lower-case, one @, 3 to 254 characters; null when it is not one.
create function private.work_email(p_email text) returns text
language sql immutable set search_path = '' as $$
  select case when e.v ~ '^[^@[:space:]]+@[^@[:space:]]+$' and char_length(e.v) between 3 and 254 then e.v end
    from (select lower(btrim(p_email)) as v) e;
$$;

-- The Auth session p_session of p_user is live: it exists, is within its time box, the email is confirmed and the
-- account is neither banned nor deleted. The checks of private.has_live_auth_session, for a session ID the server took
-- from a validated Auth response, or the caller's own.
create function private.work_live_session(p_user uuid, p_session uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from auth.sessions s join auth.users u on u.id = s.user_id
    where s.id = p_session and s.user_id = p_user
      and (s.not_after is null or s.not_after > clock_timestamp())
      and u.email_confirmed_at is not null
      and (u.banned_until is null or u.banned_until <= clock_timestamp())
      and u.deleted_at is null);
$$;

-- The account behind an Auth session ID; null when the session is gone.
create function private.work_session_user(p_session uuid) returns uuid
language sql stable set search_path = '' as $$
  select user_id from auth.sessions where id = p_session;
$$;

-- The caller's own Auth session ID, from their verified token; null when it is missing or malformed.
create function private.work_jwt_session() returns uuid
language sql stable set search_path = '' as $$
  select case when c.s ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    then c.s::uuid end
    from (select auth.jwt() ->> 'session_id' as s) c;
$$;

-- The work account (principal) linked to an Auth account, if any.
create function private.work_principal(p_user uuid) returns uuid
language sql stable set search_path = '' as $$
  select id from private.admin_principals where user_id = p_user;
$$;

-- The work pages create work accounts with this mark in app_metadata, which only the server's secret key can set.
create function private.work_account_marked(p_user uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from auth.users where id = p_user
    and raw_app_meta_data ->> 'campusintell_account' = 'work');
$$;

-- The work account behind an email, when the email belongs to one (only then is a refused sign-in recorded).
create function private.work_principal_by_email(p_email text) returns uuid
language sql stable set search_path = '' as $$
  select p.id from private.admin_principals p join auth.users u on u.id = p.user_id
    where lower(u.email) = private.work_email(p_email) and u.raw_app_meta_data ->> 'campusintell_account' = 'work'
    order by p.created_at, p.id limit 1;
$$;

-- An authenticator added on the work pages, not removed, and still a verified TOTP factor of this account in Auth.
create function private.work_factor_active(p_principal uuid, p_user uuid, p_factor uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from private.work_factors w join auth.mfa_factors f on f.id = w.factor_id
    where w.factor_id = p_factor and w.principal_id = p_principal and w.removed_at is null
      and f.user_id = p_user and f.status = 'verified' and f.factor_type = 'totp');
$$;

create function private.work_factor_count(p_principal uuid, p_user uuid) returns integer
language sql stable set search_path = '' as $$
  select count(*)::integer from private.work_factors w join auth.mfa_factors f on f.id = w.factor_id
    where w.principal_id = p_principal and w.removed_at is null
      and f.user_id = p_user and f.status = 'verified' and f.factor_type = 'totp';
$$;

create function private.work_audit(p_action text, p_actor uuid, p_target_kind text, p_target_id uuid,
  p_capability text default null, p_request uuid default null, p_metadata jsonb default '{}'::jsonb)
returns void language sql volatile set search_path = '' as $$
  insert into private.admin_audit_events (actor_id, action, capability, target_kind, target_id, action_request_id,
      metadata)
    values (p_actor, p_action, p_capability, p_target_kind, p_target_id, p_request, coalesce(p_metadata, '{}'::jsonb));
$$;

-- An active Admin: an active Admin membership whose work account still has its Auth account. (PR 3b marks a deleted
-- account's membership removed; until then a deleted account simply stops counting.) A banned Admin still counts: the
-- way back from a ban is lifting it.
create function private.work_active_admin(p_principal uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from private.team_memberships m
    join private.admin_principals p on p.id = m.principal_id
    join auth.users u on u.id = p.user_id
    where m.principal_id = p_principal and m.state = 'active' and m.account_class = 'admin');
$$;

-- The way back (D10): true once the team exists and no active Admin is left.
create function private.work_owner_may_restore() returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from private.team_memberships)
    and not exists (select 1 from private.team_memberships m where private.work_active_admin(m.principal_id));
$$;

-- 'valid', or why an invitation link does not work: 'invalid', 'used', 'revoked' or 'expired'. A member invitation
-- also stops when its inviter is no longer an active Admin, a bootstrap one once the team exists, and a restore one
-- once an Admin can invite instead. Staff invitations wait for PR 24.
create function private.work_invitation_state(p_invitation private.team_invitations) returns text
language sql stable set search_path = '' as $$
  select case
    when p_invitation.id is null then 'invalid'
    when p_invitation.consumed_at is not null then 'used'
    when p_invitation.revoked_at is not null then 'revoked'
    when p_invitation.expires_at <= clock_timestamp() then 'expired'
    when p_invitation.account_class <> 'admin' then 'revoked'
    when p_invitation.kind = 'member' and not private.work_active_admin(p_invitation.invited_by) then 'revoked'
    when p_invitation.kind = 'bootstrap' and exists (select 1 from private.team_memberships) then 'revoked'
    when p_invitation.kind = 'restore' and not private.work_owner_may_restore() then 'revoked'
    else 'valid' end;
$$;

-- Counts p_action for p_bucket over its window (D12, condition 6). Sign-in: 20 per 15 minutes per network address and
-- 5 per email. Invitations: 10 per Admin a day. Joining: 20 steps per 15 minutes per network address, and per
-- invitation 30 steps and 3 code emails an hour. Under the limit: 'allowed', counting this use when p_count. Over it:
-- 'limited', or 'limited_first' the first time in the window, which callers audit.
-- Wrong codes: 5 per 15 minutes per account, then a 15-minute pause. Counting the fifth starts the pause and returns
-- 'paused', which callers audit; during the pause every check returns 'limited'.
create function private.work_rate(p_action text, p_bucket text, p_count boolean) returns text
language plpgsql volatile set search_path = '' as $$
declare
  -- The limit, the window in seconds, and whether reaching the limit pauses everything for one window.
  v_policy integer[] := case p_action
    when 'sign_in.origin' then array[20, 900, 0]
    when 'sign_in.email' then array[5, 900, 0]
    when 'code.failure' then array[5, 900, 1]
    when 'invite.admin' then array[10, 86400, 0]
    when 'join.origin' then array[20, 900, 0]
    when 'join.step' then array[30, 3600, 0]
    when 'join.email' then array[3, 3600, 0]
  end;
  v_since timestamptz;
  v_used integer;
  v_refused boolean;
begin
  if v_policy is null or p_bucket is null or p_bucket !~ '^[0-9a-f]{64}$' or p_count is null then
    raise exception 'Invalid work rate-limit arguments' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('work-rate:' || p_action || ':' || p_bucket, 0));
  v_since := clock_timestamp() - make_interval(secs => v_policy[2]);
  delete from private.work_rate_events where id in (select id from private.work_rate_events
    where action = p_action and created_at <= v_since limit 500 for update skip locked);
  select count(*) filter (where not refused), coalesce(bool_or(refused), false) into v_used, v_refused
    from private.work_rate_events where action = p_action and bucket = p_bucket and created_at > v_since;
  if v_policy[3] = 1 then
    if v_refused then
      return 'limited';
    elsif not p_count then
      return 'allowed';
    end if;
    insert into private.work_rate_events (action, bucket) values (p_action, p_bucket);
    if v_used + 1 < v_policy[1] then
      return 'allowed';
    end if;
    insert into private.work_rate_events (action, bucket, refused) values (p_action, p_bucket, true);
    return 'paused';
  end if;
  if v_used < v_policy[1] then
    if p_count then
      insert into private.work_rate_events (action, bucket) values (p_action, p_bucket);
    end if;
    return 'allowed';
  elsif v_refused then
    return 'limited';
  end if;
  insert into private.work_rate_events (action, bucket, refused) values (p_action, p_bucket, true);
  return 'limited_first';
end;
$$;

-- Counts a wrong or repeated code for the account and records it, and records the pause when this one starts it.
create function private.work_count_code_failure(p_principal uuid, p_action text) returns text
language plpgsql volatile set search_path = '' as $$
declare v_state text;
begin
  v_state := private.work_rate('code.failure', private.work_sha256('principal:' || p_principal::text), true);
  if v_state in ('allowed', 'paused') then
    perform private.work_audit(p_action, p_principal, 'principal', p_principal, null, null,
      jsonb_build_object('outcome', case when p_action = 'code.failed' then 'failed' else 'denied' end));
  end if;
  if v_state = 'paused' then
    perform private.work_audit('code.rate_limited', p_principal, 'principal', p_principal, null, null,
      '{"outcome": "rate_limited"}');
  end if;
  return v_state;
end;
$$;

-- The payload hash an action and its proof are bound to, built from typed values only, so the same request ID with
-- another payload conflicts (PLAN section 3). Each fresh-code capability has a fixed shape; anything else is refused.
create function private.work_payload_hash(p_capability text, p_target_kind text, p_target_id uuid, p_payload jsonb)
returns text language plpgsql stable set search_path = '' as $$
declare v_payload jsonb;
begin
  if p_capability = 'team.invite_admin' and p_target_kind is null and p_target_id is null
      and jsonb_typeof(p_payload) = 'object' and (select count(*) from jsonb_object_keys(p_payload)) = 1
      and jsonb_typeof(p_payload -> 'email') = 'string' then
    v_payload := jsonb_build_object('email', private.work_email(p_payload ->> 'email'));
  elsif p_capability = 'team.revoke_invitation' and p_target_kind = 'team_invitation' and p_target_id is not null
      and p_payload = '{}'::jsonb then
    v_payload := '{}'::jsonb;
  elsif p_capability = 'self.authenticators.change' and p_target_kind is null and p_target_id is null
      and p_payload = '{"change": "add"}'::jsonb then
    v_payload := p_payload;
  elsif p_capability = 'self.authenticators.change' and p_target_kind = 'authenticator' and p_target_id is not null
      and p_payload = '{"change": "remove"}'::jsonb then
    v_payload := p_payload;
  end if;
  if v_payload is null or v_payload = '{"email": null}'::jsonb then
    raise exception 'Invalid action payload' using errcode = '22023';
  end if;
  return private.work_sha256(p_capability || ':' || v_payload::text);
end;
$$;

-- A request ID is used once per actor (PLAN section 3). The same ID with the same binding returns the earlier
-- request, which the caller reports as already done; with anything else it conflicts. Null when the ID is new.
create function private.work_earlier_request(p_actor uuid, p_request uuid, p_capability text, p_target_kind text,
  p_target_id uuid, p_payload_hash text) returns uuid
language plpgsql volatile set search_path = '' as $$
declare v_request private.action_requests%rowtype;
begin
  if p_request is null then
    raise exception 'A request ID is required' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('work-request:' || p_actor::text || ':' || p_request::text, 0));
  select * into v_request from private.action_requests where actor_id = p_actor and request_id = p_request;
  if not found then
    return null;
  end if;
  if (v_request.capability, v_request.target_kind, v_request.target_id, v_request.payload_hash)
      is distinct from (p_capability, p_target_kind, p_target_id, p_payload_hash) then
    raise exception 'This request ID was already used for something else' using errcode = 'CW409';
  end if;
  return v_request.id;
end;
$$;

-- Records a request that ran now (immediate actions need no approval in PR 3).
create function private.work_record_request(p_actor uuid, p_request uuid, p_session uuid, p_capability text,
  p_target_kind text, p_target_id uuid, p_payload_hash text) returns uuid
language sql volatile set search_path = '' as $$
  insert into private.action_requests (actor_id, request_id, session_id, capability, target_kind, target_id,
      payload_hash, status, expires_at, finished_at)
    values (p_actor, p_request, p_session, p_capability, p_target_kind, p_target_id, p_payload_hash, 'completed',
      clock_timestamp() + interval '5 minutes', clock_timestamp())
    returning id;
$$;

-- Uses the step-up proof for exactly this actor, session, request, capability, target and payload, once, within its
-- 5 minutes. Only the proof's hash was stored.
create function private.work_use_proof(p_actor uuid, p_session uuid, p_request uuid, p_capability text,
  p_target_kind text, p_target_id uuid, p_payload_hash text, p_proof text) returns void
language plpgsql volatile set search_path = '' as $$
declare v_now timestamptz := clock_timestamp();
begin
  if p_proof is null or p_proof !~ '^[A-Za-z0-9_-]{43}$' then
    raise exception 'Enter a code from your authenticator' using errcode = 'CW428';
  end if;
  update private.step_up_proofs set consumed_at = v_now
    where proof_hash = private.work_sha256(p_proof) and actor_id = p_actor and session_id = p_session
      and request_id = p_request and capability = p_capability and target_kind is not distinct from p_target_kind
      and target_id is not distinct from p_target_id and payload_hash = p_payload_hash
      and consumed_at is null and expires_at > v_now;
  if not found then
    raise exception 'Enter a code from your authenticator' using errcode = 'CW428';
  end if;
end;
$$;

-- The code step every verified code on the work pages needs: Auth verified a code in this session within the last 2
-- minutes, later than p_after (the last verification this work session used), and the server claimed a code in this
-- session in those 2 minutes (refusing repeats). Uses the session's claims; returns when Auth verified the code.
create function private.work_take_code(p_principal uuid, p_session uuid, p_after timestamptz) returns timestamptz
language plpgsql volatile set search_path = '' as $$
declare v_verified timestamptz;
begin
  select updated_at into v_verified from auth.mfa_amr_claims
    where session_id = p_session and authentication_method = 'totp';
  if v_verified is null or v_verified <= clock_timestamp() - interval '2 minutes'
      or (p_after is not null and v_verified <= p_after) then
    raise exception 'Enter a new code from your authenticator' using errcode = 'CW428';
  end if;
  update private.work_code_claims set used_at = clock_timestamp()
    where principal_id = p_principal and session_id = p_session and used_at is null
      and claimed_at > clock_timestamp() - interval '2 minutes';
  if not found then
    raise exception 'Enter a new code from your authenticator' using errcode = 'CW428';
  end if;
  return v_verified;
end;
$$;

-- Opens the work session of an Auth session that just passed the code step: ends the account's other open work
-- session (D7) and notes the device. A sign-in is recorded, with a separate event for a new device (D9); joining is
-- recorded as the join.
create function private.work_open_session(p_principal uuid, p_session uuid, p_verified timestamptz,
  p_device_digest text, p_join boolean) returns jsonb
language plpgsql volatile set search_path = '' as $$
declare
  v_now timestamptz := clock_timestamp();
  v_new_device boolean;
begin
  if p_device_digest is null or p_device_digest !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid device digest' using errcode = '22023';
  end if;
  update private.work_sessions set ended_at = v_now, end_reason = 'replaced'
    where principal_id = p_principal and ended_at is null and session_id <> p_session;
  insert into private.work_sessions (session_id, principal_id, started_at, last_activity_at, last_code_at, ends_at)
    values (p_session, p_principal, v_now, v_now, p_verified, v_now + interval '12 hours');
  v_new_device := not exists (select 1 from private.work_devices
    where principal_id = p_principal and device_digest = p_device_digest);
  insert into private.work_devices (principal_id, device_digest) values (p_principal, p_device_digest)
    on conflict (principal_id, device_digest) do update set last_seen_at = excluded.last_seen_at;
  if not p_join then
    perform private.work_audit('sign_in.succeeded', p_principal, 'principal', p_principal, null, null,
      '{"outcome": "succeeded"}');
    if v_new_device then
      perform private.work_audit('sign_in.new_device', p_principal, 'principal', p_principal, null, null,
        '{"outcome": "succeeded"}');
    end if;
  end if;
  return jsonb_build_object('status', 'started', 'newDevice', v_new_device and not p_join,
    'endsAt', v_now + interval '12 hours');
end;
$$;

-- ---------------------------------------------------------------------------
-- The guard (PLAN section 3). Every work function runs it first: a live Auth session that passed the code step (AAL2)
-- with an authenticator added on the work pages, a marked work account, an active Admin membership (locked, so a
-- removal waits for the action), an open work session that is neither idle nor past 12 hours, and the capability.
-- A page or an action ('human') renews the idle clock, at most once a minute; a 'passive' background check does not;
-- 'resume' (a code just entered, which the caller then takes) skips the idle check. Staff memberships wait for PR 24.
-- Returns the principal; raises CW401 (sign in again), CW440 (idle: enter a code) or 42501 (capability not held).
-- p_new_factor lets the session's current factor be the authenticator being added, which Auth made current when it
-- verified that authenticator's first code (work_add_authenticator only).
-- ---------------------------------------------------------------------------
create function private.work_check(p_user uuid, p_session uuid, p_capability text, p_activity text,
  p_new_factor uuid default null) returns uuid
language plpgsql volatile set search_path = '' as $$
declare
  v_principal uuid;
  v_membership private.team_memberships%rowtype;
  v_session private.work_sessions%rowtype;
  v_aal text;
  v_factor uuid;
  v_roles text[];
begin
  if p_activity is null or p_activity not in ('human', 'passive', 'resume') then
    raise exception 'Invalid work activity' using errcode = '22023';
  end if;
  -- The account row first, as private.require_live_account does, so account deletion and this action take turns.
  perform 1 from auth.users where id = p_user for share;
  v_principal := private.work_principal(p_user);
  if v_principal is null or p_session is null or not private.work_live_session(p_user, p_session)
      or not private.work_account_marked(p_user) then
    raise exception 'Sign in to your work account' using errcode = 'CW401';
  end if;
  select * into v_membership from private.team_memberships where principal_id = v_principal for share;
  if not found or v_membership.state <> 'active' or v_membership.account_class <> 'admin' then
    raise exception 'Sign in to your work account' using errcode = 'CW401';
  end if;
  -- Null-safe on purpose: a factor that is neither the one being added nor an active work authenticator refuses.
  select aal::text, factor_id into v_aal, v_factor from auth.sessions where id = p_session;
  if v_aal is distinct from 'aal2' or v_factor is null
      or not (v_factor is not distinct from p_new_factor
        or private.work_factor_active(v_principal, p_user, v_factor)) then
    raise exception 'Sign in to your work account' using errcode = 'CW401';
  end if;
  select * into v_session from private.work_sessions where session_id = p_session;
  if not found or v_session.principal_id <> v_principal or v_session.ended_at is not null
      or clock_timestamp() >= v_session.ends_at then
    raise exception 'Sign in to your work account' using errcode = 'CW401';
  end if;
  if p_activity <> 'resume' and v_session.last_activity_at <= clock_timestamp() - interval '30 minutes' then
    raise exception 'Enter a code from your authenticator to continue' using errcode = 'CW440';
  end if;
  select coalesce(array_agg(role order by role), '{}'::text[]) into v_roles
    from private.team_role_assignments where membership_id = v_membership.id;
  if not private.work_capability_allowed(p_capability, v_membership.account_class, v_roles) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if p_activity = 'human' then
    update private.work_sessions set last_activity_at = clock_timestamp()
      where session_id = p_session and ended_at is null
        and last_activity_at < clock_timestamp() - interval '1 minute';
  end if;
  return v_principal;
end;
$$;

-- The guard for a signed-in work page or action: the account and session come from the caller's verified token.
create function private.require_work(p_capability text, p_activity text, p_new_factor uuid default null)
returns uuid language plpgsql volatile set search_path = '' as $$
begin
  if auth.uid() is null or private.work_jwt_session() is null then
    raise exception 'Sign in to your work account' using errcode = 'CW401';
  end if;
  return private.work_check(auth.uid(), private.work_jwt_session(), p_capability, p_activity, p_new_factor);
end;
$$;

-- ---------------------------------------------------------------------------
-- Sign-in, codes and work sessions: for the server's secret key (PR 3b grants them to service_role).
-- ---------------------------------------------------------------------------
-- Before the password goes to Auth: the network limit, then the email limit. Buckets are the server's keyed digests.
-- The email is used only to see whether it belongs to a work account; only then is the first refusal in a window
-- recorded. 'allowed' or 'limited'.
create function public.work_sign_in_gate(p_email text, p_email_bucket text, p_origin_bucket text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_origin text;
  v_email text;
  v_principal uuid;
begin
  v_origin := private.work_rate('sign_in.origin', p_origin_bucket, true);
  if v_origin = 'allowed' then
    v_email := private.work_rate('sign_in.email', p_email_bucket, true);
  end if;
  if v_origin = 'limited_first' or v_email = 'limited_first' then
    v_principal := private.work_principal_by_email(p_email);
    if v_principal is not null then
      perform private.work_audit('sign_in.rate_limited', null, 'principal', v_principal, null, null,
        '{"outcome": "rate_limited"}');
    end if;
  end if;
  return case when v_origin = 'allowed' and v_email = 'allowed' then 'allowed' else 'limited' end;
end;
$$;

-- After Auth refused the email and password: recorded only when the email belongs to a work account. The sign-in
-- limits bound how often this can run for one email.
create function public.work_sign_in_failed(p_email text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_principal uuid := private.work_principal_by_email(p_email);
begin
  if v_principal is not null then
    perform private.work_audit('sign_in.failed', null, 'principal', v_principal, null, null, '{"outcome": "failed"}');
  end if;
end;
$$;

-- After Auth accepted the password: may this account continue to the code step? 'code_required' with the
-- authenticators it may use (those added on the work pages), or 'refused', when the server ends only that new session
-- (PR 3 condition 1). A refused work account is recorded; any other account is not.
create function public.work_sign_in_check(p_session_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.work_session_user(p_session_id);
  v_principal uuid := private.work_principal(v_user);
  v_factors jsonb;
begin
  if v_principal is null or not private.work_live_session(v_user, p_session_id)
      or not private.work_account_marked(v_user) then
    return jsonb_build_object('status', 'refused');
  end if;
  select coalesce(jsonb_agg(w.factor_id order by w.added_at, w.factor_id), '[]'::jsonb) into v_factors
    from private.work_factors w join auth.mfa_factors f on f.id = w.factor_id
    where w.principal_id = v_principal and w.removed_at is null
      and f.user_id = v_user and f.status = 'verified' and f.factor_type = 'totp';
  if jsonb_array_length(v_factors) = 0 or not private.work_active_admin(v_principal) then
    perform private.work_audit('sign_in.refused', null, 'principal', v_principal, null, null, '{"outcome": "denied"}');
    return jsonb_build_object('status', 'refused');
  end if;
  return jsonb_build_object('status', 'code_required', 'factors', v_factors);
end;
$$;

-- Before a code goes to Auth (sign-in, idle return, step-up, joining): refuses a code this account entered in the last
-- 3 minutes, and refuses every code during a pause (D12). The server sends a digest of the code keyed with its own
-- secret, never the code. 'ok', 'reused', 'limited' or 'refused' (not a work account's live session).
create function public.work_claim_code(p_session_id uuid, p_code_digest text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.work_session_user(p_session_id);
  v_principal uuid := private.work_principal(v_user);
begin
  if p_code_digest is null or p_code_digest !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid code digest' using errcode = '22023';
  end if;
  if v_principal is null or not private.work_live_session(v_user, p_session_id) then
    return 'refused';
  end if;
  if private.work_rate('code.failure', private.work_sha256('principal:' || v_principal::text), false) <> 'allowed' then
    return 'limited';
  end if;
  delete from private.work_code_claims
    where principal_id = v_principal and claimed_at <= clock_timestamp() - interval '3 minutes';
  insert into private.work_code_claims (principal_id, code_digest, session_id)
    values (v_principal, p_code_digest, p_session_id)
    on conflict (principal_id, code_digest) do nothing;
  if not found then
    perform private.work_count_code_failure(v_principal, 'code.reused');
    return 'reused';
  end if;
  return 'ok';
end;
$$;

-- After Auth refused a code: counts toward the pause and is recorded for the account (D9: repeated wrong codes).
create function public.work_code_failed(p_session_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_principal uuid := private.work_principal(private.work_session_user(p_session_id));
begin
  if v_principal is not null then
    perform private.work_count_code_failure(v_principal, 'code.failed');
  end if;
end;
$$;

-- After Auth verified the sign-in code: opens the work session (D6, D7, D9). 'started', or 'refused' when this is not
-- an active Admin's live AAL2 session through an authenticator added on the work pages. Repeating it for an open work
-- session returns it unchanged. Raises CW428 when no fresh, claimed code was verified.
create function public.work_start_session(p_session_id uuid, p_device_digest text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.work_session_user(p_session_id);
  v_principal uuid := private.work_principal(v_user);
  v_existing private.work_sessions%rowtype;
  v_aal text;
  v_factor uuid;
begin
  if v_principal is null then
    return jsonb_build_object('status', 'refused');
  end if;
  perform 1 from auth.users where id = v_user for share;
  perform 1 from private.team_memberships
    where principal_id = v_principal and state = 'active' and account_class = 'admin' for share;
  if not found or not private.work_live_session(v_user, p_session_id) or not private.work_account_marked(v_user) then
    return jsonb_build_object('status', 'refused');
  end if;
  select aal::text, factor_id into v_aal, v_factor from auth.sessions where id = p_session_id;
  if v_aal is distinct from 'aal2' or not private.work_factor_active(v_principal, v_user, v_factor) then
    return jsonb_build_object('status', 'refused');
  end if;
  select * into v_existing from private.work_sessions where session_id = p_session_id;
  if found then
    if v_existing.principal_id = v_principal and v_existing.ended_at is null
        and clock_timestamp() < v_existing.ends_at then
      return jsonb_build_object('status', 'started', 'newDevice', false, 'endsAt', v_existing.ends_at);
    end if;
    return jsonb_build_object('status', 'refused');
  end if;
  return private.work_open_session(v_principal, p_session_id, private.work_take_code(v_principal, p_session_id, null),
    p_device_digest, false);
end;
$$;

-- After Auth verified a code on the idle screen: the work session continues, until its 12 hours are up.
create function public.work_resume_session(p_session_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_principal uuid;
  v_session private.work_sessions%rowtype;
  v_verified timestamptz;
begin
  v_principal := private.work_check(private.work_session_user(p_session_id), p_session_id, 'work.enter', 'resume');
  select * into v_session from private.work_sessions where session_id = p_session_id for update;
  v_verified := private.work_take_code(v_principal, p_session_id, v_session.last_code_at);
  update private.work_sessions set last_activity_at = clock_timestamp(), last_code_at = v_verified
    where session_id = p_session_id;
  perform private.work_audit('session.resumed', v_principal, 'principal', v_principal, null, null,
    '{"outcome": "succeeded"}');
  return jsonb_build_object('status', 'resumed', 'endsAt', v_session.ends_at);
end;
$$;

-- Sign-out: ends this Auth session's open work session; the server then ends only this Auth session (condition 1).
create function public.work_end_session(p_session_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_principal uuid;
begin
  update private.work_sessions set ended_at = clock_timestamp(), end_reason = 'signed_out'
    where session_id = p_session_id and ended_at is null
    returning principal_id into v_principal;
  if v_principal is not null then
    perform private.work_audit('session.ended', v_principal, 'principal', v_principal, null, null,
      '{"outcome": "succeeded"}');
  end if;
end;
$$;

-- After Auth verified a code entered for one action (PLAN section 3: fresh code, then a short-lived, single-use proof
-- bound to the request and payload). Returns the proof once, for the server to pass straight to the action; only its
-- hash is stored, and it lasts 5 minutes. A code entered for an action also shows the person is present.
create function public.work_issue_proof(p_session_id uuid, p_request_id uuid, p_capability text,
  p_target_kind text, p_target_id uuid, p_payload jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_principal uuid;
  v_session private.work_sessions%rowtype;
  v_hash text;
  v_verified timestamptz;
  v_proof text := private.work_token();
begin
  if p_request_id is null then
    raise exception 'A request ID is required' using errcode = '22023';
  end if;
  v_principal := private.work_check(private.work_session_user(p_session_id), p_session_id, p_capability, 'resume');
  if not private.work_capability_fresh_code(p_capability) or private.work_capability_approval(p_capability) then
    raise exception 'This action takes no code here' using errcode = '22023';
  end if;
  v_hash := private.work_payload_hash(p_capability, p_target_kind, p_target_id, p_payload);
  select * into v_session from private.work_sessions where session_id = p_session_id for update;
  v_verified := private.work_take_code(v_principal, p_session_id, v_session.last_code_at);
  update private.work_sessions set last_activity_at = clock_timestamp(), last_code_at = v_verified
    where session_id = p_session_id;
  insert into private.step_up_proofs (proof_hash, actor_id, session_id, request_id, capability, target_kind,
      target_id, payload_hash, expires_at, verified_at)
    values (private.work_sha256(v_proof), v_principal, p_session_id, p_request_id, p_capability, p_target_kind,
      p_target_id, v_hash, clock_timestamp() + interval '5 minutes', v_verified);
  return v_proof;
end;
$$;

-- ---------------------------------------------------------------------------
-- Invitations and joining.
-- ---------------------------------------------------------------------------
-- The owner's statement (D2, D10), for the database owner in the Supabase SQL editor; no API role can run it. It binds
-- a one-time, 48-hour link to the given work email and returns its path, for the site's address to go in front:
--   select private.work_issue_owner_invitation('owner@example.com');
-- With no team yet it invites the first Admin (bootstrap). Once the team exists, it works only when no active Admin
-- is left (the way back, D10), and invites an Admin again (restore). It refuses an email that already has a
-- CampusIntell account. Running it again ends the earlier link if that one is still unused.
create function private.work_issue_owner_invitation(p_email text) returns text
language plpgsql set search_path = '' as $$
declare
  v_email text := private.work_email(p_email);
  v_kind text;
  v_token text := private.work_token();
  v_invitation uuid;
begin
  if v_email is null then
    raise exception 'Give the work email the link is for' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('work-team', 0));
  if not exists (select 1 from private.team_memberships) then
    v_kind := 'bootstrap';
  elsif private.work_owner_may_restore() then
    v_kind := 'restore';
  else
    raise exception 'An Admin can sign in and invite from the Team page instead' using errcode = '55000';
  end if;
  if exists (select 1 from auth.users where lower(email) = v_email) then
    raise exception 'That email already has a CampusIntell account: use an unused work email, or delete that account first'
      using errcode = 'CW409';
  end if;
  update private.team_invitations set revoked_at = clock_timestamp()
    where kind <> 'member' and consumed_at is null and revoked_at is null and expires_at > clock_timestamp();
  insert into private.team_invitations (token_hash, email, account_class, kind)
    values (private.work_sha256(v_token), v_email, 'admin', v_kind)
    returning id into v_invitation;
  perform private.work_audit('team.owner_invitation.issued', null, 'team_invitation', v_invitation, null, null,
    '{"outcome": "succeeded"}');
  return '/work/join#' || v_token;
end;
$$;

-- Each step of joining from a link (condition 6): the network limit, then the invitation's own limits (every step, and
-- code emails apart), then its state. 'valid' gives the bound email, the kind and the account already created for it.
-- Steps: open, send_code, confirm, password, authenticator, accept.
create function public.work_join_check(p_token_hash text, p_origin_bucket text, p_step text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_invitation private.team_invitations%rowtype;
  v_bucket text;
  v_state text;
begin
  if p_step is null or p_step not in ('open', 'send_code', 'confirm', 'password', 'authenticator', 'accept')
      or p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid join step' using errcode = '22023';
  end if;
  if private.work_rate('join.origin', p_origin_bucket, true) <> 'allowed' then
    return jsonb_build_object('status', 'limited');
  end if;
  select * into v_invitation from private.team_invitations where token_hash = p_token_hash;
  if not found then
    return jsonb_build_object('status', 'invalid');
  end if;
  v_bucket := private.work_sha256('invitation:' || v_invitation.id::text);
  v_state := private.work_rate('join.step', v_bucket, true);
  if v_state = 'allowed' and p_step = 'send_code' then
    v_state := private.work_rate('join.email', v_bucket, true);
  end if;
  if v_state = 'limited_first' then
    perform private.work_audit('join.rate_limited', null, 'team_invitation', v_invitation.id, null, null,
      '{"outcome": "rate_limited"}');
  end if;
  if v_state <> 'allowed' then
    return jsonb_build_object('status', 'limited');
  end if;
  v_state := private.work_invitation_state(v_invitation);
  if v_state <> 'valid' then
    return jsonb_build_object('status', v_state);
  end if;
  return jsonb_build_object('status', 'valid', 'email', v_invitation.email, 'kind', v_invitation.kind,
    'expiresAt', v_invitation.expires_at,
    'userId', (select user_id from private.admin_principals where id = v_invitation.principal_id));
end;
$$;

-- After the server created the Auth account for an invitation (secret key, email not yet confirmed, app_metadata
-- marked as a work account for this invitation): links it as the invitation's work account. Repeating it for the
-- same account is a no-op. 'linked' or 'refused'.
create function public.work_join_link_account(p_token_hash text, p_user_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_invitation private.team_invitations%rowtype;
  v_principal uuid;
begin
  select * into v_invitation from private.team_invitations where token_hash = p_token_hash for update;
  if not found or private.work_invitation_state(v_invitation) <> 'valid' then
    return jsonb_build_object('status', 'refused');
  end if;
  if v_invitation.principal_id is not null then
    return jsonb_build_object('status', case when exists (select 1 from private.admin_principals
      where id = v_invitation.principal_id and user_id = p_user_id) then 'linked' else 'refused' end);
  end if;
  if not exists (select 1 from auth.users u where u.id = p_user_id and lower(u.email) = v_invitation.email
        and u.raw_app_meta_data ->> 'campusintell_account' = 'work'
        and u.raw_app_meta_data ->> 'campusintell_invitation' = v_invitation.id::text)
      or exists (select 1 from private.admin_principals where user_id = p_user_id)
      or exists (select 1 from public.profiles where id = p_user_id) then
    return jsonb_build_object('status', 'refused');
  end if;
  insert into private.admin_principals (user_id) values (p_user_id) returning id into v_principal;
  update private.team_invitations set principal_id = v_principal where id = v_invitation.id;
  return jsonb_build_object('status', 'linked');
end;
$$;

-- While joining, after Auth verified the first code of a new authenticator in the joining session (a code claimed
-- first): records it as added on the work pages. Joining needs two (D8). 'added' with the count, or 'refused'.
create function public.work_join_add_factor(p_session_id uuid, p_token_hash text, p_factor_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_invitation private.team_invitations%rowtype;
  v_user uuid := private.work_session_user(p_session_id);
  v_principal uuid;
begin
  select * into v_invitation from private.team_invitations where token_hash = p_token_hash for update;
  if not found or private.work_invitation_state(v_invitation) <> 'valid' or v_invitation.principal_id is null then
    return jsonb_build_object('status', 'refused');
  end if;
  v_principal := v_invitation.principal_id;
  if private.work_principal(v_user) is distinct from v_principal or not private.work_live_session(v_user, p_session_id)
      or not exists (select 1 from auth.sessions where id = p_session_id and aal = 'aal2' and factor_id = p_factor_id)
      or not exists (select 1 from auth.mfa_factors where id = p_factor_id and user_id = v_user
        and status = 'verified' and factor_type = 'totp') then
    return jsonb_build_object('status', 'refused');
  end if;
  if not exists (select 1 from private.work_factors where factor_id = p_factor_id) then
    if private.work_factor_count(v_principal, v_user) >= 2 then
      return jsonb_build_object('status', 'refused');
    end if;
    perform private.work_take_code(v_principal, p_session_id, null);
    insert into private.work_factors (factor_id, principal_id) values (p_factor_id, v_principal);
    perform private.work_audit('authenticator.added', v_principal, 'authenticator', p_factor_id, null, null,
      '{"outcome": "succeeded"}');
  elsif not exists (select 1 from private.work_factors
      where factor_id = p_factor_id and principal_id = v_principal and removed_at is null) then
    return jsonb_build_object('status', 'refused');
  end if;
  return jsonb_build_object('status', 'added', 'count', private.work_factor_count(v_principal, v_user));
end;
$$;

-- The last join step (PLAN section 3: email ownership and two verified authenticators before any work access). The
-- joining session passed the code step within 10 minutes with one of its two authenticators; the email is confirmed
-- and is the one invited; the account was made for this invitation and has no student profile. Creates the
-- membership, uses the invitation and opens the first work session, in one transaction. 'joined' or 'refused'.
create function public.work_accept_invitation(p_session_id uuid, p_token_hash text, p_device_digest text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_invitation private.team_invitations%rowtype;
  v_user uuid := private.work_session_user(p_session_id);
  v_principal uuid;
  v_verified timestamptz;
begin
  -- Team changes take turns: the bootstrap check and the way back read every membership.
  perform pg_advisory_xact_lock(hashtextextended('work-team', 0));
  select * into v_invitation from private.team_invitations where token_hash = p_token_hash for update;
  if not found or v_invitation.principal_id is null
      or private.work_principal(v_user) is distinct from v_invitation.principal_id then
    return jsonb_build_object('status', 'refused');
  end if;
  v_principal := v_invitation.principal_id;
  if v_invitation.consumed_at is not null and exists (select 1 from private.work_sessions
      where session_id = p_session_id and principal_id = v_principal and ended_at is null) then
    return jsonb_build_object('status', 'joined');
  end if;
  perform 1 from auth.users where id = v_user for share;
  if private.work_invitation_state(v_invitation) <> 'valid'
      or not private.work_live_session(v_user, p_session_id)
      or not exists (select 1 from auth.users u where u.id = v_user and u.email_confirmed_at is not null
        and lower(u.email) = v_invitation.email and u.raw_app_meta_data ->> 'campusintell_account' = 'work'
        and u.raw_app_meta_data ->> 'campusintell_invitation' = v_invitation.id::text)
      or exists (select 1 from public.profiles where id = v_user)
      or exists (select 1 from private.team_memberships where principal_id = v_principal)
      or not exists (select 1 from auth.sessions s where s.id = p_session_id and s.aal = 'aal2'
        and private.work_factor_active(v_principal, v_user, s.factor_id))
      or private.work_factor_count(v_principal, v_user) < 2 then
    return jsonb_build_object('status', 'refused');
  end if;
  select updated_at into v_verified from auth.mfa_amr_claims
    where session_id = p_session_id and authentication_method = 'totp';
  if v_verified is null or v_verified <= clock_timestamp() - interval '10 minutes' then
    raise exception 'Enter a new code from your authenticator' using errcode = 'CW428';
  end if;
  insert into private.team_memberships (principal_id, account_class, bootstrap, restore, invited_by)
    values (v_principal, 'admin', v_invitation.kind = 'bootstrap', v_invitation.kind = 'restore',
      v_invitation.invited_by);
  update private.team_invitations set consumed_at = clock_timestamp() where id = v_invitation.id;
  perform private.work_audit('team.member.joined', v_principal, 'principal', v_principal, null, null,
    jsonb_build_object('scope_ids', jsonb_build_array(v_invitation.id), 'outcome', 'succeeded'));
  return private.work_open_session(v_principal, p_session_id, v_verified, p_device_digest, true)
    || jsonb_build_object('status', 'joined');
end;
$$;

-- ---------------------------------------------------------------------------
-- Actions from a signed-in work session (PR 3b grants them to authenticated). Each follows the pipeline (PLAN section
-- 3): the guard, the request ID (same ID and payload: already done; another payload: conflict), the proof, then the
-- change, its request record and its audit event in this one transaction.
-- ---------------------------------------------------------------------------
-- An Admin invites another Admin: an email with no CampusIntell account and no pending invitation, at most 10 a day
-- (D12). Returns the link's token once ('created'); only its hash is kept. Staff invitations wait for PR 24.
create function public.work_create_invitation(p_request_id uuid, p_proof text, p_email text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_principal uuid;
  v_session uuid;
  v_email text := private.work_email(p_email);
  v_hash text;
  v_earlier uuid;
  v_rate text;
  v_request uuid;
  v_token text;
  v_invitation private.team_invitations%rowtype;
begin
  v_principal := private.require_work('team.invite_admin', 'human');
  v_session := private.work_jwt_session();
  if v_email is null then
    raise exception 'Invalid email' using errcode = '22023';
  end if;
  v_hash := private.work_payload_hash('team.invite_admin', null, null, jsonb_build_object('email', v_email));
  v_earlier := private.work_earlier_request(v_principal, p_request_id, 'team.invite_admin', null, null, v_hash);
  if v_earlier is not null then
    return jsonb_build_object('status', 'already_done', 'invitationId', (select target_id
      from private.admin_audit_events where action_request_id = v_earlier and action = 'team.invitation.created'));
  end if;
  perform pg_advisory_xact_lock(hashtextextended('work-email:' || v_email, 0));
  if exists (select 1 from auth.users where lower(email) = v_email) then
    return jsonb_build_object('status', 'email_in_use');
  end if;
  if exists (select 1 from private.team_invitations where email = v_email and consumed_at is null
      and revoked_at is null and expires_at > clock_timestamp()) then
    return jsonb_build_object('status', 'already_invited');
  end if;
  v_rate := private.work_rate('invite.admin', private.work_sha256('principal:' || v_principal::text), true);
  if v_rate = 'limited_first' then
    perform private.work_audit('team.invitation.rate_limited', v_principal, null, null, 'team.invite_admin', null,
      '{"outcome": "rate_limited"}');
  end if;
  if v_rate <> 'allowed' then
    return jsonb_build_object('status', 'limited');
  end if;
  perform private.work_use_proof(v_principal, v_session, p_request_id, 'team.invite_admin', null, null, v_hash,
    p_proof);
  v_request := private.work_record_request(v_principal, p_request_id, v_session, 'team.invite_admin', null, null,
    v_hash);
  v_token := private.work_token();
  insert into private.team_invitations (token_hash, email, account_class, invited_by)
    values (private.work_sha256(v_token), v_email, 'admin', v_principal)
    returning * into v_invitation;
  perform private.work_audit('team.invitation.created', v_principal, 'team_invitation', v_invitation.id,
    'team.invite_admin', v_request, '{"outcome": "succeeded"}');
  return jsonb_build_object('status', 'created', 'invitationId', v_invitation.id, 'token', v_token,
    'expiresAt', v_invitation.expires_at);
end;
$$;

-- An Admin revokes a pending Admin invitation. The owner's links are the database owner's to replace.
create function public.work_revoke_invitation(p_request_id uuid, p_proof text, p_invitation_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_principal uuid;
  v_session uuid;
  v_hash text;
  v_request uuid;
  v_invitation private.team_invitations%rowtype;
begin
  v_principal := private.require_work('team.revoke_invitation', 'human');
  v_session := private.work_jwt_session();
  v_hash := private.work_payload_hash('team.revoke_invitation', 'team_invitation', p_invitation_id, '{}'::jsonb);
  if private.work_earlier_request(v_principal, p_request_id, 'team.revoke_invitation', 'team_invitation',
      p_invitation_id, v_hash) is not null then
    return jsonb_build_object('status', 'already_done');
  end if;
  select * into v_invitation from private.team_invitations where id = p_invitation_id for update;
  if not found or v_invitation.kind <> 'member' then
    return jsonb_build_object('status', 'not_found');
  elsif v_invitation.consumed_at is not null then
    return jsonb_build_object('status', 'used');
  elsif v_invitation.revoked_at is not null then
    return jsonb_build_object('status', 'revoked');
  elsif v_invitation.expires_at <= clock_timestamp() then
    return jsonb_build_object('status', 'expired');
  end if;
  perform private.work_use_proof(v_principal, v_session, p_request_id, 'team.revoke_invitation', 'team_invitation',
    p_invitation_id, v_hash, p_proof);
  v_request := private.work_record_request(v_principal, p_request_id, v_session, 'team.revoke_invitation',
    'team_invitation', p_invitation_id, v_hash);
  update private.team_invitations set revoked_at = clock_timestamp(), revoked_by = v_principal
    where id = p_invitation_id;
  perform private.work_audit('team.invitation.revoked', v_principal, 'team_invitation', p_invitation_id,
    'team.revoke_invitation', v_request, '{"outcome": "succeeded"}');
  return jsonb_build_object('status', 'revoked');
end;
$$;

-- Adds an authenticator (D8): a code from an authenticator already added proved the request, then Auth verified the
-- new one's first code in this session (a code claimed first), which made it the session's factor. It must be a
-- verified TOTP factor of this account, enrolled in the last 15 minutes and not recorded yet.
create function public.work_add_authenticator(p_request_id uuid, p_proof text, p_factor_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_principal uuid;
  v_session uuid;
  v_hash text;
  v_request uuid;
  v_last_code timestamptz;
begin
  if p_factor_id is null then
    raise exception 'Invalid authenticator' using errcode = '22023';
  end if;
  v_principal := private.require_work('self.authenticators.change', 'human', p_factor_id);
  v_session := private.work_jwt_session();
  v_hash := private.work_payload_hash('self.authenticators.change', null, null, '{"change": "add"}'::jsonb);
  if private.work_earlier_request(v_principal, p_request_id, 'self.authenticators.change', null, null, v_hash)
      is not null then
    return jsonb_build_object('status', 'already_done');
  end if;
  if not exists (select 1 from auth.sessions where id = v_session and factor_id = p_factor_id)
      or not exists (select 1 from auth.mfa_factors where id = p_factor_id and user_id = auth.uid()
        and status = 'verified' and factor_type = 'totp' and created_at > clock_timestamp() - interval '15 minutes')
      or exists (select 1 from private.work_factors where factor_id = p_factor_id) then
    raise exception 'That authenticator cannot be added' using errcode = '42501';
  end if;
  perform private.work_use_proof(v_principal, v_session, p_request_id, 'self.authenticators.change', null, null,
    v_hash, p_proof);
  select last_code_at into v_last_code from private.work_sessions where session_id = v_session for update;
  update private.work_sessions set last_code_at = private.work_take_code(v_principal, v_session, v_last_code)
    where session_id = v_session;
  v_request := private.work_record_request(v_principal, p_request_id, v_session, 'self.authenticators.change', null,
    null, v_hash);
  insert into private.work_factors (factor_id, principal_id) values (p_factor_id, v_principal);
  perform private.work_audit('authenticator.added', v_principal, 'authenticator', p_factor_id,
    'self.authenticators.change', v_request, '{"outcome": "succeeded"}');
  return jsonb_build_object('status', 'added');
end;
$$;

-- Removes one of the person's own authenticators (D8): never the one this session signed in with, and never below two
-- that still work. The server then removes the factor from Auth; until then it opens nothing, as it no longer counts.
create function public.work_remove_authenticator(p_request_id uuid, p_proof text, p_factor_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_principal uuid;
  v_session uuid;
  v_hash text;
  v_request uuid;
begin
  v_principal := private.require_work('self.authenticators.change', 'human');
  v_session := private.work_jwt_session();
  v_hash := private.work_payload_hash('self.authenticators.change', 'authenticator', p_factor_id,
    '{"change": "remove"}'::jsonb);
  if private.work_earlier_request(v_principal, p_request_id, 'self.authenticators.change', 'authenticator',
      p_factor_id, v_hash) is not null then
    return jsonb_build_object('status', 'already_done');
  end if;
  perform 1 from private.work_factors where principal_id = v_principal and removed_at is null for update;
  if not exists (select 1 from private.work_factors
      where factor_id = p_factor_id and principal_id = v_principal and removed_at is null) then
    return jsonb_build_object('status', 'not_found');
  end if;
  if exists (select 1 from auth.sessions where id = v_session and factor_id = p_factor_id) then
    return jsonb_build_object('status', 'current');
  end if;
  if private.work_factor_count(v_principal, auth.uid())
      - (case when private.work_factor_active(v_principal, auth.uid(), p_factor_id) then 1 else 0 end) < 2 then
    return jsonb_build_object('status', 'too_few');
  end if;
  perform private.work_use_proof(v_principal, v_session, p_request_id, 'self.authenticators.change', 'authenticator',
    p_factor_id, v_hash, p_proof);
  v_request := private.work_record_request(v_principal, p_request_id, v_session, 'self.authenticators.change',
    'authenticator', p_factor_id, v_hash);
  update private.work_factors set removed_at = clock_timestamp() where factor_id = p_factor_id;
  perform private.work_audit('authenticator.removed', v_principal, 'authenticator', p_factor_id,
    'self.authenticators.change', v_request, '{"outcome": "succeeded"}');
  return jsonb_build_object('status', 'removed');
end;
$$;

-- ---------------------------------------------------------------------------
-- Reads from a signed-in work session (PR 3b grants them to authenticated). Lists that show other people are audited
-- with their row count before they are returned (PLAN section 5); a failed audit returns nothing.
-- ---------------------------------------------------------------------------
-- The work home: the person's own email, class, capabilities (from the map) and when the session ends. p_passive is
-- for background checks, which do not renew the idle clock.
create function public.work_home(p_passive boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_principal uuid;
  v_membership private.team_memberships%rowtype;
  v_roles text[];
begin
  v_principal := private.require_work('work.enter', case when p_passive then 'passive' else 'human' end);
  select * into v_membership from private.team_memberships where principal_id = v_principal;
  select coalesce(array_agg(role order by role), '{}'::text[]) into v_roles
    from private.team_role_assignments where membership_id = v_membership.id;
  return jsonb_build_object(
    'email', (select email from auth.users where id = auth.uid()),
    'accountClass', v_membership.account_class,
    'capabilities', to_jsonb(private.work_capability_list(v_membership.account_class, v_roles)),
    'mapVersion', private.work_capability_map_version(),
    'endsAt', (select ends_at from private.work_sessions where session_id = private.work_jwt_session()));
end;
$$;

-- The team: active Admins and pending Admin invitations.
create function public.work_team() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_principal uuid;
  v_members jsonb;
  v_invitations jsonb;
begin
  v_principal := private.require_work('team.view', 'human');
  select coalesce(jsonb_agg(jsonb_build_object('principalId', p.id, 'email', u.email, 'joinedAt', m.created_at,
      'you', p.id = v_principal) order by m.created_at, p.id), '[]'::jsonb)
    into v_members
    from private.team_memberships m
      join private.admin_principals p on p.id = m.principal_id
      join auth.users u on u.id = p.user_id
    where m.state = 'active' and m.account_class = 'admin';
  select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'email', i.email, 'createdAt', i.created_at,
      'expiresAt', i.expires_at) order by i.created_at, i.id), '[]'::jsonb)
    into v_invitations
    from private.team_invitations i
    where i.kind = 'member' and i.consumed_at is null and i.revoked_at is null and i.expires_at > clock_timestamp();
  perform private.work_audit('team.viewed', v_principal, null, null, 'team.view', null, jsonb_build_object(
    'row_count', jsonb_array_length(v_members) + jsonb_array_length(v_invitations), 'outcome', 'succeeded'));
  return jsonb_build_object('members', v_members, 'invitations', v_invitations);
end;
$$;

-- The person's own authenticators, marking the one this session signed in with.
create function public.work_my_authenticators() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_principal uuid;
  v_current uuid;
begin
  v_principal := private.require_work('self.authenticators.view', 'human');
  select factor_id into v_current from auth.sessions where id = private.work_jwt_session();
  return (select coalesce(jsonb_agg(jsonb_build_object('id', w.factor_id, 'name', f.friendly_name,
      'addedAt', w.added_at, 'current', w.factor_id = v_current) order by w.added_at, w.factor_id), '[]'::jsonb)
    from private.work_factors w join auth.mfa_factors f on f.id = w.factor_id
    where w.principal_id = v_principal and w.removed_at is null
      and f.user_id = auth.uid() and f.status = 'verified' and f.factor_type = 'totp');
end;
$$;

-- Security events for every Admin (D9): the 50 latest of the last 30 days, with current emails for display.
create function public.work_security_events() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_principal uuid;
  v_events jsonb;
begin
  v_principal := private.require_work('security.view_events', 'human');
  select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'at', e.occurred_at, 'action', e.action,
      'outcome', e.metadata ->> 'outcome', 'actorEmail', au.email, 'subjectEmail', coalesce(tu.email, ti.email))
      order by e.occurred_at desc, e.id desc), '[]'::jsonb)
    into v_events
    from (select * from private.admin_audit_events
        where action in ('sign_in.new_device', 'sign_in.failed', 'sign_in.refused', 'sign_in.rate_limited',
          'code.failed', 'code.reused', 'code.rate_limited', 'authenticator.added', 'authenticator.removed',
          'team.member.joined', 'team.invitation.created', 'team.invitation.revoked',
          'team.invitation.rate_limited', 'team.owner_invitation.issued', 'join.rate_limited')
          and occurred_at > clock_timestamp() - interval '30 days'
        order by occurred_at desc, id desc limit 50) e
      left join private.admin_principals ap on ap.id = e.actor_id
      left join auth.users au on au.id = ap.user_id
      left join private.admin_principals tp on e.target_kind = 'principal' and tp.id = e.target_id
      left join auth.users tu on tu.id = tp.user_id
      left join private.team_invitations ti on e.target_kind = 'team_invitation' and ti.id = e.target_id;
  perform private.work_audit('security.events_viewed', v_principal, null, null, 'security.view_events', null,
    jsonb_build_object('row_count', jsonb_array_length(v_events), 'outcome', 'succeeded'));
  return v_events;
end;
$$;

-- ---------------------------------------------------------------------------
-- Closed like PR 2: every new function is revoked from PUBLIC and every API role; the table owner alone may run them.
-- ---------------------------------------------------------------------------
revoke all on function private.team_invitations_guard(), private.team_memberships_restore_guard(),
  private.action_requests_guard(), private.step_up_proofs_guard(), private.work_factors_guard(),
  private.work_sessions_guard(), private.work_token(), private.work_sha256(text), private.work_email(text),
  private.work_live_session(uuid, uuid), private.work_session_user(uuid), private.work_jwt_session(),
  private.work_principal(uuid), private.work_account_marked(uuid), private.work_principal_by_email(text),
  private.work_factor_active(uuid, uuid, uuid), private.work_factor_count(uuid, uuid),
  private.work_audit(text, uuid, text, uuid, text, uuid, jsonb), private.work_active_admin(uuid),
  private.work_owner_may_restore(), private.work_invitation_state(private.team_invitations),
  private.work_rate(text, text, boolean), private.work_count_code_failure(uuid, text),
  private.work_payload_hash(text, text, uuid, jsonb),
  private.work_earlier_request(uuid, uuid, text, text, uuid, text),
  private.work_record_request(uuid, uuid, uuid, text, text, uuid, text),
  private.work_use_proof(uuid, uuid, uuid, text, text, uuid, text, text),
  private.work_take_code(uuid, uuid, timestamptz), private.work_open_session(uuid, uuid, timestamptz, text, boolean),
  private.work_check(uuid, uuid, text, text, uuid), private.require_work(text, text, uuid),
  private.work_issue_owner_invitation(text),
  public.work_sign_in_gate(text, text, text), public.work_sign_in_failed(text), public.work_sign_in_check(uuid),
  public.work_claim_code(uuid, text), public.work_code_failed(uuid), public.work_start_session(uuid, text),
  public.work_resume_session(uuid), public.work_end_session(uuid),
  public.work_issue_proof(uuid, uuid, text, text, uuid, jsonb),
  public.work_join_check(text, text, text), public.work_join_link_account(text, uuid),
  public.work_join_add_factor(uuid, text, uuid), public.work_accept_invitation(uuid, text, text),
  public.work_create_invitation(uuid, text, text), public.work_revoke_invitation(uuid, text, uuid),
  public.work_add_authenticator(uuid, text, uuid), public.work_remove_authenticator(uuid, text, uuid),
  public.work_home(boolean), public.work_team(), public.work_my_authenticators(), public.work_security_events()
  from public, anon, authenticated, service_role;
