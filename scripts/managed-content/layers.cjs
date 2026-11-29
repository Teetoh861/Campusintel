// scripts/managed-content/layers.cjs — Every content layer in migration order, planned once for the generator and for
// everything that reads what the migrations publish: the repository seed; the official banks and study guides the owner
// content rule was written against; the rule; the copies after it; the imports after the copies (Ready Materials
// batch 2: new courses with their banks and guides, and a bank replacement that relinks its course's guide notes; batch
// 3 and the final banks: revisions of batch 2's banks in place, new courses, copies on new courses); and the owner's
// updates to guides already on the site (new home pages, and three whole guides).
const assert = require('node:assert/strict')
const { buildManifest } = require('./source-manifest.cjs')
const { buildImports } = require('./official-banks.cjs')
const { overviewRevisions } = require('./overview-revisions.cjs')
const { guideCopyPlans, guidePlans, guideRelink } = require('./study-guides.cjs')
const { guideUpdatePlans, guidesWithUpdates, publishedWithGuideUpdates } = require('./guide-updates.cjs')
const { OWNER_RULE_MIGRATION, ownerRulePlan, publishedAfter, publishedBefore, publishedWithCopies,
  publishedWithLater } = require('./owner-rule.cjs')

/** The layers and what every course publishes after every migration (`after`). `plans` and `guides` are what the owner
 *  content rule was written against; `later` and `laterGuides` follow the copies; `guidesNow` and `laterGuidesNow` are
 *  `guides` and `laterGuides` as they publish today: a relinked note at the revision its last relink published, and an
 *  updated note or overview at its revision two. */
function contentLayers(manifest = buildManifest()) {
  const { banks, plans, copies, later } = buildImports(manifest)
  const revisions = overviewRevisions(manifest)
  // Every guide finds its course's first bank; a guide after the owner content rule is on a course a bank created.
  const allGuides = guidePlans(manifest, [...plans, ...later], revisions)
  const guides = allGuides.filter(plan => plan.migration < OWNER_RULE_MIGRATION)
  const laterGuides = allGuides.filter(plan => plan.migration > OWNER_RULE_MIGRATION)
  // A replacement or a revision on a course with a study guide moves the guide's practice buttons to the new bank's
  // topics, from the revision an earlier relink of the same notes published.
  for (const plan of later) {
    if ((plan.replaces || plan.revises) && plan.guidePractice && guides.some(guide => guide.courseId === plan.courseId)) {
      const earlier = later.filter(other => other.courseId === plan.courseId && other.relink && other.migration < plan.migration).at(-1)
      plan.relink = guideRelink(plan, guides, earlier ?? null)
    } else assert.ok(!plan.guidePractice, `${plan.code}: guidePractice is for a replacement or a revision on a study guide course`)
  }
  // The copies follow the owner content rule; the rule is written against what comes before them. A guide copy on a new
  // course (ACS213) follows its bank copy among the later imports.
  const allGuideCopies = guideCopyPlans(guides, [...copies, ...later.filter(plan => plan.copyOf)], manifest)
  const guideCopies = allGuideCopies.filter(plan => !plan.newCourse)
  const laterGuideCopies = allGuideCopies.filter(plan => plan.newCourse)
  const before = publishedBefore(manifest, plans, revisions, guides)
  const rule = ownerRulePlan(before, guides)
  const updates = guideUpdatePlans(allGuides)
  const after = publishedWithGuideUpdates(publishedWithLater(publishedWithCopies(publishedAfter(before, rule), copies, guideCopies),
    later, [...laterGuides, ...laterGuideCopies]), updates)
  const relinks = later.flatMap(plan => (plan.relink?.notes ?? []).map(note => [note.itemId, { payload: note.payload,
    revision: (plan.relink.from ?? 1) + 1 }]))
  const relinked = new Map(relinks.map(([id, note]) => [id, note.payload]))
  const relinkedRevision = new Map(relinks.map(([id, note]) => [id, note.revision]))
  const guidesNow = guidesWithUpdates(guides.map(plan => ({ ...plan, notes: plan.notes.map(note => relinked.has(note.itemId)
    ? { ...note, payload: relinked.get(note.itemId) } : note) })), updates)
  const laterGuidesNow = guidesWithUpdates(laterGuides, updates)
  return { manifest, banks, plans, copies, later, revisions, allGuides, guides, laterGuides, guideCopies, laterGuideCopies,
    before, rule, after, relinked, relinkedRevision, guidesNow, laterGuidesNow, updates }
}

module.exports = { contentLayers }
