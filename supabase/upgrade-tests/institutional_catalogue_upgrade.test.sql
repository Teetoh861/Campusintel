-- Run only through run.sh after upgrading directly from committed Slice 1.
begin;

select plan(12);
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

-- The courses and links this upgrade keeps and installs, each by its key: the fifteen identities of committed Slice 1,
-- and the fourteen confirmed content links of the course migrations (eleven in the forward catalogue correction, three
-- in 20261025120000_link_first_semester_courses.sql). Every content import adds courses and links of its own, so the
-- totals are never this scenario's to fix.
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
  'direct upgrade preserves all fifteen repository content identities'
);

select is(
  (select count(distinct content_key)::int from public.courses),
  (select count(*)::int from public.courses),
  'direct upgrade keeps every repository content key unique'
);

select is(
  (select count(*)::int from information_schema.columns
    where table_schema = 'public' and table_name = 'courses'
      and column_name = 'is_free'),
  0,
  'direct upgrade moves free status out of repository content'
);

select is(
  (select count(*)::int from public.institutional_courses),
  179,
  'direct upgrade installs 179 institutional catalogue identities'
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
  'direct upgrade installs the fourteen confirmed content links'
);

select ok(
  exists (select 1 from public.institutional_courses where repository_course_id is null),
  'direct upgrade permits institutional identities without content'
);

select is(
  (select count(*)::int from public.course_applicability),
  297,
  'direct upgrade replaces the content-limited seed with 297 confirmed catalogue rows'
);

select is(
  (select count(*)::int from information_schema.columns
    where table_schema = 'public' and table_name = 'course_applicability'
      and column_name = 'institutional_course_id'),
  1,
  'direct upgrade makes institutional identity the applicability owner'
);

select is(
  (select count(*)::int from information_schema.columns
    where table_schema = 'public' and table_name = 'course_applicability'
      and column_name = 'course_id'),
  0,
  'direct upgrade removes the repository-content applicability dimension'
);

select is(
  (select count(*)::int from pg_class
    where oid in (
      'public.courses'::regclass,
      'public.institutional_courses'::regclass,
      'public.course_applicability'::regclass
    ) and relrowsecurity),
  3,
  'direct upgrade leaves RLS enabled on all course ownership tables'
);

select is(
  (select count(*)::int from supabase_migrations.schema_migrations
    where version = '20260923100000'),
  1,
  'the committed Slice 1 migration remains recorded'
);

select is(
  (select count(*)::int from supabase_migrations.schema_migrations
    where version = '20260923160000'),
  1,
  'the forward catalogue correction is recorded once'
);

select * from finish();
rollback;
