-- supabase/migrations/20261209154500_admin_foundations.sql — Admin site PR 2 (docs/admin-site/PLAN.md, sections 3, 5
-- and 7): closed, unused foundations for dedicated work accounts, the action pipeline and the audit log.
-- Every object is new and lives in private, which the Data API does not expose. Each table starts with RLS on and no
-- policy, and every privilege on it is revoked from PUBLIC, anon, authenticated and service_role; the functions are
-- closed the same way. Nothing reads or writes these records yet: PR 3 adds the writers, the capability map and the
-- live checks. No existing table, function, policy, grant or trigger is touched. Nothing references auth.users or
-- public.profiles: a foreign key would lock those tables while this runs, and PR 3 unlinks accounts on deletion.

-- ---------------------------------------------------------------------------
-- Append-only guard. Revoked privileges are the first wall; the triggers also hold for the table owner. A row
-- trigger never fires on TRUNCATE, so every guarded table also has a statement trigger.
-- ---------------------------------------------------------------------------
create function private.refuse_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception '%.% is append-only', tg_table_schema, tg_table_name using errcode = '42501';
end;
$$;

-- ---------------------------------------------------------------------------
-- Principals: the opaque, permanent subject behind every actor and target. user_id is the live account link, with no
-- foreign key. The one change ever allowed is clearing that link once (PR 3 does it on approved account deletion).
-- ---------------------------------------------------------------------------
create table private.admin_principals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique,
  created_at timestamptz not null default now(),
  unlinked_at timestamptz,
  constraint admin_principals_link_check check ((user_id is null) = (unlinked_at is not null))
);

create function private.admin_principals_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and old.user_id is not null and new.user_id is null
      and (new.id, new.created_at) is not distinct from (old.id, old.created_at) then
    new.unlinked_at := clock_timestamp();
    return new;
  end if;
  raise exception 'Principals are append-only; the one change allowed is unlinking the live account'
    using errcode = '42501';
end;
$$;
create trigger admin_principals_guard before update or delete on private.admin_principals
  for each row execute function private.admin_principals_guard();
create trigger admin_principals_no_truncate before truncate on private.admin_principals
  for each statement execute function private.refuse_change();

-- ---------------------------------------------------------------------------
-- Dedicated work accounts. An Admin holds every capability; staff hold the union of their role assignments. Only the
-- first Admin, the owner, joins without an inviter: the bootstrap row. The unique index allows one bootstrap row, the
-- guard makes it the first membership, and no membership is ever deleted or has its principal, inviter or bootstrap
-- mark rewritten, so the bootstrap happens once. Suspension and removal are states.
-- ---------------------------------------------------------------------------
create table private.team_memberships (
  id uuid primary key default gen_random_uuid(),
  principal_id uuid not null unique references private.admin_principals (id) on delete restrict,
  account_class text not null check (account_class in ('admin', 'staff')),
  state text not null default 'active' check (state in ('active', 'suspended', 'removed')),
  revision bigint not null default 1 check (revision >= 1),
  bootstrap boolean not null default false,
  invited_by uuid references private.admin_principals (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint team_memberships_inviter_check check (case when bootstrap
    then invited_by is null and account_class = 'admin'
    else invited_by is not null and invited_by <> principal_id end)
);
create unique index team_memberships_one_bootstrap on private.team_memberships (bootstrap) where bootstrap;

create function private.team_memberships_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Team memberships are kept; removal is a state' using errcode = '42501';
  elsif tg_op = 'UPDATE' then
    if (new.id, new.principal_id, new.bootstrap, new.invited_by, new.created_at)
        is distinct from (old.id, old.principal_id, old.bootstrap, old.invited_by, old.created_at) then
      raise exception 'A membership keeps its principal, inviter and bootstrap mark' using errcode = '42501';
    end if;
  elsif not new.bootstrap and not exists (select 1 from private.team_memberships where bootstrap) then
    raise exception 'The bootstrap Admin joins first' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger team_memberships_guard before insert or update or delete on private.team_memberships
  for each row execute function private.team_memberships_guard();
create trigger team_memberships_no_truncate before truncate on private.team_memberships
  for each statement execute function private.refuse_change();

create table private.team_role_assignments (
  membership_id uuid not null references private.team_memberships (id) on delete restrict,
  role text not null check (role in ('support', 'content', 'host')),
  created_at timestamptz not null default now(),
  primary key (membership_id, role)
);

-- Invitations: single-use, bound to one lower-case email, valid for exactly 48 hours. Only the token's sha256 is kept.
-- An Admin invitation names no role; a staff invitation names one to three distinct roles.
create function private.team_invitation_roles_ok(p_account_class text, p_roles text[]) returns boolean
language sql immutable set search_path = '' as $$
  select case p_account_class
    when 'admin' then cardinality(p_roles) = 0
    when 'staff' then array_ndims(p_roles) = 1 and cardinality(p_roles) between 1 and 3
      and array_position(p_roles, null) is null and p_roles <@ array['support', 'content', 'host']
      and cardinality(p_roles) = (select count(distinct r) from unnest(p_roles) r)
    else false end;
$$;

create table private.team_invitations (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  email text not null check (char_length(email) between 3 and 254 and email = lower(email)
    and email ~ '^[^@[:space:]]+@[^@[:space:]]+$'),
  account_class text not null check (account_class in ('admin', 'staff')),
  roles text[] not null default '{}',
  invited_by uuid not null references private.admin_principals (id) on delete restrict,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '48 hours',
  consumed_at timestamptz,
  constraint team_invitations_roles_check check (private.team_invitation_roles_ok(account_class, roles)),
  constraint team_invitations_expiry_check check (expires_at = created_at + interval '48 hours'),
  constraint team_invitations_consumed_check check (consumed_at is null
    or (consumed_at >= created_at and consumed_at < expires_at))
);

-- ---------------------------------------------------------------------------
-- Action pipeline. A request ID is one-time per actor and binds the live session, capability, target and canonical
-- payload hash; a replay with another payload conflicts on the unique key. A step-up proof is single-use, bound the
-- same way, and holds neither the code nor the authenticator seed. A prepared request gets one Admin decision, which
-- is never changed.
-- ---------------------------------------------------------------------------
create table private.action_requests (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references private.admin_principals (id) on delete restrict,
  request_id uuid not null,
  session_id uuid not null,
  capability text not null check (capability ~ '^[a-z][a-z0-9_.-]{1,60}$'),
  target_kind text check (target_kind ~ '^[a-z][a-z0-9_]{1,40}$'),
  target_id uuid,
  payload_hash text not null check (payload_hash ~ '^[0-9a-f]{64}$'),
  needs_approval boolean not null default false,
  status text not null default 'pending'
    check (status in ('pending', 'completed', 'rejected', 'cancelled', 'expired')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  finished_at timestamptz,
  constraint action_requests_once unique (actor_id, request_id),
  constraint action_requests_target_check check ((target_kind is null) = (target_id is null)),
  constraint action_requests_expiry_check check (expires_at > created_at),
  constraint action_requests_finished_check check ((status = 'pending') = (finished_at is null)
    and (finished_at is null or finished_at >= created_at))
);

create table private.step_up_proofs (
  id uuid primary key default gen_random_uuid(),
  proof_hash text not null unique check (proof_hash ~ '^[0-9a-f]{64}$'),
  actor_id uuid not null references private.admin_principals (id) on delete restrict,
  session_id uuid not null,
  request_id uuid not null,
  capability text not null check (capability ~ '^[a-z][a-z0-9_.-]{1,60}$'),
  target_kind text check (target_kind ~ '^[a-z][a-z0-9_]{1,40}$'),
  target_id uuid,
  payload_hash text not null check (payload_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  constraint step_up_proofs_target_check check ((target_kind is null) = (target_id is null)),
  constraint step_up_proofs_expiry_check check (expires_at > created_at),
  constraint step_up_proofs_consumed_check check (consumed_at is null
    or (consumed_at >= created_at and consumed_at < expires_at))
);

create table private.action_approvals (
  id bigint generated always as identity primary key,
  action_request_id uuid not null unique references private.action_requests (id) on delete restrict,
  approver_id uuid not null references private.admin_principals (id) on delete restrict,
  decision text not null check (decision in ('approve', 'reject')),
  payload_hash text not null check (payload_hash ~ '^[0-9a-f]{64}$'),
  decided_at timestamptz not null default clock_timestamp()
);
create trigger action_approvals_append_only before update or delete on private.action_approvals
  for each row execute function private.refuse_change();
create trigger action_approvals_no_truncate before truncate on private.action_approvals
  for each statement execute function private.refuse_change();

-- ---------------------------------------------------------------------------
-- Audit log (PLAN section 5): opaque actor and target IDs and allowlisted metadata only. The allowlist starts with
-- scope IDs, a cutoff, a row count and an outcome, each with a fixed shape, so no name, email, search text, message,
-- note, receipt, address or free-form reason fits. Later PRs add keys, each with tests. No retention or purge.
-- ---------------------------------------------------------------------------
create function private.admin_audit_metadata_ok(p_metadata jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare
  v_key text;
  v_value jsonb;
  v_date text[];
begin
  if p_metadata is null or jsonb_typeof(p_metadata) <> 'object' then
    return false;
  end if;
  for v_key, v_value in select key, value from jsonb_each(p_metadata) loop
    case v_key
      when 'scope_ids' then
        if jsonb_typeof(v_value) <> 'array' then
          return false;
        end if;
        if jsonb_array_length(v_value) not between 1 and 50 or exists (select 1 from jsonb_array_elements(v_value) e
            where jsonb_typeof(e) <> 'string'
              or e #>> '{}' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
          return false;
        end if;
      when 'cutoff' then
        -- A calendar date (YYYY-MM-DD) or a UTC instant (YYYY-MM-DDTHH:MM:SS[.ffffff]Z) that exists.
        if jsonb_typeof(v_value) <> 'string' then
          return false;
        end if;
        v_date := regexp_match(v_value #>> '{}', '^([1-9][0-9]{3})-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])'
          || '(T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9](\.[0-9]{1,6})?Z)?$');
        if v_date is null then
          return false;
        end if;
        if v_date[3]::integer > extract(day from make_date(v_date[1]::integer, v_date[2]::integer, 1)
            + interval '1 month' - interval '1 day') then
          return false;
        end if;
      when 'row_count' then
        if jsonb_typeof(v_value) <> 'number' then
          return false;
        end if;
        if v_value::numeric <> trunc(v_value::numeric) or v_value::numeric not between 0 and 2147483647 then
          return false;
        end if;
      when 'outcome' then
        if jsonb_typeof(v_value) <> 'string'
            or v_value #>> '{}' not in ('succeeded', 'denied', 'rate_limited', 'failed') then
          return false;
        end if;
      else
        return false;
    end case;
  end loop;
  return true;
end;
$$;

create table private.admin_audit_events (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default clock_timestamp(),
  actor_id uuid references private.admin_principals (id) on delete restrict,
  action text not null check (action ~ '^[a-z][a-z0-9_.-]{1,60}$'),
  capability text check (capability ~ '^[a-z][a-z0-9_.-]{1,60}$'),
  target_kind text check (target_kind ~ '^[a-z][a-z0-9_]{1,40}$'),
  target_id uuid,
  action_request_id uuid references private.action_requests (id) on delete restrict,
  metadata jsonb not null default '{}'::jsonb check (private.admin_audit_metadata_ok(metadata)),
  constraint admin_audit_events_target_check check ((target_kind is null) = (target_id is null))
);
create index admin_audit_events_time_idx on private.admin_audit_events (occurred_at, id);
create trigger admin_audit_events_append_only before update or delete on private.admin_audit_events
  for each row execute function private.refuse_change();
create trigger admin_audit_events_no_truncate before truncate on private.admin_audit_events
  for each statement execute function private.refuse_change();

-- ---------------------------------------------------------------------------
-- Closed to every API role: RLS on with no policy, and every privilege revoked, service_role included.
-- ---------------------------------------------------------------------------
alter table private.admin_principals enable row level security;
alter table private.team_memberships enable row level security;
alter table private.team_role_assignments enable row level security;
alter table private.team_invitations enable row level security;
alter table private.action_requests enable row level security;
alter table private.step_up_proofs enable row level security;
alter table private.action_approvals enable row level security;
alter table private.admin_audit_events enable row level security;

revoke all on table private.admin_principals, private.team_memberships, private.team_role_assignments,
  private.team_invitations, private.action_requests, private.step_up_proofs, private.action_approvals,
  private.admin_audit_events
  from public, anon, authenticated, service_role;
revoke all on sequence private.action_approvals_id_seq, private.admin_audit_events_id_seq
  from public, anon, authenticated, service_role;
revoke all on function private.refuse_change(), private.admin_principals_guard(), private.team_memberships_guard(),
  private.team_invitation_roles_ok(text, text[]), private.admin_audit_metadata_ok(jsonb)
  from public, anon, authenticated, service_role;
