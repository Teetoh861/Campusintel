-- supabase/tests/study_guide_gst111.test.sql — The GST 111 study guide import (20261112120000): 15 guide topics, 15
-- theory questions with their answers and the overview's two new lists, published through the managed-content history.
-- A rerun changes nothing; an edited note, overview or theory item is refused with nothing changed; rollback brings back
-- the course exactly as it was, and the guide applies again.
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
select is(private.new_courses_13dec_acc_cm307_theory('rollback'), 'rolled-back', 'ACC-CM307: 13 Dec theory rolled back for this test');
select is(private.new_courses_13dec_acc_cm301_theory('rollback'), 'rolled-back', 'ACC-CM301: 13 Dec theory rolled back for this test');
select is(private.new_courses_13dec_ehr303_theory('rollback'), 'rolled-back', 'EHR303: 13 Dec theory rolled back for this test');
select is(private.lag_fin343_10dec_theory('rollback'), 'rolled-back', 'the LAG-FIN343 theory update of 10 Dec 2026 (20261210210200) rolled back for this test');
select is(private.lag_fin343_10dec_guide('rollback'), 'rolled-back', 'the LAG-FIN343 guide update of 10 Dec 2026 (20261210210100) rolled back for this test');
select is(private.official_bank_lag_fin343_10dec_revision('rollback'), 'rolled-back', 'the LAG-FIN343 bank revision of 10 Dec 2026 (20261210210000) rolled back for this test');
select is(private.bua305_6dec_theory('rollback'), 'rolled-back', 'the BUA305 theory correction of 6 Dec 2026 (20261206110000) rolled back for this test');
select is(private.bua305_6dec_guide('rollback'), 'rolled-back', 'the BUA305 guide correction of 6 Dec 2026 (20261206100000) rolled back for this test');
select is(private.ins_cm201_2dec_theory('rollback'), 'rolled-back', 'the theory practice of 2 Dec 2026 (20261202140000) rolled back for this test');
select is(private.ins_cm201_2dec_guide('rollback'), 'rolled-back', 'the guide updates of 2 Dec 2026 (20261202130000) rolled back for this test');

-- The owner content rule (20261122120000) withdraws the guide's theory questions and publishes the overview's revision
-- four. It is rolled back here, inside this test's transaction, so the course stands as the guide left it. Its revision
-- four stays the overview's current revision, as the history keeps it.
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
-- This test rolls back every study guide, and the study guide updates (20261129112500) revised nine of their overviews and
-- 25 of their notes: those are rolled back first, as the latest layer, so each guide stands as it published.
select is(private.study_guide_updates('rollback'), 'rolled-back', 'the study guide updates (20261129112500) rolled back for this test');
-- The imports after the copies that this test's earlier layers trip on are rolled back first, latest first: LAG-BUA221's
-- bank (20261129104500), on a course the owner content rule emptied, and ENT211's bank revision (20261129102300) and
-- replacement (20261129100900), so ENT211's earlier bank and its study guide notes stand as they were.
select is(array[private.official_bank_lag_bua221('rollback'), private.official_bank_ent211_revision('rollback'), private.official_bank_ent211_replacement('rollback')],
  array_fill('rolled-back'::text, array[3]), 'the LAG-BUA221 bank (20261129104500), ENT211 bank revision (20261129102300) and ENT211 bank replacement (20261129100900) rolled back for this test');
select is(array[private.study_guide('study_guide_bua203', 'rollback'), private.study_guide('study_guide_lag_bua210', 'rollback'),
    private.official_bank_bua203('rollback'), private.official_bank_lag_bua210('rollback')],
  array_fill('rolled-back'::text, array[4]), 'the BUA203 and LAG-BUA210 copies (20261125100000) rolled back for this test');
select is(private.owner_content_rule('rollback'), 'rolled-back', 'the owner content rule (20261122120000) rolled back for this test');

create function pg_temp.course() returns uuid language sql stable as $$ select id from public.courses where content_key = 'use-of-english' $$;
create function pg_temp.item(p_key text) returns uuid language sql stable as $$
  select id from public.managed_content_items where course_id = pg_temp.course() and source_key = p_key $$;
-- Everything the import could touch on this course: each study item's pointers, lock and position, and the history.
create function pg_temp.state() returns jsonb language sql as $$
  select jsonb_build_object(
    'items', (select jsonb_agg(jsonb_build_array(id, kind, current_revision, approved_revision, published_revision,
      published_parent_revision, lock_version, position) order by id) from public.managed_content_items
      where course_id = pg_temp.course() and kind in ('course_overview', 'note', 'theory_question', 'model_answer', 'rubric')),
    'revisions', (select count(*) from public.managed_content_revisions),
    'reviews', (select count(*) from public.managed_content_reviews),
    'publications', (select count(*) from public.managed_content_publications)) $$;
create function pg_temp.published(p_kind text) returns integer language sql stable as $$
  select count(*)::integer from public.managed_content_items
  where course_id = pg_temp.course() and kind = p_kind and published_revision is not null $$;

-- ---------------------------------------------------------------------------------------------------------------
-- After the migration.
-- ---------------------------------------------------------------------------------------------------------------
select is(pg_temp.published('note'), 15, '15 guide topics are published');
select is(pg_temp.published('theory_question'), 15, 'with 15 theory questions');
select is(pg_temp.published('model_answer'), 15, 'and their 15 answers');
select is((select array_agg(position order by position) from public.managed_content_items
    where course_id = pg_temp.course() and kind = 'note'), array[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15], 'topics in order');
select is((select array_agg(substring(source_key from 'guide-theory:(\d+)')::integer order by position)
    from public.managed_content_items where course_id = pg_temp.course() and kind = 'theory_question'),
  array[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15], 'theory questions in topic order');
select is((select count(*)::integer from public.managed_content_items where course_id = pg_temp.course()
    and kind = 'theory_question' and position = substring(source_key from 'guide-theory:(\d+)')::integer), 15,
  'each question at its topic''s position');
select is((select r.payload->>'title' from public.managed_content_items i join public.managed_content_revisions r
    on r.item_id = i.id and r.revision = i.published_revision where i.id = pg_temp.item('guide-topic:1')), 'Listening Skills', 'topic 1');
select is((select count(*)::integer from public.managed_content_items i join public.managed_content_revisions r
    on r.item_id = i.id and r.revision = i.published_revision
    where i.course_id = pg_temp.course() and i.kind = 'note' and r.payload->>'noteType' = 'guide_topic'
      and r.payload->'theory'->>'itemId' = (select id::text from public.managed_content_items q
        where q.id = pg_temp.item('guide-theory:' || (r.payload->>'number'))) and r.payload->'practice'->0->>'named' = 'false'),
  15, 'each topic links its own theory question and one practice topic');
select is((select count(*)::integer from public.managed_content_items a join public.managed_content_items q on q.id = a.parent_item_id
    where a.course_id = pg_temp.course() and a.kind = 'model_answer' and a.published_parent_revision = q.published_revision
      and a.source_key = replace(q.source_key, 'guide-theory', 'guide-answer')), 15, 'each answer is bound to its question');
select is((select array_agg(distinct created_by) from public.managed_content_items
    where course_id = pg_temp.course() and kind in ('note', 'theory_question', 'model_answer')),
  array['00000000-0000-4000-8000-000000000045'::uuid], 'every guide item carries the guide import provenance');
select is((select jsonb_build_array(published_revision, current_revision, approved_revision) from public.managed_content_items
    where id = pg_temp.item('course-overview')), '[3,5,3]'::jsonb, 'the overview publishes revision three');
select is((select r.payload->'assessment' from public.managed_content_items i join public.managed_content_revisions r
    on r.item_id = i.id and r.revision = i.published_revision where i.id = pg_temp.item('course-overview')),
  '["The exam is objective (CBT). Questions test definitions, lists and counts, examples, symbols and the exact wording used in this course.", "Every topic is examinable."]'::jsonb,
  'how you are assessed, with the guide no longer mentioned');
select is((select jsonb_array_length(r.payload->'outcomes') from public.managed_content_items i join public.managed_content_revisions r
    on r.item_id = i.id and r.revision = i.published_revision where i.id = pg_temp.item('course-overview')), 12, 'twelve outcomes');
select is((select (r3.payload - 'outcomes' - 'assessment') = r2.payload from public.managed_content_revisions r3
    join public.managed_content_revisions r2 on r2.item_id = r3.item_id and r2.revision = 2
    where r3.item_id = pg_temp.item('course-overview') and r3.revision = 3), true, 'the rest of the overview is unchanged');
select is((select count(*)::integer from public.managed_content_publications p join public.managed_content_items i on i.id = p.item_id
    where i.course_id = pg_temp.course() and p.acted_by = '00000000-0000-4000-8000-000000000045' and p.action = 'publish'), 46,
  'every publication is in the history: 45 items and the overview');

-- ---------------------------------------------------------------------------------------------------------------
-- A rerun changes nothing; edits after the import are refused by rollback.
-- ---------------------------------------------------------------------------------------------------------------
create temporary table applied on commit drop as select pg_temp.state() state;
select is(private.study_guide('study_guide_gst111', 'apply'), 'unchanged', 'a rerun is unchanged');
select is(pg_temp.state(), (select state from applied), 'and changes nothing');

savepoint edited_note;
insert into public.managed_content_revisions (item_id, revision, payload, authored_by)
  select id, current_revision + 1, '{"title":"Operator draft","body":"Draft"}'::jsonb, '11111111-1111-4111-8111-111111111111'
  from public.managed_content_items where id = pg_temp.item('guide-topic:3');
update public.managed_content_items set current_revision = current_revision + 1, lock_version = lock_version + 1 where id = pg_temp.item('guide-topic:3');
create temporary table edited_note on commit drop as select pg_temp.state() state;
select throws_ok($$select private.study_guide('study_guide_gst111', 'rollback')$$, 'P0001',
  'Study guide GST111: the published notes, theory or overview are not the ones this import published', 'an edited note is refused');
select is(pg_temp.state(), (select state from edited_note), 'and nothing changed');
rollback to savepoint edited_note;

savepoint edited_theory;
insert into public.managed_content_revisions (item_id, revision, payload, authored_by)
  values (pg_temp.item('guide-theory:7'), 2, '{"prompt":"An operator question"}', '11111111-1111-4111-8111-111111111111');
update public.managed_content_items set current_revision = 2, approved_revision = 2, published_revision = 2,
  lock_version = lock_version + 3 where id = pg_temp.item('guide-theory:7');
create temporary table edited_theory on commit drop as select pg_temp.state() state;
select throws_ok($$select private.study_guide('study_guide_gst111', 'apply')$$, 'P0001',
  'Study guide GST111: the published notes, theory or overview are not the ones this import replaces',
  'an edited theory question is refused by a rerun');
select is(pg_temp.state(), (select state from edited_theory), 'and nothing changed');
rollback to savepoint edited_theory;

-- ---------------------------------------------------------------------------------------------------------------
-- Rollback brings back the course as it was before the import.
-- ---------------------------------------------------------------------------------------------------------------
select is(private.study_guide('study_guide_gst111', 'rollback'), 'rolled-back', 'rollback runs');
select is(pg_temp.published('note') + pg_temp.published('theory_question') + pg_temp.published('model_answer'), 0,
  'no note, theory question or answer is published, as before the import');
select is((select count(*)::integer from public.managed_content_items where course_id = pg_temp.course()
    and kind in ('note', 'theory_question', 'model_answer')), 45, 'nothing was deleted');
select is((select jsonb_build_array(i.published_revision, r.authored_by) from public.managed_content_items i
    join public.managed_content_revisions r on r.item_id = i.id and r.revision = i.published_revision
    where i.id = pg_temp.item('course-overview')), '[2, "00000000-0000-4000-8000-000000000044"]'::jsonb,
  'the overview publishes its revision two again');
select is(private.study_guide('study_guide_gst111', 'rollback'), 'unchanged', 'a second rollback is unchanged');

-- From here, an edited overview or a note added by an operator is refused by apply, with nothing changed.
create temporary table rolled_back on commit drop as select pg_temp.state() state;
savepoint edited_overview;
insert into public.managed_content_revisions (item_id, revision, payload, authored_by)
  select pg_temp.item('course-overview'), 6, '{"title":"Communication in English","body":"Edited"}'::jsonb,
    '11111111-1111-4111-8111-111111111111';
update public.managed_content_items set current_revision = 6, approved_revision = 6, published_revision = 6,
  lock_version = lock_version + 3 where id = pg_temp.item('course-overview');
create temporary table edited_overview on commit drop as select pg_temp.state() state;
select throws_ok($$select private.study_guide('study_guide_gst111', 'apply')$$, 'P0001',
  'Study guide GST111: the published notes, theory or overview are not the ones this import replaces', 'an edited overview is refused');
select is(pg_temp.state(), (select state from edited_overview), 'and nothing changed');
rollback to savepoint edited_overview;

savepoint added_note;
insert into public.managed_content_items (id, course_id, kind, source_key, current_revision, approved_revision,
    published_revision, lock_version, created_by)
  values ('90000000-0000-4000-8000-000000000045', pg_temp.course(), 'note', 'operator-note', 1, 1, 1, 3,
    '11111111-1111-4111-8111-111111111111');
insert into public.managed_content_revisions (item_id, revision, payload, authored_by)
  values ('90000000-0000-4000-8000-000000000045', 1, '{"title":"Operator","body":"Note"}', '11111111-1111-4111-8111-111111111111');
select throws_ok($$select private.study_guide('study_guide_gst111', 'apply')$$, 'P0001',
  'Study guide GST111: the published notes, theory or overview are not the ones this import replaces',
  'a note published by someone else is refused');
rollback to savepoint added_note;
select is(pg_temp.state(), (select state from rolled_back), 'back to the rolled-back state');

-- ---------------------------------------------------------------------------------------------------------------
-- The guide applies again, reusing what it wrote.
-- ---------------------------------------------------------------------------------------------------------------
select is(private.study_guide('study_guide_gst111', 'apply'), 'applied', 'apply after rollback');
select is(pg_temp.published('note') + pg_temp.published('theory_question') + pg_temp.published('model_answer'), 45, 'all published');
select is((select published_revision from public.managed_content_items where id = pg_temp.item('course-overview')), 3,
  'the overview publishes revision three again');
-- Counted on this course: the other guides' revisions carry the same import as their author.
select is((select count(*)::integer from public.managed_content_revisions r join public.managed_content_items i on i.id = r.item_id
    where i.course_id = pg_temp.course() and r.authored_by = '00000000-0000-4000-8000-000000000045'),
  46, 'no revision was written twice');

-- ---------------------------------------------------------------------------------------------------------------
-- With the overview correction (20261110090000): both roll back in reverse order and apply again. The correction
-- covers other courses' overviews too, so every guide imported since rolls back before it as well.
-- ---------------------------------------------------------------------------------------------------------------
select is(private.study_guide('study_guide_gst111', 'rollback'), 'rolled-back', 'the guide rolls back first');
-- The copies and the two guide replacements of 30 Nov 2026 were rolled back at the start.
select is(private.study_guide(guide, 'rollback'), 'rolled-back', format('and so does %s', guide))
  from private.study_guides where guide <> 'study_guide_gst111' and guide not in ('study_guide_bua203', 'study_guide_lag_bua221', 'study_guide_lag_bua210',
    'study_guide_fin101_replacement', 'study_guide_fin_cm101_replacement', 'study_guide_gst112', 'study_guide_gst212') order by guide;
select is(private.course_overview_revisions('rollback'), 'rolled-back', 'then the overview correction');
select is((select jsonb_build_array(i.published_revision, r.authored_by) from public.managed_content_items i
    join public.managed_content_revisions r on r.item_id = i.id and r.revision = i.published_revision
    where i.id = pg_temp.item('course-overview')), '[1, "00000000-0000-4000-8000-000000000042"]'::jsonb,
  'the overview publishes its seeded revision one');
select is(private.course_overview_revisions('apply'), 'applied', 'the correction applies again');
select is(private.study_guide('study_guide_gst111', 'apply'), 'applied', 'and then the guide');
select is((select jsonb_build_array(published_revision, current_revision, approved_revision) from public.managed_content_items
    where id = pg_temp.item('course-overview')), '[3,5,3]'::jsonb, 'the overview publishes revision three again');
select is((select count(*)::integer from public.managed_content_revisions where item_id = pg_temp.item('course-overview')), 5,
  'with no revision written twice');

select ok(not has_function_privilege(r, 'private.study_guide(text, text)', 'execute'), format('%s cannot run the import', r))
  from unnest(array['anon', 'authenticated', 'service_role']) r;

select * from finish();
rollback;
