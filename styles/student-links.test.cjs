// styles/student-links.test.cjs — Links where students go are navy and bold, never underlined (owner, 6 Dec 2026).
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const postcss = require('postcss')
const ts = require('typescript')
const { studentFiles } = require('../lib/student-copy/scan.cjs')

const root = path.resolve(__dirname, '..')

// Tailwind's underline, behind any variants or `!` (hover:underline, md:!underline), or written as an arbitrary property.
// `no-underline` takes an underline away and is allowed.
const UNDERLINE_CLASS = /^(?:\S*:)?!?underline$|\[text-decoration(?:-line)?:[^\]]*underline/

/** Each underline class in a source file's strings: class names, class constants and style values alike. */
function underlineClasses(source, file) {
  const found = []
  const sourceFile = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true,
    file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const visit = node => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
      for (const name of node.text.split(/\s+/)) {
        if (UNDERLINE_CLASS.test(name)) found.push(`${file}:${sourceFile.getLineAndCharacterOfPosition(node.getStart()).line + 1}: ${name}`)
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(sourceFile)
  return found
}

/** Each rule in a stylesheet that underlines what it styles, by its selector. */
function underlinedRules(css, from) {
  const found = []
  postcss.parse(css, { from }).walkDecls(/^text-decoration(?:-line)?$/i, declaration => {
    if (/\bunderline\b/i.test(declaration.value)) found.push(declaration.parent.selector)
  })
  return found
}

/** The stylesheets of the pages students use: everything under app/, components/ and styles/ except admin tools. */
function studentStylesheets(directory) {
  return fs.readdirSync(path.join(root, directory), { withFileTypes: true }).flatMap(entry => {
    const relative = path.join(directory, entry.name)
    if (entry.isDirectory()) return entry.name === 'admin' ? [] : studentStylesheets(relative)
    return entry.name.endsWith('.css') ? [relative] : []
  })
}

/** The declarations of the rule written exactly as `selector` in a stylesheet. */
function declarations(file, selector) {
  const values = {}
  postcss.parse(fs.readFileSync(path.join(root, file), 'utf8')).walkRules(rule => {
    if (rule.selector === selector) rule.walkDecls(declaration => { values[declaration.prop] = declaration.value })
  })
  return values
}

test('no class where students go underlines a link', () => {
  // Guard the guard.
  assert.deepEqual(underlineClasses(`const LINK = 'font-bold underline'
    const a = <a className="hover:underline">A</a>, b = <a className={\`x \${y} md:!underline\`}>B</a>
    const c = <a style={{ textDecoration: 'underline' }}>C</a>, d = <a className="[text-decoration-line:underline]">D</a>`,
  'sample.tsx').length, 5)
  assert.deepEqual(underlineClasses(`const a = <a className="no-underline font-bold">Underline the key words</a>
    const b = 'underline-offset-4'`, 'sample.tsx'), [])

  const files = studentFiles(root)
  assert.ok(files.includes('components/dashboard/StudentIdentity.tsx') && files.includes('app/access/page.tsx'),
    'discover the student screens')
  assert.deepEqual(files.flatMap(file => underlineClasses(fs.readFileSync(path.join(root, file), 'utf8'), file)), [])
})

test('no stylesheet where students go underlines a link', () => {
  // Guard the guard.
  assert.deepEqual(underlinedRules(`a:hover { text-decoration: underline; }
    @media (min-width: 768px) { .help a { text-decoration-line: underline; } }
    .note { text-decoration: underline dotted; } .plain { text-decoration: none; }`, 'sample.css'),
  ['a:hover', '.help a', '.note'])

  const files = [...studentStylesheets('app'), ...studentStylesheets('components'), ...studentStylesheets('styles')]
  assert.ok(files.includes('app/globals.css') && files.includes('styles/student-app.css') &&
    files.includes('components/landing/landing.module.css'), 'discover the student stylesheets')
  const underlined = files.flatMap(file => underlinedRules(fs.readFileSync(path.join(root, file), 'utf8'), file)
    .map(selector => `${file}: ${selector}`))
  // The one underline left is a button, not a link: "Square version" on the quiz's last phone screen and the
  // operator's row actions, as the approved orientation design draws them.
  assert.deepEqual(underlined, ['styles/orientation-phone.css: .orientation-text-button'])
})

test('a link in running text is navy and bold, with no underline', () => {
  for (const [file, selector] of [['app/globals.css', '.student-link'], ['styles/campus-bot.css', '.student-campus-bot-source a']]) {
    assert.deepEqual(declarations(file, selector),
      { color: 'var(--student-primary)', 'font-weight': '700', 'text-decoration': 'none' }, `${file}: ${selector}`)
  }
  // Focus stays visible on the running-text link.
  assert.deepEqual(declarations('app/globals.css', '.student-link:focus-visible'),
    { outline: '2px solid var(--student-focus)', 'outline-offset': '3px' })
  for (const selector of ['.student-link:hover', '.student-link:active']) {
    assert.deepEqual(declarations('app/globals.css', selector), {}, `${selector}: the link looks the same throughout`)
  }
})
