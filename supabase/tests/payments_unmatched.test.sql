-- Payments at Bachs our records don't account for (20261226055628): the switch is off; the daily run holds a lease, reads
-- its pages in order and is complete only when it reached the end of the window; every payment with money on a page is in
-- our records or is a case, once, with one alert; nothing here records a payment or gives a plan; no personal data can
-- be stored; and a case is closed once, by a person, with a reason. No provider is called: the payments are fixtures.
begin;
select no_plan();

-- The running First Semester began 100 days ago; nothing else is in the calendar (as payments.test.sql).
delete from private.academic_term_extensions;
delete from private.academic_terms where session_label <> '2026/2027';
update private.academic_terms set resumes_on = (now() at time zone 'Africa/Lagos')::date - 100;
select public.admin_set_sales_open(true,'Ops','unmatched payments test');

create function pg_temp.u(n int) returns uuid language sql immutable as
  $$select ('bc100000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid$$;
create function pg_temp.lease(n int) returns uuid language sql immutable as
  $$select ('bc300000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid$$;
-- An order for a Standard · Semester plan (NGN 4,000), open until it is paid.
create function pg_temp.buy(n int) returns uuid language plpgsql as $$
declare s uuid := ('bc200000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid;
begin
  insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,
    raw_user_meta_data,created_at,updated_at) values('00000000-0000-0000-0000-000000000000',pg_temp.u(n),
    'authenticated','authenticated','private-student-'||n||'@example.test','fixture-only',now(),'{}','{}',now(),now());
  insert into auth.sessions(id,user_id,created_at,updated_at) values(s,pg_temp.u(n),now(),now());
  update public.profiles set first_name='PrivateName',department_id='10000000-0000-4000-8000-000000000002',
    academic_level_id='20000000-0000-4000-8000-000000000002',academic_period_id='30000000-0000-4000-8000-000000000001'
    where id=pg_temp.u(n);
  return (public.create_payment_order(s,'standard_semester',(select revision from public.profiles where id=pg_temp.u(n)),
    gen_random_uuid(),'/access','fake')->'order'->>'id')::uuid;
end$$;
create function pg_temp.fulfil(o uuid, pay text) returns text language sql as
  $$select public.fulfil_payment(o,'fake',pay,'succeeded',406000,'NGN','bank_transfer',clock_timestamp(),'webhook','test',
    406000)->>'outcome'$$;
-- A payment as Bachs lists it, reduced to what is kept.
create function pg_temp.p(id text, ref uuid default null, status text default 'succeeded', amount bigint default 406000,
  ago interval default interval '2 hours') returns jsonb language sql stable as
  $$select jsonb_build_object('payment_id',id,'reference',ref,'checkout_id','chk_'||id,'status',status,'amount_kobo',amount,
    'currency','NGN','method','ngn_bank_transfer','created_at',now()-ago,'completed_at',now()-ago)$$;
create function pg_temp.today() returns date language sql stable as $$select (now() at time zone 'Africa/Lagos')::date$$;
-- Lagos clock time today, or another day: the check decides the day by it.
create function pg_temp.at(t text, days int default 0) returns timestamptz language sql stable as
  $$select ((pg_temp.today()+days)+t::time) at time zone 'Africa/Lagos'$$;
create function pg_temp.claim(l int, t text default '09:00', days int default 0) returns jsonb language sql as
  $$select private.claim_payment_day_check_at(pg_temp.lease(l),pg_temp.at(t,days))$$;
create function pg_temp.page(l int, n int, more boolean, rows jsonb, days int default 0) returns jsonb language sql as
  $$select public.record_payment_day_page(pg_temp.today()+days,pg_temp.lease(l),'fake',n,more,rows)$$;
create function pg_temp.finish(l int, err text default null, days int default 0) returns jsonb language sql as
  $$select public.finish_payment_day_check(pg_temp.today()+days,pg_temp.lease(l),err)$$;
create function pg_temp.kase(pay text, k text default null) returns private.payments_unmatched language sql stable as
  $$select * from private.payments_unmatched where provider_payment_id=pay and (k is null or kind=k)$$;
create function pg_temp.close(pay text, res text, ref text default null, last4 text default null, actor text default 'EST',
  reason text default 'checked in Bachs') returns jsonb language sql as
  $$select public.admin_close_unmatched_payment((pg_temp.kase(pay)).id,res,ref,last4,actor,reason)$$;
-- Everything a plan or a payment is made of, to show that the check writes none of it.
create function pg_temp.payment_tables() returns text language sql stable as $$
  select md5(coalesce((select jsonb_agg(to_jsonb(o) order by o.id) from private.payment_orders o)::text,'')
    ||coalesce((select jsonb_agg(to_jsonb(f) order by f.id) from private.payment_fulfilments f)::text,'')
    ||coalesce((select jsonb_agg(to_jsonb(e) order by e.id) from private.payment_events e)::text,'')
    ||coalesce((select jsonb_agg(to_jsonb(r) order by r.id) from private.payment_refunds r)::text,'')
    ||coalesce((select jsonb_agg(to_jsonb(g) order by g.id) from public.entitlement_grants g)::text,''))$$;

-- ---------------------------------------------------------------------------
-- The boundary: no API role reaches a table; only the secret key reaches a function.
-- ---------------------------------------------------------------------------
select is((select count(*)::int from unnest(array['private.payment_day_check_settings','private.payment_day_checks',
    'private.payments_unmatched']) t, unnest(array['anon','authenticated','service_role']) r,
    unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE']) p where has_table_privilege(r,t,p)),0,
  'no API role reads or writes the cases, the runs or the switch');
select ok(relrowsecurity,'RLS is on: '||relname) from pg_class where oid in ('private.payment_day_check_settings'::regclass,
  'private.payment_day_checks'::regclass,'private.payments_unmatched'::regclass);
create temporary table fns as select unnest(array['public.claim_payment_day_check(uuid)',
  'public.record_payment_day_page(date,uuid,text,integer,boolean,jsonb)','public.finish_payment_day_check(date,uuid,text)',
  'public.admin_unmatched_payments(text)','public.admin_close_unmatched_payment(uuid,text,text,text,text,text)']) as f;
select ok(has_function_privilege('service_role',f,'EXECUTE') and not has_function_privilege('authenticated',f,'EXECUTE')
  and not has_function_privilege('anon',f,'EXECUTE'),'service role only: '||f) from fns;
select ok(not has_function_privilege(r,f,'EXECUTE'),'private helper closed to '||r||': '||f)
  from unnest(array['anon','authenticated','service_role']) r, unnest(array[
  'private.claim_payment_day_check_at(uuid,timestamptz)','private.unmatched_payment_recorded(private.payments_unmatched)',
  'private.payment_day_checks_guard()','private.payments_unmatched_guard()']) f;
set local role authenticated;
select throws_ok($$select public.admin_unmatched_payments('open')$$,'42501',null,'a student cannot list the cases');
select throws_ok($$select public.admin_close_unmatched_payment(gen_random_uuid(),'nothing-due',null,null,'Me','mine now')$$,
  '42501',null,'or close one');
reset role;

-- ---------------------------------------------------------------------------
-- Switched off: no day is claimed, no page is taken, and the list says so.
-- ---------------------------------------------------------------------------
select is((select enabled from private.payment_day_check_settings),false,'off after the migration');
select is((select count(*)::int from pg_proc p where p.prosrc ~* 'update\s+private\.payment_day_check_settings'),0,
  'nothing released here can switch it on');
select is(pg_temp.claim(1),'{"state":"off"}'::jsonb,'off: no day is claimed');
select is(public.claim_payment_day_check(pg_temp.lease(1)),'{"state":"off"}'::jsonb,'nor through the function the app calls');
select is(pg_temp.page(1,1,false,jsonb_build_array(pg_temp.p('pay_off'))),'{"state":"off"}'::jsonb,'no page is taken');
select is((select count(*)::int from private.payment_day_checks)+(select count(*)::int from private.payments_unmatched),0,
  'and nothing is stored');
select is(public.admin_unmatched_payments('open'),
  '{"daily_check":"off","last_complete_day":null,"open_cases":0,"open":[]}'::jsonb,'the list says the check is off');
update private.payment_day_check_settings set enabled=true where singleton;

-- ---------------------------------------------------------------------------
-- The run: one a day from 07:00 Lagos, one holder at a time, pages in order.
-- ---------------------------------------------------------------------------
select is(pg_temp.claim(1,'06:59'),'{"state":"not-due"}'::jsonb,'not before 07:00 in Lagos');
select is(pg_temp.claim(1,'07:00')->>'state','claimed','from 07:00');
select is((select window_from from private.payment_day_checks where day=pg_temp.today()),pg_temp.at('07:00')-interval '30 days',
  'it reads 30 days back');
select is(pg_temp.claim(2)->>'state','busy','a second run at the same time is turned away');
select is(pg_temp.page(2,1,false,'[]')->>'state','lease-lost','and can record nothing');
select is(pg_temp.finish(2)->>'state','lease-lost','or finish');
select is(pg_temp.page(1,2,true,jsonb_build_array(pg_temp.p('pay_early'))),
  '{"state":"out-of-order","next_page":1}'::jsonb,'a page out of order is refused');
select is((pg_temp.kase('pay_early')).id,null,'and stores nothing');

-- ---------------------------------------------------------------------------
-- What is accepted: ids, amounts, states and times. Anything else refuses the whole page.
-- ---------------------------------------------------------------------------
select throws_ok(format($$select pg_temp.page(1,1,true,jsonb_build_array(pg_temp.p('pay_ok'),pg_temp.p('pay_pii')||%L::jsonb))$$,
  extra),'22023','A payment on the page has a field that is not kept','refused: '||extra) from unnest(array[
  '{"customer_name":"PrivateName"}','{"customer_email":"ada@example.test"}','{"description":"rent"}',
  '{"payment_method_details":{"sender_account_number":"0123456789"}}']) extra;
select throws_ok(format($$select pg_temp.page(1,1,true,jsonb_build_array(pg_temp.p('pay_ok')||%L::jsonb))$$,bad),'22023',
  'Invalid payment on the page','refused: '||bad) from unnest(array['{"payment_id":null}','{"payment_id":"ada@example.test"}',
  '{"status":"Ada Obi"}','{"amount_kobo":-1}','{"currency":"naira"}','{"method":"Ada Obi"}','{"created_at":null}',
  '{"checkout_id":"a b"}']) bad;
select throws_ok($$select pg_temp.page(1,1,true,'[]')$$,'22023',null,'more to come, but nothing on the page');
select throws_ok($$select pg_temp.page(1,1,true,'{}')$$,'22023',null,'not a list');
select throws_ok($$select pg_temp.page(1,1,false,(select jsonb_agg(pg_temp.p('pay_'||g)) from generate_series(1,101) g))$$,
  '22023',null,'more than a page');
select is((select count(*)::int from private.payments_unmatched),0,'a refused page stores none of its payments');
select is((select pages from private.payment_day_checks),0,'and does not count as read');

-- ---------------------------------------------------------------------------
-- Comparing: matched, or one case and one alert, and nothing on the payment side changes.
-- ---------------------------------------------------------------------------
create temporary table o as select pg_temp.buy(1) as paid, pg_temp.buy(2) as open_order, pg_temp.buy(3) as grown;
select is(pg_temp.fulfil(paid,'pay_paid'),'fulfilled','a payment we recorded') from o;
select is(pg_temp.fulfil(grown,'pay_grown'),'fulfilled','and one Bachs will show more for') from o;
create temporary table before_check as select pg_temp.payment_tables() as t,
  (select count(*)::int from public.entitlement_grants) as grants;
select is(pg_temp.page(1,1,true,jsonb_build_array(
    pg_temp.p('pay_paid',paid),pg_temp.p('pay_second',paid),pg_temp.p('pay_late',open_order),
    pg_temp.p('pay_grown',grown,'overpaid',812000),pg_temp.p('pay_noref'),pg_temp.p('pay_unknownref',gen_random_uuid()),
    pg_temp.p('pay_short',null,'underpaid',1000),pg_temp.p('pay_part',null,'partially_refunded'),
    pg_temp.p('pay_unread',open_order,'accepted',null))),
  '{"state":"recorded","read":9,"matched":1,"unmatched":8,"new_cases":8,"reached_end":false}'::jsonb,
  'one is in our records; the other eight are cases') from o;
select is((select jsonb_object_agg(provider_payment_id,kind) from private.payments_unmatched),
  '{"pay_second":"not-recorded","pay_late":"not-recorded","pay_grown":"amount-changed","pay_noref":"no-order",
    "pay_unknownref":"no-order","pay_short":"no-order","pay_part":"no-order","pay_unread":"not-recorded"}'::jsonb,
  'each of the kind it is');
select ok((pg_temp.kase('pay_second')).order_id=paid and (pg_temp.kase('pay_unknownref')).order_id is null,
  'an order is kept only when it is one of ours') from o;
select is(array[(pg_temp.kase('pay_grown')).recorded_kobo,(pg_temp.kase('pay_grown')).amount_kobo],array[406000,812000]::bigint[],
  'what we recorded, and what Bachs shows now');
-- Every other state, on a second page, with a payment from before the window.
select is(pg_temp.page(1,2,true,(select jsonb_agg(pg_temp.p('pay_'||s,null,s)) from unnest(array['created','open',
    'incomplete','failed','expired','cancelled','refunded','auto_refunded']) s)
    ||pg_temp.p('pay_slow',null,'processing',null,interval '25 hours')
    ||pg_temp.p('pay_fresh',null,'processing',null,interval '23 hours')
    ||pg_temp.p('pay_new_word',null,'on_hold')||pg_temp.p('pay_old',null,'failed',null,interval '31 days')),
  '{"state":"recorded","read":12,"matched":0,"unmatched":2,"new_cases":2,"reached_end":true}'::jsonb,
  'no money is no case; the page went past the window');
select is((select jsonb_object_agg(provider_payment_id,kind) from private.payments_unmatched where found_on=pg_temp.today()
    and kind in ('stuck','unknown-status')),'{"pay_new_word":"unknown-status","pay_slow":"stuck"}'::jsonb,
  'stuck for over a day, and a status we do not know, are cases');
select is((select count(*)::int from private.payment_alerts a join private.payments_unmatched u
  on a.alert_key='payment-unmatched:'||u.id where a.kind='payment-unmatched' and a.order_id is null),10,
  'one alert for each of the ten cases');
select is((select count(*)::int from private.payment_alerts),10,'and no other alert');
select is(pg_temp.payment_tables(),(select t from before_check),'no order, payment, event, refund or plan changed');
select is((select count(*)::int from public.entitlement_grants),(select grants from before_check),'and no plan was given');
select ok(prosrc !~* '(fulfil_payment|entitlement_grants|(insert\s+into|update|delete\s+from)\s+private\.payment_(orders|fulfilments|refunds|events))',
  'never writes a payment or a plan: '||proname) from pg_proc where oid in (select f::regprocedure from fns)
  or oid='private.claim_payment_day_check_at(uuid,timestamptz)'::regprocedure;

-- No app is handed an alert it can't read: not one from before this release, and not today's, which names its kinds.
select is((select count(*)::int from public.claim_payment_alerts(20,gen_random_uuid())),0,'an older app is given none');
select is((select count(*)::int from public.claim_payment_alerts(20,gen_random_uuid(),array['refund-failed',
  'refund-needs-person','refund-conflict','payment-unfulfilled','payment-duplicate','payment-extra','payment-overpaid',
  'payment-amount-mismatch'])),0,'and neither is today''s');
select throws_ok($$insert into private.payment_alerts(alert_key,kind) values('refund-failed:x','refund-failed')$$,'23514',null,
  'every other alert still names its order');

-- ---------------------------------------------------------------------------
-- Finishing: complete only after the whole window; then the day is closed for good.
-- ---------------------------------------------------------------------------
select is(pg_temp.finish(1),'{"state":"complete","pages":2,"read":21,"matched":1,"unmatched":10}'::jsonb,'the day is complete');
select is(pg_temp.finish(1)->>'state','lease-lost','once');
select is(pg_temp.claim(2,'23:00')->>'state','done','no other run takes the day');
select is(pg_temp.page(1,3,false,'[]')->>'state','lease-lost','and no page is added');
select throws_ok($$update private.payment_day_checks set matched=0 where day=pg_temp.today()$$,'42501',null,
  'a complete day never changes');
select throws_ok($$delete from private.payment_day_checks$$,'42501',null,'and is never removed');
select throws_ok($$truncate private.payment_day_checks cascade$$,'42501',null,'even all at once');

-- Tomorrow: the same payments again, half read, failed, and started again.
select is(pg_temp.claim(3,'07:30',1)->>'state','claimed','the next day is a new check');
select is(pg_temp.page(3,1,true,jsonb_build_array(pg_temp.p('pay_noref'),pg_temp.p('pay_noref'),pg_temp.p('pay_paid',paid)),1),
  '{"state":"recorded","read":3,"matched":1,"unmatched":2,"new_cases":0,"reached_end":false}'::jsonb,
  'a payment seen again adds no case') from o;
select is((select count(*)::int from private.payment_alerts),10,'and no alert');
select is(pg_temp.finish(3,null,1)->>'state','incomplete','a check that stopped before the end is not complete');
select is((select array[last_error,completed_at::text] from private.payment_day_checks where day=pg_temp.today()+1),
  array['window-not-read',null],'and says why');
select is(public.admin_unmatched_payments('open')->>'last_complete_day',pg_temp.today()::text,
  'the last complete day is still today');
select throws_ok($$update private.payment_day_checks set completed_at=now(),last_error=null where day=pg_temp.today()+1$$,
  '23514',null,'the table itself refuses a complete day that did not reach the end');
select is(pg_temp.claim(4,'08:30',1)->>'state','claimed','a later run starts it again');
select is((select array[attempts,pages,payments_read] from private.payment_day_checks where day=pg_temp.today()+1),
  array[2,0,0],'from the first page');
select is(pg_temp.page(4,1,false,'[]',1)->>'reached_end','true','an empty list is a whole one');
select is(pg_temp.finish(4,'bachs-429',1)->>'state','incomplete','a run that reports an error is not complete');
select throws_ok($$select pg_temp.finish(4,'Bachs said: slow down',1)$$,'22023',null,'an error is a short code');
-- A run that died: its lease ends, another takes the day, and the first can do no more.
select is(pg_temp.claim(5,'09:30',1)->>'state','claimed','claimed again');
update private.payment_day_checks set lease_until=clock_timestamp()-interval '1 second' where day=pg_temp.today()+1;
select is(pg_temp.page(5,1,false,'[]',1)->>'state','lease-lost','an expired lease records nothing');
select is(pg_temp.claim(6,'10:30',1)->>'state','claimed','another run takes over');
select is(pg_temp.finish(5,null,1)->>'state','lease-lost','the first lost it');
-- More money on a payment already reported is a new case, open or closed.
select is(pg_temp.page(6,1,false,jsonb_build_array(pg_temp.p('pay_grown',grown,'overpaid',1218000)),1)->>'new_cases','1',
  'more again is another case') from o;

-- ---------------------------------------------------------------------------
-- Closing: a name, a reason, and for money we returned, our reference and the last four digits.
-- ---------------------------------------------------------------------------
select throws_ok(format('select pg_temp.close(''pay_noref'',%s)',args),'22023',null,why) from (values
  ($$'nothing-due',null,null,' '$$,'a name is required'),
  ($$'nothing-due',null,null,null$$,'even an empty one'),
  ($$'nothing-due',null,null,'EST','no'$$,'a reason is required'),
  ($$'nothing-due',null,null,'EST',null$$,'always'),
  ($$'nothing-due',null,null,'EST','ada@example.test paid'$$,'no email address in the reason'),
  ($$'nothing-due',null,null,'EST','sent from 0123456789'$$,'no account number either'),
  ($$'nothing-due',null,null,'est@example.test'$$,'or an email address as the name'),
  ($$'refunded'$$,'four ways only'),($$null$$,'one is required'),
  ($$'returned'$$,'returned needs both'),($$'returned','GTB-1'$$,'the digits'),($$'returned',null,'0123'$$,'and the reference'),
  ($$'returned',' ','0123'$$,'a real one'),($$'returned','GTB-1','123'$$,'four digits'),
  ($$'returned','GTB-1','0123456789'$$,'never the whole number'),
  ($$'nothing-due','GTB-1'$$,'only returned takes a reference'),($$'matched',null,'0123'$$,'or digits')) x(args,why);
select is((pg_temp.kase('pay_noref')).closed_at,null,'none of these closed it');
select is(public.admin_close_unmatched_payment(gen_random_uuid(),'nothing-due',null,null,'EST','checked in Bachs'),
  '{"state":"not-found"}'::jsonb,'a case that does not exist');

select is(pg_temp.close('pay_noref','returned',' GTB-20261226-01 ','0123')->>'state','closed','returned, with both');
select is((select array[resolution,closed_by,close_reason,manual_reference,manual_account_last4] from private.payments_unmatched
  where provider_payment_id='pay_noref'),array['returned','EST','checked in Bachs','GTB-20261226-01','0123'],'and kept');
create temporary table closed as select pg_temp.kase('pay_noref') as c;
select is(pg_temp.close('pay_noref','returned','GTB-20261226-01','0123','Someone else','closing it again')
  -'closed_at'-'case_id','{"state":"unchanged","closed_as":"returned","closed_by":"EST"}'::jsonb,
  'closing it twice the same way answers with the first closing');
select is(pg_temp.close('pay_noref','returned','GTB-20261226-02','0123')->>'state','already-closed','another reference is refused');
select is(pg_temp.close('pay_noref','nothing-due')->>'state','already-closed','and so is another way');
select ok(pg_temp.kase('pay_noref') is not distinct from (select c from closed),'neither changed anything');
select is((select count(*)::int from private.entitlement_events where event='payment.unmatched-closed'),1,'audited once');
select ok((select actor='operator:EST' and detail->>'closed_as'='returned' and detail::text !~ '(GTB|0123)'
  from private.entitlement_events where event='payment.unmatched-closed'),'by whom and how, without the reference or digits');

select is(pg_temp.close('pay_late','matched')->>'state','not-recorded','matched needs the payment in our records');
select is((select e->>'recorded_now' from jsonb_array_elements(public.admin_unmatched_payments('open')->'open') e
  where e->>'provider_payment_id'='pay_late'),'false','the list says so');
select is(pg_temp.fulfil(open_order,'pay_late'),'fulfilled','the usual path records it') from o;
select is((select e->>'recorded_now' from jsonb_array_elements(public.admin_unmatched_payments('open')->'open') e
  where e->>'provider_payment_id'='pay_late'),'true','now it is there');
select is(pg_temp.close('pay_late','matched')->>'state','closed','and the case can be closed as matched');
select is(public.admin_close_unmatched_payment((pg_temp.kase('pay_grown')).id,'matched',null,null,'EST','looks fine')->>'state',
  'not-recorded','more than we recorded is not matched');
select is(pg_temp.close('pay_short','returned-by-bachs')->>'state','closed','Bachs returned it');
select is(pg_temp.close('pay_slow','nothing-due')->>'state','closed','it never completed');

-- The table holds the same rules, whoever writes to it.
select throws_ok(format('update private.payments_unmatched set %s where provider_payment_id=%L',change,pay),code,null,why)
  from (values ('closed_by=''Me''','pay_noref','42501','a closed case never changes'),
  ('closed_at=null,resolution=null,closed_by=null,close_reason=null,manual_reference=null,manual_account_last4=null',
    'pay_noref','42501','or reopens'),
  ('amount_kobo=1','pay_second','42501','what was found never changes'),('order_id=null','pay_second','42501','none of it'),
  ('closed_at=now(),resolution=''returned'',closed_by=''EST'',close_reason=''sent back''','pay_second','23514',
    'returned without a reference'),
  ('closed_at=now(),resolution=''nothing-due'',close_reason=''nothing''','pay_second','23514','closed without a name'),
  ('closed_at=now(),resolution=''nothing-due'',closed_by=''EST''','pay_second','23514','closed without a reason')
  ) x(change,pay,code,why);
select throws_ok($$delete from private.payments_unmatched where provider_payment_id='pay_noref'$$,'42501',null,
  'a case is never removed');
select throws_ok($$truncate private.payments_unmatched$$,'42501',null,'even all at once');
select is(pg_temp.page(6,2,false,jsonb_build_array(pg_temp.p('pay_noref')),1)->>'new_cases','0',
  'a closed case does not come back');

-- ---------------------------------------------------------------------------
-- The lists.
-- ---------------------------------------------------------------------------
select is((public.admin_unmatched_payments('open')->>'open_cases')::int,7,'eleven found, four closed');
select is(jsonb_array_length(public.admin_unmatched_payments('open')->'open'),7,'all of them listed');
select is(public.admin_unmatched_payments('open')->>'daily_check','on','and that the check is on');
select is((select jsonb_agg(e->'provider_payment_id') from jsonb_array_elements(
  public.admin_unmatched_payments('closed')->'closed') e),'["pay_slow","pay_short","pay_late","pay_noref"]'::jsonb,
  'the closed ones, last first');
select ok(public.admin_unmatched_payments('closed')->'closed'->3 @> '{"closed_as":"returned","closed_by":"EST",
  "reason":"checked in Bachs","manual_reference":"GTB-20261226-01","account_last4":"0123"}'::jsonb,'with how each was closed');
select throws_ok($$select public.admin_unmatched_payments('all')$$,'22023',null,'open or closed only');
select throws_ok($$select public.admin_unmatched_payments(null)$$,'22023',null,'one is required');
select ok((public.admin_unmatched_payments('open')::text||public.admin_unmatched_payments('closed')::text
    ||(select jsonb_agg(to_jsonb(d)) from private.payment_day_checks d)::text) !~* '(private|@|ada|example)',
  'no name or email address in a list or a run');
select is((select array_agg(attname::text order by attnum) from pg_attribute
    where attrelid='private.payments_unmatched'::regclass and attnum>0 and not attisdropped),
  array['id','kind','provider','provider_payment_id','checkout_id','provider_status','order_id','amount_kobo',
    'recorded_kobo','currency','method','payment_created_at','payment_completed_at','found_on','created_at','resolution',
    'closed_by','close_reason','manual_reference','manual_account_last4','closed_at'],
  'a case has nowhere to keep a name, an email address or a full account number');

select * from finish();
rollback;
