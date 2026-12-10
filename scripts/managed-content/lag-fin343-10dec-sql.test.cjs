const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const files = { bank: '20261210210000_official_bank_lag_fin343_10dec_revision.sql', guide: '20261210210100_lag_fin343_10dec_guide.sql',
  theory: '20261210210200_lag_fin343_10dec_theory.sql' }
const read = file => fs.readFileSync(path.join(__dirname, '../../supabase/migrations', file), 'utf8')
const COURSE = '92999a70-80e8-5bc3-9e18-4f669d34f7ec'

/** The INS-CM201 layer's audit (ins-cm201-2dec-sql.test.cjs): no table alias may shadow a PL/pgSQL variable. */
function assertDistinctAliases(sql) {
  let functions = 0
  for (const match of sql.matchAll(/language plpgsql[\s\S]*?as (\$[a-z_]*\$)([\s\S]*?)\1;/g)) {
    const body = match[2]
    const declarations = /\bdeclare\s+([\s\S]*?)\bbegin\b/.exec(body)?.[1] ?? ''
    const variables = new Set([...declarations.matchAll(/^\s*(\w+)\s+/gm)].map(row => row[1]))
    const aliases = [...body.matchAll(/\b(?:from|join)\s+(?:public|private)\.\w+\s+(?:as\s+)?(\w+)/g)]
      .map(row => row[1]).filter(name => !['where', 'order', 'join', 'left', 'right', 'inner', 'for'].includes(name))
    for (const alias of aliases) assert.ok(!variables.has(alias), `table alias ${alias} shadows a PL/pgSQL variable`)
    functions++
  }
  assert.ok(functions >= 2, 'the state and publication function bodies were checked')
}

/** A layer's document, rebuilt from its chunks. */
function documentOf(sql, rule) {
  const chunks = [...sql.matchAll(new RegExp(`values \\('${rule}', (\\d+), \\$lag_fin343_10dec\\$([\\s\\S]*?)\\$lag_fin343_10dec\\$\\);`, 'g'))]
  return JSON.parse(chunks.sort((a, b) => a[1] - b[1]).map(match => match[2]).join(''))
}

test('the guide and theory migrations keep table aliases distinct from PL/pgSQL variables', () => {
  for (const file of [files.guide, files.theory]) assertDistinctAliases(read(file))
})

test('the alias audit rejects a table alias that shadows one of the functions\' variables', () => {
  const safe = read(files.guide)
  const shadowed = safe.replace(/\bother_item\b/g, 'i')
  assert.notEqual(shadowed, safe)
  assert.throws(() => assertDistinctAliases(shadowed), /table alias i shadows a PL\/pgSQL variable/)
})

test('each layer publishes LAG-FIN343 items alone and checks the course\'s other items against its audited set', () => {
  const guide = documentOf(read(files.guide), 'lag_fin343_10dec_guide')
  assert.deepEqual(guide.items.map(item => [item.code, item.kind, item.sourceKey, item.base]), [['LAG-FIN343', 'note', 'guide-topic:2', 1],
    ['LAG-FIN343', 'note', 'guide-topic:3', 1], ['LAG-FIN343', 'note', 'guide-topic:4', 2], ['LAG-FIN343', 'note', 'guide-topic:5', 2],
    ['LAG-FIN343', 'note', 'guide-topic:8', 1]])
  assert.equal(Object.keys(guide.audited).length, 10)
  const theory = documentOf(read(files.theory), 'lag_fin343_10dec_theory')
  assert.equal(theory.items.length, 21)
  assert.ok(theory.items.every(item => item.code === 'LAG-FIN343' && item.courseId === COURSE && item.base === 0))
  assert.equal(Object.keys(theory.audited).length, 105)
  for (const file of [files.guide, files.theory]) {
    const sql = read(file)
    assert.match(sql, /content_key = 'econometrics-finance' for update/)
    assert.match(sql, /if others is distinct from doc->'audited' then/)
    // Nothing here renumbers or rewrites a question a student may have answered, so no student-evidence guard is needed.
    assert.doesNotMatch(sql, /question_reports|plan_use_events/)
  }
})

test('every migration of the update writes through UPDATE statements with a WHERE and deletes nothing', () => {
  for (const file of Object.values(files)) {
    const sql = read(file)
    assert.doesNotMatch(sql, /\bdelete\s+from\b/i, `${file}: no delete`)
    const updates = [...sql.matchAll(/\bupdate\s+(?:public|private)\.\w+[\s\S]*?;/gi)].map(match => match[0])
    assert.ok(updates.length > 0 && updates.every(statement => /\bwhere\b/i.test(statement)), `${file}: every update has a where`)
  }
})

test('the bank migration adds 20 questions, rewords six, and defines the 30 Nov revision\'s function again', () => {
  const sql = read(files.bank)
  assert.match(sql, /-- 168 published before: 168 kept \(6 with a new revision/)
  assert.match(sql, /0 retired \(unpublished, never deleted\); 20 added; 188 published after\./)
  assert.match(sql, /create or replace function private\.official_bank_lag_fin343_wording_revision\(p_action text\)/)
  assert.match(sql, /revoke all on function private\.official_bank_lag_fin343_10dec_revision\(text\), private\.official_bank_lag_fin343_wording_revision\(text\) from public, anon, authenticated, service_role;/)
  assert.match(sql, /select private\.official_bank_lag_fin343_10dec_revision\('apply'\);\n$/)
})
