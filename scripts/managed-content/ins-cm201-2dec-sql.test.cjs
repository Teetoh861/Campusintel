const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const files = ['20261202130000_ins_cm201_2dec_guide.sql', '20261202140000_ins_cm201_2dec_theory.sql']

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

test('both generated INS-CM201 migrations keep table aliases distinct from PL/pgSQL variables', () => {
  for (const file of files) assertDistinctAliases(fs.readFileSync(path.join(__dirname, '../../supabase/migrations', file), 'utf8'))
})

test('the alias audit rejects the original record and table alias collision', () => {
  const safe = fs.readFileSync(path.join(__dirname, '../../supabase/migrations', files[0]), 'utf8')
  const original = safe.replace(/\bexisting_item\b/g, 'i')
  assert.notEqual(original, safe)
  assert.throws(() => assertDistinctAliases(original), /table alias i shadows a PL\/pgSQL variable/)
})
