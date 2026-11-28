-- supabase/tests/launch_batch_3.test.sql — Launch batch 3, 20261128200000_note_passage_removal.sql: a republished or
-- withdrawn note loses its old passages and the explanations written from it even when Campus Bot cannot read the new
-- version, in either insert order, and publishing still never fails. Explanations from other topics and other courses
-- stay. No provider call; every fixture and the replaced reader roll back.
begin;
select no_plan();

-- Fixtures: notes in a seeded course (C) and one in another course (D), each published at revision 1 with a payload
-- Campus Bot reads as one passage. The authoring ids are fixture values; nothing references a user.
create function pg_temp.note_id(n int) returns uuid language sql immutable as
  $$select ('b3a30000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid$$;
create function pg_temp.revision(n int, rev int, words text) returns void language sql as $$
  insert into public.managed_content_revisions(item_id, revision, payload, authored_by)
    values (pg_temp.note_id(n), rev, jsonb_build_object('title', 'Batch 3 note '||n, 'body', words),
      'b3a10000-0000-4000-8000-000000000001')
$$;
create function pg_temp.note(n int, course uuid default '40000000-0000-4000-8000-000000000008') returns uuid
language plpgsql as $$
begin
  insert into public.managed_content_items(id, course_id, kind, current_revision, approved_revision, published_revision,
    created_by) values (pg_temp.note_id(n), course, 'note', 1, 1, 1, 'b3a10000-0000-4000-8000-000000000001');
  perform pg_temp.revision(n, 1, 'The first version explains active listening.');
  return pg_temp.note_id(n);
end$$;
-- Publish revision `rev` of note n, whose revision row may come before or after.
create function pg_temp.publish(n int, rev int) returns void language sql as $$
  update public.managed_content_items set current_revision = rev, approved_revision = rev, published_revision = rev
    where id = pg_temp.note_id(n)
$$;
create function pg_temp.passages(n int) returns jsonb language sql stable as $$
  select coalesce(jsonb_agg(jsonb_build_array(revision, body) order by ordinal), '[]'::jsonb)
  from private.note_passages where item_id = pg_temp.note_id(n)
$$;
-- A saved explanation of question q (a note stands in for the question), choice `choice`: 'explained' from a notes topic,
-- or 'not-covered' for its course.
create function pg_temp.explain(q int, choice int, course uuid, outcome text, topic int default null) returns void
language sql as $$
  insert into private.campus_bot_explanations(item_id, revision, chosen_option, course_id, state, outcome, body,
    topic_item_id, started_at, finished_at)
  values (pg_temp.note_id(q), 1, choice, course, 'done', outcome,
    case when outcome = 'explained' then 'Written from the first version.' end,
    case when topic is not null then pg_temp.note_id(topic) end, now(), now())
$$;
create function pg_temp.explanations() returns jsonb language sql stable as $$
  select coalesce(jsonb_agg(jsonb_build_array(q.n, e.chosen_option) order by q.n, e.chosen_option), '[]'::jsonb)
  from private.campus_bot_explanations e
  join (select n, pg_temp.note_id(n) as id from generate_series(1, 20) n) q on q.id = e.item_id
$$;

select pg_temp.note(1);
select pg_temp.note(2);
select pg_temp.note(3, '40000000-0000-4000-8000-000000000001');
select pg_temp.note(5);
select pg_temp.note(6);
select is(pg_temp.passages(1), '[[1, "The first version explains active listening."]]'::jsonb,
  'a published note has its passage');

-- A readable republish works as before -------------------------------------------------------------------------------
-- Question 2's answers: choice 0 explained from note 1, choice 1 not covered in C, choice 2 explained from note 2 (another
-- topic). Question 3, in D: choice 0 not covered there.
select pg_temp.explain(2, 0, '40000000-0000-4000-8000-000000000008', 'explained', 1);
select pg_temp.explain(2, 1, '40000000-0000-4000-8000-000000000008', 'not-covered');
select pg_temp.explain(2, 2, '40000000-0000-4000-8000-000000000008', 'explained', 2);
select pg_temp.explain(3, 0, '40000000-0000-4000-8000-000000000001', 'not-covered');
select pg_temp.revision(1, 2, 'The second version explains listening for meaning.');
select pg_temp.publish(1, 2);
select is(pg_temp.passages(1), '[[2, "The second version explains listening for meaning."]]'::jsonb,
  'republished, a note Campus Bot can read has the new version''s passage only');
select is(pg_temp.explanations(), '[[2, 2], [3, 0]]'::jsonb,
  'the explanation written from it and the course''s "not covered" answer go; another topic''s and another course''s stay');

-- From here Campus Bot cannot read any note: the reader fails, as an unsupported payload would ---------------------
select pg_temp.explain(2, 0, '40000000-0000-4000-8000-000000000008', 'explained', 1);
select pg_temp.explain(2, 1, '40000000-0000-4000-8000-000000000008', 'not-covered');
select pg_temp.explain(2, 3, '40000000-0000-4000-8000-000000000008', 'explained', 5);
select pg_temp.explain(2, 4, '40000000-0000-4000-8000-000000000008', 'explained', 6);
create or replace function private.note_passages_of(p_payload jsonb) returns table(ordinal integer, heading text, body text)
  language plpgsql immutable as $$begin raise exception 'fixture reader failure'; end$$;

-- Revision first, then publish (the operator editor's order).
select pg_temp.revision(1, 3, 'The third version cannot be read.');
select lives_ok($$select pg_temp.publish(1, 3)$$, 'publishing succeeds when Campus Bot cannot read the new version');
select is((select published_revision from public.managed_content_items where id = pg_temp.note_id(1)), 3,
  'and the new version is the published one');
select is(pg_temp.passages(1), '[]'::jsonb,
  'the previous version''s passage is gone, so Campus Bot never answers from it');
select is(pg_temp.explanations(), '[[2, 2], [2, 3], [2, 4], [3, 0]]'::jsonb,
  'as are the explanation written from it and the course''s "not covered" answer; the others stay');

-- Publish first, then the revision (a content migration's order, one transaction).
select lives_ok($$select pg_temp.publish(5, 2)$$, 'publishing ahead of its revision succeeds');
select lives_ok($$select pg_temp.revision(5, 2, 'This version cannot be read either.')$$,
  'and so does adding the revision Campus Bot cannot read');
select is(pg_temp.passages(5), '[]'::jsonb, 'that note''s previous passage is gone too');
select is(pg_temp.explanations(), '[[2, 2], [2, 4], [3, 0]]'::jsonb, 'with the explanation written from it');

-- Withdrawn: nothing to read, and the removal stands.
select lives_ok($$update public.managed_content_items set published_revision = null where id = pg_temp.note_id(6)$$,
  'withdrawing a note succeeds');
select is(pg_temp.passages(6), '[]'::jsonb, 'a withdrawn note has no passages');
select is(pg_temp.explanations(), '[[2, 2], [3, 0]]'::jsonb,
  'and the explanation written from it is gone; another topic''s and another course''s stay');

-- A first publication Campus Bot cannot read is published, with no passages.
select lives_ok($$select pg_temp.note(7)$$, 'a new note Campus Bot cannot read is published');
select is(pg_temp.passages(7), '[]'::jsonb, 'with no passages');

select * from finish();
rollback;
