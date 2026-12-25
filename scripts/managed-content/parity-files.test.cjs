// scripts/managed-content/parity-files.test.cjs — Every course's published snapshot is in exactly one department's parity test.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { test } = require('node:test')
const { PARITY_FILES, PARITY_FILE_LIMIT, TESTS, isParityTest, parityFiles } = require('./parity-files.cjs')

const course = contentKey => ({ contentKey })
const listed = () => Object.values(PARITY_FILES).flat()

test('each course goes to one file, in the order it was given, and only the shared file checks the whole repository', () => {
  const files = { shared: ['c'], first: ['d', 'a'], second: ['b'] }
  const split = parityFiles(['a', 'b', 'c', 'd'].map(course), files)
  assert.deepEqual(split.map(file => [file.name, file.courses.map(row => row.contentKey), file.wholeRepository]),
    [['shared', ['c'], true], ['first', ['a', 'd'], false], ['second', ['b'], false]])
  assert.equal(new Set(split.map(file => file.filename)).size, 3)
  assert.ok(split.every(file => isParityTest(file.filename)))
})

test('a course in no file, in two files, or listed but gone stops the build', () => {
  assert.throws(() => parityFiles([course('a'), course('new')], { shared: ['a'] }), /new: in no parity file/)
  assert.throws(() => parityFiles([course('a')], { shared: ['a'], first: ['a'] }), /a: listed in the shared and the first parity files/)
  assert.throws(() => parityFiles([course('a')], { shared: ['a', 'gone'] }), /gone: in the shared parity file, but not a course/)
  assert.throws(() => parityFiles([course('a'), course('a')], { shared: ['a'] }), /one course a content key/)
})

test('the single file the department ones took the place of is a parity test too, so it is never left beside them', () => {
  assert.ok(isParityTest('supabase/tests/repository_content_parity.test.sql'))
  assert.ok(!isParityTest('supabase/tests/official_banks.test.sql'))
})

test('the committed files hold the seven checks of every course once, the ten of the repository once, and are small enough', () => {
  const split = parityFiles(listed().map(course))
  assert.deepEqual(fs.readdirSync(TESTS).filter(isParityTest).sort(), split.map(file => file.filename.split('/').at(-1)).sort())
  let checks = 0
  for (const file of split) {
    const source = fs.readFileSync(file.filename, 'utf8')
    assert.ok(Buffer.byteLength(source) <= PARITY_FILE_LIMIT, `${file.name}: size`)
    const named = [...source.matchAll(/^ {2}'([a-z0-9-]+): (?:[a-z_]+ published payload and identity match source|CBT questions are withheld from the student content read)'\);$/gm)]
      .map(match => match[1])
    assert.deepEqual([...new Set(named)].sort(), file.courses.map(row => row.contentKey).sort(), `${file.name}: its courses`)
    assert.equal(named.length, file.courses.length * 7, `${file.name}: seven checks a course`)
    const all = source.match(/^select (?:is|ok)\(/gm).length
    assert.equal(all - named.length, file.wholeRepository ? 10 : 0, `${file.name}: the checks of the whole repository`)
    checks += all
  }
  assert.equal(checks, listed().length * 7 + 10)
})
