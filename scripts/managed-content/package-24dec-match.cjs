// scripts/managed-content/package-24dec-match.cjs — Which live question each question of her package is, and which of her
// changes the site takes. Pure functions over text; nothing is read or written here.
//   - A question is found by its text. An id is never enough: one that names another question on the site stops the build,
//     unless the course's `renumbered` map says which live question it is.
//   - A field changes only where her CHANGES.json records the change: her record, applied to the live text, gives exactly her
//     text. Every other difference stays as the site has it and is listed.
//   - Nothing leaves the site: a live question her file does not have is kept and listed.
const assert = require('node:assert/strict')

const PLACEHOLDER = /^LIVE-(?:ROW-|Q)\d+$/
const norm = text => String(text ?? '').normalize('NFC').replace(/\s+/g, ' ').trim()
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

/** Whether a record's id names `id`: alone, in a list, or in a range such as "TAX313-001 to TAX313-200". */
function namesId(recordId, id) {
  const text = String(recordId ?? '')
  // Most records name another question: only a text with the id in it, or a range, is read further.
  if (!text.includes(id) && !text.includes(' to ')) return false
  if (new RegExp(`(?<![A-Za-z0-9-])${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9-])`).test(text)) return true
  const own = /^(.*?)(\d+)$/.exec(id)
  if (!own) return false
  return [...text.matchAll(/([A-Z][A-Za-z0-9-]*?)(\d+) to (?:([A-Z][A-Za-z0-9-]*?))?(\d+)(?![A-Za-z0-9-])/g)].some(([, prefix, from, other, to]) =>
    prefix === own[1] && (other === undefined || other === prefix) && Number(own[2]) >= Number(from) && Number(own[2]) <= Number(to))
}

/** The changes she records for one id, each an old and a new text; a record of several fields gives one of each. Some records
 *  hold their fields as JSON text, and a topic can have its number in front. */
function recordsFor(changes, id) {
  return changes.filter(change => namesId(change.id, id)).flatMap(change => {
    const pairs = (from, to) => {
      if ([from, to].every(text => typeof text === 'string' && text.startsWith('{"'))) return pairs(JSON.parse(from), JSON.parse(to))
      if (change.what_changed === 'topic' && typeof from === 'string') from = from.replace(/^\d+\. /, '')
      if (typeof from === 'string' && typeof to === 'string') return [{ from: norm(from), to: norm(to) }]
      if (from && to && typeof from === 'object' && typeof to === 'object') return Object.keys(to).flatMap(key => pairs(from[key] ?? '', to[key]))
      return []
    }
    return pairs(change.old, change.new)
  }).filter(({ from, to }) => from !== to)
}

/** Whether her records turn `live` into `hers`, exactly. `plain` reads a record's text as the site stores that text. */
function isRecorded(live, hers, records, plain = text => text) {
  const target = norm(hers)
  if (records.some(({ from, to }) => norm(plain(from)) === norm(live) && norm(plain(to)) === target)) return true
  // One after another as she lists them, or the longest first: a short record's text can stand inside a longer one's.
  return [records, [...records].sort((a, b) => b.from.length - a.from.length)].some(rows => applied(live, target, rows, plain) === target)
}
function applied(live, target, records, plain) {
  let text = norm(live)
  for (const record of records) {
    const from = norm(plain(record.from)), to = norm(plain(record.to))
    // A record of another field (an option the explanation quotes) is no part of this one: its new text is not in hers.
    if (from && target.includes(to) && text.split(from).length === 2) text = text.replace(from, () => to)
    if (record.from === "sentence(s) starting with lower-case 'a'" && record.to === "capital 'A'") text = text.replace(/(?<=[.!?] )a(?= )/g, 'A')
  }
  return norm(text)
}

/** Whether her records say the options of `id` were put in another order, `from` and `to` being the letters of the one answer:
 *  "answer A" to "answer B (same correct option text)", or the answer's letter and the text of every option that moved. */
function isReordered(changes, id, from, to, options, reordered) {
  const letter = index => 'ABCDEFGH'[index], own = changes.filter(change => namesId(change.id, id))
  const said = (field, old, next) => own.some(change => change.what_changed === field && norm(change.old) === norm(old) && norm(change.new) === norm(next))
  return own.some(change => change.old === `answer ${letter(from)}` && change.new === `answer ${letter(to)} (same correct option text)`)
    || (Boolean(options) && said('answer', letter(from), letter(to))
      && options.every((text, index) => norm(text) === norm(reordered[index]) || said(`option ${letter(index)}`, text, reordered[index])))
}

const optionSet = payload => [...payload.options].map(norm).sort()

/** The live question each of hers is: `live` and `hers` are {id, payload}. Refuses any doubt. */
function matchQuestions({ code, live, hers, changes, renumbered = {} }) {
  const byId = new Map(live.map(row => [row.id, row]))
  assert.equal(byId.size, live.length, `${code}: one id a live question`)
  assert.equal(new Set(hers.map(row => row.id)).size, hers.length, `${code}: one id a question of hers`)
  const taken = new Map(), matched = [], added = []
  const free = rows => rows.filter(row => !taken.has(row.id))
  const byPrompt = new Map()
  for (const row of live) byPrompt.set(norm(row.payload.prompt), [...(byPrompt.get(norm(row.payload.prompt)) ?? []), row])
  // Those with no record first: where two live questions have one text, a question she leaves alone is the one it always was.
  for (const row of [...hers].sort((a, b) => Number(recordsFor(changes, a.id).length > 0) - Number(recordsFor(changes, b.id).length > 0))) {
    const where = `${code} ${row.id}`, placeholder = PLACEHOLDER.test(row.id), own = byId.get(row.id)
    const prompt = norm(row.payload.prompt), options = optionSet(row.payload)
    const alike = byPrompt.get(prompt) ?? []
    const written = alike.filter(other => same(optionSet(other.payload), options))
    const records = recordsFor(changes, row.id)
    // A question of the site's that already reads as hers now does, and is another of hers: not this one, which she changed.
    const exact = placeholder && records.length && !free(written).length ? [] : written
    // A record can quote part of a long question: then it is the one her records turn into hers.
    const quoted = [...new Set(records.flatMap(({ from }) => byPrompt.get(from) ?? []))]
    const reworded = quoted.length || !placeholder || alike.length ? quoted : live.filter(other => isRecorded(other.payload.prompt, row.payload.prompt, records))
    // Two questions with one text: the one whose every difference from hers she records.
    const only = rows => {
      if (rows.length === 1 && !(placeholder && quoted.length)) return rows
      const said = rows.filter(other => !takeChanges({ hers: row, live: other }, changes).listed.some(entry => entry.field !== 'topic'))
      return said.length ? said : rows
    }
    let found = null, how = null
    if (renumbered[row.id]) { found = byId.get(renumbered[row.id]); how = 'renumbered'; assert.ok(found, `${where}: ${renumbered[row.id]} is on the site`) }
    else if (exact.length) {
      // The same question twice on the site: only her own id, or the one not taken yet, says which.
      const rows = exact.length > 1 && exact.includes(own) ? [own] : free(exact)
      assert.equal(rows.length, 1, `${where}: ${exact.length} live questions have this text and these options (${exact.map(other => other.id).join(', ')})`)
      found = rows[0]; how = 'text and options'
    } else if ((placeholder || alike.includes(own)) && alike.length) {
      const rows = alike.includes(own) ? [own] : only(free([...new Set([...alike, ...quoted])]))
      assert.equal(rows.length, 1, `${where}: several live questions have this text (${rows.map(other => other.id).join(', ')})`)
      found = rows[0]; how = 'text'
    } else if ((placeholder || reworded.includes(own)) && reworded.length) {
      const rows = reworded.includes(own) ? [own] : only(reworded)
      assert.equal(rows.length, 1, `${where}: her old text is on several live questions (${rows.map(other => other.id).join(', ')})`)
      found = rows[0]; how = 'her old text'
    } else if (own) {
      // Her id is on the site and the text is not. The same options and explanation make it that question, reworded.
      assert.ok(same(optionSet(own.payload), options) || norm(own.payload.explanation) === norm(row.payload.explanation),
        `${where}: this id is another question on the site ("${own.payload.prompt.slice(0, 80)}")`)
      found = own; how = 'its own id, options or explanation'
    }
    assert.ok(found || !placeholder, `${where}: a placeholder for a live question, and no live question has its text`)
    if (!found) { added.push(row); continue }
    assert.ok(placeholder || found.id === row.id || renumbered[row.id] === found.id,
      `${where}: this question is ${found.id} on the site${own ? ', where her id is another question' : ''}; say so in the course's renumbered map`)
    assert.ok(!taken.has(found.id), `${where}: ${found.id} is already ${taken.get(found.id)}`)
    taken.set(found.id, row.id)
    matched.push({ hers: row, live: found, how })
  }
  return { matched, added, missing: free(live) }
}

/** One matched question as the site publishes it next: the live payload with the changes she records. `topics` are moves of
 *  topic the course's notes give (old name to new); `said` tells a change her record describes and does not quote. Returns the fields taken and those listed instead. */
function takeChanges({ hers, live }, changes, { topics = {}, said = () => false } = {}) {
  const records = recordsFor(changes, hers.id), before = live.payload, next = hers.payload
  const taken = [], listed = [], payload = { ...before }
  const decide = (field, from, to, recorded, take) => {
    if (same(from, to) || (typeof from === 'string' && norm(from) === norm(to))) return
    if (recorded || said(`${hers.id} ${field}`)) { take(); taken.push(field) } else listed.push({ id: live.id, herId: hers.id, field, live: from, hers: to })
  }
  decide('question', before.prompt, next.prompt, isRecorded(before.prompt, next.prompt, records), () => { payload.prompt = next.prompt })
  // Options are read in place: the same letters in the same order, each changed text recorded. Another order of the same options
  // is taken only where she records it, and then the answer is the same option under its new letter.
  const reordered = same(optionSet(before), optionSet(next)) && !same(before.options.map(norm), next.options.map(norm))
  if (reordered) {
    const answer = payload => norm(payload.options[payload.correctOption])
    decide('order of the options', before.options, next.options, answer(before) === answer(next)
      && isReordered(changes, hers.id, before.correctOption, next.correctOption, before.options, next.options), () => {
      payload.options = next.options
      payload.correctOption = next.correctOption
    })
  }
  else if (before.options.length !== next.options.length) listed.push({ id: live.id, herId: hers.id, field: 'options', live: before.options, hers: next.options })
  else {
    const options = before.options.map((text, index) => {
      let kept = text
      decide(`option ${'ABCDEFGH'[index]}`, text, next.options[index], isRecorded(text, next.options[index], records), () => { kept = next.options[index] })
      return kept
    })
    payload.options = options
    // The answer marked is the site's. A change of letter is listed: none of these courses records one.
    if (before.correctOption !== next.correctOption) {
      listed.push({ id: live.id, herId: hers.id, field: 'answer', live: before.options[before.correctOption], hers: next.options[next.correctOption] })
    }
  }
  decide('explanation', before.explanation, next.explanation, isRecorded(before.explanation, next.explanation, records), () => { payload.explanation = next.explanation })
  decide('topic', before.section, next.section, topics[before.section] === next.section || isRecorded(before.section, next.section, records),
    () => { payload.section = next.section })
  return { payload: same(payload, before) ? before : payload, taken, listed }
}

module.exports = { PLACEHOLDER, isRecorded, isReordered, matchQuestions, namesId, norm, recordsFor, same, takeChanges }
