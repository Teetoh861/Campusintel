// app/fonts/greek-accents.test.cjs — Greek letters with a combining accent (ρ̂, δ̂, θ̃ in the statistics and econometrics
// guides and banks). The body font has no Greek, and Arial, the next font on Apple devices, draws the accent beside a Greek
// letter. ci-greek, first in both sans stacks, gives Helvetica only what Hanken Grotesk has no glyph for in the combining
// accent and Greek blocks, read here from the font file itself; a letter and its accent are drawn by one font, so a Latin
// letter with an accent (x̄, s̈, ẹ) keeps the font it had.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const zlib = require('node:zlib')

const ROOT = path.join(__dirname, '..', '..')
const css = fs.readFileSync(path.join(ROOT, 'app/globals.css'), 'utf8')
const config = fs.readFileSync(path.join(ROOT, 'tailwind.config.ts'), 'utf8')
const faces = [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)].map(m => m[1]).filter(body => /font-family:\s*ci-greek;/.test(body))
const descriptor = (body, name) => new RegExp(`${name}:\\s*([^;]+);`).exec(body)?.[1].trim()
const BLOCKS = [[0x0300, 0x036f], [0x0370, 0x03ff]]
const hex = point => `U+${point.toString(16).toUpperCase().padStart(4, '0')}`

/** The code points a WOFF2 font maps to a glyph, from its cmap table (WOFF2 never transforms cmap). */
function fontCodePoints(file) {
  const b = fs.readFileSync(file)
  assert.equal(b.readUInt32BE(0), 0x774f4632, `${file} is WOFF2`)
  let p = 48
  const base128 = () => { let v = 0; for (let i = 0; i < 5; i++) { const x = b[p++]; v = v * 128 + (x & 0x7f); if (!(x & 0x80)) return v } throw new Error('bad UIntBase128') }
  const tables = []
  for (let i = 0; i < b.readUInt16BE(12); i++) {
    const flags = b[p++]
    if ((flags & 0x3f) === 63) p += 4
    const known = flags & 0x3f, version = flags >> 6, original = base128()
    const transformed = known === 10 || known === 11 ? version === 0 : version !== 0 // glyf and loca: version 0 is the transform
    tables.push({ known, length: transformed ? base128() : original })
  }
  const data = zlib.brotliDecompressSync(b.subarray(p, p + b.readUInt32BE(20)))
  let c = 0
  for (const table of tables) { if (table.known === 0) break; c += table.length } // known tag 0 is cmap
  const records = Array.from({ length: data.readUInt16BE(c + 2) }, (_, i) => ({
    platform: data.readUInt16BE(c + 4 + i * 8), encoding: data.readUInt16BE(c + 6 + i * 8), at: c + data.readUInt32BE(c + 8 + i * 8) }))
  const s = (records.find(r => r.platform === 3 && r.encoding === 10) ?? records.find(r => r.platform === 3 && r.encoding === 1)).at
  const mapped = new Set()
  if (data.readUInt16BE(s) === 12) {
    for (let g = 0; g < data.readUInt32BE(s + 12); g++) {
      for (let u = data.readUInt32BE(s + 16 + g * 12); u <= data.readUInt32BE(s + 20 + g * 12); u++) mapped.add(u)
    }
    return mapped
  }
  assert.equal(data.readUInt16BE(s), 4, 'cmap format 4 or 12')
  const segments = data.readUInt16BE(s + 6) / 2, ends = s + 14, starts = ends + segments * 2 + 2, deltas = starts + segments * 2, offsets = deltas + segments * 2
  for (let i = 0; i < segments; i++) {
    const start = data.readUInt16BE(starts + i * 2), end = data.readUInt16BE(ends + i * 2), delta = data.readInt16BE(deltas + i * 2), offset = data.readUInt16BE(offsets + i * 2)
    for (let u = start; u <= end && u !== 0xffff; u++) {
      const glyph = offset === 0 ? (u + delta) & 0xffff : data.readUInt16BE(offsets + i * 2 + offset + (u - start) * 2)
      if (glyph) mapped.add(u)
    }
  }
  return mapped
}

/** The unicode-range descriptor as [from, to] pairs. */
const ranges = value => value.split(',').map(range => range.trim().slice(2).split('-').map(part => parseInt(part, 16)))
  .map(([from, to]) => [from, to ?? from])
const covered = (pairs, point) => pairs.some(([from, to]) => point >= from && point <= to)

test('ci-greek is Helvetica, regular and bold, named only, with one unicode-range', () => {
  assert.equal(faces.length, 2, 'one face for regular weights, one for bold')
  assert.deepEqual(faces.map(body => [descriptor(body, 'src'), descriptor(body, 'font-weight')]), [
    ["local('Helvetica')", '100 599'],
    ["local('Helvetica Bold'), local('Helvetica-Bold')", '600 900'],
  ])
  for (const body of faces) assert.doesNotMatch(body, /url\(/, 'nothing to download: the face only names an installed font')
  assert.equal(descriptor(faces[0], 'unicode-range'),
    'U+0300-0303, U+0305-0307, U+0309-034E, U+0350-036F, U+0370-037D, U+037F-0386, U+0388-03FF')
  assert.equal(descriptor(faces[1], 'unicode-range'), descriptor(faces[0], 'unicode-range'))
})

test('ci-greek takes exactly the combining accents and Greek letters Hanken Grotesk does not draw', () => {
  const hanken = fontCodePoints(path.join(ROOT, 'app/fonts/HankenGrotesk-Latin.woff2'))
  const range = ranges(descriptor(faces[0], 'unicode-range'))
  // What Hanken draws in these blocks: its own glyphs; a code point whose canonical decomposition it has in full (the
  // shaper draws U+037E as ";" and U+0387 as "·"); and the default-ignorable joiner U+034F, which the first font draws
  // as nothing.
  const draws = point => hanken.has(point) || [...String.fromCodePoint(point).normalize('NFD')].every(c => hanken.has(c.codePointAt(0)))
    || point === 0x034f
  for (const [from, to] of BLOCKS) {
    for (let point = from; point <= to; point++) {
      if (draws(point)) assert.ok(!covered(range, point), `${hex(point)} is drawn by Hanken Grotesk, so it stays out of the range`)
      else assert.ok(covered(range, point), `${hex(point)} (Hanken does not draw it) is in the range`)
    }
  }
  assert.deepEqual([...hanken].filter(point => covered(range, point)).map(hex), [], 'no code point in the font file is in the range')
  assert.ok(range.every(([from, to]) => BLOCKS.some(([a, b]) => from >= a && to <= b)), 'and nothing outside those two blocks')
  // Latin letters, the Yoruba ẹ and ọ, and the macron and diaeresis stay with the body font.
  for (const point of [0x41, 0x7a, 0x1eb9, 0x1ecd, 0x0304, 0x0308]) {
    assert.ok(hanken.has(point) && !covered(range, point), `${hex(point)} stays with Hanken Grotesk`)
  }
})

test('every accent the guides and banks put on a Greek letter is one ci-greek covers', () => {
  const range = ranges(descriptor(faces[0], 'unicode-range'))
  const roots = ['scripts/managed-content/study-guides/source', 'scripts/managed-content/official-banks/source']
  const accents = new Map()
  const walk = dir => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name)
      if (entry.isDirectory()) { if (entry.name !== 'superseded') walk(file); continue }
      if (!/\.(md|json)$/.test(entry.name)) continue
      for (const m of fs.readFileSync(file, 'utf8').matchAll(/[Ͱ-Ͽ]([̀-ͯ]+)/gu)) {
        for (const mark of m[1]) accents.set(mark.codePointAt(0), path.relative(ROOT, file))
      }
    }
  }
  roots.forEach(dir => walk(path.join(ROOT, dir)))
  assert.ok(accents.size > 0, 'the sources have Greek letters with accents (ρ̂, θ̃)')
  for (const [mark, file] of accents) assert.ok(covered(range, mark), `${hex(mark)} after a Greek letter (${file}) is covered`)
})

test('ci-greek comes first in the Tailwind sans stack and in the legacy --sans stack', () => {
  assert.match(config, /sans: \['ci-greek', 'var\(--font-hanken\)', 'Hanken Grotesk',/)
  assert.match(css, /--sans: ci-greek, var\(--font-hanken\), /)
})
