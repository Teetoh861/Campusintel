// lib/campus-bot/calculation-courses.test.cjs — The first list of calculation courses (whose explanations are checked
// by the stronger model) is every course whose exam runs 40 minutes in the exam configuration, the owner's rule for
// banks with calculation questions (scripts/managed-content/official-banks/decisions.cjs). The migration seeds the
// list by content key; this holds the two together on the day they were written. The team changes the flag afterwards
// with `campus-bot-course`, so a later change to an exam's length is a prompt to review this list, not a rule.
// LAG-BUA210's exam became 40 minutes when it took the LAG-ACS213 bank (owner, 25 Nov 2026), and its migration flags it.
// Ready Materials batch 2 (28 Nov 2026) created nine courses; the seven whose banks have calculation questions run 40
// minutes, and 20261129101900_campus_bot_calculation_batch_2.sql flags them. Batches 3 and 4 and the replacement banks
// (28 Nov 2026) created 26 more and the ACS213 copy, and the follow-up pack (29 Nov 2026) INS305; the 22 that run 40
// minutes are flagged by 20261129112900_campus_bot_calculation_batch_3.sql. Ready Materials batches 5 and 6 (29 Nov 2026)
// created 18 courses and the FIN313 and ACS317 copies, all 40 minutes, flagged by 20261129132100_campus_bot_calculation_batch_4.sql.
// The owner's final pack (30 Nov 2026) created BUA313, 40 minutes, flagged by the generated
// 20261130123200_campus_bot_calculation_final_pack.sql, and LAG-EHR215, 30 minutes. ACS-CM207, ACS207's copy (owner, 1 Dec
// 2026), runs 40 minutes as ACS207 does, flagged by the generated 20261201110100_campus_bot_calculation_acs_cm207.sql. The
// owner's update of 13 Dec 2026 created ACC-CM301 and ACC-CM307, 40 minutes, flagged by the generated
// 20261215111000_campus_bot_calculation_new_courses_13dec.sql, and EHR303, 30 minutes. Part A of the rest of that update created
// ACC-CM303, 40 minutes, flagged by the generated 20261218101800_campus_bot_calculation_acc_cm303.sql, and LAG-PRM109, LAG-BUA111's
// copy (owner, 17 Dec 2026), 40 minutes as LAG-BUA111 runs, flagged by the generated 20261218102100_campus_bot_calculation_lag_prm109.sql.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { courses } = require('../data/courses.ts')
const { OFFICIAL_BANK_COURSES, OFFICIAL_BANK_QUIZZES } = require('../data/official-bank-courses.ts')
const { getQuizConfigurationByCourseSlug, quizzes } = require('../data/quizzes.ts')

const CALCULATION_MINUTES = 40
const MIGRATIONS = path.join(__dirname, '../../supabase/migrations')
const migration = fs.readFileSync(path.join(MIGRATIONS, '20261117100000_campus_bot_explain_ask.sql'), 'utf8')
const LAG_BUA210 = fs.readFileSync(path.join(MIGRATIONS, '20261125100400_campus_bot_calculation_lag_bua210.sql'), 'utf8')
const BATCH_2 = fs.readFileSync(path.join(MIGRATIONS, '20261129101900_campus_bot_calculation_batch_2.sql'), 'utf8')
const BATCH_3 = fs.readFileSync(path.join(MIGRATIONS, '20261129112900_campus_bot_calculation_batch_3.sql'), 'utf8')
const BATCH_4 = fs.readFileSync(path.join(MIGRATIONS, '20261129132100_campus_bot_calculation_batch_4.sql'), 'utf8')
const FINAL_PACK = fs.readFileSync(path.join(MIGRATIONS, '20261130123200_campus_bot_calculation_final_pack.sql'), 'utf8')
const ACS_CM207 = fs.readFileSync(path.join(MIGRATIONS, '20261201110100_campus_bot_calculation_acs_cm207.sql'), 'utf8')
const NEW_COURSES_13DEC = fs.readFileSync(path.join(MIGRATIONS, '20261215111000_campus_bot_calculation_new_courses_13dec.sql'), 'utf8')
const UPDATE_13DEC_A = fs.readFileSync(path.join(MIGRATIONS, '20261218101800_campus_bot_calculation_acc_cm303.sql'), 'utf8')
const LAG_PRM109 = fs.readFileSync(path.join(MIGRATIONS, '20261218102100_campus_bot_calculation_lag_prm109.sql'), 'utf8')
// ACC-CM201, whose bank gains her calculation questions in the calculations update of 20 Dec 2026: 40 minutes.
const CALC_20DEC = fs.readFileSync(path.join(MIGRATIONS, '20261220150000_campus_bot_calculation_acc_cm201.sql'), 'utf8')

// The owner's package of 24 Dec 2026: a new course whose exam runs 40 minutes is flagged by its own migration's document.
const { COURSES: PACKAGE_24DEC, migrationFor } = require('../../scripts/managed-content/package-24dec-config.cjs')
const PACKAGE_FLAGGED = PACKAGE_24DEC.filter(course => course.catalogue && fs.readFileSync(path.join(MIGRATIONS, migrationFor(course)), 'utf8')
  .includes('"calculation":true'))

function seeded() {
  const statement = /insert into private\.campus_bot_courses[\s\S]*?where c\.content_key in \(([\s\S]*?)\);/.exec(migration)
  assert.ok(statement, 'the migration seeds private.campus_bot_courses by content key')
  return [...statement[1].matchAll(/'([a-z0-9-]+)'/g)].map(match => match[1]).sort()
}

/** The seeded list, the course LAG-BUA210's migration adds and the courses batches 2, 3 and 4's migrations add. */
function flagged() {
  const added = /insert into private\.campus_bot_courses[\s\S]*?where content_key = '([a-z0-9-]+)'/.exec(LAG_BUA210)
  assert.ok(added && /on conflict \(course_id\) do update set calculation = true/.test(LAG_BUA210), 'LAG-BUA210 is flagged')
  const batches = [BATCH_2, BATCH_3, BATCH_4, FINAL_PACK, ACS_CM207, NEW_COURSES_13DEC, UPDATE_13DEC_A, LAG_PRM109, CALC_20DEC].map((text, index) => {
    const batch = /insert into private\.campus_bot_courses[\s\S]*?where content_key in \(([\s\S]*?)\)\s*on conflict \(course_id\) do update set calculation = true/
      .exec(text)
    assert.ok(batch, `batch ${index + 2} flags its courses`)
    return [...batch[1].matchAll(/'([a-z0-9-]+)'/g)].map(match => match[1])
  })
  return [...seeded(), added[1], ...batches.flat(), ...PACKAGE_FLAGGED.map(course => course.contentKey)].sort()
}

test('the migrations flag exactly the courses whose exam runs 40 minutes', () => {
  const everyCourse = [...courses, ...OFFICIAL_BANK_COURSES]
  const slugs = [...new Set([...Object.keys(quizzes), ...Object.keys(OFFICIAL_BANK_QUIZZES)])]
  const expected = slugs.filter(slug => getQuizConfigurationByCourseSlug(slug).quizDurationMinutes === CALCULATION_MINUTES)
    .map(slug => {
      const course = everyCourse.find(entry => entry.slug === slug)
      assert.ok(course, `${slug} is a course`)
      return course.contentKey
    }).sort()
  assert.deepEqual(flagged(), expected)
  assert.equal(expected.length, 73 + PACKAGE_FLAGGED.length)
})

test('the list by course code, as reported to the owner', () => {
  // The exam configuration's codes; LAG-BUA210's is BUA210 there.
  const codes = flagged().map(key => getQuizConfigurationByCourseSlug(key).courseCode).sort()
    .filter(code => !PACKAGE_FLAGGED.some(course => course.code === code))
  assert.deepEqual(PACKAGE_FLAGGED.map(course => course.code), PACKAGE_24DEC.filter(course => course.catalogue && course.minutes === CALCULATION_MINUTES)
    .map(course => course.code))
  assert.deepEqual(codes, ['ACC-CM301', 'ACC-CM303', 'ACC-CM307', 'ACC101', 'ACC201', 'ACS-CM201', 'ACS-CM203', 'ACS-CM205', 'ACS-CM207', 'ACS101', 'ACS207', 'ACS213', 'ACS317', 'AMS103',
    'BUA203', 'BUA205', 'BUA210', 'BUA303', 'BUA305', 'BUA310', 'BUA313', 'BUA319', 'BUA321', 'BUA323', 'ECO101', 'ECO201', 'ECO203',
    'EHR101', 'EHR201', 'EHR203', 'EHR205', 'EHR207', 'FIN-CM101', 'FIN-CM209', 'FIN-CM215', 'FIN-CM217', 'FIN-CM303', 'FIN-CM305',
    'FIN-CM313', 'FIN-CM315', 'FIN-CM317', 'FIN101', 'FIN216', 'FIN313', 'INS-CM201', 'INS-CM203', 'INS-CM205', 'INS101', 'INS301',
    'INS303', 'INS305', 'INS307', 'LAG-ACS209', 'LAG-ACS213', 'LAG-ACS317', 'LAG-BUA111', 'LAG-BUA125', 'LAG-EHR111', 'LAG-EHR113',
    'LAG-FIN203', 'LAG-FIN321', 'LAG-FIN341', 'LAG-FIN343', 'LAG-PRM109', 'PRM101', 'PRM201', 'PRM203', 'PRM205', 'PRM207', 'TAX-CM212',
    'TAX-CM213', 'TAX-CM223', 'TAX-CM313'])
})

test('BUA203 and LAG-BUA210 have their sources\' exams: 50 questions in 40 minutes, on the source bank\'s topics', () => {
  for (const [copy, source] of [['business-statistics', 'business-statistics-1'], ['business-mathematics', 'mathematics-business']]) {
    const own = getQuizConfigurationByCourseSlug(copy), theirs = getQuizConfigurationByCourseSlug(source)
    assert.deepEqual([own.maxQuizQuestions, own.quizDurationMinutes], [50, 40], copy)
    assert.deepEqual([theirs.maxQuizQuestions, theirs.quizDurationMinutes], [50, 40], source)
    assert.deepEqual(own.sections, theirs.sections, `${copy}: the topics of ${source}'s bank`)
  }
})
