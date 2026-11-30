// scripts/managed-content/study-guides/updates.cjs — The owner's updates (28 Nov 2026) to guides already on the site: the
// home-page pack's new home pages (T0.md) for seven Ready Materials batch 2 guides, and the final pack's whole guides for
// ECO101, PUL101 and LAG-EHR111, checked against newly found lecturer material. source/<CODE>/ holds her current files;
// superseded/<CODE>/ holds each file they replaced, which the guide's import was written against, so that import is
// generated as it was. scripts/managed-content/guide-updates.cjs publishes the updates as the items' revision two.

/** A migration provenance marker, never an Auth account. */
const GUIDE_UPDATE_ACTOR = '00000000-0000-4000-8000-000000000049'
const GUIDE_UPDATE_MIGRATION = '20261129112500_study_guide_updates.sql'

// Her new line about the exam, which becomes each updated overview's text as the line it replaces was.
const EXAM_LINE = 'The exam can come as multiple choice (objective/CBT), theory, or a mix of both. Your lecturer decides the format, so prepare for both.'

/** The updated guides: each names the files it replaces (their old versions are in superseded/<CODE>/). */
const GUIDE_UPDATES = {
  'ACC-CM203': ['T0.md'],
  'INS-CM201': ['T0.md'],
  // INS-CM203's outcome 9 now names the laws, as well.
  'INS-CM203': ['T0.md'],
  'INS-CM205': ['T0.md'],
  'LAG-EHR113': ['T0.md'],
  'LAG-EHR213': ['T0.md'],
  // The whole guide: T0 from the home-page pack, the topics from the final pack (their titles unchanged).
  'LAG-EHR111': ['T0.md', 'T1.md', 'T2.md', 'T3.md', 'T4.md', 'T5.md', 'T6.md'],
  // The final pack's whole guides, imported before the owner content rule; T6, T8 and T9 are unchanged.
  ECO101: ['T0.md', 'T1.md', 'T2.md', 'T3.md', 'T4.md', 'T5.md', 'T7.md', 'T10.md'],
  // T6 is unchanged.
  PUL101: ['T0.md', 'T1.md', 'T2.md', 'T3.md', 'T4.md', 'T5.md', 'T7.md', 'T8.md', 'T9.md'],
}

module.exports = { EXAM_LINE, GUIDE_UPDATES, GUIDE_UPDATE_ACTOR, GUIDE_UPDATE_MIGRATION }
