// Copy the owner's files for her calculations update (calc-20dec-config.cjs) into the repository and write their manifests.
// The owner folder is only read: her zips are read in place, a zip within a zip too, and the folders unzipped beside them
// are not read. Her files are copied byte for byte, but for:
//   - the three source lines the guide parser would read as a table row or emphasis (config ESCAPES), escaped;
//   - FIN101's topic titles, which take the bank's names (D6, config GUIDES.FIN101.titles);
//   - LAG-ACS317's topic files, renumbered into the site's order of 8 Dec; and the guides merged three ways with the
//     fixes made since her copy (D4, config GUIDES[code].merge): git merge-file, which must merge without a conflict;
//   - the home pages that keep the site's text (config LAW_ON_SITE_COVER and FIN-CM317's): the site's file with her law note.
// A guide file her update replaces is kept, as it was, in study-guides/superseded-2026-12-20/ for the layers that published it.
//   node scripts/managed-content/calc-20dec-sources.cjs <owner-folder> [--check]
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { execFileSync, spawnSync } = require('node:child_process')
const { unzipSync } = require('fflate')
const config = require('./calc-20dec-config.cjs')
const { convertQuestion } = require('./official-banks.cjs')
const { parseCover, parseTopic, LAW_NOTE } = require('./study-guides/parse.cjs')

const ROOT = path.resolve(__dirname, '../..')
const GUIDES = path.join(__dirname, 'study-guides')
const SOURCE = path.join(ROOT, config.SOURCE_DIR)
const THEORY = path.join(__dirname, 'theory-packs', config.THEORY_DIR_NAME)
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const text = bytes => Buffer.from(bytes).toString('utf8')

/** Her packages: a folder's files (not the folders unzipped beside her zips), or a zip's entries, the zips within it read
 *  in place under "<zip>!/<entry>". */

/** Her theory file with the layout fixes of config THEORY_DEDENT and THEORY_BARS, made in her JSON text so every other byte
 *  stays hers: each named line of a question or suggested answer starts at the margin, or has its leading |x| escaped. */
function theoryLayout(code, bytes) {
  let source = bytes.toString('utf8')
  const list = JSON.parse(source)
  const fields = { question: 'question', answer: 'model_answer' }
  const fixes = [
    ...Object.entries(config.THEORY_DEDENT).flatMap(([id, parts]) => Object.entries(parts).flatMap(([field, lines]) =>
      lines.map(line => ({ id, field, line, fix: from => { assert.match(from, /^ +\S/, `${id} ${field} line ${line}: indented`); return from.replace(/^ +/, '') } })))),
    ...config.THEORY_BARS.map(row => ({ ...row, fix: from => { assert.match(from, /^\|[^|]+\|/, `${row.id} ${row.field} line ${row.line}: a leading |x|`); return from.replace(/^\|([^|]+)\|/, '\\|$1\\|') } })),
  ].filter(row => row.id.startsWith(`${code}-`))
  for (const row of fixes) {
    const question = list.find(entry => entry.id === row.id)
    assert.ok(question, `${row.id}: in her ${code} theory`)
    const lines = question[fields[row.field]].split('\n')
    const from = lines[row.line - 1], to = row.fix(from)
    // The line as her JSON writes it: the line break before it and the line's own text, once in the file.
    const written = JSON.stringify('\n' + from).slice(1, -1), now = JSON.stringify('\n' + to).slice(1, -1)
    assert.equal(source.split(written).length, 2, `${row.id} ${row.field} line ${row.line}: once in her file`)
    source = source.replace(written, now)
  }
  // Her file reads as hers with exactly the named lines fixed.
  const expected = structuredClone(list)
  for (const row of fixes) {
    const question = expected.find(entry => entry.id === row.id), field = fields[row.field]
    const lines = question[field].split('\n')
    lines[row.line - 1] = row.fix(lines[row.line - 1])
    question[field] = lines.join('\n')
  }
  assert.deepEqual(JSON.parse(source), expected, `${code}: only the named lines change`)
  return Buffer.from(source, 'utf8')
}

function ownerFiles(owner, pkg) {
  const full = path.join(owner, pkg)
  const files = new Map()
  const expand = (prefix, bytes) => {
    for (const [name, data] of Object.entries(unzipSync(bytes))) {
      if (name.endsWith('/')) continue
      if (name.endsWith('.zip')) expand(`${prefix}${name}!/`, data)
      else files.set(`${prefix}${name}`, Buffer.from(data))
    }
  }
  if (pkg.endsWith('.zip')) expand('', fs.readFileSync(full))
  else {
    const walk = dir => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const at = path.join(dir, entry.name)
        if (entry.isDirectory()) { if (!entry.name.includes('(unzipped)')) walk(at); continue }
        const rel = path.relative(full, at).split(path.sep).join('/')
        if (entry.name.endsWith('.zip')) expand(`${rel}!/`, fs.readFileSync(at))
        else files.set(rel, fs.readFileSync(at))
      }
    }
    walk(full)
  }
  return files
}

/** The one file of a package whose path ends with `suffix`. */
function one(files, suffix, where) {
  const found = [...files.keys()].filter(name => name === suffix || name.endsWith(`/${suffix}`))
  assert.equal(found.length, 1, `${where}: one ${suffix} (found ${found.length})`)
  return files.get(found[0])
}

/** A topic file renumbered: its heading, lessons and practice link. */
function renumber(source, from, to) {
  return source.replace(new RegExp(`^## Topic ${from}:`, 'm'), `## Topic ${to}:`)
    .replace(new RegExp(`^### Lesson ${from}\\.`, 'gm'), `### Lesson ${to}.`)
    .replaceAll(`[[NUDGE:${from}]]`, `[[NUDGE:${to}]]`)
}

/** A three-way merge (git merge-file): the site's file, her file and the file both came from. No conflict is accepted. */
function merge(ours, base, theirs, where) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'calc-20dec-merge-'))
  try {
    const at = name => path.join(dir, name)
    fs.writeFileSync(at('ours'), ours); fs.writeFileSync(at('base'), base); fs.writeFileSync(at('theirs'), theirs)
    const result = spawnSync('git', ['merge-file', '-p', '--diff3', at('ours'), at('base'), at('theirs')], { encoding: 'utf8' })
    assert.equal(result.status, 0, `${where}: the merge has ${result.status} conflicts; bring it to the owner`)
    return result.stdout
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

/** The law note of a home page: her section, from its heading to the next. */
function lawSection(source, where) {
  const lines = source.split('\n')
  const start = lines.indexOf(LAW_NOTE)
  assert.ok(start > 0, `${where}: her law note`)
  const end = lines.findIndex((line, index) => index > start && line.startsWith('## '))
  return lines.slice(start, end).join('\n').replace(/\n+$/, '\n')
}

/** The site's home page with her law note, placed as her files place it: just before "How to use this guide". */
function withLawNote(site, law, where) {
  const anchor = '\n## How to use this guide\n'
  assert.equal(site.split(anchor).length, 2, `${where}: one "How to use this guide"`)
  return site.replace(anchor, `\n${law}\n## How to use this guide\n`)
}

/** Every output, validated before anything is written: [repository file, bytes]. */
function sourceOutputs(owner) {
  const outputs = [], sourceRows = [], theoryRows = []
  const packages = new Map()
  const files = key => { if (!packages.has(key)) packages.set(key, ownerFiles(owner, config.PACKAGES[key])); return packages.get(key) }
  const keep = (kind, code, name, bytes, count) => {
    const file = `${kind}/${name}`
    outputs.push([path.join(SOURCE, file), bytes])
    sourceRows.push([file, kind, code, count, bytes.length, hash(bytes)].join(','))
  }
  const lower = options => Object.fromEntries(Object.entries(options).map(([key, value]) => [key.toLowerCase(), value]))

  // Her banks: each question converts as an official bank question does, one id each.
  for (const entry of config.ADDITIONS) {
    const bytes = one(files(entry.code), entry.file, entry.code)
    const list = JSON.parse(text(bytes))
    const expected = entry.added + (entry.full ?? 0) + (entry.skipped?.near ?? 0)
    assert.ok(Array.isArray(list) && list.length === expected, `${entry.code}: ${expected} questions in ${entry.file}`)
    assert.equal(new Set(list.map(q => q.id)).size, list.length, `${entry.code}: one id per question`)
    list.forEach(q => convertQuestion({ ...q, options: lower(q.options), answer: String(q.answer).toLowerCase() }, `${entry.code} ${q.id}`))
    keep('banks', entry.code, entry.file, bytes, list.length)
  }
  // Her formulas: an id, a name, a formula and her topic label each.
  for (const [code, count] of Object.entries(config.FORMULAS)) {
    const name = `${code}_Formulas.json`
    const bytes = one(files(code === 'FIN101' ? 'FIN101FIX' : code), name, code)
    const list = JSON.parse(text(bytes))
    assert.ok(Array.isArray(list) && list.length === count, `${code}: ${count} formulas`)
    for (const row of list) {
      assert.deepEqual(Object.keys(row).sort(), ['course', 'formula', 'id', 'name', 'topic'], `${code} ${row.id}: fields`)
      assert.ok((row.course === code || row.course.startsWith(`${code} `)) && /^\d+(–\d+)?\. \S/.test(row.topic) && row.name.trim() && row.formula.trim(), `${code} ${row.id}: her formula`)
    }
    assert.equal(new Set(list.map(row => row.id)).size, count, `${code}: one id per formula`)
    keep('formulas', code, name, bytes, count)
  }
  // Her question-context fix.
  const changes = fs.readFileSync(path.join(owner, config.PACKAGES.CONTEXT))
  keep('context', 'all', 'changes.csv', changes, text(changes).trim().split('\n').length - 1)

  // Her theory: each file under her course code, as loadTheoryPacks reads a pack; LAG-FIN343's past exam questions too.
  for (const entry of config.THEORY) {
    const bytes = theoryLayout(entry.code, one(files(entry.code), entry.file, entry.code))
    const count = JSON.parse(text(bytes)).length
    const file = `${entry.code}/${entry.code}_Theory_Questions.json`
    outputs.push([path.join(THEORY, file), bytes])
    theoryRows.push([file, entry.code, count, bytes.length, hash(bytes)].join(','))
  }

  // Her guides. A replaced file keeps the site's bytes in the superseded folder; a file of hers not named is the site's.
  const sourceDir = path.join(GUIDES, 'source'), supersededDir = path.join(GUIDES, config.SUPERSEDED)
  const site = (code, name) => {
    if (config.ADDED_TOPICS[code]?.includes(name)) return null
    const kept = path.join(supersededDir, code, name), current = path.join(sourceDir, code, name)
    return fs.existsSync(kept) ? fs.readFileSync(kept) : fs.existsSync(current) ? fs.readFileSync(current) : null
  }
  const put = (code, name, bytes) => {
    const before = site(code, name)
    if (before) {
      assert.ok(!before.equals(bytes), `${code}/${name}: her file differs from the site's`)
      outputs.push([path.join(supersededDir, code, name), before])
    } else assert.ok(config.ADDED_TOPICS[code]?.includes(name), `${code}/${name}: a topic her update adds`)
    outputs.push([path.join(sourceDir, code, name), bytes])
  }
  const lawPackage = files('LAW')
  for (const [code, guide] of Object.entries(config.GUIDES)) {
    const hers = files(guide.package ?? code)
    const platform = new Map([...hers].filter(([name]) => /_Study_Guide_Platform_Files\.zip!\/T\d+\.md$/.test(name))
      .map(([name, bytes]) => [name.split('!/').at(-1), bytes]))
    assert.equal(platform.size, guide.topics + 1, `${code}: her guide has T0 to T${guide.topics}`)
    const written = []
    for (let number = 1; number <= guide.topics; number++) {
      const name = `T${number}.md`, from = guide.order?.[number] ?? number
      let source = renumber(text(platform.get(`T${from}.md`)), from, number)
      for (const fix of config.ESCAPES.filter(row => row.code === code && row.file === `T${number}`)) {
        assert.equal(source.split(fix.from).length, 2, `${code}/${name}: "${fix.from}" once`)
        source = source.replace(fix.from, fix.to)
      }
      if (guide.titles?.[number]) {
        const heading = source.match(new RegExp(`^## Topic ${number}: (.+)$`, 'm'))
        assert.ok(heading, `${code}/${name}: its heading`)
        source = source.replace(heading[0], `## Topic ${number}: ${guide.titles[number]}`)
      }
      const live = site(code, name)
      if (guide.merge?.includes(`T${number}`) || (guide.order && live)) {
        // The file both came from: her copy's base, in the site's numbering.
        const bases = [guide.base].flat().map(dir => path.join(GUIDES, dir, code, `T${from}.md`))
        const base = bases.find(file => fs.existsSync(file))
        source = merge(text(live), base ? renumber(fs.readFileSync(base, 'utf8'), from, number) : text(live), source, `${code}/${name}`)
      }
      const parsed = parseTopic(source, `${code}/${name}`)
      assert.equal(parsed.number, number, `${code}/${name}: topic ${number}`)
      if (!guide.files.includes(`T${number}`)) {
        // Her file is the site's, or older than it (it stays): the merge keeps the site's file.
        assert.ok(live && (live.equals(Buffer.from(source)) || guide.older?.[`T${number}`]), `${code}/${name}: unchanged or older than the site's`)
        if (guide.older?.[`T${number}`] === 'merge') assert.ok(live.equals(Buffer.from(source)), `${code}/${name}: the merge keeps the site's file`)
        continue
      }
      put(code, name, Buffer.from(source))
      written.push(name)
    }
    // Her home page.
    if (guide.cover === 'hers') {
      const t0 = platform.get('T0.md')
      parseCover(text(t0), `${code}/T0.md`)
      put(code, 'T0.md', t0)
      written.push('T0.md')
    } else if (guide.cover === 'law') {
      const law = lawSection(text(platform.get('T0.md')), `${code}/T0.md`)
      assert.equal(lawSection(text(one(lawPackage, `${code}/T0.md`, 'law notes')), `${code}/T0.md`), law, `${code}: her law note, in both packages`)
      const t0 = Buffer.from(withLawNote(text(site(code, 'T0.md')), law, `${code}/T0.md`))
      parseCover(text(t0), `${code}/T0.md`)
      put(code, 'T0.md', t0)
      written.push('T0.md')
    }
    assert.deepEqual(written.sort(), guide.files.map(file => `${file}.md`).sort(), `${code}: exactly the files her update changes`)
  }
  // Her law notes: the home pages that change only by it, and those that keep the site's text with it.
  for (const code of config.LAW.filter(row => !config.GUIDES[row])) {
    const hers = one(lawPackage, `${code}/T0.md`, 'law notes')
    const t0 = config.LAW_ON_SITE_COVER.includes(code)
      ? Buffer.from(withLawNote(text(site(code, 'T0.md')), lawSection(text(hers), `${code}/T0.md`), `${code}/T0.md`)) : hers
    assert.ok(parseCover(text(t0), `${code}/T0.md`).lawNote, `${code}/T0.md: her law note`)
    put(code, 'T0.md', t0)
  }
  // FIN-CM215's home page is her calc package's; her law package's has the same law note.
  for (const code of config.LAW.filter(row => config.GUIDES[row]?.cover === 'hers')) {
    const calc = outputs.find(([file]) => file === path.join(sourceDir, code, 'T0.md'))[1]
    assert.equal(lawSection(text(calc), code), lawSection(text(one(lawPackage, `${code}/T0.md`, 'law notes')), code), `${code}: her law note, in both packages`)
  }

  // The manifests: this update's sources, its theory, and the guides' (every current file's digest, and each superseded folder's).
  outputs.push([path.join(SOURCE, 'MANIFEST.csv'), 'file,kind,course,count,bytes,sha256\n' + sourceRows.join('\n') + '\n'])
  outputs.push([path.join(THEORY, 'MANIFEST.csv'), 'file,course,questions,bytes,sha256\n' + theoryRows.join('\n') + '\n'])
  const manifestPath = path.join(GUIDES, 'manifest.json')
  const manifest = JSON.parse(execFileSync('git', ['show', 'HEAD:scripts/managed-content/study-guides/manifest.json'], { cwd: ROOT, encoding: 'utf8' }))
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
  const next = Object.fromEntries(Object.entries(manifest).map(([key, value]) => [key, key === 'files' ? digests(sourceDir, sourceDir) : value]))
  next[config.SUPERSEDED] = digests(supersededDir, supersededDir)
  outputs.push([manifestPath, JSON.stringify(next, null, 2) + '\n'])
  return outputs
}

if (require.main === module) {
  const owner = fs.realpathSync(process.argv[2]), check = process.argv[3] === '--check'
  // The owner folder of her calculations update holds every package of hers, whatever the folder is called.
  for (const [code, name] of Object.entries(config.PACKAGES)) assert.ok(fs.existsSync(path.join(owner, name)), `${code}: her package is missing`)
  const outputs = sourceOutputs(owner)
  for (const [file, bytes] of outputs) {
    assert.ok(!path.resolve(file).startsWith(owner + path.sep), 'never write inside the owner folder')
    assert.ok(path.resolve(file).startsWith(ROOT + path.sep), 'only repository files')
    if (check) assert.ok(fs.existsSync(file) && fs.readFileSync(file).equals(Buffer.from(bytes)), `${path.relative(ROOT, file)}: differs`)
    else { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, bytes) }
  }
  process.stdout.write(`${check ? 'Checked' : 'Imported'} ${outputs.length} source files and manifests.\n`)
}
module.exports = { ownerFiles, sourceOutputs }
