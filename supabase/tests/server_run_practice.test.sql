-- supabase/tests/server_run_practice.test.sql — Server-run CBT practice (20261025100000_server_run_practice.sql): the
-- database draws each attempt, withholds the bank and its key, holds the deadline, keeps the sheet saved in time and
-- grades it once; students reach practice only through the application server (service role); legacy browser-run
-- attempts never block, resume or outlive their 24-hour window.
-- Time is simulated by moving attempt timestamps: now() is fixed for the whole transaction, but the practice functions
-- decide on clock_timestamp(), so a deadline that must have passed is set from clock_timestamp().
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
-- ENT211 is free for every student since the owner's final pack (20261130110000); these cases use it as a course a
-- plan or pass unlocks, so its free flag is rolled back first.
select is(private.ent211_free('rollback'), 'rolled-back', 'ENT211''s free flag (20261130110000) rolled back for this test');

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

-- These cases were written for the repository seed: course 01 (ENT211) with 50 questions, course 07 (ACC-CM201)
-- with 150 and course 08 (GST111) with 100. Their official bank imports are rolled back inside this transaction, which republishes exactly those.
select is(private.official_bank_ent211('rollback'), 'rolled-back', 'course 01 runs on its 50 seeded questions');
select is(private.official_bank_acc_cm201('rollback'), 'rolled-back', 'course 07 runs on its 150 seeded questions');
select is(private.official_bank_gst111('rollback'), 'rolled-back', 'course 08 runs on its 100 seeded questions');

-- Helpers ------------------------------------------------------------------------------------------------------------
create function pg_temp.u(n integer) returns uuid language sql immutable
  as $$ select ('d1000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.s(n integer) returns uuid language sql immutable
  as $$ select ('d2000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.a(n integer) returns uuid language sql immutable
  as $$ select ('d3000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.t(n integer) returns uuid language sql immutable
  as $$ select ('d4000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.c(n text) returns uuid language sql immutable
  as $$ select ('40000000-0000-4000-8000-0000000000' || n)::uuid $$;
create function pg_temp.near(p_a timestamptz, p_b timestamptz) returns boolean language sql immutable
  as $$ select abs(extract(epoch from p_a - p_b)) < 5 $$;
-- Practice calls as the application server makes them (the caller sets the service role).
create function pg_temp.whole_bank(p_course uuid, p_size integer) returns boolean
language sql stable security definer set search_path = ''
as $$ select count(*) <= p_size from private.practice_pool(p_course) $$;
create function pg_temp.start(p_user integer, p_attempt integer, p_course text, p_expected integer default 50,
  p_intent text default 'new', p_redo integer default null, p_sections jsonb default '[]', p_size integer default 50,
  p_seconds integer default 1800) returns jsonb language sql
  as $$ select public.practice_start(pg_temp.s(p_user), pg_temp.a(p_attempt), pg_temp.c(p_course), p_intent,
    case when p_redo is null then null else pg_temp.a(p_redo) end, p_size, p_seconds, p_sections, p_expected,
    p_seconds, pg_temp.whole_bank(pg_temp.c(p_course), p_expected)) $$;
create function pg_temp.save(p_user integer, p_attempt integer, p_tab integer, p_seq integer, p_base integer,
  p_changes jsonb) returns jsonb language sql
  as $$ select public.practice_save(pg_temp.s(p_user), pg_temp.a(p_attempt), pg_temp.t(p_tab), p_seq, p_base,
    p_changes) $$;
create function pg_temp.submit(p_user integer, p_attempt integer, p_tab integer, p_seq integer, p_base integer,
  p_changes jsonb) returns jsonb language sql
  as $$ select public.practice_submit(pg_temp.s(p_user), pg_temp.a(p_attempt), pg_temp.t(p_tab), p_seq, p_base,
    p_changes) $$;
-- Fixture reads as the owner: the pinned questions and their key, which no API role can read.
create function pg_temp.q(p_attempt integer, p_ordinal integer) returns text language sql stable security definer
  set search_path = '' as $$ select question_id::text from public.quiz_attempt_questions
    where attempt_id = pg_temp.a(p_attempt) and ordinal = p_ordinal $$;
create function pg_temp.qs(p_attempt integer) returns uuid[] language sql stable security definer set search_path = ''
  as $$ select coalesce(array_agg(question_id order by ordinal), '{}') from public.quiz_attempt_questions
    where attempt_id = pg_temp.a(p_attempt) $$;
create function pg_temp.choice(p_attempt integer, p_ordinal integer, p_right boolean) returns jsonb language sql stable
  security definer set search_path = '' as $$
  select jsonb_build_object(q.question_id::text, case when p_right then (r.payload ->> 'correctOption')::integer
      else ((r.payload ->> 'correctOption')::integer + 1) % jsonb_array_length(r.payload -> 'options') end)
  from public.quiz_attempt_questions q
  join public.managed_content_revisions r on r.item_id = q.item_id and r.revision = q.content_revision
  where q.attempt_id = pg_temp.a(p_attempt) and q.ordinal = p_ordinal $$;
-- A sheet of p_right right answers then p_wrong wrong answers, from ordinal 0.
create function pg_temp.sheet(p_attempt integer, p_right integer, p_wrong integer) returns jsonb language sql stable
  as $$ select coalesce(jsonb_object_agg(e.key, e.value), '{}') from generate_series(0, p_right + p_wrong - 1) n,
    jsonb_each(pg_temp.choice(p_attempt, n, n < p_right)) e $$;
create function pg_temp.row_of(p_attempt integer) returns public.quiz_attempts language sql stable security definer
  set search_path = '' as $$ select * from public.quiz_attempts where id = pg_temp.a(p_attempt) $$;
create function pg_temp.keys(p_value jsonb) returns text[] language sql immutable
  as $$ select coalesce(array_agg(k order by k), '{}') from jsonb_object_keys(p_value) k $$;
-- Every key name anywhere in a JSON value.
create function pg_temp.all_keys(p_value jsonb) returns text[] language sql immutable as $$
  with recursive walk(v) as (select p_value union all
    select child from walk, lateral (
      select value from jsonb_each(case when jsonb_typeof(walk.v) = 'object' then walk.v else '{}' end)
      union all select value from jsonb_array_elements(case when jsonb_typeof(walk.v) = 'array' then walk.v else '[]' end)
    ) children(child))
  select coalesce(array_agg(distinct k), '{}') from walk, lateral jsonb_object_keys(
    case when jsonb_typeof(walk.v) = 'object' then walk.v else '{}' end) k $$;
create temporary table outcome (step text primary key, result jsonb) on commit drop;
grant all on outcome to authenticated, service_role;
create function pg_temp.o(p_step text) returns jsonb language sql stable
  as $$ select result from outcome where step = p_step $$;
-- Key and explanation fields the student must never receive before grading.
create function pg_temp.leaks(p_value jsonb) returns text[] language sql immutable as $$
  select coalesce(array_agg(k order by k), '{}') from unnest(pg_temp.all_keys(p_value)) k
  where k in ('correct_option', 'correctOption', 'explanation', 'is_correct', 'item_id', 'selected', 'score') $$;

-- 1. Structure, privileges and policy --------------------------------------------------------------------------------
select is((select count(*)::integer from unnest(array[
    'public.practice_start(uuid,uuid,uuid,text,uuid,integer,integer,jsonb,integer,integer,boolean,text,text)',
    'public.practice_state(uuid,uuid)', 'public.practice_attempt(uuid,uuid)',
    'public.practice_save(uuid,uuid,uuid,integer,integer,jsonb)',
    'public.practice_submit(uuid,uuid,uuid,integer,integer,jsonb)']) fn
  where has_function_privilege('authenticated', fn, 'EXECUTE') or has_function_privilege('anon', fn, 'EXECUTE')
    or not has_function_privilege('service_role', fn, 'EXECUTE')), 0,
  'practice entry points are callable only by the application server (service role), never by a student directly');
select is((select count(*)::integer from unnest(array['private.practice_pool(uuid)',
    'private.practice_can_start(uuid,uuid,timestamptz)',
    'private.practice_draw(uuid,uuid,uuid,integer,jsonb)', 'private.practice_questions(uuid,boolean)',
    'private.practice_view(public.quiz_attempts)', 'private.practice_answer(text,public.quiz_attempts)',
    'private.practice_grade(uuid,jsonb,text,timestamptz)', 'private.close_overdue_practice(uuid)',
    'private.close_overdue_practice_all()', 'private.practice_changes_valid(uuid,jsonb)',
    'private.practice_reconcile(public.quiz_attempts,uuid,integer,integer,jsonb)',
    'private.practice_sheet_answer(text,public.quiz_attempts)']) fn,
    unnest(array['anon', 'authenticated', 'service_role']) api_role
  where has_function_privilege(api_role, fn, 'EXECUTE')), 0, 'practice helpers are callable by no API role');
select ok(has_function_privilege('authenticated', 'public.published_cbt_summary(uuid[])', 'EXECUTE')
  and not has_function_privilege('anon', 'public.published_cbt_summary(uuid[])', 'EXECUTE')
  and not has_function_privilege('service_role', 'public.published_cbt_summary(uuid[])', 'EXECUTE'),
  'the bank summary is for signed-in students only, like the content read');
select is(pg_get_function_result('public.published_cbt_summary(uuid[])'::regprocedure),
  'TABLE(course_id uuid, bank_size integer)', 'the summary returns a count per course and nothing else');
select is((select count(*)::integer from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname like 'practice\_%'
    and exists (select 1 from unnest(p.proargtypes::oid[]) t
      where t in ('timestamptz'::regtype, 'timestamp'::regtype, 'interval'::regtype, 'date'::regtype))), 0,
  'no practice entry point takes a time from its caller');
select ok(not exists (select 1 from unnest((select proargnames from pg_proc
    where oid = 'public.practice_start(uuid,uuid,uuid,text,uuid,integer,integer,jsonb,integer,integer,boolean,text,text)'::regprocedure)) arg
  where arg ~ '(question|answer|item|option|deadline|score)'),
  'a start names no question, answer, deadline or score: the database chooses and decides them');
select is((select jsonb_build_object('tabs', attempt_tabs, 'batch', sweep_batch, 'legacy', legacy_window)
  from private.practice_policy), '{"tabs":16,"batch":500,"legacy":"24:00:00"}'::jsonb,
  'approved policy: 16 tabs per attempt, sweeps of 500, legacy saves for 24 hours');
select is((select count(*)::integer from unnest(array['anon', 'authenticated', 'service_role']) api_role,
    unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE']) privilege
  where has_table_privilege(api_role, 'private.practice_policy', privilege)), 0, 'the policy is not readable by API roles');
select ok((select pg_get_indexdef(indexrelid) from pg_index where indexrelid = 'public.quiz_attempts_one_open_practice_idx'::regclass)
  ~ 'UNIQUE INDEX .* \(user_id, course_id\) WHERE \(\(status = ''in_progress''::text\) AND \(deadline_at IS NOT NULL\)\)',
  'one open server-run attempt per student and course; legacy rows are outside the index');
select is((select jsonb_build_object('schedule', schedule, 'command', command, 'active', active) from cron.job
  where jobname = 'campusintell-practice-close-overdue'),
  '{"schedule":"*/5 * * * *","command":"select private.close_overdue_practice_all()","active":true}'::jsonb,
  'the overdue sweep runs every five minutes');

-- 2. Fixtures --------------------------------------------------------------------------------------------------------
-- 1 S and 2 O: full plans. 3 N: free tier only. 5 R: a plan that ends mid-attempt. 6 P: operator. 7 L: legacy rows.
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', pg_temp.u(n), 'authenticated', 'authenticated',
  'practice-' || n || '@example.test', 'x', now(), '{"provider":"email","providers":["email"]}', '{}', now(), now()
from unnest(array[1, 2, 3, 5, 6, 7]) n;
insert into auth.sessions (id, user_id, created_at, updated_at)
select pg_temp.s(n), pg_temp.u(n), now(), now() from unnest(array[1, 2, 3, 5, 6, 7]) n;
-- Access fixtures use an actual Business Administration 200L First Semester selection.
update public.profiles set department_id='10000000-0000-4000-8000-000000000002',
  academic_level_id='20000000-0000-4000-8000-000000000002',academic_period_id='30000000-0000-4000-8000-000000000001'
  where id in (select pg_temp.u(n) from unnest(array[1,2,3,5,6,7]) n);
insert into public.entitlement_grants (user_id, source, starts_at, ends_at, ai_terms, created_by)
select pg_temp.u(n), 'manual', now() - interval '1 day', now() + interval '1 day', 'none', 'test'
from unnest(array[1, 2, 5, 7]) n;
update public.profiles set role = 'operator' where id = pg_temp.u(6);

-- 3. The content read withholds the bank; the summary counts it; access is the content read's ------------------------
create temporary table published_other on commit drop as
select i.course_id, count(*)::integer n from public.managed_content_items i
join public.managed_content_revisions r on r.item_id = i.id and r.revision = i.published_revision
where i.published_revision is not null and i.kind not in ('cbt_question','model_answer','rubric')
  and (i.parent_item_id is null or exists (select 1 from public.managed_content_items parent
    where parent.id = i.parent_item_id and parent.published_revision = i.published_parent_revision))
group by i.course_id;
grant select on published_other to authenticated;
create temporary table pool_sizes on commit drop as
select right(c::text, 2) course, (select count(*)::integer from private.practice_pool(c)) n
from unnest(array[pg_temp.c('07'), pg_temp.c('01'), pg_temp.c('08')]) c;
grant select on pool_sizes to authenticated;
set local role authenticated;
set local request.jwt.claims = '{"sub":"d1000000-0000-4000-8000-000000000001","role":"authenticated","session_id":"d2000000-0000-4000-8000-000000000001"}';
select is((select count(*)::integer from public.read_published_managed_content(pg_temp.c('07'))
  where kind = 'cbt_question'), 0, 'a student with access receives no CBT question from the content read');
select is((select count(*)::integer from public.read_published_managed_content(pg_temp.c('07'))),
  (select n from published_other where course_id = pg_temp.c('07')),
  'and still receives every published overview, note and theory prompt');
select ok((select count(*) from public.read_published_managed_content(pg_temp.c('07'))
  where kind='theory_question') > 0, 'theory prompts stay in the student content read');
select is((select count(*)::integer from public.read_published_managed_content(pg_temp.c('07'))
  where kind in ('model_answer','rubric')),0,'theory feedback is withheld from the general student content read');
select is((select jsonb_object_agg(right(course_id::text, 2), bank_size) from public.published_cbt_summary(
    array[pg_temp.c('07'), pg_temp.c('01'), pg_temp.c('08'), pg_temp.c('07')])),
  '{"01":50,"07":150,"08":100}'::jsonb, 'the summary counts each listed course once');
select is((select jsonb_object_agg(right(course_id::text, 2), bank_size) from public.published_cbt_summary(
    array[pg_temp.c('07'), pg_temp.c('01'), pg_temp.c('08')])),
  (select jsonb_object_agg(course, n) from pool_sizes),
  'the summary is exactly the size of the pool the start draws from');
select throws_ok($$ select * from public.published_cbt_summary('{}'::uuid[]) $$, '22023', null, 'an empty list is refused');
select throws_ok($$ select * from public.published_cbt_summary(array[null]::uuid[]) $$, '22023', null,
  'a missing course is refused');
select throws_ok($$ select * from public.published_cbt_summary(array_fill(pg_temp.c('08'), array[201])) $$, '22023',
  null, 'at most 200 courses per call');
select throws_ok($$ select * from private.practice_pool(pg_temp.c('07')) $$, '42501', null,
  'a student cannot read the pool');
select throws_ok($$ select count(*) from public.managed_content_revisions $$, '42501', null,
  'or any revision directly');
-- Preflight 5: no access, no content and no count.
set local request.jwt.claims = '{"sub":"d1000000-0000-4000-8000-000000000003","role":"authenticated","session_id":"d2000000-0000-4000-8000-000000000003"}';
select throws_ok($$ select * from public.read_published_managed_content(pg_temp.c('07')) $$, 'CI403', null,
  'without access the content read is refused (CI403)');
select throws_ok($$ select * from public.published_cbt_summary(array[pg_temp.c('07')]) $$, 'CI403', null,
  'and so is the bank summary');
select throws_ok($$ select * from public.published_cbt_summary(array[pg_temp.c('08'), pg_temp.c('07')]) $$, 'CI403',
  null, 'one unreadable course refuses the whole list');
select throws_ok($$ select * from public.read_published_managed_content(pg_temp.c('01')) $$, 'CI403', null,
  'theory and model answers of a locked course are refused too');
select is((select bank_size from public.published_cbt_summary(array[pg_temp.c('08')])), 100,
  'a free course is counted for a student on the free tier');
set local request.jwt.claims = '{"sub":"d1000000-0000-4000-8000-000000000003","role":"authenticated","session_id":"d2000000-0000-4000-8000-0000000000ff"}';
select throws_ok($$ select * from public.published_cbt_summary(array[pg_temp.c('08')]) $$, '42501', null,
  'a session that is not live cannot count');
reset role;
set local role anon;
select throws_ok($$ select * from public.published_cbt_summary(array[pg_temp.c('08')]) $$, '42501', null,
  'a signed-out caller cannot call the summary');
select throws_ok($$ select * from public.read_published_managed_content(pg_temp.c('08')) $$, '42501', null,
  'or the content read');
reset role;
-- Operators' content tools still carry the key.
set local role authenticated;
set local request.jwt.claims = '{"sub":"d1000000-0000-4000-8000-000000000006","role":"authenticated","session_id":"d2000000-0000-4000-8000-000000000006"}';
select is((select count(*)::integer from public.list_managed_content(pg_temp.c('07'))
  where kind = 'cbt_question' and payload ? 'correctOption'), 835,
  'the operator editor still lists every CBT question with its correct option (150 seeded, 502 from the bank, 16 from its merged bank, the 86 that part A of the 13 Dec update added and the 81 of the calculations update of 20 Dec 2026, unpublished here)');
reset role;

-- One pool, whatever the start skips: withdrawn and malformed rows are counted by neither.
update public.managed_content_items set published_revision = null
  where id in (select id from public.managed_content_items where course_id = pg_temp.c('05') and kind = 'cbt_question'
    and published_revision is not null order by id limit 10);
update public.managed_content_revisions r set payload = r.payload || '{"options":["Only one"],"correctOption":0}'
  from (select id, published_revision from public.managed_content_items where course_id = pg_temp.c('05')
    and kind = 'cbt_question' and published_revision is not null order by id desc limit 3) i
  where r.item_id = i.id and r.revision = i.published_revision;
update public.managed_content_revisions r set payload = r.payload || '{"prompt":"   "}'
  from (select id, published_revision from public.managed_content_items where course_id = pg_temp.c('05')
    and kind = 'cbt_question' and published_revision is not null order by id desc offset 3 limit 2) i
  where r.item_id = i.id and r.revision = i.published_revision;
select is((select count(*)::integer from public.managed_content_items where course_id = pg_temp.c('05')
  and kind = 'cbt_question' and published_revision is not null), 90, 'fixture: 90 published, 5 of them malformed');
set local role authenticated;
set local request.jwt.claims = '{"sub":"d1000000-0000-4000-8000-000000000001","role":"authenticated","session_id":"d2000000-0000-4000-8000-000000000001"}';
select is((select bank_size from public.published_cbt_summary(array[pg_temp.c('05')])), 85,
  'the summary counts only valid published questions');
reset role;
set local role service_role;
insert into outcome values ('s-05', pg_temp.start(1, 50, '05'));
reset role;
select is((select jsonb_build_object('state', pg_temp.o('s-05') ->> 'state', 'bank', pg_temp.o('s-05') -> 'attempt' -> 'bank_size',
    'pool', (select count(*) from private.practice_pool(pg_temp.c('05'))),
    'discovery_pool', (select count(*) from private.discovery_cbt_pool(pg_temp.c('05'))))),
  '{"state":"ready","bank":85,"pool":85,"discovery_pool":85}'::jsonb,
  'the start sees the same 85: summary, start, practice pool and the valid-question rule agree');
select ok(pg_temp.qs(50) <@ (select array_agg(question_id) from private.practice_pool(pg_temp.c('05'))),
  'and draws only from them, never a withdrawn or malformed question');
-- D4 is decided from the bank's size at start: with 40 left the attempt is the whole bank, in a new order.
set local role service_role;
insert into outcome values ('s-05-done', pg_temp.submit(1, 50, 1, 0, 0, '{}'));
reset role;
update public.managed_content_items set published_revision = null
  where id in (select i.id from private.practice_pool(pg_temp.c('05')) p join public.managed_content_items i on i.id = p.item_id
    order by i.id limit 45);
set local role service_role;
select is(pg_temp.start(1, 51, '05'), '{"state":"policy-changed","bank_size":40,"question_count":40,"duration_seconds":1800}'::jsonb,
  'a brief of 50 is refused when only 40 remain, and nothing starts');
reset role;
select is((select count(*)::integer from public.quiz_attempts where id = pg_temp.a(51)), 0, 'no attempt row was created');
set local role service_role;
insert into outcome values ('s-05-40', pg_temp.start(1, 51, '05', 40));
reset role;
select is((select jsonb_build_object('n', (pg_temp.o('s-05-40') -> 'attempt' -> 'question_count')::integer,
    'bank', (pg_temp.o('s-05-40') -> 'attempt' -> 'bank_size')::integer)),
  '{"n":40,"bank":40}'::jsonb, 'confirmed again, the attempt is the whole bank of 40 (bank size = attempt size)');
select ok((select array_agg(x order by x) from unnest(pg_temp.qs(51)) x)
  = (select array_agg(question_id order by question_id) from private.practice_pool(pg_temp.c('05'))),
  'every question of the bank, each once');

-- 4. Start: drawn by the server, key withheld, deadline held -----------------------------------------------------------
create temporary table sections07 on commit drop as
select array_agg(section order by section desc) sections from (select distinct coalesce(nullif(payload ->> 'section', ''),
  'General') section from private.practice_pool(pg_temp.c('07'))) s;
grant select on sections07 to service_role;
set local role service_role;
insert into outcome values ('s1', pg_temp.start(1, 1, '07', p_sections => (select to_jsonb(sections) from sections07)));
reset role;
select is(pg_temp.o('s1') ->> 'state', 'ready', 'a student with access starts');
select is(jsonb_array_length(pg_temp.o('s1') -> 'attempt' -> 'questions'), 50, 'with 50 questions');
select is((select count(distinct x)::integer from unnest(pg_temp.qs(1)) x), 50, 'all different');
select ok(pg_temp.qs(1) <@ (select array_agg(question_id) from private.practice_pool(pg_temp.c('07'))),
  'all from the course pool');
select is((select array_agg((e ->> 'question_id')::uuid order by n) from jsonb_array_elements(
  pg_temp.o('s1') -> 'attempt' -> 'questions') with ordinality q(e, n)), pg_temp.qs(1),
  'delivered in the pinned order');
select is(pg_temp.leaks(pg_temp.o('s1')), '{}'::text[],
  'nothing in the start answer carries a correct option, explanation, mark, score or managed identity');
select is((select array_agg(distinct pg_temp.keys(e)::text) from jsonb_array_elements(pg_temp.o('s1') -> 'attempt' -> 'questions') e),
  array['{options,prompt,question_id,section}'], 'each question is its prompt, options and section only');
select ok(pg_temp.near((pg_temp.o('s1') -> 'attempt' ->> 'deadline_at')::timestamptz, clock_timestamp() + interval '30 minutes'),
  'the deadline is the database clock plus the server''s duration');
select is((pg_temp.row_of(1)).deadline_at, (pg_temp.o('s1') -> 'attempt' ->> 'deadline_at')::timestamptz,
  'and is the one stored');
select ok((select bool_and(pos >= prev) from (select pos, lag(pos, 1, 0) over (order by n) prev from (
    select n, array_position((select sections from sections07), e ->> 'section') pos
    from jsonb_array_elements(pg_temp.o('s1') -> 'attempt' -> 'questions') with ordinality q(e, n)) x) y),
  'questions come grouped in the server''s section order');
select is(pg_temp.o('s1') -> 'attempt' -> 'saved', '{"answers":{},"revision":0}'::jsonb, 'with an empty sheet');
set local role service_role;
select is(pg_temp.start(1, 1, '07', p_sections => (select to_jsonb(sections) from sections07)) -> 'attempt' -> 'questions',
  pg_temp.o('s1') -> 'attempt' -> 'questions', 'a replayed start returns the same attempt');
select is((select jsonb_build_object('state', r ->> 'state', 'id', r -> 'attempt' ->> 'id')
  from (select pg_temp.start(1, 2, '07') r) x),
  jsonb_build_object('state', 'in-progress', 'id', pg_temp.a(1)), 'a second start returns the open attempt instead');
reset role;
select is((select count(*)::integer from public.quiz_attempts where id = pg_temp.a(2)), 0, 'and creates nothing');
set local role service_role;
select is(pg_temp.start(1, 3, '01', 40) ->> 'state', 'policy-changed',
  'a brief that no longer matches the server''s attempt is asked again');
select throws_ok($$ select pg_temp.start(1, 4, '08', p_seconds => 299) $$, '22023', null, 'durations are bounded');
select throws_ok($$ select pg_temp.start(1, 4, '08', p_size => 101) $$, '22023', null, 'sizes are bounded');
select throws_ok($$ select pg_temp.start(1, 4, '08', p_sections => '[1]') $$, '22023', null, 'sections are names');
select throws_ok($$ select pg_temp.start(1, 4, '08', p_intent => 'redo') $$, '22023', null,
  'a redo names the attempt it repeats');
select is(pg_temp.start(3, 4, '07') ->> 'state', 'locked', 'a student without access cannot start');
select is(public.practice_start(pg_temp.s(1), pg_temp.a(4), '90000000-0000-4000-8000-000000000001', 'new', null, 50,
  1800, '[]', 50, 1800, false) ->> 'state', 'invalid-course', 'an unknown course cannot start');
select is(public.practice_start('d2000000-0000-4000-8000-0000000000ff', pg_temp.a(4), pg_temp.c('08'), 'new', null,
  50, 1800, '[]', 50, 1800, false) ->> 'state', 'signed-out', 'an unknown session is signed out');
select is(pg_temp.start(3, 4, '08') ->> 'state', 'ready', 'a free course starts on the free tier');
reset role;

-- 5. Nothing readable marks an open attempt -------------------------------------------------------------------------
set local role service_role;
insert into outcome values ('save1', pg_temp.save(1, 1, 1, 1, 0, pg_temp.sheet(1, 1, 1)));
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"d1000000-0000-4000-8000-000000000001","role":"authenticated","session_id":"d2000000-0000-4000-8000-000000000001"}';
select is((select jsonb_build_object('score', score, 'saved', jsonb_typeof(saved_answers)) from public.quiz_attempts
  where id = pg_temp.a(1)), '{"score":null,"saved":"object"}'::jsonb,
  'the owner sees their saved choices but no score while the attempt is open');
select is((select count(*)::integer from public.quiz_attempt_answers where attempt_id = pg_temp.a(1)), 0,
  'and no marked answer');
select is((select count(*)::integer from public.quiz_attempt_questions where attempt_id = pg_temp.a(1)), 50,
  'the pinned identities are their own');
set local request.jwt.claims = '{"sub":"d1000000-0000-4000-8000-000000000002","role":"authenticated","session_id":"d2000000-0000-4000-8000-000000000002"}';
select is((select count(*)::integer from public.quiz_attempts where user_id = pg_temp.u(1)), 0,
  'another student sees none of these attempts');
select is((select count(*)::integer from public.quiz_attempt_questions where attempt_id = pg_temp.a(1)), 0,
  'or their questions');
select throws_ok($$ update public.quiz_attempts set saved_answers = '{}' where id = pg_temp.a(1) $$, '42501', null,
  'and cannot change them');
reset role;

-- 6. Saving: only in time, only pinned questions, in each tab's order ---------------------------------------------
select is(pg_temp.keys(pg_temp.o('save1')), array['answers', 'deadline_at', 'now', 'revision', 'state'],
  'a save answers with the sheet, its revision and the deadline only');
select is(pg_temp.o('save1') -> 'answers', pg_temp.sheet(1, 1, 1), 'the sheet is what was sent');
select is(pg_temp.leaks(pg_temp.o('save1')), '{}'::text[], 'and says nothing about correctness');
set local role service_role;
select is((select jsonb_build_object('state', r ->> 'state', 'revision', r -> 'revision')
  from (select pg_temp.save(1, 1, 1, 1, 0, pg_temp.sheet(1, 1, 1)) r) x),
  '{"state":"saved","revision":1}'::jsonb, 'a retried save is acknowledged, not applied twice');
select is((select jsonb_build_object('state', r ->> 'state', 'revision', r -> 'revision')
  from (select pg_temp.save(1, 1, 1, 0, 0, '{}') r) x), '{"state":"saved","revision":1}'::jsonb,
  'a sync changes nothing');
select is(pg_temp.save(1, 1, 1, 2, 1, pg_temp.choice(1, 2, true)) -> 'revision', '2', 'a newer change is applied');
select is((select jsonb_build_object('state', r ->> 'state', 'revision', r -> 'revision')
  from (select pg_temp.save(1, 1, 1, 1, 0, pg_temp.choice(1, 3, true)) r) x),
  '{"state":"stale","revision":2}'::jsonb, 'an older request of the same tab arriving late changes nothing');
select is(pg_temp.save(1, 1, 2, 1, 2, pg_temp.choice(1, 4, false)) -> 'answers',
  pg_temp.sheet(1, 1, 1) || pg_temp.choice(1, 2, true) || pg_temp.choice(1, 4, false),
  'a second tab''s change is laid over the sheet, keeping the first tab''s answers');
select throws_ok($$ select pg_temp.save(1, 1, 1, 9, 3, jsonb_build_object(pg_temp.q(1, 5), null)) $$, '22023', null,
  'a choice cannot be cleared');
select throws_ok($$ select pg_temp.save(1, 1, 1, 9, 3, jsonb_build_object(pg_temp.q(1, 5), 8)) $$, '22023', null,
  'a choice must be one of the question''s options');
select throws_ok($$ select pg_temp.save(1, 1, 1, 9, 3, jsonb_build_object(pg_temp.q(50, 0), 0)) $$, '22023', null,
  'a question outside the attempt is refused');
select throws_ok($$ select pg_temp.save(1, 1, 1, 9, 99, '{}') $$, '22023', null,
  'a sheet revision the database never issued is refused');
reset role;
update private.practice_policy set attempt_tabs = 2;
set local role service_role;
select is(pg_temp.save(1, 1, 3, 1, 3, pg_temp.choice(1, 5, true)) ->> 'state', 'too-many-tabs',
  'a tab beyond the attempt''s capacity is refused and applies nothing');
reset role;
update private.practice_policy set attempt_tabs = 16;
select is((pg_temp.row_of(1)).saved_revision, 3, 'three changes were applied in all');

-- 7. Submitting: graded once, from the sheet the database holds ----------------------------------------------------
set local role service_role;
insert into outcome values ('sub1', pg_temp.submit(1, 1, 1, 3, 3, pg_temp.choice(1, 6, true)));
reset role;
select is(pg_temp.o('sub1') -> 'attempt' -> 'result' #- '{finished_at}', '{"score":3,"total":50,"timed_out":false}'::jsonb,
  'the database grades the held sheet with the pending change: 3 right of 5 answered');
select is((select jsonb_build_object('status', status, 'score', score, 'answers', (select count(*) from public.quiz_attempt_answers
  where attempt_id = id), 'right', (select count(*) from public.quiz_attempt_answers where attempt_id = id and is_correct))
  from public.quiz_attempts where id = pg_temp.a(1)), '{"status":"submitted","score":3,"answers":5,"right":3}'::jsonb,
  'the stored attempt says the same, with one marked row per answered question');
select is((select array_agg(distinct pg_temp.keys(e)::text) from jsonb_array_elements(pg_temp.o('sub1') -> 'attempt' -> 'questions') e),
  array['{correct_option,explanation,item_id,options,prompt,question_id,revision,section,selected}'],
  'after grading each question carries its correct option, explanation, choice and managed identity for review and reports');
select is((select count(*)::integer from jsonb_array_elements(pg_temp.o('sub1') -> 'attempt' -> 'questions') e
  where e -> 'selected' = e -> 'correct_option'), 3, 'the review agrees with the score');
set local role service_role;
select is(pg_temp.submit(1, 1, 1, 4, 4, pg_temp.choice(1, 7, true)) -> 'attempt' -> 'result',
  pg_temp.o('sub1') -> 'attempt' -> 'result', 'a second submission returns the first grading unchanged');
select is(pg_temp.save(1, 1, 1, 5, 4, pg_temp.choice(1, 7, true)) ->> 'state', 'graded',
  'and a late save changes nothing');
reset role;
select throws_ok($$ select private.practice_grade(pg_temp.a(1), '{}', 'submitted', clock_timestamp()) $$, '55000', null,
  'a graded attempt cannot be graded again');
select is(private.close_overdue_practice(pg_temp.u(1)), 0, 'and is not closed again');
set local role authenticated;
set local request.jwt.claims = '{"sub":"d1000000-0000-4000-8000-000000000001","role":"authenticated","session_id":"d2000000-0000-4000-8000-000000000001"}';
select is((select count(*)::integer from public.quiz_attempt_answers where attempt_id = pg_temp.a(1)), 5,
  'once graded, the owner can read their marked answers');
reset role;
-- Hand check: seven deliberately right and five deliberately wrong.
set local role service_role;
insert into outcome values ('h1', pg_temp.start(2, 30, '01'));
insert into outcome values ('h1-sub', pg_temp.submit(2, 30, 1, 1, 0, pg_temp.sheet(30, 7, 5)));
reset role;
select is(pg_temp.o('h1-sub') -> 'attempt' -> 'result' -> 'score', '7', 'seven right and five wrong score 7 of 50');
select is((select jsonb_build_object('right', count(*) filter (where e -> 'selected' = e -> 'correct_option'),
    'wrong', count(*) filter (where e -> 'selected' <> 'null' and e -> 'selected' <> e -> 'correct_option'),
    'blank', count(*) filter (where e -> 'selected' = 'null'))
  from jsonb_array_elements(pg_temp.o('h1-sub') -> 'attempt' -> 'questions') e),
  '{"right":7,"wrong":5,"blank":38}'::jsonb, 'the review marks each one as chosen and the rest unanswered');

-- 8. The deadline: graded on the next request or by the sweep, from answers saved in time ---------------------------
set local role service_role;
insert into outcome values ('d1', pg_temp.start(2, 31, '08'));
select is(pg_temp.save(2, 31, 1, 1, 0, pg_temp.choice(31, 0, true)) ->> 'state', 'saved', 'an answer saved in time');
reset role;
update public.quiz_attempts set created_at = created_at - interval '1 hour', deadline_at = clock_timestamp() - interval '1 second'
  where id = pg_temp.a(31);
set local role service_role;
insert into outcome values ('d1-late', pg_temp.save(2, 31, 1, 2, 1, pg_temp.choice(31, 1, true)));
reset role;
select is(pg_temp.o('d1-late') ->> 'state', 'graded', 'a save after the deadline is not taken: the attempt is graded');
select is(pg_temp.o('d1-late') -> 'attempt' -> 'result' -> 'score', '1', 'from the sheet saved in time only');
select is((select jsonb_build_object('status', status, 'at_deadline', finished_at = deadline_at, 'saved', saved_revision)
  from public.quiz_attempts where id = pg_temp.a(31)), '{"status":"timed_out","at_deadline":true,"saved":1}'::jsonb,
  'timed out, as of the deadline, with the late change never written');
set local role service_role;
insert into outcome values ('d2', pg_temp.start(2, 32, '08'));
select is(pg_temp.save(2, 32, 1, 1, 0, pg_temp.sheet(32, 2, 0)) ->> 'state', 'saved', 'two answers saved in time');
reset role;
update public.quiz_attempts set created_at = created_at - interval '1 hour', deadline_at = clock_timestamp() - interval '1 second'
  where id = pg_temp.a(32);
set local role service_role;
select is(pg_temp.submit(2, 32, 1, 2, 1, pg_temp.sheet(32, 5, 0)) -> 'attempt' -> 'result' #- '{finished_at}',
  '{"score":2,"total":50,"timed_out":true}'::jsonb, 'a submission after the deadline counts only the sheet saved in time');
insert into outcome values ('d3', pg_temp.start(2, 33, '08'));
select is(pg_temp.save(2, 33, 1, 1, 0, pg_temp.sheet(33, 3, 0)) ->> 'state', 'saved', 'three answers saved in time');
reset role;
update public.quiz_attempts set created_at = created_at - interval '1 hour', deadline_at = clock_timestamp() - interval '1 second'
  where id = pg_temp.a(33);
set local role service_role;
select is((select jsonb_build_object('state', r ->> 'state', 'id', r -> 'attempt' ->> 'id', 'score', r -> 'attempt' -> 'score',
    'status', r -> 'attempt' -> 'status', 'bank_size', r -> 'attempt' -> 'bank_size')
  from (select public.practice_state(pg_temp.s(2), pg_temp.c('08')) r) x),
  jsonb_build_object('state', 'graded', 'id', pg_temp.a(33), 'score', 3, 'status', 'timed_out', 'bank_size', 100),
  'the student''s next request grades an overdue attempt before anything is shown');
insert into outcome values ('d4', pg_temp.start(2, 34, '01'));
select is(pg_temp.save(2, 34, 1, 1, 0, pg_temp.sheet(34, 1, 1)) ->> 'state', 'saved', 'a student who never returns');
reset role;
update public.quiz_attempts set created_at = created_at - interval '1 hour', deadline_at = clock_timestamp() - interval '1 second'
  where id = pg_temp.a(34);
select ok(private.close_overdue_practice_all() >= 1, 'the sweep closes overdue attempts');
select is((select jsonb_build_object('status', status, 'score', score) from public.quiz_attempts where id = pg_temp.a(34)),
  '{"status":"timed_out","score":1}'::jsonb, 'graded from the sheet saved in time');
select is(private.close_overdue_practice_all(), 0, 'a second sweep finds nothing to grade');

-- 9. Other students ------------------------------------------------------------------------------------------------
set local role service_role;
select is(public.practice_attempt(pg_temp.s(2), pg_temp.a(1)), '{"state":"not-found"}'::jsonb,
  'another student cannot open this attempt');
select is(public.practice_save(pg_temp.s(2), pg_temp.a(50), pg_temp.t(1), 1, 0, '{}'), '{"state":"not-found"}'::jsonb,
  'or save to it');
select is(public.practice_submit(pg_temp.s(2), pg_temp.a(51), pg_temp.t(1), 1, 0, '{}'), '{"state":"not-found"}'::jsonb,
  'or submit it');
select is(pg_temp.start(2, 51, '05', 40) ->> 'state', 'conflict', 'or claim its id with a start');
select is(pg_temp.start(2, 35, '07', p_intent => 'redo', p_redo => 1) ->> 'state', 'not-found',
  'or redo it');
select is(pg_temp.start(1, 36, '05', 40, p_intent => 'redo', p_redo => 51) ->> 'state', 'in-progress',
  'a redo while the course has an open attempt returns that attempt');

reset role;

-- 10. D3 over a 150-question bank, D4 over a 50-question bank ------------------------------------------------------
set local role service_role;
select is(pg_temp.start(2, 21, '07') ->> 'state', 'ready', 'a first attempt at the 150-question bank');
select is(pg_temp.submit(2, 21, 1, 0, 0, '{}') ->> 'state', 'graded', 'submitted');
select is(pg_temp.start(2, 22, '07') ->> 'state', 'ready', 'a second');
select is(pg_temp.submit(2, 22, 1, 0, 0, '{}') ->> 'state', 'graded', 'submitted');
select is(pg_temp.start(2, 23, '07') ->> 'state', 'ready', 'a third');
select is(pg_temp.submit(2, 23, 1, 0, 0, '{}') ->> 'state', 'graded', 'submitted');
select is(pg_temp.start(2, 24, '07') ->> 'state', 'ready', 'a fourth, with every question already given');
reset role;
select ok(not (pg_temp.qs(21) && pg_temp.qs(22)) and not (pg_temp.qs(21) && pg_temp.qs(23))
  and not (pg_temp.qs(22) && pg_temp.qs(23)), 'three attempts at 150 share no question: unseen questions come first');
select is((select count(distinct x)::integer from unnest(pg_temp.qs(21) || pg_temp.qs(22) || pg_temp.qs(23)) x), 150,
  'together they cover the bank');
select ok(not (pg_temp.qs(24) && pg_temp.qs(23)), 'once all are seen, the next avoids the previous attempt');
select is((pg_temp.row_of(30)).bank_size, 50, 'ENT211: the bank equals the attempt');
set local role service_role;
insert into outcome values ('e2', pg_temp.start(2, 37, '01'));
reset role;
select is((select array_agg(x order by x) from unnest(pg_temp.qs(37)) x), (select array_agg(x order by x) from unnest(pg_temp.qs(30)) x),
  'the same 50 questions');
select isnt(pg_temp.qs(37), pg_temp.qs(30), 'in a new order (D4)');

set local role service_role;
-- 11. Redo and Retake ----------------------------------------------------------------------------------------------
insert into outcome values ('r1', pg_temp.start(1, 10, '07', p_intent => 'redo', p_redo => 1));
reset role;
select is(pg_temp.o('r1') ->> 'state', 'ready', 'redo starts');
select is(pg_temp.qs(10), pg_temp.qs(1), 'with the same questions in the same order');
select is((select jsonb_build_object('intent', intent, 'redo_of', redo_of = pg_temp.a(1), 'saved', saved_answers)
  from public.quiz_attempts where id = pg_temp.a(10)), '{"intent":"redo","redo_of":true,"saved":null}'::jsonb,
  'as a new attempt with an empty sheet');
set local role service_role;
select is(pg_temp.submit(1, 10, 1, 0, 0, '{}') -> 'attempt' -> 'result' -> 'score', '0', 'an empty redo scores 0');
insert into outcome values ('t1', pg_temp.start(1, 11, '07'));
select is(pg_temp.submit(1, 11, 1, 0, 0, '{}') ->> 'state', 'graded', 'a retake starts and finishes');
reset role;
select ok(not (pg_temp.qs(11) && pg_temp.qs(1)), 'a retake gives questions not given before (D3)');
-- A question of the original that is unpublished or replaced stops Redo; nothing is created.
update public.managed_content_items set published_revision = null where question_id = (pg_temp.qs(11))[1];
set local role service_role;
select is(pg_temp.start(1, 12, '07', p_intent => 'redo', p_redo => 11), '{"state":"questions-changed"}'::jsonb,
  'a redo after one of its questions was unpublished is refused');
reset role;
insert into public.managed_content_revisions (item_id, revision, payload, authored_by)
select i.id, 2, r.payload || '{"prompt":"Replaced wording"}', pg_temp.u(6)
from public.managed_content_items i join public.managed_content_revisions r on r.item_id = i.id and r.revision = 1
where i.question_id = (pg_temp.qs(1))[2];
update public.managed_content_items set current_revision = 2, approved_revision = 2, published_revision = 2
  where question_id = (pg_temp.qs(1))[2];
set local role service_role;
select is(pg_temp.start(1, 12, '07', p_intent => 'redo', p_redo => 1), '{"state":"questions-changed"}'::jsonb,
  'and so is a redo after one was replaced by a new revision');
reset role;
select is((select count(*)::integer from public.quiz_attempts where id = pg_temp.a(12)), 0, 'nothing was created');
set local role service_role;
select is((select r -> 'attempt' -> 'questions' -> 1 ->> 'prompt' from (select public.practice_attempt(pg_temp.s(1), pg_temp.a(1)) r) x),
  (select r -> 'attempt' -> 'questions' -> 1 ->> 'prompt' from (select pg_temp.o('s1') r) x),
  'a graded attempt still shows the revision the student saw');
reset role;

-- 12. Access ending mid-attempt: it finishes, and its review stays (D7) ---------------------------------------------
set local role service_role;
insert into outcome values ('x1', pg_temp.start(5, 40, '07'));
reset role;
update public.entitlement_grants set revoked_at = now(), revoked_by = 'test', revoke_reason = 'test'
  where user_id = pg_temp.u(5);
select ok(not private.can_read_course_content(pg_temp.u(5), pg_temp.c('07')), 'fixture: access has ended');
set local role service_role;
select is(public.practice_attempt(pg_temp.s(5), pg_temp.a(40)) ->> 'state', 'locked', 'revocation cannot reopen the pinned question material');
select is(pg_temp.save(5, 40, 1, 1, 0, pg_temp.sheet(40, 2, 0)) ->> 'state', 'saved', 'saves');
select is(pg_temp.submit(5, 40, 1, 1, 1, '{}') -> 'attempt' -> 'result' -> 'score', '2', 'and is graded');
select is(public.practice_attempt(pg_temp.s(5), pg_temp.a(40)) -> 'attempt' -> 'questions','[]'::jsonb,
  'its score stays available while the past answers require an active plan');
select is(pg_temp.start(5, 41, '07') ->> 'state', 'locked', 'but no new attempt starts');
reset role;

-- 13. Legacy attempts (D6, D10) -------------------------------------------------------------------------------------
create temporary table legacy_pick on commit drop as
select question_id, revision, row_number() over (order by question_id) n
from (select question_id, revision from private.practice_pool(pg_temp.c('07')) order by question_id limit 2) p;
grant select on legacy_pick to service_role;
-- Stuck legacy attempts (two open, one over 24 hours old) and one finished legacy attempt that was given 100 of the
-- course's questions, all as old tabs left them.
insert into public.quiz_attempts (id, user_id, course_id, question_count, created_at, status, finished_at) values
  (pg_temp.a(60), pg_temp.u(7), pg_temp.c('07'), 1, now() - interval '30 days', 'in_progress', null),
  (pg_temp.a(61), pg_temp.u(7), pg_temp.c('07'), 1, now() - interval '25 hours', 'in_progress', null),
  (pg_temp.a(64), pg_temp.u(7), pg_temp.c('07'), 100, now() - interval '3 days', 'submitted', now() - interval '3 days');
insert into public.quiz_attempt_questions (attempt_id, question_id, ordinal, item_id, content_revision)
select a, p.question_id, 0, p.item_id, p.revision from unnest(array[pg_temp.a(60), pg_temp.a(61)]) a,
  (select * from private.practice_pool(pg_temp.c('07')) order by question_id limit 1) p;
insert into public.quiz_attempt_questions (attempt_id, question_id, ordinal, item_id, content_revision)
select pg_temp.a(64), p.question_id, (row_number() over (order by p.question_id) - 1)::integer, p.item_id, p.revision
from (select * from private.practice_pool(pg_temp.c('07')) order by question_id limit 100) p;
insert into public.quiz_attempt_answers (attempt_id, question_id, ordinal, option_index, is_correct, section_label)
select attempt_id, question_id, 0, 0, true, 'General' from public.quiz_attempt_questions
where attempt_id in (pg_temp.a(60), pg_temp.a(61));
set local role authenticated;
set local request.jwt.claims = '{"sub":"d1000000-0000-4000-8000-000000000007","role":"authenticated","session_id":"d2000000-0000-4000-8000-000000000007"}';
select is((select count(*)::integer from public.quiz_attempt_answers), 0,
  'marked answers of open legacy attempts are hidden from their owner');
reset role;
set local role service_role;
select is(public.practice_state(pg_temp.s(7), pg_temp.c('07')) ->> 'state', 'none',
  'stuck legacy attempts are never offered for resume, nor shown as a result');
select is(pg_temp.start(7, 62, '07') ->> 'state', 'ready', 'and never block a new attempt');
reset role;
select ok(pg_temp.qs(62) && pg_temp.qs(64),
  'a legacy attempt does not count towards the draw: questions it gave can be drawn first (D3)');
set local role service_role;
select is(public.write_quiz_attempt(pg_temp.s(7), pg_temp.a(63), pg_temp.c('07'), 2, 'start', null, 'in_progress',
  (select jsonb_agg(jsonb_build_object('question_id', question_id, 'ordinal', n - 1, 'content_revision', revision))
   from legacy_pick p)), '{"status":"conflict"}'::jsonb, 'an old-style start is refused (hard cutover)');
select is(public.write_quiz_attempt(pg_temp.s(7), pg_temp.a(62), pg_temp.c('07'), 1, 'start', null, 'in_progress',
  jsonb_build_array(jsonb_build_object('question_id', (pg_temp.qs(62))[1], 'ordinal', 0, 'content_revision', 1))),
  '{"status":"conflict"}'::jsonb, 'including a replayed start naming a server-run attempt');
reset role;
select is((select count(*)::integer from public.quiz_attempts where id = pg_temp.a(63)), 0, 'nothing was pinned');
set local role service_role;
select is(public.write_quiz_attempt(pg_temp.s(7), pg_temp.a(61), pg_temp.c('07'), 0, 'record', 0, 'in_progress',
  (select jsonb_build_array(jsonb_build_object('question_id', question_id, 'ordinal', 0, 'option_index', 1))
   from (select (pg_temp.qs(61))[1] question_id) q)), '{"status":"finalized"}'::jsonb,
  'an old tab cannot save a legacy attempt started more than 24 hours ago');
select is(public.write_quiz_attempt(pg_temp.s(7), pg_temp.a(61), pg_temp.c('07'), 0, 'finish', 0, 'submitted', '[]'),
  '{"status":"finalized"}'::jsonb, 'or finish it');
select is(public.write_quiz_attempt(pg_temp.s(7), pg_temp.a(62), pg_temp.c('07'), 0, 'finish', 0, 'submitted', '[]'),
  '{"status":"not-found"}'::jsonb, 'a server-run attempt cannot be written through the legacy path');
reset role;
-- A legacy attempt an old tab opened just before the cutover.
insert into public.quiz_attempts (id, user_id, course_id, question_count) values (pg_temp.a(63), pg_temp.u(7), pg_temp.c('07'), 2);
insert into public.quiz_attempt_questions (attempt_id, question_id, ordinal, item_id, content_revision)
select pg_temp.a(63), p.question_id, (l.n - 1)::integer, p.item_id, p.revision
from legacy_pick l join private.practice_pool(pg_temp.c('07')) p on p.question_id = l.question_id;
create temporary table legacy_choice on commit drop as
select q.question_id, q.ordinal, (r.payload ->> 'correctOption')::integer right_option,
  ((r.payload ->> 'correctOption')::integer + 1) % jsonb_array_length(r.payload -> 'options') wrong_option
from public.quiz_attempt_questions q join public.managed_content_revisions r on r.item_id = q.item_id
  and r.revision = q.content_revision where q.attempt_id = pg_temp.a(63);
grant select on legacy_choice to service_role;
set local role service_role;
select is(public.write_quiz_attempt(pg_temp.s(7), pg_temp.a(63), pg_temp.c('07'), 0, 'record', 0, 'in_progress',
  (select jsonb_agg(jsonb_build_object('question_id', question_id, 'ordinal', ordinal,
    'option_index', case when ordinal = 0 then right_option else wrong_option end)) from legacy_choice)) ->> 'status',
  'saved', 'an old tab still saves a legacy attempt younger than 24 hours');
select is(public.write_quiz_attempt(pg_temp.s(7), pg_temp.a(63), pg_temp.c('07'), 0, 'finish', 1, 'submitted', '[]') ->> 'status',
  'saved', 'and finishes it');
reset role;
select is((select jsonb_build_object('status', status, 'score', score) from public.quiz_attempts where id = pg_temp.a(63)),
  '{"status":"submitted","score":1}'::jsonb, 'its stored score is computed by the server: one right of two');

-- 14. Signed out -----------------------------------------------------------------------------------------------------
delete from auth.sessions where id = pg_temp.s(3);
set local role service_role;
select is(public.practice_state(pg_temp.s(3), pg_temp.c('08')), '{"state":"signed-out"}'::jsonb,
  'a removed session is signed out');
select is(public.practice_save(pg_temp.s(3), pg_temp.a(4), pg_temp.t(1), 1, 0, '{}'), '{"state":"signed-out"}'::jsonb,
  'and cannot save');
reset role;

-- 15. A fresh start is judged on the wall clock, after its locks ------------------------------------------------------
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', pg_temp.u(8), 'authenticated', 'authenticated', 'practice-8@example.test',
  'x', now(), '{"provider":"email","providers":["email"]}', '{}', now(), now());
insert into auth.sessions (id, user_id, created_at, updated_at) values (pg_temp.s(8), pg_temp.u(8), now(), now());
-- Access fixtures use an actual Business Administration 200L First Semester selection.
update public.profiles set department_id='10000000-0000-4000-8000-000000000002',
  academic_level_id='20000000-0000-4000-8000-000000000002',academic_period_id='30000000-0000-4000-8000-000000000001'
  where id=pg_temp.u(8);
insert into public.entitlement_grants (user_id, source, starts_at, ends_at, ai_terms, created_by)
values (pg_temp.u(8), 'manual', now() - interval '1 day', clock_timestamp() + interval '1 second', 'none', 'test');
select pg_sleep(1.2);
select ok(not private.can_read_course_content(pg_temp.u(8), pg_temp.c('07')),
  'the content gate also uses the wall clock, never the expired transaction-start time');
set local role service_role;
select is(pg_temp.start(8, 70, '07'), '{"state":"locked"}'::jsonb,
  'but a start after it ended, on the wall clock, is locked');
reset role;
select is((select count(*)::integer from public.quiz_attempts where user_id = pg_temp.u(8)), 0, 'and creates nothing');
update auth.sessions set not_after = clock_timestamp() - interval '1 second' where id = pg_temp.s(1);
set local role service_role;
select is(pg_temp.start(1, 71, '08'), '{"state":"signed-out"}'::jsonb, 'a session that has ended starts nothing');
reset role;
update auth.sessions set not_after = null where id = pg_temp.s(1);

-- 16. Results stay the student's: reload after a lost response, after access ends, after the bank changes ----------
set local role service_role;
select is((select jsonb_build_object('state', r ->> 'state', 'id', r -> 'attempt' ->> 'id', 'score', r -> 'attempt' -> 'score')
  from (select public.practice_state(pg_temp.s(1), pg_temp.c('07')) r) x),
  jsonb_build_object('state', 'graded', 'id', pg_temp.a(11), 'score', 0),
  'with no open attempt, the course state is the most recent graded attempt, so a reload shows its result');
reset role;
update public.managed_content_items set published_revision = null where course_id = pg_temp.c('07') and kind = 'cbt_question';
set local role service_role;
insert into outcome values ('x1-late', public.practice_attempt(pg_temp.s(5), pg_temp.a(40)));
reset role;
select is((select jsonb_build_object('state', r ->> 'state', 'score', r -> 'attempt' -> 'result' -> 'score',
    'bank_size', r -> 'attempt' -> 'bank_size', 'questions', jsonb_array_length(r -> 'attempt' -> 'questions'),
    'keyed', (select count(*) from jsonb_array_elements(r -> 'attempt' -> 'questions') e
      where e ? 'correct_option' and e ->> 'prompt' <> ''))
  from (select pg_temp.o('x1-late') r) x),
  '{"state":"graded","score":2,"bank_size":149,"questions":0,"keyed":0}'::jsonb,
  'after access ended and the whole bank was unpublished, the owner keeps the score by id without a graded answer review, with the bank size at its start (149: one question was withdrawn in section 11)');
set local role service_role;
select is(public.practice_state(pg_temp.s(5), pg_temp.c('07')) -> 'attempt' ->> 'id', pg_temp.a(40)::text,
  'and the course state still leads to it');
select is(pg_temp.start(1, 72, '07') ->> 'state', 'unavailable', 'while a fresh start finds nothing to draw');
reset role;

select * from finish();
rollback;
