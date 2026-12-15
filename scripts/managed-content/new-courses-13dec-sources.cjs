// Copy only the authorized owner files, byte for byte, and generate their source manifests. The owner folder is read only.
// node scripts/managed-content/new-courses-13dec-sources.cjs <owner-folder> [--check]
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const { unzipSync } = require('fflate')
const { BATCH, COURSES } = require('./new-courses-13dec-config.cjs')
const { readyMaterialsBank, convertQuestion } = require('./official-banks.cjs')
const { parseCover, parseTopic } = require('./study-guides/parse.cjs')
const { sourceDigests, MANIFEST_PATH } = require('./study-guides.cjs')
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex')

/** Validate every source before writing anything, then return exact source copies and their manifest rows. */
function sourceOutputs(owner) {
  const outputs = [], bankRows = [], theoryRows = []
  for (const course of COURSES) {
    const dir = path.join(owner, course.folder)
    const files = unzipSync(fs.readFileSync(path.join(dir, '1 Study guide', `${course.source}_Study_Guide_Platform_Files.zip`)))
    const names = Object.keys(files).filter(name => /^T\d+\.md$/.test(name)).sort((a, b) => Number(a.slice(1, -3)) - Number(b.slice(1, -3)))
    assert.deepEqual(names, Array.from({ length: course.topics + 1 }, (_, n) => `T${n}.md`), `${course.code}: every guide topic`)
    const cover = parseCover(Buffer.from(files['T0.md']).toString('utf8'), `${course.code}/T0.md`)
    assert.equal(cover.cover[1], `**${course.title}**`, `${course.code}: source title`)
    assert.equal(cover.cover[2], `**Study Guide · ${course.level}L · First Semester · ${course.units} Units**`, `${course.code}: cover units`)
    const topics = names.slice(1).map(name => parseTopic(Buffer.from(files[name]).toString('utf8'), `${course.code}/${name}`))
    for (const name of names) outputs.push([path.join(__dirname, 'study-guides/source', course.code, name), Buffer.from(files[name])])
    if (course.bankTime) {
      const name = `${course.source}_Question_Bank.json`, bytes = fs.readFileSync(path.join(dir, '2 Practice questions', name))
      const bank = readyMaterialsBank(JSON.parse(bytes.toString('utf8')), { course: course.code, file: name })
      assert.equal(bank.count, course.questions)
      assert.deepEqual(bank.topics, topics.map(topic => topic.title))
      assert.equal(new Set(bank.questions.map(q => q.id)).size, bank.count)
      bank.questions.forEach(q => convertQuestion(q, `${course.code}:${q.id}`))
      const file = `${BATCH}/${course.source}/${name}`
      outputs.push([path.join(__dirname, 'official-banks/source', file), bytes])
      bankRows.push([file, BATCH, course.code, bank.count, bank.topics.length, bytes.length, hash(bytes)].join(','))
    }
    if (course.theory) {
      const name = `${course.source}_Theory_Questions.json`, bytes = fs.readFileSync(path.join(dir, '3 Theory practice', name))
      assert.equal(JSON.parse(bytes.toString('utf8')).length, course.theory)
      const file = `${course.source}/${name}`
      outputs.push([path.join(__dirname, 'theory-packs/source-2026-12-13', file), bytes])
      theoryRows.push([file, course.code, course.theory, bytes.length, hash(bytes)].join(','))
    }
  }
  const bankManifest = path.join(__dirname, 'official-banks/source/MANIFEST.csv')
  const current = fs.readFileSync(bankManifest, 'utf8')
  const original = execFileSync('git', ['show', 'HEAD:scripts/managed-content/official-banks/source/MANIFEST.csv'],
    { cwd: path.resolve(__dirname, '../..'), encoding: 'utf8' })
  const newFiles = new Set(bankRows.map(row => row.split(',')[0]))
  const priorRows = text => text.trimEnd().split(/\r?\n/).filter(row => !newFiles.has(row.split(',')[0]))
  assert.deepEqual(priorRows(current), priorRows(original), 'do not overwrite unrelated manifest edits')
  const prior = original.split(/(?<=\n)/).filter(row => !newFiles.has(row.split(',')[0])).join('')
  outputs.push([bankManifest, prior + (prior.endsWith('\n') ? '' : '\n') + bankRows.join('\n') + '\n'])
  outputs.push([path.join(__dirname, 'theory-packs/source-2026-12-13/MANIFEST.csv'),
    'file,course,questions,bytes,sha256\n' + theoryRows.join('\n') + '\n'])
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'))
  const files = { ...sourceDigests() }
  for (const [file, bytes] of outputs.filter(([name]) => name.includes('/study-guides/source/'))) {
    files[path.relative(path.join(__dirname, 'study-guides/source'), file).split(path.sep).join('/')] = hash(bytes)
  }
  manifest.files = Object.fromEntries(Object.entries(files).sort(([a], [b]) => a < b ? -1 : 1))
  outputs.push([MANIFEST_PATH, JSON.stringify(manifest, null, 2) + '\n'])
  return outputs
}

if (require.main === module) {
  const owner = fs.realpathSync(process.argv[2]), check = process.argv[3] === '--check'
  const outputs = sourceOutputs(owner)
  for (const [file, bytes] of outputs) {
    assert.ok(!path.resolve(file).startsWith(owner + path.sep), 'never write inside the owner folder')
    if (check) assert.deepEqual(fs.readFileSync(file), Buffer.from(bytes), `${file}: differs from owner source`)
    else { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, bytes) }
  }
  process.stdout.write(`${check ? 'Checked' : 'Imported'} ${outputs.length} source files and manifests.\n`)
}
module.exports = { sourceOutputs }
