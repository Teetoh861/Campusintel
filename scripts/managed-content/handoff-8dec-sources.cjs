// Copy authorized sources verbatim; never write into either owner directory.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { unzipSync } = require('fflate')
const { BATCH, GST_BATCH, COURSES, FINANCE, REPLACED, ARCHIVE, ARCHIVE_DIR, GUIDE_DIR } = require('./handoff-8dec-config.cjs')
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const ROOT = path.resolve(__dirname, '../..')

function find(dir, name) {
  const matches = fs.readdirSync(dir, { recursive: true }).filter(file => path.basename(file) === name)
  assert.equal(matches.length, 1, `${name}: exactly one authorized source`)
  return path.join(dir, matches[0])
}

/** Exact source copies, original guide snapshots and digest manifests, without touching unrelated rows. */
function sourceOutputs(owner8, owner13) {
  const outputs = [], bankRows = [], theoryRows = [], archiveRows = []
  for (const course of COURSES) {
    const code = course.code
    const zipName = `${code}_Study_Guide_Platform_Files.zip`
    const zip = fs.readFileSync(find(owner8, zipName)), files = unzipSync(zip)
    const names = Object.keys(files).filter(name => /^T\d+\.md$/.test(name)).sort((a, b) => +a.slice(1, -3) - +b.slice(1, -3))
    assert.deepEqual(names, Array.from({ length: course.topics + 1 }, (_, n) => `T${n}.md`))
    outputs.push([path.join(__dirname, 'handoff-8dec/source', code, zipName), zip])
    archiveRows.push([`${code}/${zipName}`, zip.length, hash(zip)])
    if (REPLACED.includes(code)) {
      const archived = path.join(ARCHIVE_DIR, code)
      const previous = fs.existsSync(archived) ? archived : path.join(GUIDE_DIR, code)
      for (const name of fs.readdirSync(previous)) {
        outputs.push([path.join(archived, name), fs.readFileSync(path.join(previous, name))])
      }
    }
    for (const name of names) outputs.push([path.join(GUIDE_DIR, code, name), Buffer.from(files[name])])
    const name = `${code}_Question_Bank.json`, batch = ['GST111', 'GST212'].includes(code) ? GST_BATCH : BATCH
    const bytes = fs.readFileSync(find(batch === GST_BATCH ? owner13 : owner8, name))
    const questions = JSON.parse(bytes.toString('utf8'))
    const file = `${batch}/${code}/${name}`
    outputs.push([path.join(__dirname, 'official-banks/source', file), bytes])
    bankRows.push([file, batch, code, questions.length, new Set(questions.map(q => q.topic)).size, bytes.length, hash(bytes)].join(','))
    if (FINANCE.includes(course)) {
      const name = `${code}_Theory_Questions.json`, bytes = fs.readFileSync(find(owner8, name))
      assert.equal(JSON.parse(bytes.toString('utf8')).length, course.theory)
      outputs.push([path.join(__dirname, 'theory-packs/source-2026-12-08', code, name), bytes])
      theoryRows.push([`${code}/${name}`, code, course.theory, bytes.length, hash(bytes)].join(','))
    }
  }
  for (const name of ['READ ME FIRST - Upload Guide.txt', 'Finance 300L Official Course Outlines.md']) {
    const bytes = fs.readFileSync(find(owner8, name))
    outputs.push([path.join(__dirname, 'handoff-8dec/source', name), bytes])
    archiveRows.push([name, bytes.length, hash(bytes)])
  }
  const bankManifest = path.join(__dirname, 'official-banks/source/MANIFEST.csv')
  const prior = fs.readFileSync(bankManifest, 'utf8').trimEnd().split('\n')
    .filter(row => ![BATCH, GST_BATCH].some(batch => row.startsWith(batch + '/')))
  outputs.push([bankManifest, prior.join('\n') + '\n' + bankRows.join('\n') + '\n'])
  outputs.push([path.join(__dirname, 'theory-packs/source-2026-12-08/MANIFEST.csv'), 'file,course,questions,bytes,sha256\n' + theoryRows.join('\n') + '\n'])
  outputs.push([path.join(__dirname, 'handoff-8dec/source/MANIFEST.csv'), 'file,bytes,sha256\n' + archiveRows.map(row => row.join(',')).join('\n') + '\n'])
  const { MANIFEST_PATH, sourceDigests } = require('./study-guides.cjs')
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'))
  manifest.files = sourceDigests()
  manifest[ARCHIVE] = fs.existsSync(ARCHIVE_DIR) ? sourceDigests(ARCHIVE_DIR) : {}
  for (const [file, bytes] of outputs) {
    if (file.startsWith(GUIDE_DIR + path.sep)) manifest.files[path.relative(GUIDE_DIR, file)] = hash(bytes)
    if (file.startsWith(ARCHIVE_DIR + path.sep)) manifest[ARCHIVE][path.relative(ARCHIVE_DIR, file)] = hash(bytes)
  }
  // GST111's former Search Strategies and Style Manual become the new topics 13 and 14.
  delete manifest.files['GST111/T15.md']
  for (const key of ['files', ARCHIVE]) manifest[key] = Object.fromEntries(Object.entries(manifest[key]).sort(([a], [b]) => a < b ? -1 : 1))
  outputs.push([MANIFEST_PATH, JSON.stringify(manifest, null, 2) + '\n'])
  return outputs
}

if (require.main === module) {
  const owner8 = fs.realpathSync(process.argv[2]), owner13 = fs.realpathSync(process.argv[3]), check = process.argv[4] === '--check'
  require('./handoff-8dec-exclusions.cjs').excludeSources(check)
  for (const [file, bytes] of sourceOutputs(owner8, owner13)) {
    assert.ok(![owner8, owner13].some(owner => file.startsWith(owner + path.sep)))
    if (check) assert.deepEqual(fs.readFileSync(file), Buffer.from(bytes), `${file}: differs from its source`)
    else { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, bytes) }
  }
  const dropped = path.join(GUIDE_DIR, 'GST111/T15.md')
  if (check) assert.ok(!fs.existsSync(dropped))
  else fs.rmSync(dropped, { force: true })
  process.stdout.write(`${check ? 'Checked' : 'Imported'} part two B sources and manifests.\n`)
}
module.exports = { sourceOutputs }
