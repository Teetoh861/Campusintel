// Part A of the rest of the owner's update of 13 Dec 2026, after its banks (update-13dec-a-config.cjs): LAG-BUA111's new
// guide (six topics and its home page) and LAG-FIN343's files of 13 Dec (three of the eight topic files she changed, as the
// other five change only their layout, and four theory questions' answers, marking points and one question), each item
// publishing its next revision under the same id; and the first theory of
// BUA201, BUA205 and ACC-CM303. Each layer follows the 10 Dec convention (lag-fin343-10dec-sql.cjs): its document, a guarded
// apply and rollback that check its own items and every other item of their kinds on the course, and nothing deleted.
// Earlier layers read her files as they were the day before (study-guides/superseded-2026-12-13-a/), so their migrations
// are unchanged; every earlier layer's test undoes this update first (ROLLBACKS). Last, LAG-PRM109's guide copy (owner,
// 17 Dec 2026): LAG-BUA111's ten topics as this update leaves them, on the course LAG-PRM109's bank copy creates.
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const config = require('./update-13dec-a-config.cjs')
const { EXAMINABLE_LINES, GUIDE_ACTOR: IMPORT_ACTOR, OVERVIEW_TEXT, assessmentLines, guideCopyPlans, guideTopicPayload, jsonbBytes,
  migrationSql: guideMigrationSql, readGuide } = require('./study-guides.cjs')
const { parseCover, parseTopic, plainInline } = require('./study-guides/parse.cjs')
const { courseItems, loadTheoryPacks, publishedWithTheory } = require('./theory-packs.cjs')
const { functionsSql } = require('./lag-fin343-10dec-sql.cjs')
const { isParityTest } = require('./parity-files.cjs')
const ROOT = path.resolve(__dirname, '../..')
const SUPERSEDED_DIR = path.join(__dirname, 'study-guides', config.SUPERSEDED)
const THEORY_DIR = path.join(__dirname, 'theory-packs', config.THEORY_DIR_NAME)
const THEORY_KINDS = ['theory_question', 'model_answer', 'rubric']
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const byItem = (a, b) => a.itemId < b.itemId ? -1 : a.itemId > b.itemId ? 1 : 0
const DELIMITER = '$update_13dec_a$'

/** Every other item of `kinds` the course publishes, at the revision it has: the set each layer must find around its own. */
function auditedSet(course, kinds, items) {
  return Object.fromEntries(kinds.flatMap(kind => course.kinds[kind]).filter(row => !items.some(item => item.itemId === row.itemId))
    .sort(byItem).map(row => [row.itemId, row.revision]))
}

/** A guide her update revises in place. Each note whose topic file she changed is rebuilt by guideTopicPayload with the
 *  note's own theory link and practice buttons and publishes its next revision; with T0.md, the overview its import created
 *  too, built as the import built it. Her file of the day before builds what each publishes now, and her unchanged files
 *  build the other notes as they are, so only her changes are published. A file whose change is layout alone (`layoutOnly`)
 *  builds the note it publishes now, and the note keeps its revision. */
function guideLayer(layer, layers, before, files, layoutOnly = []) {
  const { jsonbMd5 } = require('./owner-rule.cjs')
  const course = before.courses.find(row => row.slug === layer.contentKey)
  const guide = [...layers.guidesNow, ...layers.laterGuidesNow].find(row => row.code === layer.code && !row.copyOf)
  assert.ok(course && guide && guide.courseId === course.courseId, `${layer.code}: its guide is on its course`)
  const { cover, topics } = readGuide(layer.code, '2026-12-19')
  assert.equal(topics.length, course.kinds.note.length, `${layer.code}: a note for every topic`)
  const common = { code: layer.code, courseId: course.courseId }
  const items = []
  for (const topic of topics) {
    const file = `T${topic.number}.md`, where = `${layer.code}/${file}`
    const note = course.kinds.note.find(row => row.sourceKey === `guide-topic:${topic.number}`)
    assert.ok(note && note.payload.noteType === 'guide_topic' && note.payload.number === topic.number
      && note.payload.title === topic.title, `${where}: its note, under the same title`)
    const build = parsed => guideTopicPayload(parsed, note.payload.theory?.itemId ?? null, note.payload.practice ?? [])
    const after = build(topic)
    if (!files.includes(file)) {
      assert.ok(same(after, note.payload), `${where}: her unchanged file builds the published note`)
      continue
    }
    const pinned = parseTopic(fs.readFileSync(path.join(SUPERSEDED_DIR, layer.code, file), 'utf8'), where)
    assert.ok(same(build(pinned), note.payload), `${where}: her file of the day before builds the published note`)
    if (layoutOnly.includes(file)) {
      assert.ok(same(after, note.payload), `${where}: her new file changes only the layout, so it builds the published note`)
      continue
    }
    assert.ok(!same(after, note.payload), `${where}: her new file changes the note`)
    // Her text alone changes: the title, the topic's number, a theory link and the practice buttons stay as they are.
    for (const key of ['title', 'noteType', 'number', 'theory', 'practice']) {
      assert.ok(same(after[key], note.payload[key]), `${where}: the same ${key}`)
    }
    assert.ok(jsonbBytes(after) <= 262144, `${where}: payload too large`)
    items.push({ ...common, kind: 'note', itemId: note.itemId, sourceKey: note.sourceKey, parentItemId: null, position: topic.number,
      createdBy: IMPORT_ACTOR, base: note.revision, before: note.payload, md5: jsonbMd5(note.payload), after,
      beforeParent: null, parentRevision: null })
  }
  if (files.includes('T0.md')) {
    // Her home page: the overview the guide's import created, built from her cover as that import built it (its text the
    // guide's examinable line, her outcomes, and the rest of how the course is assessed).
    assert.ok(guide.overview?.create && course.kinds.course_overview.length === 1, `${layer.code}: the overview its guide created`)
    const [record] = course.kinds.course_overview
    assert.equal(record.itemId, guide.overview.itemId, `${layer.code}: the guide's overview`)
    const overviewFrom = parsed => {
      const lines = assessmentLines(layer.code, parsed.assessment)
      const text = OVERVIEW_TEXT[layer.code] ?? lines.find(line => EXAMINABLE_LINES.includes(line))
      assert.ok(text && lines.filter(line => line === text).length === 1, `${layer.code}: one line to use as the overview text`)
      return { title: record.payload.title, body: text, outcomes: parsed.outcomes.map(plainInline),
        assessment: lines.filter(line => line !== text) }
    }
    const pinned = parseCover(fs.readFileSync(path.join(SUPERSEDED_DIR, layer.code, 'T0.md'), 'utf8'), `${layer.code}/T0.md`)
    assert.ok(same(overviewFrom(pinned), record.payload), `${layer.code}/T0.md: her home page of the day before builds the overview`)
    const after = overviewFrom(cover)
    assert.ok(!same(after, record.payload) && after.assessment.length > 0, `${layer.code}/T0.md: her new home page changes the overview`)
    assert.deepEqual(cover.cover, pinned.cover, `${layer.code}/T0.md: the same title lines`)
    items.push({ ...common, kind: 'course_overview', itemId: record.itemId, sourceKey: 'course-overview', parentItemId: null,
      position: null, createdBy: IMPORT_ACTOR, base: record.revision, before: record.payload, md5: jsonbMd5(record.payload), after,
      beforeParent: null, parentRevision: null })
  }
  assert.deepEqual(items.map(item => item.kind === 'note' ? `T${item.position}.md` : 'T0.md').sort(),
    files.filter(file => !layoutOnly.includes(file)).sort(), `${layer.code}: exactly the files her update changes`)
  return { ...layer, courseId: course.courseId, slug: course.slug, items: items.sort(byItem), audited: auditedSet(course, ['course_overview', 'note'], items) }
}

/** LAG-FIN343's theory of 13 Dec: the theory items she changed publish their next revision. The rest of her file is the site's
 *  theory unchanged. An answer and a rubric bind to the revision their question publishes. */
function theoryRevisionLayer(layer, before, update10, pack) {
  const { jsonbMd5 } = require('./owner-rule.cjs')
  const course = before.courses.find(row => row.slug === layer.contentKey)
  assert.ok(course && course.courseId === update10.courseId, `${layer.code}: its course`)
  const items = courseItems(course.courseId, pack.questions)
  const published = new Map(THEORY_KINDS.flatMap(kind => course.kinds[kind]).map(row => [row.itemId, row]))
  assert.equal(published.size, items.length, `${layer.code}: her file has every theory item the site publishes, and no other`)
  const tenDec = new Map(update10.theory.items.map(item => [item.itemId, item]))
  const changes = config.LAG_FIN343.theoryChanges
  const changed = items.filter(item => {
    const record = published.get(item.itemId)
    assert.ok(record && record.kind === item.kind && record.sourceKey === item.sourceKey
      && (record.parentItemId ?? null) === (item.parentItemId ?? null), `${layer.code} ${item.sourceKey}: on the site`)
    const id = item.sourceKey.replace(/^theory(-answer|-rubric)?:/, '')
    const listed = changes[id]?.includes(item.kind) ?? false
    assert.equal(!same(item.payload, record.payload), listed, `${layer.code} ${item.sourceKey}: ${listed ? 'changed' : 'unchanged'} in her file of 13 Dec`)
    return listed
  })
  assert.equal(changed.length, Object.values(changes).flat().length, `${layer.code}: the theory items her file changes`)
  const next = new Map(changed.filter(item => item.kind === 'theory_question').map(item => [item.itemId, published.get(item.itemId).revision + 1]))
  const layerItems = changed.map(item => {
    const record = published.get(item.itemId), origin = tenDec.get(item.itemId)
    // Each is one of her questions of 10 Dec, made by that layer; a question keeps the place that layer gave it.
    assert.ok(origin && record.revision === origin.base + 1, `${layer.code} ${item.sourceKey}: a theory item of her 10 Dec update, at its revision`)
    const parent = item.parentItemId ? published.get(item.parentItemId) : null
    return { code: layer.code, courseId: course.courseId, kind: item.kind, itemId: item.itemId, sourceKey: item.sourceKey,
      parentItemId: item.parentItemId, position: item.kind === 'theory_question' ? origin.position : null, createdBy: origin.createdBy,
      base: record.revision, before: record.payload, md5: jsonbMd5(record.payload), after: item.payload,
      beforeParent: parent ? parent.revision : null, parentRevision: parent ? next.get(parent.itemId) ?? parent.revision : null }
  })
  // A question that changes takes its answer and rubric with it, so none is left bound to the revision before.
  for (const [questionId] of next) {
    for (const kind of ['model_answer', 'rubric']) {
      assert.ok(layerItems.some(item => item.parentItemId === questionId && item.kind === kind), `${layer.code}: a changed question's ${kind}`)
    }
  }
  return { ...layer, courseId: course.courseId, slug: course.slug, items: layerItems.sort(byItem), audited: auditedSet(course, THEORY_KINDS, layerItems) }
}

/** A course's first theory: her questions, answers and rubrics at revision one, where the course publishes no theory. */
function firstTheoryLayer(layer, entry, before, pack) {
  const course = before.courses.find(row => row.slug === entry.contentKey)
  assert.ok(course, `${entry.code}: its course`)
  for (const kind of THEORY_KINDS) assert.equal(course.kinds[kind].length, 0, `${entry.code}: publishes no ${kind} before her first theory`)
  assert.equal(pack.questions.length, entry.questions, `${entry.code}: ${entry.questions} questions`)
  if (entry.marks) assert.ok(pack.questions.every(question => question.marks === entry.marks), `${entry.code}: ${entry.marks} marks each`)
  const items = courseItems(course.courseId, pack.questions).map(item => ({ code: entry.code, courseId: course.courseId,
    kind: item.kind, itemId: item.itemId, sourceKey: item.sourceKey, parentItemId: item.parentItemId, position: item.position,
    createdBy: layer.actor, base: 0, after: item.payload, beforeParent: null, parentRevision: item.parentItemId ? 1 : null }))
  return { ...layer, courseId: course.courseId, slug: course.slug, items, audited: {}, questions: entry.questions }
}

/** The layers, against what the site publishes after every earlier layer (`before`); `update10` is the 10 Dec layer's plan. */
function updatePlan(layers, before, update10) {
  const packs = loadTheoryPacks(THEORY_DIR, { courses: [...config.FIRST_THEORY.map(entry => entry.folder), config.LAG_FIN343.code],
    checklist: { ...Object.fromEntries(config.FIRST_THEORY.map(entry => [entry.folder, entry.questions])),
      [config.LAG_FIN343.code]: config.LAG_FIN343.theory } })
  const pack = folder => packs.find(row => row.folder === folder)
  const L = config.LAYERS
  const plan = {
    lagBua111Guide: guideLayer(L.lagBua111Guide, layers, before, config.LAG_BUA111_GUIDE.files),
    lagFin343Guide: guideLayer(L.lagFin343Guide, layers, before, config.LAG_FIN343.guideFiles, config.LAG_FIN343.layoutOnly),
    lagFin343Theory: theoryRevisionLayer(L.lagFin343Theory, before, update10, pack(config.LAG_FIN343.code)),
    firstTheory: config.FIRST_THEORY.map(entry => {
      assert.equal(pack(entry.folder).code, entry.code, `${entry.folder}: her theory, on ${entry.code}`)
      return firstTheoryLayer(L[`${config.nameFor(entry.code)}Theory`], entry, before, pack(entry.folder))
    }),
    banks: layers.later.filter(owns),
    before,
  }
  // Theory for the owner sources check (owner-sources.cjs): the first sets as theory her packs publish at revision one, and
  // LAG-FIN343's changed items as revisions of her 10 Dec items.
  plan.allowed = { courses: plan.firstTheory.map(layer => ({ courseId: layer.courseId, items: layer.items.map(item => ({ ...item, payload: item.after })) })),
    revisions: plan.lagFin343Theory.items }
  plan.lagPrm109 = lagPrm109Copy(layers, before, plan)
  return plan
}

/** LAG-PRM109's copies of LAG-BUA111 (config.LAG_PRM109, owner 17 Dec 2026). Its bank copy is planned with the official bank
 *  imports (official-banks.cjs planCopy): LAG-BUA111's bank as its additions leave it. Its guide copy (study-guides.cjs
 *  guideCopyPlans) takes each note as LAG-BUA111 publishes it after this update: her new topic where its guide layer revises
 *  it, the note as it was otherwise; but for its link to a theory question, which LAG-BUA111 no longer publishes, as every
 *  guide copy leaves it out. */
function lagPrm109Copy(layers, before, plan) {
  const entry = config.LAG_PRM109_GUIDE
  const bank = layers.later.find(row => row.code === entry.code && row.copyOf === entry.copyOf)
  const guides = [...layers.guidesNow, ...layers.laterGuidesNow, ...layers.guideCopiesNow, ...layers.laterGuideCopiesNow]
  const source = guides.find(row => row.code === entry.copyOf && !row.copyOf)
  const course = source && before.courses.find(row => row.courseId === source.courseId)
  assert.ok(bank?.shell && bank.migration === config.LAG_PRM109.bank && course, `${entry.code}: a bank copy on a new course, and ${entry.copyOf}'s guide on its course`)
  assert.ok(!guides.some(row => row.guide === entry.guide || row.courseId === bank.courseId), `${entry.code}: a guide name and course of its own`)
  const revised = new Map(plan.lagBua111Guide.items.filter(item => item.kind === 'note').map(item => [item.itemId, item.after]))
  const published = new Map(course.kinds.note.map(row => [row.itemId, row.payload]))
  assert.ok(source.notes.length === config.LAG_PRM109.notes && published.size === source.notes.length
    && source.notes.every(note => published.has(note.itemId)), `${entry.code}: every one of ${entry.copyOf}'s ${config.LAG_PRM109.notes} notes is published`)
  assert.equal(course.kinds.theory_question.length, 0, `${entry.code}: ${entry.copyOf} publishes no theory question for a copy note to link`)
  const [guide] = guideCopyPlans([source], [bank], layers.manifest,
    { entries: [entry], payloadOf: note => revised.get(note.itemId) ?? published.get(note.itemId) })
  const sourceOf = note => source.notes.find(row => row.sourceKey === note.sourceKey).itemId
  assert.ok(guide.notes.every(note => { const { theory, ...payload } = revised.get(sourceOf(note)) ?? published.get(sourceOf(note)); return same(note.payload, payload) }),
    `${entry.code}: each note is ${entry.copyOf}'s but for its theory link`)
  return { bank, guide, sourceCourseId: source.courseId }
}

/** The guide and theory layers, in migration order. */
const layersOf = plan => [plan.lagBua111Guide, plan.lagFin343Guide, plan.lagFin343Theory, ...plan.firstTheory]

/** The notes and overview the two guide layers revise. Rolling a layer back leaves its revision in the history as the item's
 *  current one, one past its base, which is where an earlier layer's test that rolls this update back first finds it. */
const guideItems = plan => [...plan.lagBua111Guide.items, ...plan.lagFin343Guide.items]

/** Whether a bank import is one of this update's: its revisions, BUA203's copy and ACC-CM303's first bank. */
const owns = bank => bank.migration.startsWith(config.DAY) && config.bankImports().some(entry => entry.migration === bank.migration)

/** What every course publishes after the update: each revised item at the revision after its base, and the first theory at
 *  revision one; every other item the same object. */
function publishedWithUpdate(before, plan) {
  const revised = new Map([plan.lagBua111Guide, plan.lagFin343Guide, plan.lagFin343Theory].flatMap(layer => layer.items.map(item => [item.itemId, item])))
  const copy = plan.lagPrm109.guide
  const courses = before.courses.map(course => {
    // LAG-PRM109's guide copy: its notes at revision one, on the course its bank copy created, which has no other note.
    if (course.courseId === copy.courseId) {
      assert.ok(course.kinds.note.length === 0 && course.kinds.course_overview.length === 0, `${copy.code}: no note or overview before its guide copy`)
      const notes = copy.notes.map(note => ({ itemId: note.itemId, courseId: copy.courseId, kind: 'note', questionId: null,
        sourceKey: note.sourceKey, parentItemId: null, revision: 1, payload: note.payload }))
      return { ...course, kinds: { ...course.kinds, note: notes.sort((a, b) => a.sourceKey < b.sourceKey ? -1 : a.sourceKey > b.sourceKey ? 1 : 0) } }
    }
    if (!layersOf(plan).some(layer => layer.courseId === course.courseId)) return course
    const kinds = Object.fromEntries(Object.entries(course.kinds).map(([kind, rows]) => [kind, rows.map(row => {
      const item = revised.get(row.itemId)
      return item ? { ...row, revision: item.base + 1, payload: item.after } : row
    })]))
    return { ...course, kinds }
  })
  return publishedWithTheory({ ...before, courses }, { courses: plan.allowed.courses })
}

/** What the site publishes after every layer, chained as generate.cjs chains it: the earlier layers, the 8 Dec handoff
 *  (handoff-8dec.cjs), then this update. For the checks that read the final published state (chat-capacity.cjs,
 *  owner-rule.test.cjs). */
function publishedAfterAll(layers) {
  const t = require('./theory-packs.cjs'), banks = [...layers.plans, ...layers.copies, ...layers.later]
  const batch8 = require('./ins-cm201-2dec.cjs'), batch9 = require('./bua305-6dec.cjs'), batch10 = require('./lag-fin343-10dec.cjs')
  const handoff = require('./handoff-8dec.cjs')
  const theory = t.theoryPlan(banks)
  let state = t.publishedWithTheory1Dec(t.publishedWithTheory(layers.after, theory), t.theory1DecPlan(banks, theory))
  state = batch8.publishedWithReplacement(state, batch8.replacementPlan(layers, state))
  state = batch9.publishedWithCorrection(state, batch9.correctionPlan(layers, state))
  const update10 = batch10.updatePlan(layers, state)
  state = require('./new-courses-13dec.cjs').publishedWithPacks(batch10.publishedWithUpdate(state, update10), banks)
  state = handoff.publishedWithUpdate(state, handoff.updatePlan(layers, state))
  return publishedWithUpdate(state, updatePlan(layers, state, update10))
}

/** The guides as the site publishes them after the update: the revised notes, LAG-BUA111's new home page and LAG-PRM109's
 *  guide copy. */
function guidesWithUpdate(guides, plan) {
  const changed = new Map([plan.lagBua111Guide, plan.lagFin343Guide].flatMap(layer => layer.items.map(item => [item.itemId, item])))
  assert.ok(!guides.some(guide => guide.courseId === plan.lagPrm109.guide.courseId), `${plan.lagPrm109.guide.code}: one guide on its course`)
  return [...guides.map(guide => {
    const notes = guide.notes.map(note => changed.has(note.itemId) ? { ...note, payload: changed.get(note.itemId).after } : note)
    const overview = guide.overview && changed.get(guide.overview.itemId)
    return overview ? { ...guide, notes, overview: { ...guide.overview, after: overview.after }, overviewText: overview.after.body }
      : { ...guide, notes }
  }), plan.lagPrm109.guide]
}

/** A layer's document, stored in the content-rule chunk convention, checked whole against its SHA-256 before it is read. */
function documentSql(layer) {
  const doc = JSON.stringify({ rule: layer.name, actor: layer.actor, audited: layer.audited, items: layer.items })
  assert.ok(!doc.includes(DELIMITER), `${layer.name}: the document contains the delimiter`)
  const chunks = Array.from(doc).reduce((out, char, index) => {
    const chunk = Math.floor(index / 5000)
    out[chunk] = (out[chunk] ?? '') + char
    return out
  }, [])
  return [`insert into private.content_rules(rule, chunks, sha256) values ('${layer.name}', ${chunks.length}, '${crypto.createHash('sha256').update(doc).digest('hex')}');`,
    ...chunks.map((text, n) => `insert into private.content_rule_chunks(rule, ordinal, chunk) values ('${layer.name}', ${n + 1}, ${DELIMITER}${text}${DELIMITER});`)].join('\n')
}

/** "a", "a and b" or "a, b and c". */
const list = items => items.length === 1 ? String(items[0]) : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`

/** What a layer's migration says it does. */
function aboutLayer(layer, plan) {
  if (layer === plan.lagBua111Guide || layer === plan.lagFin343Guide) {
    const notes = layer.items.filter(item => item.kind === 'note').map(item => item.position).sort((a, b) => a - b)
    const overview = layer.items.some(item => item.kind === 'course_overview')
    const layout = layer === plan.lagFin343Guide ? config.LAG_FIN343.layoutOnly.map(file => Number(file.slice(1, -3))).sort((a, b) => a - b) : []
    return [`-- Her ${layer.code} guide of 13 Dec 2026: the notes of topics ${list(notes)}${overview ? ', and the overview (her home page),' : ''}`,
      '-- each publish their next revision, built from her files; every other note keeps the revision it has.',
      ...(layout.length ? [`-- Her files of topics ${list(layout)} change only in layout, which the site stores as before, so those notes stay as they are.`] : [])]
  }
  if (layer === plan.lagFin343Theory) {
    const ids = [...new Set(layer.items.map(item => item.sourceKey.replace(/^theory(-answer|-rubric)?:/, '')))].sort()
    return [`-- Her LAG-FIN343 theory of 13 Dec 2026: ${list(ids)} change, ${layer.items.length} items in all`,
      '-- (suggested answers, marking points and one question), each its next revision; an answer and a rubric bind to the',
      '-- revision their question publishes.']
  }
  return [`-- ${layer.code}'s first theory: her ${layer.questions} questions, each with its suggested answer and marking points, at revision one.`]
}

/** One layer's migration: its document, its guarded apply and rollback, the earlier guards it redefines, then apply. */
function migrationSql(layer, plan, extraSql = '') {
  const theory = layer.name.endsWith('_theory')
  return `-- supabase/migrations/${layer.migration}
-- GENERATED by scripts/managed-content/generate.cjs from part A of the rest of the owner's update of 13 Dec 2026.
${aboutLayer(layer, plan).join('\n')}
-- Only ${layer.code} changes. Both directions require the expected publication state before any write: the layer's own
-- items, and every other ${theory ? 'theory item' : 'note and the overview'} of the course at the revision it has. Apply writes each revision once;
-- rollback publishes what the course published before and keeps the update in the history. No row is deleted.
${documentSql(layer)}
${functionsSql(layer, layer.courseId, layer.contentKey, layer.label)}
${extraSql ? `${extraSql}
` : ''}revoke all on function private.${layer.name}(text), private.${layer.name}_state(jsonb, uuid)
  from public, anon, authenticated, service_role;
select private.${layer.name}('apply');
`
}

/** A state function of the 10 Dec LAG-FIN343 layer (lag-fin343-10dec-sql.cjs), defined again so that a later revision of
 *  one of its items, which a later layer's rollback leaves in the history as the current one, is taken as history: such an
 *  item is still 'before' or 'after' as long as that current revision is a later layer's (`actors`). Nothing else changes. */
function tenDecStateWithLater(layer, courseId, actors) {
  const text = functionsSql(layer, courseId, 'econometrics-finance')
  const head = `create function private.${layer.name}_state(p_row jsonb, p_actor uuid) returns text`
  const start = text.indexOf(head), end = text.indexOf('$state$;\n', start) + '$state$;\n'.length
  assert.ok(start >= 0 && end > start && text.indexOf(head, start + 1) < 0, `${layer.name}: one state function`)
  const later = `exists (select 1 from public.managed_content_revisions c where c.item_id = i.id
        and c.revision = i.current_revision and c.authored_by in (${actors.map(actor => `'${actor}'`).join(', ')}))`
  const edits = [
    [head, `create or replace function private.${layer.name}_state(p_row jsonb, p_actor uuid) returns text`],
    ['    if i.current_revision <> 1 or i.approved_revision is distinct from 1',
      `    if (i.current_revision <> 1 and not ${later}) or i.approved_revision is distinct from 1`],
    ["      and (i.current_revision = b or (i.current_revision = b + 1 and next_actor = p_actor and next_payload = p_row->'after'))\n",
      `      and (i.current_revision = b or (i.current_revision = b + 1 and next_actor = p_actor and next_payload = p_row->'after')
        or (i.current_revision > b + 1 and next_actor = p_actor and next_payload = p_row->'after' and ${later}))\n`],
    ['  if i.current_revision = b + 1 and i.published_revision = b + 1',
      `  if (i.current_revision = b + 1 or (i.current_revision > b + 1 and ${later})) and i.published_revision = b + 1`],
  ]
  let fn = text.slice(start, end)
  for (const [from, to] of edits) {
    assert.equal(fn.split(from).length, 2, `${layer.name}_state: "${from.slice(0, 60)}" once`)
    fn = fn.replace(from, to)
  }
  return `-- The 10 Dec layer's state (20261210210100-210200), defined again: a later revision of one of its items that a later layer's
-- rollback left in the history as the current one is history, not an edit.
${fn}`
}

/** The earlier guards that read the items these layers revise, defined again so that a revision of theirs left in the history
 *  by a rollback is taken as history: the guide import's for every note and created overview (LAG-BUA111's, LAG-FIN343's),
 *  the final pack's for LAG-FIN343's topics 4, 6 and 7, and the 10 Dec layer's for its topics 2, 4 and 8 and its theory. */
function historySql(layer, plan) {
  const b = require('./official-banks.cjs'), g = require('./guide-final-pack.cjs')
  const batch8 = require('./ins-cm201-2dec.cjs'), batch9 = require('./bua305-6dec.cjs'), batch10 = require('./lag-fin343-10dec.cjs')
  const { GUIDE_UPDATE_ACTOR } = require('./study-guides/updates.cjs')
  const { GUIDE_REPLACEMENT_ACTOR } = require('./study-guides/replacements.cjs')
  const { FINAL_PACK_GUIDE_ACTOR } = require('./study-guides/final-pack.cjs')
  const { PACK_1DEC_GUIDE_ACTOR } = require('./study-guides/pack-1dec.cjs')
  // The 8 Dec handoff (20261217100000, handoff-8dec-sql.cjs) defines both guards before this update, with its own author
  // among the later layers' and as one that leaves an overview revision pending. Defined again here, they keep it.
  const { ACTOR: HANDOFF_ACTOR } = require('./handoff-8dec-config.cjs')
  if (layer === plan.lagBua111Guide) {
    const { laterPending } = require('./overview-revisions.cjs')
    const { OWNER_RULE_ACTOR } = require('./owner-rule.cjs')
    const state = b.studyGuideStateWithLater([b.REPLACEMENT_ACTOR, b.REVISION_ACTOR, GUIDE_UPDATE_ACTOR, GUIDE_REPLACEMENT_ACTOR,
      FINAL_PACK_GUIDE_ACTOR, PACK_1DEC_GUIDE_ACTOR, batch8.GUIDE.actor, batch9.GUIDE.actor, batch10.GUIDE.actor, HANDOFF_ACTOR,
      config.GUIDE_ACTOR])
    const pending = laterPending([OWNER_RULE_ACTOR])('v_item')
    assert.equal(state.split(pending).length - 1, 2, 'study_guide_state: the owner content rule\'s pending overview, twice')
    return state.replaceAll(pending, laterPending([OWNER_RULE_ACTOR, HANDOFF_ACTOR])('v_item'))
  }
  if (layer === plan.lagFin343Guide) {
    return [g.finalPackStateWithLater([PACK_1DEC_GUIDE_ACTOR, batch8.GUIDE.actor, batch10.GUIDE.actor, HANDOFF_ACTOR, config.GUIDE_ACTOR]),
      tenDecStateWithLater(batch10.GUIDE, layer.courseId, [config.GUIDE_ACTOR])].join('\n')
  }
  if (layer === plan.lagFin343Theory) return tenDecStateWithLater(batch10.THEORY, layer.courseId, [config.THEORY_ACTOR])
  return ''
}

const rollbackLine = (call, what) => `select is(${call}, 'rolled-back', '${what.replaceAll("'", "''")} rolled back for this earlier-layer test');`
/** Every earlier layer's test undoes the update first, latest first. The bank test tests the bank revisions itself, so there
 *  only the guides and the theory are undone (LAYER_ROLLBACKS). */
const latestFirst = (a, b) => a.migration < b.migration ? 1 : -1
const layerRollback = layer => rollbackLine(`private.${layer.name}('rollback')`,
  `part A of the 13 Dec update: ${layer.code} ${layer.name.endsWith('_theory') ? 'theory' : 'guide'} (${layer.migration.slice(0, 14)})`)
const bankRollback = (code, functionName, migration) => rollbackLine(`private.${functionName}('rollback')`,
  `part A of the 13 Dec update: the ${code} bank revision (${migration.slice(0, 14)})`)
const rollbackSet = (layerLines, bankLines) => ({ LAYER_ROLLBACKS: layerLines.join('\n'), ROLLBACKS: [...layerLines, ...bankLines].join('\n') })
/** The same lines from the configuration alone, for a unit test that does not plan the update: a bank revision's function is
 *  named after its migration, as official-banks.cjs names it. */
const { LAYER_ROLLBACKS, ROLLBACKS } = rollbackSet(Object.values(config.LAYERS).sort(latestFirst).map(layerRollback),
  config.bankImports().filter(entry => entry.revises).sort(latestFirst).map(entry => bankRollback(entry.code, entry.migration.slice(15, -4), entry.migration)))
function rollbacks(plan) {
  const planned = rollbackSet(layersOf(plan).slice().sort(latestFirst).map(layerRollback),
    plan.banks.filter(bank => bank.v2).sort(latestFirst).map(bank => bankRollback(bank.code, bank.functionName, bank.migration)))
  assert.deepEqual(planned, { LAYER_ROLLBACKS, ROLLBACKS }, 'part A: the rollbacks the configuration names are the planned ones')
  return planned
}

/** GST102's guide migration names, under its header, the three layout fixes the owner approved for her files (config
 *  GST102_FIXES), so a reviewer reads them where the guide is published. */
function recordGst102Fixes(outputs) {
  const migration = `${config.DAY}${config.GST102.guideTime}_study_guide_${config.nameFor(config.GST102.code)}.sql`
  const output = outputs.find(([file]) => file.endsWith(`/supabase/migrations/${migration}`))
  assert.ok(output, `${migration}: generated`)
  const anchor = `-- (scripts/managed-content/study-guides/source/${config.GST102.code}, pinned by its manifest). Do not edit by hand.\n`
  assert.equal(output[1].split(anchor).length, 2, `${migration}: header`)
  const fixes = [...new Set(config.GST102_FIXES.map(fix => fix.fix))]
  assert.deepEqual(fixes, ['a', 'b', 'c'], 'GST102: the three approved fixes')
  output[1] = output[1].replace(anchor, `${anchor}-- Her files are her copy of 14 Dec 2026 with the three layout fixes the owner approved and nothing else
-- (scripts/managed-content/update-13dec-a-config.cjs, GST102_FIXES):
-- (a) the line "> **Practise this topic →** [[NUDGE:n]]" that ended each of the ${config.GST102_FIXES.filter(fix => fix.fix === 'a').length} topics is removed;
-- (b) Lesson 6.11 puts one method on each numbered line, each with its bracket;
-- (c) Lesson 6.14 has no space before the closing ** of its three labels: valid deductive, correct inductive and sound.\n`)
}

/** The migrations of the guide and theory layers. */
function layerOutputs(plan) {
  return layersOf(plan).map(layer => [path.join(ROOT, 'supabase/migrations', layer.migration), migrationSql(layer, plan, historySql(layer, plan))])
}

/** The update's outputs, after every earlier layer's: its rollbacks first in every earlier test that undoes the layers beneath
 *  it (those that undo the 10 Dec update, and the hand-written tests that do), then its catalogue, its layers, LAG-PRM109's
 *  guide copy, ACC-CM303's and LAG-PRM109's Campus Bot flags, its database test, and the pinned snapshots it changes. */
// `before`: what its test sees before the update, when a later layer it rolls back first changes what layers.after holds (the
// calculations update of 20 Dec 2026's banks, calc-20dec.cjs withoutBanks).
function addOutputs(outputs, plan, layers, { calculationOutputs, generated, before = plan.before }) {
  const batch10 = require('./lag-fin343-10dec.cjs')
  const { ROLLBACKS, LAYER_ROLLBACKS } = rollbacks(plan)
  for (const output of outputs) {
    if (!output[0].includes('/supabase/tests/') || isParityTest(output[0]) || output[1].includes(ROLLBACKS)) continue
    const undoesTenDec = output[1].includes(batch10.ROLLBACKS) || output[1].includes(batch10.LAYER_ROLLBACKS)
      || output[0].endsWith(batch10.TEST)
    if (!undoesTenDec) continue
    output[1] = output[1].replace('select no_plan();', 'select no_plan();\n'
      + (output[0].endsWith('/official_banks.test.sql') ? LAYER_ROLLBACKS : ROLLBACKS))
  }
  const tests = require('./update-13dec-a-tests.cjs')
  tests.handWrittenRollbacks(outputs, ROLLBACKS, generated)
  recordGst102Fixes(outputs)
  outputs.push(...require('./update-13dec-a-catalogue.cjs').outputs(), ...layerOutputs(plan),
    [path.join(ROOT, 'supabase/migrations', plan.lagPrm109.guide.migration), guideMigrationSql(plan.lagPrm109.guide)],
    ...calculationOutputs(config.CALCULATION.batch), [path.join(ROOT, config.TEST), tests.databaseTestSql(plan, before)])
  tests.updateOutputs(outputs, plan, layers)
}

module.exports = { LAYER_ROLLBACKS, ROLLBACKS, THEORY_KINDS, addOutputs, guideItems, guidesWithUpdate, layersOf, owns, publishedAfterAll,
  publishedWithUpdate, rollbacks, updatePlan }
