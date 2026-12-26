// lib/courses/build-time-study.test.cjs — What a locked course has, read from the generated published state
// (lib/data/published-study.ts): the repository seed, the official banks, the study-guide imports and the owner content
// rule, as the migrations leave them.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { buildTimeStudy } = require('./build-time-study.ts')
const { PUBLISHED_STUDY } = require('../data/published-study.ts')

const read = file => fs.readFileSync(path.join(__dirname, file), 'utf8')

test('a locked course has what it publishes after every migration, in all three families', () => {
  // A guide course with an official bank (ACC-CM201): the guide's notes and the bank's questions. The owner content rule
  // withdrew every theory question. Her additions of 13 Dec 2026 and of 20 Dec 2026 are among the questions.
  assert.deepEqual(PUBLISHED_STUDY['financial-accounting-1'], { notes: 8, cbt: 686, theory: 0 })
  assert.deepEqual(buildTimeStudy('financial-accounting-1'), { notes: true, cbtPractice: true, theory: false })
  // An official bank course with no study guide (TAX-CM223).
  assert.deepEqual(PUBLISHED_STUDY['business-taxation-2'], { notes: 0, cbt: 396, theory: 0 })
  assert.deepEqual(buildTimeStudy('business-taxation-2'), { notes: false, cbtPractice: true, theory: false })
  // An official bank course whose first guide came on 30 Nov 2026 (ECO 201), with the owner's theory of the final pack.
  assert.deepEqual(PUBLISHED_STUDY['introduction-microeconomics'], { notes: 12, cbt: 859, theory: 33 })
  assert.deepEqual(buildTimeStudy('introduction-microeconomics'), { notes: true, cbtPractice: true, theory: true })
  // An official bank course whose guide came later and links to the bank (INS 101), with the owner's theory of 1 Dec 2026.
  assert.deepEqual(buildTimeStudy('introduction-insurance'), { notes: true, cbtPractice: true, theory: true })
  // A course on a list that has none of the owner's theory in a form the site takes yet (LAG-EHR111: her file waits, owner 1 Dec
  // 2026).
  assert.deepEqual(buildTimeStudy('labour-history'), { notes: true, cbtPractice: true, theory: false })
  // A course created for its guide has notes and no practice questions (ACC 121), and two theory questions since the owner's
  // package of 24 Dec 2026.
  assert.deepEqual(buildTimeStudy('introduction-cost-accounting'), { notes: true, cbtPractice: false, theory: true })
})

test('a course the owner content rule emptied offers nothing it no longer publishes', () => {
  // GST 212 and BUA 218: their practice questions are withdrawn, so nothing is left.
  for (const slug of ['bua218']) {
    assert.deepEqual(PUBLISHED_STUDY[slug], { notes: 0, cbt: 0, theory: 0 }, slug)
    assert.deepEqual(buildTimeStudy(slug), { notes: false, cbtPractice: false, theory: false }, slug)
  }
  // BUA 221's notes and practice questions were withdrawn too; it now publishes the owner's LAG-BUA221 bank, and since her
  // final pack (30 Nov 2026) her guide's 8 topics and her theory; her bank has her additions of 13 Dec 2026.
  assert.deepEqual(PUBLISHED_STUDY['consumer-behaviour'], { notes: 8, cbt: 142, theory: 24 })
  assert.deepEqual(buildTimeStudy('consumer-behaviour'), { notes: true, cbtPractice: true, theory: true })
  // BUA 203 and LAG-BUA210 were emptied too, and now publish their copies of LAG-ACS209 and LAG-ACS213 (the merged banks
  // of 29 Nov 2026); BUA 203's copy follows LAG-ACS209's additions of 13 Dec 2026. Both copies have their sources' theory of
  // the calculations update of 20 Dec 2026: her theory, not the theory the rule withdrew.
  assert.deepEqual(PUBLISHED_STUDY['business-statistics'], { notes: 8, cbt: 939, theory: 11 })
  assert.deepEqual(PUBLISHED_STUDY['business-statistics'], PUBLISHED_STUDY['business-statistics-1'])
  assert.deepEqual(PUBLISHED_STUDY['business-mathematics'], { notes: 10, cbt: 1284, theory: 11 })
  assert.deepEqual(PUBLISHED_STUDY['business-mathematics'], PUBLISHED_STUDY['mathematics-business'])
  for (const slug of ['business-statistics', 'business-mathematics']) {
    assert.deepEqual(buildTimeStudy(slug), { notes: true, cbtPractice: true, theory: true }, slug)
  }
  // GST 112 and BUA 222 keep only their overview: no practice, though their quiz settings remain in the repository.
  for (const slug of ['international-organisational-behaviour']) {
    assert.deepEqual(buildTimeStudy(slug), { notes: false, cbtPractice: false, theory: false }, slug)
  }
  // No course publishes theory but the owner's own (her final pack, 30 Nov 2026): the 30 courses it marks, BUA303, BUA310
  // and BUA319 (owner, 1 Dec 2026), and the three copies that follow them; and her pack of 1 Dec 2026's 18 more courses and
  // ACS-CM207's copy of ACS207's; and the courses the calculations update of 20 Dec 2026 gives their first theory. The theory
  // the owner content rule withdrew stays withdrawn.
  assert.equal(Object.entries(PUBLISHED_STUDY).filter(([, row]) => row.theory > 0).length, 84)
  assert.equal(PUBLISHED_STUDY['use-of-english'].theory, 0)
})

test('a course with an imported study guide has its notes', () => {
  // Every imported guide's course is listed with its notes, among all 101 courses (scripts/managed-content/generate.cjs
  // writes the module and its --check fails when it is stale). ACS-CM207 (1 Dec 2026) publishes exactly what ACS207 does.
  const { GUIDE_IMPORTS } = require('../../scripts/managed-content/study-guides/imports.cjs')
  assert.equal(Object.keys(PUBLISHED_STUDY).length, 101 + require('../../scripts/managed-content/package-24dec-config.cjs').COURSES.filter(course => course.catalogue).length)
  assert.deepEqual(PUBLISHED_STUDY['economics-insurance-acs-cm207'], { notes: 8, cbt: 105, theory: 24 })
  assert.deepEqual(PUBLISHED_STUDY['economics-insurance-acs-cm207'], PUBLISHED_STUDY['economics-insurance'])
  for (const entry of GUIDE_IMPORTS) assert.ok(PUBLISHED_STUDY[entry.contentKey].notes > 0, entry.code)
  assert.deepEqual(PUBLISHED_STUDY['use-of-english'], { notes: 14, cbt: 1025, theory: 0 })
  assert.deepEqual(buildTimeStudy('use-of-english'), { notes: true, cbtPractice: true, theory: false })
  // BUA 201 has her first theory (13 Dec 2026).
  assert.deepEqual(buildTimeStudy('principles-business-administration'), { notes: true, cbtPractice: true, theory: true })
  assert.deepEqual(buildTimeStudy('elements-banking'), { notes: true, cbtPractice: true, theory: false })
})

test('only the generated published state is read', () => {
  const source = read('build-time-study.ts')
  assert.match(source, /from '@\/lib\/data\/published-study'/)
  assert.doesNotMatch(source, /topic-notes|theory-questions|study-guide-courses|STUDY_GUIDE_COURSES/)
  // The study guide module no longer lists what each guide publishes: published-study.ts does, for every course.
  assert.doesNotMatch(read('../data/study-guide-courses.ts'), /STUDY_GUIDE_COURSES\b/)
})

test('a course the sources publish nothing for has nothing to offer', () => {
  assert.deepEqual(buildTimeStudy('no-such-course'), { notes: false, cbtPractice: false, theory: false })
  assert.equal(Object.hasOwn(PUBLISHED_STUDY, 'toString'), false)
  assert.deepEqual(buildTimeStudy('toString'), { notes: false, cbtPractice: false, theory: false })
})
