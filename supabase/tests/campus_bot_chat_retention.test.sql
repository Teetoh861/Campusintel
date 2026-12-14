-- supabase/tests/campus_bot_chat_retention.test.sql — How long saved Campus Bot chats are kept
-- (20261214100000_campus_bot_page.sql): 12 months with a paid Plus plan, 6 months with a paid Standard plan or free
-- access, 90 days otherwise; a plan keeps its period for 30 days after it ends (owner decision D4), a paid plan waiting
-- for its semester counts, and a refunded plan never does. The daily job deletes each student's chats past that
-- student's own keep period, oldest first and a set number of students a run, never a chat whose reply is being
-- written, and removes the empty chats a failed first message left. Usage rows stay. Everything rolls back.
begin;
select no_plan();

-- The running First Semester began 100 days ago; nothing else is in the calendar (as campus_bot_topic_sets.test.sql).
delete from private.academic_term_extensions;
delete from private.academic_terms where session_label <> '2026/2027';
update private.academic_terms set resumes_on = (now() at time zone 'Africa/Lagos')::date - 100;

create function pg_temp.u(n int) returns uuid language sql immutable as
  $$select ('cd100000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid$$;
create function pg_temp.s(n int) returns uuid language sql immutable as
  $$select ('cd200000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid$$;
create function pg_temp.r(code text) returns uuid language sql stable security definer as
  $$select repository_course_id from public.institutional_courses where course_code=code limit 1$$;
create function pg_temp.student(n int) returns void language plpgsql as $$begin
  insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,
    raw_user_meta_data,created_at,updated_at) values('00000000-0000-0000-0000-000000000000',pg_temp.u(n),
    'authenticated','authenticated','chat-keep-'||n||'@example.test','fixture-only',now(),'{}','{}',now(),now());
  insert into auth.sessions(id,user_id,created_at,updated_at) values(pg_temp.s(n),pg_temp.u(n),now(),now());
  update public.profiles set first_name='Ada',department_id='10000000-0000-4000-8000-000000000002',
    academic_level_id='20000000-0000-4000-8000-000000000002',academic_period_id='30000000-0000-4000-8000-000000000001'
    where id=pg_temp.u(n);
end$$;
create function pg_temp.paid(n int, plan text default 'standard_semester') returns uuid language plpgsql as $$
declare o uuid;
begin
  o := (public.create_payment_order(pg_temp.s(n),plan,(select revision from public.profiles where id=pg_temp.u(n)),
    gen_random_uuid(),'/access','fake')->'order'->>'id')::uuid;
  perform public.attach_payment_checkout(o,'fake','chk_'||replace(o::text,'-',''),'https://checkout.example.test/c/'||o,
    clock_timestamp()+interval '1 hour');
  perform public.fulfil_payment(o,'fake','ch_'||replace(o::text,'-',''),'succeeded',
    case plan when 'plus_semester' then 600000 else 400000 end,'NGN','card',clock_timestamp(),'webhook','test');
  return o;
end$$;
-- Free access (Early Access) ending at p_ends, and the free pass.
create function pg_temp.early(n int, p_ends timestamptz default clock_timestamp() + interval '20 days') returns void
  language sql as $$
  insert into public.entitlement_grants (user_id, source, starts_at, ends_at, ai_terms, ai_units, created_by)
  values (pg_temp.u(n), 'early_access', p_ends - interval '40 days', p_ends, 'uncapped', null, 'chat-keep-test') $$;
create function pg_temp.pass(n int) returns void language sql as $$
  insert into public.entitlement_grants (user_id, source, trial_policy, starts_at, ends_at, ai_terms, ai_units, created_by)
  values (pg_temp.u(n), 'trial', 'discovery', clock_timestamp() - interval '1 hour', clock_timestamp() + interval '2 days',
    'capped', 1, 'chat-keep-test') $$;
create function pg_temp.keep(n int, p_at timestamptz default clock_timestamp()) returns interval language sql stable
  security definer as $$select private.campus_bot_chat_keep(pg_temp.u(n), p_at)$$;
-- A student's paid grant: its end as course access uses it.
create function pg_temp.paid_end(n int) returns timestamptz language sql stable security definer as
  $$select private.grant_effective_end(g) from public.entitlement_grants g
    where g.user_id = pg_temp.u(n) and g.source = 'paid' order by g.created_at desc limit 1$$;
-- A saved chat whose last message was p_age ago, with its two messages.
create function pg_temp.chat(n int, p_title text, p_age interval) returns uuid language plpgsql as $$
declare v uuid;
begin
  insert into private.campus_bot_chats (user_id, course_id, title, message_count, last_message_at, created_at)
    values (pg_temp.u(n), pg_temp.r('BUA201'), p_title, 2, clock_timestamp() - p_age, clock_timestamp() - p_age)
    returning id into v;
  insert into private.campus_bot_chat_messages (chat_id, seq, role, text, reply, request_id)
    values (v, 1, 'student', 'What is planning?', null, gen_random_uuid()),
      (v, 2, 'bot', 'Planning is deciding in advance.',
        '{"in_notes":true,"verdict":"none","check":null,"memory_trick":null}'::jsonb, gen_random_uuid());
  return v;
end $$;
-- An empty chat, as a first message still being answered (or one that failed) leaves it.
create function pg_temp.empty_chat(n int, p_age interval) returns uuid language sql as
  $$insert into private.campus_bot_chats (user_id, course_id, created_at)
    values (pg_temp.u(n), pg_temp.r('BUA201'), clock_timestamp() - p_age) returning id$$;
-- A usage row for a chat, reserved p_age ago (a reply being written), or consumed.
create function pg_temp.usage_row(n int, p_chat uuid, p_age interval, p_state text default 'reserved') returns uuid
  language sql as $$
  insert into private.campus_bot_replies (user_id, feature, request_id, chat_id, course_id, state, outcome, funding_source,
      reserved_tokens, charged_tokens, model, provider_model, price_weight, written_token_weight, read_tokens_max,
      written_tokens_max, reserved_at, settled_at)
  values (pg_temp.u(n), 'chat', gen_random_uuid(), p_chat, pg_temp.r('BUA201'), p_state,
    case when p_state = 'consumed' then 'answered' end, 'paid', 25500, case when p_state = 'consumed' then 7750 end,
    'haiku', 'claude-haiku-5-5', 1, 5, 18000, 1500, clock_timestamp() - p_age,
    case when p_state = 'consumed' then clock_timestamp() - p_age end)
  returning id $$;
create function pg_temp.there(p_chat uuid) returns boolean language sql stable security definer as
  $$select exists (select 1 from private.campus_bot_chats where id = p_chat)$$;

select public.admin_set_sales_open(true, 'Ops', 'chat keep test');

-- 1. The schedule ---------------------------------------------------------------------------------------------------
select ok(exists (select 1 from cron.job where jobname = 'campusintell-campus-bot-chat-purge' and active
    and schedule = '41 2 * * *' and command = 'select private.purge_campus_bot_chats(2000)'),
  'the job runs every day, looking at up to 2,000 students a run');
select throws_ok($$select private.purge_campus_bot_chats(0)$$, '22023', null, 'a run looks at one student or more');

-- 2. Keep periods ---------------------------------------------------------------------------------------------------
select pg_temp.student(1);
select is(pg_temp.keep(1), interval '90 days', 'no plan: 90 days');
select pg_temp.student(2);
select pg_temp.pass(2);
select is(pg_temp.keep(2), interval '90 days', 'the free pass: 90 days');

select pg_temp.student(3);
create temporary table o3 as select pg_temp.paid(3) id;
select isnt(pg_temp.paid_end(3), null, 'the Standard plan is bound to the running semester');
select is(pg_temp.keep(3), interval '6 months', 'a paid Standard plan: 6 months');
select is(pg_temp.keep(3, pg_temp.paid_end(3) + interval '29 days'), interval '6 months',
  '29 days after the plan ends, its keep period still applies');
select is(pg_temp.keep(3, pg_temp.paid_end(3) + interval '31 days'), interval '90 days', 'after 30 days, 90 days');

select pg_temp.student(4);
create temporary table o4 as select pg_temp.paid(4, 'plus_semester') id;
select is(pg_temp.keep(4), interval '12 months', 'a paid Plus plan: 12 months');
select is(pg_temp.keep(4, pg_temp.paid_end(4) + interval '29 days'), interval '12 months', 'with the same 30 days'' grace');
select is(pg_temp.keep(4, pg_temp.paid_end(4) + interval '31 days'), interval '90 days', 'then 90 days');

select pg_temp.student(5);
select pg_temp.early(5, clock_timestamp() - interval '20 days');
select is(pg_temp.keep(5), interval '6 months', 'free access that ended 20 days ago: still 6 months');
select is(pg_temp.keep(5, clock_timestamp() + interval '11 days'), interval '90 days', '30 days after it ended: 90 days');

select pg_temp.student(6);
select pg_temp.early(6);
create temporary table o6 as select pg_temp.paid(6, 'plus_semester') id;
select is(pg_temp.keep(6), interval '12 months', 'free access and a Plus plan: the longer period');

select pg_temp.student(7);
create temporary table o7 as select pg_temp.paid(7, 'plus_semester') id;
update public.entitlement_grants set revoked_at = clock_timestamp(), revoked_by = 'refund:test', revoke_reason = 'refunded'
  where user_id = pg_temp.u(7) and source = 'paid';
select is(pg_temp.keep(7), interval '90 days', 'a refunded plan never counts');

select pg_temp.student(8);
create temporary table o8 as select pg_temp.paid(8) id;
update public.entitlement_grants set course_term_id = null where user_id = pg_temp.u(8) and source = 'paid';
select is(pg_temp.paid_end(8), null, 'a paid plan waiting for its semester has no end yet');
select is(pg_temp.keep(8), interval '6 months', 'and counts as current');

-- 3. The daily job --------------------------------------------------------------------------------------------------
-- Student 1 (90 days): one chat past it, one not; a reply being written in an old chat; a reply abandoned long ago.
create temporary table c as select
  pg_temp.chat(1, 'Past 90 days', interval '100 days') s1_old,
  pg_temp.chat(1, 'Within 90 days', interval '80 days') s1_new,
  pg_temp.chat(1, 'Being answered', interval '120 days') s1_busy,
  pg_temp.chat(1, 'Abandoned reply', interval '121 days') s1_stale,
  pg_temp.empty_chat(1, interval '2 hours') s1_empty_old,
  pg_temp.empty_chat(1, interval '10 minutes') s1_empty_new,
  pg_temp.chat(3, 'Within 6 months', interval '100 days') s3_new,
  pg_temp.chat(3, 'Past 6 months', interval '200 days') s3_old,
  pg_temp.chat(4, 'Within 12 months', interval '300 days') s4_new,
  pg_temp.chat(4, 'Past 12 months', interval '400 days') s4_old,
  pg_temp.chat(5, 'Free access in its grace', interval '100 days') s5_grace;
create temporary table usage as select
  pg_temp.usage_row(1, (select s1_busy from c), interval '30 seconds') busy,
  pg_temp.usage_row(1, (select s1_stale from c), interval '1 hour') stale,
  pg_temp.usage_row(1, (select s1_old from c), interval '100 days', 'consumed') spent,
  pg_temp.usage_row(1, (select s1_empty_old from c), interval '2 hours') empty_stale;

select is(private.purge_campus_bot_chats(1), 2,
  'one student a run: the empty chat left 2 hours ago, then the student whose oldest chat is oldest');
select ok(not pg_temp.there((select s4_old from c)) and pg_temp.there((select s4_new from c)),
  'a Plus student''s chat past 12 months goes; one within it stays');
select ok(not pg_temp.there((select s1_empty_old from c)) and pg_temp.there((select s1_empty_new from c)),
  'an empty chat goes after an hour; one still being answered stays');
select ok(pg_temp.there((select s1_old from c)), 'the other students wait for the next run');

select is(private.purge_campus_bot_chats(2000), 3, 'the next run deletes the rest');
select ok(not pg_temp.there((select s1_old from c)) and pg_temp.there((select s1_new from c)),
  'without a plan: past 90 days goes, within it stays');
select ok(pg_temp.there((select s1_busy from c)), 'a chat whose reply is being written stays');
select ok(not pg_temp.there((select s1_stale from c)), 'a reply abandoned long ago does not hold its chat');
select ok(not pg_temp.there((select s3_old from c)) and pg_temp.there((select s3_new from c)),
  'a Standard student''s chat past 6 months goes; one within it stays');
select ok(pg_temp.there((select s5_grace from c)), 'free access in its 30 days'' grace keeps its 6 months');
select is((select count(*)::integer from private.campus_bot_chat_messages m
    where m.chat_id in ((select s1_old from c), (select s3_old from c), (select s4_old from c))), 0,
  'a deleted chat''s messages go with it');
select is((select count(*)::integer from private.campus_bot_replies r
    where r.id in ((select busy from usage), (select stale from usage), (select spent from usage),
      (select empty_stale from usage))), 4, 'usage rows are never touched');
select is(private.purge_campus_bot_chats(2000), 0, 'running it again deletes nothing more');

-- 4. Deleting an account deletes its chats ----------------------------------------------------------------------
delete from auth.users where id = pg_temp.u(1);
select is((select count(*)::integer from private.campus_bot_chats where user_id = pg_temp.u(1)), 0,
  'an account''s chats go with it');
select is((select count(*)::integer from private.campus_bot_chat_messages
    where chat_id in ((select s1_new from c), (select s1_busy from c))), 0, 'and their messages');

select * from finish();
rollback;
