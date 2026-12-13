\connect - supabase_admin
load 'safeupdate';
begin;
select no_plan();
-- Exercise new writes under the hosted safeupdate rule. Existing payments and uses are never rewritten by reporting.
create temporary table safeupdate_probe (value int);
select throws_ok($$update safeupdate_probe set value=1$$,'21000','UPDATE requires a WHERE clause','safeupdate enforced');

create function pg_temp.uid(n int) returns uuid language sql immutable as
  $$select ('ba100000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid$$;
create function pg_temp.oid(n int) returns uuid language sql immutable as
  $$select ('ba200000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid$$;
create function pg_temp.dept(k text) returns uuid language sql stable as $$select id from public.departments where key=k$$;
create function pg_temp.use(n int, used timestamptz, department text default 'accounting', status text default 'paid')
returns void language plpgsql as $$begin
  insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,
    raw_user_meta_data,created_at,updated_at) values ('00000000-0000-0000-0000-000000000000', pg_temp.uid(n),
    'authenticated','authenticated','PRIVATE-STUDENT-'||n||'@example.test','fixture-only',now(),'{}','{}',now(),now());
  update public.profiles set first_name='PRIVATE-STUDENT',department_id=pg_temp.dept(department),
    academic_level_id='20000000-0000-4000-8000-000000000002',academic_period_id='30000000-0000-4000-8000-000000000001'
    where id=pg_temp.uid(n);
  insert into private.payment_orders (id,user_id,request_id,plan_key,tier,period,amount_kobo,currency,ai_sets,
    campus_bot_session_tokens,campus_bot_week_tokens,term_id,term_session_label,term_period_id,department_id,
    profile_revision,provider,status,expires_at,paid_at,list_price_kobo,promo_code,promo_discount_kobo)
    select pg_temp.oid(n),pg_temp.uid(n),gen_random_uuid(),'standard_semester','standard','semester',350000,'NGN',0,
      0,0,t.id,t.session_label,t.academic_period_id,pg_temp.dept(department),1,'fake',status,used+interval '1 hour',
      used,400000,'LEGACY500',50000 from private.academic_terms t order by t.resumes_on limit 1;
  insert into private.promo_code_uses (code,order_id,user_id,plan_key,department_id,academic_level_id,list_price_kobo,
    discount_kobo,amount_kobo,used_at) values ('LEGACY500',pg_temp.oid(n),pg_temp.uid(n),'standard_semester',
    pg_temp.dept(department),'20000000-0000-4000-8000-000000000002',400000,50000,350000,used);
end$$;
create function pg_temp.snap(address text default 'team@example.test', at_time timestamptz default '2026-12-21 08:00+01')
returns jsonb language sql stable as $$select private.promo_report_snapshot('LEGACY500',address,at_time)$$;
create function pg_temp.enqueue(address text default 'team@example.test', at_time timestamptz default '2026-12-21 08:00+01')
returns jsonb language sql as $$select private.enqueue_promo_report(pg_temp.snap(address,at_time),
  'LEGACY500 weekly report: 14–20 Dec 2026','Anonymous frozen report'||chr(10),at_time)$$;

select is((select count(*)::int from unnest(array['private.promo_report_recipients','private.promo_report_exclusions',
  'private.promo_reports']) t, unnest(array['anon','authenticated','service_role']) r,
  unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) p where has_table_privilege(r,t,p)),
  0,'new tables deny every API role');
select ok((select bool_and(relrowsecurity) from pg_class where oid in ('private.promo_report_recipients'::regclass,
  'private.promo_report_exclusions'::regclass,'private.promo_reports'::regclass)),'RLS enabled with no policies');
select ok(not exists(select 1 from pg_policies where schemaname='private' and tablename in
  ('promo_report_recipients','promo_report_exclusions','promo_reports')),'no permissive policy');
select ok(has_function_privilege('service_role',f,'EXECUTE') and not has_function_privilege('authenticated',f,'EXECUTE')
  and not has_function_privilege('anon',f,'EXECUTE'),'only service role: '||f) from unnest(array[
  'public.admin_set_promo_report_to(text,text[],text,text)','public.admin_exclude_promo_report_order(uuid,text,text)',
  'public.due_promo_reports(integer)','public.queue_promo_report(jsonb,text,text)',
  'public.claim_promo_report(uuid)','public.finish_promo_report(uuid,uuid,boolean,text)']) f;
select ok(not has_function_privilege(r,p.oid,'EXECUTE'),'private helper closed: '||p.proname||' to '||r)
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace, unnest(array['anon','authenticated','service_role']) r
  where n.nspname='private' and (p.proname like 'promo_report_%' or p.proname='enqueue_promo_report');
select ok(not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname in ('due_promo_reports','queue_promo_report','claim_promo_report')
    and pg_get_function_arguments(p.oid) ~* 'timestamp|p_now|p_time'),'no API role chooses the queue clock');

select is(public.admin_set_promo_report_to('legacy500',array['TEAM@EXAMPLE.TEST'],'Ops','team inbox')->>'state','changed',
  'operator sets recipients without deployment settings');
select is(public.admin_promo_code_uses('LEGACY500')->'report_to','["team@example.test"]'::jsonb,'addresses lowercased');
select is(public.admin_set_promo_report_to('LEGACY500',array['team@example.test'],'Ops','same inbox')->>'state','unchanged',
  'a repeated list changes nothing');
select throws_ok($$select public.admin_set_promo_report_to('LEGACY500',array['a@example.test','A@example.test'],'Ops','test')$$,
  '22023',null,'duplicate addresses refused');
select throws_ok($$select public.admin_set_promo_report_to('LEGACY500',array['bad'],'Ops','test')$$,'22023',null,'format checked');
select throws_ok($$select public.admin_set_promo_report_to('LEGACY500',array[null::text],'Ops','test')$$,'22023',null,'null refused');
select throws_ok($$select public.admin_set_promo_report_to('LEGACY500',array['1@a.test','2@a.test','3@a.test','4@a.test',
  '5@a.test','6@a.test'],'Ops','test')$$,'22023',null,'at most five');
select throws_ok($$select public.admin_set_promo_report_to('LEGACY500','{}',null,'test')$$,'22023',null,'actor required');
select throws_ok($$select public.admin_set_promo_report_to('LEGACY500','{}','Ops','')$$,'22023',null,'reason required');
select is(public.admin_set_promo_report_to('NOPE500','{}','Ops','test')->>'state','not-found','unknown code');
select ok(exists(select 1 from private.entitlement_events where event='payment.promo-report-to' and actor='operator:Ops'
  and detail->>'reason'='team inbox' and detail->'to'='["team@example.test"]'::jsonb),'recipient change audited');

update private.promo_codes set created_at='2026-12-12 00:00+01' where code='LEGACY500';
select pg_temp.use(1,'2026-12-12 10:00+01');
select pg_temp.use(2,'2026-12-14 23:15Z'); -- 15 December in Lagos
select pg_temp.use(3,'2026-12-20 22:59:59Z'); -- Sunday, just inside the week
select pg_temp.use(4,'2026-12-20 23:00Z'); -- Monday, outside it
select pg_temp.use(5,'2026-12-17 12:00+01','accounting','refunded');
select pg_temp.use(6,'2026-12-17 12:00+01','business-administration');
select pg_temp.use(7,'2026-12-17 12:00+01');
update public.profiles set role='operator' where id=pg_temp.uid(7);
select pg_temp.use(8,'2026-12-17 12:00+01');
insert into private.tester_accounts (user_id,starts_at,expires_at,set_by,reason,updated_at,revoked_at,revoked_by)
  values (pg_temp.uid(8),now()-interval '9 days',now()-interval '2 days','Ops','test account',now(),now(),'Ops');
select pg_temp.use(9,'2026-12-17 12:00+01');
update public.profiles set role='operator' where id=pg_temp.uid(9);
delete from auth.users where id=pg_temp.uid(9);
select pg_temp.use(10,'2026-12-17 12:00+01');
select pg_temp.use(11,'2027-01-20 12:00+01');
select pg_temp.use(12,'2026-12-17 12:00+01');
insert into private.tester_accounts (user_id,starts_at,expires_at,set_by,reason,updated_at)
  values (pg_temp.uid(12),now()-interval '1 day',now()+interval '1 day','Ops','test account',now());
delete from auth.users where id=pg_temp.uid(12);
select pg_temp.use(13,'2026-12-13 10:00+01');
delete from auth.users where id=pg_temp.uid(13);

select throws_ok($$select public.admin_exclude_promo_report_order(gen_random_uuid(),'Ops','test')$$,'22023',null,
  'an order without a recorded use is refused');
select throws_ok($$select public.admin_exclude_promo_report_order(pg_temp.oid(10),'','test')$$,'22023',null,'actor required');
select throws_ok($$select public.admin_exclude_promo_report_order(pg_temp.oid(10),'Ops','')$$,'22023',null,'reason required');
select is(public.admin_exclude_promo_report_order(pg_temp.oid(10),'Ops','in-house test')->>'state','excluded','explicit test excluded');
select is(public.admin_exclude_promo_report_order(pg_temp.oid(10),'Other','different reason')->>'state','unchanged',
  'repeat exclusion leaves the first record alone');
select is((select count(*)::int from private.entitlement_events where event='payment.promo-report-exclude'),1,'audited once');
select is((select actor||':'||reason from private.promo_report_exclusions where order_id=pg_temp.oid(10)),
  'operator:Ops:in-house test','first actor and reason retained');
select is((select kind from private.promo_report_exclusions where order_id=pg_temp.oid(9)),'operator',
  'deleted operator account remains excluded');
select is((select kind from private.promo_report_exclusions where order_id=pg_temp.oid(12)),'tester',
  'deleted tester account remains excluded');

select is(pg_temp.snap('team@example.test','2026-12-21 06:59:59Z')->>'week_start','2026-12-07',
  'Monday before 08 Lagos still has the previous due week');
select is(pg_temp.snap()->>'week_start','2026-12-14','Monday 08 Lagos: the week just ended');
select is(pg_temp.snap('team@example.test','2026-12-27 22:59:59Z')->>'week_start','2026-12-14','Sunday still the same due week');
select is(pg_temp.snap('team@example.test','2026-12-07 08:00+01'),null::jsonb,'nothing before the code started');
select is(pg_temp.snap()->'content'->'week_count','2'::jsonb,'only two counted payments this week');
select is(pg_temp.snap()->'content'->'total_count','4'::jsonb,'four counted uses through Sunday, including deleted student');
select is(pg_temp.snap()->'content'->'week_discount_kobo','100000'::jsonb,'weekly discount exact in kobo');
select is(pg_temp.snap()->'content'->'total_discount_kobo','200000'::jsonb,'total discount exact in kobo');
select is(jsonb_path_query_array(pg_temp.snap()->'content','$.payments[*].day'),
  '["2026-12-12","2026-12-13","2026-12-15","2026-12-20"]'::jsonb,'first report includes all counted uses in Lagos dates');
select is(pg_temp.snap()->'content'->'first_report','true'::jsonb,'first report per address');
select ok(pg_temp.snap()->>'content' !~* 'PRIVATE-STUDENT|@|ba[12]00000|user_id|order_id|level|[0-9]{2}:[0-9]{2}|bachs',
  'snapshot content contains no student identity, order id, level, time or provider detail');
select is((select jsonb_agg(e->'reasons' order by e->>'order_id') from jsonb_array_elements(
  public.admin_promo_code_uses('LEGACY500')->'report_excluded_uses') e),
  '[["refunded"],["other-department"],["operator"],["tester"],["operator"],["manual"],["tester"]]'::jsonb,
  'promo-uses marks every omitted use and why, including other departments');
select throws_ok($$update private.promo_code_uses set amount_kobo=amount_kobo where order_id=pg_temp.oid(10)$$,
  '42501',null,'uses stay append-only');

create temporary table stale as select pg_temp.snap() s;
select public.admin_set_promo_report_to('LEGACY500',array['other@example.test'],'Ops','replace team inbox');
select is((select private.enqueue_promo_report(s,'subject','body','2026-12-21 08:00+01')->>'state' from stale),'changed',
  'a removed address cannot be queued from a stale read');
select public.admin_set_promo_report_to('LEGACY500',array['team@example.test'],'Ops','restore team inbox');
select public.admin_set_promo_code('LEGACY500',false,'Ops','new sales closed');
select is(pg_temp.enqueue()->>'state','queued','reports continue with code off');
select is((select private.enqueue_promo_report(s,'different','text','2026-12-21 08:00+01')->>'state' from stale),'changed',
  'same week cannot be queued twice');
select is((select count(*)::int from private.promo_reports),1,'one code/address/week');
select ok((select content::text !~* 'PRIVATE-STUDENT|@|ba[12]00000|user_id|order_id|level|[0-9]{2}:[0-9]{2}|bachs'
  from private.promo_reports),'stored content is anonymous too');
select throws_ok($$update private.promo_reports set body='changed' where code='LEGACY500'$$,'42501',null,'queued text frozen');
select throws_ok($$truncate private.promo_reports$$,'42501','Promo reports cannot be truncated',
  'report-specific guard refuses truncate');

create temporary table first_claim as select * from public.claim_promo_report('ba300000-0000-4000-8000-000000000001');
select is((select count(*)::int from first_claim),1,'first run claims one report');
select is((select count(*)::int from public.claim_promo_report(gen_random_uuid())),0,'second run cannot claim its lease');
select ok((select attempts=1 and lease_until between clock_timestamp()+interval '119 seconds'
  and clock_timestamp()+interval '121 seconds' from private.promo_reports),'two-minute lease and first attempt');
select is(public.admin_set_promo_report_to('LEGACY500','{}','Ops','stop reports')->>'state','sending',
  'removal waits for an already admitted send');
select is(public.admin_promo_code_uses('LEGACY500')->'report_to','["team@example.test"]'::jsonb,'old list stays until send completes');
select is((select public.finish_promo_report(report_id,gen_random_uuid(),true)->>'state' from first_claim),'lease-lost','wrong token refused');
select throws_ok($$select public.finish_promo_report((select report_id from first_claim),
  'ba300000-0000-4000-8000-000000000001',false,'identity@example.test')$$,'22023',null,'error must be a short safe code');
select is((select public.finish_promo_report(report_id,'ba300000-0000-4000-8000-000000000001',false,'http-500')->>'state'
  from first_claim),'retry','failure waits for retry');
select ok((select next_try_at between clock_timestamp()+interval '299 seconds' and clock_timestamp()+interval '301 seconds'
  from private.promo_reports),'five minutes for first retry');
update private.promo_reports set next_try_at=clock_timestamp()-interval '1 second' where code='LEGACY500';
create temporary table retry as select * from public.claim_promo_report('ba300000-0000-4000-8000-000000000002');
select is((select to_jsonb(retry) from retry),(select to_jsonb(first_claim) from first_claim),'retry gets the same id, recipient, subject and body');
update private.promo_reports set lease_until=clock_timestamp()-interval '1 second' where code='LEGACY500';
select is((select count(*)::int from public.claim_promo_report('ba300000-0000-4000-8000-000000000003')),1,
  'lost worker lease expires before the next five-minute run');
select is((select public.finish_promo_report(report_id,'ba300000-0000-4000-8000-000000000002',true)->>'state' from retry),
  'lease-lost','late worker cannot finish a replacement lease');
select is((select public.finish_promo_report(report_id,'ba300000-0000-4000-8000-000000000003',true)->>'state' from retry),
  'sent','replacement worker marks sent');
select is(pg_temp.snap(),null::jsonb,'later runs that week queue nothing');
select is((public.admin_promo_code_uses('LEGACY500')->'report_last_sent'->0->>'week_start'),'2026-12-14','last sent visible to ops');

select public.admin_set_promo_report_to('LEGACY500',array['team@example.test','new@example.test'],'Ops','association joins');
select is(pg_temp.snap('new@example.test')->'content'->'first_report','true'::jsonb,'new address gets its own first report');
select is(pg_temp.snap('new@example.test')->'content'->'payments',
  (select content->'payments' from private.promo_reports where recipient='team@example.test'),'first report lists all earlier payments');
select is(pg_temp.enqueue('new@example.test')->>'state','queued','new address queues without waiting for next Monday');
select public.admin_set_promo_report_to('LEGACY500',array['team@example.test'],'Ops','remove before delivery');
select is((select count(*)::int from public.claim_promo_report(gen_random_uuid())),0,'nothing unsent goes to removed address');
select ok((select cancelled_at is not null from private.promo_reports where recipient='new@example.test'),'unsent row cancelled');

update private.payment_orders set status='refunded' where id=pg_temp.oid(1);
select public.admin_exclude_promo_report_order(pg_temp.oid(2),'Ops','earlier in-house payment');
create temporary table next_week as select pg_temp.snap('team@example.test','2026-12-28 08:00+01')->'content' c;
select is((select jsonb_build_array(c->'total_count',c->'week_count',c->'earlier_refunded',c->'earlier_removed') from next_week),
  '[3,1,1,1]'::jsonb,'next report lowers total and distinguishes refunded and removed earlier payments');
select is((select c->'first_report' from next_week),'false'::jsonb,'later report is weekly');
select is((select jsonb_path_query_array(c,'$.payments[*].day') from next_week),'["2026-12-21"]'::jsonb,
  'only this week listed after the first report');
select is(pg_temp.snap('team@example.test','2027-01-04 08:00+01')->'content'->'week_count','0'::jsonb,'empty week still due');
select is(pg_temp.snap('team@example.test','2027-01-04 08:00+01')->'content'->'payments','[]'::jsonb,'no list on empty weekly report');
select is(pg_temp.snap('team@example.test','2027-01-04 08:00+01')->>'week_start','2026-12-28','only latest week, never missing backlog');

-- No API role can use a forged snapshot to pick a different due week.
create temporary table forged as select jsonb_set(pg_temp.snap('team@example.test','2026-12-28 08:00+01'),
  '{week_start}','"2026-12-07"') s;
select is((select private.enqueue_promo_report(s,'subject','body','2026-12-28 08:00+01')->>'state' from forged),'changed',
  'candidate cannot choose its own queue week');
select public.admin_set_promo_report_to('LEGACY500',array['hold@example.test'],'Ops','retry hold test');
select pg_temp.enqueue('hold@example.test');
update private.promo_reports set attempts=12 where recipient='hold@example.test';
create temporary table hold as select * from public.claim_promo_report('ba300000-0000-4000-8000-000000000004');
select public.finish_promo_report(report_id,'ba300000-0000-4000-8000-000000000004',false,'network') from hold;
select ok((select next_try_at between clock_timestamp()+interval '3599 seconds' and clock_timestamp()+interval '3601 seconds'
  from private.promo_reports where recipient='hold@example.test'),'retry delay capped at one hour');
update private.promo_reports set first_attempt_at=clock_timestamp()-interval '23 hours',next_try_at=clock_timestamp()
  where recipient='hold@example.test';
select is((select count(*)::int from public.claim_promo_report(gen_random_uuid())),0,'never retry after idempotency safety window');
select is((public.admin_promo_code_uses('LEGACY500')->'reports_unsent'->0->>'last_error'),'delivery-unknown','uncertain delivery visible to ops');
select is(public.admin_set_promo_report_to('LEGACY500','{}','Ops','stop reports')->>'state','changed','none stops reports');
select is(public.admin_promo_code_uses('LEGACY500')->'report_to','[]'::jsonb,'no active address');

select * from finish();
rollback;
