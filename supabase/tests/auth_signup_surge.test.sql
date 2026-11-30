-- Sign-up surge windows: raised network allowances for sign-up, confirmation and sign-in only while a window is on.
begin;
select no_plan();

select ok(not has_function_privilege('authenticated', 'public.admin_set_auth_surge(timestamptz,timestamptz,text,text)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.admin_set_auth_surge(timestamptz,timestamptz,text,text)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.admin_end_auth_surge(text,text)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.admin_auth_surge_status()', 'EXECUTE'), 'students cannot set, end or read windows');
select ok(has_function_privilege('service_role', 'public.admin_set_auth_surge(timestamptz,timestamptz,text,text)', 'EXECUTE')
  and has_function_privilege('service_role', 'public.admin_end_auth_surge(text,text)', 'EXECUTE')
  and has_function_privilege('service_role', 'public.admin_auth_surge_status()', 'EXECUTE'), 'the operator''s secret key manages windows');
select ok((select relrowsecurity from pg_class where oid = 'private.auth_surge_windows'::regclass)
  and not has_table_privilege('service_role', 'private.auth_surge_windows', 'SELECT')
  and not has_table_privilege('authenticated', 'private.auth_surge_windows', 'SELECT'), 'windows are private');
select ok(not has_function_privilege('service_role', 'private.auth_surge_active(timestamptz)', 'EXECUTE'), 'the window check is private');

-- No window: a network that has used its 20 sign-ups this hour is refused.
insert into public.auth_rate_limit_events(action, kind, bucket) select 'REGISTER', 'origin', repeat('9', 64) from generate_series(1, 20);
set local role service_role;
select ok(not public.consume_auth_rate_limit('REGISTER', repeat('a', 64), repeat('9', 64), 3, 3600, 20, 3600),
  'without a window the network allowance stays 20 sign-ups an hour');
select throws_ok($$ select public.admin_set_auth_surge(clock_timestamp(), clock_timestamp() + interval '13 hours', 'EST', 'Too long') $$,
  '22023', null, 'a window lasts at most 12 hours');
select throws_ok($$ select public.admin_set_auth_surge(clock_timestamp() - interval '2 hours', clock_timestamp() - interval '1 hour', 'EST', 'Past window') $$,
  '22023', null, 'a window cannot be set in the past');
select throws_ok($$ select public.admin_set_auth_surge(clock_timestamp(), clock_timestamp() + interval '1 hour', 'EST', '') $$,
  '22023', null, 'a window needs a reason');
select is((public.admin_set_auth_surge(clock_timestamp() - interval '1 minute', clock_timestamp() + interval '6 hours', 'EST',
  'Orientation sign-up check')->>'active_now')::boolean, true, 'an operator sets a window that is on now');
select ok(public.consume_auth_rate_limit('REGISTER', repeat('b', 64), repeat('9', 64), 3, 3600, 20, 3600),
  'during the window the same network signs up a 21st student');
reset role;
insert into public.auth_rate_limit_events(action, kind, bucket) select 'REGISTER', 'origin', repeat('9', 64) from generate_series(1, 579);
set local role service_role;
select ok(not public.consume_auth_rate_limit('REGISTER', repeat('c', 64), repeat('9', 64), 3, 3600, 20, 3600),
  'the raised allowance of 600 sign-ups an hour is still a limit');
select ok(public.consume_auth_rate_limit('REGISTER', repeat('d', 64), repeat('8', 64), 3, 3600, 20, 3600)
  and public.consume_auth_rate_limit('REGISTER', repeat('d', 64), repeat('8', 64), 3, 3600, 20, 3600)
  and public.consume_auth_rate_limit('REGISTER', repeat('d', 64), repeat('8', 64), 3, 3600, 20, 3600)
  and not public.consume_auth_rate_limit('REGISTER', repeat('d', 64), repeat('8', 64), 3, 3600, 20, 3600),
  'one email still gets 3 sign-up attempts an hour during the window');
select throws_ok($$ select public.consume_auth_rate_limit('REGISTER', repeat('e', 64), repeat('8', 64), 3, 3600, 600, 3600) $$,
  '22023', null, 'the app cannot send a raised allowance itself');
reset role;
-- Sign-in 300 per 5 minutes, confirmation 400 per 15 minutes, resend 300 per hour; recovery is never raised.
insert into public.auth_rate_limit_events(action, kind, bucket) select 'LOGIN', 'origin', repeat('7', 64) from generate_series(1, 299);
insert into public.auth_rate_limit_events(action, kind, bucket) select 'CONFIRM_EMAIL', 'origin', repeat('6', 64) from generate_series(1, 399);
insert into public.auth_rate_limit_events(action, kind, bucket) select 'RESEND_CONFIRMATION', 'origin', repeat('5', 64) from generate_series(1, 299);
insert into public.auth_rate_limit_events(action, kind, bucket) select 'PASSWORD_RESET_REQUEST', 'origin', repeat('4', 64) from generate_series(1, 20);
set local role service_role;
select ok(public.consume_auth_rate_limit('LOGIN', repeat('f', 64), repeat('7', 64), 20, 900, 30, 300)
  and not public.consume_auth_rate_limit('LOGIN', repeat('f', 64), repeat('7', 64), 20, 900, 30, 300),
  'sign-in: the 300th attempt in 5 minutes from one network is allowed and the 301st refused');
select ok(public.consume_auth_rate_limit('CONFIRM_EMAIL', repeat('f', 64), repeat('6', 64), 5, 900, 20, 900)
  and not public.consume_auth_rate_limit('CONFIRM_EMAIL', repeat('f', 64), repeat('6', 64), 5, 900, 20, 900),
  'confirmation: 400 codes in 15 minutes from one network');
select ok(public.consume_auth_rate_limit('RESEND_CONFIRMATION', repeat('f', 64), repeat('5', 64), 3, 3600, 20, 3600)
  and not public.consume_auth_rate_limit('RESEND_CONFIRMATION', repeat('f', 64), repeat('5', 64), 3, 3600, 20, 3600),
  'resend: 300 an hour from one network');
select ok(not public.consume_auth_rate_limit('PASSWORD_RESET_REQUEST', repeat('f', 64), repeat('4', 64), 3, 3600, 20, 3600),
  'password recovery keeps its normal allowance during the window');
select is(jsonb_array_length(public.admin_auth_surge_status()->'windows'), 1, 'the status lists the window');
select is((public.admin_end_auth_surge('EST', 'Orientation is over')->>'windows_ended')::integer, 1, 'the operator ends the window early');
select ok(not public.consume_auth_rate_limit('LOGIN', repeat('1', 64), repeat('7', 64), 20, 900, 30, 300),
  'after the window the normal sign-in allowance applies again');
select is((public.admin_auth_surge_status()->>'active_now')::boolean, false, 'no window is on');
-- A window set for later is not on yet, and ending it before it starts means it never opens.
select is((public.admin_set_auth_surge(clock_timestamp() + interval '1 day', clock_timestamp() + interval '1 day 6 hours', 'EST',
  'Rehearsal day')->>'active_now')::boolean, false, 'a future window is not on yet');
select ok(not public.consume_auth_rate_limit('LOGIN', repeat('2', 64), repeat('7', 64), 20, 900, 30, 300),
  'before a future window the normal allowance applies');
select is((public.admin_end_auth_surge('EST', 'Rehearsal cancelled')->>'windows_ended')::integer, 1, 'a future window can be cancelled');
reset role;
select ok(not private.auth_surge_active(clock_timestamp() + interval '1 day 1 hour'), 'a cancelled window never opens');

select * from finish();
rollback;
