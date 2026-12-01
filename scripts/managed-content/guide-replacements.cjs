// scripts/managed-content/guide-replacements.cjs — The owner's guides that take the place of a whole guide already on the site
// whose topics differ (study-guides/replacements.cjs, 30 Nov 2026). Each is a study guide import, published through
// private.study_guide (20261113090000_study_guide_imports.sql) under an actor of its own: the notes of the guide it replaces
// are its `retire` list, each at the revision it publishes when the replacement runs (a bank revision's relink, layers.cjs);
// its topics are new notes, built from her current files exactly as a guide imported after the owner content rule builds
// them (no theory question; each topic opens the practice topic of the same number); and a guide, not a copy, publishes the
// course overview's next revision, built from her new home page as guide-updates.cjs builds an updated overview. A copy's
// replacement publishes its source replacement's notes on the copy's course. A rollback brings back the notes it replaced
// and the overview as they were; nothing is deleted.
const assert = require('node:assert/strict')
const path = require('node:path')
const { uuidV5 } = require('./source-manifest.cjs')
const { EXAMINABLE_LINES, IMPORTS_MIGRATION, assessmentLines, guideTopicPayload, jsonbBytes, migrationSql, readGuide } = require('./study-guides.cjs')
const { plainInline } = require('./study-guides/parse.cjs')
const { EXAM_LINE, GUIDE_UPDATE_ACTOR } = require('./study-guides/updates.cjs')
const { GUIDE_REPLACEMENTS, GUIDE_REPLACEMENT_ACTOR } = require('./study-guides/replacements.cjs')
const { REPLACEMENT_ACTOR, REVISION_ACTOR, studyGuideStateWithLater } = require('./official-banks.cjs')

const ROOT = path.resolve(__dirname, '../..')
const MIGRATIONS = path.join(ROOT, 'supabase/migrations')
const TEST = path.join(ROOT, 'supabase/tests/study_guide_replacements.test.sql')
const OPERATOR = '11111111-1111-4111-8111-111111111111'
const STUDY_KINDS = ['note', 'theory_question', 'model_answer', 'rubric']
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right)
const bySourceKey = (left, right) => left.sourceKey < right.sourceKey ? -1 : left.sourceKey > right.sourceKey ? 1 : 0
const byMigration = (left, right) => left.migration < right.migration ? -1 : 1

/** The study guide imports' state, as the guide updates (20261129112500) last defined it, with this layer's revision of an
 *  overview a replaced guide created, which this layer's rollback leaves in the history, taken as history too. */
function stateSql() {
  return `-- The study guide imports' state, as 20261129112500_study_guide_updates.sql last defined it, with a revision that a
-- later layer's rollback left in the history taken as history, not someone's edit: as before, a bank replacement's or
-- revision's relinked note and the guide updates' revision two; and now the overview revision a guide replacement
-- publishes, which its rollback leaves as the current revision of an overview the replaced guide created (FIN101).
${studyGuideStateWithLater([REPLACEMENT_ACTOR, REVISION_ACTOR, GUIDE_UPDATE_ACTOR, GUIDE_REPLACEMENT_ACTOR])}
revoke all on function private.study_guide_state(jsonb) from public, anon, authenticated, service_role;
`
}

/** Each replacement's plan, in migration order. `guides` are every guide and guide copy as its import published it,
 *  `banks` every bank import, `state` every note's payload and revision as the layers before the replacements leave it
 *  (layers.cjs noteState), and `updates` the guide updates' items, none of which may be on a guide replaced. */
function guideReplacementPlans(guides, banks, state, updates) {
  const plans = []
  for (const entry of [...GUIDE_REPLACEMENTS].sort(byMigration)) {
    const replaced = guides.find(plan => plan.migration === entry.replaces)
    assert.ok(replaced && replaced.code === entry.code && Boolean(replaced.copyOf) === Boolean(entry.copyOf) && replaced.migration < entry.migration,
      `${entry.code}: replaces its course's guide of ${entry.replaces}, an earlier import`)
    assert.ok(!guides.some(plan => plan !== replaced && plan.courseId === replaced.courseId), `${entry.code}: one guide on its course`)
    assert.ok(!plans.some(plan => plan.courseId === replaced.courseId), `${entry.code}: one replacement on its course`)
    assert.match(entry.migration, /^\d{14}_study_guide_[a-z0-9_]+_replacement\.sql$/)
    assert.equal(entry.migration.slice(15, -4), entry.guide, `${entry.code}: migration name`)
    assert.equal(entry.guide, `${replaced.guide}_replacement`, `${entry.code}: guide name`)
    assert.ok(!updates.some(item => item.courseId === replaced.courseId), `${entry.code}: no guide update on the guide it replaces`)
    // Its buttons open the practice topics of the course's last bank before it, as that bank names them.
    const bank = banks.filter(plan => plan.courseId === replaced.courseId && plan.migration < entry.migration).sort(byMigration).at(-1)
    assert.ok(bank, `${entry.code}: a bank on its course`)
    const sections = bank.sections ?? bank.bank.topics
    // The notes it replaces, each at the revision it publishes when the replacement runs; a note's link to a theory
    // question the owner content rule withdrew goes with it.
    const retire = [...replaced.notes].sort((left, right) => left.position - right.position).map(note => {
      const now = state.get(note.itemId)
      assert.ok(now, `${entry.code} ${note.sourceKey}: a published note`)
      return { itemId: note.itemId, revision: now.revision, parentRevision: null }
    })
    const none = Object.fromEntries(STUDY_KINDS.map(kind => [kind, []]))
    const retired = { ...none, note: replaced.notes.map(note => note.sourceKey) }
    const common = { ...entry, actor: GUIDE_REPLACEMENT_ACTOR, courseId: replaced.courseId, slug: replaced.slug, created: null,
      theory: [], retire, retired, keep: [], before: retired, replacedGuide: replaced.guide, bankMigration: bank.migration, sections }
    if (entry.copyOf) {
      // The copy publishes its source replacement's notes on its own course, as guideCopyPlans copies a guide.
      const source = plans.find(plan => plan.code === entry.copyOf && !plan.copyOf)
      assert.ok(source && source.migration < entry.migration, `${entry.code}: follows ${entry.copyOf}'s replacement`)
      assert.ok(same(sections, source.sections), `${entry.code}: its bank's topics are ${entry.copyOf}'s`)
      const notes = source.notes.map(note => ({ kind: 'note', itemId: uuidV5(`${replaced.courseId}|note|${note.sourceKey}`),
        sourceKey: note.sourceKey, position: note.position, payload: note.payload }))
      plans.push({ ...common, notes, overview: null, source: source.migration })
      continue
    }
    const { cover, topics } = readGuide(entry.code, false)
    assert.equal(entry.practice, 'by-number', `${entry.code}: each topic opens the practice topic of the same number`)
    assert.equal(topics.length, sections.length, `${entry.code}: as many guide topics as practice topics`)
    const notes = topics.map(topic => {
      // The stop condition of the owner's pack (30 Nov 2026): a guide topic that is not its bank topic stops the build.
      assert.equal(sections[topic.number - 1], topic.title,
        `${entry.code} topic ${topic.number}: the bank's topic ${topic.number} is "${sections[topic.number - 1]}", not "${topic.title}"`)
      const payload = guideTopicPayload(topic, null, [{ topic: sections[topic.number - 1], named: false }])
      assert.ok(jsonbBytes(payload) <= 262144, `${entry.code} topic ${topic.number}: payload too large`)
      const sourceKey = `${entry.notes}:${topic.number}`
      assert.ok(!replaced.notes.some(note => note.sourceKey === sourceKey), `${entry.code}: ${sourceKey} is a key of the guide it replaces`)
      return { kind: 'note', itemId: uuidV5(`${replaced.courseId}|note|${sourceKey}`), sourceKey, position: topic.number, payload }
    })
    // The overview the replaced guide created, at revision one, publishes its next revision: her line about the exam as its
    // text, her outcomes, and the rest of how the course is assessed.
    assert.ok(replaced.overview?.create, `${entry.code}: the guide it replaces created the course overview`)
    const before = replaced.overview.after
    assert.equal(cover.cover[1], `**${before.title}**`, `${entry.code}: the guide names the course by its official title`)
    const assessment = assessmentLines(entry.code, cover.assessment)
    const text = assessment.includes(EXAM_LINE) ? EXAM_LINE : assessment.find(line => EXAMINABLE_LINES.includes(line))
    assert.ok(text && assessment.filter(line => line === text).length === 1, `${entry.code}: one line to use as the overview text`)
    const after = { title: before.title, body: text, outcomes: cover.outcomes.map(plainInline),
      assessment: assessment.filter(line => line !== text) }
    assert.ok(!same(after, before) && after.assessment.length > 0, `${entry.code}: the overview changes, keeping how it is assessed`)
    plans.push({ ...common, notes, overview: { itemId: replaced.overview.itemId, beforeRevision: 1, before, after },
      // The first replacement defines the imports' state again, so that its overview revision is history to the guide it
      // replaced once it is rolled back.
      ...(plans.length === 0 ? { extraSql: stateSql() } : {}) })
  }
  assert.ok(plans.length === 0 || plans[0].extraSql, 'the first replacement defines the study guide imports\' state again')
  return plans
}

/** What every course publishes after every migration, with each replacement applied: the notes it replaces unpublished,
 *  its notes published at revision one, and the overview at its next revision. */
function publishedWithGuideReplacements(after, plans) {
  const courses = after.courses.map(course => {
    const plan = plans.find(entry => entry.courseId === course.courseId)
    if (!plan) return course
    const retiring = new Map(plan.retire.map(row => [row.itemId, row.revision]))
    const replaced = course.kinds.note.filter(record => retiring.has(record.itemId))
    assert.ok(replaced.length === retiring.size && replaced.every(record => record.revision === retiring.get(record.itemId)),
      `${plan.code}: every note it replaces is published at the revision it retires`)
    const note = entry => ({ itemId: entry.itemId, courseId: course.courseId, kind: 'note', questionId: null, sourceKey: entry.sourceKey,
      parentItemId: null, revision: 1, payload: entry.payload })
    const notes = [...course.kinds.note.filter(record => !retiring.has(record.itemId)), ...plan.notes.map(note)].sort(bySourceKey)
    let overviews = course.kinds.course_overview
    if (plan.overview) {
      const [record] = overviews
      assert.ok(overviews.length === 1 && record.itemId === plan.overview.itemId && record.revision === plan.overview.beforeRevision
        && same(record.payload, plan.overview.before), `${plan.code}: the overview it revises is published as the guide left it`)
      overviews = [{ ...record, revision: plan.overview.beforeRevision + 1, payload: plan.overview.after }]
    }
    return { ...course, kinds: { ...course.kinds, note: notes, course_overview: overviews } }
  })
  assert.ok(plans.every(plan => courses.some(course => course.courseId === plan.courseId)), 'every replacement is on a registered course')
  return { ...after, courses }
}

/** The guides as they publish now: a guide a replacement took the place of publishes the replacement's notes, and its
 *  overview (the replaced guide created it) the replacement's revision, with her line about the exam as its text. */
function guidesWithReplacements(guides, plans) {
  return guides.map(guide => {
    const plan = plans.find(entry => entry.replaces === guide.migration)
    if (!plan) return guide
    return { ...guide, notes: plan.notes, replacedBy: plan.migration,
      ...(plan.overview ? { overview: { ...guide.overview, after: plan.overview.after }, overviewText: plan.overview.after.body } : {}) }
  })
}

/** For a test of an earlier layer: the replacements rolled back first of all, latest first, as the latest layer, so the
 *  notes and the overview they replaced stand as the earlier layers left them. */
function replacementsRolledBackForTest(plans) {
  if (!plans.length) return null
  const rolled = [...plans].sort(byMigration).reverse()
  const span = `${rolled.at(-1).migration.slice(0, 14)}-${rolled[0].migration.slice(0, 14)}`
  return `select is(array[${rolled.map(plan => `private.study_guide('${plan.guide}', 'rollback')`).join(', ')}],\n  array_fill('rolled-back'::text, array[${
    rolled.length}]), 'the ${rolled.length} study guide replacements of 30 Nov 2026 (${span}) rolled back for this test');`
}

const sqlText = value => `'${String(value).replaceAll("'", "''")}'`
const sqlArray = (values, type = 'text') => `array[${values.map(sqlText).join(', ')}]::${type}[]`
const sorted = values => [...values].sort((left, right) => left < right ? -1 : left > right ? 1 : 0)
function sqlJson(value) {
  const text = JSON.stringify(value)
  assert.ok(!text.includes('$expected$'), 'guide content contains the test delimiter')
  return `$expected$${text}$expected$::jsonb`
}

/** Generated pgTAP for every replacement: what it publishes after the migrations (its notes and buttons, the notes it
 *  replaced kept unpublished at their revisions, the overview, Campus Bot's passages, a copy's notes as its source's); a
 *  rerun; refusals with nothing changed; rollback bringing back the notes it replaced and the overview at the revisions
 *  they had, deleting nothing, with the bank revision that relinked those notes standing as it left them; a second
 *  rollback; and apply again, reusing what it wrote. `banks` are every bank import. */
function replacementTestSql(plans, banks, rollbacks = [], pendingNotes = new Map()) {
  const { jsonbMd5 } = require('./owner-rule.cjs')
  const lines = [
    '-- supabase/tests/study_guide_replacements.test.sql — GENERATED by scripts/managed-content/generate.cjs; do not edit.',
    `-- The owner's guides that take the place of a whole guide on the site (${plans.map(plan => plan.migration.slice(0, 14)).join(', ')}):`,
    '-- what each publishes after the migrations; a rerun changes nothing; an edited note or a replaced note published again',
    '-- is refused with nothing changed; rollback brings back the notes it replaced and the overview at the revisions they',
    '-- had, deleting nothing; and the replacement applies again, reusing what it wrote.',
    'begin;',
    'select no_plan();',
    '',
    'create function pg_temp.pointers(p_item uuid) returns jsonb language sql stable as $$',
    '  select jsonb_build_array(published_revision, current_revision, approved_revision) from public.managed_content_items',
    '  where id = p_item $$;',
    'create function pg_temp.payload(p_item uuid) returns jsonb language sql stable as $$',
    '  select r.payload from public.managed_content_items i join public.managed_content_revisions r',
    '    on r.item_id = i.id and r.revision = i.published_revision where i.id = p_item $$;',
    '-- The source keys a course publishes for one kind, and its notes in the order students see them.',
    'create function pg_temp.keys(p_course uuid, p_kind text) returns text[] language sql stable as $$',
    "  select coalesce(array_agg(source_key order by source_key collate \"C\"), array[]::text[]) from public.managed_content_items",
    '  where course_id = p_course and kind = p_kind and published_revision is not null $$;',
    'create function pg_temp.shown(p_course uuid) returns text[] language sql stable as $$',
    '  select coalesce(array_agg(source_key order by position nulls last, created_at, id), array[]::text[]) from public.managed_content_items',
    "  where course_id = p_course and kind = 'note' and published_revision is not null $$;",
    "-- A course's published notes: source key, payload and place.",
    'create function pg_temp.published(p_course uuid) returns table (source_key text, payload jsonb, place integer)',
    'language sql stable as $$',
    '  select i.source_key, r.payload, i.position from public.managed_content_items i',
    '  join public.managed_content_revisions r on r.item_id = i.id and r.revision = i.published_revision',
    "  where i.course_id = p_course and i.kind = 'note' $$;",
    "-- Everything a replacement could touch: each study item's pointers, lock and position, and the history.",
    'create function pg_temp.state(p_course uuid) returns jsonb language sql as $$',
    '  select jsonb_build_object(',
    "    'items', (select coalesce(jsonb_agg(jsonb_build_array(id, kind, current_revision, approved_revision, published_revision,",
    "      published_parent_revision, lock_version, position) order by id), '[]'::jsonb) from public.managed_content_items",
    "      where course_id = p_course and kind in ('course_overview', 'note', 'theory_question', 'model_answer', 'rubric')),",
    "    'revisions', (select count(*) from public.managed_content_revisions),",
    "    'reviews', (select count(*) from public.managed_content_reviews),",
    "    'publications', (select count(*) from public.managed_content_publications)) $$;",
    'create temporary table snapshots (name text primary key, state jsonb not null) on commit drop;',
    '',
    // The later layers that changed some of these notes are rolled back first (the final pack's theory and guide changes,
    // 30 Nov 2026); a note one of them revised keeps that revision as its current one, as the history keeps it.
    ...(rollbacks.length ? ['-- The later layers are rolled back first, latest first: the final pack\'s theory, its changes to guides and its bank',
      '-- revisions (FIN101\'s and FIN-CM101\'s among them), so the bank revisions before them stand as they left the notes.', ...rollbacks, ''] : []),
  ]
  for (const plan of plans) {
    const course = `'${plan.courseId}'::uuid`, guide = sqlText(plan.guide), n = plan.notes.length, r = plan.retire.length
    const label = text => sqlText(`${plan.code}: ${text}`)
    const state = `pg_temp.state(${course})`
    const save = name => `insert into snapshots values (${sqlText(`${plan.code} ${name}`)}, ${state});`
    const snapshot = name => `(select state from snapshots where name = ${sqlText(`${plan.code} ${name}`)})`
    const ids = list => `array[${list.map(id => `'${id}'`).join(', ')}]::uuid[]`
    const ours = ids(plan.notes.map(note => note.itemId)), theirs = ids(plan.retire.map(row => row.itemId))
    const newKeys = plan.notes.map(note => note.sourceKey), oldKeys = plan.retired.note
    // Its notes at revision one, or at the revision a later layer wrote, rolled back for this test.
    const pending = plan.notes.filter(note => pendingNotes.has(note.itemId))
    const atOne = alias => pending.length ? `(${alias}current_revision = 1 or ${[...new Set(pending.map(note => pendingNotes.get(note.itemId)))].map(revision =>
      `(${alias}id = any (${ids(pending.filter(note => pendingNotes.get(note.itemId) === revision).map(note => note.itemId))}) and ${alias}current_revision = ${revision})`).join(' or ')})`
      : `${alias}current_revision = 1`
    const refused = action => sqlText(`Study guide ${plan.code}: the published notes, theory or overview are not the ones this import ${
      action === 'apply' ? 'replaces' : 'published'}`)
    // Each note it replaces with the revision it published: unpublished after the replacement, published again after a rollback.
    const retired = `(values ${plan.retire.map(row => `('${row.itemId}'::uuid, ${row.revision})`).join(', ')}) retired(id, revision)`
    const atRevision = published => `(select count(*)::integer from public.managed_content_items i join ${retired} on retired.id = i.id`
      + ` where i.current_revision = retired.revision and i.approved_revision = retired.revision and i.published_revision ${
        published ? '= retired.revision' : 'is null'})`
    const passages = list => `(select count(distinct p.item_id)::integer from private.note_passages p join public.managed_content_items i`
      + ` on i.id = p.item_id and p.revision = i.published_revision where i.id = any (${list}))`
    const overview = plan.overview ? `'${plan.overview.itemId}'::uuid` : null
    // The bank revision before it that relinked the notes it replaces stands as it left them once it is rolled back.
    const relinked = banks.filter(bank => bank.courseId === plan.courseId && bank.migration < plan.migration && bank.relink).sort(byMigration).at(-1)
    lines.push(
      '-- ---------------------------------------------------------------------------------------------------------------',
      `-- ${plan.code} (${plan.slug}): ${n} topics in place of the ${r} of ${plan.replaces}${plan.copyOf ? `, as ${plan.copyOf}'s copy` : ''}.`,
      '-- ---------------------------------------------------------------------------------------------------------------',
      `select is(pg_temp.keys(${course}, 'note'), ${sqlArray(sorted(newKeys))}, ${label(`it publishes its ${n} topics as notes, and no other note`)});`,
      `select is(pg_temp.shown(${course}), ${sqlArray(newKeys)}, ${label('in topic order')});`,
      `select is((select jsonb_agg(jsonb_build_array(r.payload->>'title', r.payload->'practice') order by i.position)`,
      '  from public.managed_content_items i join public.managed_content_revisions r on r.item_id = i.id and r.revision = i.published_revision',
      `  where i.id = any (${ours})), ${sqlJson(plan.notes.map(note => [note.payload.title, note.payload.practice]))},`,
      `  ${label('each topic, its title and the practice topic of the same number')});`,
      `select is((select count(*)::integer from public.managed_content_items i join public.managed_content_revisions r on r.item_id = i.id`,
      `  and r.revision = 1 where i.id = any (${ours}) and i.course_id = ${course} and i.created_by = '${plan.actor}' and r.authored_by = '${plan.actor}'`,
      `  and ${atOne('i.')} and i.approved_revision = 1 and i.published_revision = 1 and md5(r.payload::text) = case i.id`,
      ...plan.notes.map(note => `    when '${note.itemId}'::uuid then '${jsonbMd5(note.payload)}'`),
      `  end), ${n}, ${label("each note is her topic exactly, published at revision one with this import as its author")});`,
      `select is((select count(*)::integer from public.managed_content_items where course_id = ${course}`,
      "  and kind in ('theory_question', 'model_answer', 'rubric') and published_revision is not null)",
      `  + (select count(*)::integer from public.managed_content_items i join public.managed_content_revisions r on r.item_id = i.id`,
      `    and r.revision = i.published_revision where i.id = any (${ours}) and r.payload ? 'theory'), 0,`,
      `  ${label('no theory question is published, and no topic links one')});`,
      `select is(${atRevision(false)}, ${r}, ${label(`the ${r} notes it replaces are unpublished, each kept at the revision it had`)});`,
      `select is(${passages(ours)}, ${n}, ${label('Campus Bot reads each of its notes')});`,
      `select is((select count(*)::integer from private.note_passages where item_id = any (${theirs})), 0,`,
      `  ${label('and none of the notes it replaced')});`)
    if (overview) {
      lines.push(`select is(pg_temp.pointers(${overview}), '[2, 2, 2]'::jsonb, ${label('the overview publishes its revision two')});`,
        `select is(md5(pg_temp.payload(${overview})::text), '${jsonbMd5(plan.overview.after)}',`,
        `  ${label("her line about the exam as its text, her outcomes and the rest of how the course is assessed")});`,
        `select is(pg_temp.payload(${overview})->'outcomes', ${sqlJson(plan.overview.after.outcomes)}, ${label('course outcomes')});`,
        `select is(pg_temp.payload(${overview})->'assessment', ${sqlJson(plan.overview.after.assessment)}, ${label('how you are assessed')});`)
    }
    if (plan.copyOf) {
      const source = plans.find(other => other.migration === plan.source)
      lines.push(`select is((select count(*)::integer from pg_temp.published(${course}) c join pg_temp.published('${source.courseId}'::uuid) s`,
        `  using (source_key) where c.payload = s.payload and c.place = s.place), ${n},`,
        `  ${label(`each note is ${plan.copyOf}'s exactly, in the same place`)});`,
        `select is((select count(*)::integer from public.managed_content_items where course_id = ${course}`,
        "  and kind = 'course_overview'), 0, " + `${label('no overview')});`)
    }
    // A rerun, and refusals from the applied state.
    lines.push('', save('applied'),
      `select is(private.study_guide(${guide}, 'apply'), 'unchanged', ${label('a rerun is unchanged')});`,
      `select is(${state}, ${snapshot('applied')}, ${label('and changes nothing')});`,
      'savepoint edited_note;',
      'insert into public.managed_content_revisions (item_id, revision, payload, authored_by)',
      `  select id, current_revision + 1, '{"title":"Operator draft","body":"Draft"}'::jsonb, '${OPERATOR}' from public.managed_content_items`,
      `  where id = '${plan.notes[0].itemId}';`,
      `update public.managed_content_items set current_revision = current_revision + 1, lock_version = lock_version + 1 where id = '${plan.notes[0].itemId}';`,
      save('edited note'),
      `select throws_ok($$select private.study_guide(${guide}, 'rollback')$$, 'P0001', ${refused('rollback')}, ${label('an edited note is refused')});`,
      `select is(${state}, ${snapshot('edited note')}, ${label('and nothing changed')});`,
      'rollback to savepoint edited_note;',
      'savepoint replaced_republished;',
      `update public.managed_content_items set published_revision = ${plan.retire[0].revision}, lock_version = lock_version + 1`,
      `  where id = '${plan.retire[0].itemId}';`,
      save('replaced republished'),
      `select throws_ok($$select private.study_guide(${guide}, 'apply')$$, 'P0001', ${refused('apply')},`,
      `  ${label('a replaced note someone published again is refused by a rerun')});`,
      `select throws_ok($$select private.study_guide(${guide}, 'rollback')$$, 'P0001', ${refused('rollback')}, ${label('and by a rollback')});`,
      `select is(${state}, ${snapshot('replaced republished')}, ${label('and nothing changed')});`,
      'rollback to savepoint replaced_republished;',
      `select is(${state}, ${snapshot('applied')}, ${label('back to the applied state')});`, '')
    // Rollback.
    lines.push(`select is(private.study_guide(${guide}, 'rollback'), 'rolled-back', ${label('rollback runs')});`,
      `select is(pg_temp.keys(${course}, 'note'), ${sqlArray(sorted(oldKeys))}, ${label(`the ${r} notes it replaced are published again`)});`,
      `select is(${atRevision(true)}, ${r}, ${label('each at the revision it had')});`,
      `select is((select count(*)::integer from public.managed_content_items where id = any (${ours}) and published_revision is null`,
      `  and ${atOne('')} and approved_revision = 1), ${n}, ${label('its notes are unpublished, and none is deleted')});`,
      `select is(${passages(theirs)}, ${r}, ${label('Campus Bot reads the notes it replaced again')});`)
    if (overview) {
      lines.push(`select is(pg_temp.pointers(${overview}), '[1, 2, 1]'::jsonb, ${label('the overview publishes its revision one again, revision two kept')});`,
        `select is(md5(pg_temp.payload(${overview})::text), '${jsonbMd5(plan.overview.before)}', ${label('with the text it had')});`)
    }
    if (relinked) {
      lines.push(`select is(private.${relinked.functionName}('apply'), 'unchanged',`,
        `  ${label(`the bank revision that relinked the notes it replaced (${relinked.migration.slice(0, 14)}) stands as it left them`)});`)
    }
    lines.push(`select is(private.study_guide(${guide}, 'rollback'), 'unchanged', ${label('a second rollback is unchanged')});`, '')
    // Apply again.
    lines.push(`select is(private.study_guide(${guide}, 'apply'), 'applied', ${label('apply after rollback')});`,
      `select is(pg_temp.keys(${course}, 'note'), ${sqlArray(sorted(newKeys))}, ${label('its notes are published again')});`,
      `select is(${atRevision(false)}, ${r}, ${label('and the notes it replaces are unpublished again')});`,
      `select is((select count(*)::integer from public.managed_content_revisions r join public.managed_content_items i on i.id = r.item_id`,
      `  where i.course_id = ${course} and r.authored_by = '${plan.actor}'), ${n + (overview ? 1 : 0)}, ${label('no revision was written twice')});`,
      ...(overview ? [`select is(pg_temp.pointers(${overview}), '[2, 2, 2]'::jsonb, ${label('the overview publishes its revision two again')});`] : []),
      '')
  }
  lines.push("select ok(not has_function_privilege(r, f, 'execute'), format('%s cannot call %s', r, f))",
    "  from unnest(array['anon', 'authenticated', 'service_role']) r,",
    "       unnest(array['private.study_guide(text, text)', 'private.study_guide_state(jsonb)']) f;",
    'select * from finish();', 'rollback;', '')
  return lines.join('\n')
}

/** Generated outputs: one migration per replacement (a study guide import), and the pgTAP test of them all. */
function replacementOutputs(plans, banks, rollbacks = [], pendingNotes = new Map()) {
  if (!plans.length) return []
  assert.ok(plans.every(plan => plan.migration > IMPORTS_MIGRATION))
  return [...plans.map(plan => [path.join(MIGRATIONS, plan.migration), migrationSql(plan)]),
    [TEST, replacementTestSql(plans, banks, rollbacks, pendingNotes)]]
}

module.exports = { GUIDE_REPLACEMENT_ACTOR, guideReplacementPlans, guidesWithReplacements, publishedWithGuideReplacements,
  replacementOutputs, replacementTestSql, replacementsRolledBackForTest }
