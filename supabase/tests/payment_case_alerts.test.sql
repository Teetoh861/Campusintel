-- Payment case alerts (20261225130000): one alert for each payment recorded without a plan (unfulfilled, a duplicate, an
-- extra payment or the wrong amount) or overpaid, queued by the reconcile job from what is already recorded. A normal
-- payment and one from before the release queue nothing, repeating the job adds nothing, the alert holds ids only, and
-- queueing writes to no payment table. An older app's claim is never given one: it gets refund alerts only, and payment
-- alerts ahead of them never hold them up. No provider is called: the provider ids are fixtures.
begin;
select no_plan();

-- The running First Semester began 100 days ago; nothing else is in the calendar (as payments.test.sql).
delete from private.academic_term_extensions;
delete from private.academic_terms where session_label <> '2026/2027';
update private.academic_terms set resumes_on = (now() at time zone 'Africa/Lagos')::date - 100;
select public.admin_set_sales_open(true,'Ops','payment case alerts test');

create function pg_temp.u(n int) returns uuid language sql immutable as
  $$select ('bb100000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid$$;
create function pg_temp.s(n int) returns uuid language sql immutable as
  $$select ('bb200000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid$$;
create function pg_temp.student(n int) returns void language plpgsql as $$begin
  insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,
    raw_user_meta_data,created_at,updated_at) values('00000000-0000-0000-0000-000000000000',pg_temp.u(n),
    'authenticated','authenticated','private-student-'||n||'@example.test','fixture-only',now(),'{}','{}',now(),now());
  insert into auth.sessions(id,user_id,created_at,updated_at) values(pg_temp.s(n),pg_temp.u(n),now(),now());
  update public.profiles set first_name='PrivateName',department_id='10000000-0000-4000-8000-000000000002',
    academic_level_id='20000000-0000-4000-8000-000000000002',academic_period_id='30000000-0000-4000-8000-000000000001'
    where id=pg_temp.u(n);
end$$;
-- An order for a Standard · Semester plan (NGN 4,000); another return path makes another order.
create function pg_temp.buy(n int, path text default '/access') returns uuid language sql as
  $$select (public.create_payment_order(pg_temp.s(n),'standard_semester',
    (select revision from public.profiles where id=pg_temp.u(n)),gen_random_uuid(),path,'fake')->'order'->>'id')::uuid$$;
-- A bank transfer Bachs asked NGN 4,060 for: the price and its fee.
create function pg_temp.pay(o uuid, pay text, amount bigint default 406000, status text default 'succeeded')
  returns text language sql as
  $$select public.fulfil_payment(o,'fake',pay,status,amount,'NGN','bank_transfer',clock_timestamp(),'webhook','test',
    406000)->>'outcome'$$;
create function pg_temp.kinds(o uuid) returns text[] language sql stable as
  $$select coalesce(array_agg(kind order by kind),'{}') from private.payment_alerts where order_id=o$$;
-- Everything the payment path keeps, to show that queueing writes none of it.
create function pg_temp.payment_tables() returns text language sql stable as $$
  select md5(coalesce((select jsonb_agg(to_jsonb(o) order by o.id) from private.payment_orders o)::text,'')
    ||coalesce((select jsonb_agg(to_jsonb(f) order by f.id) from private.payment_fulfilments f)::text,'')
    ||coalesce((select jsonb_agg(to_jsonb(e) order by e.id) from private.payment_events e)::text,'')
    ||coalesce((select jsonb_agg(to_jsonb(r) order by r.id) from private.payment_refunds r)::text,'')
    ||coalesce((select jsonb_agg(to_jsonb(g) order by g.id) from public.entitlement_grants g)::text,''))$$;

-- ---------------------------------------------------------------------------
-- The boundary: the server's only, and nothing on the payment tables.
-- ---------------------------------------------------------------------------
select ok(has_function_privilege('service_role','public.queue_payment_case_alerts()','EXECUTE')
  and not has_function_privilege('authenticated','public.queue_payment_case_alerts()','EXECUTE')
  and not has_function_privilege('anon','public.queue_payment_case_alerts()','EXECUTE'),'service role only');
select ok(has_function_privilege('service_role',f,'EXECUTE') and not has_function_privilege('authenticated',f,'EXECUTE')
  and not has_function_privilege('anon',f,'EXECUTE'),'service role only: '||f) from unnest(array[
  'public.claim_payment_alerts(integer,uuid)','public.claim_payment_alerts(integer,uuid,text[])']) f;
select is((select array_agg(pronargdefaults::int order by pronargs) from pg_proc
    where oid in ('public.claim_payment_alerts(integer,uuid)'::regprocedure,
      'public.claim_payment_alerts(integer,uuid,text[])'::regprocedure)),array[0,0],
  'neither claim has a default, so a call can only mean one of them');
select is((select count(*)::int from unnest(array['anon','authenticated','service_role']) r,
    unnest(array['SELECT','INSERT','UPDATE','DELETE']) p
    where has_table_privilege(r,'private.payment_case_alerts_start',p)),0,'no API role reads or writes the start');
select ok((select relrowsecurity from pg_class where oid='private.payment_case_alerts_start'::regclass),
  'RLS is on for the start');
select is((select count(*)::int from private.payment_case_alerts_start),1,'one start, set by the migration');
select is((select count(*)::int from pg_trigger where not tgisinternal
    and tgrelid in ('private.payment_orders'::regclass,'private.payment_fulfilments'::regclass)),0,
  'no trigger on the order or payment tables');
select ok(pg_get_functiondef(f::regprocedure) !~ 'payment_alert','never queues an alert: '||f) from unnest(array[
  'public.fulfil_payment(uuid,text,text,text,bigint,text,text,timestamptz,text,text,bigint)',
  'public.record_payment_event(text,text,text,uuid,text)','public.record_payment_outcome(uuid,text,text,text)']) f;

-- ---------------------------------------------------------------------------
-- The payments: a normal one, each case, one for less than the price, and a case from before the release.
-- ---------------------------------------------------------------------------
select is(public.queue_payment_case_alerts(),0,'nothing recorded, nothing queued');
select pg_temp.student(n) from generate_series(1,8) n;
create temporary table paid as select
  pg_temp.buy(1) as normal, pg_temp.buy(2) as unfulfilled, pg_temp.buy(3) as overpaid, pg_temp.buy(4) as first_order,
  pg_temp.buy(4,'/courses') as duplicate, pg_temp.buy(5) as extra, pg_temp.buy(6) as short, pg_temp.buy(7) as older,
  pg_temp.buy(8) as accepted;
select is(pg_temp.pay(normal,'pay_1'),'fulfilled','a normal payment, Bachs'' fee included') from paid;
update private.payment_orders set user_id=null where id=(select unfulfilled from paid);
select is(pg_temp.pay(unfulfilled,'pay_2'),'unfulfilled','paid after the account was deleted') from paid;
select is(pg_temp.pay(overpaid,'pay_3',500000,'overpaid'),'fulfilled','more than Bachs asked for: the plan is given')
  from paid;
select is(pg_temp.pay(first_order,'pay_4a'),'fulfilled','the first of two orders for the semester') from paid;
select is(pg_temp.pay(duplicate,'pay_4b'),'paid-duplicate','the second') from paid;
select is(pg_temp.pay(extra,'pay_5a'),'fulfilled','an order paid once') from paid;
select is(pg_temp.pay(extra,'pay_5b'),'extra-payment','and again') from paid;
select is(pg_temp.pay(short,'pay_6',100000,'accepted'),'amount-mismatch','less than the price') from paid;
select is(pg_temp.pay(accepted,'pay_8',406000,'accepted'),'fulfilled','accepted at exactly what Bachs asked for') from paid;
select is(pg_temp.pay(older,'pay_7',500000,'overpaid'),'fulfilled','overpaid, before the release') from paid;
update private.payment_fulfilments set created_at=(select starts_at from private.payment_case_alerts_start)-interval '1 second'
  where order_id=(select older from paid);
create temporary table before_queue as select pg_temp.payment_tables() as t;

-- ---------------------------------------------------------------------------
-- One alert per case, and none for anything else.
-- ---------------------------------------------------------------------------
select is(public.queue_payment_case_alerts(),5,'one alert for each of the five cases');
select is(pg_temp.kinds(unfulfilled),array['payment-unfulfilled'],'paid with no plan possible') from paid;
select is(pg_temp.kinds(overpaid),array['payment-overpaid'],'overpaid') from paid;
select is(pg_temp.kinds(duplicate),array['payment-duplicate'],'the second order for the semester') from paid;
select is(pg_temp.kinds(extra),array['payment-extra'],'the extra payment, not the first one') from paid;
select is(pg_temp.kinds(short),array['payment-amount-mismatch'],'less than the price') from paid;
select is(pg_temp.kinds(normal),'{}'::text[],'none for a normal payment: the fee is no overpayment') from paid;
select is(pg_temp.kinds(accepted),'{}'::text[],'none for an accepted payment of what was asked') from paid;
select is(pg_temp.kinds(first_order),'{}'::text[],'none for the order that gave the plan') from paid;
select is(pg_temp.kinds(older),'{}'::text[],'none for a case from before the release') from paid;
select ok((public.admin_payments_health()->'overpaid_excess_due') @> jsonb_build_array(jsonb_build_object('order_id',older)),
  'the older case is still listed by payments-health') from paid;
select ok((public.admin_payments_health()->'needs_support') @> jsonb_build_array(jsonb_build_object('order_id',short)),
  'and so is the payment below the price, alerted or not') from paid;
select is((select alert_key from private.payment_alerts where order_id=(select extra from paid)),
  'payment-extra:'||(select id from private.payment_fulfilments where provider_payment_id='pay_5b'),
  'the key is the kind and the payment');

-- ---------------------------------------------------------------------------
-- Re-runs add nothing: at once, after a send, and after the payment has been refunded.
-- ---------------------------------------------------------------------------
select is(public.queue_payment_case_alerts(),0,'a second run adds none');

-- An app from before this release claims with two arguments, named as the API sends them. The payment alerts were queued
-- first, so without the kinds they would come first.
select is((select count(*)::int from public.claim_payment_alerts(p_limit=>20,
  p_lease_token=>'00000000-0000-4000-8000-00000000c000')),0,'an older claim is given no payment alert');
select private.queue_payment_alert(k,'older-app',(select normal from paid),null)
  from unnest(array['refund-failed','refund-needs-person','refund-conflict']) k;
select ok((select max(created_at) from private.payment_alerts where kind like 'payment-%')
  < (select min(created_at) from private.payment_alerts where kind like 'refund-%'),'the payment alerts are ahead in the queue');
select ok((select kind like 'refund-%' from public.claim_payment_alerts(p_limit=>1,
  p_lease_token=>'00000000-0000-4000-8000-00000000c002')),'an older app claiming one gets a refund alert, not held up');
select is((select array_agg(kind order by kind) from (select kind from private.payment_alerts
    where lease_token='00000000-0000-4000-8000-00000000c002' union all select kind from public.claim_payment_alerts(
      p_limit=>20,p_lease_token=>'00000000-0000-4000-8000-00000000c003')) x),
  array['refund-conflict','refund-failed','refund-needs-person'],'and in all, every refund alert and nothing else');
select ok((select bool_and(attempts=0 and lease_token is null) from private.payment_alerts where kind like 'payment-%'),
  'the payment alerts are untouched, waiting for an app that can read them');

-- This app names the kinds it can read.
select throws_ok($$select * from public.claim_payment_alerts(1,gen_random_uuid(),null)$$,'22023',null,'kinds are required');
select throws_ok($$select * from public.claim_payment_alerts(1,gen_random_uuid(),'{}')$$,'22023',null,'at least one');
select throws_ok($$select * from public.claim_payment_alerts(0,gen_random_uuid(),'{refund-failed}')$$,'22023',null,
  'the limits are the same');
select is((select count(*)::int from public.claim_payment_alerts(20,gen_random_uuid(),'{payment-later}')),0,
  'a kind this database does not know matches nothing');
create temporary table claimed as
  select * from public.claim_payment_alerts(20,'00000000-0000-4000-8000-00000000c001',array['refund-failed',
    'refund-needs-person','refund-conflict','payment-unfulfilled','payment-duplicate','payment-extra','payment-overpaid',
    'payment-amount-mismatch']);
select is((select array_agg(kind order by kind) from claimed),array['payment-amount-mismatch','payment-duplicate',
  'payment-extra','payment-overpaid','payment-unfulfilled'],'the job claims all five; the refund alerts are still leased');
select ok((select bool_and(public.finish_payment_alert(alert_id,'00000000-0000-4000-8000-00000000c001',true)->>'state'='sent')
  from claimed),'and marks them sent');
select is(public.queue_payment_case_alerts(),0,'none after they are sent');
select is((select pg_temp.payment_tables()),(select t from before_queue),
  'queueing and sending change no payment, order, event, refund or plan');
select is(public.refund_order(duplicate,'duplicate',gen_random_uuid(),array[repeat('a',64)],'Ops','second order',
  clock_timestamp())->>'state','refund-pending','the duplicate is being refunded') from paid;
select is(public.queue_payment_case_alerts(),0,'none after a refund');
select is((select count(*)::int from private.payment_alerts where kind like 'payment-%'),5,'five alerts in all');
-- The unique key holds whatever the job reads.
select throws_ok($$insert into private.payment_alerts(alert_key,kind,order_id)
  select alert_key,kind,order_id from private.payment_alerts where kind='payment-overpaid'$$,'23505',null,
  'a case can never have two alerts');

-- ---------------------------------------------------------------------------
-- Ids only: no name, email, amount, bank detail or Bachs' words.
-- ---------------------------------------------------------------------------
-- Without its random ids and its times, whose digits could match an amount by chance, a row has nothing left to match.
select ok((select bool_and(regexp_replace((to_jsonb(a)-'created_at'-'next_try_at'-'lease_until'-'sent_at')::text,
    '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}','','g')
    !~* '(private|name|@|[0-9]{4}|kobo|pay_|bachs|transfer)')
  from private.payment_alerts a),'no personal data, amount or payment id in an alert row');
select ok((select bool_and(refund_id is null) from private.payment_alerts where kind like 'payment-%'),
  'a payment case names no refund');
select is((select array_agg(attname::text order by attnum) from pg_attribute
    where attrelid='private.payment_alerts'::regclass and attnum>0 and not attisdropped),
  array['id','alert_key','kind','order_id','refund_id','created_at','attempts','next_try_at','lease_token','lease_until',
    'sent_at','last_error'],'the alerts table gained no column');
select throws_ok($$insert into private.payment_alerts(alert_key,kind,order_id) values
  ('payment-short:1','payment-short',(select normal from paid))$$,'23514',null,'no other kind');

select * from finish();
rollback;
