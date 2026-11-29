// scripts/managed-content/official-banks.cjs — Official question banks: verified source, import plans and the
// generated migration, behaviour test and practice topic list for each imported course.
// Plan: Campusintel-worktrees/bank-audit-evidence/REPORT.md section G. Nothing here edits question text: a bank question
// becomes a CBT payload by turning its lettered options into an options array and its answer letter into an index.
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const { uuidV5 } = require('./source-manifest.cjs')
const { IMPORTS } = require('./official-banks/imports.cjs')
const { APPROVED_ANSWER_KEY_CHANGES, EXAM_MINUTES, EXAM_QUESTIONS, OFFICIAL_COURSES } = require('./official-banks/decisions.cjs')

const ROOT = path.resolve(__dirname, '../..')
const BANK_DIR = path.join(__dirname, 'official-banks')
const SOURCE_DIR = path.join(BANK_DIR, 'source')
const IDENTITY_MAP = path.join(BANK_DIR, 'identity-map.csv')
/** Provenance marker for every revision, review and publication the bank migrations write; never an Auth account. */
const BANK_ACTOR = '00000000-0000-4000-8000-000000000043'
/** The marker of a bank that replaces an earlier import on the same course (imports.cjs `replaces`), so the history
 *  tells the two apart; never an Auth account. */
const REPLACEMENT_ACTOR = '00000000-0000-4000-8000-000000000047'
/** The marker of a bank that revises an earlier import's questions in place (imports.cjs `revises`), and of the guide
 *  notes it relinks; never an Auth account. */
const REVISION_ACTOR = '00000000-0000-4000-8000-000000000048'
const SOURCE_KEY = /^[a-zA-Z0-9][a-zA-Z0-9._:-]*$/
const LETTERS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']

const BEHAVIOUR_TEST = path.join(ROOT, 'supabase/tests/official_banks.test.sql')
const SECTIONS_MODULE = path.join(ROOT, 'lib/data/official-bank-sections.ts')
const COURSES_MODULE = path.join(ROOT, 'lib/data/official-bank-courses.ts')
/** The table every bank migration loads its source into, created once before the first of them. */
const ROWS_MIGRATION = '20261106090000_official_bank_rows.sql'

/** Minimal CSV reader for the committed manifest and identity map (quoted fields, CRLF or LF). */
function readCsv(filename) {
  const text = fs.readFileSync(filename, 'utf8')
  const rows = []
  let row = []
  let field = ''
  let quoted = false
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') { field += '"'; index += 1 }
      else if (char === '"') quoted = false
      else field += char
    } else if (char === '"') quoted = true
    else if (char === ',') { row.push(field); field = '' }
    else if (char === '\n') { row.push(field.replace(/\r$/, '')); rows.push(row); row = []; field = '' }
    else field += char
  }
  if (field !== '' || row.length) { row.push(field.replace(/\r$/, '')); rows.push(row) }
  const [header, ...body] = rows
  return body.map(values => {
    assert.equal(values.length, header.length, `${path.basename(filename)}: malformed row`)
    return Object.fromEntries(header.map((name, index) => [name, values[index]]))
  })
}

function textField(value, max, label) {
  assert.equal(typeof value, 'string', `${label} must be text`)
  const length = value.trim().length
  assert.ok(length >= 1 && length <= max, `${label} must hold 1 to ${max} characters`)
  return value
}

/** One bank question as a CBT payload. Only the option letters become positions; no text is changed. */
function convertQuestion(question, label) {
  const letters = Object.keys(question.options)
  assert.ok(letters.length >= 2 && letters.length <= 8, `${label}: 2 to 8 options`)
  assert.deepEqual(letters, LETTERS.slice(0, letters.length), `${label}: options must be lettered a, b, c... in order`)
  const correctOption = letters.indexOf(question.answer)
  assert.ok(correctOption >= 0, `${label}: the answer letter must be one of the options`)
  return {
    prompt: textField(question.question, 10000, `${label} question`),
    options: letters.map(letter => textField(question.options[letter], 2000, `${label} option ${letter}`)),
    correctOption,
    section: textField(question.topic, 240, `${label} topic`),
    explanation: textField(question.explanation, 10000, `${label} explanation`),
  }
}

/** The length check (owner, 28 Nov 2026): a correct option noticeably longer than every wrong one, at least 30% and 8
 *  characters longer than the longest of them, gives the answer away by its length. Counted in characters, as written. */
const LENGTH_CHECK = { ratio: 1.3, characters: 8 }
function givesAnswerAwayByLength(payload) {
  const length = text => Array.from(text).length
  const right = length(payload.options[payload.correctOption])
  const wrong = Math.max(...payload.options.filter((_, index) => index !== payload.correctOption).map(length))
  return right >= LENGTH_CHECK.ratio * wrong && right - wrong >= LENGTH_CHECK.characters
}

/** A bank in the owner's Ready Materials format (batch 2, 28 Nov 2026): a list of questions, each {id, topic, question,
 *  options {A, B, C, D}, answer, explanation}, its topics written "N. Name". It becomes the document the other banks
 *  are: the course is the MANIFEST.csv row's, a question's number is its place in the list, the option letters are
 *  written in lower case, and a topic's number, which must be its place among the topics, is left out of its name
 *  (owner, 28 Nov 2026: the topic list numbers its topics itself). No text is changed. */
function readyMaterialsBank(questions, row) {
  assert.ok(Array.isArray(questions), `${row.file}: a list of questions`)
  const names = []
  return { course: row.course, title: null, count: questions.length, questions: questions.map((question, index) => {
    const label = `${row.course} ${question?.id}`
    assert.ok(question && typeof question === 'object', `${label}: a question`)
    assert.deepEqual(Object.keys(question).sort(), ['answer', 'explanation', 'id', 'options', 'question', 'topic'],
      `${label}: the fields of a question`)
    assert.ok(question.options && typeof question.options === 'object' && !Array.isArray(question.options), `${label}: options`)
    const letters = Object.keys(question.options)
    assert.deepEqual(letters, LETTERS.slice(0, letters.length).map(letter => letter.toUpperCase()),
      `${label}: options must be lettered A, B, C... in order`)
    assert.ok(letters.includes(question.answer), `${label}: the answer letter must be one of the options`)
    const topic = typeof question.topic === 'string' ? /^([1-9]\d*)\. (\S.*)$/.exec(question.topic) : null
    assert.ok(topic, `${label}: the topic must be written "N. Name"`)
    if (!names.includes(topic[2])) names.push(topic[2])
    assert.equal(Number(topic[1]), names.indexOf(topic[2]) + 1, `${label}: topic ${topic[1]} must be topic ${names.indexOf(topic[2]) + 1}`)
    return { number: index + 1, id: question.id, topic: topic[2], question: question.question,
      options: Object.fromEntries(letters.map(letter => [letter.toLowerCase(), question.options[letter]])),
      answer: question.answer.toLowerCase(), explanation: question.explanation }
  }) }
}

/** Every committed bank, checked byte for byte against MANIFEST.csv before any of it is read, by its file. */
function loadBanks(sourceDir = SOURCE_DIR) {
  const manifest = readCsv(path.join(sourceDir, 'MANIFEST.csv')).filter(row => row.file.endsWith('.json'))
  assert.ok(manifest.every(row => /_(Platform|Question_Bank)\.json$/.test(row.file)), 'a bank file is a platform document or a question bank')
  const committed = []
  for (const entry of fs.readdirSync(sourceDir, { recursive: true })) {
    if (String(entry).endsWith('.json')) committed.push(String(entry).split(path.sep).join('/'))
  }
  assert.deepEqual(committed.sort(), manifest.map(row => row.file).sort(), 'committed banks must be exactly the manifest\'s')
  const banks = new Map()
  for (const row of manifest) {
    const bytes = fs.readFileSync(path.join(sourceDir, row.file))
    assert.equal(bytes.length, Number(row.bytes), `${row.file}: size differs from MANIFEST.csv`)
    assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), row.sha256,
      `${row.file}: SHA-256 differs from MANIFEST.csv`)
    const source = JSON.parse(bytes.toString('utf8'))
    const bank = row.file.endsWith('_Question_Bank.json') ? readyMaterialsBank(source, row) : source
    assert.equal(bank.course, row.course, `${row.file}: course`)
    assert.ok(![...banks.values()].some(other => other.code === bank.course && other.batch === row.batch),
      `duplicate bank ${bank.course} in ${row.batch}`)
    assert.equal(bank.questions.length, Number(row.questions), `${row.file}: question count`)
    assert.equal(bank.count, bank.questions.length, `${row.file}: declared count`)
    const ids = new Set()
    const topics = []
    const questions = bank.questions.map((question, index) => {
      const label = `${bank.course} ${question.id}`
      assert.equal(question.number, index + 1, `${label}: numbers run 1..N`)
      assert.ok(typeof question.id === 'string' && !ids.has(question.id), `${label}: unique bank id`)
      ids.add(question.id)
      const sourceKey = `bank:${bank.course}:${question.id}`
      assert.ok(sourceKey.length <= 120 && SOURCE_KEY.test(sourceKey), `${label}: source key format`)
      if (!topics.includes(question.topic)) topics.push(question.topic)
      return { id: question.id, sourceKey, payload: convertQuestion(question, label) }
    })
    assert.equal(topics.length, Number(row.topics), `${row.file}: topic count`)
    banks.set(row.file, { code: bank.course, title: bank.title, file: row.file, batch: row.batch, questions, topics,
      // Its topics were numbered in the source, so they line up with the guide's topics by number and name.
      numbered: row.file.endsWith('_Question_Bank.json') })
  }
  return banks
}

/** The committed bank of a course, from the batch an import names; a course with one bank needs no batch. */
function bankFor(banks, code, batch) {
  const matches = [...banks.values()].filter(bank => bank.code === code && (batch === undefined || bank.batch === batch))
  assert.ok(matches.length <= 1, `${code}: more than one committed bank, so its import must name its batch`)
  return matches[0]
}

/** The committed audit identity map: published question to bank question, for matched and changed questions. */
function loadIdentityMap(filename = IDENTITY_MAP, approved = APPROVED_ANSWER_KEY_CHANGES) {
  return readCsv(filename).map(row => {
    assert.ok(row.match === 'matched' || row.match === 'changed', `identity map: match ${row.match}`)
    if (row.change.includes('answer-key')) {
      assert.ok(approved.includes(`${row.course}:${row.bank_id}`),
        `${row.course} ${row.bank_id}: answer-key change is not approved`)
    }
    return row
  })
}

function jsonEqual(left, right) {
  return JSON.stringify(left) === JSON.stringify(right)
}

/** The repository slug pattern: the official title in lower case, without short joining words, Roman numerals as digits. */
function slugFor(title) {
  const words = title.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean)
    .filter(word => !['to', 'of', 'for', 'in', 'and', 'the'].includes(word))
  return words.map(word => ({ i: '1', ii: '2', iii: '3' })[word] ?? word).join('-')
}

/** A new course's registry identity, catalogue link, applicability and practice settings, from the owner's list. A
 *  course whose title another course's address already has gets its code after it (`slugSuffix`: FIN-CM101, ACS213);
 *  `earlier` are the imports before it. A course with no units on the list has none. */
function newCourseShell(entry, manifest, earlier = []) {
  const official = OFFICIAL_COURSES[entry.code]
  assert.ok(official, `${entry.code}: not on the owner's official list`)
  const plain = slugFor(official.title)
  assert.equal(entry.contentKey, entry.slugSuffix ? `${plain}-${entry.slugSuffix}` : plain,
    `${entry.code}: slug must follow the repository pattern`)
  assert.ok(entry.slugSuffix === undefined || (entry.slugSuffix === entry.code.toLowerCase()
    && [...manifest.courses, ...earlier].some(row => (row.slug ?? row.contentKey) === plain)),
    `${entry.code}: only a title another course's address has takes the code after it`)
  assert.ok(![...manifest.courses, ...earlier].some(row => row.contentKey === entry.contentKey || row.slug === entry.contentKey),
    `${entry.code}: slug already used`)
  assert.ok([30, 40].includes(EXAM_MINUTES[entry.code]), `${entry.code}: exam minutes`)
  return { courseId: uuidV5(`course:${entry.contentKey}`), slug: entry.contentKey,
    shell: { contentKey: entry.contentKey, titles: [...new Set([official.catalogue ?? official.title, official.title])],
      level: official.level, semesters: official.semesters },
    course: { code: entry.code, title: official.title, level: Number(official.level.slice(0, 3)),
      semester: official.semesters[0] === 'second-semester' ? 2 : 1, units: official.units,
      examQuestions: EXAM_QUESTIONS, examMinutes: EXAM_MINUTES[entry.code] } }
}

/** A copy (imports.cjs): another course's whole bank, published on the copy's own course after the owner content rule
 *  withdrew that course's own questions, so nothing is published there before it and nothing is kept or retired. Each
 *  question keeps its source key, the bank question it is, and gets item and question ids of the course it is on. A copy
 *  with `newCourse` (ACS213) is on a course its migration creates, as a new course's bank is. */
function planCopy(entry, manifest, banks, earlier = []) {
  const { OWNER_RULE_MIGRATION, PRACTICE_RETIRED } = require('./owner-rule.cjs')
  const bank = bankFor(banks, entry.copyOf)
  assert.ok(bank, `${entry.code}: no committed bank for ${entry.copyOf}`)
  if (entry.newCourse) {
    assert.ok(!bankFor(banks, entry.code) && entry.migration > OWNER_RULE_MIGRATION, `${entry.code}: a copy on a new course`)
    const created = newCourseShell(entry, manifest, earlier)
    assert.equal(created.shell.titles.length === 1 && created.shell.titles[0], entry.catalogueTitle, `${entry.code}: catalogue title`)
    const add = bank.questions.map(question => {
      const name = `${created.courseId}|cbt_question|${question.sourceKey}`
      return { itemId: uuidV5(name), questionId: uuidV5(`question:${name}`), sourceKey: question.sourceKey,
        payload: question.payload }
    })
    const counts = { published: 0, kept: 0, retired: 0, added: add.length, bank: bank.questions.length }
    assert.deepEqual(counts, entry.expected, `${entry.code}: counts differ from ${entry.copyOf}'s bank`)
    return { ...entry, courseId: created.courseId, slug: created.slug, actor: BANK_ACTOR,
      functionName: `official_bank_${entry.code.toLowerCase().replaceAll('-', '_')}`, bank, audited: [], keep: [], retire: [],
      add, counts, title: null, changed: 0, shell: created.shell, course: created.course, withdrawn: 0 }
  }
  assert.ok(!bankFor(banks, entry.code) && !entry.newCourse, `${entry.code}: a copy has no bank or new course of its own`)
  const course = manifest.courses.find(row => row.contentKey === entry.contentKey)
  assert.ok(course, `${entry.code}: unknown repository course ${entry.contentKey}`)
  assert.ok(entry.migration > OWNER_RULE_MIGRATION && PRACTICE_RETIRED.includes(entry.contentKey),
    `${entry.code}: a copy follows the owner content rule, which withdrew the course's own questions`)
  const add = bank.questions.map(question => {
    const name = `${course.courseId}|cbt_question|${question.sourceKey}`
    return { itemId: uuidV5(name), questionId: uuidV5(`question:${name}`), sourceKey: question.sourceKey,
      payload: question.payload }
  })
  const counts = { published: 0, kept: 0, retired: 0, added: add.length, bank: bank.questions.length }
  assert.deepEqual(counts, entry.expected, `${entry.code}: counts differ from ${entry.copyOf}'s bank`)
  return { ...entry, courseId: course.courseId, slug: course.slug, actor: BANK_ACTOR,
    functionName: `official_bank_${entry.code.toLowerCase().replaceAll('-', '_')}`, bank, audited: [], keep: [], retire: [],
    add, counts, title: null, changed: 0, shell: null, course: null,
    // The course's own questions, withdrawn by the owner content rule and kept: the copy leaves them as they are.
    withdrawn: manifest.items.filter(item => item.courseId === course.courseId && item.kind === 'cbt_question').length }
}

/** A replacement (imports.cjs `replaces`): the owner's new bank for a course whose earlier import it names, which must be
 *  the course's last. Every question that import publishes is retired through the publish history (unpublished, never
 *  deleted) and the new bank is published; nothing is kept (owner, 28 Nov 2026: not both). It has an actor and a function
 *  of its own, so its history and its rollback stay apart from the import it replaces. `earlier` are the imports before it. */
function planReplacement(entry, manifest, banks, earlier) {
  const bank = bankFor(banks, entry.code, entry.batch)
  assert.ok(bank, `${entry.code}: no committed bank in ${entry.batch}`)
  assert.ok(!entry.newCourse, `${entry.code}: a replacement is on a course that already has an import`)
  const previous = earlier.filter(plan => plan.contentKey === entry.contentKey).at(-1)
  assert.ok(previous && previous.migration === entry.replaces && previous.code === entry.code && previous.bank.file !== bank.file,
    `${entry.code}: replaces ${entry.replaces}, the last import on its course, with another bank`)
  const replaced = publishedCbt(previous)
  assert.ok(replaced.every(record => record.revision === 1), `${entry.code}: every question it retires is published at revision one`)
  const add = bank.questions.map(question => {
    const name = `${previous.courseId}|cbt_question|${question.sourceKey}`
    return { itemId: uuidV5(name), questionId: uuidV5(`question:${name}`), sourceKey: question.sourceKey, payload: question.payload }
  })
  const counts = { published: replaced.length, kept: 0, retired: replaced.length, added: add.length, bank: bank.questions.length }
  assert.deepEqual(counts, entry.expected, `${entry.code}: counts differ from the banks`)
  assert.match(entry.migration, /^\d{14}_official_bank_[a-z0-9_]+\.sql$/)
  return { ...entry, courseId: previous.courseId, slug: previous.slug, actor: REPLACEMENT_ACTOR,
    functionName: entry.migration.slice(15, -4), bank, audited: replaced.map(record => ({ itemId: record.itemId })), keep: [],
    retire: replaced.map(record => record.itemId), add, counts, title: null, changed: 0, shell: null, course: null }
}

/** A revision (imports.cjs `revises`): the owner's new file of a bank an import published, whose questions keep their
 *  ids (owner, 28 Nov 2026). Every question of that import stays the item it published, which must be the course's last
 *  import; one whose payload changed (reordered or reworded options, a new explanation, a topic the entry's `topics`
 *  renames, a question text the entry's `prompts` lists) gets a revision two, approved and published, and the rest stay at
 *  revision one. A question with a new id is added. Nothing is retired, so past attempts, bookmarks and reports stay
 *  attached. It has an actor and a function of its own, so its history and its rollback stay apart from the import it
 *  revises. `earlier` are the imports before it. */
function planRevision(entry, manifest, banks, earlier) {
  const bank = bankFor(banks, entry.code, entry.batch)
  assert.ok(bank, `${entry.code}: no committed bank in ${entry.batch}`)
  assert.ok(!entry.newCourse && !entry.replaces, `${entry.code}: a revision is on a course that already has an import`)
  const previous = earlier.filter(plan => plan.contentKey === entry.contentKey).at(-1)
  assert.ok(previous && previous.migration === entry.revises && previous.code === entry.code && previous.bank.file !== bank.file,
    `${entry.code}: revises ${entry.revises}, the last import on its course, with another file of the bank`)
  const live = publishedCbt(previous)
  assert.ok(live.every(record => record.revision === 1), `${entry.code}: every question it revises is published at revision one`)
  const bySourceKey = new Map(live.map(record => [record.sourceKey, record]))
  // Every question it publishes stays, in the same order; a new one may come anywhere.
  assert.deepEqual(bank.questions.map(question => question.sourceKey).filter(key => bySourceKey.has(key)),
    live.map(record => record.sourceKey), `${entry.code}: every question it revises, in the same order`)
  const topics = entry.topics ?? {}
  const prompts = entry.prompts ?? []
  const explanations = []
  const keep = [], add = []
  for (const question of bank.questions) {
    const record = bySourceKey.get(question.sourceKey)
    const label = `${entry.code} ${question.id}`
    if (!record) {
      const name = `${previous.courseId}|cbt_question|${question.sourceKey}`
      add.push({ itemId: uuidV5(name), questionId: uuidV5(`question:${name}`), sourceKey: question.sourceKey, payload: question.payload })
      continue
    }
    assert.equal(question.payload.prompt === record.payload.prompt, !prompts.includes(question.id),
      `${label}: the question is unchanged, or is one the entry's prompts list`)
    assert.equal(question.payload.options.length, record.payload.options.length, `${label}: as many options`)
    assert.equal(question.payload.section, topics[record.payload.section] ?? record.payload.section, `${label}: its topic`)
    if (question.payload.explanation !== record.payload.explanation) explanations.push(question.id)
    const revise = !jsonEqual(record.payload, question.payload)
    keep.push({ itemId: record.itemId, questionId: record.questionId, sourceKey: record.sourceKey, bankId: question.id,
      revise, revision: revise ? 2 : 1, payload: question.payload })
  }
  const changed = keep.filter(row => row.revise).length
  const counts = { published: live.length, kept: keep.length, revised: changed, retired: 0, added: add.length,
    bank: bank.questions.length }
  assert.deepEqual(counts, entry.expected, `${entry.code}: counts differ from the banks`)
  assert.match(entry.migration, /^\d{14}_official_bank_[a-z0-9_]+_revision\.sql$/)
  return { ...entry, courseId: previous.courseId, slug: previous.slug, actor: REVISION_ACTOR, keptActor: previous.actor,
    functionName: entry.migration.slice(15, -4), bank, audited: live.map(record => ({ itemId: record.itemId })), keep,
    retire: [], add, counts, title: null, changed, explanations, shell: null, course: null }
}

/** One course's import: the audited published set, what is kept (and revised), retired and added. `earlier` are the
 *  imports before it, which a replacement and a revision read. */
function planImport(entry, manifest, banks, identity, earlier = []) {
  if (entry.copyOf) return planCopy(entry, manifest, banks, earlier)
  if (entry.replaces) return planReplacement(entry, manifest, banks, earlier)
  if (entry.revises) return planRevision(entry, manifest, banks, earlier)
  const { OWNER_RULE_MIGRATION, PRACTICE_RETIRED } = require('./owner-rule.cjs')
  const bank = bankFor(banks, entry.code, entry.batch)
  assert.ok(bank, `${entry.code}: no committed bank`)
  const created = entry.newCourse ? newCourseShell(entry, manifest, earlier) : null
  const course = created ?? manifest.courses.find(row => row.contentKey === entry.contentKey)
  assert.ok(course, `${entry.code}: unknown repository course ${entry.contentKey}`)
  // After the owner content rule, a course whose own questions it withdrew publishes none (LAG-BUA221 on
  // consumer-behaviour): the bank is published beside them, and they stay withdrawn.
  const onWithdrawn = !created && entry.migration > OWNER_RULE_MIGRATION && PRACTICE_RETIRED.includes(entry.contentKey)
  const published = onWithdrawn ? []
    : manifest.items.filter(item => item.courseId === course.courseId && item.kind === 'cbt_question')
  const bySourceKey = new Map(published.map(item => [item.sourceKey, item]))
  const byBankId = new Map(bank.questions.map(question => [question.id, question]))
  const used = new Set()
  const kept = new Map()
  const keep = identity.filter(row => row.course === entry.code).map(row => {
    const item = bySourceKey.get(row.published_source_key)
    assert.ok(item, `${entry.code} ${row.published_source_key}: not a published question`)
    assert.equal(item.questionId, row.published_question_id, `${entry.code} ${row.published_source_key}: question id`)
    const question = byBankId.get(row.bank_id)
    assert.ok(question, `${entry.code} ${row.bank_id}: not in the bank`)
    assert.ok(!used.has(row.bank_id) && !kept.has(item.itemId), `${entry.code} ${row.bank_id}: mapped twice`)
    used.add(row.bank_id)
    kept.set(item.itemId, question.id)
    const revise = !jsonEqual(item.payload, question.payload)
    return { itemId: item.itemId, questionId: item.questionId, sourceKey: item.sourceKey, bankId: question.id,
      revise, revision: revise ? 2 : 1, payload: question.payload }
  })
  const retire = published.filter(item => !kept.has(item.itemId)).map(item => item.itemId)
  const add = bank.questions.filter(question => !used.has(question.id)).map(question => {
    const name = `${course.courseId}|cbt_question|${question.sourceKey}`
    return { itemId: uuidV5(name), questionId: uuidV5(`question:${name}`), sourceKey: question.sourceKey,
      payload: question.payload }
  })
  const counts = { published: published.length, kept: keep.length, retired: retire.length, added: add.length,
    bank: bank.questions.length }
  assert.deepEqual(counts, entry.expected, `${entry.code}: counts differ from the audit`)
  assert.equal(counts.kept + counts.added, counts.bank)
  const functionName = `official_bank_${entry.code.toLowerCase().replaceAll('-', '_')}`
  // The owner's official title replaces a catalogue title that differs from it; the bank document's title is not used.
  const official = OFFICIAL_COURSES[entry.code]
  const title = official?.catalogue ? { catalogue: official.catalogue, bank: textField(official.title, 240, `${entry.code} title`) }
    : null
  return { ...entry, courseId: course.courseId, slug: course.slug, actor: BANK_ACTOR, functionName, bank, audited: published,
    keep, retire, add, counts, title, changed: keep.filter(row => row.revise).length,
    shell: created?.shell ?? null, course: created?.course ?? null, ...(onWithdrawn ? { onWithdrawn } : {}) }
}

// Migrations every bank must follow, whatever they contain: the seed and its corrections.
const MUST_PRECEDE_BANKS = ['20261002130000_repository_content_seed.sql',
  ...new Set(require('./corrections.cjs').CORRECTIONS.map(correction => correction.migration))]

/** Whether a migration writes CBT questions: an insert, update or delete on a managed-content table in a statement
 *  that names the cbt_question kind. Reads that filter on it (the published read excludes CBT rows) do not count. */
function writesCbtQuestions(sql) {
  return sql.split(';').some(statement => /'cbt_question'/.test(statement)
    && /\b(insert\s+into|update|delete\s+from)\s+public\.managed_content_(items|revisions|reviews|publications)\b/i.test(statement))
}

/** Every configured import, checked for identity collisions with the seed and with each other. `plans` are the imports
 *  the owner content rule was written against; `copies` publish a bank of `plans` again on another course after it;
 *  `later` are the imports after the copies (Ready Materials batch 2): new courses, and replacements of a course's
 *  earlier import. */
function buildImports(manifest) {
  const { OWNER_RULE_MIGRATION } = require('./owner-rule.cjs')
  const banks = loadBanks()
  const identity = loadIdentityMap()
  const all = []
  for (const entry of IMPORTS) all.push(planImport(entry, manifest, banks, identity, all))
  const migrations = new Set(all.map(plan => plan.migration))
  assert.equal(migrations.size, all.length, 'one migration per import')
  // One import per course, but for a replacement or a revision of the course's last import (planReplacement and
  // planRevision check which).
  const firsts = all.filter(plan => !plan.replaces && !plan.revises)
  assert.equal(new Set(firsts.map(plan => plan.courseId)).size, firsts.length, 'one import per course')
  assert.equal(new Set(all.map(plan => plan.functionName)).size, all.length, 'one function per import')
  // Every question an import adds has a source key no other item on its course has.
  const sourceKeys = new Set(manifest.items.map(item => `${item.courseId}|${item.sourceKey}`))
  for (const plan of all) {
    for (const row of plan.add) {
      const key = `${plan.courseId}|${row.sourceKey}`
      assert.ok(!sourceKeys.has(key), `${plan.code} ${row.sourceKey}: a source key already on its course`)
      sourceKeys.add(key)
    }
  }
  // Every question a course has ever had, published or not: the seed's and each import's, which nothing deletes.
  for (const plan of all) {
    plan.courseItems = manifest.items.filter(item => item.courseId === plan.courseId && item.kind === 'cbt_question').length
      + all.filter(other => other.courseId === plan.courseId).reduce((sum, other) => sum + other.add.length, 0)
  }
  // The banks reconcile each course's CBT questions against everything before them: the seed, its corrections and any
  // other migration that writes CBT questions must sort before every bank, and no migration after the first bank may
  // write a CBT question. Migrations that write other content (overviews, notes, theory) may follow the banks.
  const directory = path.join(ROOT, 'supabase/migrations')
  const others = fs.readdirSync(directory).filter(name => name.endsWith('.sql') && !migrations.has(name))
  const firstBank = [...migrations].sort()[0]
  for (const plan of all) assert.match(plan.migration, /^\d{14}_official_bank_[a-z0-9_]+\.sql$/)
  for (const name of others) {
    const writes = writesCbtQuestions(fs.readFileSync(path.join(directory, name), 'utf8'))
    if (firstBank !== undefined && (writes || MUST_PRECEDE_BANKS.includes(name))) {
      assert.ok(name < firstBank, `${name} writes CBT questions, so it must sort before the official banks`)
    }
    if (firstBank !== undefined && name > firstBank) {
      assert.ok(!writes, `${name} sorts after the official banks, so it must not write CBT questions`)
    }
  }
  const itemIds = new Set(manifest.items.map(item => item.itemId))
  const questionIds = new Set(manifest.items.map(item => item.questionId).filter(Boolean))
  for (const plan of all) {
    for (const row of plan.add) {
      assert.ok(!itemIds.has(row.itemId) && !questionIds.has(row.questionId), `${row.sourceKey}: identity collision`)
      itemIds.add(row.itemId)
      questionIds.add(row.questionId)
    }
  }
  const plans = all.filter(plan => !plan.copyOf && plan.migration < OWNER_RULE_MIGRATION)
  // The copies on courses the owner content rule emptied; a copy on a course of its own (ACS213) is a later import.
  const copies = all.filter(plan => plan.copyOf && !plan.shell)
  const later = all.filter(plan => (!plan.copyOf || plan.shell) && plan.migration > OWNER_RULE_MIGRATION)
  assert.ok(copies.every(copy => copy.migration > OWNER_RULE_MIGRATION) && later.every(plan => copies.every(copy =>
    plan.migration > copy.migration)), 'the copies follow the owner content rule, and the later imports follow the copies')
  assert.ok(plans.every(plan => !plan.replaces && !plan.revises), 'a replacement or a revision follows the owner content rule')
  for (const copy of all.filter(plan => plan.copyOf)) {
    // A copy is its source's published bank exactly: every question, in the same order, under the same source key.
    const source = plans.find(plan => plan.code === copy.copyOf)
    assert.ok(source && source.courseId !== copy.courseId, `${copy.code}: ${copy.copyOf} is an import on another course`)
    assert.deepEqual(copy.add.map(row => [row.sourceKey, row.payload]),
      publishedCbt(source).map(record => [record.sourceKey, record.payload]), `${copy.code}: not ${copy.copyOf}'s bank`)
  }
  return { banks, plans, copies, later }
}

function jsonLiteral(value, tag) {
  const serialized = JSON.stringify(value)
  assert.ok(!serialized.includes(`$${tag}$`), `bank content contains SQL delimiter ${tag}`)
  return `$${tag}$${serialized}$${tag}$::jsonb`
}

/** The bank's list parts, stored one element per row and reassembled in order by the import function. */
const BANK_PARTS = ['audited', 'keep', 'retire', 'add']
/** Largest INSERT the migration emits. The Supabase CLI splits a migration into statements in time that grows with the
 *  square of a statement's length (a 1.5 MB statement took over 10 minutes), so the bank goes in as small statements. */
const STATEMENT_CHARS = 8000

/** The bank's rows as INSERT statements of at most STATEMENT_CHARS (one oversized row stands alone). */
function bankRowStatements(functionName, rows) {
  const head = 'insert into private.official_bank_rows (bank, part, ordinal, value) values'
  const statements = []
  let values = []
  let length = head.length
  for (const [part, ordinal, value] of rows) {
    const tuple = `  ('${functionName}', '${part}', ${ordinal}, ${jsonLiteral(value, 'official_bank_source')})`
    if (values.length && length + tuple.length + 2 > STATEMENT_CHARS) {
      statements.push(`${head}\n${values.join(',\n')};`)
      values = []
      length = head.length
    }
    values.push(tuple)
    length += tuple.length + 2
  }
  if (values.length) statements.push(`${head}\n${values.join(',\n')};`)
  return statements.join('\n')
}

const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five']

/** The study guide imports' state as the owner content rule last defined it, with a guide item whose current revision one
 *  of `actors` wrote (a later layer's revision its rollback left in the history, while the item is approved at revision
 *  one again) taken as history, not someone's edit. Only that condition changes. */
function studyGuideStateWithLater(actors) {
  const { studyGuideStateSql } = require('./owner-rule.cjs')
  const from = 'v_item.current_revision <> 1 or v_item.approved_revision is distinct from 1 or'
  const authors = actors.length === 1 ? `= '${actors[0]}'` : `in (${actors.map(actor => `'${actor}'`).join(', ')})`
  const to = `(v_item.current_revision <> 1 and not exists (select 1 from public.managed_content_revisions g
         where g.item_id = v_item.id and g.revision = v_item.current_revision and g.authored_by ${authors}))
       or v_item.approved_revision is distinct from 1 or`
  const state = studyGuideStateSql()
  assert.equal(state.split(from).length, 2, `study_guide_state: "${from}" once`)
  return state.replace(from, to)
}

/** Where the guide notes a relink moves stand (plan.relink, generate.cjs): from its base revision (`from`, one unless an
 *  earlier relink published another) to the next. With `laterActors`, a later import's revision of these notes that its
 *  rollback left in the history is taken as history too, so the function is defined again (`create`). */
function relinkNotesSql(plan, { create = 'create function', laterActors = [] } = {}) {
  const fn = `private.${plan.functionName}`
  const base = plan.relink.from ?? 1, next = base + 1
  const later = laterActors.length > 0
  const authors = laterActors.length === 1 ? `= '${laterActors[0]}'` : `in (${laterActors.map(actor => `'${actor}'`).join(', ')})`
  return `-- Where the study guide notes this import relinks stand: 'before' (each is the guide's note, approved and published at
-- revision ${WORDS[base]}, the text this import read), 'after' (each publishes this import's revision ${WORDS[next]}: revision ${WORDS[base]} with its
-- practice buttons on the new bank's topics) or 'other'. Revision ${WORDS[next]} left in the history by a rollback is not an edit${
  later ? `,\n-- nor is a later import's revision of the notes that its own rollback left there` : ''}.
${create} ${fn}_notes(p_bank jsonb) returns text
language sql stable security invoker set search_path = '' as $relink$
  select case
    when bool_and(coalesce(n.base and n.published = ${base} and n.approved = ${base} and (n.current = ${base} or (n.current = ${next} and n.relinked)${
      later ? `\n        or (n.current > ${next} and n.relinked and n.later)` : ''}), false))
      then 'before'
    when bool_and(coalesce(n.base and n.published = ${next} and n.approved = ${next} and ${
      later ? `(n.current = ${next} or (n.current > ${next} and n.later))` : `n.current = ${next}`} and n.relinked, false)) then 'after'
    else 'other' end
  from (select i.published_revision published, i.approved_revision approved, i.current_revision current,
      i.id is not null and r1.item_id is not null base,
      r2.authored_by = (p_bank->>'actor')::uuid and r2.payload = r1.payload || jsonb_build_object('practice', e.value->'practice') relinked${
      later ? `,\n      exists (select 1 from public.managed_content_revisions c where c.item_id = i.id and c.revision = i.current_revision\n        and c.authored_by ${authors}) later` : ''}
    from jsonb_array_elements(p_bank->'relink') e
    left join public.managed_content_items i on i.id = (e.value->>'itemId')::uuid and i.course_id = (p_bank->>'courseId')::uuid
      and i.kind = 'note' and i.created_by = (p_bank->>'guideActor')::uuid
    left join public.managed_content_revisions r1 on r1.item_id = i.id and r1.revision = ${base} and md5(r1.payload::text) = e.value->>'md5'
    left join public.managed_content_revisions r2 on r2.item_id = i.id and r2.revision = ${next}) n
$relink$;
`
}

/** A relink's functions (plan.relink, generate.cjs): where the guide notes it relinks stand; an earlier relink of the same
 *  notes (relink.earlier) defined again, so this import's rolled-back revision is history to it; and the study guide
 *  imports' state with every relink's rolled-back revision taken as history (relink.actors). */
function relinkFunctionsSql(plan) {
  const { earlier, actors } = plan.relink
  return `${relinkNotesSql(plan)}
${earlier ? `-- The earlier relink of these notes (${earlier.migration}), defined again so that this import's revision ${
  WORDS[(plan.relink.from ?? 1) + 1]} of a note,
-- which a rollback of this import leaves in the history, is not taken for an edit. Nothing else in it changes.
${relinkNotesSql(earlier, { create: 'create or replace function', laterActors: [plan.actor] })}
` : ''}-- The study guide imports' state, as ${require('./owner-rule.cjs').OWNER_RULE_MIGRATION} last defined it, with a revision ${
  earlier ? `of these notes that a\n-- relink's rollback left in the history (${actors.length} relinks) taken as history, not someone's edit.`
    : `two of these notes\n-- that a rollback left in the history taken as history, not someone's edit.`}
${studyGuideStateWithLater(actors ?? [plan.actor])}`
}

/** The generated forward migration for one course. */
function migrationSql(plan, seedActor) {
  const relink = plan.relink ?? null
  const base = relink?.from ?? 1, next = base + 1
  const data = {
    code: plan.code, courseId: plan.courseId, seedActor, actor: plan.actor, bankCount: plan.counts.bank,
    ...(plan.keptActor ? { keptActor: plan.keptActor } : {}),
    ...(plan.title ? { title: plan.title } : {}),
    ...(plan.shell ? { shell: plan.shell } : {}),
    ...(relink ? { guideActor: relink.guideActor,
      relink: relink.notes.map(note => ({ itemId: note.itemId, md5: note.md5, practice: note.practice })) } : {}),
    audited: plan.audited.map(item => item.itemId),
    keep: plan.keep.map(row => ({ itemId: row.itemId, revise: row.revise, payload: row.payload })),
    retire: plan.retire,
    add: plan.add.map(row => ({ itemId: row.itemId, questionId: row.questionId, sourceKey: row.sourceKey,
      payload: row.payload })),
  }
  // The summary row: the bank's scalars, and how many rows each list has, so a missing row is refused.
  const summary = { ...Object.fromEntries(Object.entries(data).filter(([key]) => !BANK_PARTS.includes(key))),
    rows: Object.fromEntries(BANK_PARTS.map(part => [part, data[part].length])) }
  const rows = [['bank', 0, summary],
    ...BANK_PARTS.flatMap(part => data[part].map((value, index) => [part, index + 1, value]))]
  const fn = `private.${plan.functionName}`
  return `-- supabase/migrations/${plan.migration}
-- GENERATED by scripts/managed-content/generate.cjs from the official ${plan.copyOf ?? plan.code} bank${
  plan.copyOf ? `, as ${plan.code}'s copy` : ''}
-- (scripts/managed-content/official-banks/${path.posix.join('source', plan.bank.file)}). Do not edit by hand.
${plan.copyOf ? `-- ${plan.code} is ${plan.copyOf} under another code: correct that source file, never this copy alone.
` : ''}${plan.replaces ? `-- It replaces the bank ${plan.replaces} published: none of those questions is kept (owner, 28 Nov 2026).
` : ''}${plan.revises ? `-- It revises the questions ${plan.revises} published, in place: each keeps its item and question id, and one
-- whose text changed gets a revision two (owner, 28 Nov 2026).
` : ''}${plan.onWithdrawn ? `-- ${plan.slug}'s own questions, which the owner content rule withdrew, stay withdrawn: this bank is published beside them.
` : ''}-- ${plan.counts.published} published before: ${plan.counts.kept} kept (${plan.changed} with a new revision), ${plan.counts.retired} retired
-- (unpublished, never deleted); ${plan.counts.added} added; ${plan.counts.bank} published after.
-- ${fn}('apply') runs in one statement, so it applies everything or nothing. It refuses unless the course's published
-- questions are exactly the audited set, does nothing when they are already the bank set, and checks the final count.
-- ${fn}('rollback') republishes the audited set through the same publish history; nothing is deleted.
${relink ? `-- It also relinks the course's ${relink.notes.length} study guide notes (${relink.guide}): each publishes revision ${WORDS[next]}, its revision ${WORDS[base]}
-- with its practice buttons on the new bank's topics, and a rollback publishes revision ${WORDS[base]} again, so the bank and the
-- buttons change together.
` : ''}
-- The bank's source, one list element per row, kept for ${fn} in private.official_bank_rows
-- (created by ${ROWS_MIGRATION}). Written in small statements: the migration runner takes far
-- longer over one very long statement.
${bankRowStatements(plan.functionName, rows)}

${relink ? `${relinkFunctionsSql(plan)}
` : ''}create function ${fn}(p_action text)
returns text language plpgsql security invoker set search_path = '' as $official_bank$
declare
  -- The bank as one document, rebuilt from its rows; refused before anything is read or written if a row is missing.
  v_bank jsonb := private.official_bank_source('${plan.functionName}', '${plan.code}');
  v_course uuid := (v_bank->>'courseId')::uuid;
  v_actor uuid := (v_bank->>'actor')::uuid;
${plan.keptActor ? `  -- The questions it revises were created by the import it revises.
  v_seed_actor uuid := (v_bank->>'keptActor')::uuid;` : `  v_seed_actor uuid := (v_bank->>'seedActor')::uuid;`}
  v_audited jsonb;
  v_final jsonb;
  v_live jsonb;
  v_row jsonb;
  v_id uuid;
  v_item public.managed_content_items%rowtype;
${plan.shell ? '  v_catalogue uuid;\n' : ''}${relink ? '  v_note jsonb;\n  v_payload jsonb;\n  v_notes text;\n' : ''}begin
  if p_action is null or p_action not in ('apply', 'rollback') then
    raise exception 'Official bank %: unknown action %', v_bank->>'code', p_action;
  end if;
  -- Every CBT question of the course, locked in one order before anything is read or written.
  perform 1 from public.managed_content_items
    where course_id = v_course and kind = 'cbt_question' order by id for update;
${relink ? `  -- And the guide notes it relinks.
  perform 1 from public.managed_content_items
    where id in (select (value->>'itemId')::uuid from jsonb_array_elements(v_bank->'relink')) order by id for update;
` : ''}${plan.shell ? `  -- A new course, once: its repository identity and the link from its catalogue course, which must already apply at the
  -- official level and semesters. A rerun finds them in place; anything else is refused.
  if p_action = 'apply' then
    insert into public.courses (id, content_key, is_shared)
      values (v_course, v_bank->'shell'->>'contentKey', null) on conflict do nothing;
    if not exists (select 1 from public.courses where id = v_course and content_key = v_bank->'shell'->>'contentKey') then
      raise exception 'Official bank %: the repository identity is not this course''s', v_bank->>'code';
    end if;
    update public.institutional_courses set repository_course_id = v_course
      where course_code = v_bank->>'code' and repository_course_id is null
        and display_title in (select jsonb_array_elements_text(v_bank->'shell'->'titles'));
    select id into v_catalogue from public.institutional_courses
      where course_code = v_bank->>'code' and repository_course_id = v_course;
    if v_catalogue is null or (select count(*) from public.institutional_courses where course_code = v_bank->>'code') <> 1 then
      raise exception 'Official bank %: the catalogue course is not linked exactly once', v_bank->>'code';
    end if;
    -- Which students see the course stays the catalogue's: the import never adds or removes applicability rows.
    -- It refuses a catalogue course that does not already apply at the official level in every official semester.
    if exists (select 1 from jsonb_array_elements_text(v_bank->'shell'->'semesters') s(key)
        where not exists (select 1 from public.course_applicability a
          join public.academic_levels l on l.id = a.academic_level_id
          join public.academic_periods p on p.id = a.academic_period_id
          where a.institutional_course_id = v_catalogue and l.key = v_bank->'shell'->>'level' and p.key = s.key)) then
      raise exception 'Official bank %: the catalogue course does not apply at the official level in every official semester',
        v_bank->>'code';
    end if;
  end if;
` : ''}${plan.title ? `  -- The owner's official title replaces the catalogue's (apply) or the catalogue's comes back (rollback), in this statement.
  if v_bank ? 'title' then
    update public.institutional_courses set display_title = case when p_action = 'apply'
        then v_bank->'title'->>'bank' else v_bank->'title'->>'catalogue' end
      where repository_course_id = v_course and course_code = v_bank->>'code'
        and display_title = case when p_action = 'apply' then v_bank->'title'->>'catalogue' else v_bank->'title'->>'bank' end;
    if not exists (select 1 from public.institutional_courses where repository_course_id = v_course
        and course_code = v_bank->>'code' and display_title = case when p_action = 'apply'
          then v_bank->'title'->>'bank' else v_bank->'title'->>'catalogue' end) then
      raise exception 'Official bank %: the catalogue title is not the audited one', v_bank->>'code';
    end if;
  end if;
` : ''}  select coalesce(jsonb_object_agg(value, 1), '{}') into v_audited from jsonb_array_elements_text(v_bank->'audited');
  select coalesce(jsonb_object_agg(k.value->>'itemId', case when (k.value->>'revise')::boolean then 2 else 1 end), '{}')
    || coalesce((select jsonb_object_agg(a.value->>'itemId', 1) from jsonb_array_elements(v_bank->'add') a), '{}')
    into v_final from jsonb_array_elements(v_bank->'keep') k;
  select coalesce(jsonb_object_agg(id::text, published_revision), '{}') into v_live from public.managed_content_items
    where course_id = v_course and kind = 'cbt_question' and published_revision is not null;
${relink ? `  v_notes := ${fn}_notes(v_bank);
` : ''}
  if p_action = 'apply' then
    if v_live = v_final${relink ? " and v_notes = 'after'" : ''} then
      return 'unchanged';
    end if;
    if v_live <> v_audited then
      raise exception 'Official bank %: the published questions are not the audited set', v_bank->>'code';
    end if;
${relink ? `    if v_notes <> 'before' then
      raise exception 'Official bank %: the study guide notes are not the ones this import relinks', v_bank->>'code';
    end if;
` : ''}
    -- Kept questions keep their item and question id; a different bank payload becomes the next revision.
    for v_row in select value from jsonb_array_elements(v_bank->'keep') where (value->>'revise')::boolean loop
      select * into v_item from public.managed_content_items where id = (v_row->>'itemId')::uuid;
      if v_item.created_by is distinct from v_seed_actor then
        raise exception 'Official bank %: % is not a migration-owned question', v_bank->>'code', v_item.id;
      end if;
      if exists (select 1 from public.managed_content_revisions where item_id = v_item.id and revision = 2) then
        if not exists (select 1 from public.managed_content_revisions where item_id = v_item.id and revision = 2
            and payload = v_row->'payload' and authored_by = v_actor) or v_item.current_revision <> 2 then
          raise exception 'Official bank %: % has another revision two', v_bank->>'code', v_item.id;
        end if;
      else
        if v_item.current_revision <> 1 then
          raise exception 'Official bank %: % has an unpublished edit', v_bank->>'code', v_item.id;
        end if;
        perform private.assert_managed_payload('cbt_question', v_row->'payload');
        insert into public.managed_content_revisions (item_id, revision, payload, authored_by)
          values (v_item.id, 2, v_row->'payload', v_actor);
        update public.managed_content_items set current_revision = 2, lock_version = lock_version + 1,
          updated_at = now() where id = v_item.id returning * into v_item;
      end if;
      if v_item.approved_revision is distinct from 2 then
        insert into public.managed_content_reviews (item_id, revision, parent_revision, decision, reviewed_by, lock_version)
          values (v_item.id, 2, null, 'approved', v_actor, v_item.lock_version + 1);
        update public.managed_content_items set approved_revision = 2, lock_version = lock_version + 1,
          updated_at = now() where id = v_item.id returning * into v_item;
      end if;
      insert into public.managed_content_publications (item_id, lock_version, action, revision, parent_revision,
          previous_revision, previous_parent_revision, acted_by)
        values (v_item.id, v_item.lock_version + 1, 'publish', 2, null, v_item.published_revision, null, v_actor);
      update public.managed_content_items set published_revision = 2, lock_version = lock_version + 1,
        updated_at = now() where id = v_item.id;
    end loop;

    -- Retired questions are unpublished, never deleted: past attempts and reports keep their pinned revision.
    for v_id in select value::uuid from jsonb_array_elements_text(v_bank->'retire') loop
      select * into v_item from public.managed_content_items where id = v_id;
      insert into public.managed_content_publications (item_id, lock_version, action, previous_revision, acted_by)
        values (v_id, v_item.lock_version + 1, 'unpublish', v_item.published_revision, v_actor);
      update public.managed_content_items set published_revision = null, lock_version = lock_version + 1,
        updated_at = now() where id = v_id;
    end loop;

    -- New questions: created, approved and published at revision one, or republished after a rollback.
    for v_row in select value from jsonb_array_elements(v_bank->'add') loop
      select * into v_item from public.managed_content_items where id = (v_row->>'itemId')::uuid for update;
      if found then
        if v_item.created_by is distinct from v_actor or v_item.course_id is distinct from v_course or
           v_item.kind is distinct from 'cbt_question' or v_item.question_id is distinct from (v_row->>'questionId')::uuid or
           v_item.source_key is distinct from v_row->>'sourceKey' or v_item.approved_revision is distinct from 1 or
           not exists (select 1 from public.managed_content_revisions r where r.item_id = v_item.id and r.revision = 1
             and r.payload = v_row->'payload' and r.authored_by = v_actor) then
          raise exception 'Official bank %: % is not the same migration-owned question', v_bank->>'code', v_item.id;
        end if;
        insert into public.managed_content_publications (item_id, lock_version, action, revision,
            previous_revision, acted_by)
          values (v_item.id, v_item.lock_version + 1, 'publish', 1, v_item.published_revision, v_actor);
        update public.managed_content_items set published_revision = 1, lock_version = lock_version + 1,
          updated_at = now() where id = v_item.id;
        continue;
      end if;
      perform private.assert_managed_payload('cbt_question', v_row->'payload');
      insert into public.managed_content_items (id, course_id, kind, question_id, source_key, parent_item_id,
          current_revision, approved_revision, published_revision, published_parent_revision, lock_version, created_by)
        values ((v_row->>'itemId')::uuid, v_course, 'cbt_question', (v_row->>'questionId')::uuid,
          v_row->>'sourceKey', null, 1, 1, 1, null, 3, v_actor);
      insert into public.managed_content_revisions (item_id, revision, payload, authored_by)
        values ((v_row->>'itemId')::uuid, 1, v_row->'payload', v_actor);
      insert into public.managed_content_reviews (item_id, revision, parent_revision, decision, reviewed_by, lock_version)
        values ((v_row->>'itemId')::uuid, 1, null, 'approved', v_actor, 2);
      insert into public.managed_content_publications (item_id, lock_version, action, revision, parent_revision, acted_by)
        values ((v_row->>'itemId')::uuid, 3, 'publish', 1, null, v_actor);
    end loop;
${relink ? `
    -- The guide notes: revision ${WORDS[next]} is revision ${WORDS[base]} with its practice buttons on the new bank's topics, written once and
    -- found in the history after a rollback; it is approved and published as the bank's questions are.
    for v_note in select value from jsonb_array_elements(v_bank->'relink') loop
      select * into v_item from public.managed_content_items where id = (v_note->>'itemId')::uuid;
      if v_item.current_revision = ${base} then
        select r.payload || jsonb_build_object('practice', v_note->'practice') into v_payload
          from public.managed_content_revisions r where r.item_id = v_item.id and r.revision = ${base};
        perform private.assert_managed_payload('note', v_payload);
        insert into public.managed_content_revisions (item_id, revision, payload, authored_by)
          values (v_item.id, ${next}, v_payload, v_actor);
        update public.managed_content_items set current_revision = ${next}, lock_version = lock_version + 1,
          updated_at = now() where id = v_item.id returning * into v_item;
      end if;
      insert into public.managed_content_reviews (item_id, revision, parent_revision, decision, reviewed_by, lock_version)
        values (v_item.id, ${next}, null, 'approved', v_actor, v_item.lock_version + 1);
      update public.managed_content_items set approved_revision = ${next}, lock_version = lock_version + 1,
        updated_at = now() where id = v_item.id returning * into v_item;
      insert into public.managed_content_publications (item_id, lock_version, action, revision, parent_revision,
          previous_revision, previous_parent_revision, acted_by)
        values (v_item.id, v_item.lock_version + 1, 'publish', ${next}, null, v_item.published_revision, null, v_actor);
      update public.managed_content_items set published_revision = ${next}, lock_version = lock_version + 1,
        updated_at = now() where id = v_item.id;
    end loop;
` : ''}
    select coalesce(jsonb_object_agg(id::text, published_revision), '{}') into v_live from public.managed_content_items
      where course_id = v_course and kind = 'cbt_question' and published_revision is not null;
    if v_live <> v_final or (select count(*) from jsonb_object_keys(v_live)) <> (v_bank->>'bankCount')::integer then
      raise exception 'Official bank %: the final published count is not the bank count', v_bank->>'code';
    end if;
${relink ? `    if ${fn}_notes(v_bank) <> 'after' then
      raise exception 'Official bank %: the study guide notes did not reach their revision two', v_bank->>'code';
    end if;
` : ''}    return 'applied';
  end if;

  -- Rollback: publication is a pointer, so the audited set is republished through the same history.
  if v_live = v_audited${relink ? " and v_notes = 'before'" : ''} then
    return 'unchanged';
  end if;
  if v_live <> v_final then
    raise exception 'Official bank %: the published questions are not the imported set', v_bank->>'code';
  end if;${relink ? `
  if v_notes <> 'after' then
    raise exception 'Official bank %: the study guide notes are not the ones this import published', v_bank->>'code';
  end if;` : ''}
  for v_row in select value from jsonb_array_elements(v_bank->'keep') where (value->>'revise')::boolean loop
    select * into v_item from public.managed_content_items where id = (v_row->>'itemId')::uuid;
    insert into public.managed_content_reviews (item_id, revision, parent_revision, decision, reviewed_by, lock_version)
      values (v_item.id, 1, null, 'approved', v_actor, v_item.lock_version + 1);
    insert into public.managed_content_publications (item_id, lock_version, action, revision, parent_revision,
        previous_revision, previous_parent_revision, acted_by)
      values (v_item.id, v_item.lock_version + 2, 'publish', 1, null, v_item.published_revision, null, v_actor);
    update public.managed_content_items set approved_revision = 1, published_revision = 1,
      lock_version = lock_version + 2, updated_at = now() where id = v_item.id;
  end loop;
  for v_id in select value::uuid from jsonb_array_elements_text(v_bank->'retire') loop
    select * into v_item from public.managed_content_items where id = v_id;
    if v_item.approved_revision is distinct from 1 then
      raise exception 'Official bank %: % is no longer approved at revision one', v_bank->>'code', v_id;
    end if;
    insert into public.managed_content_publications (item_id, lock_version, action, revision, acted_by)
      values (v_id, v_item.lock_version + 1, 'publish', 1, v_actor);
    update public.managed_content_items set published_revision = 1, lock_version = lock_version + 1,
      updated_at = now() where id = v_id;
  end loop;
  for v_row in select value from jsonb_array_elements(v_bank->'add') loop
    select * into v_item from public.managed_content_items where id = (v_row->>'itemId')::uuid;
    insert into public.managed_content_publications (item_id, lock_version, action, previous_revision, acted_by)
      values (v_item.id, v_item.lock_version + 1, 'unpublish', v_item.published_revision, v_actor);
    update public.managed_content_items set published_revision = null, lock_version = lock_version + 1,
      updated_at = now() where id = v_item.id;
  end loop;
${relink ? `  -- The guide notes publish revision ${WORDS[base]} again; their revision ${WORDS[next]} stays in the history.
  for v_note in select value from jsonb_array_elements(v_bank->'relink') loop
    select * into v_item from public.managed_content_items where id = (v_note->>'itemId')::uuid;
    insert into public.managed_content_reviews (item_id, revision, parent_revision, decision, reviewed_by, lock_version)
      values (v_item.id, ${base}, null, 'approved', v_actor, v_item.lock_version + 1);
    insert into public.managed_content_publications (item_id, lock_version, action, revision, parent_revision,
        previous_revision, previous_parent_revision, acted_by)
      values (v_item.id, v_item.lock_version + 2, 'publish', ${base}, null, v_item.published_revision, null, v_actor);
    update public.managed_content_items set approved_revision = ${base}, published_revision = ${base},
      lock_version = lock_version + 2, updated_at = now() where id = v_item.id;
  end loop;
` : ''}  select coalesce(jsonb_object_agg(id::text, published_revision), '{}') into v_live from public.managed_content_items
    where course_id = v_course and kind = 'cbt_question' and published_revision is not null;
  if v_live <> v_audited then
    raise exception 'Official bank %: rollback did not restore the audited set', v_bank->>'code';
  end if;
${relink ? `  if ${fn}_notes(v_bank) <> 'before' then
    raise exception 'Official bank %: rollback did not restore the study guide notes', v_bank->>'code';
  end if;
` : ''}  return 'rolled-back';
end;
$official_bank$;

revoke all on function ${fn}(text)${relink ? `, ${fn}_notes(jsonb), ${relink.earlier ? `private.${relink.earlier.functionName}_notes(jsonb), ` : ''}private.study_guide_state(jsonb)` : ''} from public, anon, authenticated, service_role;
select ${fn}('apply');
`
}

function sqlText(value) {
  return `'${value.replaceAll("'", "''")}'`
}

/** Generated pgTAP for every imported course: all-or-nothing, refusal, final count, rerun and rollback. */
function behaviourTestSql(plans) {
  const lines = [
    '-- supabase/tests/official_banks.test.sql — Official bank import behaviour, per imported course.',
    '-- GENERATED by scripts/managed-content/generate.cjs; do not hand-maintain.',
    'begin;',
    'select no_plan();',
    '',
    'create temporary table bank_applicability_start on commit drop as select * from public.course_applicability;',
    '',
    'create temporary table bank_rows on commit drop as',
    '  select (select count(*) from public.managed_content_items) items,',
    '    (select count(*) from public.managed_content_revisions) revisions,',
    '    (select count(*) from public.managed_content_reviews) reviews,',
    '    (select count(*) from public.managed_content_publications) publications;',
    '',
  ]
  const live = course => `(select coalesce(jsonb_object_agg(id::text, published_revision), '{}') from public.managed_content_items
  where course_id = '${course}' and kind = 'cbt_question' and published_revision is not null)`
  const rows = '(select row(count(*), (select count(*) from public.managed_content_revisions),' +
    ' (select count(*) from public.managed_content_reviews), (select count(*) from public.managed_content_publications))::text' +
    ' from public.managed_content_items)'
  // A course with a replacement is tested from its last import back: each import is tested in the state the migrations
  // leave it in, then rolled back so the import it replaced stands as it did.
  const order = plans.filter(plan => !plan.replaces && !plan.revises)
    .flatMap(first => plans.filter(plan => plan.courseId === first.courseId).reverse())
  assert.equal(order.length, plans.length, 'every import is tested once')
  for (const plan of order) {
    const fn = `private.${plan.functionName}`
    const audited = Object.fromEntries(plan.audited.map(item => [item.itemId, 1]))
    const final = Object.fromEntries([...plan.keep.map(row => [row.itemId, row.revision]),
      ...plan.add.map(row => [row.itemId, 1])])
    // The question the failed apply trips on: the last one it adds, or for a revision the last one it revises.
    const last = plan.add.at(-1) ?? plan.keep.filter(row => row.revise).at(-1)
    const conflict = plan.add.length ? { revision: 1, message: 'is not the same migration-owned question' }
      : { revision: 2, message: 'has another revision two' }
    const label = text => sqlText(`${plan.code}: ${text}`)
    if (plan.shell) {
      const official = `(select id from public.institutional_courses where course_code = '${plan.code}')`
      lines.push(`-- ${plan.code}: a new course`,
        `select is((select content_key from public.courses where id = '${plan.courseId}' and is_shared is null),`,
        `  '${plan.shell.contentKey}', ${label('the new repository identity is registered, its sharing unresolved')});`,
        `select is((select is_free from public.institutional_courses where course_code = '${plan.code}'), false,`,
        `  ${label('the course is not free')});`,
        `select is((select repository_course_id from public.institutional_courses where course_code = '${plan.code}'),`,
        `  '${plan.courseId}'::uuid, ${label('its catalogue course links to it')});`,
        `select is((select display_title from public.institutional_courses where course_code = '${plan.code}'),`,
        `  ${sqlText(plan.course.title)}, ${label('the catalogue shows the official title')});`,
        `select is((select array_agg(distinct p.key order by p.key) from public.course_applicability a`,
        `  join public.academic_levels l on l.id = a.academic_level_id join public.academic_periods p on p.id = a.academic_period_id`,
        `  where a.institutional_course_id = ${official} and l.key = '${plan.shell.level}'),`,
        `  array[${plan.shell.semesters.map(key => `'${key}'`).join(', ')}]::text[],`,
        `  ${label('it applies at the official level in every official semester')});`,
        `-- Apply refuses a catalogue course missing from an official semester; the removed rows are then put back.`,
        `create temporary table bank_applicability_${plan.functionName} on commit drop as`,
        `  select * from public.course_applicability where institutional_course_id = ${official};`,
        `delete from public.course_applicability where institutional_course_id = ${official}`,
        `  and academic_period_id = (select id from public.academic_periods where key = '${plan.shell.semesters[0]}');`,
        `select throws_ok($$select ${fn}('apply')$$, 'P0001',`,
        `  ${sqlText(`Official bank ${plan.code}: the catalogue course does not apply at the official level in every official semester`)},`,
        `  ${label('apply refuses a catalogue course missing from an official semester')});`,
        `insert into public.course_applicability select * from bank_applicability_${plan.functionName}`,
        `  where (institutional_course_id, department_id, academic_level_id, academic_period_id) not in`,
        `    (select institutional_course_id, department_id, academic_level_id, academic_period_id from public.course_applicability);`)
    }
    // Every question the course has ever had: its seeded ones (a copy's course keeps them, withdrawn by the owner content
    // rule) and each import's, since nothing is deleted.
    const total = plan.courseItems
    // A relink (generate.cjs): the course's study guide notes, which this import publishes at the revision after their
    // base revision (one, or the revision an earlier relink published).
    const relink = plan.relink ?? null
    const base = relink?.from ?? 1, next = base + 1
    const notes = relink ? `array[${relink.notes.map(note => `'${note.itemId}'`).join(', ')}]::uuid[]` : null
    const noteCount = condition => `(select count(*)::int from public.managed_content_items where id = any (${notes}) and ${condition})`
    // A later import that relinks some of the same notes (ENT211's revision after its replacement) is rolled back before
    // this one is tested, and a rollback keeps its revision as history: those notes' current revision is the later one.
    const laterRevision = new Map()
    for (const other of plans) {
      if (!relink || other.courseId !== plan.courseId || other.migration <= plan.migration || !other.relink) continue
      for (const note of other.relink.notes) {
        laterRevision.set(note.itemId, Math.max(laterRevision.get(note.itemId) ?? 0, (other.relink.from ?? 1) + 1))
      }
    }
    const current = revision => {
      const moved = (relink?.notes ?? []).filter(note => laterRevision.has(note.itemId))
      if (moved.length === 0) return `current_revision = ${revision}`
      const cases = [...Map.groupBy(moved, note => laterRevision.get(note.itemId))].map(([value, list]) =>
        `when id = any (array[${list.map(note => `'${note.itemId}'`).join(', ')}]::uuid[]) then ${value}`)
      return `current_revision = case ${cases.join(' ')} else ${revision} end`
    }
    const published = revision => `published_revision = ${revision} and approved_revision = ${revision} and ${current(next)}`
    const buttons = `(select jsonb_agg(r.payload->'practice' order by i.position) from public.managed_content_items i
  join public.managed_content_revisions r on r.item_id = i.id and r.revision = i.published_revision where i.id = any (${notes}))`
    const relinked = text => relink ? [
      `select is(${noteCount(published(next))}, ${relink.notes.length},`,
      `  ${label(`${text}: its ${relink.notes.length} study guide notes publish revision ${WORDS[next]}`)});`,
      `select is(${buttons},`,
      `  ${jsonLiteral(relink.notes.map(note => note.practice), 'practice')}, ${label("their practice buttons open the new bank's topics")});`,
      `select is((select count(*)::int from public.managed_content_revisions r2 join public.managed_content_revisions r1`,
      `  on r1.item_id = r2.item_id and r1.revision = ${base} where r2.item_id = any (${notes}) and r2.revision = ${next}`,
      `  and r2.authored_by = '${plan.actor}' and r2.payload - 'practice' = r1.payload - 'practice'), ${relink.notes.length},`,
      `  ${label('nothing else in a note changes')});`,
      `select is((select count(distinct p.item_id)::int from private.note_passages p join public.managed_content_items i`,
      `  on i.id = p.item_id and p.revision = i.published_revision where i.id = any (${notes})), ${relink.notes.length},`,
      `  ${label('Campus Bot reads each note at the revision it publishes')});`] : []
    lines.push(`-- ${plan.code} (${plan.contentKey})${plan.copyOf ? `, a copy of ${plan.copyOf}` : ''}${
      plan.replaces ? `, replacing the bank of ${plan.replaces}` : ''}${plan.revises ? `, revising the bank of ${plan.revises} in place` : ''}`,
      `select is((select count(*)::int from public.managed_content_items where course_id = '${plan.courseId}'`,
      `  and kind = 'cbt_question' and published_revision is not null), ${plan.counts.bank},`,
      `  ${label('the final published count equals the bank count')});`,
      `select ok(${live(plan.courseId)} = ${jsonLiteral(final, 'final_set')},`,
      `  ${label('the published questions are exactly the bank set')});`,
      `select is((select count(*)::int from public.managed_content_items where course_id = '${plan.courseId}'`,
      `  and kind = 'cbt_question'), ${total},`,
      `  ${label(plan.copyOf ? 'the questions the owner content rule withdrew are kept, unpublished'
        : 'retired questions are kept, unpublished')});`,
      ...relinked('after the migrations'),
      '',
      `create temporary table bank_before_${plan.functionName} on commit drop as select ${rows} counts;`,
      `select is(${fn}('apply'), 'unchanged', ${label('a rerun reports nothing to do')});`,
      `select is(${rows}, (select counts from bank_before_${plan.functionName}), ${label('a rerun writes nothing')});`,
      '',
      `select is(${fn}('rollback'), 'rolled-back', ${label('rollback runs')});`,
      `select ok(${live(plan.courseId)} = ${jsonLiteral(audited, 'audited_set')},`,
      `  ${label('rollback republishes exactly the audited set at revision one')});`,
      ...(plan.title ? [
        `select is((select display_title from public.institutional_courses where repository_course_id = '${plan.courseId}'),`,
        `  ${sqlText(plan.title.catalogue)}, ${label('rollback restores the catalogue title')});`] : []),
      `select is((select count(*)::int from public.managed_content_items where course_id = '${plan.courseId}'`,
      `  and kind = 'cbt_question'), ${total}, ${label('rollback deletes nothing')});`,
      `select is((select count(*)::int from public.managed_content_publications p join public.managed_content_items i`,
      `  on i.id = p.item_id where i.course_id = '${plan.courseId}' and p.acted_by = '${plan.actor}'`,
      `  and p.action = 'unpublish'), ${plan.counts.retired + plan.counts.added},`,
      `  ${label('every retirement and every rollback unpublish is in the publish history')});`,
      ...(relink ? [
        `select is(${noteCount(published(base))}, ${relink.notes.length},`,
        `  ${label(`rollback publishes revision ${WORDS[base]} of each study guide note again, its revision ${WORDS[next]} kept in the history`)});`,
        `select is(${buttons},`,
        `  ${jsonLiteral(relink.notes.map(note => note.before), 'practice')}, ${label('their buttons open the topics they opened before')});`,
      ] : []),
      `select is(${fn}('rollback'), 'unchanged', ${label('a second rollback does nothing')});`,
      ...(relink ? [
        'savepoint relink_draft;',
        'insert into public.managed_content_revisions (item_id, revision, payload, authored_by)',
        `  select id, current_revision + 1, '{"title":"Operator draft","body":"Draft"}'::jsonb, '11111111-1111-4111-8111-111111111111'`,
        `  from public.managed_content_items where id = '${relink.notes[0].itemId}';`,
        `update public.managed_content_items set current_revision = current_revision + 1, lock_version = lock_version + 1`,
        `  where id = '${relink.notes[0].itemId}';`,
        `select throws_ok($$select ${fn}('apply')$$, 'P0001',`,
        `  ${sqlText(`Official bank ${plan.code}: the study guide notes are not the ones this import relinks`)},`,
        `  ${label('apply refuses a study guide note someone has edited since')});`,
        'rollback to savepoint relink_draft;',
      ] : []),
      '',
      `-- A live set that is neither the audited nor the bank set is refused, and nothing changes.`,
      plan.audited.length ? `update public.managed_content_items set published_revision = null where id = '${plan.audited[0].itemId}';`
        : `update public.managed_content_items set published_revision = 1 where id = '${plan.add[0].itemId}';`,
      `select throws_ok($$select ${fn}('apply')$$, 'P0001',`,
      `  ${sqlText(`Official bank ${plan.code}: the published questions are not the audited set`)},`,
      `  ${label('apply refuses a published set other than the audited one')});`,
      plan.audited.length ? `update public.managed_content_items set published_revision = 1 where id = '${plan.audited[0].itemId}';`
        : `update public.managed_content_items set published_revision = null where id = '${plan.add[0].itemId}';`,
      '',
      `-- A failure on the last question rolls back everything written before it. After the rollback that question`,
      `-- ${plan.add.length ? 'exists unpublished' : 'keeps its revision two in the history'}; its stored text is changed so it is no longer the bank's, then restored.`,
      `create temporary table bank_conflict_${plan.functionName} on commit drop as select ${rows} counts,`,
      `  (select payload from public.managed_content_revisions where item_id = '${last.itemId}' and revision = ${conflict.revision}) payload;`,
      `update public.managed_content_revisions set payload = jsonb_set(payload, '{prompt}', '"Not the bank text"')`,
      `  where item_id = '${last.itemId}' and revision = ${conflict.revision};`,
      `select throws_ok($$select ${fn}('apply')$$, 'P0001',`,
      `  ${sqlText(`Official bank ${plan.code}: ${last.itemId} ${conflict.message}`)},`,
      `  ${label('apply fails on a conflicting last question')});`,
      `select ok(${live(plan.courseId)} = ${jsonLiteral(audited, 'audited_set')},`,
      `  ${label('a failed apply leaves the audited set published')});`,
      `update public.managed_content_revisions set payload = (select payload from bank_conflict_${plan.functionName})`,
      `  where item_id = '${last.itemId}' and revision = ${conflict.revision};`,
      `select is(${rows}, (select counts from bank_conflict_${plan.functionName}),`,
      `  ${label('the failed apply wrote nothing')});`,
      '',
      `select is(${fn}('apply'), 'applied', ${label('apply after a rollback republishes the bank set')});`,
      ...(plan.title ? [
        `select is((select display_title from public.institutional_courses where repository_course_id = '${plan.courseId}'),`,
        `  ${sqlText(plan.title.bank)}, ${label('the catalogue shows the official title')});`] : []),
      `select ok(${live(plan.courseId)} = ${jsonLiteral(final, 'final_set')},`,
      `  ${label('the bank set is published again')});`,
      ...relinked('applied again'),
      ...(relink ? [
        `select is((select count(*)::int from public.managed_content_revisions where item_id = any (${notes})`,
        `  and authored_by = '${plan.actor}'), ${relink.notes.length}, ${label('no revision was written twice')});`] : []),
      ...(plan.replaces || plan.revises ? [
        `select is(${fn}('rollback'), 'rolled-back', ${label(`rolled back, so the import it ${plan.replaces ? 'replaced' : 'revised'} is tested as the migrations left it`)});`] : []),
      '')
  }
  lines.push('-- Every apply, rerun, refusal and rollback above leaves the course lists exactly as the migrations left them.',
    'select ok((select count(*) from bank_applicability_start) = (select count(*) from public.course_applicability)',
    '  and not exists (select * from bank_applicability_start except select * from public.course_applicability),',
    "  'the imports add and remove no applicability rows');",
    'select * from finish();', 'rollback;', '')
  return lines.join('\n')
}

/** Practice topics, in order of first appearance, for each imported course (read by lib/data/quizzes.ts). */
function sectionsModule(plans) {
  // A replacement's topics take the place of the bank it replaced.
  const latest = new Map()
  for (const plan of plans) latest.set(plan.slug, plan)
  const entries = [...latest.values()].map(plan => `  ${JSON.stringify(plan.slug)}: ${JSON.stringify(plan.bank.topics)},`)
  return [
    '// lib/data/official-bank-sections.ts — GENERATED by scripts/managed-content/generate.cjs; do not edit.',
    '// Practice topics for courses whose questions come from an official bank, in order of first appearance.',
    'export const OFFICIAL_BANK_SECTIONS: Readonly<Record<string, readonly string[]>> = {',
    ...entries,
    '}',
    '',
  ].join('\n')
}

/** The new courses' shelf entries and practice settings (read by lib/data/courses.ts and lib/data/quizzes.ts). Only
 *  identity, the owner's list and exam settings: no overview, tagline or description is written. */
function coursesModule(plans) {
  const created = plans.filter(plan => plan.course)
  const courses = created.map(plan => `  { id: ${JSON.stringify(`bank-${plan.code}`)}, contentKey: ${JSON.stringify(plan.slug)}, `
    + `slug: ${JSON.stringify(plan.slug)}, code: ${JSON.stringify(plan.code)},\n    title: ${JSON.stringify(plan.course.title)}, `
    + `level: ${plan.course.level}, semester: ${plan.course.semester}, ${plan.course.units === undefined ? '' : `credits: ${plan.course.units}, `}`
    + `textbooks: [], topics: [], examFocus: [], resources: [] },`)
  const quizzes = created.map(plan => `  ${JSON.stringify(plan.slug)}: { courseSlug: ${JSON.stringify(plan.slug)}, `
    + `courseCode: ${JSON.stringify(plan.code)}, title: ${JSON.stringify(plan.course.title)},\n    `
    + `maxQuizQuestions: ${plan.course.examQuestions}, quizDurationMinutes: ${plan.course.examMinutes} },`)
  return [
    '// lib/data/official-bank-courses.ts — GENERATED by scripts/managed-content/generate.cjs; do not edit.',
    '// Courses created for an official bank: shelf identity from the owner\'s course list (title, level, first semester,',
    '// units) and exam settings. Which students see a course is decided by its catalogue applicability, not by these fields.',
    "import type { Course } from '@/lib/types'",
    '',
    'export const OFFICIAL_BANK_COURSES: Course[] = [',
    ...courses,
    ']',
    '',
    'export const OFFICIAL_BANK_QUIZZES: Readonly<Record<string, { courseSlug: string; courseCode: string; title: string;',
    '  maxQuizQuestions: number; quizDurationMinutes: number }>> = {',
    ...quizzes,
    '}',
    '',
  ].join('\n')
}

/** The CBT records a course publishes after its import, as the parity test compares them. */
function publishedCbt(plan) {
  return [
    ...plan.keep.map(row => ({ itemId: row.itemId, courseId: plan.courseId, kind: 'cbt_question',
      questionId: row.questionId, sourceKey: row.sourceKey, parentItemId: null, revision: row.revision,
      payload: row.payload })),
    ...plan.add.map(row => ({ itemId: row.itemId, courseId: plan.courseId, kind: 'cbt_question',
      questionId: row.questionId, sourceKey: row.sourceKey, parentItemId: null, revision: 1, payload: row.payload })),
  ]
}

/** The migration that creates the bank source table and the function that rebuilds a bank from it. */
function rowsMigrationSql() {
  const parts = BANK_PARTS.map(part => `    '${part}', coalesce((select jsonb_agg(r.value order by r.ordinal)
      from private.official_bank_rows r where r.bank = p_bank and r.part = '${part}'), '[]')`)
  return `-- supabase/migrations/${ROWS_MIGRATION}
-- GENERATED by scripts/managed-content/generate.cjs. Do not edit by hand.
-- The official banks' source, one row per list element, loaded by each official_bank_* migration that follows.
-- Only migrations read it: no student, visitor or service key can.
create table private.official_bank_rows (
  bank text not null,
  part text not null check (part in ('bank', ${BANK_PARTS.map(part => `'${part}'`).join(', ')})),
  ordinal integer not null check (ordinal >= 0),
  value jsonb not null,
  primary key (bank, part, ordinal)
);
alter table private.official_bank_rows enable row level security;
revoke all on table private.official_bank_rows from public, anon, authenticated, service_role;

-- One bank as a single document: its summary row's scalars, then each list in ordinal order. Refused when the summary
-- row is missing, is another course's, or any list has a different number of rows than the summary records.
create function private.official_bank_source(p_bank text, p_code text)
returns jsonb language plpgsql stable security invoker set search_path = '' as $official_bank_source$
declare
  v_summary jsonb := (select r.value from private.official_bank_rows r
    where r.bank = p_bank and r.part = 'bank' and r.ordinal = 0);
  v_bank jsonb := (v_summary - 'rows') || jsonb_build_object(
${parts.join(',\n')});
begin
  if v_summary is null or v_summary->>'code' is distinct from p_code or exists (
      select 1 from unnest(array[${BANK_PARTS.map(part => `'${part}'`).join(', ')}]) p(part)
      where (v_summary->'rows'->>p.part)::integer is distinct from jsonb_array_length(v_bank->p.part)) then
    raise exception 'Official bank %: its source rows are missing', p_code;
  end if;
  return v_bank;
end;
$official_bank_source$;

revoke all on function private.official_bank_source(text, text) from public, anon, authenticated, service_role;
`
}

/** Every generated bank artifact as [filename, contents]. */
function bankOutputs(manifest, plans) {
  const outputs = plans.map(plan =>
    [path.join(ROOT, 'supabase/migrations', plan.migration), migrationSql(plan, manifest.actor)])
  outputs.push([SECTIONS_MODULE, sectionsModule(plans)], [COURSES_MODULE, coursesModule(plans)])
  if (plans.length) outputs.push([path.join(ROOT, 'supabase/migrations', ROWS_MIGRATION), rowsMigrationSql()],
    [BEHAVIOUR_TEST, behaviourTestSql(plans)])
  return outputs
}

/** Bank artifacts that must not exist, such as the behaviour test before any import. */
function absentBankOutputs(plans) {
  return plans.length ? [] : [path.join(ROOT, 'supabase/migrations', ROWS_MIGRATION), BEHAVIOUR_TEST]
}

module.exports = { BANK_ACTOR, LENGTH_CHECK, REPLACEMENT_ACTOR, REVISION_ACTOR, givesAnswerAwayByLength, writesCbtQuestions,
  absentBankOutputs, bankFor, bankOutputs,
  buildImports, convertQuestion, loadBanks, loadIdentityMap, planImport, publishedCbt, readyMaterialsBank, slugFor,
  studyGuideStateWithLater }
