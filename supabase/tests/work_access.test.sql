-- Admin site PR 3a (docs/admin-site/PLAN.md, sections 3, 5 and 7; supabase/migrations/20261209184428_work_access.sql):
-- work access in the database. Everything is closed to every API role; the capability map matches
-- lib/work/capabilities.ts; the owner's statement, joining, sign-in, the guard, the action pipeline, authenticators,
-- rate limits, the audit records and the way back behave as specified; and the guards hold for the table owner.
-- The functions are called as their owner with the JWT claims PostgREST would set: PR 3b grants them to the API roles
-- and tests that. Auth's writes are simulated as Auth v2.192 makes them: a verified code sets the session's aal and
-- factor_id and upserts its 'totp' AMR claim (internal/models/amr.go).
begin;
select no_plan();

-- ---------------------------------------------------------------------------
-- Closed: RLS on with no policy, only the owner holds a privilege, and every new function is the owner's alone.
-- ---------------------------------------------------------------------------
create temporary table work_tables (t regclass primary key);
insert into work_tables values ('private.work_factors'), ('private.work_sessions'), ('private.work_code_claims'),
  ('private.work_rate_events'), ('private.work_devices');
create temporary table work_functions (f regprocedure primary key);
insert into work_functions values
  ('private.team_invitations_guard()'), ('private.team_memberships_restore_guard()'),
  ('private.action_requests_guard()'), ('private.step_up_proofs_guard()'), ('private.work_factors_guard()'),
  ('private.work_sessions_guard()'), ('private.work_capability_map_version()'),
  ('private.work_capability_allowed(text,text,text[])'), ('private.work_capability_fresh_code(text)'),
  ('private.work_capability_approval(text)'), ('private.work_capability_list(text,text[])'),
  ('private.work_token()'), ('private.work_sha256(text)'), ('private.work_email(text)'),
  ('private.work_live_session(uuid,uuid)'), ('private.work_session_user(uuid)'), ('private.work_jwt_session()'),
  ('private.work_principal(uuid)'), ('private.work_account_marked(uuid)'), ('private.work_principal_by_email(text)'),
  ('private.work_factor_active(uuid,uuid,uuid)'), ('private.work_factor_count(uuid,uuid)'),
  ('private.work_audit(text,uuid,text,uuid,text,uuid,jsonb)'), ('private.work_active_admin(uuid)'),
  ('private.work_owner_may_restore()'), ('private.work_invitation_state(private.team_invitations)'),
  ('private.work_rate(text,text,boolean)'), ('private.work_count_code_failure(uuid,text)'),
  ('private.work_payload_hash(text,text,uuid,jsonb)'),
  ('private.work_earlier_request(uuid,uuid,text,text,uuid,text)'),
  ('private.work_record_request(uuid,uuid,uuid,text,text,uuid,text)'),
  ('private.work_use_proof(uuid,uuid,uuid,text,text,uuid,text,text)'),
  ('private.work_take_code(uuid,uuid,timestamptz)'),
  ('private.work_open_session(uuid,uuid,timestamptz,text,boolean)'),
  ('private.work_check(uuid,uuid,text,text,uuid)'), ('private.require_work(text,text,uuid)'),
  ('private.work_issue_owner_invitation(text)'),
  ('public.work_sign_in_gate(text,text,text)'), ('public.work_sign_in_failed(text)'),
  ('public.work_sign_in_check(uuid)'), ('public.work_claim_code(uuid,text)'), ('public.work_code_failed(uuid)'),
  ('public.work_start_session(uuid,text)'), ('public.work_resume_session(uuid)'), ('public.work_end_session(uuid)'),
  ('public.work_issue_proof(uuid,uuid,text,text,uuid,jsonb)'), ('public.work_join_check(text,text,text)'),
  ('public.work_join_link_account(text,uuid)'), ('public.work_join_add_factor(uuid,text,uuid)'),
  ('public.work_accept_invitation(uuid,text,text)'), ('public.work_create_invitation(uuid,text,text)'),
  ('public.work_revoke_invitation(uuid,text,uuid)'), ('public.work_add_authenticator(uuid,text,uuid)'),
  ('public.work_remove_authenticator(uuid,text,uuid)'), ('public.work_home(boolean)'), ('public.work_team()'),
  ('public.work_my_authenticators()'), ('public.work_security_events()');
-- PR 3b-1 (20261210090037, tested in work_auth_gate.test.sql) adds work functions of its own.
create temporary table later_functions (f regprocedure primary key);
insert into later_functions values ('private.work_set_access(boolean)'), ('public.work_access_enabled()'),
  ('public.work_auth_nonce(text,text)'), ('public.work_auth_nonce_cancel(text)'), ('private.work_session_gate()'),
  ('private.work_factor_gate()'), ('private.work_handle_lifetime(text)'),
  ('public.work_handle_put(text,text,uuid,uuid,text,timestamptz,text)'), ('public.work_handle_get(text)'),
  ('public.work_handle_update(text,bigint,text,uuid,uuid,text,timestamptz)'), ('public.work_handle_drop(text)'),
  ('public.work_handle_take(uuid)'), ('private.work_account_deleted()');
-- PR 3b-1's grants for these entry points: the server's secret key, or a signed-in work session. Nothing else.
create temporary table work_grants (f regprocedure primary key, r text not null);
insert into work_grants select f::regprocedure, 'service_role' from unnest(array['public.work_sign_in_gate(text,text,text)',
  'public.work_sign_in_failed(text)', 'public.work_sign_in_check(uuid)', 'public.work_claim_code(uuid,text)',
  'public.work_code_failed(uuid)', 'public.work_start_session(uuid,text)', 'public.work_resume_session(uuid)',
  'public.work_end_session(uuid)', 'public.work_issue_proof(uuid,uuid,text,text,uuid,jsonb)',
  'public.work_join_check(text,text,text)', 'public.work_join_link_account(text,uuid)',
  'public.work_join_add_factor(uuid,text,uuid)', 'public.work_accept_invitation(uuid,text,text)']) f;
insert into work_grants select f::regprocedure, 'authenticated' from unnest(array[
  'public.work_create_invitation(uuid,text,text)', 'public.work_revoke_invitation(uuid,text,uuid)',
  'public.work_add_authenticator(uuid,text,uuid)', 'public.work_remove_authenticator(uuid,text,uuid)',
  'public.work_home(boolean)', 'public.work_team()', 'public.work_my_authenticators()',
  'public.work_security_events()']) f;

select has_table('private'::name, t::name, 'private.' || t || ' exists')
  from unnest(array['work_factors', 'work_sessions', 'work_code_claims', 'work_rate_events', 'work_devices']) t;
select set_eq(
  $$select p.oid::regprocedure::text from pg_proc p
    where p.pronamespace in ('private'::regnamespace, 'public'::regnamespace)
      and (p.proname ~ '^work_' or p.proname in ('require_work', 'team_invitations_guard',
        'team_memberships_restore_guard', 'action_requests_guard', 'step_up_proofs_guard'))
      and p.oid not in (select f from later_functions)$$,
  $$select f::text from work_functions$$,
  'PR 3a adds exactly these functions');
select ok((select bool_and(relrowsecurity) from pg_class where oid in (select t from work_tables)),
  'RLS is on for every new table');
select is((select count(*)::integer from pg_policy where polrelid in (select t from work_tables)), 0,
  'no policy opens a row');
select is((select count(*)::integer from pg_class c, lateral aclexplode(c.relacl) a
    where c.oid in (select t from work_tables union all select 'private.work_rate_events_id_seq'::regclass)
      and a.grantee <> c.relowner), 0,
  'only the owner holds a privilege on a new table or sequence');
select ok(not has_table_privilege(r, t, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
    and not has_any_column_privilege(r, t, 'SELECT,INSERT,UPDATE,REFERENCES'),
  r || ' has no privilege on ' || t::text)
  from unnest(array['public', 'anon', 'authenticated', 'service_role']) r, work_tables;
select ok(not has_sequence_privilege(r, 'private.work_rate_events_id_seq', 'USAGE,SELECT,UPDATE'),
  r || ' cannot use the rate-event sequence')
  from unnest(array['public', 'anon', 'authenticated', 'service_role']) r;
select is((select count(*)::integer from pg_proc p where p.oid in (select f from work_functions)
    and (p.proacl is null or exists (select 1 from aclexplode(p.proacl) a where a.grantee <> p.proowner
      and a.grantee is distinct from (select g.r::regrole::oid from work_grants g where g.f = p.oid)))), 0,
  'only the owner, and the one role PR 3b-1 grants an entry point to, may execute a new function');
select is(has_function_privilege(who.role_name, w.f, 'EXECUTE'),
  exists (select 1 from work_grants g where g.f = w.f and g.r = who.role_name),
  who.role_name || case when exists (select 1 from work_grants g where g.f = w.f and g.r = who.role_name)
    then ' may execute ' else ' cannot execute ' end || w.f::text)
  from unnest(array['public', 'anon', 'authenticated', 'service_role']) who(role_name), work_functions w;
select is((select array_agg(f::text order by f::text) from work_functions w join pg_proc p on p.oid = w.f
    where p.proconfig is distinct from array['search_path=""']
      or p.prosecdef <> (p.pronamespace = 'public'::regnamespace)), null::text[],
  'every new function has an empty search_path, and only the public entry points run as their owner');

-- ---------------------------------------------------------------------------
-- The capability map: the database copy answers exactly as lib/work/capabilities.ts does, for every capability (and
-- an unknown one), account class (and a non-class) and staff role set.
-- ---------------------------------------------------------------------------
-- BEGIN GENERATED FIXTURE (scripts/work/capability-sql.cjs): lib/work/capabilities.ts, map version 1. Do not edit by hand.
create temporary table capability_map (version integer not null);
insert into capability_map (version) values (1);
create temporary table capability_cases (capability text, account_class text, roles text[], allowed boolean);
insert into capability_cases (capability, account_class, roles, allowed) values
  ('security.view_events', 'admin', '{}', true),
  ('security.view_events', 'admin', '{content}', true),
  ('security.view_events', 'admin', '{host}', true),
  ('security.view_events', 'admin', '{support}', true),
  ('security.view_events', 'admin', '{content,host}', true),
  ('security.view_events', 'admin', '{content,support}', true),
  ('security.view_events', 'admin', '{host,support}', true),
  ('security.view_events', 'admin', '{content,host,support}', true),
  ('security.view_events', 'staff', '{}', false),
  ('security.view_events', 'staff', '{content}', false),
  ('security.view_events', 'staff', '{host}', false),
  ('security.view_events', 'staff', '{support}', false),
  ('security.view_events', 'staff', '{content,host}', false),
  ('security.view_events', 'staff', '{content,support}', false),
  ('security.view_events', 'staff', '{host,support}', false),
  ('security.view_events', 'staff', '{content,host,support}', false),
  ('security.view_events', 'owner', '{}', false),
  ('security.view_events', 'owner', '{content}', false),
  ('security.view_events', 'owner', '{host}', false),
  ('security.view_events', 'owner', '{support}', false),
  ('security.view_events', 'owner', '{content,host}', false),
  ('security.view_events', 'owner', '{content,support}', false),
  ('security.view_events', 'owner', '{host,support}', false),
  ('security.view_events', 'owner', '{content,host,support}', false),
  ('self.authenticators.change', 'admin', '{}', true),
  ('self.authenticators.change', 'admin', '{content}', true),
  ('self.authenticators.change', 'admin', '{host}', true),
  ('self.authenticators.change', 'admin', '{support}', true),
  ('self.authenticators.change', 'admin', '{content,host}', true),
  ('self.authenticators.change', 'admin', '{content,support}', true),
  ('self.authenticators.change', 'admin', '{host,support}', true),
  ('self.authenticators.change', 'admin', '{content,host,support}', true),
  ('self.authenticators.change', 'staff', '{}', false),
  ('self.authenticators.change', 'staff', '{content}', false),
  ('self.authenticators.change', 'staff', '{host}', false),
  ('self.authenticators.change', 'staff', '{support}', false),
  ('self.authenticators.change', 'staff', '{content,host}', false),
  ('self.authenticators.change', 'staff', '{content,support}', false),
  ('self.authenticators.change', 'staff', '{host,support}', false),
  ('self.authenticators.change', 'staff', '{content,host,support}', false),
  ('self.authenticators.change', 'owner', '{}', false),
  ('self.authenticators.change', 'owner', '{content}', false),
  ('self.authenticators.change', 'owner', '{host}', false),
  ('self.authenticators.change', 'owner', '{support}', false),
  ('self.authenticators.change', 'owner', '{content,host}', false),
  ('self.authenticators.change', 'owner', '{content,support}', false),
  ('self.authenticators.change', 'owner', '{host,support}', false),
  ('self.authenticators.change', 'owner', '{content,host,support}', false),
  ('self.authenticators.view', 'admin', '{}', true),
  ('self.authenticators.view', 'admin', '{content}', true),
  ('self.authenticators.view', 'admin', '{host}', true),
  ('self.authenticators.view', 'admin', '{support}', true),
  ('self.authenticators.view', 'admin', '{content,host}', true),
  ('self.authenticators.view', 'admin', '{content,support}', true),
  ('self.authenticators.view', 'admin', '{host,support}', true),
  ('self.authenticators.view', 'admin', '{content,host,support}', true),
  ('self.authenticators.view', 'staff', '{}', false),
  ('self.authenticators.view', 'staff', '{content}', false),
  ('self.authenticators.view', 'staff', '{host}', false),
  ('self.authenticators.view', 'staff', '{support}', false),
  ('self.authenticators.view', 'staff', '{content,host}', false),
  ('self.authenticators.view', 'staff', '{content,support}', false),
  ('self.authenticators.view', 'staff', '{host,support}', false),
  ('self.authenticators.view', 'staff', '{content,host,support}', false),
  ('self.authenticators.view', 'owner', '{}', false),
  ('self.authenticators.view', 'owner', '{content}', false),
  ('self.authenticators.view', 'owner', '{host}', false),
  ('self.authenticators.view', 'owner', '{support}', false),
  ('self.authenticators.view', 'owner', '{content,host}', false),
  ('self.authenticators.view', 'owner', '{content,support}', false),
  ('self.authenticators.view', 'owner', '{host,support}', false),
  ('self.authenticators.view', 'owner', '{content,host,support}', false),
  ('team.invite_admin', 'admin', '{}', true),
  ('team.invite_admin', 'admin', '{content}', true),
  ('team.invite_admin', 'admin', '{host}', true),
  ('team.invite_admin', 'admin', '{support}', true),
  ('team.invite_admin', 'admin', '{content,host}', true),
  ('team.invite_admin', 'admin', '{content,support}', true),
  ('team.invite_admin', 'admin', '{host,support}', true),
  ('team.invite_admin', 'admin', '{content,host,support}', true),
  ('team.invite_admin', 'staff', '{}', false),
  ('team.invite_admin', 'staff', '{content}', false),
  ('team.invite_admin', 'staff', '{host}', false),
  ('team.invite_admin', 'staff', '{support}', false),
  ('team.invite_admin', 'staff', '{content,host}', false),
  ('team.invite_admin', 'staff', '{content,support}', false),
  ('team.invite_admin', 'staff', '{host,support}', false),
  ('team.invite_admin', 'staff', '{content,host,support}', false),
  ('team.invite_admin', 'owner', '{}', false),
  ('team.invite_admin', 'owner', '{content}', false),
  ('team.invite_admin', 'owner', '{host}', false),
  ('team.invite_admin', 'owner', '{support}', false),
  ('team.invite_admin', 'owner', '{content,host}', false),
  ('team.invite_admin', 'owner', '{content,support}', false),
  ('team.invite_admin', 'owner', '{host,support}', false),
  ('team.invite_admin', 'owner', '{content,host,support}', false),
  ('team.revoke_invitation', 'admin', '{}', true),
  ('team.revoke_invitation', 'admin', '{content}', true),
  ('team.revoke_invitation', 'admin', '{host}', true),
  ('team.revoke_invitation', 'admin', '{support}', true),
  ('team.revoke_invitation', 'admin', '{content,host}', true),
  ('team.revoke_invitation', 'admin', '{content,support}', true),
  ('team.revoke_invitation', 'admin', '{host,support}', true),
  ('team.revoke_invitation', 'admin', '{content,host,support}', true),
  ('team.revoke_invitation', 'staff', '{}', false),
  ('team.revoke_invitation', 'staff', '{content}', false),
  ('team.revoke_invitation', 'staff', '{host}', false),
  ('team.revoke_invitation', 'staff', '{support}', false),
  ('team.revoke_invitation', 'staff', '{content,host}', false),
  ('team.revoke_invitation', 'staff', '{content,support}', false),
  ('team.revoke_invitation', 'staff', '{host,support}', false),
  ('team.revoke_invitation', 'staff', '{content,host,support}', false),
  ('team.revoke_invitation', 'owner', '{}', false),
  ('team.revoke_invitation', 'owner', '{content}', false),
  ('team.revoke_invitation', 'owner', '{host}', false),
  ('team.revoke_invitation', 'owner', '{support}', false),
  ('team.revoke_invitation', 'owner', '{content,host}', false),
  ('team.revoke_invitation', 'owner', '{content,support}', false),
  ('team.revoke_invitation', 'owner', '{host,support}', false),
  ('team.revoke_invitation', 'owner', '{content,host,support}', false),
  ('team.view', 'admin', '{}', true),
  ('team.view', 'admin', '{content}', true),
  ('team.view', 'admin', '{host}', true),
  ('team.view', 'admin', '{support}', true),
  ('team.view', 'admin', '{content,host}', true),
  ('team.view', 'admin', '{content,support}', true),
  ('team.view', 'admin', '{host,support}', true),
  ('team.view', 'admin', '{content,host,support}', true),
  ('team.view', 'staff', '{}', false),
  ('team.view', 'staff', '{content}', false),
  ('team.view', 'staff', '{host}', false),
  ('team.view', 'staff', '{support}', false),
  ('team.view', 'staff', '{content,host}', false),
  ('team.view', 'staff', '{content,support}', false),
  ('team.view', 'staff', '{host,support}', false),
  ('team.view', 'staff', '{content,host,support}', false),
  ('team.view', 'owner', '{}', false),
  ('team.view', 'owner', '{content}', false),
  ('team.view', 'owner', '{host}', false),
  ('team.view', 'owner', '{support}', false),
  ('team.view', 'owner', '{content,host}', false),
  ('team.view', 'owner', '{content,support}', false),
  ('team.view', 'owner', '{host,support}', false),
  ('team.view', 'owner', '{content,host,support}', false),
  ('unknown.capability', 'admin', '{}', false),
  ('unknown.capability', 'admin', '{content}', false),
  ('unknown.capability', 'admin', '{host}', false),
  ('unknown.capability', 'admin', '{support}', false),
  ('unknown.capability', 'admin', '{content,host}', false),
  ('unknown.capability', 'admin', '{content,support}', false),
  ('unknown.capability', 'admin', '{host,support}', false),
  ('unknown.capability', 'admin', '{content,host,support}', false),
  ('unknown.capability', 'staff', '{}', false),
  ('unknown.capability', 'staff', '{content}', false),
  ('unknown.capability', 'staff', '{host}', false),
  ('unknown.capability', 'staff', '{support}', false),
  ('unknown.capability', 'staff', '{content,host}', false),
  ('unknown.capability', 'staff', '{content,support}', false),
  ('unknown.capability', 'staff', '{host,support}', false),
  ('unknown.capability', 'staff', '{content,host,support}', false),
  ('unknown.capability', 'owner', '{}', false),
  ('unknown.capability', 'owner', '{content}', false),
  ('unknown.capability', 'owner', '{host}', false),
  ('unknown.capability', 'owner', '{support}', false),
  ('unknown.capability', 'owner', '{content,host}', false),
  ('unknown.capability', 'owner', '{content,support}', false),
  ('unknown.capability', 'owner', '{host,support}', false),
  ('unknown.capability', 'owner', '{content,host,support}', false),
  ('work.enter', 'admin', '{}', true),
  ('work.enter', 'admin', '{content}', true),
  ('work.enter', 'admin', '{host}', true),
  ('work.enter', 'admin', '{support}', true),
  ('work.enter', 'admin', '{content,host}', true),
  ('work.enter', 'admin', '{content,support}', true),
  ('work.enter', 'admin', '{host,support}', true),
  ('work.enter', 'admin', '{content,host,support}', true),
  ('work.enter', 'staff', '{}', false),
  ('work.enter', 'staff', '{content}', true),
  ('work.enter', 'staff', '{host}', true),
  ('work.enter', 'staff', '{support}', true),
  ('work.enter', 'staff', '{content,host}', true),
  ('work.enter', 'staff', '{content,support}', true),
  ('work.enter', 'staff', '{host,support}', true),
  ('work.enter', 'staff', '{content,host,support}', true),
  ('work.enter', 'owner', '{}', false),
  ('work.enter', 'owner', '{content}', false),
  ('work.enter', 'owner', '{host}', false),
  ('work.enter', 'owner', '{support}', false),
  ('work.enter', 'owner', '{content,host}', false),
  ('work.enter', 'owner', '{content,support}', false),
  ('work.enter', 'owner', '{host,support}', false),
  ('work.enter', 'owner', '{content,host,support}', false);
create temporary table capability_flags (capability text primary key, fresh_code boolean, approval boolean);
insert into capability_flags (capability, fresh_code, approval) values
  ('security.view_events', false, false),
  ('self.authenticators.change', true, false),
  ('self.authenticators.view', false, false),
  ('team.invite_admin', true, false),
  ('team.revoke_invitation', true, false),
  ('team.view', false, false),
  ('work.enter', false, false);
create temporary table capability_lists (account_class text, roles text[], capabilities text[]);
insert into capability_lists (account_class, roles, capabilities) values
  ('admin', '{}', '{security.view_events,self.authenticators.change,self.authenticators.view,team.invite_admin,team.revoke_invitation,team.view,work.enter}'),
  ('admin', '{content}', '{security.view_events,self.authenticators.change,self.authenticators.view,team.invite_admin,team.revoke_invitation,team.view,work.enter}'),
  ('admin', '{host}', '{security.view_events,self.authenticators.change,self.authenticators.view,team.invite_admin,team.revoke_invitation,team.view,work.enter}'),
  ('admin', '{support}', '{security.view_events,self.authenticators.change,self.authenticators.view,team.invite_admin,team.revoke_invitation,team.view,work.enter}'),
  ('admin', '{content,host}', '{security.view_events,self.authenticators.change,self.authenticators.view,team.invite_admin,team.revoke_invitation,team.view,work.enter}'),
  ('admin', '{content,support}', '{security.view_events,self.authenticators.change,self.authenticators.view,team.invite_admin,team.revoke_invitation,team.view,work.enter}'),
  ('admin', '{host,support}', '{security.view_events,self.authenticators.change,self.authenticators.view,team.invite_admin,team.revoke_invitation,team.view,work.enter}'),
  ('admin', '{content,host,support}', '{security.view_events,self.authenticators.change,self.authenticators.view,team.invite_admin,team.revoke_invitation,team.view,work.enter}'),
  ('staff', '{}', '{}'),
  ('staff', '{content}', '{work.enter}'),
  ('staff', '{host}', '{work.enter}'),
  ('staff', '{support}', '{work.enter}'),
  ('staff', '{content,host}', '{work.enter}'),
  ('staff', '{content,support}', '{work.enter}'),
  ('staff', '{host,support}', '{work.enter}'),
  ('staff', '{content,host,support}', '{work.enter}'),
  ('owner', '{}', '{}'),
  ('owner', '{content}', '{}'),
  ('owner', '{host}', '{}'),
  ('owner', '{support}', '{}'),
  ('owner', '{content,host}', '{}'),
  ('owner', '{content,support}', '{}'),
  ('owner', '{host,support}', '{}'),
  ('owner', '{content,host,support}', '{}');
-- END GENERATED FIXTURE (scripts/work/capability-sql.cjs)

select is(private.work_capability_map_version(), (select version from capability_map),
  'the database copy is of the current map version');
select ok((select count(*) = count(distinct capability) * count(distinct account_class) * count(distinct roles)
    and bool_or(capability = 'unknown.capability') from capability_cases),
  'the fixture covers every capability, class and role set, and an unknown capability');
select is((select array_agg(format('%s / %s / %s', capability, account_class, roles)
      order by capability, account_class, roles::text)
    from capability_cases where private.work_capability_allowed(capability, account_class, roles) is distinct from allowed),
  null::text[], 'the database holds every capability exactly as the map does');
select set_eq($$select distinct capability from capability_cases where capability <> 'unknown.capability'$$,
  $$select capability from capability_flags$$, 'the flags cover every capability');
select is((select array_agg(capability order by capability) from capability_flags
    where (private.work_capability_fresh_code(capability), private.work_capability_approval(capability))
      is distinct from (fresh_code, approval)), null::text[],
  'the fresh-code and approval flags match the map');
select is((select array_agg(format('%s / %s', account_class, roles) order by account_class, roles::text)
    from capability_lists where private.work_capability_list(account_class, roles) is distinct from capabilities),
  null::text[], 'each class and role set gets the map''s list, in the same order');
select ok(not private.work_capability_allowed(null, 'admin', '{}') and not private.work_capability_allowed('work.enter', null, '{content}')
    and not private.work_capability_allowed('work.enter', 'staff', null) and not private.work_capability_fresh_code(null)
    and not private.work_capability_approval(null),
  'a missing capability, class or role list holds and needs nothing');

-- ---------------------------------------------------------------------------
-- Fixtures. Users 11…, Auth sessions 22…, authenticators 33…, request IDs 44….
-- ---------------------------------------------------------------------------
create temporary table vals (k text primary key, v text not null);
create function pg_temp.bucket(p_text text) returns text language sql as $$
  select encode(sha256(convert_to(p_text, 'UTF8')), 'hex');
$$;
create function pg_temp.any_origin() returns text language sql as $$
  select pg_temp.bucket('origin:' || gen_random_uuid()::text);
$$;
create function pg_temp.val(p_key text) returns text language sql as $$
  select v from vals where k = p_key;
$$;
create function pg_temp.principal(p_user uuid) returns uuid language sql as $$
  select id from private.admin_principals where user_id = p_user;
$$;
-- An account as the work pages create it with the secret key: email unconfirmed, marked for its invitation.
create function pg_temp.work_user(p_user uuid, p_email text, p_invitation uuid) returns void language sql as $$
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, raw_app_meta_data,
      raw_user_meta_data, created_at, updated_at)
    values ('00000000-0000-0000-0000-000000000000', p_user, 'authenticated', 'authenticated', p_email, 'x',
      jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email'), 'campusintell_account', 'work',
        'campusintell_invitation', p_invitation), '{}', now(), now());
$$;
-- Confirming the email. Today every confirmed account gets a student profile; PR 3b's guard (D5) stops that for work
-- accounts, and until then the test removes it, as that guard will.
create function pg_temp.confirm(p_user uuid) returns void language sql as $$
  update auth.users set email_confirmed_at = now() where id = p_user;
  delete from public.profiles where id = p_user;
$$;
-- Auth opening a session: for a team account, as PR 3b-1's gate requires, with a nonce our server issued just before.
create function pg_temp.session(p_session uuid, p_user uuid) returns void language plpgsql as $$
declare
  v_nonce text := translate(rtrim(encode(sha256(convert_to(gen_random_uuid()::text, 'UTF8')), 'base64'), '='),
    '+/', '-_');
begin
  if private.work_account_marked(p_user) then
    insert into private.work_auth_nonces (nonce_digest, user_id)
      values (encode(sha256(convert_to(v_nonce, 'UTF8')), 'hex'), p_user);
  end if;
  insert into auth.sessions (id, user_id, created_at, updated_at, aal, user_agent)
    values (p_session, p_user, now(), now(), 'aal1', 'campusintell-work/' || v_nonce);
end;
$$;
create function pg_temp.enrol(p_factor uuid, p_user uuid, p_name text) returns void language sql as $$
  insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at)
    values (p_factor, p_user, p_name, 'totp', 'verified', clock_timestamp(), clock_timestamp());
$$;
-- Auth verifying a code from p_factor in p_session.
create function pg_temp.verify(p_session uuid, p_factor uuid, p_at timestamptz default clock_timestamp())
returns void language sql as $$
  update auth.sessions set aal = 'aal2', factor_id = p_factor where id = p_session;
  insert into auth.mfa_amr_claims (id, session_id, created_at, updated_at, authentication_method)
    values (gen_random_uuid(), p_session, p_at, p_at, 'totp')
    on conflict (session_id, authentication_method) do update set updated_at = excluded.updated_at;
$$;
-- A code entered on the work pages: the server claims its digest, then Auth verifies it.
create function pg_temp.code(p_session uuid, p_factor uuid, p_code text) returns text language plpgsql as $$
declare v_claim text := public.work_claim_code(p_session, pg_temp.bucket('code:' || p_code));
begin
  if v_claim = 'ok' then
    perform pg_temp.verify(p_session, p_factor);
  end if;
  return v_claim;
end;
$$;
create function pg_temp.as_user(p_user uuid, p_session uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated',
    'session_id', p_session)::text, true);
$$;

-- A student, who never reaches anything here.
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data,
    raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', '11000000-0000-4000-8000-000000000003', 'authenticated',
    'authenticated', 'student@example.com', 'x', now(), '{"provider": "email", "providers": ["email"]}', '{}', now(),
    now());
select pg_temp.session('22000000-0000-4000-8000-000000000004', '11000000-0000-4000-8000-000000000003');
select ok(exists (select 1 from public.profiles where id = '11000000-0000-4000-8000-000000000003'),
  'the student has their profile');

-- ---------------------------------------------------------------------------
-- The owner's statement (D2): the first Admin's one-time link, bound to a work email with no account.
-- ---------------------------------------------------------------------------
select throws_ok($$select private.work_issue_owner_invitation('not an email')$$, '22023', null,
  'the statement needs a work email');
select throws_ok($$select private.work_issue_owner_invitation(' Student@Example.com ')$$, 'CW409', null,
  'the statement refuses an email that already has a CampusIntell account');
insert into vals select 'owner_link_1', private.work_issue_owner_invitation('Owner@Work.Example');
insert into vals select 'owner_link_2', private.work_issue_owner_invitation('owner@work.example');
insert into vals select 'owner_hash', pg_temp.bucket(split_part(pg_temp.val('owner_link_2'), '#', 2));
insert into vals select 'owner_invitation', id::text from private.team_invitations
  where token_hash = pg_temp.val('owner_hash');
select ok(pg_temp.val('owner_link_2') ~ '^/work/join#[A-Za-z0-9_-]{43}$',
  'it returns a join link with a 256-bit token in its fragment');
select is((select count(*)::integer from private.team_invitations
    where kind = 'bootstrap' and email = 'owner@work.example' and invited_by is null and account_class = 'admin'), 2,
  'both links invite the first Admin by the lower-case email, with no inviter');
select ok((select revoked_at is not null from private.team_invitations
    where token_hash = pg_temp.bucket(split_part(pg_temp.val('owner_link_1'), '#', 2))),
  'running it again ends the earlier unused link');
select ok((select revoked_at is null and consumed_at is null and expires_at = created_at + interval '48 hours'
    from private.team_invitations where token_hash = pg_temp.val('owner_hash')),
  'the new link is unused and lasts 48 hours');
select is((select count(*)::integer from private.team_invitations i, vals v
    where v.k like 'owner_link_%' and i.token_hash in (v.v, split_part(v.v, '#', 2))), 0,
  'only the token''s hash is kept');
select is((select count(*)::integer from private.admin_audit_events
    where action = 'team.owner_invitation.issued' and actor_id is null and target_kind = 'team_invitation'), 2,
  'each link is recorded, without an actor');
select is(public.work_join_check(pg_temp.bucket(split_part(pg_temp.val('owner_link_1'), '#', 2)),
    pg_temp.any_origin(), 'open') ->> 'status', 'revoked', 'the earlier link no longer opens');
select is(public.work_join_check(pg_temp.val('owner_hash'), pg_temp.any_origin(), 'open') - 'expiresAt',
  jsonb_build_object('status', 'valid', 'email', 'owner@work.example', 'kind', 'bootstrap', 'userId', null),
  'the link opens for its email, with no account yet');

-- ---------------------------------------------------------------------------
-- Joining (the owner): the account made for the link, a confirmed email, two authenticators, then the membership.
-- ---------------------------------------------------------------------------
select pg_temp.work_user('11000000-0000-4000-8000-000000000001', 'owner@work.example',
  pg_temp.val('owner_invitation')::uuid);
select pg_temp.work_user('11000000-0000-4000-8000-000000000005', 'other@work.example',
  pg_temp.val('owner_invitation')::uuid);
select is(public.work_join_link_account(pg_temp.val('owner_hash'), '11000000-0000-4000-8000-000000000003') ->> 'status',
  'refused', 'a student account is never linked');
select is(public.work_join_link_account(pg_temp.val('owner_hash'), '11000000-0000-4000-8000-000000000005') ->> 'status',
  'refused', 'an account with another email is never linked');
update auth.users set raw_app_meta_data = raw_app_meta_data
    || '{"campusintell_invitation": "00000000-0000-4000-8000-000000000000"}'
  where id = '11000000-0000-4000-8000-000000000001';
select is(public.work_join_link_account(pg_temp.val('owner_hash'), '11000000-0000-4000-8000-000000000001') ->> 'status',
  'refused', 'an account made for another invitation is never linked');
update auth.users set raw_app_meta_data = (raw_app_meta_data - 'campusintell_account')
    || jsonb_build_object('campusintell_invitation', pg_temp.val('owner_invitation'))
  where id = '11000000-0000-4000-8000-000000000001';
select is(public.work_join_link_account(pg_temp.val('owner_hash'), '11000000-0000-4000-8000-000000000001') ->> 'status',
  'refused', 'an account without the server-only work mark is never linked');
update auth.users set raw_app_meta_data = raw_app_meta_data || '{"campusintell_account": "work"}'
  where id = '11000000-0000-4000-8000-000000000001';
select is(public.work_join_link_account(pg_temp.val('owner_hash'), '11000000-0000-4000-8000-000000000001') ->> 'status',
  'linked', 'the account made for the link becomes its work account');
select is(public.work_join_link_account(pg_temp.val('owner_hash'), '11000000-0000-4000-8000-000000000001') ->> 'status',
  'linked', 'linking it again changes nothing');
select is(public.work_join_link_account(pg_temp.val('owner_hash'), '11000000-0000-4000-8000-000000000005') ->> 'status',
  'refused', 'the link keeps its first account');
select is(public.work_join_check(pg_temp.val('owner_hash'), pg_temp.any_origin(), 'send_code') ->> 'userId',
  '11000000-0000-4000-8000-000000000001', 'the link now names its account');

select pg_temp.confirm('11000000-0000-4000-8000-000000000001');
select pg_temp.session('22000000-0000-4000-8000-000000000001', '11000000-0000-4000-8000-000000000001');
select pg_temp.enrol('33000000-0000-4000-8000-000000000001', '11000000-0000-4000-8000-000000000001', 'Phone');
select is(public.work_join_add_factor('22000000-0000-4000-8000-000000000001', pg_temp.val('owner_hash'),
    '33000000-0000-4000-8000-000000000001') ->> 'status', 'refused',
  'an authenticator counts only once Auth verified a code from it in the joining session');
select is(pg_temp.code('22000000-0000-4000-8000-000000000001', '33000000-0000-4000-8000-000000000001', '100001'), 'ok',
  'the joining account''s first code is claimed');
select is(public.work_join_add_factor('22000000-0000-4000-8000-000000000001', pg_temp.val('owner_hash'),
    '33000000-0000-4000-8000-000000000001'), '{"status": "added", "count": 1}'::jsonb, 'the first authenticator is added');
select is(public.work_join_add_factor('22000000-0000-4000-8000-000000000001', pg_temp.val('owner_hash'),
    '33000000-0000-4000-8000-000000000001'), '{"status": "added", "count": 1}'::jsonb, 'adding it again changes nothing');
select is(public.work_accept_invitation('22000000-0000-4000-8000-000000000001', pg_temp.val('owner_hash'),
    pg_temp.bucket('device:owner-laptop')) ->> 'status', 'refused', 'joining needs two authenticators');
select pg_temp.enrol('33000000-0000-4000-8000-000000000002', '11000000-0000-4000-8000-000000000001', 'Backup phone');
select pg_temp.verify('22000000-0000-4000-8000-000000000001', '33000000-0000-4000-8000-000000000002');
select throws_ok($$select public.work_join_add_factor('22000000-0000-4000-8000-000000000001',
    pg_temp.val('owner_hash'), '33000000-0000-4000-8000-000000000002')$$, 'CW428', null,
  'a code the server did not claim first adds nothing');
select is(pg_temp.code('22000000-0000-4000-8000-000000000001', '33000000-0000-4000-8000-000000000002', '100002'), 'ok',
  'the second authenticator''s code is claimed');
select is(public.work_join_add_factor('22000000-0000-4000-8000-000000000001', pg_temp.val('owner_hash'),
    '33000000-0000-4000-8000-000000000002'), '{"status": "added", "count": 2}'::jsonb, 'the second authenticator is added');
select pg_temp.enrol('33000000-0000-4000-8000-000000000003', '11000000-0000-4000-8000-000000000001', 'Third phone');
select pg_temp.verify('22000000-0000-4000-8000-000000000001', '33000000-0000-4000-8000-000000000003');
select is(public.work_join_add_factor('22000000-0000-4000-8000-000000000001', pg_temp.val('owner_hash'),
    '33000000-0000-4000-8000-000000000003') ->> 'status', 'refused', 'joining adds two authenticators, no more');
select pg_temp.verify('22000000-0000-4000-8000-000000000001', '33000000-0000-4000-8000-000000000002');
insert into public.profiles (id) values ('11000000-0000-4000-8000-000000000001');
select is(public.work_accept_invitation('22000000-0000-4000-8000-000000000001', pg_temp.val('owner_hash'),
    pg_temp.bucket('device:owner-laptop')) ->> 'status', 'refused', 'an account with a student profile never joins');
delete from public.profiles where id = '11000000-0000-4000-8000-000000000001';
select pg_temp.verify('22000000-0000-4000-8000-000000000001', '33000000-0000-4000-8000-000000000002',
  clock_timestamp() - interval '11 minutes');
select throws_ok($$select public.work_accept_invitation('22000000-0000-4000-8000-000000000001',
    pg_temp.val('owner_hash'), pg_temp.bucket('device:owner-laptop'))$$, 'CW428', null,
  'joining needs a code verified in the last 10 minutes');
select pg_temp.verify('22000000-0000-4000-8000-000000000001', '33000000-0000-4000-8000-000000000002');
select is(public.work_accept_invitation('22000000-0000-4000-8000-000000000001', pg_temp.val('owner_hash'),
    pg_temp.bucket('device:owner-laptop')) - 'endsAt', '{"status": "joined", "newDevice": false}'::jsonb,
  'the owner joins');
select ok((select bootstrap and not restore and invited_by is null and account_class = 'admin' and state = 'active'
    from private.team_memberships where principal_id = pg_temp.principal('11000000-0000-4000-8000-000000000001')),
  'as the bootstrap Admin');
select ok((select consumed_at is not null from private.team_invitations where token_hash = pg_temp.val('owner_hash')),
  'the link is used');
select ok((select ended_at is null and ends_at = started_at + interval '12 hours' from private.work_sessions
    where session_id = '22000000-0000-4000-8000-000000000001'), 'and the first work session is open for 12 hours');
select is(public.work_accept_invitation('22000000-0000-4000-8000-000000000001', pg_temp.val('owner_hash'),
    pg_temp.bucket('device:owner-laptop')), '{"status": "joined"}'::jsonb, 'accepting again changes nothing');
select is(public.work_join_check(pg_temp.val('owner_hash'), pg_temp.any_origin(), 'open') ->> 'status', 'used',
  'the link works once');
select is((select array_agg(action order by id) from private.admin_audit_events
    where actor_id = pg_temp.principal('11000000-0000-4000-8000-000000000001')),
  array['authenticator.added', 'authenticator.added', 'team.member.joined'],
  'joining records the two authenticators and the join, not a sign-in or a new device');
select throws_ok($$select private.work_issue_owner_invitation('another@work.example')$$, '55000', null,
  'once an Admin can sign in, the statement refuses: Admins invite from the Team page');

-- ---------------------------------------------------------------------------
-- The guard.
-- ---------------------------------------------------------------------------
select pg_temp.as_user('11000000-0000-4000-8000-000000000001', '22000000-0000-4000-8000-000000000001');
select is((public.work_home() - 'endsAt') - 'capabilities',
  '{"email": "owner@work.example", "accountClass": "admin", "mapVersion": 1}'::jsonb, 'the owner''s work home');
select is(public.work_home() -> 'capabilities',
  to_jsonb((select capabilities from capability_lists where account_class = 'admin' and roles = '{}')),
  'it lists every capability, from the map');
select set_config('request.jwt.claims', '', true);
select throws_ok($$select public.work_home()$$, 'CW401', null, 'without a session: sign in');
select pg_temp.as_user('11000000-0000-4000-8000-000000000003', '22000000-0000-4000-8000-000000000004');
select throws_ok($$select public.work_home()$$, 'CW401', null, 'a student is refused');

-- Sessions of the owner made directly: one that never passed the code step, one through an authenticator added outside
-- the work pages, an idle one, a quiet one and one over 12 hours old.
select pg_temp.session('22000000-0000-4000-8000-000000000008', '11000000-0000-4000-8000-000000000001');
select pg_temp.session('22000000-0000-4000-8000-000000000009', '11000000-0000-4000-8000-000000000001');
select pg_temp.verify('22000000-0000-4000-8000-000000000009', '33000000-0000-4000-8000-000000000003');
select pg_temp.session('22000000-0000-4000-8000-000000000006', '11000000-0000-4000-8000-000000000001');
select pg_temp.verify('22000000-0000-4000-8000-000000000006', '33000000-0000-4000-8000-000000000001',
  clock_timestamp() - interval '40 minutes');
select pg_temp.session('22000000-0000-4000-8000-00000000000b', '11000000-0000-4000-8000-000000000001');
select pg_temp.verify('22000000-0000-4000-8000-00000000000b', '33000000-0000-4000-8000-000000000001');
select pg_temp.session('22000000-0000-4000-8000-000000000007', '11000000-0000-4000-8000-000000000001');
select pg_temp.verify('22000000-0000-4000-8000-000000000007', '33000000-0000-4000-8000-000000000001');
insert into private.work_sessions (session_id, principal_id, started_at, last_activity_at, last_code_at, ends_at)
  select s, pg_temp.principal('11000000-0000-4000-8000-000000000001'), now() - started, now() - idle, now() - started,
      now() - started + interval '12 hours'
    from (values ('22000000-0000-4000-8000-000000000008'::uuid, interval '1 minute', interval '1 minute'),
      ('22000000-0000-4000-8000-000000000009', interval '1 minute', interval '1 minute'),
      ('22000000-0000-4000-8000-000000000006', interval '1 hour', interval '31 minutes'),
      ('22000000-0000-4000-8000-00000000000b', interval '10 minutes', interval '5 minutes'),
      ('22000000-0000-4000-8000-000000000007', interval '13 hours', interval '5 minutes')) v(s, started, idle);

select pg_temp.as_user('11000000-0000-4000-8000-000000000001', '22000000-0000-4000-8000-000000000008');
select throws_ok($$select public.work_home()$$, 'CW401', null, 'a session that has not passed the code step is refused');
select pg_temp.as_user('11000000-0000-4000-8000-000000000001', '22000000-0000-4000-8000-000000000009');
select throws_ok($$select public.work_home()$$, 'CW401', null,
  'an authenticator added outside the work pages opens nothing');
select throws_ok($$select private.work_check('11000000-0000-4000-8000-000000000001',
    '22000000-0000-4000-8000-000000000009', 'work.enter', 'human')$$, 'CW401', null,
  'including when no authenticator is being added');
select throws_ok($$select private.work_check('11000000-0000-4000-8000-000000000001',
    '22000000-0000-4000-8000-000000000009', 'work.enter', 'human', '33000000-0000-4000-8000-000000000002')$$, 'CW401',
  null, 'or when another one is');
select is(public.work_start_session('22000000-0000-4000-8000-000000000009', pg_temp.bucket('device:x')),
  '{"status": "refused"}'::jsonb, 'and it never starts a work session');

select pg_temp.as_user('11000000-0000-4000-8000-000000000001', '22000000-0000-4000-8000-000000000006');
select throws_ok($$select public.work_home()$$, 'CW440', null,
  'after 30 minutes without a page or an action, a code is needed');
select throws_ok($$select public.work_home(true)$$, 'CW440', null, 'background checks see the same');
select throws_ok($$select public.work_resume_session('22000000-0000-4000-8000-000000000006')$$, 'CW428', null,
  'continuing needs a new code');
select is(pg_temp.code('22000000-0000-4000-8000-000000000006', '33000000-0000-4000-8000-000000000001', '100003'), 'ok',
  'the code is claimed');
select is(public.work_resume_session('22000000-0000-4000-8000-000000000006') ->> 'status', 'resumed',
  'a new code continues the session');
select lives_ok($$select public.work_home()$$, 'and work continues');
select throws_ok($$select public.work_resume_session('22000000-0000-4000-8000-000000000006')$$, 'CW428', null,
  'one verification continues it once');
select is((select count(*)::integer from private.admin_audit_events where action = 'session.resumed'), 1,
  'continuing is recorded');

select pg_temp.as_user('11000000-0000-4000-8000-000000000001', '22000000-0000-4000-8000-00000000000b');
select lives_ok($$select public.work_home(true)$$, 'a background check passes');
select ok((select last_activity_at = now() - interval '5 minutes' from private.work_sessions
    where session_id = '22000000-0000-4000-8000-00000000000b'), 'but does not count as activity');
select lives_ok($$select public.work_home()$$, 'a page passes');
select ok((select last_activity_at > now() from private.work_sessions
    where session_id = '22000000-0000-4000-8000-00000000000b'), 'and counts as activity');

select pg_temp.as_user('11000000-0000-4000-8000-000000000001', '22000000-0000-4000-8000-000000000007');
select throws_ok($$select public.work_home()$$, 'CW401', null, 'after 12 hours: sign in again');
select is(pg_temp.code('22000000-0000-4000-8000-000000000007', '33000000-0000-4000-8000-000000000001', '100004'), 'ok',
  'a code is claimed');
select throws_ok($$select public.work_resume_session('22000000-0000-4000-8000-000000000007')$$, 'CW401', null,
  'a code never extends a session past 12 hours');

select pg_temp.as_user('11000000-0000-4000-8000-000000000001', '22000000-0000-4000-8000-000000000001');
update auth.users set banned_until = now() + interval '1 day' where id = '11000000-0000-4000-8000-000000000001';
select throws_ok($$select public.work_home()$$, 'CW401', null, 'a banned account is refused');
update auth.users set banned_until = null, raw_app_meta_data = raw_app_meta_data - 'campusintell_account'
  where id = '11000000-0000-4000-8000-000000000001';
select throws_ok($$select public.work_home()$$, 'CW401', null, 'an account without the work mark is refused');
update auth.users set raw_app_meta_data = raw_app_meta_data || '{"campusintell_account": "work"}'
  where id = '11000000-0000-4000-8000-000000000001';
select lives_ok($$select public.work_home()$$, 'with both restored, work continues');
select throws_ok($$select private.work_check('11000000-0000-4000-8000-000000000001',
    '22000000-0000-4000-8000-000000000001', 'unknown.capability', 'human')$$, '42501', null,
  'a capability outside the map is refused');
select throws_ok($$select private.work_check('11000000-0000-4000-8000-000000000001',
    '22000000-0000-4000-8000-000000000001', 'work.enter', 'idle')$$, '22023', null,
  'activity is human, passive or resume');

-- Staff exist in the map but wait for PR 24: a staff member with everything else in place is refused.
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data,
    raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', '11000000-0000-4000-8000-000000000004', 'authenticated',
    'authenticated', 'staff@work.example', 'x', now(),
    '{"provider": "email", "providers": ["email"], "campusintell_account": "work"}', '{}', now(), now());
delete from public.profiles where id = '11000000-0000-4000-8000-000000000004';
insert into private.admin_principals (user_id) values ('11000000-0000-4000-8000-000000000004');
insert into private.team_memberships (principal_id, account_class, invited_by)
  values (pg_temp.principal('11000000-0000-4000-8000-000000000004'), 'staff',
    pg_temp.principal('11000000-0000-4000-8000-000000000001'));
insert into private.team_role_assignments (membership_id, role)
  select id, 'content' from private.team_memberships
  where principal_id = pg_temp.principal('11000000-0000-4000-8000-000000000004');
select pg_temp.enrol('33000000-0000-4000-8000-000000000009', '11000000-0000-4000-8000-000000000004', 'Staff phone');
insert into private.work_factors (factor_id, principal_id)
  values ('33000000-0000-4000-8000-000000000009', pg_temp.principal('11000000-0000-4000-8000-000000000004'));
select pg_temp.session('22000000-0000-4000-8000-000000000005', '11000000-0000-4000-8000-000000000004');
select pg_temp.verify('22000000-0000-4000-8000-000000000005', '33000000-0000-4000-8000-000000000009');
insert into private.work_sessions (session_id, principal_id, started_at, last_code_at, ends_at)
  values ('22000000-0000-4000-8000-000000000005', pg_temp.principal('11000000-0000-4000-8000-000000000004'), now(),
    now(), now() + interval '12 hours');
select pg_temp.as_user('11000000-0000-4000-8000-000000000004', '22000000-0000-4000-8000-000000000005');
select throws_ok($$select public.work_home()$$, 'CW401', null, 'staff are refused until PR 24');
select is(public.work_sign_in_check('22000000-0000-4000-8000-000000000005'), '{"status": "refused"}'::jsonb,
  'and never reach the code step');
select is(public.work_start_session('22000000-0000-4000-8000-000000000005', pg_temp.bucket('device:staff')),
  '{"status": "refused"}'::jsonb, 'or start a work session');

-- ---------------------------------------------------------------------------
-- The action pipeline: inviting and revoking with a fresh code, a single-use proof bound to the request and payload,
-- request IDs that run once, and the daily limit.
-- ---------------------------------------------------------------------------
select pg_temp.as_user('11000000-0000-4000-8000-000000000001', '22000000-0000-4000-8000-000000000001');
select throws_ok($$select public.work_create_invitation('44000000-0000-4000-8000-000000000001', null,
    'second@work.example')$$, 'CW428', null, 'inviting needs a code entered for it');
select throws_ok($$select public.work_issue_proof('22000000-0000-4000-8000-000000000001',
    '44000000-0000-4000-8000-000000000001', 'team.invite_admin', null, null, '{"email": "Second@Work.Example"}')$$,
  'CW428', null, 'a proof needs a code verified after the last one the session used');
select pg_temp.verify('22000000-0000-4000-8000-000000000001', '33000000-0000-4000-8000-000000000001');
select throws_ok($$select public.work_issue_proof('22000000-0000-4000-8000-000000000001',
    '44000000-0000-4000-8000-000000000001', 'team.invite_admin', null, null, '{"email": "Second@Work.Example"}')$$,
  'CW428', null, 'and a code the server claimed first');
select is(pg_temp.code('22000000-0000-4000-8000-000000000001', '33000000-0000-4000-8000-000000000001', '100005'), 'ok',
  'a code is claimed for the invitation');
select throws_ok($$select public.work_issue_proof('22000000-0000-4000-8000-000000000001',
    '44000000-0000-4000-8000-000000000009', 'team.view', null, null, '{}')$$, '22023', null,
  'capabilities that take no code get no proof');
select throws_ok($$select public.work_issue_proof('22000000-0000-4000-8000-000000000001',
    '44000000-0000-4000-8000-000000000009', 'team.invite_admin', null, null, '{"email": "x@work.example", "role": "admin"}')$$,
  '22023', null, 'a proof binds a payload of the fixed shape only');
insert into vals select 'proof_1', public.work_issue_proof('22000000-0000-4000-8000-000000000001',
  '44000000-0000-4000-8000-000000000001', 'team.invite_admin', null, null, '{"email": "Second@Work.Example"}');
select ok(pg_temp.val('proof_1') ~ '^[A-Za-z0-9_-]{43}$', 'a proof is a 256-bit token');
select ok((select verified_at is not null and consumed_at is null and expires_at <= clock_timestamp() + interval '5 minutes'
    from private.step_up_proofs where proof_hash = pg_temp.bucket(pg_temp.val('proof_1'))),
  'it lasts at most 5 minutes, for one verification, and only its hash is kept');
select throws_ok($$select public.work_create_invitation('44000000-0000-4000-8000-000000000009',
    pg_temp.val('proof_1'), 'second@work.example')$$, 'CW428', null, 'a proof works only for its own request');
select throws_ok($$select public.work_create_invitation('44000000-0000-4000-8000-000000000001',
    pg_temp.val('proof_1'), 'other.person@work.example')$$, 'CW428', null, 'and only for its own payload');
select pg_temp.as_user('11000000-0000-4000-8000-000000000001', '22000000-0000-4000-8000-000000000006');
select throws_ok($$select public.work_create_invitation('44000000-0000-4000-8000-000000000001',
    pg_temp.val('proof_1'), 'second@work.example')$$, 'CW428', null, 'and only in its own session');
select pg_temp.as_user('11000000-0000-4000-8000-000000000001', '22000000-0000-4000-8000-000000000001');
insert into vals select 'invite_2', public.work_create_invitation('44000000-0000-4000-8000-000000000001',
  pg_temp.val('proof_1'), 'second@work.example')::text;
select is(pg_temp.val('invite_2')::jsonb ->> 'status', 'created', 'an Admin invites another Admin with a fresh code');
insert into vals select 'second_invitation', pg_temp.val('invite_2')::jsonb ->> 'invitationId';
insert into vals select 'second_hash', pg_temp.bucket(pg_temp.val('invite_2')::jsonb ->> 'token');
select ok((select kind = 'member' and account_class = 'admin' and roles = '{}' and email = 'second@work.example'
      and invited_by = pg_temp.principal('11000000-0000-4000-8000-000000000001')
    from private.team_invitations where id = pg_temp.val('second_invitation')::uuid and token_hash = pg_temp.val('second_hash')),
  'the invitation binds the email and the inviter, and keeps only the token''s hash');
select is(public.work_create_invitation('44000000-0000-4000-8000-000000000001', null, 'Second@work.example'),
  jsonb_build_object('status', 'already_done', 'invitationId', pg_temp.val('second_invitation')),
  'repeating the request reports it done, without a new token or proof');
select throws_ok($$select public.work_create_invitation('44000000-0000-4000-8000-000000000001', null,
    'third@work.example')$$, 'CW409', null, 'the same request ID with another payload conflicts');
select ok((select consumed_at is not null from private.step_up_proofs
    where proof_hash = pg_temp.bucket(pg_temp.val('proof_1'))), 'the proof is used');
select throws_ok($$select private.work_use_proof(pg_temp.principal('11000000-0000-4000-8000-000000000001'),
    '22000000-0000-4000-8000-000000000001', '44000000-0000-4000-8000-000000000001', 'team.invite_admin', null, null,
    private.work_payload_hash('team.invite_admin', null, null, '{"email": "second@work.example"}'),
    pg_temp.val('proof_1'))$$, 'CW428', null, 'a proof is used once');
select ok((select status = 'completed' and finished_at is not null and target_kind is null
      and session_id = '22000000-0000-4000-8000-000000000001'
    from private.action_requests where actor_id = pg_temp.principal('11000000-0000-4000-8000-000000000001')
      and request_id = '44000000-0000-4000-8000-000000000001'), 'the request is recorded as done, in its session');
select is((select count(*)::integer from private.admin_audit_events e join private.action_requests r
      on r.id = e.action_request_id
    where r.request_id = '44000000-0000-4000-8000-000000000001' and e.action = 'team.invitation.created'
      and e.target_id = pg_temp.val('second_invitation')::uuid), 1, 'and audited once, with the invitation');

insert into private.step_up_proofs (proof_hash, actor_id, session_id, request_id, capability, payload_hash, created_at,
    expires_at)
  values (pg_temp.bucket(repeat('A', 43)), pg_temp.principal('11000000-0000-4000-8000-000000000001'),
    '22000000-0000-4000-8000-000000000001', '44000000-0000-4000-8000-000000000002', 'team.invite_admin',
    private.work_payload_hash('team.invite_admin', null, null, '{"email": "late@work.example"}'),
    now() - interval '10 minutes', now() - interval '5 minutes');
select throws_ok(format($$select public.work_create_invitation('44000000-0000-4000-8000-000000000002', %L,
    'late@work.example')$$, repeat('A', 43)), 'CW428', null, 'an expired proof is refused');
select is(public.work_create_invitation('44000000-0000-4000-8000-000000000003', null, 'student@example.com'),
  '{"status": "email_in_use"}'::jsonb, 'an email with a CampusIntell account is never invited');
select is(public.work_create_invitation('44000000-0000-4000-8000-000000000004', null, 'second@work.example'),
  '{"status": "already_invited"}'::jsonb, 'an email with a pending invitation is not invited twice');
select throws_ok($$select public.work_create_invitation('44000000-0000-4000-8000-000000000005', null, 'nobody')$$,
  '22023', null, 'an invitation needs an email');

select is(pg_temp.code('22000000-0000-4000-8000-000000000001', '33000000-0000-4000-8000-000000000002', '100006'), 'ok',
  'a code for a second invitation');
insert into vals select 'invite_3', public.work_create_invitation('44000000-0000-4000-8000-000000000006',
  public.work_issue_proof('22000000-0000-4000-8000-000000000001', '44000000-0000-4000-8000-000000000006',
    'team.invite_admin', null, null, '{"email": "third@work.example"}'), 'third@work.example')::text;
insert into vals select 'third_invitation', pg_temp.val('invite_3')::jsonb ->> 'invitationId';
select is(pg_temp.code('22000000-0000-4000-8000-000000000001', '33000000-0000-4000-8000-000000000001', '100007'), 'ok',
  'a code for a third invitation');
insert into vals select 'invite_4', public.work_create_invitation('44000000-0000-4000-8000-000000000007',
  public.work_issue_proof('22000000-0000-4000-8000-000000000001', '44000000-0000-4000-8000-000000000007',
    'team.invite_admin', null, null, '{"email": "fourth@work.example"}'), 'fourth@work.example')::text;
insert into vals select 'fourth_hash', pg_temp.bucket(pg_temp.val('invite_4')::jsonb ->> 'token');
select ok(pg_temp.val('invite_3')::jsonb ->> 'status' = 'created' and pg_temp.val('invite_4')::jsonb ->> 'status' = 'created',
  'each further invitation takes its own code');
select is(pg_temp.code('22000000-0000-4000-8000-000000000001', '33000000-0000-4000-8000-000000000002', '100008'), 'ok',
  'a code for revoking');
insert into vals select 'proof_revoke', public.work_issue_proof('22000000-0000-4000-8000-000000000001',
  '44000000-0000-4000-8000-000000000008', 'team.revoke_invitation', 'team_invitation',
  pg_temp.val('third_invitation')::uuid, '{}');
select is(public.work_revoke_invitation('44000000-0000-4000-8000-000000000008', pg_temp.val('proof_revoke'),
    pg_temp.val('third_invitation')::uuid), '{"status": "revoked"}'::jsonb, 'an Admin revokes a pending invitation');
select ok((select revoked_at is not null and revoked_by = pg_temp.principal('11000000-0000-4000-8000-000000000001')
    from private.team_invitations where id = pg_temp.val('third_invitation')::uuid), 'recording who revoked it');
select is(public.work_join_check(pg_temp.bucket(pg_temp.val('invite_3')::jsonb ->> 'token'), pg_temp.any_origin(),
    'open') ->> 'status', 'revoked', 'its link stops working');
select is(public.work_revoke_invitation('44000000-0000-4000-8000-000000000009', null,
    pg_temp.val('third_invitation')::uuid), '{"status": "revoked"}'::jsonb, 'revoking it again changes nothing');
select is(public.work_revoke_invitation('44000000-0000-4000-8000-00000000000a', null,
    pg_temp.val('owner_invitation')::uuid), '{"status": "not_found"}'::jsonb,
  'the owner''s links are not an Admin''s to revoke');

insert into private.work_rate_events (action, bucket)
  select 'invite.admin', pg_temp.bucket('principal:' || pg_temp.principal('11000000-0000-4000-8000-000000000001'))
  from generate_series(1, 7);
select is(public.work_create_invitation('44000000-0000-4000-8000-00000000000b', null, 'fifth@work.example'),
  '{"status": "limited"}'::jsonb, 'an Admin creates at most 10 invitations a day');
select is(public.work_create_invitation('44000000-0000-4000-8000-00000000000c', null, 'sixth@work.example'),
  '{"status": "limited"}'::jsonb, 'and stays limited');
select is((select count(*)::integer from private.admin_audit_events where action = 'team.invitation.rate_limited'), 1,
  'the limit is recorded once');

-- ---------------------------------------------------------------------------
-- An invited Admin joins.
-- ---------------------------------------------------------------------------
select is(public.work_join_check(pg_temp.val('second_hash'), pg_temp.any_origin(), 'open') - 'expiresAt',
  jsonb_build_object('status', 'valid', 'email', 'second@work.example', 'kind', 'member', 'userId', null),
  'the invited Admin opens the link');
select pg_temp.work_user('11000000-0000-4000-8000-000000000002', 'second@work.example',
  pg_temp.val('second_invitation')::uuid);
select is(public.work_join_link_account(pg_temp.val('second_hash'), '11000000-0000-4000-8000-000000000002') ->> 'status',
  'linked', 'their account is linked');
select pg_temp.confirm('11000000-0000-4000-8000-000000000002');
select pg_temp.session('22000000-0000-4000-8000-000000000002', '11000000-0000-4000-8000-000000000002');
select pg_temp.enrol('33000000-0000-4000-8000-000000000004', '11000000-0000-4000-8000-000000000002', 'Phone');
select pg_temp.enrol('33000000-0000-4000-8000-000000000005', '11000000-0000-4000-8000-000000000002', 'Tablet');
select is(pg_temp.code('22000000-0000-4000-8000-000000000002', '33000000-0000-4000-8000-000000000004', '200001'), 'ok',
  'first code');
select is(public.work_join_add_factor('22000000-0000-4000-8000-000000000002', pg_temp.val('second_hash'),
    '33000000-0000-4000-8000-000000000004') ->> 'count', '1', 'first authenticator');
select is(pg_temp.code('22000000-0000-4000-8000-000000000002', '33000000-0000-4000-8000-000000000005', '200002'), 'ok',
  'second code');
select is(public.work_join_add_factor('22000000-0000-4000-8000-000000000002', pg_temp.val('second_hash'),
    '33000000-0000-4000-8000-000000000005') ->> 'count', '2', 'second authenticator');
select is(public.work_accept_invitation('22000000-0000-4000-8000-000000000002', pg_temp.val('second_hash'),
    pg_temp.bucket('device:second-phone')) ->> 'status', 'joined', 'the invited Admin joins');
select ok((select not bootstrap and not restore and account_class = 'admin'
      and invited_by = pg_temp.principal('11000000-0000-4000-8000-000000000001')
    from private.team_memberships where principal_id = pg_temp.principal('11000000-0000-4000-8000-000000000002')),
  'as an Admin invited by the owner');
select is(public.work_revoke_invitation('44000000-0000-4000-8000-00000000000d', null,
    pg_temp.val('second_invitation')::uuid), '{"status": "used"}'::jsonb, 'a used invitation cannot be revoked');

-- ---------------------------------------------------------------------------
-- Signing in (D6, D7, D9, condition 4).
-- ---------------------------------------------------------------------------
select is(public.work_sign_in_gate('second@work.example', pg_temp.bucket('email:second'),
    pg_temp.bucket('origin:office')), 'allowed', 'a sign-in within the limits goes to Auth');
select pg_temp.session('22000000-0000-4000-8000-000000000003', '11000000-0000-4000-8000-000000000002');
select is(public.work_sign_in_check('22000000-0000-4000-8000-000000000003'),
  '{"status": "code_required", "factors": ["33000000-0000-4000-8000-000000000004", "33000000-0000-4000-8000-000000000005"]}'::jsonb,
  'after the password, the code step offers the work authenticators');
select is(public.work_sign_in_check('22000000-0000-4000-8000-000000000004'), '{"status": "refused"}'::jsonb,
  'a student account never reaches the work code step');
select is(public.work_start_session('22000000-0000-4000-8000-000000000003', pg_temp.bucket('device:second-laptop')),
  '{"status": "refused"}'::jsonb, 'no work session before the code');
select is(pg_temp.code('22000000-0000-4000-8000-000000000003', '33000000-0000-4000-8000-000000000004', '200003'), 'ok',
  'the code is claimed before Auth checks it');
select is(public.work_start_session('22000000-0000-4000-8000-000000000003', pg_temp.bucket('device:second-laptop'))
    - 'endsAt', '{"status": "started", "newDevice": true}'::jsonb, 'the code opens a work session, from a new device');
select is(public.work_start_session('22000000-0000-4000-8000-000000000003', pg_temp.bucket('device:second-laptop'))
    - 'endsAt', '{"status": "started", "newDevice": false}'::jsonb, 'repeating it changes nothing');
select ok((select ended_at is not null and end_reason = 'replaced' from private.work_sessions
    where session_id = '22000000-0000-4000-8000-000000000002'), 'the account''s other work session ends');
select pg_temp.as_user('11000000-0000-4000-8000-000000000002', '22000000-0000-4000-8000-000000000002');
select throws_ok($$select public.work_home()$$, 'CW401', null, 'and is refused from then on');
select is((select array_agg(action order by id) from private.admin_audit_events
    where actor_id = pg_temp.principal('11000000-0000-4000-8000-000000000002') and action like 'sign_in.%'),
  array['sign_in.succeeded', 'sign_in.new_device'], 'the sign-in and the new device are recorded');
select is(public.work_claim_code('22000000-0000-4000-8000-000000000003', pg_temp.bucket('code:200003')), 'reused',
  'a code entered once is refused when entered again');
select is(public.work_claim_code('22000000-0000-4000-8000-000000000003', pg_temp.bucket('code:200001')), 'reused',
  'in any session of the account');
select is(public.work_claim_code('22000000-0000-4000-8000-000000000004', pg_temp.bucket('code:200009')), 'refused',
  'a student session claims nothing');

-- ---------------------------------------------------------------------------
-- Authenticators (D8): add with a code from one already added, never remove the current one or go below two.
-- ---------------------------------------------------------------------------
select pg_temp.as_user('11000000-0000-4000-8000-000000000002', '22000000-0000-4000-8000-000000000003');
select is((select string_agg((e ->> 'id') || ' ' || (e ->> 'current'), ', ' order by n)
    from jsonb_array_elements(public.work_my_authenticators()) with ordinality a(e, n)),
  '33000000-0000-4000-8000-000000000004 true, 33000000-0000-4000-8000-000000000005 false',
  'the person sees their two authenticators and which one this session used');
select is(pg_temp.code('22000000-0000-4000-8000-000000000003', '33000000-0000-4000-8000-000000000005', '200010'), 'ok',
  'a code from an authenticator already added');
insert into vals select 'proof_add', public.work_issue_proof('22000000-0000-4000-8000-000000000003',
  '44000000-0000-4000-8000-000000000011', 'self.authenticators.change', null, null, '{"change": "add"}');
select pg_temp.enrol('33000000-0000-4000-8000-000000000006', '11000000-0000-4000-8000-000000000002', 'Laptop app');
select is(pg_temp.code('22000000-0000-4000-8000-000000000003', '33000000-0000-4000-8000-000000000006', '200011'), 'ok',
  'then the new authenticator''s first code');
select throws_ok($$select public.work_home()$$, 'CW401', null, 'until it is added, the new authenticator opens nothing');
select is(public.work_add_authenticator('44000000-0000-4000-8000-000000000011', pg_temp.val('proof_add'),
    '33000000-0000-4000-8000-000000000006'), '{"status": "added"}'::jsonb, 'it is added');
select lives_ok($$select public.work_home()$$, 'and work continues with it');
select is(public.work_add_authenticator('44000000-0000-4000-8000-000000000011', pg_temp.val('proof_add'),
    '33000000-0000-4000-8000-000000000006'), '{"status": "already_done"}'::jsonb, 'repeating the request changes nothing');
select throws_ok($$select public.work_add_authenticator('44000000-0000-4000-8000-000000000012', null,
    '33000000-0000-4000-8000-000000000006')$$, '42501', null, 'an authenticator is added once');
select is(public.work_remove_authenticator('44000000-0000-4000-8000-000000000013', null,
    '33000000-0000-4000-8000-000000000006'), '{"status": "current"}'::jsonb,
  'the authenticator this session used cannot be removed');
select is(pg_temp.code('22000000-0000-4000-8000-000000000003', '33000000-0000-4000-8000-000000000006', '200012'), 'ok',
  'a code for removing one');
insert into vals select 'proof_remove', public.work_issue_proof('22000000-0000-4000-8000-000000000003',
  '44000000-0000-4000-8000-000000000014', 'self.authenticators.change', 'authenticator',
  '33000000-0000-4000-8000-000000000004', '{"change": "remove"}');
select is(public.work_remove_authenticator('44000000-0000-4000-8000-000000000014', pg_temp.val('proof_remove'),
    '33000000-0000-4000-8000-000000000004'), '{"status": "removed"}'::jsonb, 'another authenticator is removed');
select is(public.work_remove_authenticator('44000000-0000-4000-8000-000000000015', null,
    '33000000-0000-4000-8000-000000000005'), '{"status": "too_few"}'::jsonb, 'never below two');
select is(public.work_remove_authenticator('44000000-0000-4000-8000-000000000016', null,
    '33000000-0000-4000-8000-0000000000ff'), '{"status": "not_found"}'::jsonb, 'only the person''s own');
select is((select string_agg(e ->> 'id', ', ' order by n)
    from jsonb_array_elements(public.work_my_authenticators()) with ordinality a(e, n)),
  '33000000-0000-4000-8000-000000000005, 33000000-0000-4000-8000-000000000006', 'two remain');
select is((select array_agg(action || ' ' || target_id order by id) from private.admin_audit_events
    where actor_id = pg_temp.principal('11000000-0000-4000-8000-000000000002') and action like 'authenticator.%'
      and action_request_id is not null),
  array['authenticator.added 33000000-0000-4000-8000-000000000006',
    'authenticator.removed 33000000-0000-4000-8000-000000000004'], 'both changes are recorded with their requests');
select pg_temp.session('22000000-0000-4000-8000-00000000000c', '11000000-0000-4000-8000-000000000002');
select pg_temp.verify('22000000-0000-4000-8000-00000000000c', '33000000-0000-4000-8000-000000000004');
insert into private.work_sessions (session_id, principal_id, started_at, last_code_at, ends_at)
  values ('22000000-0000-4000-8000-00000000000c', pg_temp.principal('11000000-0000-4000-8000-000000000002'), now(),
    now(), now() + interval '12 hours');
select pg_temp.as_user('11000000-0000-4000-8000-000000000002', '22000000-0000-4000-8000-00000000000c');
select throws_ok($$select public.work_home()$$, 'CW401', null, 'a removed authenticator opens nothing');
select is(public.work_sign_in_check('22000000-0000-4000-8000-00000000000c') -> 'factors',
  '["33000000-0000-4000-8000-000000000005", "33000000-0000-4000-8000-000000000006"]'::jsonb,
  'and is no longer offered at sign-in');

-- ---------------------------------------------------------------------------
-- Wrong codes (D12): 5 in 15 minutes, then a 15-minute pause. The two repeated codes above already count.
-- ---------------------------------------------------------------------------
select public.work_code_failed('22000000-0000-4000-8000-000000000003') from generate_series(1, 2);
select is(public.work_claim_code('22000000-0000-4000-8000-000000000003', pg_temp.bucket('code:200020')), 'ok',
  'codes are still taken after four wrong ones');
select public.work_code_failed('22000000-0000-4000-8000-000000000003');
select is(public.work_claim_code('22000000-0000-4000-8000-000000000003', pg_temp.bucket('code:200021')), 'limited',
  'the fifth starts the pause');
select public.work_code_failed('22000000-0000-4000-8000-000000000003');
select is(public.work_claim_code('22000000-0000-4000-8000-000000000003', pg_temp.bucket('code:200022')), 'limited',
  'which holds');
select is((select count(*)::integer from private.admin_audit_events where action = 'code.rate_limited'
    and target_id = pg_temp.principal('11000000-0000-4000-8000-000000000002')), 1, 'the pause is recorded once');
select is((select count(*)::integer from private.admin_audit_events where action in ('code.failed', 'code.reused')
    and target_id = pg_temp.principal('11000000-0000-4000-8000-000000000002')), 5,
  'each counted wrong or repeated code is recorded; nothing during the pause');

-- ---------------------------------------------------------------------------
-- The team and the security events (D9), each view audited with its row count.
-- ---------------------------------------------------------------------------
select pg_temp.as_user('11000000-0000-4000-8000-000000000001', '22000000-0000-4000-8000-000000000001');
insert into vals select 'team', public.work_team()::text;
select is((select string_agg((e ->> 'email') || ' ' || (e ->> 'you'), ', ' order by e ->> 'email' collate "C")
    from jsonb_array_elements(pg_temp.val('team')::jsonb -> 'members') e),
  'owner@work.example true, second@work.example false', 'the team lists the active Admins, marking the viewer');
select is((select string_agg(e ->> 'email', ', ' order by n)
    from jsonb_array_elements(pg_temp.val('team')::jsonb -> 'invitations') with ordinality a(e, n)),
  'fourth@work.example', 'and the pending Admin invitations');
select ok((select metadata = '{"row_count": 3, "outcome": "succeeded"}'::jsonb and capability = 'team.view'
    from private.admin_audit_events where action = 'team.viewed'), 'viewing the team is recorded with its row count');
insert into vals select 'events', public.work_security_events()::text;
select is((select array_agg(distinct (e ->> 'action') collate "C" order by (e ->> 'action') collate "C")
    from jsonb_array_elements(pg_temp.val('events')::jsonb) e),
  array['authenticator.added', 'authenticator.removed', 'code.failed', 'code.rate_limited', 'code.reused',
    'sign_in.new_device', 'sign_in.refused', 'team.invitation.created', 'team.invitation.rate_limited',
    'team.invitation.revoked', 'team.member.joined', 'team.owner_invitation.issued']::text[],
  'security events cover members, devices, wrong codes, authenticators and invitations, and nothing routine');
select ok((select count(*) = 1 from private.admin_audit_events where action = 'security.events_viewed'
    and metadata ->> 'row_count' = jsonb_array_length(pg_temp.val('events')::jsonb)::text),
  'viewing them is recorded with the row count');

-- ---------------------------------------------------------------------------
-- Sign-in limits (D12, condition 6): refusals recorded only for work accounts, once per window.
-- ---------------------------------------------------------------------------
select is(public.work_sign_in_gate('second@work.example', pg_temp.bucket('email:second'), pg_temp.any_origin()),
  'allowed', 'sign-in attempt ' || n || ' for one email') from generate_series(2, 5) n;
select is(public.work_sign_in_gate('second@work.example', pg_temp.bucket('email:second'), pg_temp.any_origin()),
  'limited', 'the sixth in 15 minutes is refused');
select is(public.work_sign_in_gate('second@work.example', pg_temp.bucket('email:second'), pg_temp.any_origin()),
  'limited', 'and the seventh');
select is((select count(*)::integer from private.admin_audit_events where action = 'sign_in.rate_limited'
    and target_id = pg_temp.principal('11000000-0000-4000-8000-000000000002')), 1,
  'the limit on a work email is recorded once');
select is(public.work_sign_in_gate('student@example.com', pg_temp.bucket('email:student'), pg_temp.any_origin()),
  'allowed', 'student attempt ' || n) from generate_series(1, 5) n;
select is(public.work_sign_in_gate('student@example.com', pg_temp.bucket('email:student'), pg_temp.any_origin()),
  'limited', 'any email is limited the same way');
select is((select count(*)::integer from private.admin_audit_events where action = 'sign_in.rate_limited'), 1,
  'but nothing is recorded for an email that is not a work account');
insert into private.work_rate_events (action, bucket)
  select 'sign_in.origin', pg_temp.bucket('origin:busy') from generate_series(1, 20);
select is(public.work_sign_in_gate('owner@work.example', pg_temp.bucket('email:owner'), pg_temp.bucket('origin:busy')),
  'limited', 'a network address is limited to 20 attempts in 15 minutes');
select is(public.work_sign_in_gate('owner@work.example', pg_temp.bucket('email:owner'), pg_temp.bucket('origin:busy')),
  'limited', 'and stays limited');
select is((select count(*)::integer from private.admin_audit_events where action = 'sign_in.rate_limited'
    and target_id = pg_temp.principal('11000000-0000-4000-8000-000000000001')), 1, 'recorded once, for the work email');
select is((select count(*)::integer from private.work_rate_events where action = 'sign_in.email'
    and bucket = pg_temp.bucket('email:owner')), 0, 'a refused network address spends nothing of the email''s limit');
select public.work_sign_in_failed(e) from unnest(array['second@work.example', 'student@example.com',
  'nobody@example.com', 'not an email']) e;
select is((select count(*)::integer from private.admin_audit_events where action = 'sign_in.failed'), 1,
  'a wrong password is recorded only for a work account');
insert into private.admin_principals (user_id) values ('11000000-0000-4000-8000-000000000005');
select pg_temp.confirm('11000000-0000-4000-8000-000000000005');
select pg_temp.session('22000000-0000-4000-8000-00000000000d', '11000000-0000-4000-8000-000000000005');
select is(public.work_sign_in_check('22000000-0000-4000-8000-00000000000d'), '{"status": "refused"}'::jsonb,
  'a work account without a membership is refused after the password');
select is((select count(*)::integer from private.admin_audit_events where action = 'sign_in.refused'
    and target_id = pg_temp.principal('11000000-0000-4000-8000-000000000005')), 1, 'and that is recorded');

-- ---------------------------------------------------------------------------
-- Joining limits (condition 6): per network address, and per invitation for every step and for code emails.
-- ---------------------------------------------------------------------------
select is(public.work_join_check(pg_temp.val('fourth_hash'), pg_temp.any_origin(), 'send_code') ->> 'status', 'valid',
  'code email ' || n) from generate_series(1, 3) n;
select is(public.work_join_check(pg_temp.val('fourth_hash'), pg_temp.any_origin(), 'send_code') ->> 'status',
  'limited', 'an invitation sends at most 3 code emails an hour');
select is(public.work_join_check(pg_temp.val('fourth_hash'), pg_temp.any_origin(), 'send_code') ->> 'status',
  'limited', 'and stays limited');
select is((select count(*)::integer from private.admin_audit_events where action = 'join.rate_limited'
    and target_id = (pg_temp.val('invite_4')::jsonb ->> 'invitationId')::uuid), 1, 'recorded once');
select is(public.work_join_check(pg_temp.val('fourth_hash'), pg_temp.any_origin(), 'open') ->> 'status', 'valid',
  'its other steps go on');
insert into private.work_rate_events (action, bucket)
  select 'join.origin', pg_temp.bucket('origin:join-busy') from generate_series(1, 20);
select is(public.work_join_check(pg_temp.val('fourth_hash'), pg_temp.bucket('origin:join-busy'), 'open') ->> 'status',
  'limited', 'a network address takes 20 join steps in 15 minutes');
select is(public.work_join_check(pg_temp.bucket('no such token'), pg_temp.any_origin(), 'open') ->> 'status',
  'invalid', 'an unknown link is invalid');
select throws_ok($$select public.work_join_check('not-a-hash', pg_temp.any_origin(), 'open')$$, '22023', null,
  'the server sends only a token hash');
select throws_ok($$select public.work_join_check(pg_temp.val('fourth_hash'), pg_temp.any_origin(), 'delete')$$,
  '22023', null, 'and only known steps');
insert into private.team_invitations (token_hash, email, account_class, invited_by, created_at, expires_at)
  values (pg_temp.bucket('expired'), 'expired@work.example', 'admin',
    pg_temp.principal('11000000-0000-4000-8000-000000000001'), now() - interval '49 hours', now() - interval '1 hour');
select is(public.work_join_check(pg_temp.bucket('expired'), pg_temp.any_origin(), 'open') ->> 'status', 'expired',
  'a link works for 48 hours');
insert into private.team_invitations (token_hash, email, account_class, roles, invited_by)
  values (pg_temp.bucket('staff'), 'staff2@work.example', 'staff', '{content}',
    pg_temp.principal('11000000-0000-4000-8000-000000000001'));
select is(public.work_join_check(pg_temp.bucket('staff'), pg_temp.any_origin(), 'open') ->> 'status', 'revoked',
  'staff invitations wait for PR 24');

-- ---------------------------------------------------------------------------
-- Signing out ends this work session only.
-- ---------------------------------------------------------------------------
select public.work_end_session('22000000-0000-4000-8000-000000000003');
select ok((select ended_at is not null and end_reason = 'signed_out' from private.work_sessions
    where session_id = '22000000-0000-4000-8000-000000000003'), 'signing out ends the work session');
select pg_temp.as_user('11000000-0000-4000-8000-000000000002', '22000000-0000-4000-8000-000000000003');
select throws_ok($$select public.work_home()$$, 'CW401', null, 'which is refused from then on');
select public.work_end_session('22000000-0000-4000-8000-000000000003');
select is((select count(*)::integer from private.admin_audit_events where action = 'session.ended'), 1,
  'signing out is recorded once');
select ok((select ended_at is null from private.work_sessions where session_id = '22000000-0000-4000-8000-000000000001'),
  'another account''s work session is untouched');

-- ---------------------------------------------------------------------------
-- The guards hold for the table owner.
-- ---------------------------------------------------------------------------
select throws_ok(format($$delete from private.team_invitations where id = %L$$, pg_temp.val('third_invitation')),
  '42501', null, 'an invitation is never deleted');
select throws_ok(format($$update private.team_invitations set email = 'x@work.example' where id = %L$$,
  pg_temp.val('invite_4')::jsonb ->> 'invitationId'), '42501', null, 'an invitation keeps its email');
select throws_ok($$insert into private.team_invitations (token_hash, email, account_class, invited_by, consumed_at)
    values (pg_temp.bucket('pre-used'), 'pre@work.example', 'admin',
      pg_temp.principal('11000000-0000-4000-8000-000000000001'), now())$$, '42501', null, 'an invitation starts unused');
select throws_ok(format($$update private.team_invitations set consumed_at = consumed_at + interval '1 second'
    where id = %L$$, pg_temp.val('second_invitation')), '42501', null, 'an invitation is used once');
select throws_ok(format($$update private.team_invitations set revoked_at = clock_timestamp() where id = %L$$,
  pg_temp.val('second_invitation')), '23514', null, 'a used invitation is never revoked');
select throws_ok(format($$update private.team_invitations set revoked_at = null, revoked_by = null where id = %L$$,
  pg_temp.val('third_invitation')), '42501', null, 'a revocation stands');
select throws_ok(format($$update private.team_invitations set principal_id = %L where id = %L$$,
  pg_temp.principal('11000000-0000-4000-8000-000000000005'), pg_temp.val('second_invitation')), '42501', null,
  'an invitation keeps its account');
select throws_ok($$insert into private.team_invitations (token_hash, email, account_class, kind)
    values (pg_temp.bucket('no-inviter'), 'x@work.example', 'admin', 'member')$$, '23514', null,
  'an Admin''s invitation names its inviter');
select throws_ok($$insert into private.team_invitations (token_hash, email, account_class, kind, invited_by)
    values (pg_temp.bucket('owner-with-inviter'), 'x@work.example', 'admin', 'restore',
      pg_temp.principal('11000000-0000-4000-8000-000000000001'))$$, '23514', null,
  'an owner''s link names none');
select throws_ok($$truncate private.team_invitations$$, '42501', null, 'invitations cannot be truncated');
select throws_ok(format($$update private.team_memberships set restore = true where principal_id = %L$$,
  pg_temp.principal('11000000-0000-4000-8000-000000000002')), '42501', null, 'a membership keeps its restore mark');
select throws_ok(format($$insert into private.team_memberships (principal_id, account_class, restore, invited_by)
    values (%L, 'admin', true, %L)$$, pg_temp.principal('11000000-0000-4000-8000-000000000005'),
  pg_temp.principal('11000000-0000-4000-8000-000000000001')), '23514', null, 'a restored Admin has no inviter');

select throws_ok(format($$delete from private.action_requests where actor_id = %L$$,
  pg_temp.principal('11000000-0000-4000-8000-000000000001')), '42501', null, 'a request is never deleted');
select throws_ok(format($$update private.action_requests set payload_hash = repeat('0', 64) where actor_id = %L
    and request_id = '44000000-0000-4000-8000-000000000001'$$, pg_temp.principal('11000000-0000-4000-8000-000000000001')),
  '42501', null, 'a request keeps what it binds');
select throws_ok(format($$update private.action_requests set status = 'pending', finished_at = null
    where actor_id = %L and request_id = '44000000-0000-4000-8000-000000000001'$$,
  pg_temp.principal('11000000-0000-4000-8000-000000000001')), '42501', null, 'a finished request stays finished');
insert into private.action_requests (actor_id, request_id, session_id, capability, payload_hash, expires_at)
  values (pg_temp.principal('11000000-0000-4000-8000-000000000001'), '44000000-0000-4000-8000-000000000021',
    '22000000-0000-4000-8000-000000000001', 'team.invite_admin', repeat('1', 64), now() + interval '5 minutes');
select lives_ok($$update private.action_requests set status = 'cancelled', finished_at = now()
    where request_id = '44000000-0000-4000-8000-000000000021'$$, 'a pending request finishes');
select throws_ok($$update private.action_requests set status = 'completed'
    where request_id = '44000000-0000-4000-8000-000000000021'$$, '42501', null, 'once');
set local client_min_messages = warning;
select throws_ok($$truncate private.action_requests cascade$$, '42501', null, 'requests cannot be truncated');
reset client_min_messages;

select throws_ok(format($$delete from private.step_up_proofs where proof_hash = %L$$,
  pg_temp.bucket(pg_temp.val('proof_1'))), '42501', null, 'a proof is never deleted');
select throws_ok(format($$update private.step_up_proofs set consumed_at = null where proof_hash = %L$$,
  pg_temp.bucket(pg_temp.val('proof_1'))), '42501', null, 'a used proof stays used');
select throws_ok(format($$update private.step_up_proofs set payload_hash = repeat('0', 64) where proof_hash = %L$$,
  pg_temp.bucket(repeat('A', 43))), '42501', null, 'a proof keeps what it binds');
select throws_ok(format($$insert into private.step_up_proofs (proof_hash, actor_id, session_id, request_id, capability,
      payload_hash, expires_at, verified_at)
    select %L, actor_id, session_id, gen_random_uuid(), capability, payload_hash, now() + interval '5 minutes',
      verified_at from private.step_up_proofs where proof_hash = %L$$, pg_temp.bucket('another proof'),
  pg_temp.bucket(pg_temp.val('proof_1'))), '23505', null, 'one verification gives one proof');
select throws_ok($$truncate private.step_up_proofs$$, '42501', null, 'proofs cannot be truncated');

select throws_ok($$delete from private.work_factors where factor_id = '33000000-0000-4000-8000-000000000004'$$,
  '42501', null, 'a work authenticator is never deleted');
select throws_ok($$update private.work_factors set removed_at = null
    where factor_id = '33000000-0000-4000-8000-000000000004'$$, '42501', null, 'a removed one stays removed');
select throws_ok(format($$update private.work_factors set principal_id = %L
    where factor_id = '33000000-0000-4000-8000-000000000005'$$,
  pg_temp.principal('11000000-0000-4000-8000-000000000001')), '42501', null, 'and keeps its account');
select throws_ok($$truncate private.work_factors$$, '42501', null, 'work authenticators cannot be truncated');

select throws_ok($$delete from private.work_sessions where session_id = '22000000-0000-4000-8000-000000000003'$$,
  '42501', null, 'a work session is never deleted');
select throws_ok($$update private.work_sessions set ended_at = null, end_reason = null
    where session_id = '22000000-0000-4000-8000-000000000003'$$, '42501', null, 'an ended one stays ended');
select throws_ok($$update private.work_sessions set last_activity_at = last_activity_at - interval '1 hour'
    where session_id = '22000000-0000-4000-8000-000000000001'$$, '42501', null, 'activity never goes back');
select throws_ok($$update private.work_sessions set ends_at = ends_at + interval '1 hour'
    where session_id = '22000000-0000-4000-8000-000000000001'$$, '42501', null, 'a session is never extended');
select throws_ok(format($$insert into private.work_sessions (session_id, principal_id, started_at, last_code_at, ends_at)
    values (gen_random_uuid(), %L, now(), now(), now() + interval '13 hours')$$,
  pg_temp.principal('11000000-0000-4000-8000-000000000001')), '23514', null, 'a session lasts 12 hours');
select throws_ok($$truncate private.work_sessions$$, '42501', null, 'work sessions cannot be truncated');

-- ---------------------------------------------------------------------------
-- Bounded storage (condition 6): old rate events and code claims go as their limits are used.
-- ---------------------------------------------------------------------------
insert into private.work_rate_events (action, bucket, created_at)
  select 'sign_in.email', pg_temp.bucket('email:old'), now() - interval '2 hours' from generate_series(1, 3);
select is(public.work_sign_in_gate('nobody@example.com', pg_temp.bucket('email:fresh'), pg_temp.any_origin()),
  'allowed', 'a new attempt');
select is((select count(*)::integer from private.work_rate_events where bucket = pg_temp.bucket('email:old')), 0,
  'removes counts older than their window');
insert into private.work_code_claims (principal_id, code_digest, session_id, claimed_at)
  values (pg_temp.principal('11000000-0000-4000-8000-000000000001'), pg_temp.bucket('code:old'),
    '22000000-0000-4000-8000-000000000001', now() - interval '5 minutes');
select is(public.work_claim_code('22000000-0000-4000-8000-000000000001', pg_temp.bucket('code:100099')), 'ok',
  'a new code');
select is((select count(*)::integer from private.work_code_claims where code_digest = pg_temp.bucket('code:old')), 0,
  'removes the account''s claims older than 3 minutes');

-- ---------------------------------------------------------------------------
-- The way back (D10): when no active Admin is left, the owner's statement invites an Admin again. A work email is
-- re-invited only once its old account is deleted. (PR 3b-1 marks a deleted account's membership removed; here the
-- owner's is marked removed by hand first, to show the email refusal.)
-- ---------------------------------------------------------------------------
select ok(not private.work_owner_may_restore(), 'while an Admin can act, there is no way back to take');
delete from auth.users where id = '11000000-0000-4000-8000-000000000002';
select throws_ok($$select private.work_issue_owner_invitation('owner2@work.example')$$, '55000', null,
  'one active Admin is enough');
update private.team_memberships set state = 'removed', revision = revision + 1, updated_at = now()
  where principal_id = pg_temp.principal('11000000-0000-4000-8000-000000000001');
select ok(private.work_owner_may_restore(), 'with no active Admin left, the way back opens');
select throws_ok($$select private.work_issue_owner_invitation('owner@work.example')$$, 'CW409', null,
  'an email is re-invited only once its old account is deleted');
delete from auth.users where id = '11000000-0000-4000-8000-000000000001';
insert into vals select 'restore_link', private.work_issue_owner_invitation('owner@work.example');
insert into vals select 'restore_hash', pg_temp.bucket(split_part(pg_temp.val('restore_link'), '#', 2));
insert into vals select 'restore_invitation', id::text from private.team_invitations
  where token_hash = pg_temp.val('restore_hash');
select ok((select kind = 'restore' and invited_by is null and account_class = 'admin' from private.team_invitations
    where id = pg_temp.val('restore_invitation')::uuid), 'then the statement issues a restore link');
select is(public.work_join_check(pg_temp.val('fourth_hash'), pg_temp.any_origin(), 'open') ->> 'status', 'revoked',
  'an invitation from an Admin who is gone stops working');
select pg_temp.work_user('11000000-0000-4000-8000-000000000006', 'owner@work.example',
  pg_temp.val('restore_invitation')::uuid);
select is(public.work_join_link_account(pg_temp.val('restore_hash'), '11000000-0000-4000-8000-000000000006') ->> 'status',
  'linked', 'a new account is made for the restore link');
select pg_temp.confirm('11000000-0000-4000-8000-000000000006');
select pg_temp.session('22000000-0000-4000-8000-00000000000a', '11000000-0000-4000-8000-000000000006');
select pg_temp.enrol('33000000-0000-4000-8000-000000000007', '11000000-0000-4000-8000-000000000006', 'New phone');
select pg_temp.enrol('33000000-0000-4000-8000-000000000008', '11000000-0000-4000-8000-000000000006', 'New tablet');
select is(pg_temp.code('22000000-0000-4000-8000-00000000000a', '33000000-0000-4000-8000-000000000007', '300001'), 'ok',
  'first code');
select is(public.work_join_add_factor('22000000-0000-4000-8000-00000000000a', pg_temp.val('restore_hash'),
    '33000000-0000-4000-8000-000000000007') ->> 'count', '1', 'first authenticator');
select is(pg_temp.code('22000000-0000-4000-8000-00000000000a', '33000000-0000-4000-8000-000000000008', '300002'), 'ok',
  'second code');
select is(public.work_join_add_factor('22000000-0000-4000-8000-00000000000a', pg_temp.val('restore_hash'),
    '33000000-0000-4000-8000-000000000008') ->> 'count', '2', 'second authenticator');
select is(public.work_accept_invitation('22000000-0000-4000-8000-00000000000a', pg_temp.val('restore_hash'),
    pg_temp.bucket('device:new-laptop')) ->> 'status', 'joined', 'the owner is an Admin again');
select ok((select restore and not bootstrap and invited_by is null and account_class = 'admin' and state = 'active'
    from private.team_memberships where principal_id = pg_temp.principal('11000000-0000-4000-8000-000000000006')),
  'through a restore membership');
select ok(not private.work_owner_may_restore(), 'the way back closes');
select throws_ok($$select private.work_issue_owner_invitation('owner3@work.example')$$, '55000', null,
  'and the statement refuses again');
select pg_temp.as_user('11000000-0000-4000-8000-000000000006', '22000000-0000-4000-8000-00000000000a');
select is(public.work_home() ->> 'accountClass', 'admin', 'the restored Admin works');
select is(private.work_principal_by_email('owner@work.example'),
  pg_temp.principal('11000000-0000-4000-8000-000000000006'), 'the email now leads to the new work account');

-- ---------------------------------------------------------------------------
-- The audit log holds fixed codes and opaque IDs only.
-- ---------------------------------------------------------------------------
select is((select count(*)::integer from private.admin_audit_events where metadata::text ~ '@'), 0,
  'no email enters the audit log');
select is((select array_agg(distinct action order by action) from private.admin_audit_events
    where action not in ('team.owner_invitation.issued', 'team.invitation.created', 'team.invitation.revoked',
      'team.invitation.rate_limited', 'team.member.joined', 'sign_in.succeeded', 'sign_in.new_device',
      'sign_in.failed', 'sign_in.refused', 'sign_in.rate_limited', 'code.failed', 'code.reused', 'code.rate_limited',
      'session.resumed', 'session.ended', 'authenticator.added', 'authenticator.removed', 'team.viewed',
      'security.events_viewed', 'join.rate_limited', 'team.member.unlinked')), null::text[],
  'every audit action is a known code');

select * from finish();
rollback;
