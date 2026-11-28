-- supabase/migrations/20261128200000_note_passage_removal.sql — A republished or withdrawn note loses its old passages
-- and the explanations written from it even when Campus Bot cannot read the new version. Fix to
-- 20261127300200_note_passage_publication.sql, whose one exception handler covered the whole trigger: a passage read that
-- failed rolled the removal back with it, so Campus Bot kept answering from the version that was no longer published.
-- The removal now runs outside the part that may fail. Only reading the note into passages is caught, so publishing still
-- never fails on a note Campus Bot cannot read: that note simply has no passages until it is published again. The
-- revision trigger still only fills a missing passage set and never removes a saved explanation. Both triggers, and the
-- function's privileges, stay as they are.
create or replace function private.refresh_note_passages() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_item public.managed_content_items;
begin
  if tg_table_name = 'managed_content_revisions' then
    -- A revision inserted after its published item, in one transaction as content migrations do: fill a missing set.
    select * into v_item from public.managed_content_items
      where id = new.item_id and kind = 'note' and published_revision = new.revision;
    if not found or exists (select 1 from private.note_passages where item_id = v_item.id) then return new; end if;
  else
    if new.kind <> 'note' then return new; end if;
    if tg_op = 'INSERT' and new.published_revision is null then return new; end if;
    if tg_op = 'UPDATE' and new.published_revision is not distinct from old.published_revision then return new; end if;
    v_item := new;
    -- Never undone by a failure below: Campus Bot must not answer from a version that is no longer published, and the
    -- course's "not covered" answers get another try.
    delete from private.note_passages where item_id = v_item.id;
    delete from private.campus_bot_explanations e
      where e.topic_item_id = v_item.id or (e.course_id = v_item.course_id and e.outcome = 'not-covered');
  end if;
  if v_item.published_revision is not null then
    begin
      insert into private.note_passages (item_id, ordinal, revision, course_id, heading, body)
        select v_item.id, p.ordinal, v_item.published_revision, v_item.course_id,
          left(coalesce(nullif(btrim(p.heading), ''), 'Notes'), 300), p.body
        from public.managed_content_revisions r
        cross join lateral private.note_passages_of(r.payload) p
        where r.item_id = v_item.id and r.revision = v_item.published_revision;
    exception when others then
      -- Internal only: publishing goes ahead, and the note has no passages.
      raise log 'Campus Bot passages unavailable for item % (%)', v_item.id, sqlstate;
    end;
  end if;
  return new;
end;
$$;
