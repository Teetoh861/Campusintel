// scripts/managed-content/study-guides/final-pack.cjs — The owner's final pack (30 Nov 2026), which replaces every pack before
// it: the topic files it changes in guides already on the site. source/<CODE>/ holds her current files;
// superseded-2026-11-30/<CODE>/ holds each file they replaced, as it was the day before (the file a guide's import, the
// 28 Nov updates or FIN 101's replacement guide read), so every earlier layer is generated as it was.
// scripts/managed-content/guide-final-pack.cjs publishes each changed topic as its note's next revision, and a changed home
// page (T0.md) as its course overview's next revision.

/** A migration provenance marker, never an Auth account. */
const FINAL_PACK_GUIDE_ACTOR = '00000000-0000-4000-8000-000000000051'
const FINAL_PACK_GUIDE_MIGRATION = '20261130140000_study_guide_final_pack_updates.sql'

/** The files her final pack changes, by guide (FIN101's are her FIN-CM101 folder's, the same course). Only her
 *  "How you're assessed" changes in the five home pages. */
const FINAL_PACK_UPDATES = {
  'ACC-CM203': ['T1.md', 'T2.md', 'T3.md', 'T4.md', 'T6.md', 'T7.md'],
  ACS207: ['T0.md', 'T1.md', 'T2.md', 'T3.md', 'T6.md'],
  BUA305: ['T10.md', 'T16.md', 'T17.md', 'T18.md'],
  BUA321: ['T1.md', 'T10.md'],
  ECO101: ['T7.md'],
  ECO201: ['T2.md', 'T6.md', 'T7.md', 'T9.md', 'T10.md', 'T11.md'],
  'FIN-CM215': ['T0.md', 'T1.md', 'T2.md', 'T3.md', 'T4.md', 'T5.md', 'T6.md', 'T7.md', 'T9.md'],
  'FIN-CM217': ['T1.md', 'T2.md', 'T4.md', 'T6.md', 'T8.md', 'T9.md', 'T10.md'],
  'FIN-CM303': ['T3.md', 'T4.md', 'T5.md', 'T8.md', 'T10.md', 'T13.md', 'T17.md'],
  'FIN-CM305': ['T6.md', 'T9.md'],
  'FIN-CM313': ['T1.md', 'T3.md', 'T5.md', 'T7.md', 'T9.md', 'T12.md'],
  'FIN-CM315': ['T4.md'],
  'FIN-CM317': ['T3.md', 'T6.md', 'T8.md', 'T9.md'],
  FIN101: ['T1.md', 'T2.md', 'T4.md', 'T6.md', 'T8.md'],
  'INS-CM201': ['T3.md', 'T5.md', 'T7.md'],
  'INS-CM203': ['T4.md', 'T7.md', 'T9.md'],
  INS301: ['T0.md', 'T4.md', 'T8.md', 'T11.md', 'T12.md'],
  INS303: ['T0.md', 'T4.md', 'T5.md', 'T8.md', 'T9.md', 'T10.md', 'T12.md'],
  INS305: ['T1.md', 'T5.md', 'T7.md', 'T8.md', 'T9.md'],
  INS307: ['T1.md', 'T4.md', 'T10.md', 'T11.md'],
  'LAG-ACS317': ['T1.md', 'T3.md', 'T5.md', 'T8.md', 'T9.md', 'T10.md'],
  'LAG-FIN203': ['T1.md', 'T3.md', 'T4.md', 'T6.md', 'T7.md', 'T8.md', 'T9.md'],
  'LAG-FIN321': ['T1.md', 'T3.md', 'T4.md', 'T8.md', 'T9.md', 'T10.md', 'T11.md', 'T12.md'],
  'LAG-FIN341': ['T1.md', 'T2.md', 'T4.md', 'T5.md', 'T6.md', 'T7.md', 'T9.md', 'T10.md', 'T11.md', 'T13.md', 'T14.md'],
  'LAG-FIN343': ['T1.md', 'T4.md', 'T5.md', 'T6.md', 'T7.md', 'T11.md'],
  PUL101: ['T8.md'],
  'TAX-CM313': ['T0.md', 'T1.md', 'T2.md', 'T5.md'],
}

module.exports = { FINAL_PACK_GUIDE_ACTOR, FINAL_PACK_GUIDE_MIGRATION, FINAL_PACK_UPDATES }
