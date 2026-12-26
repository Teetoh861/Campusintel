// scripts/landing/figures.cjs — The landing page's course figures, counted from the repository's own content.
// The build runs this first (package.json "build"), so the page shows what the repository publishes and nothing is typed in.
//   node scripts/landing/figures.cjs           write lib/landing/figures.ts
//   node scripts/landing/figures.cjs --check   fail when the committed file is stale
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { IMPORTS } = require('../managed-content/official-banks/imports.cjs')
const { PRACTICE_RETIRED } = require('../managed-content/owner-rule.cjs')
const { COURSES: PACKAGE_COURSES } = require('../managed-content/package-24dec-config.cjs')

const ROOT = path.resolve(__dirname, '../..')
const MIGRATIONS = 'supabase/migrations'
const OUTPUT = path.join(ROOT, 'lib/landing/figures.ts')
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'

/** The hand-written migrations that change the departments, the course registry or the catalogue, and what each one
 *  means for these figures. figures.test.cjs fails when another migration starts writing those tables, so the figures
 *  are looked at again whenever the catalogue changes. Official bank migrations are generated and counted from IMPORTS.
 *  A study guide import that creates its course is generated too, and is listed here: it writes through
 *  private.study_guide, and a course created for its guide has no question bank. */
const CATALOGUE_MIGRATIONS = {
  '20260918190000_profile_reference_data.sql': 'the departments',
  '20260923100000_course_registry.sql': 'the seeded courses',
  '20260923160000_institutional_course_catalogue.sql': 'the catalogue and its first content links',
  '20260930100000_master_course_catalog_v1_1.sql': 'more catalogue courses',
  '20261002110000_operator_content_editor.sql': 'operator functions only; nothing changes when it is applied',
  '20261020100000_bua_300l_catalogue_correction.sql': 'more catalogue courses',
  '20261025120000_link_first_semester_courses.sql': 'three more content links',
  '20261113090000_study_guide_imports.sql': 'study guide functions only; nothing changes when it is applied',
  '20261113100200_study_guide_acc121.sql': 'ACC 121 and its content link: notes and theory, no question bank, so it is not counted',
  '20261129102000_institutional_catalogue_300_level.sql': 'more catalogue courses, with no content link',
  '20261129113000_institutional_catalogue_finance_300_level.sql': 'more catalogue courses, with no content link',
  // Generated (scripts/managed-content/free-courses.cjs): it sets one course's free flag, which no figure counts.
  '20261130110000_ent211_free.sql': 'ENT211\'s free flag only: no course, content link or bank changes',
  '20261203100000_finance_200_level_acs213.sql': 'one Finance applicability row only: no course, content link or bank changes',
  '20261215103000_institutional_catalogue_new_courses_13dec.sql': 'four catalogue rows and six applicability rows; the bank imports supply the content links',
  '20261218100000_institutional_catalogue_13dec_a.sql': 'one catalogue row, four applicability rows added and two removed; the bank imports supply the content links',
  '20261225150000_package_24dec_engine.sql': 'the package publisher only; each new course is counted from the package config',
  '20261226060000_package_24dec_retire.sql': 'the same publisher, able to take a guide topic off the site; no course changes',
}
const CATALOGUE_COURSES = ['20260923160000_institutional_course_catalogue.sql', '20260930100000_master_course_catalog_v1_1.sql',
  '20261020100000_bua_300l_catalogue_correction.sql', '20261129102000_institutional_catalogue_300_level.sql',
  '20261129113000_institutional_catalogue_finance_300_level.sql']
const CATALOGUE_LINKS = '20261025120000_link_first_semester_courses.sql'

const migration = name => fs.readFileSync(path.join(ROOT, MIGRATIONS, name), 'utf8')

/** Active departments in the reference seed. */
function departments() {
  const seed = /insert into public\.departments[^;]*;/.exec(migration('20260918190000_profile_reference_data.sql'))
  assert.ok(seed, 'the departments seed must stay readable')
  const rows = [...seed[0].matchAll(new RegExp(`\\('${UUID}',\\s*'[a-z-]+',\\s*'[^']+',\\s*(true|false),\\s*\\d+\\)`, 'g'))]
  assert.ok(rows.length > 0, 'the departments seed has no rows')
  return rows.filter(row => row[1] === 'true').length
}

/** Seeded question banks by course key; lib/data/quizzes.ts states each bank's size. */
function seedBanks() {
  const source = fs.readFileSync(path.join(ROOT, 'lib/data/quizzes.ts'), 'utf8')
  const banks = new Map()
  for (const [, key, size] of source.matchAll(/courseSlug:\s*['"]([a-z0-9-]+)['"],\s*courseCode:\s*['"][^'"]+['"],[\s\S]*?totalQuestions:\s*(\d+),/g)) {
    assert.ok(!banks.has(key), `two seeded banks for ${key}`)
    banks.set(key, Number(size))
  }
  return banks
}

/** The seeded courses: registry id to course key. */
function registry() {
  const rows = [...migration('20260923100000_course_registry.sql')
    .matchAll(new RegExp(`\\('(${UUID})',\\s*'([a-z0-9-]+)',\\s*(?:true|false|null),\\s*(?:true|false)\\)`, 'g'))]
  assert.ok(rows.length > 0, 'the course registry seed must stay readable')
  return new Map(rows.map(row => [row[1], row[2]]))
}

/** Registry ids a catalogue course links to. Only a linked course can be on a student's list. */
function linkedRegistryIds() {
  const linked = new Set()
  const course = new RegExp(`\\('${UUID}',\\s*'[^']+',\\s*'(?:[^']|'')+',\\s*(null|'${UUID}'),\\s*(?:true|false)\\)`, 'g')
  for (const name of CATALOGUE_COURSES) {
    const rows = [...migration(name).matchAll(course)]
    assert.ok(rows.length > 0, `${name}: no catalogue courses read`)
    for (const row of rows) if (row[1] !== 'null') linked.add(row[1].slice(1, -1))
  }
  const links = [...migration(CATALOGUE_LINKS)
    .matchAll(new RegExp(`\\('${UUID}'::uuid,\\s*'[^']+',\\s*'[^']+',\\s*'[a-z0-9-]+',\\s*'(${UUID})'::uuid\\)`, 'g'))]
  assert.ok(links.length > 0, `${CATALOGUE_LINKS}: no links read`)
  for (const link of links) linked.add(link[1])
  return linked
}

/** Every course a student can have on their list that publishes a question bank, with the size of that bank. */
function readyCourses() {
  const banks = seedBanks()
  const seeded = registry()
  const seededKeys = new Set(seeded.values())
  const linked = linkedRegistryIds()
  // A copy (BUA203, LAG-BUA210, ACS213) publishes a bank already counted under its source course: the same questions, so
  // it adds neither (owner, 25 Nov 2026). A replacement (ENT211's new bank, 28 Nov 2026) or a revision (the replacement
  // banks, 28 Nov 2026) takes the place of the import before it, so a course counts its last import.
  const imported = new Map()
  for (const entry of IMPORTS.filter(row => !row.copyOf)) {
    const earlier = imported.get(entry.contentKey)
    assert.ok(earlier === undefined || entry.replaces === earlier.migration || entry.revises === earlier.migration,
      `${entry.contentKey}: one import per course, or a replacement or revision of its last`)
    imported.set(entry.contentKey, entry)
  }
  const counted = [...imported.values()]
  for (const id of linked) assert.ok(seeded.has(id), `catalogue link to an unknown course ${id}`)
  const ready = []
  for (const [id, key] of seeded) {
    assert.ok(banks.has(key), `no seeded bank for ${key}`)
    // An official bank replaces the seeded one; `bank` is the audited size the import publishes. A seeded bank the owner
    // content rule withdrew (scripts/managed-content/owner-rule.cjs) counts as no bank.
    const questions = imported.get(key)?.expected.bank ?? (PRACTICE_RETIRED.includes(key) ? 0 : banks.get(key))
    if (linked.has(id) && questions > 0) ready.push({ key, questions })
  }
  for (const entry of counted) {
    if (seededKeys.has(entry.contentKey)) {
      assert.ok(!entry.newCourse, `${entry.contentKey} is seeded, not new`)
      continue
    }
    // A course created for its official bank: its first import registers it and links its catalogue course.
    assert.equal(IMPORTS.find(row => !row.copyOf && row.contentKey === entry.contentKey).newCourse, true,
      `${entry.contentKey} has no seeded course`)
    if (entry.expected.bank > 0) ready.push({ key: entry.contentKey, questions: entry.expected.bank })
  }
  // The owner's package of 24 Dec 2026 (scripts/managed-content/package-24dec-config.cjs): a new course's own migration adds its
  // catalogue row, link and bank; a changed course publishes its count there. A copy adds neither, as above, and a course
  // with no practice questions (ACC121) is not one of these.
  for (const { contentKey, copyOf, catalogue, expected } of PACKAGE_COURSES) {
    if (copyOf || !expected.questions) continue
    const known = ready.find(course => course.key === contentKey)
    assert.equal(Boolean(known), !catalogue, `${contentKey}: a new course of the package, or one already counted`)
    if (known) known.questions = expected.questions
    else ready.push({ key: contentKey, questions: expected.questions })
  }
  return ready.sort((a, b) => (a.key < b.key ? -1 : 1))
}

/** The three figures on the landing page. */
function landingFigures() {
  const ready = readyCourses()
  return { courses: ready.length, questions: ready.reduce((sum, course) => sum + course.questions, 0), departments: departments() }
}

function figuresModule(figures) {
  return `// lib/landing/figures.ts — GENERATED by scripts/landing/figures.cjs from the repository's content; do not edit.
// Courses a student can have on their list that publish a question bank, the questions in those banks, and the
// faculty's departments. The build writes this file again before it compiles the page.
export const LANDING_FIGURES = { courses: ${figures.courses}, questions: ${figures.questions}, departments: ${figures.departments} } as const
`
}

module.exports = { CATALOGUE_MIGRATIONS, figuresModule, landingFigures, readyCourses }

if (require.main === module) {
  const generated = figuresModule(landingFigures())
  if (process.argv[2] === '--check') {
    assert.ok(fs.existsSync(OUTPUT), 'lib/landing/figures.ts is missing; run node scripts/landing/figures.cjs')
    assert.equal(fs.readFileSync(OUTPUT, 'utf8'), generated, 'lib/landing/figures.ts is stale; run node scripts/landing/figures.cjs')
    process.stdout.write('lib/landing/figures.ts matches the repository content.\n')
  } else if (process.argv.length === 2) {
    fs.writeFileSync(OUTPUT, generated)
    process.stdout.write(`Landing figures: ${JSON.stringify(landingFigures())}\n`)
  } else {
    process.stderr.write('Usage: node scripts/landing/figures.cjs [--check]\n')
    process.exitCode = 2
  }
}
