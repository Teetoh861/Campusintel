-- Student payment emails (20261221120000): one confirmation per paid plan (none for plans paid before the switch-on),
-- reminders 7 days and 1 day before the plan's last day for every paid plan, and the queue under them. Orders are made
-- and paid through the real payment functions (fake provider ids only; no provider is called). Covers the deny-by-default
-- boundary, the switches and cap, every order status, revoked grants, deleted and deleting accounts, address changes,
-- the 48-hour rules, the windows and night hours, continuing access, moved ends, pending and set Second Semesters,
-- frozen content, keys and retries, the 23-hour hold, a lost lease, the purge, the account cascade, and the payment
-- functions left byte-identical. Writes run under the hosted safeupdate rule.
\connect - supabase_admin
load 'safeupdate';
begin;
select no_plan();
create temporary table safeupdate_probe (value int);
select throws_ok($$update safeupdate_probe set value=1$$,'21000','UPDATE requires a WHERE clause','safeupdate enforced');

-- The running First Semester began 100 days ago; nothing else is in the calendar. Sales are open.
delete from private.academic_term_extensions where true;
delete from private.academic_terms where session_label <> '2026/2027';
update private.academic_terms set resumes_on = (now() at time zone 'Africa/Lagos')::date - 100 where true;
update private.payment_policy set sales_open = true where singleton;

create function pg_temp.u(n int) returns uuid language sql immutable as
  $$select ('be100000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid$$;
create function pg_temp.s(n int) returns uuid language sql immutable as
  $$select ('be200000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid$$;
create function pg_temp.req(n int) returns uuid language sql immutable as
  $$select ('be300000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid$$;
create function pg_temp.tok(n int) returns uuid language sql immutable as
  $$select ('be400000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid$$;
create function pg_temp.dept(k text) returns uuid language sql stable as $$select id from public.departments where key=k$$;
create function pg_temp.student(n int) returns void language plpgsql as $$begin
  insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,
    raw_user_meta_data,created_at,updated_at) values('00000000-0000-0000-0000-000000000000',pg_temp.u(n),
    'authenticated','authenticated','student-email-'||n||'@example.test','fixture-only',now(),'{}','{}',now(),now());
  insert into auth.sessions(id,user_id,created_at,updated_at) values(pg_temp.s(n),pg_temp.u(n),now(),now());
  update public.profiles set first_name='Ada',department_id=pg_temp.dept('accounting'),
    academic_level_id='20000000-0000-4000-8000-000000000002',academic_period_id='30000000-0000-4000-8000-000000000001'
    where id=pg_temp.u(n);
end$$;
-- A student who buys a plan and pays for it through the payment functions, as the checkout and webhook do.
create function pg_temp.paid(n int, plan text default 'standard_semester', code text default null) returns uuid
language plpgsql as $$
declare o uuid; r bigint;
begin
  perform pg_temp.student(n);
  select revision into r from public.profiles where id=pg_temp.u(n);
  o := ((case when code is null then public.create_payment_order(pg_temp.s(n),plan,r,pg_temp.req(n),'/access','fake')
    else public.create_payment_order(pg_temp.s(n),plan,r,pg_temp.req(n),'/access','fake',code) end)->'order'->>'id')::uuid;
  perform public.attach_payment_checkout(o,'fake','chk_'||replace(o::text,'-',''),'https://checkout.example.test/c/'||o,
    clock_timestamp()+interval '1 hour');
  perform public.fulfil_payment(o,'fake','ch_'||replace(o::text,'-',''),'succeeded',x.paid,'NGN','bank_transfer',
    clock_timestamp(),'webhook','test',x.paid)
    from (select (amount_kobo*1.015)::bigint paid from private.payment_orders where id=o) x;
  return o;
end$$;
create function pg_temp.o(n int) returns uuid language sql stable as
  $$select id from private.payment_orders where user_id=pg_temp.u(n) order by created_at desc limit 1$$;
create function pg_temp.paid_at(n int) returns timestamptz language sql stable as
  $$select paid_at from private.payment_orders where id=pg_temp.o(n)$$;
create function pg_temp.snap(kind text, n int, at_time timestamptz default clock_timestamp()) returns jsonb
  language sql stable as $$select private.student_email_snapshot(kind, pg_temp.o(n), at_time)$$;
create function pg_temp.due_keys(at_time timestamptz default clock_timestamp()) returns text[] language sql stable as
  $$select coalesce(array_agg(e->>'email_key' order by e->>'email_key'), '{}'::text[])
    from jsonb_array_elements(private.student_emails_due(50, at_time)) e$$;
create function pg_temp.enqueue(kind text, n int, at_time timestamptz default clock_timestamp(),
  html text default '<p>Frozen</p>') returns jsonb language sql as
  $$select private.enqueue_student_email(pg_temp.snap(kind, n, at_time), 'Frozen subject', 'Frozen text'||chr(10), html,
    at_time)$$;
create function pg_temp.ckey(n int) returns text language sql stable as $$select 'confirmation:'||pg_temp.o(n)$$;
create function pg_temp.rkey(kind text, n int, part int, last date) returns text language sql stable as
  $$select kind||':'||pg_temp.o(n)||':'||part||':'||last$$;
-- The newest row for a key (an address change leaves a cancelled one beside it).
create function pg_temp.row(k text) returns private.student_emails language sql stable as
  $$select * from private.student_emails where email_key=k order by created_at desc limit 1$$;
create function pg_temp.claim(n int, at_time timestamptz default clock_timestamp()) returns text language sql as
  $$select string_agg(email_id::text||'|'||idempotency_key, ',') from private.claim_student_email_at(pg_temp.tok(n), at_time)$$;
create function pg_temp.finish(k text, n int, outcome text, err text default null, provider text default null,
  at_time timestamptz default clock_timestamp()) returns text language sql as
  $$select private.finish_student_email_at((pg_temp.row(k)).id, pg_temp.tok(n), outcome, err, provider, at_time)->>'state'$$;
-- The First Semester's last day for Accounting, and a Lagos time on a day.
create function pg_temp.last() returns date language sql stable as
  $$select e.last_day from private.academic_term_ends(pg_temp.dept('accounting')) e join private.academic_terms t
    on t.id=e.term_id where t.academic_period_id='30000000-0000-4000-8000-000000000001'$$;
create function pg_temp.at(d date, t text) returns timestamptz language sql stable as
  $$select (d + t::time) at time zone 'Africa/Lagos'$$;
create function pg_temp.today_attempts() returns int language sql stable as
  $$select count(*)::int from private.student_emails where first_attempt_at >= (date_trunc('day', clock_timestamp()
    at time zone 'Africa/Lagos') at time zone 'Africa/Lagos') and first_attempt_at < (date_trunc('day', clock_timestamp()
    at time zone 'Africa/Lagos') at time zone 'Africa/Lagos') + interval '1 day'$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- 1. The boundary.
-- ---------------------------------------------------------------------------------------------------------------------
select is((select count(*)::int from unnest(array['private.student_email_policy','private.student_emails']) t,
  unnest(array['anon','authenticated','service_role']) r,
  unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) p where has_table_privilege(r,t,p)),
  0,'the new tables deny every API role');
select ok((select bool_and(relrowsecurity) from pg_class where oid in ('private.student_email_policy'::regclass,
  'private.student_emails'::regclass)),'RLS enabled');
select ok(not exists(select 1 from pg_policies where schemaname='private' and tablename in
  ('student_email_policy','student_emails')),'no policy');
select ok(has_function_privilege('service_role',f,'EXECUTE') and not has_function_privilege('authenticated',f,'EXECUTE')
  and not has_function_privilege('anon',f,'EXECUTE'),'only the service role: '||f) from unnest(array[
  'public.due_student_emails(integer)','public.queue_student_email(jsonb,text,text,text)',
  'public.claim_student_email(uuid)','public.finish_student_email(uuid,uuid,text,text,text)',
  'public.admin_set_student_emails(text,boolean,integer,text,text)','public.admin_student_emails(uuid,integer)']) f;
select ok(not has_function_privilege(r,p.oid,'EXECUTE'),'private helper closed: '||p.proname||' to '||r)
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace, unnest(array['anon','authenticated','service_role']) r
  where n.nspname='private' and (p.proname like 'student_email%' or p.proname in ('student_access_continues',
    'enqueue_student_email','claim_student_email_at','finish_student_email_at','purge_student_emails'));
select ok(not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname in ('due_student_emails','queue_student_email','claim_student_email',
    'finish_student_email') and pg_get_function_arguments(p.oid) ~* 'timestamp|p_now'),'no API role chooses the clock');
select is((select jsonb_build_array(confirmations_on,reminders_on,starts_from,daily_cap) from private.student_email_policy),
  '[false,false,null,50]'::jsonb,'both kinds start off, with a daily cap of 50');

-- ---------------------------------------------------------------------------------------------------------------------
-- 2. The switch: no backfill for confirmations; every paid plan gets reminders.
-- ---------------------------------------------------------------------------------------------------------------------
select pg_temp.paid(1);
select is(pg_temp.snap('confirmation',1),null::jsonb,'nothing while confirmations are off');
select throws_ok($$select public.admin_set_student_emails('everything',true,null,'Ops','go live')$$,'22023',null,'kind checked');
select throws_ok($$select public.admin_set_student_emails('confirmations',null,null,'Ops','go live')$$,'22023',null,
  'a kind needs on or off');
select throws_ok($$select public.admin_set_student_emails(null,null,null,'Ops','go live')$$,'22023',null,'nothing to change');
select throws_ok($$select public.admin_set_student_emails(null,null,0,'Ops','go live')$$,'22023',null,'cap at least 1');
select throws_ok($$select public.admin_set_student_emails('confirmations',true,null,'','go live')$$,'22023',null,
  'actor required');
select throws_ok($$select public.admin_set_student_emails('confirmations',true,null,'Ops','')$$,'22023',null,
  'reason required');
select is(public.admin_set_student_emails('confirmations',true,null,'Ops','confirmations go live')->>'state','changed',
  'confirmations switched on');
create temporary table first_on as select starts_from from private.student_email_policy;
select ok((select starts_from > pg_temp.paid_at(1) from first_on),'the switch-on time is recorded');
select is(public.admin_set_student_emails('confirmations',true,null,'Ops','again')->>'state','unchanged','repeat changes nothing');
select ok(exists(select 1 from private.entitlement_events where event='student-email.settings' and actor='operator:Ops'
  and detail->>'reason'='confirmations go live' and detail->>'kind'='confirmations'),'the switch is audited');
select is(pg_temp.snap('confirmation',1),null::jsonb,'a plan paid before the switch-on gets no confirmation');

-- ---------------------------------------------------------------------------------------------------------------------
-- 3. The confirmation snapshot: the receipt's rows and the plan's dates; paid orders only.
-- ---------------------------------------------------------------------------------------------------------------------
select pg_temp.paid(2);
select pg_temp.paid(3, 'standard_semester', 'LEGACY500');
select is((select array_agg(k order by k) from jsonb_object_keys(pg_temp.snap('confirmation',2)) k),
  array['content','email_key','kind','last_day','order_id','plan_part','recipient','send_before','user_id'],
  'snapshot fields');
select is((pg_temp.snap('confirmation',2)->'content') - 'paid_at' - 'first_ends_at', jsonb_build_object('first_name','Ada',
  'tier','standard','period','semester','amount_kobo',400000,'session_label','2026/2027','department','Accounting',
  'level','200L','first_period','First Semester','second_period',null,'second_starts_at',null,'second_ends_at',null),
  'the receipt rows and the plan, with no promo line and no card or provider detail');
select is((pg_temp.snap('confirmation',2)->'content'->>'first_ends_at')::timestamptz,
  private.academic_day_end(pg_temp.last()),'the plan ends at the end of the semester''s last day');
select is((pg_temp.snap('confirmation',2)->>'send_before')::timestamptz, pg_temp.paid_at(2)+interval '48 hours',
  'a confirmation may go for 48 hours');
select is(pg_temp.snap('confirmation',2)->>'recipient','student-email-2@example.test','the account''s confirmed address');
select is(pg_temp.snap('confirmation',3)->'content'->'amount_kobo','350000'::jsonb,'a promo order shows what was paid');
select ok(pg_temp.ckey(2) = any(pg_temp.due_keys()) and pg_temp.ckey(3) = any(pg_temp.due_keys())
  and not pg_temp.ckey(1) = any(pg_temp.due_keys()),'due: paid after the switch-on only');
select is(pg_temp.snap('ending-7d',2,pg_temp.at(pg_temp.last()-7,'09:00')),null::jsonb,'no reminder while reminders are off');
create temporary table statuses as select unnest(array['created','pending','failed','cancelled','expired',
  'amount-mismatch','paid-duplicate','unfulfilled','refund-pending','refunded','refund-failed']) status;
create temporary table status_snaps (status text, snap jsonb);
-- An order that was never paid has no paid time (payment_orders_paid_check); the original is put back after.
do $$declare st text; v_paid timestamptz := pg_temp.paid_at(2); v_order uuid := pg_temp.o(2); begin
  for st in select status from statuses loop
    update private.payment_orders set status=st, paid_at=case when st in ('created','pending','failed','cancelled',
      'expired') then null else v_paid end where id=v_order;
    insert into status_snaps values (st, private.student_email_snapshot('confirmation', v_order, clock_timestamp()));
  end loop;
  update private.payment_orders set status='paid', paid_at=v_paid where id=v_order;
end$$;
select is((select count(*)::int from status_snaps where snap is null),11,'only a paid order gets an email');
select is((select flags from private.payment_orders where id=pg_temp.o(2)),'{}'::text[],'the order''s flags are untouched');
select ok(pg_temp.snap('confirmation',2,pg_temp.paid_at(2)+interval '47 hours 59 minutes') is not null
  and pg_temp.snap('confirmation',2,pg_temp.paid_at(2)+interval '48 hours') is null,'never 48 hours after payment');

-- ---------------------------------------------------------------------------------------------------------------------
-- 4. Queueing: once per email, only the snapshot the database would give, content frozen.
-- ---------------------------------------------------------------------------------------------------------------------
select is(pg_temp.enqueue('confirmation',2)->>'state','queued','a due confirmation queues');
select is(pg_temp.enqueue('confirmation',2)->>'state','changed','and never twice');
select is((select count(*)::int from private.student_emails where order_id=pg_temp.o(2)),1,'one row');
select ok(not pg_temp.ckey(2) = any(pg_temp.due_keys()),'a queued email is not due again');
select is(private.enqueue_student_email(jsonb_set(pg_temp.snap('confirmation',3),'{content,amount_kobo}','1'),
  's','t','<p>h</p>',clock_timestamp())->>'state','changed','a changed amount is refused');
select is(private.enqueue_student_email(jsonb_set(pg_temp.snap('confirmation',3),'{recipient}','"other@example.test"'),
  's','t','<p>h</p>',clock_timestamp())->>'state','changed','another address is refused');
select is(private.enqueue_student_email(jsonb_set(pg_temp.snap('confirmation',3),'{kind}','"ending-1d"'),
  's','t','<p>h</p>',clock_timestamp())->>'state','changed','another kind is refused');
select throws_ok($$select pg_temp.enqueue('confirmation',3,clock_timestamp(),'<p>x</p><img src="https://t.example/p.gif">')$$,
  '23514',null,'an image is refused by the table');
select throws_ok($$select pg_temp.enqueue('confirmation',3,clock_timestamp(),'<style>p{}</style>')$$,'23514',null,
  'a style sheet is refused');
select throws_ok($$select private.enqueue_student_email(pg_temp.snap('confirmation',3),'','t','<p>h</p>',clock_timestamp())$$,
  '22023',null,'a subject is required');
select throws_ok($$select private.enqueue_student_email(pg_temp.snap('confirmation',3),'a'||chr(10)||'b','t','<p>h</p>',
  clock_timestamp())$$,'22023',null,'a subject is one line');
select throws_ok($$update private.student_emails set subject='changed' where order_id=pg_temp.o(2)$$,'42501',null,
  'queued content is frozen');
select throws_ok($$update private.student_emails set recipient='other@example.test' where order_id=pg_temp.o(2)$$,'42501',
  null,'the address is frozen');
select throws_ok($$truncate private.student_emails$$,'42501','Student emails cannot be truncated','truncate refused');

-- ---------------------------------------------------------------------------------------------------------------------
-- 5. Claims and results: one lease, a fresh key only after a definite refusal, the 23-hour hold.
-- ---------------------------------------------------------------------------------------------------------------------
create temporary table t0 as select clock_timestamp() t;
select is(pg_temp.claim(1,(select t from t0)),(pg_temp.row(pg_temp.ckey(2))).id||'|'||(pg_temp.row(pg_temp.ckey(2))).id||':1',
  'claim gives the email and its key');
select is(pg_temp.claim(2,(select t from t0)),null,'a second run cannot claim it while leased');
select ok((select attempts=1 and lease_until=(select t from t0)+interval '2 minutes' and first_attempt_at=(select t from t0)
  and first_uncertain_at is null from private.student_emails where email_key=pg_temp.ckey(2)),'two-minute lease, first attempt');
select is(pg_temp.finish(pg_temp.ckey(2),2,'sent'),'lease-lost','a wrong lease is refused');
select throws_ok($$select pg_temp.finish(pg_temp.ckey(2),1,'not-taken','student-email-2@example.test')$$,'22023',null,
  'an error is a short code');
select throws_ok($$select pg_temp.finish(pg_temp.ckey(2),1,'lost')$$,'22023',null,'outcome checked');
select throws_ok($$select pg_temp.finish(pg_temp.ckey(2),1,'uncertain',null,'re_1')$$,'22023',null,
  'a provider id only with sent');
select is(pg_temp.finish(pg_temp.ckey(2),1,'not-taken','http-429:rate_limit_exceeded',null,(select t from t0)),'retry',
  'a definite refusal waits for a retry');
select ok((select key_version=2 and next_try_at=(select t from t0)+interval '5 minutes' and lease_token is null
  from private.student_emails where email_key=pg_temp.ckey(2)),'a fresh key, five minutes later');
select is(pg_temp.claim(3,(select t from t0)+interval '4 minutes'),null,'not before the retry time');
select is(pg_temp.claim(3,(select t from t0)+interval '5 minutes'),(pg_temp.row(pg_temp.ckey(2))).id||'|'||
  (pg_temp.row(pg_temp.ckey(2))).id||':2','the retry uses the fresh key');
select is(pg_temp.finish(pg_temp.ckey(2),3,'uncertain','network',null,(select t from t0)+interval '5 minutes'),'retry',
  'an uncertain answer waits for a retry');
select ok((select first_uncertain_at=(select t from t0)+interval '5 minutes' and key_version=2
  and next_try_at=(select t from t0)+interval '15 minutes' from private.student_emails where email_key=pg_temp.ckey(2)),
  'the same key, ten minutes later');
select is(pg_temp.claim(4,(select t from t0)+interval '15 minutes'),(pg_temp.row(pg_temp.ckey(2))).id||'|'||
  (pg_temp.row(pg_temp.ckey(2))).id||':2','an uncertain email keeps its key');
select is(pg_temp.finish(pg_temp.ckey(2),4,'not-taken','http-503',null,(select t from t0)+interval '15 minutes'),'retry',
  'a refusal after an uncertain attempt');
select is((pg_temp.row(pg_temp.ckey(2))).key_version,2,'never a fresh key once an attempt was uncertain');
select is(pg_temp.claim(5,(select t from t0)+interval '23 hours 6 minutes'),null,
  'an uncertain email is never retried after 23 hours');
select ok((select held_at is not null and last_error='delivery-unknown' and sent_at is null and cancelled_at is null
  from private.student_emails where email_key=pg_temp.ckey(2)),'it is held for a person');
select is((public.admin_student_emails(pg_temp.o(2),7)->'emails'->0->>'last_error'),'delivery-unknown',
  'the hold is visible to ops');

-- Sent, with Resend's id; a lost lease counts as uncertain.
select pg_temp.enqueue('confirmation',3);
select is(split_part(pg_temp.claim(6),'|',1),(pg_temp.row(pg_temp.ckey(3))).id::text,'the next email is claimed');
select is(pg_temp.finish(pg_temp.ckey(3),6,'sent',null,'4ef9a417-02e9-4d39-ad75-9611e0fcc33c'),'sent','recorded sent');
select is(pg_temp.finish(pg_temp.ckey(3),6,'sent'),'lease-lost','once');
select ok((select sent_at is not null and provider_email_id='4ef9a417-02e9-4d39-ad75-9611e0fcc33c'
  from private.student_emails where email_key=pg_temp.ckey(3)),'Resend''s id is kept');
select throws_ok($$update private.student_emails set sent_at=null where email_key=pg_temp.ckey(3)$$,'42501',null,
  'a sent email stays sent');
select pg_temp.paid(4);
select pg_temp.enqueue('confirmation',4);
create temporary table t4 as select clock_timestamp() t;
select is(split_part(pg_temp.claim(7,(select t from t4)),'|',1),(pg_temp.row(pg_temp.ckey(4))).id::text,'claimed');
select is(pg_temp.claim(8,(select t from t4)+interval '1 minute'),null,'not while the lease runs');
select is(pg_temp.claim(8,(select t from t4)+interval '3 minutes'),(pg_temp.row(pg_temp.ckey(4))).id||'|'||
  (pg_temp.row(pg_temp.ckey(4))).id||':1','a lost lease is claimed again under the same key');
select is((pg_temp.row(pg_temp.ckey(4))).first_uncertain_at,(select t from t4),
  'the lost attempt counts as uncertain from when it began');
select is(pg_temp.finish(pg_temp.ckey(4),7,'sent'),'lease-lost','the lost worker cannot finish it');
select is(pg_temp.finish(pg_temp.ckey(4),8,'sent',null,null,(select t from t4)+interval '3 minutes'),'sent',
  'the new worker can');

-- ---------------------------------------------------------------------------------------------------------------------
-- 6. What cancels a queued email: a refund, account deletion, a new address, a revoked grant, the 48-hour limit.
-- ---------------------------------------------------------------------------------------------------------------------
select pg_temp.paid(5);
select pg_temp.enqueue('confirmation',5);
update private.payment_orders set status='refunded' where id=pg_temp.o(5);
select is(pg_temp.claim(9),null,'a refunded order''s email is not sent');
select is((pg_temp.row(pg_temp.ckey(5))).cancel_reason,'refunded','cancelled as refunded');
select pg_temp.paid(6);
select pg_temp.enqueue('confirmation',6);
insert into private.account_deletion_jobs(user_id,requested_at,deadline,retry_at)
  values(pg_temp.u(6),now(),now()+interval '720 hours',now());
select is(pg_temp.claim(9),null,'nothing to an account being deleted');
select is((pg_temp.row(pg_temp.ckey(6))).cancel_reason,'account-deleting','cancelled as account-deleting');
select is(pg_temp.snap('confirmation',6),null::jsonb,'and nothing new is due for it');
select pg_temp.paid(7);
select pg_temp.enqueue('confirmation',7);
update auth.users set email='student-email-7-new@example.test' where id=pg_temp.u(7);
select is(pg_temp.claim(9),null,'nothing to an address the account no longer has');
select is((pg_temp.row(pg_temp.ckey(7))).cancel_reason,'address-changed','cancelled as address-changed');
select ok(pg_temp.ckey(7) = any(pg_temp.due_keys()),'the confirmation is due again for the new address');
select is(pg_temp.enqueue('confirmation',7)->>'state','queued','and queues');
select is((pg_temp.row(pg_temp.ckey(7))).recipient,'student-email-7-new@example.test','to the new address');
select is(split_part(pg_temp.claim(10),'|',1),(pg_temp.row(pg_temp.ckey(7))).id::text,'it goes');
select is(pg_temp.finish(pg_temp.ckey(7),10,'sent'),'sent','sent once to the new address');
select pg_temp.paid(8);
select pg_temp.enqueue('confirmation',8);
update public.entitlement_grants set revoked_at=clock_timestamp(),revoked_by='operator:test',
  revoke_reason='Student email test' where order_id=pg_temp.o(8) and plan_part=1;
select is(pg_temp.claim(11),null,'nothing for a revoked plan');
select is((pg_temp.row(pg_temp.ckey(8))).cancel_reason,'grant-revoked','cancelled as grant-revoked');
select pg_temp.paid(9);
select pg_temp.enqueue('confirmation',9);
select is(pg_temp.claim(12,(pg_temp.row(pg_temp.ckey(9))).send_before),null,'not once 48 hours have passed');
select is((pg_temp.row(pg_temp.ckey(9))).cancel_reason,'late','cancelled as late');

-- ---------------------------------------------------------------------------------------------------------------------
-- 7. The pause and the daily cap: emails wait, nothing is lost.
-- ---------------------------------------------------------------------------------------------------------------------
select pg_temp.paid(10);
select pg_temp.enqueue('confirmation',10);
select is(public.admin_set_student_emails('confirmations',false,null,'Ops','pause')->>'state','changed','paused');
select is(pg_temp.claim(13),null,'nothing is claimed while paused');
select ok((select sent_at is null and cancelled_at is null and attempts=0 from private.student_emails
  where email_key=pg_temp.ckey(10)),'the queued email waits');
select pg_temp.paid(11);
select ok(not pg_temp.ckey(11) = any(pg_temp.due_keys()),'nothing new is due while paused');
select is(public.admin_set_student_emails('confirmations',true,null,'Ops','resume')->>'state','changed','resumed');
select is((select starts_from from private.student_email_policy),(select starts_from from first_on),
  'the switch-on time never moves');
select ok(pg_temp.ckey(11) = any(pg_temp.due_keys()),'a payment made during the pause is confirmed after it');
select is(public.admin_set_student_emails(null,null,greatest(pg_temp.today_attempts(),1),'Ops','cap test')->>'state',
  'changed','cap set to today''s attempts');
select is(pg_temp.claim(14),null,'the cap holds the rest until tomorrow');
select is(public.admin_set_student_emails(null,null,50,'Ops','cap restored')->>'state','changed','cap restored');
select is(split_part(pg_temp.claim(14),'|',1),(pg_temp.row(pg_temp.ckey(10))).id::text,'the waiting email goes');
select is(pg_temp.finish(pg_temp.ckey(10),14,'sent'),'sent','sent');
select is(public.admin_set_student_emails('confirmations',false,null,'Ops','confirmations done for this test')->>'state',
  'changed','confirmations off for the reminder tests');

-- ---------------------------------------------------------------------------------------------------------------------
-- 8. Reminders: every paid plan, 7 days and 1 day before its last day, 09:00 to 20:00 Lagos.
-- ---------------------------------------------------------------------------------------------------------------------
select is(public.admin_set_student_emails('reminders',true,null,'Ops','reminders go live')->>'state','changed','reminders on');
select pg_temp.paid(12);
create temporary table l as select pg_temp.last() d;
select is(pg_temp.snap('ending-7d',12,pg_temp.at((select d from l)-7,'08:59:59')),null::jsonb,'not before 09:00');
select is(pg_temp.snap('ending-7d',12,pg_temp.at((select d from l)-7,'09:00'))->>'email_key',
  pg_temp.rkey('ending-7d',12,1,(select d from l)),'7 days before the last day at 09:00 Lagos');
select is(pg_temp.snap('ending-7d',12,pg_temp.at((select d from l)-7,'09:00')) - 'email_key' - 'order_id' - 'user_id'
  - 'recipient', jsonb_build_object('kind','ending-7d','plan_part',1,'last_day',(select d from l),
  'send_before',pg_temp.at((select d from l)-3,'20:00'),'content',jsonb_build_object('first_name','Ada','tier','standard',
  'period','semester','ends_at',private.academic_day_end((select d from l)))),'a reminder holds the plan and its end only');
select ok(pg_temp.snap('ending-7d',12,pg_temp.at((select d from l)-3,'19:59')) is not null
  and pg_temp.snap('ending-7d',12,pg_temp.at((select d from l)-3,'20:00')) is null,'until 20:00 three days before');
select ok(pg_temp.snap('ending-1d',12,pg_temp.at((select d from l)-2,'12:00')) is null
  and pg_temp.snap('ending-1d',12,pg_temp.at((select d from l)-1,'09:00'))->>'email_key'
    = pg_temp.rkey('ending-1d',12,1,(select d from l))
  and pg_temp.snap('ending-1d',12,pg_temp.at((select d from l)-1,'20:00')) is null,'the day before, 09:00 to 20:00');
select ok(pg_temp.rkey('ending-7d',1,1,(select d from l)) = any(pg_temp.due_keys(pg_temp.at((select d from l)-7,'09:00'))),
  'a plan paid before the switch-on gets its reminders');
select ok(not pg_temp.rkey('ending-7d',5,1,(select d from l)) = any(pg_temp.due_keys(pg_temp.at((select d from l)-7,'09:00')))
  and not pg_temp.rkey('ending-7d',6,1,(select d from l)) = any(pg_temp.due_keys(pg_temp.at((select d from l)-7,'09:00')))
  and not pg_temp.rkey('ending-7d',8,1,(select d from l)) = any(pg_temp.due_keys(pg_temp.at((select d from l)-7,'09:00'))),
  'none for a refunded order, a deleting account or a revoked plan');
-- Other full access continuing past the end: no reminder.
select pg_temp.paid(13);
select is(public.admin_grant_access(pg_temp.u(13),150,'Ops','support access')->>'state','granted','longer access granted');
select is(pg_temp.snap('ending-7d',13,pg_temp.at((select d from l)-7,'09:00')),null::jsonb,
  'no reminder while other access continues past the end');
-- A queued reminder is cancelled when the end moves, and a corrected one is due for the new last day.
select is(pg_temp.enqueue('ending-7d',12,pg_temp.at((select d from l)-7,'09:00'))->>'state','queued','reminder queued');
insert into private.academic_term_extensions(term_id,department_id,last_day,set_by,reason)
  select id,pg_temp.dept('accounting'),(select d from l)+7,'test','late exams' from private.academic_terms
  where academic_period_id='30000000-0000-4000-8000-000000000001';
select is(pg_temp.claim(15,pg_temp.at((select d from l)-7,'10:00')),null,'the old reminder does not go');
select is((pg_temp.row(pg_temp.rkey('ending-7d',12,1,(select d from l)))).cancel_reason,'end-moved','cancelled as end-moved');
select ok(pg_temp.rkey('ending-7d',12,1,(select d from l)+7) = any(pg_temp.due_keys(pg_temp.at((select d from l),'09:00'))),
  'a corrected reminder is due for the new last day');
-- Night hours: a reminder waits for 08:00 Lagos.
select is(pg_temp.enqueue('ending-7d',12,pg_temp.at((select d from l),'09:00'))->>'state','queued','corrected reminder queued');
select is(pg_temp.claim(16,pg_temp.at((select d from l),'20:00')),null,'not at 20:00 Lagos');
select is(pg_temp.claim(16,pg_temp.at((select d from l)+1,'07:59')),null,'not before 08:00 Lagos');
select is(split_part(pg_temp.claim(16,pg_temp.at((select d from l)+1,'08:00')),'|',1),
  (pg_temp.row(pg_temp.rkey('ending-7d',12,1,(select d from l)+7))).id::text,'from 08:00 Lagos');
select is(pg_temp.finish(pg_temp.rkey('ending-7d',12,1,(select d from l)+7),16,'sent',null,null,
  pg_temp.at((select d from l)+1,'08:00')),'sent','reminder sent');
-- Two days after payment at the earliest.
select pg_temp.paid(14);
update private.payment_orders set paid_at=pg_temp.at((select d from l),'09:00')-interval '47 hours' where id=pg_temp.o(14);
select is(pg_temp.snap('ending-7d',14,pg_temp.at((select d from l),'09:00')),null::jsonb,
  'no reminder within 48 hours of payment');
select ok(pg_temp.snap('ending-1d',14,pg_temp.at((select d from l)+6,'09:00')) is not null,'the day-before one still goes');

-- Session plans: nothing at the First Semester's end; the Second Semester's end once it is set.
select pg_temp.paid(15, 'standard_session');
select is(pg_temp.snap('confirmation',15),null::jsonb,'(confirmations are off here)');
select is(public.admin_set_student_emails('confirmations',true,null,'Ops','session check')->>'state','changed','on again');
select is((pg_temp.snap('confirmation',15)->'content') - 'paid_at' - 'first_ends_at' - 'second_starts_at',
  jsonb_build_object('first_name','Ada','tier','standard','period','session','amount_kobo',700000,
  'session_label','2026/2027','department','Accounting','level','200L','first_period','First Semester',
  'second_period','Second Semester','second_ends_at',null),'a pending Second Semester has no end yet');
select is((pg_temp.snap('confirmation',15)->'content'->>'second_starts_at')::timestamptz,
  private.academic_day_end((select d from l)+7),'it starts where the First Semester ends');
select ok(pg_temp.snap('ending-7d',15,pg_temp.at((select d from l),'09:00')) is null
  and pg_temp.snap('ending-1d',15,pg_temp.at((select d from l)+6,'09:00')) is null,
  'no reminder while the Second Semester is pending, and none at the First Semester''s end');
insert into private.academic_terms(session_label,academic_period_id,resumes_on,created_by,updated_by)
  values('2026/2027','30000000-0000-4000-8000-000000000002',(select d from l)+21,'test','test');
create temporary table l2 as select last_day d from private.academic_terms
  where academic_period_id='30000000-0000-4000-8000-000000000002';
select pg_temp.paid(16, 'plus_session');
select is((pg_temp.snap('confirmation',16)->'content'->>'second_ends_at')::timestamptz,
  private.academic_day_end((select d from l2)),'a set Second Semester shows its last day');
select is(pg_temp.snap('ending-7d',16,pg_temp.at((select d from l),'09:00')),null::jsonb,
  'nothing at the First Semester''s end');
select is(pg_temp.snap('ending-7d',16,pg_temp.at((select d from l2)-7,'09:00'))->>'email_key',
  pg_temp.rkey('ending-7d',16,2,(select d from l2)),'the reminder is for the Second Semester''s last day');

-- ---------------------------------------------------------------------------------------------------------------------
-- 9. Ops status, retention, the account cascade, and the payment functions unchanged.
-- ---------------------------------------------------------------------------------------------------------------------
-- The name and text are matched case-sensitively: ids are lowercase hex and can contain 'ada'.
select ok(public.admin_student_emails(null,7)::text !~ '@|Ada|Frozen'
  and public.admin_student_emails(null,7)::text !~* 'recipient|subject|body',
  'the status never shows an address, a name, a subject or the email text');
select is(jsonb_array_length(public.admin_student_emails(pg_temp.o(7),7)->'emails'),2,'by order: both of its emails');
select throws_ok($$select public.admin_student_emails(null,91)$$,'22023',null,'at most 90 days');
insert into private.student_emails(email_key,kind,order_id,plan_part,user_id,last_day,recipient,subject,body_text,body_html,
    send_before,created_at)
  values('confirmation:'||gen_random_uuid(),'confirmation',gen_random_uuid(),1,pg_temp.u(2),null,'old@example.test',
    'Old subject','Old text','<p>Old</p>',now()-interval '89 days',now()-interval '91 days');
create temporary table before_purge as select count(*)::int n from private.student_emails;
select is(private.purge_student_emails(),1,'rows older than 90 days are removed');
select is((select count(*)::int from private.student_emails),(select n-1 from before_purge),'newer rows stay');
select ok(exists(select 1 from cron.job where jobname='campusintell-student-email-purge' and schedule='37 3 * * *'
  and command='select private.purge_student_emails()' and active),'the purge runs daily');
create temporary table o3 as select pg_temp.o(3) id;
delete from auth.users where id=pg_temp.u(3);
select is((select count(*)::int from private.student_emails where user_id=pg_temp.u(3)),0,
  'an account''s emails go with the account');
select is((select status||':'||(user_id is null) from private.payment_orders where id=(select id from o3)),'paid:true',
  'the payment record stays, unlinked');
-- Same values as supabase/tests/owner_tester_access.test.sql section 9: this migration replaces no payment function.
select is(md5(pg_get_functiondef(x.fn::regprocedure)), x.expected, x.fn || ' is byte-identical')
  from (values
    ('public.create_payment_order(uuid,text,bigint,uuid,text,text,text)', '9a79a6b94e2e6698e932369932b1e2f2'),
    ('public.fulfil_payment(uuid,text,text,text,bigint,text,text,timestamp with time zone,text,text,bigint)', '74eca8a3dc328b1a7b41a431fcd2aade'),
    ('public.get_my_payment_order(uuid)', '719b432c8de6f780c27a7a3bb6a1abf1'),
    ('public.attach_payment_checkout(uuid,text,text,text,timestamp with time zone)', '44c7b7c3838cdf311073d0546ae22ec0'),
    ('public.claim_payment_checks(integer,boolean,uuid)', 'a8c71a05c3ce0d551f3753fa9a7fbbc4')) x(fn, expected);

select * from finish();
rollback;
