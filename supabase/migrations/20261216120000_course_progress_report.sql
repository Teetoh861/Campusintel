-- Your progress: one course's report for the verified session, built from the student's own practice and exam answers
-- (approved 14 Dec 2026). Each question counts once, by its latest answer in either mode, so fixing a mistake raises
-- the score and repeating a question never counts twice. Only questions in the current bank count: a question retired
-- in a bank update drops out (its answers are kept; nothing here deletes or changes them), and the report says so.
--
-- Read-only by design: no advisory lock, no close_overdue_practice, no write of any kind. An exam left open past its
-- deadline counts once the practice sweep closes it (pg_cron, every five minutes). Answers RLS cannot serve this
-- report: it hides open attempts and needs access now, while the report stays readable when access has ended.
-- Counts, topics and scores only; no question leaves the database.

create function public.practice_course_progress(p_session_id uuid, p_course_id uuid, p_sections jsonb) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_report jsonb;
begin
  if p_course_id is null or p_sections is null or jsonb_typeof(p_sections) <> 'array' then
    raise exception 'Invalid progress request' using errcode = '22023';
  end if;
  if jsonb_array_length(p_sections) > 100
      or exists (select 1 from jsonb_array_elements(p_sections) as s(value) where jsonb_typeof(s.value) <> 'string') then
    raise exception 'Invalid progress request' using errcode = '22023';
  end if;
  v_user := private.course_session_user(p_session_id);
  if v_user is null then return jsonb_build_object('state', 'signed-out'); end if;

  -- History: an answer that counts (a closed attempt's, or an open instant attempt's picks) or a closed exam, which
  -- has a score even when nothing in it was answered. Without history nothing of the bank is read: a student without
  -- access learns only that the course is locked.
  if not exists (select 1 from public.quiz_attempts a
      where a.user_id = v_user and a.course_id = p_course_id and a.deadline_at is not null
        and ((a.mode = 'exam' and a.status <> 'in_progress')
          or ((a.status <> 'in_progress' or a.mode = 'instant')
            and exists (select 1 from public.quiz_attempt_answers q where q.attempt_id = a.id)))) then
    return jsonb_build_object('state',
      case when private.practice_can_start(v_user, p_course_id, clock_timestamp()) then 'empty' else 'locked' end);
  end if;

  -- The pool is private.practice_pool's (published, valid CBT questions with an id) and each topic is
  -- private.practice_topic_of's, written out here so they run in this one plan: called once per question, those helpers
  -- alone took about 100 ms on AMS101's 2,204 questions (15 Dec 2026), the whole budget. The validity test is
  -- private.discovery_cbt_question_valid's, word for word. supabase/tests/course_progress_report.test.sql fails when any
  -- of those helpers changes, and checks this copy against them on valid and invalid questions.
  with questions as materialized (
    -- Materialized so the sort below carries each question's topic, not its whole payload.
    select i.question_id, i.created_at, i.id,
      case when lower(l.label) in ('exam practice', 'practice examination', 'master question bank') then null
        else l.label end as topic
    from public.managed_content_items i
    join public.managed_content_revisions r on r.item_id = i.id and r.revision = i.published_revision
    cross join lateral (select nullif(btrim(r.payload ->> 'section'), '') as label) l
    where i.course_id = p_course_id and i.kind = 'cbt_question' and i.published_revision is not null
      and i.question_id is not null
      and coalesce(jsonb_typeof(r.payload) = 'object'
        and jsonb_typeof(r.payload -> 'prompt') = 'string' and btrim(r.payload ->> 'prompt') <> ''
        and jsonb_typeof(r.payload -> 'options') = 'array' and jsonb_array_length(r.payload -> 'options') between 2 and 8
        and not exists (select 1 from jsonb_array_elements(r.payload -> 'options') o
          where jsonb_typeof(o) <> 'string' or btrim(o #>> '{}') = '')
        and jsonb_typeof(r.payload -> 'correctOption') = 'number' and (r.payload ->> 'correctOption') ~ '^[0-9]$'
        and (r.payload ->> 'correctOption')::integer < jsonb_array_length(r.payload -> 'options')
        and coalesce(jsonb_typeof(r.payload -> 'section'), 'null') in ('string', 'null')
        and coalesce(jsonb_typeof(r.payload -> 'explanation'), 'null') in ('string', 'null'), false)
  ), pool as (
    select questions.question_id, questions.topic,
      row_number() over (order by questions.created_at, questions.id) as appearance
    from questions
  ), latest as (
    -- One server-run attempt is open per student and course at a time, so the latest answered_at is the latest answer.
    -- Legacy attempts (no deadline) and open exams (answers written at grading) never count.
    select distinct on (q.question_id) q.question_id, q.is_correct
    from public.quiz_attempt_answers q
    join public.quiz_attempts a on a.id = q.attempt_id
    where a.user_id = v_user and a.course_id = p_course_id and a.deadline_at is not null
      and (a.status <> 'in_progress' or a.mode = 'instant')
    order by q.question_id, q.answered_at desc, a.created_at desc, a.id desc
  ), counted as (
    select pool.topic, pool.appearance, latest.question_id is not null as answered,
      coalesce(latest.is_correct, false) as correct
    from pool left join latest on latest.question_id = pool.question_id
  ), topics as (
    select counted.topic, min(counted.appearance) as appearance, count(*)::integer as bank_size,
      (count(*) filter (where counted.answered))::integer as answered,
      (count(*) filter (where counted.correct))::integer as correct
    from counted where counted.topic is not null group by counted.topic
  ), ordered as (
    -- The order of private.practice_topics: configured section position, then first appearance in the bank.
    select topics.*, (row_number() over (order by coalesce((select min(s.position)
        from jsonb_array_elements_text(p_sections) with ordinality as s(name, position)
        where btrim(s.name) = topics.topic), 2147483647), topics.appearance))::integer as ordinal
    from topics
  ), totals as (
    select count(*)::integer as bank, (count(*) filter (where counted.answered))::integer as answered,
      (count(*) filter (where counted.correct))::integer as correct
    from counted
  )
  select jsonb_build_object('state', 'ok', 'bank', totals.bank, 'answered', totals.answered, 'correct', totals.correct,
    -- Both sides hold each question once, so any answered question outside the current bank shows as a shortfall.
    'excluded', (select count(*) from latest) > totals.answered,
    'topics', coalesce((select jsonb_agg(jsonb_build_object('ordinal', ordered.ordinal, 'topic', ordered.topic,
        'bank_size', ordered.bank_size, 'answered', ordered.answered, 'correct', ordered.correct) order by ordered.ordinal)
      from ordered), '[]'::jsonb))
  from totals
  into v_report;

  if (v_report ->> 'bank')::integer = 0 then return jsonb_build_object('state', 'no-bank'); end if;

  -- The last ten closed exams, newest first, each as it was marked when it closed: correct out of its questions.
  return v_report || jsonb_build_object('exams', coalesce((select jsonb_agg(jsonb_build_object('finished_at',
      e.finished_at, 'score', e.score, 'total', e.question_count) order by e.finished_at desc, e.id desc)
    from (select a.id, a.finished_at, a.score, a.question_count from public.quiz_attempts a
      where a.user_id = v_user and a.course_id = p_course_id and a.mode = 'exam' and a.status <> 'in_progress'
        and a.finished_at is not null and a.score is not null
      order by a.finished_at desc, a.id desc limit 10) e), '[]'::jsonb));
end;
$$;

comment on function public.practice_course_progress(uuid, uuid, jsonb) is
  'Your progress for one course and the verified session: the current bank, questions answered and right (each '
  'question by its latest answer in practice or an exam), the same per topic in course order, whether any answered '
  'question has left the bank, and the last ten exam scores. empty or locked when the student has no history, '
  'no-bank when the course has no questions. Read-only. Service role only.';

revoke all on function public.practice_course_progress(uuid, uuid, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.practice_course_progress(uuid, uuid, jsonb) to service_role;
