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

test('every committed bank matches MANIFEST.csv: 163 banks of 90 courses, 53673 questions', () => {
  assert.equal(banks.size, 163)
  assert.equal(new Set([...banks.values()].map(bank => bank.code)).size, 90,
    'ENT211 has three banks; the other nine batch 2 courses, the 13 merged banks\' courses and BUA305 two, each in its own batch; '
      + 'the final pack adds a file for 24 courses and the banks of BUA313 and LAG-EHR215; her pack of 1 Dec a file for 10 courses; '
      + 'her LAG-FIN343 update of 10 Dec a file for one')
  assert.equal([...banks.values()].reduce((sum, bank) => sum + bank.questions.length, 0), 53673)
  // Her pack of 1 Dec 2026: her files of 10 banks on the site, reworded, with the same questions and topics.
  assert.deepEqual([...banks.values()].filter(bank => bank.batch === 'final-pack-2026-12-01')
    .map(bank => [bank.code, bank.questions.length, bank.topics.length]), [
    ['ACS-CM203', 164, 14], ['ACS-CM205', 161, 14], ['ECO205', 112, 13], ['EHR201', 127, 11], ['EHR207', 170, 10], ['INS-CM205', 86, 6],
    ['PUL-CM201', 117, 8], ['TAX-CM211', 145, 11], ['TAX-CM212', 164, 11], ['TAX-CM213', 164, 12]])
  // The owner's final pack (30 Nov 2026): her files of 24 banks on the site, reworded (FIN101's is her FIN-CM101 folder's),
  // and the banks of the two courses with nothing on the site.
  assert.deepEqual([...banks.values()].filter(bank => bank.batch === 'final-pack-2026-11-30')
    .map(bank => [bank.code, bank.questions.length, bank.topics.length]), [
    ['ACS207', 105, 8], ['BUA305', 201, 18], ['BUA313', 119, 10], ['BUA321', 115, 10], ['ECO201', 859, 12], ['ECO203', 177, 11],
    ['FIN101', 381, 8], ['FIN-CM215', 129, 9], ['FIN-CM217', 128, 10], ['FIN-CM303', 194, 17], ['FIN-CM305', 177, 15],
    ['FIN-CM313', 168, 14], ['FIN-CM317', 127, 11], ['INS-CM201', 111, 8], ['INS-CM203', 137, 10], ['INS303', 143, 12],
    ['INS305', 140, 12], ['INS307', 144, 13], ['LAG-ACS317', 113, 10], ['LAG-BUA221', 119, 8], ['LAG-EHR215', 147, 13],
    ['LAG-FIN203', 140, 9], ['LAG-FIN321', 172, 14], ['LAG-FIN341', 165, 14], ['LAG-FIN343', 168, 14], ['TAX-CM313', 109, 8]])
  // The merged banks (owner, 29 Nov 2026): her one bank for each of the 13 courses whose larger banks the site kept, its
  // topics numbered by the course's guide, not by the order they first appear in.
  assert.deepEqual([...banks.values()].filter(bank => bank.batch === 'merged-banks-2026-11-29')
    .map(bank => [bank.code, bank.questions.length, bank.topics.length]), [
    ['ACC-CM201', 519, 8], ['ACC101', 611, 8], ['ACS101', 689, 7], ['AMS103', 1215, 10], ['ECO101', 892, 10], ['ECO201', 859, 12],
    ['FIN-CM209', 1274, 15], ['FIN101', 381, 8], ['INS101', 497, 11], ['LAG-ACS209', 899, 8], ['LAG-ACS213', 1284, 10],
    ['PUL101', 651, 9], ['SOC101', 537, 7]])
  // Ready Materials batches 5 and 6 (owner, 29 Nov 2026): new courses, BUA305's new file and BUA323's first bank.
  assert.deepEqual([...banks.values()].filter(bank => ['ready-materials-batch-5', 'ready-materials-batch-6'].includes(bank.batch))
    .map(bank => [bank.code, bank.questions.length, bank.topics.length]), [
    ['LAG-ACS317', 113, 10], ['LAG-FIN321', 172, 14], ['LAG-FIN341', 165, 14], ['LAG-FIN343', 168, 14], ['ACS-CM201', 168, 14],
    ['ACS-CM203', 164, 14], ['ACS-CM205', 161, 14], ['BUA303', 143, 13], ['BUA305', 201, 18], ['BUA310', 104, 9], ['BUA319', 117, 10],
    ['BUA321', 115, 10], ['BUA323', 150, 13], ['FIN-CM303', 194, 17], ['FIN-CM305', 177, 15], ['FIN-CM313', 168, 14],
    ['FIN-CM315', 144, 13], ['FIN-CM317', 127, 11], ['INS307', 144, 13]])
  // SOC101's kept questions stay in the site's order, so its topic 7 comes first; its topics are listed by number.
  assert.deepEqual(bankFor(banks, 'SOC101', 'merged-banks-2026-11-29').topics, ['Introduction to Sociology',
    'Basic Concepts of Sociological Analysis', 'Social Structure and Dynamics', 'Socialization and Human Behaviour',
    'Research Methods in Sociology', 'Social Institutions and Social Change', 'Contemporary Issues in Sociology'])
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
  // Batches 5 and 6 (29 Nov 2026): her note of where a question came from and its status, which are not imported.
  const noted = readyMaterialsBank([question('T-1', '1. First', { source: 'Class notes', status: 'ok' })], row)
  assert.deepEqual(Object.keys(noted.questions[0]).sort(), ['answer', 'explanation', 'id', 'number', 'options', 'question', 'topic'])
  assert.throws(() => readyMaterialsBank([question('T-1', '1. First', { source: 'Class notes', status: 'check' })], row), /status is not "ok"/)
  assert.throws(() => readyMaterialsBank([question('T-1', '1. First', { source: 'Class notes' })], row), /fields of a question/)
  // A merged bank (29 Nov 2026) numbers its topics by the guide: a later topic may come first, and its topics are listed by
  // number; the numbers still run 1 to N, one to a name.
  const merged = readyMaterialsBank([question('T-1', '2. Second'), question('T-2', '1. First'), question('T-3', '2. Second')], row,
    { firstAppearance: false })
  assert.deepEqual([merged.topics, merged.questions.map(entry => entry.topic)], [['First', 'Second'], ['Second', 'First', 'Second']])
  assert.throws(() => readyMaterialsBank([question('T-1', '2. Second')], row, { firstAppearance: false }), /numbered 1 to 1/)
  assert.throws(() => readyMaterialsBank([question('T-1', '1. First'), question('T-2', '1. Second')], row, { firstAppearance: false }),
    /numbered 1 to 2, one number to a name/)
  assert.throws(() => readyMaterialsBank([question('T-1', '1. First'), question('T-2', '2. First')], row, { firstAppearance: false }),
    /"First" has two numbers/)
})

test('a course with two committed banks names its batch', () => {
  assert.equal(bankFor(banks, 'ENT211', 'batch-1').questions.length, 620)
  assert.equal(bankFor(banks, 'ENT211', 'ready-materials-batch-2').questions.length, 389)
  assert.throws(() => bankFor(banks, 'ENT211'), /must name its batch/)
  assert.equal(bankFor(banks, 'GST111', 'batch-1').questions.length, 650)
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
    // ACC-CM201 and ENT211 have later banks too (the merged bank, 29 Nov 2026; batch 2's), so the import names its batch; so
    // do BUA201 and BUA205, whose additions of 13 Dec 2026 are banks of their own.
    const batch = ['ACC-CM201', 'ENT211'].includes(code) ? { batch: 'batch-1' }
      : ['BUA201', 'BUA205'].includes(code) ? { batch: 'keep-as-is' } : {}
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
  // A copy copies its source's last import before it.
  const entry = IMPORTS.find(row => row.code === 'BUA203')
  assert.throws(() => planImport({ ...entry, expected: { ...entry.expected, bank: 863 } }, manifest, banks, loadIdentityMap(), plans),
    /BUA203: counts differ from LAG-ACS209's bank/)
  assert.throws(() => planImport({ ...entry, copyOf: 'LAG-ACS999' }, manifest, banks, loadIdentityMap(), plans), /no committed bank/)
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

test('the merged banks (29 Nov 2026): each revises its course\'s first import in place, retires her hidden questions and adds her new ones', () => {
  const { REVISION_ACTOR, buildImports, loadHideList, publishedBankIds, publishedCbt } = require('./official-banks.cjs')
  const manifest = buildManifest()
  const { plans, later } = buildImports(manifest)
  const merged = later.filter(plan => plan.merged && plan.hide)
  // Her INDEX.csv: site questions before, final questions, site questions hidden, new questions added.
  assert.deepEqual(merged.map(plan => [plan.code, plan.counts.published, plan.counts.bank, plan.counts.retired, plan.counts.added]), [
    ['SOC101', 523, 537, 20, 34], ['ACC-CM201', 503, 519, 0, 16], ['ACC101', 587, 611, 16, 40], ['ACS101', 654, 689, 0, 35],
    ['AMS103', 1273, 1215, 102, 44], ['ECO101', 916, 892, 71, 47], ['ECO201', 820, 859, 46, 85], ['FIN-CM209', 1445, 1274, 205, 34],
    ['FIN101', 305, 381, 7, 83], ['LAG-ACS209', 864, 899, 4, 39], ['INS101', 458, 497, 13, 52], ['LAG-ACS213', 1262, 1284, 5, 27],
    ['PUL101', 632, 651, 13, 32]])
  // Her hide list: 1,763 rows, 502 on the site (retired) and 1,261 from her November sets that never reached it.
  const hide = loadHideList()
  assert.deepEqual([hide.length, merged.reduce((sum, plan) => sum + plan.retire.length, 0),
    merged.reduce((sum, plan) => sum + plan.notOnSite.length, 0)], [1763, 502, 1261])
  for (const plan of merged) {
    const first = plans.find(entry => entry.migration === plan.revises)
    const live = publishedCbt(first)
    const ids = publishedBankIds(first)
    // Every question on the site is kept, with its item and question id, or retired at the revision it had.
    assert.deepEqual([...plan.keep.map(row => row.itemId), ...plan.retire].sort(), live.map(record => record.itemId).sort(), plan.code)
    assert.ok(plan.keep.every(row => live.find(record => record.itemId === row.itemId).questionId === row.questionId), plan.code)
    assert.ok(plan.retireRows.every(row => row.revision === live.find(record => record.itemId === row.itemId).revision), plan.code)
    assert.ok(plan.retire.every(id => hide.some(row => row.Course === plan.code && row['Question ID'] === ids.get(id))), plan.code)
    // Each kept question keeps its correct answer and its number of options; a changed one moves to the next revision.
    for (const row of plan.keep) {
      const record = live.find(entry => entry.itemId === row.itemId)
      assert.deepEqual([row.payload.correctOption, row.payload.options.length], [record.payload.correctOption, record.payload.options.length])
      assert.equal(row.revision, row.revise ? record.revision + 1 : record.revision)
    }
    // Every question takes its topic from her file; the course's practice topics are hers, in her numbering.
    assert.ok([...plan.keep, ...plan.add].every(row => plan.sections.includes(row.payload.section)), plan.code)
    assert.deepEqual([plan.actor, plan.functionName, plan.courseId], [REVISION_ACTOR, `${plan.migration.slice(15, -4)}`, first.courseId])
  }
  // ACC-CM201 kept one question from the first site, created by the seed: it stays the seed's item.
  const acc = merged.find(plan => plan.code === 'ACC-CM201')
  assert.equal(acc.keep.filter(row => row.createdBy === manifest.actor).length, 1)
  // FIN101: four of her topics take its guide's wording, and "Financial Ratio Analysis" stays a topic of its own.
  assert.deepEqual(merged.find(plan => plan.code === 'FIN101').sections, ['Overview of Finance', 'Objective of a Firm',
    'Analysis of Risk in Financial Decisions', 'Foundation of Financial Mathematics', 'Financial Statement Analysis',
    'Financial Ratio Analysis', 'Introduction to Financial Markets', 'Forms of Business Firm'])
})

test('a merged bank is refused when a kept answer, a site question, the order or the options are not the site\'s', () => {
  const { buildImports } = require('./official-banks.cjs')
  const { IMPORTS } = require('./official-banks/imports.cjs')
  const manifest = buildManifest()
  const identity = loadIdentityMap()
  const { plans, copies, later } = buildImports(manifest)
  const entry = IMPORTS.find(row => row.code === 'SOC101' && row.merged)
  const earlier = [...plans, ...copies, ...later].filter(plan => plan.migration < entry.migration)
  assert.equal(planImport(entry, manifest, banks, identity, earlier).counts.bank, 537)
  const bank = bankFor(banks, 'SOC101', entry.batch)
  const withBank = questions => new Map([...banks].map(([file, value]) => [file, file === bank.file ? { ...value, questions } : value]))
  const kept = bank.questions.findIndex(question => question.id === 'SOC-0025')
  const edit = (index, change) => bank.questions.map((question, at) => at === index ? change(question) : question)
  assert.throws(() => planImport(entry, manifest, withBank(edit(kept, question => ({ ...question,
    payload: { ...question.payload, correctOption: (question.payload.correctOption + 1) % 4 } }))), identity, earlier),
  /SOC101 SOC-0025: the correct answer is the one on the site/)
  assert.throws(() => planImport(entry, manifest, withBank(edit(kept, question => ({ ...question,
    payload: { ...question.payload, options: question.payload.options.slice(0, 3) } }))), identity, earlier), /as many options/)
  assert.throws(() => planImport(entry, manifest, withBank(bank.questions.filter((_, at) => at !== kept)), identity, earlier),
    /SOC101 SOC-0025: a question on the site is in her bank or on her hide list/)
  const swapped = [...bank.questions]
  ;[swapped[0], swapped[1]] = [swapped[1], swapped[0]]
  assert.throws(() => planImport(entry, manifest, withBank(swapped), identity, earlier), /every question it keeps, in the same order/)
  assert.throws(() => planImport({ ...entry, expected: { ...entry.expected, retired: 19 } }, manifest, banks, identity, earlier),
    /counts differ from the banks/)
  // BUA305: every field that differs must be one her update list names for the question.
  const bua = IMPORTS.find(row => row.code === 'BUA305' && row.merged)
  const before = [...plans, ...copies, ...later].filter(plan => plan.migration < bua.migration)
  const file = bankFor(banks, 'BUA305', bua.batch)
  const third = file.questions.findIndex(question => question.id === 'BUA305-003')
  const reworded = new Map([...banks].map(([name, value]) => [name, name === file.file ? { ...value, questions: value.questions
    .map((question, at) => at === third ? { ...question, payload: { ...question.payload, explanation: 'Another explanation' } } : question) } : value]))
  assert.throws(() => planImport(bua, manifest, reworded, identity, before), /BUA305 BUA305-003: the fields her update list names/)
})

test('FIN101\'s topic names (30 Nov 2026): her names for topics 3, 4, 7 and 8 again, and nothing else changes', () => {
  const { REVISION_ACTOR, buildImports, publishedCbt } = require('./official-banks.cjs')
  const { IMPORTS } = require('./official-banks/imports.cjs')
  const manifest = buildManifest()
  const identity = loadIdentityMap()
  const { plans, copies, later } = buildImports(manifest)
  const all = [...plans, ...copies, ...later]
  const plan = later.find(entry => entry.code === 'FIN101' && entry.topicNames)
  const previous = all.find(entry => entry.migration === plan.revises)
  // Her file's names, in her numbering, which her 8-topic guide's titles are.
  assert.deepEqual(plan.sections, ['Overview of Finance', 'Objective of a Firm', 'Analysis of Risk in Financial Decision',
    'Foundation to Financial Mathematics', 'Financial Statement Analysis', 'Financial Ratio Analysis', 'Introduction to Financial Market',
    'Forms of a Business Firm'])
  assert.deepEqual([plan.actor, plan.counts], [REVISION_ACTOR, { published: 381, kept: 381, revised: 220, retired: 0, added: 0, bank: 381 }])
  // Every question keeps its item, question id, text, options, answer and explanation, and stays in its topic: only the
  // topic's name changes, for the 220 questions of the four topics, each at the revision after the one it had.
  const live = new Map(publishedCbt(previous).map(record => [record.itemId, record]))
  const renamed = Object.keys(plan.topics)
  for (const row of plan.keep) {
    const record = live.get(row.itemId)
    assert.equal(row.questionId, record.questionId)
    assert.equal(row.revise, renamed.includes(record.payload.section), row.bankId)
    assert.deepEqual(row.payload, { ...record.payload, section: plan.topics[record.payload.section] ?? record.payload.section }, row.bankId)
    assert.equal(row.revision, row.revise ? record.revision + 1 : record.revision, row.bankId)
  }
  // 142 of them had a revision two (the merged bank's), so that revision's function is defined again.
  assert.deepEqual([plan.keep.filter(row => row.revise && row.from === 2).length, plan.redefines?.migration, plan.extraRevoke],
    [142, previous.migration, `private.${previous.functionName}(text)`])
  // A question its file moves to another topic, or whose answer differs, is refused, and so is a topic split in two.
  const entry = IMPORTS.find(row => row.code === 'FIN101' && row.topicNames)
  const earlier = all.filter(other => other.migration < entry.migration)
  const bank = bankFor(banks, 'FIN101', entry.batch)
  const withBank = change => new Map([...banks].map(([file, value]) => [file, file === bank.file
    ? { ...value, questions: value.questions.map((question, at) => change(question, at)) } : value]))
  const first = bank.questions.findIndex(question => question.payload.section === 'Forms of a Business Firm')
  assert.throws(() => planImport(entry, manifest, withBank((question, at) => at === first
    ? { ...question, payload: { ...question.payload, section: 'Overview of Finance' } } : question), identity, earlier),
  /topic "Forms of Business Firm" would become two topics/)
  assert.throws(() => planImport(entry, manifest, withBank((question, at) => at === first
    ? { ...question, payload: { ...question.payload, correctOption: (question.payload.correctOption + 1) % 4 } } : question), identity, earlier),
  /only its topic's name changes/)
  assert.throws(() => planImport({ ...entry, topics: { ...entry.topics, 'Overview of Finance': 'Overview' } }, manifest, banks, identity, earlier),
    /the topics it renames/)
})

test('the copies follow their sources\' revisions: each is its source\'s bank exactly again, with ids of its own', () => {
  const { buildImports, publishedCbt } = require('./official-banks.cjs')
  const manifest = buildManifest()
  const { plans, copies, later } = buildImports(manifest)
  const all = [...plans, ...copies, ...later]
  const revisions = later.filter(plan => plan.copyOf && plan.revises)
  // FIN-CM101 follows all three of FIN101's revisions: the merged bank (29 Nov 2026), then its topic names and the final
  // pack's wording (30 Nov 2026); FIN313 and ACS317 follow FIN-CM313's and LAG-ACS317's wording; BUA203 follows LAG-ACS209's
  // additions of 13 Dec 2026. In the calculations update of 20 Dec 2026, BUA203, FIN-CM101, FIN313 and ACS317 follow their
  // sources' question-context fix, and FIN-CM101, FIN313 and ACS317 her new questions.
  assert.deepEqual(revisions.map(plan => [plan.code, plan.copyOf, plan.counts.bank, plan.counts.retired, plan.counts.added]), [
    ['BUA203', 'LAG-ACS209', 899, 4, 39], ['LAG-BUA210', 'LAG-ACS213', 1284, 5, 27], ['ACS213', 'LAG-ACS213', 1284, 5, 27],
    ['FIN-CM101', 'FIN101', 381, 7, 83], ['FIN-CM101', 'FIN101', 381, 0, 0], ['FIN-CM101', 'FIN101', 381, 0, 0],
    ['FIN313', 'FIN-CM313', 168, 0, 0], ['ACS317', 'LAG-ACS317', 113, 0, 0],
    ['ACS317', 'LAG-ACS317', 113, 0, 0],
    ['BUA203', 'LAG-ACS209', 939, 0, 40],
    ['BUA203', 'LAG-ACS209', 939, 0, 0], ['FIN-CM101', 'FIN101', 381, 0, 0], ['FIN313', 'FIN-CM313', 168, 0, 0],
    ['ACS317', 'LAG-ACS317', 113, 0, 0],
    ['FIN-CM101', 'FIN101', 455, 0, 74], ['FIN313', 'FIN-CM313', 352, 0, 184], ['ACS317', 'LAG-ACS317', 164, 0, 51]])
  for (const plan of revisions) {
    const source = all.find(entry => entry.migration === plan.source)
    assert.deepEqual(publishedCbt(plan).map(row => [row.sourceKey, row.payload]), publishedCbt(source).map(row => [row.sourceKey, row.payload]))
    const theirs = new Set(publishedCbt(source).flatMap(row => [row.itemId, row.questionId]))
    assert.ok(publishedCbt(plan).every(row => !theirs.has(row.itemId) && !theirs.has(row.questionId)), `${plan.code}: ids of its own`)
    assert.equal(plan.courseId, all.find(entry => entry.migration === plan.revises).courseId)
  }
  // FIN313 and ACS317 (Insurance 300 Level) are copies on courses of their own.
  assert.deepEqual(later.filter(plan => ['FIN313', 'ACS317'].includes(plan.code) && !plan.revises).map(plan => [plan.code, plan.copyOf, plan.slug,
    plan.counts.bank]), [['FIN313', 'FIN-CM313', 'financial-management-fin313', 168], ['ACS317', 'LAG-ACS317', 'business-statistics-2', 113]])
})

test('her pack of 1 Dec 2026: ten banks reworded in place, each question keeping its ids, answer, topic and place', () => {
  const { buildImports, publishedCbt } = require('./official-banks.cjs')
  const { plans, copies, later } = buildImports(buildManifest())
  const all = [...plans, ...copies, ...later]
  const revisions = later.filter(plan => plan.batch === 'final-pack-2026-12-01')
  // Questions reworded (text, options or explanation), and how many of each.
  assert.deepEqual(revisions.map(plan => [plan.code, plan.counts.bank, plan.counts.revised, plan.changes.prompt.length,
    plan.changes.options.length, plan.changes.explanation.length]), [
    ['ACS-CM203', 164, 2, 0, 0, 2], ['ACS-CM205', 161, 19, 3, 3, 19], ['ECO205', 112, 5, 0, 4, 1], ['EHR201', 127, 5, 1, 2, 5],
    ['EHR207', 170, 6, 1, 0, 6], ['INS-CM205', 86, 1, 1, 0, 0], ['PUL-CM201', 117, 6, 5, 1, 5], ['TAX-CM211', 145, 3, 2, 0, 3],
    ['TAX-CM212', 164, 4, 1, 1, 4], ['TAX-CM213', 164, 10, 5, 2, 5]])
  for (const plan of revisions) {
    assert.ok(plan.wording && plan.v2 && plan.migration.startsWith('20261201') && plan.migration > '20261130150000', plan.code)
    const before = publishedCbt(all.find(entry => entry.migration === plan.previous)), after = publishedCbt(plan)
    // Every question keeps its item and question id, its place, its topic and its answer among as many options.
    const fixed = record => [record.itemId, record.questionId, record.sourceKey, record.payload.section, record.payload.correctOption,
      record.payload.options.length]
    assert.deepEqual(after.map(fixed), before.map(fixed), `${plan.code}: ids, places, topics and answers`)
    // A changed question publishes the revision after the one it had; the others stay as they are. Nothing is added or retired,
    // and no study guide button moves.
    after.forEach((record, index) => assert.equal(record.revision,
      before[index].revision + (JSON.stringify(record.payload) === JSON.stringify(before[index].payload) ? 0 : 1), `${plan.code} ${record.sourceKey}`))
    assert.deepEqual([plan.retire, plan.add, plan.relink ?? null], [[], [], null])
  }
  // None of the ten has a copy to follow it.
  assert.ok(!all.some(plan => plan.copyOf && revisions.some(revision => revision.code === plan.copyOf)))
})

test('the GST answers of 24 Dec 2026: six questions move to the right answer, and nothing else in either bank changes', () => {
  const { buildImports, publishedCbt } = require('./official-banks.cjs')
  const { IMPORTS } = require('./official-banks/imports.cjs')
  const manifest = buildManifest()
  const identity = loadIdentityMap()
  const { plans, copies, later } = buildImports(manifest)
  const all = [...plans, ...copies, ...later]
  const revisions = later.filter(plan => plan.gstAnswers)
  const changed = []
  for (const plan of revisions) {
    const before = publishedCbt(all.find(entry => entry.migration === plan.revises)), after = publishedCbt(plan)
    assert.equal(after.length, before.length, plan.code)
    after.forEach(({ payload, revision, ...same }, index) => {
      const { payload: was, revision: from, ...identityBefore } = before[index]
      assert.deepEqual(same, identityBefore, `${same.sourceKey}: the same item, question id and place`)
      const fields = Object.keys(payload).filter(field => JSON.stringify(payload[field]) !== JSON.stringify(was[field]))
      assert.equal(revision, from + Number(fields.length > 0), same.sourceKey)
      assert.equal(payload.options.length, was.options.length, same.sourceKey)
      if (fields.length) changed.push([same.sourceKey, 'ABCD'[was.correctOption] + 'ABCD'[payload.correctOption], fields.join(' ')])
    })
  }
  assert.deepEqual(changed, [
    ['bank:GST111:GST111-06-008', 'CD', 'correctOption explanation'],
    ['bank:GST111:GST111-07-006', 'DA', 'correctOption explanation'],
    ['bank:GST111:GST111-11-136', 'CD', 'correctOption explanation'],
    ['bank:GST111:GST111-12-012', 'AB', 'prompt options correctOption explanation'],
    ['bank:GST111:GST111-12-153', 'AD', 'options correctOption explanation'],
    ['bank:GST212:GST212-12-003', 'AC', 'correctOption explanation']])
  // Both banks change in one migration, and the build stops if a question on the site is not hers before the change.
  assert.deepEqual([...new Set(revisions.map(plan => plan.migration))], ['20261224100000_official_bank_gst_answers_24dec.sql'])
  const entry = IMPORTS.find(row => row.code === 'GST212' && row.gstAnswers)
  const edited = all.filter(plan => plan.migration < entry.migration).map(plan => plan.migration !== entry.revises ? plan
    : { ...plan, add: plan.add.map(row => row.sourceKey !== 'bank:GST212:GST212-12-003' ? row
      : { ...row, payload: { ...row.payload, explanation: 'Edited since' } }) })
  assert.throws(() => planImport(entry, manifest, banks, identity, edited), /the question on the site is hers before the change, in full/)
})

test('ACS-CM207 is ACS207\'s bank as ACS207 publishes it now, after its two revisions, on a course of its own', () => {
  const { buildImports, publishedCbt } = require('./official-banks.cjs')
  const { IMPORTS } = require('./official-banks/imports.cjs')
  const manifest = buildManifest()
  const { plans, copies, later } = buildImports(manifest)
  const all = [...plans, ...copies, ...later]
  const copy = later.find(plan => plan.code === 'ACS-CM207')
  const source = later.filter(plan => plan.code === 'ACS207').at(-1)
  assert.equal(source.migration, '20261130121300_official_bank_acs207_wording_revision.sql')
  assert.deepEqual([copy.copyOf, copy.slug, copy.counts, copy.copiedFrom, copy.shell.titles, copy.shell.level, copy.course.examMinutes,
    copy.course.units], ['ACS207', 'economics-insurance-acs-cm207', { published: 0, kept: 0, retired: 0, added: 105, bank: 105 },
    source.migration, ['Economics of Insurance'], '200-level', 40, undefined])
  // Each question is ACS207's exactly as it publishes now, in the same order, added at revision one under ids of its own.
  assert.deepEqual(publishedCbt(copy).map(record => [record.sourceKey, record.payload, record.revision]),
    publishedCbt(source).map(record => [record.sourceKey, record.payload, 1]))
  const theirs = new Set(publishedCbt(source).flatMap(record => [record.itemId, record.questionId]))
  assert.ok(publishedCbt(copy).every(record => !theirs.has(record.itemId) && !theirs.has(record.questionId)))
  assert.deepEqual(copy.sections, source.sections)
  // It is not ACS207's first bank: the 28 Nov and 30 Nov revisions reworded questions the copy has as reworded.
  const first = all.find(plan => plan.code === 'ACS207' && !plan.revises)
  assert.equal(publishedCbt(first).filter((record, index) => JSON.stringify(record.payload)
    !== JSON.stringify(publishedCbt(copy)[index].payload)).length, publishedCbt(source).filter(record => record.revision > 1).length)
  // Only a copy on a new course may be made of a bank revised in place.
  const entry = IMPORTS.find(row => row.code === 'ACS-CM207')
  assert.throws(() => planImport({ ...entry, newCourse: undefined }, manifest, banks, loadIdentityMap(),
    all.filter(plan => plan.migration < entry.migration)), /a copy of a first import/)
})
