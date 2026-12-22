// lib/student-emails/render.test.cjs — Every student payment email as the owner approved it (21 Dec 2026): exact plain
// text for each variant, Lagos dates and the app's own money and plan labels, escaping, links only to the site's own
// address, no images, style sheets or tracking, and reminders with no price or buying line.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { renderStudentEmail, emailOrigin, escapeHtml } = require('./render.ts')

const ORIGIN = 'https://campusintell.com'
const ORDER = '3f9a1c2b-7d4e-4a5b-8c6d-0e1f2a3b4c5d'
const USER = '11111111-1111-4111-8111-111111111111'
const FIRST_END = '2027-03-08T23:00:00+00:00'
const SECOND_END = '2027-07-30T23:00:00+00:00'

function confirmation(content = {}, extra = {}) {
  return { email_key: `confirmation:${ORDER}`, kind: 'confirmation', order_id: ORDER, plan_part: 1, user_id: USER,
    last_day: null, recipient: 'student@example.test', send_before: '2026-12-23T13:05:00.123456+00:00',
    content: { first_name: 'Ada', tier: 'standard', period: 'semester', amount_kobo: 400000,
      paid_at: '2026-12-21T13:05:00.123456+00:00', session_label: '2026/2027', department: 'Accounting', level: '200L',
      first_period: 'First Semester', first_ends_at: FIRST_END, second_period: null, second_starts_at: null,
      second_ends_at: null, ...content }, ...extra }
}
function reminder(kind, content = {}, extra = {}) {
  const part = content.period === 'session' ? 2 : 1
  const lastDay = content.ends_at === SECOND_END ? '2027-07-30' : '2027-03-08'
  return { email_key: `${kind}:${ORDER}:${part}:${lastDay}`, kind, order_id: ORDER, plan_part: part, user_id: USER,
    last_day: lastDay, recipient: 'student@example.test', send_before: '2027-03-05T19:00:00+00:00',
    content: { first_name: 'Ada', tier: 'standard', period: 'semester', ends_at: FIRST_END, ...content }, ...extra }
}

const TAIL = `View receipt
https://campusintell.com/access/receipts/${ORDER}

Go to Dashboard
https://campusintell.com/dashboard

Need help? Reply to this email or write to hello@campusintell.com.
`
const SEMESTER = `Hi Ada,

You’re subscribed.

Plan: Standard · Semester
Amount: ₦4,000
Paid: Mon, 21 Dec 2026, 14:05
Payment reference: 3F9A1C2B7D
Courses: Accounting · 200L · 2026/2027
First Semester: Until Mon, 8 Mar 2027

${TAIL}`
const REMINDER_TAIL = `View your plan
https://campusintell.com/access

Go to Dashboard
https://campusintell.com/dashboard

Need help? Reply to this email or write to hello@campusintell.com.
`

test('confirmation, Semester plan: the receipt’s rows, the plan’s last day, View receipt and Go to Dashboard', () => {
  const email = renderStudentEmail(confirmation(), ORIGIN)
  assert.equal(email.subject, 'You’re subscribed: Standard · Semester')
  assert.equal(email.text, SEMESTER)
})

test('confirmation variants: Session pending and set, a Second Semester plan, dates to follow, no name, promo amount', () => {
  const session = { tier: 'plus', period: 'session', amount_kobo: 1050000, second_period: 'Second Semester',
    second_starts_at: FIRST_END }
  const pending = renderStudentEmail(confirmation(session), ORIGIN)
  assert.equal(pending.subject, 'You’re subscribed: Plus · Session')
  assert.equal(pending.text, SEMESTER.replace('Standard · Semester', 'Plus · Session').replace('₦4,000', '₦10,500')
    .replace('Until Mon, 8 Mar 2027\n', 'Until Mon, 8 Mar 2027\nSecond Semester: Opens when it resumes\n'))
  const set = renderStudentEmail(confirmation({ ...session, second_ends_at: SECOND_END }), ORIGIN)
  assert.match(set.text, /\nFirst Semester: Until Mon, 8 Mar 2027\nSecond Semester: Tue, 9 Mar 2027 to Fri, 30 Jul 2027\n\n/)
  const second = renderStudentEmail(confirmation({ first_period: 'Second Semester', first_ends_at: SECOND_END }), ORIGIN)
  assert.match(second.text, /\nSecond Semester: Until Fri, 30 Jul 2027\n\n/)
  assert.match(renderStudentEmail(confirmation({ first_ends_at: null }), ORIGIN).text, /\nFirst Semester: Dates to follow\n\n/)
  assert.equal(renderStudentEmail(confirmation({ first_name: null }), ORIGIN).text, SEMESTER.replace('Hi Ada,\n\n', ''))
  assert.equal(renderStudentEmail(confirmation({ first_name: ' \n ' }), ORIGIN).text, SEMESTER.replace('Hi Ada,\n\n', ''))
  // Option A: the amount the student paid with a promo code, and no promo line.
  const promo = renderStudentEmail(confirmation({ amount_kobo: 350000 }), ORIGIN).text
  assert.match(promo, /\nAmount: ₦3,500\nPaid:/)
  assert.doesNotMatch(promo, /LEGACY|promo|off/i)
  assert.match(renderStudentEmail(confirmation({ level: null }), ORIGIN).text, /\nCourses: Accounting · 2026\/2027\n/)
})

test('reminders: 7 days and the day before, with the plan’s last day, View your plan and Go to Dashboard', () => {
  const week = renderStudentEmail(reminder('ending-7d'), ORIGIN)
  assert.equal(week.subject, 'Your plan’s last day is Mon, 8 Mar 2027')
  assert.equal(week.text, `Hi Ada,

The last day of your Standard · Semester plan is Mon, 8 Mar 2027. After that, only GST courses stay free. Your saved bookmarks and results are kept.

${REMINDER_TAIL}`)
  const day = renderStudentEmail(reminder('ending-1d'), ORIGIN)
  assert.equal(day.subject, 'Tomorrow is the last day of your plan')
  assert.equal(day.text, `Hi Ada,

Tomorrow (Mon, 8 Mar 2027) is the last day of your Standard · Semester plan. After that, only GST courses stay free. Your saved bookmarks and results are kept.

${REMINDER_TAIL}`)
  // A Session plan names its Second Semester's last day.
  const session = renderStudentEmail(reminder('ending-7d', { tier: 'plus', period: 'session', ends_at: SECOND_END }), ORIGIN)
  assert.equal(session.subject, 'Your plan’s last day is Fri, 30 Jul 2027')
  assert.match(session.text, /^Hi Ada,\n\nThe last day of your Plus · Session plan is Fri, 30 Jul 2027\./)
  assert.match(renderStudentEmail(reminder('ending-1d', { first_name: null }), ORIGIN).text, /^Tomorrow \(Mon, 8 Mar 2027\)/)
})

test('reminders carry no price or buying line', () => {
  for (const kind of ['ending-7d', 'ending-1d']) {
    for (const period of ['semester', 'session']) {
      const email = renderStudentEmail(reminder(kind, { period, ends_at: period === 'session' ? SECOND_END : FIRST_END }), ORIGIN)
      const all = `${email.subject}\n${email.text}\n${email.html}`
      assert.doesNotMatch(all, /₦|NGN|kobo|price|\bbuy|renew|subscribe|upgrade|discount|offer|checkout|pay\b|View plans/i,
        `${kind} ${period}`)
      // The one link to Plan & Access is the View your plan button.
      assert.equal((email.html.match(/href="https:\/\/campusintell\.com\/access"/g) ?? []).length, 1)
      assert.doesNotMatch(email.html, /\/access\/(checkout|plans)/)
    }
  }
})

test('every value is escaped, names stay on one line and never reach the subject', () => {
  const name = 'Ada <b>"O\'Brien"</b> &\nCo'
  for (const snapshot of [confirmation({ first_name: name }), reminder('ending-7d', { first_name: name }),
    reminder('ending-1d', { first_name: name })]) {
    const email = renderStudentEmail(snapshot, ORIGIN)
    assert.doesNotMatch(email.subject, /Ada|Brien/)
    assert.match(email.text, /^Hi Ada <b>"O'Brien"<\/b> & Co,\n/)
    assert.match(email.html, />Hi Ada &lt;b&gt;&quot;O&#39;Brien&quot;&lt;\/b&gt; &amp; Co,</)
    assert.doesNotMatch(email.html, /<b>|O'Brien|"O/)
  }
  const odd = renderStudentEmail(confirmation({ department: 'Accounting & <Finance>', level: '"200L"' }), ORIGIN).html
  assert.match(odd, /Accounting &amp; &lt;Finance&gt; · &quot;200L&quot; · 2026\/2027/)
  assert.equal(escapeHtml(`<a href="x">'&'</a>`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;')
})

test('simple HTML: inline styles only, no images, style sheets, scripts or tracking; links only to the site and mailto', () => {
  const variants = [confirmation(), confirmation({ period: 'session', second_period: 'Second Semester',
    second_starts_at: FIRST_END, second_ends_at: SECOND_END }), reminder('ending-7d'), reminder('ending-1d')]
  for (const snapshot of variants) {
    const { html, subject } = renderStudentEmail(snapshot, ORIGIN)
    assert.match(html, /^<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">/)
    assert.ok(html.includes(`<title>${escapeHtml(subject)}</title>`))
    assert.ok(html.includes(`<h1 style=`))
    assert.doesNotMatch(html, /<(img|link|style|script|iframe|object|embed|form|video|audio|picture|source|svg)[\s>/]/i)
    assert.doesNotMatch(html, /url\(|@import|background-image|src=|srcset|data:|javascript:|pixel|track|utm_/i)
    const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map(match => match[1])
    assert.equal(hrefs.length, 3)
    for (const href of hrefs) {
      assert.ok(href.startsWith(`${ORIGIN}/`) || href === 'mailto:hello@campusintell.com', href)
      assert.match(href, /^(https:\/\/campusintell\.com\/(access|dashboard|access\/receipts\/[0-9a-f-]{36})|mailto:hello@campusintell\.com)$/)
    }
    // Data rows have row headers; layout tables are marked as layout.
    if (snapshot.kind === 'confirmation') assert.ok(html.includes('<th scope="row"'))
    assert.equal((html.match(/<table /g) ?? []).length, (html.match(/role="presentation"/g) ?? []).length +
      (snapshot.kind === 'confirmation' ? 1 : 0))
  }
  const receipt = renderStudentEmail(confirmation(), ORIGIN).html
  assert.ok(receipt.includes(`href="${ORIGIN}/access/receipts/${ORDER}"`))
  assert.ok(receipt.includes(`>View receipt</a>`))
  assert.ok(receipt.includes(`href="${ORIGIN}/dashboard"`))
})

test('in the HTML a date never splits across lines; the plain text is unchanged', () => {
  const keep = date => `<span style="white-space:nowrap;">${date}</span>`
  const week = renderStudentEmail(reminder('ending-7d', { period: 'session', ends_at: SECOND_END }), ORIGIN)
  assert.ok(week.html.includes(`>Your plan’s last day is ${keep('Fri, 30 Jul 2027')}</h1>`))
  assert.ok(week.html.includes(`plan is ${keep('Fri, 30 Jul 2027')}. After that`))
  assert.ok(renderStudentEmail(reminder('ending-1d'), ORIGIN).html.includes(`Tomorrow (${keep('Mon, 8 Mar 2027')}) is`))
  const set = renderStudentEmail(confirmation({ period: 'session', second_period: 'Second Semester',
    second_starts_at: FIRST_END, second_ends_at: SECOND_END }), ORIGIN)
  assert.ok(set.html.includes(`>${keep('Tue, 9 Mar 2027')} to ${keep('Fri, 30 Jul 2027')}</td>`))
  assert.ok(set.html.includes(`>Until ${keep('Mon, 8 Mar 2027')}</td>`))
  assert.ok(set.html.includes(`>${keep('Mon, 21 Dec 2026')}, 14:05</td>`))
  assert.doesNotMatch(set.html, /nowrap;"><span/)
  assert.doesNotMatch(week.text + set.text, /<span/)
})

test('the site address is the only origin links use; a snapshot with an extra or wrong field is refused', () => {
  assert.equal(emailOrigin('https://campusintell.com/'), 'https://campusintell.com')
  assert.equal(emailOrigin('http://localhost:3000'), 'http://localhost:3000')
  for (const bad of ['http://campusintell.com', 'https://campusintell.com/path', 'https://user:pw@campusintell.com',
    'https://campusintell.com?x=1', 'javascript:alert(1)', 'not a url']) {
    assert.throws(() => emailOrigin(bad), undefined, bad)
  }
  assert.match(renderStudentEmail(confirmation(), 'http://localhost:3000').text, /http:\/\/localhost:3000\/dashboard/)
  for (const broken of [confirmation({ card_last4: '4242' }), confirmation({}, { email_key: 'confirmation:other' }),
    confirmation({}, { order_id: '../../evil' }), reminder('ending-7d', { amount_kobo: 400000 }),
    reminder('ending-7d', {}, { email_key: `ending-7d:${ORDER}:1:2027-03-09` }), confirmation({}, { recipient: 'a b@x.test' })]) {
    assert.throws(() => renderStudentEmail(broken, ORIGIN))
  }
})
