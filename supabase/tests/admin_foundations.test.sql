-- Admin site PR 2 (docs/admin-site/PLAN.md, sections 3, 5 and 7): the work-account, action and audit foundations
-- exist, are closed to every API role, are used only by PR 3a's work access, and keep their rules even for the table
-- owner.
begin;
select no_plan();

select has_table('private'::name, t::name, 'private.' || t || ' exists')
  from unnest(array['admin_principals', 'team_memberships', 'team_role_assignments', 'team_invitations',
    'action_requests', 'step_up_proofs', 'action_approvals', 'admin_audit_events']) t;

create temporary table new_tables (t regclass primary key);
insert into new_tables values ('private.admin_principals'), ('private.team_memberships'),
  ('private.team_role_assignments'), ('private.team_invitations'), ('private.action_requests'),
  ('private.step_up_proofs'), ('private.action_approvals'), ('private.admin_audit_events');
create temporary table new_sequences (s regclass primary key);
insert into new_sequences values ('private.action_approvals_id_seq'), ('private.admin_audit_events_id_seq');
create temporary table new_functions (f regprocedure primary key);
insert into new_functions values ('private.refuse_change()'), ('private.admin_principals_guard()'),
  ('private.team_memberships_guard()'), ('private.team_invitation_roles_ok(text,text[])'),
  ('private.admin_audit_metadata_ok(jsonb)');

-- ---------------------------------------------------------------------------
-- Closed: RLS on with no policy; only the owner holds any privilege; nothing in an exposed schema.
-- ---------------------------------------------------------------------------
select ok((select bool_and(relrowsecurity) from pg_class where oid in (select t from new_tables)),
  'RLS is on for every new table');
select is((select count(*)::integer from pg_policy where polrelid in (select t from new_tables)), 0,
  'no policy opens a row');
select is((select count(*)::integer from pg_class c, lateral aclexplode(c.relacl) a
    where c.oid in (select t from new_tables union all select s from new_sequences) and a.grantee <> c.relowner), 0,
  'only the owner holds a privilege on a new table or sequence');
select is((select count(*)::integer from pg_proc p where p.oid in (select f from new_functions)
    and (p.proacl is null or exists (select 1 from aclexplode(p.proacl) a where a.grantee <> p.proowner))), 0,
  'only the owner may execute a new function');
select ok(not has_table_privilege(r, t, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
    and not has_any_column_privilege(r, t, 'SELECT,INSERT,UPDATE,REFERENCES'),
  r || ' has no privilege on ' || t::text)
  from unnest(array['public', 'anon', 'authenticated', 'service_role']) r, new_tables;
select ok(not has_sequence_privilege(r, s, 'USAGE,SELECT,UPDATE'), r || ' cannot use ' || s::text)
  from unnest(array['public', 'anon', 'authenticated', 'service_role']) r, new_sequences;
select ok(not has_function_privilege(r, f, 'EXECUTE'), r || ' cannot execute ' || f::text)
  from unnest(array['public', 'anon', 'authenticated', 'service_role']) r, new_functions;
select is((select count(*)::integer from pg_proc where oid in (select f from new_functions)
    and (prosecdef or proconfig is distinct from array['search_path=""'])), 0,
  'every new function runs as its caller with an empty search_path');
select is((select count(*)::integer from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname <> 'private' and c.relname in ('admin_principals', 'team_memberships', 'team_role_assignments',
      'team_invitations', 'action_requests', 'step_up_proofs', 'action_approvals', 'admin_audit_events')), 0,
  'no new table has a copy in an exposed schema');
select is((select count(*)::integer from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname <> 'private' and p.proname in ('refuse_change', 'admin_principals_guard',
      'team_memberships_guard', 'team_invitation_roles_ok', 'admin_audit_metadata_ok')), 0,
  'no new function has a callable copy in an exposed schema');

-- Every API role tries to read, insert, update, delete and truncate every new table, and is refused each time.
create temporary table probe_commands as
  select format(c, t, (select quote_ident(attname) from pg_attribute where attrelid = t and attnum > 0
      and not attisdropped and attidentity = '' and attgenerated = '' order by attnum limit 1)) as command
  from new_tables, unnest(array['select 1 from %1$s', 'insert into %1$s default values',
    'update %1$s set %2$s = %2$s', 'delete from %1$s', 'truncate %1$s']) c;
create temporary table api_probe (role text, command text, state text);
grant select on probe_commands to anon, authenticated, service_role;
grant insert on api_probe to anon, authenticated, service_role;
create temporary table probe_roles (r text primary key);
insert into probe_roles values ('anon'), ('authenticated'), ('service_role');

set local role anon;
do $probe$
declare v_command text;
begin
  for v_command in select command from probe_commands loop
    begin
      execute v_command;
      insert into api_probe values (current_user, v_command, 'allowed');
    exception when others then
      insert into api_probe values (current_user, v_command, sqlstate);
    end;
  end loop;
end
$probe$;
reset role;
set local role authenticated;
do $probe$
declare v_command text;
begin
  for v_command in select command from probe_commands loop
    begin
      execute v_command;
      insert into api_probe values (current_user, v_command, 'allowed');
    exception when others then
      insert into api_probe values (current_user, v_command, sqlstate);
    end;
  end loop;
end
$probe$;
reset role;
set local role service_role;
do $probe$
declare v_command text;
begin
  for v_command in select command from probe_commands loop
    begin
      execute v_command;
      insert into api_probe values (current_user, v_command, 'allowed');
    exception when others then
      insert into api_probe values (current_user, v_command, sqlstate);
    end;
  end loop;
end
$probe$;
reset role;
select is((select count(*)::integer from api_probe),
  (select count(*)::integer from probe_commands) * (select count(*)::integer from probe_roles),
  'every API role tried every command on every new table');
select is((select array_agg(role || ': ' || command || ' -> ' || state order by role, command) from api_probe
    where state <> '42501'), null::text[],
  'anon, authenticated and service_role are refused every read and write');

-- ---------------------------------------------------------------------------
-- Used only by work access: apart from PR 3a's work functions (20261209184428, tested in work_access.test.sql) and
-- PR 3b-1's unlinking of a deleted team account (20261210090037), no function names a new table, and the guards sit on
-- the work-access tables only.
-- ---------------------------------------------------------------------------
create temporary table work_access_functions (f regprocedure primary key);
insert into work_access_functions values ('private.work_principal(uuid)'), ('private.work_principal_by_email(text)'),
  ('private.work_audit(text,uuid,text,uuid,text,uuid,jsonb)'), ('private.work_active_admin(uuid)'),
  ('private.work_owner_may_restore()'), ('private.work_invitation_state(private.team_invitations)'),
  ('private.work_earlier_request(uuid,uuid,text,text,uuid,text)'),
  ('private.work_record_request(uuid,uuid,uuid,text,text,uuid,text)'),
  ('private.work_use_proof(uuid,uuid,uuid,text,text,uuid,text,text)'), ('private.work_check(uuid,uuid,text,text,uuid)'),
  ('private.work_issue_owner_invitation(text)'), ('public.work_start_session(uuid,text)'),
  ('public.work_issue_proof(uuid,uuid,text,text,uuid,jsonb)'), ('public.work_join_check(text,text,text)'),
  ('public.work_join_link_account(text,uuid)'), ('public.work_join_add_factor(uuid,text,uuid)'),
  ('public.work_accept_invitation(uuid,text,text)'), ('public.work_create_invitation(uuid,text,text)'),
  ('public.work_revoke_invitation(uuid,text,uuid)'), ('public.work_home(boolean)'), ('public.work_team()'),
  ('public.work_security_events()'), ('private.work_account_deleted()');
select set_eq(
  $$select p.oid::regprocedure::text from pg_proc p
    where p.oid not in (select f from new_functions) and p.pronamespace <> pg_my_temp_schema()
      and p.prosrc ~ '(admin_principals|team_memberships|team_role_assignments|team_invitations|action_requests'
        '|step_up_proofs|action_approvals|admin_audit_events)'$$,
  $$select f::text from work_access_functions$$,
  'only the work functions read or write the new records');
select set_eq(
  $$select tgrelid::regclass::text || ' ' || tgname || ' ' || tgfoid::regproc::text || ' ' || tgtype
    from pg_trigger where not tgisinternal
      and (tgrelid in (select t from new_tables) or tgfoid in (select f from new_functions))$$,
  $$values ('private.admin_principals admin_principals_guard private.admin_principals_guard 27'),
    ('private.admin_principals admin_principals_no_truncate private.refuse_change 34'),
    ('private.team_memberships team_memberships_guard private.team_memberships_guard 31'),
    ('private.team_memberships team_memberships_no_truncate private.refuse_change 34'),
    ('private.action_approvals action_approvals_append_only private.refuse_change 27'),
    ('private.action_approvals action_approvals_no_truncate private.refuse_change 34'),
    ('private.admin_audit_events admin_audit_events_append_only private.refuse_change 27'),
    ('private.admin_audit_events admin_audit_events_no_truncate private.refuse_change 34'),
    ('private.team_invitations team_invitations_guard private.team_invitations_guard 31'),
    ('private.team_invitations team_invitations_no_truncate private.refuse_change 34'),
    ('private.team_memberships team_memberships_restore_guard private.team_memberships_restore_guard 19'),
    ('private.action_requests action_requests_guard private.action_requests_guard 27'),
    ('private.action_requests action_requests_no_truncate private.refuse_change 34'),
    ('private.step_up_proofs step_up_proofs_guard private.step_up_proofs_guard 27'),
    ('private.step_up_proofs step_up_proofs_no_truncate private.refuse_change 34'),
    ('private.work_factors work_factors_no_truncate private.refuse_change 34'),
    ('private.work_sessions work_sessions_no_truncate private.refuse_change 34')$$,
  'each guard is a before-trigger on a work-access table, and none is on an existing table');
select is((select count(*)::integer from pg_class where oid in (select t from new_tables)
    and relowner <> (select oid from pg_roles where rolname = current_user)), 0,
  'this test runs as the owner of every new table, so the guards, not privileges, refuse what follows');

-- ---------------------------------------------------------------------------
-- Principals: append-only, except clearing the live account link once.
-- ---------------------------------------------------------------------------
insert into private.admin_principals (id, user_id) values
  ('a0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001'),
  ('a0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000002'),
  ('a0000000-0000-4000-8000-000000000003', 'b0000000-0000-4000-8000-000000000003'),
  ('a0000000-0000-4000-8000-000000000004', 'b0000000-0000-4000-8000-000000000004');
select throws_ok($$insert into private.admin_principals (user_id) values ('b0000000-0000-4000-8000-000000000001')$$,
  '23505', null, 'one principal per live account');
select throws_ok($$insert into private.admin_principals (user_id) values (null)$$, '23514', null,
  'a principal without an account is marked unlinked');
update private.admin_principals set user_id = null where id = 'a0000000-0000-4000-8000-000000000004';
select ok((select user_id is null and unlinked_at is not null from private.admin_principals
    where id = 'a0000000-0000-4000-8000-000000000004'), 'a principal is unlinked from its account, with the time');
select throws_ok($$update private.admin_principals set user_id = 'b0000000-0000-4000-8000-000000000009'
    where id = 'a0000000-0000-4000-8000-000000000004'$$, '42501', null, 'an unlinked principal is never relinked');
select throws_ok($$update private.admin_principals set user_id = 'b0000000-0000-4000-8000-000000000009'
    where id = 'a0000000-0000-4000-8000-000000000003'$$, '42501', null, 'a principal never moves to another account');
select throws_ok($$update private.admin_principals set created_at = created_at - interval '1 day'
    where id = 'a0000000-0000-4000-8000-000000000003'$$, '42501', null, 'a principal''s history never changes');
select throws_ok($$update private.admin_principals set unlinked_at = now()
    where id = 'a0000000-0000-4000-8000-000000000003'$$, '42501', null, 'unlinking always clears the link');
select throws_ok($$update private.admin_principals set user_id = null, created_at = created_at - interval '1 day'
    where id = 'a0000000-0000-4000-8000-000000000003'$$, '42501', null, 'unlinking changes nothing else');
select throws_ok($$delete from private.admin_principals where id = 'a0000000-0000-4000-8000-000000000004'$$,
  '42501', null, 'a principal is never deleted');
-- CASCADE reaches every table that references principals; their guards still refuse. Quiet its cascade notices.
set local client_min_messages = warning;
select throws_ok($$truncate private.admin_principals cascade$$, '42501', null, 'principals cannot be truncated');
reset client_min_messages;
select is((select count(*)::integer from private.admin_principals), 4, 'every principal is still there');

-- ---------------------------------------------------------------------------
-- Memberships: the owner bootstraps once, first; everyone else has an inviter; nothing is deleted or rewritten.
-- ---------------------------------------------------------------------------
select throws_ok($$insert into private.team_memberships (principal_id, account_class, invited_by)
    values ('a0000000-0000-4000-8000-000000000002', 'admin', 'a0000000-0000-4000-8000-000000000001')$$,
  '23514', null, 'nobody joins before the bootstrap Admin');
select throws_ok($$insert into private.team_memberships (principal_id, account_class, bootstrap)
    values ('a0000000-0000-4000-8000-000000000001', 'staff', true)$$, '23514', null, 'the bootstrap member is an Admin');
select throws_ok($$insert into private.team_memberships (principal_id, account_class, bootstrap, invited_by)
    values ('a0000000-0000-4000-8000-000000000001', 'admin', true, 'a0000000-0000-4000-8000-000000000002')$$,
  '23514', null, 'the bootstrap Admin has no inviter');
select lives_ok($$insert into private.team_memberships (id, principal_id, account_class, bootstrap)
    values ('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'admin', true)$$,
  'the owner joins as the bootstrap Admin');
select throws_ok($$insert into private.team_memberships (principal_id, account_class, bootstrap)
    values ('a0000000-0000-4000-8000-000000000002', 'admin', true)$$, '23505', null, 'there is only one bootstrap');
select throws_ok($$insert into private.team_memberships (principal_id, account_class)
    values ('a0000000-0000-4000-8000-000000000002', 'admin')$$, '23514', null, 'every later member has an inviter');
select throws_ok($$insert into private.team_memberships (principal_id, account_class, invited_by)
    values ('a0000000-0000-4000-8000-000000000002', 'admin', 'a0000000-0000-4000-8000-000000000002')$$,
  '23514', null, 'nobody invites themselves');
select throws_ok($$insert into private.team_memberships (principal_id, account_class, invited_by)
    values ('a0000000-0000-4000-8000-000000000002', 'owner', 'a0000000-0000-4000-8000-000000000001')$$,
  '23514', null, 'the account class is admin or staff');
select lives_ok($$insert into private.team_memberships (id, principal_id, account_class, invited_by) values
    ('c0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000002', 'admin',
      'a0000000-0000-4000-8000-000000000001'),
    ('c0000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000003', 'staff',
      'a0000000-0000-4000-8000-000000000001')$$, 'invited Admins and staff join');
select throws_ok($$insert into private.team_memberships (principal_id, account_class, invited_by)
    values ('a0000000-0000-4000-8000-000000000003', 'staff', 'a0000000-0000-4000-8000-000000000002')$$,
  '23505', null, 'one membership per principal');
select lives_ok($$update private.team_memberships set state = 'suspended', revision = revision + 1, updated_at = now()
    where id = 'c0000000-0000-4000-8000-000000000003'$$, 'a membership changes state with a new revision');
select throws_ok($$update private.team_memberships set state = 'paused'
    where id = 'c0000000-0000-4000-8000-000000000003'$$, '23514', null, 'states are active, suspended or removed');
select throws_ok($$update private.team_memberships set revision = 0
    where id = 'c0000000-0000-4000-8000-000000000003'$$, '23514', null, 'revisions start at 1');
select throws_ok($$update private.team_memberships set bootstrap = false,
    invited_by = 'a0000000-0000-4000-8000-000000000002' where id = 'c0000000-0000-4000-8000-000000000001'$$,
  '42501', null, 'the bootstrap mark never moves');
select throws_ok($$update private.team_memberships set account_class = 'staff'
    where id = 'c0000000-0000-4000-8000-000000000001'$$, '23514', null, 'the bootstrap member stays an Admin');
select throws_ok($$update private.team_memberships set invited_by = 'a0000000-0000-4000-8000-000000000002'
    where id = 'c0000000-0000-4000-8000-000000000003'$$, '42501', null, 'an inviter is never rewritten');
select throws_ok($$update private.team_memberships set principal_id = 'a0000000-0000-4000-8000-000000000004'
    where id = 'c0000000-0000-4000-8000-000000000003'$$, '42501', null, 'a membership never moves to another principal');
select throws_ok($$delete from private.team_memberships where id = 'c0000000-0000-4000-8000-000000000003'$$,
  '42501', null, 'a membership is never deleted');
set local client_min_messages = warning;
select throws_ok($$truncate private.team_memberships cascade$$, '42501', null, 'memberships cannot be truncated');
reset client_min_messages;
select is((select count(*)::integer from private.team_memberships where bootstrap), 1, 'the bootstrap row is intact');

select lives_ok($$insert into private.team_role_assignments (membership_id, role) values
    ('c0000000-0000-4000-8000-000000000003', 'support'), ('c0000000-0000-4000-8000-000000000003', 'host')$$,
  'staff hold one or more of support, content and host');
select throws_ok($$insert into private.team_role_assignments (membership_id, role)
    values ('c0000000-0000-4000-8000-000000000003', 'support')$$, '23505', null, 'a role is assigned once');
select throws_ok($$insert into private.team_role_assignments (membership_id, role)
    values ('c0000000-0000-4000-8000-000000000003', 'admin')$$, '23514', null, 'admin is an account class, not a role');

-- ---------------------------------------------------------------------------
-- Invitations: hashed, single-use, email-bound, exactly 48 hours.
-- ---------------------------------------------------------------------------
select lives_ok($$insert into private.team_invitations (id, token_hash, email, account_class, roles, invited_by)
    values ('d0000000-0000-4000-8000-000000000001', encode(sha256('token-1'), 'hex'), 'new.staff@example.com',
      'staff', array['content', 'host'], 'a0000000-0000-4000-8000-000000000001')$$,
  'a staff invitation names its roles');
select is((select expires_at - created_at from private.team_invitations
    where id = 'd0000000-0000-4000-8000-000000000001'), interval '48 hours', 'an invitation lasts exactly 48 hours');
select lives_ok($$insert into private.team_invitations (token_hash, email, account_class, invited_by)
    values (encode(sha256('token-2'), 'hex'), 'new.admin@example.com', 'admin',
      'a0000000-0000-4000-8000-000000000001')$$, 'an Admin invitation names no role');
select throws_ok($$insert into private.team_invitations (token_hash, email, account_class, invited_by, expires_at)
    values (encode(sha256('token-3'), 'hex'), 'x@example.com', 'admin', 'a0000000-0000-4000-8000-000000000001',
      now() + interval '49 hours')$$, '23514', null, 'no invitation lasts longer');
select throws_ok($$insert into private.team_invitations (token_hash, email, account_class, invited_by)
    values (encode(sha256('token-1'), 'hex'), 'x@example.com', 'admin', 'a0000000-0000-4000-8000-000000000001')$$,
  '23505', null, 'each token hash is used once');
select throws_ok($$insert into private.team_invitations (token_hash, email, account_class, invited_by)
    values ('token-4', 'x@example.com', 'admin', 'a0000000-0000-4000-8000-000000000001')$$,
  '23514', null, 'only the token''s sha256 is kept');
select throws_ok($$insert into private.team_invitations (token_hash, email, account_class, invited_by)
    values (encode(sha256('token-5'), 'hex'), 'New.Staff@example.com', 'admin',
      'a0000000-0000-4000-8000-000000000001')$$, '23514', null, 'the bound email is lower-case');
select throws_ok(format($$insert into private.team_invitations (token_hash, email, account_class, roles, invited_by)
    values (encode(sha256(%L), 'hex'), 'x@example.com', %L, %L::text[], 'a0000000-0000-4000-8000-000000000001')$$,
    'token-' || n, account_class, roles), '23514', null, 'invitation roles refused: ' || account_class || ' ' || roles)
  from (values (6, 'staff', '{}'), (7, 'staff', '{support,support}'), (8, 'staff', '{support,admin}'),
    (9, 'staff', '{support,NULL}'), (10, 'staff', '{{support},{content}}'), (11, 'admin', '{support}'),
    (12, 'owner', '{}')) v(n, account_class, roles);
-- Two refusals: the expiry check refuses consuming at expiry, and PR 3a's guard refuses consuming a used invitation
-- again. The expiry case runs first: once an invitation is used, the guard refuses before the check is reached.
select throws_ok($$update private.team_invitations set consumed_at = expires_at
    where id = 'd0000000-0000-4000-8000-000000000001'$$, '23514', null, 'an expired invitation cannot be consumed');
select lives_ok($$update private.team_invitations set consumed_at = created_at + interval '1 hour'
    where id = 'd0000000-0000-4000-8000-000000000001'$$, 'an invitation is consumed before it expires');
select throws_ok($$update private.team_invitations set consumed_at = created_at + interval '2 hours'
    where id = 'd0000000-0000-4000-8000-000000000001'$$, '42501', null, 'a used invitation is never consumed again');

-- ---------------------------------------------------------------------------
-- Action requests, step-up proofs and decisions.
-- ---------------------------------------------------------------------------
select lives_ok($$insert into private.action_requests (id, actor_id, request_id, session_id, capability, target_kind,
    target_id, payload_hash, needs_approval, expires_at) values ('e0000000-0000-4000-8000-000000000001',
    'a0000000-0000-4000-8000-000000000003', 'f0000000-0000-4000-8000-000000000001',
    'f0000000-0000-4000-8000-000000000002', 'payments.refund.prepare', 'payment_order',
    'f0000000-0000-4000-8000-000000000003', encode(sha256('payload-1'), 'hex'), true, now() + interval '1 day')$$,
  'a prepared request binds its actor, session, capability, target and payload');
select throws_ok($$insert into private.action_requests (actor_id, request_id, session_id, capability, payload_hash,
    expires_at) values ('a0000000-0000-4000-8000-000000000003', 'f0000000-0000-4000-8000-000000000001',
    'f0000000-0000-4000-8000-000000000002', 'payments.refund.prepare', encode(sha256('payload-2'), 'hex'),
    now() + interval '1 day')$$, '23505', null, 'a request ID is used once per actor, whatever the payload');
select lives_ok($$insert into private.action_requests (id, actor_id, request_id, session_id, capability, payload_hash,
    expires_at) values ('e0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000002',
    'f0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000004', 'settings.change',
    encode(sha256('payload-3'), 'hex'), now() + interval '1 hour')$$, 'request IDs are scoped to their actor');
select throws_ok(format($$insert into private.action_requests (actor_id, request_id, session_id, capability,
    target_kind, target_id, payload_hash, expires_at) values ('a0000000-0000-4000-8000-000000000002',
    gen_random_uuid(), gen_random_uuid(), %L, %L, %L::uuid, %L, now() + %L::interval)$$,
    capability, target_kind, target_id, payload_hash, lifetime), '23514', null, 'request refused: ' || why)
  from (values
    ('Refund Ada', null, null, encode(sha256('p'), 'hex'), '1 hour', 'a capability is a fixed code'),
    ('payments.refund', 'payment_order', null, encode(sha256('p'), 'hex'), '1 hour', 'a target has a kind and an ID'),
    ('payments.refund', null, 'f0000000-0000-4000-8000-000000000003', encode(sha256('p'), 'hex'), '1 hour',
      'an ID has a kind'),
    ('payments.refund', null, null, 'not-a-hash', '1 hour', 'the payload is bound by its sha256'),
    ('payments.refund', null, null, encode(sha256('p'), 'hex'), '0 seconds', 'a request expires after it is made'))
    v(capability, target_kind, target_id, payload_hash, lifetime, why);
select throws_ok($$update private.action_requests set status = 'completed'
    where id = 'e0000000-0000-4000-8000-000000000002'$$, '23514', null, 'a finished request records when');
select throws_ok($$update private.action_requests set status = 'done', finished_at = now()
    where id = 'e0000000-0000-4000-8000-000000000002'$$, '23514', null, 'request statuses are fixed');
select lives_ok($$update private.action_requests set status = 'completed', finished_at = now()
    where id = 'e0000000-0000-4000-8000-000000000002'$$, 'a request finishes once with its time');

select lives_ok($$insert into private.step_up_proofs (id, proof_hash, actor_id, session_id, request_id, capability,
    payload_hash, expires_at) values ('e0000000-0000-4000-8000-000000000011', encode(sha256('proof-1'), 'hex'),
    'a0000000-0000-4000-8000-000000000002', 'f0000000-0000-4000-8000-000000000004',
    'f0000000-0000-4000-8000-000000000001', 'settings.change', encode(sha256('payload-3'), 'hex'),
    now() + interval '5 minutes')$$, 'a step-up proof binds actor, session, request, capability and payload');
select throws_ok($$insert into private.step_up_proofs (proof_hash, actor_id, session_id, request_id, capability,
    payload_hash, expires_at) values (encode(sha256('proof-1'), 'hex'), 'a0000000-0000-4000-8000-000000000002',
    'f0000000-0000-4000-8000-000000000004', 'f0000000-0000-4000-8000-000000000005', 'settings.change',
    encode(sha256('payload-4'), 'hex'), now() + interval '5 minutes')$$, '23505', null, 'each proof hash is used once');
select throws_ok($$update private.step_up_proofs set consumed_at = expires_at
    where id = 'e0000000-0000-4000-8000-000000000011'$$, '23514', null, 'an expired proof cannot be consumed');
select is((select count(*)::integer from pg_attribute where attrelid = 'private.step_up_proofs'::regclass
    and attnum > 0 and not attisdropped and attname ~ '(code|seed|secret|otp|factor)'), 0,
  'no column could hold a code or an authenticator seed');

select lives_ok($$insert into private.action_approvals (action_request_id, approver_id, decision, payload_hash)
    values ('e0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'approve',
      encode(sha256('payload-1'), 'hex'))$$, 'an Admin decision on a prepared request is recorded');
select throws_ok($$insert into private.action_approvals (action_request_id, approver_id, decision, payload_hash)
    values ('e0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002', 'reject',
      encode(sha256('payload-1'), 'hex'))$$, '23505', null, 'a request gets one decision');
select throws_ok($$insert into private.action_approvals (action_request_id, approver_id, decision, payload_hash)
    values ('e0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001', 'maybe',
      encode(sha256('payload-3'), 'hex'))$$, '23514', null, 'a decision is approve or reject');
select throws_ok($$update private.action_approvals set decision = 'reject'$$, '42501', null,
  'a decision is never changed');
select throws_ok($$delete from private.action_approvals$$, '42501', null, 'a decision is never deleted');
select throws_ok($$truncate private.action_approvals$$, '42501', null, 'decisions cannot be truncated');

-- ---------------------------------------------------------------------------
-- Audit log: append-only; opaque IDs and allowlisted metadata only.
-- ---------------------------------------------------------------------------
select lives_ok($$insert into private.admin_audit_events (actor_id, action, capability, target_kind, target_id,
    action_request_id, metadata) values ('a0000000-0000-4000-8000-000000000001', 'payments.refund.approve',
    'payments.refund.approve', 'payment_order', 'f0000000-0000-4000-8000-000000000003',
    'e0000000-0000-4000-8000-000000000001', '{"scope_ids": ["f0000000-0000-4000-8000-000000000003"],
      "cutoff": "2026-12-09", "row_count": 0, "outcome": "succeeded"}')$$,
  'an audit event keeps opaque IDs and allowlisted metadata');
select lives_ok($$insert into private.admin_audit_events (action) values ('sign_in.failed')$$,
  'an event needs no actor, target or metadata');
select throws_ok($$insert into private.admin_audit_events (action, metadata)
    values ('students.lookup', '{"email": "student@example.com"}')$$, '23514', null,
  'an email never enters audit metadata');
select throws_ok($$insert into private.admin_audit_events (action) values ('Refund approved for Ada')$$, '23514', null,
  'an action is a fixed code, not free text');
select throws_ok($$insert into private.admin_audit_events (action, target_kind)
    values ('students.lookup', 'student')$$, '23514', null, 'an audit target has a kind and an ID');
select throws_ok($$update private.admin_audit_events set action = 'sign_in.succeeded'$$, '42501', null,
  'an audit event is never changed');
select throws_ok($$delete from private.admin_audit_events$$, '42501', null, 'an audit event is never deleted');
select throws_ok($$truncate private.admin_audit_events$$, '42501', null, 'the audit log cannot be truncated');
select is((select count(*)::integer from private.admin_audit_events), 2, 'both audit events are still there');

select ok(private.admin_audit_metadata_ok(m), 'audit metadata accepts ' || left(m::text, 80)) from unnest(array[
  '{}', '{"cutoff": "2026-02-28"}', '{"cutoff": "2028-02-29T23:59:59.123456Z"}', '{"cutoff": "2026-12-31T00:00:00Z"}',
  '{"row_count": 0}', '{"row_count": 2147483647}', '{"outcome": "denied"}', '{"outcome": "rate_limited"}',
  '{"outcome": "failed"}'
]::jsonb[]) m;
select ok(private.admin_audit_metadata_ok(jsonb_build_object('scope_ids', jsonb_agg(gen_random_uuid()))),
  'audit metadata accepts 50 scope IDs') from generate_series(1, 50);
select ok(not private.admin_audit_metadata_ok(jsonb_build_object('scope_ids', jsonb_agg(gen_random_uuid()))),
  'audit metadata refuses 51 scope IDs') from generate_series(1, 51);
select ok(not private.admin_audit_metadata_ok(m), 'audit metadata refuses ' || m::text) from unnest(array[
  '[]', '"outcome"', 'null', '{"email": "student@example.com"}', '{"name": "Ada"}', '{"first_name": "Ada"}',
  '{"query": "ada"}', '{"reason": "asked by phone"}', '{"note": "x"}', '{"ip": "192.0.2.1"}',
  '{"scope_ids": []}', '{"scope_ids": ["student@example.com"]}', '{"scope_ids": "f0000000-0000-4000-8000-000000000003"}',
  '{"scope_ids": ["F0000000-0000-4000-8000-000000000003"]}', '{"scope_ids": [1]}',
  '{"cutoff": "2026-02-29"}', '{"cutoff": "2026-04-31"}', '{"cutoff": "2026-12-09 10:00"}',
  '{"cutoff": "2026-12-09T10:00:00+01:00"}', '{"cutoff": "0999-12-31"}', '{"cutoff": 20261209}', '{"cutoff": "today"}',
  '{"row_count": -1}', '{"row_count": 1.5}', '{"row_count": "3"}', '{"row_count": 2147483648}',
  '{"outcome": "ok"}', '{"outcome": "Ada"}', '{"outcome": ["succeeded"]}', '{"outcome": null}'
]::jsonb[]) m;
select ok(not private.admin_audit_metadata_ok(null), 'audit metadata refuses SQL null');

select * from finish();
rollback;
