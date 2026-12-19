// The owner's banks of 13 Dec 2026 that repeat a bank on the site and add new questions (update-13dec-a-config.cjs ADDITIONS).
// The owner agreed (15 Dec 2026) that only her new questions are added: every question the site publishes stays exactly as it
// is (its text, options, answer, explanation, topic, ids and every student's progress), and she gets the list of what is
// skipped. Her file is read whole, question by question in her order, after lower-casing every text and turning each run of
// characters other than letters and digits into one space (trimmed at both ends):
//   - Already live: the same stem and the same set of options as a question the course publishes. Skipped.
//   - Near-copy: the same set of options and the same correct answer as a question the course publishes, with stems at least
//     90% alike (Python's difflib.SequenceMatcher ratio, reproduced below). Skipped.
//   - Repeat: the same stem and options as an earlier question of her file. Skipped; the first stays.
//   - Everything else is added exactly as she wrote it, under her id, in one of the course's topics.
// The revision is a v2 bank revision (official-banks.cjs revisionV2Sql) that keeps every published question at the revision
// it has and adds hers at revision one: nothing is reworded, retired or moved, so no study guide button moves.
//   node scripts/managed-content/update-13dec-a-additions.cjs --skipped <file.csv>   write her list of skipped questions
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { uuidV5 } = require('./source-manifest.cjs')

const NEAR = 0.9
const REASONS = { live: 'Already live', near: 'Near-copy', repeat: 'Repeat' }

/** Lower case, every run of characters other than letters and digits one space, trimmed. */
const normalise = text => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

/** Python's difflib.SequenceMatcher(None, a, b).ratio() (autojunk on, no junk function), over code points: twice the
 *  characters of the matching blocks over both lengths. In b, a character on more than 1% of its places (b of 200 or more)
 *  starts no match, as difflib's "popular" characters; a match may still run through one. */
function ratio(left, right) {
  const a = Array.from(left), b = Array.from(right)
  if (!a.length && !b.length) return 1
  const b2j = new Map()
  b.forEach((char, index) => { if (b2j.has(char)) b2j.get(char).push(index); else b2j.set(char, [index]) })
  if (b.length >= 200) {
    const ntest = Math.floor(b.length / 100) + 1
    for (const [char, places] of [...b2j]) if (places.length > ntest) b2j.delete(char)
  }
  const longest = (alo, ahi, blo, bhi) => {
    let besti = alo, bestj = blo, bestsize = 0, j2len = new Map()
    for (let i = alo; i < ahi; i++) {
      const next = new Map()
      for (const j of b2j.get(a[i]) ?? []) {
        if (j < blo) continue
        if (j >= bhi) break
        const k = (j2len.get(j - 1) ?? 0) + 1
        next.set(j, k)
        if (k > bestsize) { besti = i - k + 1; bestj = j - k + 1; bestsize = k }
      }
      j2len = next
    }
    while (besti > alo && bestj > blo && a[besti - 1] === b[bestj - 1]) { besti--; bestj--; bestsize++ }
    while (besti + bestsize < ahi && bestj + bestsize < bhi && a[besti + bestsize] === b[bestj + bestsize]) bestsize++
    return [besti, bestj, bestsize]
  }
  let matched = 0
  const queue = [[0, a.length, 0, b.length]]
  while (queue.length) {
    const [alo, ahi, blo, bhi] = queue.pop()
    const [i, j, k] = longest(alo, ahi, blo, bhi)
    if (!k) continue
    matched += k
    if (alo < i && blo < j) queue.push([alo, i, blo, j])
    if (i + k < ahi && j + k < bhi) queue.push([i + k, ahi, j + k, bhi])
  }
  return 2 * matched / (a.length + b.length)
}

/** A question's normalised stem, set of options and correct answer. */
function shape(payload) {
  const options = [...new Set(payload.options.map(normalise))].sort()
  return { stem: normalise(payload.prompt), options: options.join('\u0000'), answer: normalise(payload.options[payload.correctOption]) }
}

/** Her questions, each added or skipped by the rule. `live` are the questions the course publishes, in its order, each with
 *  its bank id; the first that matches is the one named. */
function classify(code, questions, live) {
  const site = live.map(row => ({ ...row, ...shape(row.payload) }))
  const seen = []
  const added = [], skipped = []
  for (const question of questions) {
    const own = shape(question.payload)
    const skip = (reason, match) => skipped.push({ course: code, id: question.id, question: question.payload.prompt, reason,
      matchId: match.bankId ?? match.id, matchQuestion: match.payload.prompt })
    const onSite = site.find(row => row.stem === own.stem && row.options === own.options)
    const near = onSite ? null : site.find(row => row.options === own.options && row.answer === own.answer && ratio(own.stem, row.stem) >= NEAR)
    const repeat = onSite || near ? null : seen.find(row => row.stem === own.stem && row.options === own.options)
    if (onSite) skip('live', onSite)
    else if (near) skip('near', near)
    else if (repeat) skip('repeat', repeat)
    else added.push(question)
    seen.push({ ...own, id: question.id, payload: question.payload })
  }
  return { added, skipped }
}

/** The revision that adds her new questions to the bank the course's last import publishes. */
function planAdditions(entry, manifest, banks, earlier) {
  const { REVISION_ACTOR, bankFor, publishedBankIds, publishedCbt, questionCreators } = require('./official-banks.cjs')
  const bank = bankFor(banks, entry.code, entry.batch)
  assert.ok(bank, `${entry.code}: no committed bank in ${entry.batch}`)
  assert.ok(!entry.newCourse && !entry.replaces && !entry.copyOf && !entry.merged && !entry.wording && !entry.topicNames,
    `${entry.code}: additions only`)
  const previous = earlier.filter(plan => plan.contentKey === entry.contentKey).at(-1)
  assert.ok(previous && previous.migration === entry.revises && previous.code === entry.code && !previous.copyOf
    && previous.bank.file !== bank.file, `${entry.code}: revises ${entry.revises}, the last import on its course, with another file of the bank`)
  const live = publishedCbt(previous)
  const ids = publishedBankIds(previous)
  // Her topics are the course's practice topics, in the same order, so her questions join them.
  const sections = previous.sections ?? previous.bank.topics
  assert.deepEqual(bank.topics, sections, `${entry.code}: her topics are the site's, in the same order`)
  const { added, skipped } = classify(entry.code, bank.questions, live.map(record => ({ bankId: ids.get(record.itemId), payload: record.payload })))
  // No question she adds takes a source key or item the course has ever had.
  const ever = new Set([...manifest.items.filter(item => item.courseId === previous.courseId).map(item => item.sourceKey),
    ...earlier.filter(plan => plan.courseId === previous.courseId).flatMap(plan => [...plan.keep, ...plan.add].map(row => row.sourceKey))])
  const creators = questionCreators(previous.courseId, manifest, earlier)
  const add = added.map(question => {
    assert.ok(!ever.has(question.sourceKey), `${entry.code} ${question.id}: a source key the course has had`)
    assert.ok(sections.includes(question.payload.section), `${entry.code} ${question.id}: in one of the site's topics`)
    const name = `${previous.courseId}|cbt_question|${question.sourceKey}`
    return { itemId: uuidV5(name), questionId: uuidV5(`question:${name}`), sourceKey: question.sourceKey, payload: question.payload }
  })
  const keep = live.map(record => {
    assert.ok(creators.has(record.itemId), `${entry.code} ${ids.get(record.itemId)}: its creator`)
    return { itemId: record.itemId, questionId: record.questionId, sourceKey: record.sourceKey, bankId: ids.get(record.itemId),
      createdBy: creators.get(record.itemId), from: record.revision, revise: false, revision: record.revision, payload: record.payload }
  })
  const counts = { published: live.length, kept: keep.length, revised: 0, retired: 0, added: add.length, bank: live.length + add.length }
  assert.deepEqual(counts, entry.expected, `${entry.code}: counts differ from the duplicate rule's`)
  assert.equal(added.length + skipped.length, bank.questions.length, `${entry.code}: every question of her file is added or skipped`)
  assert.match(entry.migration, /^\d{14}_official_bank_[a-z0-9_]+_13dec_revision\.sql$/)
  const header = `-- It adds her new questions of ${entry.batch} to the bank ${entry.revises} published: ${counts.added} questions
-- join their topics, as she wrote them. Every question on the site stays exactly as it is, under the same item and
-- question id; the ${skipped.length} questions of her file it repeats are skipped (scripts/managed-content/update-13dec-a-additions.cjs).
`
  return { ...entry, v2: true, keepsTopics: true, header, courseId: previous.courseId, slug: previous.slug, actor: REVISION_ACTOR,
    keptActor: previous.actor, functionName: entry.migration.slice(15, -4), bank, sections,
    audited: live.map(record => ({ itemId: record.itemId, revision: record.revision })),
    keep, retire: [], retireRows: [], add, counts, title: null, changed: 0,
    changes: { prompt: [], options: [], explanation: [], section: [] }, notOnSite: [], shell: null, course: null,
    previous: previous.migration, skipped }
}

/** Her file of a bank the site publishes, which keeps every id (LAG-FIN343, 13 Dec 2026): each question of the site is in
 *  it under its id, in its topic, with its answer among as many options; only the fields `explanations` names may differ.
 *  Her file lists the questions in her own order (her 10 Dec questions within their topics), so they are matched by id. A
 *  question that differs publishes the revision after the one it has; nothing is added, retired or moved. */
function planById(entry, manifest, banks, earlier) {
  const { REVISION_ACTOR, bankFor, publishedBankIds, publishedCbt, questionCreators } = require('./official-banks.cjs')
  const bank = bankFor(banks, entry.code, entry.batch)
  assert.ok(bank, `${entry.code}: no committed bank in ${entry.batch}`)
  assert.ok(!entry.newCourse && !entry.replaces && !entry.copyOf && !entry.merged && !entry.wording && !entry.additions,
    `${entry.code}: a revision by id`)
  const previous = earlier.filter(plan => plan.contentKey === entry.contentKey).at(-1)
  assert.ok(previous && previous.migration === entry.revises && previous.code === entry.code && !previous.copyOf
    && previous.bank.file !== bank.file, `${entry.code}: revises ${entry.revises}, the last import on its course, with another file of the bank`)
  const live = publishedCbt(previous)
  const ids = publishedBankIds(previous)
  const sections = previous.sections ?? previous.bank.topics
  assert.deepEqual(bank.topics, sections, `${entry.code}: her topics are the site's, in the same order`)
  const hers = new Map(bank.questions.map(question => [question.id, question.payload]))
  assert.deepEqual([...hers.keys()].sort(), live.map(record => ids.get(record.itemId)).sort(),
    `${entry.code}: her file has exactly the questions the site publishes, by id`)
  const creators = questionCreators(previous.courseId, manifest, earlier)
  const changes = { prompt: [], options: [], explanation: [], section: [] }
  const keep = live.map(record => {
    const bankId = ids.get(record.itemId), payload = hers.get(bankId), label = `${entry.code} ${bankId}`
    assert.deepEqual(Object.keys(payload).sort(), Object.keys(record.payload).sort(), `${label}: the same fields`)
    assert.equal(payload.section, record.payload.section, `${label}: its topic`)
    assert.equal(payload.correctOption, record.payload.correctOption, `${label}: its correct answer`)
    assert.equal(payload.options.length, record.payload.options.length, `${label}: as many options`)
    for (const key of ['prompt', 'options', 'explanation']) {
      if (JSON.stringify(payload[key]) !== JSON.stringify(record.payload[key])) changes[key].push(bankId)
    }
    const revise = JSON.stringify(payload) !== JSON.stringify(record.payload)
    assert.ok(creators.has(record.itemId), `${label}: its creator`)
    return { itemId: record.itemId, questionId: record.questionId, sourceKey: record.sourceKey, bankId,
      createdBy: creators.get(record.itemId), from: record.revision, revise, revision: revise ? record.revision + 1 : record.revision,
      payload: revise ? payload : record.payload }
  })
  assert.deepEqual(changes, { prompt: [], options: [], explanation: entry.explanations, section: [] },
    `${entry.code}: only the explanations of ${entry.explanations.join(', ')} change`)
  const counts = { published: live.length, kept: keep.length, revised: keep.filter(row => row.revise).length, retired: 0,
    added: 0, bank: live.length }
  assert.deepEqual(counts, entry.expected, `${entry.code}: counts differ from the banks`)
  assert.match(entry.migration, /^\d{14}_official_bank_[a-z0-9_]+_13dec_revision\.sql$/)
  // A question the revision it follows had already revised would need that revision's function defined again; none here.
  assert.ok(keep.every(row => !row.revise || row.from === 1), `${entry.code}: it revises questions at their first revision`)
  const header = `-- It publishes her file of ${entry.batch}, which keeps every id of the bank ${entry.revises} published: the
-- explanation of ${entry.explanations.join(', ')} is hers, and nothing else changes. Every question keeps its item and
-- question id, its topic, text, options and answer.
`
  return { ...entry, v2: true, keepsTopics: true, header, courseId: previous.courseId, slug: previous.slug, actor: REVISION_ACTOR,
    keptActor: previous.actor, functionName: entry.migration.slice(15, -4), bank, sections,
    audited: live.map(record => ({ itemId: record.itemId, revision: record.revision })), keep, retire: [], retireRows: [], add: [],
    counts, title: null, changed: counts.revised, changes, notOnSite: [], shell: null, course: null, previous: previous.migration }
}

/** The plan of one of this update's bank imports. */
function planImport13Dec(entry, manifest, banks, earlier) {
  return entry.additions ? planAdditions(entry, manifest, banks, earlier) : planById(entry, manifest, banks, earlier)
}

/** Her list: every question skipped, with the one it matches. */
function skippedCsv(plans) {
  const cell = value => /[",\n\r]/.test(String(value)) ? `"${String(value).replaceAll('"', '""')}"` : String(value)
  const rows = plans.flatMap(plan => plan.skipped).map(row => [row.course, row.id, row.question, REASONS[row.reason], row.matchId, row.matchQuestion])
  return [['course', 'her id', 'her question', 'reason', 'matching id', 'matching question'], ...rows]
    .map(row => row.map(cell).join(',')).join('\r\n') + '\r\n'
}

module.exports = { NEAR, REASONS, classify, normalise, planAdditions, planById, planImport13Dec, ratio, skippedCsv }

if (require.main === module) {
  const at = process.argv.indexOf('--skipped')
  assert.ok(at > 1 && process.argv[at + 1], 'Usage: node scripts/managed-content/update-13dec-a-additions.cjs --skipped <file.csv>')
  const file = path.resolve(process.argv[at + 1])
  assert.ok(!file.startsWith(path.resolve(__dirname, '../..') + path.sep), 'her list is written outside the repository')
  const { contentLayers } = require('./layers.cjs')
  const plans = contentLayers().later.filter(plan => plan.additions)
  fs.writeFileSync(file, skippedCsv(plans))
  process.stdout.write(`Wrote ${plans.reduce((sum, plan) => sum + plan.skipped.length, 0)} skipped questions to ${file}\n`)
}
