// scripts/managed-content/package-24dec-layout.cjs — Her guide files of 24 Dec 2026 in the layout the site's parser reads.
// Some of her files are written out of the site's own pages, so a label or a section stands where the parser does not expect
// it. Each rule below moves layout only: `converted` checks that the words of her file, but for the labels a rule names, are
// the words it returns, in the same order. What the site does not show from a file is returned by name, never dropped
// silently. A layout no rule covers stops the build. The parser itself (study-guides/parse.cjs) is unchanged.
const assert = require('node:assert/strict')
const { blocksToMarkdown, parseBlocks, parseInline, parseTopic, plainInline } = require('./study-guides/parse.cjs')

const NUDGE = /^> \*\*Practise this topic →\*\* \[\[NUDGE:(\d+)\]\]$/
const MUST = '**What you must know:** '
const KNOW = '**What you must know**'
const QUICK = /^### Quick check(?: \(in-text answers\))?$/
// Her labels before a theory answer that the parser reads under another name.
const ANSWER_LABELS = { '**Model answer (outline):**': '*Answer outline:*', '*Worked solution (outline):*': '*Worked solution:*' }
const LABELS = [MUST.trim(), KNOW, '### Theory question', '### Theory practice', '**Question:**', ...Object.entries(ANSWER_LABELS).flat()]
const words = text => LABELS.reduce((rest, label) => rest.replaceAll(label, ' '), text).match(/[\p{L}\p{N}₦%=+−×÷<>]+/gu) ?? []

/** A numbered list written on one line ("1. Define listening. 2. Name the three factors ... 3. Give four strategies ..."), a line
 *  for each number. Each number follows the end of the one before it, once. */
function numberedLines(text, where) {
  const lines = []
  let rest = text
  assert.ok(rest.startsWith('1. '), `${where}: a numbered list`)
  for (let next = 2; ; next++) {
    const parts = rest.split(new RegExp(`(?<=[.?!)"”*]) (?=${next}\\. \\S)`))
    assert.ok(parts.length <= 2, `${where}: number ${next} once`)
    lines.push(parts[0])
    if (parts.length === 1) return lines
    rest = parts[1]
  }
}

// A price or quantity at equilibrium, such as P* or Q*: her files write some without the backslash the parser reads inside bold text.
const STARRED = /(?<![\p{L}\p{N}\\])(?<!(?<!\*)\*)([A-Z])\*(?=[ ;,.)])/gu

/** Her topic file as the parser reads it: {source, rules, theoryPrompt}. `kept` are lessons the site's own text stays for
 *  (package-24dec-config.cjs, siteLessons), by number. `theoryPrompt` is a theory question that closes a topic with no
 *  answer, which the site's page shows apart from the lessons; it is not part of the note. */
function topicLayout(source, where, kept = {}) {
  const lines = source.replace(/\n+$/, '').split('\n'), rules = [], removed = []
  const number = Number(/^## Topic (\d+): /.exec(lines[0])?.[1])
  assert.ok(number > 0, `${where}: the first line names the topic`)
  // Lessons whose text on the site stays, because her file differs from it and records no change.
  for (const [lessonNumber, lesson] of Object.entries(kept)) {
    const at = lines.findIndex(line => line.startsWith(`### Lesson ${lessonNumber}: `)), end = lines.findIndex((line, index) => index > at && line.startsWith('### '))
    assert.ok(at > 0 && end > at && lines[at] === `### Lesson ${lessonNumber}: ${lesson.title}`, `${where}: lesson ${lessonNumber}, whose text on the site stays`)
    const body = ['', '**Must know**', '', ...blocksToMarkdown(lesson.mustKnow), ...(lesson.explainMore ? ['', '**Explain more**', '', ...blocksToMarkdown(lesson.explainMore)] : []), '']
    lines.splice(at + 1, end - at - 1, ...body)
    rules.push(`lesson ${lessonNumber}: the site's text stays`)
  }
  const said = words(lines.join('\n'))
  // The questions of a quick check, all on one line in some of her files.
  const quick = lines.findIndex(line => QUICK.test(line)), listed = quick < 0 ? -1 : lines.findIndex((line, index) => index > quick && line.trim())
  if (listed > 0 && / 2\. \S/.test(lines[listed])) {
    lines.splice(listed, 1, ...numberedLines(lines[listed], `${where} quick check`))
    rules.push('quick check: a line for each question')
  }
  // A heading inside a lesson, which the site shows as a bold line above its part.
  for (const [index, line] of lines.entries()) {
    const heading = /^#### ([^*]+)$/.exec(line)
    if (!heading) continue
    assert.ok(!lines[index - 1].trim() && !lines[index + 1].trim(), `${where}: a heading in a lesson stands alone`)
    lines[index] = `**${heading[1]}**`
    rules.push('a heading in a lesson: a bold line')
  }
  for (const [index, line] of lines.entries()) {
    const starred = line.replace(STARRED, '$1\\*')
    if (/\*\*[^*]*[A-Z]\* /.test(line) && starred !== line) { lines[index] = starred; rules.push('a starred symbol: its backslash') }
  }
  // The label on a line of its own, above the summary.
  const label = lines.findIndex((line, index) => index > 0 && line.trim())
  if (lines[label] === KNOW && !lines.some(line => QUICK.test(line))) {
    const summary = lines.findIndex((line, index) => index > label && line.trim())
    assert.ok(!/^(?:[-|>#`*]|\d+\.)/.test(lines[summary]), `${where}: a sentence under "What you must know"`)
    lines.splice(label, summary - label + 1, MUST + lines[summary])
    rules.push('what you must know: on the line of its text')
  }
  // The summary under the title, without its label.
  const first = lines.findIndex((line, index) => index > 0 && line.trim())
  const lesson = lines.findIndex(line => line.startsWith('### '))
  if (!lines.slice(1, lesson).some(line => line.startsWith(MUST) || line === KNOW)) {
    assert.ok(first > 0 && first < lesson && !/^(?:[-|>#`*]|\d+\.)/.test(lines[first]), `${where}: a summary under the title`)
    lines[first] = MUST + lines[first]
    rules.push('what you must know: labelled')
  }
  // The practice link after the last section: the site draws its own button, from the topic's practice questions.
  const last = lines.length - 1, nudge = NUDGE.exec(lines[last])
  assert.ok(!nudge || Number(nudge[1]) === number, `${where}: this topic's practice link`)
  const theory = lines.findIndex(line => line === '### Theory practice'), prompt = lines.findIndex(line => line === '### Theory question')
  let theoryPrompt = null
  if (prompt >= 0) {
    assert.ok(theory < 0 && lines.slice(prompt + 1).every(line => !line.startsWith('### ')), `${where}: the theory question closes the topic`)
    theoryPrompt = lines.slice(prompt + 1, nudge ? last : undefined).join('\n').trim()
    assert.ok(theoryPrompt, `${where}: a theory question`)
    removed.push(...lines.splice(prompt))
    rules.push('theory question: read apart from the lessons')
  } else if (nudge && theory < 0 && quick < 0) {
    removed.push(...lines.splice(last))
    rules.push('practice link: the site draws its own')
  }
  if (theory >= 0) {
    for (let index = theory; index < lines.length; index++) {
      const label = Object.keys(ANSWER_LABELS).find(text => lines[index].startsWith(`${text} `) || lines[index] === text)
      if (!label) continue
      lines[index] = ANSWER_LABELS[label] + lines[index].slice(label.length)
      rules.push('theory answer: its label')
      break
    }
  }
  const converted = `${lines.join('\n')}\n`
  assert.deepEqual([...words(converted), ...words(removed.join('\n'))], said, `${where}: the layout changes no word`)
  return { source: converted, rules, theoryPrompt }
}

/** A topic that closes with a quick check, as the site holds the three GST guides that do (format 'sections',
 *  handoff-8dec-parse.cjs): the summary and points under the title, the lessons by their titles, and the quick check. Where a
 *  one-minute recap follows the quick check (GST212), it closes the topic and the quick check is the section before it. */
function parseSectioned(source, where) {
  const lines = source.trimEnd().split('\n'), [, digits, title] = /^## Topic ([1-9]\d*): (.+)$/.exec(lines[0]), number = Number(digits)
  assert.ok(NUDGE.exec(lines.pop())?.[1] === digits, `${where}: closes with this topic's practice link`)
  const heads = lines.map((line, index) => [line, index]).filter(([line]) => line.startsWith('### '))
  const blocks = (from, to, name) => parseBlocks(lines.slice(from, to), `${where} ${name}`, { writtenNumbers: true })
  const opening = lines.slice(1, heads[0][1]), at = opening.findIndex(line => line.trim())
  assert.ok(opening[at] === KNOW || opening[at].startsWith(MUST), `${where}: "What you must know" comes first`)
  const introMore = parseBlocks(opening[at] === KNOW ? opening.slice(at + 1) : [opening[at].slice(MUST.length), ...opening.slice(at + 1)],
    `${where} what you must know`, { writtenNumbers: true })
  const mustKnow = introMore[0].type === 'list' ? introMore[0].items[0].text : introMore[0].type === 'paragraph' ? introMore[0].text : null
  assert.ok(mustKnow, `${where}: a first sentence`)
  const parts = heads.map(([line, start], index) => {
    const end = heads[index + 1]?.[1] ?? lines.length, name = line.slice(4), lesson = /^Lesson (\d+\.\d+): (.+)$/.exec(name)
    if (!lesson) return { title: name, mustKnow: blocks(start + 1, end, name) }
    const must = lines.findIndex((other, row) => row > start && other.trim()), more = lines.findIndex((other, row) => row > start && row < end && other === '**Explain more**')
    assert.equal(lines[must], '**Must know**', `${where} ${name}: starts with "Must know"`)
    return { number: lesson[1], title: plainInline(parseInline(lesson[2], where)), mustKnow: blocks(must + 1, more < 0 ? end : more, name),
      ...(more < 0 ? {} : { explainMore: blocks(more + 1, end, `${name} explain more`) }) }
  })
  const lessons = parts.filter(part => part.number), closing = parts.slice(lessons.length)
  assert.ok(lessons.length > 0 && parts.slice(0, lessons.length).every((part, index) => part.number === `${number}.${index + 1}`), `${where}: its lessons, in order, first`)
  assert.ok(QUICK.test(`### ${closing[0]?.title}`) && (closing.length === 1 || (closing.length === 2 && closing[1].title === 'One-minute recap'))
    && parts.every(part => part.mustKnow.length > 0), `${where}: closes with a quick check, and at most a one-minute recap`)
  const [quick, recap = quick] = closing
  assert.ok(quick.mustKnow.length === 1 && quick.mustKnow[0].ordered && quick.mustKnow[0].items.length > 1, `${where}: the quick check is a numbered list`)
  if (recap !== quick) lessons.push({ number: `${number}.${lessons.length + 1}`, ...quick })
  return { number, title: plainInline(parseInline(title, where)), format: 'sections', mustKnow, introMore, lessons, recap: recap.mustKnow, recapTitle: recap.title }
}

/** Her topic, parsed: study-guides/parse.cjs's topic, with the rules it needed. */
function readTopic(source, where, kept) {
  const layout = topicLayout(source, where, kept)
  const parse = layout.source.split('\n').some(line => QUICK.test(line)) ? parseSectioned : parseTopic
  return { ...parse(layout.source, where), rules: layout.rules, ...(layout.theoryPrompt ? { theoryPrompt: layout.theoryPrompt } : {}) }
}

const NOT_SHOWN = ['How to use this guide', 'About this guide']
const HEADINGS = { 'Course outline': 'outline', Topics: 'outline', 'Course outcomes': 'outcomes', 'How you are assessed': 'assessment',
  "How you're assessed": 'assessment', 'About this course': 'about', 'The law in this guide': 'law', 'Formula sheet': 'formulas' }
/** The items of a list, a nested list's items after the item they stand under. */
const flat = list => list.items.flatMap(item => [plainInline(item.text), ...(item.blocks ?? []).flatMap(block =>
  block.type === 'list' ? flat(block) : [plainInline(block.text)])])

// The site's pages do not mention the guide: the change approved in study-guides.cjs ("Every topic in this guide is examinable"
// reads "Every topic is examinable"), and the same one in two lines of the 100 Level home pages.
const GUIDE_WORDS = [['Every topic in this guide is examinable', 'Every topic is examinable'],
  ['Most worked calculations in this guide are in Topics', 'Most worked calculations are in Topics'],
  ['outline lists 8 topics. This guide covers them in the official order', 'outline lists 8 topics. They are covered in the official order']]

/** Her home page as the overview's fields: {titles, body, outcomes, assessment, law, notShown}. `titles` are the topics it lists. The
 *  text above "How you are assessed" is, on the site, her line about the exam, or her line about the course where she has one. */
function readHome(source, where) {
  const lines = source.replace(/\n+$/, '').replaceAll('’', "'").split('\n')
    // Two of her files have these sections one level down, under "About this course".
    .map(line => line.startsWith('### ') && HEADINGS[line.slice(4)] ? line.slice(1) : line)
  const cover = lines.slice(0, lines.findIndex(line => line.startsWith('## '))).filter(line => line.trim())
  assert.ok(/^# .+ Study Guide by CampusIntell$/.test(cover[0] ?? ''), `${where}: the title line`)
  const parts = new Map(), notShown = []
  for (const [index, line] of lines.entries()) {
    if (!line.startsWith('## ')) continue
    const heading = line.slice(3), end = lines.findIndex((other, at) => at > index && other.startsWith('## '))
    if (NOT_SHOWN.includes(heading)) { notShown.push(heading); continue }
    const name = HEADINGS[heading]
    assert.ok(name && !parts.has(name), `${where} "${heading}": a section of a home page, once`)
    parts.set(name, parseBlocks(lines.slice(index + 1, end < 0 ? undefined : end), `${where} ${heading}`))
  }
  const [outline] = parts.get('outline') ?? [], outcomes = (parts.get('outcomes') ?? []).filter(block => block.type === 'list')
  // GST111's outcomes close with a paragraph on the course's content and its former code, which no overview has a place for.
  if (parts.get('outcomes')?.at(-1).type === 'paragraph' && parts.get('outcomes')[0].type === 'list') notShown.push('the paragraph under the course outcomes')
  // ECO101's outline closes with a sentence on the guide's own topic numbers.
  if (parts.get('outline')?.length === 2 && outline.type === 'table' && parts.get('outline')[1].type === 'paragraph') notShown.push('the sentence under the course outline')
  const titles = outline?.type === 'table' ? outline.rows.map(row => plainInline(row[1])) : outline?.type === 'list' ? flat(outline) : null
  assert.ok(titles && (parts.get('outline').length === 1 || notShown.includes('the sentence under the course outline')) && outcomes.length === 1 && parts.get('outcomes').length <= 2, `${where}: its topics and its outcomes`)
  const assessed = parts.get('assessment') ?? []
  const about = parts.get('about')
  assert.ok((assessed.length === 1 && assessed[0].type === 'list') || (about && !parts.has('assessment')), `${where}: how students are assessed is a list`)
  const items = (assessed.length ? flat(assessed[0]) : []).map(item => GUIDE_WORDS.reduce((text, [from, to]) => text.replace(from, () => to), item))
  assert.ok(!about || (about.length === 1 && about[0].type === 'paragraph'), `${where}: one line about the course`)
  const exam = items.filter(item => /^The exam can (?:come as|be) multiple choice/.test(item))
  assert.ok(about ? exam.length <= 1 : exam.length === 1, `${where}: one line about the exam`)
  const body = about ? plainInline(about[0].text) : exam[0], assessment = items.filter(item => item !== body)
  assert.ok([body, ...assessment].every(item => !/\bguide\b/i.test(item)), `${where}: a line about the exam mentions the guide`)
  const law = (parts.get('law') ?? []).flatMap(block => block.type === 'list' ? flat(block) : [plainInline(block.text)])
  return { titles, body, outcomes: flat(outcomes[0]), ...(assessment.length ? { assessment } : {}), ...(law.length ? { law } : {}), notShown }
}

module.exports = { numberedLines, readHome, readTopic, topicLayout, words }
