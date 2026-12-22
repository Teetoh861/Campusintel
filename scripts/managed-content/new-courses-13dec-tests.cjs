// Refresh the repository's pinned snapshots through generate.cjs, preserving their existing behavioural assertions.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { COURSES } = require('./new-courses-13dec-config.cjs')
const { readGuide, sourceDigests } = require('./study-guides.cjs')
const { publishedBefore } = require('./owner-rule.cjs')
const ROOT = path.resolve(__dirname, '../..')
const quote = value => `'${value.replaceAll("'", "''")}'`

/** Update only the identified numeric/identity snapshots and append the new layer to stored-content coverage. */
function updateOutputs(outputs, layers, after) {
  const edit = (file, transform) => {
    const filename = path.join(ROOT, file), existing = outputs.find(output => output[0] === filename)
    const source = existing ? existing[1] : fs.readFileSync(filename, 'utf8')
    const generated = transform(source)
    if (existing) existing[1] = generated
    else if (generated !== source) outputs.push([filename, generated])
  }
  const courses = after.registry.length, official = layers.later.filter(plan => plan.shell).length + layers.plans.filter(plan => plan.shell).length
  const theory = after.courses.filter(course => course.kinds.theory_question.length).length
  const sources = sourceDigests(), covers = Object.keys(sources).filter(name => name.endsWith('/T0.md')).length
  const topics = Object.keys(sources).length - covers
  const lessons = [...new Set(Object.keys(sources).map(name => name.split('/')[0]))]
    .reduce((sum, code) => sum + readGuide(code, '2026-12-19').topics.reduce((sum, topic) => sum + topic.lessons.length, 0), 0)
  const add = layers.later.filter(plan => COURSES.some(course => course.bankTime && course.code === plan.code))
  edit('supabase/tests/course_registry_schema.test.sql', source => {
    source = source.replaceAll('\n  96,\n', `\n  ${courses},\n`).replaceAll('\n  95,\n', '\n  98,\n')
      .replaceAll('\n  79,\n', '\n  80,\n').replaceAll('\n  174,\n', '\n  178,\n')
      .replaceAll(' = 174', ' = 178').replaceAll('\n  289,\n', '\n  295,\n').replaceAll('\n  178,\n  \'the approved links', '\n  183,\n  \'the approved links')
      .replaceAll('ninety-six identities', 'ninety-nine identities').replaceAll('eighty official', 'eighty-three official')
      .replaceAll('ninety-five confirmed', 'ninety-eight confirmed').replaceAll('eighty of them', 'eighty-three of them')
      .replace("'accounting=29'", "'accounting=31'").replace("'ehrm=32'", "'ehrm=33'").replace("'taxation=35'", "'taxation=38'")
      .replace("array['business-administration=8', 'finance=9', 'insurance=10', 'taxation=2']", "array['accounting=2', 'business-administration=8', 'ehrm=1', 'finance=9', 'insurance=10', 'taxation=5']")
    const missing = add.filter(plan => !source.includes(`    ${quote(plan.slug)}, ${quote(plan.courseId)}`))
    if (missing.length) {
      const anchor = "  ),\n  'all fifteen seeded identities"
      assert.ok(source.includes(anchor), 'registry identity snapshot anchor')
      source = source.replace(anchor, '  ) || jsonb_build_object(\n'
        + missing.map(plan => `    ${quote(plan.slug)}, ${quote(plan.courseId)}`).join(',\n') + '\n' + anchor)
    }
    for (const plan of add) {
      const link = quote(`${plan.code}=${plan.slug}`)
      if (!source.includes(link)) {
        const anchor = plan.code.startsWith('ACC-') ? "    'ACC101=introduction-financial-accounting-1'," : "    'FIN-CM101=introduction-finance-fin-cm101',"
        assert.ok(source.includes(anchor), `${plan.code}: catalogue link anchor`)
        source = source.replace(anchor, `    ${link},\n${anchor}`)
      }
    }
    source = source.replace(/(  array\[\n)(    'ACC-CM201=financial-accounting-1',[\s\S]*?)(  \]::text\[\])/, (_match, start, body, end) =>
      start + [...body.matchAll(/'([^']+)'/g)].map(match => match[1]).sort().map(value => `    ${quote(value)}`).join(',\n') + '\n' + end)
    source = source.replace(/('unknown', array\[)([\s\S]*?)(    \]::text\[\])/, (_match, start, body, end) => {
      const keys = new Set([...body.matchAll(/'([^']+)'/g)].map(match => match[1]))
      for (const plan of add) keys.add(plan.slug)
      return start + '\n' + [...keys].sort().map(key => `      ${quote(key)}`).join(',\n') + '\n' + end
    })
    return source.replace(/'the updated catalogue adds[^\n]+/, "'the catalogue retains its identities and adds four approved identities from the 13 Dec update'")
      .replace(/'the BUA correction replaces two mappings[^\n]+/, "'the prior mappings remain and the 13 Dec update adds exactly six placements'")
      .replace(/'department totals preserve[^\n]+/, "'department totals include only the six placements authorized for the 13 Dec update'")
      .replace(/'exactly eight approved BUA 300L[^\n]+/, "'the prior 300 Level lists remain and Accounting gains two courses, EHRM one, and Taxation three'")
      .replace(/'the approved links and Finance[^\n]+/, "'the prior 178 linked mappings remain and the three new banks expose exactly five more'")
  })
  edit('supabase/tests/course_registry_access.test.sql', source => source.replaceAll('\n  96,\n', `\n  ${courses},\n`)
    .replaceAll('\n  174,\n', '\n  178,\n').replaceAll('\n  289,\n', '\n  295,\n').replaceAll('ninety-six', 'ninety-nine'))
  for (const file of ['course_overview_revisions.test.sql', 'study_guide_gst111.test.sql']) {
    edit(`supabase/tests/${file}`, source => {
      const { ROLLBACKS } = require('./new-courses-13dec.cjs')
      return source.includes(ROLLBACKS) ? source : source.replace('select no_plan();', 'select no_plan();\n' + ROLLBACKS)
    })
  }
  edit('supabase/tests/bua_300l_profile_selection.test.sql', source => source.replace(
    "select is((select count(*)::int from selected_courses), 0, 'Accounting 300L has no invented course offering');",
    "select is((select array_agg(course_code order by course_code) from selected_courses), array['ACC-CM301', 'ACC-CM307']::text[], 'Accounting 300L shows only the two owner-approved shared courses');"))
  edit('scripts/managed-content/ins-cm201-2dec.test.cjs', source => source.replace(/assert.equal\(after.courses.length, \d+\)/, `assert.equal(after.courses.length, ${courses})`))
  edit('app/courses/[slug]/overview-bank-topics.test.cjs', source => source.replace(/assert.equal\(OFFICIAL_BANK_COURSES.length, \d+\)/, `assert.equal(OFFICIAL_BANK_COURSES.length, ${official})`))
  edit('lib/courses/build-time-study.test.cjs', source => source
    .replace(/(row.theory > 0\).length, )\d+/, `$1${theory}`)
    .replace(/assert.equal\(Object.keys\(PUBLISHED_STUDY\).length, \d+\)/, `assert.equal(Object.keys(PUBLISHED_STUDY).length, ${courses})`)
    .replace(/among all \d+ courses/, `among all ${courses} courses`))
  edit('scripts/managed-content/study-guides/manifest.test.cjs', source => source
    .replace(/assert.equal\(Object.keys\(manifest.files\).length, \d+, [^\n]+/, `assert.equal(Object.keys(manifest.files).length, ${Object.keys(sources).length}, '${covers} covers and ${topics} topics')`)
    .replace(/assert.equal\(fs.readdirSync\(SOURCE_DIR\).length, \d+\)/, `assert.equal(fs.readdirSync(SOURCE_DIR).length, ${covers})`)
    .replace(/assert.equal\(Object.keys\(sourceDigests\(copy\)\).length, \d+\)/, `assert.equal(Object.keys(sourceDigests(copy)).length, ${Object.keys(sources).length - 1})`))
  edit('scripts/managed-content/study-guides/parse.test.cjs', source => source.replace(/all \d+ guides and their \d+ topics/, `all ${covers} guides and their ${topics} topics`)
    .replace(/all \d+, \d+ topics/, `all ${covers}, ${topics} topics`)
    .replace(/assert.equal\(courses.length, \d+\)/, `assert.equal(courses.length, ${covers})`)
    .replace(/assert.equal\(topics, \d+\)/, `assert.equal(topics, ${topics})`)
    .replace(/assert.equal\(lessons, \d+,/, `assert.equal(lessons, ${lessons},`))
  const payloadTopics = topics + 7 // The first FIN101 guide's seven topics remain covered alongside its replacement.
  edit('scripts/managed-content/study-guides/payload.test.cjs', source => source.replace(/in all \d+ topics/, `in all ${payloadTopics} topics`)
    .replace(/assert.equal\(topics, \d+,/, `assert.equal(topics, ${payloadTopics},`))
  edit('scripts/managed-content/owner-rule.test.cjs', source => {
    const registryBefore = publishedBefore(layers.manifest, layers.plans, layers.revisions, layers.guides).registry.length
    return source.replace('assert.equal(module, publishedStudyModule(batch10.publishedWithUpdate(afterBatch9, batch10.updatePlan(layers, afterBatch9))))',
      "assert.equal(module, publishedStudyModule(require('./new-courses-13dec.cjs').publishedWithPacks(\n    batch10.publishedWithUpdate(afterBatch9, batch10.updatePlan(layers, afterBatch9)), banks)))")
      .replace(/("introduction-psychology": \\{ notes: )\d+/, (_match, start) => start + '8')
      .replace(/(\?\? \[\]\)\.length, )55\)/, `$1${theory})`)
      .replace(/after.registry.length \+ \d+/, `after.registry.length + ${courses - registryBefore}`)
  })
  edit('lib/student-copy/stored-content.test.cjs', source => {
    const anchor = '  const texts = []'
    if (!source.includes("require(path.join(root, 'scripts/managed-content/new-courses-13dec.cjs'))")) {
      assert.ok(source.includes(anchor))
      source = source.replace(anchor, "  const batch11 = require(path.join(root, 'scripts/managed-content/new-courses-13dec.cjs'))\n"
        + '  for (const course of batch11.theoryPlan([...plans, ...copies, ...later]).courses) {\n'
        + '    for (const row of course.items) published.set(row.itemId,\n'
        + '      { course: course.slug, kind: row.kind, sourceKey: row.sourceKey, payload: row.payload })\n  }\n' + anchor)
    }
    return source
  })
  edit('scripts/landing/figures.test.cjs', source => source.replace('the figures after the owner\\\'s PSY-CM101 and GST102 banks of 13 Dec 2026', 'the figures after content PR 2 of the 13 Dec update'))
  outputs.push([path.join(ROOT, 'supabase/tests/new_courses_13dec_students.test.sql'), require('./new-courses-13dec-students.cjs').testSql(layers)],
    [path.join(__dirname, 'new-courses-13dec.test.cjs'), unitTestSource()])
}

function unitTestSource() {
  return `// GENERATED by scripts/managed-content/generate.cjs: source identity and student study availability.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { COURSES, migrationFor } = require('./new-courses-13dec-config.cjs')
const { contentLayers } = require('./layers.cjs')
const { theoryPlan } = require('./new-courses-13dec.cjs')
const { parseCover } = require('./study-guides/parse.cjs')
const layers = contentLayers()
test('every first guide links every original bank topic, and the Accounting covers keep their original codes', () => {
  for (const course of COURSES) {
    const guide = layers.allGuides.find(guide => guide.code === course.code)
    const bank = layers.later.find(bank => bank.code === course.code)
    assert.equal(guide.notes.length, course.topics)
    assert.deepEqual(guide.notes.map(note => note.payload.practice), bank.bank.topics.map(topic => [{ topic, named: false }]))
    assert.equal(guide.overview.after.title, course.title)
    assert.ok(!guide.notes.some(note => 'theory' in note.payload))
    const cover = parseCover(fs.readFileSync(path.join(__dirname, 'study-guides/source', course.code, 'T0.md'), 'utf8'), course.code)
    assert.equal(cover.cover[0].replaceAll(' ', ''), ('#' + course.source + 'StudyGuidebyCampusIntell'))
    assert.equal(cover.cover[2], '**Study Guide · ' + course.level + 'L · First Semester · ' + course.units + ' Units**')
    assert.equal(guide.migration, migrationFor(course, 'guide'))
  }
})
test('the three new banks keep source ids, question totals, topic counts and exam settings', () => {
  for (const course of COURSES.filter(course => course.bankTime)) {
    const bank = layers.later.find(bank => bank.code === course.code)
    assert.deepEqual(bank.bank.topics.map(topic => bank.bank.questions.filter(q => q.payload.section === topic).length), course.topicCounts)
    assert.deepEqual([bank.counts.bank, bank.course.units, bank.course.examQuestions, bank.course.examMinutes], [course.questions, course.units, 50, course.minutes])
    assert.ok(bank.bank.questions.every(q => q.id.startsWith(course.source + '-')))
    assert.ok(!bank.copyOf && bank.shell)
  }
})
test('original theory questions and marks survive on each catalogue course', () => {
  const plan = theoryPlan(layers.later)
  for (const course of plan.courses) {
    const questions = course.items.filter(item => item.kind === 'theory_question')
    assert.equal(questions.length, course.theory)
    assert.ok(questions.every(item => item.sourceKey.startsWith('theory:' + course.source + '-T')))
    const raw = JSON.parse(fs.readFileSync(path.join(__dirname, 'theory-packs/source-2026-12-13', course.source, course.source + '_Theory_Questions.json'), 'utf8'))
    assert.deepEqual(questions.map(item => [item.sourceKey, item.payload.marks]), raw.map(item => ['theory:' + item.id, item.marks]))
  }
})
`
}
module.exports = { updateOutputs }
