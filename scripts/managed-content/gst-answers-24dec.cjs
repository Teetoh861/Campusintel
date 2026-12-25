// scripts/managed-content/gst-answers-24dec.cjs — The six practice questions that had a wrong answer marked on the site
// (owner, 24 Dec 2026): five of GST111's and one of GST212's. gst-answers-24dec/changes.json holds each question before and
// after her change, word for word from her files. Each bank is revised in place by a function of its own, as every bank
// revision is (official-banks.cjs revisionV2Sql), and one migration carries both, so the six change together.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '../..')
const SOURCE = 'scripts/managed-content/gst-answers-24dec/changes.json'
const MIGRATION = '20261224100000_official_bank_gst_answers_24dec.sql'
const LETTERS = 'ABCD'
/** The changes of answer the owner approved: the letter marked before, then the right one. The build stops if the source
 *  file changes any other question, or an answer in another way. */
const APPROVED = {
  'bank:GST111:GST111-06-008': 'CD',
  'bank:GST111:GST111-07-006': 'DA',
  'bank:GST111:GST111-11-136': 'CD',
  'bank:GST111:GST111-12-012': 'AB',
  'bank:GST111:GST111-12-153': 'AD',
  'bank:GST212:GST212-12-003': 'AC',
}

/** The two bank revisions (official-banks/imports.cjs). They share a migration, so an import is found by its migration and
 *  its course, never by its migration alone. */
const bankImports = [
  { code: 'GST111', contentKey: 'use-of-english', revises: '20261217100700_official_bank_gst111_revision.sql',
    questions: 1025, revised: 5 },
  { code: 'GST212', contentKey: 'philosophy-logic-human-existence', revises: '20261217100900_official_bank_gst212.sql',
    questions: 144, revised: 1 },
].map(({ questions, revised, ...entry }) => ({ ...entry, gstAnswers: true, migration: MIGRATION,
  expected: { published: questions, kept: questions, revised, retired: 0, added: 0, bank: questions } }))

function sourceChanges() {
  const { changes } = JSON.parse(fs.readFileSync(path.join(ROOT, SOURCE), 'utf8'))
  assert.deepEqual(changes.map(change => change.sourceKey), Object.keys(APPROVED), 'the approved questions, once each')
  return changes
}

/** Her question as the site stores one, in the topic it has there. */
function payloadOf(question, topic, label) {
  const options = Object.fromEntries(Object.entries(question.options).map(([letter, text]) => [letter.toLowerCase(), text]))
  return require('./official-banks.cjs').convertQuestion(
    { ...question, options, answer: question.answer.toLowerCase(), topic }, label)
}

/** One bank with its corrected questions: every other question stays as it is, and a corrected one keeps its item and
 *  question id, its topic and its number of options. `earlier` are the imports before it. */
function planAnswers(entry, manifest, earlier) {
  const { REVISION_ACTOR, publishedBankIds, publishedCbt, questionCreators } = require('./official-banks.cjs')
  const previous = earlier.filter(plan => plan.contentKey === entry.contentKey).at(-1)
  assert.ok(previous?.migration === entry.revises && previous.code === entry.code,
    `${entry.code}: revises ${entry.revises}, the last import on its course`)
  const live = publishedCbt(previous)
  const ids = publishedBankIds(previous)
  const creators = questionCreators(previous.courseId, manifest, earlier)
  const changes = new Map(sourceChanges().filter(change => change.course === entry.code).map(change => [change.sourceKey, change]))
  const answers = {}
  const keep = live.map(record => {
    const { sourceKey } = record, change = changes.get(sourceKey)
    assert.ok(creators.has(record.itemId), `${sourceKey}: its creator`)
    const kept = { itemId: record.itemId, questionId: record.questionId, sourceKey, bankId: ids.get(record.itemId),
      createdBy: creators.get(record.itemId), from: record.revision }
    if (!change) return { ...kept, revise: false, revision: record.revision, payload: record.payload }
    const [before, after] = [change.before, change.after].map(question => payloadOf(question, record.payload.section, sourceKey))
    assert.deepEqual(before, record.payload, `${sourceKey}: the question on the site is hers before the change, in full`)
    const same = live.filter(other => other.payload.prompt === before.prompt
      && JSON.stringify(other.payload.options) === JSON.stringify(before.options))
    assert.equal(same.length, 1, `${sourceKey}: one question on the site has this text and these options in this order`)
    assert.equal(LETTERS[before.correctOption] + LETTERS[after.correctOption], APPROVED[sourceKey], `${sourceKey}: the approved answer`)
    assert.equal(after.options.length, before.options.length, `${sourceKey}: as many options`)
    answers[sourceKey] = [before.correctOption, after.correctOption]
    return { ...kept, revise: true, revision: record.revision + 1, payload: after }
  })
  const revised = keep.filter(row => row.revise)
  const counts = { published: live.length, kept: keep.length, revised: revised.length, retired: 0, added: 0, bank: live.length }
  assert.deepEqual(counts, entry.expected, `${entry.code}: counts differ from the approved changes`)
  const header = `-- The owner's corrected answers of 24 Dec 2026, each the next revision of its question:
${revised.map(row => `--   ${row.bankId}: ${[...APPROVED[row.sourceKey]].join(' to ')}`).join('\n')}
-- Each has her new explanation, and her question or option text where she changed it. It keeps its item and question id,
-- its topic and the order of its options, and every other question stays exactly as it is. A past attempt keeps the
-- revision it was taken on, so no recorded result changes.
`
  return { ...entry, v2: true, keepsTopics: true, header, sourcePath: SOURCE, courseId: previous.courseId, slug: previous.slug,
    actor: REVISION_ACTOR, keptActor: previous.actor, functionName: `official_bank_${entry.code.toLowerCase()}_answers_24dec`,
    bank: previous.bank, sections: previous.sections ?? previous.bank.topics,
    audited: live.map(record => ({ itemId: record.itemId, revision: record.revision })), keep, retire: [], retireRows: [], add: [],
    counts, title: null, changed: revised.length, answers, shell: null, course: null, previous: previous.migration }
}

const plansOf = layers => layers.later.filter(plan => plan.gstAnswers)

/** The line that undoes both revisions first in a test of an earlier layer of these banks, latest first. */
function rollbackLine(layers) {
  const calls = plansOf(layers).reverse().map(plan => `private.${plan.functionName}('rollback')`)
  return `select is(array[${calls.join(', ')}], array_fill('rolled-back'::text, array[${calls.length}]), `
    + "'the GST answers of 24 Dec 2026 rolled back for this earlier-layer test');"
}

/** After every other layer's outputs: the one migration of both revisions, and their two summary rows in the count of the
 *  bank source table's test. */
function addOutputs(outputs, layers) {
  const { migrationSql } = require('./official-banks.cjs')
  const { IMPORTS } = require('./official-banks/imports.cjs')
  const { editor } = require('./calc-20dec-tests.cjs')
  const name = `-- supabase/migrations/${MIGRATION}\n`
  const parts = plansOf(layers).map(plan => migrationSql(plan, layers.manifest.actor))
  assert.ok(parts.length === bankImports.length && parts.every(sql => sql.startsWith(name)), 'the GST answers: each bank\'s part')
  outputs.push([path.join(ROOT, 'supabase/migrations', MIGRATION),
    parts.map((sql, index) => index ? sql.slice(name.length) : sql).join('\n')])
  editor(outputs)('supabase/tests/official_bank_rows.test.sql', source => {
    const from = /(where part = 'bank'\)), (\d+), 'the \d+ imported banks each have a summary row, (including [^']* of the calculations update of 20 Dec 2026)'/
    assert.ok(from.test(source), 'official_bank_rows: the count of imported banks')
    return source.replace(from, (_match, start, count, including) => {
      const total = Number(count) + parts.length
      assert.equal(total, IMPORTS.length, 'official_bank_rows: one summary row an import')
      return `${start}, ${total}, 'the ${total} imported banks each have a summary row, ${including.replace(' and the ', ', the ')}`
        + ` and the ${parts.length} of the GST answers of 24 Dec 2026'`
    })
  })
}

module.exports = { APPROVED, addOutputs, bankImports, planAnswers, rollbackLine }
