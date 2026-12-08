// lib/material-email.test.cjs — The specific material request email: the course, the kind and the details, on the same
// address and email handoff as before; the general request and Send materials emails stay exactly as they were.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const {
  MATERIAL_EMAIL, MATERIAL_DETAILS_MAX, MATERIAL_KINDS, buildMaterialRequestEmailUrl, buildMaterialShareEmailUrl,
  buildSpecificMaterialRequestEmailUrl, materialDetails, materialRequestProblem,
} = require('./material-email.ts')

const ACC101 = { name: 'ACC101', context: 'ACC101 — Introduction to Financial Accounting I' }
const ask = (kind, details = '', course = ACC101) => buildSpecificMaterialRequestEmailUrl({ course, kind, details })
/** A mailto link as its address, subject and body, each decoded once. */
function parts(url) {
  const match = /^mailto:([^?]+)\?subject=([^&]*)&body=([^&]*)$/.exec(url)
  assert.ok(match, url)
  return { to: match[1], subject: decodeURIComponent(match[2]), body: decodeURIComponent(match[3]) }
}

test('owner example: the email names the course, the kind and the details, on the same address', () => {
  assert.equal(MATERIAL_EMAIL, 'campusintell@gmail.com')
  assert.deepEqual(parts(ask('past-questions', '2023 exam')), {
    to: 'campusintell@gmail.com',
    subject: 'ACC101 — past questions request',
    body: 'Hi, I’d like to request past questions for ACC101 — Introduction to Financial Accounting I. Details: 2023 exam.',
  })
})

test('the four kinds, in order, and how each email names them', () => {
  assert.deepEqual(MATERIAL_KINDS.map(({ label }) => label),
    ['Past questions', 'Lecture notes or slides', 'Textbook', 'Something else'])
  assert.deepEqual(MATERIAL_KINDS.map(({ id }) => [parts(ask(id)).subject, parts(ask(id)).body]), [
    ['ACC101 — past questions request', 'Hi, I’d like to request past questions for ACC101 — Introduction to Financial Accounting I.'],
    ['ACC101 — lecture notes or slides request', 'Hi, I’d like to request lecture notes or slides for ACC101 — Introduction to Financial Accounting I.'],
    ['ACC101 — textbook request', 'Hi, I’d like to request a textbook for ACC101 — Introduction to Financial Accounting I.'],
    ['ACC101 — other material request', 'Hi, I’d like to request other material for ACC101 — Introduction to Financial Accounting I.'],
  ])
  // A course without a code of its own is named by its title alone, in the subject and the body.
  const untitled = { name: 'Business Mathematics', context: 'Business Mathematics' }
  assert.deepEqual(parts(ask('textbook', 'Any edition', untitled)), { to: MATERIAL_EMAIL,
    subject: 'Business Mathematics — textbook request',
    body: 'Hi, I’d like to request a textbook for Business Mathematics. Details: Any edition.' })
})

test('details are optional, said once on one line, and never get a second full stop', () => {
  assert.doesNotMatch(parts(ask('past-questions', '   ')).body, /Details/)
  assert.equal(parts(ask('textbook', '  Frank Wood,\n\n  Business Accounting 1\t(13th ed.)  ')).body,
    'Hi, I’d like to request a textbook for ACC101 — Introduction to Financial Accounting I. Details: Frank Wood, Business Accounting 1 (13th ed.).')
  for (const ending of ['2023 exam.', 'Do you have 2019?', 'Anything at all!', 'Weeks 1 to 5…']) {
    assert.ok(parts(ask('past-questions', ending)).body.endsWith(`Details: ${ending}`), ending)
  }
})

test('every character a student can type reaches the email intact, and only subject and body are set', () => {
  const details = 'Q&A 50% off? #3 = 1+2, "quoted" — Ọlá’s café 👩🏾‍🎓 /path\\ <b>'
  const url = ask('something-else', details)
  assert.doesNotMatch(url.slice('mailto:'.length), /[\s"<>#…—’]|&(?!body=)|\?(?!subject=)|%(?![0-9A-F]{2})/,
    'nothing a mail app could read as part of the address or another field')
  assert.deepEqual(parts(url), { to: MATERIAL_EMAIL, subject: 'ACC101 — other material request',
    body: `Hi, I’d like to request other material for ACC101 — Introduction to Financial Accounting I. Details: ${details}.` })
  assert.equal(new URL(url).searchParams.get('body'), parts(url).body, 'a mail app reads the same body')
  assert.deepEqual([...new URL(url).searchParams.keys()], ['subject', 'body'])
})

test('details are capped at 300 characters, never cutting a character in half', () => {
  assert.equal(MATERIAL_DETAILS_MAX, 300)
  const full = 'a'.repeat(300)
  assert.equal(materialDetails(full), full)
  assert.equal(materialDetails(full + 'bcd'), full)
  assert.ok(parts(ask('past-questions', full + 'bcd')).body.endsWith(`Details: ${full}.`))
  // 299 characters, then an emoji (two UTF-16 units): it either fits whole or is left out.
  assert.equal(materialDetails('a'.repeat(299) + '😀'), 'a'.repeat(299))
  assert.equal(materialDetails('a'.repeat(298) + '😀'), 'a'.repeat(298) + '😀')
  // Collapsed spaces count once, and a cut never leaves a space at the end.
  assert.equal(materialDetails(' x  '.repeat(150)), Array(150).fill('x').join(' '))
  assert.equal(materialDetails('a'.repeat(299) + ' b'), 'a'.repeat(299))
})

test('a kind is required, and Something else also needs details', () => {
  assert.equal(materialRequestProblem(null, ''), 'kind')
  assert.equal(materialRequestProblem(null, '2023 exam'), 'kind')
  assert.equal(materialRequestProblem('something-else', ''), 'details')
  assert.equal(materialRequestProblem('something-else', ' \n\t '), 'details')
  assert.equal(materialRequestProblem('something-else', 'Marking guide'), null)
  for (const kind of ['past-questions', 'lecture-notes', 'textbook']) assert.equal(materialRequestProblem(kind, ''), null, kind)
})

test('the general request and Send materials emails are unchanged', () => {
  assert.equal(buildMaterialRequestEmailUrl('BUA 218 — Green Management', 'the practice theory questions'),
    'mailto:campusintell@gmail.com?subject=BUA%20218%20%E2%80%94%20Green%20Management%20%E2%80%94%20the%20practice%20theory%20questions%20request&body=Hi%2C%20I%E2%80%99d%20like%20to%20request%20the%20practice%20theory%20questions%20for%20BUA%20218%20%E2%80%94%20Green%20Management.')
  assert.equal(buildMaterialRequestEmailUrl('ACC101'),
    'mailto:campusintell@gmail.com?subject=ACC101%20%E2%80%94%20study%20material%20request&body=Hi%2C%20I%E2%80%99d%20like%20to%20request%20study%20material%20for%20ACC101.')
  assert.equal(buildMaterialShareEmailUrl('ACC101 — Introduction to Financial Accounting I'),
    'mailto:campusintell@gmail.com?subject=ACC101%20%E2%80%94%20Introduction%20to%20Financial%20Accounting%20I%20%E2%80%94%20material%20to%20share&body=Hi%2C%20I%E2%80%99d%20like%20to%20share%20study%20material%20for%20ACC101%20%E2%80%94%20Introduction%20to%20Financial%20Accounting%20I.')
})
