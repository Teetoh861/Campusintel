// scripts/managed-content/study-guides/replacements.cjs — The owner's guides that take the place of a whole guide already on
// the site whose topics differ (30 Nov 2026): FIN 101's 8-topic guide in place of its 7-topic guide, and FIN-CM101's copy of
// it. superseded/<CODE>/ holds every file of the guide replaced, which that guide's import was written against, so that
// import is generated as it was. scripts/managed-content/guide-replacements.cjs publishes each through private.study_guide:
// the notes of the guide replaced are unpublished, never deleted, at the revisions they publish; the new topics are new
// notes; and the course overview publishes its next revision, from her new home page.

/** A migration provenance marker, never an Auth account. */
const GUIDE_REPLACEMENT_ACTOR = '00000000-0000-4000-8000-000000000050'

/** The replacements, in migration order. `notes` is the source key of a new topic note, before its number: the notes of
 *  the guide replaced keep theirs (guide-topic:N), and a course has one item for each kind and source key. */
const GUIDE_REPLACEMENTS = [
  // FIN 101 Introduction to Finance (owner, 30 Nov 2026): her current guide. Its 8 topics are named as her FIN101 bank names
  // them (official-banks/imports.cjs, 20261130100000), so Financial Ratio Analysis is a topic of its own (topic 6), and
  // each topic opens the practice topic of the same number. It replaces the 7-topic guide of 20261113101100, every file
  // of which it changes; that guide's files are in superseded/FIN101/.
  { code: 'FIN101', replaces: '20261113101100_study_guide_fin101.sql', guide: 'study_guide_fin101_replacement',
    migration: '20261130100200_study_guide_fin101_replacement.sql', practice: 'by-number', notes: 'guide-2-topic',
    superseded: ['T0.md', 'T1.md', 'T2.md', 'T3.md', 'T4.md', 'T5.md', 'T6.md', 'T7.md'] },
  // FIN-CM101 is FIN101 under another code (owner, 28 Nov 2026): its guide copy follows, a copy of the new guide on its own
  // course in place of its copy of the old one (20261129112300).
  { code: 'FIN-CM101', copyOf: 'FIN101', replaces: '20261129112300_study_guide_fin_cm101.sql',
    guide: 'study_guide_fin_cm101_replacement', migration: '20261130100300_study_guide_fin_cm101_replacement.sql' },
]

module.exports = { GUIDE_REPLACEMENTS, GUIDE_REPLACEMENT_ACTOR }
