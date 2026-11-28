-- Run only through run.sh, after free_access_december_launched.sql and free_access_december_unmovable.sql were seeded at
-- the last migration before 20261128200100_free_until_20_december.sql and that migration was refused at its closing
-- check: free access that started after the new end cannot end at it. Nothing of the migration may remain.
begin;

select plan(5);

select is(
  (select jsonb_build_object('cutoff', early_access_claim_cutoff, 'closes', early_access_claim_closes_at)
    from private.entitlement_policy),
  jsonb_build_object('cutoff', timestamptz '2026-12-31 00:00:00+01', 'closes', timestamptz '2026-12-31 00:00:00+01'),
  'the policy still closes the claim, and ends free access, at the end of 30 December'
);

select is(
  (select jsonb_agg(jsonb_build_array(id, ends_at) order by id) from public.entitlement_grants
    where source = 'early_access' and ends_at = timestamptz '2026-12-31 00:00:00+01'),
  jsonb_build_array(
    jsonb_build_array('fb200000-0000-4000-8000-000000000001', timestamptz '2026-12-31 00:00:00+01'),
    jsonb_build_array('fb200000-0000-4000-8000-000000000002', timestamptz '2026-12-31 00:00:00+01'),
    jsonb_build_array('fb200000-0000-4000-8000-000000000007', timestamptz '2026-12-31 00:00:00+01')),
  'no grant moved: the ones that could have, and the one that could not, all keep the old end'
);

select is(
  (select jsonb_build_array(starts_at, ends_at) from public.entitlement_grants
    where id = 'fb200000-0000-4000-8000-000000000007'),
  jsonb_build_array(timestamptz '2026-12-22 10:00:00+01', timestamptz '2026-12-31 00:00:00+01'),
  'the free access that started after the new end is as it was'
);

select is(
  (select count(*)::int from private.entitlement_events where event = 'early-access.end-moved'), 0,
  'and no move was audited'
);

select is(
  (select count(*)::int from supabase_migrations.schema_migrations where version = '20261128200100'), 0,
  'the migration is not recorded as applied'
);

select * from finish();
rollback;
