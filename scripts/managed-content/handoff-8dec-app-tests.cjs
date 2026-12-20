/** App assertions are emitted by the repository generator beside the existing course-overview tests. */
function testSource() {
  return `// BEGIN handoff-8dec format acceptance
test('the Finance official-outline map preserves its source text inside a closed disclosure', async () => withTsx(async () => {
  const { OverviewSection } = require('./sections.tsx')
  const { readGuide } = require('../../../scripts/managed-content/study-guides.cjs')
  const { overviewPayload } = require('../../../scripts/managed-content/handoff-8dec-guides.cjs')
  const { projectStudentLearning } = require('../../../lib/managed-content/student-projection.ts')
  const payload = overviewPayload('FIN-CM305', readGuide('FIN-CM305', 'current').cover, 'Financial Systems in Nigeria')
  const projected = projectStudentLearning([{ kind: 'course_overview', item_id: '11111111-1111-4111-8111-111111111111',
    course_id: '22222222-2222-4222-8222-222222222222', revision: 3, source_key: 'course-overview', parent_item_id: null, payload }])
  assert.equal(projected.status, 'ok')
  assert.deepEqual(projected.learning.overview.outlineMap, payload.outlineMap)
  const html = renderToStaticMarkup(React.createElement(OverviewSection, { overview: projected.learning.overview }))
  assert.match(html, /<details class="student-guide-more"><summary/)
  assert.doesNotMatch(html, /<details[^>]+open/)
  assert.match(html, /Role of Financial Institutions in the Savings-Investment Process/)
  assert.match(html, /<td>8, 9<\\/td>/)
  assert.equal(payload.outlineMap.rows.length, 5)
  assert.doesNotMatch(html, /Accounting|Insurance|eligibility|repository|migration/)
}))

test('all three GST guides render their own sections and quick checks without inventing numbered lessons', async () => withTsx(async () => {
  const { GuideTopicBody } = require('./guide.tsx')
  const { readGuide, guideTopicPayload } = require('../../../scripts/managed-content/study-guides.cjs')
  const { parseContentPayload } = require('../../../lib/operator/editor-contract.ts')
  for (const code of ['GST111', 'GST112', 'GST212']) {
    const guide = readGuide(code, 'current')
    for (const topic of guide.topics) {
      const payload = guideTopicPayload(topic, null, [{ topic: topic.title, named: false }])
      assert.deepEqual(parseContentPayload('note', payload), payload, code + ' ' + topic.number)
      const html = renderToStaticMarkup(React.createElement(GuideTopicBody, { topic: payload, links: { practiceHref: '/courses/example/quiz' } }))
      assert.match(html, /Quick check/)
      assert.match(html, /Practise this topic/)
      assert.doesNotMatch(html, /Lesson [0-9]|One-minute recap|What you must know|\\[\\[NUDGE/)
    }
  }
  assert.equal(parseContentPayload('cbt_question', { prompt: 'Secondary stress is indicated by which symbol?',
    options: ["'", ',', '"', ''], correctOption: 1 }), null, 'the source exception never weakens published-option validation')
}))
`
}
module.exports = { testSource }
