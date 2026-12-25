// scripts/landing/figures.test.cjs — The landing figures are generated, current, and equal to what the content pipeline
// publishes for courses on the catalogue.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { CATALOGUE_MIGRATIONS, figuresModule, landingFigures, readyCourses } = require('./figures.cjs')
const { IMPORTS } = require('../managed-content/official-banks/imports.cjs')
const { contentLayers } = require('../managed-content/layers.cjs')
const { PRACTICE_RETIRED } = require('../managed-content/owner-rule.cjs')
const { GUIDE_IMPORTS } = require('../managed-content/study-guides/imports.cjs')

const ROOT = path.resolve(__dirname, '../..')
const MIGRATIONS = path.join(ROOT, 'supabase/migrations')

test('lib/landing/figures.ts is what the generator writes', () => {
  assert.equal(fs.readFileSync(path.join(ROOT, 'lib/landing/figures.ts'), 'utf8'), figuresModule(landingFigures()),
    'lib/landing/figures.ts is stale; run node scripts/landing/figures.cjs')
})

test('the build generates the figures before it compiles the page', () => {
  const { scripts } = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
  assert.equal(scripts.build, 'node scripts/auth/check-settings.cjs && node scripts/landing/figures.cjs && next build')
})

test('the figures equal what the content pipeline publishes for courses on the catalogue', () => {
  // The published question bank of every course after every migration: the official bank where one is imported (the
  // last, where a replacement took the place of an earlier one), the seeded bank otherwise, less what the owner content
  // rule withdrew; then the copies, and the imports after them.
  const { manifest, plans, copies, later, guides, after } = contentLayers()
  const published = new Map(after.courses.map(course => [course.contentKey, course.kinds.cbt_question.length]))
  assert.equal(published.size, manifest.courses.length + [...plans, ...later].filter(plan => plan.shell).length
    + guides.filter(plan => plan.created).length)

  // The owner's package of 24 Dec 2026: what its courses publish, as the generated build-time module counts it.
  const { COURSES: PACKAGE_COURSES } = require('../managed-content/package-24dec-config.cjs')
  const { PUBLISHED_STUDY } = require('../../lib/data/published-study.ts')
  for (const { contentKey } of PACKAGE_COURSES) published.set(contentKey, PUBLISHED_STUDY[contentKey].cbt)

  const ready = readyCourses()
  for (const course of ready) assert.equal(course.questions, published.get(course.key), course.key)
  assert.equal(new Set(ready.map(course => course.key)).size, ready.length)
  const counted = new Set(ready.map(course => course.key))
  // Every course that publishes a bank is counted, but a copy, whose bank is counted under its source course. The one
  // seeded course no catalogue course links to (BUA 222) is not counted either way: no student can have it on their
  // list, and the owner content rule withdrew its questions.
  const copied = new Set([...copies, ...later.filter(plan => plan.copyOf), ...PACKAGE_COURSES.filter(course => course.copyOf)].map(copy => copy.contentKey))
  assert.deepEqual([...published].filter(([key, size]) => size > 0 && !counted.has(key) && !copied.has(key)).map(([key]) => key), [])
  assert.equal(counted.has('international-organisational-behaviour'), false)
  // A seeded bank the owner content rule withdrew counts as no bank; a copy published after it is its source's bank, and
  // an official bank imported after it (LAG-BUA221 on consumer-behaviour, 28 Nov 2026) counts as that course's bank.
  const imported = new Set(later.filter(plan => !plan.copyOf).map(plan => plan.contentKey))
  for (const slug of PRACTICE_RETIRED.filter(key => !copied.has(key) && !imported.has(key))) assert.equal(published.get(slug), 0, slug)
  assert.deepEqual(PRACTICE_RETIRED.filter(slug => counted.has(slug)), ['consumer-behaviour', 'nigerian-peoples-and-culture', 'philosophy-logic-human-existence'])

  const figures = landingFigures()
  assert.equal(figures.courses, ready.length)
  assert.equal(figures.questions, ready.reduce((sum, course) => sum + course.questions, 0))
  assert.ok(figures.courses > 0 && figures.questions > figures.courses && figures.departments > 0)
  // The figures as decided on 22 November (27 courses, 20,988 questions), with Ready Materials batch 2 (28 Nov 2026): nine
  // new courses (952 questions) and ENT211's 389 questions in place of its 620; then the final banks of batches 3 and 4
  // (28 Nov 2026): 25 more courses (3,513 questions) and LAG-EHR111's 19 new questions; then the follow-up pack (29 Nov
  // 2026): INS305 (140 questions). The FIN-CM101 and ACS213 copies are counted under FIN101 and LAG-ACS213. Then the owner's
  // final pack (30 Nov 2026): BUA313 (119 questions) and LAG-EHR215 (147); her other banks reword questions they had. Then
  // her LAG-FIN343 update (10 Dec 2026): 20 new questions on a course already counted.
  assert.deepEqual(figures, { courses: 95, questions: 33835, departments: 8 }, 'the figures after the 8 Dec handoff and part A of the rest of the 13 Dec update')
})

test('the catalogue is changed only by the migrations the figures were checked against', () => {
  const files = fs.readdirSync(MIGRATIONS)
  // Official bank migrations are generated, one per import (the two GST answer corrections of 24 Dec 2026 share one), and
  // counted from the import list.
  assert.deepEqual(files.filter(name => /_official_bank_/.test(name)).sort(),
    ['20261106090000_official_bank_rows.sql', ...new Set(IMPORTS.map(entry => entry.migration))].sort())
  const writes = /(?:insert into|update|delete from)\s+public\.(?:departments|courses|institutional_courses|course_applicability)\b/i
  // A study guide import that creates its course registers it and links its catalogue course through private.study_guide,
  // so its migration names neither table: the guide import list says which imports do.
  const creates = new Set(GUIDE_IMPORTS.filter(entry => entry.newCourse).map(entry => entry.migration))
  const writers = files.filter(name => !/_official_bank_/.test(name)
    && (creates.has(name) || writes.test(fs.readFileSync(path.join(MIGRATIONS, name), 'utf8'))))
  assert.deepEqual(writers.sort(), Object.keys(CATALOGUE_MIGRATIONS).sort(),
    'another migration now changes the departments, the registry or the catalogue: check that scripts/landing/figures.cjs '
    + 'still counts the landing figures correctly, then add the migration to CATALOGUE_MIGRATIONS')
})
