// scripts/managed-content/study-guides/manifest.test.cjs — The committed guide sources are exactly the files the
// SHA-256 manifest lists: a changed, missing or extra file stops the build.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { FINAL_PACK_SUPERSEDED, FINAL_PACK_SUPERSEDED_DIR, MANIFEST_PATH, PACK_1DEC_SUPERSEDED, PACK_1DEC_SUPERSEDED_DIR, SOURCE_DIR,
  SUPERSEDED_DIR, checkManifest, sourceDigests } = require('../study-guides.cjs')
const { FINAL_PACK_UPDATES } = require('./final-pack.cjs')
const { PACK_1DEC_UPDATES } = require('./pack-1dec.cjs')

test('the manifest lists every committed guide file with its SHA-256', () => {
  const manifest = checkManifest()
  assert.equal(manifest.algorithm, 'sha256')
  assert.equal(Object.keys(manifest.files).length, 906, '78 covers and 828 topics (the final pack\'s four new guides add 4 and 42)')
  assert.ok(Object.keys(manifest.files).every(name => /^[A-Z][A-Z0-9-]+\/T\d+\.md$/.test(name)), 'markdown only')
  assert.ok(Object.values(manifest.files).every(digest => /^[0-9a-f]{64}$/.test(digest)))
  assert.equal(fs.readdirSync(SOURCE_DIR).length, 78)
  // The files the owner's updates replaced (28 Nov 2026), which the updated guides' imports were written against; the
  // three files of BUA 323's first guide, never imported, that her new guide changed (29 Nov 2026); and every file of FIN
  // 101's 7-topic guide, which her 8-topic guide replaced (30 Nov 2026).
  assert.equal(Object.keys(manifest.superseded).length, 41, 'nine home pages, the 21 topics of three whole guides, BUA 323\'s three and FIN 101\'s eight')
  assert.deepEqual(fs.readdirSync(SUPERSEDED_DIR).sort(), ['ACC-CM203', 'BUA323', 'ECO101', 'FIN101', 'INS-CM201', 'INS-CM203',
    'INS-CM205', 'LAG-EHR111', 'LAG-EHR113', 'LAG-EHR213', 'PUL101'])
  assert.deepEqual(fs.readdirSync(path.join(SUPERSEDED_DIR, 'BUA323')).sort(), ['T0.md', 'T3.md', 'T4.md'])
  assert.deepEqual(fs.readdirSync(path.join(SUPERSEDED_DIR, 'FIN101')).sort(), ['T0.md', 'T1.md', 'T2.md', 'T3.md', 'T4.md', 'T5.md',
    'T6.md', 'T7.md'])
  // The files the owner's final pack replaced (30 Nov 2026), as they were the day before: 135 in 27 guides.
  assert.equal(Object.keys(manifest[FINAL_PACK_SUPERSEDED]).length, 135, 'the final pack\'s 135 changed files')
  assert.deepEqual(fs.readdirSync(FINAL_PACK_SUPERSEDED_DIR).sort(), Object.keys(FINAL_PACK_UPDATES).sort())
  // The files her pack of 1 Dec 2026 replaced, as they were the day before: 78 in 13 guides, two of them (LAG-FIN341's T11 and
  // T14) files her final pack had replaced too, whose final pack versions these are.
  assert.equal(Object.keys(manifest[PACK_1DEC_SUPERSEDED]).length, 78, 'her pack of 1 Dec\'s 78 changed files')
  assert.deepEqual(fs.readdirSync(PACK_1DEC_SUPERSEDED_DIR).sort(), Object.keys(PACK_1DEC_UPDATES).sort())
  assert.deepEqual(Object.keys(manifest[PACK_1DEC_SUPERSEDED]).filter(name => Object.hasOwn(manifest[FINAL_PACK_SUPERSEDED], name)),
    ['LAG-FIN341/T11.md', 'LAG-FIN341/T14.md'])
})

test('a changed, missing or extra source file is refused', () => {
  const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'study-guides-'))
  try {
    fs.cpSync(SOURCE_DIR, copy, { recursive: true })
    checkManifest(copy, MANIFEST_PATH)
    const file = path.join(copy, 'GST111', 'T1.md')
    fs.appendFileSync(file, '\nA changed line.\n')
    assert.throws(() => checkManifest(copy, MANIFEST_PATH), /differ from/)
    fs.cpSync(path.join(SOURCE_DIR, 'GST111', 'T1.md'), file)
    fs.writeFileSync(path.join(copy, 'GST111', 'T16.md'), '## Topic 16: Extra\n')
    assert.throws(() => checkManifest(copy, MANIFEST_PATH), /differ from/)
    fs.rmSync(path.join(copy, 'GST111', 'T16.md'))
    fs.rmSync(path.join(copy, 'GST111', 'T15.md'))
    assert.throws(() => checkManifest(copy, MANIFEST_PATH), /differ from/)
    assert.equal(Object.keys(sourceDigests(copy)).length, 905)
  } finally { fs.rmSync(copy, { recursive: true, force: true }) }
})

test('a changed superseded file is refused too', () => {
  const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'study-guides-superseded-'))
  try {
    fs.cpSync(SUPERSEDED_DIR, copy, { recursive: true })
    checkManifest(SOURCE_DIR, MANIFEST_PATH, copy)
    fs.appendFileSync(path.join(copy, 'ECO101', 'T0.md'), '\nA changed line.\n')
    assert.throws(() => checkManifest(SOURCE_DIR, MANIFEST_PATH, copy), /differ from/)
  } finally { fs.rmSync(copy, { recursive: true, force: true }) }
})
