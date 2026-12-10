// Guarded publication of the owner's LAG-FIN343 update of 10 Dec 2026 (lag-fin343-10dec.cjs): each note's next revision,
// and each new theory item at revision one, written, reviewed and published through managed-content history. The INS-CM201
// layer's functions (ins-cm201-2dec-sql.cjs), without its renumbering guard (nothing here moves or rewrites a question a
// student may have answered), and with the course's other items checked against the audited set in both directions.
function functionsSql(layer, courseId, contentKey) {
  const fn = `private.${layer.name}`, state = `${fn}_state`
  const theory = layer.name.endsWith('_theory')
  const kinds = theory ? "'theory_question', 'model_answer', 'rubric'" : "'course_overview', 'note'"
  return `create function ${state}(p_row jsonb, p_actor uuid) returns text
language plpgsql stable security invoker set search_path = '' as $state$
declare
  i public.managed_content_items;
  b integer := (p_row->>'base')::integer;
  next_payload jsonb;
  next_actor uuid;
begin
  select * into i from public.managed_content_items where id = (p_row->>'itemId')::uuid;
  if i.id is null then return case when b = 0 then 'before' else 'other' end; end if;
  if i.course_id is distinct from (p_row->>'courseId')::uuid or i.kind is distinct from p_row->>'kind'
      or i.created_by is distinct from (p_row->>'createdBy')::uuid
      or i.source_key is distinct from p_row->>'sourceKey' or i.question_id is not null
      or i.parent_item_id is distinct from (p_row->>'parentItemId')::uuid
      or i.position is distinct from (p_row->>'position')::integer then return 'other'; end if;
  select payload, authored_by into next_payload, next_actor from public.managed_content_revisions
    where item_id = i.id and revision = b + 1;
  if b = 0 then
    if i.current_revision <> 1 or i.approved_revision is distinct from 1 or next_actor is distinct from p_actor
        or next_payload is distinct from p_row->'after' then return 'other'; end if;
    if i.published_revision is null and i.published_parent_revision is null then return 'before'; end if;
    if i.published_revision = 1 and i.published_parent_revision is not distinct from (p_row->>'parentRevision')::integer
      then return 'after'; end if;
    return 'other';
  end if;
  if not exists (select 1 from public.managed_content_revisions where item_id = i.id and revision = b
      and md5(payload::text) = p_row->>'md5') then return 'other'; end if;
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
  others jsonb;
  row jsonb;
  i public.managed_content_items;
  revision integer;
  parent_revision integer;
begin
  if p_action is null or p_action not in ('apply', 'rollback') then raise exception 'LAG-FIN343 10 Dec: invalid action'; end if;
  perform 1 from public.courses where id = '${courseId}' and content_key = '${contentKey}' for update;
  if not found then raise exception 'LAG-FIN343 10 Dec: course identity differs'; end if;
  perform 1 from public.managed_content_items where course_id = '${courseId}' order by id for update;
  source_state := case when p_action = 'apply' then 'before' else 'after' end;
  target_state := case when p_action = 'apply' then 'after' else 'before' end;
  if not exists (select 1 from jsonb_array_elements(doc->'items') e where ${state}(e.value, actor) <> target_state) then
    return 'unchanged';
  end if;
  if exists (select 1 from jsonb_array_elements(doc->'items') e where ${state}(e.value, actor) <> source_state) then
    raise exception 'LAG-FIN343 10 Dec: publication differs from the expected source';
  end if;
  -- Every other item of these kinds the course publishes is the audited one, at the revision it had.
  select coalesce(jsonb_object_agg(other_item.id::text, other_item.published_revision), '{}') into others
    from public.managed_content_items other_item
    where other_item.course_id = '${courseId}' and other_item.kind in (${kinds}) and other_item.published_revision is not null
      and not exists (select 1 from jsonb_array_elements(doc->'items') e where (e.value->>'itemId')::uuid = other_item.id);
  if others is distinct from doc->'audited' then
    raise exception 'LAG-FIN343 10 Dec: the course publishes other items than the audited set';
  end if;
  -- Questions precede their answers and rubrics. The transaction hides every intermediate state.
  for row in select value from jsonb_array_elements(doc->'items')
      order by case when value->>'kind' = 'theory_question' then 0 else 1 end, value->>'itemId' loop
    select * into i from public.managed_content_items where id = (row->>'itemId')::uuid;
    revision := (row->>'base')::integer;
    if p_action = 'rollback' and revision = 0 then
      insert into public.managed_content_publications(item_id, lock_version, action, previous_revision, previous_parent_revision, acted_by)
        values(i.id, i.lock_version + 1, 'unpublish', i.published_revision, i.published_parent_revision, actor);
      update public.managed_content_items set published_revision = null, published_parent_revision = null,
        lock_version = lock_version + 1, updated_at = now() where id = i.id;
      continue;
    end if;
    -- Apply writes each revision once (a rollback leaves it in the history, and apply reuses it); both directions then
    -- review and publish the revision they restore.
    if p_action = 'apply' and i.id is null then
      perform private.assert_managed_payload(row->>'kind', row->'after');
      insert into public.managed_content_items(id, course_id, kind, source_key, parent_item_id, position,
        current_revision, lock_version, created_by)
        values((row->>'itemId')::uuid, '${courseId}', row->>'kind', row->>'sourceKey',
          (row->>'parentItemId')::uuid, (row->>'position')::integer, 1, 1, actor) returning * into i;
      insert into public.managed_content_revisions(item_id, revision, payload, authored_by) values(i.id, 1, row->'after', actor);
    elsif p_action = 'apply' and revision > 0 and i.current_revision = revision then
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
    raise exception 'LAG-FIN343 10 Dec: resulting publication differs'; end if;
  return case when p_action = 'apply' then 'applied' else 'rolled-back' end;
end;
$apply$;
`
}
module.exports = { functionsSql }
