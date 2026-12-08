// app/materials/materials.test.cjs — /materials asks for specific material (owner, 8 Dec 2026): the student's course, the
// kind of material and what exactly, before their own email app opens. Send materials stays exactly as it was.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { fixture } = require('../../components/student/control-fixture.cjs')
const { driveRequestForm, readable } = require('./material-request.fixture.cjs')
const { buildMaterialShareEmailUrl } = require('../../lib/material-email.ts')

const ACC101 = 'ACC101 — Introduction to Financial Accounting I'

/** The general page as a student leaves it after `choose`: its markup, and the form's props as the page hands them. */
async function generalPage(choose = () => {}) {
  let page
  await fixture(async f => {
    const { MaterialsClient } = require('./MaterialsClient.tsx')
    const view = f.mount(MaterialsClient, {})
    const find = predicate => f.nodes(view.render()).find(predicate)
    choose({
      select: value => find(node => node.type === 'select').props.onChange({ target: { value } }),
      type: value => find(node => node.type === 'input').props.onChange({ target: { value } }),
    })
    const form = find(node => node.type?.name === 'MaterialRequestForm')
    page = { html: f.html(view.render()), props: form.props }
  })
  return page
}

test('one name, and the request waits for a course while Send materials stays exactly as it was', async () => {
  const empty = await generalPage()
  assert.match(empty.html, /<h1 class="student-title text-student-navigation-text">Ask for specific material<\/h1>/)
  assert.match(empty.html, /<p class="[^"]*">Tell us exactly what you need, and we’ll try to find it\.<\/p>/)
  assert.ok(empty.html.indexOf('we’ll try to find it') < empty.html.indexOf('Select a course'), 'the line comes first')
  assert.ok(empty.html.indexOf('Or type your course') < empty.html.indexOf('Kind of material'), 'then the course, then the kind')
  assert.doesNotMatch(empty.html, /Request material|Request or send/)
  assert.equal(empty.props.course, null)
  assert.match(empty.html, /<button type="submit" disabled="" class="[^"]*pointer-events-none opacity-45">Ask for specific material<\/button>/)
  assert.match(empty.html, /<a aria-disabled="true" class="[^"]*pointer-events-none opacity-45">Send materials<\/a>/)

  // A course from the list: its code in the subject, its code and title in the body; Send materials as before.
  const picked = await generalPage(student => student.select(ACC101))
  assert.deepEqual(picked.props.course, { name: 'ACC101', context: ACC101 })
  assert.equal(picked.props.share.props.href, buildMaterialShareEmailUrl(ACC101))
  assert.equal(picked.props.share.props['aria-disabled'], false)
  assert.match(picked.html, /<button type="submit" aria-label="Ask for specific material for ACC101 by email" class="[^"]*">Ask for specific material<\/button>/)
  assert.doesNotMatch(picked.html, /disabled=""|opacity-45/)

  // A typed course wins, named as typed.
  const typed = await generalPage(student => { student.select(ACC101); student.type('  BUA204 Business Policy ') })
  assert.deepEqual(typed.props.course, { name: 'BUA204 Business Policy', context: 'BUA204 Business Policy' })
  assert.equal(typed.props.share.props.href, buildMaterialShareEmailUrl('BUA204 Business Policy'))
})

test('on /materials a kind is required, Something else needs details, and then the email names all three', async () => {
  const { props } = await generalPage(student => student.select(ACC101))
  await driveRequestForm(props, async student => {
    student.ask()
    assert.deepEqual(student.errors(), [['material-kind-error', 'Pick a kind of material.']])
    assert.deepEqual(student.opened, [], 'no email without a kind')
    student.pick('something-else')
    assert.deepEqual(student.errors(), [], 'picking a kind clears its error')
    student.ask()
    assert.deepEqual(student.errors(), [['material-details-error', 'Add details for Something else.']])
    assert.deepEqual(student.opened, [], 'no email for Something else without details')
    student.write('The 2022 marking guide')
    assert.deepEqual(student.errors(), [], 'writing clears the details error')
    student.ask()
    assert.deepEqual(readable(student.opened), ['mailto:campusintell@gmail.com?subject=ACC101 — other material request&body=' +
      'Hi, I’d like to request other material for ACC101 — Introduction to Financial Accounting I. Details: The 2022 marking guide.'])
    // Any other kind needs no details.
    student.write('')
    student.pick('past-questions')
    student.ask()
    assert.deepEqual(readable(student.opened.slice(1)), ['mailto:campusintell@gmail.com?subject=ACC101 — past questions request&body=' +
      'Hi, I’d like to request past questions for ACC101 — Introduction to Financial Accounting I.'])
  })
})

test('labelled, keyboard-friendly controls: real radios and a real button, errors tied to their field and focused', async () => {
  const { props } = await generalPage(student => student.select(ACC101))
  await driveRequestForm(props, async student => {
    let html = student.html()
    assert.match(html, /^<form noValidate="">/)
    assert.match(html, /<fieldset class="mt-7 min-w-0"><legend class="[^"]*">Kind of material<\/legend>/)
    const radios = student.nodes().filter(node => node.type === 'input' && node.props.type === 'radio')
    assert.deepEqual(radios.map(radio => [radio.props.name, radio.props.value]), [
      ['material-kind', 'past-questions'], ['material-kind', 'lecture-notes'],
      ['material-kind', 'textbook'], ['material-kind', 'something-else']])
    // Each option is its own label around its radio, at least 44 px high.
    assert.deepEqual([...html.matchAll(/<label class="([^"]*)"><input [^>]*>([^<]+)<\/label>/g)].map(match =>
      [/\bmin-h-\[52px\]/.test(match[1]), match[2]]),
    [[true, 'Past questions'], [true, 'Lecture notes or slides'], [true, 'Textbook'], [true, 'Something else']])
    assert.match(html, /<label for="material-details" class="[^"]*">Details<span class="[^"]*"> \(optional\)<\/span><\/label>/)
    assert.match(html, /<textarea id="material-details" rows="3" maxLength="300" aria-describedby="material-details-count"/)
    assert.match(html, /<span id="material-details-count" class="[^"]*">0 \/ 300 characters<\/span>/)
    assert.match(html, /<button type="submit" [^>]*class="[^"]*\bmin-h-11\b[^"]*">Ask for specific material<\/button>/)

    // No kind: the error describes the group and focus goes to its first option.
    student.ask()
    html = student.html()
    assert.match(html, /<fieldset class="mt-7 min-w-0" aria-describedby="material-kind-error">/)
    assert.equal((html.match(/border-student-error/g) || []).length, 4, 'every option shows the error')
    assert.deepEqual(student.focused, ['past-questions'])

    // Something else makes details required: the label loses "(optional)", and its error is tied to the field.
    student.pick('something-else')
    student.ask()
    html = student.html()
    assert.match(html, /<label for="material-details" class="[^"]*">Details<\/label>/)
    assert.match(html, /<textarea id="material-details" rows="3" maxLength="300" required="" aria-invalid="true" aria-describedby="material-details-error material-details-count" class="[^"]*border-student-error"/)
    assert.deepEqual(student.focused, ['past-questions', 'material-details'])
    student.write('x'.repeat(42))
    assert.match(student.html(), />42 \/ 300 characters</)
    // Another kind takes the error away: details are optional again.
    student.write('')
    student.ask()
    student.pick('textbook')
    assert.deepEqual(student.errors(), [])
    assert.match(student.html(), /Details<span class="[^"]*"> \(optional\)<\/span>/)
  })
})

test('without a course nothing opens, whatever the form holds', async () => {
  const { props } = await generalPage()
  await driveRequestForm(props, async student => {
    student.pick('past-questions')
    student.ask()
    assert.deepEqual(student.opened, [])
    assert.deepEqual(student.errors(), [])
  })
})
