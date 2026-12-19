// Copy the owner's files for part A of her 13 Dec 2026 update into the repository, byte for byte, and write their manifests.
// The owner folder is only read. GST102's guide is her files with exactly the three layout fixes she approved
// (update-13dec-a-config.cjs GST102_FIXES). A guide file her update replaces is kept, as it was, in
// study-guides/superseded-2026-12-13-a/ for the layers that published it.
//   node scripts/managed-content/update-13dec-a-sources.cjs <owner-folder> <guide-fixes-folder> [--check]
// <guide-fixes-folder> is her GST102 guide of 14 Dec 2026 (owner-guide-fixes-14dec), which must be the same bytes.
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const { unzipSync } = require('fflate')
const config = require('./update-13dec-a-config.cjs')
const { readyMaterialsBank, convertQuestion } = require('./official-banks.cjs')
const { parseCover, parseTopic } = require('./study-guides/parse.cjs')

const ROOT = path.resolve(__dirname, '../..')
const GUIDES = path.join(__dirname, 'study-guides')
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const byNumber = (a, b) => Number(a.slice(1, -3)) - Number(b.slice(1, -3))

/** Her guide's topic files from its platform zip, T0 to Tn, and nothing else of the zip. */
function guideZip(owner, folder, code, topics) {
  const files = unzipSync(fs.readFileSync(path.join(owner, folder, '1 Study guide', `${code}_Study_Guide_Platform_Files.zip`)))
  const names = Object.keys(files).filter(name => /^T\d+\.md$/.test(name)).sort(byNumber)
  assert.deepEqual(names, Array.from({ length: topics + 1 }, (_, n) => `T${n}.md`), `${code}: every guide topic`)
  return Object.fromEntries(names.map(name => [name, Buffer.from(files[name])]))
}

/** GST102's files with the approved fixes: each replaces exactly the text it names, once per entry. */
function applyFixes(files) {
  const fixed = Object.fromEntries(Object.entries(files).map(([name, bytes]) => [name, bytes.toString('utf8')]))
  for (const fix of config.GST102_FIXES) {
    const text = fixed[fix.file]
    assert.equal(text.split(fix.from).length, 2, `GST102 ${fix.file} fix ${fix.fix}: "${fix.from.trim()}" once`)
    fixed[fix.file] = text.replace(fix.from, fix.to)
  }
  return Object.fromEntries(Object.entries(fixed).map(([name, text]) => [name, Buffer.from(text, 'utf8')]))
}

/** Every output, validated before anything is written: [repository file, bytes]. */
function sourceOutputs(owner, guideFixes) {
  const outputs = [], bankRows = [], theoryRows = []
  const bank = (code, source, folder, expected) => {
    const name = `${source}_Question_Bank.json`, bytes = fs.readFileSync(path.join(owner, folder, '2 Practice questions', name))
    const parsed = readyMaterialsBank(JSON.parse(bytes.toString('utf8')), { course: code, file: name })
    assert.equal(parsed.count, expected, `${code}: ${expected} questions in her bank`)
    assert.equal(new Set(parsed.questions.map(q => q.id)).size, parsed.count, `${code}: one id per question`)
    parsed.questions.forEach(q => convertQuestion(q, `${code}:${q.id}`))
    const file = `${config.BATCH}/${source}/${name}`
    outputs.push([path.join(__dirname, 'official-banks/source', file), bytes])
    bankRows.push([file, config.BATCH, code, parsed.count, parsed.topics.length, bytes.length, hash(bytes)].join(','))
    return parsed
  }
  const theory = (code, folder, ownerFolder, expected) => {
    const name = `${folder}_Theory_Questions.json`, bytes = fs.readFileSync(path.join(owner, ownerFolder, '3 Theory practice', name))
    assert.equal(JSON.parse(bytes.toString('utf8')).length, expected, `${code}: ${expected} theory questions`)
    const file = `${folder}/${name}`
    outputs.push([path.join(__dirname, 'theory-packs', config.THEORY_DIR_NAME, file), bytes])
    theoryRows.push([file, code, expected, bytes.length, hash(bytes)].join(','))
  }
  // The banks: her whole files, which the duplicate rule reads (update-13dec-a-additions.cjs).
  for (const course of config.ADDITIONS) {
    bank(course.code, course.code, course.folder, config.SKIPPED[course.code].live + config.SKIPPED[course.code].near + course.added)
  }
  bank(config.LAG_FIN343.code, config.LAG_FIN343.code, config.LAG_FIN343.folder, config.LAG_FIN343.questions)
  const acc = bank(config.ACC_CM303.code, config.ACC_CM303.source, config.ACC_CM303.folder, config.ACC_CM303.questions)
  assert.deepEqual(acc.topics.map(topic => acc.questions.filter(q => q.topic === topic).length), config.ACC_CM303.topicCounts)
  // The theory: the first sets, and LAG-FIN343's file of 13 Dec.
  for (const course of config.FIRST_THEORY) theory(course.code, course.folder, course.ownerFolder, course.questions)
  theory(config.LAG_FIN343.code, config.LAG_FIN343.code, config.LAG_FIN343.folder, config.LAG_FIN343.theory)

  // The guides. A replaced file keeps its old bytes in the superseded folder; the files she did not change are the same bytes.
  const sourceDir = path.join(GUIDES, 'source'), supersededDir = path.join(GUIDES, config.SUPERSEDED)
  const replace = (code, folder, topics, changed) => {
    const hers = guideZip(owner, folder, code, topics)
    for (const [name, bytes] of Object.entries(hers)) {
      const kept = path.join(supersededDir, code, name), current = path.join(sourceDir, code, name)
      if (!changed.includes(name)) {
        assert.ok(fs.readFileSync(current).equals(bytes), `${code}/${name}: the same bytes as the site's file`)
        continue
      }
      // Before the import, the site's file is the current one; afterwards, the superseded copy already holds it.
      const before = fs.existsSync(kept) ? fs.readFileSync(kept) : fs.readFileSync(current)
      assert.ok(!before.equals(bytes), `${code}/${name}: her file differs from the site's`)
      outputs.push([kept, before], [current, bytes])
    }
    const parsed = Object.entries(hers).filter(([name]) => name !== 'T0.md')
      .map(([name, bytes]) => parseTopic(bytes.toString('utf8'), `${code}/${name}`))
    assert.equal(parsed.length, topics)
  }
  replace(config.LAG_BUA111_GUIDE.code, config.LAG_BUA111_GUIDE.folder, config.LAG_BUA111_GUIDE.topics, config.LAG_BUA111_GUIDE.files)
  replace(config.LAG_FIN343.code, config.LAG_FIN343.folder, config.LAG_FIN343.topics, config.LAG_FIN343.guideFiles)
  // ACC-CM303's first guide: her ACC303 files under the catalogue code, as ACC-CM301's are.
  const accGuide = guideZip(owner, config.ACC_CM303.folder, config.ACC_CM303.source, config.ACC_CM303.topics)
  const cover = parseCover(accGuide['T0.md'].toString('utf8'), `${config.ACC_CM303.code}/T0.md`)
  assert.equal(cover.cover[1], `**${config.ACC_CM303.title}**`, 'ACC-CM303: her title')
  assert.equal(cover.cover[2], `**Study Guide · ${config.ACC_CM303.level}L · First Semester · ${config.ACC_CM303.units} Units**`,
    'ACC-CM303: units from her cover')
  Object.entries(accGuide).filter(([name]) => name !== 'T0.md').forEach(([name, bytes], index) =>
    assert.equal(parseTopic(bytes.toString('utf8'), `${config.ACC_CM303.code}/${name}`).title, acc.topics[index], `ACC-CM303 ${name}: her bank's topic`))
  for (const [name, bytes] of Object.entries(accGuide)) outputs.push([path.join(sourceDir, config.ACC_CM303.code, name), bytes])
  // GST102's first guide: her files, the same bytes as her copy of 14 Dec, with the three approved fixes.
  const gst = guideZip(owner, config.GST102.folder, config.GST102.code, config.GST102.topics)
  for (const [name, bytes] of Object.entries(gst)) {
    assert.ok(fs.readFileSync(path.join(guideFixes, name)).equals(bytes), `GST102/${name}: the same bytes as her copy of 14 Dec 2026`)
  }
  const fixed = applyFixes(gst)
  for (const [name, bytes] of Object.entries(fixed)) {
    if (name !== 'T0.md') parseTopic(bytes.toString('utf8'), `GST102/${name}`)
    outputs.push([path.join(sourceDir, config.GST102.code, name), bytes])
  }

  // The bank manifest: the committed rows, then this update's.
  const bankManifest = path.join(__dirname, 'official-banks/source/MANIFEST.csv')
  const committed = execFileSync('git', ['show', 'HEAD:scripts/managed-content/official-banks/source/MANIFEST.csv'], { cwd: ROOT, encoding: 'utf8' })
  const ours = new Set(bankRows.map(row => row.split(',')[0]))
  const prior = committed.split(/(?<=\n)/).filter(row => !ours.has(row.split(',')[0])).join('')
  assert.ok(prior.endsWith('\n'))
  outputs.push([bankManifest, prior + bankRows.join('\n') + '\n'])
  outputs.push([path.join(__dirname, 'theory-packs', config.THEORY_DIR_NAME, 'MANIFEST.csv'),
    'file,course,questions,bytes,sha256\n' + theoryRows.join('\n') + '\n'])
  // The guide manifest: every current file's digest, and the superseded folder's.
  const manifestPath = path.join(GUIDES, 'manifest.json')
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
  const digests = (dir, prefix) => {
    const found = {}
    for (const code of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
      for (const name of fs.readdirSync(path.join(dir, code)).filter(file => /^T\d+\.md$/.test(file))) {
        found[`${code}/${name}`] = hash(fs.readFileSync(path.join(dir, code, name)))
      }
    }
    for (const [file, bytes] of outputs.filter(([name]) => name.startsWith(prefix + path.sep))) {
      found[path.relative(prefix, file).split(path.sep).join('/')] = hash(bytes)
    }
    return Object.fromEntries(Object.entries(found).sort(([a], [b]) => a < b ? -1 : 1))
  }
  const next = {}
  for (const [key, value] of Object.entries(manifest)) {
    next[key] = key === 'files' ? digests(sourceDir, sourceDir) : value
  }
  next[config.SUPERSEDED] = digests(supersededDir, supersededDir)
  outputs.push([manifestPath, JSON.stringify(next, null, 2) + '\n'])
  return outputs
}

if (require.main === module) {
  const owner = fs.realpathSync(process.argv[2]), guideFixes = fs.realpathSync(process.argv[3]), check = process.argv[4] === '--check'
  assert.equal(path.basename(owner), config.OWNER_FOLDER_NAME, 'the owner folder of her 13 Dec update')
  const outputs = sourceOutputs(owner, guideFixes)
  for (const [file, bytes] of outputs) {
    assert.ok(!path.resolve(file).startsWith(owner + path.sep) && !path.resolve(file).startsWith(guideFixes + path.sep),
      'never write inside an owner folder')
    assert.ok(path.resolve(file).startsWith(ROOT + path.sep), 'only repository files')
    if (check) assert.ok(fs.existsSync(file) && fs.readFileSync(file).equals(Buffer.from(bytes)), `${path.relative(ROOT, file)}: differs`)
    else { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, bytes) }
  }
  process.stdout.write(`${check ? 'Checked' : 'Imported'} ${outputs.length} source files and manifests.\n`)
}
module.exports = { applyFixes, sourceOutputs }
