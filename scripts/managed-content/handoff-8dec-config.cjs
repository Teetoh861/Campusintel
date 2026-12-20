// Part two B only. Provenance markers are never Auth identities.
const path = require('node:path')
const BATCH = 'handoff-2026-12-08'
const GST_BATCH = 'gst-2026-12-13'
const ACTOR = '00000000-0000-4000-8000-000000000062'
const SCHEMA = '20261217100000_handoff_8dec_formats.sql'
const FINANCE = [
  ['FIN-CM305', 'financial-systems-nigeria', 15, 177, 30, '20261130120300_official_bank_fin_cm305_wording_revision.sql'],
  ['FIN-CM315', 'management-financial-institutions', 13, 144, 31, '20261129120700_official_bank_fin_cm315.sql'],
  ['FIN-CM317', 'entrepreneurship-finance', 11, 127, 30, '20261130120500_official_bank_fin_cm317_wording_revision.sql'],
  ['LAG-FIN321', 'research-methods-finance', 14, 172, 32, '20261130121000_official_bank_lag_fin321_wording_revision.sql'],
  ['LAG-ACS317', 'statistics-2', 10, 113, 29, '20261130120900_official_bank_lag_acs317_wording_revision.sql'],
].map(([code, contentKey, topics, questions, theory, previous]) => ({ code, contentKey, topics, questions, theory, previous }))
const GST = [
  { code: 'GST111', contentKey: 'use-of-english', topics: 14, questions: 1025, theory: 0,
    previous: '20261106110000_official_bank_gst111.sql' },
  { code: 'GST112', contentKey: 'nigerian-peoples-and-culture', topics: 15, questions: 163, theory: 0 },
  { code: 'GST212', contentKey: 'philosophy-logic-human-existence', topics: 15, questions: 144, theory: 0 },
]
const COURSES = [...FINANCE, ...GST]
const COPIES = [{ code: 'ACS317', copyOf: 'LAG-ACS317', contentKey: 'business-statistics-2',
  previous: '20261130122600_official_bank_acs317_wording_revision.sql' }]
// Preserve the assigned timestamps when a course leaves this pack; gaps are intentional.
const MIGRATION_SLOTS = { 'FIN-CM305': 0, 'FIN-CM315': 2, 'FIN-CM317': 3, 'LAG-FIN321': 4,
  'LAG-ACS317': 5, GST111: 6, GST112: 7, GST212: 8, ACS317: 10 }
const nameOf = code => code.toLowerCase().replaceAll('-', '_')
const bankMigration = code => `20261217${String(100100 + MIGRATION_SLOTS[code] * 100).padStart(6, '0')}_official_bank_${nameOf(code)}${COURSES.find(c => c.code === code)?.previous || COPIES.some(c => c.code === code) ? '_revision' : ''}.sql`
const guideLayer = code => ({ name: `handoff_8dec_${nameOf(code)}_guide`, actor: ACTOR,
  migration: `20261217${String(110000 + MIGRATION_SLOTS[code] * 100).padStart(6, '0')}_handoff_8dec_${nameOf(code)}_guide.sql` })
const GUIDE_DIR = path.join(__dirname, 'study-guides/source')
const ARCHIVE = 'superseded-2026-12-08'
const ARCHIVE_DIR = path.join(__dirname, 'study-guides', ARCHIVE)
const REPLACED = COURSES.filter(c => c.previous).map(c => c.code)
const bankImports = COURSES.map(course => ({ code: course.code, contentKey: course.contentKey,
  batch: course.code === 'GST111' || course.code === 'GST212' ? GST_BATCH : BATCH,
  migration: bankMigration(course.code), ...(course.previous ? { revises: course.previous, handoff8Dec: true } : {}),
  expected: { published: course.previous ? course.questions - (course.code === 'GST111' ? 375 : 0) : 0,
    kept: course.previous ? course.questions - (course.code === 'GST111' ? 375 : 0) : 0,
    ...(course.previous ? { revised: course.code === 'GST111' ? 364 : 0 } : {}), retired: 0,
    added: course.previous ? course.code === 'GST111' ? 375 : 0 : course.questions,
    bank: course.questions } }))
for (const copy of COPIES) {
  const source = bankImports.find(c => c.code === copy.copyOf)
  bankImports.push({ code: copy.code, copyOf: copy.copyOf, contentKey: copy.contentKey, revises: copy.previous,
    migration: bankMigration(copy.code), handoff8Dec: true, expected: { ...source.expected } })
}
module.exports = { ACTOR, ARCHIVE, ARCHIVE_DIR, BATCH, COPIES, COURSES, FINANCE, GST, GST_BATCH, GUIDE_DIR,
  REPLACED, SCHEMA, bankImports, bankMigration, guideLayer, nameOf }
