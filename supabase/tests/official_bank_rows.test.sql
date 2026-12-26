-- supabase/tests/official_bank_rows.test.sql — The official banks' source table: only migrations read it, a missing
-- row is refused before anything changes, and a bank is rebuilt in ordinal order whatever order its rows are stored in.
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
select is(private.acc_cm303_13dec_theory('rollback'), 'rolled-back', 'part A of the 13 Dec update: ACC-CM303 theory (20261218101700) rolled back for this earlier-layer test');
select is(private.bua205_13dec_theory('rollback'), 'rolled-back', 'part A of the 13 Dec update: BUA205 theory (20261218101600) rolled back for this earlier-layer test');
select is(private.bua201_13dec_theory('rollback'), 'rolled-back', 'part A of the 13 Dec update: BUA201 theory (20261218101500) rolled back for this earlier-layer test');
select is(private.lag_fin343_13dec_theory('rollback'), 'rolled-back', 'part A of the 13 Dec update: LAG-FIN343 theory (20261218101400) rolled back for this earlier-layer test');
select is(private.lag_fin343_13dec_guide('rollback'), 'rolled-back', 'part A of the 13 Dec update: LAG-FIN343 guide (20261218101300) rolled back for this earlier-layer test');
select is(private.lag_bua111_13dec_guide('rollback'), 'rolled-back', 'part A of the 13 Dec update: LAG-BUA111 guide (20261218101200) rolled back for this earlier-layer test');
select is(private.official_bank_lag_fin343_13dec_revision('rollback'), 'rolled-back', 'part A of the 13 Dec update: the LAG-FIN343 bank revision (20261218100800) rolled back for this earlier-layer test');
select is(private.official_bank_lag_bua111_13dec_revision('rollback'), 'rolled-back', 'part A of the 13 Dec update: the LAG-BUA111 bank revision (20261218100700) rolled back for this earlier-layer test');
select is(private.official_bank_bua205_13dec_revision('rollback'), 'rolled-back', 'part A of the 13 Dec update: the BUA205 bank revision (20261218100600) rolled back for this earlier-layer test');
select is(private.official_bank_bua201_13dec_revision('rollback'), 'rolled-back', 'part A of the 13 Dec update: the BUA201 bank revision (20261218100500) rolled back for this earlier-layer test');
select is(private.official_bank_lag_bua221_13dec_revision('rollback'), 'rolled-back', 'part A of the 13 Dec update: the LAG-BUA221 bank revision (20261218100400) rolled back for this earlier-layer test');
select is(private.official_bank_bua203_13dec_revision('rollback'), 'rolled-back', 'part A of the 13 Dec update: the BUA203 bank revision (20261218100300) rolled back for this earlier-layer test');
select is(private.official_bank_lag_acs209_13dec_revision('rollback'), 'rolled-back', 'part A of the 13 Dec update: the LAG-ACS209 bank revision (20261218100200) rolled back for this earlier-layer test');
select is(private.official_bank_acc_cm201_13dec_revision('rollback'), 'rolled-back', 'part A of the 13 Dec update: the ACC-CM201 bank revision (20261218100100) rolled back for this earlier-layer test');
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

-- ---------------------------------------------------------------------------
-- Access: RLS is on, and no student, visitor or service key can read the table or call the rebuild.
-- ---------------------------------------------------------------------------
select ok((select relrowsecurity from pg_class where oid = 'private.official_bank_rows'::regclass),
  'row level security is on');
select is((select count(*)::int from pg_policies where schemaname = 'private' and tablename = 'official_bank_rows'), 0,
  'no policy opens any row');
select ok(not has_table_privilege(r, 'private.official_bank_rows', 'select, insert, update, delete'),
    format('%s has no access to the table', r))
  from unnest(array['anon', 'authenticated', 'service_role']) r;
select ok(not has_function_privilege(r, 'private.official_bank_source(text, text)', 'execute'),
    format('%s cannot call the rebuild', r))
  from unnest(array['anon', 'authenticated', 'service_role']) r;

select set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
set local role authenticated;
select throws_ok($$select count(*) from private.official_bank_rows$$, '42501', null, 'a student cannot read the table');
reset role;
select set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
set local role anon;
select throws_ok($$select count(*) from private.official_bank_rows$$, '42501', null,
  'a logged-out visitor cannot read the table');
reset role;
select set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
set local role service_role;
select throws_ok($$select count(*) from private.official_bank_rows$$, '42501', null, 'the service key cannot read the table');
reset role;
select set_config('request.jwt.claims', null, true);

-- ---------------------------------------------------------------------------
-- Every imported bank's rows match its summary.
-- ---------------------------------------------------------------------------
select is((select count(*)::int from private.official_bank_rows where part = 'bank'), 247, 'the 247 imported banks each have a summary row, including the first PSY-CM101 and GST102 banks of 13 Dec 2026, the 9 of the 8 Dec handoff, the 10 of part A of the rest of the 13 Dec update, the 63 of the calculations update of 20 Dec 2026 and the 2 of the GST answers of 24 Dec 2026');
select is((select array_agg(r.bank order by r.bank) from private.official_bank_rows r where r.part = 'bank'
    and private.official_bank_source(r.bank, r.value->>'code') is null), null, 'every bank rebuilds from its rows');

-- ---------------------------------------------------------------------------
-- The guard, on BUA205 (it has audited, kept, retired and added rows). After a rollback, apply would change the
-- course; with a row missing it is refused with the same error, and nothing changes.
-- ---------------------------------------------------------------------------
create temporary table bua205_final on commit drop as select coalesce(jsonb_object_agg(id::text, published_revision), '{}') live
  from public.managed_content_items where course_id = (select (value->>'courseId')::uuid from private.official_bank_rows
    where bank = 'official_bank_bua205' and part = 'bank') and kind = 'cbt_question' and published_revision is not null;
select is(private.official_bank_bua205('rollback'), 'rolled-back', 'BUA205 rolls back to its audited set');

create function pg_temp.state() returns jsonb language sql as $$
  select jsonb_build_object(
    'items', (select count(*) from public.managed_content_items),
    'revisions', (select count(*) from public.managed_content_revisions),
    'reviews', (select count(*) from public.managed_content_reviews),
    'publications', (select count(*) from public.managed_content_publications),
    'catalogue', (select md5(string_agg(c::text, '|' order by c.id)) from public.institutional_courses c),
    'live', (select coalesce(jsonb_object_agg(id::text, published_revision), '{}') from public.managed_content_items
      where kind = 'cbt_question' and published_revision is not null)) $$;
create temporary table bua205_before on commit drop as select pg_temp.state() state;
create function pg_temp.others() returns jsonb language sql as $$
  select coalesce(jsonb_object_agg(id::text, published_revision), '{}') from public.managed_content_items
    where kind = 'cbt_question' and published_revision is not null and course_id <> (select (value->>'courseId')::uuid
      from private.official_bank_rows where bank = 'official_bank_bua205' and part = 'bank') $$;
create temporary table bua205_others on commit drop as select pg_temp.others() others;
create temporary table bua205_rows on commit drop as select * from private.official_bank_rows where bank = 'official_bank_bua205';

delete from private.official_bank_rows where bank = 'official_bank_bua205' and part = 'bank';
select throws_ok($$select private.official_bank_bua205('apply')$$, 'P0001',
  'Official bank BUA205: its source rows are missing', 'a missing summary row is refused');
select throws_ok($$select private.official_bank_bua205('rollback')$$, 'P0001',
  'Official bank BUA205: its source rows are missing', 'and refused for a rollback too');
insert into private.official_bank_rows select * from bua205_rows where part = 'bank';

delete from private.official_bank_rows where bank = 'official_bank_bua205' and part = 'keep' and ordinal = 70;
select throws_ok($$select private.official_bank_bua205('apply')$$, 'P0001',
  'Official bank BUA205: its source rows are missing', 'a missing kept-question row is refused');
insert into private.official_bank_rows select * from bua205_rows where part = 'keep' and ordinal = 70;

delete from private.official_bank_rows where bank = 'official_bank_bua205' and part = 'add'
  and ordinal = (select max(ordinal) from bua205_rows where part = 'add');
select throws_ok($$select private.official_bank_bua205('apply')$$, 'P0001',
  'Official bank BUA205: its source rows are missing', 'a missing last added-question row is refused');
insert into private.official_bank_rows select * from bua205_rows where part = 'add'
  and ordinal = (select max(ordinal) from bua205_rows where part = 'add');

delete from private.official_bank_rows where bank = 'official_bank_bua205' and part = 'audited' and ordinal = 1;
select throws_ok($$select private.official_bank_bua205('apply')$$, 'P0001',
  'Official bank BUA205: its source rows are missing', 'a missing audited row is refused');
insert into private.official_bank_rows select * from bua205_rows where part = 'audited' and ordinal = 1;

delete from private.official_bank_rows where bank = 'official_bank_bua205' and part = 'retire' and ordinal = 69;
select throws_ok($$select private.official_bank_bua205('apply')$$, 'P0001',
  'Official bank BUA205: its source rows are missing', 'a missing retired row is refused');
insert into private.official_bank_rows select * from bua205_rows where part = 'retire' and ordinal = 69;

select is(pg_temp.state(), (select state from bua205_before), 'the refusals changed nothing');
select throws_ok($$select private.official_bank_source('official_bank_bua205', 'ENT211')$$, 'P0001',
  'Official bank ENT211: its source rows are missing', 'another course''s rows are refused');

-- ---------------------------------------------------------------------------
-- Order: the rows stored in reverse order rebuild the same bank, and apply publishes the same set.
-- ---------------------------------------------------------------------------
create temporary table bua205_bank on commit drop as
  select private.official_bank_source('official_bank_bua205', 'BUA205') bank;
delete from private.official_bank_rows where bank = 'official_bank_bua205';
insert into private.official_bank_rows select * from bua205_rows order by part desc, ordinal desc;
set local enable_indexscan = off;
set local enable_bitmapscan = off;
select isnt((select array_agg(ordinal) from private.official_bank_rows where bank = 'official_bank_bua205' and part = 'add'),
  (select array_agg(ordinal order by ordinal) from bua205_rows where part = 'add'), 'the rows are stored out of order');
select is(private.official_bank_source('official_bank_bua205', 'BUA205'), (select bank from bua205_bank),
  'the rebuilt bank is the same');
reset enable_indexscan;
reset enable_bitmapscan;
select is((select jsonb_agg(value->>'itemId') from jsonb_array_elements(private.official_bank_source('official_bank_bua205',
    'BUA205')->'add')), (select jsonb_agg(value->>'itemId' order by ordinal) from bua205_rows where part = 'add'),
  'added questions come back in ordinal order');
select is(private.official_bank_bua205('apply'), 'applied', 'apply runs on the reordered rows');
select is(pg_temp.others(), (select others from bua205_others), 'no other course''s questions changed');
select is((select coalesce(jsonb_object_agg(id::text, published_revision), '{}') from public.managed_content_items
    where course_id = ((select bank from bua205_bank)->>'courseId')::uuid and kind = 'cbt_question'
      and published_revision is not null), (select live from bua205_final), 'BUA205 publishes exactly its bank set again');

select * from finish();
rollback;
