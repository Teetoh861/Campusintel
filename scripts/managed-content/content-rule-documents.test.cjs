// Check the generated documents against private.content_rule_source's storage contract.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')

const MIGRATIONS = path.resolve(__dirname, '../../supabase/migrations')
const MINIMUM_DOCUMENTS = 11
const hash = text => crypto.createHash('sha256').update(text, 'utf8').digest('hex')

function validate(head, chunks) {
  const ordered = [...chunks].sort((a, b) => a.ordinal - b.ordinal)
  assert.equal(ordered.length, head.count, `${head.rule}: chunk count`)
  assert.deepEqual(ordered.map(chunk => chunk.ordinal), Array.from({ length: head.count }, (_, n) => n + 1),
    `${head.rule}: every ordinal exactly once`)
  const text = ordered.map(chunk => chunk.text).join('')
  assert.equal(hash(text), head.sha256, `${head.rule}: SHA-256`)
  const document = JSON.parse(text)
  assert.equal(document.rule, head.rule, `${head.rule}: document rule must match its stored rule`)
  return document
}

function documents() {
  const found = []
  for (const file of fs.readdirSync(MIGRATIONS).filter(file => file.endsWith('.sql'))) {
    const sql = fs.readFileSync(path.join(MIGRATIONS, file), 'utf8')
    const heads = [...sql.matchAll(/insert into private\.content_rules\s*\(rule,\s*chunks,\s*sha256\) values \('([a-z0-9_]+)',\s*(\d+),\s*'([a-f0-9]{64})'\);/g)]
      .map(match => ({ rule: match[1], count: Number(match[2]), sha256: match[3] }))
    if (!heads.length) continue
    const chunks = [...sql.matchAll(/insert into private\.content_rule_chunks\s*\(rule,\s*ordinal,\s*chunk\) values \('([a-z0-9_]+)',\s*(\d+),\s*(\$[a-z0-9_]+\$)([\s\S]*?)\3\);/g)]
      .map(match => ({ rule: match[1], ordinal: Number(match[2]), text: match[4] }))
    assert.ok(chunks.every(chunk => heads.some(head => head.rule === chunk.rule)), `${file}: every chunk has a head`)
    for (const head of heads) found.push({ head, chunks: chunks.filter(chunk => chunk.rule === head.rule) })
  }
  assert.ok(found.length >= MINIMUM_DOCUMENTS, 'all eleven current content-rule documents were discovered')
  assert.ok(found.some(entry => entry.head.rule === 'ins_cm201_2dec_guide'))
  assert.ok(found.some(entry => entry.head.rule === 'ins_cm201_2dec_theory'))
  assert.ok(found.some(entry => entry.head.rule === 'bua305_6dec_guide'))
  assert.ok(found.some(entry => entry.head.rule === 'bua305_6dec_theory'))
  assert.ok(found.some(entry => entry.head.rule === 'lag_fin343_10dec_guide'))
  assert.ok(found.some(entry => entry.head.rule === 'lag_fin343_10dec_theory'))
  return found
}

test('every generated content-rule document carries its stored rule and satisfies the migration guard', () => {
  const all = documents()
  assert.equal(new Set(all.map(entry => entry.head.rule)).size, all.length, 'one document for each rule')
  for (const { head, chunks } of all) validate(head, chunks)
})

test('a missing or mismatched document rule is rejected even when its chunks and checksum are valid', () => {
  for (const { head, chunks } of documents()) {
    const original = validate(head, chunks)
    for (const replacement of [undefined, 'another_rule']) {
      const changed = { ...original, rule: replacement }
      const text = JSON.stringify(changed)
      assert.throws(() => validate({ ...head, count: 1, sha256: hash(text) }, [{ ordinal: 1, text }]),
        /document rule must match its stored rule/)
    }
  }
})
