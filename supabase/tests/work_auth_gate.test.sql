-- Admin site PR 3b-1 (supabase/migrations/20261210090037_work_auth_gate.sql): Auth opens a team account's session only
-- with a single-use nonce from our server; students are untouched; authenticators are for team accounts only; the
-- server's token handles keep to their stages and limits; the work switch; no student profile for team accounts (D5);
-- a deleted team account is unlinked (D14), and a student's deletion is untouched. Grants for PR 3a's functions are
-- tested in work_access.test.sql.
begin;
select no_plan();

-- ---------------------------------------------------------------------------
-- Closed: RLS on with no policy, and only the listed functions reach anything, through the secret key.
-- ---------------------------------------------------------------------------
create temporary table gate_tables (t regclass primary key);
insert into gate_tables values ('private.work_access_switch'), ('private.work_auth_nonces'),
  ('private.work_auth_handles');
create temporary table gate_functions (f regprocedure primary key, service boolean not null, definer boolean not null);
insert into gate_functions values
  ('private.work_set_access(boolean)', false, false),
  ('public.work_access_enabled()', true, true),
  ('public.work_auth_nonce(text,text)', true, true),
  ('public.work_auth_nonce_cancel(text)', true, true),
  ('private.work_session_gate()', false, true),
  ('private.work_factor_gate()', false, true),
  ('private.work_handle_lifetime(text)', false, false),
  ('public.work_handle_put(text,text,uuid,uuid,text,timestamptz,text)', true, true),
  ('public.work_handle_get(text)', true, true),
  ('public.work_handle_update(text,bigint,text,uuid,uuid,text,timestamptz)', true, true),
  ('public.work_handle_drop(text)', true, true),
  ('public.work_handle_take(uuid)', true, true),
  ('private.work_account_deleted()', false, true);

select ok((select bool_and(relrowsecurity) from pg_class where oid in (select t from gate_tables)),
  'RLS is on for every new table');
select is((select count(*)::integer from pg_policy where polrelid in (select t from gate_tables)), 0,
  'no policy opens a row');
select ok(not has_table_privilege(r, t, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN'),
  r || ' has no privilege on ' || t::text)
  from unnest(array['public', 'anon', 'authenticated', 'service_role']) r, gate_tables;
select is((select count(*)::integer from gate_functions g join pg_proc p on p.oid = g.f
    where p.proacl is null), 0, 'every new function has its own ACL, so PUBLIC''s default never applies');
select is(has_function_privilege(r, f, 'EXECUTE'), r = 'service_role' and service,
  r || (case when r = 'service_role' and service then ' may' else ' may not' end) || ' execute ' || f::text)
  from unnest(array['public', 'anon', 'authenticated', 'service_role']) r, gate_functions;
select is((select array_agg(f::text order by f::text) from gate_functions g join pg_proc p on p.oid = g.f
    where p.proconfig is distinct from array['search_path=""'] or p.prosecdef <> g.definer), null::text[],
  'every new function has an empty search_path, and runs as its owner exactly where listed');
select set_eq(
  $$select tgrelid::regclass::text || ' ' || tgname || ' ' || tgfoid::regproc::text || ' ' || tgtype from pg_trigger
    where not tgisinternal and tgfoid in (select f from gate_functions)$$,
  $$values ('auth.sessions work_session_gate private.work_session_gate 7'),
    ('auth.mfa_factors work_factor_gate private.work_factor_gate 7'),
    ('auth.users work_account_deleted private.work_account_deleted 9')$$,
  'a before-insert gate on Auth sessions and on authenticators, and an after-delete trigger on Auth accounts');
select ok((select prosecdef and proconfig = array['search_path=""'] from pg_proc
    where oid = 'private.handle_confirmed_user()'::regprocedure)
  and not has_function_privilege('anon', 'private.handle_confirmed_user()', 'EXECUTE')
  and not has_function_privilege('authenticated', 'private.handle_confirmed_user()', 'EXECUTE'),
  'handle_confirmed_user keeps its definer rights, search_path and closed grants');

-- ---------------------------------------------------------------------------
-- Accounts. Team accounts carry the marker in app metadata; students do not.
-- ---------------------------------------------------------------------------
create function pg_temp.account(p_user uuid, p_email text, p_team boolean, p_confirmed boolean) returns void
language sql as $$
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data,
      raw_user_meta_data, created_at, updated_at)
    values ('00000000-0000-0000-0000-000000000000', p_user, 'authenticated', 'authenticated', p_email, 'x',
      case when p_confirmed then now() end,
      jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email'))
        || case when p_team then '{"campusintell_account": "work"}'::jsonb else '{}'::jsonb end,
      '{}', now(), now());
$$;
-- What the server does: a random 43-character nonce, of which only the digest reaches the database.
create function pg_temp.nonce() returns text language sql volatile as $$
  select translate(rtrim(encode(sha256(convert_to(gen_random_uuid()::text, 'UTF8')), 'base64'), '='), '+/', '-_');
$$;
create function pg_temp.digest(p_text text) returns text language sql immutable as $$
  select encode(sha256(convert_to(p_text, 'UTF8')), 'hex');
$$;
-- What Auth does at sign-in: insert the session row with the request's User-Agent.
create function pg_temp.sign_in(p_session uuid, p_user uuid, p_agent text) returns void language sql as $$
  insert into auth.sessions (id, user_id, created_at, updated_at, aal, user_agent)
    values (p_session, p_user, now(), now(), 'aal1', p_agent);
$$;
create temporary table vals (k text primary key, v text not null);
create function pg_temp.val(p_key text) returns text language sql stable as $$ select v from vals where k = p_key $$;

select pg_temp.account('12000000-0000-4000-8000-000000000001', 'gate-owner@work.example', true, true);
select pg_temp.account('12000000-0000-4000-8000-000000000002', 'gate-other@work.example', true, true);
select pg_temp.account('12000000-0000-4000-8000-000000000003', 'gate-student@example.com', false, true);
select pg_temp.account('12000000-0000-4000-8000-000000000004', 'gate-joiner@work.example', true, false);
select pg_temp.account('12000000-0000-4000-8000-000000000005', 'gate-new-student@example.com', false, false);

-- ---------------------------------------------------------------------------
-- D5: no student profile for a team account, whether confirmed at creation or later; students still get theirs.
-- ---------------------------------------------------------------------------
select ok(exists (select 1 from public.profiles where id = '12000000-0000-4000-8000-000000000003'),
  'a confirmed student gets a profile');
select ok(not exists (select 1 from public.profiles where id = '12000000-0000-4000-8000-000000000001'),
  'a team account confirmed at creation gets none');
update auth.users set email_confirmed_at = now() where id in ('12000000-0000-4000-8000-000000000004',
  '12000000-0000-4000-8000-000000000005');
select ok(not exists (select 1 from public.profiles where id = '12000000-0000-4000-8000-000000000004'),
  'a team account confirming its email gets none');
select ok(exists (select 1 from public.profiles where id = '12000000-0000-4000-8000-000000000005'),
  'a student confirming their email gets a profile');

-- ---------------------------------------------------------------------------
-- The session gate.
-- ---------------------------------------------------------------------------
select lives_ok($$select pg_temp.sign_in('23000000-0000-4000-8000-000000000001', '12000000-0000-4000-8000-000000000003',
    null)$$, 'a student signs in with no User-Agent');
select lives_ok($$select pg_temp.sign_in('23000000-0000-4000-8000-000000000002', '12000000-0000-4000-8000-000000000003',
    'campusintell-work/' || pg_temp.nonce())$$, 'and with any User-Agent at all');
select ok((select user_agent like 'campusintell-work/%' from auth.sessions
    where id = '23000000-0000-4000-8000-000000000002'), 'a student''s session row is left as Auth wrote it');
select throws_ok($$select pg_temp.sign_in('23000000-0000-4000-8000-000000000003', '12000000-0000-4000-8000-000000000001',
    null)$$, '42501', 'Team sessions open only through CampusIntell', 'a team account is refused without a nonce');
select throws_ok($$select pg_temp.sign_in('23000000-0000-4000-8000-000000000003', '12000000-0000-4000-8000-000000000001',
    'campusintell-work/' || pg_temp.nonce())$$, '42501', null, 'and with a nonce the server never issued');

insert into vals values ('n1', pg_temp.nonce());
select is(public.work_auth_nonce(' Gate-Owner@work.example ', pg_temp.digest(pg_temp.val('n1'))), 'issued',
  'the server gets a nonce for a team account''s email');
select lives_ok($$select pg_temp.sign_in('23000000-0000-4000-8000-000000000003', '12000000-0000-4000-8000-000000000001',
    'campusintell-work/' || pg_temp.val('n1'))$$, 'with it, Auth opens the session');
select is((select user_agent from auth.sessions where id = '23000000-0000-4000-8000-000000000003'), 'CampusIntell work',
  'and the nonce is not kept on the session row');
select ok((select used_at is not null from private.work_auth_nonces where nonce_digest = pg_temp.digest(pg_temp.val('n1'))),
  'the nonce is used');
select throws_ok($$select pg_temp.sign_in('23000000-0000-4000-8000-000000000004', '12000000-0000-4000-8000-000000000001',
    'campusintell-work/' || pg_temp.val('n1'))$$, '42501', null, 'a used nonce opens nothing');

insert into vals values ('n2', pg_temp.nonce());
select is(public.work_auth_nonce('gate-owner@work.example', pg_temp.digest(pg_temp.val('n2'))), 'issued', 'another');
select throws_ok($$select pg_temp.sign_in('23000000-0000-4000-8000-000000000004', '12000000-0000-4000-8000-000000000002',
    'campusintell-work/' || pg_temp.val('n2'))$$, '42501', null, 'a nonce opens only its own account''s session');
select public.work_auth_nonce_cancel(pg_temp.digest(pg_temp.val('n2')));
select throws_ok($$select pg_temp.sign_in('23000000-0000-4000-8000-000000000004', '12000000-0000-4000-8000-000000000001',
    'campusintell-work/' || pg_temp.val('n2'))$$, '42501', null,
  'a nonce cancelled after Auth refused the password opens nothing');

insert into vals values ('n3', pg_temp.nonce());
insert into private.work_auth_nonces (nonce_digest, user_id, created_at)
  values (pg_temp.digest(pg_temp.val('n3')), '12000000-0000-4000-8000-000000000001', clock_timestamp() - interval '61 seconds');
select throws_ok($$select pg_temp.sign_in('23000000-0000-4000-8000-000000000004', '12000000-0000-4000-8000-000000000001',
    'campusintell-work/' || pg_temp.val('n3'))$$, '42501', null, 'a nonce lasts 60 seconds');
select throws_ok($$select pg_temp.sign_in('23000000-0000-4000-8000-000000000004', '12000000-0000-4000-8000-000000000001',
    'campusintell-work/' || pg_temp.val('n1') || 'x')$$, '42501', null, 'and must be exactly the issued one');
select lives_ok($$update auth.sessions set refreshed_at = now(), user_agent = 'refresh'
    where id = '23000000-0000-4000-8000-000000000003'$$, 'refreshing a team session updates its row unchecked');

select is(public.work_auth_nonce('gate-student@example.com', pg_temp.digest(pg_temp.nonce())), 'none',
  'a student''s email gets no nonce');
select is(public.work_auth_nonce('nobody@example.com', pg_temp.digest(pg_temp.nonce())), 'none',
  'nor does an unknown email');
select is((select count(*)::integer from private.work_auth_nonces
    where user_id not in (select id from auth.users where raw_app_meta_data ->> 'campusintell_account' = 'work')), 0,
  'and nothing is stored for them');
select throws_ok($$select public.work_auth_nonce('gate-owner@work.example', 'not-a-digest')$$, '22023', null,
  'only a digest is accepted');
select is(array_agg(public.work_auth_nonce('gate-other@work.example', pg_temp.digest(pg_temp.nonce())))::text,
  '{issued,issued,issued,issued,issued,issued,issued,issued,issued,issued}', 'ten at once for one account')
  from generate_series(1, 10);
select is(public.work_auth_nonce('gate-other@work.example', pg_temp.digest(pg_temp.nonce())), 'limited',
  'then no more until they are used or expire');
insert into private.work_auth_nonces (nonce_digest, user_id, created_at)
  values (pg_temp.digest('old'), '12000000-0000-4000-8000-000000000001', clock_timestamp() - interval '2 hours');
select is(public.work_auth_nonce('gate-owner@work.example', pg_temp.digest(pg_temp.nonce())), 'issued', 'one more');
select ok(not exists (select 1 from private.work_auth_nonces where nonce_digest = pg_temp.digest('old')),
  'nonces older than an hour are deleted as new ones are issued');

-- ---------------------------------------------------------------------------
-- Authenticators are for team accounts only (E2).
-- ---------------------------------------------------------------------------
select throws_ok($$insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at)
    values ('33100000-0000-4000-8000-000000000001', '12000000-0000-4000-8000-000000000003', 'phone', 'totp',
      'unverified', now(), now())$$, '42501', 'Authenticators are for team accounts', 'a student cannot add one');
select lives_ok($$insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at)
    values ('33100000-0000-4000-8000-000000000002', '12000000-0000-4000-8000-000000000001', 'phone', 'totp',
      'unverified', now(), now())$$, 'a team account can');

-- ---------------------------------------------------------------------------
-- The work switch (E1).
-- ---------------------------------------------------------------------------
select is(public.work_access_enabled(), false, '/work starts switched off');
select is(private.work_set_access(true), 'on', 'EST switches it on with one statement');
select is(public.work_access_enabled(), true, 'and the server reads it');
select is(private.work_set_access(false), 'off', 'and off again');
select is(public.work_access_enabled(), false, 'off');
select is((select array_agg(action order by id) from private.admin_audit_events where action like 'work.access.%'),
  array['work.access.enabled', 'work.access.disabled'], 'each change is recorded');
select throws_ok($$select private.work_set_access(null)$$, '22023', null, 'it needs true or false');

-- ---------------------------------------------------------------------------
-- Token handles.
-- ---------------------------------------------------------------------------
create function pg_temp.sealed(p_n integer) returns text language sql immutable as $$
  select rpad('sealed' || p_n, 40, 'x');
$$;
select is(public.work_handle_put(pg_temp.digest('h-join'), 'join', null, null, null, null, pg_temp.digest('inv-1')),
  'stored', 'joining starts from the invitation alone');
select is(public.work_handle_get(pg_temp.digest('h-join')) ->> 'stage', 'join', 'and is read back');
select is(array_agg(public.work_handle_put(pg_temp.digest('h-join-' || n), 'join', null, null, null, null,
    pg_temp.digest('inv-1')))::text, '{stored,stored,stored,stored}', 'five at most per invitation')
  from generate_series(1, 4) n;
select is(public.work_handle_put(pg_temp.digest('h-join-5'), 'join', null, null, null, null, pg_temp.digest('inv-1')),
  'limited', 'then the invitation has its most');
select is(public.work_handle_put(pg_temp.digest('h-code'), 'code', '12000000-0000-4000-8000-000000000001',
    '23000000-0000-4000-8000-000000000003', pg_temp.sealed(1), now() + interval '1 hour', null), 'stored',
  'the code step holds a session''s sealed tokens');
select throws_ok($$select public.work_handle_put(pg_temp.digest('h-bad'), 'code', '12000000-0000-4000-8000-000000000001',
    null, null, null, null)$$, '23514', null, 'every stage after joining needs a session');
select throws_ok($$select public.work_handle_put(pg_temp.digest('h-bad'), 'admin', null, null, null, null, null)$$,
  '22023', null, 'and a known stage');
select is((public.work_handle_get(pg_temp.digest('h-code')) ->> 'version')::integer, 1, 'version 1');
select is(public.work_handle_update(pg_temp.digest('h-code'), 7, 'code', '12000000-0000-4000-8000-000000000001',
    '23000000-0000-4000-8000-000000000003', pg_temp.sealed(2), now() + interval '1 hour'), false,
  'a refresh from an older read loses');
select is(public.work_handle_update(pg_temp.digest('h-code'), 1, 'code', '12000000-0000-4000-8000-000000000001',
    '23000000-0000-4000-8000-000000000003', pg_temp.sealed(2), now() + interval '1 hour'), true,
  'a refresh from the current read wins');
select is(public.work_handle_get(pg_temp.digest('h-code')) ->> 'sealed', pg_temp.sealed(2), 'with the new tokens');
select is(public.work_handle_update(pg_temp.digest('h-code'), 2, 'code', '12000000-0000-4000-8000-000000000002',
    '23000000-0000-4000-8000-000000000003', pg_temp.sealed(3), now() + interval '1 hour'), false,
  'a handle never changes account');
select is(public.work_handle_update(pg_temp.digest('h-code'), 2, 'work', '12000000-0000-4000-8000-000000000001',
    '23000000-0000-4000-8000-000000000003', pg_temp.sealed(3), now() + interval '1 hour'), true,
  'the code step becomes a work session');
select ok((select expires_at > clock_timestamp() + interval '11 hours' from private.work_auth_handles
    where handle_digest = pg_temp.digest('h-code')), 'which lasts 12 hours');
select is(public.work_handle_update(pg_temp.digest('h-code'), 3, 'join', '12000000-0000-4000-8000-000000000001',
    '23000000-0000-4000-8000-000000000003', pg_temp.sealed(4), now() + interval '1 hour'), false,
  'and never goes back');
select is(public.work_handle_update(pg_temp.digest('h-join'), 1, 'recovery', null, null, null, null), false,
  'joining never turns into a recovery');
select is(public.work_handle_take('23000000-0000-4000-8000-000000000003'), pg_temp.sealed(3),
  'another sign-in takes this session''s tokens once, to end it');
select is(public.work_handle_get(pg_temp.digest('h-code')), null::jsonb, 'and the handle is gone');
insert into vals values ('n4', pg_temp.nonce());
select public.work_auth_nonce('gate-owner@work.example', pg_temp.digest(pg_temp.val('n4')));
select pg_temp.sign_in('23000000-0000-4000-8000-000000000005', '12000000-0000-4000-8000-000000000001',
  'campusintell-work/' || pg_temp.val('n4'));
select public.work_handle_put(pg_temp.digest('h-ended'), 'recovery', '12000000-0000-4000-8000-000000000001',
  '23000000-0000-4000-8000-000000000005', pg_temp.sealed(5), now() + interval '1 hour', null);
delete from auth.sessions where id = '23000000-0000-4000-8000-000000000005';
select is(public.work_handle_get(pg_temp.digest('h-ended')), null::jsonb, 'a handle whose Auth session ended is gone');
select ok(not exists (select 1 from private.work_auth_handles where handle_digest = pg_temp.digest('h-ended')),
  'and deleted');
update private.work_auth_handles set created_at = clock_timestamp() - interval '3 hours',
    expires_at = clock_timestamp() - interval '1 hour'
  where handle_digest = pg_temp.digest('h-join');
select is(public.work_handle_get(pg_temp.digest('h-join')), null::jsonb, 'an expired handle is gone');
select public.work_handle_drop(pg_temp.digest('h-join-1'));
select is(public.work_handle_get(pg_temp.digest('h-join-1')), null::jsonb, 'sign-out drops a handle');
select is(array_agg(public.work_handle_put(pg_temp.digest('h-user-' || n), 'join',
    '12000000-0000-4000-8000-000000000002', null, null, null, pg_temp.digest('inv-u-' || n)))::text,
  '{stored,stored,stored,stored,stored,stored,stored,stored,stored,stored}', 'ten live handles per account')
  from generate_series(1, 10) n;
select is(public.work_handle_put(pg_temp.digest('h-user-11'), 'join', '12000000-0000-4000-8000-000000000002', null, null,
    null, pg_temp.digest('inv-u-11')), 'limited', 'then no more');

-- ---------------------------------------------------------------------------
-- D14: deleting a team account's Auth account unlinks it; a student's deletion changes nothing here.
-- ---------------------------------------------------------------------------
insert into private.admin_principals (user_id) values ('12000000-0000-4000-8000-000000000001');
insert into vals select 'p1', id::text from private.admin_principals where user_id = '12000000-0000-4000-8000-000000000001';
insert into private.team_memberships (principal_id, account_class, bootstrap)
  values (pg_temp.val('p1')::uuid, 'admin', true);
insert into vals values ('n5', pg_temp.nonce());
select public.work_auth_nonce('gate-owner@work.example', pg_temp.digest(pg_temp.val('n5')));
select pg_temp.sign_in('23000000-0000-4000-8000-000000000006', '12000000-0000-4000-8000-000000000001',
  'campusintell-work/' || pg_temp.val('n5'));
select public.work_handle_put(pg_temp.digest('h-owner'), 'work', '12000000-0000-4000-8000-000000000001',
  '23000000-0000-4000-8000-000000000006', pg_temp.sealed(6), now() + interval '1 hour', null);
insert into vals select 'audit_before', count(*)::text from private.admin_audit_events;

select lives_ok($$delete from auth.users where id = '12000000-0000-4000-8000-000000000003'$$, 'a student is deleted');
select is((select count(*)::text from private.admin_audit_events), pg_temp.val('audit_before'),
  'and nothing is recorded for them');
select ok((select user_id is not null from private.admin_principals where id = pg_temp.val('p1')::uuid),
  'and no team record changes');
select lives_ok($$delete from auth.users where id = '12000000-0000-4000-8000-000000000004'$$,
  'a team account with no record yet is deleted');

select lives_ok($$delete from auth.users where id = '12000000-0000-4000-8000-000000000001'$$,
  'a team account is deleted');
select ok((select user_id is null and unlinked_at is not null from private.admin_principals
    where id = pg_temp.val('p1')::uuid), 'its record is unlinked');
select is((select state from private.team_memberships where principal_id = pg_temp.val('p1')::uuid), 'removed',
  'its membership is removed');
select ok(not private.work_active_admin(pg_temp.val('p1')::uuid), 'it no longer counts as an Admin');
select is((select count(*)::integer from private.work_auth_handles where user_id = '12000000-0000-4000-8000-000000000001')
  + (select count(*)::integer from private.work_auth_nonces where user_id = '12000000-0000-4000-8000-000000000001'), 0,
  'its handles and nonces are gone');
select is((select action || ' ' || target_kind from private.admin_audit_events
    where target_id = pg_temp.val('p1')::uuid), 'team.member.unlinked principal', 'and the unlinking is recorded');
select is((select count(*)::integer from private.admin_audit_events where metadata::text ~ '@'), 0,
  'with no email');

select * from finish();
rollback;
