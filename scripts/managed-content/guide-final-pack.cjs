// scripts/managed-content/guide-final-pack.cjs — The owner's final pack (30 Nov 2026) for guides already on the site
// (study-guides/final-pack.cjs), and her pack of 1 Dec 2026 (study-guides/pack-1dec.cjs), a layer of its own built the same
// way on what the final pack publishes. Each topic file it changes publishes its note's next revision, built from her current file
// exactly as the guide's import built the note (the practice buttons it has now and, as every guide imported after the owner
// content rule, no theory link); a changed home page (T0.md) publishes its course overview's next revision (her line about
// the exam as its text, her outcomes and the rest of how the course is assessed), as the 28 Nov updates did. A copy's note
// follows its source's (FIN-CM101, FIN313, ACS317). LAG-BUA221's home page publishes the one overview of its course,
// consumer-behaviour, which the owner content rule withdrew, as that overview's next revision (owner, 1 Dec 2026); the rule's
// state takes this layer's rolled-back revision of it for history, and nothing else. Each item publishes the revision after the one it publishes when the
// layer runs (its base), whatever wrote that one; one call publishes every item or none, and a rollback publishes each base
// again through the same history, deleting nothing.
const assert = require('node:assert/strict')
const path = require('node:path')
const { EXAMINABLE_LINES, GUIDE_ACTOR, assessmentLines, guideTopicPayload, jsonbBytes, readGuide } = require('./study-guides.cjs')
const { plainInline } = require('./study-guides/parse.cjs')
const { EXAM_LINE, GUIDE_UPDATE_ACTOR } = require('./study-guides/updates.cjs')
const { GUIDE_REPLACEMENT_ACTOR } = require('./study-guides/replacements.cjs')
const { FINAL_PACK_GUIDE_ACTOR, FINAL_PACK_GUIDE_MIGRATION, FINAL_PACK_UPDATES } = require('./study-guides/final-pack.cjs')
const { PACK_1DEC_GUIDE_ACTOR, PACK_1DEC_GUIDE_MIGRATION, PACK_1DEC_UPDATES } = require('./study-guides/pack-1dec.cjs')
const { REPLACEMENT_ACTOR, REVISION_ACTOR, relinkNotesV2Sql, studyGuideStateWithLater } = require('./official-banks.cjs')

const ROOT = path.resolve(__dirname, '../..')
const OPERATOR = '11111111-1111-4111-8111-111111111111'
/** The layers: her final pack (30 Nov 2026), which reads her files as that pack had them, and her pack of 1 Dec 2026, which
 *  reads her current files. Each has its own provenance marker, document, functions, test and error messages. */
const FINAL_PACK = { updates: FINAL_PACK_UPDATES, mode: '2026-11-30', actor: FINAL_PACK_GUIDE_ACTOR,
  migration: FINAL_PACK_GUIDE_MIGRATION, test: 'study_guide_final_pack.test.sql', doc: 'study_guide_final_pack_updates',
  state: 'private.study_guide_final_pack_state', delimiter: '$final_pack_guides$', body: '$final_pack$',
  label: 'Study guide final pack' }
const PACK_1DEC = { updates: PACK_1DEC_UPDATES, mode: '2026-12-01', actor: PACK_1DEC_GUIDE_ACTOR,
  migration: PACK_1DEC_GUIDE_MIGRATION, test: 'study_guide_1dec_pack.test.sql', doc: 'study_guide_1dec_pack_updates',
  state: 'private.study_guide_1dec_pack_state', delimiter: '$pack_1dec_guides$', body: '$pack_1dec$',
  label: 'Study guide pack of 1 Dec' }
const fnOf = layer => `private.${layer.doc}`
// Her final pack's names, as its migration and test were written.
const MIGRATION = path.join(ROOT, 'supabase/migrations', FINAL_PACK_GUIDE_MIGRATION)
const DOC = FINAL_PACK.doc
const FN = fnOf(FINAL_PACK)
const STATE = FINAL_PACK.state
const DELIMITER = FINAL_PACK.delimiter
const CHUNK_CHARS = 5000
const STATEMENT_CHARS = 8000
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right)
const byItem = (left, right) => left.itemId < right.itemId ? -1 : 1

/** Every item the final pack changes. `guides` are the guides as they publish now (layers.cjs: a guide a replacement took the
 *  place of with the replacement's notes, each note's payload as its last layer published it) with each one's `creator`;
 *  `copies` the guide copies likewise; `state` every note's payload and revision now (layers.cjs noteState); `overviews`
 *  the revision each guide's overview publishes now. */
function finalPackGuidePlan(guides, copies, state, overviews, emptied = [], layer = FINAL_PACK) {
  const { jsonbMd5 } = require('./owner-rule.cjs')
  const items = [], unchanged = []
  // Her home page as an overview: her line about the exam as its text, her outcomes and the rest of how it is assessed.
  const overviewFrom = (code, cover, title) => {
    const assessment = assessmentLines(code, cover.assessment)
    const text = assessment.includes(EXAM_LINE) ? EXAM_LINE : assessment.find(line => EXAMINABLE_LINES.includes(line))
    assert.ok(text && assessment.filter(line => line === text).length === 1, `${code}: one line to use as the overview text`)
    const after = { title, body: text, outcomes: cover.outcomes.map(plainInline), assessment: assessment.filter(line => line !== text) }
    assert.ok(after.assessment.length > 0 && after.outcomes.length > 0, `${code}: outcomes, and something under "How you're assessed"`)
    return after
  }
  for (const [code, files] of Object.entries(layer.updates)) {
    const guide = guides.find(plan => plan.code === code && !plan.copyOf)
    assert.ok(guide, `${code}: a guide on the site`)
    const { cover, topics } = readGuide(code, layer.mode)
    assert.equal(topics.length, guide.notes.length, `${code}: as many topics as the guide publishes`)
    const common = { code, guide: guide.guide, courseId: guide.courseId }
    for (const file of files) {
      const number = Number(file.slice(1, -3))
      if (number === 0) {
        // Her home page: the overview the guide created publishes its next revision.
        assert.ok(guide.overview?.create, `${code}: the guide created its overview`)
        const before = guide.overview.after
        const after = overviewFrom(code, cover, before.title)
        if (same(after, before)) { unchanged.push(`${code} T0.md`); continue }
        const base = overviews.get(guide.overview.itemId)
        assert.ok(base, `${code}: the revision its overview publishes`)
        items.push({ ...common, kind: 'course_overview', itemId: guide.overview.itemId, sourceKey: 'course-overview',
          createdBy: GUIDE_ACTOR, base, md5: jsonbMd5(before), before, after })
        continue
      }
      const topic = topics[number - 1]
      const note = guide.notes.find(entry => entry.position === number)
      const now = note && state.get(note.itemId)
      assert.ok(topic && now, `${code} ${file}: a topic the guide publishes`)
      const before = now.payload
      // Her topic keeps its title, so the practice buttons it has open the same topics.
      assert.equal(topic.title, before.title, `${code} ${file}: the topic's title`)
      assert.ok(!('theory' in before), `${code} ${file}: a note that links no theory question`)
      const after = guideTopicPayload(topic, null, before.practice ?? [])
      assert.ok(jsonbBytes(after) <= 262144, `${code} ${file}: payload too large`)
      if (same(after, before)) { unchanged.push(`${code} ${file}`); continue }
      items.push({ ...common, kind: 'note', itemId: note.itemId, sourceKey: note.sourceKey, position: number,
        createdBy: guide.creator, base: now.revision, md5: jsonbMd5(before), before, after })
    }
  }
  // A copy's note follows its source's: the same payload but for a link to a theory question, which neither has.
  for (const copy of copies) {
    const source = guides.find(plan => plan.code === copy.copyOf && !plan.copyOf)
    const changed = items.filter(item => item.kind === 'note' && item.courseId === source?.courseId)
    if (!changed.length) continue
    for (const item of changed) {
      const note = copy.notes.find(entry => entry.position === item.position)
      const now = note && state.get(note.itemId)
      assert.ok(now && note.sourceKey === item.sourceKey && same(now.payload, item.before),
        `${copy.code} ${item.sourceKey}: the copy publishes ${copy.copyOf}'s note exactly`)
      items.push({ code: copy.code, guide: copy.guide, courseId: copy.courseId, copyOf: copy.copyOf, kind: 'note', itemId: note.itemId,
        sourceKey: note.sourceKey, position: item.position, createdBy: copy.creator, base: now.revision, md5: item.md5,
        before: now.payload, after: item.after })
    }
  }
  // A guide on a course the owner content rule emptied (LAG-BUA221 on consumer-behaviour): her home page is the course's one
  // overview again, its next revision from the one the rule withdrew, under the overview's title.
  for (const { guide, overview } of emptied) {
    const { cover } = readGuide(guide.code, layer.mode)
    items.push({ code: guide.code, guide: guide.guide, courseId: guide.courseId, kind: 'course_overview', itemId: overview.itemId,
      sourceKey: 'course-overview', createdBy: overview.createdBy, base: overview.revision, md5: jsonbMd5(overview.before),
      before: overview.before, after: overviewFrom(guide.code, cover, overview.before.title), withdrawn: true })
  }
  assert.equal(new Set(items.map(item => item.itemId)).size, items.length, 'one revision per item')
  return { items: items.sort(byItem), unchanged }
}

/** What every course publishes after every migration, with each item at the revision after its base. */
function publishedWithFinalPackGuides(after, plan) {
  const changed = new Map(plan.items.filter(item => !item.withdrawn).map(item => [item.itemId, item]))
  const courses = after.courses.map(course => {
    const kinds = Object.fromEntries(Object.entries(course.kinds).map(([kind, records]) => [kind, records.map(record => {
      const item = changed.get(record.itemId)
      if (!item) return record
      assert.ok(record.revision === item.base && same(record.payload, item.before), `${item.code} ${item.sourceKey}: published at its base`)
      return { ...record, revision: item.base + 1, payload: item.after }
    })]))
    // An overview the owner content rule withdrew is published again, at its revision after the base.
    for (const item of plan.items.filter(entry => entry.withdrawn && entry.courseId === course.courseId)) {
      assert.equal(kinds.course_overview.length, 0, `${item.code}: the course publishes no overview before`)
      kinds.course_overview = [{ itemId: item.itemId, courseId: course.courseId, kind: 'course_overview', questionId: null,
        sourceKey: 'course-overview', parentItemId: null, revision: item.base + 1, payload: item.after }]
    }
    return { ...course, kinds }
  })
  const published = new Set(courses.flatMap(course => [...course.kinds.note, ...course.kinds.course_overview].map(record => record.itemId)))
  assert.ok(plan.items.every(item => published.has(item.itemId)), 'every item the final pack changes is published')
  return { ...after, courses }
}

/** The guides as they publish after it: changed notes, and a changed overview with her line about the exam as its text. */
function guidesWithFinalPack(guides, plan) {
  const changed = new Map(plan.items.map(item => [item.itemId, item]))
  return guides.map(guide => {
    const notes = guide.notes.map(note => changed.has(note.itemId) ? { ...note, payload: changed.get(note.itemId).after } : note)
    const overview = guide.overview && changed.get(guide.overview.itemId)
    // A guide on a course the rule emptied publishes her home page as the course's overview, as a guide that creates one does.
    const withdrawn = !guide.overview && guide.onEmptied ? plan.items.find(item => item.withdrawn && item.courseId === guide.courseId) : null
    if (withdrawn) {
      return { ...guide, notes, overview: { itemId: withdrawn.itemId, create: true, after: withdrawn.after }, overviewText: withdrawn.after.body }
    }
    return overview ? { ...guide, notes, overview: { ...guide.overview, after: overview.after }, overviewText: overview.after.body }
      : { ...guide, notes }
  })
}

/** private.owner_content_rule_states as 20261122120000_owner_content_rule.sql defines it, with one narrow exception: an
 *  overview it withdrew that this layer publishes (`itemIds`: LAG-BUA221's, on consumer-behaviour), once this layer is rolled
 *  back, keeps this layer's revision as its current revision, approved where the rule left it. That revision is history to
 *  the rule, not an edit: the overview is 'before' when it publishes the revision the rule recorded with its text from
 *  before, and 'after' when it is unpublished at that revision and the rule's unpublishing is its last publication but this
 *  layer's. Any other edit of it, and every other subject, is checked exactly as before. */
function ownerRuleStatesSql(itemIds) {
  const fs = require('node:fs')
  const { OWNER_RULE_MIGRATION } = require('./owner-rule.cjs')
  const source = fs.readFileSync(path.join(ROOT, 'supabase/migrations', OWNER_RULE_MIGRATION), 'utf8')
  const head = 'create function private.owner_content_rule_states(p_doc jsonb)'
  const start = source.indexOf(head)
  const end = source.indexOf('\n$$;\n', start) + '\n$$;\n'.length
  assert.ok(start >= 0 && source.indexOf(head, start + 1) < 0 && end > start, `${OWNER_RULE_MIGRATION}: one owner_content_rule_states`)
  const ids = `array[${itemIds.map(id => `'${id}'`).join(', ')}]::uuid[]`
  const edits = [
    [head, 'create or replace function private.owner_content_rule_states(p_doc jsonb)'],
    ['  v_current public.managed_content_revisions;\n', '  v_current public.managed_content_revisions;\n  v_approved public.managed_content_revisions;\n'],
    [`        state := 'after';
      end if;
    end if;
    return next;
  end loop;
end;`, `        state := 'after';
      end if;
    end if;
    -- The one overview the owner's final pack publishes on a course this rule emptied (LAG-BUA221's, on consumer-behaviour,
    -- 30 Nov 2026), that layer rolled back: its revision stays in the history as the current one, approved where this rule
    -- left it. It is history here, not an edit; nothing else about the overview may differ.
    if state = 'other' and v_item.id = any (${ids}) and not v_overview ? 'after'
        and v_current.authored_by = '${FINAL_PACK_GUIDE_ACTOR}' and v_item.current_revision > v_item.approved_revision then
      select * into v_approved from public.managed_content_revisions
        where item_id = v_item.id and revision = v_item.approved_revision;
      if v_item.published_revision = v_item.approved_revision and v_published.payload = v_overview->'before' then
        state := 'before';
      elsif v_item.published_revision is null and v_approved.payload = v_overview->'before' and exists (
          select 1 from public.managed_content_publications p where p.item_id = v_item.id and p.action = 'unpublish'
            and p.acted_by = v_actor and p.previous_revision = v_item.approved_revision
            and p.lock_version = (select max(q.lock_version) from public.managed_content_publications q
              where q.item_id = v_item.id and q.acted_by is distinct from '${FINAL_PACK_GUIDE_ACTOR}'::uuid)) then
        state := 'after';
      end if;
    end if;
    return next;
  end loop;
end;`],
  ]
  let text = source.slice(start, end)
  for (const [from, to] of edits) {
    assert.equal(text.split(from).length, 2, `owner_content_rule_states: "${from.slice(0, 60)}" once`)
    text = text.replace(from, to)
  }
  return text
}

/** The state of one item and the layer's function, as the final pack's migration wrote them, under `layer`'s names. */
function layerFunctionsSql(layer) {
  return `-- Where one item stands: 'before' (it publishes its base, the text this layer read, approved, with no other edit pending;
-- the revision after it, which a rollback of this layer leaves in the history, is not an edit), 'after' (it publishes the
-- revision after its base, which this layer wrote: her text) or 'other'.
create function ${layer.state}(p_item jsonb, p_actor uuid) returns text
language sql stable security invoker set search_path = '' as $state$
  select case
    when i.id is null or i.kind is distinct from p_item->>'kind' or i.created_by is distinct from (p_item->>'createdBy')::uuid
      or r1.item_id is null then 'other'
    -- An overview the owner content rule withdrew: unpublished at its base, approved there, before; this layer's revision
    -- published after. A rollback unpublishes it again and approves its base again.
    when p_item ? 'withdrawn' then case
      when i.published_revision is null and i.approved_revision = b.base and (i.current_revision = b.base
        or (i.current_revision = b.base + 1 and r2.authored_by = p_actor and r2.payload = p_item->'after')) then 'before'
      when i.published_revision = b.base + 1 and i.approved_revision = b.base + 1 and i.current_revision = b.base + 1
        and r2.authored_by = p_actor and r2.payload = p_item->'after' then 'after'
      else 'other' end
    when i.published_revision = b.base and i.approved_revision = b.base and (i.current_revision = b.base
      or (i.current_revision = b.base + 1 and r2.authored_by = p_actor and r2.payload = p_item->'after')) then 'before'
    when i.published_revision = b.base + 1 and i.approved_revision = b.base + 1 and i.current_revision = b.base + 1
      and r2.authored_by = p_actor and r2.payload = p_item->'after' then 'after'
    else 'other' end
  from (select (p_item->>'base')::integer base) b
  left join public.managed_content_items i on i.id = (p_item->>'itemId')::uuid
  left join public.managed_content_revisions r1 on r1.item_id = i.id and r1.revision = b.base and md5(r1.payload::text) = p_item->>'md5'
  left join public.managed_content_revisions r2 on r2.item_id = i.id and r2.revision = b.base + 1
$state$;

create function ${fnOf(layer)}(p_action text)
returns text language plpgsql security invoker set search_path = '' as ${layer.body}
declare
  v_doc jsonb := private.content_rule_source('${layer.doc}');
  v_actor uuid := (v_doc->>'actor')::uuid;
  v_from text;
  v_to text;
  v_stray text;
  v_row jsonb;
  v_item public.managed_content_items%rowtype;
  v_revision integer;
begin
  if p_action is null or p_action not in ('apply', 'rollback') then
    raise exception '${layer.label}: unknown action %', p_action;
  end if;
  v_from := case when p_action = 'apply' then 'before' else 'after' end;
  v_to := case when p_action = 'apply' then 'after' else 'before' end;
  -- Every item, locked in one order before anything is read or written.
  perform 1 from public.managed_content_items
    where id in (select (value->>'itemId')::uuid from jsonb_array_elements(v_doc->'items')) order by id for update;

  if not exists (select 1 from jsonb_array_elements(v_doc->'items') r where ${layer.state}(r.value, v_actor) <> v_to) then
    return 'unchanged';
  end if;
  select format('%s %s', r.value->>'code', r.value->>'sourceKey') into v_stray from jsonb_array_elements(v_doc->'items') r
    where ${layer.state}(r.value, v_actor) <> v_from order by r.value->>'itemId' limit 1;
  if v_stray is not null then
    raise exception '${layer.label} %: the published item is not the one this layer %', v_stray,
      case when p_action = 'apply' then 'replaces' else 'published' end;
  end if;

  for v_row in select value from jsonb_array_elements(v_doc->'items') order by value->>'itemId' loop
    select * into v_item from public.managed_content_items where id = (v_row->>'itemId')::uuid;
    v_revision := (v_row->>'base')::integer;
    if p_action = 'rollback' and v_row ? 'withdrawn' then
      -- Unpublished again, as the owner content rule left it, and its base approved again; nothing is deleted.
      insert into public.managed_content_publications (item_id, lock_version, action, previous_revision, acted_by)
        values (v_item.id, v_item.lock_version + 1, 'unpublish', v_item.published_revision, v_actor);
      update public.managed_content_items set published_revision = null, lock_version = lock_version + 1,
        updated_at = now() where id = v_item.id returning * into v_item;
      insert into public.managed_content_reviews (item_id, revision, parent_revision, decision, reviewed_by, lock_version)
        values (v_item.id, v_revision, null, 'approved', v_actor, v_item.lock_version + 1);
      update public.managed_content_items set approved_revision = v_revision, lock_version = lock_version + 1,
        updated_at = now() where id = v_item.id;
      continue;
    end if;
    if p_action = 'apply' then
      -- The revision after the base, written once and found in the history after a rollback.
      if v_item.current_revision = v_revision then
        perform private.assert_managed_payload(v_row->>'kind', v_row->'after');
        insert into public.managed_content_revisions (item_id, revision, payload, authored_by)
          values (v_item.id, v_revision + 1, v_row->'after', v_actor);
        update public.managed_content_items set current_revision = v_revision + 1, lock_version = lock_version + 1,
          updated_at = now() where id = v_item.id returning * into v_item;
      end if;
      v_revision := v_revision + 1;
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

  if exists (select 1 from jsonb_array_elements(v_doc->'items') r where ${layer.state}(r.value, v_actor) <> v_to) then
    raise exception '${layer.label}: % did not publish the expected items', p_action;
  end if;
  return case when p_action = 'apply' then 'applied' else 'rolled-back' end;
end;
${layer.body};
`
}

/** The layer's migration. Its document is held in short chunks in the content-rule store (20261122120000), checked whole
 *  against its SHA-256 before it is read. `relinks` are the v2 bank revisions that relinked a note it changes, whose state
 *  it defines again; `updated` whether it changes an item the 28 Nov updates changed. */
function finalPackGuideMigrationSql(plan, relinks, updated, overviewFunctions = null) {
  const { documentChunks } = require('./owner-rule.cjs')
  const crypto = require('node:crypto')
  const text = JSON.stringify({ rule: DOC, actor: FINAL_PACK_GUIDE_ACTOR,
    items: plan.items.map(item => ({ code: item.code, kind: item.kind, itemId: item.itemId, sourceKey: item.sourceKey,
      createdBy: item.createdBy, base: item.base, md5: item.md5, after: item.after, ...(item.withdrawn ? { withdrawn: true } : {}) })) })
  assert.ok(!text.includes(DELIMITER), 'guide text contains the SQL delimiter')
  const chunks = []
  for (const chunk of documentChunks(text)) {
    const points = Array.from(chunk)
    for (let index = 0; index < points.length; index += CHUNK_CHARS) chunks.push(points.slice(index, index + CHUNK_CHARS).join(''))
  }
  const statements = [
    `insert into private.content_rules (rule, chunks, sha256) values ('${DOC}', ${chunks.length}, '${
      crypto.createHash('sha256').update(text, 'utf8').digest('hex')}');`,
    ...chunks.map((chunk, index) =>
      `insert into private.content_rule_chunks (rule, ordinal, chunk) values ('${DOC}', ${index + 1}, ${DELIMITER}${chunk}${DELIMITER});`),
  ]
  assert.ok(statements.every(statement => statement.length <= STATEMENT_CHARS), `a statement over ${STATEMENT_CHARS} characters`)
  const codes = [...new Set(plan.items.filter(item => !item.copyOf).map(item => item.code))].sort()
  const copies = [...new Set(plan.items.filter(item => item.copyOf).map(item => item.code))].sort()
  const count = kind => plan.items.filter(item => item.kind === kind).length
  const withdrawn = plan.items.filter(item => item.withdrawn)
  assert.ok(withdrawn.length === 0 || overviewFunctions, 'an overview the owner content rule withdrew defines the correction\'s functions again')
  const { GUIDE_UPDATE_MIGRATION } = require('./study-guides/updates.cjs')
  const { guideUpdateStateSql } = require('./guide-updates.cjs')
  const revokes = [`${STATE}(jsonb, uuid)`, `${FN}(text)`, 'private.study_guide_state(jsonb)',
    ...(updated ? ['private.study_guide_update_state(uuid, text, jsonb, jsonb, uuid, uuid)'] : []),
    ...relinks.map(bank => `private.${bank.functionName}_notes(jsonb)`),
    ...(withdrawn.length ? ['private.owner_content_rule_states(jsonb)'] : [])]
  return `-- supabase/migrations/${FINAL_PACK_GUIDE_MIGRATION}
-- GENERATED by scripts/managed-content/generate.cjs from scripts/managed-content/study-guides/final-pack.cjs. Do not edit by hand.
-- The owner's final pack (30 Nov 2026) for ${codes.length} study guides already on the site: ${codes.join(', ')}. Each topic
-- file she changed publishes its note's next revision, and each home page she changed its course overview's next revision
-- (her line about the exam, her outcomes and how the course is assessed): ${count('note')} notes and ${count('course_overview')} overviews, ${
  plan.items.filter(item => item.copyOf).length} of the notes on the
-- copies that follow their source (${copies.join(', ')}). A topic keeps its title and its practice buttons and links no theory
-- question. Each item publishes the revision after the one it publishes now (its base), reviewed and published through the
-- managed-content history.
-- ${FN}('apply') publishes all of them or none. It refuses, changing nothing, unless every item publishes exactly its
-- base, approved, with no other edit pending, and does nothing when every item already publishes the revision after it.
-- ${FN}('rollback') publishes each base again; the revision after it stays in the history, and nothing is deleted.

-- The layer's document, held in the content-rule store (20261122120000) in short chunks: the migration runner is slow on
-- long statements.
${statements.join('\n')}

${layerFunctionsSql(FINAL_PACK)}
-- The study guide imports' state, as 20261130100200_study_guide_fin101_replacement.sql last defined it, with this layer's
-- revision of a guide's note or overview, which its rollback leaves in the history, taken as history too.
${studyGuideStateWithLater([REPLACEMENT_ACTOR, REVISION_ACTOR, GUIDE_UPDATE_ACTOR, GUIDE_REPLACEMENT_ACTOR, FINAL_PACK_GUIDE_ACTOR])}
${updated ? `-- The study guide updates' state (${GUIDE_UPDATE_MIGRATION}), as the v2 bank revisions last defined it, with this layer's
-- revision of a note the updates rewrote taken as history too.
${guideUpdateStateSql([REVISION_ACTOR, FINAL_PACK_GUIDE_ACTOR])}
` : ''}${relinks.map(bank => `-- ${bank.migration.slice(0, -4)}'s relinked notes, defined again so that this layer's revision of one, which its
-- rollback leaves in the history, is not taken for an edit.
${relinkNotesV2Sql(bank, { create: 'create or replace function', laterActors: [FINAL_PACK_GUIDE_ACTOR] })}`).join('\n')}${withdrawn.length ? `
-- The owner content rule's state (20261122120000), defined again so that its one withdrawn overview this layer publishes
-- (${withdrawn.map(item => `${item.code}'s, on its course`).join(', ')}) takes this layer's rolled-back revision for history, not for an edit.
${ownerRuleStatesSql(withdrawn.map(item => item.itemId))}
-- The overview correction's functions (20261110090000), as the owner content rule last defined them, with this layer's
-- rolled-back revision of an overview taken as history too.
${overviewFunctions}` : ''}
revoke all on function ${revokes.join(',\n  ')}
  from public, anon, authenticated, service_role;

select ${FN}('apply');
`
}

const sqlText = value => `'${String(value).replaceAll("'", "''")}'`

/** Generated pgTAP: what the layer publishes; a rerun; an operator's draft refused with nothing changed; rollback, after
 *  which each earlier layer it built on takes its revision for history (a guide import's or a copy's rerun and a relinking
 *  bank revision's rerun are unchanged); a second rollback; and apply again, reusing what it wrote. The 28 Nov updates'
 *  rerun trips on the bank revisions of 29 Nov, so it is study_guide_updates.test.sql's, which rolls this layer back first.
 *  `rollbacks` are the later layers rolled back first (the theory packs); `clean` the guides whose every item publishes its
 *  import's revision, which can rerun; `relinks` the bank revisions whose relinked notes it changes. */
function finalPackGuideTestSql(plan, rollbacks, clean, relinks, emptied = [], layer = FINAL_PACK, later = new Map()) {
  const { jsonbMd5 } = require('./owner-rule.cjs')
  const FN = fnOf(layer), STATE = layer.state
  const item = entry => `'${entry.itemId}'::uuid`
  const label = (entry, text) => sqlText(`${entry.code} ${entry.kind === 'note' ? entry.sourceKey : 'overview'}: ${text}`)
  const ids = `array[${plan.items.map(entry => `'${entry.itemId}'`).join(', ')}]::uuid[]`
  const notes = plan.items.filter(entry => entry.kind === 'note')
  // Each item's [published, current, approved] revisions; an overview the owner content rule withdrew is unpublished again
  // after a rollback, approved at its base.
  const pointers = triple => `(select jsonb_object_agg(id::text, jsonb_build_array(published_revision, current_revision,
  approved_revision)) from public.managed_content_items where id = any (${ids})) = ${`'${JSON.stringify(Object.fromEntries(plan.items
    .map(entry => [entry.itemId, triple(entry)])))}'::jsonb`}`
  const current = entry => later.get(entry.itemId) ?? entry.base + 1
  const applied = entry => [entry.base + 1, current(entry), entry.base + 1]
  const rolledBack = entry => [entry.withdrawn ? null : entry.base, current(entry), entry.base]
  // Each item's text at the revision it is approved at, which is the one it publishes but for a withdrawn overview.
  const texts = which => `(select count(*)::integer from public.managed_content_items i join public.managed_content_revisions r
  on r.item_id = i.id and r.revision = i.approved_revision where i.id = any (${ids}) and md5(r.payload::text) = case i.id
${plan.items.map(entry => `    when '${entry.itemId}'::uuid then '${jsonbMd5(entry[which])}'`).join('\n')}
  end)`
  const withdrawn = plan.items.filter(entry => entry.withdrawn)
  const ruleState = entry => `(select s.state from private.owner_content_rule_states(private.content_rule_source('owner_content_rule')) s
  where s.subject = (select c.content_key || ' course_overview' from public.courses c where c.id = '${entry.courseId}'))`
  const lines = [
    `-- supabase/tests/${layer.test} — GENERATED by scripts/managed-content/generate.cjs; do not edit.`,
    `-- The owner's ${layer === FINAL_PACK ? 'final pack' : 'pack of 1 Dec 2026'} for guides on the site (${layer.migration.slice(0, 14)}): each item publishes the revision after its`,
    "-- base; a rerun changes nothing; an operator's draft is refused with nothing changed; rollback publishes each base again,",
    '-- deleting nothing, and the earlier layers it built on take its revision for history; and it applies again, reusing what',
    '-- it wrote.',
    'begin;',
    'select no_plan();',
    '',
    'create function pg_temp.state() returns jsonb language sql as $$',
    "  select jsonb_build_object('items', (select md5(string_agg(format('%s:%s:%s:%s:%s', id, current_revision, approved_revision,",
    "      published_revision, lock_version), ',' order by id)) from public.managed_content_items where kind in ('course_overview', 'note')),",
    "    'revisions', (select count(*) from public.managed_content_revisions),",
    "    'reviews', (select count(*) from public.managed_content_reviews),",
    "    'publications', (select count(*) from public.managed_content_publications)) $$;",
    'create temporary table snapshots (name text primary key, state jsonb not null) on commit drop;',
    '',
    ...(rollbacks.length ? [`-- The later layers are rolled back first, latest first: ${layer === FINAL_PACK
      ? 'the theory packs and her pack of 1 Dec 2026' : 'the theory pack of 1 Dec 2026'}.`, ...rollbacks, ''] : []),
    '-- After the migrations.',
    `select ok(${pointers(applied)},`,
    `  'each of the ${plan.items.length} items publishes the revision after its base, approved, with nothing pending');`,
    `select is(${texts('after')}, ${plan.items.length}, 'each publishes her current text');`,
    `select is((select count(*)::integer from public.managed_content_revisions where authored_by = '${layer.actor}'), ${plan.items.length},`,
    `  'one revision for each item, written by this layer');`,
    `select is((select count(*)::integer from public.managed_content_items i join public.managed_content_revisions r on r.item_id = i.id`,
    `    and r.revision = i.published_revision where i.id = any (${ids}) and r.payload ? 'theory'), 0, 'no changed topic links a theory question');`,
    `select is((select count(distinct p.item_id)::integer from private.note_passages p join public.managed_content_items i`,
    `  on i.id = p.item_id and p.revision = i.published_revision where i.id = any (array[${notes.map(entry => `'${entry.itemId}'`).join(', ')}]::uuid[])),`,
    `  ${notes.length}, 'Campus Bot reads each changed note at the revision it publishes');`,
  ]
  for (const copy of plan.items.filter(entry => entry.copyOf)) {
    const source = plan.items.find(entry => !entry.copyOf && entry.code === copy.copyOf && entry.sourceKey === copy.sourceKey)
    lines.push(`select is((select c.payload = s.payload from public.managed_content_items ci join public.managed_content_revisions c`,
      `    on c.item_id = ci.id and c.revision = ci.published_revision, public.managed_content_items si join public.managed_content_revisions s`,
      `    on s.item_id = si.id and s.revision = si.published_revision where ci.id = ${item(copy)} and si.id = ${item(source)}), true,`,
      `  ${label(copy, `the copy publishes ${copy.copyOf}'s note exactly`)});`)
  }
  const first = plan.items[0]
  lines.push('',
    "insert into snapshots values ('applied', pg_temp.state());",
    `select is(${FN}('apply'), 'unchanged', 'a rerun is unchanged');`,
    "select is(pg_temp.state(), (select state from snapshots where name = 'applied'), 'and changes nothing');",
    'savepoint draft;',
    'insert into public.managed_content_revisions (item_id, revision, payload, authored_by)',
    `  select id, current_revision + 1, '{"title":"Operator draft","body":"Draft"}'::jsonb, '${OPERATOR}' from public.managed_content_items`,
    `  where id = ${item(first)};`,
    `update public.managed_content_items set current_revision = current_revision + 1, lock_version = lock_version + 1 where id = ${item(first)};`,
    "insert into snapshots values ('draft', pg_temp.state());",
    `select throws_ok($$select ${FN}('rollback')$$, 'P0001',`,
    `  ${sqlText(`${layer.label} ${first.code} ${first.sourceKey}: the published item is not the one this layer published`)},`,
    "  'an operator draft is refused by a rollback');",
    `select throws_ok($$select ${FN}('apply')$$, 'P0001',`,
    `  ${sqlText(`${layer.label} ${first.code} ${first.sourceKey}: the published item is not the one this layer replaces`)}, 'and by a rerun');`,
    "select is(pg_temp.state(), (select state from snapshots where name = 'draft'), 'and nothing changed');",
    'rollback to savepoint draft;',
    '',
    '-- Rollback.',
    `select is(${FN}('rollback'), 'rolled-back', 'rollback runs');`,
    `select ok(${pointers(rolledBack)},`,
    "  'each item publishes its base again, approved, the revision after it kept in the history');",
    `select is(${texts('before')}, ${plan.items.length}, 'with the text it had');`,
    `select is(${FN}('rollback'), 'unchanged', 'a second rollback is unchanged');`,
    "-- The earlier layers it built on take its revision for history: each reruns unchanged.")
  for (const entry of withdrawn) {
    // The one exception in the owner content rule's state: this layer's rolled-back revision of the overview it withdrew.
    lines.push(`select is(${ruleState(entry)}, 'after', ${label(entry, 'the owner content rule takes its revision, rolled back, for history')});`,
      'savepoint withdrawn_draft;',
      'insert into public.managed_content_revisions (item_id, revision, payload, authored_by)',
      `  select id, current_revision + 1, '{"title":"Operator draft","body":"Draft"}'::jsonb, '${OPERATOR}' from public.managed_content_items`,
      `  where id = ${item(entry)};`,
      `update public.managed_content_items set current_revision = current_revision + 1, lock_version = lock_version + 1 where id = ${item(entry)};`,
      `select is(${ruleState(entry)}, 'other', ${label(entry, "but not someone else's draft")});`,
      'rollback to savepoint withdrawn_draft;')
  }
  for (const guide of clean) {
    lines.push(`select is(private.study_guide('${guide.guide}', 'apply'), 'unchanged', ${sqlText(`${guide.code}: its guide's rerun is unchanged`)});`)
  }
  for (const bank of relinks) {
    lines.push(`select is(private.${bank.functionName}('apply'), 'unchanged', ${sqlText(`${bank.code}: the bank revision that relinked its notes (${
      bank.migration.slice(0, 14)}) reruns unchanged`)});`)
  }
  lines.push('',
    `select is(${FN}('apply'), 'applied', 'apply after rollback');`,
    `select ok(${pointers(applied)}, 'each item publishes the revision after its base again');`,
    `select is((select count(*)::integer from public.managed_content_revisions where authored_by = '${layer.actor}'), ${plan.items.length},`,
    "  'no revision was written twice');",
    '',
    ...emptied.flatMap(emptiedGuideTestLines),
    "select ok(not has_function_privilege(r, f, 'execute'), format('%s cannot call %s', r, f))",
    "  from unnest(array['anon', 'authenticated', 'service_role']) r,",
    `       unnest(array['${FN}(text)', '${STATE}(jsonb, uuid)']) f;`,
    'select * from finish();', 'rollback;', '')
  return lines.join('\n')
}

/** A guide on a course the owner content rule emptied (study-guides/imports.cjs `onEmptied`: LAG-BUA221 on consumer-behaviour),
 *  tested here with the rule in place: its topics are the course's only published notes, the course's own notes and overview
 *  stay withdrawn, and it reruns, rolls back and applies again. */
function emptiedGuideTestLines(guide) {
  const course = `'${guide.courseId}'::uuid`, n = guide.notes.length
  const label = text => sqlText(`${guide.code}: ${text}`)
  const ours = `array[${guide.notes.map(note => `'${note.itemId}'`).join(', ')}]::uuid[]`
  const own = `(select count(*)::integer from public.managed_content_items where course_id = ${course} and kind = 'note'
  and created_by <> '${GUIDE_ACTOR}' and published_revision is null)`
  const owned = `(select count(*)::integer from public.managed_content_items where course_id = ${course} and kind = 'note'
  and created_by <> '${GUIDE_ACTOR}')`
  return [
    '-- ---------------------------------------------------------------------------------------------------------------',
    `-- ${guide.code} (${guide.slug}): its guide's ${n} topics, on a course the owner content rule emptied.`,
    '-- ---------------------------------------------------------------------------------------------------------------',
    `select is((select array_agg(source_key order by position) from public.managed_content_items where course_id = ${course}`,
    `  and kind = 'note' and published_revision is not null), array[${guide.notes.map(note => sqlText(note.sourceKey)).join(', ')}]::text[],`,
    `  ${label(`its ${n} topics are the course's only published notes, in order`)});`,
    `select is((select jsonb_agg(jsonb_build_array(r.payload->>'title', r.payload->'practice') order by i.position) from public.managed_content_items i`,
    `  join public.managed_content_revisions r on r.item_id = i.id and r.revision = i.published_revision where i.id = any (${ours})),`,
    `  '${JSON.stringify(guide.notes.map(note => [note.payload.title, note.payload.practice ?? []])).replaceAll("'", "''")}'::jsonb,`,
    `  ${label('each topic, its title and the practice topic of the same number')});`,
    `select is((select count(*)::integer from public.managed_content_items where id = any (${ours}) and created_by = '${GUIDE_ACTOR}'`,
    `  and current_revision = 1 and approved_revision = 1 and published_revision = 1), ${n}, ${label('each published at revision one by its import')});`,
    `select is(${own}, ${owned}, ${label("the course's own notes stay withdrawn")});`,
    `select is((select count(*)::integer from public.managed_content_items where course_id = ${course} and kind = 'course_overview'), 1,`,
    `  ${label('the course keeps its one overview, which the final pack publishes from her home page; the guide creates none')});`,
    `select is(private.study_guide('${guide.guide}', 'apply'), 'unchanged', ${label('a rerun is unchanged')});`,
    `select is(private.study_guide('${guide.guide}', 'rollback'), 'rolled-back', ${label('rollback runs')});`,
    `select is((select count(*)::integer from public.managed_content_items where course_id = ${course} and kind = 'note'`,
    `  and published_revision is not null), 0, ${label('nothing is published on the course again, as the owner content rule left it')});`,
    `select is((select count(*)::integer from public.managed_content_items where id = any (${ours}) and published_revision is null`,
    `  and current_revision = 1 and approved_revision = 1), ${n}, ${label('its notes are unpublished, and none is deleted')});`,
    `select is(${own}, ${owned}, ${label("and the course's own notes stay withdrawn")});`,
    `select is(private.study_guide('${guide.guide}', 'rollback'), 'unchanged', ${label('a second rollback is unchanged')});`,
    `select is(private.study_guide('${guide.guide}', 'apply'), 'applied', ${label('apply after rollback')});`,
    `select is((select count(*)::integer from public.managed_content_revisions r join public.managed_content_items i on i.id = r.item_id`,
    `  where i.course_id = ${course} and r.authored_by = '${GUIDE_ACTOR}'), ${n}, ${label('no revision was written twice')});`,
    '']
}

/** The final pack's state (20261130140000), defined again so that a later layer's revision of an item the final pack
 *  revised (her pack of 1 Dec 2026: `laterActors`), which that layer's rollback leaves in the history as the item's current
 *  revision, is history to it, not an edit: the item is 'before' when it publishes its base and 'after' when it publishes
 *  the final pack's revision, as before. Nothing else in it changes. */
function finalPackStateWithLater(laterActors, layer = FINAL_PACK) {
  // Her pack of 1 Dec 2026 (`layer` PACK_1DEC) has a state of its own, written the same way, which a later layer may widen too.
  const STATE = layer.state
  const text = layerFunctionsSql(layer)
  const head = `create function ${STATE}(p_item jsonb, p_actor uuid) returns text`
  const start = text.indexOf(head)
  const end = text.indexOf('$state$;\n', start) + '$state$;\n'.length
  assert.ok(start >= 0 && text.indexOf(head, start + 1) < 0 && end > start, 'one final pack state')
  const authors = laterActors.map(actor => `'${actor}'`).join(', ')
  const edits = [
    [head, `create or replace function ${STATE}(p_item jsonb, p_actor uuid) returns text`],
    [`    when i.published_revision = b.base and i.approved_revision = b.base and (i.current_revision = b.base
      or (i.current_revision = b.base + 1 and r2.authored_by = p_actor and r2.payload = p_item->'after')) then 'before'
    when i.published_revision = b.base + 1 and i.approved_revision = b.base + 1 and i.current_revision = b.base + 1
      and r2.authored_by = p_actor and r2.payload = p_item->'after' then 'after'`,
    `    when i.published_revision = b.base and i.approved_revision = b.base and (i.current_revision = b.base
      or (i.current_revision = b.base + 1 and r2.authored_by = p_actor and r2.payload = p_item->'after')
      or (i.current_revision > b.base + 1 and r2.authored_by = p_actor and r2.payload = p_item->'after'
        and rc.authored_by in (${authors}))) then 'before'
    when i.published_revision = b.base + 1 and i.approved_revision = b.base + 1 and (i.current_revision = b.base + 1
      or (i.current_revision > b.base + 1 and rc.authored_by in (${authors})))
      and r2.authored_by = p_actor and r2.payload = p_item->'after' then 'after'`],
    [`  left join public.managed_content_revisions r2 on r2.item_id = i.id and r2.revision = b.base + 1
$state$;`, `  left join public.managed_content_revisions r2 on r2.item_id = i.id and r2.revision = b.base + 1
  left join public.managed_content_revisions rc on rc.item_id = i.id and rc.revision = i.current_revision
$state$;`],
  ]
  let fn = text.slice(start, end)
  for (const [from, to] of edits) {
    assert.equal(fn.split(from).length, 2, `final pack state: "${from.slice(0, 60)}" once`)
    fn = fn.replace(from, to)
  }
  return fn
}

/** Her pack of 1 Dec 2026's migration, as her final pack's: the document in the content-rule store, the layer's state and
 *  function, and, defined again so that this layer's rolled-back revision is history to each, the study guide imports'
 *  state, the 28 Nov updates' state (`updated`), the relinks of the v2 bank revisions that moved a note it changes
 *  (`relinks`) and the final pack's own state when it revises an item the final pack revised (`finalPack`). */
function pack1DecGuideMigrationSql(plan, relinks, updated, finalPack) {
  const layer = PACK_1DEC, fn = fnOf(layer)
  const { documentChunks } = require('./owner-rule.cjs')
  const crypto = require('node:crypto')
  const text = JSON.stringify({ rule: layer.doc, actor: layer.actor,
    items: plan.items.map(item => ({ code: item.code, kind: item.kind, itemId: item.itemId, sourceKey: item.sourceKey,
      createdBy: item.createdBy, base: item.base, md5: item.md5, after: item.after })) })
  assert.ok(!text.includes(layer.delimiter), 'guide text contains the SQL delimiter')
  assert.ok(plan.items.every(item => !item.withdrawn), 'her pack of 1 Dec publishes no withdrawn overview')
  const chunks = []
  for (const chunk of documentChunks(text)) {
    const points = Array.from(chunk)
    for (let index = 0; index < points.length; index += CHUNK_CHARS) chunks.push(points.slice(index, index + CHUNK_CHARS).join(''))
  }
  const statements = [
    `insert into private.content_rules (rule, chunks, sha256) values ('${layer.doc}', ${chunks.length}, '${
      crypto.createHash('sha256').update(text, 'utf8').digest('hex')}');`,
    ...chunks.map((chunk, index) =>
      `insert into private.content_rule_chunks (rule, ordinal, chunk) values ('${layer.doc}', ${index + 1}, ${layer.delimiter}${chunk}${layer.delimiter});`),
  ]
  assert.ok(statements.every(statement => statement.length <= STATEMENT_CHARS), `a statement over ${STATEMENT_CHARS} characters`)
  const codes = [...new Set(plan.items.filter(item => !item.copyOf).map(item => item.code))].sort()
  const copies = [...new Set(plan.items.filter(item => item.copyOf).map(item => item.code))].sort()
  const count = kind => plan.items.filter(item => item.kind === kind).length
  const finalIds = new Set(finalPack.items.map(item => item.itemId))
  const again = plan.items.filter(item => finalIds.has(item.itemId))
  const { GUIDE_UPDATE_MIGRATION } = require('./study-guides/updates.cjs')
  const { guideUpdateStateSql } = require('./guide-updates.cjs')
  const revokes = [`${layer.state}(jsonb, uuid)`, `${fn}(text)`, 'private.study_guide_state(jsonb)',
    ...(updated ? ['private.study_guide_update_state(uuid, text, jsonb, jsonb, uuid, uuid)'] : []),
    ...relinks.map(bank => `private.${bank.functionName}_notes(jsonb)`),
    ...(again.length ? [`${STATE}(jsonb, uuid)`] : [])]
  const later = [FINAL_PACK_GUIDE_ACTOR, PACK_1DEC_GUIDE_ACTOR]
  return `-- supabase/migrations/${layer.migration}
-- GENERATED by scripts/managed-content/generate.cjs from scripts/managed-content/study-guides/pack-1dec.cjs. Do not edit by hand.
-- The owner's pack of 1 Dec 2026, which replaces her final pack of 30 Nov, for ${codes.length} study guides already on the site:
-- ${codes.join(', ')}. Each topic file she changed publishes its note's next revision: ${count('note')} notes${
  count('course_overview') ? ` and ${count('course_overview')} overviews` : ''}${copies.length ? `, ${plan.items.filter(item => item.copyOf).length} of them on the copies that follow their source (${copies.join(', ')})` : ''}.
-- A topic keeps its title and its practice buttons and links no theory question. ${plan.unchanged.length} changed files change only what
-- the notes do not show, so they publish nothing new: ${plan.unchanged.join(', ')}. Each item publishes the revision after the one
-- it publishes now (its base), reviewed and published through the managed-content history.
-- ${fn}('apply') publishes all of them or none. It refuses, changing nothing, unless every item publishes exactly its
-- base, approved, with no other edit pending, and does nothing when every item already publishes the revision after it.
-- ${fn}('rollback') publishes each base again; the revision after it stays in the history, and nothing is deleted.

-- The layer's document, held in the content-rule store (20261122120000) in short chunks: the migration runner is slow on
-- long statements.
${statements.join('\n')}

${layerFunctionsSql(layer)}
-- The study guide imports' state, as ${FINAL_PACK_GUIDE_MIGRATION.slice(0, -4)} last defined it, with this layer's revision of
-- a guide's note, which its rollback leaves in the history, taken as history too.
${studyGuideStateWithLater([REPLACEMENT_ACTOR, REVISION_ACTOR, GUIDE_UPDATE_ACTOR, GUIDE_REPLACEMENT_ACTOR, ...later])}
${updated ? `-- The study guide updates' state (${GUIDE_UPDATE_MIGRATION}), as the final pack last defined it, with this layer's
-- revision of a note the updates rewrote taken as history too.
${guideUpdateStateSql([REVISION_ACTOR, ...later])}
` : ''}${relinks.map(bank => `-- ${bank.migration.slice(0, -4)}'s relinked notes, defined again so that this layer's revision of one, which its
-- rollback leaves in the history, is not taken for an edit, as the final pack's revision is not.
${relinkNotesV2Sql(bank, { create: 'create or replace function', laterActors: later })}`).join('\n')}${again.length ? `
-- The final pack's state (${FINAL_PACK_GUIDE_MIGRATION.slice(0, 14)}), defined again so that this layer's revision of a topic the final pack
-- revised too (${again.map(item => `${item.code} ${item.sourceKey}`).join(', ')}), which this layer's rollback leaves in the history, is
-- history to it, not an edit. Nothing else in it changes.
${finalPackStateWithLater([PACK_1DEC_GUIDE_ACTOR])}` : ''}
revoke all on function ${revokes.join(',\n  ')}
  from public, anon, authenticated, service_role;

select ${fn}('apply');
`
}

/** The rollback statement a test of an earlier layer runs first. */
const FINAL_PACK_GUIDES_ROLLED_BACK = `select is(${FN}('rollback'), 'rolled-back', 'the final pack''s guide updates (${
  FINAL_PACK_GUIDE_MIGRATION.slice(0, 14)}) rolled back for this test');`
const PACK_1DEC_GUIDES_ROLLED_BACK = `select is(${fnOf(PACK_1DEC)}('rollback'), 'rolled-back', 'the guide updates of 1 Dec 2026 (${
  PACK_1DEC_GUIDE_MIGRATION.slice(0, 14)}) rolled back for this test');`

/** `later`: each item a later layer revised again (her pack of 1 Dec), with the revision that layer's rollback leaves as its
 *  current one. */
function finalPackGuideOutputs(plan, { rollbacks = [], clean = [], relinks = [], updated = false, emptied = [],
  overviewFunctions = null, later = new Map() } = {}) {
  return [[MIGRATION, finalPackGuideMigrationSql(plan, relinks, updated, overviewFunctions)],
    [path.join(ROOT, 'supabase/tests', FINAL_PACK.test), finalPackGuideTestSql(plan, rollbacks, clean, relinks, emptied, FINAL_PACK, later)]]
}

/** Her pack of 1 Dec 2026: its migration, and its test, which reruns the relinks in `rerunRelinks` (those whose notes no
 *  layer still applied in the test has revised again). */
function pack1DecGuideOutputs(plan, { rollbacks = [], clean = [], relinks = [], rerunRelinks = [], updated = false, finalPack,
  later = new Map() }) {
  return [[path.join(ROOT, 'supabase/migrations', PACK_1DEC_GUIDE_MIGRATION), pack1DecGuideMigrationSql(plan, relinks, updated, finalPack)],
    [path.join(ROOT, 'supabase/tests', PACK_1DEC.test), finalPackGuideTestSql(plan, rollbacks, clean, rerunRelinks, [], PACK_1DEC, later)]]
}

module.exports = { FINAL_PACK, FINAL_PACK_GUIDES_ROLLED_BACK, PACK_1DEC, PACK_1DEC_GUIDES_ROLLED_BACK, finalPackGuideOutputs,
  finalPackGuidePlan, guidesWithFinalPack, pack1DecGuideOutputs, publishedWithFinalPackGuides, layerFunctionsSql, finalPackStateWithLater }
