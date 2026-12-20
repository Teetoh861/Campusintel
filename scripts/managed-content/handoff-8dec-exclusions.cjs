const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const ROOT = path.resolve(__dirname, '../..')
const SOURCE = 'scripts/managed-content/study-guides/source/FIN-CM313'
const REMOVED_SOURCES = [
  'scripts/managed-content/official-banks/source/handoff-2026-12-08/FIN-CM313',
  'scripts/managed-content/theory-packs/source-2026-12-08/FIN-CM313',
  'scripts/managed-content/study-guides/superseded-2026-12-08/FIN-CM313',
  'scripts/managed-content/handoff-8dec/source/FIN-CM313',
]
const discardedMigrations = () => [
  '20261217100200_official_bank_fin_cm313_revision.sql',
  '20261217101000_official_bank_fin313_revision.sql',
  '20261217110100_handoff_8dec_fin_cm313_guide.sql',
  '20261217110900_handoff_8dec_fin313_guide.sql',
].map(name => path.join(ROOT, 'supabase/migrations', name))

/** Reproduce baseline source bytes without changing their content or manifest. */
function restoreBaselineSources(files, check) {
  for (const file of files) {
    const target = path.resolve(ROOT, file)
    assert.ok(target.startsWith(ROOT + path.sep))
    const bytes = execFileSync('git', ['show', `HEAD:${file}`], { cwd: ROOT })
    if (check) assert.deepEqual(fs.readFileSync(target), bytes, `${file}: source stays on develop`)
    else if (!fs.existsSync(target) || !fs.readFileSync(target).equals(bytes)) fs.writeFileSync(target, bytes)
  }
}

/** The 18 Dec replacement removes these courses from this pack; restore their unchanged baseline sources. */
function excludeSources(check) {
  const git = args => execFileSync('git', args, { cwd: ROOT })
  const files = git(['ls-tree', '-r', '--name-only', 'HEAD', '--', SOURCE]).toString('utf8').trim().split('\n')
  assert.equal(files.length, 15)
  restoreBaselineSources(files, check)
  for (const name of fs.readdirSync(path.join(ROOT, SOURCE))) {
    const file = `${SOURCE}/${name}`
    if (files.includes(file)) continue
    if (check) assert.ok(!fs.existsSync(path.join(ROOT, file)), `${file}: excluded source must be absent`)
    else fs.rmSync(path.join(ROOT, file))
  }
  for (const relative of REMOVED_SOURCES) {
    assert.equal(git(['ls-tree', '-r', '--name-only', 'HEAD', '--', relative]).length, 0)
    const target = path.join(ROOT, relative)
    if (check) assert.ok(!fs.existsSync(target), `${relative}: excluded source must be absent`)
    else fs.rmSync(target, { recursive: true, force: true })
  }
}
module.exports = { discardedMigrations, excludeSources, restoreBaselineSources }
