-- Refunds stage 1 (20261213100000): where a card refund goes, decided once under the refund lock; Bachs' acceptance and
-- refusal kept with the refund; a card paid by hand only once routed there, with another approver; conflicts and
-- refunds that aren't ours flagged with one alert each; alert leases and backoff; the student's refund, which never
-- carries Bachs' words, the approver, our reference or the account's digits; and the health lists. No provider is
-- called: the provider ids are fixtures.
begin;
select no_plan();

-- The running First Semester began 100 days ago; nothing else is in the calendar (as payments.test.sql).
delete from private.academic_term_extensions;
delete from private.academic_terms where session_label <> '2026/2027';
update private.academic_terms set resumes_on = (now() at time zone 'Africa/Lagos')::date - 100;
select public.admin_set_sales_open(true,'Ops','refunds stage 1 test');

create function pg_temp.u(n int) returns uuid language sql immutable as
  $$select ('b8100000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid$$;
create function pg_temp.s(n int) returns uuid language sql immutable as
  $$select ('b8200000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid$$;
create function pg_temp.req(n int) returns uuid language sql immutable as
  $$select ('b8300000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid$$;
create function pg_temp.ids(n int) returns text[] language sql immutable as
  $$select array[encode(sha256(('refunds-stage1-'||n)::bytea),'hex')]$$;
create function pg_temp.student(n int) returns void language plpgsql as $$begin
  insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,
    raw_user_meta_data,created_at,updated_at) values('00000000-0000-0000-0000-000000000000',pg_temp.u(n),
    'authenticated','authenticated','refund-'||n||'@example.test','fixture-only',now(),'{}','{}',now(),now());
  insert into auth.sessions(id,user_id,created_at,updated_at) values(pg_temp.s(n),pg_temp.u(n),now(),now());
  update public.profiles set first_name='Ada',department_id='10000000-0000-4000-8000-000000000002',
    academic_level_id='20000000-0000-4000-8000-000000000002',academic_period_id='30000000-0000-4000-8000-000000000001'
    where id=pg_temp.u(n);
end$$;
-- A student with a Standard · Semester plan paid by card, bank transfer or OPay; the payment id is ch_<n>.
create function pg_temp.paid(n int, method text default 'card') returns uuid language plpgsql as $$
declare o uuid;
begin
  perform pg_temp.student(n);
  o := (public.create_payment_order(pg_temp.s(n),'standard_semester',
    (select revision from public.profiles where id=pg_temp.u(n)),pg_temp.req(n),'/access','fake')->'order'->>'id')::uuid;
  perform public.attach_payment_checkout(o,'fake','chk_'||replace(o::text,'-',''),'https://checkout.example.test/c/'||o,
    clock_timestamp()+interval '1 hour');
  perform public.fulfil_payment(o,'fake','ch_'||n,'succeeded',400000,'NGN',method,clock_timestamp(),'webhook','test');
  return o;
end$$;
create function pg_temp.o(n int) returns uuid language sql stable as
  $$select order_id from private.payment_fulfilments where provider='fake' and provider_payment_id='ch_'||n$$;
-- refund_order as the operator would: the first answer has no refund_status (this call created the refund).
create function pg_temp.refund(n int, req int, cls text default 'standard') returns jsonb language sql as
  $$select public.refund_order(pg_temp.o(n),cls,pg_temp.req(req),pg_temp.ids(n),'Ops','student asked',clock_timestamp())$$;
create function pg_temp.rid(j jsonb) returns uuid language sql immutable as $$select (j->>'refund_id')::uuid$$;
create function pg_temp.row(r uuid) returns private.payment_refunds language sql stable as
  $$select * from private.payment_refunds where id=r$$;
create function pg_temp.route(r uuid, route text, refundable boolean, created boolean) returns jsonb language sql as
  $$select public.route_refund(r,route,refundable,created,'Ops')$$;
create function pg_temp.alerts(o uuid, k text default null) returns int language sql stable as
  $$select count(*)::int from private.payment_alerts where order_id=o and (k is null or kind=k)$$;
create function pg_temp.flagged(o uuid) returns boolean language sql stable as
  $$select 'refund-conflict' = any(flags) from private.payment_orders where id=o$$;
create function pg_temp.events(o uuid, e text) returns int language sql stable as
  $$select count(*)::int from private.payment_events where order_id=o and event=e$$;
create function pg_temp.mine(n int) returns jsonb language plpgsql as $$
declare v jsonb; o uuid := pg_temp.o(n);
begin
  perform set_config('request.jwt.claims',json_build_object('sub',pg_temp.u(n),'session_id',pg_temp.s(n),
    'role','authenticated')::text,true);
  set local role authenticated;
  v := public.get_my_payment_order(o);
  reset role;
  return v;
end$$;
create function pg_temp.ent(n int) returns jsonb language plpgsql as $$
declare v jsonb;
begin
  perform set_config('request.jwt.claims',json_build_object('sub',pg_temp.u(n),'session_id',pg_temp.s(n),
    'role','authenticated')::text,true);
  set local role authenticated;
  v := public.get_my_entitlement();
  reset role;
  return v;
end$$;
create function pg_temp.need_person(r uuid) returns jsonb language sql as
  $$select e from jsonb_array_elements(public.admin_payments_health()->'refunds_need_person') e where e->>'refund_id'=r::text$$;

-- ---------------------------------------------------------------------------
-- The boundary: the new table and functions are the server's only.
-- ---------------------------------------------------------------------------
select is((select count(*)::int from unnest(array['anon','authenticated','service_role']) r,
    unnest(array['SELECT','INSERT','UPDATE','DELETE']) p where has_table_privilege(r,'private.payment_alerts',p)),
  0,'no API role reads or writes the alerts');
select ok((select relrowsecurity from pg_class where oid='private.payment_alerts'::regclass),'RLS is on for the alerts');
select ok(has_function_privilege('service_role',f,'EXECUTE') and not has_function_privilege('authenticated',f,'EXECUTE')
  and not has_function_privilege('anon',f,'EXECUTE'),'service role only: '||f) from unnest(array[
  'public.route_refund(uuid,text,boolean,boolean,text)','public.record_foreign_refund(text,text,text,text)',
  'public.claim_payment_alerts(integer,uuid)','public.finish_payment_alert(uuid,uuid,boolean,text)',
  'public.record_refund_result(uuid,text,text,text,text,text,text,text,integer,text)']) f;
select is((select count(*)::int from pg_proc where proname='record_refund_result'),1,
  'one record_refund_result: no second function for the API to choose between');
select ok(not has_function_privilege(r,f,'EXECUTE'),'private helper closed to '||r||': '||f)
  from unnest(array['anon','authenticated','service_role']) r, unnest(array['private.queue_payment_alert(text,text,uuid,uuid)',
  'private.safe_provider_message(text)','private.student_refund(uuid)']) f;
select ok(pg_get_constraintdef(c.oid) like '%''promo-reused''%' and pg_get_constraintdef(c.oid) like '%''refund-conflict''%',
  'the order flags keep promo-reused and add refund-conflict') from pg_constraint c where conname='payment_orders_flags_check';

-- ---------------------------------------------------------------------------
-- route_refund: every answer.
-- ---------------------------------------------------------------------------
select throws_ok($$select public.route_refund(null,'bachs',null,true,'Ops')$$,'22023',null,'a refund is required');
select throws_ok($$select public.route_refund(gen_random_uuid(),'post',null,true,'Ops')$$,'22023',null,'two routes only');
select throws_ok($$select public.route_refund(gen_random_uuid(),'bachs',null,null,'Ops')$$,'22023',null,
  'the caller says whether it created the refund');
select throws_ok($$select public.route_refund(gen_random_uuid(),'bachs',null,true,' ')$$,'22023',null,'an actor is required');
select is(pg_temp.route(gen_random_uuid(),'bachs',true,true)->>'state','not-found','an unknown refund');

-- 1: refundable (or unknown) goes to Bachs, once; it is then never by hand.
select pg_temp.paid(1);
create temporary table rf1 as select pg_temp.refund(1,101) res;
select is((select res->>'state' from rf1),'refund-pending','refund 1 recorded');
select ok((select not (res ? 'refund_status') from rf1),'its first answer has no refund_status: this call created it');
select is(pg_temp.route((select pg_temp.rid(res) from rf1),'bachs',true,true),'{"state":"send"}'::jsonb,'refundable: send');
select is((pg_temp.row((select pg_temp.rid(res) from rf1))).route,'bachs','routed to Bachs');
select is(pg_temp.route((select pg_temp.rid(res) from rf1),'bachs',false,true),'{"state":"send"}'::jsonb,
  'routed once: a later answer about the card changes nothing');
select is(pg_temp.route((select pg_temp.rid(res) from rf1),'by-hand',null,true),'{"state":"sent-to-bachs"}'::jsonb,
  'a refund sent to Bachs never goes by hand');
select is(pg_temp.mine(1)->'refund','{"stage":"delayed","amount_kobo":400000,"refunded_at":null}'::jsonb,
  'sent but not yet accepted: taking longer, never on its way');

-- 2: Bachs says the card can't take the payment's first refund: by hand before Bachs is asked, with one alert.
select pg_temp.paid(2);
create temporary table rf2 as select pg_temp.refund(2,201) res;
select is(pg_temp.route((select pg_temp.rid(res) from rf2),'bachs',false,true),
  '{"state":"by-hand","reason":"not-refundable"}'::jsonb,'not refundable: by hand');
select is(jsonb_build_array((pg_temp.row((select pg_temp.rid(res) from rf2))).route,
  (pg_temp.row((select pg_temp.rid(res) from rf2))).by_hand_reason),'["by-hand","not-refundable"]'::jsonb,'routed by hand');
select is(pg_temp.route((select pg_temp.rid(res) from rf2),'bachs',true,false),
  '{"state":"by-hand","reason":"not-refundable"}'::jsonb,'routed once: a resend never sends it');
select is(pg_temp.alerts(pg_temp.o(2),'refund-needs-person'),1,'one alert: it needs a person');
select is((select detail from private.payment_events where order_id=pg_temp.o(2) and event='refund.by-hand'),
  jsonb_build_object('refund_id',(select pg_temp.rid(res) from rf2),'reason_code','not-refundable'),'logged with its reason');
select is(pg_temp.need_person((select pg_temp.rid(res) from rf2))->>'state','by-hand','listed for a person');
select is(pg_temp.mine(2)->'refund','{"stage":"delayed","amount_kobo":400000,"refunded_at":null}'::jsonb,
  'by hand: taking longer');

-- 3: a resend never decides (p_created false), even with a false answer.
select pg_temp.paid(3);
create temporary table rf3 as select pg_temp.refund(3,301) res;
select is(pg_temp.route((select pg_temp.rid(res) from rf3),'bachs',false,false),'{"state":"send"}'::jsonb,
  'not created by this call: sent as before');

-- 4: only the payment's first refund of its kind may go by hand before Bachs is asked.
select pg_temp.paid(4);
create temporary table rf4 as select pg_temp.refund(4,401) res;
select pg_temp.route((select pg_temp.rid(res) from rf4),'bachs',true,true);
select is(public.record_refund_result((select pg_temp.rid(res) from rf4),'failed',null,null,'Ops',null,null,'CONFLICT',409,
  'Charge already refunded')->>'refund_status','failed','refused: another refund holds the payment');
create temporary table rf4b as select pg_temp.refund(4,402) res;
select is((select res->>'state' from rf4b),'refund-pending','renewed');
select is(pg_temp.route((select pg_temp.rid(res) from rf4b),'bachs',false,true),'{"state":"send"}'::jsonb,
  'a later refund is sent: an earlier one may be at Bachs');
select is((select pg_temp.need_person(pg_temp.rid(res)) from rf4),null,'a failed refund that was renewed leaves the list');

-- 5: refused by Bachs (400): stored with its words; the renewal may go by hand, only when this call created it.
select pg_temp.paid(5);
create temporary table rf5 as select pg_temp.refund(5,501) res;
select pg_temp.route((select pg_temp.rid(res) from rf5),'bachs',null,true);
select is(public.record_refund_result((select pg_temp.rid(res) from rf5),'failed',null,null,'Ops',null,null,'BAD_REQUEST',
  400,'Refunds are   not supported for this charge')->>'refund_status','failed','refused');
select is((select jsonb_build_array(provider_error_status,provider_error_code,provider_error_message) from private.payment_refunds
  where id=(select pg_temp.rid(res) from rf5)),'[400,"BAD_REQUEST","Refunds are not supported for this charge"]'::jsonb,
  'Bachs'' status, code and words kept, whitespace collapsed');
select is((select detail->>'reason_code' from private.payment_events where order_id=pg_temp.o(5) and event='refund.failed'),
  'BAD_REQUEST','logged with the code, never the words');
select is(pg_temp.alerts(pg_temp.o(5),'refund-failed'),1,'one alert: the refund failed');
select is(pg_temp.need_person((select pg_temp.rid(res) from rf5))->>'bachs_message','Refunds are not supported for this charge',
  'the team sees the words');
select is(pg_temp.mine(5)->'refund','{"stage":"delayed","amount_kobo":400000,"refunded_at":null}'::jsonb,
  'failed: taking longer');
create temporary table rf5b as select pg_temp.refund(5,502) res;
select is(pg_temp.route((select pg_temp.rid(res) from rf5b),'by-hand',null,false),'{"state":"may-be-at-bachs"}'::jsonb,
  'not created by this call: an older command may have sent it');
select is(pg_temp.route((select pg_temp.rid(res) from rf5b),'by-hand',null,true),
  '{"state":"by-hand","reason":"bachs-refused"}'::jsonb,'created by this call after a 400: by hand');
select is(pg_temp.alerts(pg_temp.o(5),'refund-needs-person'),0,'the operator routed it: no alert to tell them');
select is(pg_temp.route((select pg_temp.rid(res) from rf5b),'bachs',true,false),
  '{"state":"by-hand","reason":"bachs-refused"}'::jsonb,'and it is never sent to Bachs');

-- 6, 7, 8: refused for another reason (409 another refund, 401 our key) or before this release (no status): never by hand.
create function pg_temp.refused(n int, code text, status int) returns jsonb language plpgsql as $$
declare r uuid;
begin
  perform pg_temp.paid(n);
  r := pg_temp.rid(pg_temp.refund(n,n*100+1));
  perform pg_temp.route(r,'bachs',null,true);
  perform public.record_refund_result(r,'failed',null,null,'Ops',null,null,code,status,null);
  return pg_temp.route(pg_temp.rid(pg_temp.refund(n,n*100+2)),'by-hand',null,true);
end$$;
select is(pg_temp.refused(6,'CONFLICT',409),'{"state":"not-refused-by-bachs"}'::jsonb,'a 409 never opens by hand');
select is(pg_temp.refused(7,'UNAUTHORIZED',401),'{"state":"not-refused-by-bachs"}'::jsonb,'a 401 never opens by hand');
select is(pg_temp.refused(8,null,null),'{"state":"not-refused-by-bachs"}'::jsonb,
  'a refusal from before this release never opens by hand');
select is((select count(*)::int from private.payment_refunds where order_id in (pg_temp.o(6),pg_temp.o(7),pg_temp.o(8))
  and route='by-hand'),0,'none of them routed');

-- 9: accepted (once), then failed by Bachs: the renewal may go by hand.
select pg_temp.paid(9);
create temporary table rf9 as select pg_temp.refund(9,901) res;
select pg_temp.route((select pg_temp.rid(res) from rf9),'bachs',true,true);
select throws_ok($$select public.record_refund_result((select pg_temp.rid(res) from rf9),'accepted',null,null,'Ops')$$,
  '22023',null,'accepted names Bachs'' refund');
select throws_ok($$select public.record_refund_result((select pg_temp.rid(res) from rf9),'accepted','rfnd_9','GTB-9','Ops',
  '0009')$$,'22023',null,'accepted is never ours to settle');
select is(public.record_refund_result((select pg_temp.rid(res) from rf9),'accepted','rfnd_9',null,'system:webhook'),
  '{"state":"recorded","refund_status":"pending"}'::jsonb,'accepted');
create temporary table at9 as select provider_accepted_at at from private.payment_refunds where id=(select pg_temp.rid(res) from rf9);
select is(public.record_refund_result((select pg_temp.rid(res) from rf9),'accepted','rfnd_9',null,'system:webhook'),
  '{"state":"unchanged","refund_status":"pending"}'::jsonb,'accepted once');
select is((select provider_accepted_at from private.payment_refunds where id=(select pg_temp.rid(res) from rf9)),
  (select at from at9),'its time is kept');
select is(pg_temp.events(pg_temp.o(9),'refund.accepted'),1,'logged once');
select is(pg_temp.mine(9)->'refund','{"stage":"to-card","amount_kobo":400000,"refunded_at":null}'::jsonb,
  'accepted: on its way to the card');
select is(public.record_refund_result((select pg_temp.rid(res) from rf9),'failed',null,null,'system:webhook')->>'state',
  'recorded','then failed');
select is((pg_temp.row((select pg_temp.rid(res) from rf9))).provider_refund_id,'rfnd_9','Bachs'' refund id is kept');
select is(pg_temp.mine(9)->'refund'->>'stage','delayed','failed: taking longer');
select is(pg_temp.route(pg_temp.rid(pg_temp.refund(9,902)),'by-hand',null,true),
  '{"state":"by-hand","reason":"bachs-refused"}'::jsonb,'failed after Bachs accepted it: by hand');

-- 10: a first refund is never routed by hand by the operator: nothing was refused.
select pg_temp.paid(10);
select is(pg_temp.route(pg_temp.rid(pg_temp.refund(10,1001)),'by-hand',null,true),'{"state":"not-refused-by-bachs"}'::jsonb,
  'by hand needs a refusal first');

-- 11: bank transfers are paid by the team: no route; the student hears it's being sent.
select pg_temp.paid(11,'bank_transfer');
create temporary table rf11 as select pg_temp.refund(11,1101) res;
select is(pg_temp.route((select pg_temp.rid(res) from rf11),'bachs',null,true),'{"state":"bank-transfer"}'::jsonb,
  'a bank transfer has no card route');
select is((pg_temp.row((select pg_temp.rid(res) from rf11))).route,null,'and none is stored');
select is(pg_temp.mine(11)->'refund','{"stage":"to-account","amount_kobo":400000,"refunded_at":null}'::jsonb,
  'being sent back to the account');
select is(public.record_refund_result((select pg_temp.rid(res) from rf11),'refunded',null,'GTB-11','Ops','1111')->>'state',
  'recorded','paid by transfer, no approver needed');
select is(pg_temp.route((select pg_temp.rid(res) from rf11),'bachs',null,true),
  '{"state":"already-final","refund_status":"refunded"}'::jsonb,'a final refund has no route to take');

-- 13: Bachs can't refund an OPay payment (20261222100000): paid by the team like a bank transfer, never sent to Bachs.
select pg_temp.paid(13,'opay');
create temporary table rf13 as select pg_temp.refund(13,1301) res;
select is((select res->>'method' from rf13),'opay','the refund carries its method');
select is(pg_temp.route((select pg_temp.rid(res) from rf13),p,null,true),'{"state":"bank-transfer"}'::jsonb,
  'an OPay refund has no card route: '||p) from unnest(array['bachs','by-hand']) p;
select is((pg_temp.row((select pg_temp.rid(res) from rf13))).route,null,'and none is stored');
select is(pg_temp.mine(13)->'refund','{"stage":"to-account","amount_kobo":400000,"refunded_at":null}'::jsonb,
  'being sent back to the account');
select throws_ok($$select public.record_refund_result((select pg_temp.rid(res) from rf13),'refunded',null,'GTB-13','Ops')$$,
  '22023',null,'the account''s last four digits are required');
select is(public.record_refund_result((select pg_temp.rid(res) from rf13),'refunded',null,'GTB-13','Ops','1313'),
  '{"state":"recorded","refund_status":"refunded"}'::jsonb,'paid by transfer, no approver needed');
select is((select jsonb_build_array(status,manual_reference,manual_account_last4,approved_by,provider_refund_id)
  from private.payment_refunds where id=(select pg_temp.rid(res) from rf13)),'["refunded","GTB-13","1313",null,null]'::jsonb,
  'recorded with our reference and the last four digits only');
select is(pg_temp.mine(13)->'refund'->>'stage','refunded','the student sees it refunded');

-- ---------------------------------------------------------------------------
-- A card paid by hand: only once routed there, with an approver who isn't the operator.
-- ---------------------------------------------------------------------------
select throws_ok($$select public.record_refund_result((select pg_temp.rid(res) from rf3),'refunded',null,'GTB-3','Ops','0003',
  'owner')$$,'22023','A card refund is paid by hand only when routed by hand, with another approver',
  'a card sent to Bachs is never paid by hand');
select throws_ok($$select public.record_refund_result((select pg_temp.rid(res) from rf2),'refunded',null,'GTB-2','Ops',
  '0002')$$,'22023','A card refund is paid by hand only when routed by hand, with another approver','an approver is required');
select throws_ok($$select public.record_refund_result((select pg_temp.rid(res) from rf2),'refunded',null,'GTB-2','Ops',
  '0002',' OPS ')$$,'22023',null,'never the operator who records it');
select throws_ok($$select public.record_refund_result((select pg_temp.rid(res) from rf2),'refunded',null,null,'Ops',null,
  'owner')$$,'22023',null,'an approver only with our transfer reference');
select throws_ok($$select public.record_refund_result((select pg_temp.rid(res) from rf2),'refunded',null,'GTB-2','Ops',
  '0002','owner','BAD_REQUEST')$$,'22023',null,'refusal fields only with failed');
select is(public.record_refund_result((select pg_temp.rid(res) from rf2),'refunded',null,'GTB-2','Ops','0002','owner'),
  '{"state":"recorded","refund_status":"refunded"}'::jsonb,'paid by hand, approved by the owner');
select is((select jsonb_build_array(status,approved_by,manual_reference,manual_account_last4,settled_by)
  from private.payment_refunds where id=(select pg_temp.rid(res) from rf2)),'["refunded","owner","GTB-2","0002","Ops"]'::jsonb,
  'recorded with who approved it');
select is((pg_temp.row((select pg_temp.rid(res) from rf2))).approved_by,'owner','the approver is stored');
select is(public.record_refund_result((select pg_temp.rid(res) from rf2),'refunded',null,'GTB-2','Ops','0002','owner')->>'state',
  'unchanged','recording it again is unchanged');
select is(public.record_refund_result((select pg_temp.rid(res) from rf2),'refunded',null,'GTB-2','Ops','0002','finance')->>'state',
  'already-final','another approver is not the same record');
select is((pg_temp.mine(2)->'refund'->>'stage'),'refunded','refunded');
select is((pg_temp.mine(2)->'refund'->>'refunded_at')::timestamptz,(pg_temp.row((select pg_temp.rid(res) from rf2))).settled_at,
  'on the day it was paid');
select is(pg_temp.need_person((select pg_temp.rid(res) from rf2)),null,'and it leaves the list');

-- ---------------------------------------------------------------------------
-- Refusal fields: kept only when they are what a refusal carries.
-- ---------------------------------------------------------------------------
select is(private.safe_provider_message(m),null,'refusal words dropped, case '||i) from unnest(array[null,'','   ',
  'Refund for ada@example.test refused','Card 4111111111111111 declined','Call 080 1234 567','Account 0123456 closed',
  'Ref 12.34.567','Refused'||chr(7)]) with ordinality x(m,i);
select is(private.safe_provider_message('  Refund   window'||chr(10)||' 180 days '),'Refund window 180 days','whitespace collapsed');
select is(char_length(private.safe_provider_message('Refused '||repeat('x',300))),200,'at most 200 characters');
select pg_temp.paid(12);
create temporary table rf12 as select pg_temp.refund(12,1201) res;
select pg_temp.route((select pg_temp.rid(res) from rf12),'bachs',null,true);
select is(public.record_refund_result((select pg_temp.rid(res) from rf12),'failed',null,null,'Ops',null,null,
  'card_1234567',502,'Contact ada@example.test')->>'state','recorded','an odd refusal is still recorded');
select is((select jsonb_build_array(provider_error_status,provider_error_code,provider_error_message) from private.payment_refunds
  where id=(select pg_temp.rid(res) from rf12)),'[null,null,null]'::jsonb,
  'a status outside 4xx, a code with seven digits, words with an email: none kept');

-- ---------------------------------------------------------------------------
-- Conflicts: Bachs contradicting our record changes nothing, flags the order and alerts once.
-- ---------------------------------------------------------------------------
-- A late result for a refund that already failed (5): no second record.
select is(public.record_refund_result((select pg_temp.rid(res) from rf5),'refunded','rfnd_5',null,'system:webhook'),
  '{"state":"conflict","refund_status":"failed"}'::jsonb,'paid after it failed: a conflict');
select is((pg_temp.row((select pg_temp.rid(res) from rf5))).status,'failed','the record is unchanged');
select ok(pg_temp.flagged(pg_temp.o(5)),'the order is flagged');
select is(public.record_refund_result((select pg_temp.rid(res) from rf5),'refunded','rfnd_5',null,'system:webhook')->>'state',
  'conflict','again');
select is(pg_temp.alerts(pg_temp.o(5),'refund-conflict'),1,'one alert');
select is((select cardinality(array_positions(flags,'refund-conflict')) from private.payment_orders where id=pg_temp.o(5)),1,
  'flagged once');
-- Bachs naming another refund for one of ours (9 accepted rfnd_9): a conflict.
select is(public.record_refund_result((select pg_temp.rid(res) from rf9),'failed','rfnd_other',null,'system:webhook')->>'state',
  'conflict','another Bachs refund id: a conflict');
-- Bachs reporting on a refund routed by hand (5b), never sent: a conflict.
select is(public.record_refund_result((select pg_temp.rid(res) from rf5b),'accepted','rfnd_5b',null,'system:webhook')->>'state',
  'conflict','Bachs on a refund we never sent it: a conflict');
select is((pg_temp.row((select pg_temp.rid(res) from rf5b))).provider_refund_id,null,'nothing stored');
select is((select count(*)::int from private.payment_events where order_id=pg_temp.o(5) and event='refund.conflict'),3,
  'each one logged');

-- ---------------------------------------------------------------------------
-- A refund that isn't ours, on a payment of ours: flagged with one alert per Bachs refund; not our payment: nothing.
-- ---------------------------------------------------------------------------
select throws_ok($$select public.record_foreign_refund('stripe','ch_1','rfnd_x','refunded')$$,'22023',null,'our providers only');
select throws_ok($$select public.record_foreign_refund('fake','ch 1','rfnd_x','refunded')$$,'22023',null,'opaque ids only');
select throws_ok($$select public.record_foreign_refund('fake','ch_1','rfnd_x','accepted')$$,'22023',null,'Bachs'' outcomes only');
select is(public.record_foreign_refund('fake','ch_404','rfnd_x','refunded'),'{"state":"not-ours"}'::jsonb,'not our payment');
select is(public.record_foreign_refund('fake','ch_9','rfnd_9','refunded'),'{"state":"ours"}'::jsonb,
  'a refund we already know by its Bachs id is ours');
select is(public.record_foreign_refund('fake','ch_3','rfnd_dash','failed'),'{"state":"logged"}'::jsonb,
  'a failed one is only logged');
select ok(not pg_temp.flagged(pg_temp.o(3)),'and flags nothing');
select is(public.record_foreign_refund('fake','ch_3','rfnd_dash','refunded'),'{"state":"flagged"}'::jsonb,
  'paid outside our record: flagged');
select is(public.record_foreign_refund('fake','ch_3','rfnd_dash','refunded'),'{"state":"unchanged"}'::jsonb,'once');
select is(public.record_foreign_refund('fake','ch_3','rfnd_dash2','pending'),'{"state":"flagged"}'::jsonb,
  'another one: flagged too');
select is(pg_temp.alerts(pg_temp.o(3),'refund-conflict'),2,'one alert per Bachs refund');
select is((select count(*)::int from private.payment_alerts where alert_key='refund-conflict:fake:rfnd_dash'),1,
  'keyed by provider and Bachs refund id');
select is(pg_temp.events(pg_temp.o(3),'refund.foreign'),3,'each outcome logged once');
select is((select count(*)::int from private.payment_refunds where order_id=pg_temp.o(3)),1,'no refund record is made');

-- ---------------------------------------------------------------------------
-- Alerts: leased one run at a time, sent once, failures backed off; the health list shows what waits.
-- ---------------------------------------------------------------------------
select throws_ok($$select * from public.claim_payment_alerts(0,gen_random_uuid())$$,'22023',null,'at least one');
select throws_ok($$select * from public.claim_payment_alerts(21,gen_random_uuid())$$,'22023',null,'at most twenty');
select throws_ok($$select public.finish_payment_alert(gen_random_uuid(),gen_random_uuid(),true,'timeout')$$,'22023',null,
  'an error only when not sent');
select throws_ok($$select public.finish_payment_alert(gen_random_uuid(),gen_random_uuid(),false,'Resend said: no')$$,'22023',
  null,'a short code only');
create temporary table queued as select count(*)::int n from private.payment_alerts where sent_at is null;
select ok((select n from queued) >= 8,'alerts are waiting');
select is(jsonb_array_length(public.admin_payments_health()->'alerts_unsent'),(select n from queued),'all listed as unsent');
create temporary table lease1 as select '00000000-0000-4000-8000-00000000a001'::uuid t;
create temporary table claim1 as select * from public.claim_payment_alerts(3,(select t from lease1));
select is((select count(*)::int from claim1),3,'claimed up to the limit');
select ok((select bool_and(attempts=1) from claim1),'each a first attempt');
select is((select count(*)::int from public.claim_payment_alerts(20,'00000000-0000-4000-8000-00000000a002')),
  (select n from queued)-3,'another run takes only the rest');
select is((select count(*)::int from public.claim_payment_alerts(20,'00000000-0000-4000-8000-00000000a003')),0,
  'nothing left while leased');
select is(public.finish_payment_alert((select alert_id from claim1 order by alert_id limit 1),gen_random_uuid(),true),
  '{"state":"lease-lost"}'::jsonb,'only the run that holds the lease finishes it');
select is(public.finish_payment_alert((select alert_id from claim1 order by alert_id limit 1),(select t from lease1),true),
  '{"state":"sent"}'::jsonb,'sent');
select is(public.finish_payment_alert((select alert_id from claim1 order by alert_id limit 1),(select t from lease1),true),
  '{"state":"lease-lost"}'::jsonb,'sent once');
select is(public.finish_payment_alert((select alert_id from claim1 order by alert_id limit 1 offset 1),(select t from lease1),
  false,'http-422:validation_error'),'{"state":"retry"}'::jsonb,'a failed send is tried again');
select ok((select next_try_at between clock_timestamp()+interval '4 minutes' and clock_timestamp()+interval '5 minutes'
  and last_error='http-422:validation_error' and lease_token is null from private.payment_alerts
  where id=(select alert_id from claim1 order by alert_id limit 1 offset 1)),'after 5 minutes, with its code');
select is((select count(*)::int from public.claim_payment_alerts(20,'00000000-0000-4000-8000-00000000a004')),0,
  'not before then');
-- Five minutes per attempt, at most an hour.
update private.payment_alerts set next_try_at=clock_timestamp()-interval '1 second', attempts=19
  where id=(select alert_id from claim1 order by alert_id limit 1 offset 1);
select is((select attempts from public.claim_payment_alerts(1,'00000000-0000-4000-8000-00000000a005')),20,'claimed again');
select public.finish_payment_alert((select alert_id from claim1 order by alert_id limit 1 offset 1),
  '00000000-0000-4000-8000-00000000a005',false,null);
select ok((select next_try_at between clock_timestamp()+interval '59 minutes' and clock_timestamp()+interval '1 hour'
  and last_error='unknown' from private.payment_alerts where id=(select alert_id from claim1 order by alert_id limit 1 offset 1)),
  'at most an hour; no code reads unknown');
-- A run that never finished: its lease ends and another run takes the alert; the first can no longer finish it.
update private.payment_alerts set lease_until=clock_timestamp()-interval '1 second'
  where id=(select alert_id from claim1 order by alert_id limit 1 offset 2);
select is((select count(*)::int from public.claim_payment_alerts(20,'00000000-0000-4000-8000-00000000a006')),1,
  'an expired lease is taken again');
select is(public.finish_payment_alert((select alert_id from claim1 order by alert_id limit 1 offset 2),(select t from lease1),
  true),'{"state":"lease-lost"}'::jsonb,'the first run lost it');
select is(jsonb_array_length(public.admin_payments_health()->'alerts_unsent'),(select n from queued)-1,
  'a sent alert leaves the list');
select ok((select bool_and(e ?& array['kind','order_id','refund_id','attempts','last_error','since'])
  from jsonb_array_elements(public.admin_payments_health()->'alerts_unsent') e),'each with what the team needs');
select ok((public.admin_payments_health()->'refunds_need_person') @> jsonb_build_array(jsonb_build_object('refund_id',
  (select pg_temp.rid(res)::text from rf5b),'state','by-hand','by_hand_reason','bachs-refused')),
  'the health list names refunds a person must pay');

-- ---------------------------------------------------------------------------
-- What the student sees: the stage and amount, never Bachs' words, the approver, our reference or the digits.
-- ---------------------------------------------------------------------------
select is(pg_temp.ent(2)->'receipts'->0->'refund'->>'stage','refunded','the receipt carries the refund');
select is(pg_temp.ent(9)->'receipts'->0->'refund'->>'stage','delayed','in the same words as the order');
select is(pg_temp.ent(1)->'receipts'->0->'refund'->'amount_kobo','400000'::jsonb,'with its amount');
select ok((select bool_and(pg_temp.mine(n)::text || pg_temp.ent(n)::text
    !~* '(bachs|BAD_REQUEST|CONFLICT|Refunds are not|owner|GTB-|0002|1111|opay|by-hand|not-refundable|rfnd_|approved|route)')
  from generate_series(1,13) n),'nothing about how it is paid reaches a student');
select is(pg_temp.mine(4)->'refund'->>'stage','delayed','a renewed refund reads by its newest');
select is(pg_temp.mine(1)->'state','"refund-pending"'::jsonb,'the order states are unchanged');

select * from finish();
rollback;
