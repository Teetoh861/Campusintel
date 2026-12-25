// scripts/managed-content/layers.cjs — Every content layer in migration order, planned once for the generator and for
// everything that reads what the migrations publish: the repository seed; the official banks and study guides the owner
// content rule was written against; the rule; the copies after it; the imports after the copies (Ready Materials
// batch 2: new courses with their banks and guides, and a bank replacement that relinks its course's guide notes; batch
// 3 and the final banks: revisions of batch 2's banks in place, new courses, copies on new courses); the owner's updates
// to guides already on the site (new home pages, and three whole guides); and the imports after those (the merged banks'
// revisions, which relink guide notes from the revision they publish then, the copies' revisions, and Ready Materials
// batches 5 and 6; the owner's guides of 30 Nov 2026: FIN101's topic names restored in its bank and its copy's, ECO201's
// first guide); and last the guides that take the place of a whole guide on the site (FIN101's, and FIN-CM101's copy); the
// owner's final pack of 30 Nov 2026 for guides on the site; the guide copies made after it (ACS-CM207's of ACS207, 1 Dec 2026),
// each note as its source publishes it then; and her pack of 1 Dec 2026 for guides on the site.
const assert = require('node:assert/strict')
const { buildManifest } = require('./source-manifest.cjs')
const { buildImports } = require('./official-banks.cjs')
const { overviewRevisions } = require('./overview-revisions.cjs')
const { guideCopyPlans, guidePlans, guideRelink, guideRelinkV2 } = require('./study-guides.cjs')
const { guideUpdatePlans, guideUpdateStateSql, guidesWithUpdates, publishedWithGuideUpdates } = require('./guide-updates.cjs')
const { guideReplacementPlans, guidesWithReplacements, publishedWithGuideReplacements } = require('./guide-replacements.cjs')
const { REVISION_ACTOR } = require('./official-banks.cjs')
const { GUIDE_ACTOR } = require('./study-guides.cjs')
const { GUIDE_REPLACEMENT_ACTOR } = require('./study-guides/replacements.cjs')
const { PACK_1DEC, finalPackGuidePlan, guidesWithFinalPack, publishedWithFinalPackGuides } = require('./guide-final-pack.cjs')
const { GUIDE_UPDATE_MIGRATION } = require('./study-guides/updates.cjs')
const { FINAL_PACK_GUIDE_MIGRATION } = require('./study-guides/final-pack.cjs')
const { GUIDE_COPIES } = require('./study-guides/imports.cjs')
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
  // A guide copy made after the owner's final pack (ACS-CM207, 1 Dec 2026) is planned once that pack's notes are known, below.
  const bankCopies = [...copies, ...later.filter(plan => plan.copyOf && !plan.revises)]
  const lateCopyEntries = GUIDE_COPIES.filter(entry => entry.migration > FINAL_PACK_GUIDE_MIGRATION)
  const allGuideCopies = guideCopyPlans(allGuides, bankCopies, manifest,
    { entries: GUIDE_COPIES.filter(entry => !lateCopyEntries.includes(entry)) })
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
    // This pack replaces the whole guides after its banks; earlier guides retain their historical buttons until then.
    if (plan.handoff8Dec) continue
    // The calculations update of 20 Dec 2026 rebuilds the guide notes of its courses after its banks (calc-20dec.cjs).
    if (plan.calc20Dec) continue
    // A revision of wording only (the final pack, 30 Nov 2026), and a copy's that follows one, changes no topic, so no
    // button moves: it relinks nothing.
    const followed = plan.copyOf ? later.find(other => other.migration === plan.source) : plan
    if (followed.wording || followed.keepsTopics) {
      // On its own course: the GST answers of 24 Dec 2026 revise two banks in one migration.
      const before = [...later, ...plans, ...copies].find(other => other.migration === plan.previous && other.courseId === plan.courseId)
      assert.deepEqual(plan.sections, before.sections ?? before.bank.topics, `${plan.code}: a revision of wording only keeps its topics`)
      assert.ok(!plan.guidePractice, `${plan.code}: a revision of wording only moves no button`)
      continue
    }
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
  // They follow every bank import that moves guide buttons; the final pack's banks (30 Nov 2026) come after them and move none.
  assert.ok(replacements.every(plan => later.filter(bank => bank.relink || bank.migration < plan.migration)
    .every(bank => bank.migration < plan.migration)), 'the guide replacements follow every bank import that relinks guide notes')
  for (const plan of replacements) for (const note of plan.notes) noteState.set(note.itemId, { payload: note.payload, revision: 1 })
  // The owner's final pack (30 Nov 2026) for guides on the site (guide-final-pack.cjs): each topic and home page she changed,
  // from the revision it publishes after every layer before it, and the copies following their sources. A guide a
  // replacement took the place of is the replacement, whose actor created its notes.
  const replacedBy = new Map(replacements.map(plan => [plan.migration, plan]))
  const current = list => guidesWithReplacements(guidesWithUpdates(list, updates), replacements).map(plan => {
    const replacement = plan.replacedBy ? replacedBy.get(plan.replacedBy) : null
    return { ...plan, notes: plan.notes.map(note => ({ ...note, payload: noteState.get(note.itemId).payload })),
      creator: replacement ? GUIDE_REPLACEMENT_ACTOR : GUIDE_ACTOR, ...(replacement ? { guide: replacement.guide, migration: replacement.migration } : {}) }
  })
  const overviewRevision = new Map()
  for (const plan of allGuides) {
    if (plan.overview) overviewRevision.set(plan.overview.itemId, plan.overview.create ? 1 : plan.overview.beforeRevision + 1)
  }
  for (const item of updates.filter(entry => entry.kind === 'course_overview')) overviewRevision.set(item.itemId, 2)
  for (const plan of replacements) if (plan.overview) overviewRevision.set(plan.overview.itemId, plan.overview.beforeRevision + 1)
  const currentGuides = current(allGuides), currentCopies = current(allGuideCopies)
  // A guide on a course the owner content rule emptied (LAG-BUA221): the course's one overview, as the rule withdrew it.
  const { OVERVIEWS, jsonbMd5 } = require('./owner-rule.cjs')
  const emptiedOverviews = allGuides.filter(plan => plan.onEmptied).map(guide => {
    const item = manifest.items.find(entry => entry.courseId === guide.courseId && entry.kind === 'course_overview')
    const revised = item && revisions.find(row => row.itemId === item.itemId)
    const spec = OVERVIEWS.find(row => row.slug === guide.slug && row.change === 'withdraw')
    const before = revised ? revised.after : item?.payload
    assert.ok(item && spec && spec.now[0] === (revised ? 2 : 1) && jsonbMd5(before) === spec.md5,
      `${guide.code}: the overview the owner content rule withdrew, as it withdrew it`)
    return { guide, overview: { itemId: item.itemId, revision: spec.now[0], before, createdBy: manifest.actor } }
  })
  const finalPack = finalPackGuidePlan(currentGuides, currentCopies, noteState, overviewRevision, emptiedOverviews)
  // The guides it changes that publish their import's own revision of every item, which rerun unchanged once it is rolled back.
  const finalIds = new Set(finalPack.items.map(item => item.itemId))
  const ownRevision = plan => plan.notes.every(note => noteState.get(note.itemId).revision === 1)
    && (!plan.overview || overviewRevision.get(plan.overview.itemId) === (plan.overview.create ? 1 : plan.overview.beforeRevision + 1))
  finalPack.clean = [...currentGuides, ...currentCopies].filter(plan => plan.migration > OWNER_RULE_MIGRATION
    && (plan.notes.some(note => finalIds.has(note.itemId)) || finalIds.has(plan.overview?.itemId)) && ownRevision(plan))
  // The bank revisions that relinked a note it changes, whose state it defines again, and whether it changes an item the
  // 28 Nov updates changed.
  finalPack.relinks = later.filter(plan => (plan.relink?.notes ?? []).some(note => finalIds.has(note.itemId)))
  assert.ok(finalPack.relinks.every(plan => plan.v2), 'the final pack changes no note an earlier kind of relink moved')
  finalPack.updated = updates.some(item => finalIds.has(item.itemId))
  for (const item of finalPack.items.filter(entry => entry.kind === 'note')) {
    noteState.set(item.itemId, { payload: item.after, revision: item.base + 1 })
  }
  for (const item of finalPack.items.filter(entry => entry.kind === 'course_overview')) overviewRevision.set(item.itemId, item.base + 1)
  // The guide copies made after the final pack (ACS-CM207 of ACS207, owner 1 Dec 2026): each note is its source's as it
  // publishes now, at the copy's own revision one. No replacement took the place of their sources.
  assert.ok(lateCopyEntries.every(entry => !replacements.some(plan => plan.code === entry.copyOf)), 'a late copy of a guide on the site')
  const lateGuideCopies = guideCopyPlans(allGuides, bankCopies, manifest,
    { entries: lateCopyEntries, payloadOf: note => noteState.get(note.itemId).payload })
  for (const plan of lateGuideCopies) for (const note of plan.notes) noteState.set(note.itemId, { payload: note.payload, revision: 1 })
  // Her pack of 1 Dec 2026 for guides on the site (guide-final-pack.cjs, PACK_1DEC): each topic she changed, from the revision
  // it publishes after the final pack, the copies following their sources.
  const atFinal = list => guidesWithFinalPack(current(list), finalPack)
  const pack1Dec = finalPackGuidePlan(atFinal(allGuides), atFinal([...allGuideCopies, ...lateGuideCopies]), noteState, overviewRevision,
    [], PACK_1DEC)
  const pack1DecIds = new Set(pack1Dec.items.map(item => item.itemId))
  const ownRevisionNow = plan => plan.notes.every(note => noteState.get(note.itemId).revision === 1)
    && (!plan.overview || overviewRevision.get(plan.overview.itemId) === (plan.overview.create ? 1 : plan.overview.beforeRevision + 1))
  pack1Dec.clean = [...currentGuides, ...currentCopies].filter(plan => plan.migration > OWNER_RULE_MIGRATION
    && (plan.notes.some(note => pack1DecIds.has(note.itemId)) || pack1DecIds.has(plan.overview?.itemId)) && ownRevisionNow(plan))
  pack1Dec.relinks = later.filter(plan => (plan.relink?.notes ?? []).some(note => pack1DecIds.has(note.itemId)))
  assert.ok(pack1Dec.relinks.every(plan => plan.v2), 'her pack of 1 Dec changes no note an earlier kind of relink moved')
  // Its test keeps the final pack applied, so it reruns only the relinks none of whose notes the final pack changed.
  pack1Dec.rerunRelinks = pack1Dec.relinks.filter(plan => plan.relink.notes.every(note => !finalIds.has(note.itemId)))
  pack1Dec.updated = updates.some(item => pack1DecIds.has(item.itemId))
  // The items the final pack changed that her pack of 1 Dec changes again, at the revision its rollback leaves as theirs.
  pack1Dec.again = new Map(pack1Dec.items.filter(item => finalIds.has(item.itemId)).map(item => [item.itemId, item.base + 1]))
  for (const item of pack1Dec.items.filter(entry => entry.kind === 'note')) {
    noteState.set(item.itemId, { payload: item.after, revision: item.base + 1 })
  }
  for (const item of pack1Dec.items.filter(entry => entry.kind === 'course_overview')) overviewRevision.set(item.itemId, item.base + 1)
  const before = publishedBefore(manifest, plans, revisions, guides)
  const rule = ownerRulePlan(before, guides)
  // The later imports before the updates, the updates, the later imports after them, then the replacements.
  const earlierLater = plan => plan.migration < GUIDE_UPDATE_MIGRATION
  // A late guide copy is published with the later imports, on the course its bank copy creates: no layer before it touches
  // that course.
  const laterGuidesAll = [...laterGuides, ...laterGuideCopies, ...lateGuideCopies]
  const after = publishedWithFinalPackGuides(publishedWithFinalPackGuides(publishedWithGuideReplacements(publishedWithLater(
    publishedWithGuideUpdates(publishedWithLater(publishedWithCopies(publishedAfter(before, rule), copies, guideCopies),
      later.filter(earlierLater), laterGuidesAll.filter(earlierLater)), updates),
  later.filter(plan => !earlierLater(plan)), laterGuidesAll.filter(plan => !earlierLater(plan))), replacements), finalPack), pack1Dec)
  // Every note at the revision its last layer published; the relinked ones are those a bank import moved.
  const noteRevision = new Map([...noteState].filter(([, state]) => state.revision > 1).map(([id, state]) => [id, state.revision]))
  const relinkIds = new Set(later.flatMap(plan => (plan.relink?.notes ?? []).map(note => note.itemId)))
  const relinked = new Map([...noteState].filter(([id]) => relinkIds.has(id)).map(([id, state]) => [id, state.payload]))
  const relinkedRevision = new Map([...noteRevision].filter(([id]) => relinkIds.has(id)))
  // A guide a replacement took the place of publishes the replacement's notes now (guide-replacements.cjs).
  const now = list => guidesWithReplacements(list, replacements)
    .map(plan => ({ ...plan, notes: plan.notes.map(note => ({ ...note, payload: noteState.get(note.itemId).payload })) }))
  // An overview the final pack changed publishes its revision, with her line about the exam as its text; a note her pack of
  // 1 Dec changed again publishes that pack's text.
  const packs = list => guidesWithFinalPack(guidesWithFinalPack(list, finalPack), pack1Dec)
  const guidesNow = packs(now(guidesWithUpdates(guides, updates)))
  const laterGuidesNow = packs(now(guidesWithUpdates(laterGuides, updates)))
  const allLaterGuideCopies = [...laterGuideCopies, ...lateGuideCopies]
  return { manifest, banks, plans, copies, later, revisions, allGuides, guides, laterGuides, guideCopies,
    laterGuideCopies: allLaterGuideCopies, before, rule, after, relinked, relinkedRevision, noteRevision, guidesNow, laterGuidesNow,
    guideCopiesNow: now(guideCopies), laterGuideCopiesNow: now(allLaterGuideCopies), updates, replacements, finalPack,
    pack1Dec, overviewRevision }
}

module.exports = { contentLayers }
