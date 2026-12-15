-- supabase/tests/course_progress_report.test.sql — Your progress (20261216120000_course_progress_report.sql, approved
-- 14 Dec 2026): one service-role call keyed by the session; each question counts once, by its latest answer in practice
-- or an exam (open instant picks at once, an exam once it closes, legacy attempts never); retired questions drop out and
-- the report says so; a renamed topic follows its questions; the last ten closed exams as they were marked; the report
-- stays readable once access has ended, and without history a student without access learns only that the course is
-- locked; two students never see each other's figures; counts only, and nothing written.
-- Course 07 (ACC-CM201) runs on its current official bank: the test reads what it needs from the pool, never fixed sizes.
begin;
select no_plan();

-- Helpers ------------------------------------------------------------------------------------------------------------
create function pg_temp.u(n integer) returns uuid language sql immutable
  as $$ select ('e7100000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.s(n integer) returns uuid language sql immutable
  as $$ select ('e7200000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.a(n integer) returns uuid language sql immutable
  as $$ select ('e7300000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.c(n text) returns uuid language sql immutable
  as $$ select ('40000000-0000-4000-8000-0000000000' || n)::uuid $$;
-- The report as the application server reads it (the caller sets the service role).
create function pg_temp.report(p_user integer, p_course text default '07', p_sections jsonb default '[]') returns jsonb
  language sql as $$ select public.practice_course_progress(pg_temp.s(p_user), pg_temp.c(p_course), p_sections) $$;
-- An exam started and submitted as the application server does it: five questions, the first p_answered answered and
-- the first p_right of those right (fixture reads as the owner).
create function pg_temp.sheet(p_attempt integer, p_right integer, p_answered integer) returns jsonb language sql stable
  security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(q.question_id::text, case when q.ordinal < p_right
      then (r.payload ->> 'correctOption')::integer
      else ((r.payload ->> 'correctOption')::integer + 1) % jsonb_array_length(r.payload -> 'options') end), '{}')
  from public.quiz_attempt_questions q
  join public.managed_content_revisions r on r.item_id = q.item_id and r.revision = q.content_revision
  where q.attempt_id = pg_temp.a(p_attempt) and q.ordinal < p_answered $$;
create function pg_temp.keys_anywhere(p_value jsonb) returns text[] language sql immutable as $$
  with recursive walk(v) as (select p_value union all
    select child from walk, lateral (
      select value from jsonb_each(case when jsonb_typeof(walk.v) = 'object' then walk.v else '{}' end)
      union all select value from jsonb_array_elements(case when jsonb_typeof(walk.v) = 'array' then walk.v else '[]' end)
    ) children(child))
  select coalesce(array_agg(distinct k order by k), '{}') from walk, lateral jsonb_object_keys(
    case when jsonb_typeof(walk.v) = 'object' then walk.v else '{}' end) k $$;
-- The headline figures, one topic's figures, and the exams without their dates.
create function pg_temp.head(p_report jsonb) returns jsonb language sql immutable
  as $$ select jsonb_build_object('answered', p_report -> 'answered', 'correct', p_report -> 'correct',
    'excluded', p_report -> 'excluded') $$;
create function pg_temp.topic_of(p_report jsonb, p_topic text) returns jsonb language sql immutable
  as $$ select t - 'topic' - 'ordinal' from jsonb_array_elements(p_report -> 'topics') t where t ->> 'topic' = p_topic $$;
create function pg_temp.exams(p_report jsonb) returns jsonb language sql immutable
  as $$ select coalesce(jsonb_agg(e - 'finished_at' order by n), '[]') from jsonb_array_elements(p_report -> 'exams')
    with ordinality x(e, n) $$;
create function pg_temp.topic_rows(p_report jsonb) returns jsonb language sql immutable
  as $$ select coalesce(jsonb_agg(jsonb_build_array(t ->> 'topic', (t ->> 'ordinal')::integer, (t ->> 'bank_size')::integer)
    order by (t ->> 'ordinal')::integer), '[]') from jsonb_array_elements(p_report -> 'topics') t $$;
create function pg_temp.practice_topic_rows(p_course text, p_sections jsonb) returns jsonb language sql stable
  as $$ select coalesce(jsonb_agg(jsonb_build_array(topic, ordinal, bank_size) order by ordinal), '[]')
    from private.practice_topics(pg_temp.c(p_course), p_sections) $$;
create function pg_temp.bank(p_course text) returns integer language sql stable
  as $$ select count(*)::integer from private.practice_pool(pg_temp.c(p_course)) $$;
create temporary table outcome (step text primary key, result jsonb) on commit drop;
grant all on outcome to authenticated, service_role;
create function pg_temp.o(p_step text) returns jsonb language sql stable
  as $$ select result from outcome where step = p_step $$;

-- 1. Privileges and shape --------------------------------------------------------------------------------------------
select ok(has_function_privilege('service_role', 'public.practice_course_progress(uuid,uuid,jsonb)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.practice_course_progress(uuid,uuid,jsonb)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.practice_course_progress(uuid,uuid,jsonb)', 'EXECUTE'),
  'the report is read only through the application server, never by a student directly');
select is(pg_get_function_arguments('public.practice_course_progress(uuid,uuid,jsonb)'::regprocedure),
  'p_session_id uuid, p_course_id uuid, p_sections jsonb',
  'it takes the session, the course and its topic order: no student and no time from the caller');
select ok((select p.provolatile = 's' and p.prosecdef and p.proconfig = array['search_path=""'] from pg_proc p
  where p.oid = 'public.practice_course_progress(uuid,uuid,jsonb)'::regprocedure),
  'stable (it cannot write), security definer, empty search path');

-- 2. Fixtures: students 1, 2 and 4 with plans, student 3 without; all with live sessions ------------------------------
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', pg_temp.u(n), 'authenticated', 'authenticated',
  'course-progress-' || n || '@example.test', 'x', now(), '{"provider":"email","providers":["email"]}', '{}', now(), now()
from unnest(array[1, 2, 3, 4]) n;
insert into auth.sessions (id, user_id, created_at, updated_at)
select pg_temp.s(n), pg_temp.u(n), now(), now() from unnest(array[1, 2, 3, 4]) n;
-- Access fixtures use an actual Business Administration 200L First Semester selection, which lists course 07.
update public.profiles set department_id='10000000-0000-4000-8000-000000000002',
  academic_level_id='20000000-0000-4000-8000-000000000002',academic_period_id='30000000-0000-4000-8000-000000000001'
  where id in (pg_temp.u(1), pg_temp.u(2), pg_temp.u(3), pg_temp.u(4));
insert into public.entitlement_grants (user_id, source, starts_at, ends_at, ai_terms, created_by)
select pg_temp.u(n), 'manual', now() - interval '1 day', now() + interval '1 day', 'none', 'test'
from unnest(array[1, 2, 4]) n;

-- 3. Before any history: a signed-out session gets nothing; malformed requests are refused ----------------------------
set local role service_role;
insert into outcome values ('unknown-session', public.practice_course_progress('e7200000-0000-4000-8000-000000000099',
  pg_temp.c('07'), '[]'));
insert into outcome values ('day-one', pg_temp.report(1));
insert into outcome values ('no-access', pg_temp.report(3));
reset role;
select is(pg_temp.o('unknown-session'), '{"state":"signed-out"}'::jsonb, 'a session that is not live gets nothing');
select is(pg_temp.o('day-one'), '{"state":"empty"}'::jsonb, 'with access and nothing answered: empty, and no figures');
select is(pg_temp.o('no-access'), '{"state":"locked"}'::jsonb,
  'without access and without history: locked, and nothing of the bank (no size, no topic)');
select throws_ok($$ select public.practice_course_progress(pg_temp.s(1), null, '[]') $$, '22023', null, 'no course');
select throws_ok($$ select public.practice_course_progress(pg_temp.s(1), pg_temp.c('07'), null) $$, '22023', null,
  'no topic order');
select throws_ok($$ select public.practice_course_progress(pg_temp.s(1), pg_temp.c('07'), '{"a":"b"}') $$, '22023', null,
  'a topic order that is not a list');
select throws_ok($$ select public.practice_course_progress(pg_temp.s(1), pg_temp.c('07'), '["A", 1]') $$, '22023', null,
  'a topic order with something other than names');
select throws_ok($$ select public.practice_course_progress(pg_temp.s(1), pg_temp.c('07'),
  (select jsonb_agg(n::text) from generate_series(1, 101) n)) $$, '22023', null, 'more than 100 sections');

-- 4. A real exam: started and submitted, 4 of 5 answered, 3 right -------------------------------------------------------
set local role service_role;
insert into outcome values ('start-1', public.practice_start(pg_temp.s(1), pg_temp.a(1), pg_temp.c('07'), 'new', null, 5,
  1800, '[]', 5, 1800, false));
reset role;
select is(pg_temp.o('start-1') ->> 'state', 'ready', 'fixture: the exam started');
-- A configured section order naming the bank's last topic, read as the owner.
create temporary table last_topic on commit drop as
  select jsonb_build_array(topic) as sections from private.practice_topics(pg_temp.c('07'), '[]') order by ordinal desc limit 1;
grant select on last_topic to service_role;
set local role service_role;
insert into outcome values ('submit-1', public.practice_submit(pg_temp.s(1), pg_temp.a(1),
  'e4000000-0000-4000-8000-000000000001', 1, 0, pg_temp.sheet(1, 3, 4)));
insert into outcome values ('u1-exam', pg_temp.report(1));
insert into outcome values ('u1-sections', pg_temp.report(1, '07', (select sections from last_topic)));
reset role;
select is(pg_temp.o('submit-1') -> 'attempt' -> 'result' ->> 'score', '3', 'fixture: marked 3 of 5');
select is(pg_temp.o('u1-exam') ->> 'state', 'ok', 'a closed exam is history');
select is(jsonb_build_object('bank', pg_temp.o('u1-exam') -> 'bank') || pg_temp.head(pg_temp.o('u1-exam')),
  jsonb_build_object('bank', pg_temp.bank('07'), 'answered', 4, 'correct', 3, 'excluded', false),
  'the whole current bank, the 4 questions answered (not the one left blank) and the 3 right');
select is(pg_temp.exams(pg_temp.o('u1-exam')), '[{"score":3,"total":5}]'::jsonb, 'the exam as it was marked: 3 of its 5');
select is((pg_temp.o('u1-exam') -> 'exams' -> 0 ->> 'finished_at')::timestamptz,
  (select finished_at from public.quiz_attempts where id = pg_temp.a(1)), 'with the time it closed');
-- Topics: every topic of the bank, in practice_topics' order and sizes, each answered question in its own topic.
select ok(jsonb_array_length(pg_temp.o('u1-exam') -> 'topics') >= 2, 'fixture: the bank has at least two topics');
select is(pg_temp.topic_rows(pg_temp.o('u1-exam')), pg_temp.practice_topic_rows('07', '[]'),
  'the topics, their order and their sizes are practice_topics''');
select is(pg_temp.topic_rows(pg_temp.o('u1-sections')), pg_temp.practice_topic_rows('07', (select sections from last_topic)),
  'and follow the configured section order the same way');
select is((pg_temp.o('u1-sections') -> 'topics' -> 0 ->> 'ordinal')::integer, 1, 'fixture: the configured topic comes first');
select is((select jsonb_build_object('answered', sum((t ->> 'answered')::integer), 'correct', sum((t ->> 'correct')::integer))
    from jsonb_array_elements(pg_temp.o('u1-exam') -> 'topics') t),
  (select jsonb_build_object('answered', count(*), 'correct', count(*) filter (where x.is_correct))
    from public.quiz_attempt_answers x join private.practice_pool(pg_temp.c('07')) pool on pool.question_id = x.question_id
    where x.attempt_id = pg_temp.a(1) and private.practice_topic_of(pool.payload) is not null),
  'each answered question counts once, in its own topic');

-- 5. Questions for the written fixtures: two topics of the bank, never questions of student 1's exam -------------------
create temporary table pick on commit drop as
  select pool.question_id, pool.item_id, private.practice_topic_of(pool.payload) as topic,
    (pool.payload ->> 'correctOption')::integer as correct_option, jsonb_array_length(pool.payload -> 'options') as options,
    t.ordinal as topic_ordinal,
    row_number() over (partition by private.practice_topic_of(pool.payload) order by pool.question_id)::integer as n
  from private.practice_pool(pg_temp.c('07')) pool
  join private.practice_topics(pg_temp.c('07'), '[]') t on t.topic = private.practice_topic_of(pool.payload)
  where pool.question_id not in (select question_id from public.quiz_attempt_questions where attempt_id = pg_temp.a(1));
create function pg_temp.q(p_topic integer, p_n integer) returns uuid language sql stable
  as $$ select question_id from pick where topic_ordinal = p_topic and n = p_n $$;
-- Topic names as they were before the rename below (which can move later topics' places).
create function pg_temp.t(p_topic integer) returns text language sql stable
  as $$ select distinct topic from pick where topic_ordinal = p_topic $$;
-- An attempt row as the server leaves it. Closed exams carry their mark and finish (a timed-out one at its deadline);
-- p_ago is how long ago it started.
create function pg_temp.attempt(p_attempt integer, p_user integer, p_mode text, p_status text, p_ago interval,
  p_count integer default 5, p_score integer default null, p_course text default '07') returns void language sql as $$
  insert into public.quiz_attempts (id, user_id, course_id, question_count, status, created_at, finished_at, deadline_at,
    duration_seconds, intent, bank_size, mode, score)
  values (pg_temp.a(p_attempt), pg_temp.u(p_user), pg_temp.c(p_course), p_count, p_status, now() - p_ago,
    case p_status when 'submitted' then now() - p_ago + interval '10 minutes'
      when 'timed_out' then now() - p_ago + make_interval(secs => case p_mode when 'instant' then 10800 else 1800 end) end,
    now() - p_ago + make_interval(secs => case p_mode when 'instant' then 10800 else 1800 end),
    case p_mode when 'instant' then 10800 else 1800 end, 'new', greatest(p_count, 50), p_mode,
    case when p_status = 'in_progress' then null else coalesce(p_score, 0) end) $$;
-- One answer row as marking writes it, p_minutes after its attempt started.
create function pg_temp.answer(p_attempt integer, p_question uuid, p_ordinal integer, p_right boolean,
  p_minutes integer default 5) returns void language sql as $$
  insert into public.quiz_attempt_answers (attempt_id, question_id, ordinal, option_index, is_correct, section_label, answered_at)
  select pg_temp.a(p_attempt), pick.question_id, p_ordinal,
    case when p_right then pick.correct_option else (pick.correct_option + 1) % pick.options end, p_right, pick.topic,
    (select created_at from public.quiz_attempts where id = pg_temp.a(p_attempt)) + make_interval(mins => p_minutes)
  from pick where pick.question_id = p_question $$;
select ok((select count(*) from pick where topic_ordinal = 1) >= 3 and (select count(*) from pick where topic_ordinal = 2) >= 2,
  'fixture: enough questions in the first two topics');

-- 6. The latest answer wins and a repeat counts once ------------------------------------------------------------------
-- Student 2: qa wrong then fixed, qb right then wrong, qc right twice; T1 holds qa and qb, T2 holds qc.
select pg_temp.attempt(21, 2, 'exam', 'submitted', interval '3 days', 5, 2);
select pg_temp.answer(21, pg_temp.q(1, 1), 0, false), pg_temp.answer(21, pg_temp.q(1, 2), 1, true),
  pg_temp.answer(21, pg_temp.q(2, 1), 2, true);
select pg_temp.attempt(22, 2, 'instant', 'submitted', interval '2 days', 10, 1);
select pg_temp.answer(22, pg_temp.q(1, 1), 0, true), pg_temp.answer(22, pg_temp.q(1, 2), 1, false);
select pg_temp.attempt(23, 2, 'exam', 'submitted', interval '1 day', 5, 1);
select pg_temp.answer(23, pg_temp.q(2, 1), 0, true);
set local role service_role;
insert into outcome values ('u2-closed', pg_temp.report(2));
reset role;
select is(pg_temp.head(pg_temp.o('u2-closed')), '{"answered":3,"correct":2,"excluded":false}'::jsonb,
  'three questions answered, by their latest answers: the fixed one right, the regressed one wrong, the repeat once');
select is(pg_temp.topic_of(pg_temp.o('u2-closed'), pg_temp.t(1)) - 'bank_size', '{"answered":2,"correct":1}'::jsonb,
  'per topic the same way');
select is(pg_temp.topic_of(pg_temp.o('u2-closed'), pg_temp.t(2)) - 'bank_size', '{"answered":1,"correct":1}'::jsonb,
  'a question answered right twice is one question right');
select is(pg_temp.exams(pg_temp.o('u2-closed')), '[{"score":1,"total":5},{"score":2,"total":5}]'::jsonb,
  'the closed exams newest first, as they were marked; instant feedback is not an exam');

-- 7. Open instant picks count at once; an open exam counts only once it closes; legacy attempts never ------------------
select pg_temp.attempt(24, 2, 'instant', 'in_progress', interval '5 minutes', 10);
select pg_temp.answer(24, pg_temp.q(2, 2), 0, true, 1);
select pg_temp.attempt(12, 1, 'exam', 'in_progress', interval '2 hours');
select pg_temp.answer(12, pg_temp.q(1, 3), 0, true);
insert into public.quiz_attempts (id, user_id, course_id, question_count, created_at, status, finished_at) values
  (pg_temp.a(25), pg_temp.u(2), pg_temp.c('07'), 1, now() - interval '4 days', 'submitted', now() - interval '4 days');
insert into public.quiz_attempt_answers (attempt_id, question_id, ordinal, option_index, is_correct, section_label, answered_at)
select pg_temp.a(25), pick.question_id, 0, pick.correct_option, true, pick.topic, now() - interval '4 days'
from pick where pick.question_id = pg_temp.q(1, 3);
set local role service_role;
insert into outcome values ('u2-open', pg_temp.report(2));
insert into outcome values ('u1-overdue', pg_temp.report(1));
reset role;
select is(pg_temp.head(pg_temp.o('u2-open')), '{"answered":4,"correct":3,"excluded":false}'::jsonb,
  'a pick in an open instant attempt counts at once; a legacy attempt''s answer never counts');
select is(pg_temp.topic_of(pg_temp.o('u2-open'), pg_temp.t(2)) - 'bank_size', '{"answered":2,"correct":2}'::jsonb,
  'in its topic too');
select is(pg_temp.exams(pg_temp.o('u2-open')), pg_temp.exams(pg_temp.o('u2-closed')),
  'neither the open instant attempt nor the legacy attempt is an exam');
select is(pg_temp.head(pg_temp.o('u1-overdue')) || jsonb_build_object('exams', pg_temp.exams(pg_temp.o('u1-overdue'))),
  '{"answered":4,"correct":3,"excluded":false,"exams":[{"score":3,"total":5}]}'::jsonb,
  'an exam still open past its deadline adds nothing until the sweep closes it; another student''s rows add nothing');
select is((select status from public.quiz_attempts where id = pg_temp.a(12)), 'in_progress',
  'reading the report closes nothing: the overdue exam is left for the sweep');

-- 8. A renamed topic follows its question; a retired question stops counting and the report says so --------------------
create temporary table renamed on commit drop as
  select i.id as item_id, max(r.revision) + 1 as revision from public.managed_content_items i
  join public.managed_content_revisions r on r.item_id = i.id
  where i.question_id = pg_temp.q(2, 1) group by i.id;
insert into public.managed_content_revisions (item_id, revision, payload, authored_by)
select renamed.item_id, renamed.revision, jsonb_set(r.payload, '{section}', '"Renamed topic for the progress test"'),
  pg_temp.u(1)
from renamed join public.managed_content_items i on i.id = renamed.item_id
join public.managed_content_revisions r on r.item_id = i.id and r.revision = i.published_revision;
update public.managed_content_items i set current_revision = renamed.revision, approved_revision = renamed.revision,
  published_revision = renamed.revision from renamed where i.id = renamed.item_id;
set local role service_role;
insert into outcome values ('u2-renamed', pg_temp.report(2));
reset role;
select is(pg_temp.topic_of(pg_temp.o('u2-renamed'), 'Renamed topic for the progress test'),
  '{"bank_size":1,"answered":1,"correct":1}'::jsonb, 'the answer follows the question into its renamed topic');
select is(pg_temp.topic_of(pg_temp.o('u2-renamed'), pg_temp.t(2)),
  jsonb_build_object('bank_size', (pg_temp.topic_of(pg_temp.o('u2-open'), pg_temp.t(2)) ->> 'bank_size')::integer - 1,
    'answered', 1, 'correct', 1), 'and leaves the topic it was in');
select is(pg_temp.head(pg_temp.o('u2-renamed')), pg_temp.head(pg_temp.o('u2-open')), 'the headline is unchanged by a rename');
select is(pg_temp.topic_rows(pg_temp.o('u2-renamed')), pg_temp.practice_topic_rows('07', '[]'),
  'topic order and sizes still match practice_topics');

update public.managed_content_items set published_revision = null where question_id = pg_temp.q(1, 1);
set local role service_role;
insert into outcome values ('u2-retired', pg_temp.report(2));
insert into outcome values ('u1-retired', pg_temp.report(1));
reset role;
select is(jsonb_build_object('bank', pg_temp.o('u2-retired') -> 'bank') || pg_temp.head(pg_temp.o('u2-retired')),
  jsonb_build_object('bank', pg_temp.bank('07'), 'answered', 3, 'correct', 2, 'excluded', true),
  'a retired question leaves the bank and the figures, and the report says an answer was left out');
select is(pg_temp.bank('07'), (pg_temp.o('u2-renamed') ->> 'bank')::integer - 1, 'fixture: one question retired');
select is(pg_temp.topic_of(pg_temp.o('u2-retired'), pg_temp.t(1)),
  jsonb_build_object('bank_size', (pg_temp.topic_of(pg_temp.o('u2-open'), pg_temp.t(1)) ->> 'bank_size')::integer - 1,
    'answered', 1, 'correct', 0), 'its topic loses it too');
select is((select count(*)::integer from public.quiz_attempt_answers x join public.quiz_attempts a on a.id = x.attempt_id
    where a.user_id = pg_temp.u(2) and x.question_id = pg_temp.q(1, 1)), 2, 'its answers are kept');
select is(pg_temp.head(pg_temp.o('u1-retired')), '{"answered":4,"correct":3,"excluded":false}'::jsonb,
  'a retired question the student never answered leaves nothing out');

-- 9. The last ten closed exams, newest first; timed-out exams included; history kept when access ends -----------------
-- Student 4: twelve closed exams with nothing answered (every third timed out), then a newer closed instant attempt.
select pg_temp.attempt(400 + n, 4, 'exam', case when n % 3 = 0 then 'timed_out' else 'submitted' end,
  make_interval(days => 20 - n), 50, n) from generate_series(1, 12) n;
select pg_temp.attempt(413, 4, 'instant', 'submitted', interval '1 hour', 10, 0);
set local role service_role;
insert into outcome values ('u4', pg_temp.report(4));
reset role;
select is(pg_temp.exams(pg_temp.o('u4')),
  (select jsonb_agg(jsonb_build_object('score', n, 'total', 50) order by n desc) from generate_series(3, 12) n),
  'the last ten exams, newest first, as they were marked: the two oldest drop off, timed-out exams stay');
select is(jsonb_array_length(pg_temp.o('u4') -> 'exams'), 10, 'ten at most');
select is(pg_temp.head(pg_temp.o('u4')), '{"answered":0,"correct":0,"excluded":false}'::jsonb,
  'exams with nothing answered are history with no answer');
update public.entitlement_grants set revoked_at = now(), revoked_by = 'test', revoke_reason = 'mistake'
  where user_id = pg_temp.u(4);
set local role service_role;
insert into outcome values ('u4-ended', pg_temp.report(4));
reset role;
select is(pg_temp.o('u4-ended'), pg_temp.o('u4'), 'when access ends, the report stays readable, unchanged');

-- 10. The bank is the practice pool, question for question ------------------------------------------------------------
-- For speed the report writes out the pool's rules: private.practice_pool (through private.discovery_cbt_pool), the
-- validity test of private.discovery_cbt_question_valid and the topic of private.practice_topic_of. Their sources are
-- pinned here: when one changes, change the copy in public.practice_course_progress to match, then this line.
select is((select jsonb_object_agg(n.nspname || '.' || p.proname, md5(p.prosrc)) from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where p.oid in ('private.practice_pool(uuid)'::regprocedure, 'private.discovery_cbt_pool(uuid)'::regprocedure,
      'private.discovery_cbt_question_valid(jsonb)'::regprocedure, 'private.practice_topic_of(jsonb)'::regprocedure)),
  '{"private.practice_pool": "1138a9bf4795d5d4b15372e78b8f95d7", "private.practice_topic_of": "bd2bed77f3fc5e63d501d0ba66cdeebe",
    "private.discovery_cbt_pool": "c334e5f58344d2250f778ca5ee6b48c6",
    "private.discovery_cbt_question_valid": "04b4bb7b5c089d2c41d52a21085ea444"}'::jsonb,
  'the pool rules the report copies are unchanged (a change needs the same change in practice_course_progress)');
-- Published questions the pool refuses (options not a list, a blank option, the key as text, the key out of range) and
-- valid questions in no topic (a catch-all label, no section, a blank section).
create temporary table extra on commit drop as
  select ('e7400000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid as item_id,
    ('e7500000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid as question_id, n, payload
  from (values
    (1, '{"prompt":"Not a list","options":"Debit or credit","correctOption":0,"section":"Topic of an invalid question"}'::jsonb),
    (2, '{"prompt":"A blank option","options":["Debit","  "],"correctOption":0,"section":"Topic of an invalid question"}'),
    (3, '{"prompt":"The key as text","options":["Debit","Credit"],"correctOption":"1","section":"Topic of an invalid question"}'),
    (4, '{"prompt":"The key out of range","options":["Debit","Credit"],"correctOption":2,"section":"Topic of an invalid question"}'),
    (5, '{"prompt":"A catch-all label","options":["Debit","Credit"],"correctOption":1,"section":"Exam practice"}'),
    (6, '{"prompt":"No section","options":["Debit","Credit"],"correctOption":0}'),
    (7, '{"prompt":"A blank section","options":["Debit","Credit"],"correctOption":0,"section":"  "}')) v(n, payload);
insert into public.managed_content_items (id, course_id, kind, question_id, current_revision, approved_revision,
  published_revision, created_by)
select item_id, pg_temp.c('07'), 'cbt_question', question_id, 1, 1, 1, pg_temp.u(1) from extra;
insert into public.managed_content_revisions (item_id, revision, payload, authored_by)
select item_id, 1, payload, pg_temp.u(1) from extra;
-- Student 2 answers the catch-all question right: it counts in the headline, in no topic.
select pg_temp.attempt(26, 2, 'instant', 'submitted', interval '30 minutes', 10, 1);
insert into public.quiz_attempt_answers (attempt_id, question_id, ordinal, option_index, is_correct, section_label, answered_at)
select pg_temp.a(26), question_id, 0, 1, true, 'General', now() - interval '25 minutes' from extra where n = 5;
set local role service_role;
insert into outcome values ('u2-pool', pg_temp.report(2));
reset role;
select is(pg_temp.bank('07'), (pg_temp.o('u2-retired') ->> 'bank')::integer + 3, 'fixture: the pool takes the three valid questions only');
select is((pg_temp.o('u2-pool') ->> 'bank')::integer, pg_temp.bank('07'),
  'the bank is the practice pool: the four invalid questions are not in it, the three without a topic are');
select is(pg_temp.topic_rows(pg_temp.o('u2-pool')), pg_temp.practice_topic_rows('07', '[]'),
  'topics, order and sizes are still practice_topics'': no topic for invalid questions, catch-all labels or blank sections');
select is(pg_temp.head(pg_temp.o('u2-pool')), '{"answered":4,"correct":3,"excluded":true}'::jsonb,
  'an answer to a question in no topic counts in the headline');
select is(pg_temp.o('u2-pool') -> 'topics', pg_temp.o('u2-retired') -> 'topics', 'and in no topic');

-- 11. A course whose every question has left the bank -----------------------------------------------------------------
select pg_temp.attempt(420, 4, 'exam', 'submitted', interval '1 day', 50, 10, '08');
update public.managed_content_items set published_revision = null where course_id = pg_temp.c('08') and kind = 'cbt_question';
set local role service_role;
insert into outcome values ('no-bank', pg_temp.report(4, '08'));
reset role;
select is(pg_temp.o('no-bank'), '{"state":"no-bank"}'::jsonb, 'history with no bank left: nothing to report on');

-- 12. Counts only; never called by a student; nothing written ---------------------------------------------------------
select is(pg_temp.keys_anywhere(pg_temp.o('u2-retired')),
  array['answered', 'bank', 'bank_size', 'correct', 'exams', 'excluded', 'finished_at', 'ordinal', 'score', 'state', 'topic',
    'topics', 'total'], 'no question, option, answer or key leaves the database');
set local role authenticated;
set local request.jwt.claims = '{"sub":"e7100000-0000-4000-8000-000000000002","role":"authenticated","session_id":"e7200000-0000-4000-8000-000000000002"}';
select throws_ok($$ select public.practice_course_progress('e7200000-0000-4000-8000-000000000002',
  '40000000-0000-4000-8000-000000000007', '[]') $$, '42501', null, 'a student cannot call it directly, even with their own session');
reset role;
-- Last: once the transaction is read-only nothing can be written, and the report still reads.
set local transaction_read_only = on;
set local role service_role;
insert into outcome values ('read-only', pg_temp.report(2));
reset role;
select is(pg_temp.o('read-only'), pg_temp.o('u2-pool'), 'the report reads the same in a read-only transaction');

select * from finish();
rollback;
