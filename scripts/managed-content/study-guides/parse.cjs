// scripts/managed-content/study-guides/parse.cjs — A strict parser for the owner's study guide markdown.
// The guides are untrusted data. This parser accepts only the structures the guides use (headings in fixed places,
// paragraphs, bold and italic text, code spans read as plain text, nested lists, tables, one preformatted block) and
// refuses anything else, so no HTML, link or image can reach a payload. The result is a plain tree of text and flags that
// the site renders as React elements. toMarkdown() writes a tree back out, so tests can prove the parse lost nothing.
const assert = require('node:assert/strict')

const ESCAPABLE = new Set(['\\', '*', '_', '|', '`', '[', ']', '#', '>', '-', '+', '.', '!', '(', ')'])

// A comparison between two spreadsheet cells in a formula, such as =IF(C2<B2,...), which is text, not a tag.
const CELL_COMPARISON = /(?<=\b[A-Z]{1,3}\d{1,7})<(?=[A-Z]{1,3}\d{1,7}\b)/g
// An ampersand inside an abbreviation in capitals followed by a semicolon, such as "FP&C;" or "S&OP;", which is text, not
// an HTML entity.
const ABBREVIATION_AMPERSAND = /(?<=[A-Z])&[A-Z]{1,4};/g
// A bracketed factor times a whole number in brackets, such as [n(n − 1) ÷ 2](2) in Leibnitz's theorem (ACS-CM 201's theory,
// 1 Dec 2026), which is algebra, not a link: a link's destination is never a bare whole number.
const BRACKETED_PRODUCT = /\]\((?=\d+\))/g

/** Whether the asterisk at `index` is part of a starred symbol, such as β*, A* or L* (LAG-FIN 343 lesson 6.3 and FIN-CM 317
 *  lesson 6.4, 29 Nov 2026: a hypothesised value, a value that grows with sales), which these guides write without the
 *  backslash the other guides use. It is one asterisk straight after a single letter that stands alone (no letter, digit
 *  or asterisk before it): a Greek letter followed by a space, a closing bracket, a slash, a division sign, a comma, a
 *  full stop, a colon, a semicolon or the end of the line; or a capital followed by a slash (A*, then /S₀), or one that opens
 *  the text or a bracket and is followed, after any spaces, by an operator ((A* ÷ S₀)). It is text, not emphasis. An
 *  italic phrase that ends in a capital (*Theory Z*, *The State v A*, *Organisation A ... Organisation B* =) is not one. */
function starredSymbol(points, index) {
  const before = points[index - 1], earlier = points[index - 2], after = points[index + 1]
  if (before === undefined || (earlier !== undefined && /[\p{L}\p{N}*]/u.test(earlier))) return false
  if (/^\p{Script=Greek}$/u.test(before)) return after === undefined || /^[\s)\/÷,.;:]$/u.test(after)
  if (!/^[A-Z]$/.test(before)) return false
  if (after === '/') return true
  let next = index + 1
  while (points[next] === ' ') next++
  return (earlier === undefined || earlier === '(') && points[next] !== undefined && '÷×=+−'.includes(points[next])
}

/** Refuse what a guide must never carry: tags, links, images and HTML entities, inside code spans too. */
function refuseUnsafe(text, where) {
  const plain = text.replace(/\\./g, '')
  assert.ok(!/<[A-Za-z/!?]/.test(plain.replace(CELL_COMPARISON, '')), `${where}: HTML is not allowed`)
  assert.ok(!/\]\(/.test(plain.replace(BRACKETED_PRODUCT, '')) && !/!\[/.test(plain), `${where}: links and images are not allowed`)
  assert.ok(!/&(#\d+|#x[0-9a-f]+|[a-z]+);/i.test(plain.replace(ABBREVIATION_AMPERSAND, '')), `${where}: HTML entities are not allowed`)
}

/** A code span that starts at `index` (CommonMark, "Code spans"): a run of backticks, its text, and the next run of the
 *  same length. Its text, with one space trimmed from each end when both ends have one, and the index after it. Nothing
 *  inside is an escape or emphasis. */
function codeSpan(points, index, where) {
  let run = 1
  while (points[index + run] === '`') run++
  for (let close = index + run; close < points.length; close++) {
    if (points[close] !== '`') continue
    let length = 1
    while (points[close + length] === '`') length++
    if (length === run) {
      let inner = points.slice(index + run, close)
      if (inner.length > 2 && inner[0] === ' ' && inner[inner.length - 1] === ' ' && inner.some(char => char !== ' ')) {
        inner = inner.slice(1, -1)
      }
      assert.ok(inner.length > 0, `${where}: an empty code span`)
      return { text: inner, next: close + run }
    }
    close += length - 1
  }
  assert.fail(`${where}: a code span is not closed`)
}

// CommonMark's character classes for emphasis: the start and end of a line count as whitespace, and punctuation is
// every Unicode punctuation or symbol character.
const isSpace = char => char === undefined || /\s/u.test(char)
const isPunctuation = char => char !== undefined && /[\p{P}\p{S}]/u.test(char)

/** One line of inline text as spans of plain text with bold and italic flags.
 *  Asterisks follow CommonMark's emphasis rules (https://spec.commonmark.org, "Emphasis and strong emphasis"):
 *  - a run of asterisks may open emphasis only if it is left-flanking, and close it only if it is right-flanking;
 *  - a closer takes the nearest earlier opener, two asterisks from each for bold when both have two, otherwise one
 *    for italic, and runs caught between them can no longer match;
 *  - the rule of three: when either run could both open and close, they do not match if their lengths add up to a
 *    multiple of three, unless both lengths are multiples of three;
 *  - a single asterisk that matches nothing is literal text: a truncation sign (teen*), a USSD code (*XYZ#).
 *  One guard from before these rules is kept: two asterisks together mean bold and nothing else. A pair that
 *  CommonMark would leave in the text, or spend on italics, is a slip in the source, so the build stops and names the
 *  place. A literal pair is written with backslashes.
 *  A code span (`Dim Age As Integer`) is read as plain text with the same characters, as a quoted formula line is (EST,
 *  28 Nov 2026): its backticks are not shown, and nothing inside it is an escape or emphasis. */
function parseInline(text, where) {
  refuseUnsafe(text, where)
  // The line's characters with escapes resolved; an unescaped asterisk is a delimiter. A code span's backticks stay in the
  // list as punctuation for the emphasis rules, but are not shown.
  const chars = []
  const points = Array.from(text)
  for (let index = 0; index < points.length; index++) {
    if (points[index] === '\\' && index + 1 < points.length && ESCAPABLE.has(points[index + 1])) {
      chars.push({ char: points[index + 1], star: false }); index++; continue
    }
    if (points[index] === '`') {
      const span = codeSpan(points, index, where)
      chars.push({ char: '`', star: false, hidden: true }, ...span.text.map(char => ({ char, star: false })),
        { char: '`', star: false, hidden: true })
      index = span.next - 1
      continue
    }
    chars.push({ char: points[index], star: points[index] === '*' && !starredSymbol(points, index) })
  }
  // Delimiter runs. `first` and `last` bound the asterisks a run has not yet given to a match; `bold` counts the
  // asterisks it has given to bold.
  const runs = []
  for (let index = 0; index < chars.length; index++) {
    if (!chars[index].star) continue
    let last = index
    while (last + 1 < chars.length && chars[last + 1].star) last++
    const before = chars[index - 1]?.char, after = chars[last + 1]?.char
    runs.push({ first: index, last, length: last - index + 1, active: true, bold: 0,
      canOpen: !isSpace(after) && (!isPunctuation(after) || isSpace(before) || isPunctuation(before)),
      canClose: !isSpace(before) && (!isPunctuation(before) || isSpace(after) || isPunctuation(after)) })
    index = last
  }
  // What each matched asterisk does where it stands: start or end bold or italic. The second asterisk of a bold pair
  // does nothing. Asterisks with no entry are literal.
  const effects = new Map()
  runs.forEach((closer, position) => {
    if (!closer.active || !closer.canClose) return
    while (closer.first <= closer.last) {
      let at = position - 1
      for (; at >= 0; at--) {
        const opener = runs[at]
        if (!opener.active || !opener.canOpen || opener.first > opener.last) continue
        const eitherDoesBoth = (opener.canOpen && opener.canClose) || (closer.canOpen && closer.canClose)
        if (eitherDoesBoth && (opener.length + closer.length) % 3 === 0 && !(opener.length % 3 === 0 && closer.length % 3 === 0)) continue
        break
      }
      if (at < 0) return
      const opener = runs[at]
      const bold = opener.last - opener.first >= 1 && closer.last - closer.first >= 1
      const flag = bold ? 'bold' : 'italic', used = bold ? 2 : 1
      // The opener gives its innermost asterisks and the closer its first ones.
      effects.set(opener.last - used + 1, { [flag]: 1 })
      effects.set(closer.first, { [flag]: -1 })
      if (bold) { effects.set(opener.last, {}); effects.set(closer.first + 1, {}); opener.bold += 2; closer.bold += 2 }
      opener.last -= used
      closer.first += used
      for (let between = at + 1; between < position; between++) runs[between].active = false
    }
  })
  // Every pair of asterisks in a run made bold; only an odd run's last asterisk may do anything else.
  for (const run of runs) assert.ok(run.bold === run.length - run.length % 2, `${where}: unbalanced bold`)
  const spans = []
  let bold = 0, italic = 0
  chars.forEach(({ char, hidden }, index) => {
    const effect = effects.get(index)
    if (effect) { bold += effect.bold ?? 0; italic += effect.italic ?? 0; return }
    if (hidden) return
    const last = spans[spans.length - 1]
    if (last && Boolean(last.bold) === bold > 0 && Boolean(last.italic) === italic > 0) { last.text += char; return }
    spans.push({ text: char, ...(bold > 0 ? { bold: true } : {}), ...(italic > 0 ? { italic: true } : {}) })
  })
  assert.ok(bold === 0 && italic === 0, `${where}: emphasis left open`)
  return spans
}

function inlineToMarkdown(spans) {
  let out = '', bold = false, italic = false
  for (const span of spans) {
    const wantBold = Boolean(span.bold), wantItalic = Boolean(span.italic)
    if (italic && !wantItalic) { out += '*'; italic = false }
    if (bold && !wantBold) { out += '**'; bold = false }
    if (!bold && wantBold) { out += '**'; bold = true }
    if (!italic && wantItalic) { out += '*'; italic = true }
    out += span.text
  }
  if (italic) out += '*'
  if (bold) out += '**'
  return out
}

const plainInline = spans => spans.map(span => span.text).join('')

const LIST_LINE = /^( *)([-*]|\d+\.) (.*)$/
// A formula set off on a line of its own as a quotation ("> **PED = ...**"), which the guide shows as an ordinary line
// with the same text (EST, 28 Nov 2026). Only a line at the margin with text after "> "; any other quotation is refused.
const QUOTED_LINE = /^> (\S.*)$/
// The practice link at the end of a topic's theory section, which is not a quoted line of text.
const NUDGE_LINE = /^> \*\*Practise this topic →\*\* \[\[NUDGE:\d+\]\]$/
const indentOf = line => line.length - line.trimStart().length

/** Split one table row on unescaped pipes. */
function tableCells(line, where) {
  const row = line.trim()
  assert.ok(row.startsWith('|') && row.endsWith('|') && !row.endsWith('\\|'), `${where}: a table row must start and end with |`)
  const cells = []
  let cell = ''
  for (let index = 1; index < row.length - 1; index++) {
    if (row[index] === '\\' && row[index + 1] === '|') { cell += '\\|'; index++; continue }
    if (row[index] === '|') { cells.push(cell); cell = ''; continue }
    cell += row[index]
  }
  cells.push(cell)
  return cells.map(value => value.trim())
}

/** Whether the next line with text after `from`, past blank lines and any tables or preformatted blocks at the margin, is
 *  indented: an indented continuation of the list item above them. */
function continuesItem(lines, from) {
  let next = from
  while (next < lines.length) {
    const trimmed = lines[next].trim()
    if (!trimmed || (indentOf(lines[next]) === 0 && trimmed.startsWith('|'))) { next++; continue }
    if (trimmed.startsWith('```')) {
      next++
      while (next < lines.length && !lines[next].trim().startsWith('```')) next++
      next++
      continue
    }
    return indentOf(lines[next]) > 0
  }
  return false
}

/**
 * Parse a run of body lines into blocks: paragraphs, lists (nested by indentation), tables and preformatted text.
 * Each source line of text becomes its own paragraph or list item; indented lines under a list item belong to it.
 */
function parseBlocks(lines, where, { writtenNumbers = false } = {}) {
  const blocks = []
  let stack = [] // open lists, outermost first: { indent, list, items }
  let index = 0
  const closeLists = () => { stack = [] }
  while (index < lines.length) {
    const line = lines[index]
    const at = `${where} line ${index + 1}`
    // A blank line keeps open lists open: an indented line after it still belongs to the list item above.
    if (!line.trim()) { index++; continue }
    const trimmed = line.trim()
    assert.ok(!trimmed.startsWith('#'), `${at}: a heading is not allowed here`)
    const quoted = QUOTED_LINE.exec(line)
    if (quoted && !NUDGE_LINE.test(line)) {
      // A quoted formula ends any open list and stands as its own paragraph, as an unquoted line at the margin would.
      closeLists()
      blocks.push({ type: 'paragraph', text: parseInline(quoted[1], at) })
      index++
      continue
    }
    assert.ok(!trimmed.startsWith('>'), `${at}: a quotation is not allowed here`)
    if (trimmed.startsWith('```')) {
      const body = []
      index++
      while (index < lines.length && !lines[index].trim().startsWith('```')) body.push(lines[index++])
      assert.ok(index < lines.length, `${at}: unclosed preformatted block`)
      assert.ok(body.length > 0 && body.every(text => !/<[A-Za-z/!?]/.test(text)), `${at}: invalid preformatted block`)
      const block = { type: 'preformatted', text: body.join('\n') }
      index++
      // As a table: between a list item and that item's indented continuation it belongs to the item; otherwise it
      // stands alone and ends any open list.
      if (stack.length && continuesItem(lines, index)) {
        const parent = stack[stack.length - 1]
        const owner = parent.list.items[parent.list.items.length - 1]
        owner.blocks = owner.blocks ?? []
        owner.blocks.push(block)
      } else {
        closeLists()
        blocks.push(block)
      }
      continue
    }
    if (trimmed.startsWith('|')) {
      const indent = indentOf(line)
      const header = tableCells(line, at)
      const separator = lines[index + 1] === undefined ? [] : tableCells(lines[index + 1], `${at} separator`)
      assert.ok(separator.length === header.length && separator.every(cell => /^:?-{3,}:?$/.test(cell)),
        `${at}: a table needs a separator row`)
      const rows = []
      index += 2
      while (index < lines.length && lines[index].trim().startsWith('|')) {
        const cells = tableCells(lines[index], `${where} line ${index + 1}`)
        assert.equal(cells.length, header.length, `${where} line ${index + 1}: a table row needs ${header.length} cells`)
        rows.push(cells.map(cell => parseInline(cell, `${where} line ${index + 1}`)))
        index++
      }
      const table = { type: 'table', header: header.map(cell => parseInline(cell, at)), rows }
      if (indent > 0) {
        // A table indented under a list item belongs to the deepest item it is indented under, as an indented line does.
        while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop()
        const parent = stack[stack.length - 1]
        assert.ok(parent, `${at}: an indented table outside a list`)
        const owner = parent.list.items[parent.list.items.length - 1]
        owner.blocks = owner.blocks ?? []
        owner.blocks.push(table)
        continue
      }
      // A table between a list item and that item's indented continuation belongs to the item; otherwise it stands
      // alone and ends any open list.
      if (stack.length && continuesItem(lines, index)) {
        const parent = stack[stack.length - 1]
        const owner = parent.list.items[parent.list.items.length - 1]
        owner.blocks = owner.blocks ?? []
        owner.blocks.push(table)
      } else {
        closeLists()
        blocks.push(table)
      }
      continue
    }
    const list = LIST_LINE.exec(line)
    if (list) {
      const indent = list[1].length, ordered = /\d/.test(list[2]), number = ordered ? Number.parseInt(list[2], 10) : null
      const item = { text: parseInline(list[3], at) }
      assert.ok(item.text.length > 0, `${at}: an empty list item`)
      while (stack.length && stack[stack.length - 1].indent > indent) stack.pop()
      const top = stack[stack.length - 1]
      const continues = top && top.indent === indent && top.list.ordered === ordered
        && (!ordered || number === top.list.start + top.list.items.length)
      if (continues) top.list.items.push(item)
      else if (top && top.indent === indent && ordered && top.list.ordered && number !== 1 && !writtenNumbers) {
        assert.fail(`${at}: list numbers must run in order`)
      }
      else {
        if (top && top.indent === indent) stack.pop()
        const created = { type: 'list', ordered, ...(ordered ? { start: number } : {}), items: [item] }
        const parent = stack[stack.length - 1]
        if (parent) {
          const owner = parent.list.items[parent.list.items.length - 1]
          owner.blocks = owner.blocks ?? []
          owner.blocks.push(created)
        } else blocks.push(created)
        stack.push({ indent, list: created })
      }
      index++
      continue
    }
    if (indentOf(line) > 0) {
      // A continuation line under a list item: a paragraph inside the deepest item it is indented under.
      while (stack.length && stack[stack.length - 1].indent >= indentOf(line)) stack.pop()
      const parent = stack[stack.length - 1]
      assert.ok(parent, `${at}: an indented line outside a list`)
      const owner = parent.list.items[parent.list.items.length - 1]
      owner.blocks = owner.blocks ?? []
      owner.blocks.push({ type: 'paragraph', text: parseInline(trimmed, at) })
      index++
      continue
    }
    closeLists()
    blocks.push({ type: 'paragraph', text: parseInline(trimmed, at) })
    index++
  }
  return blocks
}

/** Write blocks back as markdown lines, two spaces of indentation per level. */
function blocksToMarkdown(blocks, depth = 0) {
  const pad = '  '.repeat(depth)
  const out = []
  for (const block of blocks) {
    if (block.type === 'paragraph') out.push(pad + inlineToMarkdown(block.text))
    else if (block.type === 'preformatted') out.push('```', ...block.text.split('\n'), '```')
    else if (block.type === 'table') {
      const row = cells => `| ${cells.map(cell => inlineToMarkdown(cell).replaceAll('|', '\\|')).join(' | ')} |`
      out.push(row(block.header), `| ${block.header.map(() => '---').join(' | ')} |`, ...block.rows.map(row))
    } else {
      block.items.forEach((item, index) => {
        out.push(`${pad}${block.ordered ? `${block.start + index}.` : '-'} ${inlineToMarkdown(item.text)}`)
        if (item.blocks) out.push(...blocksToMarkdown(item.blocks, depth + 1))
      })
    }
  }
  return out
}

/** Plain text of blocks, for theory prompts and answers, which the site shows as text with line breaks. */
function blocksToPlain(blocks, depth = 0) {
  const pad = '  '.repeat(depth)
  const out = []
  for (const block of blocks) {
    if (block.type === 'paragraph') out.push(pad + plainInline(block.text))
    else if (block.type === 'preformatted') out.push(block.text)
    else if (block.type === 'table') {
      out.push(...[block.header, ...block.rows].map(cells => pad + cells.map(plainInline).join(' | ')))
    } else {
      block.items.forEach((item, index) => {
        out.push(`${pad}${block.ordered ? `${block.start + index}.` : '•'} ${plainInline(item.text)}`)
        if (item.blocks) out.push(...blocksToPlain(item.blocks, depth + 1))
      })
    }
  }
  return out
}

const sections = lines => {
  // Split on '### ' headings; the first entry is what comes before the first one.
  const parts = [{ heading: null, lines: [] }]
  for (const line of lines) {
    if (line.startsWith('### ')) parts.push({ heading: line.slice(4), lines: [] })
    else parts[parts.length - 1].lines.push(line)
  }
  return parts
}

const ANSWER_LABELS = ['*Solution:*', '*Answer outline:*', '*Worked solution:*', '*Answer:*', '**Solution:**']
// The start of a "Must know" line that carries a note after the label, with or without a full stop in the label (LAG-FIN 343
// lessons 6.5, 7.2, 12.4, 13.4 and 14.5, 29 Nov 2026).
const MUST_KNOW_NOTE = '**Must know** '
const MUST_KNOW_NOTES = [MUST_KNOW_NOTE, '**Must know.** ']
const mustKnowNote = line => MUST_KNOW_NOTES.find(prefix => line.startsWith(prefix))

/** One topic file (T1..TN.md). */
function parseTopic(source, where) {
  if (/^### Must know$/m.test(source) && !/^### Lesson /m.test(source)) {
    return require('../handoff-8dec-parse.cjs').parseGstTopic(source, where)
  }
  assert.ok(!source.includes('\r'), `${where}: carriage returns are not allowed`)
  const lines = source.replace(/\n+$/, '').split('\n')
  const head = /^## Topic (\d+): (.+)$/.exec(lines[0])
  assert.ok(head, `${where}: the first line must be "## Topic N: Title"`)
  const number = Number(head[1])
  const title = parseInline(head[2], `${where} title`)
  assert.ok(title.every(span => !span.bold && !span.italic), `${where}: a plain title`)
  const parts = sections(lines.slice(1))
  const introStart = parts[0].lines.findIndex(line => line.startsWith('**What you must know:** '))
  // A topic may open with a short paragraph before it (ECO 101 topic 7, 28 Nov 2026: what the topic supports). It is kept
  // as `preface` for the round trip, and shown first under "What you must know" (guideTopicPayload), as a guide topic has
  // no field before it.
  const preface = introStart > 0 ? parseBlocks(parts[0].lines.slice(0, introStart), `${where} preface`) : []
  assert.ok(introStart >= 0 && preface.every(block => block.type === 'paragraph'), `${where}: "What you must know" comes first`)
  const intro = parts[0].lines[introStart]
  const mustKnow = parseInline(intro.slice('**What you must know:** '.length), `${where} what you must know`)
  // A few topics add a short block after it, such as a key to the symbols used.
  const introMore = parseBlocks(parts[0].lines.slice(introStart + 1), `${where} introduction`)
  const lessons = []
  let recap = null, theory = null
  for (const part of parts.slice(1)) {
    const at = `${where} "${part.heading}"`
    const lesson = /^Lesson (\d+\.\d+): (.+)$/.exec(part.heading)
    if (lesson) {
      assert.ok(recap === null && theory === null, `${at}: lessons come before the recap`)
      assert.ok(lesson[1].startsWith(`${number}.`), `${at}: lesson number belongs to topic ${number}`)
      const body = part.lines
      // "**Must know** (a note)": the note is the first line under Must know (PRM 203 lesson 6.5, EST 28 Nov 2026).
      const must = body.findIndex(line => line === '**Must know**' || mustKnowNote(line))
      const more = body.findIndex(line => line === '**Explain more**')
      assert.ok(must >= 0 && body.slice(0, must).every(line => !line.trim()), `${at}: starts with "Must know"`)
      assert.ok(more === -1 || more > must, `${at}: "Explain more" follows "Must know"`)
      const note = body[must] === '**Must know**' ? [] : [body[must].slice(mustKnowNote(body[must]).length)]
      lessons.push({ number: lesson[1], title: plainInline(parseInline(lesson[2], at)),
        mustKnow: parseBlocks([...note, ...body.slice(must + 1, more === -1 ? undefined : more)], `${at} must know`),
        ...(more === -1 ? {} : { explainMore: parseBlocks(body.slice(more + 1), `${at} explain more`) }) })
      assert.ok(lessons[lessons.length - 1].mustKnow.length > 0, `${at}: "Must know" is empty`)
    } else if (part.heading === 'One-minute recap') {
      assert.ok(recap === null && theory === null, `${at}: one recap, before the theory question`)
      recap = parseBlocks(part.lines, at)
      assert.ok(recap.length > 0, `${at}: an empty recap`)
    } else if (part.heading === 'Theory practice') {
      assert.ok(recap !== null && theory === null, `${at}: one theory question, after the recap`)
      const body = part.lines.slice()
      while (body.length && !body[body.length - 1].trim()) body.pop()
      const nudge = /^> \*\*Practise this topic →\*\* \[\[NUDGE:(\d+)\]\]$/.exec(body.pop() ?? '')
      assert.ok(nudge && Number(nudge[1]) === number, `${at}: ends with this topic's practice link`)
      const start = body.findIndex(line => line.trim())
      assert.ok(start >= 0 && body[start].startsWith('**Question:** '), `${at}: starts with "**Question:**"`)
      const labelAt = body.findIndex(line => ANSWER_LABELS.some(label => line === label || line.startsWith(`${label} `)))
      assert.ok(labelAt > start, `${at}: an answer label follows the question`)
      const label = ANSWER_LABELS.find(candidate => body[labelAt] === candidate || body[labelAt].startsWith(`${candidate} `))
      const questionLines = [body[start].slice('**Question:** '.length), ...body.slice(start + 1, labelAt)]
      const answerLines = [...(body[labelAt] === label ? [] : [body[labelAt].slice(label.length + 1)]), ...body.slice(labelAt + 1)]
      theory = { question: parseBlocks(questionLines, `${at} question`), answerLabel: label,
        answerInline: body[labelAt] !== label, answer: parseBlocks(answerLines, `${at} answer`), nudge: Number(nudge[1]) }
      assert.ok(theory.question.length > 0 && theory.answer.length > 0, `${at}: a question and an answer`)
    } else assert.fail(`${at}: unexpected section`)
  }
  // The theory question is optional: under the owner content rule (owner-rule.cjs) no guide imports one, so a guide may
  // leave the section out. One that is there is checked as above.
  assert.ok(lessons.length > 0 && recap !== null, `${where}: lessons and a recap`)
  return { number, title: plainInline(title), ...(preface.length ? { preface } : {}), mustKnow,
    ...(introMore.length ? { introMore } : {}), lessons, recap, ...(theory ? { theory } : {}) }
}

/** Write a parsed topic back out, for the round-trip test. Blank lines are not kept. */
function topicToMarkdown(topic) {
  if (topic.format === 'sections') return require('../handoff-8dec-parse.cjs').gstTopicToMarkdown(topic)
  const lines = [`## Topic ${topic.number}: ${topic.title}`, ...(topic.preface ? blocksToMarkdown(topic.preface) : []),
    `**What you must know:** ${inlineToMarkdown(topic.mustKnow)}`, ...(topic.introMore ? blocksToMarkdown(topic.introMore) : [])]
  for (const lesson of topic.lessons) {
    lines.push(`### Lesson ${lesson.number}: ${lesson.title}`, '**Must know**', ...blocksToMarkdown(lesson.mustKnow))
    if (lesson.explainMore) lines.push('**Explain more**', ...blocksToMarkdown(lesson.explainMore))
  }
  lines.push('### One-minute recap', ...blocksToMarkdown(topic.recap))
  if (!topic.theory) return lines
  lines.push('### Theory practice')
  const question = blocksToMarkdown(topic.theory.question)
  lines.push(`**Question:** ${question[0]}`, ...question.slice(1))
  const answer = blocksToMarkdown(topic.theory.answer)
  if (topic.theory.answerInline) lines.push(`${topic.theory.answerLabel} ${answer[0]}`, ...answer.slice(1))
  else lines.push(topic.theory.answerLabel, ...answer)
  lines.push(`> **Practise this topic →** [[NUDGE:${topic.theory.nudge}]]`)
  return lines
}

// A fifth section some covers have after the outcomes (TAX-CM 212 and 213): the old and new tax law side by side. It is
// read, so the round trip proves nothing was lost, but no overview field holds it and the course page does not show it
// (EST, 28 Nov 2026): every topic gives the old and new law where they differ.
const LAW_CHANGES = '## Old law and new law at a glance'
const EXAM_FOCUS = '## What to know for the exam'
// The owner's calculations update of 20 Dec 2026: a law note (a flat list, after how the course is assessed and any exam
// section) and a formula sheet (a table, last). The formula sheet is her revision table; the site publishes her formulas
// from their own files (formulas.cjs), so it is parsed and checked here but not published from the cover.
const LAW_NOTE = '## The law in this guide'
const FORMULA_SHEET = '## Formula sheet'

/** T0.md: the cover lines, the outline table, the outcomes, how students are assessed and how to use the guide. */
function parseCover(source, where) {
  assert.ok(!source.includes('\r'), `${where}: carriage returns are not allowed`)
  const lines = source.replace(/\n+$/, '').split('\n')
  const heads = lines.map((line, index) => [line, index]).filter(([line]) => line.startsWith('## '))
  const sections = ['## Course outline', '## Course outcomes', '## How you are assessed', '## How to use this guide']
  const law = heads[2]?.[0] === LAW_CHANGES
  const mapHeading = '## How this guide follows your official course outline'
  const mapped = heads.some(([line]) => line === mapHeading)
  const exam = heads.some(([line]) => line === EXAM_FOCUS)
  const noted = heads.some(([line]) => line === LAW_NOTE)
  const formulas = heads.some(([line]) => line === FORMULA_SHEET)
  const expected = [sections[0], ...(mapped ? [mapHeading] : []), sections[1], ...(law ? [LAW_CHANGES] : []), sections[2],
    ...(exam ? [EXAM_FOCUS] : []), ...(noted ? [LAW_NOTE] : []), sections[3], ...(formulas ? [FORMULA_SHEET] : [])]
  assert.deepEqual(heads.map(([line]) => line), expected, `${where}: the four sections and optional law, exam and formula sections`)
  const at = name => heads.findIndex(([line]) => line === name)
  const between = name => lines.slice(heads[at(name)][1] + 1, at(name) + 1 < heads.length ? heads[at(name) + 1][1] : undefined)
  const cover = lines.slice(0, heads[0][1]).filter(line => line.trim())
  assert.ok(/^# .+ Study Guide by CampusIntell$/.test(cover[0]), `${where}: the title line`)
  const outline = parseBlocks(between(sections[0]), `${where} outline`)
  // FIN-CM313's outline of 20 Dec 2026 ends with a paragraph on the order of its topics (outlineNote), which the site does
  // not publish, as it does not publish the outline.
  assert.ok(outline[0]?.type === 'table' && (outline.length === 1 || (outline.length === 2 && outline[1].type === 'paragraph')),
    `${where}: the outline is one table, and an optional paragraph`)
  const outcomes = parseBlocks(between(sections[1]), `${where} outcomes`)
  assert.ok(outcomes.length === 2 && outcomes[0].type === 'paragraph' && outcomes[1].type === 'list',
    `${where}: an outcomes line and a numbered list`)
  const lawChanges = law ? parseBlocks(between(LAW_CHANGES), `${where} old and new law`) : null
  assert.ok(!law || (lawChanges.length === 2 && lawChanges[0].type === 'paragraph' && lawChanges[1].type === 'table'),
    `${where}: the old and new law are a paragraph and a table`)
  const assessed = parseBlocks(between(sections[2]), `${where} assessed`)
  assert.ok(assessed.length === 1 && assessed[0].type === 'list' && !assessed[0].ordered, `${where}: assessment is a list`)
  const examFocus = exam ? parseBlocks(between(EXAM_FOCUS), `${where} exam focus`) : null
  assert.ok(!exam || (examFocus.length === 1 || (examFocus.length === 2 && examFocus[0].type === 'paragraph'))
    && examFocus.at(-1).type === 'list'
    && examFocus.at(-1).items.every(item => !item.blocks), `${where}: exam focus is an optional paragraph and one flat list`)
  const lawNote = noted ? parseBlocks(between(LAW_NOTE), `${where} law note`) : null
  assert.ok(!noted || (lawNote.length === 1 && lawNote[0].type === 'list' && !lawNote[0].ordered), `${where}: the law note is one list`)
  const howTo = parseBlocks(between(sections[3]), `${where} how to use`)
  assert.ok(howTo.length === 1 && howTo[0].type === 'list', `${where}: how to use is a list`)
  const formulaSheet = formulas ? parseBlocks(between(FORMULA_SHEET), `${where} formula sheet`) : null
  assert.ok(!formulas || (formulaSheet.length === 1 && formulaSheet[0].type === 'table'), `${where}: the formula sheet is one table`)
  for (const list of [outcomes[1], assessed[0], howTo[0], ...(lawNote ? [lawNote[0]] : [])]) {
    assert.ok(list.items.every(item => !item.blocks), `${where}: flat lists only`)
  }
  const outlineMap = mapped ? parseBlocks(between(mapHeading), `${where} outline map`) : null
  assert.ok(!mapped || (outlineMap.length === 2 && outlineMap[0].type === 'paragraph' && outlineMap[1].type === 'table'), `${where}: official outline map`)
  return { cover, outline: outline[0], ...(outline[1] ? { outlineNote: outline[1].text } : {}), ...(outlineMap ? { outlineMap } : {}),
    ...(!outcomes[1].ordered ? { unorderedOutcomes: true } : {}), outcomesIntro: outcomes[0].text, outcomes: outcomes[1].items.map(item => item.text),
    ...(lawChanges ? { lawChanges } : {}), ...(examFocus ? { examFocus } : {}), assessment: assessed[0].items.map(item => item.text),
    ...(lawNote ? { lawNote: lawNote[0].items.map(item => item.text) } : {}),
    howToUse: howTo[0].items.map(item => item.text), ...(formulaSheet ? { formulaSheet: formulaSheet[0] } : {}) }
}

function coverToMarkdown(cover) {
  return [...cover.cover, '## Course outline', ...blocksToMarkdown([cover.outline]),
    ...(cover.outlineNote ? [inlineToMarkdown(cover.outlineNote)] : []),
    ...(cover.outlineMap ? ['## How this guide follows your official course outline', ...blocksToMarkdown(cover.outlineMap)] : []), '## Course outcomes',
    inlineToMarkdown(cover.outcomesIntro), ...cover.outcomes.map((text, index) => `${cover.unorderedOutcomes ? '-' : `${index + 1}.`} ${inlineToMarkdown(text)}`),
    ...(cover.lawChanges ? [LAW_CHANGES, ...blocksToMarkdown(cover.lawChanges)] : []),
    '## How you are assessed', ...cover.assessment.map(text => `- ${inlineToMarkdown(text)}`),
    ...(cover.examFocus ? [EXAM_FOCUS, ...blocksToMarkdown(cover.examFocus)] : []),
    ...(cover.lawNote ? [LAW_NOTE, ...cover.lawNote.map(text => `- ${inlineToMarkdown(text)}`)] : []),
    '## How to use this guide', ...cover.howToUse.map(text => `- ${inlineToMarkdown(text)}`),
    ...(cover.formulaSheet ? [FORMULA_SHEET, ...blocksToMarkdown([cover.formulaSheet])] : [])]
}

/** Text with its escapes resolved (`escapes`, a global pattern whose group 1 is the escaped character) and each code span
 *  written as the plain text it is read as: its backticks gone, nothing inside resolved. */
function plainOutsideCode(text, escapes) {
  const points = Array.from(text)
  let out = '', plain = ''
  for (let index = 0; index < points.length; index++) {
    if (points[index] === '\\' && index + 1 < points.length) { plain += points[index] + points[index + 1]; index++; continue }
    if (points[index] !== '`') { plain += points[index]; continue }
    const span = codeSpan(points, index, 'normalise')
    out += plain.replace(escapes, '$1') + span.text.join('')
    plain = ''
    index = span.next - 1
  }
  return out + plain.replace(escapes, '$1')
}

/** Source lines as the round trip compares them: no blank lines, no trailing spaces, escapes resolved, code spans as
 *  plain text, two spaces per list level. */
function normalizedSource(source) {
  const out = []
  let indents = []
  let fenced = false
  for (const raw of source.split('\n')) {
    const line = raw.replace(/\s+$/, '')
    if (line.trim().startsWith('```')) { fenced = !fenced; out.push('```'); continue }
    if (fenced) { out.push(raw); continue }
    if (!line.trim()) continue
    const indent = indentOf(line)
    let text = line.trim()
    if (text.startsWith('|')) {
      // Cells are compared trimmed and separators as ---, like the writer.
      const cells = tableCells(text, 'normalise')
      text = cells.every(cell => /^:?-{3,}:?$/.test(cell)) ? `| ${cells.map(() => '---').join(' | ')} |`
        : `| ${cells.map(cell => plainOutsideCode(cell, /\\([\\*_`[\]#>\-+.!()])/g)).join(' | ')} |`
      out.push(text); continue
    }
    // A quoted formula is written back as the plain line it is read as; a lesson heading as the plain title it is stored as.
    if (indent === 0 && QUOTED_LINE.test(text) && !NUDGE_LINE.test(text)) text = text.slice(2)
    // A note after "Must know" is the first line under it.
    if (indent === 0 && mustKnowNote(text)) {
      out.push('**Must know**')
      text = text.slice(mustKnowNote(text).length)
    }
    const lesson = /^### Lesson (\d+\.\d+): (.+)$/.exec(text)
    if (lesson) text = `### Lesson ${lesson[1]}: ${plainInline(parseInline(lesson[2], 'normalise'))}`
    else text = plainOutsideCode(text, /\\([\\*_|`[\]#>\-+.!()])/g)
    while (indents.length && indents[indents.length - 1] > indent) indents.pop()
    if (indent > 0 && (indents.length === 0 || indents[indents.length - 1] < indent)) indents.push(indent)
    const depth = indent === 0 ? 0 : indents.length
    if (indent === 0) indents = []
    out.push('  '.repeat(depth) + text)
  }
  return out
}

/** The same normalisation for written-out lines (escapes are not written, list levels are already two spaces). */
const normalizedWritten = lines => lines.map(line => line.replace(/\s+$/, ''))

module.exports = { ANSWER_LABELS, FORMULA_SHEET, LAW_NOTE, blocksToMarkdown, blocksToPlain, coverToMarkdown, inlineToMarkdown, normalizedSource,
  normalizedWritten, parseBlocks, parseCover, parseInline, parseTopic, plainInline, topicToMarkdown }
