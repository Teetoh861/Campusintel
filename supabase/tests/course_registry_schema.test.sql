-- Phase C Slice 1 correction — separated repository content and institutional
-- catalogue ownership, exact source-backed seed and applicability.

begin;

select plan(36);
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
  (select count(*)::int from public.courses),
  101,
  'the repository content registry contains exactly one hundred and one identities: fifteen seeded, eighty-five official banks (the ACS213, FIN313, ACS317, ACS-CM207 and LAG-PRM109 copies among them) and one created for its study guide'
);

select is(
  (select jsonb_object_agg(content_key, id::text) from public.courses),
  jsonb_build_object(
    'entrepreneurship-innovation', '40000000-0000-4000-8000-000000000001',
    'principles-business-administration', '40000000-0000-4000-8000-000000000002',
    'business-statistics', '40000000-0000-4000-8000-000000000003',
    'leadership-governance', '40000000-0000-4000-8000-000000000004',
    'business-mathematics', '40000000-0000-4000-8000-000000000005',
    'consumer-behaviour', '40000000-0000-4000-8000-000000000006',
    'financial-accounting-1', '40000000-0000-4000-8000-000000000007',
    'use-of-english', '40000000-0000-4000-8000-000000000008',
    'nigerian-peoples-and-culture', '40000000-0000-4000-8000-000000000009',
    'international-organisational-behaviour', '40000000-0000-4000-8000-000000000010',
    'principles-business-administration-2', '40000000-0000-4000-8000-000000000011',
    'quantitative-analysis-management', '40000000-0000-4000-8000-000000000012',
    'philosophy-logic-human-existence', '40000000-0000-4000-8000-000000000013',
    'introduction-financial-management', '40000000-0000-4000-8000-000000000014',
    'bua218', '40000000-0000-4000-8000-000000000015'
  ) || jsonb_build_object(
    'introduction-financial-accounting-1', 'bf4eae11-b8cf-51d1-bfb1-5f32b1b2d55a',
    'introduction-actuarial-science', 'd1b6b70d-037b-5e9e-a4d4-17103525cc56',
    'principles-management', 'fa9abff6-1f94-5735-bbd3-c9104da6df05',
    'introduction-computer', '0264c494-3ae3-5279-b2a2-2ae91167839e',
    'introduction-business-1', '3377fae6-5ab9-5742-95e3-75b94650a294',
    'principles-economics-1', 'e01c0d3f-3f5e-5197-b96f-ac7935fc2fe8',
    'introduction-microeconomics', 'da06b311-1382-53a8-8057-d3513764c222',
    'elements-banking', '58f61fa3-cc23-5d99-bde7-5581043985ed',
    'introduction-finance', '203d7e61-c829-5419-a664-5a478e05a8a6',
    'fundamentals-deposit-insurance', '8e4bf369-a375-52bc-b5c2-fa55b4d5676c',
    'introduction-insurance', 'cd0f182c-a770-5232-892c-22fdc00d8686',
    'business-statistics-1', '66dc36be-2c4d-5821-ac32-a5c8e4ae4886',
    'mathematics-business', 'e6ebc3e3-e990-5459-84af-06a4f05aea89',
    'principles-marketing', '0d6682a1-b7b0-5109-b86a-2fabbfbea8b4',
    'marketing-communication', 'ced55987-74eb-5998-929a-c1d5275c5a3b',
    'managerial-economics', 'caf0ea5d-6cc0-5bd0-8719-c6f1a95ceec1',
    'legal-methods-1', '4df568c2-4a68-52ab-80d6-380e5921d119',
    'introduction-sociology-1', 'f0a98038-5829-537e-bb07-a06605f6e2a4',
    'business-taxation-2', 'b7bba625-d122-5afa-8b13-127d96411059'
  ) || jsonb_build_object(
    'introduction-cost-accounting', '0412653e-c891-5f49-abd8-927ed986fb78'
  ) || jsonb_build_object(
    'corporate-governance-accounting-ethics', '08ffa360-5d0b-50f9-8e66-0fd42927f57a',
    'economics-insurance', '68044077-1d65-5064-83ba-fbbfaa37ce50',
    'law-tort', '8c7a2c13-6461-5530-9b48-510705b72906',
    'life-assurance', '0f7a2118-48f0-529f-b649-8d5ec87bf1b8',
    'insurance-broking', 'aa1c7925-8091-5641-b150-a420763d5000',
    'labour-history', '997eb007-37e6-5c1d-94d5-c0e307a4b038',
    'principles-economics', '1d3adfdf-9c26-5880-bdfc-49844a0cb409',
    'international-labour-institutions', '74999aa1-351b-58fb-b1ea-b37fb8602bff',
    'business-law-1-mercantile-law', '3447903d-2daa-5b0c-a73b-20e5942755a7'
  ) || jsonb_build_object(
    'elements-labour-management-relations', '5e485a34-f0a4-54dc-b71a-fd5269c41cf2',
    'risk-management-1', '1941d166-6048-57b1-bda7-e35888f2facc',
    'property-pecuniary-insurance-1', '4ea4395d-3b6d-50e7-b429-f11c6a2208ec',
    'financial-management', '697f277c-6bf1-5cf5-b899-85ffbc88cdad',
    'introduction-macroeconomics', 'be6c9efb-2eee-5abb-8800-b90bbcdf88f3',
    'structure-nigerian-economy', 'a7307640-bba3-5e8f-bdb0-4e8f59d1e1bb',
    'introduction-human-resource-management', '472e5df0-7b1d-5b71-87f7-fc240cfed4a5',
    'human-resource-planning-administration', '931385b6-ded0-56a9-9655-e63185541dc8',
    'trade-unions-employers-associations', 'd9b1d212-6c21-5143-bb90-4e0e5b127f4b',
    'industrial-organisational-behaviour', '2d4f8ea3-1a4b-5d0b-86e2-6f4566cead64',
    'public-sector-human-resource-management', 'c3d60f16-3674-510f-b4cb-e7cf2c3e702b',
    'introduction-finance-fin-cm101', 'b970264d-5f87-5f95-9891-b7dd9dce4f4b',
    'applications-computer-finance', '13f5d485-b37f-51fa-bc8d-0a3a98664fd1',
    'law-banking', 'c73accee-78b1-553b-bc4f-bd481f809304',
    'foundation-employment-relations', '2ef9030e-72e3-5ce0-95c8-f65db0a1d2fd',
    'financial-planning-control', '142033fe-ac8b-5375-b51e-0d8938eb7df5',
    'introduction-procurement-1', '30163d52-90c3-560a-bf96-e6af2d77a14d',
    'procurement-planning-budgeting', '37374f9a-1035-5be5-a457-feb154a4a0d8',
    'project-quality-management-procurement', '91fb496c-7b39-597a-8d5c-92f595dcddaa',
    'essentials-supply-chain-management', '6cfd03d2-39d4-5c45-a0c0-0e346d91cbb9',
    'operations-management', '8c83ed8c-7634-5530-a601-8cfc94529126',
    'constitutional-law-1', 'c8ee061c-56e6-512f-9c25-53049de036ee',
    'nigeria-legal-system-1', 'cce314fa-cbc1-5c37-a979-af2fa4790928',
    'introduction-taxation-1', '047d90d6-2e97-5bbc-a072-bc9ddf8460ea',
    'business-taxation-1', '7d843ff2-d7bf-5c6a-a911-b862f9281666',
    'mathematics-business-acs213', '5409efbc-1e37-5e00-ad80-5eeaf0dc4282',
    'liability-insurance', '4742048d-92c3-594e-b845-45f25b47f8b5'
  ) || jsonb_build_object(
    -- Ready Materials batches 5 and 6 (20261129120000-121900): 18 new banks and the FIN313 and ACS317 copies.
    'business-start-up', '6df178a7-df2d-5d8c-93df-0f7605802da5',
    'business-statistics-2', 'a3fbe0c1-5892-5860-b78f-fbc07ef9627d',
    'differential-calculus-actuarial-science', 'f28c0deb-f2cf-5c07-9e31-4bcd89107714',
    'e-commerce', '1b90e408-7aeb-527a-b924-556610a0230e',
    'econometrics-finance', '92999a70-80e8-5bc3-9e18-4f669d34f7ec',
    'entrepreneurship-finance', '68458bcc-1425-5c65-adc7-89d998743ae8',
    'financial-management-fin-cm313', '5f57a698-9c07-5e69-a8bc-21c11802c6e6',
    'financial-management-fin313', '21bb0532-6363-5955-a0d5-a9a85d734e7d',
    'financial-systems-nigeria', 'b33ae6e9-50a1-58f2-ac9a-41b25fa89dc0',
    'introductory-actuarial-finance', '372ec3a1-49da-546a-bc24-1ac356b50aea',
    'management-financial-institutions', '0766faea-fb41-5779-a634-8795ef026647',
    'management-theory', '4e90974f-dc08-5449-bd16-97c9c068c2f6',
    'mathematical-statistics-actuarial-science', 'cddafc19-a02c-52eb-8361-cac9be9654a3',
    'monetary-fiscal-policies', '0ef5c28e-abf5-5fae-9da1-07d73513851e',
    'motor-insurance', '2aff08bb-3706-5bd6-95dc-4d475dd8b77b',
    'principles-finance', 'fc5c6456-1bea-5ea7-b897-a5364e8383c3',
    'production-operation-management', 'f1456a57-6d16-520f-8584-c98c4aac6ac0',
    'research-methods-finance', '98f7dda9-97b1-5b87-98b4-e51614541eda',
    'statistics-2', 'cab74409-dd83-5a21-bcb6-66467c843032',
    'supply-chain-management', '07d2ba42-496f-5d75-8742-f77ed04d1351'
  ) || jsonb_build_object(
    -- The owner's final pack (20261130123000, 123100): BUA313's and LAG-EHR215's new banks.
    'innovation-management', 'a4e699a0-c9a1-5921-9261-dd283d1f1ebc',
    'labour-administration-inspection', 'ce3e9127-3e8f-5e8c-a590-5adeb133c0ef'
  ) || jsonb_build_object(
    -- ACS207's copy under ACS-CM207 (20261201110000, owner 1 Dec 2026).
    'economics-insurance-acs-cm207', 'eab81f20-a0d7-5e5b-bedd-24ad6b27184e'
  ) || jsonb_build_object(
    -- First PSY-CM101 and GST102 banks (owner update 13 Dec 2026).
    'introduction-psychology', 'a05ff338-bef3-5b06-a7db-6c2be2a17cf9',
    'philosophy-logic-science', 'c41c60ac-acf5-55d5-92c5-9dd69f45d9d4'
  ) || jsonb_build_object(
    'conflict-management-workplace', 'd13cf8ec-40fc-5cb1-9efc-96388d683845',
    'financial-reporting-1', 'f55d79c7-4090-5d28-85b0-f594e8c4a6c1',
    'auditing-assurance-1', '45f10b82-8aaa-5efc-b2c6-f012ae04020f'
  ) || jsonb_build_object(
    'management-accounting', '3fbf5d6a-48f1-554c-b57f-2c60930fe1b2',
    'principles-marketing-lag-prm109', 'd0ecd7c4-ed03-5658-8cb6-af5f774c3eb6'
  ),
  'all fifteen seeded identities keep their stable IDs, and the eighty-five official-bank identities and the study guide course are exact'
);

select is(
  (
    select array_agg(column_name::text order by ordinal_position)
    from information_schema.columns
    where table_schema = 'public' and table_name = 'courses'
  ),
  array['id', 'content_key', 'is_shared']::text[],
  'the repository registry owns only content identity and editorial sharing classification'
);

select is(
  (select count(distinct content_key)::int from public.courses),
  101,
  'repository content keys remain unique'
);

select is(
  (select count(*)::int from public.institutional_courses),
  179,
  'the catalogue retains its identities, adds four approved identities from the 13 Dec update and ACC-CM303 from part A of it'
);

select ok(
  (
    select count(distinct id) = 179
      and count(distinct (course_code, display_title)) = 179
    from public.institutional_courses
  ),
  'institutional IDs and exact source code/title identities are unique'
);

select is(
  (
    select array_agg(column_name::text order by ordinal_position)
    from information_schema.columns
    where table_schema = 'public' and table_name = 'institutional_courses'
  ),
  array[
    'id', 'course_code', 'display_title', 'repository_course_id', 'is_free'
  ]::text[],
  'the institutional catalogue has only institutional identity, optional content link and free status'
);

select is(
  (
    select count(*)::int
    from public.institutional_courses
    where repository_course_id is not null
  ),
  100,
  'one hundred confirmed catalogue-to-content links are established, eighty-five of them official banks and one a study guide course'
);

select is(
  (
    select count(distinct repository_course_id)::int
    from public.institutional_courses
    where repository_course_id is not null
  ),
  100,
  'confirmed content links are one-to-one'
);

select is(
  (
    select count(*)::int
    from public.institutional_courses
    where repository_course_id is null
  ),
  79,
  'institutional catalogue courses may exist without repository content'
);

select is(
  (
    select count(*)::int
    from public.institutional_courses
    where course_code = 'GST102'
      and display_title = 'Philosophy & Logic of Science'
      and repository_course_id = 'c41c60ac-acf5-55d5-92c5-9dd69f45d9d4'::uuid
      and is_free
  ),
  1,
  'GST102 keeps its catalogue title and free flag when its bank is linked'
);

select is(
  (
    select array_agg(
      institutional_courses.course_code || '=' || courses.content_key
      order by institutional_courses.course_code
    )
    from public.institutional_courses
    join public.courses
      on courses.id = institutional_courses.repository_course_id
  ),
  array[
    'ACC-CM201=financial-accounting-1',
    'ACC-CM203=corporate-governance-accounting-ethics',
    'ACC-CM301=financial-reporting-1',
    'ACC-CM303=management-accounting',
    'ACC-CM307=auditing-assurance-1',
    'ACC101=introduction-financial-accounting-1',
    'ACC121=introduction-cost-accounting',
    'ACS-CM201=differential-calculus-actuarial-science',
    'ACS-CM203=mathematical-statistics-actuarial-science',
    'ACS-CM205=introductory-actuarial-finance',
    'ACS-CM207=economics-insurance-acs-cm207',
    'ACS101=introduction-actuarial-science',
    'ACS207=economics-insurance',
    'ACS213=mathematics-business-acs213',
    'ACS317=business-statistics-2',
    'AMS101=principles-management',
    'AMS103=introduction-computer',
    'BUA101=introduction-business-1',
    'BUA201=principles-business-administration',
    'BUA202=principles-business-administration-2',
    'BUA203=business-statistics',
    'BUA204=quantitative-analysis-management',
    'BUA205=leadership-governance',
    'BUA216=introduction-financial-management',
    'BUA218=bua218',
    'BUA303=management-theory',
    'BUA305=financial-management',
    'BUA310=production-operation-management',
    'BUA313=innovation-management',
    'BUA319=e-commerce',
    'BUA321=business-start-up',
    'BUA323=supply-chain-management',
    'ECO101=principles-economics-1',
    'ECO201=introduction-microeconomics',
    'ECO203=introduction-macroeconomics',
    'ECO205=structure-nigerian-economy',
    'EHR101=introduction-human-resource-management',
    'EHR201=human-resource-planning-administration',
    'EHR203=trade-unions-employers-associations',
    'EHR205=industrial-organisational-behaviour',
    'EHR207=public-sector-human-resource-management',
    'EHR303=conflict-management-workplace',
    'ENT211=entrepreneurship-innovation',
    'FIN-CM101=introduction-finance-fin-cm101',
    'FIN-CM209=elements-banking',
    'FIN-CM215=applications-computer-finance',
    'FIN-CM217=law-banking',
    'FIN-CM303=principles-finance',
    'FIN-CM305=financial-systems-nigeria',
    'FIN-CM313=financial-management-fin-cm313',
    'FIN-CM315=management-financial-institutions',
    'FIN-CM317=entrepreneurship-finance',
    'FIN101=introduction-finance',
    'FIN216=fundamentals-deposit-insurance',
    'FIN313=financial-management-fin313',
    'GST102=philosophy-logic-science',
    'GST111=use-of-english',
    'GST112=nigerian-peoples-and-culture',
    'GST212=philosophy-logic-human-existence',
    'INS-CM201=law-tort',
    'INS-CM203=life-assurance',
    'INS-CM205=insurance-broking',
    'INS101=introduction-insurance',
    'INS301=risk-management-1',
    'INS303=property-pecuniary-insurance-1',
    'INS305=liability-insurance',
    'INS307=motor-insurance',
    'LAG-ACS209=business-statistics-1',
    'LAG-ACS213=mathematics-business',
    'LAG-ACS317=statistics-2',
    'LAG-BUA111=principles-marketing',
    'LAG-BUA123=marketing-communication',
    'LAG-BUA125=managerial-economics',
    'LAG-BUA210=business-mathematics',
    'LAG-BUA221=consumer-behaviour',
    'LAG-EHR111=labour-history',
    'LAG-EHR113=principles-economics',
    'LAG-EHR121=elements-labour-management-relations',
    'LAG-EHR210=foundation-employment-relations',
    'LAG-EHR213=international-labour-institutions',
    'LAG-EHR215=labour-administration-inspection',
    'LAG-FIN203=financial-planning-control',
    'LAG-FIN321=research-methods-finance',
    'LAG-FIN341=monetary-fiscal-policies',
    'LAG-FIN343=econometrics-finance',
    'LAG-PRM109=principles-marketing-lag-prm109',
    'PRM101=introduction-procurement-1',
    'PRM201=procurement-planning-budgeting',
    'PRM203=project-quality-management-procurement',
    'PRM205=essentials-supply-chain-management',
    'PRM207=operations-management',
    'PSY-CM101=introduction-psychology',
    'PUL-CM201=constitutional-law-1',
    'PUL101=legal-methods-1',
    'SOC101=introduction-sociology-1',
    'TAX-CM211=nigeria-legal-system-1',
    'TAX-CM212=introduction-taxation-1',
    'TAX-CM213=business-taxation-1',
    'TAX-CM223=business-taxation-2',
    'TAX-CM313=business-law-1-mercantile-law'
  ]::text[],
  'the one hundred confirmed content links resolve to the exact repository identities'
);

select is(
  (
    select array_agg(content_key order by content_key)
    from public.courses
    where content_key in (
      'business-mathematics',
      'consumer-behaviour',
      'financial-accounting-1',
      'international-organisational-behaviour'
    )
      and not exists (
        select 1
        from public.institutional_courses
        where repository_course_id = courses.id
      )
  ),
  array['international-organisational-behaviour']::text[],
  'the remaining unresolved repository content record stays unlinked'
);

select is(
  (
    select array_agg(course_code order by course_code)
    from public.institutional_courses
    where course_code in ('LAG-BUA210', 'LAG-BUA221', 'ACC-CM201', 'LAG-BUA222')
      and repository_course_id is null
  ),
  array['LAG-BUA222']::text[],
  'only the unapproved runtime alias remains unresolved'
);

select is(
  (select count(*)::int from public.course_applicability),
  297,
  'the prior mappings remain, the 13 Dec update adds exactly six placements, and part A of it adds four and removes two'
);

select is(
  (
    select array_agg(column_name::text order by ordinal_position)
    from information_schema.columns
    where table_schema = 'public' and table_name = 'course_applicability'
  ),
  array[
    'institutional_course_id',
    'department_id',
    'academic_level_id',
    'academic_period_id'
  ]::text[],
  'applicability contains only the institutional course and selection dimensions'
);

select is(
  (
    select array_agg(att.attname order by key_columns.ordinality)
    from pg_constraint constraint_row
    cross join unnest(constraint_row.conkey)
      with ordinality as key_columns(attnum, ordinality)
    join pg_attribute att
      on att.attrelid = constraint_row.conrelid
     and att.attnum = key_columns.attnum
    where constraint_row.conrelid = 'public.course_applicability'::regclass
      and constraint_row.contype = 'p'
  ),
  array[
    'institutional_course_id',
    'department_id',
    'academic_level_id',
    'academic_period_id'
  ]::name[],
  'the exact institutional applicability tuple is the primary key'
);

select is(
  (
    select count(*)::int
    from pg_constraint
    where conrelid = 'public.course_applicability'::regclass
      and contype = 'f'
      and confupdtype = 'r'
      and confdeltype = 'r'
  ),
  4,
  'all applicability foreign keys restrict updates and deletes'
);

select is(
  (
    select count(*)::int
    from pg_constraint
    where conrelid = 'public.course_applicability'::regclass
      and contype = 'f'
      and confrelid = 'public.institutional_courses'::regclass
  ),
  1,
  'applicability references institutional identity rather than repository content'
);

select is(
  (
    select count(*)::int
    from public.course_applicability
    left join public.institutional_courses
      on institutional_courses.id = course_applicability.institutional_course_id
    where institutional_courses.id is null
  ),
  0,
  'every applicability row resolves to an institutional catalogue identity'
);

select is(
  (
    select array_agg(department_key || '=' || mapping_count order by department_key)
    from (
      select departments.key as department_key, count(*)::text as mapping_count
      from public.course_applicability
      join public.departments
        on departments.id = course_applicability.department_id
      group by departments.key
    ) counts
  ),
  array[
    'accounting=33',
    'actuarial-science=31',
    'business-administration=41',
    'ehrm=33',
    'finance=41',
    'insurance=40',
    'procurement=40',
    'taxation=38'
  ]::text[],
  'department totals include only the placements authorized for the 13 Dec update and its part A'
);

select is(
  (
    select array_agg(departments.key || '=' || mapping_count order by departments.key)
    from (
      select course_applicability.department_id, count(*)::text as mapping_count
      from public.course_applicability
      join public.academic_levels
        on academic_levels.id = course_applicability.academic_level_id
      where academic_levels.key = '300-level'
      group by course_applicability.department_id
    ) counts
    join public.departments
      on departments.id = counts.department_id
  ),
  array['accounting=4', 'business-administration=7', 'ehrm=1', 'finance=9', 'insurance=10', 'taxation=5']::text[],
  'the prior 300 Level lists remain, Accounting gains four courses, EHRM one and Taxation three, and Business Administration loses BUS254'
);

select is(
  (
    select count(*)::int
    from public.course_applicability
    join public.institutional_courses
      on institutional_courses.id = course_applicability.institutional_course_id
    join public.departments
      on departments.id = course_applicability.department_id
    where departments.key in ('actuarial-science', 'procurement')
      and institutional_courses.course_code not in (
        'GST111', 'GST102', 'GST112', 'GST212'
      )
  ),
  63,
  'Actuarial Science and Procurement receive 27 and 36 source-backed non-GST mappings'
);

select ok(
  (
    select count(*) = 8
      and count(distinct department_id) = 8
      and bool_and(academic_levels.key = '100-level')
      and bool_and(academic_periods.key = 'first-semester')
    from public.course_applicability
    join public.institutional_courses
      on institutional_courses.id = course_applicability.institutional_course_id
    join public.academic_levels
      on academic_levels.id = course_applicability.academic_level_id
    join public.academic_periods
      on academic_periods.id = course_applicability.academic_period_id
    where institutional_courses.course_code = 'GST111'
  ),
  'GST111 is faculty-wide at 100L First Semester'
);

select ok(
  (
    select count(*) = 8
      and count(distinct department_id) = 8
      and bool_and(academic_levels.key = '100-level')
      and bool_and(academic_periods.key = 'first-semester')
    from public.course_applicability
    join public.institutional_courses
      on institutional_courses.id = course_applicability.institutional_course_id
    join public.academic_levels
      on academic_levels.id = course_applicability.academic_level_id
    join public.academic_periods
      on academic_periods.id = course_applicability.academic_period_id
    where institutional_courses.course_code = 'GST102'
  ),
  'GST102 is faculty-wide at 100L First Semester without invented content'
);

select ok(
  (
    select count(*) = 8
      and count(distinct departments.id) = 8
      and bool_and(academic_levels.key = '100-level')
      and bool_and(academic_periods.key = 'second-semester')
    from public.course_applicability
    join public.institutional_courses
      on institutional_courses.id = course_applicability.institutional_course_id
    join public.departments
      on departments.id = course_applicability.department_id
    join public.academic_levels
      on academic_levels.id = course_applicability.academic_level_id
    join public.academic_periods
      on academic_periods.id = course_applicability.academic_period_id
    where institutional_courses.course_code = 'GST112'
  ),
  'GST112 remains faculty-wide at 100L Second Semester only'
);

select ok(
  (
    select count(*) = 8
      and count(distinct department_id) = 8
      and bool_and(academic_levels.key = '200-level')
      and bool_and(academic_periods.key = 'second-semester')
    from public.course_applicability
    join public.institutional_courses
      on institutional_courses.id = course_applicability.institutional_course_id
    join public.academic_levels
      on academic_levels.id = course_applicability.academic_level_id
    join public.academic_periods
      on academic_periods.id = course_applicability.academic_period_id
    where institutional_courses.course_code = 'GST212'
  ),
  'GST212 is faculty-wide at 200L Second Semester'
);

select is(
  (
    with prior_confirmed (
      content_key,
      department_key,
      academic_level_key,
      academic_period_key
    ) as (
      values
        ('entrepreneurship-innovation', 'accounting', '200-level', 'first-semester'),
        ('entrepreneurship-innovation', 'taxation', '200-level', 'first-semester'),
        ('entrepreneurship-innovation', 'ehrm', '200-level', 'first-semester'),
        ('entrepreneurship-innovation', 'business-administration', '200-level', 'first-semester'),
        ('entrepreneurship-innovation', 'finance', '200-level', 'first-semester'),
        ('entrepreneurship-innovation', 'insurance', '200-level', 'first-semester'),
        ('principles-business-administration', 'business-administration', '200-level', 'first-semester'),
        ('business-statistics', 'business-administration', '200-level', 'first-semester'),
        ('leadership-governance', 'business-administration', '200-level', 'first-semester'),
        ('use-of-english', 'accounting', '100-level', 'first-semester'),
        ('use-of-english', 'business-administration', '100-level', 'first-semester'),
        ('use-of-english', 'actuarial-science', '100-level', 'first-semester'),
        ('use-of-english', 'taxation', '100-level', 'first-semester'),
        ('use-of-english', 'insurance', '100-level', 'first-semester'),
        ('use-of-english', 'procurement', '100-level', 'first-semester'),
        ('use-of-english', 'ehrm', '100-level', 'first-semester'),
        ('use-of-english', 'finance', '100-level', 'first-semester'),
        ('nigerian-peoples-and-culture', 'accounting', '100-level', 'second-semester'),
        ('nigerian-peoples-and-culture', 'business-administration', '100-level', 'second-semester'),
        ('nigerian-peoples-and-culture', 'actuarial-science', '100-level', 'second-semester'),
        ('nigerian-peoples-and-culture', 'taxation', '100-level', 'second-semester'),
        ('nigerian-peoples-and-culture', 'insurance', '100-level', 'second-semester'),
        ('nigerian-peoples-and-culture', 'procurement', '100-level', 'second-semester'),
        ('nigerian-peoples-and-culture', 'ehrm', '100-level', 'second-semester'),
        ('nigerian-peoples-and-culture', 'finance', '100-level', 'second-semester'),
        ('principles-business-administration-2', 'business-administration', '200-level', 'second-semester'),
        ('quantitative-analysis-management', 'business-administration', '200-level', 'second-semester'),
        ('philosophy-logic-human-existence', 'accounting', '200-level', 'second-semester'),
        ('philosophy-logic-human-existence', 'business-administration', '200-level', 'second-semester'),
        ('philosophy-logic-human-existence', 'actuarial-science', '200-level', 'second-semester'),
        ('philosophy-logic-human-existence', 'taxation', '200-level', 'second-semester'),
        ('philosophy-logic-human-existence', 'insurance', '200-level', 'second-semester'),
        ('philosophy-logic-human-existence', 'procurement', '200-level', 'second-semester'),
        ('philosophy-logic-human-existence', 'ehrm', '200-level', 'second-semester'),
        ('philosophy-logic-human-existence', 'finance', '200-level', 'second-semester'),
        ('introduction-financial-management', 'business-administration', '200-level', 'second-semester'),
        ('introduction-financial-management', 'insurance', '200-level', 'second-semester'),
        ('bua218', 'business-administration', '200-level', 'second-semester')
    )
    select count(*)::int
    from prior_confirmed
    where exists (
      select 1
      from public.course_applicability
      join public.institutional_courses
        on institutional_courses.id = course_applicability.institutional_course_id
      join public.courses
        on courses.id = institutional_courses.repository_course_id
      join public.departments
        on departments.id = course_applicability.department_id
      join public.academic_levels
        on academic_levels.id = course_applicability.academic_level_id
      join public.academic_periods
        on academic_periods.id = course_applicability.academic_period_id
      where courses.content_key = prior_confirmed.content_key
        and departments.key = prior_confirmed.department_key
        and academic_levels.key = prior_confirmed.academic_level_key
        and academic_periods.key = prior_confirmed.academic_period_key
    )
  ),
  38,
  'all thirty-eight previously confirmed mappings remain represented through catalogue links'
);

select is(
  (
    select count(*)::int
    from public.course_applicability
    join public.institutional_courses
      on institutional_courses.id = course_applicability.institutional_course_id
    where institutional_courses.repository_course_id is not null
  ),
  187,
  'the prior 178 linked mappings remain, the three new banks expose exactly five more, and part A adds ACC-CM303, LAG-ACS317 and ACC121 to three lists and links LAG-PRM109 on its one'
);

select is(
  (
    select count(*)::int
    from public.course_applicability
    join public.institutional_courses
      on institutional_courses.id = course_applicability.institutional_course_id
    join public.departments
      on departments.id = course_applicability.department_id
    join public.academic_levels
      on academic_levels.id = course_applicability.academic_level_id
    join public.academic_periods
      on academic_periods.id = course_applicability.academic_period_id
    where institutional_courses.course_code = 'GST112'
      and departments.key = 'business-administration'
      and academic_levels.key = '200-level'
      and academic_periods.key = 'second-semester'
  ),
  0,
  'the uncertain BUA 200L Second Semester GST112 row is absent'
);

select is(
  (
    select array_agg(course_code order by course_code)
    from public.institutional_courses
    where is_free
  ),
  array['ENT211', 'GST102', 'GST111', 'GST112', 'GST212']::text[],
  'the four source-identified GST courses and ENT211 (20261130110000) own free-tier status'
);

select ok(
  not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'courses'
      and column_name = 'is_free'
  )
  and not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'institutional_courses'
      and column_name = 'is_shared'
  ),
  'free and shared classifications have separate owners rather than being conflated'
);

select is(
  jsonb_build_object(
    'true', (
      select array_agg(content_key order by content_key)
      from public.courses where is_shared is true
    ),
    'false', (
      select array_agg(content_key order by content_key)
      from public.courses where is_shared is false
    ),
    'unknown', (
      select array_agg(content_key order by content_key)
      from public.courses where is_shared is null
    )
  ),
  jsonb_build_object(
    'true', array[
      'entrepreneurship-innovation',
      'introduction-financial-management',
      'nigerian-peoples-and-culture',
      'philosophy-logic-human-existence',
      'use-of-english'
    ]::text[],
    'false', array[
      'bua218',
      'business-statistics',
      'leadership-governance',
      'principles-business-administration',
      'principles-business-administration-2',
      'quantitative-analysis-management'
    ]::text[],
    'unknown', array[
      'applications-computer-finance',
      'auditing-assurance-1',
      'business-law-1-mercantile-law',
      'business-mathematics',
      'business-start-up',
      'business-statistics-1',
      'business-statistics-2',
      'business-taxation-1',
      'business-taxation-2',
      'conflict-management-workplace',
      'constitutional-law-1',
      'consumer-behaviour',
      'corporate-governance-accounting-ethics',
      'differential-calculus-actuarial-science',
      'e-commerce',
      'econometrics-finance',
      'economics-insurance',
      'economics-insurance-acs-cm207',
      'elements-banking',
      'elements-labour-management-relations',
      'entrepreneurship-finance',
      'essentials-supply-chain-management',
      'financial-accounting-1',
      'financial-management',
      'financial-management-fin-cm313',
      'financial-management-fin313',
      'financial-planning-control',
      'financial-reporting-1',
      'financial-systems-nigeria',
      'foundation-employment-relations',
      'fundamentals-deposit-insurance',
      'human-resource-planning-administration',
      'industrial-organisational-behaviour',
      'innovation-management',
      'insurance-broking',
      'international-labour-institutions',
      'international-organisational-behaviour',
      'introduction-actuarial-science',
      'introduction-business-1',
      'introduction-computer',
      'introduction-cost-accounting',
      'introduction-finance',
      'introduction-finance-fin-cm101',
      'introduction-financial-accounting-1',
      'introduction-human-resource-management',
      'introduction-insurance',
      'introduction-macroeconomics',
      'introduction-microeconomics',
      'introduction-procurement-1',
      'introduction-psychology',
      'introduction-sociology-1',
      'introduction-taxation-1',
      'introductory-actuarial-finance',
      'labour-administration-inspection',
      'labour-history',
      'law-banking',
      'law-tort',
      'legal-methods-1',
      'liability-insurance',
      'life-assurance',
      'management-accounting',
      'management-financial-institutions',
      'management-theory',
      'managerial-economics',
      'marketing-communication',
      'mathematical-statistics-actuarial-science',
      'mathematics-business',
      'mathematics-business-acs213',
      'monetary-fiscal-policies',
      'motor-insurance',
      'nigeria-legal-system-1',
      'operations-management',
      'philosophy-logic-science',
      'principles-economics',
      'principles-economics-1',
      'principles-finance',
      'principles-management',
      'principles-marketing',
      'principles-marketing-lag-prm109',
      'procurement-planning-budgeting',
      'production-operation-management',
      'project-quality-management-procurement',
      'property-pecuniary-insurance-1',
      'public-sector-human-resource-management',
      'research-methods-finance',
      'risk-management-1',
      'statistics-2',
      'structure-nigerian-economy',
      'supply-chain-management',
      'trade-unions-employers-associations'
    ]::text[]
  ),
  'seeded sharing classifications remain exactly intact; the eighty-five official-bank identities and the study guide course are unresolved'
);

select is(
  (
    select array_agg(
      institutional_courses.course_code || '=' || coalesce(courses.content_key, 'unlinked')
      order by institutional_courses.course_code
    )
    from public.institutional_courses
    left join public.courses
      on courses.id = institutional_courses.repository_course_id
    where course_code in (
      'EHR206', 'HER206',
      'ACS207', 'ACS-CM207',
      'FIN101', 'FIN-CM101',
      'FIN120', 'FIN-CM210',
      'IRP121', 'LAG-EHR222',
      'ACC121', 'ACC-CM204'
    )
  ),
  array[
    'ACC-CM204=unlinked',
    'ACC121=introduction-cost-accounting',
    'ACS-CM207=economics-insurance-acs-cm207',
    'ACS207=economics-insurance',
    'EHR206=unlinked',
    'FIN-CM101=introduction-finance-fin-cm101',
    'FIN-CM210=unlinked',
    'FIN101=introduction-finance',
    'FIN120=unlinked',
    'HER206=unlinked',
    'IRP121=unlinked',
    'LAG-EHR222=unlinked'
  ]::text[],
  'ambiguous code/title relationships remain separate: FIN101 and ACS207 link to their own official banks, FIN-CM101 and ACS-CM207 to their copies of FIN101 and ACS207 (owner, 28 Nov and 1 Dec 2026) and ACC121 to the course made for its study guide; the other seven stay unlinked'
);

select is(
  (
    select count(*)::int
    from pg_class
    where oid in (
      'public.courses'::regclass,
      'public.institutional_courses'::regclass,
      'public.course_applicability'::regclass
    ) and relrowsecurity
  ),
  3,
  'RLS is enabled on all three platform-owned course tables'
);

select is(
  (
    select count(*)::int
    from pg_policies
    where schemaname = 'public'
      and tablename in (
        'courses', 'institutional_courses', 'course_applicability'
      )
      and cmd = 'SELECT' and permissive = 'PERMISSIVE'
  ),
  3,
  'all course ownership tables have authenticated read policies only'
);

select * from finish();

rollback;
