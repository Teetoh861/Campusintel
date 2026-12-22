// The bank revisions of the owner's calculations update (calc-20dec-config.cjs), each a v2 bank revision
// (official-banks.cjs revisionV2Sql) under the revision actor:
//   - her question-context fix: the question text of each question her list names, where the site's text is her "old"
//     text, becomes her "new" text, as the next revision; its options, answer, explanation and topic stay. Nothing else
//     changes. ACS-CM205-131 takes her new wording with the site's figure (config CONTEXT_ADJUSTED).
//   - her new questions: added at revision one under her ids (LAG-FIN343's renumbered), each in the course's topic of its
//     name, by the duplicate rule of 13 Dec (update-13dec-a-additions.cjs): a question the course publishes, a near-copy of
//     one or a repeat is not added. Every question the site publishes stays exactly as it is. FIN-CM313 and BUA305 gain
//     topics (FIN-CM313's sixteen in her order, BUA305's topic 19).
// The copies follow their source with official-banks.cjs planCopyRevision.
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const config = require('./calc-20dec-config.cjs')
const { uuidV5 } = require('./source-manifest.cjs')

const ROOT = path.resolve(__dirname, '../..')
const SOURCE = path.join(ROOT, config.SOURCE_DIR)

/** One CSV document (RFC 4180: quoted fields may hold commas, quotes and line breaks) as rows of fields. */
function parseCsv(text) {
  const rows = []
  let row = [], field = '', quoted = false
  for (let index = 0; index < text.length; index++) {
    const char = text[index]
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') { field += '"'; index++ }
      else if (char === '"') quoted = false
      else field += char
    } else if (char === '"') quoted = true
    else if (char === ',') { row.push(field); field = '' }
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[index + 1] === '\n') index++
      row.push(field); rows.push(row); row = []; field = ''
    } else field += char
  }
  if (field || row.length) { row.push(field); rows.push(row) }
  return rows
}

/** A committed source of this update, checked byte for byte against its manifest before it is read. */
function sourceFile(file) {
  const [header, ...rows] = fs.readFileSync(path.join(SOURCE, 'MANIFEST.csv'), 'utf8').trim().split('\n').map(line => line.split(','))
  const listed = rows.map(values => Object.fromEntries(header.map((name, index) => [name, values[index]])))
  const committed = fs.readdirSync(SOURCE, { recursive: true }).map(String).map(name => name.split(path.sep).join('/'))
    .filter(name => fs.statSync(path.join(SOURCE, name)).isFile() && name !== 'MANIFEST.csv')
  assert.deepEqual(committed.sort(), listed.map(row => row.file).sort(), `${config.SOURCE_DIR}: exactly the files its manifest lists`)
  const row = listed.find(entry => entry.file === file)
  assert.ok(row, `${file}: in ${config.SOURCE_DIR}/MANIFEST.csv`)
  const bytes = fs.readFileSync(path.join(SOURCE, file))
  assert.ok(bytes.length === Number(row.bytes) && crypto.createHash('sha256').update(bytes).digest('hex') === row.sha256,
    `${file}: differs from its manifest`)
  return bytes.toString('utf8')
}

/** Her question-context fix: each row's course code (the first word of her course title, FIN-CM101's being FIN101's),
 *  question id, old text and new text. */
function contextRows() {
  const [header, ...rows] = parseCsv(sourceFile('context/changes.csv').replace(/^\uFEFF/, ''))
  assert.deepEqual(header, ['level', 'course', 'id', 'old question', 'new question'], 'her context fix: its columns')
  return rows.filter(row => row.length > 1).map(([level, course, id, before, after]) => {
    const named = course.split(' ')[0]
    return { level, course, code: config.CONTEXT_ALIASES[named] ?? named, id, before, after }
  })
}

/** One of her question files as official bank questions (the option letters in lower case, as a Ready Materials bank's):
 *  each {id, sourceKey, number, topic, payload}, her topic "N. Name" split. */
function herQuestions(entry) {
  const { convertQuestion } = require('./official-banks.cjs')
  const list = JSON.parse(sourceFile(`banks/${entry.file}`))
  return list.map(question => {
    const topic = /^([1-9]\d*)\. (\S.*)$/.exec(question.topic)
    assert.ok(topic, `${entry.code} ${question.id}: her topic "N. Name"`)
    let id = question.id
    if (entry.renumber) {
      const number = Number(/-(\d+)$/.exec(id)?.[1])
      assert.ok(number >= entry.renumber.from && number <= entry.renumber.to, `${entry.code} ${id}: in ${entry.renumber.from}-${entry.renumber.to}`)
      id = `${id.slice(0, id.lastIndexOf('-'))}-${number + entry.renumber.by}`
    }
    const options = Object.fromEntries(Object.entries(question.options).map(([letter, text]) => [letter.toLowerCase(), text]))
    const payload = convertQuestion({ ...question, topic: topic[2], options, answer: String(question.answer).toLowerCase() }, `${entry.code} ${question.id}`)
    return { id, herId: question.id, sourceKey: `bank:${entry.code}:${id}`, number: Number(topic[1]), topic: topic[2], payload }
  })
}

/** Who wrote a question's current revision `from` (>= 2): the plan whose kept row revised it to that revision. */
function writerOf(itemId, from, earlier) {
  return earlier.filter(plan => plan.keep.some(row => row.itemId === itemId && row.revise && row.revision === from)).at(-1) ?? null
}

/** The functions of the earlier revisions whose revision of a question this one revises again, defined again so that this
 *  one's revision left in the history by its rollback is not taken for an edit (official-banks.cjs
 *  priorRevisionRedefinedSql, priorImportRedefinedSql). A function another revision of this update has defined again
 *  already is not defined twice. */
function redefinitions(entry, keep, earlier, manifest) {
  const writers = new Map()
  for (const row of keep.filter(row => row.revise && row.from >= 2)) {
    const writer = writerOf(row.itemId, row.from, earlier)
    assert.ok(writer, `${entry.code} ${row.bankId}: the revision that wrote revision ${row.from}`)
    writers.set(writer.migration, writer)
  }
  const done = new Set(earlier.filter(plan => plan.calc20Dec).flatMap(plan => plan.redefined ?? []))
  const fresh = [...writers.values()].filter(writer => !done.has(writer.migration))
    .sort((a, b) => a.migration < b.migration ? -1 : 1)
  // Each writer's function is written when the migration is (official-banks.cjs revisionV2Sql), after layers.cjs has given
  // the writer the guide notes it relinks; written now, it would leave them out.
  return {
    redefined: fresh.map(writer => writer.migration),
    redefinesWriters: fresh, seedActor: manifest.actor,
    extraRevoke: fresh.map(writer => `private.${writer.functionName}(text)`).join(', ') || null,
  }
}

/** The revision of her question-context fix on one bank. */
function planContext(entry, manifest, banks, earlier) {
  const { REVISION_ACTOR, publishedBankIds, publishedCbt, questionCreators } = require('./official-banks.cjs')
  const previous = earlier.filter(plan => plan.contentKey === entry.contentKey).at(-1)
  assert.ok(previous && previous.migration === entry.revises && previous.code === entry.code && !previous.copyOf,
    `${entry.code}: revises ${entry.revises}, the last import on its course`)
  const live = publishedCbt(previous)
  const ids = publishedBankIds(previous)
  const rows = contextRows().filter(row => row.code === entry.code)
  assert.equal(rows.length, entry.rows, `${entry.code}: ${entry.rows} rows of her list`)
  const byId = new Map(rows.map(row => [row.id, row]))
  assert.equal(byId.size, rows.length, `${entry.code}: one row a question`)
  const creators = questionCreators(previous.courseId, manifest, earlier)
  const changes = { prompt: [], options: [], explanation: [], section: [] }
  const keep = live.map(record => {
    const bankId = ids.get(record.itemId), row = byId.get(bankId)
    assert.ok(creators.has(record.itemId), `${entry.code} ${bankId}: its creator`)
    const kept = { itemId: record.itemId, questionId: record.questionId, sourceKey: record.sourceKey, bankId,
      createdBy: creators.get(record.itemId), from: record.revision }
    if (!row) return { ...kept, revise: false, revision: record.revision, payload: record.payload }
    const adjusted = config.CONTEXT_ADJUSTED[bankId]
    const fix = text => adjusted ? (assert.equal(text.split(adjusted.from).length, 2, `${bankId}: "${adjusted.from}" once`), text.replace(adjusted.from, adjusted.to)) : text
    assert.equal(record.payload.prompt, fix(row.before), `${entry.code} ${bankId}: the site's question is her old text`)
    const prompt = fix(row.after)
    assert.ok(prompt !== record.payload.prompt && prompt.trim().length >= 1 && prompt.trim().length <= 10000, `${entry.code} ${bankId}: her new text`)
    changes.prompt.push(bankId)
    return { ...kept, revise: true, revision: record.revision + 1, payload: { ...record.payload, prompt } }
  })
  assert.deepEqual(changes.prompt.slice().sort(), [...byId.keys()].sort(), `${entry.code}: every row of her list is a question the course publishes`)
  const counts = { published: live.length, kept: keep.length, revised: changes.prompt.length, retired: 0, added: 0, bank: live.length }
  assert.deepEqual(counts, entry.expected, `${entry.code}: counts differ from her list`)
  const header = `-- Her question-context fix (scripts/managed-content/calc-20dec/context/changes.csv): the question text of
-- ${list(changes.prompt)}
-- is her new text, as the next revision; it was her old text. Its options, answer, explanation and topic stay, and every
-- other question stays exactly as it is.${changes.prompt.some(id => config.CONTEXT_ADJUSTED[id]) ? `
-- ACS-CM205-131 keeps the site's figure, 2.735537 years, in her new wording (owner, 20 Dec 2026), so its answer works out.` : ''}
`
  return { ...entry, v2: true, keepsTopics: true, header, sourcePath: `${config.SOURCE_DIR}/context/changes.csv`,
    courseId: previous.courseId, slug: previous.slug, actor: REVISION_ACTOR, keptActor: previous.actor,
    functionName: entry.migration.slice(15, -4), bank: previous.bank, sections: previous.sections ?? previous.bank.topics,
    audited: live.map(record => ({ itemId: record.itemId, revision: record.revision })), keep, retire: [], retireRows: [], add: [],
    counts, title: null, changed: counts.revised, changes, notOnSite: [], shell: null, course: null, previous: previous.migration,
    ...redefinitions(entry, keep, earlier, manifest) }
}

/** "a", "a and b" or "a, b and c", wrapped as SQL comment lines. */
function list(items) {
  const text = items.length === 1 ? items[0] : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`
  const lines = [], words = text.split(' ')
  let line = ''
  for (const word of words) {
    if (line && (line + ' ' + word).length > 110) { lines.push(line); line = word } else line = line ? `${line} ${word}` : word
  }
  lines.push(line)
  return lines.join('\n-- ')
}

/** The revision that adds her new questions to the bank the course publishes. */
function planAdditions(entry, manifest, banks, earlier) {
  const { REVISION_ACTOR, publishedBankIds, publishedCbt, questionCreators } = require('./official-banks.cjs')
  const { classify } = require('./update-13dec-a-additions.cjs')
  const spec = config.ADDITIONS.find(row => row.migration === entry.migration)
  const previous = earlier.filter(plan => plan.contentKey === entry.contentKey).at(-1)
  assert.ok(previous && previous.migration === entry.revises && previous.code === entry.code && !previous.copyOf,
    `${entry.code}: revises ${entry.revises}, the last import on its course`)
  const live = publishedCbt(previous)
  const ids = publishedBankIds(previous)
  const questions = herQuestions(spec)
  // Her full bank (FIN-CM313): the questions the site publishes are in it under their ids, exactly as the site has them.
  const onSite = spec.full ? questions.filter(question => [...ids.values()].includes(question.id)) : []
  assert.equal(onSite.length, spec.full ?? 0, `${entry.code}: her full bank has the ${spec.full ?? 0} questions the site publishes`)
  // Her full bank is from before her context fix, so a question it rewords has her old text there.
  const reworded = new Map(contextRows().filter(row => row.code === entry.code).map(row => [row.id, row.before]))
  for (const question of onSite) {
    const record = live.find(row => ids.get(row.itemId) === question.id)
    const site = reworded.has(question.id) ? { ...record.payload, prompt: reworded.get(question.id) } : record.payload
    assert.deepEqual(question.payload, site, `${entry.code} ${question.id}: as the site has it`)
  }
  // The topics after the revision: the site's, and her new ones, in her order where she renumbers them.
  const before = previous.sections ?? previous.bank.topics
  const herTopics = [...new Map(questions.map(question => [question.number, question.topic])).entries()].sort((a, b) => a[0] - b[0])
  let sections
  if (spec.topicOrder === 'hers') {
    sections = herTopics.map(([, name]) => name)
    assert.deepEqual(herTopics.map(([number]) => number), sections.map((_, index) => index + 1), `${entry.code}: her topics are numbered 1 to ${sections.length}`)
    assert.deepEqual(sections.filter(name => !before.includes(name)), spec.newTopics, `${entry.code}: her new topics`)
    assert.deepEqual(before.filter(name => !sections.includes(name)), [], `${entry.code}: every topic of the site is one of hers`)
  } else {
    sections = [...before, ...(spec.newTopics ?? [])]
  }
  // The rest of her file, read by the duplicate rule.
  const hers = questions.filter(question => !onSite.includes(question))
  const { added, skipped } = classify(entry.code, hers, live.map(record => ({ bankId: ids.get(record.itemId), payload: record.payload })))
  assert.deepEqual(skipped.map(row => row.reason).reduce((counts, reason) => ({ ...counts, [reason]: (counts[reason] ?? 0) + 1 }), {}),
    spec.skipped ?? {}, `${entry.code}: the questions the duplicate rule skips`)
  const ever = new Set([...manifest.items.filter(item => item.courseId === previous.courseId).map(item => item.sourceKey),
    ...earlier.filter(plan => plan.courseId === previous.courseId).flatMap(plan => [...plan.keep, ...plan.add].map(row => row.sourceKey))])
  const creators = questionCreators(previous.courseId, manifest, earlier)
  const add = added.map(question => {
    assert.ok(!ever.has(question.sourceKey), `${entry.code} ${question.id}: a source key the course has had`)
    assert.ok(sections.includes(question.payload.section), `${entry.code} ${question.id}: in one of the course's topics`)
    const name = `${previous.courseId}|cbt_question|${question.sourceKey}`
    return { itemId: uuidV5(name), questionId: uuidV5(`question:${name}`), sourceKey: question.sourceKey, bankId: question.id,
      herId: question.herId, payload: question.payload }
  })
  const keep = live.map(record => {
    assert.ok(creators.has(record.itemId), `${entry.code} ${ids.get(record.itemId)}: its creator`)
    return { itemId: record.itemId, questionId: record.questionId, sourceKey: record.sourceKey, bankId: ids.get(record.itemId),
      createdBy: creators.get(record.itemId), from: record.revision, revise: false, revision: record.revision, payload: record.payload }
  })
  const counts = { published: live.length, kept: keep.length, revised: 0, retired: 0, added: add.length, bank: live.length + add.length }
  assert.deepEqual(counts, entry.expected, `${entry.code}: counts differ from the duplicate rule's`)
  // Every topic after the revision has questions.
  for (const topic of sections) {
    assert.ok([...keep, ...add].some(row => row.payload.section === topic), `${entry.code}: questions in "${topic}"`)
  }
  const bank = { code: entry.code, title: null, file: spec.file, path: `${config.SOURCE_DIR}/banks/${spec.file}`, batch: config.BATCH,
    questions: [...keep.map(row => ({ id: row.bankId, sourceKey: row.sourceKey, payload: row.payload })),
      ...add.map(row => ({ id: row.bankId, sourceKey: row.sourceKey, payload: row.payload }))], topics: sections, numbered: true }
  const moved = JSON.stringify(sections) !== JSON.stringify(before)
  const header = `-- It adds her new questions (${config.BATCH}) to the bank ${entry.revises} published: ${counts.added} questions
-- join their topics, as she wrote them${spec.renumber ? `, her ids ${spec.renumber.from}-${spec.renumber.to} numbered ${spec.renumber.from + spec.renumber.by}-${spec.renumber.to + spec.renumber.by} (owner, 20 Dec 2026)` : ''}.
-- Every question on the site stays exactly as it is, under the same item and question id.${skipped.length ? ` The ${skipped.length}
-- questions of her file the duplicate rule skips are not added (scripts/managed-content/update-13dec-a-additions.cjs).` : ''}${moved ? `
-- The course's practice topics become ${sections.length}: ${spec.topicOrder === 'hers' ? 'her topics in her order, two of them new' : `topic ${sections.length}, "${sections.at(-1)}", is new`}.` : ''}
`
  return { ...entry, v2: true, ...(moved ? {} : { keepsTopics: true }), header, courseId: previous.courseId, slug: previous.slug,
    actor: REVISION_ACTOR, keptActor: previous.actor, functionName: entry.migration.slice(15, -4), bank, sections,
    audited: live.map(record => ({ itemId: record.itemId, revision: record.revision })), keep, retire: [], retireRows: [], add,
    counts, title: null, changed: 0, changes: { prompt: [], options: [], explanation: [], section: [] }, notOnSite: [], shell: null,
    course: null, previous: previous.migration, skipped }
}

/** A copy's revision following its source (official-banks.cjs planCopyRevision), which defines again the function of each
 *  earlier revision whose revision of a question it revises, as this update's other revisions do. */
function planCopy(entry, manifest, banks, earlier) {
  const { planCopyRevision } = require('./official-banks.cjs')
  const { redefines, extraRevoke, ...plan } = planCopyRevision(entry, manifest, banks, earlier)
  const source = earlier.find(other => other.migration === plan.source)
  assert.ok(source?.calc20Dec, `${entry.code}: follows a revision of this update`)
  return { ...plan, ...redefinitions(entry, plan.keep, earlier, manifest) }
}

/** The plan of one of this update's bank revisions. */
function planImport20Dec(entry, manifest, banks, earlier) {
  if (entry.copyOf) return planCopy(entry, manifest, banks, earlier)
  return entry.calc20Dec === 'context' ? planContext(entry, manifest, banks, earlier) : planAdditions(entry, manifest, banks, earlier)
}

/** Whether a bank import is one of this update's (a copy's revision included). */
const owns = plan => config.bankImports().some(entry => entry.migration === plan.migration)

module.exports = { contextRows, herQuestions, owns, parseCsv, planImport20Dec, sourceFile }
