// scripts/managed-content/package-24dec-import.cjs — Copies the files of the courses built so far out of the owner's package of
// 24 Dec 2026, byte for byte, into package-24dec/, with a manifest. The package is untrusted data: it is read from outside
// the repository, only while its SHA-256 is the one in the config, and only as bytes; every entry's name, size, encoding and
// shape is checked before anything is written, and nothing in it is run.
//   node scripts/managed-content/package-24dec-import.cjs <package.zip> [--check]
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const { COURSES, PACKAGE } = require('./package-24dec-config.cjs')

const ROOT = path.resolve(__dirname, '../..')
const SOURCE = path.join(__dirname, 'package-24dec')
const LIMITS = { package: 250e6, department: 12e6, json: 4e6, topic: 250e3, entries: 200 }
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const text = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max
const fields = (value, names) => value !== null && typeof value === 'object' && !Array.isArray(value)
  && JSON.stringify(Object.keys(value).sort()) === JSON.stringify([...names].sort())
const ID = /^[A-Z][A-Za-z0-9]*(?:-[A-Za-z0-9]+)*$/

// The made-up address AMS103's lesson on e-mail shows as an example, on the site already.
const EXAMPLE_ADDRESS = 'ade.bello@gmail.com'

/** Her text as bytes that are UTF-8, with no byte order mark, carriage return or control character. */
function decoded(bytes, where) {
  const value = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
  // eslint-disable-next-line no-control-regex
  assert.ok(!/[\uFEFF\r\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(value), `${where}: a control character`)
  const addresses = value.match(/[\w.+-]+@[\w-]+\.[\w.]+/g) ?? []
  assert.ok(addresses.every(address => address.startsWith('hello@campusintell.com') || address === EXAMPLE_ADDRESS), `${where}: an address that is not CampusIntell's`)
  return value
}

const SHAPES = {
  bank: (list, where, { questions }) => {
    assert.equal(list.length, questions, `${where}: ${questions} questions`)
    for (const row of list) {
      assert.ok(fields(row, ['id', 'topic', 'question', 'options', 'answer', 'explanation']), `${where} ${row?.id}: fields`)
      const letters = Object.keys(row.options)
      assert.ok(letters.length >= 2 && letters.length <= 5 && letters.join('') === 'ABCDE'.slice(0, letters.length) && letters.includes(row.answer),
        `${where} ${row.id}: options A to E in order, the answer one of them`)
      assert.ok(text(row.question, 10000) && text(row.explanation, 10000) && text(row.topic, 240) && letters.every(letter => text(row.options[letter], 2000)),
        `${where} ${row.id}: text`)
      assert.equal(new Set(letters.map(letter => row.options[letter].trim())).size, letters.length, `${where} ${row.id}: an option twice`)
    }
  },
  theory: (list, where, { theory }) => {
    assert.equal(list.length, theory, `${where}: ${theory} theory questions`)
    for (const row of list) {
      // ACC121's two say which past paper each is from. The site has no place for it.
      const { source = 'none', ...rest } = row ?? {}
      assert.ok(fields(rest, ['id', 'topic', 'question', 'marks', 'model_answer', 'marking_points']) && text(source, 2000), `${where} ${row?.id}: fields`)
      assert.ok(text(row.question, 20000) && text(row.model_answer, 200000) && text(row.topic, 240) && typeof row.marks === 'number'
        && row.marks >= 0.5 && row.marks <= 100 && Array.isArray(row.marking_points) && row.marking_points.length > 0
        && row.marking_points.every(point => text(point, 2000)), `${where} ${row.id}: text and marks`)
    }
  },
  formulas: (list, where, { formulas }, code) => {
    assert.equal(list.length, formulas, `${where}: ${formulas} formulas`)
    for (const row of list) {
      assert.ok(fields(row, ['id', 'course', 'topic', 'name', 'formula']) && text(row.course, 240) && row.course.split(' ')[0] === code && text(row.topic, 240) && text(row.name, 1000)
        && text(row.formula, 10000), `${where} ${row?.id}: fields`)
    }
  },
}

/** The files of one course: {name, bytes, kind}, checked. Only the files named here are ever copied: her notes to the builder and
 *  GST112's and GST212's extra past questions, which she marks not to upload, stay in the package. */
function courseFiles(entries, course) {
  const { code, expected } = course, base = `${PACKAGE.root}/${code}/`, files = []
  const take = (name, kind, limit) => {
    const bytes = entries[base + name]
    assert.ok(bytes && bytes.length > 0 && bytes.length <= limit, `${code}/${name}: there, and of a size it can have`)
    files.push({ name: name.replace(`${code}_Study_Guide_Platform_Files/`, 'guide/'), bytes: Buffer.from(bytes), kind, source: decoded(bytes, `${code}/${name}`) })
  }
  for (const [name, kind, count] of [['Question_Bank', 'bank', expected.questions], ['Theory_Questions', 'theory', expected.theory], ['Formulas', 'formulas', expected.formulas]]) {
    if (count) take(`${code}_${name}.json`, kind, LIMITS.json)
    else assert.ok(!entries[`${base}${code}_${name}.json`], `${code}: a file of hers the config does not count, ${name}`)
  }
  take('CHANGES.json', 'changes', LIMITS.json)
  const topics = Object.keys(entries).filter(name => name.startsWith(`${base}${code}_Study_Guide_Platform_Files/`) && name.endsWith('.md'))
  assert.equal(topics.length, expected.topics + 1, `${code}: a home page and ${expected.topics} topics`)
  for (let number = 0; number <= expected.topics; number++) take(`${code}_Study_Guide_Platform_Files/T${number}.md`, 'topic', LIMITS.topic)
  for (const file of files.filter(entry => SHAPES[entry.kind])) {
    const list = JSON.parse(file.source), where = `${code}/${file.name}`
    assert.ok(Array.isArray(list), `${where}: a list`)
    SHAPES[file.kind](list, where, expected, code)
    assert.ok(list.every(row => ID.test(row.id) && row.id.length <= 60) && new Set(list.map(row => row.id)).size === list.length, `${where}: one plain id each`)
  }
  const changes = JSON.parse(files.find(file => file.kind === 'changes').source)
  assert.ok(Array.isArray(Array.isArray(changes) ? changes : changes?.changes), `${code}/CHANGES.json: her list of changes`)
  return files
}

/** Everything to write, from the package's bytes: [filename, bytes]. */
function sourceOutputs(bytes) {
  const { unzipSync } = require('fflate')
  assert.ok(bytes.length <= LIMITS.package && hash(bytes) === PACKAGE.sha256, 'the package is the one the config names')
  const safe = (name, where) => assert.ok(!name.startsWith('/') && !name.includes('\\') && !name.includes('\0') && !/^[A-Za-z]:/.test(name)
    && !name.split('/').includes('..'), `${where}: an entry that would leave its folder`)
  const wanted = COURSES.filter(course => !course.copyOf), found = new Map()
  // One department zip at a time: opened to read its names, then only the wanted courses' text files are inflated.
  const outer = []
  unzipSync(bytes, { filter: file => { safe(file.name, 'the package'); outer.push(file); return false } })
  for (const entry of outer.filter(file => file.name.endsWith('.zip'))) {
    assert.ok(entry.originalSize <= LIMITS.department, `${entry.name}: size`)
    const inner = unzipSync(bytes, { filter: file => file.name === entry.name })[entry.name]
    const files = unzipSync(inner, { filter: file => {
      safe(file.name, entry.name)
      const course = wanted.find(row => file.name.startsWith(`${PACKAGE.root}/${row.code}/`))
      return Boolean(course) && /\.(?:json|md)$/.test(file.name) && file.originalSize <= LIMITS.json
    } })
    for (const course of wanted) {
      if (!Object.keys(files).some(name => name.startsWith(`${PACKAGE.root}/${course.code}/`))) continue
      assert.ok(!found.has(course.code), `${course.code}: in one department's zip`)
      assert.ok(Object.keys(files).length <= LIMITS.entries, `${entry.name}: entries`)
      found.set(course.code, courseFiles(files, course))
    }
  }
  assert.deepEqual([...found.keys()].sort(), wanted.map(course => course.code).sort(), 'every course of the config is in the package')
  const outputs = [], rows = []
  for (const { code } of wanted) {
    for (const { name, bytes: content } of found.get(code)) {
      outputs.push([path.join(SOURCE, code, name), content])
      rows.push([`${code}/${name}`, code, content.length, hash(content)].join(','))
    }
  }
  return [...outputs, [path.join(SOURCE, 'MANIFEST.csv'), Buffer.from(`file,course,bytes,sha256\n${rows.join('\n')}\n`)]]
}

/** A committed file of hers, checked against the manifest before it is read. */
let manifest = null
function sourceFile(file) {
  manifest ??= new Map(fs.readFileSync(path.join(SOURCE, 'MANIFEST.csv'), 'utf8').trim().split('\n').slice(1).map(line => {
    const [name, course, size, sha256] = line.split(',')
    return [name, { course, size: Number(size), sha256 }]
  }))
  const row = manifest.get(file), bytes = fs.readFileSync(path.join(SOURCE, file))
  assert.ok(row && bytes.length === row.size && hash(bytes) === row.sha256, `package-24dec/${file}: differs from its manifest`)
  return bytes.toString('utf8')
}

/** Her files of one course, read back: the lists, her changes and the guide's topics in order (0 is the home page). */
function readCourse(code) {
  const { expected } = COURSES.find(course => course.code === code)
  // One export has the letter apostrophe U+02BC (employers\u02bc) where the site has the usual one.
  const json = name => JSON.parse(sourceFile(`${code}/${name}`).replaceAll('\u02bc', '\u2019')), changes = json('CHANGES.json')
  return { bank: expected.questions ? json(`${code}_Question_Bank.json`) : [], theory: expected.theory ? json(`${code}_Theory_Questions.json`) : [],
    formulas: expected.formulas ? json(`${code}_Formulas.json`) : [], changes: Array.isArray(changes) ? changes : changes.changes,
    guide: Array.from({ length: expected.topics + 1 }, (_, number) => sourceFile(`${code}/guide/T${number}.md`)) }
}

if (require.main === module) {
  const [file, flag] = process.argv.slice(2)
  assert.ok(file && (flag === undefined || flag === '--check'), 'Usage: node scripts/managed-content/package-24dec-import.cjs <package.zip> [--check]')
  const real = fs.realpathSync(file)
  assert.ok(!real.startsWith(ROOT + path.sep), 'the package is read from outside the repository')
  const outputs = sourceOutputs(fs.readFileSync(real))
  for (const [name, bytes] of outputs) {
    if (flag) assert.ok(fs.readFileSync(name).equals(bytes), `${path.relative(ROOT, name)}: differs from the package`)
    else { fs.mkdirSync(path.dirname(name), { recursive: true }); fs.writeFileSync(name, bytes) }
  }
  process.stdout.write(`${flag ? 'Checked' : 'Imported'} ${outputs.length - 1} files of ${COURSES.filter(course => !course.copyOf).length} courses.\n`)
}

module.exports = { SHAPES, SOURCE, decoded, readCourse, sourceFile, sourceOutputs }
