-- Seeded after a local reset stopped at the last migration before 20261128200100_free_until_20_december.sql: a database
-- that recorded its launch, and had free access claimed, while free access ended at the end of 30 December, as the test
-- site has. Fixed instants only, so the scenario is the same on any run date; free_access_20_december_upgrade.test.sql
-- compares every planted row with literals after the migration.

-- Six confirmed students with a session and Business Administration 200L First Semester, created as
-- supabase/tests/early_access_claim.test.sql creates them. The selection comes before the grants, so the grant insert
-- trigger binds each one to the student's department and the running semester, as a claim does.
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at
)
select '00000000-0000-0000-0000-000000000000', ('fb100000-0000-4000-8000-00000000000' || n)::uuid,
  'authenticated', 'authenticated', 'december-' || n || '@example.test', 'fixture-only',
  timestamptz '2026-11-01 10:05:00+01', '{"provider":"email","providers":["email"]}', '{}',
  timestamptz '2026-11-01 10:00:00+01', timestamptz '2026-11-01 10:05:00+01'
from generate_series(1, 6) n;

insert into auth.sessions (id, user_id, created_at, updated_at)
select ('fb300000-0000-4000-8000-00000000000' || n)::uuid, ('fb100000-0000-4000-8000-00000000000' || n)::uuid,
  timestamptz '2026-11-13 08:30:00+01', timestamptz '2026-11-13 08:30:00+01'
from generate_series(1, 6) n;

update public.profiles
   set first_name = 'Ada',
       department_id = '10000000-0000-4000-8000-000000000002',
       academic_level_id = '20000000-0000-4000-8000-000000000002',
       academic_period_id = '30000000-0000-4000-8000-000000000001'
 where id in (select ('fb100000-0000-4000-8000-00000000000' || n)::uuid from generate_series(1, 6) n);

-- The launch, on 13 November at 09:00 Lagos. A plain update, because admin_activate_public_launch takes the wall clock;
-- the trigger then stores the close at the policy end, the end of 30 December (2026-12-31 00:00:00+01).
update private.entitlement_policy
   set actual_launch_at = timestamptz '2026-11-13 09:00:00+01'
 where singleton = true;
insert into private.entitlement_events (occurred_at, user_id, grant_id, event, actor, detail)
values
  (timestamptz '2026-11-13 09:00:00+01', null, null, 'operator.public-launch', 'operator:founder',
   '{"reason": "public launch", "actual_launch_at": "2026-11-13T08:00:00+00:00", "planned_launch_at": "2026-10-24T23:00:00+00:00", "claim_closes_at": "2026-12-30T23:00:00+00:00", "short_window": false}');

-- 1 claimed free access until the end of 30 December and has it running, with its address record and its audit row;
-- 2 claimed it too and the operator revoked it; 3 claimed a month under the old rule (D2), to 13 December; 4 claimed a
-- month that ends one minute before the old end, so not at it; 5 holds full access from the team ending at the old end,
-- which is not free access; 6 had a free pass and never free access.
insert into public.entitlement_grants (
  id, user_id, source, trial_policy, starts_at, ends_at, created_at, created_by,
  ai_terms, ai_units, reference, revoked_at, revoked_by, revoke_reason
)
values
  ('fb200000-0000-4000-8000-000000000001', 'fb100000-0000-4000-8000-000000000001', 'early_access', null,
   timestamptz '2026-11-27 10:00:00+01', timestamptz '2026-12-31 00:00:00+01', timestamptz '2026-11-27 10:00:00+01',
   'student', 'uncapped', null, '{"claim": "site", "profile_revision": 1}', null, null, null),
  ('fb200000-0000-4000-8000-000000000002', 'fb100000-0000-4000-8000-000000000002', 'early_access', null,
   timestamptz '2026-11-27 11:00:00+01', timestamptz '2026-12-31 00:00:00+01', timestamptz '2026-11-27 11:00:00+01',
   'student', 'uncapped', null, '{"claim": "site", "profile_revision": 1}',
   timestamptz '2026-11-27 12:00:00+01', 'operator:founder', 'Revoked before the change'),
  ('fb200000-0000-4000-8000-000000000003', 'fb100000-0000-4000-8000-000000000003', 'early_access', null,
   timestamptz '2026-11-13 09:00:00+01', timestamptz '2026-12-13 09:00:00+01', timestamptz '2026-11-13 09:00:00+01',
   'student', 'uncapped', null, '{"claim": "site", "profile_revision": 1}', null, null, null),
  ('fb200000-0000-4000-8000-000000000004', 'fb100000-0000-4000-8000-000000000004', 'early_access', null,
   timestamptz '2026-11-30 23:59:00+01', timestamptz '2026-12-30 23:59:00+01', timestamptz '2026-11-30 23:59:00+01',
   'student', 'uncapped', null, '{"claim": "site", "profile_revision": 1}', null, null, null),
  ('fb200000-0000-4000-8000-000000000005', 'fb100000-0000-4000-8000-000000000005', 'manual', null,
   timestamptz '2026-11-20 10:00:00+01', timestamptz '2026-12-31 00:00:00+01', timestamptz '2026-11-20 10:00:00+01',
   'operator:founder', 'none', null, '{}', null, null, null),
  ('fb200000-0000-4000-8000-000000000006', 'fb100000-0000-4000-8000-000000000006', 'trial', 'discovery',
   timestamptz '2026-11-24 12:00:00+01', timestamptz '2026-11-27 12:00:00+01', timestamptz '2026-11-24 12:00:00+01',
   'student', 'capped', 1, '{}', null, null, null);
insert into private.early_access_claims (claim_hash, key_version, user_id, grant_id, claimed_at, expires_at)
values
  ('5d3c1f4e9a7b2c6d8e0f1a3b5c7d9e1f2a4b6c8d0e2f4a6b8c0d2e4f6a8b0c2d', 1, 'fb100000-0000-4000-8000-000000000001',
   'fb200000-0000-4000-8000-000000000001', timestamptz '2026-11-27 10:00:00+01', timestamptz '2031-11-27 10:00:00+01');
insert into private.entitlement_events (occurred_at, user_id, grant_id, event, actor, detail)
values
  (timestamptz '2026-11-27 10:00:00+01', 'fb100000-0000-4000-8000-000000000001', 'fb200000-0000-4000-8000-000000000001',
   'early-access.claimed', 'student',
   '{"starts_at": "2026-11-27T09:00:00+00:00", "ends_at": "2026-12-30T23:00:00+00:00", "profile_revision": 1}');

-- The scenario is the one intended only if the reset stopped before the 20 December migration: the policy ends free
-- access at the end of 30 December, and the stored close followed it when the launch was recorded.
do $$
begin
  if (select count(*) from private.entitlement_policy
      where actual_launch_at = timestamptz '2026-11-13 09:00:00+01'
        and early_access_claim_cutoff = timestamptz '2026-12-31 00:00:00+01'
        and early_access_claim_closes_at = timestamptz '2026-12-31 00:00:00+01') <> 1 then
    raise exception 'free_access_december_launched.sql: expected a launch on 13 November 09:00 (Lagos) with the claim closing, and free access ending, at the end of 30 December';
  end if;
end;
$$;
