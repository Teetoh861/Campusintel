// app/courses/[slug]/formula-rail.test.cjs — Formula boxes show every formula's text unchanged and wrap long formulas
// only between their units: never inside a word, a number or a short bracketed group, and never leaving a short closing
// term alone on a line, so nothing is cut off at the box edge.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const React = require('react')
const { renderToStaticMarkup } = require('react-dom/server')
const { withTsx } = require('../../../lib/test/tsx-loader.cjs')

const decode = html => html.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#x27;/g, "'")
// Every formula the seeded courses publish. A document stored in content-rule chunks is read whole: a chunk ends at a
// fixed length, which can fall inside a formula.
const CHUNK_JOIN = /\$([a-z0-9_]+)\$\);\ninsert into private\.content_rule_chunks\(rule, ordinal, chunk\) values \('[a-z0-9_]+', \d+, \$\1\$/g
const seeded = () => {
  const dir = path.join(__dirname, '../../../supabase/migrations')
  const found = new Set()
  for (const file of fs.readdirSync(dir)) {
    const sql = fs.readFileSync(path.join(dir, file), 'utf8').replace(CHUNK_JOIN, '')
    for (const match of sql.matchAll(/"formula" *: *("(?:[^"\\]|\\.)*")/g)) {
      found.add(JSON.parse(match[1]))
    }
  }
  return [...found]
}

// Bracketed groups of at most 20 visible characters ("x̄" is one) that contain a space: a line never breaks inside one.
const width = text => text.replace(/\p{M}/gu, '').length
const shortGroups = formula => {
  const groups = [], open = []
  ;[...formula].forEach((char, index) => {
    if ('([{'.includes(char)) open.push(index)
    else if (')]}'.includes(char) && open.length) groups.push([open.pop(), index])
  })
  return groups.filter(([start, end]) => width(formula.slice(start, end + 1)) <= 20 && formula.slice(start, end + 1).includes(' '))
}

test('every seeded formula renders with its text unchanged, as units a line never breaks inside', async () => withTsx(async () => {
  const { FormulaRail, formulaUnits } = require('./sections.tsx')
  const formulas = seeded()
  assert.ok(formulas.length >= 30, 'the seeded formulas were found')
  for (const formula of formulas) {
    const html = renderToStaticMarkup(React.createElement(FormulaRail, { formula }))
    assert.equal(decode(html), formula, formula)
    const units = formulaUnits(formula)
    assert.equal(units.map(unit => unit.before + unit.text).join(''), formula, formula)
    assert.deepEqual([...html.matchAll(/<span class="student-formula-word">([^<]*)<\/span>/g)].map(m => decode(m[1])),
      units.map(unit => unit.text), formula)
    // Where each unit starts and ends in the formula: a line can break only there.
    let at = 0
    const edges = units.map(unit => { at += unit.before.length; const edge = [at, at + unit.text.length]; at = edge[1]; return edge })
    for (const [start, end] of shortGroups(formula)) {
      assert.ok(edges.some(([from, to]) => from <= start && end < to), `${formula}: ${formula.slice(start, end + 1)} stays whole`)
    }
    for (const word of formula.split(' ').filter(word => /\S-\S/.test(word))) {
      assert.ok(units.some(unit => unit.text.includes(word)), `${formula}: ${word} stays whole`)
    }
    // Two units that would not fit one line together: neither can give way to the other.
    const full = (a, b) => width(a.text) + width(b.before) + width(b.text) > 24
    const last = units[units.length - 1].text
    assert.ok(units.length === 1 || width(last) >= 8 || full(units[units.length - 2], units[units.length - 1]),
      `${formula}: the last unit "${last}" does not stand alone`)
    assert.ok(units.every(unit => width(unit.text) <= 24), `${formula}: every unit fits a formula box's line`)
    // A plus on a number with a space after it means "or more" (ITF: "5+ employees"), and is no operator.
    // An operator ends a line only where the term after it already fills one: "P =" above "[D + (r ÷ k)(E − D)] ÷ k".
    assert.ok(units.slice(0, -1).every((unit, index) => !/[=+−\-×÷/±([{]$/.test(unit.text) || /\d\+$/.test(unit.text)
      || (/ [=+−×÷±]$/.test(unit.text) && full({ text: unit.text.at(-1) }, units[index + 1]))) || formula.includes('  '),
      `${formula}: no line ends with an operator or an opening bracket`)
  }
  const units = formula => formulaUnits(formula).map(unit => unit.text)
  assert.deepEqual(units('BEQ = FC / (P − v)'), ['BEQ', '= FC', '/ (P − v)'], 'the group stays whole, each operator starts its line')
  assert.deepEqual(units('Target Profit Output = (FC + Target Profit) / (P − v)').slice(-2), ['= (FC + Target Profit)', '/ (P − v)'])
  assert.deepEqual(units('Capitalization Rate = (Total Interest on All Loans ÷ Total Principal) × 100').slice(-1),
    ['Principal) × 100'], '"× 100" never stands alone')
  assert.deepEqual(units('Margin of Safety = Budgeted Sales - Break-Even Sales').slice(-1), ['- Break-Even Sales'])
  assert.deepEqual(units('r = Σ[(x − x̄)(y − ȳ)] / √{ Σ(x − x̄)² × Σ(y − ȳ)² }'),
    ['r', '= Σ[(x − x̄)(y − ȳ)]', '/ √{ Σ(x − x̄)²', '× Σ(y − ȳ)² }'], '"x̄" counts as one character')
  // A unit still wider than a line breaks before a "/" that joins two terms, else before a function's arguments.
  assert.deepEqual(units('t = (x̄₁ − x̄₂)/[s_p√(1/n₁ + 1/n₂)]'), ['t', '= (x̄₁ − x̄₂)', '/[s_p√(1/n₁ + 1/n₂)]'])
  assert.deepEqual(units('s_p² = [(n₁ − 1)s₁² + (n₂ − 1)s₂²]/(n₁ + n₂ − 2)'),
    ['s_p²', '= [(n₁ − 1)s₁²', '+ (n₂ − 1)s₂²]', '/(n₁ + n₂ − 2)'])
  assert.deepEqual(units('[(n − 1)s²/χ²(α/2, n − 1), (n − 1)s²/χ²(1 − α/2, n − 1)]'),
    ['[(n − 1)s²', '/χ²(α/2, n − 1),', '(n − 1)s²', '/χ²(1 − α/2, n − 1)]'])
  assert.deepEqual(units('EV = Σ probability × outcome; in Excel =SUMPRODUCT(probabilities, values)').slice(-2),
    ['=SUMPRODUCT', '(probabilities, values)'])
  // An operator whose right side fills a line ends the line above it, never standing alone; a closing term too long to
  // join the term before it keeps its own line.
  assert.deepEqual(units('x = [−b ± √(b² − 4ac)] ÷ 2a'), ['x =', '[−b ± √(b² − 4ac)] ÷ 2a'])
  assert.deepEqual(units('=NPV(rate, Year1:YearN) + Year0'), ['=NPV(rate, Year1:YearN)', '+ Year0'])
  // Two groups side by side inside a long one may break between them, with nothing added to the text.
  const wide = 'K = (Alpha Beta Gamma Delta Epsilon)(Zeta Eta Theta Iota Kappa)'
  assert.equal(formulaUnits(wide).filter((unit, index) => index > 0 && unit.before === '').length, 1)
  assert.match(renderToStaticMarkup(React.createElement(FormulaRail, { formula: wide })), /Epsilon\)<\/span><wbr\/><span/)
  assert.equal(decode(renderToStaticMarkup(React.createElement(FormulaRail, { formula: wide }))), wide)
}))

test('the formula box wraps at spaces and never inside a word or number', () => {
  const css = fs.readFileSync(path.join(__dirname, '../../../styles/student-app.css'), 'utf8')
  const rule = css.match(/\.student-formula-rail > code \{([^}]*)\}/)[1]
  assert.match(rule, /white-space: normal/)
  assert.match(rule, /overflow-wrap: normal/, 'the inherited anywhere-wrapping is turned off')
  assert.match(rule, /word-break: normal/)
  assert.match(css, /\.student-formula-word \{ white-space: nowrap; \}/)
  assert.match(css, /\.student-grid\.student-formula-grid \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\); \}/,
    'the desktop formula sheet keeps two columns')
})
