-- supabase/tests/direct_entry_gst.test.sql — First-year GST courses for 200 Level Direct Entry students
-- (20261212100000_direct_entry_gst.sql): a private table no API role can reach, an offer derived from the catalogue, the
-- read with its added flag, and the one save with its refusals. Runs under pg-safeupdate, as the hosted API does.
-- Local Supabase's postgres role cannot LOAD shared libraries: reconnect as the local bootstrap role only to load it.
\connect - supabase_admin
load 'safeupdate';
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

create temporary table safeupdate_probe (id integer primary key);
insert into safeupdate_probe values (1);
select throws_ok($$delete from safeupdate_probe$$, '21000', 'DELETE requires a WHERE clause',
  'safeupdate is enforced in this session');

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------
create function pg_temp.u(n integer) returns uuid language sql immutable as
  $$select ('de100000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid$$;
create function pg_temp.s(n integer) returns uuid language sql immutable as
  $$select ('de200000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid$$;
create function pg_temp.ids(codes text[]) returns uuid[] language sql stable as
  $$select coalesce(array_agg(id order by course_code), '{}') from public.institutional_courses
    where course_code = any (codes)$$;
create function pg_temp.codes(ids uuid[]) returns text[] language sql stable as
  $$select coalesce(array_agg(course_code order by course_code), '{}') from public.institutional_courses
    where id = any (ids)$$;
create function pg_temp.level(key text) returns uuid language sql stable as
  $$select id from public.academic_levels l where l.key = level.key$$;
create function pg_temp.period(key text) returns uuid language sql stable as
  $$select id from public.academic_periods p where p.key = period.key$$;

-- A confirmed student with one live session (number n), at a department, level and semester.
create function pg_temp.student(n integer, department text, level text, period text) returns void language plpgsql as $$
begin
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data,
    raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', pg_temp.u(n), 'authenticated', 'authenticated',
    'direct-entry-' || n || '@example.test', 'fixture-only', now(), '{}', '{}', now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (pg_temp.s(n), pg_temp.u(n), now(), now());
  update public.profiles set first_name = 'Ada',
    department_id = (select id from public.departments d where d.key = student.department),
    academic_level_id = pg_temp.level(student.level), academic_period_id = pg_temp.period(student.period)
    where id = pg_temp.u(n);
end $$;

-- Move student n to another department, level or semester. A confirmed selection is locked for the semester, so the
-- move goes past the selection guard, as the course lock tests do.
create function pg_temp.move(n integer, department text, level text, period text) returns void language plpgsql as $$
begin
  alter table public.profiles disable trigger profiles_guard_course_selection;
  update public.profiles set department_id = (select id from public.departments d where d.key = move.department),
    academic_level_id = pg_temp.level(move.level), academic_period_id = pg_temp.period(move.period)
    where id = pg_temp.u(n);
  alter table public.profiles enable trigger profiles_guard_course_selection;
end $$;

-- Act as a signed-in student (subject p_sub, session p_session) or, with a null subject, with no session at all.
create function pg_temp.act(p_sub uuid, p_session uuid, p_role text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', case when p_sub is null then '' else
    json_build_object('sub', p_sub, 'session_id', p_session, 'role', p_role)::text end, true);
  execute format('set local role %I', p_role);
end $$;

-- The save, as the student's API call makes it.
create function pg_temp.call_save(p_sub uuid, p_session uuid, p_ids uuid[], p_role text default 'authenticated')
returns uuid[] language plpgsql as $$
declare v uuid[];
begin
  perform pg_temp.act(p_sub, p_session, p_role);
  v := public.save_direct_entry_courses(p_ids);
  reset role;
  return v;
end $$;

-- Student n saves these course codes (from session `tab`, default their own) and gets back the codes now added.
create function pg_temp.save(n integer, codes text[], tab integer default null) returns text[] language plpgsql as $$
declare v_ids uuid[] := pg_temp.ids(codes);
begin
  return pg_temp.codes(pg_temp.call_save(pg_temp.u(n), pg_temp.s(coalesce(tab, n)), v_ids));
end $$;

-- Student n's offer as they read it: course codes in order, '+' after each one they added.
create function pg_temp.offer(n integer) returns text language plpgsql as $$
declare v text;
begin
  perform pg_temp.act(pg_temp.u(n), pg_temp.s(n), 'authenticated');
  select coalesce(string_agg(c.course_code || case when public.direct_entry_added(o) then '+' else '' end, ' '
      order by c.course_code), '')
    into v from public.get_my_direct_entry_courses() o join public.institutional_courses c on c.id = o.institutional_course_id;
  reset role;
  return v;
end $$;

-- The read, with no session.
create function pg_temp.read_without_session() returns integer language plpgsql as $$
declare v integer;
begin
  perform pg_temp.act(null, null, 'authenticated');
  select count(*) into v from public.get_my_direct_entry_courses();
  reset role;
  return v;
end $$;

-- Run any statement as student n through their own session.
create function pg_temp.student_exec(n integer, p_statement text) returns void language plpgsql as $$
begin
  perform pg_temp.act(pg_temp.u(n), pg_temp.s(n), 'authenticated');
  execute p_statement;
  reset role;
end $$;

-- 1, 2: Business Administration, 200 Level, First Semester. 3: Accounting, 200 Level, Second Semester. 4: Procurement,
-- 200 Level, First Semester. 5: 100 Level. 6: 300 Level. 7: moved through every department and semester below.
select pg_temp.student(1, 'business-administration', '200-level', 'first-semester');
select pg_temp.student(2, 'business-administration', '200-level', 'first-semester');
select pg_temp.student(3, 'accounting', '200-level', 'second-semester');
select pg_temp.student(4, 'procurement', '200-level', 'first-semester');
select pg_temp.student(5, 'business-administration', '100-level', 'first-semester');
select pg_temp.student(6, 'business-administration', '300-level', 'first-semester');
select pg_temp.student(7, 'finance', '200-level', 'first-semester');

-- ---------------------------------------------------------------------------
-- The table: private, deny-all, one row per student and course, gone with the account
-- ---------------------------------------------------------------------------
select has_table('private', 'direct_entry_courses', 'Direct Entry courses live in the private schema');
select hasnt_table('public', 'direct_entry_courses', 'with no copy in an exposed schema');
select ok((select relrowsecurity from pg_class where oid = 'private.direct_entry_courses'::regclass), 'RLS is on');
select is((select count(*)::int from pg_policy where polrelid = 'private.direct_entry_courses'::regclass), 0,
  'and no policy lets any role through');
select is((select count(*)::int from unnest(array['public', 'anon', 'authenticated', 'service_role']) r,
    unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) p
    where has_table_privilege(r, 'private.direct_entry_courses', p)), 0,
  'no API role holds any privilege on the table');
select col_is_pk('private', 'direct_entry_courses', array['user_id', 'institutional_course_id'],
  'one row per student and course');
select is((select confdeltype::text from pg_constraint where conrelid = 'private.direct_entry_courses'::regclass
    and confrelid = 'auth.users'::regclass), 'c', 'deleting an account deletes its rows');
select is((select confdeltype::text from pg_constraint where conrelid = 'private.direct_entry_courses'::regclass
    and confrelid = 'public.institutional_courses'::regclass), 'r', 'a catalogue course with rows cannot be deleted');

-- ---------------------------------------------------------------------------
-- The functions: owner rights with an empty search_path; the read and the save for signed-in students only
-- ---------------------------------------------------------------------------
select is((select count(*)::int from pg_proc where oid in ('private.direct_entry_offer(uuid)'::regprocedure,
    'public.get_my_direct_entry_courses()'::regprocedure,
    'public.direct_entry_added(public.course_applicability)'::regprocedure,
    'public.save_direct_entry_courses(uuid[])'::regprocedure)
    and prosecdef and proconfig = array['search_path=""']), 4,
  'every function runs as its owner with an empty search_path');
select ok(has_function_privilege('authenticated', f, 'EXECUTE') and not has_function_privilege('anon', f, 'EXECUTE')
    and not has_function_privilege('service_role', f, 'EXECUTE') and not has_function_privilege('public', f, 'EXECUTE'),
  f || ' is for signed-in students only')
  from unnest(array['public.get_my_direct_entry_courses()', 'public.direct_entry_added(public.course_applicability)',
    'public.save_direct_entry_courses(uuid[])']) f;
select ok(not has_function_privilege(r, 'private.direct_entry_offer(uuid)', 'EXECUTE'),
  'the offer rule is private from ' || r) from unnest(array['public', 'anon', 'authenticated', 'service_role']) r;

-- ---------------------------------------------------------------------------
-- The offer comes from the catalogue
-- ---------------------------------------------------------------------------
select is(pg_temp.offer(1), 'GST102 GST111', '200 Level, First Semester: GST111 and GST102, none added yet');
select is(pg_temp.offer(3), 'GST112', '200 Level, Second Semester: GST112');
select is(pg_temp.offer(4), 'GST102 GST111', 'a department added later gets the same first-year GST courses');
select is(pg_temp.offer(5), '', '100 Level: nothing is offered');
select is(pg_temp.offer(6), '', '300 Level: nothing is offered');

create temporary table offer_matrix (department text, period text, codes text);
do $$
declare d record; p record;
begin
  for d in select id, key from public.departments loop
    for p in select id, key from public.academic_periods loop
      perform pg_temp.move(7, d.key, '200-level', p.key);
      insert into offer_matrix select d.key, p.key, coalesce(string_agg(c.course_code, ' ' order by c.course_code), '')
        from private.direct_entry_offer(pg_temp.u(7)) o join public.institutional_courses c on c.id = o.institutional_course_id;
    end loop;
  end loop;
end $$;
select is((select count(*)::int from offer_matrix), 16, 'the offer was read for 8 departments in 2 semesters');
select is((select count(*)::int from offer_matrix
    where codes = case period when 'first-semester' then 'GST102 GST111' else 'GST112' end), 16,
  'every department: GST111 and GST102 in First Semester, GST112 in Second Semester');
select ok((select bool_and(o.academic_level_id = pg_temp.level('100-level')) from private.direct_entry_offer(pg_temp.u(1)) o),
  'each offered row is the course''s 100 Level applicability');

-- Derived, never a list: a course that stops being free leaves the offer, and a course already on the student's own list
-- is not offered twice.
update public.institutional_courses set is_free = false where course_code = 'GST102';
select is(pg_temp.offer(1), 'GST111', 'a course that is not free is never offered');
update public.institutional_courses set is_free = true where course_code = 'GST102';
insert into public.course_applicability (institutional_course_id, department_id, academic_level_id, academic_period_id)
  select (pg_temp.ids(array['GST111']))[1], department_id, academic_level_id, academic_period_id
  from public.profiles where id = pg_temp.u(1);
select is(pg_temp.offer(1), 'GST102', 'a course already on the student''s own list is not offered again');
delete from public.course_applicability where institutional_course_id = (pg_temp.ids(array['GST111']))[1]
  and academic_level_id = pg_temp.level('200-level');
select is(pg_temp.offer(1), 'GST102 GST111', 'the offer is back as the catalogue has it');

-- ---------------------------------------------------------------------------
-- The save: add, untick, repeat, two tabs
-- ---------------------------------------------------------------------------
select is(pg_temp.save(1, array['GST111']), array['GST111'], 'a 200 Level student adds GST111');
select is(pg_temp.offer(1), 'GST102 GST111+', 'GST111 reads as added and GST102 does not');
select is(pg_temp.save(1, array['GST111', 'GST102']), array['GST102', 'GST111'], 'then adds GST102 as well');
select is(pg_temp.offer(1), 'GST102+ GST111+', 'both read as added');
create temporary table before_repeat as
  select institutional_course_id, added_at, ctid::text as version from private.direct_entry_courses
  where user_id = pg_temp.u(1);
select is(pg_temp.codes(pg_temp.call_save(pg_temp.u(1), pg_temp.s(1),
    pg_temp.ids(array['GST111']) || pg_temp.ids(array['GST102', 'GST111']))), array['GST102', 'GST111'],
  'saving the same picks again, one of them twice, gives the same courses');
select set_eq($$select institutional_course_id, added_at, ctid::text as version from private.direct_entry_courses
    where user_id = pg_temp.u(1)$$, $$select institutional_course_id, added_at, version from before_repeat$$,
  'and changes nothing: the same rows, untouched');
select is(pg_temp.save(1, array['GST102']), array['GST102'], 'unticking GST111 removes it');
select is(pg_temp.offer(1), 'GST102+ GST111', 'only GST102 is still added');
select is(pg_temp.save(1, array[]::text[]), array[]::text[], 'unticking everything removes every course');
select is((select count(*)::int from private.direct_entry_courses where user_id = pg_temp.u(1)), 0, 'no row is left');

-- Two tabs: a second session of the same student saves one choice, the first tab another; the later save is the choice.
insert into auth.sessions (id, user_id, created_at, updated_at) values (pg_temp.s(101), pg_temp.u(1), now(), now());
select is(pg_temp.save(1, array['GST111'], 101), array['GST111'], 'tab A saves GST111');
select is(pg_temp.save(1, array['GST102']), array['GST102'], 'tab B saves GST102');
select is(pg_temp.offer(1), 'GST102+ GST111', 'one consistent choice: the later save');
-- Saves of the same student wait for each other: each holds this student's save lock until it commits.
select ok(exists (select 1 from pg_locks where locktype = 'advisory' and pid = pg_backend_pid() and objsubid = 1
    and ((classid::bigint << 32) | objid::bigint) = hashtextextended('direct-entry-courses:' || pg_temp.u(1)::text, 0)),
  'a save holds the student''s save lock until its transaction ends');

-- ---------------------------------------------------------------------------
-- Refusals change nothing
-- ---------------------------------------------------------------------------
select throws_ok(format('select pg_temp.call_save(null, null, %L)', pg_temp.ids(array['GST111'])), '42501', null,
  'a request with no session is refused');
select throws_ok(format('select pg_temp.call_save(%L, %L, %L)', pg_temp.u(1), gen_random_uuid(),
    pg_temp.ids(array['GST111'])), '42501', null, 'a session that is not live is refused');
select throws_ok(format('select pg_temp.call_save(%L, %L, %L, %L)', pg_temp.u(1), pg_temp.s(1),
    pg_temp.ids(array['GST111']), 'anon'), '42501', null, 'the anonymous role cannot call the save');
select throws_ok(format('select pg_temp.call_save(%L, %L, %L)', pg_temp.u(n), pg_temp.s(n), pg_temp.ids(array['GST111'])),
    'CI424', 'First-year GST courses are added at 200 Level', 'a ' || label || ' student is refused')
  from (values (5, '100 Level'), (6, '300 Level')) x(n, label);
select throws_ok(format('select pg_temp.call_save(%L, %L, %L)', pg_temp.u(5), pg_temp.s(5), '{}'::uuid[]),
  'CI424', 'First-year GST courses are added at 200 Level', 'even with nothing ticked');
select throws_ok(format('select pg_temp.call_save(%L, %L, %L)', pg_temp.u(1), pg_temp.s(1), ids),
    'CI424', 'Not a first-year GST course for this student this semester', label || ' is refused')
  from (values (pg_temp.ids(array['GST112']), 'a Second Semester GST course in First Semester'),
    (pg_temp.ids(array['GST212']), 'a 200 Level GST course'), (pg_temp.ids(array['ENT211']), 'a free 200 Level course'),
    (pg_temp.ids(array['BUA201']), 'a course of their own list'), (pg_temp.ids(array['ACC101']), 'a 100 Level course that is not free'),
    (pg_temp.ids(array['GST111', 'GST112']), 'a list with one course outside the offer'),
    (array[gen_random_uuid()], 'an unknown course')) x(ids, label);
select throws_ok(format('select pg_temp.call_save(%L, %L, %L)', pg_temp.u(1), pg_temp.s(1), ids), '22023', null,
    label || ' is refused')
  from (values (null::uuid[], 'no list'), (array[null]::uuid[], 'a missing course'),
    ((select array_agg(gen_random_uuid()) from generate_series(1, 21)), 'a list longer than 20'),
    (array[array[(pg_temp.ids(array['GST111']))[1]]], 'a nested list')) x(ids, label);
select is(pg_temp.offer(1), 'GST102+ GST111', 'the refused saves changed nothing');
select throws_ok($$select pg_temp.read_without_session()$$, '42501', null, 'the read refuses a request with no session');

-- ---------------------------------------------------------------------------
-- Each student's rows are their own
-- ---------------------------------------------------------------------------
select is(pg_temp.save(2, array['GST111']), array['GST111'], 'student 2 adds GST111');
select is(pg_temp.offer(1), 'GST102+ GST111', 'student 1 still has only their own choice');
select is(pg_temp.save(2, array[]::text[]), array[]::text[], 'student 2 removes theirs');
select is(pg_temp.offer(1), 'GST102+ GST111', 'which leaves student 1''s row in place');
create temporary table added_flags (n integer, added boolean);
grant insert on added_flags to authenticated;
select pg_temp.student_exec(n, format($$insert into added_flags select %s, public.direct_entry_added(a)
    from public.course_applicability a where a.institutional_course_id = %L and a.academic_level_id = %L
      and a.department_id = '10000000-0000-4000-8000-000000000002' and a.academic_period_id = %L$$,
    n, (pg_temp.ids(array['GST102']))[1], pg_temp.level('100-level'), pg_temp.period('first-semester')))
  from (values (1), (2)) x(n);
select is((select string_agg(n || ':' || added, ' ' order by n) from added_flags), '1:true 2:false',
  'the added flag answers for the signed-in student only');
select throws_ok(format('select pg_temp.student_exec(2, %L)', s), '42501', null, 'a student cannot ' || label)
  from (values ('select count(*) from private.direct_entry_courses', 'read the table'),
    (format('insert into private.direct_entry_courses (user_id, institutional_course_id) values (%L, %L)',
      pg_temp.u(2), (pg_temp.ids(array['GST111']))[1]), 'insert a row'),
    (format('update private.direct_entry_courses set added_at = now() where user_id = %L', pg_temp.u(1)),
      'change another student''s row'),
    (format('delete from private.direct_entry_courses where user_id = %L', pg_temp.u(1)),
      'delete another student''s row'),
    (format('select private.direct_entry_offer(%L)', pg_temp.u(1)), 'read another student''s offer')) x(s, label);

-- ---------------------------------------------------------------------------
-- A semester or level change hides a choice without deleting it
-- ---------------------------------------------------------------------------
select pg_temp.move(1, 'business-administration', '200-level', 'second-semester');
select is(pg_temp.offer(1), 'GST112', 'in Second Semester the offer is GST112 and the First Semester choice is hidden');
select is(pg_temp.save(1, array['GST112']), array['GST112'], 'a Second Semester save');
select is(pg_temp.codes(array(select institutional_course_id from private.direct_entry_courses where user_id = pg_temp.u(1))),
  array['GST102', 'GST112'], 'keeps the First Semester row');
select pg_temp.move(1, 'business-administration', '200-level', 'first-semester');
select is(pg_temp.offer(1), 'GST102+ GST111', 'back in First Semester, the First Semester choice shows again');
select pg_temp.move(1, 'business-administration', '300-level', 'first-semester');
select is(pg_temp.offer(1), '', 'at 300 Level nothing shows');
select throws_ok(format('select pg_temp.call_save(%L, %L, %L)', pg_temp.u(1), pg_temp.s(1), '{}'::uuid[]),
  'CI424', 'First-year GST courses are added at 200 Level', 'and nothing can be saved');
select is((select count(*)::int from private.direct_entry_courses where user_id = pg_temp.u(1)), 2, 'nothing was deleted');

-- ---------------------------------------------------------------------------
-- Deleting the account deletes the rows
-- ---------------------------------------------------------------------------
delete from auth.users where id = pg_temp.u(1);
select is((select count(*)::int from private.direct_entry_courses where user_id = pg_temp.u(1)), 0,
  'deleting the account deleted its rows');

select * from finish();
rollback;
