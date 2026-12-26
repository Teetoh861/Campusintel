-- supabase/tests/campus_bot_flashcards.test.sql — Make flashcards in Ask Campus Bot
-- (20261124100000_campus_bot_flashcards.sql): the shape a delivered set of flashcards must have; on a paid course, one
-- set of plan use per request (a delivered set ends the 48-hour standard refund, owner decision of 23 November 2026)
-- while a text reply stays a message; charging, settlement once, the kept reply and its retry, exactly as for any chat
-- reply; nothing recorded on a free course; a free pass counting each set as one of its messages; and the redefined
-- function's owner, security settings and grants. The provider is never called: each result is reported to
-- finish_campus_bot_chat as the server reports it. Everything rolls back.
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

-- These legacy behavior scenarios use their original scale; launch defaults are asserted in launch_batch_2.test.sql.
-- Keep the multi-request/overrun fixtures independent of later owner changes to live budgets.
update private.campus_bot_tiers set
  session_tokens=case tier when 'standard' then 350000 else 700000 end,
  week_tokens=case tier when 'standard' then 700000 else 1400000 end;
-- Pin the original feature-test reservation; launch_batch_2.test.sql covers the shipped 18000/1500 caps.
update private.campus_bot_request_caps set read_tokens_max=14000,written_tokens_max=800 where step='chat';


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

-- Helpers ------------------------------------------------------------------------------------------------------------
create function pg_temp.u(n integer) returns uuid language sql immutable
  as $$ select ('cf100000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.s(n integer) returns uuid language sql immutable
  as $$ select ('cf200000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.r(n integer) returns uuid language sql immutable
  as $$ select ('cf400000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
-- Course 08 is GST 111 (free, with a study guide).
create function pg_temp.c(n text) returns uuid language sql immutable
  as $$ select ('40000000-0000-4000-8000-0000000000' || n)::uuid $$;
create function pg_temp.course(p_key text) returns uuid language sql stable security definer set search_path = ''
  as $$ select id from public.courses where content_key = p_key $$;
create function pg_temp.nth(p_course uuid, p_n integer) returns uuid language sql stable security definer
  set search_path = '' as $$
  select i.id from public.managed_content_items i where i.course_id = p_course and i.kind = 'note'
    and i.published_revision is not null order by i.position nulls last, i.created_at, i.id offset p_n - 1 limit 1 $$;
create function pg_temp.student(n integer) returns void language sql as $$
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', pg_temp.u(n), 'authenticated', 'authenticated',
    'bot-flashcards-' || n || '@example.test', 'x', now(), '{"provider":"email","providers":["email"]}', '{}', now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (pg_temp.s(n), pg_temp.u(n), now(), now()) $$;
-- The free pass (counted, not metered).
create function pg_temp.pass(n integer) returns void language sql as $$
  insert into public.entitlement_grants (user_id, source, trial_policy, starts_at, ends_at, ai_terms, ai_units, created_by)
  values (pg_temp.u(n), 'trial', 'discovery', clock_timestamp() - interval '1 hour', clock_timestamp() + interval '2 days',
    'capped', 1, 'cf-test') $$;
-- The provider's usage report, as the server passes it on.
create function pg_temp.usage(p_input integer, p_output integer) returns jsonb language sql immutable as $$
  select jsonb_build_object('provider', 'anthropic', 'model', 'claude-haiku-5-5', 'inputTokens', p_input,
    'outputTokens', p_output, 'cacheReadInputTokens', 0, 'cacheCreationInputTokens', 0, 'estimatedCostUsd', 0.0008,
    'durationMs', 900) $$;
create function pg_temp.reply(p_result jsonb) returns uuid language sql immutable
  as $$ select (p_result ->> 'reply_id')::uuid $$;
create function pg_temp.chat(p_user integer, p_request integer, p_item uuid, p_course uuid) returns jsonb language sql as $$
  select public.begin_campus_bot_chat(pg_temp.s(p_user), pg_temp.r(p_request), p_course, p_item, true) $$;
-- A delivered set of n flashcards as the server reports it, and a set whose first card is replaced.
create function pg_temp.cards(n integer) returns jsonb language sql immutable as $$
  select jsonb_build_object('cards', coalesce(jsonb_agg(jsonb_build_object('term', 'Term ' || i,
    'meaning', 'What term ' || i || ' means in this topic''s notes.') order by i), '[]'::jsonb))
  from generate_series(1, n) i $$;
create function pg_temp.first_card(p_card jsonb) returns jsonb language sql immutable
  as $$ select jsonb_set(pg_temp.cards(4), '{cards,0}', p_card) $$;
-- A delivered text reply (20261123100000), marked, with its next check question and a memory trick.
create function pg_temp.marked() returns jsonb language sql immutable as $$
  select '{"text":"The answer is that a manager plans first.","in_notes":true,"verdict":"not-quite",
    "check":"What does a manager do before organising?","memory_trick":"Plan, then organise."}'::jsonb $$;
create function pg_temp.finish(p_user integer, p_started jsonb, p_reply jsonb, p_usage jsonb) returns jsonb
  language sql as $$ select public.finish_campus_bot_chat(pg_temp.u(p_user), pg_temp.reply(p_started),
    case when p_reply is null then 'failed' else 'answered' end, p_reply, p_usage) $$;
-- The shape check alone: an accepted shape reaches the lookup of an unknown reply and is not found; any other is
-- refused before anything is read.
create function pg_temp.kept_shape(p_reply jsonb) returns jsonb language sql as $$
  select public.finish_campus_bot_chat(pg_temp.u(1), gen_random_uuid(), 'answered', p_reply, pg_temp.usage(6000, 600)) $$;
create temporary table outcome (step text primary key, result jsonb) on commit drop;
create temporary table fixture (name text primary key, id uuid) on commit drop;
grant all on outcome, fixture to service_role;
create function pg_temp.o(p_step text) returns jsonb language sql stable
  as $$ select result from outcome where step = p_step $$;
create function pg_temp.f(p_name text) returns uuid language sql stable as $$ select id from fixture where name = p_name $$;
insert into fixture values ('bua', pg_temp.course('principles-business-administration'));
insert into fixture values ('bua-1', pg_temp.nth(pg_temp.f('bua'), 1)), ('gst-1', pg_temp.nth(pg_temp.c('08'), 1));

-- 1. The shape of a delivered set of flashcards ------------------------------------------------------------------------
set local role service_role;
select is(pg_temp.kept_shape(pg_temp.cards(4)), '{"state":"not-found"}'::jsonb, '4 cards are accepted');
select is(pg_temp.kept_shape(pg_temp.cards(10)), '{"state":"not-found"}'::jsonb, 'and 10');
select is(pg_temp.kept_shape(pg_temp.first_card(jsonb_build_object('term', repeat('t', 80), 'meaning', repeat('m', 200)))),
  '{"state":"not-found"}'::jsonb, 'a term of 80 characters and a meaning of 200');
-- Both text shapes are still accepted.
select is(pg_temp.kept_shape(pg_temp.marked()), '{"state":"not-found"}'::jsonb, 'a marked text reply is still accepted');
select is(pg_temp.kept_shape('{"text":"Your notes say so.","in_notes":true}'::jsonb), '{"state":"not-found"}'::jsonb,
  'and the old text shape ({text, in_notes})');
select throws_ok(format('select pg_temp.kept_shape(%L::jsonb)', r.reply), '22023', 'Invalid chat result', r.why)
  from (values
    (pg_temp.cards(3), '3 cards are refused'),
    (pg_temp.cards(11), 'as are 11'),
    (pg_temp.cards(0), 'and none'),
    (pg_temp.cards(4) || '{"extra":1}', 'a set with another key'),
    (pg_temp.first_card('{"term":"Planning","meaning":"Deciding in advance what to do.","hint":"P"}'),
      'a card with another key'),
    (pg_temp.first_card('{"term":"Planning"}'), 'a card without its meaning'),
    (pg_temp.first_card('{"meaning":"Deciding in advance what to do."}'), 'a card without its term'),
    (pg_temp.first_card('{"term":"","meaning":"Deciding in advance what to do."}'), 'an empty term'),
    (pg_temp.first_card('{"term":"   ","meaning":"Deciding in advance what to do."}'), 'a blank term'),
    (pg_temp.first_card('{"term":"Planning","meaning":"  "}'), 'a blank meaning'),
    (pg_temp.first_card(jsonb_build_object('term', repeat('t', 81), 'meaning', 'Deciding in advance what to do.')),
      'a term over 80 characters'),
    (pg_temp.first_card(jsonb_build_object('term', 'Planning', 'meaning', repeat('m', 201))), 'a meaning over 200'),
    (pg_temp.first_card('{"term":42,"meaning":"Deciding in advance what to do."}'), 'a term that is not text'),
    (pg_temp.first_card('{"term":"Planning","meaning":["Deciding"]}'), 'a meaning that is not text'),
    (pg_temp.first_card('"Planning"'), 'a card that is not an object'),
    ('{"cards":{"term":"Planning","meaning":"Deciding in advance what to do."}}'::jsonb, 'cards that are not a list'),
    ('{"cards":null}'::jsonb, 'or null'),
    (pg_temp.marked() || pg_temp.cards(4), 'a reply mixing a marked text reply and cards'),
    ('{"text":"Your notes say so.","in_notes":true}'::jsonb || pg_temp.cards(4), 'or the old text shape and cards')
  ) as r(reply, why);
reset role;

-- 2. A paid course: plan use for refunds, charging, settling once, the kept set and its retry -----------------------
-- Student 1 buys Standard for BUA 200 (the running First Semester began 100 days ago), as in
-- campus_bot_explain_ask.test.sql.
delete from private.academic_term_extensions;
delete from private.academic_terms where session_label <> '2026/2027';
update private.academic_terms set resumes_on = (now() at time zone 'Africa/Lagos')::date - 100;
select pg_temp.student(1);
update public.profiles set first_name = 'Ada', department_id = '10000000-0000-4000-8000-000000000002',
  academic_level_id = '20000000-0000-4000-8000-000000000002', academic_period_id = '30000000-0000-4000-8000-000000000001'
  where id = pg_temp.u(1);
select public.admin_set_sales_open(true, 'Ops', 'flashcards test');
create temporary table o1 on commit drop as select (public.create_payment_order(pg_temp.s(1), 'standard_semester',
    (select revision from public.profiles where id = pg_temp.u(1)), gen_random_uuid(), '/access', 'fake')
  -> 'order' ->> 'id')::uuid as id;
select public.attach_payment_checkout(id, 'fake', 'chk_' || replace(id::text, '-', ''),
  'https://checkout.example.test/c/' || id, clock_timestamp() + interval '1 hour') from o1;
select public.fulfil_payment(id, 'fake', 'ch_' || replace(id::text, '-', ''), 'succeeded', 400000, 'NGN', 'card',
  clock_timestamp(), 'webhook', 'test') from o1;
select public.admin_set_campus_bot_feature('ask', true, 'Ops', 'flashcards test');
set local role service_role;
-- Make flashcards (request 1), then a text reply (request 2).
insert into outcome values ('cards', pg_temp.chat(1, 1, pg_temp.f('bua-1'), pg_temp.f('bua')));
insert into outcome values ('cards-done', pg_temp.finish(1, pg_temp.o('cards'), pg_temp.cards(8), pg_temp.usage(6000, 600)));
insert into outcome values ('cards-again', pg_temp.finish(1, pg_temp.o('cards'), pg_temp.cards(8), pg_temp.usage(6000, 600)));
insert into outcome values ('cards-retry', pg_temp.chat(1, 1, pg_temp.f('bua-1'), pg_temp.f('bua')));
insert into outcome values ('text', pg_temp.chat(1, 2, pg_temp.f('bua-1'), pg_temp.f('bua')));
insert into outcome values ('text-done', pg_temp.finish(1, pg_temp.o('text'), pg_temp.marked(), pg_temp.usage(6000, 350)));
reset role;
select is(jsonb_build_array(pg_temp.o('cards') ->> 'state', pg_temp.o('cards-done'), pg_temp.o('text') ->> 'state',
    pg_temp.o('text-done')),
  '["started",{"state":"finished","outcome":"answered"},"started",{"state":"finished","outcome":"answered"}]'::jsonb,
  'a paid student makes flashcards on a topic of a paid course, then asks a question');
select is((select jsonb_agg(jsonb_build_array(kind, ref, course_id) order by ref) from private.plan_use_events
    where user_id = pg_temp.u(1)),
  jsonb_build_array(jsonb_build_array('campus-bot-message', 'chat:' || pg_temp.r(2), pg_temp.f('bua')),
    jsonb_build_array('campus-bot-reply', 'flashcards:' || pg_temp.r(1), pg_temp.f('bua'))),
  'the flashcards are one Campus Bot set (flashcards:<request id>) and no message; the text reply is still a message');
select is((select u.occurred_at = r.reserved_at from private.plan_use_events u
    join private.campus_bot_replies r on r.user_id = u.user_id and r.request_id = pg_temp.r(1)
    where u.user_id = pg_temp.u(1) and u.kind = 'campus-bot-reply'), true, 'dated when the flashcards were asked for');
select is(pg_temp.o('cards-again'), '{"state":"already-finished"}'::jsonb, 'a second settlement finds the set settled');
select is((select count(*)::integer from private.plan_use_events where user_id = pg_temp.u(1)
  and ref = 'flashcards:' || pg_temp.r(1)), 1, 'and records nothing twice');
select is((select jsonb_agg(jsonb_build_array(request_id, state, reserved_tokens, charged_tokens) order by request_id)
    from private.campus_bot_replies where user_id = pg_temp.u(1)),
  jsonb_build_array(jsonb_build_array(pg_temp.r(1), 'consumed', 18000, 9000),
    jsonb_build_array(pg_temp.r(2), 'consumed', 18000, 7750)),
  'charging is unchanged: each reserved at the chat step''s caps, (14,000 + 5 x 800) x 1, and charged '
    || '(read + 5 x written) x 1 from the provider''s report');
select is((select bool_and(charged_tokens = least(reserved_tokens, (read_tokens + written_token_weight * written_tokens)
    * price_weight)) from private.campus_bot_replies where user_id = pg_temp.u(1)), true,
  'by the same rule for flashcards as for a text reply');
select is((select reply from private.campus_bot_replies where request_id = pg_temp.r(1)), pg_temp.cards(8),
  'the set is kept exactly as reported');
select ok((select reply_expires_at between clock_timestamp() + interval '9 minutes' and clock_timestamp() + interval '10 minutes'
  from private.campus_bot_replies where request_id = pg_temp.r(1)), 'for ten minutes, as any chat reply');
select is(pg_temp.o('cards-retry'), jsonb_build_object('state', 'answered', 'reply', pg_temp.cards(8)),
  'a retry of the same request gets the kept cards');
select is((select count(*)::integer from private.campus_bot_replies where user_id = pg_temp.u(1)
  and request_id = pg_temp.r(1)), 1, 'free: nothing new is reserved');
select is((select jsonb_build_array(e -> 'standard_allowed', e -> 'standard_refused', e -> 'counts' -> 'campus_bot_sets',
    e -> 'counts' -> 'campus_bot_messages', e -> 'allowed' -> 'campus_bot_sets')
    from (select public.refund_eligibility((select id from o1), null, clock_timestamp()) e) x),
  '[false, ["campus-bot"], 1, 1, 0]'::jsonb,
  'the refund check counts the flashcards as one set, which ends the standard refund (reason campus-bot)');

-- 3. Nothing delivered is nothing recorded, and the same request may be tried again ----------------------------------
set local role service_role;
insert into outcome values ('few', pg_temp.chat(1, 3, pg_temp.f('bua-1'), pg_temp.f('bua')));
insert into outcome values ('few-failed', pg_temp.finish(1, pg_temp.o('few'), null, pg_temp.usage(6000, 300)));
insert into outcome values ('few-retry', pg_temp.chat(1, 3, pg_temp.f('bua-1'), pg_temp.f('bua')));
insert into outcome values ('few-retry-failed', pg_temp.finish(1, pg_temp.o('few-retry'), null, null));
reset role;
select is(pg_temp.o('few-failed'), '{"state":"finished","outcome":"failed"}'::jsonb, 'flashcards that failed');
select is((select jsonb_build_array(state, charged_tokens, reply) from private.campus_bot_replies
    where id = pg_temp.reply(pg_temp.o('few'))), '["released",0,null]'::jsonb, 'are neither charged nor kept');
select is((select count(*)::integer from private.plan_use_events where ref = 'flashcards:' || pg_temp.r(3)), 0,
  'nor recorded as plan use');
select is(pg_temp.o('few-retry') ->> 'state', 'started', 'and Try again with the same request is admitted again');

-- 4. A free course records nothing --------------------------------------------------------------------------------------
set local role service_role;
insert into outcome values ('gst', pg_temp.chat(1, 4, pg_temp.f('gst-1'), pg_temp.c('08')));
insert into outcome values ('gst-done', pg_temp.finish(1, pg_temp.o('gst'), pg_temp.cards(6), pg_temp.usage(6000, 500)));
reset role;
select is(pg_temp.o('gst-done'), '{"state":"finished","outcome":"answered"}'::jsonb,
  'flashcards on GST 111, a free course, are delivered');
select is((select count(*)::integer from private.plan_use_events where ref = 'flashcards:' || pg_temp.r(4)), 0,
  'and, as for any use of a free course, recorded as nothing');

-- 5. A free pass: each set is one of its messages -----------------------------------------------------------------------
select pg_temp.student(2);
select pg_temp.pass(2);
set local role service_role;
insert into outcome values ('pass-messages-1', public.admin_set_campus_bot_reply_limits(null, 1, null, null, null, 'Ops',
  'flashcards pass test'));
insert into outcome values ('pass-cards', pg_temp.chat(2, 5, pg_temp.f('gst-1'), pg_temp.c('08')));
insert into outcome values ('pass-cards-done', pg_temp.finish(2, pg_temp.o('pass-cards'), pg_temp.cards(5),
  pg_temp.usage(6000, 400)));
insert into outcome values ('pass-next', pg_temp.chat(2, 6, pg_temp.f('gst-1'), pg_temp.c('08')));
insert into outcome values ('pass-messages-10', public.admin_set_campus_bot_reply_limits(null, 10, null, null, null, 'Ops',
  'restore'));
reset role;
select is(pg_temp.o('pass-cards-done'), '{"state":"finished","outcome":"answered"}'::jsonb,
  'a free pass student makes flashcards');
select is((select jsonb_build_array(funding_source, state, charged_tokens) from private.campus_bot_replies
    where id = pg_temp.reply(pg_temp.o('pass-cards'))), '["trial","consumed",null]'::jsonb, 'counted on the pass, not metered');
select is(pg_temp.o('pass-next'), '{"state":"pass-limit"}'::jsonb, 'as one of its messages: with one allowed, the next stops');

-- 6. The redefined function -----------------------------------------------------------------------------------------------
select is((select jsonb_build_array(p.proowner = b.proowner, p.prosecdef, p.proconfig, p.provolatile)
    from pg_proc p, pg_proc b where p.oid = 'public.finish_campus_bot_chat(uuid,uuid,text,jsonb,jsonb)'::regprocedure
      and b.oid = 'public.begin_campus_bot_chat(uuid,uuid,uuid,uuid,boolean)'::regprocedure),
  '[true,true,["search_path=\"\""],"v"]'::jsonb,
  'the redefined function keeps its owner (that of the chat functions beside it) and security settings');
select ok(has_function_privilege('service_role', 'public.finish_campus_bot_chat(uuid,uuid,text,jsonb,jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'public.finish_campus_bot_chat(uuid,uuid,text,jsonb,jsonb)', 'execute')
  and not has_function_privilege('anon', 'public.finish_campus_bot_chat(uuid,uuid,text,jsonb,jsonb)', 'execute'),
  'and its grants: the service role only');

select * from finish();
rollback;
