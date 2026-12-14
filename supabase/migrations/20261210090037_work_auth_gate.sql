-- Admin site PR 3b-1 (docs/admin-site/PLAN.md, sections 3 and 7): only our server ever holds a team account's Auth
-- tokens (Option C). Auth opens a session for a team account only when the request carries a single-use nonce our
-- server issued just before, so codes can only be tried through /work, under D12 and D9. Also: the server's token
-- handles, authenticators for team accounts only (E2), the work switch (E1), no student profile for team accounts
-- (D5), unlinking a deleted team account (D14), and the grants for PR 3a's functions. Students see no difference:
-- each trigger returns at once for an account without the team marker, which only the secret key can set.

-- ---------------------------------------------------------------------------
-- The work switch (E1): off until EST runs  select private.work_set_access(true);  The server reads it on every /work
-- request and shows not-found while it is off.
-- ---------------------------------------------------------------------------
create table private.work_access_switch (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  changed_at timestamptz not null default clock_timestamp()
);
insert into private.work_access_switch default values;
alter table private.work_access_switch enable row level security;
revoke all on table private.work_access_switch from public, anon, authenticated, service_role;

-- For the database owner only (EST, in the SQL editor). Returns 'on' or 'off', and records the change.
create function private.work_set_access(p_enabled boolean) returns text
language plpgsql set search_path = '' as $$
begin
  if p_enabled is null then
    raise exception 'Say true or false' using errcode = '22023';
  end if;
  update private.work_access_switch set enabled = p_enabled, changed_at = clock_timestamp() where id;
  perform private.work_audit(case when p_enabled then 'work.access.enabled' else 'work.access.disabled' end,
    null, null, null, null, null, '{"outcome": "succeeded"}');
  return case when p_enabled then 'on' else 'off' end;
end;
$$;

create function public.work_access_enabled() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select enabled from private.work_access_switch where id), false);
$$;

-- ---------------------------------------------------------------------------
-- The session gate. Before each sign-in step that reaches Auth for a team account (password, email code, recovery
-- code), the server issues a random nonce and sends it to Auth as its User-Agent, campusintell-work/<nonce>. Auth stores
-- the User-Agent on the session row it inserts; the gate uses the nonce once, for that account, within 60 seconds, and
-- replaces the User-Agent. Anything else is refused, which rolls back Auth's whole sign-in. Only the digest is kept.
-- ---------------------------------------------------------------------------
create table private.work_auth_nonces (
  nonce_digest text primary key check (nonce_digest ~ '^[0-9a-f]{64}$'),
  user_id uuid not null,
  created_at timestamptz not null default clock_timestamp(),
  used_at timestamptz,
  constraint work_auth_nonces_used_check check (used_at is null or used_at >= created_at)
);
create index work_auth_nonces_user_idx on private.work_auth_nonces (user_id, created_at);
create index work_auth_nonces_age_idx on private.work_auth_nonces (created_at);
alter table private.work_auth_nonces enable row level security;
revoke all on table private.work_auth_nonces from public, anon, authenticated, service_role;

-- Before the server sends a team account's credentials or email code to Auth: 'issued' for a team account's email,
-- 'none' for any other (the server then sends nothing that could open a session for it). The server's own limits run
-- first; here at most 10 unused nonces per account at once, and rows older than an hour are deleted.
create function public.work_auth_nonce(p_email text, p_nonce_digest text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid;
begin
  if p_nonce_digest is null or p_nonce_digest !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid nonce digest' using errcode = '22023';
  end if;
  select id into v_user from auth.users
    where email = lower(btrim(p_email)) and raw_app_meta_data ->> 'campusintell_account' = 'work';
  if not found then
    return 'none';
  end if;
  delete from private.work_auth_nonces where created_at < clock_timestamp() - interval '1 hour';
  if (select count(*) from private.work_auth_nonces where user_id = v_user and used_at is null
      and created_at > clock_timestamp() - interval '60 seconds') >= 10 then
    return 'limited';
  end if;
  insert into private.work_auth_nonces (nonce_digest, user_id) values (p_nonce_digest, v_user);
  return 'issued';
end;
$$;

-- After Auth answered without opening a session (a wrong password or code): the nonce can no longer be used.
create function public.work_auth_nonce_cancel(p_nonce_digest text) returns void
language sql security definer set search_path = '' as $$
  update private.work_auth_nonces set used_at = clock_timestamp()
    where nonce_digest = p_nonce_digest and used_at is null;
$$;

create function private.work_session_gate() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_nonce text;
begin
  if not private.work_account_marked(new.user_id) then
    return new;
  end if;
  v_nonce := substring(coalesce(new.user_agent, '') from '^campusintell-work/([A-Za-z0-9_-]{43})$');
  if v_nonce is not null then
    update private.work_auth_nonces set used_at = clock_timestamp()
      where nonce_digest = encode(sha256(convert_to(v_nonce, 'UTF8')), 'hex') and user_id = new.user_id
        and used_at is null and created_at > clock_timestamp() - interval '60 seconds';
    if found then
      new.user_agent := 'CampusIntell work';
      return new;
    end if;
  end if;
  raise exception 'Team sessions open only through CampusIntell' using errcode = '42501';
end;
$$;
create trigger work_session_gate before insert on auth.sessions
  for each row execute function private.work_session_gate();

-- Authenticators are for team accounts only (E2): Auth's enrolment is refused for every other account.
create function private.work_factor_gate() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not private.work_account_marked(new.user_id) then
    raise exception 'Authenticators are for team accounts' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger work_factor_gate before insert on auth.mfa_factors
  for each row execute function private.work_factor_gate();

-- ---------------------------------------------------------------------------
-- Token handles. The browser holds only a random handle in the /work cookie; the server keeps the Auth tokens here,
-- sealed with its own key, under a keyed digest of the handle. A handle does one stage's work: joining (from the
-- invitation, before and after its account exists), the code step of a sign-in, a recovery, or a work session. It ends
-- with its stage's time limit, or when its Auth session is gone. Rows are written only after the server's limits and
-- Auth's answers, at most 10 live per account and 5 per invitation; expired rows are deleted as handles are stored.
-- ---------------------------------------------------------------------------
create table private.work_auth_handles (
  handle_digest text primary key check (handle_digest ~ '^[0-9a-f]{64}$'),
  stage text not null check (stage in ('join', 'code', 'recovery', 'work')),
  user_id uuid,
  session_id uuid unique,
  invitation_hash text check (invitation_hash ~ '^[0-9a-f]{64}$'),
  sealed text check (sealed ~ '^[A-Za-z0-9_-]+$' and char_length(sealed) between 16 and 8192),
  access_expires_at timestamptz,
  version bigint not null default 1 check (version >= 1),
  created_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null,
  constraint work_auth_handles_tokens_check check ((session_id is null) = (sealed is null)
    and (sealed is null) = (access_expires_at is null) and (session_id is null or user_id is not null)),
  constraint work_auth_handles_stage_tokens_check check (case when stage = 'join' then invitation_hash is not null
    else session_id is not null end),
  constraint work_auth_handles_expiry_check check (expires_at > created_at)
);
create index work_auth_handles_user_idx on private.work_auth_handles (user_id);
create index work_auth_handles_invitation_idx on private.work_auth_handles (invitation_hash);
create index work_auth_handles_age_idx on private.work_auth_handles (expires_at);
alter table private.work_auth_handles enable row level security;
revoke all on table private.work_auth_handles from public, anon, authenticated, service_role;

create function private.work_handle_lifetime(p_stage text) returns interval
language sql immutable set search_path = '' as $$
  select case p_stage when 'join' then interval '2 hours' when 'code' then interval '10 minutes'
    when 'recovery' then interval '30 minutes' when 'work' then interval '12 hours' end;
$$;

-- Stores a new handle: 'stored', or 'limited' when the account or invitation already has its most.
create function public.work_handle_put(p_handle_digest text, p_stage text, p_user_id uuid, p_session_id uuid,
  p_sealed text, p_access_expires_at timestamptz, p_invitation_hash text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if private.work_handle_lifetime(p_stage) is null then
    raise exception 'Invalid handle stage' using errcode = '22023';
  end if;
  delete from private.work_auth_handles where expires_at <= clock_timestamp();
  if (p_user_id is not null and (select count(*) from private.work_auth_handles where user_id = p_user_id) >= 10)
      or (p_invitation_hash is not null
        and (select count(*) from private.work_auth_handles where invitation_hash = p_invitation_hash) >= 5) then
    return 'limited';
  end if;
  insert into private.work_auth_handles (handle_digest, stage, user_id, session_id, invitation_hash, sealed,
      access_expires_at, expires_at)
    values (p_handle_digest, p_stage, p_user_id, p_session_id, p_invitation_hash, p_sealed, p_access_expires_at,
      clock_timestamp() + private.work_handle_lifetime(p_stage));
  return 'stored';
end;
$$;

-- A live handle, or null (an unknown, expired or ended one is deleted).
create function public.work_handle_get(p_handle_digest text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v private.work_auth_handles%rowtype;
begin
  select * into v from private.work_auth_handles where handle_digest = p_handle_digest;
  if not found then
    return null;
  end if;
  if v.expires_at <= clock_timestamp()
      or (v.session_id is not null and not exists (select 1 from auth.sessions where id = v.session_id)) then
    delete from private.work_auth_handles where handle_digest = p_handle_digest;
    return null;
  end if;
  return jsonb_build_object('stage', v.stage, 'userId', v.user_id, 'sessionId', v.session_id,
    'invitationHash', v.invitation_hash, 'sealed', v.sealed, 'accessExpiresAt', v.access_expires_at,
    'version', v.version, 'expiresAt', v.expires_at);
end;
$$;

-- Replaces a handle's tokens or moves it on, only from the version the server read (a parallel refresh loses
-- cleanly). Moves: within a stage, joining or the code step to a work session. A new stage starts its own time limit;
-- an account, once set, stays. True when it changed.
create function public.work_handle_update(p_handle_digest text, p_version bigint, p_stage text, p_user_id uuid,
  p_session_id uuid, p_sealed text, p_access_expires_at timestamptz) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v private.work_auth_handles%rowtype;
begin
  select * into v from private.work_auth_handles where handle_digest = p_handle_digest for update;
  if not found or v.version is distinct from p_version or v.expires_at <= clock_timestamp()
      or not (p_stage = v.stage or (p_stage = 'work' and v.stage in ('join', 'code')))
      or (v.user_id is not null and p_user_id is distinct from v.user_id) then
    return false;
  end if;
  update private.work_auth_handles set stage = p_stage, user_id = p_user_id, session_id = p_session_id,
      sealed = p_sealed, access_expires_at = p_access_expires_at, version = version + 1,
      expires_at = case when p_stage = v.stage then expires_at
        else clock_timestamp() + private.work_handle_lifetime(p_stage) end
    where handle_digest = p_handle_digest;
  return true;
end;
$$;

create function public.work_handle_drop(p_handle_digest text) returns void
language sql security definer set search_path = '' as $$
  delete from private.work_auth_handles where handle_digest = p_handle_digest;
$$;

-- For ending another Auth session of the account (D7): its sealed tokens, once; the handle is gone afterwards.
create function public.work_handle_take(p_session_id uuid) returns text
language sql security definer set search_path = '' as $$
  delete from private.work_auth_handles where session_id = p_session_id returning sealed;
$$;

-- ---------------------------------------------------------------------------
-- D5: a team account never gets a student profile. The definition is 20260911094005_create_profiles.sql's, verbatim,
-- with the guard added first (scripts/work/confirmed-user-guard.test.cjs checks that nothing else differs).
-- ---------------------------------------------------------------------------
create or replace function private.handle_confirmed_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- A team account never gets a student profile. Its marker is app metadata, which only the secret key can set.
  if new.raw_app_meta_data ->> 'campusintell_account' = 'work' then
    return new;
  end if;

  -- Insert only the id; role and both timestamps come from column defaults.
  -- ON CONFLICT DO NOTHING (not DO UPDATE) so a replayed confirmation can
  -- never overwrite a profile whose selections have since been populated.
  insert into public.profiles (id)
  values (new.id)
  on conflict (id) do nothing;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- D14: when a team account's Auth account is deleted, its record is unlinked and its membership removed, so it stops
-- counting at once (the way back, D10). Its handles and nonces go with it. Any other account returns at once, so a
-- student's deletion is never blocked.
-- ---------------------------------------------------------------------------
create function private.work_account_deleted() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_principal uuid;
begin
  if old.raw_app_meta_data ->> 'campusintell_account' is distinct from 'work' then
    return null;
  end if;
  delete from private.work_auth_handles where user_id = old.id;
  delete from private.work_auth_nonces where user_id = old.id;
  select id into v_principal from private.admin_principals where user_id = old.id;
  if not found then
    return null;
  end if;
  update private.team_memberships set state = 'removed', revision = revision + 1, updated_at = clock_timestamp()
    where principal_id = v_principal and state <> 'removed';
  update private.admin_principals set user_id = null where id = v_principal;
  perform private.work_audit('team.member.unlinked', null, 'principal', v_principal, null, null,
    '{"outcome": "succeeded"}');
  return null;
end;
$$;
create trigger work_account_deleted after delete on auth.users
  for each row execute function private.work_account_deleted();

-- ---------------------------------------------------------------------------
-- Grants. Everything new is closed first. The server's secret key reaches the switch, nonces and handles, and PR 3a's
-- sign-in, code, session and join functions; a signed-in work session (its JWT, held only by the server) reaches
-- PR 3a's actions and reads, whose guard refuses every other account.
-- ---------------------------------------------------------------------------
revoke all on function private.work_set_access(boolean) from public, anon, authenticated, service_role;
revoke all on function public.work_access_enabled() from public, anon, authenticated, service_role;
revoke all on function public.work_auth_nonce(text, text) from public, anon, authenticated, service_role;
revoke all on function public.work_auth_nonce_cancel(text) from public, anon, authenticated, service_role;
revoke all on function private.work_session_gate() from public, anon, authenticated, service_role;
revoke all on function private.work_factor_gate() from public, anon, authenticated, service_role;
revoke all on function private.work_handle_lifetime(text) from public, anon, authenticated, service_role;
revoke all on function public.work_handle_put(text, text, uuid, uuid, text, timestamptz, text)
  from public, anon, authenticated, service_role;
revoke all on function public.work_handle_get(text) from public, anon, authenticated, service_role;
revoke all on function public.work_handle_update(text, bigint, text, uuid, uuid, text, timestamptz)
  from public, anon, authenticated, service_role;
revoke all on function public.work_handle_drop(text) from public, anon, authenticated, service_role;
revoke all on function public.work_handle_take(uuid) from public, anon, authenticated, service_role;
revoke all on function private.work_account_deleted() from public, anon, authenticated, service_role;

grant execute on function public.work_access_enabled(), public.work_auth_nonce(text, text),
  public.work_auth_nonce_cancel(text), public.work_handle_put(text, text, uuid, uuid, text, timestamptz, text),
  public.work_handle_get(text), public.work_handle_update(text, bigint, text, uuid, uuid, text, timestamptz),
  public.work_handle_drop(text), public.work_handle_take(uuid)
  to service_role;

grant execute on function public.work_sign_in_gate(text, text, text), public.work_sign_in_failed(text),
  public.work_sign_in_check(uuid), public.work_claim_code(uuid, text), public.work_code_failed(uuid),
  public.work_start_session(uuid, text), public.work_resume_session(uuid), public.work_end_session(uuid),
  public.work_issue_proof(uuid, uuid, text, text, uuid, jsonb), public.work_join_check(text, text, text),
  public.work_join_link_account(text, uuid), public.work_join_add_factor(uuid, text, uuid),
  public.work_accept_invitation(uuid, text, text)
  to service_role;

grant execute on function public.work_create_invitation(uuid, text, text), public.work_revoke_invitation(uuid, text, uuid),
  public.work_add_authenticator(uuid, text, uuid), public.work_remove_authenticator(uuid, text, uuid),
  public.work_home(boolean), public.work_team(), public.work_my_authenticators(), public.work_security_events()
  to authenticated;
