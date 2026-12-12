-- Promo codes (20261212120000): LEGACY500 takes NGN 500 off any paid plan for Accounting students, once per account,
-- until an operator switches it off. Orders with and without a code, each refusal (another department included, at the
-- check and at order creation), replays and reuse, a switch-off after an order was made, the use recorded at fulfilment
-- (never for a duplicate, once per account even after a refund), a department change between ordering and paying,
-- refunds of the discounted price, the student's check of a code, the operator switch and report, and the
-- deny-by-default boundary. The provider is never called (fake ids only).
begin;
select no_plan();

-- The running First Semester began 100 days ago; nothing else is in the calendar. Sales are open.
delete from private.academic_term_extensions;
delete from private.academic_terms where session_label <> '2026/2027';
update private.academic_terms set resumes_on = (now() at time zone 'Africa/Lagos')::date - 100;
update private.payment_policy set sales_open = true where singleton;

create function pg_temp.u(n int) returns uuid language sql immutable as
  $$select ('b7600000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid$$;
create function pg_temp.s(n int) returns uuid language sql immutable as
  $$select ('b7700000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid$$;
create function pg_temp.req(n int) returns uuid language sql immutable as
  $$select ('b7800000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid$$;
-- Departments by key, as the migration finds Accounting.
create function pg_temp.dept(k text) returns uuid language sql stable as $$select id from public.departments where key=k$$;
-- A student, in Accounting unless another department is named.
create function pg_temp.student(n int, k text default 'accounting') returns void language plpgsql as $$begin
  insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,
    raw_user_meta_data,created_at,updated_at) values('00000000-0000-0000-0000-000000000000',pg_temp.u(n),
    'authenticated','authenticated','promo-'||n||'@example.test','fixture-only',now(),'{}','{}',now(),now());
  insert into auth.sessions(id,user_id,created_at,updated_at) values(pg_temp.s(n),pg_temp.u(n),now(),now());
  update public.profiles set first_name='Ada',department_id=pg_temp.dept(k),
    academic_level_id='20000000-0000-4000-8000-000000000002',academic_period_id='30000000-0000-4000-8000-000000000001'
    where id=pg_temp.u(n);
end$$;
create function pg_temp.rev(n int) returns bigint language sql stable as
  $$select revision from public.profiles where id=pg_temp.u(n)$$;
-- create_payment_order as the checkout calls it. Without a code it is the call the app made before this change.
create function pg_temp.buy(n int, plan text, req uuid, code text default null) returns jsonb language sql as
  $$select case when code is null then public.create_payment_order(pg_temp.s(n),plan,pg_temp.rev(n),req,'/access','fake')
    else public.create_payment_order(pg_temp.s(n),plan,pg_temp.rev(n),req,'/access','fake',code) end$$;
create function pg_temp.oid(j jsonb) returns uuid language sql immutable as $$select (j->'order'->>'id')::uuid$$;
create function pg_temp.attach(o uuid) returns jsonb language sql as
  $$select public.attach_payment_checkout(o,'fake','chk_'||replace(o::text,'-',''),
    'https://checkout.example.test/c/'||o,clock_timestamp()+interval '1 hour')$$;
-- A succeeded bank transfer of what Bachs asked for: the order amount and its 1.5% fee, unless an amount is given.
create function pg_temp.pay(o uuid, amount bigint default null) returns jsonb language sql as
  $$select public.fulfil_payment(o,'fake','ch_'||replace(o::text,'-',''),'succeeded',x.paid,'NGN','bank_transfer',
    clock_timestamp(),'webhook','test',x.paid)
  from (select coalesce(amount,(amount_kobo*1.015)::bigint) paid from private.payment_orders where id=o) x$$;
create function pg_temp.order_row(o uuid) returns private.payment_orders language sql stable as
  $$select * from private.payment_orders where id=o$$;
create function pg_temp.uses(n int) returns int language sql stable as
  $$select count(*)::int from private.promo_code_uses where user_id=pg_temp.u(n)$$;
create function pg_temp.orders(n int) returns int language sql stable as
  $$select count(*)::int from private.payment_orders where user_id=pg_temp.u(n)$$;
create function pg_temp.ids(n int) returns text[] language sql immutable as
  $$select array[encode(sha256(('promo-identity-'||n)::bytea),'hex')]$$;
create function pg_temp.refund(o uuid, cls text, req uuid, n int) returns jsonb language sql as
  $$select public.refund_order(o,cls,req,pg_temp.ids(n),'Ops','student asked',clock_timestamp())$$;
create function pg_temp.claims(n int) returns text language sql as
  $$select set_config('request.jwt.claims',json_build_object('sub',pg_temp.u(n),'session_id',pg_temp.s(n),
    'role','authenticated')::text,true)$$;

-- ---------------------------------------------------------------------------
-- The seeded code and the boundary: no API role reads or writes the promo tables, and a student checks a code through
-- promo_code_quote only.
-- ---------------------------------------------------------------------------
select is((select jsonb_agg(jsonb_build_array(code,discount_kobo,plan_keys,active,department_id=pg_temp.dept('accounting')))
    from private.promo_codes),
  '[["LEGACY500",50000,["standard_semester","standard_session","plus_semester","plus_session"],true,true]]'::jsonb,
  'LEGACY500 is seeded on: NGN 500 off all four plans, for Accounting only (found by its department key)');
select is((select count(*)::int from unnest(array['private.promo_codes','private.promo_code_uses']) t,
    unnest(array['anon','authenticated','service_role']) r, unnest(array['SELECT','INSERT','UPDATE','DELETE']) p
    where has_table_privilege(r,t,p)),0,'no API role reads or writes the promo tables');
select ok((select bool_and(relrowsecurity) from pg_class where oid in ('private.promo_codes'::regclass,
  'private.promo_code_uses'::regclass)),'RLS is on for both promo tables');
select ok(has_function_privilege('authenticated','public.promo_code_quote(text,text)','EXECUTE')
  and not has_function_privilege('anon','public.promo_code_quote(text,text)','EXECUTE')
  and not has_function_privilege('service_role','public.promo_code_quote(text,text)','EXECUTE'),
  'a student checks a code through promo_code_quote; anon cannot');
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and has_function_privilege('authenticated',p.oid,'EXECUTE') and p.proname ~ 'promo'),1,
  'promo_code_quote is the only promo function a student can call');
select ok(has_function_privilege('service_role',f,'EXECUTE') and not has_function_privilege('authenticated',f,'EXECUTE')
  and not has_function_privilege('anon',f,'EXECUTE'),'service role only: '||f) from unnest(array[
  'public.create_payment_order(uuid,text,bigint,uuid,text,text,text)','public.admin_set_promo_code(text,boolean,text,text)',
  'public.admin_promo_code_uses(text)']) f;
select ok(not has_function_privilege(r,f,'EXECUTE'),'private helper closed to '||r||': '||f)
  from unnest(array['anon','authenticated','service_role']) r, unnest(array[
  'private.promo_code_offer(uuid,text,text,integer,uuid)','private.promo_code_uses_guard()']) f;
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname='create_payment_order'),1,'one create_payment_order: the old signature is gone');
select ok(exists(select 1 from pg_indexes where indexname=i),'unique key exists: '||i) from unnest(array[
  'promo_code_uses_once','promo_code_uses_order_id_key']) i;

-- ---------------------------------------------------------------------------
-- Orders with a code: the catalogue price less the discount, and the code, discount and price kept on the order.
-- ---------------------------------------------------------------------------
select pg_temp.student(1);
create temporary table b1 as select pg_temp.buy(1,'standard_semester',pg_temp.req(1),' legacy500 ') a;
select is((select a->>'state' from b1),'created','a promo order is created');
select is((select jsonb_build_array(o.amount_kobo,o.list_price_kobo,o.promo_discount_kobo,o.promo_code)
    from b1, pg_temp.order_row(pg_temp.oid(b1.a)) o),'[350000,400000,50000,"LEGACY500"]'::jsonb,
  'the code, trimmed and in capitals, takes NGN 500 off the catalogue price: the order asks for NGN 3,500');
select is((select (a->'order'->>'amount_kobo')::int from b1),350000,'the checkout starts for the discounted amount');
select is((select detail - 'expires_at' - 'request_id' - 'term_id' from private.payment_events
    where order_id=(select pg_temp.oid(a) from b1) and event='order.created'),
  '{"plan":"standard_semester","amount_kobo":350000,"currency":"NGN","promo_code":"LEGACY500","discount_kobo":50000,"list_price_kobo":400000}'::jsonb,
  'its creation records the code, the discount and the catalogue price');
select is((select jsonb_build_array(r->>'state',pg_temp.oid(r)=(select pg_temp.oid(a) from b1))
    from (select pg_temp.buy(1,'standard_semester',pg_temp.req(1),'LEGACY500') r) x),'["existing",true]'::jsonb,
  'the same request with the same code is the same order');
select is(pg_temp.buy(1,'standard_semester',pg_temp.req(1))->>'state','request-conflict',
  'the same request without the code is a conflict');
select is(pg_temp.buy(1,'standard_semester',pg_temp.req(1),'OTHER500')->>'state','request-conflict','and with another code');
select is(pg_temp.oid(pg_temp.buy(1,'standard_semester',pg_temp.req(2),'LEGACY500')),(select pg_temp.oid(a) from b1),
  'another request with the code reuses the open promo order');
create temporary table b1full as select pg_temp.buy(1,'standard_semester',pg_temp.req(3)) a;
select is((select jsonb_build_array(a->>'state',(a->'order'->>'amount_kobo')::int,pg_temp.oid(a)<>(select pg_temp.oid(a) from b1))
    from b1full),'["created",400000,true]'::jsonb,
  'a request without the code gets its own order at the catalogue price, never the promo order');
select is(pg_temp.oid(pg_temp.buy(1,'standard_semester',pg_temp.req(4),'LEGACY500')),(select pg_temp.oid(a) from b1),
  'and the code still reuses the promo order, not the full-price one');

select pg_temp.student(2);
select is((select jsonb_agg(jsonb_build_array(p,(pg_temp.buy(2,p,gen_random_uuid(),'LEGACY500')->'order'->>'amount_kobo')::int)
    order by p) from unnest(array['plus_semester','plus_session','standard_semester','standard_session']) p),
  '[["plus_semester",550000],["plus_session",1050000],["standard_semester",350000],["standard_session",650000]]'::jsonb,
  'NGN 500 off every plan');
create temporary table b2full as select pg_temp.oid(pg_temp.buy(2,'standard_semester',gen_random_uuid())) id;
select is((select jsonb_build_array(o.amount_kobo,o.list_price_kobo,o.promo_discount_kobo,o.promo_code)
    from b2full, pg_temp.order_row(b2full.id) o),'[400000,null,null,null]'::jsonb,
  'an order without a code is as before: the catalogue price and no promo columns');
select ok(not exists(select 1 from private.payment_events where order_id=(select id from b2full)
    and detail ?| array['promo_code','discount_kobo','list_price_kobo']),'and its creation event is as before');

-- ---------------------------------------------------------------------------
-- Refusals: an unknown, ended, used or other-plan code refuses the order and creates nothing.
-- ---------------------------------------------------------------------------
select pg_temp.student(3);
select is(jsonb_build_array(pg_temp.buy(3,'standard_semester',pg_temp.req(31),'NOPE500')->>'state',
    pg_temp.buy(3,'standard_semester',pg_temp.req(32),'LEGACY-500')->>'state',
    pg_temp.buy(3,'standard_semester',pg_temp.req(33),'LEG')->>'state'),
  '["promo-invalid","promo-invalid","promo-invalid"]'::jsonb,'an unknown or misspelt code refuses the order');
select is(pg_temp.orders(3),0,'and creates nothing');
select throws_ok($$select pg_temp.buy(3,'standard_semester',gen_random_uuid(),repeat('A',65))$$,'22023',null,
  'a code longer than any code is not a request the checkout sends');
insert into private.promo_codes(code,discount_kobo,plan_keys,updated_by) values
  ('PLUSONLY',50000,array['plus_semester','plus_session'],'test'),
  ('ALMOSTFREE',399950,array['standard_semester','standard_session','plus_semester','plus_session'],'test');
select is(jsonb_build_array(pg_temp.buy(3,'standard_semester',gen_random_uuid(),'PLUSONLY')->>'state',
    pg_temp.buy(3,'standard_semester',gen_random_uuid(),'ALMOSTFREE')->>'state'),
  '["promo-not-for-plan","promo-not-for-plan"]'::jsonb,
  'a code narrowed to other plans, or one that would leave less than NGN 1 to pay, refuses the order');
select is(pg_temp.orders(3),0,'still nothing created');
select is((pg_temp.buy(3,'plus_semester',gen_random_uuid(),'PLUSONLY')->'order'->>'amount_kobo')::int,550000,
  'a narrowed code works on its own plans');

-- ---------------------------------------------------------------------------
-- Accounting only: the department on the student's own profile decides, at the check and at order creation.
-- ---------------------------------------------------------------------------
select pg_temp.student(20,'business-administration');
select pg_temp.claims(20);
set local role authenticated;
select is(public.promo_code_quote('standard_semester','LEGACY500'),'{"state":"not-for-department","department":"Accounting"}'::jsonb,
  'the check tells a Business Administration student the code is for Accounting');
reset role;
select is(pg_temp.buy(20,'standard_semester',pg_temp.req(201),'LEGACY500')->>'state','promo-not-for-department',
  'and order creation refuses them');
select is(pg_temp.buy(20,'plus_session',pg_temp.req(202),' legacy500 ')->>'state','promo-not-for-department','on any plan');
select is(pg_temp.orders(20),0,'nothing is created');
select is((pg_temp.buy(20,'plus_semester',gen_random_uuid(),'PLUSONLY')->'order'->>'amount_kobo')::int,550000,
  'a code without a department applies to every student');
select is((pg_temp.buy(20,'standard_semester',gen_random_uuid())->'order'->>'amount_kobo')::int,400000,
  'and the full price stays open to them');
select pg_temp.student(22);
update public.profiles set department_id=null,academic_level_id=null,academic_period_id=null where id=pg_temp.u(22);
select pg_temp.claims(22);
set local role authenticated;
select is(public.promo_code_quote('standard_semester','LEGACY500')->>'state','not-for-department',
  'a profile with no department is refused too');
reset role;

-- Switched off: new orders are refused; an order made before keeps its price.
select is(public.admin_set_promo_code('legacy500',false,'Ops','promo period over'),
  '{"state":"changed","code":"LEGACY500","active":false}'::jsonb,'an operator switches the code off');
select is(pg_temp.buy(3,'standard_semester',gen_random_uuid(),'LEGACY500')->>'state','promo-ended',
  'an ended code refuses new orders');
select is((select amount_kobo from pg_temp.order_row((select pg_temp.oid(a) from b1))),350000,
  'an order made before the switch-off keeps its price');
select is(pg_temp.buy(1,'standard_semester',pg_temp.req(1),'LEGACY500')->>'state','existing',
  'a replay of its request still returns it');
select is(pg_temp.buy(1,'standard_semester',pg_temp.req(5),'LEGACY500')->>'state','promo-ended',
  'but a new request with the code is refused, though that order is still open');
select is(public.admin_set_promo_code('LEGACY500',true,'Ops','test continues')->>'active','true','switched on again');

-- ---------------------------------------------------------------------------
-- Fulfilment records the use, once per account.
-- ---------------------------------------------------------------------------
select pg_temp.attach((select pg_temp.oid(a) from b1));
create temporary table f1 as select pg_temp.pay((select pg_temp.oid(a) from b1)) r;
select is((select jsonb_build_array(r->>'outcome',r->'flags') from f1),'["fulfilled",[]]'::jsonb,
  'NGN 3,500 and Bachs'' fee grant the plan, with no flag');
select is((select jsonb_build_array(u.code,u.order_id=(select pg_temp.oid(a) from b1),u.user_id=pg_temp.u(1),u.plan_key,
    u.department_id=pg_temp.dept('accounting'),u.academic_level_id,u.list_price_kobo,u.discount_kobo,u.amount_kobo,
    u.used_at is not null)
  from private.promo_code_uses u where u.user_id=pg_temp.u(1)),
  '["LEGACY500",true,true,"standard_semester",true,"20000000-0000-4000-8000-000000000002",400000,50000,350000,true]'::jsonb,
  'one use: the code, the order, the plan, the department and level it was granted for, the prices and the time');
select is(pg_temp.buy(1,'plus_semester',gen_random_uuid(),'NOPE500')->>'state','already-paid',
  'a paid student hears that the semester is paid before anything about a code');

-- A standard refund returns the discounted price, keeping Bachs' fee; the use stays spent.
select is((select jsonb_build_array(r->>'state',(r->>'amount_kobo')::int,(r->>'payment_amount_kobo')::int)
    from (select pg_temp.refund((select pg_temp.oid(a) from b1),'standard',pg_temp.req(6),1) r) x),
  '["refund-pending",350000,355250]'::jsonb,'a standard refund returns the NGN 3,500 paid for the plan, not the fee');
select is(pg_temp.uses(1),1,'the use stays recorded after the refund');
select is(pg_temp.buy(1,'standard_semester',gen_random_uuid(),'LEGACY500')->>'state','promo-used',
  'the account cannot use the code again');
select is(pg_temp.buy(1,'plus_session',gen_random_uuid(),'LEGACY500')->>'state','promo-used','on any plan');

-- Two promo orders made before either was paid: the second is a duplicate and spends nothing.
select pg_temp.student(4);
create temporary table d4 as select pg_temp.oid(pg_temp.buy(4,'standard_semester',pg_temp.req(41),'LEGACY500')) a,
  pg_temp.oid(pg_temp.buy(4,'plus_semester',pg_temp.req(42),'LEGACY500')) b;
select pg_temp.attach(a), pg_temp.attach(b) from d4;
select is((select pg_temp.pay(a)->>'outcome' from d4),'fulfilled','the first promo order is paid');
select is((select pg_temp.pay(b)->>'outcome' from d4),'paid-duplicate','the second is a duplicate, refunded in full');
select is(pg_temp.uses(4),1,'one use: a duplicate never spends the code');
select is((select flags from pg_temp.order_row((select b from d4))),'{}'::text[],'and carries no promo flag');

-- The second paid only after the first was refunded: its plan is granted, and support sees promo-reused.
select pg_temp.student(5);
create temporary table d5 as select pg_temp.oid(pg_temp.buy(5,'standard_semester',pg_temp.req(51),'LEGACY500')) a,
  pg_temp.oid(pg_temp.buy(5,'plus_semester',pg_temp.req(52),'LEGACY500')) b;
select pg_temp.attach(a), pg_temp.attach(b) from d5;
select is((select pg_temp.pay(a)->>'outcome' from d5),'fulfilled','a first promo order is paid');
select is((select jsonb_build_array(r->>'state',(r->>'amount_kobo')::int)
    from (select pg_temp.refund(a,'our-fault',pg_temp.req(53),5) r from d5) x),'["refund-pending",355250]'::jsonb,
  'an our-fault refund returns everything paid, fee included, and ends the plan');
create temporary table f5 as select pg_temp.pay(b) r from d5;
select is((select jsonb_build_array(r->>'outcome',r->'flags') from f5),'["fulfilled",["promo-reused"]]'::jsonb,
  'a second promo order paid after that refund still grants its plan (the student paid what we asked), flagged');
select is(pg_temp.uses(5),1,'no second use is recorded');
select is((select flags from pg_temp.order_row((select b from d5))),'{promo-reused}'::text[],'the order carries the flag');
select ok(exists(select 1 from jsonb_array_elements(public.admin_payments_health()->'needs_support') e
    where e->>'order_id'=(select b::text from d5)),'and payments health lists it for support');

-- Paying less than the discounted price grants nothing and spends nothing; an order without a code records no use.
select pg_temp.student(6);
create temporary table d6 as select pg_temp.oid(pg_temp.buy(6,'standard_semester',pg_temp.req(61),'LEGACY500')) a;
select pg_temp.attach(a) from d6;
select is((select pg_temp.pay(a,349999)->>'outcome' from d6),'amount-mismatch','less than NGN 3,500 is a mismatch');
select is(pg_temp.uses(6),0,'and spends no use');
select pg_temp.student(7);
create temporary table d7 as select pg_temp.oid(pg_temp.buy(7,'standard_semester',pg_temp.req(71))) a;
select pg_temp.attach(a) from d7;
select is((select pg_temp.pay(a)->>'outcome' from d7),'fulfilled','a full-price order is paid as before');
select is(pg_temp.uses(7),0,'and records no use');

-- The student's department changes between ordering and paying (their selection is still open): the order keeps the
-- price decided when it was made and is paid; the plan is granted for the new department, flagged for support; the use
-- is recorded with that department, so the report leaves it out (below).
select pg_temp.student(21);
create temporary table d21 as select pg_temp.oid(pg_temp.buy(21,'standard_semester',pg_temp.req(211),'LEGACY500')) a;
select pg_temp.attach(a) from d21;
update public.profiles set department_id=pg_temp.dept('business-administration') where id=pg_temp.u(21);
create temporary table f21 as select pg_temp.pay(a) r from d21;
select is((select jsonb_build_array(r->>'outcome',r->'flags') from f21),'["fulfilled",["selection-changed"]]'::jsonb,
  'paying an order made before a department change still grants the plan, flagged selection-changed');
select is((select amount_kobo from pg_temp.order_row((select a from d21))),350000,'at the price decided when it was made');
select is((select jsonb_build_array(count(*),bool_and(department_id=pg_temp.dept('business-administration')))
    from private.promo_code_uses where user_id=pg_temp.u(21)),'[1,true]'::jsonb,
  'the code is used, recorded with the department the plan was granted for');
select ok(exists(select 1 from jsonb_array_elements(public.admin_payments_health()->'needs_support') e
    where e->>'order_id'=(select a::text from d21)),'payments health lists it for support');

-- ---------------------------------------------------------------------------
-- The confirm screen: a student checks their code for a plan, through their live session only.
-- ---------------------------------------------------------------------------
select pg_temp.student(8);
select pg_temp.claims(8);
set local role authenticated;
select is(public.promo_code_quote('standard_semester',' legacy500 '),
  '{"state":"valid","code":"LEGACY500","discount_kobo":50000,"list_price_kobo":400000,"amount_kobo":350000}'::jsonb,
  'a valid code: NGN 500 off NGN 4,000');
select is(public.promo_code_quote('plus_session','LEGACY500')->>'amount_kobo','1050000','on every plan');
select is(public.promo_code_quote('standard_semester','NOPE500'),'{"state":"invalid"}'::jsonb,'an unknown code');
select is(public.promo_code_quote('standard_semester',null),'{"state":"invalid"}'::jsonb,'no code');
select is(public.promo_code_quote('standard_semester','PLUSONLY'),'{"state":"not-for-plan"}'::jsonb,
  'a code for other plans');
select is(public.promo_code_quote('gold','LEGACY500'),'{"state":"not-for-plan"}'::jsonb,'a plan that is not sold');
select throws_ok($$select count(*) from private.promo_codes$$,'42501',null,'no direct read of the codes');
select throws_ok($$select count(*) from private.promo_code_uses$$,'42501',null,'or of their uses');
select throws_ok($$select public.admin_set_promo_code('LEGACY500',false,'Student','trying it')$$,'42501',null,
  'a student cannot switch a code');
select throws_ok($$select public.create_payment_order(gen_random_uuid(),'standard_semester',1,gen_random_uuid(),null,'fake',
  'LEGACY500')$$,'42501',null,'or create an order directly');
reset role;
select pg_temp.claims(1);
set local role authenticated;
select is(public.promo_code_quote('standard_semester','LEGACY500'),'{"state":"used"}'::jsonb,
  'an account that has used the code is told so');
reset role;
select public.admin_set_promo_code('LEGACY500',false,'Ops','quote test');
select pg_temp.claims(8);
set local role authenticated;
select is(public.promo_code_quote('standard_semester','LEGACY500'),'{"state":"ended"}'::jsonb,'an ended code');
reset role;
select public.admin_set_promo_code('LEGACY500',true,'Ops','quote test done');
update auth.sessions set not_after=clock_timestamp() where id=pg_temp.s(8);
select pg_temp.claims(8);
set local role authenticated;
select throws_ok($$select public.promo_code_quote('standard_semester','LEGACY500')$$,'42501',null,
  'only through a live session');
reset role;

-- ---------------------------------------------------------------------------
-- Operators: the audited switch, and the report of paid uses with no student id, name or email.
-- ---------------------------------------------------------------------------
select is(public.admin_set_promo_code('LEGACY500',true,'Ops','no change'),
  '{"state":"unchanged","code":"LEGACY500","active":true}'::jsonb,'switching to the same state changes nothing');
select is(public.admin_set_promo_code('NOPE500',false,'Ops','typo test'),'{"state":"not-found"}'::jsonb,
  'an unknown code is not found');
select throws_ok($$select public.admin_set_promo_code('LEGACY500',false,'Ops','')$$,'22023',null,'a reason is required');
select throws_ok($$select public.admin_set_promo_code('LEGACY500',null,'Ops','no state given')$$,'22023',null,
  'and on or off');
select is((select jsonb_agg(jsonb_build_array(event,actor,detail) order by id) from private.entitlement_events
    where event like 'payment.promo-%' and detail->>'reason' in ('promo period over','test continues')),
  '[["payment.promo-off","operator:Ops",{"reason":"promo period over","code":"LEGACY500"}],["payment.promo-on","operator:Ops",{"reason":"test continues","code":"LEGACY500"}]]'::jsonb,
  'each switch is audited with the operator and the reason');
select is((select updated_by from private.promo_codes where code='LEGACY500'),'operator:Ops','the code names who last switched it');

create temporary table rep as select public.admin_promo_code_uses(' legacy500 ') r;
select is((select jsonb_build_array(r->>'state',r->>'code',r->'active',r->'discount_kobo',r->>'department') from rep),
  '["ok","LEGACY500",true,50000,"Accounting"]'::jsonb,'the report names the code, its setting and its department');
select is((select (r->>'use_count')::int from rep),(select count(*)::int from private.promo_code_uses
    where code='LEGACY500' and department_id=pg_temp.dept('accounting')),
  'and counts every paid use in Accounting');
select ok((select bool_and(e->>'department'='Accounting') from rep, jsonb_array_elements(r->'uses') e),
  'every reported use is an Accounting one');
select is((select jsonb_agg(e - 'order_id') from rep, jsonb_array_elements(r->'other_department_orders') e),
  '[{"plan":"standard_semester","department":"Business Administration","status":"paid"}]'::jsonb,
  'the use paid after a department change is left out and listed apart for support');
select ok(not exists(select 1 from rep, jsonb_array_elements(r->'uses') e where e->>'order_id'=(select a::text from d21)),
  'and is not among the reported uses');
select is((select e - 'order_id' - 'used_at' from rep, jsonb_array_elements(r->'uses') e
    where e->>'order_id'=(select pg_temp.oid(a)::text from b1)),
  jsonb_build_object('plan','standard_semester','department','Accounting','level',
    (select display_name from public.academic_levels where id='20000000-0000-4000-8000-000000000002'),
    'list_price_kobo',400000,'discount_kobo',50000,'amount_kobo',350000,'order_status','refund-pending'),
  'each use: plan, department, level, prices and the order''s status now, refunds included');
select ok((select position('@' in r::text)=0 and r::text !~ 'user_id|first_name|Ada'
    and not exists(select 1 from generate_series(1,30) n where position(pg_temp.u(n)::text in r::text)>0) from rep),
  'no student id, name or email in the report');
select is((select jsonb_path_query_array(r->'reused_orders','$[*].order_id') from rep),
  jsonb_build_array((select b::text from d5)),'orders paid with the code after a refund are listed for support');
select is(public.admin_promo_code_uses('NOPE500'),'{"state":"not-found"}'::jsonb,'an unknown code has no report');

-- ---------------------------------------------------------------------------
-- Uses are append-only; deleting an account keeps its use for the report and clears the link.
-- ---------------------------------------------------------------------------
select throws_ok($$update private.promo_code_uses set amount_kobo=amount_kobo where user_id=pg_temp.u(1)$$,'42501',null,
  'a use cannot be changed');
select throws_ok($$delete from private.promo_code_uses where user_id=pg_temp.u(1)$$,'42501',null,'or deleted');
select throws_ok($$update private.promo_code_uses set user_id=null where user_id=pg_temp.u(1)$$,'42501',null,
  'or unlinked from a live account');
select lives_ok($$delete from auth.users where id=pg_temp.u(4)$$,'a student with a promo use can be deleted');
select is((select jsonb_build_array(count(*),count(user_id)) from private.promo_code_uses where order_id=(select a from d4)),
  '[1,0]'::jsonb,'the use stays for the report, with the account link cleared');

-- ---------------------------------------------------------------------------
-- The order's promo columns go together, its flags stay a closed list, and the event check takes the new keys only.
-- ---------------------------------------------------------------------------
select throws_ok($$update private.payment_orders set promo_code='LEGACY500' where id=(select id from b2full)$$,'23514',null,
  'a code alone, without its discount and catalogue price, is refused');
select throws_ok($$update private.payment_orders set amount_kobo=amount_kobo+1 where id=(select a from d6)$$,'23514',null,
  'a promo order''s amount is always the catalogue price less the discount');
select throws_ok($$update private.payment_orders set flags=array['promo-misused'] where id=(select b from d5)$$,'23514',null,
  'flags stay a closed list');
select ok(private.payment_detail_ok('{"promo_code":"LEGACY500","discount_kobo":50000,"list_price_kobo":400000}'),
  'the order event''s promo keys pass the event check');
select ok(not private.payment_detail_ok('{"promo_owner":"LEGACY500"}'),'other keys still do not');
select ok((select bool_and(private.payment_detail_ok(detail)) from private.payment_events),'every recorded event passes');

select * from finish();
rollback;
