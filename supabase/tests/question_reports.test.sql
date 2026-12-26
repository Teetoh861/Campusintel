-- Private report boundaries, historical evidence, optional attempts and quality counts.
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
select is(private.lag_fin343_10dec_theory('rollback'), 'rolled-back', 'the LAG-FIN343 theory update of 10 Dec 2026 (20261210210200) rolled back for this test');
select is(private.lag_fin343_10dec_guide('rollback'), 'rolled-back', 'the LAG-FIN343 guide update of 10 Dec 2026 (20261210210100) rolled back for this test');
select is(private.official_bank_lag_fin343_10dec_revision('rollback'), 'rolled-back', 'the LAG-FIN343 bank revision of 10 Dec 2026 (20261210210000) rolled back for this test');
select is(private.bua305_6dec_theory('rollback'), 'rolled-back', 'the BUA305 theory correction of 6 Dec 2026 (20261206110000) rolled back for this test');
select is(private.bua305_6dec_guide('rollback'), 'rolled-back', 'the BUA305 guide correction of 6 Dec 2026 (20261206100000) rolled back for this test');
select is(private.ins_cm201_2dec_theory('rollback'), 'rolled-back', 'the theory practice of 2 Dec 2026 (20261202140000) rolled back for this test');
select is(private.ins_cm201_2dec_guide('rollback'), 'rolled-back', 'the guide updates of 2 Dec 2026 (20261202130000) rolled back for this test');

-- The owner content rule (20261122120000) withdraws content this test uses as fixtures. It is rolled back here, inside
-- this test's transaction, so the content stands as the earlier migrations left it.
-- Her pack of 1 Dec 2026 is rolled back first of all, latest first: her theory practice (20261201140000), which revises
-- one of the final pack's theory items, and her changes to guides on the site (20261201130000), whose revisions are
-- then history. Her bank revisions are rolled back with the others below.
select is(private.theory_practice_1dec_pack('rollback'), 'rolled-back', 'the theory practice of 1 Dec 2026 (20261201140000) rolled back for this test');
select is(private.study_guide_1dec_pack_updates('rollback'), 'rolled-back', 'the guide updates of 1 Dec 2026 (20261201130000) rolled back for this test');
-- The owner's final pack of 30 Nov 2026 is rolled back next, latest first: her theory practice (20261130150000),
-- her changes to guides on the site (20261130140000), whose revisions are then history, and LAG-BUA221's guide
-- (20261130130300), on a course the owner content rule emptied. Her bank revisions are rolled back with the others below.
select is(private.theory_practice_final_pack('rollback'), 'rolled-back', 'the theory practice of 30 Nov 2026 (20261130150000) rolled back for this test');
select is(private.study_guide_final_pack_updates('rollback'), 'rolled-back', 'the final pack''s guide updates (20261130140000) rolled back for this test');
select is(array[private.study_guide('study_guide_lag_bua221', 'rollback')],
  array_fill('rolled-back'::text, array[1]), 'the LAG-BUA221 guide (20261130130300), on a course the owner content rule emptied, rolled back for this test');
-- The study guide replacements of 30 Nov 2026 (20261130100200-20261130100300: FIN101's 8-topic guide in place of its
-- 7-topic guide, and FIN-CM101's copy) are rolled back next, so the notes and the overview
-- they replaced stand as the bank revisions left them.
select is(array[private.study_guide('study_guide_fin_cm101_replacement', 'rollback'), private.study_guide('study_guide_fin101_replacement', 'rollback')],
  array_fill('rolled-back'::text, array[2]), 'the 2 study guide replacements of 30 Nov 2026 (20261130100200-20261130100300) rolled back for this test');
-- The bank revisions of 29 and 30 Nov and 1 Dec 2026 (20261129113100-20261201100900: the merged banks, the copies that
-- follow them, BUA305's, FIN101's topic names with FIN-CM101's, the final pack's wording with its copies' and her pack of
-- 1 Dec's wording) are rolled back next, so
-- every bank, copy and study guide note
-- they moved stands as the earlier layers left it.
select is(array[private.official_bank_tax_cm213_wording_revision('rollback'), private.official_bank_tax_cm212_wording_revision('rollback'), private.official_bank_tax_cm211_wording_revision('rollback'),
    private.official_bank_pul_cm201_wording_revision('rollback'), private.official_bank_ins_cm205_wording_revision('rollback'), private.official_bank_ehr207_wording_revision('rollback'),
    private.official_bank_ehr201_wording_revision('rollback'), private.official_bank_eco205_wording_revision('rollback'), private.official_bank_acs_cm205_wording_revision('rollback'),
    private.official_bank_acs_cm203_wording_revision('rollback'), private.official_bank_acs317_wording_revision('rollback'), private.official_bank_fin313_wording_revision('rollback'),
    private.official_bank_fin_cm101_wording_revision('rollback'), private.official_bank_fin101_wording_revision('rollback'), private.official_bank_tax_cm313_wording_revision('rollback'),
    private.official_bank_lag_fin203_wording_revision('rollback'), private.official_bank_lag_bua221_wording_revision('rollback'), private.official_bank_ins_cm203_wording_revision('rollback'),
    private.official_bank_ins_cm201_wording_revision('rollback'), private.official_bank_fin_cm217_wording_revision('rollback'), private.official_bank_fin_cm215_wording_revision('rollback'),
    private.official_bank_eco203_wording_revision('rollback'), private.official_bank_eco201_wording_revision('rollback'), private.official_bank_acs207_wording_revision('rollback'),
    private.official_bank_lag_fin343_wording_revision('rollback'), private.official_bank_lag_fin341_wording_revision('rollback'), private.official_bank_lag_fin321_wording_revision('rollback'),
    private.official_bank_lag_acs317_wording_revision('rollback'), private.official_bank_ins307_wording_revision('rollback'), private.official_bank_ins305_wording_revision('rollback'),
    private.official_bank_ins303_wording_revision('rollback'), private.official_bank_fin_cm317_wording_revision('rollback'), private.official_bank_fin_cm313_wording_revision('rollback'),
    private.official_bank_fin_cm305_wording_revision('rollback'), private.official_bank_fin_cm303_wording_revision('rollback'), private.official_bank_bua321_wording_revision('rollback'),
    private.official_bank_bua305_wording_revision('rollback'), private.official_bank_fin_cm101_topic_names_revision('rollback'), private.official_bank_fin101_topic_names_revision('rollback'),
    private.official_bank_bua305_revision('rollback'), private.official_bank_fin_cm101_revision('rollback'), private.official_bank_acs213_revision('rollback'),
    private.official_bank_lag_bua210_revision('rollback'), private.official_bank_bua203_revision('rollback'), private.official_bank_pul101_revision('rollback'),
    private.official_bank_lag_acs213_revision('rollback'), private.official_bank_ins101_revision('rollback'), private.official_bank_lag_acs209_revision('rollback'),
    private.official_bank_fin101_revision('rollback'), private.official_bank_fin_cm209_revision('rollback'), private.official_bank_eco201_revision('rollback'),
    private.official_bank_eco101_revision('rollback'), private.official_bank_ams103_revision('rollback'), private.official_bank_acs101_revision('rollback'),
    private.official_bank_acc101_revision('rollback'), private.official_bank_acc_cm201_revision('rollback'), private.official_bank_soc101_revision('rollback')],
  array_fill('rolled-back'::text, array[57]), 'the 57 bank revisions of 29 and 30 Nov and 1 Dec 2026 (20261129113100-20261201100900) rolled back for this test');
-- The imports after the copies that this test's earlier layers trip on are rolled back first, latest first: LAG-BUA221's
-- bank (20261129104500), on a course the owner content rule emptied, and ENT211's bank revision (20261129102300) and
-- replacement (20261129100900), so ENT211's earlier bank and its study guide notes stand as they were.
select is(array[private.official_bank_lag_bua221('rollback'), private.official_bank_ent211_revision('rollback'), private.official_bank_ent211_replacement('rollback')],
  array_fill('rolled-back'::text, array[3]), 'the LAG-BUA221 bank (20261129104500), ENT211 bank revision (20261129102300) and ENT211 bank replacement (20261129100900) rolled back for this test');
select is(array[private.study_guide('study_guide_bua203', 'rollback'), private.study_guide('study_guide_lag_bua210', 'rollback'),
    private.official_bank_bua203('rollback'), private.official_bank_lag_bua210('rollback')],
  array_fill('rolled-back'::text, array[4]), 'the BUA203 and LAG-BUA210 copies (20261125100000) rolled back for this test');
select is(private.owner_content_rule('rollback'), 'rolled-back', 'the owner content rule (20261122120000) rolled back for this test');

select ok((select relrowsecurity from pg_class where oid = 'public.question_reports'::regclass),
  'reports have RLS enabled');
select ok(not has_table_privilege('authenticated', 'public.question_reports', 'SELECT')
  and not has_table_privilege('authenticated', 'public.question_reports', 'INSERT')
  and not has_table_privilege('authenticated', 'public.question_reports', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.question_reports', 'DELETE')
  and not has_table_privilege('anon', 'public.question_reports', 'SELECT')
  and not has_table_privilege('service_role', 'public.question_reports', 'INSERT'),
  'API roles cannot directly read or mutate reports');
select ok(bool_and(prosecdef and proconfig @> array['search_path=""']),
  'report RPCs use definer privileges with an empty search path')
from pg_proc where oid in (
  'public.submit_question_report(uuid,uuid,integer,uuid,uuid,text)'::regprocedure,
  'public.list_question_reports(text,uuid,integer,integer)'::regprocedure,
  'public.disposition_question_report(uuid,text)'::regprocedure,
  'public.question_report_metrics(uuid)'::regprocedure);

insert into auth.users(instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated',
  'reports-' || id::text || '@example.test', 'x', now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now()
from unnest(array['b1000000-0000-4000-8000-000000000001'::uuid,
  'b1000000-0000-4000-8000-000000000002', 'b1000000-0000-4000-8000-000000000003']) id;
insert into auth.sessions(id, user_id, created_at, updated_at, not_after) values
  ('b2000000-0000-4000-8000-000000000001', 'b1000000-0000-4000-8000-000000000001', now(), now(), null),
  ('b2000000-0000-4000-8000-000000000002', 'b1000000-0000-4000-8000-000000000002', now(), now(), null),
  ('b2000000-0000-4000-8000-000000000003', 'b1000000-0000-4000-8000-000000000003', now(), now(), null),
  ('b2000000-0000-4000-8000-000000000004', 'b1000000-0000-4000-8000-000000000001', now(), now(), now() - interval '1 second');
update public.profiles set role = 'operator' where id = 'b1000000-0000-4000-8000-000000000003';

create temporary table report_fixture as
select i.id item_id, i.course_id, i.question_id, i.published_revision revision,
  (select id from public.managed_content_items where kind = 'theory_question'
    and course_id = i.course_id and published_revision = 1 order by id limit 1) theory_id,
  (select id from public.managed_content_items where kind = 'note'
    and course_id = i.course_id order by id limit 1) note_id,
  (select id from public.managed_content_items where kind = 'cbt_question'
    and course_id = i.course_id and id <> i.id and published_revision = 1 order by id limit 1) other_item,
  (select id from public.courses where id <> i.course_id order by id limit 1) other_course
from public.managed_content_items i join public.courses c on c.id = i.course_id
where c.content_key = 'financial-accounting-1' and i.kind = 'cbt_question'
  -- A question with no later revision in its history: the merged bank's revision two of a question it rewrites stays there
  -- after this test rolls it back (20261129113200), and this test writes a revision two of its own.
  and i.published_revision = 1 and i.current_revision = 1 order by i.id limit 1;
grant select on report_fixture to authenticated, anon;
select ok((select item_id is not null and theory_id is not null and note_id is not null
  and other_item is not null and other_course is not null from report_fixture), 'seed fixtures exist');

-- Invoker-only shorthand; all associations are still validated by the real RPC.
create function pg_temp.report(p_override jsonb default '{}') returns jsonb
language sql as $$
  select public.submit_question_report((j->>'courseId')::uuid, (j->>'itemId')::uuid,
    (j->>'revision')::integer, (j->>'questionId')::uuid, (j->>'attemptId')::uuid, j->>'note')
  from (select jsonb_build_object('courseId', course_id, 'itemId', item_id,
    'revision', revision, 'questionId', question_id) || p_override j from report_fixture) context;
$$;

-- Non-free published content needs an active plan since 20261017100000_trial_entitlements.sql; these fixtures
-- exercise content and attempt rules, so every student holds one. The gate itself is tested in trial_entitlements.
insert into public.entitlement_grants (user_id, source, starts_at, ends_at, ai_terms, created_by)
  select id, 'manual', now() - interval '1 day', now() + interval '1 day', 'none', 'test' from auth.users
  where email like '%@example.test' and id not in (select user_id from public.entitlement_grants);
set local role anon;
select throws_ok($$select pg_temp.report()$$, '42501', null, 'signed-out caller cannot report');
select throws_ok($$select public.list_question_reports()$$, '42501', null, 'signed-out caller cannot list');
select throws_ok($$select public.question_report_metrics()$$, '42501', null, 'signed-out caller cannot query metrics');
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"b1000000-0000-4000-8000-000000000001","session_id":"b2000000-0000-4000-8000-000000000004"}';
select throws_ok($$select pg_temp.report()$$, '42501', null, 'expired live session cannot report');
set local request.jwt.claims = '{"sub":"b1000000-0000-4000-8000-000000000002","session_id":"b2000000-0000-4000-8000-000000000001"}';
select throws_ok($$select pg_temp.report()$$, '42501', null, 'session cannot assert another reporter');
set local request.jwt.claims = '{"sub":"b1000000-0000-4000-8000-000000000001","session_id":"b2000000-0000-4000-8000-000000000001"}';
select throws_ok($$select pg_temp.report('{"courseId":"ffffffff-ffff-4fff-8fff-ffffffffffff"}')$$,
  '22023', null, 'invalid course rejected');
select throws_ok($$select pg_temp.report('{"itemId":"ffffffff-ffff-4fff-8fff-ffffffffffff"}')$$,
  '22023', null, 'invalid item rejected');
select throws_ok($$select pg_temp.report(jsonb_build_object('courseId', other_course)) from report_fixture$$,
  '22023', null, 'item from another course rejected');
select throws_ok($$select pg_temp.report(jsonb_build_object('itemId', note_id, 'questionId', null)) from report_fixture$$,
  '22023', null, 'unsupported note kind rejected');
select throws_ok($$select pg_temp.report('{"revision":999999}')$$, '22023', null, 'nonexistent revision rejected');
select throws_ok($$select pg_temp.report('{"questionId":"ffffffff-ffff-4fff-8fff-ffffffffffff"}')$$,
  '22023', null, 'CBT UUID mismatch rejected');
select throws_ok($$select pg_temp.report('{"questionId":null}')$$, '22023', null, 'CBT requires question UUID');
select throws_ok($$select pg_temp.report(jsonb_build_object('itemId', theory_id)) from report_fixture$$,
  '22023', null, 'theory cannot fabricate CBT UUID');
select throws_ok($$select pg_temp.report(jsonb_build_object('note', repeat('x', 1001)))$$,
  '22023', null, 'oversize note rejected');
select throws_ok($$select pg_temp.report('{"attemptId":"ffffffff-ffff-4fff-8fff-ffffffffffff"}')$$,
  '22023', null, 'supplied nonexistent attempt rejected');
select throws_ok($$select * from public.question_reports$$, '42501', null, 'student cannot list report table');
select throws_ok($$select public.list_question_reports()$$, '42501', null, 'non-operator cannot use report queue');
select throws_ok($$select public.disposition_question_report(gen_random_uuid(), 'resolved')$$,
  '42501', null, 'student cannot resolve');
select throws_ok($$select public.disposition_question_report(gen_random_uuid(), 'dismissed')$$,
  '42501', null, 'student cannot dismiss');
select throws_ok($$select public.question_report_metrics()$$, '42501', null, 'student cannot read metrics');
reset role;

-- A real revision without publication evidence must remain ineligible.
insert into public.managed_content_revisions(item_id, revision, payload, authored_by)
select r.item_id, 2, r.payload, r.authored_by from public.managed_content_revisions r
join report_fixture f on f.item_id = r.item_id and r.revision = 1;
update public.managed_content_items set current_revision = 2 where id = (select item_id from report_fixture);
set local role authenticated;
select throws_ok($$select pg_temp.report('{"revision":2}')$$, '22023', null, 'never-published revision rejected');
reset role;

-- Immutable snapshots as legacy attempts an old tab opened before 20261025100000_server_run_practice.sql refused
-- old-style starts; the established write boundary still records answers against them.
insert into public.quiz_attempts (id, user_id, course_id, question_count)
select a.id, a.user_id, a.course_id, 1 from report_fixture f, lateral (values
  ('b3000000-0000-4000-8000-000000000001'::uuid, 'b1000000-0000-4000-8000-000000000001'::uuid, f.course_id),
  ('b3000000-0000-4000-8000-000000000002', 'b1000000-0000-4000-8000-000000000002', f.course_id),
  ('b3000000-0000-4000-8000-000000000003', 'b1000000-0000-4000-8000-000000000001', f.course_id),
  ('b3000000-0000-4000-8000-000000000004', 'b1000000-0000-4000-8000-000000000001', f.other_course)) a(id, user_id, course_id);
insert into public.quiz_attempt_questions (attempt_id, question_id, ordinal, item_id, content_revision)
select a.id, i.question_id, 0, i.id, 1 from report_fixture f, lateral (values
  ('b3000000-0000-4000-8000-000000000001'::uuid, f.item_id), ('b3000000-0000-4000-8000-000000000002', f.item_id),
  ('b3000000-0000-4000-8000-000000000003', f.other_item),
  ('b3000000-0000-4000-8000-000000000004', (select o.id from public.managed_content_items o
    where o.course_id = f.other_course and o.kind = 'cbt_question' and o.published_revision = 1 order by o.id limit 1))
  ) a(id, item_id)
join public.managed_content_items i on i.id = a.item_id;
select public.write_quiz_attempt('b2000000-0000-4000-8000-000000000001',
  'b3000000-0000-4000-8000-000000000001', course_id, 0, 'record', 0, 'in_progress',
  jsonb_build_array(jsonb_build_object('question_id', question_id, 'ordinal', 0, 'option_index', 0)))
from report_fixture;
create temporary table report_attempts_before as select to_jsonb(a) evidence from public.quiz_attempts a;
create temporary table report_snapshots_before as select to_jsonb(q) evidence from public.quiz_attempt_questions q;
create temporary table report_answers_before as select to_jsonb(a) evidence from public.quiz_attempt_answers a;

set local role authenticated;
select throws_ok($$select pg_temp.report('{"attemptId":"b3000000-0000-4000-8000-000000000002"}')$$,
  '22023', null, 'another student attempt rejected');
select throws_ok($$select pg_temp.report('{"attemptId":"b3000000-0000-4000-8000-000000000003"}')$$,
  '22023', null, 'attempt question mismatch rejected');
select throws_ok($$select pg_temp.report('{"attemptId":"b3000000-0000-4000-8000-000000000004"}')$$,
  '22023', null, 'attempt course mismatch rejected');
select is(pg_temp.report('{"attemptId":"b3000000-0000-4000-8000-000000000001","note":"Original evidence"}')->>'status',
  'reported', 'valid owned attempt creates first report');
select is(pg_temp.report('{"note":"Replacement note"}')->>'status', 'already-reported', 'duplicate returns predictable result');
select throws_ok($$select pg_temp.report('{"attemptId":"b3000000-0000-4000-8000-000000000002"}')$$,
  '22023', null, 'duplicate does not silently discard inconsistent supplied attempt');
select throws_ok($$select pg_temp.report(jsonb_build_object('itemId', theory_id, 'questionId', null,
  'attemptId', 'b3000000-0000-4000-8000-000000000001')) from report_fixture$$,
  '22023', null, 'theory cannot claim CBT attempt context');
reset role;
select is((select count(*)::int from public.question_reports), 1, 'duplicate creates no second row');
select is((select note from public.question_reports), 'Original evidence', 'duplicate does not overwrite note');
select is((select reporter_id from public.question_reports), 'b1000000-0000-4000-8000-000000000001'::uuid,
  'reporter identity is derived from session');
select is((select attempt_id from public.question_reports), 'b3000000-0000-4000-8000-000000000001'::uuid,
  'valid attempt reference retained');
create temporary table report_original as select * from public.question_reports;
grant select on report_original to authenticated;
set local role authenticated;
select is((pg_temp.report()->>'reportId')::uuid, (select id from report_original), 'duplicate returns existing report identity');
set local request.jwt.claims = '{"sub":"b1000000-0000-4000-8000-000000000002","session_id":"b2000000-0000-4000-8000-000000000002"}';
select is(pg_temp.report('{"note":" v "}')->>'status', 'reported', 'different student can report same item/revision without attempt');
select is(pg_temp.report(jsonb_build_object('itemId', theory_id, 'questionId', null,
  'note', E' \t\n' || U&'\000B\00A0\FEFF'))->>'status', 'reported', 'theory report accepted without attempt') from report_fixture;
reset role;
select is((select note from public.question_reports where kind = 'cbt_question'
  and reporter_id = 'b1000000-0000-4000-8000-000000000002'), 'v',
  'trim preserves ordinary v characters while removing whitespace');
select ok((select note is null and question_id is null and attempt_id is null
  from public.question_reports where kind = 'theory_question'), 'Unicode whitespace note normalizes to null');

-- Replacement/withdrawal does not erase historical eligibility.
insert into public.managed_content_publications(item_id, lock_version, action, revision, acted_by)
select item_id, 100, 'publish', 2, 'b1000000-0000-4000-8000-000000000003' from report_fixture;
update public.managed_content_items set approved_revision = 2, published_revision = null
where id = (select item_id from report_fixture);
set local role authenticated;
set local request.jwt.claims = '{"sub":"b1000000-0000-4000-8000-000000000001","session_id":"b2000000-0000-4000-8000-000000000001"}';
select throws_ok($$select pg_temp.report('{"revision":2,"attemptId":"b3000000-0000-4000-8000-000000000001"}')$$,
  '22023', null, 'attempt revision mismatch rejected even for formerly published revision');
select is(pg_temp.report('{"revision":2}')->>'status', 'reported', 'same student can report newer historical published revision');
select is(pg_temp.report()->>'status', 'already-reported', 'old historical publication still valid after withdrawal');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"b1000000-0000-4000-8000-000000000003","session_id":"b2000000-0000-4000-8000-000000000003"}';
select is((select count(*)::int from public.list_question_reports()), 4, 'operator can list reports');
select ok((select bool_and(not (to_jsonb(r) ?| array['reporter_id','email','phone','profile','payload','reviewed_by']))
  from public.list_question_reports() r), 'operator queue omits reporter PII and answer payloads');
select throws_ok($$select public.list_question_reports('arbitrary')$$, '22023', null, 'invalid queue filter rejected');
select is(public.disposition_question_report((select id from report_original), 'resolved')->>'status',
  'updated', 'operator resolves open report');
select is(public.disposition_question_report((select id from report_original), 'resolved')->>'status',
  'unchanged', 'same terminal disposition is idempotent');
select is(public.disposition_question_report((select id from report_original), 'dismissed')->>'status',
  'conflict', 'terminal report cannot change terminal status');
select throws_ok($$select public.disposition_question_report((select id from report_original), 'open')$$,
  '22023', null, 'reopening is rejected');
select throws_ok($$select public.disposition_question_report((select id from report_original), 'arbitrary')$$,
  '22023', null, 'arbitrary terminal status rejected');
select is(public.disposition_question_report(gen_random_uuid(), 'dismissed')->>'status',
  'not-found', 'unknown report fails safely');
reset role;
create temporary table report_theory as select id from public.question_reports where kind = 'theory_question';
grant select on report_theory to authenticated;
set local role authenticated;
select is(public.disposition_question_report((select id from report_theory), 'dismissed')->>'status',
  'updated', 'operator dismisses open theory report');
select is(public.question_report_metrics()->>'cbtReportCount', '3', 'metric counts deduplicated CBT reports including resolved');
select is(public.question_report_metrics()->>'theoryReportCount', '1', 'metric counts theory separately including dismissed');
select is(public.question_report_metrics()->>'attemptCount', '4', 'denominator uses all durable starts including unfinished');
select is((public.question_report_metrics()->>'cbtReportsPer1000Attempts')::numeric, 750::numeric, 'per-1000 metric correct');
select is(public.question_report_metrics((select course_id from report_fixture))->>'attemptCount', '3',
  'course-scoped denominator includes only that course');
select ok(public.question_report_metrics('ffffffff-ffff-4fff-8fff-ffffffffffff')->'cbtReportsPer1000Attempts' = 'null'::jsonb,
  'zero denominator returns null rather than zero');
reset role;
select ok((select r.reviewed_by = 'b1000000-0000-4000-8000-000000000003'::uuid
  and r.reviewed_at >= r.created_at and r.status = 'resolved'
  and (to_jsonb(r) - array['status','reviewed_by','reviewed_at']) =
    (to_jsonb(o) - array['status','reviewed_by','reviewed_at'])
  from public.question_reports r join report_original o on r.id = o.id), 'terminal report preserves all original evidence and records operator/time');
select ok((select reviewed_by is not null and reviewed_at is not null and status = 'dismissed'
  from public.question_reports where kind = 'theory_question'), 'dismissal records operator and terminal time');
select results_eq('select to_jsonb(a) from public.quiz_attempts a order by id',
  'select evidence from report_attempts_before order by evidence->>''id''', 'reporting leaves attempts untouched');
select results_eq('select to_jsonb(q) from public.quiz_attempt_questions q order by attempt_id, question_id',
  'select evidence from report_snapshots_before order by evidence->>''attempt_id'', evidence->>''question_id''',
  'reporting leaves immutable snapshots untouched');
select results_eq('select to_jsonb(a) from public.quiz_attempt_answers a',
  'select evidence from report_answers_before', 'reporting leaves scoring and answers untouched');

set local role authenticated;
set local request.jwt.claims = '{"sub":"b1000000-0000-4000-8000-000000000001","session_id":"b2000000-0000-4000-8000-000000000001"}';
select is(pg_temp.report()->>'status', 'already-reported', 'dedupe survives resolution');
set local request.jwt.claims = '{"sub":"b1000000-0000-4000-8000-000000000002","session_id":"b2000000-0000-4000-8000-000000000002"}';
select is(pg_temp.report(jsonb_build_object('itemId', theory_id, 'questionId', null))->>'status',
  'already-reported', 'dedupe survives dismissal') from report_fixture;
reset role;

-- Exercise the bounded rolling cap without adding or changing auth limiter tables.
insert into public.question_reports(reporter_id, course_id, item_id, content_revision, kind, question_id)
select 'b1000000-0000-4000-8000-000000000001', i.course_id, i.id, 1, i.kind, i.question_id
from public.managed_content_items i where i.kind = 'cbt_question' and i.published_revision = 1
  and i.id not in (select item_id from public.question_reports) order by i.id limit 18;
set local role authenticated;
set local request.jwt.claims = '{"sub":"b1000000-0000-4000-8000-000000000001","session_id":"b2000000-0000-4000-8000-000000000001"}';
select is(pg_temp.report(jsonb_build_object('itemId', theory_id, 'questionId', null))->>'status',
  'limited', 'rolling cap bounds new report submissions') from report_fixture;
select is(pg_temp.report()->>'status', 'already-reported', 'duplicates remain safe after rolling cap');
reset role;

update auth.sessions set not_after = clock_timestamp() - interval '1 second'
where id = 'b2000000-0000-4000-8000-000000000003';
set local role authenticated;
set local request.jwt.claims = '{"sub":"b1000000-0000-4000-8000-000000000003","session_id":"b2000000-0000-4000-8000-000000000003"}';
select throws_ok($$select public.list_question_reports()$$, '42501', null, 'expired operator cannot read reports');
select throws_ok($$select public.question_report_metrics()$$, '42501', null, 'expired operator cannot read metrics');
select throws_ok($$select public.disposition_question_report((select id from report_original), 'resolved')$$,
  '42501', null, 'expired operator cannot disposition reports');
reset role;

select * from finish();
rollback;
