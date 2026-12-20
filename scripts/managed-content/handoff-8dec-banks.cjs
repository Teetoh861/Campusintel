const assert = require('node:assert/strict')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const { uuidV5 } = require('./source-manifest.cjs')

/** The comparison runs Python's actual difflib implementation, not an approximation of it. */
function duplicates(live, owner) {
  return JSON.parse(execFileSync('python3', [path.join(__dirname, 'handoff-8dec-duplicates.py')],
    { input: JSON.stringify({ live, owner }), encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }))
}

/** Preserve every published identity and payload; only GST111's section can change. */
function bankPlan(entry, manifest, banks, earlier) {
  const { bankFor, publishedCbt, publishedBankIds, REVISION_ACTOR } = require('./official-banks.cjs')
  const previous = earlier.filter(plan => plan.code === entry.code).at(-1)
  assert.equal(previous?.migration, entry.revises)
  const raw = bankFor(banks, entry.code, entry.batch)
  assert.ok(raw)
  const ids = publishedBankIds(previous)
  const live = publishedCbt(previous).map(row => ({ ...row, id: ids.get(row.itemId) }))
  let bank = raw, audit = null
  if (entry.code === 'GST111') {
    audit = duplicates(live, raw.questions)
    assert.deepEqual([raw.questions.length, audit.distinct, audit.added.length], [1641, 750, 375])
    const oldTopics = previous.sections ?? previous.bank.topics
    const kept = live.map(row => {
      const old = oldTopics.indexOf(row.payload.section) + 1
      assert.ok(old > 0)
      const fallback = old === 14 ? 13 : old === 15 ? 14 : old
      const section = audit.topics[row.id] ?? raw.topics[fallback - 1]
      return { id: row.id, sourceKey: row.sourceKey, payload: { ...row.payload, section } }
    })
    bank = { ...raw, questions: [...kept, ...raw.questions.filter(q => audit.added.includes(q.id))] }
  }
  const byId = new Map(bank.questions.map(q => [q.id, q]))
  const creators = new Map(manifest.items.filter(i => i.courseId === previous.courseId).map(i => [i.itemId, manifest.actor]))
  for (const plan of earlier.filter(p => p.courseId === previous.courseId)) for (const row of plan.add) creators.set(row.itemId, plan.actor)
  const keep = live.map(row => {
    const question = byId.get(row.id)
    assert.ok(question, `${entry.code} ${row.id}: every live question remains`)
    const comparable = payload => entry.code === 'GST111' ? { ...payload, section: null } : payload
    assert.deepEqual(comparable(question.payload), comparable(row.payload), `${entry.code} ${row.id}: no live text, option, answer or explanation changes`)
    const revise = question.payload.section !== row.payload.section
    return { itemId: row.itemId, questionId: row.questionId, sourceKey: row.sourceKey, bankId: row.id,
      createdBy: creators.get(row.itemId), from: row.revision, revise, revision: row.revision + Number(revise), payload: question.payload }
  })
  const onSite = new Set(live.map(q => q.id))
  const add = bank.questions.filter(q => !onSite.has(q.id)).map(q => {
    assert.ok(q.payload.options.every(option => option.trim().length > 0), `${entry.code} ${q.id}: published options are nonempty`)
    const name = `${previous.courseId}|cbt_question|${q.sourceKey}`
    return { itemId: uuidV5(name), questionId: uuidV5(`question:${name}`), sourceKey: q.sourceKey, payload: q.payload }
  })
  const counts = { published: live.length, kept: keep.length, revised: keep.filter(q => q.revise).length,
    retired: 0, added: add.length, bank: bank.questions.length }
  assert.deepEqual(counts, entry.expected, `${entry.code}: audited totals`)
  return { ...entry, v2: true, courseId: previous.courseId, slug: previous.slug, actor: REVISION_ACTOR,
    keptActor: previous.actor, functionName: entry.migration.slice(15, -4), bank, sections: raw.topics,
    audited: live.map(q => ({ itemId: q.itemId, revision: q.revision })), keep, add, retire: [], retireRows: [],
    counts, title: null, changed: counts.revised, changes: { prompt: [], options: [], explanation: [], section: keep.filter(q => q.revise).map(q => q.bankId) },
    notOnSite: [], shell: null, course: null, previous: previous.migration, audit,
    // GST111 revises a first import, whose kept set is empty; no earlier payload revision is changed.
  }
}
module.exports = { bankPlan, duplicates }
