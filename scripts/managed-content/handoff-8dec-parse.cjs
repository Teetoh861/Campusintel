// The GST files use headings and quick checks, with no authored lesson numbers.
const assert = require('node:assert/strict')

/** Parse every section without rewriting or inventing study text. */
function parseGstTopic(source, where) {
  const { parseBlocks, blocksToPlain, parseInline, plainInline } = require('./study-guides/parse.cjs')
  assert.ok(!source.includes('\r'), `${where}: carriage returns`)
  const lines = source.trimEnd().split('\n')
  const match = /^## Topic ([1-9]\d*): (.+)$/.exec(lines[0])
  assert.ok(match, `${where}: topic heading`)
  const number = Number(match[1]), title = match[2]
  assert.ok(parseInline(title, where).every(span => !span.bold && !span.italic), `${where}: plain topic title`)
  const nudge = lines.pop()
  assert.equal(nudge, `> **Practise this topic →** [[NUDGE:${number}]]`, `${where}: practice topic`)
  const heads = lines.map((line, index) => [line, index]).filter(([line]) => line.startsWith('### '))
  assert.equal(heads[0][0], '### Must know')
  assert.match(heads.at(-1)[0], /^### Quick check(?: \(in-text answers\))?$/)
  assert.ok(lines.slice(1, heads[0][1]).every(line => line === ''), `${where}: no ignored preface`)
  const sections = heads.map(([line, at], index) => ({ title: line.slice(4),
    blocks: parseBlocks(lines.slice(at + 1, heads[index + 1]?.[1]), `${where} ${line}`, { writtenNumbers: true }) }))
  assert.ok(sections.length >= 3)
  const first = sections[0].blocks[0]
  const summary = first.type === 'list' ? first.items[0].text : first.type === 'paragraph' ? first.text : null
  assert.ok(summary, `${where}: first study sentence`)
  return { number, title, format: 'sections', mustKnow: summary, introMore: sections[0].blocks,
    lessons: sections.slice(1, -1).map((section, index) => ({ number: `${number}.${index + 1}`,
      title: plainInline(parseInline(section.title, where)), mustKnow: section.blocks })),
    recap: sections.at(-1).blocks, recapTitle: sections.at(-1).title, sections, theory: { nudge: number },
    body: blocksToPlain(sections[0].blocks).join('\n') }
}

function gstTopicToMarkdown(topic) {
  const { blocksToMarkdown } = require('./study-guides/parse.cjs')
  return [`## Topic ${topic.number}: ${topic.title}`, '### Must know', ...blocksToMarkdown(topic.introMore),
    ...topic.sections.slice(1).flatMap(section => [`### ${section.title}`, ...blocksToMarkdown(section.blocks)]),
    `> **Practise this topic →** [[NUDGE:${topic.number}]]`]
}
module.exports = { parseGstTopic, gstTopicToMarkdown }
