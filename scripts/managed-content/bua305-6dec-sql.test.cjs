const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const files = ['20261206100000_bua305_6dec_guide.sql', '20261206110000_bua305_6dec_theory.sql']
const read = file => fs.readFileSync(path.join(__dirname, '../../supabase/migrations', file), 'utf8')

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

test('both generated BUA305 migrations keep table aliases distinct from PL/pgSQL variables', () => {
  for (const file of files) assertDistinctAliases(read(file))
})

test('the alias audit rejects a table alias that shadows one of the functions\' variables', () => {
  const safe = read(files[0])
  const shadowed = safe.replace('select published_revision into parent_published from public.managed_content_items where',
    'select i.published_revision into parent_published from public.managed_content_items i where')
  assert.notEqual(shadowed, safe)
  assert.throws(() => assertDistinctAliases(shadowed), /table alias i shadows a PL\/pgSQL variable/)
})

test('each migration publishes one item of BUA305 and nothing else: its document names the one item', () => {
  for (const [file, key] of [[files[0], 'guide-topic:3'], [files[1], 'theory-answer:BUA305-T006']]) {
    const sql = read(file)
    const chunks = [...sql.matchAll(/values \('bua305_6dec_(?:guide|theory)', (\d+), \$bua305_6dec\$([\s\S]*?)\$bua305_6dec\$\);/g)]
    const doc = JSON.parse(chunks.sort((a, b) => a[1] - b[1]).map(match => match[2]).join(''))
    assert.deepEqual(doc.items.map(item => [item.code, item.sourceKey, item.base]), [['BUA305', key, 1]])
    assert.match(sql, /content_key = 'financial-management' for update/)
  }
})
