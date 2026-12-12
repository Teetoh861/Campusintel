-- supabase/migrations/20261212100000_direct_entry_gst.sql
-- Direct Entry students join at 200 Level but still take the first-year GST courses (owner, 12 Dec 2026). A 200 Level
-- student may add them to their course list, optionally, and change the choice at any time. The courses on offer come from
-- the catalogue: the free courses that apply at 100 Level to the student's department in their current semester (today
-- GST111 and GST102 in First Semester, GST112 in Second Semester). Free courses only, so nothing locks or unlocks: no
-- access, plan, entitlement, price or catalogue change, and the semester's course lock does not apply.
--
-- No API role can reach the table. The functions below read and write it for the signed-in student (auth.uid()) only.

-- ---------------------------------------------------------------------------
-- Each student's Direct Entry courses
-- ---------------------------------------------------------------------------
create table private.direct_entry_courses (
  user_id uuid not null references auth.users (id) on delete cascade,
  institutional_course_id uuid not null references public.institutional_courses (id) on delete restrict,
  added_at timestamptz not null default clock_timestamp(),
  primary key (user_id, institutional_course_id)
);
alter table private.direct_entry_courses enable row level security;
revoke all on table private.direct_entry_courses from public, anon, authenticated, service_role;
comment on table private.direct_entry_courses is
  'First-year GST courses a 200 Level (Direct Entry) student added to their course list. A row shows only while its course is in the student''s current offer (private.direct_entry_offer), so a semester or level change hides it without deleting it. Deleted with the account.';

-- ---------------------------------------------------------------------------
-- The offer, derived from the catalogue
-- ---------------------------------------------------------------------------
-- Free courses that apply at 100 Level to the student's department in their current semester, while the student is at
-- 200 Level; never a course already on their own list. One row per course: its 100 Level applicability row.
create function private.direct_entry_offer(p_user uuid)
returns setof public.course_applicability
language sql stable security definer set search_path = '' as $$
  select a.*
  from public.profiles p
  join public.academic_levels own_level on own_level.id = p.academic_level_id and own_level.key = '200-level'
  join public.academic_levels first_year on first_year.key = '100-level'
  join public.course_applicability a on a.department_id = p.department_id
    and a.academic_level_id = first_year.id and a.academic_period_id = p.academic_period_id
  join public.institutional_courses c on c.id = a.institutional_course_id and c.is_free
  where p.id = p_user
    and not exists (select 1 from public.course_applicability listed
      where listed.institutional_course_id = a.institutional_course_id and listed.department_id = p.department_id
        and listed.academic_level_id = p.academic_level_id and listed.academic_period_id = p.academic_period_id);
$$;

-- ---------------------------------------------------------------------------
-- Read: this semester's offer, and which of it the student added
-- ---------------------------------------------------------------------------
-- Empty for a student at any level but 200. Each row carries its added flag as a computed field:
-- get_my_direct_entry_courses?select=...,added:direct_entry_added
create function public.get_my_direct_entry_courses()
returns setof public.course_applicability
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not private.has_live_account_session() then
    raise exception 'Account session required' using errcode = '42501';
  end if;
  return query select o.* from private.direct_entry_offer(auth.uid()) o order by o.institutional_course_id;
end;
$$;

-- True only for a row of the signed-in student's current offer that they added; false for any other row or student.
create function public.direct_entry_added(public.course_applicability)
returns boolean
language sql stable security definer set search_path = '' as $$
  select private.has_live_account_session() and exists (
    select 1 from private.direct_entry_offer(auth.uid()) o
    join private.direct_entry_courses d on d.user_id = auth.uid() and d.institutional_course_id = o.institutional_course_id
    where o.institutional_course_id = $1.institutional_course_id and o.department_id = $1.department_id
      and o.academic_level_id = $1.academic_level_id and o.academic_period_id = $1.academic_period_id);
$$;

-- ---------------------------------------------------------------------------
-- Write: set the student's choice from this semester's offer
-- ---------------------------------------------------------------------------
-- Adds the ticked courses and removes the unticked ones in one transaction, and returns the student's courses from the
-- offer afterwards; saving the same picks again changes nothing. Courses from another semester's offer are kept. Refuses
-- without a live session (42501), a malformed list (22023), a student not at 200 Level and any course outside the offer
-- (CI424). Lock order: account, profile (held still while the offer is read), then one save at a time per student.
create function public.save_direct_entry_courses(p_course_ids uuid[])
returns uuid[]
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.require_live_account();
  v_offer uuid[];
  v_picks uuid[];
begin
  -- A flat list of at most 20 courses (the app sends fewer), none of them missing; checked in this order.
  if p_course_ids is null or coalesce(array_ndims(p_course_ids), 1) <> 1 or cardinality(p_course_ids) > 20 then
    raise exception 'Course identities required' using errcode = '22023';
  end if;
  if array_position(p_course_ids, null) is not null then
    raise exception 'Course identities required' using errcode = '22023';
  end if;
  perform 1 from public.profiles where id = v_user for share;
  perform pg_advisory_xact_lock(hashtextextended('direct-entry-courses:' || v_user::text, 0));
  if not exists (select 1 from public.profiles p join public.academic_levels l on l.id = p.academic_level_id
      where p.id = v_user and l.key = '200-level') then
    raise exception 'First-year GST courses are added at 200 Level' using errcode = 'CI424';
  end if;
  select coalesce(array_agg(o.institutional_course_id), '{}') into v_offer from private.direct_entry_offer(v_user) o;
  select coalesce(array_agg(distinct c), '{}') into v_picks from unnest(p_course_ids) c;
  if not v_picks <@ v_offer then
    raise exception 'Not a first-year GST course for this student this semester' using errcode = 'CI424';
  end if;
  delete from private.direct_entry_courses
    where user_id = v_user and institutional_course_id = any (v_offer) and institutional_course_id <> all (v_picks);
  insert into private.direct_entry_courses (user_id, institutional_course_id)
    select v_user, c from unnest(v_picks) c
    on conflict (user_id, institutional_course_id) do nothing;
  return array(select d.institutional_course_id from private.direct_entry_courses d
    where d.user_id = v_user and d.institutional_course_id = any (v_offer) order by d.institutional_course_id);
end;
$$;

revoke all on function private.direct_entry_offer(uuid), public.get_my_direct_entry_courses(),
  public.direct_entry_added(public.course_applicability), public.save_direct_entry_courses(uuid[])
  from public, anon, authenticated, service_role;
grant execute on function public.get_my_direct_entry_courses(), public.direct_entry_added(public.course_applicability),
  public.save_direct_entry_courses(uuid[]) to authenticated;
