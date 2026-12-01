// scripts/managed-content/study-guides/pack-1dec.cjs — The owner's pack of 1 Dec 2026, which replaces her final pack of 30
// Nov: the topic files it changes in guides already on the site. source/<CODE>/ holds her current files;
// superseded-2026-12-01/<CODE>/ holds each file they replaced, as it was the day before (the file her final pack of 30 Nov,
// the 28 Nov updates or the guide's import read), so every earlier layer is generated as it was.
// scripts/managed-content/guide-final-pack.cjs publishes each changed topic as its note's next revision, as it does her
// final pack's.

/** A migration provenance marker, never an Auth account. */
const PACK_1DEC_GUIDE_ACTOR = '00000000-0000-4000-8000-000000000053'
const PACK_1DEC_GUIDE_MIGRATION = '20261201130000_study_guide_1dec_pack_updates.sql'

/** The files her pack of 1 Dec changes, by guide. No home page (T0.md) changes. ACS-CM205's T9 and T14 change only what
 *  the notes do not show, so they publish nothing new (guide-final-pack.cjs `unchanged`). */
const PACK_1DEC_UPDATES = {
  PUL101: ['T1.md', 'T2.md', 'T3.md', 'T4.md', 'T5.md', 'T7.md', 'T9.md'],
  'ACS-CM201': ['T1.md', 'T7.md', 'T10.md', 'T11.md'],
  'ACS-CM205': ['T2.md', 'T3.md', 'T6.md', 'T7.md', 'T8.md', 'T9.md', 'T10.md', 'T12.md', 'T13.md', 'T14.md'],
  ECO205: ['T3.md', 'T4.md', 'T7.md', 'T8.md', 'T10.md', 'T11.md', 'T12.md'],
  EHR201: ['T2.md', 'T4.md', 'T5.md', 'T7.md', 'T11.md'],
  EHR203: ['T2.md', 'T5.md', 'T7.md', 'T11.md'],
  EHR207: ['T6.md', 'T7.md', 'T8.md'],
  'INS-CM205': ['T1.md', 'T2.md', 'T3.md', 'T5.md', 'T6.md'],
  'PUL-CM201': ['T2.md', 'T3.md', 'T5.md', 'T6.md', 'T7.md', 'T8.md'],
  'TAX-CM211': ['T1.md', 'T3.md', 'T5.md', 'T6.md', 'T8.md', 'T10.md', 'T11.md'],
  'TAX-CM212': ['T1.md', 'T2.md', 'T3.md', 'T4.md', 'T5.md', 'T8.md', 'T9.md', 'T10.md', 'T11.md'],
  'TAX-CM213': ['T2.md', 'T3.md', 'T4.md', 'T5.md', 'T6.md', 'T7.md', 'T9.md', 'T11.md', 'T12.md'],
  'LAG-FIN341': ['T11.md', 'T14.md'],
}

module.exports = { PACK_1DEC_GUIDE_ACTOR, PACK_1DEC_GUIDE_MIGRATION, PACK_1DEC_UPDATES }
