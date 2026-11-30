// scripts/managed-content/guide-updates.cjs — The owner's updates to guides already on the site (study-guides/updates.cjs,
// 28 Nov 2026). Each item an update changes publishes its revision two, built from her current files exactly as the
// guide's import built revision one from the files they replaced: a course overview from her line about the exam, the
// outcomes and the rest of how the course is assessed; a topic note with the practice buttons it has and, as every guide
// imported after the owner content rule, no theory question. A whole-guide update rebuilds every topic. The migration
// publishes every item or none and rolls them back through the same history.
const assert = require('node:assert/strict')
const path = require('node:path')
const { EXAMINABLE_LINES, GUIDE_ACTOR, assessmentLines, guideTopicPayload, readGuide } = require('./study-guides.cjs')
const { plainInline } = require('./study-guides/parse.cjs')
const { EXAM_LINE, GUIDE_UPDATES, GUIDE_UPDATE_ACTOR, GUIDE_UPDATE_MIGRATION } = require('./study-guides/updates.cjs')
const { REPLACEMENT_ACTOR, REVISION_ACTOR, studyGuideStateWithLater } = require('./official-banks.cjs')

const MIGRATIONS = path.join(__dirname, '../../supabase/migrations')
const TEST = path.join(__dirname, '../../supabase/tests/study_guide_updates.test.sql')
const FN = 'private.study_guide_updates'
const OPERATOR = '11111111-1111-4111-8111-111111111111'
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right)

/** Every item the updates change, with what the guide published (`before`, its revision one) and revision two. */
function guideUpdatePlans(guides) {
  const items = []
  for (const [code, files] of Object.entries(GUIDE_UPDATES)) {
    const guide = guides.find(plan => plan.code === code)
    assert.ok(guide && guide.migration < GUIDE_UPDATE_MIGRATION, `${code}: an update of an imported guide`)
    const { cover, topics } = readGuide(code, false)
    assert.equal(topics.length, guide.notes.length, `${code}: as many topics as the guide published`)
    const whole = files.some(name => name !== 'T0.md')
    if (files.includes('T0.md')) {
      assert.ok(guide.overview?.create, `${code}: the guide created its overview`)
      const assessment = assessmentLines(code, cover.assessment)
      const text = assessment.includes(EXAM_LINE) ? EXAM_LINE : assessment.find(line => EXAMINABLE_LINES.includes(line))
      assert.ok(text && assessment.filter(line => line === text).length === 1, `${code}: one line to use as the overview text`)
      const before = guide.overview.after
      const after = { title: before.title, body: text, outcomes: cover.outcomes.map(plainInline),
        assessment: assessment.filter(line => line !== text) }
      assert.ok(!same(after, before) && after.assessment.length > 0, `${code}: the overview changes, keeping how it is assessed`)
      items.push({ code, guide: guide.guide, migration: guide.migration, courseId: guide.courseId, kind: 'course_overview',
        sourceKey: 'course-overview', itemId: guide.overview.itemId, before, after })
    }
    // A whole-guide update rebuilds every topic, each keeping its title and its practice buttons.
    for (const topic of whole ? topics : []) {
      const note = guide.notes.find(entry => entry.position === topic.number)
      assert.ok(note && topic.title === note.payload.title, `${code} topic ${topic.number}: the note the guide published, same title`)
      const after = guideTopicPayload(topic, null, note.payload.practice ?? [])
      if (same(after, note.payload)) continue
      items.push({ code, guide: guide.guide, migration: guide.migration, courseId: guide.courseId, kind: 'note',
        sourceKey: note.sourceKey, itemId: note.itemId, before: note.payload, after })
    }
  }
  assert.equal(new Set(items.map(item => item.itemId)).size, items.length, 'one revision per item')
  return items.sort((left, right) => left.itemId < right.itemId ? -1 : 1)
}

/** What every course publishes after every migration, with each updated item at its revision two. */
function publishedWithGuideUpdates(after, items) {
  const updates = new Map(items.map(item => [item.itemId, item]))
  const courses = after.courses.map(course => ({ ...course, kinds: Object.fromEntries(Object.entries(course.kinds)
    .map(([kind, records]) => [kind, records.map(record => updates.has(record.itemId)
      ? { ...record, revision: 2, payload: updates.get(record.itemId).after } : record)])) }))
  const published = new Set(courses.flatMap(course => [...course.kinds.note, ...course.kinds.course_overview].map(record => record.itemId)))
  assert.ok(items.every(item => published.has(item.itemId)), 'every update is on a published item')
  return { ...after, courses }
}

/** The guides as they publish after the updates: updated notes and overviews, and the overview's text. */
function guidesWithUpdates(guides, items) {
  const updates = new Map(items.map(item => [item.itemId, item]))
  return guides.map(plan => {
    const overview = plan.overview && updates.get(plan.overview.itemId)
    const notes = plan.notes.map(note => updates.has(note.itemId) ? { ...note, payload: updates.get(note.itemId).after } : note)
    return overview ? { ...plan, notes, overview: { ...plan.overview, after: overview.after }, overviewText: overview.after.body }
      : { ...plan, notes }
  })
}

/** private.study_guide_update_state, where one item stands: 'before' (the guide's revision one), 'after' (this layer's
 *  revision two) or 'other'. With `laterActors`, it is defined again so that a later layer's revision of the item, which
 *  that layer's rollback left in the history while the item is approved where it is published (a v2 bank revision's
 *  relinked note, 29 Nov 2026), is history, not someone's edit; nothing else differs. */
function guideUpdateStateSql(laterActors = []) {
  const { laterPending } = require('./overview-revisions.cjs')
  const later = laterActors.length ? laterPending(laterActors)('i') : null
  return `-- Where one item stands: 'before' (the guide's revision one), 'after' (this layer's revision two) or 'other'. A pending
-- revision other than this layer's own${later ? " or a later layer's that its rollback left in the history" : ''}, or one not approved, is 'other'.
${later ? 'create or replace function' : 'create function'} private.study_guide_update_state(p_item uuid, p_kind text, p_before jsonb, p_after jsonb, p_actor uuid,
  p_guide_actor uuid)
returns text language sql stable security invoker set search_path = '' as $state$
  select case
    when i.id is null or i.kind <> p_kind or i.created_by is distinct from p_guide_actor then 'other'
    when i.approved_revision is distinct from i.published_revision then 'other'
    when i.current_revision <> i.published_revision and not exists (select 1 from public.managed_content_revisions c
      where c.item_id = i.id and c.revision = i.current_revision and c.authored_by = p_actor and c.payload = p_after)${later ? `
      and not ${later}` : ''}
      then 'other'
    when p.payload = p_before and p.authored_by = p_guide_actor then 'before'
    when p.payload = p_after and p.authored_by = p_actor and ${later ? `(i.current_revision = i.published_revision
      or ${later})` : 'i.current_revision = i.published_revision'} then 'after'
    else 'other' end
  from (select p_item id) wanted
  left join public.managed_content_items i on i.id = wanted.id
  left join public.managed_content_revisions p on p.item_id = i.id and p.revision = i.published_revision
$state$;
`
}

/** The migration: the state of one item, the function, the study guide imports' state with this layer's rolled-back
 *  revision taken as history, and the updates applied. */
function guideUpdateMigrationSql(items) {
  const data = JSON.stringify({ actor: GUIDE_UPDATE_ACTOR, guideActor: GUIDE_ACTOR,
    items: items.map(item => ({ code: item.code, kind: item.kind, itemId: item.itemId, before: item.before, after: item.after })) })
  assert.ok(!data.includes('$guide_update_source$'), 'guide text contains the SQL delimiter')
  const codes = [...new Set(items.map(item => item.code))].sort()
  const count = kind => items.filter(item => item.kind === kind).length
  return `-- supabase/migrations/${GUIDE_UPDATE_MIGRATION}
-- GENERATED by scripts/managed-content/generate.cjs from scripts/managed-content/study-guides/updates.cjs. Do not edit by hand.
-- The owner's updates (28 Nov 2026) to ${codes.length} study guides already on the site: ${codes.join(', ')}. Her new home pages
-- (a new line about the exam, and INS-CM203's ninth outcome naming the laws) and the whole guides of ECO101, PUL101 and
-- LAG-EHR111: ${count('course_overview')} course overviews and ${count('note')} topic notes each publish revision two, reviewed and published through the
-- managed-content history. A rebuilt topic keeps its title and practice buttons and, as every guide imported after the
-- owner content rule, links no theory question.
-- ${FN}('apply') publishes all of them or none. It refuses, changing nothing, unless every item publishes exactly the
-- guide's revision one with no other edit pending, and does nothing when every item already publishes revision two.
-- ${FN}('rollback') publishes revision one again; revision two stays in the history, and nothing is deleted.

${guideUpdateStateSql()}
create function ${FN}(p_action text)
returns text language plpgsql security invoker set search_path = '' as $guide_updates$
declare
  v_data jsonb := $guide_update_source$${data}$guide_update_source$::jsonb;
  v_actor uuid := (v_data->>'actor')::uuid;
  v_guide_actor uuid := (v_data->>'guideActor')::uuid;
  v_from text;
  v_to text;
  v_stray text;
  v_row jsonb;
  v_item public.managed_content_items%rowtype;
  v_revision integer;
begin
  if p_action is null or p_action not in ('apply', 'rollback') then
    raise exception 'Study guide updates: unknown action %', p_action;
  end if;
  v_from := case when p_action = 'apply' then 'before' else 'after' end;
  v_to := case when p_action = 'apply' then 'after' else 'before' end;
  -- Every item, locked in one order before anything is read or written.
  perform 1 from public.managed_content_items
    where id in (select (value->>'itemId')::uuid from jsonb_array_elements(v_data->'items')) order by id for update;

  if not exists (select 1 from jsonb_array_elements(v_data->'items') r where private.study_guide_update_state(
      (r.value->>'itemId')::uuid, r.value->>'kind', r.value->'before', r.value->'after', v_actor, v_guide_actor) <> v_to) then
    return 'unchanged';
  end if;
  select format('%s %s', r.value->>'code', r.value->>'kind') into v_stray from jsonb_array_elements(v_data->'items') r
    where private.study_guide_update_state((r.value->>'itemId')::uuid, r.value->>'kind', r.value->'before', r.value->'after',
      v_actor, v_guide_actor) <> v_from
    order by r.value->>'itemId' limit 1;
  if v_stray is not null then
    raise exception 'Study guide update %: the published item is not the one this layer %', v_stray,
      case when p_action = 'apply' then 'replaces' else 'published' end;
  end if;

  for v_row in select value from jsonb_array_elements(v_data->'items') order by value->>'itemId' loop
    select * into v_item from public.managed_content_items where id = (v_row->>'itemId')::uuid;
    if p_action = 'apply' then
      -- Revision two, written once and found in the history after a rollback.
      select r.revision into v_revision from public.managed_content_revisions r
        where r.item_id = v_item.id and r.authored_by = v_actor and r.payload = v_row->'after'
        order by r.revision desc limit 1;
      if v_revision is null then
        perform private.assert_managed_payload(v_row->>'kind', v_row->'after');
        v_revision := v_item.current_revision + 1;
        insert into public.managed_content_revisions (item_id, revision, payload, authored_by)
          values (v_item.id, v_revision, v_row->'after', v_actor);
        update public.managed_content_items set current_revision = v_revision, lock_version = lock_version + 1,
          updated_at = now() where id = v_item.id returning * into v_item;
      end if;
    else
      -- The revision this layer's last publication replaced, which must still be the guide's.
      select p.previous_revision into v_revision from public.managed_content_publications p
        where p.item_id = v_item.id and p.action = 'publish' and p.revision = v_item.published_revision
          and p.acted_by = v_actor
        order by p.lock_version desc limit 1;
      if v_revision is null or not exists (select 1 from public.managed_content_revisions r
          where r.item_id = v_item.id and r.revision = v_revision and r.payload = v_row->'before') then
        raise exception 'Study guide update % %: the revision it replaced is not the guide''s', v_row->>'code', v_row->>'kind';
      end if;
    end if;
    insert into public.managed_content_reviews (item_id, revision, parent_revision, decision, reviewed_by, lock_version)
      values (v_item.id, v_revision, null, 'approved', v_actor, v_item.lock_version + 1);
    update public.managed_content_items set approved_revision = v_revision, lock_version = lock_version + 1,
      updated_at = now() where id = v_item.id returning * into v_item;
    insert into public.managed_content_publications (item_id, lock_version, action, revision, parent_revision,
        previous_revision, previous_parent_revision, acted_by)
      values (v_item.id, v_item.lock_version + 1, 'publish', v_revision, null, v_item.published_revision, null, v_actor);
    update public.managed_content_items set published_revision = v_revision, lock_version = lock_version + 1,
      updated_at = now() where id = v_item.id;
  end loop;

  if exists (select 1 from jsonb_array_elements(v_data->'items') r where private.study_guide_update_state(
      (r.value->>'itemId')::uuid, r.value->>'kind', r.value->'before', r.value->'after', v_actor, v_guide_actor) <> v_to) then
    raise exception 'Study guide updates: % did not publish the expected items', p_action;
  end if;
  return case when p_action = 'apply' then 'applied' else 'rolled-back' end;
end;
$guide_updates$;

-- The study guide imports' state, as the owner content rule last defined it, with a revision that a later layer's
-- rollback left in the history taken as history, not someone's edit: a bank replacement's or revision's relinked note
-- (ENT211), and these items' revision two.
${studyGuideStateWithLater([REPLACEMENT_ACTOR, REVISION_ACTOR, GUIDE_UPDATE_ACTOR])}
revoke all on function private.study_guide_update_state(uuid, text, jsonb, jsonb, uuid, uuid), ${FN}(text),
  private.study_guide_state(jsonb) from public, anon, authenticated, service_role;

select ${FN}('apply');
`
}

const sqlText = value => `'${String(value).replaceAll("'", "''")}'`
function sqlJson(value) {
  const text = JSON.stringify(value)
  assert.ok(!text.includes('$expected$'), 'content contains the test delimiter')
  return `$expected$${text}$expected$::jsonb`
}

/** Generated pgTAP: what the migration publishes, a rerun, a draft refused with nothing changed, rollback (each guide
 *  imported after the owner content rule can then roll back and apply again), a second rollback, and apply again reusing
 *  what it wrote. */
function guideUpdateTestSql(items, ownerRuleMigration, rollbacks = [], pending = new Map()) {
  const item = entry => `'${entry.itemId}'::uuid`
  // An item a later layer revised again (a v2 bank revision's relinked note) keeps that revision as its current one once the
  // layer is rolled back for this test, as the history keeps it.
  const current = entry => pending.get(entry.itemId) ?? 2
  const label = (entry, text) => sqlText(`${entry.code} ${entry.kind === 'note' ? entry.sourceKey : 'overview'}: ${text}`)
  const lines = [
    '-- supabase/tests/study_guide_updates.test.sql — GENERATED by scripts/managed-content/generate.cjs; do not edit.',
    `-- The owner's guide updates (${GUIDE_UPDATE_MIGRATION}): each item publishes revision two; a rerun changes nothing; an`,
    "-- operator's draft is refused with nothing changed; rollback publishes the guide's revision one again, deleting nothing,",
    '-- and a guide imported after the owner content rule can then roll back and apply again; and the updates apply again,',
    '-- reusing revision two.',
    'begin;',
    'select no_plan();',
    '',
    'create function pg_temp.pointers(p_item uuid) returns jsonb language sql stable as $$',
    '  select jsonb_build_array(published_revision, current_revision, approved_revision) from public.managed_content_items',
    '  where id = p_item $$;',
    'create function pg_temp.payload(p_item uuid) returns jsonb language sql stable as $$',
    '  select r.payload from public.managed_content_items i join public.managed_content_revisions r',
    '    on r.item_id = i.id and r.revision = i.published_revision where i.id = p_item $$;',
    'create function pg_temp.state() returns jsonb language sql as $$',
    "  select jsonb_build_object('items', (select md5(string_agg(format('%s:%s:%s:%s:%s', id, current_revision, approved_revision,",
    "      published_revision, lock_version), ',' order by id)) from public.managed_content_items where kind in ('course_overview', 'note')),",
    "    'revisions', (select count(*) from public.managed_content_revisions),",
    "    'reviews', (select count(*) from public.managed_content_reviews),",
    "    'publications', (select count(*) from public.managed_content_publications)) $$;",
    'create temporary table snapshots (name text primary key, state jsonb not null) on commit drop;',
    '',
    ...(rollbacks.length ? ['-- The later layers that revised some of these items again are rolled back first, as the latest layers.',
      ...rollbacks, ''] : []),
    '-- After the migrations.',
  ]
  for (const entry of items) {
    lines.push(`select is(pg_temp.pointers(${item(entry)}), '[2, ${current(entry)}, 2]'::jsonb, ${label(entry, 'publishes revision two')});`,
      `select is(pg_temp.payload(${item(entry)}), ${sqlJson(entry.after)}, ${label(entry, 'her current text')});`)
  }
  lines.push(`select is((select count(*)::integer from public.managed_content_revisions where authored_by = '${GUIDE_UPDATE_ACTOR}'), ${items.length},`,
    `  'one revision for each of the ${items.length} items, written by this layer');`,
    "select is((select count(*)::integer from public.managed_content_items i join public.managed_content_revisions r on r.item_id = i.id",
    `    and r.revision = i.published_revision where i.id = any (array[${items.filter(entry => entry.kind === 'note').map(entry => `'${entry.itemId}'`).join(', ')}]::uuid[])`,
    "    and r.payload ? 'theory'), 0, 'no updated topic links a theory question');",
    '',
    "insert into snapshots values ('applied', pg_temp.state());",
    `select is(${FN}('apply'), 'unchanged', 'a rerun is unchanged');`,
    "select is(pg_temp.state(), (select state from snapshots where name = 'applied'), 'and changes nothing');",
    'savepoint draft;',
    'insert into public.managed_content_revisions (item_id, revision, payload, authored_by)',
    `  select id, current_revision + 1, '{"title":"Operator draft","body":"Draft"}'::jsonb, '${OPERATOR}' from public.managed_content_items`,
    `  where id = ${item(items[0])};`,
    `update public.managed_content_items set current_revision = current_revision + 1, lock_version = lock_version + 1 where id = ${item(items[0])};`,
    "insert into snapshots values ('draft', pg_temp.state());",
    `select throws_ok($$select ${FN}('rollback')$$, 'P0001',`,
    `  ${sqlText(`Study guide update ${items[0].code} ${items[0].kind}: the published item is not the one this layer published`)},`,
    "  'an operator draft is refused by a rollback');",
    `select throws_ok($$select ${FN}('apply')$$, 'P0001',`,
    `  ${sqlText(`Study guide update ${items[0].code} ${items[0].kind}: the published item is not the one this layer replaces`)}, 'and by a rerun');`,
    "select is(pg_temp.state(), (select state from snapshots where name = 'draft'), 'and nothing changed');",
    'rollback to savepoint draft;',
    '',
    '-- Rollback.',
    `select is(${FN}('rollback'), 'rolled-back', 'rollback runs');`)
  for (const entry of items) {
    lines.push(`select is(pg_temp.pointers(${item(entry)}), '[1, ${current(entry)}, 1]'::jsonb, ${label(entry, "the guide's revision one is published again, revision two kept")});`,
      `select is(pg_temp.payload(${item(entry)}), ${sqlJson(entry.before)}, ${label(entry, 'with the text it had')});`)
  }
  lines.push(`select is(${FN}('rollback'), 'unchanged', 'a second rollback is unchanged');`,
    "-- A guide imported after the owner content rule rolls back and applies again: this layer's revision two is history to it.")
  for (const guide of [...new Map(items.filter(entry => entry.migration > ownerRuleMigration).map(entry => [entry.guide, entry])).values()]) {
    lines.push(`select is(private.study_guide('${guide.guide}', 'rollback'), 'rolled-back', ${sqlText(`${guide.code}: its guide rolls back`)});`,
      `select is(private.study_guide('${guide.guide}', 'apply'), 'applied', ${sqlText(`${guide.code}: and applies again`)});`)
  }
  lines.push(`select is(${FN}('apply'), 'applied', 'apply after rollback');`)
  for (const entry of items) {
    lines.push(`select is(pg_temp.pointers(${item(entry)}), '[2, ${current(entry)}, 2]'::jsonb, ${label(entry, 'revision two is published again')});`)
  }
  lines.push(`select is((select count(*)::integer from public.managed_content_revisions where authored_by = '${GUIDE_UPDATE_ACTOR}'), ${items.length},`,
    "  'no revision was written twice');",
    '',
    "select ok(not has_function_privilege(r, f, 'execute'), format('%s cannot call %s', r, f))",
    "  from unnest(array['anon', 'authenticated', 'service_role']) r,",
    `       unnest(array['${FN}(text)', 'private.study_guide_update_state(uuid, text, jsonb, jsonb, uuid, uuid)']) f;`,
    'select * from finish();', 'rollback;', '')
  return lines.join('\n')
}

/** The rollback statement a test of an earlier layer runs first. */
const GUIDE_UPDATES_ROLLED_BACK = `select is(${FN}('rollback'), 'rolled-back', 'the study guide updates (${
  GUIDE_UPDATE_MIGRATION.slice(0, 14)}) rolled back for this test');`

function guideUpdateOutputs(items, ownerRuleMigration, rollbacks = [], pending = new Map()) {
  return [[path.join(MIGRATIONS, GUIDE_UPDATE_MIGRATION), guideUpdateMigrationSql(items)],
    [TEST, guideUpdateTestSql(items, ownerRuleMigration, rollbacks, pending)]]
}

module.exports = { GUIDE_UPDATES_ROLLED_BACK, guideUpdateMigrationSql, guideUpdateOutputs, guideUpdatePlans, guideUpdateStateSql,
  guideUpdateTestSql, guidesWithUpdates, publishedWithGuideUpdates }
