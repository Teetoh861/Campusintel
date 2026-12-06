// Guarded publication of the owner's BUA305 correction of 6 Dec 2026 (bua305-6dec.cjs): each item's next revision, written,
// reviewed and published through managed-content history. The INS-CM201 layer's functions (ins-cm201-2dec-sql.cjs) without
// what only a replacement needs (new items, renumbering); an answer must still be bound to the revision its question publishes.
function functionsSql(layer, courseId, contentKey) {
  const fn = `private.${layer.name}`, state = `${fn}_state`
  return `create function ${state}(p_row jsonb, p_actor uuid) returns text
language plpgsql stable security invoker set search_path = '' as $state$
declare
  i public.managed_content_items;
  b integer := (p_row->>'base')::integer;
  next_payload jsonb;
  next_actor uuid;
  parent_published integer;
begin
  select * into i from public.managed_content_items where id = (p_row->>'itemId')::uuid;
  if i.id is null or i.course_id is distinct from (p_row->>'courseId')::uuid or i.kind is distinct from p_row->>'kind'
      or i.created_by is distinct from (p_row->>'createdBy')::uuid
      or i.source_key is distinct from p_row->>'sourceKey' or i.question_id is not null
      or i.parent_item_id is distinct from (p_row->>'parentItemId')::uuid
      or i.position is distinct from (p_row->>'position')::integer then return 'other'; end if;
  -- The question an answer is bound to publishes the same revision before and after: this layer does not change it.
  select published_revision into parent_published from public.managed_content_items where id = i.parent_item_id;
  if parent_published is distinct from (p_row->>'parentRevision')::integer then return 'other'; end if;
  if not exists (select 1 from public.managed_content_revisions where item_id = i.id and revision = b
      and md5(payload::text) = p_row->>'md5') then return 'other'; end if;
  select payload, authored_by into next_payload, next_actor from public.managed_content_revisions
    where item_id = i.id and revision = b + 1;
  if i.published_revision = b and i.approved_revision = b
      and i.published_parent_revision is not distinct from (p_row->>'beforeParent')::integer
      and (i.current_revision = b or (i.current_revision = b + 1 and next_actor = p_actor and next_payload = p_row->'after'))
    then return 'before'; end if;
  if i.current_revision = b + 1 and i.published_revision = b + 1 and i.approved_revision = b + 1
      and i.published_parent_revision is not distinct from (p_row->>'parentRevision')::integer
      and next_actor = p_actor and next_payload = p_row->'after' then return 'after'; end if;
  return 'other';
end;
$state$;

create function ${fn}(p_action text) returns text
language plpgsql security invoker set search_path = '' as $apply$
declare
  doc jsonb := private.content_rule_source('${layer.name}');
  actor uuid := (doc->>'actor')::uuid;
  source_state text;
  target_state text;
  row jsonb;
  i public.managed_content_items;
  revision integer;
  parent_revision integer;
begin
  if p_action is null or p_action not in ('apply', 'rollback') then raise exception 'BUA305 6 Dec: invalid action'; end if;
  perform 1 from public.courses where id = '${courseId}' and content_key = '${contentKey}' for update;
  if not found then raise exception 'BUA305 6 Dec: course identity differs'; end if;
  perform 1 from public.managed_content_items where course_id = '${courseId}' order by id for update;
  source_state := case when p_action = 'apply' then 'before' else 'after' end;
  target_state := case when p_action = 'apply' then 'after' else 'before' end;
  if not exists (select 1 from jsonb_array_elements(doc->'items') e where ${state}(e.value, actor) <> target_state) then
    return 'unchanged';
  end if;
  if exists (select 1 from jsonb_array_elements(doc->'items') e where ${state}(e.value, actor) <> source_state) then
    raise exception 'BUA305 6 Dec: publication differs from the expected source';
  end if;
  -- Apply writes the next revision once (a rollback leaves it in the history, and apply reuses it); both directions then
  -- review and publish the revision they restore. The transaction hides every intermediate state.
  for row in select value from jsonb_array_elements(doc->'items') order by value->>'itemId' loop
    select * into i from public.managed_content_items where id = (row->>'itemId')::uuid;
    revision := (row->>'base')::integer;
    if p_action = 'apply' and i.current_revision = revision then
      perform private.assert_managed_payload(row->>'kind', row->'after');
      insert into public.managed_content_revisions(item_id, revision, payload, authored_by)
        values(i.id, revision + 1, row->'after', actor);
      update public.managed_content_items set current_revision = revision + 1, lock_version = lock_version + 1,
        updated_at = now() where id = i.id returning * into i;
    end if;
    revision := revision + case when p_action = 'apply' then 1 else 0 end;
    parent_revision := (row->>case when p_action = 'apply' then 'parentRevision' else 'beforeParent' end)::integer;
    insert into public.managed_content_reviews(item_id, revision, parent_revision, decision, reviewed_by, lock_version)
      values(i.id, revision, parent_revision, 'approved', actor, i.lock_version + 1);
    update public.managed_content_items set approved_revision = revision, lock_version = lock_version + 1,
      updated_at = now() where id = i.id returning * into i;
    insert into public.managed_content_publications(item_id, lock_version, action, revision, parent_revision,
      previous_revision, previous_parent_revision, acted_by)
      values(i.id, i.lock_version + 1, 'publish', revision, parent_revision, i.published_revision, i.published_parent_revision, actor);
    update public.managed_content_items set published_revision = revision, published_parent_revision = parent_revision,
      lock_version = lock_version + 1, updated_at = now() where id = i.id;
  end loop;
  if exists (select 1 from jsonb_array_elements(doc->'items') e where ${state}(e.value, actor) <> target_state) then
    raise exception 'BUA305 6 Dec: resulting publication differs'; end if;
  return case when p_action = 'apply' then 'applied' else 'rolled-back' end;
end;
$apply$;
`
}
module.exports = { functionsSql }
