-- Payments part 2b: Campus Bot token limits and paid AI. Paid and Early Access funding by tokens with live tier limits,
-- the bound term, windows stored when they open, worst-case admission, charging from the provider's report for
-- delivered sets only, refills, the platform reserve, undelivered tries, late sets kept, no free pass after a paid
-- grant, the open free-pass exam kept, plan use from the read paths, the student's usage read and the boundary.
-- The provider is never called. Everything rolls back.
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

-- The running First Semester began 100 days ago (it ends in about three weeks); nothing else is in the calendar.
delete from private.academic_term_extensions;
delete from private.academic_terms where session_label <> '2026/2027';
update private.academic_terms set resumes_on = (now() at time zone 'Africa/Lagos')::date - 100;

create function pg_temp.u(n int) returns uuid language sql immutable as
  $$select ('b8100000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid$$;
create function pg_temp.s(n int) returns uuid language sql immutable as
  $$select ('b8200000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid$$;
create function pg_temp.c(code text) returns uuid language sql stable security definer as
  $$select id from public.institutional_courses where course_code=code limit 1$$;
create function pg_temp.r(code text) returns uuid language sql stable security definer as
  $$select repository_course_id from public.institutional_courses where course_code=code limit 1$$;
create function pg_temp.student(n int, email text default null) returns void language plpgsql as $$begin
  insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,
    raw_user_meta_data,created_at,updated_at) values('00000000-0000-0000-0000-000000000000',pg_temp.u(n),
    'authenticated','authenticated',coalesce(email,'bot-'||n||'@example.test'),'fixture-only',now(),'{}','{}',now(),now());
  insert into auth.sessions(id,user_id,created_at,updated_at) values(pg_temp.s(n),pg_temp.u(n),now(),now());
  update public.profiles set first_name='Ada',department_id='10000000-0000-4000-8000-000000000002',
    academic_level_id='20000000-0000-4000-8000-000000000002',academic_period_id='30000000-0000-4000-8000-000000000001'
    where id=pg_temp.u(n);
end$$;
-- A paid plan through part 1: order, checkout, verified payment.
create function pg_temp.paid(n int, plan text default 'standard_semester') returns uuid language plpgsql as $$
declare o uuid;
begin
  o := (public.create_payment_order(pg_temp.s(n),plan,(select revision from public.profiles where id=pg_temp.u(n)),
    gen_random_uuid(),'/access','fake')->'order'->>'id')::uuid;
  perform public.attach_payment_checkout(o,'fake','chk_'||replace(o::text,'-',''),'https://checkout.example.test/c/'||o,
    clock_timestamp()+interval '1 hour');
  perform public.fulfil_payment(o,'fake','ch_'||replace(o::text,'-',''),'succeeded',
    case plan when 'standard_session' then 700000 when 'plus_semester' then 600000 when 'plus_session' then 1100000
      else 400000 end,'NGN','card',clock_timestamp(),'webhook','test');
  return o;
end$$;
create function pg_temp.early(n int) returns void language sql as $$
  insert into public.entitlement_grants(user_id,source,starts_at,ends_at,ai_terms,ai_units,created_by)
    values(pg_temp.u(n),'early_access',clock_timestamp()-interval '1 day',clock_timestamp()+interval '20 days','uncapped',
      null,'bot-test')$$;
-- A settled notes document through the A2 path: reservation, Storage object, extraction claim, settlement.
create function pg_temp.doc(n int, code text default 'BUA201') returns uuid language plpgsql as $$
declare r jsonb; d uuid; claim uuid;
begin
  r := public.create_ai_practice_document(pg_temp.s(n),pg_temp.c(code),'notes.txt','text/plain',10,
    array['trial','early_access','paid']);
  if r->>'status' <> 'created' then raise exception 'document not created: %', r; end if;
  d := (r->>'document_id')::uuid;
  insert into storage.objects(bucket_id,name) values('ai-practice-uploads',r->>'storage_path');
  claim := (public.claim_ai_practice_extraction(pg_temp.s(n),d)->>'claim_id')::uuid;
  perform public.settle_ai_practice_document(pg_temp.s(n),d,claim,null,'ready notes',
    encode(sha256(convert_to('ready notes','UTF8')),'hex'),2);
  return d;
end$$;
create function pg_temp.begin(n int, d uuid, req uuid default gen_random_uuid()) returns jsonb language sql as
  $$select public.begin_ai_practice_generation(pg_temp.s(n),req,d,array['trial','early_access','paid'])$$;
create function pg_temp.gen(j jsonb) returns uuid language sql immutable as $$select (j->>'generation_id')::uuid$$;
create function pg_temp.set() returns jsonb language sql immutable as
  $$select '{"formatVersion":1,"origin":"ai-generated","visibility":"personal","verification":"unverified","questions":[{"id":"q1"}]}'::jsonb$$;
-- 15,000 input + 1,000 cache read + 500 cache write = 16,500 read; 4,000 written: (16,500 + 5 x 4,000) x 1 = 36,500.
create function pg_temp.usage(input int default 15000, output int default 4000) returns jsonb language sql immutable as
  $$select jsonb_build_object('provider','anthropic','model','claude-haiku-5-5','inputTokens',input,'outputTokens',output,
    'cacheReadInputTokens',1000,'cacheCreationInputTokens',500)$$;
create function pg_temp.finish(n int, g uuid, status text default 'generated', usage jsonb default pg_temp.usage())
  returns jsonb language sql as
  $$select public.finish_ai_practice_generation(pg_temp.u(n),g,status,case when status='generated' then null else 'test' end,
    case when status='generated' then pg_temp.set() end,usage)$$;
create function pg_temp.event(g uuid) returns public.ai_usage_events language sql stable as
  $$select e.* from public.ai_usage_events e join public.ai_practice_generations g2 on g2.usage_event_id=e.id where g2.id=g$$;
-- The student's own usage read, through their session.
create function pg_temp.usage_of(n int) returns jsonb language plpgsql as $$
declare v jsonb;
begin
  perform set_config('request.jwt.claims',json_build_object('sub',pg_temp.u(n),'session_id',pg_temp.s(n),
    'role','authenticated')::text,true);
  set local role authenticated;
  v := public.get_my_campus_bot_usage();
  reset role;
  return v;
end$$;
grant execute on function pg_temp.usage_of(int) to authenticated;
create function pg_temp.hash(n int) returns jsonb language sql as
  $$select jsonb_build_array(jsonb_build_object('version',999,'hash',left(repeat(to_hex(n),64),64),'check',repeat('f',64)))$$;

select public.admin_set_sales_open(true,'Ops','2b test');

-- ---------------------------------------------------------------------------
-- Settings, and the retired per-semester set count.
-- ---------------------------------------------------------------------------
select is((select jsonb_build_array(writing_model,check_model,check_enabled) from private.campus_bot_settings),
  '["haiku","sonnet",false]','Haiku writes; Sonnet checks topic sets on calculation courses only (20261117110000)');
select is((select jsonb_build_array(global_daily_generations,paid_daily_reserve,undelivered_per_day) from private.ai_practice_policy),
  '[2000,150,10]','platform: 2,000 newly written sets a day, 150 kept for paying students, 10 undelivered tries a day');
select is((select provider_model from private.campus_bot_models where model='haiku'),'claude-haiku-5-5','each model names its provider id');
select is((select count(*)::int from private.plan_catalogue where ai_sets_per_term<>0),0,'no plan carries a per-semester set count');
select is((select set_max from private.campus_bot_writing(5)),60000::bigint,
  'a Haiku set costs at most (20,000 + 5 x 8,000) x 1 = 60,000');

-- ---------------------------------------------------------------------------
-- A paid Standard student: tokens, live limits, windows stored when they open.
-- ---------------------------------------------------------------------------
select pg_temp.student(20);
create temporary table o20 as select pg_temp.paid(20) id;
select is((select ai_sets from private.payment_orders where id=(select id from o20)),0,'a new order stores no set count');
select is((select jsonb_build_array(source,tier,session_hours,session_tokens,week_days,week_tokens)
  from private.campus_bot_plan(pg_temp.u(20),clock_timestamp(),array['paid','early_access'])),
  '["paid","standard",5,350000,7,700000]','paid Standard funds by tokens with the tier''s limits');
select is((select jsonb_build_array(a->>'mode',a->'total',a->>'source') from
  (select private.ai_allowance_admission(pg_temp.u(20),array['trial','early_access','paid']) a) x),
  '["tokens",null,"paid"]','no set count for a paid plan');
create temporary table d20 as select pg_temp.doc(20) id;
create temporary table g20 as select pg_temp.begin(20,(select id from d20)) j;
select is((select jsonb_build_array(j->>'state',j->>'model',j->'max_output_tokens') from g20),
  '["started","claude-haiku-5-5",8000]','admitted with the model and written-token cap it must use');
select is((select jsonb_build_array(funding_source,reserved_tokens,state) from pg_temp.event((select pg_temp.gen(j) from g20)) e),
  '["paid",60000,"reserved"]','the worst-case cost is reserved against paid funding');
select is((select count(*)::int from private.campus_bot_windows where user_id=pg_temp.u(20)),2,'the first request opens both windows');
select is((select j->>'reservation_seconds' from g20),'300','the server receives the five-minute reservation lifetime');
select ok((select g.created_at=e.reserved_at and bool_and(w.starts_at=e.reserved_at)
  from public.ai_practice_generations g join public.ai_usage_events e on e.id=g.usage_event_id
  join private.campus_bot_windows w on w.id in (e.session_window_id,e.week_window_id)
  where g.id=(select pg_temp.gen(j) from g20) group by g.created_at,e.reserved_at),
  'generation, usage and both new windows share the admission clock');
select ok((select reserved_at>now() from pg_temp.event((select pg_temp.gen(j) from g20))),
  'admission is stamped after the transaction started');
select throws_ok($$update private.ai_practice_policy set reservation_minutes=4$$,'23514',null,
  'the database refuses a reservation shorter than the live-server lifetime');

select ok((select bool_and(case kind when 'session' then ends_at=starts_at+interval '5 hours' else ends_at=starts_at+interval '7 days' end)
  from private.campus_bot_windows where user_id=pg_temp.u(20)),'each window''s end is stored: 5 hours and a rolling 7 days');
select is((select jsonb_build_array(model,provider_model,price_weight,written_token_weight,read_tokens_max,written_tokens_max)
  from private.campus_bot_requests where generation_id=(select pg_temp.gen(j) from g20)),
  '["haiku","claude-haiku-5-5",1,5,20000,8000]','the request records the model and weights it will be charged at');
select is((select jsonb_build_array(v->'state',v->'tier',v->'session'->'in_flight',v->'session'->'left',v->'next_set_max',v->'can_start')
  from (select pg_temp.usage_of(20) v) x),'["tokens","standard",60000,290000,60000,true]',
  'the usage read shows the set in flight and what is left');
select is((select (v->'session'->>'resets_at')::timestamptz from (select pg_temp.usage_of(20) v) x),
  (select ends_at from private.campus_bot_windows where user_id=pg_temp.u(20) and kind='session'),'and when the session resets');
select is((pg_temp.begin(20,(select id from d20)))->>'state','busy','one generation in flight');
-- A weight changed mid-flight never changes what an admitted set is charged.
update private.campus_bot_models set price_weight=3 where model='haiku';
select is(pg_temp.finish(20,(select pg_temp.gen(j) from g20))->>'status','generated','the set is delivered');
update private.campus_bot_models set price_weight=1 where model='haiku';
select is((select jsonb_build_array(state,charged_tokens) from pg_temp.event((select pg_temp.gen(j) from g20)) e),
  '["consumed",36500]','charged from the provider''s report at the recorded weight: (16,500 + 5 x 4,000) x 1');
select is((select jsonb_build_array(read_tokens,written_tokens,charged_tokens) from private.campus_bot_requests
  where generation_id=(select pg_temp.gen(j) from g20)),'[16500,4000,36500]','every prompt token is read, cache included');
select is((select jsonb_build_array(v->'session'->'used',v->'session'->'in_flight',v->'session'->'left',v->'week'->'left')
  from (select pg_temp.usage_of(20) v) x),'[36500,0,313500,663500]','both windows show the charge');
select is((select count(*)::int from private.plan_use_events where order_id=(select id from o20) and kind='campus-bot-reply'),1,
  'a delivered set is plan use for refunds');
select is((select (e->'counts'->>'campus_bot_sets')::int from (select public.refund_eligibility((select id from o20),null,clock_timestamp()) e) x),1,
  'and refund_assessment sees it');

-- Failures, refusals and timeouts charge nothing.
create temporary table g20b as select pg_temp.begin(20,(select id from d20)) j;
select is(pg_temp.finish(20,(select pg_temp.gen(j) from g20b),'flagged_for_review')->>'status','flagged_for_review','a flagged result');
select is((select jsonb_build_array(state,charged_tokens) from pg_temp.event((select pg_temp.gen(j) from g20b)) e),
  '["released",0]','is released and charged 0');
create temporary table g20c as select pg_temp.begin(20,(select id from d20)) j;
select is(pg_temp.finish(20,(select pg_temp.gen(j) from g20c),'failed',null)->>'status','failed','a timeout (no usage report)');
select is((pg_temp.event((select pg_temp.gen(j) from g20c))).charged_tokens,0::bigint,'is charged 0');
select is((select v->'session'->'used' from (select pg_temp.usage_of(20) v) x),'36500','the windows are unchanged');

-- Limits are live from the tier: a team change applies at once; the stored reset time does not move.
update private.campus_bot_tiers set session_tokens=90000 where tier='standard';
create temporary table g20d as select pg_temp.begin(20,(select id from d20)) j;
select is((select j->>'state' from g20d),'session-limit','a set starts only if the session covers its worst case (53,500 left)');
select is((select (j->>'resets_at')::timestamptz from g20d),
  (select ends_at from private.campus_bot_windows where user_id=pg_temp.u(20) and kind='session'),'with the session''s reset time');
update private.campus_bot_tiers set session_tokens=350000, week_tokens=90000 where tier='standard';
select is((pg_temp.begin(20,(select id from d20)))->>'state','week-limit','and only if the week covers it');
update private.campus_bot_tiers set week_tokens=700000, session_hours=1 where tier='standard';
select is((select (v->'session'->>'resets_at')::timestamptz from (select pg_temp.usage_of(20) v) x),
  (select ends_at from private.campus_bot_windows where user_id=pg_temp.u(20) and kind='session'),
  'a reset time already shown never moves when the setting changes');
update private.campus_bot_tiers set session_hours=5 where tier='standard';

-- A started set always finishes: an overrun ends the window below zero.
create temporary table g20e as select pg_temp.begin(20,(select id from d20)) j;
select is((select j->>'state' from g20e),'started','admitted with 313,500 left');
select is(pg_temp.finish(20,(select pg_temp.gen(j) from g20e),'generated',pg_temp.usage(300000,8000))->>'status','generated',
  'a set that overran its estimate is still delivered');
select is((select jsonb_build_array((v->'session'->>'left')::int < 0,v->'can_start') from (select pg_temp.usage_of(20) v) x),
  '[true,false]','the session ends below zero and no new set can start');
select is((pg_temp.begin(20,(select id from d20)))->>'state','session-limit','refused until it resets');

-- A refill: the next request opens fresh windows; nothing is deleted.
select is(public.admin_campus_bot_refill(pg_temp.u(20),'Ops','support ticket 7')->>'state','refilled','one student is refilled');
select is((select jsonb_build_array(v->'session'->'used',v->'session'->'left',v->'session'->'resets_at')
  from (select pg_temp.usage_of(20) v) x),'[0,350000,null]','their windows start again at the next request');
create temporary table g20f as select pg_temp.begin(20,(select id from d20)) j;
select is((select j->>'state' from g20f),'started','and a set starts');
select is(pg_temp.finish(20,(select pg_temp.gen(j) from g20f))->>'status','generated','and is delivered');
select is((select count(*)::int from private.campus_bot_windows where user_id=pg_temp.u(20)),4,'new windows, old ones kept');
select is((select count(*)::int from private.entitlement_events where event='campus-bot.refilled' and user_id=pg_temp.u(20)),1,
  'the refill is audited');
select is(public.admin_campus_bot_refill(gen_random_uuid(),'Ops','support ticket 7')->>'state','not-found','an unknown student');
select throws_ok($$select public.admin_campus_bot_refill(null,'Ops','')$$,'22023',null,'a refill needs a reason');

-- ---------------------------------------------------------------------------
-- Early Access gets Standard limits; the higher tier funds; limits are never added.
-- ---------------------------------------------------------------------------
select pg_temp.student(21);
select pg_temp.early(21);
select is((select jsonb_build_array(source,tier,session_tokens,week_tokens)
  from private.campus_bot_plan(pg_temp.u(21),clock_timestamp(),array['paid','early_access'])),
  '["early_access","standard",350000,700000]','Early Access members get Standard limits during the free month');
update private.campus_bot_tiers set session_tokens=320000,week_tokens=640000 where tier='standard';
select is((select jsonb_build_array(session_tokens,week_tokens) from private.campus_bot_plan(pg_temp.u(21),clock_timestamp(),
  array['paid','early_access'])),'[320000,640000]','Early Access follows the live Standard tier settings');
update private.campus_bot_tiers set session_tokens=350000,week_tokens=700000 where tier='standard';
create temporary table o21 as select pg_temp.paid(21) id;
select is((select jsonb_build_array(source,tier,session_tokens)
  from private.campus_bot_plan(pg_temp.u(21),clock_timestamp(),array['paid','early_access'])),
  '["early_access","standard",350000]','paid Standard plus Early Access keeps one Standard limit, with Early Access funding the equal-tier tie');
select is((select (v->'session'->>'limit')::int from (select pg_temp.usage_of(21) v) x),350000,'the usage read shows one Standard limit');
select pg_temp.student(22);
select pg_temp.early(22);
create temporary table o22 as select pg_temp.paid(22,'plus_semester') id;
select is((select jsonb_build_array(source,tier,session_tokens,week_tokens)
  from private.campus_bot_plan(pg_temp.u(22),clock_timestamp(),array['paid','early_access'])),
  '["paid","plus",700000,1400000]','paid Plus outranks Early Access Standard without adding the limits');
select is((select jsonb_build_array(v->>'tier',v->'session'->'limit',v->'week'->'limit')
  from (select pg_temp.usage_of(22) v) x),'["plus",700000,1400000]','the usage read shows paid Plus while Early Access is active');
update public.entitlement_grants set ends_at=clock_timestamp()-interval '1 second' where user_id=pg_temp.u(22) and source='early_access';
select is((select jsonb_build_array(source,tier) from private.campus_bot_plan(pg_temp.u(22),clock_timestamp(),array['paid','early_access'])),
  '["paid","plus"]','paid Plus still funds after the free month ends');

-- ---------------------------------------------------------------------------
-- Paid funding follows the bound term: no slack, no rollover.
-- ---------------------------------------------------------------------------
select pg_temp.student(23);
create temporary table o23 as select pg_temp.paid(23) id;
select ok(exists(select 1 from private.campus_bot_plan(pg_temp.u(23),clock_timestamp(),array['paid'])),'bound to the current term: funds');
update public.entitlement_grants set course_term_id=null where order_id=(select id from o23);
select ok(not exists(select 1 from private.campus_bot_plan(pg_temp.u(23),clock_timestamp(),array['paid'])),
  'a grant not bound to the current term funds nothing');
select is(private.ai_allowance_admission(pg_temp.u(23),array['trial','early_access','paid'])->>'state','not-entitled',
  'and admits nothing');
update public.entitlement_grants set course_term_id=(select (private.current_course_scope(pg_temp.u(23),clock_timestamp())->>'term_id')::uuid)
  where order_id=(select id from o23);
select ok(private.grant_effective_end((select g from public.entitlement_grants g where order_id=(select id from o23)))
    < (select ends_at from public.entitlement_grants where order_id=(select id from o23)),
  'the stored end carries slack past the semester');
select ok(not exists(select 1 from private.campus_bot_plan(pg_temp.u(23),
    private.grant_effective_end((select g from public.entitlement_grants g where order_id=(select id from o23)))+interval '1 day',
    array['paid'])),'after the semester''s end the slack funds nothing');
select pg_temp.student(24);
create temporary table o24 as select pg_temp.paid(24,'standard_session') id;
select is((select count(*)::int from private.campus_bot_plan(pg_temp.u(24),clock_timestamp(),array['paid'])),1,
  'a Session plan funds the current half');
select is((select grant_id from private.campus_bot_plan(pg_temp.u(24),clock_timestamp(),array['paid'])),
  (select id from public.entitlement_grants where order_id=(select id from o24) and plan_part=1),'through its first half only');

-- ---------------------------------------------------------------------------
-- The platform's day and its reserve for paying students; undelivered tries.
-- ---------------------------------------------------------------------------
select pg_temp.student(29);
select pg_temp.early(29);
create temporary table d29 as select pg_temp.doc(29) id;
create temporary table d21 as select pg_temp.doc(21) id;
update private.ai_practice_policy set global_daily_generations=(select count(*)::int+1 from public.ai_usage_events
  where reserved_at>=date_trunc('day',clock_timestamp() at time zone 'utc') at time zone 'utc'), paid_daily_reserve=1;
select is((pg_temp.begin(29,(select id from d29)))->>'state','capacity','the last slot of the day is kept for paying students');
create temporary table mixed_reserve as select pg_temp.begin(21,(select id from d21)) j;
select is((select j->>'state' from mixed_reserve),'started','an account with paid Standard can use the paid reserve while Early Access Standard funds');
select is((select funding_source from pg_temp.event((select pg_temp.gen(j) from mixed_reserve))),'early_access',
  'Early Access funds the equal Standard tier while the account keeps its paid reserve eligibility');
update private.ai_practice_policy set global_daily_generations=global_daily_generations+1;
update private.campus_bot_settings set writing_model='haiku';
create temporary table d22 as select pg_temp.doc(22) id;
select is((pg_temp.begin(22,(select id from d22)))->>'state','started','a paid set still gets it');
update private.ai_practice_policy set global_daily_generations=500, paid_daily_reserve=150;
update private.ai_practice_policy set undelivered_per_day=2;
select is((pg_temp.begin(20,(select id from d20)))->>'state','undelivered-limit',
  'after two undelivered tries today, no more tries');
update private.ai_practice_policy set undelivered_per_day=10;

-- ---------------------------------------------------------------------------
-- A set admitted before access ends is delivered and charged; past sets stay with their owner.
-- ---------------------------------------------------------------------------
select pg_temp.student(25);
create temporary table o25 as select pg_temp.paid(25) id;
create temporary table d25 as select pg_temp.doc(25) id;
create temporary table g25 as select pg_temp.begin(25,(select id from d25)) j;
select is((select j->>'state' from g25),'started','admitted while the plan lasts');
select is(public.refund_order((select id from o25),'our-fault',gen_random_uuid(),array[repeat('a',64)],'Ops','wrong course',clock_timestamp())->>'state',
  'refund-pending','the plan is refunded while the set is running');
select is(pg_temp.finish(25,(select pg_temp.gen(j) from g25))->>'status','generated','the set is still delivered');
select is((pg_temp.event((select pg_temp.gen(j) from g25))).charged_tokens,36500::bigint,'and charged');
select is((pg_temp.begin(25,(select id from d25)))->>'state','not-entitled','no new set after the refund');

-- ---------------------------------------------------------------------------
-- The writing model is a team setting, recorded on each request.
-- ---------------------------------------------------------------------------
select is(public.admin_set_campus_bot_writing_model('sonnet','Ops','evaluation')->>'state','changed','the team switches models');
select is((select set_max from private.campus_bot_writing(5)),1200000::bigint,'a Sonnet set costs 20 times as much');
select is((pg_temp.begin(23,(select pg_temp.doc(23))))->>'state','session-limit','so a Standard student cannot start one');
select is(public.admin_set_campus_bot_writing_model('haiku','Ops','back to Haiku')->>'state','changed','and back');
select throws_ok($$select public.admin_set_campus_bot_writing_model('gpt','Ops','typo')$$,'22023',null,'only a known model');
select is(public.admin_set_ai_limits(800,200,null,'Ops','growth')->>'daily','800','the platform limit is a setting');
select is((select jsonb_build_array(global_daily_generations,paid_daily_reserve,undelivered_per_day) from private.ai_practice_policy),
  '[800,200,10]','unnamed settings are unchanged');
select is(public.admin_set_ai_limits(0,null,null,'Ops','emergency stop')->>'daily','0','0 a day stops everyone');
select public.admin_set_ai_limits(800,null,null,'Ops','resume');
select throws_ok($$select public.admin_set_ai_limits(null,null,null,'Ops','nothing')$$,'22023',null,'name at least one');
select is((select count(*)::int from private.entitlement_events where event='ai.limits-changed'),3,'limit changes are audited');

-- ---------------------------------------------------------------------------
-- No free pass after any paid grant; buying keeps an open free-pass exam.
-- ---------------------------------------------------------------------------
delete from private.discovery_pass_claims;
delete from private.early_access_claims;
delete from private.discovery_claim_keys;
insert into private.discovery_claim_keys(key_version,key_check) values(999,repeat('f',64));
select pg_temp.student(26);
select is(public.discovery_pass_eligibility(pg_temp.s(26),pg_temp.hash(26))->>'eligible','true','a new student is offered the pass');
create temporary table o26 as select pg_temp.paid(26) id;
select public.refund_order((select id from o26),'our-fault',gen_random_uuid(),array[repeat('b',64)],'Ops','test refund',clock_timestamp());
select is(public.discovery_pass_eligibility(pg_temp.s(26),pg_temp.hash(26))->>'eligible','false','not after a paid grant, even refunded');
select is(public.activate_discovery_pass(pg_temp.s(26),pg_temp.hash(26),null)->>'state','trial-not-offered','and it cannot be activated');
select pg_temp.student(27);
select is(public.activate_discovery_pass(pg_temp.s(27),pg_temp.hash(27),null)->>'state','activated','a pass is activated');
select is(public.discovery_preview(pg_temp.s(27),pg_temp.r('BUA201'),'cbt',true,null,300)->>'state','ready','its exam opens');
create temporary table o27 as select pg_temp.paid(27) id;
select is(public.discovery_preview(pg_temp.s(27),pg_temp.r('BUA201'),'cbt',false,null,300)->>'state','ready',
  'after buying, the open exam is still there');
select is(public.submit_discovery_cbt(pg_temp.s(27),pg_temp.r('BUA201'),gen_random_uuid(),0,0,'{}')->'preview'->'questions',
  '[]'::jsonb,'and finishes score-only');
-- This legacy entitlement read uses transaction time. A real follow-up HTTP read starts after the payment commits.
update public.entitlement_grants set starts_at=now()-interval '1 second' where order_id=(select id from o27);
select is(public.discovery_preview(pg_temp.s(27),pg_temp.r('BUA201'),'study_guide',false)->>'state','full-access',
  'a preview never opened reads as full access');

-- ---------------------------------------------------------------------------
-- Plan use from the read paths: recorded with the allowed read; GST never counts.
-- ---------------------------------------------------------------------------
create temporary table items as
  select distinct on (i.course_id, i.kind) i.course_id, i.kind, i.id from public.managed_content_items i
  where i.published_revision is not null and i.kind in ('note','theory_question')
  order by i.course_id, i.kind, i.id;
create function pg_temp.item(code text, k text) returns text language sql stable as
  $$select id::text from items where course_id=pg_temp.r(code) and kind=k$$;
select ok(pg_temp.item('ACC-CM201','theory_question') is not null and pg_temp.item('ACC-CM201','note') is not null,
  'fixture: the course has published notes and theory');
select is(public.record_plan_use(pg_temp.s(20),'theory-reveal',pg_temp.r('ACC-CM201'),pg_temp.item('ACC-CM201','theory_question'))->>'state',
  'recorded','a theory reveal on the paid course is recorded');
select is(public.record_plan_use(pg_temp.s(20),'notes-topic',pg_temp.r('ACC-CM201'),pg_temp.item('ACC-CM201','note'))->>'state',
  'recorded','an opened notes topic is recorded');
select is(public.record_plan_use(pg_temp.s(20),'notes-topic',pg_temp.r('ACC-CM201'),pg_temp.item('ACC-CM201','note'))->>'state',
  'not-counted','once per order and topic');
select is((select jsonb_build_array(e->'counts'->'notes_topics',e->'counts'->'practice_answers')
  from (select public.refund_eligibility((select id from o20),null,clock_timestamp()) e) x),'[1,1]','refund_assessment counts them');
select is(public.record_plan_use(pg_temp.s(20),'theory-reveal',pg_temp.r('ACC-CM201'),pg_temp.item('ACC-CM201','note'))->>'state',
  'not-allowed','a reference of another kind is refused');
select is(public.record_plan_use(pg_temp.s(20),'notes-topic',pg_temp.r('ACC-CM201'),gen_random_uuid()::text)->>'state',
  'not-allowed','an unknown reference is refused');
select is(public.record_plan_use(pg_temp.s(20),'notes-topic',pg_temp.r('BUA202'),coalesce(pg_temp.item('BUA202','note'),
  gen_random_uuid()::text))->>'state','not-allowed','a course outside the list is refused');
select is(public.record_plan_use(gen_random_uuid(),'notes-topic',pg_temp.r('ACC-CM201'),pg_temp.item('ACC-CM201','note'))->>'state',
  'signed-out','a session that is not live records nothing');
select throws_ok($$select public.record_plan_use(pg_temp.s(20),'exam',pg_temp.r('BUA201'),gen_random_uuid()::text)$$,'22023',null,
  'only notes topics and theory reveals come this way');
select pg_temp.student(28);
select is(public.record_plan_use(pg_temp.s(28),'notes-topic',pg_temp.r('ACC-CM201'),pg_temp.item('ACC-CM201','note'))->>'state',
  'not-allowed','a student without access to the course records nothing');
select is((select count(*)::int from private.plan_use_events where course_id=pg_temp.r('GST111')),0,'GST never counts');

-- Early Access admission and the pure usage read both enforce Standard, including an allowed overrun.
select pg_temp.student(36); select pg_temp.early(36);
create temporary table d36 as select pg_temp.doc(36) id;
create temporary table g36 as select pg_temp.begin(36,(select id from d36)) j;
select is((select j->>'state' from g36),'started','an Early Access student starts within Standard limits');
select is(pg_temp.finish(36,(select pg_temp.gen(j) from g36),'generated',pg_temp.usage(320000,8000))->>'status','generated',
  'an Early Access set that overruns the estimate is still delivered');
select is((select jsonb_build_array(v->>'tier',v->'session'->'limit',v->'session'->'left',v->'week'->'limit',v->'can_start')
  from (select pg_temp.usage_of(36) v) x),'["standard",350000,-11500,700000,false]',
  'Early Access is metered against Standard, not Plus, and keeps the overrun below zero');
select is(pg_temp.begin(36,(select id from d36))->>'state','session-limit','no second set after the Standard session is spent');

-- Buying after an Early Access admission does not turn that earlier request into use of the new payment.
select pg_temp.student(35); select pg_temp.early(35);
create temporary table prepayment as select pg_temp.gen(pg_temp.begin(35,pg_temp.doc(35))) g;
create temporary table o35 as select pg_temp.paid(35) id;
select is(pg_temp.finish(35,(select g from prepayment))->>'status','generated','the pre-payment request is delivered');
select is((select count(*)::int from private.plan_use_events where order_id=(select id from o35) and kind='campus-bot-reply'),0,
  'a request admitted before payment does not count toward that payment''s refund');
select is((public.refund_eligibility((select id from o35),null,clock_timestamp())->'counts'->>'campus_bot_sets')::int,0,
  'refund assessment keeps the pre-payment request out too');

-- Abandonment is final for every funding type. It releases a token request too, never charging a late set.
select pg_temp.student(30); select pg_temp.early(30);
select pg_temp.student(31); create temporary table o31 as select pg_temp.paid(31) id;
select pg_temp.student(32);
insert into public.entitlement_grants(user_id,source,trial_policy,starts_at,ends_at,ai_terms,ai_units,created_by)
 values(pg_temp.u(32),'trial','seven-day',clock_timestamp()-interval '1 day',clock_timestamp()+interval '6 days','capped',3,'bot-test');
create temporary table abandoned as select n, pg_temp.gen(pg_temp.begin(n,pg_temp.doc(n))) g from generate_series(30,32) n;
update public.ai_practice_generations set created_at=clock_timestamp()-interval '6 minutes'
 where id in (select g from abandoned);
select private.release_abandoned_ai_generations(null,5);
select is(pg_temp.finish(n,g)->>'state','already-finished','a late abandoned set is discarded for student '||n) from abandoned;
select is((select count(*)::int from abandoned a join public.ai_practice_generations g on g.id=a.g
  join public.ai_usage_events e on e.id=g.usage_event_id where g.question_set is null and g.status='failed'
  and e.state='released' and e.charged_tokens=0),3,'all abandoned funding types are discarded and charged zero');
select is((select count(*)::int from private.campus_bot_requests r join abandoned a on a.g=r.generation_id
  where r.charged_tokens=0 and r.settled_at is not null),2,'abandoned token requests are settled at zero');

-- A direct general student read must not bypass theory plan use. Prompts and availability remain readable.
create function pg_temp.student_content(n int, code text) returns jsonb language plpgsql as $$
declare v jsonb;
begin
  perform set_config('request.jwt.claims',json_build_object('sub',pg_temp.u(n),'session_id',pg_temp.s(n),'role','authenticated')::text,true);
  set local role authenticated;
  select jsonb_agg(to_jsonb(c)) into v from public.read_published_managed_content(pg_temp.r(code)) c;
  reset role; return v;
end$$;
select is((select count(*)::int from jsonb_array_elements(pg_temp.student_content(20,'ACC-CM201')) c
  where c->>'kind' in ('model_answer','rubric')),0,'a direct student RPC returns neither model answers nor rubrics');
select ok(exists(select 1 from jsonb_array_elements(pg_temp.student_content(20,'ACC-CM201')) c
  where c->>'kind'='theory_question' and (c->>'feedback_available')::boolean),'prompts retain feedback availability');
create temporary table reveal_q as select i.id,i.course_id,i.published_revision from public.managed_content_items i
  where i.kind='theory_question' and i.course_id=pg_temp.r('ACC-CM201') and i.published_revision is not null
    and exists(select 1 from public.managed_content_items a where a.parent_item_id=i.id and a.kind='model_answer'
      and a.published_revision is not null and a.published_parent_revision=i.published_revision)
  order by i.id limit 1;
select pg_temp.student(33); create temporary table o33 as select pg_temp.paid(33) id;
create temporary table revealed as select public.reveal_theory_feedback(pg_temp.s(33),course_id,id,published_revision) j from reveal_q;
select is((select j->>'state' from revealed),'ready','the trusted reveal returns current official feedback');
select ok(exists(select 1 from revealed,jsonb_array_elements(j->'content') c where c->>'kind'='model_answer'),
  'the answer is delivered by the reveal only');
select is((select count(*)::int from private.plan_use_events where order_id=(select id from o33) and kind='theory-reveal'),1,
  'the reveal records use in the same call before returning the answer');
select is(public.reveal_theory_feedback(pg_temp.s(33),(select course_id from reveal_q),(select id from reveal_q),
  (select published_revision from reveal_q))->>'state','ready','reopening the same reveal remains usable');
select is((select count(*)::int from private.plan_use_events where order_id=(select id from o33) and kind='theory-reveal'),1,
  'the refund marker is deduplicated');
select is(public.reveal_theory_feedback(pg_temp.s(33),(select course_id from reveal_q),(select id from reveal_q),999999)->>'state',
  'content-changed','a stale published revision delivers nothing');
select is(public.reveal_theory_feedback(pg_temp.s(33),pg_temp.r('BUA202'),(select id from reveal_q),
  (select published_revision from reveal_q))->>'state','locked','an outside-list course delivers nothing');
select is(public.reveal_theory_feedback(gen_random_uuid(),(select course_id from reveal_q),(select id from reveal_q),
  (select published_revision from reveal_q))->>'state','signed-out','a missing live session delivers nothing');
update public.entitlement_grants set starts_at=clock_timestamp()-interval '2 seconds',
  ends_at=clock_timestamp()-interval '1 second' where order_id=(select id from o33);
select is(public.reveal_theory_feedback(pg_temp.s(33),(select course_id from reveal_q),(select id from reveal_q),
  (select published_revision from reveal_q))->>'state','locked','expired access delivers nothing');
-- A failed marker aborts the reveal transaction: no answer can be returned ahead of the failed write.
select pg_temp.student(34); create temporary table o34 as select pg_temp.paid(34) id;
create function pg_temp.refuse_marker() returns trigger language plpgsql as $$begin
  raise exception 'test marker unavailable' using errcode='23514'; end$$;
create trigger test_refuse_theory_marker before insert on private.plan_use_events
  for each row when (new.kind='theory-reveal') execute function pg_temp.refuse_marker();
select throws_ok($$select public.reveal_theory_feedback(pg_temp.s(34),(select course_id from reveal_q),
  (select id from reveal_q),(select published_revision from reveal_q))$$,'23514',null,
  'a marker failure aborts the entire reveal instead of returning feedback');
drop trigger test_refuse_theory_marker on private.plan_use_events;
select is((select count(*)::int from private.plan_use_events where order_id=(select id from o34)),0,
  'no partial reveal marker remains after the failed call');
select ok(has_function_privilege('service_role','public.reveal_theory_feedback(uuid,uuid,uuid,bigint)','EXECUTE')
  and not has_function_privilege('authenticated','public.reveal_theory_feedback(uuid,uuid,uuid,bigint)','EXECUTE')
  and not has_function_privilege('anon','public.reveal_theory_feedback(uuid,uuid,uuid,bigint)','EXECUTE'),
  'only the trusted theory route can reveal feedback');

-- ---------------------------------------------------------------------------
-- Boundary.
-- ---------------------------------------------------------------------------
select is((select count(*)::int from unnest(array['private.campus_bot_settings','private.campus_bot_windows',
    'private.campus_bot_refills','private.campus_bot_requests']) t, unnest(array['anon','authenticated','service_role']) r,
    unnest(array['SELECT','INSERT','UPDATE','DELETE']) p where has_table_privilege(r,t,p)),0,'no API role reads or writes the new tables');
select ok(has_function_privilege('service_role',f,'EXECUTE') and not has_function_privilege('authenticated',f,'EXECUTE')
  and not has_function_privilege('anon',f,'EXECUTE'),'service role only: '||f) from unnest(array[
  'public.record_plan_use(uuid,text,uuid,text)','public.admin_campus_bot_refill(uuid,text,text)',
  'public.admin_set_ai_limits(integer,integer,integer,text,text)','public.admin_set_campus_bot_writing_model(text,text,text)']) f;
select ok(has_function_privilege('authenticated','public.get_my_campus_bot_usage()','EXECUTE')
  and not has_function_privilege('anon','public.get_my_campus_bot_usage()','EXECUTE'),'a student reads their own usage; anon cannot');
select ok(not has_function_privilege(r,f,'EXECUTE'),'private helper closed to '||r||': '||f)
  from unnest(array['anon','authenticated','service_role']) r, unnest(array[
  'private.campus_bot_plan(uuid,timestamptz,text[])','private.campus_bot_writing(integer)',
  'private.campus_bot_open_window(uuid,text,timestamptz)',
  'private.campus_bot_open_window(uuid,text,timestamptz,timestamptz)','private.campus_bot_window_use(uuid)',
  'private.campus_bot_window_view(private.campus_bot_windows,integer)','private.ai_funding_current(uuid,timestamptz)']) f;
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where p.proname in ('campus_bot_plan','campus_bot_writing','campus_bot_open_window','campus_bot_window_use',
    'campus_bot_window_view','ai_funding_current','get_my_campus_bot_usage','record_plan_use','admin_campus_bot_refill',
    'admin_set_ai_limits','admin_set_campus_bot_writing_model','begin_ai_practice_generation','finish_ai_practice_generation',
    'reveal_theory_feedback','read_published_managed_content')
    and n.nspname in ('public','private') and (not p.prosecdef or p.proconfig is distinct from array['search_path=""'])),0,
  'every 2b function is security definer with an empty search_path');
select throws_ok($$select pg_temp.usage_of(999)$$,'42501',null,'no usage read without a live session');

select * from finish();
rollback;
