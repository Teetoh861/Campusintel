-- Run only through run.sh, after seeding Phase A and applying the real Phase B
-- migration. Ordinary supabase test db files run after every migration.
begin;

select plan(20);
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

select is(
  (select count(*)::int from auth.users
    where id between '80000000-0000-4000-8000-000000000001'
                 and '80000000-0000-4000-8000-000000000004'),
  4,
  'all four pre-existing confirmed Auth users survive the upgrade'
);

select is(
  (select count(*)::int from public.profiles
    where id between '80000000-0000-4000-8000-000000000001'
                 and '80000000-0000-4000-8000-000000000004'),
  4,
  'all four pre-existing profile rows survive the upgrade'
);

select is(
  (select count(*)::int from public.profiles
    where id between '80000000-0000-4000-8000-000000000001'
                 and '80000000-0000-4000-8000-000000000004'
      and num_nonnulls(department_id, academic_level_id, academic_period_id) = 0),
  4,
  'all-null legacy selections become all-null reference selections'
);

select is(
  num_nonnulls(
    to_regclass('public.departments'),
    to_regclass('public.academic_levels'),
    to_regclass('public.academic_periods')
  ),
  3,
  'all three reference tables exist after the upgrade'
);

select is(
  num_nonnulls(
    to_regclass('public.courses'),
    to_regclass('public.institutional_courses'),
    to_regclass('public.course_applicability')
  ),
  3,
  'all three separated Phase C course foundation tables exist after the upgrade'
);

-- The courses and links this upgrade installs, each by its key: the fifteen identities of
-- 20260923100000_course_registry.sql, and the fourteen confirmed content links of the course migrations (eleven in
-- 20260923160000_institutional_course_catalogue.sql, three in 20261025120000_link_first_semester_courses.sql). Every
-- content import adds courses and links of its own, so the totals are never this scenario's to fix.
select set_has(
  $$ select id, content_key from public.courses $$,
  $$ values
    ('40000000-0000-4000-8000-000000000001'::uuid, 'entrepreneurship-innovation'::text),
    ('40000000-0000-4000-8000-000000000002', 'principles-business-administration'),
    ('40000000-0000-4000-8000-000000000003', 'business-statistics'),
    ('40000000-0000-4000-8000-000000000004', 'leadership-governance'),
    ('40000000-0000-4000-8000-000000000005', 'business-mathematics'),
    ('40000000-0000-4000-8000-000000000006', 'consumer-behaviour'),
    ('40000000-0000-4000-8000-000000000007', 'financial-accounting-1'),
    ('40000000-0000-4000-8000-000000000008', 'use-of-english'),
    ('40000000-0000-4000-8000-000000000009', 'nigerian-peoples-and-culture'),
    ('40000000-0000-4000-8000-000000000010', 'international-organisational-behaviour'),
    ('40000000-0000-4000-8000-000000000011', 'principles-business-administration-2'),
    ('40000000-0000-4000-8000-000000000012', 'quantitative-analysis-management'),
    ('40000000-0000-4000-8000-000000000013', 'philosophy-logic-human-existence'),
    ('40000000-0000-4000-8000-000000000014', 'introduction-financial-management'),
    ('40000000-0000-4000-8000-000000000015', 'bua218') $$,
  'the upgrade installs all fifteen course registry identities'
);

select is(
  (select count(*)::int from public.institutional_courses),
  179,
  'the upgrade installs all source-backed institutional identities'
);

select set_has(
  $$ select ic.id, ic.course_code, c.content_key from public.institutional_courses ic
       join public.courses c on c.id = ic.repository_course_id $$,
  $$ values
    ('50000000-0000-4000-8000-000000000005'::uuid, 'GST111'::text, 'use-of-english'::text),
    ('50000000-0000-4000-8000-000000000013', 'GST112', 'nigerian-peoples-and-culture'),
    ('50000000-0000-4000-8000-000000000016', 'ACC-CM201', 'financial-accounting-1'),
    ('50000000-0000-4000-8000-000000000019', 'ENT211', 'entrepreneurship-innovation'),
    ('50000000-0000-4000-8000-000000000027', 'GST212', 'philosophy-logic-human-existence'),
    ('50000000-0000-4000-8000-000000000072', 'BUA201', 'principles-business-administration'),
    ('50000000-0000-4000-8000-000000000073', 'BUA203', 'business-statistics'),
    ('50000000-0000-4000-8000-000000000074', 'BUA205', 'leadership-governance'),
    ('50000000-0000-4000-8000-000000000075', 'LAG-BUA210', 'business-mathematics'),
    ('50000000-0000-4000-8000-000000000076', 'LAG-BUA221', 'consumer-behaviour'),
    ('50000000-0000-4000-8000-000000000077', 'BUA202', 'principles-business-administration-2'),
    ('50000000-0000-4000-8000-000000000078', 'BUA204', 'quantitative-analysis-management'),
    ('50000000-0000-4000-8000-000000000079', 'BUA216', 'introduction-financial-management'),
    ('50000000-0000-4000-8000-000000000080', 'BUA218', 'bua218') $$,
  'the upgrade installs the fourteen confirmed repository content links'
);

select is(
  (select count(*)::int from public.course_applicability),
  297,
  'the upgrade installs all source-backed institutional applicability tuples'
);

select is(
  (select count(*)::int from information_schema.columns
    where table_schema = 'public' and table_name = 'courses'
      and column_name = 'is_free'),
  0,
  'free-tier ownership leaves the repository content registry'
);

select is(
  (select count(*)::int from information_schema.columns
    where table_schema = 'public' and table_name = 'course_applicability'
      and column_name = 'institutional_course_id'),
  1,
  'upgraded applicability points at institutional course identity'
);

select is(
  (select count(*)::int from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles'
      and column_name in (
        'department_id', 'academic_level_id', 'academic_period_id'
      )),
  3,
  'all three typed selection columns exist after the upgrade'
);

select is(
  (select count(*)::int from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles'
      and column_name in ('department', 'level', 'semester')),
  0,
  'the three all-null legacy columns were removed'
);

select is(
  (select count(*)::int from pg_constraint
    where conrelid = 'public.profiles'::regclass and contype = 'f'
      and conname in (
        'profiles_department_id_fkey',
        'profiles_academic_level_id_fkey',
        'profiles_academic_period_id_fkey'
      )),
  3,
  'the upgraded profiles have all three reference foreign keys'
);

select throws_ok(
  $$ update public.profiles
        set department_id = (select id from public.departments limit 1)
      where id = '80000000-0000-4000-8000-000000000001' $$,
  '23514', null,
  'the upgraded profile CHECK rejects a partial selection'
);

select throws_ok(
  $$ update public.profiles
        set department_id = '70000000-0000-4000-8000-000000000001',
            academic_level_id = (select id from public.academic_levels limit 1),
            academic_period_id = (select id from public.academic_periods limit 1)
      where id = '80000000-0000-4000-8000-000000000001' $$,
  '23503', null,
  'the upgraded foreign keys reject a nonexistent reference'
);

select is(
  (select count(*)::int from pg_constraint
    where conrelid = 'public.profiles'::regclass
      and conname = 'profiles_legacy_selection_empty_check'),
  0,
  'the temporary legacy-data guard is removed with the legacy columns'
);

select is(
  (select count(*)::int from supabase_migrations.schema_migrations
    where version = '20260918190000'),
  1,
  'the successful upgrade is recorded exactly once'
);

select is(
  (select count(*)::int from supabase_migrations.schema_migrations
    where version = '20260923100000'),
  1,
  'the course foundation migration is recorded exactly once'
);

select is(
  (select count(*)::int from supabase_migrations.schema_migrations
    where version = '20260923160000'),
  1,
  'the institutional catalogue correction is recorded exactly once'
);

select * from finish();
rollback;
