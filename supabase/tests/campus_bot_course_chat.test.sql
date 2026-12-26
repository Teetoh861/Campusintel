-- supabase/tests/campus_bot_course_chat.test.sql — The Campus Bot page's course chat (20261214100000_campus_bot_page.sql):
-- tables closed to every API role and each student reading only their own chats; the switch; admission refusing as
-- Ask Campus Bot refuses, with an exam in any course and the saved-chat caps checked before anything is reserved; the
-- free pass count and the one-reply-at-a-time rule shared with Ask; history of 6 or 12 messages from the chat itself;
-- the passages (course-wide, sticky, or one topic); a retry saved once; a chat deleted mid-reply saving nothing; a
-- failed first message leaving no chat; plan use recorded as Ask records it; Ask's topic rule still holding.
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

-- The running First Semester began 100 days ago; nothing else is in the calendar (as campus_bot_topic_sets.test.sql).
delete from private.academic_term_extensions;
delete from private.academic_terms where session_label <> '2026/2027';
update private.academic_terms set resumes_on = (now() at time zone 'Africa/Lagos')::date - 100;

-- Helpers ------------------------------------------------------------------------------------------------------------
create function pg_temp.u(n int) returns uuid language sql immutable as
  $$select ('cc100000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid$$;
create function pg_temp.s(n int) returns uuid language sql immutable as
  $$select ('cc200000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid$$;
create function pg_temp.q(n int) returns uuid language sql immutable as
  $$select ('cc300000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid$$;
create function pg_temp.r(code text) returns uuid language sql stable security definer as
  $$select repository_course_id from public.institutional_courses where course_code=code limit 1$$;
-- A course's n-th published study guide topic, in page order.
create function pg_temp.topic(code text, n int default 1) returns uuid language sql stable security definer as
  $$select i.id from public.managed_content_items i where i.course_id = pg_temp.r(code) and i.kind = 'note'
      and i.published_revision is not null order by i.position nulls last, i.created_at, i.id offset n - 1 limit 1$$;
create function pg_temp.student(n int) returns void language plpgsql as $$begin
  insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,
    raw_user_meta_data,created_at,updated_at) values('00000000-0000-0000-0000-000000000000',pg_temp.u(n),
    'authenticated','authenticated','course-chat-'||n||'@example.test','fixture-only',now(),'{}','{}',now(),now());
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
-- The free pass: Campus Bot counted by messages.
create function pg_temp.pass(n int) returns void language sql as $$
  insert into public.entitlement_grants (user_id, source, trial_policy, starts_at, ends_at, ai_terms, ai_units, created_by)
  values (pg_temp.u(n), 'trial', 'discovery', clock_timestamp() - interval '1 hour', clock_timestamp() + interval '2 days',
    'capped', 1, 'course-chat-test') $$;
-- BUA201's most used long word that the search keeps (never a stop word). A stop word tried on the way is not news.
set local client_min_messages = warning;
create temporary table fixture_query as select w.word
  from private.note_passages p, lateral regexp_split_to_table(lower(p.body), '[^a-z]+') w(word)
  where p.course_id = pg_temp.r('BUA201') and char_length(w.word) >= 7
    and to_tsvector('english', w.word) @@ plainto_tsquery('english', w.word)
  group by w.word order by count(*) desc, w.word limit 1;
reset client_min_messages;
-- A course chat message as the server sends it.
create function pg_temp.cc(n int, req int, code text, chat uuid default null, item uuid default null,
  query text default null, generate boolean default true) returns jsonb language sql as
  $$select public.begin_campus_bot_course_chat(pg_temp.s(n), pg_temp.q(req), pg_temp.r(code), chat, item,
    coalesce(query, (select word from fixture_query)), generate)$$;
create function pg_temp.usage() returns jsonb language sql immutable as
  $$select jsonb_build_object('provider','anthropic','model','claude-haiku-5-5','inputTokens',6000,'outputTokens',350,
    'cacheReadInputTokens',0,'cacheCreationInputTokens',0,'estimatedCostUsd',0.0008,'durationMs',900)$$;
-- A delivered reply as the server reports it: marked, with a check question. Never its answer.
create function pg_temp.reply() returns jsonb language sql immutable as
  $$select '{"text":"Management is getting things done through people.","in_notes":true,"verdict":"none",
    "check":"What does a manager get things done through?","memory_trick":null}'::jsonb$$;
-- The reply's source: the first passage it was given.
create function pg_temp.source(p jsonb) returns jsonb language sql immutable as
  $$select jsonb_build_array(jsonb_build_object('kind','guide','item_id',p->'passages'->0->>'item_id',
    'ordinal',(p->'passages'->0->>'ordinal')::int,'topic_number',(p->'passages'->0->>'topic_number')::int,
    'lesson',null))$$;
create function pg_temp.done(n int, started jsonb, outcome text default 'answered',
  message text default 'What does management mean?') returns jsonb language sql as
  $$select public.finish_campus_bot_course_chat(pg_temp.u(n), (started->>'reply_id')::uuid, outcome,
    case when outcome='answered' then message end, null, null,
    case when outcome='answered' then pg_temp.reply() end,
    case when outcome='answered' then pg_temp.source(started) else '[]'::jsonb end,
    case when outcome='answered' then 'course-chat-v1' end, pg_temp.usage())$$;
-- A student's own call through their session.
create function pg_temp.as_student(n int, p_call text) returns jsonb language plpgsql as $$
declare v jsonb;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(n), 'session_id', pg_temp.s(n),
    'role', 'authenticated')::text, true);
  set local role authenticated;
  execute 'select ' || p_call into v;
  reset role;
  return v;
end $$;
grant execute on function pg_temp.as_student(int, text) to authenticated;
create function pg_temp.keys(p_value jsonb) returns text[] language sql immutable as $$
  with recursive walk(v) as (select p_value union all
    select child from walk, lateral (
      select value from jsonb_each(case when jsonb_typeof(walk.v) = 'object' then walk.v else '{}' end)
      union all select value from jsonb_array_elements(case when jsonb_typeof(walk.v) = 'array' then walk.v else '[]' end)
    ) children(child))
  select coalesce(array_agg(distinct k order by k), '{}') from walk, lateral jsonb_object_keys(
    case when jsonb_typeof(walk.v) = 'object' then walk.v else '{}' end) k $$;
create temporary table outcome (step text primary key, result jsonb) on commit drop;
grant all on outcome to authenticated, service_role;
create function pg_temp.o(p_step text) returns jsonb language sql stable as $$ select result from outcome where step = p_step $$;
create function pg_temp.replies(n int) returns integer language sql stable security definer as
  $$select count(*)::int from private.campus_bot_replies where user_id = pg_temp.u(n)$$;

select public.admin_set_sales_open(true, 'Ops', 'course chat test');
select isnt((select word from fixture_query), null, 'BUA201 has study guide passages to search');
select isnt(pg_temp.topic('GST111'), null, 'GST111 has a published study guide topic');

-- 1. Storage, privileges, the switch ------------------------------------------------------------------------------
select is((select count(*)::integer from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'private' and c.relname in ('campus_bot_chats', 'campus_bot_chat_messages') and c.relrowsecurity),
  2, 'both chat tables have row security on');
select is((select count(*)::integer from pg_policy p join pg_class c on c.oid = p.polrelid
    where c.relname in ('campus_bot_chats', 'campus_bot_chat_messages')), 0, 'and no policy at all');
select is((select count(*)::integer from unnest(array['private.campus_bot_chats', 'private.campus_bot_chat_messages']) t,
    unnest(array['anon', 'authenticated', 'service_role']) api_role,
    unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE']) privilege
    where has_table_privilege(api_role, t, privilege)), 0, 'no API role holds any privilege on them');
select ok(not has_function_privilege('authenticated', 'public.begin_campus_bot_course_chat(uuid,uuid,uuid,uuid,uuid,text,boolean)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.begin_campus_bot_course_chat(uuid,uuid,uuid,uuid,uuid,text,boolean)', 'EXECUTE')
  and has_function_privilege('service_role', 'public.begin_campus_bot_course_chat(uuid,uuid,uuid,uuid,uuid,text,boolean)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.finish_campus_bot_course_chat(uuid,uuid,text,text,text,text,jsonb,jsonb,text,jsonb)', 'EXECUTE')
  and has_function_privilege('service_role', 'public.finish_campus_bot_course_chat(uuid,uuid,text,text,text,text,jsonb,jsonb,text,jsonb)', 'EXECUTE'),
  'sending is the server''s alone (service role)');
select ok((select bool_and(has_function_privilege('authenticated', f, 'EXECUTE') and not has_function_privilege('anon', f, 'EXECUTE')
    and not has_function_privilege('service_role', f, 'EXECUTE'))
  from unnest(array['public.list_my_campus_bot_chats()', 'public.get_my_campus_bot_chat(uuid)',
    'public.delete_my_campus_bot_chat(uuid)']) f), 'a student''s own chats: signed-in students only');
select ok(has_function_privilege('authenticated', 'public.get_campus_bot_page()', 'EXECUTE')
  and has_function_privilege('service_role', 'public.get_campus_bot_page()', 'EXECUTE')
  and not has_function_privilege('anon', 'public.get_campus_bot_page()', 'EXECUTE'), 'the switch is readable by signed-in students');
select is((select count(*)::integer from unnest(array['private.campus_bot_course_passages(uuid,text,jsonb,integer,integer)',
    'private.campus_bot_any_exam_open(uuid,timestamptz)', 'private.campus_bot_chat_keep(uuid,timestamptz)',
    'private.purge_campus_bot_chats(integer)']) f, unnest(array['anon', 'authenticated', 'service_role']) api_role
    where has_function_privilege(api_role, f, 'EXECUTE')), 0, 'the private helpers are no API role''s');
select is(public.get_campus_bot_page(), '{"course_chat":false}'::jsonb, 'the Campus Bot page starts switched off');
select is((select array_agg(k order by k) from jsonb_object_keys(public.get_campus_bot_features()) k),
  array['ask', 'explain', 'topic_sets'], 'the features answer keeps exactly its three keys');

select pg_temp.student(1);
create temporary table o1 as select pg_temp.paid(1) id;
select is(pg_temp.cc(1, 1, 'BUA201') ->> 'state', 'disabled', 'switched off: nothing is admitted');
select is(pg_temp.replies(1), 0, 'and nothing is reserved');
select throws_ok($$select public.admin_set_campus_bot_feature('course_chat', true, 'Ops', 'course chat test')$$, '22023', null,
  'the switch is named course-chat');
select is(public.admin_set_campus_bot_feature('course-chat', true, 'Ops', 'course chat test') ->> 'state', 'changed',
  'the team switches it on');
select is(public.admin_set_campus_bot_feature('course-chat', true, 'Ops', 'course chat test') ->> 'state', 'unchanged',
  'twice changes nothing');
select is(public.get_campus_bot_page(), '{"course_chat":true}'::jsonb, 'the page reads it');
select is((select jsonb_build_array(explain_enabled, ask_enabled, topic_sets_enabled) from private.campus_bot_settings),
  '[false,false,false]'::jsonb, 'the other switches are untouched');

-- 2. Access: refusals as Ask's -------------------------------------------------------------------------------------
select pg_temp.student(2);
select is(pg_temp.cc(2, 2, 'BUA201') ->> 'state', 'locked', 'a course the student cannot read');
select is(pg_temp.cc(2, 3, 'GST111') ->> 'state', 'not-entitled', 'a free course, but no Campus Bot');
select is(public.begin_campus_bot_course_chat(pg_temp.s(1), pg_temp.q(4), gen_random_uuid(), null, null, 'x', true) ->> 'state',
  'not-found', 'a course with no study guide');
select is(pg_temp.cc(1, 5, 'BUA201', null, pg_temp.topic('GST111')) ->> 'state', 'not-found', 'another course''s topic');
select is(public.begin_campus_bot_course_chat(gen_random_uuid(), pg_temp.q(6), pg_temp.r('BUA201'), null, null, 'x', true) ->> 'state',
  'signed-out', 'a session that is not live');
select is(pg_temp.cc(1, 7, 'BUA201', gen_random_uuid()) ->> 'state', 'chat-deleted', 'a chat that is not there');
select is(pg_temp.replies(1) + pg_temp.replies(2), 0, 'no refusal reserves anything');

-- 3. A paid student's first message ------------------------------------------------------------------------------
insert into outcome values ('first', pg_temp.cc(1, 10, 'BUA201'));
select is(pg_temp.o('first') ->> 'state', 'started', 'a paid student''s first message is admitted');
select is((select jsonb_build_array(o.result -> 'history', o.result -> 'topic', o.result -> 'max_input_tokens',
    o.result -> 'max_output_tokens', o.result ->> 'model') from outcome o where o.step = 'first'),
  '[[], null, 18000, 1500, "claude-haiku-5-5"]'::jsonb, 'no history yet, the whole course, the chat step''s caps and model');
select ok((select jsonb_array_length(o.result -> 'passages') between 1 and 8
    and (select bool_and(p ?& array['item_id', 'ordinal', 'topic_number', 'topic_title', 'heading', 'body'])
      from jsonb_array_elements(o.result -> 'passages') p)
    and (select sum(char_length(p ->> 'body')) from jsonb_array_elements(o.result -> 'passages') p) <= greatest(12000,
      char_length(o.result -> 'passages' -> 0 ->> 'body'))
  from outcome o where o.step = 'first'), 'the best passages of the course, at most 8 within 12,000 characters');
select ok((select bool_and(i.course_id = pg_temp.r('BUA201')) from jsonb_array_elements(pg_temp.o('first') -> 'passages') p
  join public.managed_content_items i on i.id = (p ->> 'item_id')::uuid), 'every passage is this course''s');
select is((select jsonb_build_array(r.feature, r.state, r.item_id, r.chat_id = (pg_temp.o('first') ->> 'chat_id')::uuid,
    r.funding_source, r.reserved_tokens, r.reply) from private.campus_bot_replies r
    where r.id = (pg_temp.o('first') ->> 'reply_id')::uuid),
  '["chat","reserved",null,true,"paid",25500,null]'::jsonb,
  'reserved as an Ask reply is: feature chat, the worst case of the chat step, and its chat named');
select is((select jsonb_build_array(c.message_count, c.title, c.course_id = pg_temp.r('BUA201')) from private.campus_bot_chats c
    where c.id = (pg_temp.o('first') ->> 'chat_id')::uuid), '[0,null,true]'::jsonb, 'a new chat, hidden until answered');
select is(pg_temp.as_student(1, 'public.list_my_campus_bot_chats()') -> 'chats', '[]'::jsonb, 'and not listed');
select is(pg_temp.as_student(1, format('public.get_my_campus_bot_chat(%L)', pg_temp.o('first') ->> 'chat_id')),
  '{"state":"not-found"}'::jsonb, 'nor readable');
select is(pg_temp.cc(1, 11, 'BUA201') ->> 'state', 'busy', 'one reply at a time');
select is(pg_temp.cc(1, 10, 'BUA201') ->> 'state', 'busy', 'the same message again waits for it');

insert into outcome values ('first-done', pg_temp.done(1, pg_temp.o('first')));
select is((select jsonb_build_array(o.result ->> 'state', o.result ->> 'outcome', o.result -> 'chat_deleted')
  from outcome o where o.step = 'first-done'), '["finished","answered",false]'::jsonb, 'delivered');
select is((select jsonb_build_array(c.message_count, c.title, c.last_message_at is not null) from private.campus_bot_chats c
    where c.id = (pg_temp.o('first') ->> 'chat_id')::uuid),
  '[2,"What does management mean?",true]'::jsonb, 'the message and the reply are saved; the first message is the title');
select is((select jsonb_agg(jsonb_build_array(m.seq, m.role, m.text, m.reply, jsonb_array_length(m.sources), m.model)
    order by m.seq) from private.campus_bot_chat_messages m where m.chat_id = (pg_temp.o('first') ->> 'chat_id')::uuid),
  jsonb_build_array(jsonb_build_array(1, 'student', 'What does management mean?', null, 0, null),
    jsonb_build_array(2, 'bot', 'Management is getting things done through people.',
      '{"in_notes":true,"verdict":"none","check":"What does a manager get things done through?","memory_trick":null}'::jsonb,
      1, 'claude-haiku-5-5')), 'in order, the reply as shown, with its source and model');
select is((select jsonb_build_array(r.state, r.charged_tokens, r.reply) from private.campus_bot_replies r
    where r.id = (pg_temp.o('first') ->> 'reply_id')::uuid), '["consumed",7750,null]'::jsonb,
  'charged as Ask charges, (6,000 + 5 x 350) x 1, and no copy kept in the usage row');
select is((select jsonb_agg(jsonb_build_array(u.kind, u.ref)) from private.plan_use_events u where u.user_id = pg_temp.u(1)),
  jsonb_build_array(jsonb_build_array('campus-bot-message', 'chat:' || pg_temp.q(10))),
  'plan use recorded exactly as Ask records a message');
insert into outcome values ('list', pg_temp.as_student(1, 'public.list_my_campus_bot_chats()'));
select is((select jsonb_build_array(jsonb_array_length(o.result -> 'chats'), o.result -> 'chats' -> 0 ->> 'title',
    o.result ->> 'keep', o.result -> 'saved_messages', o.result -> 'exam_open', o.result -> 'funded',
    o.result -> 'courses' -> 0 ->> 'code') from outcome o where o.step = 'list'),
  '[1,"What does management mean?","6-months",2,false,true,"BUA201"]'::jsonb,
  'listed with its course, the keep period of a Standard plan, and no exam open');
insert into outcome values ('read', pg_temp.as_student(1, format('public.get_my_campus_bot_chat(%L)', pg_temp.o('first') ->> 'chat_id')));
select is((select jsonb_build_array(o.result ->> 'state', jsonb_array_length(o.result -> 'messages'),
    o.result -> 'messages' -> 1 -> 'sources' -> 0 -> 'linked',
    (o.result -> 'messages' -> 1 -> 'sources' -> 0 -> 'topic_number') = (pg_temp.o('first') -> 'passages' -> 0 -> 'topic_number'))
  from outcome o where o.step = 'read'), '["ok",2,true,true]'::jsonb, 'read back with its source, linked to its topic');
select ok(not (pg_temp.keys(pg_temp.o('read')) && array['checkAnswer', 'check_answer', 'user_id', 'request_id', 'prompt_version']),
  'no check answer, student id, request id or prompt version in what a student reads');

-- A retry of the delivered message: saved, free.
select is(pg_temp.cc(1, 10, 'BUA201'), jsonb_build_object('state', 'saved', 'chat_id', pg_temp.o('first') ->> 'chat_id'),
  'the same message again: saved in its chat, which the page reloads');
select is(pg_temp.cc(1, 10, 'BUA201', gen_random_uuid()) ->> 'state', 'chat-deleted', 'bound to its chat');
select is(pg_temp.replies(1), 1, 'a retry reserves nothing');

-- 4. Continuing the chat: history and sticky passages ------------------------------------------------------------
insert into outcome values ('second', pg_temp.cc(1, 12, 'BUA201', (pg_temp.o('first') ->> 'chat_id')::uuid, null, 'why?'));
select is((select o.result -> 'history' from outcome o where o.step = 'second'),
  '[{"role":"student","text":"What does management mean?"},{"role":"bot","text":"Management is getting things done through people.","check":"What does a manager get things done through?"}]'::jsonb,
  'the history comes from the chat, each reply with its check question');
select is((select jsonb_build_array(o.result -> 'passages' -> 0 -> 'item_id', o.result -> 'passages' -> 0 -> 'ordinal')
  from outcome o where o.step = 'second'),
  jsonb_build_array(pg_temp.o('first') -> 'passages' -> 0 -> 'item_id', pg_temp.o('first') -> 'passages' -> 0 -> 'ordinal'),
  'a follow-up keeps the passage the last reply drew on first');
select is(pg_temp.done(1, pg_temp.o('second'), 'answered', 'Why does it matter?') ->> 'outcome', 'answered', 'the follow-up is delivered');
select is((select message_count from private.campus_bot_chats where id = (pg_temp.o('first') ->> 'chat_id')::uuid), 4,
  'four messages in the chat');

-- One topic: the whole topic, as Ask sends it.
insert into outcome values ('topic', pg_temp.cc(1, 13, 'BUA201', (pg_temp.o('first') ->> 'chat_id')::uuid, pg_temp.topic('BUA201', 2), 'x'));
select is((select jsonb_build_array(o.result -> 'topic' -> 'number', o.result -> 'topic' ->> 'item_id' = pg_temp.topic('BUA201', 2)::text)
  from outcome o where o.step = 'topic'), '[2,true]'::jsonb, 'a starter''s topic and its place in the study guide');
select ok((select bool_and(p ->> 'item_id' = pg_temp.topic('BUA201', 2)::text)
  and jsonb_array_length(o.result -> 'passages') = (select count(*) from private.note_passages where item_id = pg_temp.topic('BUA201', 2))
  from outcome o, jsonb_array_elements(o.result -> 'passages') p where o.step = 'topic' group by o.result),
  'every passage of that topic, in reading order');
select is((select item_id from private.campus_bot_replies where id = (pg_temp.o('topic') ->> 'reply_id')::uuid),
  pg_temp.topic('BUA201', 2), 'the request names its topic');
select is(pg_temp.done(1, pg_temp.o('topic'), 'failed') ->> 'outcome', 'failed', 'a failed reply');
select is((select jsonb_build_array(r.state, r.charged_tokens) from private.campus_bot_replies r
    where r.id = (pg_temp.o('topic') ->> 'reply_id')::uuid), '["released",0]'::jsonb, 'is released and costs nothing');
select is((select message_count from private.campus_bot_chats where id = (pg_temp.o('first') ->> 'chat_id')::uuid), 4,
  'and an existing chat keeps what it had');

-- 5. Shared with Ask: one reply at a time, the free pass count ------------------------------------------------------
select public.admin_set_campus_bot_feature('ask', true, 'Ops', 'course chat test');
insert into outcome values ('held', pg_temp.cc(1, 14, 'BUA201', (pg_temp.o('first') ->> 'chat_id')::uuid));
select is(public.begin_campus_bot_chat(pg_temp.s(1), pg_temp.q(15), pg_temp.r('BUA201'), pg_temp.topic('BUA201'), true) ->> 'state',
  'busy', 'an Ask message waits for a course chat reply');
select is(pg_temp.done(1, pg_temp.o('held'), 'failed') ->> 'outcome', 'failed', 'released');
insert into outcome values ('ask', public.begin_campus_bot_chat(pg_temp.s(1), pg_temp.q(16), pg_temp.r('BUA201'), pg_temp.topic('BUA201'), true));
select is(pg_temp.cc(1, 17, 'BUA201', (pg_temp.o('first') ->> 'chat_id')::uuid) ->> 'state', 'busy',
  'and a course chat message waits for an Ask reply');
select is(pg_temp.cc(1, 16, 'BUA201') ->> 'state', 'not-found', 'an Ask request is not the course chat''s');
select is(public.finish_campus_bot_chat(pg_temp.u(1), (pg_temp.o('ask') ->> 'reply_id')::uuid, 'failed', null, null) ->> 'outcome',
  'failed', 'released');

select pg_temp.student(5);
select pg_temp.pass(5);
do $$
declare v_started jsonb;
begin
  for i in 1..9 loop
    v_started := public.begin_campus_bot_chat(pg_temp.s(5), pg_temp.q(500 + i), pg_temp.r('GST111'), pg_temp.topic('GST111'), true);
    perform public.finish_campus_bot_chat(pg_temp.u(5), (v_started ->> 'reply_id')::uuid, 'answered',
      '{"text":"Listening is a skill.","in_notes":true,"verdict":"none","check":null,"memory_trick":null}'::jsonb,
      pg_temp.usage());
  end loop;
end $$;
insert into outcome values ('pass', pg_temp.cc(5, 510, 'GST111', null, null, 'listening'));
select is(pg_temp.o('pass') ->> 'state', 'started', 'after 9 Ask messages, the free pass''s tenth message is a course chat''s');
select is((select jsonb_build_array(r.funding_source, r.reserved_tokens) from private.campus_bot_replies r
    where r.id = (pg_temp.o('pass') ->> 'reply_id')::uuid), '["trial",null]'::jsonb, 'counted, not metered by tokens');
select is(pg_temp.done(5, pg_temp.o('pass')) ->> 'outcome', 'answered', 'delivered');
select is(pg_temp.cc(5, 511, 'GST111', null, null, 'listening') ->> 'state', 'pass-limit', 'then the course chat refuses');
select is(public.begin_campus_bot_chat(pg_temp.s(5), pg_temp.q(512), pg_temp.r('GST111'), pg_temp.topic('GST111'), true) ->> 'state',
  'pass-limit', 'and so does Ask');
select is((select count(*)::integer from private.campus_bot_chats where user_id = pg_temp.u(5) and message_count = 0), 0,
  'a refusal leaves no chat');

-- 6. An exam in any course -----------------------------------------------------------------------------------------
insert into outcome values ('exam-held', pg_temp.cc(1, 20, 'BUA201', (pg_temp.o('first') ->> 'chat_id')::uuid));
insert into public.quiz_attempts (id, user_id, course_id, question_count, deadline_at, duration_seconds, intent, bank_size, mode)
  values ('cc400000-0000-4000-8000-000000000001', pg_temp.u(1), pg_temp.r('GST111'), 1, now() + interval '30 minutes',
    1800, 'new', 100, 'exam');
select is(pg_temp.done(1, pg_temp.o('exam-held')) ->> 'outcome', 'failed',
  'a reply finished during an exam in another course is not delivered');
select is((select charged_tokens from private.campus_bot_replies where id = (pg_temp.o('exam-held') ->> 'reply_id')::uuid), 0::bigint,
  'nor charged');
select is(pg_temp.cc(1, 21, 'BUA201', (pg_temp.o('first') ->> 'chat_id')::uuid) ->> 'state', 'exam-open',
  'an exam in another course stops the course chat');
select is(pg_temp.as_student(1, 'public.list_my_campus_bot_chats()') -> 'exam_open', 'true'::jsonb, 'the page knows');
select is(pg_temp.as_student(1, format('public.get_my_campus_bot_chat(%L)', pg_temp.o('first') ->> 'chat_id')) ->> 'state', 'ok',
  'saved chats stay readable');
update public.quiz_attempts set status = 'submitted', finished_at = now(), score = 0
  where id = 'cc400000-0000-4000-8000-000000000001';

-- 7. History: 6 messages, or 12 with Plus ------------------------------------------------------------------------
create function pg_temp.long_chat(n int, code text) returns uuid language plpgsql as $$
declare v uuid;
begin
  insert into private.campus_bot_chats (user_id, course_id, title, message_count, last_message_at)
    values (pg_temp.u(n), pg_temp.r(code), 'A long chat', 14, now()) returning id into v;
  insert into private.campus_bot_chat_messages (chat_id, seq, role, text, reply, request_id)
    select v, i, case when i % 2 = 1 then 'student' else 'bot' end, 'Message ' || i,
      case when i % 2 = 0 then '{"in_notes":true,"verdict":"none","check":null,"memory_trick":null}'::jsonb end,
      gen_random_uuid()
    from generate_series(1, 14) i;
  return v;
end $$;
insert into outcome values ('six', pg_temp.cc(1, 30, 'BUA201', pg_temp.long_chat(1, 'BUA201')));
select is((select jsonb_build_array(jsonb_array_length(o.result -> 'history'), o.result -> 'history' -> 0 ->> 'text',
  o.result -> 'history' -> 5 ->> 'text') from outcome o where o.step = 'six'), '[6,"Message 9","Message 14"]'::jsonb,
  'a Standard plan: the last 6 messages');
select is(pg_temp.done(1, pg_temp.o('six'), 'failed') ->> 'outcome', 'failed', 'released');
select pg_temp.student(3);
create temporary table o3 as select pg_temp.paid(3, 'plus_semester') id;
insert into outcome values ('twelve', pg_temp.cc(3, 31, 'BUA201', pg_temp.long_chat(3, 'BUA201')));
select is((select jsonb_build_array(jsonb_array_length(o.result -> 'history'), o.result -> 'history' -> 0 ->> 'text')
  from outcome o where o.step = 'twelve'), '[12,"Message 3"]'::jsonb, 'Plus: the last 12');
select is(pg_temp.done(3, pg_temp.o('twelve'), 'failed') ->> 'outcome', 'failed', 'released');
select is((pg_temp.as_student(3, 'public.list_my_campus_bot_chats()') ->> 'keep'), '12-months', 'Plus keeps chats 12 months');

-- 8. A chat deleted mid-reply; a failed first message; other students' chats --------------------------------------
insert into outcome values ('mid', pg_temp.cc(1, 40, 'BUA201', (pg_temp.o('first') ->> 'chat_id')::uuid));
select is(pg_temp.as_student(2, format('public.delete_my_campus_bot_chat(%L)', pg_temp.o('first') ->> 'chat_id')),
  '{"state":"not-found"}'::jsonb, 'another student cannot delete it');
select is(pg_temp.as_student(2, format('public.get_my_campus_bot_chat(%L)', pg_temp.o('first') ->> 'chat_id')),
  '{"state":"not-found"}'::jsonb, 'nor read it');
select is(pg_temp.as_student(1, format('public.delete_my_campus_bot_chat(%L)', pg_temp.o('first') ->> 'chat_id')),
  '{"state":"deleted"}'::jsonb, 'the student deletes it while a reply is being written');
select is(pg_temp.done(1, pg_temp.o('mid')) - 'chat_id', '{"state":"finished","outcome":"failed","chat_deleted":true}'::jsonb,
  'the reply finds no chat');
select is((select jsonb_build_array(r.state, r.charged_tokens) from private.campus_bot_replies r
    where r.id = (pg_temp.o('mid') ->> 'reply_id')::uuid), '["released",0]'::jsonb, 'nothing is saved or charged');
select is((select count(*)::integer from private.campus_bot_chat_messages
    where chat_id = (pg_temp.o('first') ->> 'chat_id')::uuid), 0, 'the chat''s messages went with it');
select is((select count(*)::integer from private.campus_bot_replies where chat_id = (pg_temp.o('first') ->> 'chat_id')::uuid
    and state = 'consumed'), 2, 'its usage stays');
select is(pg_temp.cc(1, 41, 'BUA201', (pg_temp.o('first') ->> 'chat_id')::uuid) ->> 'state', 'chat-deleted',
  'a deleted chat never comes back');
select is(pg_temp.as_student(1, format('public.delete_my_campus_bot_chat(%L)', pg_temp.o('first') ->> 'chat_id')),
  '{"state":"not-found"}'::jsonb, 'deleting it again finds nothing');

insert into outcome values ('lost', pg_temp.cc(1, 42, 'BUA201'));
select is(pg_temp.done(1, pg_temp.o('lost'), 'failed') - 'chat_id', '{"state":"finished","outcome":"failed","chat_deleted":false}'::jsonb,
  'a new chat''s first message fails');
select is((select count(*)::integer from private.campus_bot_chats where id = (pg_temp.o('lost') ->> 'chat_id')::uuid), 0,
  'and leaves no chat');
select is(pg_temp.done(1, pg_temp.o('lost')) ->> 'state', 'already-finished', 'a second settlement changes nothing');

-- 9. The saved-chat caps, before anything is reserved ------------------------------------------------------------
select pg_temp.student(4);
create temporary table o4 as select pg_temp.paid(4) id;
-- Chats as the page saves them: a title, n messages, and a last message.
create function pg_temp.saved_chat(n int, code text, title text, messages int) returns uuid language sql as
  $$insert into private.campus_bot_chats (user_id, course_id, title, message_count, last_message_at)
    values (pg_temp.u(n), pg_temp.r(code), title, messages, now()) returning id$$;
insert into outcome values ('almost', pg_temp.cc(4, 50, 'BUA201', pg_temp.saved_chat(4, 'BUA201', 'Almost full', 98)));
select is(pg_temp.o('almost') ->> 'state', 'started', '98 messages: one more message and its reply still fit');
select is(pg_temp.done(4, pg_temp.o('almost'), 'failed') ->> 'outcome', 'failed', 'released');
select is(pg_temp.cc(4, 51, 'BUA201', pg_temp.saved_chat(4, 'BUA201', 'A full chat', 100)) ->> 'state', 'chat-full',
  '100 messages: this chat is full');
select pg_temp.saved_chat(4, 'BUA201', 'Chat ' || i, 2) from generate_series(1, 47) i;
insert into outcome values ('forty-ninth', pg_temp.cc(4, 52, 'BUA201'));
select is(pg_temp.o('forty-ninth') ->> 'state', 'started', '49 chats for a course: a new one is the 50th');
select is(pg_temp.done(4, pg_temp.o('forty-ninth'), 'failed') ->> 'outcome', 'failed', 'released, and its chat removed');
select pg_temp.saved_chat(4, 'BUA201', 'Chat 48', 2);
select is(pg_temp.cc(4, 53, 'BUA201') ->> 'state', 'course-full', '50 chats for one course: no new chat for it');
select is((select count(*)::integer from private.campus_bot_chats where user_id = pg_temp.u(4)), 50, 'and none was made');
-- 98 + 100 + 48 x 2 = 294 saved so far; 47 chats of 100 bring it to 4,994.
select pg_temp.saved_chat(4, 'GST111', 'Free ' || i, 100) from generate_series(1, 47) i;
select pg_temp.saved_chat(4, 'GST111', 'Free four', 4);
insert into outcome values ('last-two', pg_temp.cc(4, 54, 'BUA201', (select id from private.campus_bot_chats
  where user_id = pg_temp.u(4) and title = 'Chat 1')));
select is(pg_temp.o('last-two') ->> 'state', 'started', '4,998 saved: one more message and its reply make 5,000');
select is(pg_temp.done(4, pg_temp.o('last-two'), 'failed') ->> 'outcome', 'failed', 'released');
update private.campus_bot_chats set message_count = 6 where user_id = pg_temp.u(4) and title = 'Free four';
create temporary table r4 as select pg_temp.replies(4) n;
select is(pg_temp.cc(4, 55, 'BUA201', (select id from private.campus_bot_chats where user_id = pg_temp.u(4) and title = 'Chat 1')) ->> 'state',
  'saved-full', '5,000 saved messages: no more until some are deleted');
select is(pg_temp.replies(4), (select n from r4), 'reaching a cap reserves nothing');
select is((select count(*)::integer from private.campus_bot_replies where user_id = pg_temp.u(4) and state = 'reserved'), 0,
  'and nothing is left reserved');

-- 10. Results the server reports, and Ask's own rule --------------------------------------------------------------
select pg_temp.student(6);
create temporary table o6 as select pg_temp.paid(6) id;
insert into outcome values ('shape', pg_temp.cc(6, 60, 'GST111', null, null, 'listening'));
select is(pg_temp.o('shape') ->> 'state', 'started', 'a paid student''s message on a free course');
select throws_ok(format($$select public.finish_campus_bot_course_chat(%L, %L, 'answered', 'Hi', null, null,
    '{"text":"x","in_notes":false,"verdict":"none","check":null,"memory_trick":null}'::jsonb,
    '[{"kind":"guide","item_id":"%s","ordinal":0,"topic_number":1,"lesson":null}]'::jsonb, 'v1', null)$$,
    pg_temp.u(6), pg_temp.o('shape') ->> 'reply_id', pg_temp.topic('GST111')), '22023', null,
  'a reply from outside the study guide names no source');
select throws_ok(format($$select public.finish_campus_bot_course_chat(%L, %L, 'answered', 'Hi', null, null,
    '{"text":"x","in_notes":true,"verdict":"none","check":"Q?","memory_trick":null,"checkAnswer":"A"}'::jsonb, '[]', 'v1', null)$$,
    pg_temp.u(6), pg_temp.o('shape') ->> 'reply_id'), '22023', null, 'never a check question''s answer');
select throws_ok(format($$select public.finish_campus_bot_course_chat(%L, %L, 'answered', %L, null, null,
    '{"text":"x","in_notes":true,"verdict":"none","check":null,"memory_trick":null}'::jsonb, '[]', 'v1', null)$$,
    pg_temp.u(6), pg_temp.o('shape') ->> 'reply_id', repeat('m', 601)), '22023', null, 'a message within its length');
select throws_ok(format($$select public.finish_campus_bot_course_chat(%L, %L, 'answered', 'Hi', 'quiz', null,
    '{"text":"x","in_notes":true,"verdict":"none","check":null,"memory_trick":null}'::jsonb, '[]', 'v1', null)$$,
    pg_temp.u(6), pg_temp.o('shape') ->> 'reply_id'), '22023', null, 'only the actions the page has');
select is((select state from private.campus_bot_replies where id = (pg_temp.o('shape') ->> 'reply_id')::uuid), 'reserved',
  'a refused result settles nothing');
select throws_ok(format($$insert into private.campus_bot_replies (user_id, feature, request_id, course_id, funding_source,
    reserved_tokens, model, provider_model, price_weight, written_token_weight, read_tokens_max, written_tokens_max, reserved_at)
    values (%L, 'chat', gen_random_uuid(), %L, 'paid', 1, 'haiku', 'claude-haiku-5-5', 1, 5, 1, 1, now())$$,
    pg_temp.u(2), pg_temp.r('GST111')), '23514', null, 'a chat row still names a topic or a chat');
select throws_ok(format($$insert into private.campus_bot_replies (user_id, feature, course_id, chat_id, funding_source,
    reserved_tokens, model, provider_model, price_weight, written_token_weight, read_tokens_max, written_tokens_max, reserved_at)
    values (%L, 'explain', %L, gen_random_uuid(), 'paid', 1, 'haiku', 'claude-haiku-5-5', 1, 5, 1, 1, now())$$,
    pg_temp.u(2), pg_temp.r('GST111')), '23514', null, 'only a chat row names a chat');

-- 11. A scheduled deletion reads nothing ----------------------------------------------------------------------------
insert into private.account_deletion_jobs (user_id, requested_at, deadline, retry_at)
  values (pg_temp.u(3), now(), now() + interval '720 hours', now() + interval '720 hours');
select throws_ok($$select pg_temp.as_student(3, 'public.list_my_campus_bot_chats()')$$, '42501', null,
  'once a deletion is scheduled, the student''s chats are not read');
select is(pg_temp.cc(3, 70, 'BUA201') ->> 'state', 'signed-out', 'and nothing more is sent');

select * from finish();
rollback;
