-- Seeded after free_access_december_launched.sql: free access that started after the new end (possible only if the
-- 20 December migration ran later than 20 December) and ends at the old one. Moving its end would put it before its
-- start, so 20261128200100_free_until_20_december.sql must stop whole at its closing check.
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at
)
values
  ('00000000-0000-0000-0000-000000000000', 'fb100000-0000-4000-8000-000000000007',
   'authenticated', 'authenticated', 'december-7@example.test', 'fixture-only',
   timestamptz '2026-11-01 10:05:00+01', '{"provider":"email","providers":["email"]}', '{}',
   timestamptz '2026-11-01 10:00:00+01', timestamptz '2026-11-01 10:05:00+01');

update public.profiles
   set first_name = 'Ada',
       department_id = '10000000-0000-4000-8000-000000000002',
       academic_level_id = '20000000-0000-4000-8000-000000000002',
       academic_period_id = '30000000-0000-4000-8000-000000000001'
 where id = 'fb100000-0000-4000-8000-000000000007';

insert into public.entitlement_grants (
  id, user_id, source, trial_policy, starts_at, ends_at, created_at, created_by, ai_terms, ai_units, reference
)
values
  ('fb200000-0000-4000-8000-000000000007', 'fb100000-0000-4000-8000-000000000007', 'early_access', null,
   timestamptz '2026-12-22 10:00:00+01', timestamptz '2026-12-31 00:00:00+01', timestamptz '2026-12-22 10:00:00+01',
   'student', 'uncapped', null, '{"claim": "site", "profile_revision": 1}');
