// Owner update, content PR 2. Catalogue codes follow the owner's 14 Dec decision; source filenames and ids stay hers.
const BATCH = 'update-2026-12-13'
const COURSES = [
  { code: 'PSY-CM101', source: 'PSY-CM101', folder: '100L/PSY-CM101 Introduction to Psychology',
    title: 'Introduction to Psychology', contentKey: 'introduction-psychology', level: 100, units: 2, minutes: 30,
    questions: 262, topics: 8, theory: 0, guideTime: '110000' },
  { code: 'EHR303', source: 'EHR303', folder: '300L/EHRM/EHR303 Conflict Management in the Workplace',
    title: 'Conflict Management in the Workplace', contentKey: 'conflict-management-workplace', level: 300, units: 2, minutes: 30,
    questions: 226, topics: 12, theory: 15, bankTime: '110100', guideTime: '110200', theoryTime: '110300',
    topicCounts: [28, 23, 15, 23, 16, 13, 17, 18, 16, 24, 17, 16] },
  { code: 'ACC-CM301', source: 'ACC301', folder: '300L/Accounting/ACC301 Financial Reporting I',
    title: 'Financial Reporting I', contentKey: 'financial-reporting-1', level: 300, units: 3, minutes: 40,
    questions: 275, topics: 13, theory: 19, bankTime: '110400', guideTime: '110500', theoryTime: '110600',
    topicCounts: [22, 21, 21, 21, 21, 20, 22, 21, 21, 21, 20, 21, 23] },
  { code: 'ACC-CM307', source: 'ACC307', folder: '300L/Accounting/ACC307 Auditing and Assurance I',
    title: 'Auditing and Assurance I', contentKey: 'auditing-assurance-1', level: 300, units: 3, minutes: 40,
    questions: 271, topics: 13, theory: 16, bankTime: '110700', guideTime: '110800', theoryTime: '110900',
    topicCounts: [21, 20, 20, 22, 20, 21, 21, 21, 22, 21, 21, 20, 21] },
]
const NEW_CATALOGUE = [
  ['175', 'EHR303', 'Conflict Management in the Workplace', ['ehrm']],
  ['176', 'ACC-CM307', 'Auditing and Assurance I', ['accounting', 'taxation']],
  ['177', 'TAX-CM315', 'International Taxation I', ['taxation']],
  ['178', 'TAX-CM323', 'Company Law', ['taxation']],
].map(([suffix, code, title, departments]) => ({ id: `50000000-0000-4000-8000-000000000${suffix}`, code, title, departments }))
const CATALOGUE_MIGRATION = '20261215103000_institutional_catalogue_new_courses_13dec.sql'
const nameFor = code => code.toLowerCase().replaceAll('-', '_')
const guideName = course => `study_guide_${nameFor(course.code)}`
const theoryName = course => `new_courses_13dec_${nameFor(course.code)}_theory`
const migrationFor = (course, kind) => `20261215${course[`${kind}Time`]}_${kind === 'bank' ? `official_bank_${nameFor(course.code)}`
  : kind === 'guide' ? guideName(course) : theoryName(course)}.sql`

module.exports = { BATCH, CATALOGUE_MIGRATION, COURSES, NEW_CATALOGUE, guideName, migrationFor, theoryName }
