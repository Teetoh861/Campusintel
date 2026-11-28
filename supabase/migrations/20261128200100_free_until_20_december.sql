-- supabase/migrations/20261128200100_free_until_20_december.sql — Free access ends at the end of 20 December 2026,
-- Africa/Lagos, not 30 December (owner change, 28 November 2026). Students see it as "Free until 20 December".
-- 1. The one policy end, early_access_claim_cutoff, moves to 2026-12-21 00:00:00+01: free access can be claimed from the
--    actual launch until then, and every claim ends then, as since 20261126100000.
-- 2. On a database whose launch is recorded, the stored close follows it (trigger entitlement_policy_fix_claim_close,
--    20261126100000), and free access granted until the old end now ends at the new one, each move audited with both
--    ends. Only the test site has such grants. A grant claimed under the one-month rule keeps its own end (D2): it never
--    ended at the old end.
-- 3. Nothing else changes. claim_early_access, early_access_claim_eligibility, early_access_claim_open,
--    early_access_month_end and discovery_early_access_bars read the stored close and are unchanged.
-- The whole change, or none of it: it aborts unless the close and those grants moved.
-- Superseded: the end of 30 December (20261126100000:1-3, :246-276).

-- ---------------------------------------------------------------------------
-- The one end. The trigger moves the stored close with it on a launched database and leaves it null otherwise.
-- ---------------------------------------------------------------------------
update private.entitlement_policy set early_access_claim_cutoff = timestamptz '2026-12-21 00:00:00+01'
  where singleton = true;

-- ---------------------------------------------------------------------------
-- Free access granted until the old end ends at the new one, revoked or not, so no grant outlasts the policy end. A
-- grant that started at or after the new end cannot be moved (its end would come before its start); the check below
-- then stops the migration.
-- ---------------------------------------------------------------------------
with moved as (
  update public.entitlement_grants set ends_at = timestamptz '2026-12-21 00:00:00+01'
    where source = 'early_access' and ends_at = timestamptz '2026-12-31 00:00:00+01'
      and starts_at < timestamptz '2026-12-21 00:00:00+01'
    returning id, user_id
)
insert into private.entitlement_events (user_id, grant_id, event, actor, detail)
  select moved.user_id, moved.id, 'early-access.end-moved', 'migration:20261128200100',
    jsonb_build_object('from', timestamptz '2026-12-31 00:00:00+01', 'to', timestamptz '2026-12-21 00:00:00+01')
  from moved;

comment on column private.entitlement_policy.early_access_claim_cutoff is
  'The end of 20 December 2026, Africa/Lagos: free access can be claimed from the actual launch until this instant, and every claim ends at it (owner change, 28 November 2026; 20261128200100, which moved it from the end of 30 December).';
comment on function private.early_access_month_end(timestamptz) is
  'The end of free access claimed at p_start: since 20261126100000 the stored claim close (since 20261128200100 the end of 20 December 2026, Lagos) for every claim, whatever p_start; null before a launch is recorded. The name is historical: claim_early_access and early_access_claim_eligibility call it.';

-- ---------------------------------------------------------------------------
-- The whole change, or none of it: the close moved with the end on a launched database, and no free access still ends
-- at the old end.
-- ---------------------------------------------------------------------------
do $$
begin
  if (select count(*) from private.entitlement_policy) <> 1
      or (select count(*) from private.entitlement_policy
        where early_access_claim_cutoff = timestamptz '2026-12-21 00:00:00+01'
          and early_access_claim_closes_at is not distinct from
            case when actual_launch_at is not null then early_access_claim_cutoff end
          -- The last Lagos day of free access is 20 December.
          and ((early_access_claim_cutoff - interval '1 microsecond') at time zone 'Africa/Lagos')::date
            = date '2026-12-20') <> 1
      or exists (select 1 from public.entitlement_grants
        where source = 'early_access' and ends_at = timestamptz '2026-12-31 00:00:00+01') then
    raise exception 'Free access: expected the one policy row to close claims and end free access at the end of 20 December 2026 (Lagos), and no free access to end at the end of 30 December';
  end if;
end;
$$;
