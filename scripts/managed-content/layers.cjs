// scripts/managed-content/layers.cjs — Every content layer in migration order, planned once for the generator and for
// everything that reads what the migrations publish: the repository seed; the official banks and study guides the owner
// content rule was written against; the rule; the copies after it; and the imports after the copies (Ready Materials
// batch 2: new courses with their banks and guides, and a bank replacement that relinks its course's guide notes).
const assert = require('node:assert/strict')
const { buildManifest } = require('./source-manifest.cjs')
const { buildImports } = require('./official-banks.cjs')
const { overviewRevisions } = require('./overview-revisions.cjs')
const { guideCopyPlans, guidePlans, guideRelink } = require('./study-guides.cjs')
const { OWNER_RULE_MIGRATION, ownerRulePlan, publishedAfter, publishedBefore, publishedWithCopies,
  publishedWithLater } = require('./owner-rule.cjs')

/** The layers and what every course publishes after every migration (`after`). `plans` and `guides` are what the owner
 *  content rule was written against; `later` and `laterGuides` follow the copies; `guidesNow` are `guides` as they
 *  publish today, a relinked note at its revision two. */
function contentLayers(manifest = buildManifest()) {
  const { banks, plans, copies, later } = buildImports(manifest)
  const revisions = overviewRevisions(manifest)
  // Every guide finds its course's first bank; a guide after the owner content rule is on a course a later bank created.
  const allGuides = guidePlans(manifest, [...plans, ...later], revisions)
  const guides = allGuides.filter(plan => plan.migration < OWNER_RULE_MIGRATION)
  const laterGuides = allGuides.filter(plan => plan.migration > OWNER_RULE_MIGRATION)
  // A replacement on a course with a study guide moves the guide's practice buttons to the new bank's topics.
  for (const plan of later) {
    if (plan.replaces && guides.some(guide => guide.courseId === plan.courseId)) plan.relink = guideRelink(plan, guides)
    else assert.ok(!plan.guidePractice, `${plan.code}: guidePractice is for a replacement on a study guide course`)
  }
  // The copies follow the owner content rule; the rule is written against what comes before them.
  const guideCopies = guideCopyPlans(guides, copies, manifest)
  const before = publishedBefore(manifest, plans, revisions, guides)
  const rule = ownerRulePlan(before, guides)
  const after = publishedWithLater(publishedWithCopies(publishedAfter(before, rule), copies, guideCopies), later, laterGuides)
  const relinked = new Map(later.flatMap(plan => plan.relink?.notes ?? []).map(note => [note.itemId, note.payload]))
  const guidesNow = guides.map(plan => ({ ...plan, notes: plan.notes.map(note => relinked.has(note.itemId)
    ? { ...note, payload: relinked.get(note.itemId) } : note) }))
  return { manifest, banks, plans, copies, later, revisions, allGuides, guides, laterGuides, guideCopies, before, rule, after,
    relinked, guidesNow }
}

module.exports = { contentLayers }
