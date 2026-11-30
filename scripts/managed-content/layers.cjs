// scripts/managed-content/layers.cjs — Every content layer in migration order, planned once for the generator and for
// everything that reads what the migrations publish: the repository seed; the official banks and study guides the owner
// content rule was written against; the rule; the copies after it; the imports after the copies (Ready Materials
// batch 2: new courses with their banks and guides, and a bank replacement that relinks its course's guide notes; batch
// 3 and the final banks: revisions of batch 2's banks in place, new courses, copies on new courses); the owner's updates
// to guides already on the site (new home pages, and three whole guides); and the imports after those (the merged banks'
// revisions, which relink guide notes from the revision they publish then, the copies' revisions, and Ready Materials
// batches 5 and 6; the owner's guides of 30 Nov 2026: FIN101's topic names restored in its bank and its copy's, ECO201's
// first guide); and last the guides that take the place of a whole guide on the site (FIN101's, and FIN-CM101's copy).
const assert = require('node:assert/strict')
const { buildManifest } = require('./source-manifest.cjs')
const { buildImports } = require('./official-banks.cjs')
const { overviewRevisions } = require('./overview-revisions.cjs')
const { guideCopyPlans, guidePlans, guideRelink, guideRelinkV2 } = require('./study-guides.cjs')
const { guideUpdatePlans, guideUpdateStateSql, guidesWithUpdates, publishedWithGuideUpdates } = require('./guide-updates.cjs')
const { guideReplacementPlans, guidesWithReplacements, publishedWithGuideReplacements } = require('./guide-replacements.cjs')
const { REVISION_ACTOR } = require('./official-banks.cjs')
const { GUIDE_UPDATE_MIGRATION } = require('./study-guides/updates.cjs')
const { OWNER_RULE_MIGRATION, ownerRulePlan, publishedAfter, publishedBefore, publishedWithCopies,
  publishedWithLater } = require('./owner-rule.cjs')

/** The layers and what every course publishes after every migration (`after`). `plans` and `guides` are what the owner
 *  content rule was written against; `later` and `laterGuides` follow the copies; `guidesNow` and `laterGuidesNow` are
 *  `guides` and `laterGuides` as they publish today, and `guideCopiesNow` and `laterGuideCopiesNow` the copies: every note
 *  at the revision its last layer published (`noteRevision`: a relink's, an update's revision two), and an updated
 *  overview at its revision two. */
function contentLayers(manifest = buildManifest()) {
  const { banks, plans, copies, later } = buildImports(manifest)
  const revisions = overviewRevisions(manifest)
  // Every guide finds its course's last bank before it; a guide after the owner content rule is on a course a bank created.
  const allGuides = guidePlans(manifest, [...plans, ...later], revisions)
  const guides = allGuides.filter(plan => plan.migration < OWNER_RULE_MIGRATION)
  const laterGuides = allGuides.filter(plan => plan.migration > OWNER_RULE_MIGRATION)
  // A replacement or a revision of batch 2's banks on a course with a study guide moves the guide's practice buttons to the
  // new bank's topics, from the revision an earlier relink of the same notes published.
  for (const plan of later.filter(entry => !entry.v2)) {
    if ((plan.replaces || plan.revises) && plan.guidePractice && guides.some(guide => guide.courseId === plan.courseId)) {
      const earlier = later.filter(other => other.courseId === plan.courseId && other.relink && other.migration < plan.migration).at(-1)
      plan.relink = guideRelink(plan, guides, earlier ?? null)
    } else assert.ok(!plan.guidePractice, `${plan.code}: guidePractice is for a replacement or a revision on a study guide course`)
  }
  // The copies follow the owner content rule; the rule is written against what comes before them. A guide copy on a new
  // course (ACS213, FIN313) follows its bank copy among the later imports. A copy's revision copies no guide.
  const allGuideCopies = guideCopyPlans(allGuides, [...copies, ...later.filter(plan => plan.copyOf && !plan.revises)], manifest)
  const guideCopies = allGuideCopies.filter(plan => !plan.newCourse)
  const laterGuideCopies = allGuideCopies.filter(plan => plan.newCourse)
  const updates = guideUpdatePlans(allGuides)
  // Every note as it publishes, layer by layer: its guide's revision one, an earlier relink's revision, an update's two.
  const noteState = new Map()
  for (const plan of [...allGuides, ...allGuideCopies]) {
    for (const note of plan.notes) noteState.set(note.itemId, { payload: note.payload, revision: 1 })
  }
  for (const plan of later.filter(entry => entry.relink && !entry.v2)) {
    for (const note of plan.relink.notes) noteState.set(note.itemId, { payload: note.payload, revision: (plan.relink.from ?? 1) + 1 })
  }
  for (const item of updates.filter(entry => entry.kind === 'note')) noteState.set(item.itemId, { payload: item.after, revision: 2 })
  // The v2 revisions (the merged banks, the copies following them, BUA305), in migration order, after the updates: each
  // relinks its course's guide notes from the revision they publish then. A copy's buttons follow its source's.
  const v2 = later.filter(plan => plan.v2)
  assert.ok(v2.every(plan => plan.migration > GUIDE_UPDATE_MIGRATION), 'the v2 revisions follow the study guide updates')
  for (const plan of [...v2].sort((left, right) => left.migration < right.migration ? -1 : 1)) {
    const guide = [...allGuides, ...allGuideCopies].find(entry => entry.courseId === plan.courseId && entry.migration < plan.migration)
    let spec = plan.guidePractice
    if (plan.copyOf && guide) {
      const source = later.find(other => other.migration === plan.source)
      const sourceGuide = allGuides.find(entry => entry.courseId === source.courseId)
      spec = new Map(sourceGuide.notes.map(note => [note.position, (noteState.get(note.itemId).payload.practice ?? []).map(button => button.topic)]))
    }
    if (!guide) {
      assert.ok(!spec, `${plan.code}: guidePractice is for a course with a study guide`)
      continue
    }
    assert.ok(spec, `${plan.code}: a revision on a study guide course says where the guide's buttons go`)
    plan.relink = guideRelinkV2(plan, guide, noteState, spec)
    for (const note of plan.relink?.notes ?? []) noteState.set(note.itemId, { payload: note.payload, revision: note.revision })
  }
  // The first v2 revision that relinks a note an update rewrote (ECO101's) also defines the updates' state again, so that
  // a v2 revision's rolled-back revision of such a note is history to the updates, not someone's edit.
  const rewritten = new Set(updates.map(item => item.itemId))
  const onRewritten = [...v2].sort((left, right) => left.migration < right.migration ? -1 : 1)
    .find(plan => (plan.relink?.notes ?? []).some(note => rewritten.has(note.itemId)))
  if (onRewritten) {
    onRewritten.extraSql = [onRewritten.extraSql, `-- The study guide updates' state (${GUIDE_UPDATE_MIGRATION}), defined again so that the revision this or a later v2
-- bank revision writes of a note an update rewrote, which a rollback leaves in the history, is not taken for an edit.
${guideUpdateStateSql([REVISION_ACTOR])}`].filter(Boolean).join('\n')
    onRewritten.extraRevoke = [onRewritten.extraRevoke, 'private.study_guide_update_state(uuid, text, jsonb, jsonb, uuid, uuid)']
      .filter(Boolean).join(', ')
  }
  // The guides that take the place of a whole guide on the site (30 Nov 2026), after every bank revision before them: each
  // retires the notes of the guide it replaces at the revision each publishes then, and its own notes publish revision one.
  const replacements = guideReplacementPlans([...allGuides, ...allGuideCopies], [...plans, ...copies, ...later], noteState, updates)
  assert.ok(replacements.every(plan => later.every(bank => bank.migration < plan.migration)), 'the guide replacements follow every bank import')
  for (const plan of replacements) for (const note of plan.notes) noteState.set(note.itemId, { payload: note.payload, revision: 1 })
  const before = publishedBefore(manifest, plans, revisions, guides)
  const rule = ownerRulePlan(before, guides)
  // The later imports before the updates, the updates, the later imports after them, then the replacements.
  const earlierLater = plan => plan.migration < GUIDE_UPDATE_MIGRATION
  const laterGuidesAll = [...laterGuides, ...laterGuideCopies]
  const after = publishedWithGuideReplacements(publishedWithLater(publishedWithGuideUpdates(publishedWithLater(publishedWithCopies(
    publishedAfter(before, rule), copies, guideCopies), later.filter(earlierLater), laterGuidesAll.filter(earlierLater)), updates),
  later.filter(plan => !earlierLater(plan)), laterGuidesAll.filter(plan => !earlierLater(plan))), replacements)
  // Every note at the revision its last layer published; the relinked ones are those a bank import moved.
  const noteRevision = new Map([...noteState].filter(([, state]) => state.revision > 1).map(([id, state]) => [id, state.revision]))
  const relinkIds = new Set(later.flatMap(plan => (plan.relink?.notes ?? []).map(note => note.itemId)))
  const relinked = new Map([...noteState].filter(([id]) => relinkIds.has(id)).map(([id, state]) => [id, state.payload]))
  const relinkedRevision = new Map([...noteRevision].filter(([id]) => relinkIds.has(id)))
  // A guide a replacement took the place of publishes the replacement's notes now (guide-replacements.cjs).
  const now = list => guidesWithReplacements(list, replacements)
    .map(plan => ({ ...plan, notes: plan.notes.map(note => ({ ...note, payload: noteState.get(note.itemId).payload })) }))
  const guidesNow = now(guidesWithUpdates(guides, updates))
  const laterGuidesNow = now(guidesWithUpdates(laterGuides, updates))
  return { manifest, banks, plans, copies, later, revisions, allGuides, guides, laterGuides, guideCopies, laterGuideCopies,
    before, rule, after, relinked, relinkedRevision, noteRevision, guidesNow, laterGuidesNow,
    guideCopiesNow: now(guideCopies), laterGuideCopiesNow: now(laterGuideCopies), updates, replacements }
}

module.exports = { contentLayers }
