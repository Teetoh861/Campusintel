const assert = require('node:assert/strict')
const { ACTOR, COURSES, COPIES, FINANCE, guideLayer } = require('./handoff-8dec-config.cjs')
const { uuidV5 } = require('./source-manifest.cjs')

/** The owner's cover as student context, with her outline map preserved in its own optional disclosure. */
function overviewPayload(code, cover, title) {
  const { plainInline } = require('./study-guides/parse.cjs')
  const { assessmentLines } = require('./study-guides.cjs')
  const assessment = assessmentLines(code, cover.assessment)
  const body = code.startsWith('GST') ? assessment[0] : require('./study-guides/updates.cjs').EXAM_LINE
  assert.ok(assessment.includes(body))
  const outlineMap = cover.outlineMap && { title: 'How this guide follows your official course outline',
    intro: plainInline(cover.outlineMap[0].text), headers: cover.outlineMap[1].header.map(plainInline),
    rows: cover.outlineMap[1].rows.map(([official, topics]) => ({ official: plainInline(official), topics: plainInline(topics) })) }
  return { title, body, outcomes: cover.outcomes.map(plainInline), assessment: assessment.filter(line => line !== body),
    ...(outlineMap ? { outlineMap } : {}) }
}

/** The first GST guides revise the overview after the owner rule removed its old exam-focus list. */
function firstGuide(plan, cover) {
  const { OVERVIEWS, jsonbMd5 } = require('./owner-rule.cjs')
  const prior = OVERVIEWS.find(row => row.slug === plan.slug)
  assert.ok(prior?.change === 'examFocus' && plan.overview.beforeRevision === prior.now[0])
  assert.equal(jsonbMd5(plan.overview.before), prior.md5)
  const before = { ...plan.overview.before }
  delete before.examFocus
  const after = overviewPayload(plan.code, cover, before.title)
  return { ...plan, overviewText: after.body,
    overview: { ...plan.overview, beforeRevision: prior.now[0] + 1, before, after } }
}

/** Rebuild the six whole guides and their copy against their actual published revisions. */
function updatePlan(layers, before) {
  require('./handoff-8dec-source-check.cjs').archiveRows()
  const { readGuide, guideTopicPayload, GUIDE_ACTOR } = require('./study-guides.cjs')
  const { jsonbMd5 } = require('./owner-rule.cjs')
  const guides = [...layers.guidesNow, ...layers.laterGuidesNow, ...layers.guideCopiesNow, ...layers.laterGuideCopiesNow]
  const creators = new Map(layers.manifest.items.map(item => [item.itemId, layers.manifest.actor]))
  for (const guide of guides) {
    for (const note of guide.notes) creators.set(note.itemId, GUIDE_ACTOR)
    if (guide.overview?.create) creators.set(guide.overview.itemId, GUIDE_ACTOR)
  }
  const result = []
  for (const spec of [...COURSES.filter(c => c.previous), ...COPIES]) {
    const code = spec.copyOf ?? spec.code
    const guide = guides.find(g => g.code === spec.code)
    const course = before.courses.find(c => c.slug === spec.contentKey)
    assert.ok(guide && course && guide.courseId === course.courseId)
    const { cover, topics } = readGuide(code, '2026-12-19')
    const bank = layers.later.filter(p => p.code === spec.code).at(-1)
    assert.deepEqual(topics.map(t => t.title), bank.sections)
    const layer = { ...guideLayer(spec.code), code: spec.code, contentKey: spec.contentKey, courseId: course.courseId,
      items: [], retired: [], audited: {} }
    const record = (old, kind, sourceKey, position, payload) => ({ code: spec.code, courseId: course.courseId, kind,
      itemId: old?.itemId ?? uuidV5(`${course.courseId}|${kind}|${sourceKey}`), sourceKey, parentItemId: null,
      position, createdBy: old ? creators.get(old.itemId) : ACTOR, base: old?.revision ?? 0,
      ...(old ? { before: old.payload, md5: jsonbMd5(old.payload) } : {}), after: payload,
      beforeParent: null, parentRevision: null })
    for (const topic of topics) {
      const key = `guide-topic:${topic.number}`
      const old = course.kinds.note.find(n => n.sourceKey === key)
      const after = guideTopicPayload(topic, null, [{ topic: topic.title, named: false }])
      if (!old || JSON.stringify(old.payload) !== JSON.stringify(after)) layer.items.push(record(old, 'note', key, topic.number, after))
    }
    for (const old of course.kinds.note.filter(n => n.payload.number > topics.length)) {
      layer.retired.push({ ...record(old, 'note', old.sourceKey, old.payload.number, old.payload) })
    }
    // The copy gets the same home-page context under its own catalogue title.
    const oldOverview = course.kinds.course_overview[0]
    const title = oldOverview?.payload.title ?? require('./official-banks/decisions.cjs').OFFICIAL_COURSES[spec.code].title
    const after = overviewPayload(code, cover, title)
    layer.items.push(record(oldOverview, 'course_overview', oldOverview?.sourceKey ?? 'course-overview', null, after))
    const touched = new Set([...layer.items, ...layer.retired].map(i => i.itemId))
    layer.audited = Object.fromEntries([...course.kinds.note, ...course.kinds.course_overview].filter(i => !touched.has(i.itemId))
      .sort((a, b) => a.itemId < b.itemId ? -1 : 1).map(i => [i.itemId, i.revision]))
    result.push(layer)
  }
  // Topic numbers are source metadata for theory: the stored questions, answers, rubrics and positions are unchanged.
  const { loadTheoryPacks, courseItems } = require('./theory-packs.cjs')
  const packs = loadTheoryPacks(require('node:path').join(__dirname, 'theory-packs/source-2026-12-08'),
    { courses: FINANCE.map(c => c.code), checklist: Object.fromEntries(FINANCE.map(c => [c.code, c.theory])) })
  for (const pack of packs) {
    const spec = FINANCE.find(c => c.code === pack.code)
    for (const courseSpec of [spec, ...COPIES.filter(c => c.copyOf === pack.code)]) {
      const course = before.courses.find(c => c.slug === courseSpec.contentKey)
      const items = courseItems(course.courseId, pack.questions)
      const published = ['theory_question', 'model_answer', 'rubric'].flatMap(k => course.kinds[k])
      assert.equal(published.length, spec.theory * 3)
      for (const old of published) {
        const item = items.find(i => i.itemId === old.itemId)
        assert.ok(item && item.sourceKey === old.sourceKey && item.parentItemId === old.parentItemId)
        assert.deepEqual(item.payload, old.payload, `${courseSpec.code} ${old.sourceKey}: the theory is unchanged`)
      }
    }
  }
  return { layers: result, before }
}

/** Exact final publications, retaining every untouched object and every question identity. */
function publishedWithUpdate(before, plan) {
  return { ...before, courses: before.courses.map(course => {
    const layer = plan.layers.find(layer => layer.courseId === course.courseId)
    if (!layer) return course
    const revised = new Map(layer.items.map(i => [i.itemId, i])), retired = new Set(layer.retired.map(i => i.itemId))
    const kinds = Object.fromEntries(Object.entries(course.kinds).map(([kind, rows]) => [kind, rows.filter(r => !retired.has(r.itemId)).map(row => {
      const item = revised.get(row.itemId)
      return item ? { ...row, revision: item.base + 1, payload: item.after } : row
    })]))
    for (const item of layer.items.filter(i => !i.base)) kinds[item.kind].push({ itemId: item.itemId, courseId: course.courseId,
      kind: item.kind, questionId: null, sourceKey: item.sourceKey, parentItemId: null, revision: 1, payload: item.after })
    for (const rows of Object.values(kinds)) rows.sort((a, b) => a.sourceKey < b.sourceKey ? -1 : a.sourceKey > b.sourceKey ? 1 : 0)
    return { ...course, kinds }
  }) }
}

function guidesWithUpdate(guides, plan) {
  return guides.map(guide => {
    const layer = plan.layers.find(l => l.courseId === guide.courseId)
    if (!layer) return guide
    const course = publishedWithUpdate(plan.before, plan).courses.find(c => c.courseId === guide.courseId)
    const overview = course.kinds.course_overview[0]
    return { ...guide, notes: course.kinds.note.map(note => ({ ...note, position: note.payload.number })),
      overviewText: overview.payload.body, overview: { ...(guide.overview ?? {}), create: true, itemId: overview.itemId, after: overview.payload } }
  })
}
module.exports = { firstGuide, guidesWithUpdate, overviewPayload, publishedWithUpdate, updatePlan }
