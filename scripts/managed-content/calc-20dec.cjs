// The owner's calculations update of 20 Dec 2026 (calc-20dec-config.cjs), after every earlier layer: her guides revised in
// place, each course's home page (course overview) with her formulas and her law note, the copies following their sources,
// and her theory added after the theory each course publishes. Her bank revisions are official bank imports
// (calc-20dec-banks.cjs), planned with the others; this module plans the layers that follow them, one a course and kind of
// content, each a guarded apply and rollback (calc-20dec-sql.cjs) that writes each revision once and deletes nothing.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { isDeepStrictEqual: same } = require('node:util')
const config = require('./calc-20dec-config.cjs')
const { uuidV5 } = require('./source-manifest.cjs')

const ROOT = path.resolve(__dirname, '../..')
const THEORY_DIR = path.join(__dirname, 'theory-packs', config.THEORY_DIR_NAME)
const THEORY_KINDS = ['theory_question', 'model_answer', 'rubric']
const STUDY_KINDS = ['course_overview', 'note']
const byItem = (a, b) => a.itemId < b.itemId ? -1 : a.itemId > b.itemId ? 1 : 0
const pad = number => String(number).padStart(3, '0')
const LAW_TITLE = require('./study-guides/parse.cjs').LAW_NOTE.replace(/^## /, '')

/** Her formulas for a course, in her order: each {name, formula, topic}, `topic` the number of the course's guide topic
 *  her label names ("N. Name"; LAG-ACS317's numbers moved into the site's order). Nothing of her text changes. */
function formulaSheet(code, titles) {
  const { sourceFile } = require('./calc-20dec-banks.cjs')
  const list = JSON.parse(sourceFile(`formulas/${code}_Formulas.json`))
  assert.ok(Array.isArray(list) && list.length === config.FORMULAS[code], `${code}: her ${config.FORMULAS[code]} formulas`)
  assert.equal(new Set(list.map(entry => entry.id)).size, list.length, `${code}: one id a formula`)
  return list.map(entry => {
    const where = `${code} ${entry.id}`
    assert.deepEqual(Object.keys(entry).sort(), ['course', 'formula', 'id', 'name', 'topic'], `${where}: her fields`)
    assert.ok(entry.course === code || entry.course.startsWith(`${code} `), `${where}: her course`)
    const label = /^([1-9]\d*)(?:[–-]\d+)?\. (\S.*)$/.exec(entry.topic)
    assert.ok(label, `${where}: her topic "N. Name"`)
    const topic = config.FORMULA_TOPIC_SWAP[code]?.[Number(label[1])] ?? Number(label[1])
    assert.ok(titles.has(topic), `${where}: topic ${topic} is one of the course's guide topics`)
    for (const field of ['name', 'formula']) {
      assert.ok(typeof entry[field] === 'string' && entry[field].trim().length >= 1 && entry[field].length <= 10000, `${where}: ${field}`)
    }
    return { name: entry.name, formula: entry.formula, topic }
  })
}

/** Her law note as the overview stores it: her heading and her points as plain text. */
function lawNote(cover) {
  const { plainInline } = require('./study-guides/parse.cjs')
  return cover.lawNote ? { title: LAW_TITLE, items: cover.lawNote.map(plainInline) } : null
}

/** The fields of a course's home page that her cover writes: the overview's title stays; its text stays where her cover
 *  still has that line, and is otherwise her line that every topic is examinable, as a guide import chooses it (FIN101's
 *  19 Dec fix drops the line the site used); the outcomes and how the course is assessed are her cover's, the line used as
 *  the text left out; an outline map is her cover's; an exam section the overview has stays (INS-CM201's). */
function coverFields(code, cover, live) {
  const { plainInline } = require('./study-guides/parse.cjs')
  const { EXAMINABLE_LINES, OVERVIEW_TEXT, assessmentLines } = require('./study-guides.cjs')
  const lines = assessmentLines(code, cover.assessment)
  const body = lines.includes(live.body) ? live.body : OVERVIEW_TEXT[code] ?? lines.find(line => EXAMINABLE_LINES.includes(line))
  assert.ok(body && lines.filter(line => line === body).length === 1, `${code}: one line of her cover to use as the overview text`)
  const outlineMap = live.outlineMap && cover.outlineMap && { title: live.outlineMap.title, intro: plainInline(cover.outlineMap[0].text),
    headers: cover.outlineMap[1].header.map(plainInline),
    rows: cover.outlineMap[1].rows.map(([official, topics]) => ({ official: plainInline(official), topics: plainInline(topics) })) }
  return { title: live.title, body, outcomes: cover.outcomes.map(plainInline), assessment: lines.filter(line => line !== body),
    ...(live.outlineMap ? { outlineMap } : {}), ...(live.examFocus ? { examFocus: live.examFocus } : {}) }
}

/** Who created each item the layers revise: the seed's migration actor, a guide's (an import's, a replacement's or a
 *  copy's), or the 8 Dec handoff's for a note or overview it created. */
function itemCreators(layers, handoffPlan) {
  const { GUIDE_ACTOR } = require('./study-guides.cjs')
  const { ACTOR: HANDOFF_ACTOR } = require('./handoff-8dec-config.cjs')
  const creators = new Map(layers.manifest.items.map(item => [item.itemId, layers.manifest.actor]))
  for (const guide of [...layers.guidesNow, ...layers.laterGuidesNow, ...layers.guideCopiesNow, ...layers.laterGuideCopiesNow]) {
    for (const note of guide.notes) creators.set(note.itemId, guide.creator ?? GUIDE_ACTOR)
    if (guide.overview?.create) creators.set(guide.overview.itemId, guide.creator ?? GUIDE_ACTOR)
  }
  // The notes of a guide that replaced a whole guide (FIN101's of 30 Nov 2026, and FIN-CM101's copy of it) are its replacement's.
  const { GUIDE_REPLACEMENTS, GUIDE_REPLACEMENT_ACTOR } = require('./study-guides/replacements.cjs')
  const replaced = new Set(GUIDE_REPLACEMENTS.map(entry => entry.code))
  for (const guide of [...layers.guidesNow, ...layers.laterGuidesNow, ...layers.guideCopiesNow, ...layers.laterGuideCopiesNow]) {
    if (replaced.has(guide.code)) for (const note of guide.notes) creators.set(note.itemId, GUIDE_REPLACEMENT_ACTOR)
  }
  for (const item of handoffPlan.layers.flatMap(layer => layer.items).filter(item => !item.base)) creators.set(item.itemId, HANDOFF_ACTOR)
  return creators
}

/** One revised item of a layer: its next revision after the one it publishes (`base`), or a new one at revision one. */
function revision(course, kind, record, sourceKey, position, after, createdBy, extra = {}) {
  const { jsonbMd5 } = require('./owner-rule.cjs')
  const { jsonbBytes } = require('./study-guides.cjs')
  assert.ok(jsonbBytes(after) <= 262144, `${course.slug} ${sourceKey}: payload too large`)
  const itemId = record?.itemId ?? uuidV5(`${course.courseId}|${kind}|${sourceKey}`)
  return { courseId: course.courseId, kind, itemId, sourceKey, parentItemId: null, position, createdBy, base: record?.revision ?? 0,
    ...(record ? { before: record.payload, md5: jsonbMd5(record.payload) } : {}), after, beforeParent: null, parentRevision: null, ...extra }
}

/** Every other item of `kinds` the course publishes, at the revision it has: the set each layer must find around its own. */
function auditedSet(course, kinds, items) {
  return Object.fromEntries(kinds.flatMap(kind => course.kinds[kind]).filter(row => !items.some(item => item.itemId === row.itemId))
    .sort(byItem).map(row => [row.itemId, row.revision]))
}

const layerName = (code, kind) => `calc_20dec_${config.nameFor(code)}_${kind}`

/** A course whose guide her update revises (config GUIDES): each note whose topic file she changed publishes its next
 *  revision, built from her file with its own practice buttons and theory link (FIN-CM313's, whose topics she reorders, with
 *  the button of its new topic); her new topics (BUA305's 19, FIN-CM313's 15 and 16) are new notes; and the home page
 *  publishes her formulas and law note, with her cover's outcomes and assessment. Her file of the day before builds what
 *  each note and the overview publish now, so only her changes are published. */
function guidePlan(code, ctx) {
  const { guideTopicPayload } = require('./study-guides.cjs')
  const { readGuide } = require('./study-guides.cjs')
  const spec = config.GUIDES[code]
  const course = ctx.courseOf(code)
  const old = readGuide(code, '2026-12-19'), now = readGuide(code, 'current')
  assert.equal(now.topics.length, spec.topics, `${code}: ${spec.topics} topics`)
  const files = spec.files.map(file => `${file}.md`)
  const items = [], unchanged = []
  const notes = course.kinds.note
  assert.equal(notes.length, old.topics.length, `${code}: a note for every topic of the guide of the day before`)
  for (const topic of now.topics) {
    const file = `T${topic.number}.md`, where = `${code}/${file}`
    const note = notes.find(row => row.payload.noteType === 'guide_topic' && row.payload.number === topic.number)
    const practice = [{ topic: topic.title, named: false }]
    if (!note) {
      assert.ok(config.ADDED_TOPICS[code]?.includes(file), `${where}: a new topic of hers`)
      assert.ok(ctx.sections(course).includes(topic.title), `${where}: a practice topic of the bank`)
      const sourceKey = `guide-topic:${topic.number}`
      assert.ok(!ctx.everKeys(course).has(sourceKey), `${where}: a source key the course has never had`)
      items.push(revision(course, 'note', null, sourceKey, topic.number, guideTopicPayload(topic, null, practice), config.GUIDE_ACTOR))
      continue
    }
    const before = old.topics[topic.number - 1]
    const build = (parsed, buttons) => guideTopicPayload(parsed, note.payload.theory?.itemId ?? null, buttons)
    assert.ok(same(build(before, note.payload.practice ?? []), note.payload), `${where}: her file of the day before builds the published note`)
    // Her reordered topics (FIN-CM313): each note's button is the bank's topic of its new title.
    const buttons = spec.retopic ? practice : note.payload.practice ?? []
    if (spec.retopic) assert.ok(ctx.sections(course).includes(topic.title), `${where}: a practice topic of the bank`)
    const after = build(topic, buttons)
    if (!files.includes(file)) {
      assert.ok(same(after, note.payload), `${where}: her unchanged file builds the published note`)
      continue
    }
    if (same(after, note.payload)) { unchanged.push(file); continue }
    for (const key of spec.retopic ? ['noteType', 'number'] : ['title', 'noteType', 'number', 'theory', 'practice']) {
      assert.ok(same(after[key], note.payload[key]), `${where}: the same ${key}`)
    }
    items.push(revision(course, 'note', note, note.sourceKey, note.payload.number, after, ctx.creatorOf(note.itemId)))
  }
  const titles = new Map(now.topics.map(topic => [topic.number, topic.title]))
  items.push(overviewItem(code, course, ctx, { cover: now.cover, old: old.cover, mode: spec.cover, titles }))
  return { code, contentKey: course.slug, courseId: course.courseId, name: layerName(code, 'guide'), actor: config.GUIDE_ACTOR,
    items: items.sort(byItem), audited: auditedSet(course, STUDY_KINDS, items), unchanged, titles }
}

/** A course's home page: her cover's fields where she sent her cover ('hers'), the site's otherwise; her formulas; her law
 *  note. The cover of the day before builds the overview the course publishes. */
function overviewAfter(code, live, { cover, old, mode, titles }) {
  const { coverToMarkdown } = require('./study-guides/parse.cjs')
  const before = coverFields(code, old, live)
  assert.ok(same(before, live), `${code}/T0.md: her home page of the day before builds the published overview`)
  if (mode !== 'hers') {
    // The site's home page with her law note (and, for a calculation course, her formula sheet), nothing else.
    const { lawNote: _law, formulaSheet: _sheet, ...rest } = cover
    assert.deepEqual(coverToMarkdown(rest), coverToMarkdown(old), `${code}/T0.md: the site's home page but for her law note`)
  }
  const fields = mode === 'hers' ? coverFields(code, cover, live) : before
  const formulas = config.FORMULAS[code] ? formulaSheet(code, titles) : []
  const law = lawNote(cover)
  assert.equal(Boolean(law), config.LAW.includes(code) || config.LAW_IN_CALC.includes(code), `${code}: her law note`)
  return { ...fields, ...(formulas.length ? { formulaSheet: formulas } : {}), ...(law ? { lawNote: law } : {}) }
}

function overviewItem(code, course, ctx, parts) {
  const [record] = course.kinds.course_overview
  assert.ok(record && course.kinds.course_overview.length === 1, `${code}: one overview`)
  const after = overviewAfter(code, record.payload, parts)
  assert.ok(!same(after, record.payload), `${code}: her home page changes the overview`)
  return revision(course, 'course_overview', record, record.sourceKey, null, after, ctx.creatorOf(record.itemId))
}

/** A course whose guide stays as the site has it, whose home page gains her formulas (LAG-ACS213, LAG-ACS209, owner 20 Dec
 *  2026) or her law note alone. */
function homePagePlan(code, ctx) {
  const { readGuide } = require('./study-guides.cjs')
  const course = ctx.courseOf(code)
  const old = readGuide(code, '2026-12-19'), now = readGuide(code, 'current')
  const titles = new Map(old.topics.map(topic => [topic.number, topic.title]))
  assert.deepEqual(course.kinds.note.map(note => [note.payload.number, note.payload.title]).sort((a, b) => a[0] - b[0]), [...titles],
    `${code}: the notes are the guide's topics`)
  const item = overviewItem(code, course, ctx, { cover: config.LAW.includes(code) ? now.cover : old.cover, old: old.cover,
    mode: 'site', titles })
  return { code, contentKey: course.slug, courseId: course.courseId, name: layerName(code, 'guide'), actor: config.GUIDE_ACTOR,
    items: [item], audited: auditedSet(course, STUDY_KINDS, [item]), unchanged: [], titles }
}

/** A copy (config COURSE_COPIES) follows its source: each note her update revises or adds, the same payload but for a link to a
 *  theory question, which a copy's note never has; and its home page, the source's under the copy's own title: its next
 *  revision, revision one where the copy has none, or, where the owner content rule withdrew the copy's overview, the next
 *  revision of that one, published again (owner, 20 Dec 2026). */
function copyPlan(code, source, ctx) {
  const course = ctx.courseOf(code)
  const items = []
  for (const item of source.items.filter(entry => entry.kind === 'note')) {
    const note = course.kinds.note.find(row => row.sourceKey === item.sourceKey)
    const { theory, ...after } = item.after
    if (!note) {
      assert.equal(item.base, 0, `${code} ${item.sourceKey}: a note the copy does not publish is one her update adds`)
      assert.ok(!ctx.everKeys(course).has(item.sourceKey), `${code} ${item.sourceKey}: a source key the copy has never had`)
      items.push(revision(course, 'note', null, item.sourceKey, item.position, after, config.GUIDE_ACTOR))
      continue
    }
    const { theory: _link, ...sourceBefore } = item.before
    assert.ok(same(note.payload, sourceBefore), `${code} ${item.sourceKey}: the copy publishes ${source.code}'s note`)
    items.push(revision(course, 'note', note, note.sourceKey, note.payload.number, after, ctx.creatorOf(note.itemId)))
  }
  const overview = source.items.find(entry => entry.kind === 'course_overview')
  const [record] = course.kinds.course_overview
  const withdrawn = !record && ctx.withdrawn(course)
  const title = record?.payload.title ?? withdrawn?.before.title ?? ctx.officialTitle(code)
  if (record) {
    assert.ok(same({ ...record.payload, title: overview.before.title }, overview.before), `${code}: the copy publishes ${source.code}'s overview`)
  }
  const after = { ...overview.after, title }
  if (withdrawn) {
    const { jsonbMd5 } = require('./owner-rule.cjs')
    items.push({ courseId: course.courseId, kind: 'course_overview', itemId: withdrawn.itemId, sourceKey: 'course-overview', parentItemId: null,
      position: null, createdBy: withdrawn.createdBy, base: withdrawn.revision, before: withdrawn.before, md5: jsonbMd5(withdrawn.before),
      after, beforeParent: null, parentRevision: null, withdrawn: true })
  } else {
    assert.ok(record || !ctx.everKeys(course).has('course-overview'), `${code}: the copy has no overview of its own`)
    items.push(revision(course, 'course_overview', record ?? null, 'course-overview', null, after,
      record ? ctx.creatorOf(record.itemId) : config.GUIDE_ACTOR))
  }
  return { code, copyOf: source.code, contentKey: course.slug, courseId: course.courseId, name: layerName(code, 'guide'),
    actor: config.GUIDE_ACTOR, items: items.sort(byItem), audited: auditedSet(course, STUDY_KINDS, items), unchanged: [] }
}

/** Her theory for a course, after the theory it publishes: her questions in her order, numbered on from the course's last
 *  (config THEORY `first`), at revision one, each with its suggested answer and marking points. LAG-ACS317's file repeats the
 *  site's 29 first: only her four new ones are added, and the site's stay as they are. */
function theoryPlan(entry, pack, ctx, code = entry.code) {
  const { courseItems } = require('./theory-packs.cjs')
  const course = ctx.courseOf(code)
  const key = entry.key ?? entry.code
  const live = course.kinds.theory_question
  assert.equal(live.length, entry.first - 1, `${code}: ${entry.first - 1} theory questions before hers`)
  const numbers = live.map(row => Number(/-T(\d{3})$/.exec(row.sourceKey)?.[1])).sort((a, b) => a - b)
  assert.deepEqual(numbers, numbers.map((_, index) => index + 1), `${code}: the site's theory is numbered 1 to ${live.length}`)
  // Her new questions in her order; LAG-ACS317's, which her file places among the site's, in the order of their ids.
  const fresh = entry.live ? pack.questions.filter(question => Number(question.id.slice(-3)) > entry.live)
    .sort((a, b) => a.id < b.id ? -1 : 1) : pack.questions
  assert.equal(fresh.length, entry.questions, `${code}: her ${entry.questions} new questions`)
  const questions = fresh.map((question, index) => {
    const number = entry.first + index
    if (entry.live) assert.equal(question.id, `${key}-T${pad(number)}`, `${code}: her new question ${question.id} keeps its id`)
    return { ...question, id: `${key}-T${pad(number)}`, herId: question.id, position: number }
  })
  if (entry.live) {
    // Every question of hers the site already publishes keeps the site's text (owner, 20 Dec 2026).
    const ids = new Set(live.map(row => row.sourceKey.slice('theory:'.length)))
    assert.deepEqual(pack.questions.filter(question => Number(question.id.slice(-3)) <= entry.live).map(q => q.id).sort(), [...ids].sort(),
      `${code}: her file has the site's ${entry.live} questions`)
  }
  const ever = ctx.everKeys(course)
  const items = courseItems(course.courseId, questions).map(item => {
    assert.ok(!ever.has(item.sourceKey), `${code} ${item.sourceKey}: a source key the course has never had`)
    return { courseId: course.courseId, kind: item.kind, itemId: item.itemId, sourceKey: item.sourceKey, parentItemId: item.parentItemId,
      position: item.position, createdBy: config.THEORY_ACTOR, base: 0, after: item.payload, beforeParent: null,
      parentRevision: item.parentItemId ? 1 : null }
  })
  return { code, ...(code !== entry.code ? { copyOf: entry.code } : {}), contentKey: course.slug, courseId: course.courseId,
    name: layerName(code, 'theory'), actor: config.THEORY_ACTOR, items, audited: auditedSet(course, THEORY_KINDS, items),
    questions: questions.map(question => ({ id: question.id, herId: question.herId, position: question.position })) }
}

/** The migrations, in order: the guide layers (her courses, then the copies), the home pages with her law note alone, and the
 *  theory layers (her courses, then the copies). */
function assignMigrations(plan) {
  const ordered = [['120000', plan.guides], ['130000', plan.homePages], ['140000', plan.theory]]
  for (const [start, layers] of ordered) {
    layers.forEach((layer, index) => {
      layer.migration = `${config.DAY}${String(Number(start) + index * 100).padStart(6, '0')}_${layer.name}.sql`
    })
  }
  const all = layersOf(plan)
  assert.equal(new Set(all.map(layer => layer.name)).size, all.length, 'one name a layer')
  assert.ok(all.every(layer => layer.migration < `${config.DAY}150000`), 'the layers precede ACC-CM201\'s Campus Bot flag')
}

const layersOf = plan => [...plan.guides, ...plan.homePages, ...plan.theory]

/** The layers, against what the site publishes after every earlier layer (`before`). */
function updatePlan(layers, before, handoffPlan) {
  const { OFFICIAL_COURSES } = require('./official-banks/decisions.cjs')
  const { OVERVIEWS, jsonbMd5 } = require('./owner-rule.cjs')
  const banks = [...layers.plans, ...layers.copies, ...layers.later]
  const lastBank = code => banks.filter(plan => plan.code === code).sort((a, b) => a.migration < b.migration ? -1 : 1).at(-1)
  const creators = itemCreators(layers, handoffPlan)
  const ctx = {
    courseOf: code => {
      const bank = lastBank(code)
      const course = bank && before.courses.find(row => row.courseId === bank.courseId)
      assert.ok(course, `${code}: its course`)
      return course
    },
    creatorOf: itemId => {
      assert.ok(creators.has(itemId), `${itemId}: its creator`)
      return creators.get(itemId)
    },
    // The practice topics of the course's bank after her update's revisions.
    sections: course => {
      const bank = banks.filter(plan => plan.courseId === course.courseId).sort((a, b) => a.migration < b.migration ? -1 : 1).at(-1)
      return bank.sections ?? bank.bank.topics
    },
    // Every source key the course has had, published or not: the seed's, every guide's, theory's and bank's.
    everKeys: course => new Set([...layers.manifest.items.filter(item => item.courseId === course.courseId).map(item => item.sourceKey),
      ...Object.values(course.kinds).flat().map(row => row.sourceKey),
      ...[...layers.allGuides, ...layers.guideCopies, ...layers.laterGuideCopies].filter(guide => guide.courseId === course.courseId)
        .flatMap(guide => [...guide.notes.map(note => note.sourceKey), ...(guide.overview?.create ? ['course-overview'] : [])]),
      ...handoffPlan.layers.filter(layer => layer.courseId === course.courseId).flatMap(layer => [...layer.items, ...layer.retired].map(item => item.sourceKey))]),
    // The overview the owner content rule withdrew from a course, as it withdrew it.
    withdrawn: course => {
      const spec = OVERVIEWS.find(row => row.slug === course.slug && row.change === 'withdraw')
      if (!spec) return null
      const item = layers.manifest.items.find(entry => entry.courseId === course.courseId && entry.kind === 'course_overview')
      const revised = item && layers.revisions.find(row => row.itemId === item.itemId)
      const payload = revised ? revised.after : item?.payload
      assert.ok(item && spec.now[0] === (revised ? 2 : 1) && jsonbMd5(payload) === spec.md5, `${course.slug}: the overview the owner content rule withdrew`)
      return { itemId: item.itemId, revision: spec.now[0], before: payload, createdBy: layers.manifest.actor }
    },
    officialTitle: code => {
      assert.ok(OFFICIAL_COURSES[code]?.title, `${code}: its official title`)
      return OFFICIAL_COURSES[code].title
    },
  }
  const sources = Object.keys(config.GUIDES).map(code => guidePlan(code, ctx))
  const formulasOnly = ['LAG-ACS213', 'LAG-ACS209'].map(code => homePagePlan(code, ctx))
  const sourceOf = code => [...sources, ...formulasOnly].find(layer => layer.code === code)
    ?? homePagesByCode.get(code)
  const lawOnly = config.LAW.filter(code => !config.GUIDES[code])
  const homePages = lawOnly.map(code => homePagePlan(code, ctx))
  const homePagesByCode = new Map(homePages.map(layer => [layer.code, layer]))
  const copies = Object.entries(config.COURSE_COPIES).map(([code, source]) => copyPlan(code, sourceOf(source), ctx))
  const packs = require('./theory-packs.cjs').loadTheoryPacks(THEORY_DIR, { courses: config.THEORY.map(entry => entry.code),
    checklist: Object.fromEntries(config.THEORY.map(entry => [entry.code, entry.live ? entry.live + entry.questions : entry.questions])) })
  const pack = code => packs.find(row => row.folder === code)
  const theory = config.THEORY.map(entry => theoryPlan(entry, pack(entry.code), ctx))
  const theoryCopies = Object.entries(config.COURSE_COPIES).filter(([, source]) => config.THEORY.some(entry => entry.code === source))
    .map(([code, source]) => theoryPlan(config.THEORY.find(entry => entry.code === source), pack(source), ctx, code))
  const plan = { guides: [...sources, ...formulasOnly, ...copies.filter(copy => copy.copyOf !== 'ACS207')],
    homePages: [...homePages, ...copies.filter(copy => copy.copyOf === 'ACS207')], theory: [...theory, ...theoryCopies],
    banks: layers.later.filter(require('./calc-20dec-banks.cjs').owns), before }
  assignMigrations(plan)
  // Theory for the owner sources check (owner-sources.cjs): her new questions at revision one.
  plan.allowed = { courses: plan.theory.map(layer => ({ courseId: layer.courseId, items: layer.items.map(item => ({ ...item, payload: item.after })) })) }
  return plan
}

/** What every course publishes after the update: each revised item at the revision after its base, each new one at
 *  revision one; every other item the same object. */
function publishedWithUpdate(before, plan) {
  const byCourse = new Map()
  for (const layer of layersOf(plan)) byCourse.set(layer.courseId, [...(byCourse.get(layer.courseId) ?? []), ...layer.items])
  const bySourceKey = (a, b) => a.sourceKey < b.sourceKey ? -1 : a.sourceKey > b.sourceKey ? 1 : 0
  return { ...before, courses: before.courses.map(course => {
    const items = byCourse.get(course.courseId)
    if (!items) return course
    const revised = new Map(items.filter(item => item.base && !item.withdrawn).map(item => [item.itemId, item]))
    const kinds = Object.fromEntries(Object.entries(course.kinds).map(([kind, rows]) => [kind, rows.map(row => {
      const item = revised.get(row.itemId)
      return item ? { ...row, revision: item.base + 1, payload: item.after } : row
    })]))
    for (const item of items.filter(entry => !entry.base || entry.withdrawn)) {
      kinds[item.kind].push({ itemId: item.itemId, courseId: course.courseId, kind: item.kind, questionId: null, sourceKey: item.sourceKey,
        parentItemId: item.parentItemId, revision: item.base + 1, payload: item.after })
    }
    for (const rows of Object.values(kinds)) rows.sort(bySourceKey)
    return { ...course, kinds }
  }) }
}

/** The guides as the site publishes them after the update: the revised and new notes, and each home page. */
function guidesWithUpdate(guides, plan) {
  const study = [...plan.guides, ...plan.homePages]
  const items = new Map(study.flatMap(layer => layer.items).map(item => [item.itemId, item]))
  return guides.map(guide => {
    const layer = study.find(entry => entry.courseId === guide.courseId)
    if (!layer) return guide
    const notes = guide.notes.map(note => items.has(note.itemId) ? { ...note, payload: items.get(note.itemId).after } : note)
    const added = layer.items.filter(item => item.kind === 'note' && !item.base)
      .map(item => ({ kind: 'note', itemId: item.itemId, sourceKey: item.sourceKey, position: item.position, payload: item.after }))
    const overview = layer.items.find(item => item.kind === 'course_overview')
    // The overview is her home page's (owner-sources.cjs reads it from her cover: `calc20` names the guide it comes from).
    return { ...guide, notes: [...notes, ...added], ...(overview ? { overviewText: overview.after.body,
      overview: { ...(guide.overview ?? {}), itemId: overview.itemId, after: overview.after, calc20: layer.copyOf ?? layer.code } } : {}) }
  })
}

/** A published state as an earlier layer's test sees it once this update is rolled back: every course a bank revision of this
 *  update changes publishes the questions of its bank before it (layers.after holds every later bank, this update's too).
 *  `owns` names the revisions rolled back, when a test undoes others with this update's. */
function withoutBanks(state, layers, owns = require('./calc-20dec-banks.cjs').owns) {
  const { publishedCbt } = require('./official-banks.cjs')
  const all = [...layers.plans, ...layers.copies, ...layers.later]
  const mine = new Set(all.filter(owns).map(plan => plan.courseId))
  const bySourceKey = (left, right) => left.sourceKey < right.sourceKey ? -1 : left.sourceKey > right.sourceKey ? 1 : 0
  return { ...state, courses: state.courses.map(course => {
    if (!mine.has(course.courseId)) return course
    const earlier = all.filter(plan => plan.courseId === course.courseId && !owns(plan)).at(-1)
    assert.ok(earlier, `${course.slug}: a bank before this update's`)
    return { ...course, kinds: { ...course.kinds, cbt_question: publishedCbt(earlier).sort(bySourceKey) } }
  }) }
}

/** What the site publishes after every layer, this update the last: part A of the rest of the 13 Dec update's final state
 *  (update-13dec-a.cjs), then this update. */
function publishedAfterAll(layers) {
  const before = require('./update-13dec-a.cjs').publishedAfterAll(layers)
  const handoff = require('./handoff-8dec.cjs')
  return publishedWithUpdate(before, updatePlan(layers, before, handoff.updatePlan(layers, handoff.priorState(layers))))
}

/** The items this update revises, each with the revision it leaves as the item's current one once it is rolled back for an
 *  earlier layer's test (its own, one past its base: the history keeps it). `kinds` narrows them. */
function laterRevisions(plan, kinds = null) {
  return layersOf(plan).flatMap(layer => layer.items)
    .filter(item => item.base > 0 && (kinds === null || kinds.includes(item.kind))).map(item => [item.itemId, item.base + 1])
}

module.exports = { LAW_TITLE, THEORY_KINDS, coverFields, formulaSheet, guidesWithUpdate, lawNote, layersOf, publishedWithUpdate, updatePlan, withoutBanks, laterRevisions, publishedAfterAll }
