// scripts/managed-content/study-guides/parse.test.cjs — Every committed guide (all 86, 926 topics) parses, and the parse
// loses nothing: written back out, it equals the source line for line. HTML, links and images are refused.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { normalizedSource, normalizedWritten, parseBlocks, parseCover, parseInline, parseTopic, coverToMarkdown,
  topicToMarkdown } = require('./parse.cjs')

const SOURCE = path.join(__dirname, 'source')
const courses = fs.readdirSync(SOURCE).sort()
const topicFiles = code => fs.readdirSync(path.join(SOURCE, code)).filter(name => /^T[1-9]\d*\.md$/.test(name))
  .sort((a, b) => Number(a.slice(1, -3)) - Number(b.slice(1, -3)))

test('all 86 guides and their 926 topics parse, and each written back equals its source', () => {
  assert.equal(courses.length, 86)
  let topics = 0, lessons = 0
  for (const code of courses) {
    const coverSource = fs.readFileSync(path.join(SOURCE, code, 'T0.md'), 'utf8')
    const cover = parseCover(coverSource, `${code}/T0.md`)
    assert.deepEqual(normalizedWritten(coverToMarkdown(cover)), normalizedSource(coverSource), `${code}/T0.md`)
    topicFiles(code).forEach((name, index) => {
      const source = fs.readFileSync(path.join(SOURCE, code, name), 'utf8')
      const topic = parseTopic(source, `${code}/${name}`)
      assert.equal(topic.number, index + 1, `${code}/${name}: topics are numbered in order`)
      // GST102's topics have no theory question, and no practice link since its approved layout fix (13 Dec 2026, part A).
      assert.equal(topic.theory?.nudge, code === 'GST102' ? undefined : topic.number, `${code}/${name}: its practice link is its own topic`)
      assert.deepEqual(normalizedWritten(topicToMarkdown(topic)), normalizedSource(source), `${code}/${name}`)
      topics++
      lessons += topic.lessons.length
    })
  }
  // 30 Nov 2026: FIN 101's 8 topics in place of its 7 (36 lessons either way), and ECO 201's 12 (51 lessons); then the final
  // pack's new guides, BUA 313's 10 topics (40 lessons), LAG-EHR 215's 13 (65), ECO 203's 11 (49) and LAG-BUA 221's 8 (41).
  // Her changed topics keep their lessons (612 either way).
  assert.equal(topics, 926)
  assert.equal(lessons, 4472, '1,000 and Ready Materials batch 2\'s 316, then batch 3\'s 1,206, the updated guides\' one more and INS305\'s 60; '
    + 'then batches 5 and 6\'s 1,212, BUA 323\'s new guide in place of its first guide\'s 19; then ECO 201\'s 51; then the final pack\'s 195 and the 2 Dec INS-CM201 revision\'s seven additional lessons; '
    + 'then the 10 Dec LAG-FIN343 update\'s five new lessons; '
    + 'then the first guides of part A of the rest of the 13 Dec update, GST102\'s 54 and ACC-CM303\'s 52; '
    + 'then the calculations update of 20 Dec 2026\'s 16 in its new topics, BUA305\'s topic 19 (6) and FIN-CM313\'s topics 15 and 16 (10)')
})

test('the parse keeps the guide structure: lessons, folded detail, tables, nested lists, the theory question', () => {
  const read = (code, name) => parseTopic(fs.readFileSync(path.join(SOURCE, code, name), 'utf8'), name)
  const inventories = read('ACC-CM201', 'T4.md')
  assert.equal(inventories.title, 'IAS 2 Inventories')
  assert.deepEqual(inventories.lessons.map(lesson => lesson.number), ['4.1', '4.2', '4.3', '4.4', '4.5'])
  assert.ok(inventories.lessons.every(lesson => lesson.mustKnow.length > 0 && lesson.explainMore.length > 0))
  // Her calculations update of 20 Dec 2026 moves the worked lower-of-cost-and-NRV table into the lesson's "Must know".
  const table = inventories.lessons[3].mustKnow.find(block => block.type === 'table')
  assert.deepEqual(table.header.map(cell => cell.map(span => span.text).join('')), ['Line', 'Cost (₦)', 'NRV (₦)', 'Lower (₦)'])
  assert.deepEqual(table.rows[3][3], [{ text: '790,000', bold: true }])
  assert.equal(inventories.theory.answerLabel, '*Solution:*')
  // Two lessons have no "Explain more"; the stem-and-leaf plot is one preformatted block.
  assert.equal(read('AMS101', 'T3.md').lessons.find(lesson => lesson.number === '3.5').explainMore, undefined)
  const statistics = read('LAG-ACS209', 'T2.md').lessons.flatMap(lesson => [...lesson.mustKnow, ...(lesson.explainMore ?? [])])
  assert.match(statistics.find(block => block.type === 'preformatted').text, /^2 \| 4 7\n3 \| 1 3 3 8/)
})

test('inline text keeps ordinary *italic* and **bold**, both together, and escapes', () => {
  assert.deepEqual(parseInline('a **b** *c* ***d*** \\_e\\_ f\\|g', 't'), [
    { text: 'a ' }, { text: 'b', bold: true }, { text: ' ' }, { text: 'c', italic: true }, { text: ' ' },
    { text: 'd', bold: true, italic: true }, { text: ' _e_ f|g' }])
  assert.deepEqual(parseInline('plain *italic* and **bold** text', 't'), [
    { text: 'plain ' }, { text: 'italic', italic: true }, { text: ' and ' }, { text: 'bold', bold: true }, { text: ' text' }])
  assert.deepEqual(parseInline('**Must know:** read *this* first.', 't'), [
    { text: 'Must know:', bold: true }, { text: ' read ' }, { text: 'this', italic: true }, { text: ' first.' }])
  assert.deepEqual(parseInline('a ____ activity', 't'), [{ text: 'a ____ activity' }])
  // An escaped asterisk is text and never a delimiter.
  assert.deepEqual(parseInline('\\*not italic\\* and 2 \\* 3', 't'), [{ text: '*not italic* and 2 * 3' }])
})

test('a single asterisk that matches nothing stays in the text: a USSD code, a truncation sign, a multiplication', () => {
  assert.deepEqual(parseInline('dial *XYZ# now', 't'), [{ text: 'dial *XYZ# now' }])
  assert.deepEqual(parseInline('dial *737# or *894# to check', 't'), [{ text: 'dial *737# or *894# to check' }])
  assert.deepEqual(parseInline('teen* retrieves teen, teens and teenager', 't'), [{ text: 'teen* retrieves teen, teens and teenager' }])
  assert.deepEqual(parseInline('a * b * c', 't'), [{ text: 'a * b * c' }])
  assert.deepEqual(parseInline('an asterisk (*) on its own', 't'), [{ text: 'an asterisk (*) on its own' }])
})

test('an unmatched ** stops the build and names its place', () => {
  assert.throws(() => parseInline('**unclosed', 't'), /unbalanced bold/)
  // A pair with no partner, a pair that can neither open nor close, and a pair CommonMark would spend on italics or
  // leave in the text: each stops the build, saying where.
  for (const source of ['**unclosed', 'closed** only', '**one** and **two', 'a ** b', '****', '**Label:**text',
    '**bold* then italic', '*italic then bold**',
    '** foo bar**', 'a**"foo"**', '**foo bar **', '**(**foo)', '** is not an empty emphasis', 'foo ***', '*foo**bar*',
    'foo******bar*********baz', '**foo*', '*foo**', '****foo*', '*foo****', '*foo**bar']) {
    assert.throws(() => parseInline(source, 'ABC101/T1.md line 7'), { message: 'ABC101/T1.md line 7: unbalanced bold' }, source)
  }
  // In a guide, the place is the file, the lesson and the line within it.
  const topic = fs.readFileSync(path.join(__dirname, 'superseded-2026-12-08', 'GST111', 'T14.md'), 'utf8')
  assert.ok(topic.includes('**asterisk (*)**'))
  assert.throws(() => parseTopic(topic.replace('**asterisk (*)**', '**asterisk (*)'), 'GST111/T14.md'),
    { message: /^GST111\/T14\.md "Lesson 14\.3: Search techniques" must know line \d+: unbalanced bold$/ })
  // A pair meant as text is written with backslashes, and a matched pair is bold as ever.
  assert.deepEqual(parseInline('dial \\*\\*21\\*number# to forward calls', 't'), [{ text: 'dial **21*number# to forward calls' }])
  assert.deepEqual(parseInline('**one** and **two**', 't'), [
    { text: 'one', bold: true }, { text: ' and ' }, { text: 'two', bold: true }])
})

test('GST 111 topic 14 keeps its asterisks: the truncation sign and the bracketed search', () => {
  const topic = parseTopic(fs.readFileSync(path.join(__dirname, 'superseded-2026-12-08', 'GST111', 'T14.md'), 'utf8'), 'GST111/T14.md')
  const items = topic.lessons.flatMap(lesson => [...lesson.mustKnow, ...(lesson.explainMore ?? [])])
    .filter(block => block.type === 'list').flatMap(list => list.items.map(item => item.text))
  const starting = label => items.find(spans => spans[0].text === label && spans[0].bold)
  // T14.md line 90: the asterisk in brackets is bold with its label, and "teen*" keeps its sign.
  assert.deepEqual(starting('Truncation:'), [
    { text: 'Truncation:', bold: true }, { text: ' using an ' }, { text: 'asterisk (*)', bold: true }, { text: ' at the ' },
    { text: 'root', bold: true },
    { text: ' of a word so the tool retrieves all word variations after it. Purpose: to ' }, { text: 'broaden', bold: true },
    { text: ' results. teen* retrieves teen, teens, teenager, teenagers, teenaged, teensy, teeny.' }])
  // T14.md line 99: both truncated words keep their sign, and nothing between them is italic.
  assert.deepEqual(starting('Search order:').at(-1), { text: ' and connect AND terms first. When mixing AND and OR, put the alternatives in '
    + 'brackets: (ethic* OR moral*) AND (bioengineering OR cloning).' })
  assert.equal(JSON.stringify(topic).includes('"italic":true'), false, 'the topic has no italic text at all')
  // Every asterisk the topic's lessons and recap write, in order, each still attached to its word.
  const written = []
  const walk = value => {
    if (typeof value === 'string') written.push(...(value.match(/\S*\*\S*/g) ?? []))
    else if (Array.isArray(value)) value.forEach(walk)
    else if (value && typeof value === 'object') Object.values(value).forEach(walk)
  }
  walk([topic.lessons, topic.recap])
  assert.deepEqual(written, ['(*)', 'teen*', '(ethic*', 'moral*)', '*', '(*)', '*'])
})

test('asterisks follow CommonMark: flanking runs, nearest opener, the rule of three', () => {
  // Each line is an example from the CommonMark spec's "Emphasis and strong emphasis", written as it renders. Cases
  // that leave a pair of asterisks unmatched are in the test above: here they stop the build.
  const rendered = source => parseInline(source, 't').map(span => {
    let out = span.text
    if (span.bold) out = `<strong>${out}</strong>`
    if (span.italic) out = `<em>${out}</em>`
    return out
  }).join('')
  for (const [source, expected] of [
    // A run opens only when left-flanking and closes only when right-flanking.
    ['*foo bar*', '<em>foo bar</em>'], ['a * foo bar*', 'a * foo bar*'], ['a*"foo"*', 'a*"foo"*'], ['*foo bar *', '*foo bar *'],
    ['*(*foo)', '*(*foo)'], ['*(*foo*)*', '<em>(foo)</em>'], ['foo*bar*', 'foo<em>bar</em>'], ['5*6*78', '5<em>6</em>78'],
    ['*foo*bar', '<em>foo</em>bar'], ['**foo bar**', '<strong>foo bar</strong>'],
    ['foo**bar**', 'foo<strong>bar</strong>'], ['**foo**bar', '<strong>foo</strong>bar'],
    // Nesting, with bold taken first when both runs have two asterisks.
    ['*(**foo**)*', '<em>(</em><em><strong>foo</strong></em><em>)</em>'],
    ['*foo**bar**baz*', '<em>foo</em><em><strong>bar</strong></em><em>baz</em>'],
    ['***foo** bar*', '<em><strong>foo</strong></em><em> bar</em>'], ['*foo **bar***', '<em>foo </em><em><strong>bar</strong></em>'],
    ['foo***bar***baz', 'foo<em><strong>bar</strong></em>baz'], ['*foo *bar* baz*', '<em>foo bar baz</em>'],
    // The rule of three: lengths adding up to a multiple of three do not match when either run could open and close.
    ['*foo**bar***', '<em>foo</em><em><strong>bar</strong></em>'], ['**foo*bar**', '<strong>foo*bar</strong>'],
    // A single asterisk left over stays in the text.
    ['***foo**', '*<strong>foo</strong>'], ['**foo***', '<strong>foo</strong>*'],
  ]) assert.equal(rendered(source), expected, source)
})

test('HTML, links, images and entities are refused anywhere, code spans included', () => {
  for (const bad of ['<b>x</b>', 'a <script>alert(1)</script>', '[text](https://example.com)', '![image](x.png)',
    'a &amp; b', 'x <img src=x onerror=y>', '<!-- note -->', 'use `<b>x</b>`', 'use `[a](b)`', 'use `a &amp; b`',
    'cells C2<script>', 'R&amp;D', 'x &OP;']) {
    assert.throws(() => parseInline(bad, 't'), /not allowed/, bad)
    assert.throws(() => parseBlocks([`- ${bad}`], 't'), /not allowed/, bad)
    assert.throws(() => parseBlocks(['| a | b |', '| --- | --- |', `| ${bad} | x |`], 't'), /not allowed/, bad)
  }
  assert.throws(() => parseBlocks(['```', '<b>x</b>', '```'], 't'), /invalid preformatted/)
  // A formula quoted on a line of its own is read as that line (Ready Materials batch 2); any other quotation is refused.
  for (const bad of ['>quoted', '  > quoted', '>', '> ', '>> quoted']) assert.throws(() => parseBlocks([bad], 't'), /quotation/, bad)
  assert.throws(() => parseBlocks(['> <b>x</b>'], 't'), /not allowed/)
  assert.throws(() => parseBlocks(['# heading'], 't'), /heading/)
  // An escaped bracket and a less-than sign in a sum stay text.
  assert.deepEqual(parseInline('x < 5 and \\[y\\]', 't'), [{ text: 'x < 5 and [y]' }])
})

test('a bracketed factor times a bracketed whole number is algebra, not a link; any other destination is refused', () => {
  // ACS-CM 201's theory (1 Dec 2026), Leibnitz's theorem: [n(n − 1) ÷ 2](2)yₙ₋₁.
  assert.deepEqual(parseInline('(1 + x²)yₙ₊₁ + n(2x)yₙ + [n(n − 1) ÷ 2](2)yₙ₋₁ = 0,', 't'),
    [{ text: '(1 + x²)yₙ₊₁ + n(2x)yₙ + [n(n − 1) ÷ 2](2)yₙ₋₁ = 0,' }])
  for (const bad of ['[a](2x)', '[a](https://example.com)', '[a](2) and [b](c)', '[a]( 2)', '![a](2)']) {
    assert.throws(() => parseInline(bad, 't'), /not allowed/, bad)
  }
})

test('a topic out of shape is refused', () => {
  const topic = fs.readFileSync(path.join(__dirname, 'superseded-2026-12-08', 'GST111', 'T1.md'), 'utf8')
  assert.throws(() => parseTopic(topic.replace('[[NUDGE:1]]', '[[NUDGE:2]]'), 't'), /practice link/)
  assert.throws(() => parseTopic(topic.replace('**Question:** ', ''), 't'), /Question/)
  assert.throws(() => parseTopic(topic.replace('### One-minute recap', '### Summary'), 't'), /unexpected section/)
  assert.throws(() => parseTopic(topic.replace('**Must know**', 'Must know'), 't'), /Must know/)
  assert.throws(() => parseTopic(topic.slice(0, topic.indexOf('### One-minute recap')), 't'), /lessons and a recap/)
})

test('a topic with no theory question parses, and one that has it is still checked', () => {
  const topic = fs.readFileSync(path.join(__dirname, 'superseded-2026-12-08', 'GST111', 'T1.md'), 'utf8')
  const withTheory = parseTopic(topic, 't')
  // The owner content rule (owner-rule.cjs): a guide may leave its theory questions out.
  const without = topic.slice(0, topic.indexOf('### Theory practice')).replace(/\n+$/, '\n')
  const parsed = parseTopic(without, 't')
  assert.equal('theory' in parsed, false)
  const { theory, ...rest } = withTheory
  assert.ok(theory.question.length > 0)
  assert.deepEqual(parsed, rest, 'everything else parses as before')
  assert.deepEqual(normalizedWritten(topicToMarkdown(parsed)), normalizedSource(without), 'and is written back as it was')
  // A theory section that is there must still be whole: a question, an answer and the topic's own practice link.
  assert.throws(() => parseTopic(topic.replace('[[NUDGE:1]]', '[[NUDGE:2]]'), 't'), /practice link/)
  assert.throws(() => parseTopic(topic.replace('**Question:** ', ''), 't'), /Question/)
  assert.throws(() => parseTopic(`${without}### Theory practice\n`, 't'), /practice link/)
  assert.throws(() => parseTopic(topic.replace('### One-minute recap', '### Theory practice\n### One-minute recap'), 't'),
    /one theory question, after the recap|one recap, before the theory question/)
})

test('a quoted formula reads as the plain line it sets off, and a lesson title keeps its words without emphasis', () => {
  // LAG-EHR113 and INS-CM203 set formulas off as quotations; each is a paragraph of its own, ending a list before it.
  assert.deepEqual(parseBlocks(['- a point', '> **PED = % change in quantity ÷ % change in price**', 'After it.'], 't'), [
    { type: 'list', ordered: false, items: [{ text: [{ text: 'a point' }] }] },
    { type: 'paragraph', text: [{ text: 'PED = % change in quantity ÷ % change in price', bold: true }] },
    { type: 'paragraph', text: [{ text: 'After it.' }] }])
  const economics = parseTopic(fs.readFileSync(path.join(SOURCE, 'LAG-EHR113', 'T2.md'), 'utf8'), 'T2.md')
  const blocks = economics.lessons.flatMap(lesson => [...lesson.mustKnow, ...(lesson.explainMore ?? [])])
  assert.ok(blocks.some(block => block.type === 'paragraph' && block.text.map(span => span.text).join('')
    === 'PED = % change in quantity demanded ÷ % change in price'))
  // INS-CM201's two lesson titles with a case name in italics are stored as plain text, as every lesson title is.
  const tort = parseTopic(fs.readFileSync(path.join(SOURCE, 'INS-CM201', 'T5.md'), 'utf8'), 'T5.md')
  assert.equal(tort.lessons.find(lesson => lesson.number === '5.2').title, 'Origins of the duty of care – Donoghue v Stevenson')
  // The practice link at the end of a theory section is not a quoted line of text.
  assert.throws(() => parseBlocks(['> **Practise this topic →** [[NUDGE:1]]'], 't'), /quotation/)
})

test('a code span reads as plain text with the same characters, and nothing inside it is an escape or emphasis', () => {
  // AMS 103 writes Visual Basic, spreadsheet formulas and Haskell as code (EST, 28 Nov 2026: shown as plain text).
  assert.deepEqual(parseInline('Declare with `Dim Age As Integer` first.', 't'), [{ text: 'Declare with Dim Age As Integer first.' }])
  assert.deepEqual(parseInline('**Input:** `=B5*10%` and `\\` integer division', 't'),
    [{ text: 'Input:', bold: true }, { text: ' =B5*10% and \\ integer division' }])
  assert.deepEqual(parseInline('`` a`b ``', 't'), [{ text: 'a`b' }])
  assert.deepEqual(parseInline('a \\`not code\\` b', 't'), [{ text: 'a `not code` b' }])
  assert.throws(() => parseInline('use `code', 't'), /code span is not closed/)
  assert.throws(() => parseInline('use `` x`', 't'), /code span is not closed/)
  // Written back, the line is the source with its backticks gone.
  const source = '- `If A > B` with no `Then`; `Dim A, B As Integer` makes only B an Integer.\n'
  assert.deepEqual(normalizedWritten(parseBlocks(source.trim().split('\n'), 't').flatMap(block =>
    require('./parse.cjs').blocksToMarkdown([block]))), normalizedSource(source))
  // A comparison of two spreadsheet cells and an ampersand inside an abbreviation in capitals are text.
  assert.deepEqual(parseInline('=IF(C2<B2,"F","A")', 't'), [{ text: '=IF(C2<B2,"F","A")' }])
  assert.deepEqual(parseInline('the FP&C; cycle and S&OP;', 't'), [{ text: 'the FP&C; cycle and S&OP;' }])
})

test('a note after "Must know" is its first line, and a table or code block indented under a list item belongs to it', () => {
  const topic = fs.readFileSync(path.join(__dirname, 'superseded-2026-12-08', 'GST111', 'T1.md'), 'utf8')
  const noted = topic.replace('**Must know**', '**Must know** (each status is dated; statuses change)')
  const parsed = parseTopic(noted, 't')
  assert.deepEqual(parsed.lessons[0].mustKnow[0], { type: 'paragraph', text: [{ text: '(each status is dated; statuses change)' }] })
  assert.deepEqual(parsed.lessons[0].mustKnow.slice(1), parseTopic(topic, 't').lessons[0].mustKnow)
  assert.deepEqual(normalizedWritten(topicToMarkdown(parsed)), normalizedSource(noted))
  // TAX-CM 213 indents a worked computation's table under its list item.
  const indented = ['- **Worked example:**', '  | Step | ₦ |', '  |---|---|', '  | Total | 250 |', '- Next point.']
  assert.deepEqual(parseBlocks(indented, 't'), [{ type: 'list', ordered: false, items: [
    { text: [{ text: 'Worked example:', bold: true }], blocks: [{ type: 'table', header: [[{ text: 'Step' }], [{ text: '₦' }]],
      rows: [[[{ text: 'Total' }], [{ text: '250' }]]] }] },
    { text: [{ text: 'Next point.' }] }] }])
  assert.throws(() => parseBlocks(['  | a |', '  |---|'], 't'), /indented table outside a list/)
  // AMS 103 puts a program between a list item and the item's explanation: both belong to the item.
  const program = ['- **Lab calculator:**', '', '```', 'A = Val(txtFirst.Text)', '```', '', '  Typing 12 shows **12**.']
  assert.deepEqual(parseBlocks(program, 't'), [{ type: 'list', ordered: false, items: [
    { text: [{ text: 'Lab calculator:', bold: true }], blocks: [{ type: 'preformatted', text: 'A = Val(txtFirst.Text)' },
      { type: 'paragraph', text: [{ text: 'Typing 12 shows ' }, { text: '12', bold: true }, { text: '.' }] }] }] }])
  // A code block followed by text at the margin still stands alone and ends the list.
  assert.equal(parseBlocks(['- a point', '```', 'x', '```', 'After it.'], 't').length, 3)
})

test('the old and new law section of a home page is read, kept out of the overview and written back', () => {
  const source = fs.readFileSync(path.join(SOURCE, 'TAX-CM212', 'T0.md'), 'utf8')
  const cover = parseCover(source, 'TAX-CM212/T0.md')
  assert.equal(cover.lawChanges.length, 2)
  assert.equal(cover.lawChanges[1].type, 'table')
  assert.equal(cover.lawChanges[1].rows.length, 12)
  assert.deepEqual(normalizedWritten(coverToMarkdown(cover)), normalizedSource(source))
  assert.equal('lawChanges' in parseCover(fs.readFileSync(path.join(__dirname, 'superseded-2026-12-08', 'GST111', 'T0.md'), 'utf8'), 't'), false)
  assert.throws(() => parseCover(source.replace('## Old law and new law at a glance', '## Something else'), 't'), /four sections/)
})

test('a starred symbol (β*, A*, L*) is text inside bold, and an italic phrase ending in a capital is still italic', () => {
  // LAG-FIN 343 lesson 6.3 and FIN-CM 317 lesson 6.4 (29 Nov 2026) write the star without the backslash other guides use.
  assert.deepEqual(parseInline('**t = (b − β*) ÷ SE(b)**, where β* is the value', 't'),
    [{ text: 't = (b − β*) ÷ SE(b)', bold: true }, { text: ', where β* is the value' }])
  assert.deepEqual(parseInline('**AFN = (A* ÷ S₀) × ΔS − (L* ÷ S₀) × ΔS**, where:', 't'),
    [{ text: 'AFN = (A* ÷ S₀) × ΔS − (L* ÷ S₀) × ΔS', bold: true }, { text: ', where:' }])
  assert.deepEqual(parseInline('so A*/S₀ = 0.8', 't'), [{ text: 'so A*/S₀ = 0.8' }])
  // Italic titles that end in a capital keep their emphasis: GST 111, TAX-CM 211 and BUA 303 have them.
  assert.deepEqual(parseInline('*The State v A* ("versus")', 't'), [{ text: 'The State v A', italic: true }, { text: ' ("versus")' }])
  assert.deepEqual(parseInline('(*Theory Z*, **1981**)', 't'),
    [{ text: '(' }, { text: 'Theory Z', italic: true }, { text: ', ' }, { text: '1981', bold: true }, { text: ')' }])
  assert.deepEqual(parseInline('*Organisation A in collaboration with Organisation B* = a pair', 't'),
    [{ text: 'Organisation A in collaboration with Organisation B', italic: true }, { text: ' = a pair' }])
  // A bold capital is still bold, and a lone pair still stops the build.
  assert.deepEqual(parseInline('**A** and *a*', 't'), [{ text: 'A', bold: true }, { text: ' and ' }, { text: 'a', italic: true }])
  assert.throws(() => parseInline('**t = (b − β*) ÷ SE(b)', 't'), /unbalanced bold|left open/)
})

test('"**Must know.**" with a note is read as "**Must know**" with the note as its first line', () => {
  // LAG-FIN 343 (29 Nov 2026): "**Must know.** With deviations from means (...):" opens lesson 7.2.
  const topic = fs.readFileSync(path.join(__dirname, 'superseded-2026-12-08', 'GST111', 'T1.md'), 'utf8')
  const noted = topic.replace('**Must know**', '**Must know.** With deviations from means:')
  const parsed = parseTopic(noted, 't')
  assert.deepEqual(parsed.lessons[0].mustKnow[0], { type: 'paragraph', text: [{ text: 'With deviations from means:' }] })
  assert.deepEqual(parsed.lessons[0].mustKnow.slice(1), parseTopic(topic, 't').lessons[0].mustKnow)
  assert.deepEqual(normalizedWritten(topicToMarkdown(parsed)), normalizedSource(noted))
  assert.throws(() => parseTopic(topic.replace('**Must know**', 'Must know.'), 't'), /starts with "Must know"/)
})
