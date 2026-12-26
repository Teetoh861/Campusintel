// scripts/managed-content/package-24dec-layout.cjs — Her guide files of 24 Dec 2026 in the layout the site's parser reads.
// Some of her files are written out of the site's own pages, so a label or a section stands where the parser does not expect
// it. Each rule below moves layout only: `converted` checks that the words of her file, but for the labels a rule names, are
// the words it returns, in the same order. What the site does not show from a file is returned by name, never dropped
// silently. A layout no rule covers stops the build. The parser itself (study-guides/parse.cjs) is unchanged.
const assert = require('node:assert/strict')
const { parseBlocks, parseTopic, plainInline } = require('./study-guides/parse.cjs')

const NUDGE = /^> \*\*Practise this topic →\*\* \[\[NUDGE:(\d+)\]\]$/
const MUST = '**What you must know:** '
// Her labels before a theory answer that the parser reads under another name.
const ANSWER_LABELS = { '**Model answer (outline):**': '*Answer outline:*', '*Worked solution (outline):*': '*Worked solution:*' }
const LABELS = [MUST.trim(), '### Theory question', '### Theory practice', '**Question:**', ...Object.entries(ANSWER_LABELS).flat()]
const words = text => LABELS.reduce((rest, label) => rest.replaceAll(label, ' '), text).match(/[\p{L}\p{N}₦%=+−×÷<>]+/gu) ?? []

/** Her topic file as the parser reads it: {source, rules, theoryPrompt}. `theoryPrompt` is a theory question that closes a topic with no
 *  answer, which the site's page shows apart from the lessons; it is not part of the note. */
function topicLayout(source, where) {
  const lines = source.replace(/\n+$/, '').split('\n'), rules = [], removed = []
  const number = Number(/^## Topic (\d+): /.exec(lines[0])?.[1])
  assert.ok(number > 0, `${where}: the first line names the topic`)
  // The summary under the title, without its label.
  const first = lines.findIndex((line, index) => index > 0 && line.trim())
  const lesson = lines.findIndex(line => line.startsWith('### '))
  if (!lines.slice(1, lesson).some(line => line.startsWith(MUST))) {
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
  } else if (nudge && theory < 0) {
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
  assert.deepEqual([...words(converted), ...words(removed.join('\n'))], words(source), `${where}: the layout changes no word`)
  return { source: converted, rules, theoryPrompt }
}

/** Her topic, parsed: study-guides/parse.cjs's topic, with the rules it needed. */
function readTopic(source, where) {
  const layout = topicLayout(source, where)
  return { ...parseTopic(layout.source, where), rules: layout.rules, ...(layout.theoryPrompt ? { theoryPrompt: layout.theoryPrompt } : {}) }
}

const NOT_SHOWN = ['How to use this guide', 'About this guide']
const HEADINGS = { 'Course outline': 'outline', Topics: 'outline', 'Course outcomes': 'outcomes', 'How you are assessed': 'assessment',
  "How you're assessed": 'assessment', 'About this course': 'about', 'The law in this guide': 'law', 'Formula sheet': 'formulas' }
/** The items of a list, a nested list's items after the item they stand under. */
const flat = list => list.items.flatMap(item => [plainInline(item.text), ...(item.blocks ?? []).flatMap(block =>
  block.type === 'list' ? flat(block) : [plainInline(block.text)])])

/** Her home page as the overview's fields: {titles, body, outcomes, assessment, law, notShown}. `titles` are the topics it lists. The
 *  text above "How you are assessed" is, on the site, her line about the exam. The site's pages do not mention the guide, so
 *  "Every topic in this guide is examinable" reads "Every topic is examinable" (the change approved in study-guides.cjs). */
function readHome(source, where) {
  const lines = source.replace(/\n+$/, '').replaceAll('’', "'").split('\n')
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
  const titles = outline?.type === 'table' ? outline.rows.map(row => plainInline(row[1])) : outline?.type === 'list' ? flat(outline) : null
  assert.ok(titles && parts.get('outline').length === 1 && outcomes.length === 1 && parts.get('outcomes').length <= 2, `${where}: its topics and its outcomes`)
  const assessed = parts.get('assessment') ?? []
  assert.ok(assessed.length === 1 && assessed[0].type === 'list', `${where}: how students are assessed is a list`)
  const items = flat(assessed[0]).map(item => item.replace('Every topic in this guide is examinable', 'Every topic is examinable'))
  const about = parts.get('about')
  assert.ok(!about || (about.length === 1 && about[0].type === 'paragraph'), `${where}: one line about the course`)
  const exam = items.filter(item => /^The exam can (?:come as|be) multiple choice/.test(item))
  assert.ok(about ? exam.length === 0 : exam.length === 1, `${where}: one line about the exam`)
  const body = about ? plainInline(about[0].text) : exam[0], assessment = items.filter(item => item !== body)
  assert.ok(assessment.length > 0 && [body, ...assessment].every(item => !/\bguide\b/i.test(item)), `${where}: a line about the exam mentions the guide`)
  const law = (parts.get('law') ?? []).flatMap(block => block.type === 'list' ? flat(block) : [plainInline(block.text)])
  return { titles, body, outcomes: flat(outcomes[0]), assessment, ...(law.length ? { law } : {}), notShown }
}

module.exports = { readHome, readTopic, topicLayout, words }
