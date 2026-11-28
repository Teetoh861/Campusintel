-- Run only through run.sh, after seeding free_access_december_launched.sql at the last migration before
-- 20261128200100_free_until_20_december.sql and applying the real migration: a database launched on 13 November at
-- 09:00 Lagos whose claim closed, and whose free access ended, at the end of 30 December. Every expectation is a fixed
-- instant or a literal, so the file passes on any run date.
begin;

select plan(18);

-- The policy row ------------------------------------------------------------------------------------------------------
select is(
  (select jsonb_build_object('cutoff', early_access_claim_cutoff, 'closes', early_access_claim_closes_at)
    from private.entitlement_policy),
  jsonb_build_object('cutoff', timestamptz '2026-12-21 00:00:00+01', 'closes', timestamptz '2026-12-21 00:00:00+01'),
  'free access can be claimed until, and ends at, the end of 20 December (Lagos): the close moved with the end'
);

select is(
  (select jsonb_build_object('launch', actual_launch_at, 'days', early_access_enrollment_days,
      'duration', early_access_duration)
    from private.entitlement_policy),
  jsonb_build_object('launch', timestamptz '2026-11-13 09:00:00+01', 'days', 10, 'duration', interval '1 mon'),
  'the recorded launch and the retired claim days and month length are unchanged'
);

-- The window, at explicit instants ------------------------------------------------------------------------------------
select ok(
  private.early_access_claim_open(timestamptz '2026-12-20 23:59:59+01'),
  'free access can still be claimed in the last second of 20 December (Lagos)'
);

select is(
  (select array_agg(private.early_access_claim_open(instant) order by instant)
    from unnest(array[timestamptz '2026-12-21 00:00:00+01', timestamptz '2026-12-25 12:00:00+01',
      timestamptz '2026-12-30 23:59:59+01']) as t(instant)),
  array[false, false, false],
  'and not from midnight, the end of 20 December, nor in the days the old end still allowed'
);

select is(
  (select array_agg(distinct private.early_access_month_end(instant))
    from unnest(array[timestamptz '2026-11-13 09:00:00+01', timestamptz '2026-12-01 09:00:00+01',
      timestamptz '2026-12-20 23:59:59+01', timestamptz '2026-12-30 12:00:00+01']) as t(instant)),
  array[timestamptz '2026-12-21 00:00:00+01'],
  'free access claimed at any instant ends at the stored close, the end of 20 December (Lagos)'
);

-- What the operator reads back after applying it (early-access-report) ------------------------------------------------
select is(
  (select jsonb_build_object('cutoff', (r->>'claim_cutoff')::timestamptz,
      'closes', (r->>'claim_closes_at')::timestamptz, 'claimed', r->'months'->'claimed', 'revoked', r->'months'->'revoked')
    from public.admin_early_access_report() r),
  jsonb_build_object('cutoff', timestamptz '2026-12-21 00:00:00+01', 'closes', timestamptz '2026-12-21 00:00:00+01',
    'claimed', 4, 'revoked', 1),
  'the report names the new end as the cutoff and the close, and counts the same four claims'
);

-- Every planted grant, compared with what the seed wrote --------------------------------------------------------------
-- A grant's columns as the seed wrote them, and the semester the insert trigger bound it to.
create function pg_temp.grant_row(p_id uuid) returns jsonb language sql stable as $$
  select jsonb_build_object('user', g.user_id, 'source', g.source, 'policy', g.trial_policy, 'starts', g.starts_at,
    'ends', g.ends_at, 'created', g.created_at, 'by', g.created_by, 'ai', g.ai_terms, 'units', g.ai_units,
    'reference', g.reference, 'revoked', g.revoked_at, 'revoked_by', g.revoked_by, 'reason', g.revoke_reason,
    'department', g.course_department_id,
    'first_semester_2026', g.course_term_id = (select t.id from private.academic_terms t
      where t.session_label = '2026/2027' and t.academic_period_id = '30000000-0000-4000-8000-000000000001'))
  from public.entitlement_grants g where g.id = p_id
$$;
-- The seed's columns for a free access claim, with its own start, end and revocation.
create function pg_temp.claim_row(p_user uuid, p_starts timestamptz, p_ends timestamptz,
  p_revoked timestamptz default null) returns jsonb language sql immutable as $$
  select jsonb_build_object('user', p_user, 'source', 'early_access', 'policy', null, 'starts', p_starts, 'ends', p_ends,
    'created', p_starts, 'by', 'student', 'ai', 'uncapped', 'units', null,
    'reference', '{"claim": "site", "profile_revision": 1}'::jsonb, 'revoked', p_revoked,
    'revoked_by', case when p_revoked is not null then 'operator:founder' end,
    'reason', case when p_revoked is not null then 'Revoked before the change' end,
    'department', '10000000-0000-4000-8000-000000000002', 'first_semester_2026', true)
$$;

select is(
  pg_temp.grant_row('fb200000-0000-4000-8000-000000000001'),
  pg_temp.claim_row('fb100000-0000-4000-8000-000000000001', timestamptz '2026-11-27 10:00:00+01',
    timestamptz '2026-12-21 00:00:00+01'),
  'running free access that ended at the end of 30 December now ends at the end of 20 December; nothing else changed'
);

select is(
  pg_temp.grant_row('fb200000-0000-4000-8000-000000000002'),
  pg_temp.claim_row('fb100000-0000-4000-8000-000000000002', timestamptz '2026-11-27 11:00:00+01',
    timestamptz '2026-12-21 00:00:00+01', timestamptz '2026-11-27 12:00:00+01'),
  'a revoked claim with the old end gets the new end and stays revoked'
);

select is(
  pg_temp.grant_row('fb200000-0000-4000-8000-000000000003'),
  pg_temp.claim_row('fb100000-0000-4000-8000-000000000003', timestamptz '2026-11-13 09:00:00+01',
    timestamptz '2026-12-13 09:00:00+01'),
  'a month claimed under the old rule keeps its own end, 13 December at 09:00 (D2)'
);

select is(
  pg_temp.grant_row('fb200000-0000-4000-8000-000000000004'),
  pg_temp.claim_row('fb100000-0000-4000-8000-000000000004', timestamptz '2026-11-30 23:59:00+01',
    timestamptz '2026-12-30 23:59:00+01'),
  'a month ending one minute before the old end keeps it: only free access ending at the old end moves'
);

select is(
  (select jsonb_build_array(g.source, g.starts_at, g.ends_at, g.ai_terms, g.revoked_at) from public.entitlement_grants g
    where g.id = 'fb200000-0000-4000-8000-000000000005'),
  jsonb_build_array('manual', timestamptz '2026-11-20 10:00:00+01', timestamptz '2026-12-31 00:00:00+01', 'none', null),
  'full access from the team that ends at the old end is not free access, and keeps its end'
);

select is(
  (select jsonb_build_array(g.source, g.trial_policy, g.starts_at, g.ends_at, g.ai_terms, g.ai_units)
    from public.entitlement_grants g where g.id = 'fb200000-0000-4000-8000-000000000006'),
  jsonb_build_array('trial', 'discovery', timestamptz '2026-11-24 12:00:00+01', timestamptz '2026-11-27 12:00:00+01',
    'capped', 1),
  'the free pass keeps its window and its Campus Bot set'
);

select is(
  (select jsonb_build_object('all', count(*), 'early_access', count(*) filter (where source = 'early_access'),
      'old_end', count(*) filter (where source = 'early_access' and ends_at = timestamptz '2026-12-31 00:00:00+01'))
    from public.entitlement_grants),
  '{"all": 6, "early_access": 4, "old_end": 0}'::jsonb,
  'no grant was added or removed, and no free access still ends at the end of 30 December'
);

-- The audit trail -----------------------------------------------------------------------------------------------------
select is(
  (select jsonb_agg(jsonb_build_object('user', user_id, 'grant', grant_id, 'actor', actor, 'detail', detail)
      order by grant_id)
    from private.entitlement_events where event = 'early-access.end-moved'),
  jsonb_build_array(
    jsonb_build_object('user', 'fb100000-0000-4000-8000-000000000001', 'grant', 'fb200000-0000-4000-8000-000000000001',
      'actor', 'migration:20261128200100',
      'detail', jsonb_build_object('from', timestamptz '2026-12-31 00:00:00+01', 'to', timestamptz '2026-12-21 00:00:00+01')),
    jsonb_build_object('user', 'fb100000-0000-4000-8000-000000000002', 'grant', 'fb200000-0000-4000-8000-000000000002',
      'actor', 'migration:20261128200100',
      'detail', jsonb_build_object('from', timestamptz '2026-12-31 00:00:00+01', 'to', timestamptz '2026-12-21 00:00:00+01'))),
  'each moved grant is audited once, with both ends'
);

select is(
  (select jsonb_agg(jsonb_build_object('at', occurred_at, 'user', user_id, 'grant', grant_id, 'event', event,
      'actor', actor, 'detail', detail) order by id)
    from private.entitlement_events where event in ('operator.public-launch', 'early-access.claimed')),
  jsonb_build_array(
    jsonb_build_object('at', timestamptz '2026-11-13 09:00:00+01', 'user', null, 'grant', null,
      'event', 'operator.public-launch', 'actor', 'operator:founder',
      'detail', '{"reason": "public launch", "actual_launch_at": "2026-11-13T08:00:00+00:00", "planned_launch_at": "2026-10-24T23:00:00+00:00", "claim_closes_at": "2026-12-30T23:00:00+00:00", "short_window": false}'::jsonb),
    jsonb_build_object('at', timestamptz '2026-11-27 10:00:00+01', 'user', 'fb100000-0000-4000-8000-000000000001',
      'grant', 'fb200000-0000-4000-8000-000000000001', 'event', 'early-access.claimed', 'actor', 'student',
      'detail', '{"starts_at": "2026-11-27T09:00:00+00:00", "ends_at": "2026-12-30T23:00:00+00:00", "profile_revision": 1}'::jsonb)),
  'the launch and claim audit rows keep their instants and details as written'
);

select is(
  (select jsonb_agg(jsonb_build_object('user', user_id, 'grant', grant_id, 'claimed', claimed_at, 'expires', expires_at))
    from private.early_access_claims),
  jsonb_build_array(jsonb_build_object('user', 'fb100000-0000-4000-8000-000000000001',
    'grant', 'fb200000-0000-4000-8000-000000000001', 'claimed', timestamptz '2026-11-27 10:00:00+01',
    'expires', timestamptz '2031-11-27 10:00:00+01')),
  'the address record of the claim keeps its five years, and none was added'
);

-- The plan read the pages ask -----------------------------------------------------------------------------------------
-- Student 1 is told free access ends at the end of 20 December; student 6, who never had it, that the claim closes then.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'fb100000-0000-4000-8000-000000000001',
  'role', 'authenticated', 'session_id', 'fb300000-0000-4000-8000-000000000001')::text, true);
select is(
  (select jsonb_build_object('source', e->'access'->>'source', 'access_ends', (e->'access'->>'ends_at')::timestamptz,
      'early_access_ends', (e->'early_access'->>'ends_at')::timestamptz)
    from public.get_my_entitlement() e),
  jsonb_build_object('source', 'early_access', 'access_ends', timestamptz '2026-12-21 00:00:00+01',
    'early_access_ends', timestamptz '2026-12-21 00:00:00+01'),
  'the plan read gives running free access the new end, so the pages say "Free until 20 December"'
);
select set_config('request.jwt.claims', json_build_object('sub', 'fb100000-0000-4000-8000-000000000006',
  'role', 'authenticated', 'session_id', 'fb300000-0000-4000-8000-000000000006')::text, true);
select is(
  (select (e->'early_access'->>'enrollment_closes_at')::timestamptz from public.get_my_entitlement() e),
  timestamptz '2026-12-21 00:00:00+01',
  'and says the claim closes at the end of 20 December'
);
reset role;

select * from finish();
rollback;
