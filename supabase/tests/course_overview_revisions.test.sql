-- supabase/tests/course_overview_revisions.test.sql — The approved overview text (20261110090000) is published as each
-- overview's revision two through the managed-content history; a rerun changes nothing, an edited overview is refused
-- with nothing changed, and rollback brings back the text from before.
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

-- The study guides imported after this correction publish later overview revisions (revision three on the five revised
-- overviews that have a guide), and the owner content rule (20261122120000) publishes the revision after that on twelve
-- overviews and unpublishes three. The rule, then the guides, are rolled back here, inside this test's transaction, so
-- the overviews stand as this correction left them.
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
-- Every other guide; the copies and the two guide replacements of 30 Nov 2026 were rolled back above.
select is(private.study_guide(guide, 'rollback'), 'rolled-back', format('%s rolled back for this test', guide))
  from private.study_guides where guide not in ('study_guide_bua203', 'study_guide_lag_bua221', 'study_guide_lag_bua210', 'study_guide_fin101_replacement',
    'study_guide_fin_cm101_replacement', 'study_guide_gst112', 'study_guide_gst212') order by guide;

create function pg_temp.overview(p_slug text) returns uuid language sql as $$
  select i.id from public.managed_content_items i join public.courses c on c.id = i.course_id
    where c.content_key = p_slug and i.kind = 'course_overview' $$;
create function pg_temp.published(p_slug text) returns jsonb language sql as $$
  select r.payload from public.managed_content_items i
    join public.managed_content_revisions r on r.item_id = i.id and r.revision = i.published_revision
    where i.id = pg_temp.overview(p_slug) $$;
-- Everything the correction could touch: every overview's pointers and lock, and the history rows.
create function pg_temp.state() returns jsonb language sql as $$
  select jsonb_build_object(
    'items', (select jsonb_agg(jsonb_build_array(id, current_revision, approved_revision, published_revision, lock_version)
      order by id) from public.managed_content_items where kind = 'course_overview'),
    'revisions', (select count(*) from public.managed_content_revisions),
    'reviews', (select count(*) from public.managed_content_reviews),
    'publications', (select count(*) from public.managed_content_publications)) $$;
-- A rolled-back later layer's overview revision stays the current revision, as the history keeps it; that is not a
-- draft. Five of the revised overviews have a guide: GST 111, ACC-CM201, BUA 201, BUA 205 and ENT 211; the guide wrote
-- their revision three and the owner content rule their revision four. The rule wrote revision three of six more:
-- GST 112, BUA 202, BUA 204, GST 212, BUA 216 and BUA 218.
create function pg_temp.current(p_slug text) returns integer language sql as $$
  -- Current revisions retained by the calculations update of 20 Dec 2026, then by the 8 Dec handoff.
  select case when p_slug = 'financial-accounting-1' then 5
    when p_slug = 'financial-management' then 2
    when p_slug = 'financial-management-fin-cm313' then 2
    when p_slug = 'introduction-financial-accounting-1' then 2
    when p_slug = 'introduction-finance' then 3
    when p_slug = 'statistics-2' then 3
    when p_slug = 'econometrics-finance' then 2
    when p_slug = 'introduction-taxation-1' then 2
    when p_slug = 'business-taxation-1' then 2
    when p_slug = 'mathematical-statistics-actuarial-science' then 2
    when p_slug = 'introductory-actuarial-finance' then 2
    when p_slug = 'principles-finance' then 2
    when p_slug = 'financial-planning-control' then 2
    when p_slug = 'applications-computer-finance' then 3
    when p_slug = 'principles-economics-1' then 3
    when p_slug = 'introduction-macroeconomics' then 2
    when p_slug = 'production-operation-management' then 2
    when p_slug = 'introduction-computer' then 2
    when p_slug = 'entrepreneurship-finance' then 3
    when p_slug = 'mathematics-business' then 2
    when p_slug = 'business-statistics-1' then 2
    when p_slug = 'business-statistics-2' then 2
    when p_slug = 'business-statistics' then 3
    when p_slug = 'business-mathematics' then 3
    when p_slug = 'corporate-governance-accounting-ethics' then 3
    when p_slug = 'economics-insurance' then 3
    when p_slug = 'e-commerce' then 2
    when p_slug = 'business-start-up' then 2
    when p_slug = 'structure-nigerian-economy' then 2
    when p_slug = 'introduction-human-resource-management' then 2
    when p_slug = 'human-resource-planning-administration' then 2
    when p_slug = 'trade-unions-employers-associations' then 2
    when p_slug = 'public-sector-human-resource-management' then 2
    when p_slug = 'law-banking' then 2
    when p_slug = 'financial-systems-nigeria' then 3
    when p_slug = 'management-financial-institutions' then 3
    when p_slug = 'law-tort' then 4
    when p_slug = 'life-assurance' then 3
    when p_slug = 'insurance-broking' then 3
    when p_slug = 'introduction-insurance' then 2
    when p_slug = 'property-pecuniary-insurance-1' then 3
    when p_slug = 'liability-insurance' then 2
    when p_slug = 'motor-insurance' then 2
    when p_slug = 'labour-history' then 3
    when p_slug = 'elements-labour-management-relations' then 2
    when p_slug = 'foundation-employment-relations' then 2
    when p_slug = 'international-labour-institutions' then 3
    when p_slug = 'labour-administration-inspection' then 2
    when p_slug = 'monetary-fiscal-policies' then 2
    when p_slug = 'introduction-procurement-1' then 2
    when p_slug = 'procurement-planning-budgeting' then 2
    when p_slug = 'project-quality-management-procurement' then 2
    when p_slug = 'constitutional-law-1' then 2
    when p_slug = 'legal-methods-1' then 3
    when p_slug = 'nigeria-legal-system-1' then 2
    when p_slug = 'business-law-1-mercantile-law' then 3
    when p_slug = 'use-of-english' then 5
    when p_slug in ('nigerian-peoples-and-culture', 'philosophy-logic-human-existence') then 4
    when p_slug in ('use-of-english', 'financial-accounting-1', 'principles-business-administration',
    'leadership-governance', 'entrepreneurship-innovation') then 4
    when p_slug in ('nigerian-peoples-and-culture', 'principles-business-administration-2', 'quantitative-analysis-management',
      'philosophy-logic-human-existence', 'introduction-financial-management', 'bua218') then 3
    -- BUA 221's overview keeps the final pack's rolled-back revision (LAG-BUA221's home page, 20261130140000) as its current one.
    when p_slug = 'consumer-behaviour' then 3 else 2 end $$;
select is((select jsonb_build_array(i.current_revision, r.authored_by) from public.managed_content_items i
    join public.managed_content_revisions r on r.item_id = i.id and r.revision = i.current_revision
    where i.id = pg_temp.overview('use-of-english')), '[5, "00000000-0000-4000-8000-000000000062"]'::jsonb,
  'GST111 keeps the rolled-back 8 Dec overview revision as its current one');
select is((select authored_by from public.managed_content_revisions where item_id = pg_temp.overview('use-of-english')
    and revision = 3), '00000000-0000-4000-8000-000000000045'::uuid, 'with the rolled-back guide revision before it');
create temporary table revised (slug text primary key) on commit drop;
insert into revised values ('introduction-financial-management'), ('quantitative-analysis-management'),
  ('principles-business-administration-2'), ('use-of-english'), ('leadership-governance'), ('entrepreneurship-innovation'),
  ('financial-accounting-1'), ('bua218'), ('philosophy-logic-human-existence'), ('nigerian-peoples-and-culture'),
  ('consumer-behaviour'), ('principles-business-administration'), ('business-statistics'), ('business-mathematics');

-- ---------------------------------------------------------------------------
-- After the migrations: each revised overview publishes revision two, reviewed and published by the correction.
-- ---------------------------------------------------------------------------
select is((select count(*)::int from revised r join public.managed_content_items i on i.id = pg_temp.overview(r.slug)
    where i.current_revision = pg_temp.current(r.slug) and i.approved_revision = 2 and i.published_revision = 2), 14,
  'the 14 revised overviews publish revision two');
select is((select count(*)::int from public.managed_content_revisions where authored_by = '00000000-0000-4000-8000-000000000044'),
  14, 'one new revision each, written by the correction');
select is((select count(*)::int from revised r join public.managed_content_publications p on p.item_id = pg_temp.overview(r.slug)
    where p.action = 'publish' and p.revision = 2 and p.previous_revision = 1
      and p.acted_by = '00000000-0000-4000-8000-000000000044'), 14, 'each publication records the revision it replaced');
select is((select count(*)::int from revised r join public.managed_content_reviews v on v.item_id = pg_temp.overview(r.slug)
    where v.revision = 2 and v.decision = 'approved' and v.reviewed_by = '00000000-0000-4000-8000-000000000044'), 14,
  'each new revision is approved before it is published');
select is((select published_revision from public.managed_content_items
    where id = pg_temp.overview('international-organisational-behaviour')), 1, 'an overview with no change keeps revision one');

select is(pg_temp.published('introduction-financial-management')->>'body',
  'A quantitative course in financial decision-making. The course progresses from the time value of money through investment appraisal (with certainty, risk, rationing, inflation, and tax), the cost of capital and leverage, working capital management, portfolio theory, dividend policy, and financial statement analysis, before moving into capital market instruments — bond valuation and the Capital Asset Pricing Model.',
  'BUA216: no workbook, no coverage claim, no stray fragment');
select is((select count(*)::int from unnest(array['introduction-financial-management', 'use-of-english',
    'leadership-governance', 'entrepreneurship-innovation']) slug where pg_temp.published(slug) ? 'topics'), 0,
  'BUA216, GST111, BUA205 and ENT211 have no syllabus list of their own');
select ok(not pg_temp.published('use-of-english') ? 'examFocus', 'GST111 has no exam focus list');
select is(pg_temp.published('use-of-english')->>'body',
  'Communication skills course covering listening, the sounds of English, stress and intonation, reading and comprehension, writing, grammar, vocabulary, and using the library and information sources.',
  'GST111 body names its topics, with no applicability sentence');
select is(jsonb_array_length(pg_temp.published('quantitative-analysis-management')->'topics'), 7, 'BUA204 has no Week 8 row');
select is((select count(*)::int from jsonb_array_elements(pg_temp.published('quantitative-analysis-management')->'formulaSheet') f
    where f.value->>'example' ~ 'N[0-9]'), 0, 'BUA204 examples write naira with ₦');
select is((select jsonb_agg(f.value->'formula') from jsonb_array_elements(pg_temp.published('quantitative-analysis-management')->'formulaSheet') f),
  (select jsonb_agg(f.value->'formula') from jsonb_array_elements((select payload from public.managed_content_revisions
    where item_id = pg_temp.overview('quantitative-analysis-management') and revision = 1)->'formulaSheet') f),
  'no formula text changed');

select ok(not has_function_privilege(r, 'private.course_overview_revisions(text)', 'execute'),
    format('%s cannot run the correction', r))
  from unnest(array['anon', 'authenticated', 'service_role']) r;

-- ---------------------------------------------------------------------------
-- A rerun changes nothing.
-- ---------------------------------------------------------------------------
create temporary table applied on commit drop as select pg_temp.state() state;
select is(private.course_overview_revisions('apply'), 'unchanged', 'apply again: unchanged');
select is(pg_temp.state(), (select state from applied), 'the rerun changed nothing');

-- An overview edited after the correction is refused by rollback, with nothing changed.
savepoint edited_after;
-- Revision four: the owner content rule's rolled-back revision three is kept in the history.
insert into public.managed_content_revisions (item_id, revision, payload, authored_by)
  select pg_temp.overview('introduction-financial-management'), 4,
    jsonb_set(pg_temp.published('introduction-financial-management'), '{body}', '"Operator draft"'),
    '11111111-1111-4111-8111-111111111111';
update public.managed_content_items set current_revision = 4, lock_version = lock_version + 1
  where id = pg_temp.overview('introduction-financial-management');
create temporary table edited on commit drop as select pg_temp.state() state;
select throws_ok($$select private.course_overview_revisions('rollback')$$, 'P0001',
  'Course overview introduction-financial-management: the published text is not the text this correction published',
  'rollback refuses an overview with a later edit');
select is(pg_temp.state(), (select state from edited), 'the refused rollback changed nothing');
rollback to savepoint edited_after;

-- ---------------------------------------------------------------------------
-- Rollback brings back the text from before, through the same history.
-- ---------------------------------------------------------------------------
select is(private.course_overview_revisions('rollback'), 'rolled-back', 'rollback runs');
select is((select count(*)::int from revised r join public.managed_content_items i on i.id = pg_temp.overview(r.slug)
    join public.managed_content_revisions v on v.item_id = i.id and v.revision = i.published_revision
    where i.published_revision = 1 and i.approved_revision = 1 and v.authored_by = '00000000-0000-4000-8000-000000000042'),
  14, 'every revised overview publishes its seeded revision one again');
select ok(pg_temp.published('introduction-financial-management')->>'body' like '%Fin 101 introduction to finance.',
  'BUA216 has its text from before');
select is(jsonb_array_length(pg_temp.published('use-of-english')->'topics'), 5, 'GST111 has its syllabus list again');
select is(private.course_overview_revisions('rollback'), 'unchanged', 'rollback again: unchanged');

-- ---------------------------------------------------------------------------
-- Apply refuses, changing nothing, when one overview no longer publishes the text it replaces.
-- ---------------------------------------------------------------------------
create temporary table rolled_back on commit drop as select pg_temp.state() state;

savepoint published_edit;
insert into public.managed_content_revisions (item_id, revision, payload, authored_by)
  select pg_temp.overview('quantitative-analysis-management'), 4,
    jsonb_set(pg_temp.published('quantitative-analysis-management'), '{body}', '"Operator text"'),
    '11111111-1111-4111-8111-111111111111';
update public.managed_content_items set current_revision = 4, approved_revision = 4, published_revision = 4,
  lock_version = lock_version + 3 where id = pg_temp.overview('quantitative-analysis-management');
create temporary table published_edit on commit drop as select pg_temp.state() state;
select throws_ok($$select private.course_overview_revisions('apply')$$, 'P0001',
  'Course overview quantitative-analysis-management: the published text is not the text this correction replaces',
  'apply refuses an overview whose published text was edited');
select is(pg_temp.state(), (select state from published_edit), 'the refused apply changed nothing');
select is(pg_temp.published('introduction-financial-management')->>'body' like '%Fin 101%', true,
  'no other overview was changed either');
rollback to savepoint published_edit;

savepoint draft_edit;
insert into public.managed_content_revisions (item_id, revision, payload, authored_by)
  select pg_temp.overview('use-of-english'), 6, jsonb_set(pg_temp.published('use-of-english'), '{body}', '"Draft"'),
    '11111111-1111-4111-8111-111111111111';
update public.managed_content_items set current_revision = 6, lock_version = lock_version + 1
  where id = pg_temp.overview('use-of-english');
create temporary table draft_edit on commit drop as select pg_temp.state() state;
select throws_ok($$select private.course_overview_revisions('apply')$$, 'P0001',
  'Course overview use-of-english: the published text is not the text this correction replaces',
  'apply refuses an overview with an unpublished edit');
select is(pg_temp.state(), (select state from draft_edit), 'the refused apply changed nothing');
rollback to savepoint draft_edit;

select is(pg_temp.state(), (select state from rolled_back), 'back to the rolled-back state');

-- ---------------------------------------------------------------------------
-- Apply after a rollback publishes the same revision two again; no revision is written twice.
-- ---------------------------------------------------------------------------
select is(private.course_overview_revisions('apply'), 'applied', 'apply after rollback');
select is((select count(*)::int from public.managed_content_revisions where authored_by = '00000000-0000-4000-8000-000000000044'),
  14, 'the revisions are reused');
select is((select count(*)::int from revised r join public.managed_content_items i on i.id = pg_temp.overview(r.slug)
    where i.current_revision = pg_temp.current(r.slug) and i.approved_revision = 2 and i.published_revision = 2), 14,
  'the 14 overviews publish revision two again');
select is((select jsonb_object_agg(r.slug, pg_temp.published(r.slug)) from revised r),
  (select jsonb_object_agg(r.slug, v.payload) from revised r join public.managed_content_revisions v
    on v.item_id = pg_temp.overview(r.slug) and v.revision = 2), 'with the same text');

select * from finish();
rollback;
