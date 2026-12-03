// Prevent sticky touch hover in both authored stylesheets and generated Tailwind variants.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const postcss = require('postcss')
const tailwind = require('tailwindcss')
const loadConfig = require('tailwindcss/loadConfig')

const root = path.resolve(__dirname, '..')
const hoverSelector = /(?<!\\):hover\b/i
const hoverMedia = '(hover:hover)and(pointer:fine)'

function unguardedHover(css, from) {
  const unguarded = []
  postcss.parse(css, { from }).walkRules(rule => {
    if (!hoverSelector.test(rule.selector)) return
    for (let parent = rule.parent; parent; parent = parent.parent) {
      if (parent.type === 'atrule' && parent.name.toLowerCase() === 'media' &&
        parent.params.replace(/\s/g, '').toLowerCase() === hoverMedia) return
    }
    unguarded.push(`${from}:${rule.source.start.line}: ${rule.selector}`)
  })
  return unguarded
}

function stylesheets(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') return []
    const file = path.join(directory, entry.name)
    return entry.isDirectory() ? stylesheets(file) : entry.name.endsWith('.css') ? [file] : []
  })
}

test('all hover styles require a fine pointer that can hover', async () => {
  const config = loadConfig(path.join(root, 'tailwind.config.ts'))
  assert.equal(config.future?.hoverOnlyWhenSupported, true, 'keep Tailwind hoverOnlyWhenSupported enabled')

  // Guard the guard: nested media and mixed selectors must not hide an unsafe hover rule.
  assert.equal(unguardedHover(`@media (hover: hover) and (pointer: fine) {
    @media (min-width: 768px) { .option:hover, .option:focus-visible { color: blue; } }
  }`, 'safe.css').length, 0)
  for (const css of [
    '.option:hover, .option:active { color: blue; }',
    '@media (hover: hover) { .option:hover { color: blue; } }',
    '@media (pointer: fine) { .option:hover { color: blue; } }',
    '@media not (hover: hover) and (pointer: fine) { .option:hover { color: blue; } }',
    '@media (hover: hover) and (pointer: fine), (max-width: 768px) { .option:hover { color: blue; } }',
    '@media (prefers-reduced-motion: reduce) { .card:hover, .card:active { transform: none; } }',
  ]) assert.equal(unguardedHover(css, 'unsafe.css').length, 1)

  const files = stylesheets(root)
  assert.ok(files.length > 0, 'discover application stylesheets')
  const unsafe = files.flatMap(file => unguardedHover(fs.readFileSync(file, 'utf8'), path.relative(root, file)))
  assert.deepEqual(unsafe, [], 'stylesheet hover must be inside (hover: hover) and (pointer: fine)')

  // Also compile variants absent from current screens, so a future group/peer hover cannot bypass the policy.
  const variants = ['hover:bg-black', 'group-hover:bg-black', 'group-hover/card:bg-black',
    'peer-hover:bg-black', 'peer-hover/menu-button:text-white', 'md:hover:bg-black']
  const built = await postcss([tailwind({ ...config, content: [{ raw: variants.join(' ') }] })])
    .process('@tailwind utilities;', { from: undefined })
  let hoverRules = 0
  built.root.walkRules(rule => { if (hoverSelector.test(rule.selector)) hoverRules += 1 })
  assert.equal(hoverRules, variants.length, 'compile direct, responsive, group and peer hover variants')
  assert.deepEqual(unguardedHover(built.css, 'tailwind.css'), [], 'generated group/peer hover must be guarded too')
})
