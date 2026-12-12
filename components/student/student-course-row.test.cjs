// components/student/student-course-row.test.cjs — One adapter from StudentCourse truth to the shared row, in product order.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const React = require('react')
const { renderToStaticMarkup } = require('react-dom/server')
const { withTsx } = require('../../lib/test/tsx-loader.cjs')

const shelved = slug => ({ state: 'shelved', repositoryCourseId: `${slug}-repository`, contentKey: `${slug}-key`,
  isShared: false, route: { slug, href: `/courses/${slug}`, course: { slug } } })
const study = flags => ({ notes: false, cbtPractice: false, theory: false, overview: true, ...flags })
const course = (code, repository, content) => ({ institutionalCourseId: `${code}-id`, code,
  title: `${code} institutional title`, isFree: false, applicability: [], repository, content })
const ready = course('BUA201', shelved('resolved-slug'), { state: 'ready', study: study({ notes: true, theory: true, cbtPractice: true }) })
const unbuilt = course('BUA203', { state: 'unlinked' }, { state: 'not-built', reason: 'unlinked' })
const unshelved = course('BUA205', { state: 'unshelved-repository', repositoryCourseId: 'r', contentKey: 'k', isShared: null },
  { state: 'ready', study: study({ notes: true }) })
const noLearning = course('BUA207', shelved('empty-slug'), { state: 'no-published-learning', study: study({}) })
const unavailable = course('BUA209', shelved('failed-slug'), { state: 'temporarily-unavailable', reason: 'publication-read-failed' })
const anchors = html => [...html.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/g)].map(match => match[0])

const subject = () => withTsx(() => ({ ...require('./StudentCourseRow.tsx'), ...require('./study-families.ts') }))
const render = async item => renderToStaticMarkup(React.createElement((await subject()).StudentCourseRow, { course: item }))

test('study families keep the locked product order and exact availability copy', async () => {
  const { STUDY_FAMILIES, STUDY_COPY, getStudyFamilyLabels } = await subject()
  assert.deepEqual(STUDY_FAMILIES.map(family => family.label), ['Study guide', 'Practice', 'Theory'])
  assert.deepEqual(getStudyFamilyLabels(study({ theory: true, notes: true, cbtPractice: true })), ['Study guide', 'Practice', 'Theory'])
  assert.deepEqual(getStudyFamilyLabels(study({ theory: true, overview: true })), ['Theory'])
  assert.deepEqual(getStudyFamilyLabels(study({ overview: true })), [], 'overview is never a study family')
  assert.equal(STUDY_COPY.notYetAvailable, 'Study materials are not available.')
  assert.equal(STUDY_COPY.temporarilyUnavailable, 'Study materials are temporarily unavailable.')
})

test('ready rows are one canonical link and advertise only existing families in product order', async () => {
  const html = await render(ready)
  assert.equal(anchors(html).length, 1)
  assert.ok(anchors(html)[0].includes('href="/courses/resolved-slug"'))
  assert.match(html, /student-focus-row/)
  assert.match(html, /BUA201 institutional title/)
  assert.match(html, /Study guide · Practice · Theory/)
  assert.doesNotMatch(html, /Open course|Available:|Overview|Practice quiz|<button\b/)
  for (const [flags, expected] of [
    [{ notes: true, overview: false }, 'Study guide'],
    [{ theory: true, overview: true }, 'Theory'],
    [{ cbtPractice: true, overview: true }, 'Practice'],
    [{ notes: true, cbtPractice: true }, 'Study guide · Practice'],
    [{ notes: true, theory: true }, 'Study guide · Theory'],
    [{ theory: true, cbtPractice: true, overview: true }, 'Practice · Theory'],
  ]) {
    const partial = await render({ ...ready, content: { ...ready.content, study: study(flags) } })
    assert.ok(partial.includes(`<p>${expected}</p>`), expected)
    assert.equal(partial.includes('Study guide'), flags.notes === true, 'Notes follows study.notes, never the overview')
    assert.equal(anchors(partial).length, 1)
    assert.doesNotMatch(partial, /unavailable|disabled|<del\b/)
  }
})

test('missing materials keep a plain row with a course target only when available; temporary failures keep the recovery mark', async () => {
  const { STUDY_COPY } = await subject()
  for (const item of [unbuilt, noLearning, unshelved, unavailable]) {
    const html = await render(item)
    assert.ok(html.includes(item.code) && html.includes(item.title))
    if (item === unbuilt || item === noLearning) {
      assert.equal(anchors(html).length, item === noLearning ? 1 : 0)
      assert.match(html, /No study materials yet/)
      assert.doesNotMatch(html, /student-status-rail|student-ai-practice|Practise from your notes|Campus Bot|underline/)
      assert.ok(!html.includes(STUDY_COPY.temporarilyUnavailable))
    } else {
      assert.doesNotMatch(html, /<a\b|<button\b|href=|chevron|tabindex=/)
      assert.ok(html.includes(STUDY_COPY.temporarilyUnavailable))
      assert.match(html, /student-course-row-error/)
      assert.doesNotMatch(html, /student-status-rail|Coming soon/)
      assert.ok(!html.includes(STUDY_COPY.notYetAvailable))
    }
  }
  const overviewOnlyReady = { ...ready, content: { state: 'ready', study: study({ overview: true }) } }
  assert.match(await render(overviewOnlyReady), /<p><\/p>/, 'the adapter never invents a label the model did not grant')
})

const repositoryOnly = (slug, content) => ({ repository: shelved(slug), content })
const repositoryTitle = course => ({ ...course, repository: { ...course.repository,
  route: { ...course.repository.route, course: { slug: course.repository.route.slug, title: 'Shelved repository title' } } } })

test('the serializable presentation adapter is the one derivation every consumer composes', async () => {
  const { presentStudentCourseRow } = await subject()
  assert.deepEqual(presentStudentCourseRow(ready), { code: 'BUA201', title: 'BUA201 institutional title',
    href: '/courses/resolved-slug', learningTypes: ['Study guide', 'Practice', 'Theory'] })
  assert.deepEqual(presentStudentCourseRow(unbuilt), { code: 'BUA203', title: 'BUA203 institutional title', unavailable: 'missing' })
  assert.deepEqual(presentStudentCourseRow(unshelved), { code: 'BUA205', title: 'BUA205 institutional title', unavailable: 'temporary' })
  assert.deepEqual(presentStudentCourseRow(noLearning), { code: 'BUA207', title: 'BUA207 institutional title', unavailable: 'missing',
    href: '/courses/empty-slug' })
  assert.deepEqual(presentStudentCourseRow(unavailable), { code: 'BUA209', title: 'BUA209 institutional title', unavailable: 'temporary' })
})

test('repository-only courses present honestly: shelved AND ready links, otherwise inert, never an invented code', async () => {
  const { presentStudentCourseRow } = await subject()
  const readyRepo = repositoryTitle(repositoryOnly('repo-slug', { state: 'ready', study: study({ cbtPractice: true }) }))
  assert.deepEqual(presentStudentCourseRow(readyRepo), { repositoryOnly: true, title: 'Shelved repository title',
    href: '/courses/repo-slug', learningTypes: ['Practice'] })
  const html = await render(readyRepo)
  assert.equal(anchors(html).length, 1)
  assert.match(html, /data-identity="repository">Additional study material</)
  assert.match(html, /Shelved repository title/)
  assert.doesNotMatch(html, /BUA|undefined/)
  const missing = repositoryTitle(repositoryOnly('repo-empty', { state: 'no-published-learning', study: study({}) }))
  assert.deepEqual(presentStudentCourseRow(missing), { repositoryOnly: true, title: 'Shelved repository title', unavailable: 'missing',
    href: '/courses/repo-empty' })
  assert.match(await render(missing), /No study materials yet/)
  const temporary = repositoryTitle(repositoryOnly('repo-failed', { state: 'temporarily-unavailable', reason: 'projection-failed' }))
  assert.deepEqual(presentStudentCourseRow(temporary), { repositoryOnly: true, title: 'Shelved repository title', unavailable: 'temporary' })
  const inert = await render(temporary)
  assert.match(inert, /Study materials are temporarily unavailable\./)
  assert.doesNotMatch(inert, /<a\b|Try again/)
})

test('StudentCourseRow forwards a trailing action beside the row target without nesting it', async () => {
  const { StudentCourseRow } = await subject()
  const html = renderToStaticMarkup(React.createElement(StudentCourseRow, { course: ready,
    trailingAction: React.createElement('button', { type: 'button' }, 'Bookmark') }))
  assert.equal(anchors(html).length, 1)
  assert.doesNotMatch(anchors(html)[0], /<button/)
  assert.match(html, /student-course-row-action"><button/)
})

test('a locked row links to its course page, says it is included with a plan, and offers no AI fallback', async () => {
  const locked = course('BUA211', shelved('locked-slug'), { state: 'locked' })
  const html = await render(locked)
  assert.equal(anchors(html).length, 1)
  assert.ok(anchors(html)[0].includes('href="/courses/locked-slug"'))
  assert.match(html, /Included with a plan\./)
  assert.doesNotMatch(html, /Notes|Practice|Theory|Practise from your notes|temporarily unavailable/)
  const { presentStudentCourseRow } = await subject()
  assert.deepEqual(presentStudentCourseRow(locked), { code: 'BUA211', title: 'BUA211 institutional title',
    href: '/courses/locked-slug', locked: true })
})


test('the student row adapter preserves outside-list and both selection recovery reasons', async () => {
  for (const [reason, copy] of [
    ['outside-list', 'Not in your courses this semester.'],
    ['needs-selection', 'Confirm your courses for this semester.'],
    ['selection-locked', 'Not in your courses this semester.'],
  ]) {
    const locked = course('BUA202', shelved('locked-slug'), { state: 'locked', reason })
    const { presentStudentCourseRow } = await subject()
    assert.deepEqual(presentStudentCourseRow(locked), { code: 'BUA202', title: 'BUA202 institutional title',
      href: '/courses/locked-slug', locked: true, lockReason: reason })
    const html = await render(locked)
    assert.ok(html.includes(copy))
    assert.equal(anchors(html).length, 1)
    assert.match(html, /student-course-row-locked/)
    assert.doesNotMatch(html, /Included with a plan|Practise from your notes|Practice/)
  }
})

test('repository-only missing materials open their own page without any inline action', async () => {
  const unavailable = repositoryTitle(repositoryOnly('repo-unavailable', { state: 'not-available' }))
  const html = await render(unavailable)
  assert.match(html, /Shelved repository title|Additional study material/)
  assert.match(html, /No study materials yet/)
  assert.equal(anchors(html).length, 1)
  assert.match(html, /href="\/courses\/repo-unavailable"/)
  assert.doesNotMatch(html, /<button\b|Included with a plan|Message us|Practise from your notes|Campus Bot|underline/)
})

test('a course added for Direct Entry carries one plain secondary line under its title; no other row does', async () => {
  const { presentStudentCourseRow } = await subject()
  const added = { ...course('GST111', shelved('use-of-english'), { state: 'ready', study: study({ notes: true }) }),
    isFree: true, directEntry: true }
  assert.deepEqual(presentStudentCourseRow(added), { code: 'GST111', title: 'GST111 institutional title', directEntry: true,
    href: '/courses/use-of-english', learningTypes: ['Study guide'] })
  const html = await render(added)
  const line = '<p class="student-course-row-progress">100 Level GST for Direct Entry students</p>'
  assert.equal(html.split(line).length - 1, 1, 'one line, in the existing secondary style')
  assert.ok(html.indexOf('GST111 institutional title</h3>') < html.indexOf(line) &&
    html.indexOf(line) < html.indexOf('student-course-row-meta'), 'under the title, above the study line')
  assert.doesNotMatch(html, /badge|pill|rounded-full|<svg\b/)
  assert.equal(anchors(html).length, 1, 'it opens as normal')
  // An added course without material still says so, with the same line.
  const missing = { ...course('GST102', { state: 'unlinked' }, { state: 'not-built', reason: 'unlinked' }), isFree: true,
    directEntry: true }
  assert.deepEqual(presentStudentCourseRow(missing), { code: 'GST102', title: 'GST102 institutional title', directEntry: true,
    unavailable: 'missing' })
  const missingHtml = await render(missing)
  assert.ok(missingHtml.includes(line))
  assert.match(missingHtml, /No study materials yet/)
  for (const item of [ready, unbuilt, unshelved, noLearning, unavailable]) {
    assert.doesNotMatch(await render(item), /Direct Entry/)
    assert.equal('directEntry' in presentStudentCourseRow(item), false)
  }
})
