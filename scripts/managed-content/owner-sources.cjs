// scripts/managed-content/owner-sources.cjs — The content-build check of the owner content rule (owner-rule.cjs, decision
// A13): generation fails unless everything published after every migration comes from the owner's files.
//   1. Every published note is a study guide topic.
//   2. Every published CBT question is in an official bank import's published set.
//   3. No theory question, model answer or rubric is published but the owner's own theory packs' (theory-packs.cjs, her final
//      pack of 30 Nov 2026 and her pack of 1 Dec 2026), each exactly as its layer publishes it: at revision one, or at the
//      revision after it where her pack of 1 Dec revised it.
//   4. Every published overview key other than the title has a source: a guide course's outcomes, how it is assessed,
//      and a text that is the guide's examinable line (or AMS 101's line about the exam); a handoff course's paragraph
//      and syllabus list (and BUA 204's formula sheet); and, from the calculations update of 20 Dec 2026, a course's
//      formulas (her formula file) and law note (her home page), a copy's as its source's. Nothing else.
//   5. Every course's reading list is empty, until the owner supplies checked titles.
const { publishedCbt } = require('./official-banks.cjs')
const { EXAMINABLE_LINES, OVERVIEW_TEXT, readGuide } = require('./study-guides.cjs')
const { coverExamFocus } = require('./cover-exam-focus.cjs')

// The handoff courses, whose overview paragraph and syllabus list come from the owner's handoff document for the course.
// The names of the 7 handoff documents are recorded below, in `document`.
const HANDOFF = {
  'nigerian-peoples-and-culture': { code: 'GST112', document: 'GST112 course schema document (owner handoff)', keys: ['body', 'topics'] },
  'international-organisational-behaviour': { code: 'BUA222', document: 'BUA222 course schema document (owner handoff)', keys: ['body', 'topics'] },
  'principles-business-administration-2': { code: 'BUA202', document: 'BUA202 course schema document (owner handoff)', keys: ['body', 'topics'] },
  'quantitative-analysis-management': { code: 'BUA204', document: 'BUA204_Schema.pdf (owner handoff)', keys: ['body', 'topics', 'formulaSheet'] },
  'philosophy-logic-human-existence': { code: 'GST212', document: 'GST212_Schema.docx (owner handoff)', keys: ['body', 'topics'] },
  'introduction-financial-management': { code: 'BUA216', document: 'BUA216 course schema document (owner handoff)', keys: ['body', 'topics'] },
  bua218: { code: 'BUA218', document: 'BUA218 course schema document (owner handoff)', keys: ['body', 'topics'] },
}

const RULES = {
  1: 'rule 1: every published note is a study guide topic',
  2: "rule 2: every published CBT question is in an official bank import's published set",
  3: "rule 3: no theory question, model answer or rubric is published but the owner's theory packs'",
  4: "rule 4: every published overview key other than the title comes from the owner's files",
  5: "rule 5: every course's reading list is empty",
}

const same = (left, right) => JSON.stringify(left) === JSON.stringify(right)

/** Every way the published content breaks the rule, each naming the course, the kind, the source key (or overview key)
 *  and the rule. `state` is the published state (owner-rule.cjs publishedBefore or publishedAfter); `courses` are the
 *  app's courses with their reading lists; `theory` the owner's theory packs as their layer publishes them
 *  (theory-packs.cjs theoryPlan) and `theory1Dec` her pack of 1 Dec's (theory1DecPlan), the only theory allowed. */
function ownerSourceFailures(state, bankPlans, guides, courses, theory = null, theory1Dec = null) {
  const failures = []
  const fail = (slug, kind, key, rule) => failures.push(`${slug} ${kind} ${key}: ${RULES[rule]}`)
  const banks = new Map(bankPlans.map(plan => [plan.courseId, new Map(publishedCbt(plan).map(record => [record.itemId, record]))]))
  const guideByCourse = new Map(guides.map(plan => [plan.courseId, plan]))
  const guideNotes = new Map(guides.flatMap(plan => plan.notes.map(note => [note.itemId, note])))
  const packItems = new Map([...(theory?.courses ?? []), ...(theory1Dec?.courses ?? [])]
    .flatMap(course => course.items.map(item => [item.itemId, { ...item, courseId: course.courseId }])))
  const revisedItems = new Map((theory1Dec?.revisions ?? []).map(row => [row.itemId, row]))
  for (const course of state.courses) {
    const { slug } = course
    for (const record of course.kinds.note) {
      const note = guideNotes.get(record.itemId)
      if (!note || record.payload.noteType !== 'guide_topic' || !same(note.payload, record.payload)) {
        fail(slug, 'note', record.sourceKey, 1)
      }
    }
    const bank = banks.get(course.courseId)
    for (const record of course.kinds.cbt_question) {
      const official = bank?.get(record.itemId)
      if (!official || official.revision !== record.revision || !same(official.payload, record.payload)) {
        fail(slug, 'cbt_question', record.sourceKey, 2)
      }
    }
    for (const kind of ['theory_question', 'model_answer', 'rubric']) {
      for (const record of course.kinds[kind]) {
        const item = packItems.get(record.itemId), revised = revisedItems.get(record.itemId)
        const theirs = item && item.courseId === course.courseId && item.kind === kind && item.sourceKey === record.sourceKey
          && (item.parentItemId ?? null) === record.parentItemId && (revised
          ? record.revision === revised.base + 1 && same(revised.after, record.payload)
          : record.revision === 1 && same(item.payload, record.payload))
        if (!theirs) fail(slug, kind, record.sourceKey, 3)
      }
    }
    for (const record of course.kinds.course_overview) {
      const keys = Object.keys(record.payload).filter(key => key !== 'title')
      const guide = guideByCourse.get(course.courseId)
      // A guide copy has no overview, so an overview on its course has no source here.
      if (guide?.overview) {
        // The guide's own lines: its examinable line (or the line used in its place) and the rest of how it is assessed. A home
        // page of the calculations update of 20 Dec 2026 is read from her cover itself (`calc20`, the guide it comes from).
        const calc20 = guide.overview.calc20 ? fromCover(guide.overview.calc20) : null
        const after = calc20 ?? guide.overview.after
        const lines = calc20 ? calc20.lines : guide.overview.create || guide.handoffFirst ? [after.body, ...after.assessment] : after.assessment
        const body = record.payload.body
        // An updated guide (study-guides/updates.cjs) publishes the line its update chose (guide-updates.cjs overviewText).
        const designated = guide.overviewText ?? OVERVIEW_TEXT[guide.code]
        const text = designated === undefined ? EXAMINABLE_LINES.includes(body) : body === designated
        for (const key of keys) {
          const sourced = key === 'body' ? text && lines.includes(body)
            : key === 'outcomes' ? same(record.payload.outcomes, after.outcomes)
              : key === 'assessment' ? same(record.payload.assessment, lines.filter(line => line !== body))
                : key === 'outlineMap' ? (() => {
                  const sourceCode = require('./handoff-8dec-config.cjs').COPIES.find(c => c.code === guide.code)?.copyOf ?? guide.code
                  const expected = require('./handoff-8dec-guides.cjs').overviewPayload(sourceCode, readGuide(sourceCode, 'current').cover, after.title).outlineMap
                  return !!expected && same(record.payload.outlineMap, expected)
                })() : key === 'formulaSheet' ? Boolean(calc20?.formulaSheet) && same(record.payload.formulaSheet, calc20.formulaSheet)
                  : key === 'lawNote' ? Boolean(calc20?.lawNote) && same(record.payload.lawNote, calc20.lawNote)
                  : key === 'examFocus' ? (() => {
                  // Inherited overview fields are not evidence. Read the owner's parsed cover section itself.
                  const expected = coverExamFocus(readGuide(guide.code, 'current').cover)
                  return expected.length > 0 && same(record.payload.examFocus, expected)
                })() : false
          if (!sourced) fail(slug, 'course_overview', key, 4)
        }
      } else {
        const handoff = Object.hasOwn(HANDOFF, slug) ? HANDOFF[slug] : null
        for (const key of keys) if (!handoff?.keys.includes(key)) fail(slug, 'course_overview', key, 4)
      }
    }
  }
  for (const course of courses) {
    const titles = (course.textbooks ?? []).length
    if (titles) fail(course.slug, 'textbooks', `(${titles} ${titles === 1 ? 'title' : 'titles'})`, 5)
  }
  return failures
}

/** A home page of the calculations update of 20 Dec 2026, from the owner's files alone: her cover's outcomes and lines of how
 *  the course is assessed, her formula file read against her guide's topics, and her law note. */
function fromCover(code) {
  const { plainInline } = require('./study-guides/parse.cjs')
  const { assessmentLines } = require('./study-guides.cjs')
  const calc = require('./calc-20dec.cjs'), config = require('./calc-20dec-config.cjs')
  const { cover, topics } = readGuide(code, 'current')
  const formulas = config.FORMULAS[code] ? calc.formulaSheet(code, new Map(topics.map(topic => [topic.number, topic.title]))) : null
  return { outcomes: cover.outcomes.map(plainInline), lines: assessmentLines(code, cover.assessment), formulaSheet: formulas,
    lawNote: calc.lawNote(cover) }
}

/** Stop generation, naming every failure, unless everything published comes from the owner's files. */
function checkOwnerSources(state, bankPlans, guides, courses, theory = null, theory1Dec = null) {
  const failures = ownerSourceFailures(state, bankPlans, guides, courses, theory, theory1Dec)
  if (failures.length) {
    throw new Error(`Published content that is not from the owner's files (${failures.length}):\n${failures.join('\n')}`)
  }
}

module.exports = { HANDOFF, RULES, checkOwnerSources, ownerSourceFailures }
