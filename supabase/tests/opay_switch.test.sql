-- The OPay switch (20261223140000): off by default, read and changed only by the server's and operators' secret key,
-- and every change recorded with who, when and why. It changes nothing else in the payment settings.
begin;
select no_plan();

-- ---------------------------------------------------------------------------
-- Off after the migration, and never empty.
-- ---------------------------------------------------------------------------
select is((select opay_enabled from private.payment_policy), false, 'OPay is off after the migration');
select is((select column_default || ',' || is_nullable from information_schema.columns
  where table_schema = 'private' and table_name = 'payment_policy' and column_name = 'opay_enabled'),
  'false,NO', 'the switch defaults to off and is never empty');

-- ---------------------------------------------------------------------------
-- Who can reach it: the secret key only, and only through the three functions.
-- ---------------------------------------------------------------------------
select ok(has_function_privilege('service_role', f, 'EXECUTE') and not has_function_privilege('authenticated', f, 'EXECUTE')
  and not has_function_privilege('anon', f, 'EXECUTE'), 'service role only: ' || f)
  from unnest(array['public.opay_enabled()', 'public.admin_opay_status()', 'public.admin_set_opay(boolean,text,text)']) f;
select is((select count(*)::int from unnest(array['anon', 'authenticated', 'service_role']) r,
    unnest(array['SELECT', 'INSERT', 'UPDATE']) p
    where has_column_privilege(r, 'private.payment_policy'::text, 'opay_enabled'::text, p)),
  0, 'no API role reads or writes the column itself');

set local role authenticated;
select throws_ok($$select public.opay_enabled()$$, '42501', null, 'a student cannot read the switch');
select throws_ok($$select public.admin_opay_status()$$, '42501', null, 'or its history');
select throws_ok($$select public.admin_set_opay(true, 'Student', 'let me pay with OPay')$$, '42501', null, 'or change it');
select throws_ok($$select opay_enabled from private.payment_policy$$, '42501', null, 'or read the setting''s table');
select throws_ok($$update private.payment_policy set opay_enabled = true where singleton$$, '42501', null, 'or write to it');
reset role;
set local role anon;
select throws_ok($$select public.opay_enabled()$$, '42501', null, 'a signed-out visitor cannot read the switch');
select throws_ok($$select public.admin_opay_status()$$, '42501', null, 'or its history');
select throws_ok($$select public.admin_set_opay(true, 'Visitor', 'let me pay with OPay')$$, '42501', null, 'or change it');
reset role;
select is((select opay_enabled from private.payment_policy), false, 'it is still off');

-- ---------------------------------------------------------------------------
-- The operator path: on, unchanged, off; each real change recorded once.
-- ---------------------------------------------------------------------------
create temporary table policy_before as
  select to_jsonb(p) - 'opay_enabled' - 'updated_at' - 'updated_by' as settings from private.payment_policy p;

set local role service_role;
select is(public.opay_enabled(), false, 'the server reads off');
select is(public.admin_opay_status(), '{"opay_enabled": false, "last_change": null}'::jsonb, 'off, and never changed');
select throws_ok($$select public.admin_set_opay(true, '', 'test site check')$$, '22023', null, 'a change needs an operator');
select throws_ok($$select public.admin_set_opay(true, 'Ops', '')$$, '22023', null, 'and a reason');
select throws_ok($$select public.admin_set_opay(null, 'Ops', 'test site check')$$, '22023', null, 'and a state');
select is(public.opay_enabled(), false, 'a refused change leaves it off');
select is(public.admin_set_opay(false, 'Ops', 'already off'), '{"state": "unchanged", "opay_enabled": false}'::jsonb,
  'switching off what is off changes nothing');
select is(public.admin_set_opay(true, 'Ops', 'test site check'), '{"state": "changed", "opay_enabled": true}'::jsonb,
  'an operator switches OPay on');
select is(public.opay_enabled(), true, 'and the server reads it at once');
select is(public.admin_set_opay(true, 'Ops', 'again'), '{"state": "unchanged", "opay_enabled": true}'::jsonb,
  'switching it on again changes nothing');
select is(public.admin_opay_status() -> 'last_change' ->> 'by', 'operator:Ops', 'the status names who changed it');
select is((public.admin_opay_status() -> 'last_change' ->> 'at')::timestamptz, now(), 'and when');
select is(public.admin_set_opay(false, 'Second operator', 'end of the check'),
  '{"state": "changed", "opay_enabled": false}'::jsonb, 'an operator switches it off');
select is(public.opay_enabled(), false, 'and the server reads that at once');
select is(public.admin_opay_status() -> 'last_change' ->> 'by', 'operator:Second operator', 'the status names the latest change');
reset role;

select is((select jsonb_agg(jsonb_build_array(event, actor, detail) order by id) from private.entitlement_events
    where event in ('payment.opay-on', 'payment.opay-off')),
  '[["payment.opay-on", "operator:Ops", {"reason": "test site check"}],
    ["payment.opay-off", "operator:Second operator", {"reason": "end of the check"}]]'::jsonb,
  'each change is recorded once, with who and why; refused and repeated ones are not');
select is((select updated_by from private.payment_policy), 'operator:Second operator', 'the settings row names the last operator');
select is((select to_jsonb(p) - 'opay_enabled' - 'updated_at' - 'updated_by' from private.payment_policy p),
  (select settings from policy_before), 'no other payment setting changed');

select * from finish();
rollback;
