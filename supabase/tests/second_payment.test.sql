-- A second payment on an order that already has one, whatever has happened to the order since: the server hands it to
-- fulfil_payment once Bachs confirms it (lib/payments/verify.ts recordSecondPayment), and relies on what is shown here. It
-- is always an extra payment: never a plan, never a new order status, one row and one alert however often it is sent, and
-- refundable by its own id. No provider is called: the payment ids are fixtures.
begin;
select no_plan();

-- The running First Semester began 100 days ago; nothing else is in the calendar (as payments.test.sql).
delete from private.academic_term_extensions;
delete from private.academic_terms where session_label <> '2026/2027';
update private.academic_terms set resumes_on = (now() at time zone 'Africa/Lagos')::date - 100;
select public.admin_set_sales_open(true,'Ops','second payment test');

create function pg_temp.u(n int) returns uuid language sql immutable as
  $$select ('bd100000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid$$;
create function pg_temp.buy(n int, plan text default 'standard_semester', path text default '/access') returns uuid
  language plpgsql as $$
declare s uuid := ('bd200000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid;
begin
  insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,
    raw_user_meta_data,created_at,updated_at) values('00000000-0000-0000-0000-000000000000',pg_temp.u(n),
    'authenticated','authenticated','second-'||n||'@example.test','fixture-only',now(),'{}','{}',now(),now())
    on conflict do nothing;
  insert into auth.sessions(id,user_id,created_at,updated_at) values(s,pg_temp.u(n),now(),now()) on conflict do nothing;
  update public.profiles set first_name='Ada',department_id='10000000-0000-4000-8000-000000000002',
    academic_level_id='20000000-0000-4000-8000-000000000002',academic_period_id='30000000-0000-4000-8000-000000000001'
    where id=pg_temp.u(n) and first_name is distinct from 'Ada';
  return (public.create_payment_order(s,plan,(select revision from public.profiles where id=pg_temp.u(n)),
    gen_random_uuid(),path,'fake')->'order'->>'id')::uuid;
end$$;
create function pg_temp.pay(o uuid, pay text, amount bigint default 406000, src text default 'webhook') returns jsonb
  language sql as $$select public.fulfil_payment(o,'fake',pay,'succeeded',amount,'NGN','bank_transfer',clock_timestamp(),
    src,'test',406000)$$;
create function pg_temp.refund(o uuid, cls text, n int, payment uuid default null) returns jsonb language sql as
  $$select public.refund_order(o,cls,('bd300000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,
    array[encode(sha256(('second-'||n)::bytea),'hex')],'Ops','second payment test',clock_timestamp(),payment)$$;
create function pg_temp.settle(r jsonb, outcome text) returns jsonb language sql as
  $$select public.record_refund_result((r->>'refund_id')::uuid,outcome,case outcome when 'failed' then null end,
    case outcome when 'refunded' then 'GTB-1' end,'Ops',case outcome when 'refunded' then '0123' end)$$;
-- Every plan ever given for an order, ended or not.
create function pg_temp.plans(o uuid) returns int language sql stable as
  $$select count(*)::int from public.entitlement_grants where order_id=o$$;

-- ---------------------------------------------------------------------------
-- One order in each state an order with a payment can be in.
-- ---------------------------------------------------------------------------
create temporary table o (state text primary key, id uuid, plans int, first_kept jsonb);
insert into o(state,id) select s, pg_temp.buy(n::int, case s when 'paid session' then 'standard_session' else 'standard_semester' end)
  from unnest(array['paid','paid session','amount-mismatch','unfulfilled','refund-pending','refunded','refund-failed'])
    with ordinality x(s,n);
insert into o(state,id) values('paid-duplicate',pg_temp.buy(1,'standard_semester','/courses'));
update private.payment_orders set user_id=null where id=(select id from o where state='unfulfilled');
select pg_temp.pay(id,'first_'||replace(state,' ','_'),case state when 'amount-mismatch' then 100000
  when 'paid session' then 710500 else 406000 end) from (select * from o order by state) x where state<>'paid-duplicate';
select pg_temp.pay(id,'first_paid-duplicate') from o where state='paid-duplicate';
select pg_temp.refund(id,'our-fault',5) from o where state='refund-pending';
select pg_temp.settle(pg_temp.refund(id,'our-fault',6),'refunded') from o where state='refunded';
select pg_temp.settle(pg_temp.refund(id,'our-fault',7),'failed') from o where state='refund-failed';
select is(p.status,split_part(o.state,' ',1),'an order that is '||o.state) from o join private.payment_orders p on p.id=o.id;
update o set plans=pg_temp.plans(id), first_kept=(select to_jsonb(f) from private.payment_fulfilments f where f.order_id=o.id);
select is((select jsonb_object_agg(state,plans) from o),'{"paid":1,"paid session":2,"amount-mismatch":0,"unfulfilled":0,
  "refund-pending":1,"refunded":1,"refund-failed":1,"paid-duplicate":0}'::jsonb,'with the plans it was given');
select ok(public.queue_payment_case_alerts() >= 0,'the job has queued what the first payments need');
create temporary table alerts_before as select order_id,count(*)::int n from private.payment_alerts group by 1;

-- ---------------------------------------------------------------------------
-- Another payment on each: extra, and nothing else about the order moves.
-- ---------------------------------------------------------------------------
create temporary table second as select state,id,pg_temp.pay(id,'second_'||replace(state,' ','_')) as answer from o;
select is(answer->>'outcome','extra-payment',state||': extra') from second;
select is(answer->'grant_ids','[]'::jsonb,state||': no plan in the answer') from second;
select is(pg_temp.plans(id),plans,state||': no plan given, not even one that has ended') from o;
select is(p.status,split_part(o.state,' ',1),state||': the order stays as it was') from o join private.payment_orders p on p.id=o.id;
select ok('extra-payment'=any(p.flags),state||': and is flagged') from o join private.payment_orders p on p.id=o.id;
select is((select to_jsonb(f) from private.payment_fulfilments f where f.order_id=o.id and f.outcome<>'extra-payment'),first_kept,
  state||': the first payment is untouched') from o;

-- ---------------------------------------------------------------------------
-- Replays, from any source and with any figures: the first answer, one row.
-- ---------------------------------------------------------------------------
select is(pg_temp.pay(id,'second_'||replace(state,' ','_'),999999,src),answer,state||' again from the '||src||': the first answer')
  from second cross join unnest(array['webhook','reconcile','return','operator']) src;
select is((select count(*)::int from private.payment_fulfilments f where f.order_id=o.id),2,state||': two payments, no more') from o;
select is(pg_temp.pay((select id from o where state='refunded'),'second_paid')->>'state','payment-conflict',
  'one payment can never count for two orders');
select is(pg_temp.pay(id,'third_paid')->>'outcome','extra-payment','a third payment is extra too') from o where state='paid';

-- ---------------------------------------------------------------------------
-- The team: one alert for each extra payment (PR 286), once.
-- ---------------------------------------------------------------------------
select is(public.queue_payment_case_alerts(),9,'one alert for each of the nine extra payments');
select is(public.queue_payment_case_alerts(),0,'once');
select is((select count(*)::int from private.payment_alerts a join private.payment_fulfilments f
  on a.alert_key='payment-extra:'||f.id and a.order_id=f.order_id where f.outcome='extra-payment'),9,'each names its order');

-- ---------------------------------------------------------------------------
-- The refund: by that payment's id, in full, and the plan stays.
-- ---------------------------------------------------------------------------
create temporary table extra as select f.id, f.order_id from private.payment_fulfilments f where f.provider_payment_id='second_paid';
create temporary table refund as select pg_temp.refund(order_id,'duplicate',20,id) as r from extra;
select is((select array[r->>'state',r->>'payment_id',r->>'amount_kobo'] from refund),
  (select array['refund-pending',id::text,'406000'] from extra),'the extra payment, all of it');
select is((select r->'revoked_grant_ids' from refund),'[]'::jsonb,'no plan is taken away');
select is((select status from private.payment_orders where id=(select order_id from extra)),'paid','the order is still paid');
select is(pg_temp.settle(r,'refunded')->>'state','recorded','paid back by hand') from refund;
select is((select count(*)::int from public.entitlement_grants where order_id=(select order_id from extra) and revoked_at is null),1,
  'and the student still has their plan');
select is(pg_temp.refund(order_id,'duplicate',21,id)->>'state','already-refunding','it is refunded once') from extra;
select is(pg_temp.refund(f.order_id,'standard',22,f.id)->>'state','class-not-allowed','an extra payment is never a standard refund')
  from private.payment_fulfilments f where f.provider_payment_id='third_paid';

select * from finish();
rollback;
