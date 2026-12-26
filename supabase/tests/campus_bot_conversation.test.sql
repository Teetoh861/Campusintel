-- supabase/tests/campus_bot_conversation.test.sql — The Campus Bot page's conversation
-- (20261215100000_campus_bot_conversation.sql, owner decisions of 14 December 2026): a follow-up (no topic, nothing to
-- search) gets the topic of the chat's latest reply that is neither a redirect nor a clarifying question (that reply's
-- first source's topic, else the topic it was about, flashcards included) while it is readable, sent whole with the
-- other passages that reply cited, and saved as the request's topic; none after a reply from beyond the study guide, a
-- clarifying question alone, or a topic no longer readable; a topic the page names keeps nothing else; a typed message
-- keeps up to three passages the last reply drew on; begin lists the course's topics; finish accepts the reply saved
-- before and each kind, and refuses what a kind may not have; a clarifying question offers this course's topics only;
-- and the review's sample, the service role's alone, chooses passages as begin chooses them.
-- The provider is never called: each result is reported to the finish function as the server reports it.
-- Everything rolls back.
begin;
select no_plan();
-- BEGIN package-24dec: this test reads the site as it was before the owner's package of 24 Dec 2026.
do $package_24dec$
declare
  package constant uuid := '00000000-0000-4000-8000-000000000081';
  created uuid[] := (select array_agg(c.id) from public.courses c
    where exists (select 1 from public.managed_content_items i where i.course_id = c.id and i.created_by = package)
      and not exists (select 1 from public.managed_content_items i where i.course_id = c.id and i.created_by <> package));
  touched uuid[] := (select array_agg(distinct item_id) from public.managed_content_publications where acted_by = package);
begin
  delete from public.managed_content_publications p using public.managed_content_items i
    where i.id = p.item_id and package in (p.acted_by, i.created_by);
  delete from public.managed_content_reviews r using public.managed_content_items i
    where i.id = r.item_id and package in (r.reviewed_by, i.created_by);
  update public.managed_content_items i set
      current_revision = (select max(v.revision) from public.managed_content_revisions v where v.item_id = i.id and v.authored_by <> package),
      approved_revision = (select r.revision from public.managed_content_reviews r where r.item_id = i.id and r.decision = 'approved'
        order by r.lock_version desc limit 1),
      (published_revision, published_parent_revision, lock_version) = (select p.revision, p.parent_revision, p.lock_version
        from public.managed_content_publications p where p.item_id = i.id order by p.lock_version desc limit 1)
    where i.created_by <> package and i.id = any (touched);
  delete from public.managed_content_revisions where authored_by = package;
  delete from public.managed_content_items where created_by = package and parent_item_id is not null;
  delete from public.managed_content_items where created_by = package;
  delete from private.campus_bot_courses where course_id = any (created);
  delete from public.course_applicability a using public.institutional_courses c
    where c.id = a.institutional_course_id and c.repository_course_id = any (created);
  delete from public.institutional_courses where repository_course_id = any (created);
  delete from public.courses where id = any (created);
end $package_24dec$;
-- END package-24dec
select is(array[private.calc_20dec_acs213_theory('rollback'), private.calc_20dec_lag_bua210_theory('rollback'), private.calc_20dec_bua203_theory('rollback'), private.calc_20dec_acs317_theory('rollback'),
    private.calc_20dec_fin_cm101_theory('rollback'), private.calc_20dec_lag_fin343_theory('rollback'), private.calc_20dec_lag_acs317_theory('rollback'), private.calc_20dec_eco101_theory('rollback'),
    private.calc_20dec_acs_cm205_theory('rollback'), private.calc_20dec_acs_cm203_theory('rollback'), private.calc_20dec_tax_cm213_theory('rollback'), private.calc_20dec_tax_cm212_theory('rollback'),
    private.calc_20dec_ams103_theory('rollback'), private.calc_20dec_lag_acs209_theory('rollback'), private.calc_20dec_lag_acs213_theory('rollback'), private.calc_20dec_fin101_theory('rollback'),
    private.calc_20dec_acc101_theory('rollback'), private.calc_20dec_acs_cm207_guide('rollback'), private.calc_20dec_tax_cm313_guide('rollback'), private.calc_20dec_tax_cm211_guide('rollback'),
    private.calc_20dec_pul101_guide('rollback'), private.calc_20dec_pul_cm201_guide('rollback'), private.calc_20dec_prm203_guide('rollback'), private.calc_20dec_prm201_guide('rollback'),
    private.calc_20dec_prm101_guide('rollback'), private.calc_20dec_lag_fin341_guide('rollback'), private.calc_20dec_lag_ehr215_guide('rollback'), private.calc_20dec_lag_ehr213_guide('rollback'),
    private.calc_20dec_lag_ehr210_guide('rollback'), private.calc_20dec_lag_ehr121_guide('rollback'), private.calc_20dec_lag_ehr111_guide('rollback'), private.calc_20dec_ins307_guide('rollback'),
    private.calc_20dec_ins305_guide('rollback'), private.calc_20dec_ins303_guide('rollback'), private.calc_20dec_ins101_guide('rollback'), private.calc_20dec_ins_cm205_guide('rollback'),
    private.calc_20dec_ins_cm203_guide('rollback'), private.calc_20dec_ins_cm201_guide('rollback'), private.calc_20dec_fin_cm315_guide('rollback'), private.calc_20dec_fin_cm305_guide('rollback'),
    private.calc_20dec_fin_cm217_guide('rollback'), private.calc_20dec_ehr207_guide('rollback'), private.calc_20dec_ehr203_guide('rollback'), private.calc_20dec_ehr201_guide('rollback'),
    private.calc_20dec_ehr101_guide('rollback'), private.calc_20dec_eco205_guide('rollback'), private.calc_20dec_bua321_guide('rollback'), private.calc_20dec_bua319_guide('rollback'),
    private.calc_20dec_acs207_guide('rollback'), private.calc_20dec_acc_cm203_guide('rollback'), private.calc_20dec_acs213_guide('rollback'), private.calc_20dec_lag_bua210_guide('rollback'),
    private.calc_20dec_bua203_guide('rollback'), private.calc_20dec_acs317_guide('rollback'), private.calc_20dec_fin313_guide('rollback'), private.calc_20dec_fin_cm101_guide('rollback'),
    private.calc_20dec_lag_acs209_guide('rollback'), private.calc_20dec_lag_acs213_guide('rollback'), private.calc_20dec_fin_cm317_guide('rollback'), private.calc_20dec_ams103_guide('rollback'),
    private.calc_20dec_bua310_guide('rollback'), private.calc_20dec_eco203_guide('rollback'), private.calc_20dec_eco101_guide('rollback'), private.calc_20dec_fin_cm215_guide('rollback'),
    private.calc_20dec_lag_fin203_guide('rollback'), private.calc_20dec_fin_cm303_guide('rollback'), private.calc_20dec_acs_cm205_guide('rollback'), private.calc_20dec_acs_cm203_guide('rollback'),
    private.calc_20dec_tax_cm213_guide('rollback'), private.calc_20dec_tax_cm212_guide('rollback'), private.calc_20dec_lag_fin343_guide('rollback'), private.calc_20dec_lag_acs317_guide('rollback'),
    private.calc_20dec_fin101_guide('rollback'), private.calc_20dec_acc101_guide('rollback'), private.calc_20dec_fin_cm313_guide('rollback'), private.calc_20dec_bua305_guide('rollback'),
    private.calc_20dec_acc_cm201_guide('rollback')],
  array_fill('rolled-back'::text, array[77]), 'the calculations update of 20 Dec 2026: its 77 guide, home page and theory layers (20261220120000-20261220141600) rolled back for this earlier-layer test');
select is(array[private.official_bank_acs317_calc_20dec_revision('rollback'), private.official_bank_fin313_calc_20dec_revision('rollback'), private.official_bank_fin_cm101_calc_20dec_revision('rollback'), private.official_bank_fin_cm317_calc_20dec('rollback'),
    private.official_bank_ams103_calc_20dec('rollback'), private.official_bank_bua310_calc_20dec('rollback'), private.official_bank_eco203_calc_20dec('rollback'), private.official_bank_eco101_calc_20dec('rollback'),
    private.official_bank_fin_cm215_calc_20dec('rollback'), private.official_bank_lag_fin203_calc_20dec('rollback'), private.official_bank_fin_cm303_calc_20dec('rollback'), private.official_bank_acs_cm205_calc_20dec('rollback'),
    private.official_bank_acs_cm203_calc_20dec('rollback'), private.official_bank_tax_cm213_calc_20dec('rollback'), private.official_bank_tax_cm212_calc_20dec('rollback'), private.official_bank_lag_fin343_calc_20dec('rollback'),
    private.official_bank_lag_acs317_calc_20dec('rollback'), private.official_bank_fin101_calc_20dec('rollback'), private.official_bank_acc101_calc_20dec('rollback'), private.official_bank_fin_cm313_calc_20dec('rollback'),
    private.official_bank_bua305_calc_20dec('rollback'), private.official_bank_acc_cm201_calc_20dec('rollback'), private.official_bank_acs317_context_20dec_revision('rollback'), private.official_bank_fin313_context_20dec_revision('rollback'),
    private.official_bank_fin_cm101_context_20dec_revision('rollback'), private.official_bank_bua203_context_20dec_revision('rollback'), private.official_bank_tax_cm213_context_20dec('rollback'), private.official_bank_tax_cm212_context_20dec('rollback'),
    private.official_bank_pul_cm201_context_20dec('rollback'), private.official_bank_prm207_context_20dec('rollback'), private.official_bank_prm205_context_20dec('rollback'), private.official_bank_prm203_context_20dec('rollback'),
    private.official_bank_prm201_context_20dec('rollback'), private.official_bank_prm101_context_20dec('rollback'), private.official_bank_lag_fin341_context_20dec('rollback'), private.official_bank_lag_fin203_context_20dec('rollback'),
    private.official_bank_lag_acs317_context_20dec('rollback'), private.official_bank_lag_acs209_context_20dec('rollback'), private.official_bank_ins307_context_20dec('rollback'), private.official_bank_ins303_context_20dec('rollback'),
    private.official_bank_ins301_context_20dec('rollback'), private.official_bank_ins101_context_20dec('rollback'), private.official_bank_ins_cm205_context_20dec('rollback'), private.official_bank_fin101_context_20dec('rollback'),
    private.official_bank_fin_cm317_context_20dec('rollback'), private.official_bank_fin_cm315_context_20dec('rollback'), private.official_bank_fin_cm313_context_20dec('rollback'), private.official_bank_fin_cm305_context_20dec('rollback'),
    private.official_bank_fin_cm303_context_20dec('rollback'), private.official_bank_fin_cm215_context_20dec('rollback'), private.official_bank_ent211_context_20dec('rollback'), private.official_bank_ehr207_context_20dec('rollback'),
    private.official_bank_ehr201_context_20dec('rollback'), private.official_bank_ehr101_context_20dec('rollback'), private.official_bank_eco203_context_20dec('rollback'), private.official_bank_eco201_context_20dec('rollback'),
    private.official_bank_bua310_context_20dec('rollback'), private.official_bank_bua305_context_20dec('rollback'), private.official_bank_acs101_context_20dec('rollback'), private.official_bank_acs_cm205_context_20dec('rollback'),
    private.official_bank_acs_cm203_context_20dec('rollback'), private.official_bank_acc101_context_20dec('rollback'), private.official_bank_acc_cm201_context_20dec('rollback')],
  array_fill('rolled-back'::text, array[63]), 'the calculations update of 20 Dec 2026: its 63 bank revisions (20261220100000-20261220112200) rolled back for this earlier-layer test');
-- BEGIN handoff-8dec rollback
select is(private.handoff_8dec_acs317_guide('rollback'), 'rolled-back', 'ACS317: 8 Dec guide rolled back for this earlier-layer test');
select is(private.handoff_8dec_gst111_guide('rollback'), 'rolled-back', 'GST111: 8 Dec guide rolled back for this earlier-layer test');
select is(private.handoff_8dec_lag_acs317_guide('rollback'), 'rolled-back', 'LAG-ACS317: 8 Dec guide rolled back for this earlier-layer test');
select is(private.handoff_8dec_lag_fin321_guide('rollback'), 'rolled-back', 'LAG-FIN321: 8 Dec guide rolled back for this earlier-layer test');
select is(private.handoff_8dec_fin_cm317_guide('rollback'), 'rolled-back', 'FIN-CM317: 8 Dec guide rolled back for this earlier-layer test');
select is(private.handoff_8dec_fin_cm315_guide('rollback'), 'rolled-back', 'FIN-CM315: 8 Dec guide rolled back for this earlier-layer test');
select is(private.handoff_8dec_fin_cm305_guide('rollback'), 'rolled-back', 'FIN-CM305: 8 Dec guide rolled back for this earlier-layer test');
select is(private.study_guide('study_guide_gst212', 'rollback'), 'rolled-back', 'GST212: first 8 Dec guide rolled back for this earlier-layer test');
select is(private.study_guide('study_guide_gst112', 'rollback'), 'rolled-back', 'GST112: first 8 Dec guide rolled back for this earlier-layer test');
select is(array[private.official_bank_gst212_answers_24dec('rollback'), private.official_bank_gst111_answers_24dec('rollback')], array_fill('rolled-back'::text, array[2]), 'the GST answers of 24 Dec 2026 rolled back for this earlier-layer test');
select is(private.official_bank_acs317_revision('rollback'), 'unchanged', 'ACS317: handoff bank rolled back for this earlier-layer test');
select is(private.official_bank_gst212('rollback'), 'rolled-back', 'GST212: handoff bank rolled back for this earlier-layer test');
select is(private.official_bank_gst112('rollback'), 'rolled-back', 'GST112: handoff bank rolled back for this earlier-layer test');
select is(private.official_bank_gst111_revision('rollback'), 'rolled-back', 'GST111: handoff bank rolled back for this earlier-layer test');
select is(private.official_bank_lag_acs317_revision('rollback'), 'unchanged', 'LAG-ACS317: handoff bank rolled back for this earlier-layer test');
select is(private.official_bank_lag_fin321_revision('rollback'), 'unchanged', 'LAG-FIN321: handoff bank rolled back for this earlier-layer test');
select is(private.official_bank_fin_cm317_revision('rollback'), 'unchanged', 'FIN-CM317: handoff bank rolled back for this earlier-layer test');
select is(private.official_bank_fin_cm315_revision('rollback'), 'unchanged', 'FIN-CM315: handoff bank rolled back for this earlier-layer test');
select is(private.official_bank_fin_cm305_revision('rollback'), 'unchanged', 'FIN-CM305: handoff bank rolled back for this earlier-layer test');
-- END handoff-8dec rollback

-- The running First Semester began 100 days ago; nothing else is in the calendar (as campus_bot_course_chat.test.sql).
delete from private.academic_term_extensions;
delete from private.academic_terms where session_label <> '2026/2027';
update private.academic_terms set resumes_on = (now() at time zone 'Africa/Lagos')::date - 100;

-- Helpers ------------------------------------------------------------------------------------------------------------
create function pg_temp.u(n int) returns uuid language sql immutable as
  $$select ('cd100000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid$$;
create function pg_temp.s(n int) returns uuid language sql immutable as
  $$select ('cd200000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid$$;
create function pg_temp.q(n int) returns uuid language sql immutable as
  $$select ('cd300000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid$$;
create function pg_temp.r(code text) returns uuid language sql stable security definer as
  $$select repository_course_id from public.institutional_courses where course_code=code limit 1$$;
-- A course's n-th published study guide topic, in page order.
create function pg_temp.topic(code text, n int default 1) returns uuid language sql stable security definer as
  $$select i.id from public.managed_content_items i where i.course_id = pg_temp.r(code) and i.kind = 'note'
      and i.published_revision is not null order by i.position nulls last, i.created_at, i.id offset n - 1 limit 1$$;
create function pg_temp.passages(item uuid) returns integer language sql stable security definer as
  $$select count(*)::int from private.note_passages where item_id = item$$;
create function pg_temp.student(n int) returns void language plpgsql as $$begin
  insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,
    raw_user_meta_data,created_at,updated_at) values('00000000-0000-0000-0000-000000000000',pg_temp.u(n),
    'authenticated','authenticated','conversation-'||n||'@example.test','fixture-only',now(),'{}','{}',now(),now());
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
-- A course chat message as the server sends it: a typed message's words, or '' for a follow-up or a button.
create function pg_temp.cc(n int, req int, chat uuid, item uuid, query text) returns jsonb language sql as
  $$select public.begin_campus_bot_course_chat(pg_temp.s(n), pg_temp.q(req), pg_temp.r('BUA201'), chat, item, query, true)$$;
create function pg_temp.usage() returns jsonb language sql immutable as
  $$select jsonb_build_object('provider','anthropic','model','claude-haiku-5-5','inputTokens',6000,'outputTokens',350,
    'cacheReadInputTokens',0,'cacheCreationInputTokens',0,'estimatedCostUsd',0.0008,'durationMs',900)$$;
-- A reply of a kind, as the server reports it: no verdict, check or trick unless given.
create function pg_temp.kind(k text, extra jsonb default '{}') returns jsonb language sql immutable as
  $$select jsonb_build_object('text', 'A reply.', 'kind', k, 'in_notes', k in ('answer', 'pushback'), 'verdict', 'none',
    'check', null, 'memory_trick', null) || extra$$;
-- A source: the i-th passage (from 0) a begin result sent.
create function pg_temp.src(p jsonb, i int default 0) returns jsonb language sql immutable as
  $$select jsonb_build_object('kind','guide','item_id',p->'passages'->i->>'item_id','ordinal',(p->'passages'->i->>'ordinal')::int,
    'topic_number',(p->'passages'->i->>'topic_number')::int,'lesson',null)$$;
-- A source on a topic's passage by its ordinal.
create function pg_temp.at(item uuid, ord int, num int) returns jsonb language sql immutable as
  $$select jsonb_build_object('kind','guide','item_id',item,'ordinal',ord,'topic_number',num,'lesson',null)$$;
create function pg_temp.fin(n int, started jsonb, reply jsonb, sources jsonb default '[]', message text default 'Explain to me',
  action text default null) returns jsonb language sql as
  $$select public.finish_campus_bot_course_chat(pg_temp.u(n), (started->>'reply_id')::uuid, 'answered', message, action, null,
    reply, sources, 'course-chat-v2', pg_temp.usage())$$;
create function pg_temp.release(n int, started jsonb) returns jsonb language sql as
  $$select public.finish_campus_bot_course_chat(pg_temp.u(n), (started->>'reply_id')::uuid, 'failed', null, null, null,
    null, '[]', null, null)$$;
-- finish's checks of a reply's shape, which come before it looks for the reply: an unknown reply id is "not-found".
create function pg_temp.shape(reply jsonb, sources jsonb default '[]') returns jsonb language sql as
  $$select public.finish_campus_bot_course_chat(pg_temp.u(1), gen_random_uuid(), 'answered', 'Explain to me', null, null,
    reply, sources, 'course-chat-v2', pg_temp.usage())$$;
create temporary table outcome (step text primary key, result jsonb) on commit drop;
create function pg_temp.o(p_step text) returns jsonb language sql stable as $$ select result from outcome where step = p_step $$;
create function pg_temp.items(p jsonb) returns jsonb language sql immutable as
  $$select coalesce(jsonb_agg(jsonb_build_array(e ->> 'item_id', (e ->> 'ordinal')::int)), '[]'::jsonb)
    from jsonb_array_elements(p -> 'passages') e$$;
create function pg_temp.key(code text) returns text language sql stable security definer as
  $$select content_key from public.courses where id = pg_temp.r(code)$$;

select public.admin_set_sales_open(true, 'Ops', 'conversation test');
select public.admin_set_campus_bot_feature('course-chat', true, 'Ops', 'conversation test');
select ok(pg_temp.passages(pg_temp.topic('BUA201', 2)) >= 2 and pg_temp.passages(pg_temp.topic('BUA201', 4)) >= 2
  and pg_temp.topic('BUA201', 5) is not null, 'BUA201 has five study guide topics, the second and fourth with lessons');

-- 1. Privileges -----------------------------------------------------------------------------------------------------
select ok(has_function_privilege('service_role', 'public.admin_campus_bot_course_chat_sample(text,jsonb)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.admin_campus_bot_course_chat_sample(text,jsonb)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.admin_campus_bot_course_chat_sample(text,jsonb)', 'EXECUTE')
  and not has_function_privilege('public', 'public.admin_campus_bot_course_chat_sample(text,jsonb)', 'EXECUTE'),
  'the review''s sample is the service role''s alone');
select is((select array_agg(p.pronamespace::regnamespace::text || '.' || p.proname || '('
    || pg_get_function_identity_arguments(p.oid) || ')') from pg_proc p where p.proname = 'admin_campus_bot_course_chat_sample'),
  array['public.admin_campus_bot_course_chat_sample(p_content_key text, p_messages jsonb)'], 'one signature');
select ok((select p.provolatile = 's' and p.prosecdef and p.proconfig = array['search_path=""'] from pg_proc p
  where p.proname = 'admin_campus_bot_course_chat_sample'), 'read-only (stable), with an empty search path');
select ok((select p.prosrc !~ '(campus_bot_chat|campus_bot_replies|profiles|auth\.|entitlement|payment|plan_use)'
  from pg_proc p where p.proname = 'admin_campus_bot_course_chat_sample'), 'it reads study guide content, never a student''s');
select is((select count(*)::integer from unnest(array['public.begin_campus_bot_course_chat(uuid,uuid,uuid,uuid,uuid,text,boolean)',
    'public.finish_campus_bot_course_chat(uuid,uuid,text,text,text,text,jsonb,jsonb,text,jsonb)']) fn
  where not has_function_privilege('service_role', fn, 'EXECUTE') or has_function_privilege('authenticated', fn, 'EXECUTE')
    or has_function_privilege('anon', fn, 'EXECUTE')), 0, 'sending is still the server''s alone');
select is((select count(*)::integer from unnest(array['anon', 'authenticated', 'service_role']) api_role
  where has_function_privilege(api_role, 'private.campus_bot_course_passages(uuid,text,jsonb,integer,integer)', 'EXECUTE')),
  0, 'the passage search is still no API role''s');

-- 2. A new chat: a follow-up with no topic, and the course's topics ----------------------------------------------------
select pg_temp.student(1);
create temporary table o1 as select pg_temp.paid(1) id;
insert into outcome values ('vague', pg_temp.cc(1, 10, null, null, ''));
select is((select jsonb_build_array(o.result ->> 'state', o.result -> 'topic', o.result -> 'passages')
  from outcome o where o.step = 'vague'), '["started",null,[]]'::jsonb,
  '"Explain to me" in a new chat: no topic, nothing to search, no passages');
select ok((select jsonb_array_length(o.result -> 'topics') >= 5
    and o.result -> 'topics' -> 0 = jsonb_build_object('item_id', pg_temp.topic('BUA201', 1), 'number', 1,
      'title', o.result -> 'topics' -> 0 ->> 'title')
    and (select bool_and(t ?& array['item_id', 'number', 'title'] and (t - 'item_id' - 'number' - 'title') = '{}'::jsonb
      and btrim(t ->> 'title') <> '') from jsonb_array_elements(o.result -> 'topics') t)
  from outcome o where o.step = 'vague'), 'the course''s topics, numbered as the study guide shows them, each with its title');
select ok((select array_agg((t ->> 'number')::int order by n) = array_agg((t ->> 'number')::int order by (t ->> 'number')::int)
    and count(distinct t ->> 'number') = count(*) from outcome o,
    jsonb_array_elements(o.result -> 'topics') with ordinality e(t, n) where o.step = 'vague'), 'in the guide''s order');
select is((select item_id from private.campus_bot_replies where id = (pg_temp.o('vague') ->> 'reply_id')::uuid), null,
  'the request names no topic');
insert into outcome values ('vague-done', pg_temp.fin(1, pg_temp.o('vague'), pg_temp.kind('clarify',
  jsonb_build_object('text', 'Which topic would you like me to explain?', 'topics',
    jsonb_build_array(pg_temp.topic('BUA201', 1), pg_temp.topic('BUA201', 2)), 'topic_action', 'explain-topic'))));
select is(pg_temp.o('vague-done') ->> 'outcome', 'answered', 'a clarifying question is delivered');
select is((select jsonb_build_array(m.text, m.reply) from private.campus_bot_chat_messages m
    where m.chat_id = (pg_temp.o('vague') ->> 'chat_id')::uuid and m.role = 'bot'),
  jsonb_build_array('Which topic would you like me to explain?', jsonb_build_object('kind', 'clarify', 'in_notes', false,
    'verdict', 'none', 'check', null, 'memory_trick', null,
    'topics', jsonb_build_array(pg_temp.topic('BUA201', 1), pg_temp.topic('BUA201', 2)), 'topic_action', 'explain-topic')),
  'saved with its kind, its topics and what tapping one asks');
create temporary table chat as select (pg_temp.o('vague') ->> 'chat_id')::uuid id;

-- A clarifying question is no topic to keep.
insert into outcome values ('after-clarify', pg_temp.cc(1, 11, (select id from chat), null, ''));
select is((select jsonb_build_array(o.result -> 'topic', o.result -> 'passages') from outcome o where o.step = 'after-clarify'),
  '[null,[]]'::jsonb, 'after only a clarifying question, a follow-up still has no topic');
select is(pg_temp.release(1, pg_temp.o('after-clarify')) ->> 'outcome', 'failed', 'released');

-- 3. A starter, then follow-ups on its topic --------------------------------------------------------------------------
insert into outcome values ('starter', pg_temp.cc(1, 12, (select id from chat), pg_temp.topic('BUA201', 2), ''));
select is((select o.result -> 'topic' ->> 'item_id' from outcome o where o.step = 'starter'), pg_temp.topic('BUA201', 2)::text,
  'a starter names its topic');
select is(jsonb_array_length(pg_temp.o('starter') -> 'passages'), pg_temp.passages(pg_temp.topic('BUA201', 2)),
  'and sends it whole');
select is(pg_temp.fin(1, pg_temp.o('starter'), pg_temp.kind('answer'), jsonb_build_array(pg_temp.src(pg_temp.o('starter'), 0)),
  'Explain it simply', 'explain-topic') ->> 'outcome', 'answered', 'its answer is delivered');

insert into outcome values ('follow', pg_temp.cc(1, 13, (select id from chat), null, ''));
select is((select jsonb_build_array(o.result -> 'topic' ->> 'item_id', o.result -> 'topic' -> 'number')
  from outcome o where o.step = 'follow'), jsonb_build_array(pg_temp.topic('BUA201', 2), 2),
  'a follow-up is about the topic the last answer cited');
select is(pg_temp.items(pg_temp.o('follow')), pg_temp.items(pg_temp.o('starter')), 'that topic, whole');
select is((select item_id from private.campus_bot_replies where id = (pg_temp.o('follow') ->> 'reply_id')::uuid),
  pg_temp.topic('BUA201', 2), 'and it is saved as the request''s topic');
-- The answer cites a passage of another topic too, and a third of its own.
select is(pg_temp.fin(1, pg_temp.o('follow'), pg_temp.kind('answer'), jsonb_build_array(pg_temp.src(pg_temp.o('starter'), 0),
  pg_temp.at(pg_temp.topic('BUA201', 4), 1, 4), pg_temp.src(pg_temp.o('starter'), 1)), 'why?') ->> 'outcome', 'answered',
  'the follow-up''s answer is delivered');
select is((select jsonb_agg(m.topic_item_id order by m.seq) from private.campus_bot_chat_messages m
    where m.chat_id = (select id from chat) and m.seq > 2),
  jsonb_build_array(pg_temp.topic('BUA201', 2), pg_temp.topic('BUA201', 2), pg_temp.topic('BUA201', 2),
    pg_temp.topic('BUA201', 2)), 'both turns of the starter and of the follow-up keep the topic');

insert into outcome values ('follow-2', pg_temp.cc(1, 14, (select id from chat), null, ''));
select is(pg_temp.items(pg_temp.o('follow-2')), pg_temp.items(pg_temp.o('starter'))
  || jsonb_build_array(jsonb_build_array(pg_temp.topic('BUA201', 4)::text, 1)),
  'the topic whole, then the other topic''s passage the last reply cited (once: its own are already there)');
select is(pg_temp.release(1, pg_temp.o('follow-2')) ->> 'outcome', 'failed', 'released');

-- A topic the page names (a quiz started from the chat) keeps nothing else.
insert into outcome values ('quiz', pg_temp.cc(1, 15, (select id from chat), pg_temp.topic('BUA201', 1), ''));
select is((select jsonb_build_array(o.result -> 'topic' ->> 'item_id', jsonb_array_length(o.result -> 'passages'))
  from outcome o where o.step = 'quiz'), jsonb_build_array(pg_temp.topic('BUA201', 1)::text,
  pg_temp.passages(pg_temp.topic('BUA201', 1))), 'the named topic, whole, and nothing the last reply cited');
select is(pg_temp.release(1, pg_temp.o('quiz')) ->> 'outcome', 'failed', 'released');

-- A typed message keeps up to three passages the last reply drew on, first.
insert into outcome values ('typed', pg_temp.cc(1, 16, (select id from chat), null, 'qqqzzzxxyy'));
select is((select jsonb_build_array(o.result -> 'topic', pg_temp.items(o.result)) from outcome o where o.step = 'typed'),
  jsonb_build_array(null, jsonb_build_array(pg_temp.items(pg_temp.o('starter')) -> 0,
    jsonb_build_array(pg_temp.topic('BUA201', 4)::text, 1), pg_temp.items(pg_temp.o('starter')) -> 1)),
  'a typed message searches the whole course, after the three passages the last reply cited');
select is(pg_temp.release(1, pg_temp.o('typed')) ->> 'outcome', 'failed', 'released');

-- 4. Replies that are no topic to keep ---------------------------------------------------------------------------------
insert into outcome values ('unrelated', pg_temp.cc(1, 17, (select id from chat), null, 'What is the capital of France?'));
select is(pg_temp.fin(1, pg_temp.o('unrelated'), pg_temp.kind('redirect'), '[]', 'What is the capital of France?') ->> 'outcome',
  'answered', 'a redirect is delivered');
insert into outcome values ('after-redirect', pg_temp.cc(1, 18, (select id from chat), null, ''));
select is((select jsonb_build_array(o.result -> 'topic' ->> 'item_id', pg_temp.items(o.result)) from outcome o
  where o.step = 'after-redirect'), jsonb_build_array(pg_temp.topic('BUA201', 2)::text, pg_temp.items(pg_temp.o('starter'))),
  'a redirect is skipped: the topic before it, whole (the redirect cited nothing more)');
select is(pg_temp.release(1, pg_temp.o('after-redirect')) ->> 'outcome', 'failed', 'released');

insert into outcome values ('beyond', pg_temp.cc(1, 19, (select id from chat), null, 'How does hedge accounting work?'));
select is(pg_temp.fin(1, pg_temp.o('beyond'), pg_temp.kind('beyond'), '[]', 'How does hedge accounting work?') ->> 'outcome',
  'answered', 'a reply from beyond the study guide is delivered');
insert into outcome values ('after-beyond', pg_temp.cc(1, 20, (select id from chat), null, ''));
select is((select jsonb_build_array(o.result -> 'topic', o.result -> 'passages') from outcome o where o.step = 'after-beyond'),
  '[null,[]]'::jsonb, 'after a reply from beyond the study guide there is no topic');
select is(pg_temp.release(1, pg_temp.o('after-beyond')) ->> 'outcome', 'failed', 'released');

-- 5. Flashcards: their topic carries on, out of the conversation -------------------------------------------------------
insert into outcome values ('cards', pg_temp.cc(1, 21, (select id from chat), pg_temp.topic('BUA201', 3), ''));
select is(public.finish_campus_bot_course_chat(pg_temp.u(1), (pg_temp.o('cards') ->> 'reply_id')::uuid, 'answered',
  'make flashcards abeg', 'flashcards', null, jsonb_build_object('cards', (select jsonb_agg(jsonb_build_object('term',
    'Term ' || n, 'meaning', 'Meaning ' || n || '.')) from generate_series(1, 4) n)), '[]', 'explain-ask-v1', pg_temp.usage())
  ->> 'outcome', 'answered', 'flashcards are delivered');
insert into outcome values ('after-cards', pg_temp.cc(1, 22, (select id from chat), null, ''));
select is((select jsonb_build_array(o.result -> 'topic' ->> 'item_id', jsonb_array_length(o.result -> 'passages'))
  from outcome o where o.step = 'after-cards'), jsonb_build_array(pg_temp.topic('BUA201', 3)::text,
  pg_temp.passages(pg_temp.topic('BUA201', 3))), '"Explain to me" after flashcards is about their topic, whole');
select ok((select not exists (select 1 from jsonb_array_elements(o.result -> 'history') h
    where h ->> 'text' in ('make flashcards abeg', '')) from outcome o where o.step = 'after-cards'),
  'and the flashcards are not in the history');
select is(pg_temp.release(1, pg_temp.o('after-cards')) ->> 'outcome', 'failed', 'released');

-- 6. A topic no longer readable is no topic to keep --------------------------------------------------------------------
insert into outcome values ('fifth', pg_temp.cc(1, 23, (select id from chat), pg_temp.topic('BUA201', 5), ''));
select is(pg_temp.fin(1, pg_temp.o('fifth'), pg_temp.kind('answer'), jsonb_build_array(pg_temp.src(pg_temp.o('fifth'), 0)),
  'Explain it simply', 'explain-topic') ->> 'outcome', 'answered', 'an answer on the fifth topic');
delete from private.note_passages where item_id = pg_temp.topic('BUA201', 5);
insert into outcome values ('gone', pg_temp.cc(1, 24, (select id from chat), null, ''));
select is((select jsonb_build_array(o.result -> 'topic', o.result -> 'passages') from outcome o where o.step = 'gone'),
  '[null,[]]'::jsonb, 'its topic no longer has a study guide to read: no topic, no passages');
select ok((select not exists (select 1 from jsonb_array_elements(o.result -> 'topics') t
  where t ->> 'item_id' = pg_temp.topic('BUA201', 5)::text) from outcome o where o.step = 'gone'), 'nor is it offered');
select is(pg_temp.release(1, pg_temp.o('gone')) ->> 'outcome', 'failed', 'released');

-- 7. Finishing: the reply saved before, each kind, and what a kind may not have ---------------------------------------
select is(pg_temp.shape('{"text":"Yes.","in_notes":true,"verdict":"none","check":null,"memory_trick":null}') ->> 'state',
  'not-found', 'the reply the app saved before this change is still accepted');
select is(pg_temp.shape(pg_temp.kind(k), case when k in ('answer', 'pushback')
    then jsonb_build_array(pg_temp.at(pg_temp.topic('BUA201', 1), 1, 1)) else '[]' end) ->> 'state', 'not-found',
  'a well-formed ' || k || ' is accepted')
  from unnest(array['answer', 'pushback', 'beyond', 'redirect']) k;
select is(pg_temp.shape(pg_temp.kind('answer', '{"verdict":"correct","check":"Which one?","memory_trick":"**A** trick."}'),
  jsonb_build_array(pg_temp.at(pg_temp.topic('BUA201', 1), 1, 1))) ->> 'state', 'not-found',
  'an answer marks, asks a check question and has a memory trick');
select is(pg_temp.shape(pg_temp.kind('clarify', jsonb_build_object('topics', jsonb_build_array(), 'topic_action', a)))
  ->> 'state', 'not-found', 'a clarifying question offering no topic, tapping one would ' || a)
  from unnest(array['explain-topic', 'flashcards']) a;
select throws_ok(format('select pg_temp.shape(%L::jsonb, %L::jsonb)', bad.reply, bad.sources), '22023', null, bad.why)
  from (values
    (pg_temp.kind('joke'), '[]'::jsonb, 'an unknown kind'),
    (pg_temp.kind('answer') || '{"in_notes":false}', '[]', 'an answer not from the study guide'),
    (pg_temp.kind('beyond') || '{"in_notes":true}', '[]', 'beyond claiming the study guide'),
    (pg_temp.kind('pushback', '{"check":"Which one?"}'), '[]', 'pushback with a check question'),
    (pg_temp.kind('redirect', '{"verdict":"correct"}'), '[]', 'a redirect with a verdict'),
    (pg_temp.kind('beyond', '{"memory_trick":"**A** trick."}'), '[]', 'beyond with a memory trick'),
    (pg_temp.kind('clarify', '{"topic_action":"explain-topic"}'), '[]', 'a clarifying question with no topics key'),
    (pg_temp.kind('clarify', '{"topics":[]}'), '[]', 'a clarifying question with no topic action'),
    (pg_temp.kind('answer', '{"topics":[],"topic_action":"explain-topic"}'), '[]', 'topics on an answer'),
    (pg_temp.kind('clarify', jsonb_build_object('topics', jsonb_build_array(gen_random_uuid(), gen_random_uuid(),
      gen_random_uuid(), gen_random_uuid()), 'topic_action', 'explain-topic')), '[]', 'four topics'),
    (pg_temp.kind('clarify', jsonb_build_object('topics', jsonb_build_array(pg_temp.topic('BUA201', 1),
      pg_temp.topic('BUA201', 1)), 'topic_action', 'explain-topic')), '[]', 'a topic twice'),
    (pg_temp.kind('clarify', '{"topics":["T3"],"topic_action":"explain-topic"}'), '[]', 'a topic that is not an item id'),
    (pg_temp.kind('clarify', '{"topics":[],"topic_action":"quiz"}'), '[]', 'a topic action that is not offered'),
    (pg_temp.kind('beyond'), jsonb_build_array(pg_temp.at(pg_temp.topic('BUA201', 1), 1, 1)), 'beyond with sources'),
    (pg_temp.kind('clarify', '{"topics":[],"topic_action":"explain-topic"}'),
      jsonb_build_array(pg_temp.at(pg_temp.topic('BUA201', 1), 1, 1)), 'a clarifying question with sources'),
    (pg_temp.kind('answer', '{"check_answer":"people"}'), '[]', 'a check question''s answer'),
    ('{"text":"Yes.","in_notes":true,"verdict":"none","check":null,"memory_trick":null,"topics":[]}'::jsonb, '[]',
      'the reply saved before, with a key of the new shape')
  ) bad(reply, sources, why);

-- A clarifying question offers this course's study guide topics only: anything else is not delivered.
insert into outcome values ('other-course', pg_temp.cc(1, 25, (select id from chat), null, ''));
select is(pg_temp.fin(1, pg_temp.o('other-course'), pg_temp.kind('clarify', jsonb_build_object('topics',
  jsonb_build_array(pg_temp.topic('GST111')), 'topic_action', 'explain-topic'))) ->> 'outcome', 'failed',
  'another course''s topic is not delivered');
select is((select jsonb_build_array(r.state, r.charged_tokens) from private.campus_bot_replies r
  where r.id = (pg_temp.o('other-course') ->> 'reply_id')::uuid), '["released",0]'::jsonb, 'released and not charged');

-- 8. The review's sample: what begin sends, chosen as begin chooses it -----------------------------------------------
insert into outcome values ('sample', public.admin_campus_bot_course_chat_sample(pg_temp.key('BUA201'), jsonb_build_array(
  jsonb_build_object('item_id', pg_temp.topic('BUA201', 2), 'sticky', jsonb_build_array(pg_temp.src(pg_temp.o('starter'), 0),
    pg_temp.at(pg_temp.topic('BUA201', 4), 1, 4), pg_temp.src(pg_temp.o('starter'), 1))),
  jsonb_build_object('item_id', pg_temp.topic('BUA201', 1), 'sticky', '[]'::jsonb),
  jsonb_build_object('query', '', 'sticky', '[]'::jsonb),
  jsonb_build_object('query', 'qqqzzzxxyy why?', 'sticky', jsonb_build_array(pg_temp.src(pg_temp.o('starter'), 0),
    pg_temp.at(pg_temp.topic('BUA201', 4), 1, 4), pg_temp.src(pg_temp.o('starter'), 1))),
  jsonb_build_object('item_id', pg_temp.topic('GST111'), 'sticky', '[]'::jsonb))));
select is((select jsonb_build_array(o.result -> 'course' ->> 'key', o.result -> 'course' ->> 'code') from outcome o
  where o.step = 'sample'), jsonb_build_array(pg_temp.key('BUA201'), 'BUA201'), 'the course, by its content key');
select is(pg_temp.o('sample') -> 'topics', pg_temp.o('gone') -> 'topics', 'the topics begin lists');
select is((select jsonb_agg(m -> 'passages' order by n) from jsonb_array_elements(pg_temp.o('sample') -> 'messages')
    with ordinality e(m, n) where n in (1, 2, 4)),
  jsonb_build_array(pg_temp.o('follow-2') -> 'passages', pg_temp.o('quiz') -> 'passages', pg_temp.o('typed') -> 'passages'),
  'a follow-up''s topic, a named topic and a typed message: exactly the passages begin sent');
select is((select jsonb_agg(m -> 'passages' order by n) from jsonb_array_elements(pg_temp.o('sample') -> 'messages')
    with ordinality e(m, n) where n in (3, 5)), '[[],[]]'::jsonb,
  'nothing to search, or another course''s topic: no passages');
select is(public.admin_campus_bot_course_chat_sample('no-such-course', '[{"query":"x","sticky":[]}]'),
  '{"course":null,"topics":[],"messages":[{"passages":[]}]}'::jsonb, 'a course that is not there');
select is(jsonb_array_length(public.admin_campus_bot_course_chat_sample(pg_temp.key('BUA201'),
  (select jsonb_agg(jsonb_build_object('query', '', 'sticky', '[]'::jsonb)) from generate_series(1, 31))) -> 'messages'), 30,
  'at most 30 messages');

select * from finish();
rollback;
