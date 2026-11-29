// scripts/managed-content/official-banks.test.cjs — The official bank source, conversion and import plans.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const test = require('node:test')
const { buildManifest } = require('./source-manifest.cjs')
const { bankFor, convertQuestion, givesAnswerAwayByLength, loadBanks, loadIdentityMap, planImport,
  readyMaterialsBank } = require('./official-banks.cjs')

const SOURCE = path.join(__dirname, 'official-banks/source')
const banks = loadBanks()

test('every committed bank matches MANIFEST.csv: 73 banks of 62 courses, 27,342 questions', () => {
  assert.equal(banks.size, 73)
  assert.equal(new Set([...banks.values()].map(bank => bank.code)).size, 62,
    'ENT211 has three banks and the other nine batch 2 courses two, each in its own batch')
  assert.equal([...banks.values()].reduce((sum, bank) => sum + bank.questions.length, 0), 27342)
  // The final banks (owner, 28 Nov 2026): every bank of the pack but the twelve larger ones the site keeps, FIN-CM101,
  // which is FIN101's, and the 21 the follow-up pack rewords (below).
  assert.deepEqual([...banks.values()].filter(bank => bank.batch === 'final-update-2026-11-28')
    .map(bank => [bank.code, bank.questions.length, bank.topics.length]), [
    ['ACS207', 105, 8], ['BUA305', 136, 5], ['ECO203', 177, 11], ['ECO205', 112, 13], ['EHR101', 145, 10], ['EHR205', 151, 11],
    ['FIN-CM215', 129, 9], ['INS301', 149, 12], ['LAG-BUA221', 119, 8], ['LAG-EHR113', 136, 10], ['LAG-EHR121', 119, 10],
    ['LAG-FIN203', 140, 9], ['PRM101', 180, 10], ['PRM207', 136, 9]])
  // The follow-up pack (owner, 29 Nov 2026): 21 of the final banks with reworded wrong options (her ACC-CM201 waits: the
  // site keeps its larger bank), and INS305's new bank.
  assert.deepEqual([...banks.values()].filter(bank => bank.batch === 'followup-2026-11-29')
    .map(bank => [bank.code, bank.questions.length, bank.topics.length]), [
    ['ACC-CM203', 98, 8], ['EHR201', 127, 11], ['EHR203', 132, 11], ['EHR207', 170, 10], ['ENT211', 389, 7], ['FIN-CM217', 128, 10],
    ['INS-CM201', 111, 8], ['INS-CM203', 137, 10], ['INS-CM205', 86, 6], ['INS303', 143, 12], ['INS305', 140, 12],
    ['LAG-EHR111', 112, 6], ['LAG-EHR210', 72, 11], ['LAG-EHR213', 77, 5], ['PRM201', 164, 12], ['PRM203', 139, 11],
    ['PRM205', 155, 12], ['PUL-CM201', 117, 8], ['TAX-CM211', 145, 11], ['TAX-CM212', 164, 11], ['TAX-CM213', 164, 12],
    ['TAX-CM313', 109, 8]])
  // Questions with two or three options import as they are (the site takes two to eight).
  assert.deepEqual([...banks.get('followup-2026-11-29/LAG-EHR210/LAG-EHR210_Question_Bank.json').questions]
    .filter(question => question.payload.options.length !== 4).length, 3)
  assert.deepEqual([...banks.values()].filter(bank => bank.batch === 'ready-materials-batch-2')
    .map(bank => [bank.code, bank.questions.length, bank.topics.length]), [
    ['ACC-CM203', 98, 8], ['ACS207', 105, 8], ['ENT211', 389, 9], ['INS-CM201', 111, 8], ['INS-CM203', 137, 10],
    ['INS-CM205', 86, 6], ['LAG-EHR111', 93, 6], ['LAG-EHR113', 136, 10], ['LAG-EHR213', 77, 5], ['TAX-CM313', 109, 8]])
})

test('conversion changes no text: options keep their order and the answer letter becomes its index', () => {
  for (const bank of banks.values()) {
    const raw = JSON.parse(fs.readFileSync(path.join(SOURCE, bank.file), 'utf8'))
    // A Ready Materials bank is a list whose topics carry their number, which is left out of the topic's name.
    const questions = Array.isArray(raw) ? raw : raw.questions
    questions.forEach((question, index) => {
      const { payload } = bank.questions[index]
      const letters = Object.keys(question.options)
      assert.deepEqual(payload, {
        prompt: question.question, options: letters.map(letter => question.options[letter]),
        correctOption: letters.indexOf(question.answer),
        section: Array.isArray(raw) ? question.topic.replace(/^\d+\. /, '') : question.topic, explanation: question.explanation,
      })
    })
  }
})

test('a Ready Materials bank: capital letters become positions and each topic loses its number, which must be its place', () => {
  const row = { file: 'x/T_Question_Bank.json', course: 'T' }
  const question = (id, topic, extra = {}) => ({ id, topic, question: `Q ${id}`, options: { A: 'One', B: 'Two', C: 'Three', D: 'Four' },
    answer: 'C', explanation: 'E', ...extra })
  const bank = readyMaterialsBank([question('T-1', '1. First'), question('T-2', '2. Second'), question('T-3', '1. First')], row)
  assert.deepEqual(bank.questions.map(entry => [entry.number, entry.topic, entry.answer, Object.keys(entry.options).join('')]),
    [[1, 'First', 'c', 'abcd'], [2, 'Second', 'c', 'abcd'], [3, 'First', 'c', 'abcd']])
  assert.deepEqual([bank.course, bank.count], ['T', 3])
  assert.throws(() => readyMaterialsBank({ questions: [] }, row), /a list of questions/)
  assert.throws(() => readyMaterialsBank([question('T-1', 'First')], row), /written "N\. Name"/)
  assert.throws(() => readyMaterialsBank([question('T-1', '2. First')], row), /topic 2 must be topic 1/)
  assert.throws(() => readyMaterialsBank([question('T-1', '1. First'), question('T-2', '1. Second')], row), /topic 1 must be topic 2/)
  assert.throws(() => readyMaterialsBank([question('T-1', '1. First', { answer: 'E' })], row), /answer letter/)
  assert.throws(() => readyMaterialsBank([question('T-1', '1. First', { answer: 'c' })], row), /answer letter/)
  assert.throws(() => readyMaterialsBank([question('T-1', '1. First', { options: { a: 'One', b: 'Two' } })], row), /lettered A, B, C/)
  assert.throws(() => readyMaterialsBank([question('T-1', '1. First', { hint: 'H' })], row), /fields of a question/)
})

test('a course with two committed banks names its batch', () => {
  assert.equal(bankFor(banks, 'ENT211', 'batch-1').questions.length, 620)
  assert.equal(bankFor(banks, 'ENT211', 'ready-materials-batch-2').questions.length, 389)
  assert.throws(() => bankFor(banks, 'ENT211'), /must name its batch/)
  assert.equal(bankFor(banks, 'GST111').questions.length, 650)
})

test('a question with an unknown answer letter or out-of-order options is refused', () => {
  const question = { question: 'Q', options: { a: 'One', b: 'Two' }, answer: 'b', topic: 'T', explanation: 'E' }
  assert.equal(convertQuestion(question, 'ok').correctOption, 1)
  assert.throws(() => convertQuestion({ ...question, answer: 'c' }, 'bad'), /answer letter/)
  assert.throws(() => convertQuestion({ ...question, options: { b: 'Two', a: 'One' } }, 'bad'), /lettered/)
  assert.throws(() => convertQuestion({ ...question, explanation: ' ' }, 'bad'), /explanation/)
})

test('a bank that differs from MANIFEST.csv by one byte is refused before use', () => {
  const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'official-banks-'))
  try {
    fs.cpSync(SOURCE, copy, { recursive: true })
    const file = path.join(copy, bankFor(banks, 'ENT211', 'ready-materials-batch-2').file)
    const bytes = fs.readFileSync(file)
    bytes[bytes.length - 2] ^= 1
    fs.writeFileSync(file, bytes)
    assert.throws(() => loadBanks(copy), /SHA-256 differs/)
  } finally {
    fs.rmSync(copy, { recursive: true, force: true })
  }
})

test('the identity map keeps only the approved answer-key changes', () => {
  const rows = loadIdentityMap()
  assert.equal(rows.length, 227)
  assert.deepEqual(rows.filter(row => row.change.includes('answer-key')).map(row => `${row.course}:${row.bank_id}`).sort(),
    ['BUA204:PQ-238', 'BUA204:PQ-269', 'BUA205:PQ-043'])
  assert.throws(() => loadIdentityMap(undefined, ['BUA204:PQ-269', 'BUA204:PQ-238']), /BUA205 PQ-043: answer-key change/)
})

test('planning batch 1 reproduces the audited counts for every course', () => {
  const manifest = buildManifest()
  const identity = loadIdentityMap()
  const audited = {
    'ACC-CM201': ['financial-accounting-1', { published: 150, kept: 1, retired: 149, added: 502, bank: 503 }],
    BUA201: ['principles-business-administration', { published: 390, kept: 1, retired: 389, added: 634, bank: 635 }],
    BUA205: ['leadership-governance', { published: 210, kept: 141, retired: 69, added: 547, bank: 688 }],
    ENT211: ['entrepreneurship-innovation', { published: 50, kept: 0, retired: 50, added: 620, bank: 620 }],
  }
  for (const [code, [contentKey, expected]] of Object.entries(audited)) {
    const batch = code === 'ENT211' ? { batch: 'batch-1' } : {}
    const plan = planImport({ code, contentKey, migration: 'x', expected, ...batch }, manifest, banks, identity)
    assert.deepEqual(plan.counts, expected, code)
    assert.equal(new Set([...plan.keep.map(row => row.itemId), ...plan.add.map(row => row.itemId)]).size, expected.bank)
    assert.ok(plan.add.every(row => row.sourceKey.startsWith(`bank:${code}:`)), code)
    assert.throws(() => planImport({ code, contentKey, migration: 'x', expected: { ...expected, retired: 0 }, ...batch },
      manifest, banks, identity), /counts differ from the audit/)
  }
})

test('the ordering rule: only writes of CBT questions must precede the banks, not reads that filter on them', () => {
  const { writesCbtQuestions } = require('./official-banks.cjs')
  assert.equal(writesCbtQuestions("update public.managed_content_items set published_revision = 2 where kind = 'cbt_question';"), true)
  assert.equal(writesCbtQuestions("insert into public.managed_content_items (kind) values ('cbt_question');"), true)
  assert.equal(writesCbtQuestions("select * from public.managed_content_items i where i.kind <> 'cbt_question' order by i.id;"), false)
  assert.equal(writesCbtQuestions("update public.managed_content_items set position = 1 where kind = 'note';"), false)
  // Every bank migration is a CBT writer, and so is no migration that sorts after the first bank.
  const directory = require('node:path').join(__dirname, '../../supabase/migrations')
  const names = require('node:fs').readdirSync(directory).sort()
  const firstBank = names.find(name => /_official_bank_(?!rows)/.test(name))
  const later = names.filter(name => name > firstBank && !/_official_bank_/.test(name))
  assert.ok(later.includes('20261110090000_course_overview_revisions.sql') && later.includes('20261112110000_study_guide_notes.sql'))
  for (const name of later) {
    assert.equal(writesCbtQuestions(require('node:fs').readFileSync(require('node:path').join(directory, name), 'utf8')), false, name)
  }
})

test('the copies: BUA203 and LAG-BUA210 publish the LAG-ACS209 and LAG-ACS213 banks exactly, with ids of their own', () => {
  const { buildImports, publishedCbt } = require('./official-banks.cjs')
  const { IMPORTS } = require('./official-banks/imports.cjs')
  const manifest = buildManifest()
  const { plans, copies, later } = buildImports(manifest)
  assert.equal(plans.length, 27, 'the copies are not among the 27 imports the owner content rule was written against')
  assert.ok(later.every(plan => copies.every(copy => plan.migration > copy.migration)), 'the later imports follow the copies')
  assert.deepEqual(copies.map(copy => [copy.code, copy.copyOf, copy.slug, copy.counts.bank, copy.withdrawn]),
    [['BUA203', 'LAG-ACS209', 'business-statistics', 864, 239], ['LAG-BUA210', 'LAG-ACS213', 'business-mathematics', 1262, 100]])
  for (const copy of copies) {
    const source = publishedCbt(plans.find(plan => plan.code === copy.copyOf))
    // Every question's prompt, options, answer, explanation and topic, under its source key, in the bank's order.
    assert.deepEqual(copy.add.map(row => [row.sourceKey, row.payload]), source.map(row => [row.sourceKey, row.payload]), copy.code)
    const ids = new Set(source.flatMap(row => [row.itemId, row.questionId]))
    assert.ok(copy.add.every(row => !ids.has(row.itemId) && !ids.has(row.questionId)), `${copy.code}: ids of its own`)
    // Nothing is published on its course before it, so nothing is audited, kept or retired, and no title changes.
    assert.deepEqual([copy.audited, copy.keep, copy.retire, copy.title, copy.shell], [[], [], [], null, null])
  }
  const entry = IMPORTS.find(row => row.code === 'BUA203')
  assert.throws(() => planImport({ ...entry, expected: { ...entry.expected, bank: 863 } }, manifest, banks, loadIdentityMap()),
    /BUA203: counts differ from LAG-ACS209's bank/)
  assert.throws(() => planImport({ ...entry, copyOf: 'LAG-ACS999' }, manifest, banks, loadIdentityMap()), /no committed bank/)
})

test('ENT211: the new bank replaces every question the 20261106100300 import published, and keeps none', () => {
  const { BANK_ACTOR, REPLACEMENT_ACTOR, buildImports, publishedCbt } = require('./official-banks.cjs')
  const { IMPORTS } = require('./official-banks/imports.cjs')
  const manifest = buildManifest()
  const { plans, later } = buildImports(manifest)
  const first = plans.find(plan => plan.code === 'ENT211')
  const replacement = later.find(plan => plan.replaces)
  assert.equal(replacement.code, 'ENT211')
  assert.deepEqual(replacement.counts, { published: 620, kept: 0, retired: 620, added: 389, bank: 389 })
  assert.deepEqual([replacement.functionName, replacement.actor, first.actor],
    ['official_bank_ent211_replacement', REPLACEMENT_ACTOR, BANK_ACTOR])
  // It retires exactly what the first import publishes, all at revision one, and adds the new bank under ids of its own.
  assert.deepEqual(replacement.audited.map(item => item.itemId), publishedCbt(first).map(record => record.itemId))
  assert.deepEqual(replacement.retire, replacement.audited.map(item => item.itemId))
  assert.deepEqual(replacement.keep, [])
  const earlier = new Set([...manifest.items.map(item => item.itemId), ...first.add.map(row => row.itemId)])
  assert.ok(replacement.add.every(row => !earlier.has(row.itemId) && row.sourceKey.startsWith('bank:ENT211:ENT211-')))
  assert.equal(replacement.courseId, first.courseId)
  // Every question the course has ever had stays: 50 seeded, 620 and 389.
  assert.deepEqual([first.courseItems, replacement.courseItems], [1059, 1059])
  // A replacement must name the course's last import, with another bank.
  const entry = IMPORTS.find(row => row.replaces)
  assert.throws(() => planImport({ ...entry, replaces: '20261106100000_official_bank_acc_cm201.sql' }, manifest, banks,
    loadIdentityMap(), plans), /replaces .* the last import on its course/)
  assert.throws(() => planImport({ ...entry, batch: 'batch-1' }, manifest, banks, loadIdentityMap(), plans), /with another bank/)
  assert.throws(() => planImport({ ...entry, expected: { ...entry.expected, kept: 1 } }, manifest, banks, loadIdentityMap(), plans),
    /counts differ from the banks/)
})

test('the length check: a right option noticeably longer than every wrong one (30% and 8 characters) gives it away', () => {
  const payload = (right, ...wrong) => ({ options: [right, ...wrong], correctOption: 0 })
  assert.equal(givesAnswerAwayByLength(payload('A much longer right answer here', 'short', 'tiny', 'small one')), true)
  assert.equal(givesAnswerAwayByLength(payload('a'.repeat(20), 'b'.repeat(14), 'c')), false, '43% but only 6 longer')
  assert.equal(givesAnswerAwayByLength(payload('a'.repeat(60), 'b'.repeat(50), 'c')), false, '10 longer but under 30% longer')
  assert.equal(givesAnswerAwayByLength(payload('a'.repeat(39), 'b'.repeat(30), 'c')), true, '30% and 9 longer')
  // The owner's measure (28 Nov 2026): 3.5% of her final pack. The 36 banks this batch imports (14 from the final pack,
  // 22 from the follow-up pack): 167 of 5,013.
  const final = [...banks.values()].filter(bank => ['final-update-2026-11-28', 'followup-2026-11-29'].includes(bank.batch))
  const flagged = final.flatMap(bank => bank.questions.filter(question => givesAnswerAwayByLength(question.payload)))
  assert.deepEqual([final.length, flagged.length, final.reduce((sum, bank) => sum + bank.questions.length, 0)], [36, 167, 5013])
})
