// app/campus-bot/campus-bot-page.test.cjs — What a student reads on the Campus Bot page: the course folders and saved
// chats, a chat's turns and source lines, the starters, the buttons under a reply, what takes the message box's place,
// the ways back (the course, the Dashboard one tap away, and Campus Bot on a phone), and what the pages read. The page
// is not found while it is switched off.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const Module = require('node:module')
const path = require('node:path')
const ts = require('typescript')
const React = require('react')
const { renderToStaticMarkup } = require('react-dom/server')

const root = path.join(__dirname, '../..')
const text = html => html.replace(/<[^>]*>/g, ' ').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/&quot;/g, '"')
  .replace(/\s+/g, ' ').trim()
const links = html => [...html.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map(match => [match[1], text(match[2])])
// A button's name: its words, or its label when it is an icon alone (Send, Delete chat on a phone).
const buttons = html => [...html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)]
  .map(match => text(match[2]) || (/aria-label="([^"]+)"/.exec(match[1])?.[1] ?? ''))
const h = React.createElement

const USER = '91000000-0000-4000-8000-000000000001'
const COURSE = '91000000-0000-4000-8000-000000000002'
const EARLIER = '91000000-0000-4000-8000-000000000003'
const CHAT = '91000000-0000-4000-8000-000000000004'
const ITEM = '91000000-0000-4000-8000-000000000005'
const ITEM2 = '91000000-0000-4000-8000-000000000006'
const ACC = 'introduction-financial-accounting-1'
const ENT = 'entrepreneurship-innovation'

async function withTsx(run) {
  const tsx = Module._extensions['.tsx'], cache = new Map(Object.entries(require.cache))
  try {
    Module._extensions['.tsx'] = (module, file) => module._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    }).outputText, file)
    await run()
  } finally {
    if (tsx) Module._extensions['.tsx'] = tsx; else delete Module._extensions['.tsx']
    for (const key of Object.keys(require.cache)) if (!cache.has(key)) delete require.cache[key]
  }
}
const router = { push() {}, replace() {}, refresh() {}, prefetch() {}, back() {}, forward() {} }
/** Client pieces with a signed-in session and the app router, and the modules a test replaces. */
async function withMocks(mocks, run) {
  const load = Module._load
  const base = {
    'next/navigation': { useRouter: () => router, usePathname: () => mocks.pathname ?? '/campus-bot',
      notFound: () => { throw new Error('notFound') }, redirect: to => { throw new Error(`redirect:${to}`) } },
    '@/components/auth/NavigationSession': { useNavigationSession: () => ({ signedIn: true, campusBot: true }) },
    'next/image': { __esModule: true, default: props => h('img', { src: props.src, alt: props.alt, className: props.className }) },
  }
  try {
    await withTsx(async () => {
      Module._load = function(name, ...rest) {
        if (Object.prototype.hasOwnProperty.call(mocks, name)) return mocks[name]
        if (Object.prototype.hasOwnProperty.call(base, name)) return base[name]
        return load.call(this, name, ...rest)
      }
      await run()
    })
  } finally { Module._load = load }
}
const folder = (extra = {}) => ({ courseId: COURSE, slug: ACC, code: 'ACC101', title: 'Introduction to Financial Accounting I',
  current: true, chats: [], ...extra })
const list = (extra = {}) => ({ current: [folder()], earlier: [], keep: '90-days', hasChats: false, savedMessages: 0,
  send: { state: 'open' }, ...extra })
const CHAT_ROW = { id: CHAT, title: 'What is a ledger?', lastMessageAt: '2026-12-12T10:00:00Z' }
const TOPICS = [{ itemId: ITEM, number: 3, title: 'The ledger', practice: true },
  { itemId: ITEM2, number: 4, title: 'Trial balance', practice: false }]
const HREFS = { continuityToken: 'page-token', signInHref: '/login?next=%2Fcampus-bot', reloadHref: '/campus-bot' }

test('the page’s lines, word for word (study guide wording, decision D1)', () => {
  const { CAMPUS_BOT_COPY: { page } } = require(path.join(root, 'lib/campus-bot/copy.ts'))
  assert.deepEqual([page.title, page.yourCourses, page.newChat, page.earlierCourses], ['Campus Bot', 'Your courses',
    'New chat', 'Earlier courses'])
  assert.equal(page.askAbout('ACC101'), 'Ask about ACC101')
  assert.equal(page.answersFrom('ACC101'), 'Campus Bot answers from your ACC101 study guide.')
  assert.deepEqual([page.explainTopic, page.quizTopic, page.chooseTopic, page.message], ['Explain a topic simply',
    'Quiz me on a topic', 'Choose a topic', 'Message Campus Bot'])
  assert.equal(page.topicRow(5, 'Depreciation'), 'Topic 5 · Depreciation')
  assert.equal(page.explainTopicTurn('Depreciation'), 'Explain Depreciation simply')
  assert.equal(page.flashcardsTurn('Depreciation'), 'Make flashcards for Depreciation')
  assert.equal(page.source('ACC101'), 'From the ACC101 study guide · ')
  assert.equal(page.notCovered('ACC101'), 'This isn’t covered in your ACC101 study guide.')
  // Owner decisions of 14 December 2026: the one label a reply carries, and the button under pushback.
  assert.equal(page.beyondGuide, 'Beyond your study guide. Check with your lecturer before using this in an exam.')
  assert.equal(page.openLesson, 'Open the lesson')
  assert.equal(page.chatFull, 'This chat is full.')
  assert.deepEqual([page.courseFull('ACC101', 50), page.courseFullLine], ['You’ve reached 50 chats for ACC101.',
    'Delete a chat to start a new one.'])
  assert.deepEqual([page.savedFull, page.savedFullLine], ['Your saved chats are full.',
    'Delete old chats to send more messages.'])
  assert.equal(page.earlierCourse('ACC101'), 'ACC101 isn’t one of your current courses.')
  assert.deepEqual([page.deleteChat, page.deleteTitle, page.deleteLine, page.cancel, page.deleted, page.wasDeleted],
    ['Delete chat', 'Delete this chat?', 'You can’t undo this.', 'Cancel', 'Chat deleted.', 'This chat was deleted.'])
  assert.deepEqual(page.keep, { '12-months': 'Chats are kept for 12 months after their last message.',
    '6-months': 'Chats are kept for 6 months after their last message.',
    '90-days': 'Chats are kept for 90 days after their last message.' })
  assert.deepEqual([page.backToCampusBot, page.backToCourse, page.backToChat], ['Back to Campus Bot', 'Back to course',
    'Back to chat'])
})

test('no chats yet: “Your courses”, each course with New chat, and nothing else', async () => withMocks({}, async () => {
  const { CourseList } = require(path.join(root, 'components/student/campus-bot/CourseList.tsx'))
  const html = renderToStaticMarkup(h(CourseList, { list: list() }))
  assert.equal(text(html), 'Your courses ACC101 Introduction to Financial Accounting I New chat')
  assert.deepEqual(links(html), [[`/campus-bot/${ACC}`, 'New chat']])
  assert.match(html, /<details class="campus-bot-folder" open="">/, 'a student’s only course is open')
}))

test('saved chats: newest first under their course, the kept-for line last; earlier courses closed, never continued', async () => withMocks({}, async () => {
  const { CourseList } = require(path.join(root, 'components/student/campus-bot/CourseList.tsx'))
  const older = { id: '91000000-0000-4000-8000-000000000009', title: 'Trial balance steps', lastMessageAt: '2026-11-02T09:00:00Z' }
  const earlier = folder({ courseId: EARLIER, slug: ENT, code: 'ENT211', title: 'Entrepreneurship and Innovation',
    current: false, chats: [older] })
  const second = folder({ courseId: ITEM2, slug: 'principles-economics-1', code: 'ECO101', title: 'Principles of Economics I' })
  const html = renderToStaticMarkup(h(CourseList, { list: list({ current: [folder({ chats: [CHAT_ROW] }), second],
    earlier: [earlier], hasChats: true, keep: '6-months' }), currentSlug: ACC, currentChat: CHAT }))
  assert.equal(text(html), 'Your courses ACC101 Introduction to Financial Accounting I New chat What is a ledger? 12 Dec '
    + 'ECO101 Principles of Economics I New chat Earlier courses ENT211 Entrepreneurship and Innovation '
    + 'Trial balance steps 2 Nov Chats are kept for 6 months after their last message.')
  assert.deepEqual(links(html).map(([href]) => href), [`/campus-bot/${ACC}`, `/campus-bot/${ACC}/${CHAT}`,
    '/campus-bot/principles-economics-1', `/campus-bot/${ENT}/${older.id}`], 'an earlier course has no New chat')
  assert.match(html, new RegExp(`<a aria-current="page"[^>]*href="/campus-bot/${ACC}/${CHAT}"`), 'the open chat is marked')
  assert.match(html, /<details class="campus-bot-earlier">/, 'Earlier courses stay closed')
  assert.equal((html.match(/<details class="campus-bot-folder" open="">/g) ?? []).length, 1,
    'only the folder with chats opens when there is more than one course')
}))

test('a chat’s turns: bubbles and cards, bold words, the memory trick, the Quick check, plain verdict lines and the source line', async () => withMocks({}, async () => {
  const { ChatTurns } = require('./ChatTurns.tsx')
  const turns = [
    { id: '1', role: 'student', text: 'What is a ledger?' },
    { id: '2', role: 'bot', text: 'A **ledger** is the book of accounts.', inNotes: true, verdict: 'none',
      check: 'What does a ledger hold?', memoryTrick: '**L**edger **L**ists.',
      sources: [{ itemId: ITEM, topicNumber: 3, lesson: '3.2', linked: true }, { itemId: ITEM2, topicNumber: 4,
        lesson: '4.1', linked: false }] },
    { id: '3', role: 'student', text: 'Accounts' },
    { id: '4', role: 'bot', text: 'Yes, it holds accounts.', inNotes: true, verdict: 'correct', check: 'Name one account.',
      memoryTrick: null, sources: [] },
    { id: '5', role: 'bot', text: 'In general, a journal comes first.', inNotes: false, verdict: 'none', check: null,
      memoryTrick: null, sources: [{ itemId: ITEM, topicNumber: 3, lesson: '3.2', linked: true }] },
    { id: '6', role: 'bot', text: '', cards: [{ term: 'Ledger', meaning: 'The book of accounts.' },
      { term: 'Journal', meaning: 'The book of first entry.' }, { term: 'Debit', meaning: 'The left side.' },
      { term: 'Credit', meaning: 'The right side.' }] },
  ]
  const html = renderToStaticMarkup(h(ChatTurns, { turns, code: 'ACC101', slug: ACC }))
  assert.match(text(html), /^You What is a ledger\? Campus Bot A ledger is the book of accounts\. Memory trick: L edger L ists\. From the ACC101 study guide · Lessons 3\.2 and 4\.1 Quick check What does a ledger hold\? You Accounts Campus Bot Correct Yes, it holds accounts\. Try another Name one account\. Campus Bot This isn’t covered in your ACC101 study guide\. In general, a journal comes first\. Campus Bot Flashcards/)
  assert.match(html, /<strong>ledger<\/strong>/)
  assert.deepEqual(links(html), [[`/courses/${ACC}/notes/3#lesson-3-2`, '3.2']], 'a topic no longer in the guide is not linked')
  assert.equal(text(html).split('From the ACC101 study guide').length, 2, 'a reply not covered has no source line')
  assert.match(html, /<p class="campus-bot-verdict"><svg[^>]*aria-hidden="true"[^>]*>[\s\S]*?<\/svg>Correct<\/p>/,
    'the verdict is a plain line: an icon and a word')
  assert.doesNotMatch(html, /pill|badge/, 'no pills or badges')
  assert.match(html, /<p class="sr-only">You<\/p>/)
}))

test('each kind of reply: only one from beyond the study guide has a label, and only an answer or pushback a source line', async () => withMocks({}, async () => {
  const { ChatTurns } = require('./ChatTurns.tsx')
  const cited = [{ itemId: ITEM, topicNumber: 3, lesson: '3.2', linked: true }]
  const reply = (kind, text, extra = {}) => ({ id: kind, role: 'bot', kind, text, inNotes: kind === 'answer' || kind === 'pushback',
    verdict: 'none', check: null, memoryTrick: null, sources: [], topics: [], topicAction: null, ...extra })
  const turns = [
    { id: 's1', role: 'student', text: 'Explain to me' },
    reply('clarify', 'Which topic would you like me to explain?', { topics: [ITEM], topicAction: 'explain-topic' }),
    { id: 's2', role: 'student', text: 'What is a suspense account?' },
    reply('beyond', 'In general, it holds a difference until it is found.'),
    { id: 's3', role: 'student', text: 'I don’t think this is correct' },
    reply('pushback', 'Your study guide says a ledger holds every account.', { sources: cited }),
    { id: 's4', role: 'student', text: 'Who won the match?' },
    reply('redirect', 'I can help with ACC101, so tell me what you would like to go over.'),
    { id: 's5', role: 'student', text: 'What is a ledger?' },
    reply('answer', 'The book of accounts.', { sources: cited, check: 'What does it hold?' }),
  ]
  const html = renderToStaticMarkup(h(ChatTurns, { turns, code: 'ACC101', slug: ACC }))
  assert.equal(text(html), 'You Explain to me Campus Bot Which topic would you like me to explain? '
    + 'You What is a suspense account? Campus Bot Beyond your study guide. Check with your lecturer before using this in an '
    + 'exam. In general, it holds a difference until it is found. You I don’t think this is correct Campus Bot Your study '
    + 'guide says a ledger holds every account. From the ACC101 study guide · Lesson 3.2 You Who won the match? Campus Bot '
    + 'I can help with ACC101, so tell me what you would like to go over. You What is a ledger? Campus Bot The book of accounts. From '
    + 'the ACC101 study guide · Lesson 3.2 Quick check What does it hold?')
  assert.match(html, /<p class="campus-bot-outside">Beyond your study guide\./, 'the label is a plain line, as before')
  assert.doesNotMatch(html, /isn’t covered/, 'no reply with a kind says it is not covered')
  const leaked = renderToStaticMarkup(h(ChatTurns, { turns: [reply('beyond', 'In general.', { sources: cited })],
    code: 'ACC101', slug: ACC }))
  assert.doesNotMatch(text(leaked), /From the ACC101 study guide/, 'never a source line on a reply from beyond it')
}))

test('the buttons under each kind: its topics after a clarifying question, the lesson after pushback, none after beyond or a redirect', async () => withMocks({}, async () => {
  const { ChatThread } = require('./ChatThread.tsx')
  const asked = { id: 'saved-1', role: 'student', text: 'Explain to me', topicItemId: null }
  const reply = extra => ({ id: 'saved-2', role: 'bot', text: 'Which topic do you mean?', inNotes: false, verdict: 'none',
    check: null, memoryTrick: null, sources: [], topics: [], topicAction: null, ...extra })
  const render = last => renderToStaticMarkup(h(ChatThread, { courseSlug: ACC, code: 'ACC101', chatId: CHAT, revision: 2,
    saved: [asked, last], topics: TOPICS, quizOn: true, closed: null, ...HREFS }))
  const clarify = render(reply({ kind: 'clarify', topics: [ITEM2, ITEM], topicAction: 'explain-topic' }))
  assert.deepEqual(buttons(clarify), ['Topic 4 · Trial balance', 'Topic 3 · The ledger', 'Send'],
    'in the order Campus Bot offers them, as the topic list shows them')
  assert.match(clarify, /<ul class="campus-bot-topics" aria-label="Choose a topic"><li><button type="button" class="campus-bot-topic student-focus-control">/)
  assert.deepEqual(buttons(render(reply({ kind: 'clarify', topics: [ITEM2], topicAction: 'flashcards' }))),
    ['Topic 3 · The ledger', 'Send'], 'flashcards: only topics with enough text, every one when Campus Bot named none')
  assert.deepEqual(buttons(render(reply({ kind: 'clarify', topics: [] }))), ['Send'])
  const lesson = [{ itemId: ITEM, topicNumber: 3, lesson: '3.2', linked: true }]
  const pushback = render(reply({ kind: 'pushback', inNotes: true, text: 'Your study guide says a ledger holds accounts.',
    sources: lesson }))
  assert.deepEqual(buttons(pushback), ['Send'])
  assert.deepEqual(links(pushback), [[`/courses/${ACC}/notes/3#lesson-3-2`, '3.2'],
    [`/courses/${ACC}/notes/3#lesson-3-2`, 'Open the lesson']])
  assert.deepEqual(links(render(reply({ kind: 'pushback', inNotes: true, sources: [{ ...lesson[0], lesson: null }] })))
    .map(([, name]) => name), ['3'], 'no lesson cited: no Open the lesson')
  for (const kind of ['beyond', 'redirect']) {
    const html = render(reply({ kind, text: 'In general, a journal comes first.' }))
    assert.deepEqual([buttons(html), links(html)], [['Send'], []], kind)
  }
  assert.deepEqual(buttons(render(reply({ kind: 'answer', inNotes: true, text: 'The book of accounts.', sources: lesson }))),
    ['Explain again', 'Make flashcards', 'Quiz me on this topic', 'Send'], 'an answer keeps the usual buttons')
}))

test('the topic a quiz was started on goes once, with the next message typed in that chat, within the hour', () => {
  const { QUIZ_TOPIC_MS, rememberQuizTopic, takeQuizTopic } = require('./quiz-topic.ts')
  const kept = new Map()
  const store = { getItem: key => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value),
    removeItem: key => kept.delete(key) }
  rememberQuizTopic(ACC, CHAT, ITEM, store, 1_000)
  assert.deepEqual([...kept.keys()], [`campus-bot-quiz-topic:${ACC}:${CHAT}`])
  assert.equal(takeQuizTopic(ACC, null, TOPICS, store, 2_000), null, 'another chat’s topic is not this one’s')
  assert.equal(takeQuizTopic(ACC, CHAT, TOPICS, store, 2_000), ITEM)
  assert.equal(takeQuizTopic(ACC, CHAT, TOPICS, store, 3_000), null, 'once')
  rememberQuizTopic(ACC, null, ITEM, store, 1_000)
  assert.equal(takeQuizTopic(ACC, null, TOPICS, store, 1_000 + QUIZ_TOPIC_MS + 1), null, 'older than an hour')
  assert.equal(kept.size, 0, 'read once, then gone')
  rememberQuizTopic(ACC, CHAT, '91000000-0000-4000-8000-000000000099', store, 1_000)
  assert.equal(takeQuizTopic(ACC, CHAT, TOPICS, store, 2_000), null, 'a topic no longer in the guide')
  kept.set(`campus-bot-quiz-topic:${ACC}:${CHAT}`, 'not json')
  assert.equal(takeQuizTopic(ACC, CHAT, TOPICS, store, 2_000), null)
  const refusing = { getItem() { throw new Error('denied') }, setItem() { throw new Error('denied') }, removeItem() {} }
  assert.doesNotThrow(() => rememberQuizTopic(ACC, CHAT, ITEM, refusing))
  assert.equal(takeQuizTopic(ACC, CHAT, TOPICS, refusing), null)
  assert.equal(QUIZ_TOPIC_MS, 3_600_000)
})

test('a new chat: the starters, each topic list, and the message box', async () => withMocks({}, async () => {
  const { ChatThread } = require('./ChatThread.tsx')
  const { Starters } = require('./TopicPicker.tsx')
  const thread = props => renderToStaticMarkup(h(ChatThread, { courseSlug: ACC, code: 'ACC101', chatId: null, revision: 0,
    saved: [], topics: TOPICS, quizOn: true, closed: null, ...HREFS, ...props }))
  const html = thread()
  assert.deepEqual(buttons(html), ['Explain a topic simply', 'Quiz me on a topic', 'Make flashcards', 'Send'])
  assert.match(html, /<textarea[^>]*placeholder="Message Campus Bot"/)
  assert.match(html, /<label for="campus-bot-message" class="sr-only">Message Campus Bot<\/label>/)
  assert.deepEqual(buttons(thread({ quizOn: false })), ['Explain a topic simply', 'Make flashcards', 'Send'])
  assert.deepEqual(buttons(thread({ topics: [TOPICS[1]] })), ['Explain a topic simply', 'Send'],
    'a topic too short for flashcards and a quiz offers neither')
  assert.deepEqual(buttons(thread({ topics: null })), ['Send'], 'no starters when the topics cannot be read')
  const pick = open => renderToStaticMarkup(h(Starters, { topics: TOPICS, quiz: true, open, onOpen() {}, onPick() {} }))
  assert.match(text(pick('explain')), /Choose a topic Topic 3 · The ledger Topic 4 · Trial balance$/)
  assert.match(text(pick('flashcards')), /Choose a topic Topic 3 · The ledger$/)
  assert.match(pick('quiz'), /aria-expanded="true" aria-controls="campus-bot-topics"/)
}))

test('a saved chat: the buttons under the newest reply, and the box asks for the answer a Quick check waits for', async () => withMocks({}, async () => {
  const { ChatThread } = require('./ChatThread.tsx')
  const saved = [{ id: 'saved-1', role: 'student', text: 'What is a ledger?', topicItemId: null },
    { id: 'saved-2', role: 'bot', text: 'The book of accounts.', inNotes: true, verdict: 'none', check: 'What does it hold?',
      memoryTrick: null, sources: [{ itemId: ITEM, topicNumber: 3, lesson: '3.2', linked: true }] }]
  const html = renderToStaticMarkup(h(ChatThread, { courseSlug: ACC, code: 'ACC101', chatId: CHAT, revision: 2, saved,
    topics: TOPICS, quizOn: true, closed: null, ...HREFS }))
  assert.deepEqual(buttons(html), ['Explain again', 'Make flashcards', 'Quiz me on this topic', 'Send'])
  assert.match(html, /<textarea[^>]*placeholder="Type your answer…"/)
  assert.doesNotMatch(html, /Explain a topic simply/, 'starters belong to a new chat')
}))

test('what takes the message box’s place, with saved turns still readable above it', async () => withMocks({}, async () => {
  const { ChatThread } = require('./ChatThread.tsx')
  const saved = [{ id: 'saved-1', role: 'student', text: 'What is a ledger?', topicItemId: null },
    { id: 'saved-2', role: 'bot', text: 'The book of accounts.', inNotes: true, verdict: 'none', check: null,
      memoryTrick: null, sources: [] }]
  const closedBy = closed => renderToStaticMarkup(h(ChatThread, { courseSlug: ACC, code: 'ACC101', chatId: CHAT, revision: 2,
    saved, topics: TOPICS, quizOn: true, closed, ...HREFS }))
  const cases = [
    [{ kind: 'exam-open' }, 'Campus Bot is available when your exam ends.', []],
    [{ kind: 'not-entitled', notice: 'plan' }, 'Campus Bot is included with a plan. Plan & Access', [['/access', 'Plan & Access']]],
    [{ kind: 'earlier' }, 'ACC101 isn’t one of your current courses.', []],
    [{ kind: 'chat-full' }, 'This chat is full. New chat', [[`/campus-bot/${ACC}`, 'New chat']]],
    [{ kind: 'course-full' }, 'You’ve reached 50 chats for ACC101. Delete a chat to start a new one.', []],
    [{ kind: 'saved-full' }, 'Your saved chats are full. Delete old chats to send more messages.', []],
    [{ kind: 'chat-deleted' }, 'This chat was deleted. New chat', [[`/campus-bot/${ACC}`, 'New chat']]],
  ]
  for (const [closed, line, expected] of cases) {
    const html = closedBy(closed)
    assert.ok(text(html).startsWith('You What is a ledger? Campus Bot The book of accounts.'), closed.kind)
    assert.ok(text(html).endsWith(line), `${closed.kind}: ${text(html)}`)
    assert.deepEqual(links(html), expected, closed.kind)
    assert.doesNotMatch(html, /<textarea/, `${closed.kind}: no message box`)
    assert.deepEqual(buttons(html), [], `${closed.kind}: no buttons under the reply`)
  }
}))

test('the way back from a chat: Campus Bot on a phone, the course, and the Dashboard one tap away', async () => withMocks({}, async () => {
  const { CampusBotTrail } = require(path.join(root, 'components/student/campus-bot/CampusBotTrail.tsx'))
  const html = renderToStaticMarkup(h(CampusBotTrail, { courseHref: `/courses/${ACC}` }))
  assert.deepEqual(links(html), [['/campus-bot', '‹ Back to Campus Bot'], [`/courses/${ACC}`, '‹ Back to course'],
    ['/dashboard', 'Go to Dashboard']])
  assert.match(html, /class="student-focus-control campus-bot-trail-phone"/)
  assert.match(html, /<span class="campus-bot-trail-wide">Go to <\/span>Dashboard/, 'a phone reads “Dashboard”')
  const css = fs.readFileSync(path.join(root, 'styles/campus-bot-page.css'), 'utf8')
  const wide = css.slice(css.indexOf('@media (min-width: 834px)'))
  assert.match(css, /^\.campus-bot-trail \.campus-bot-trail-wide \{ display: none; \}$/m)
  assert.match(wide, /\.campus-bot-trail \.campus-bot-trail-phone \{ display: none; \}/,
    'from 834px the chats list is beside the chat, so Back to Campus Bot goes')
  assert.match(css, /\.student-page-trail\.campus-bot-trail \{ gap: 12px; \}/)
  const { StudentTrail } = require(path.join(root, 'components/student/StudentTrail.tsx'))
  const back = renderToStaticMarkup(h(StudentTrail, { back: { href: `/campus-bot/${ACC}/${CHAT}`, label: 'Back to chat' } }))
  assert.deepEqual(links(back), [[`/campus-bot/${ACC}/${CHAT}`, '‹ Back to chat'], ['/dashboard', 'Go to Dashboard']])
  // A practice run hides the band's trail (styles/student-app.css); a quiz opened from a chat keeps this one.
  assert.match(back, /<nav aria-label="Back to" class="student-page-trail" data-trail-back="">/)
  const studentCss = fs.readFileSync(path.join(root, 'styles/student-app.css'), 'utf8')
  assert.match(studentCss, /\.student-page-root:has\(\.ai-practice-run\):not\(:has\(\.ai-practice-summary\)\) \.student-page-trail,/)
  assert.match(css, /^\.student-page-root:has\(\.ai-practice-run\):not\(:has\(\.ai-practice-summary\)\) \.student-page-trail\[data-trail-back\] \{ display: flex; \}$/m,
    'one more attribute than the rule that hides it, so it wins wherever it sits')
  const plain = renderToStaticMarkup(h(StudentTrail, { code: ACC.toUpperCase(), courseHref: `/courses/${ACC}` }))
  assert.doesNotMatch(plain, /data-trail-back/, 'every other trail still gives way to a practice run')
  // On the dark bar the Campus Bot image keeps the white face it has on paper.
  assert.match(css, /^\.student-nav-link \.student-campus-bot-mark \{ border-radius: 9999px; background: #fff; \}$/m)
  // A long chat title ends in an ellipsis inside its folder, and its date stays whole.
  assert.match(css, /^\.campus-bot-folder-chats \{ display: grid; grid-template-columns: minmax\(0, 1fr\);/m)
  assert.match(css, /^\.campus-bot-chat-title \{ flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; \}$/m)
  assert.match(css, /^\.campus-bot-chat-date \{ flex: none;/m)
  // A source number is a short link: its tap area grows by padding that a matching negative margin keeps off the line.
  assert.match(css, /^\.campus-bot-source-link \{ margin: 0 -6px; padding: 12px 6px; /m)
  // Navy and bold like every link students see, never underlined (styles/student-links.test.cjs checks every sheet).
  assert.match(css, /^\.campus-bot-source-link \{[^}]* color: var\(--student-primary\); font-weight: 700; text-decoration: none; \}$/m)
}))

test('the menu offers Campus Bot from the first paint: the root layout reads the switch for a signed-in student only',
  async () => withTsx(async () => {
    const { NavigationSessionProvider, useNavigationSession } = require(path.join(root, 'components/auth/NavigationSession.tsx'))
    const Probe = () => { const { signedIn, campusBot } = useNavigationSession(); return h('p', null, `${signedIn}:${campusBot}`) }
    const first = (initial, initialCampusBot) =>
      text(renderToStaticMarkup(h(NavigationSessionProvider, { initial, initialCampusBot }, h(Probe))))
    assert.equal(first('signed-in', true), 'true:true')
    assert.equal(first('signed-in', false), 'true:false')
    assert.equal(first('signed-in', undefined), 'true:false', 'closed until a read says it is open')
    assert.equal(first('signed-out', true), 'false:false', 'never for a signed-out visitor')
    assert.equal(first('unknown', true), 'false:false')
    const layout = fs.readFileSync(path.join(root, 'app/layout.tsx'), 'utf8')
    assert.match(layout, /const campusBot = chrome === 'signed-in' && await readCampusBotPageOpen\(\)/)
    assert.match(layout, /<NavigationSessionProvider initial=\{chrome\} initialCampusBot=\{campusBot\}>/)
  }))

test('the delete control names itself; a deleted chat leaves its line for the list', async () => withMocks({}, async () => {
  const { DeleteChat } = require('./DeleteChat.tsx')
  const html = renderToStaticMarkup(h(DeleteChat, { chatId: CHAT, ...HREFS }))
  assert.match(html, /<button[^>]*aria-label="Delete chat"/)
  assert.match(html, /<svg[^>]*aria-hidden="true"/)
  const { FlashLine } = require('./FlashLine.tsx')
  assert.equal(renderToStaticMarkup(h(FlashLine)), '<p role="status" class="campus-bot-flash"></p>',
    'the status region is on the page before its line')
  const flash = require('./flash.ts')
  flash.setFlash('Chat deleted.')
  assert.equal(flash.peekFlash(), 'Chat deleted.')
  flash.clearFlash()
  assert.equal(flash.peekFlash(), null)
}))

// What the pages read --------------------------------------------------------------------------------------------------
function loadMocks(state) {
  const calls = []
  const client = { rpc: async (name, args) => { calls.push([name, args]); return { data: state.rpc[name] ?? null, error: null } } }
  return { calls, client, mocks: {
    '@/lib/supabase/server': { createClient: async () => client },
    '@/lib/auth/student-state': { getStudentSessionContext: async () => state.signedIn === false ? null
      : { user: { id: USER }, sessionId: 'session' } },
    '@/lib/campus-bot/page-switch': { readCampusBotPageOpen: async () => state.open !== false },
    '@/lib/courses/read-model': {
      getCurrentStudentCoursesForVerifiedStudent: async (_client, user, options) => {
        calls.push(['courses', user.id, options]); return state.courses },
      isActionableStudentCourse: course => course.repository.state === 'shelved' && course.content.state === 'ready' },
    '@/lib/campus-bot/service': { sharedEnv: () => ({ notice: async () => 'free-pass' }) },
    '@/lib/campus-bot/features': { readCampusBotFeatures: async () => state.features ?? { explain: false, ask: false,
      topicSets: true } },
    '../courses/[slug]/notes/load': { getNotesForVerifiedStudent: async (_client, slug) => {
      calls.push(['notes', slug]); return state.notes } },
    '@/components/student/result-state': { redirectForStudentState: (status, back) => {
      throw new Error(`redirect:${status}:${back}`) } },
  } }
}
const course = (id, slug, code, title, notes = true, state = 'ready') => ({ code, title,
  repository: { state: 'shelved', repositoryCourseId: id, route: { slug } },
  content: state === 'ready' ? { state, study: { notes, cbtPractice: true, theory: false, overview: false } } : { state } })
const listed = { chats: [
  { id: CHAT, course_id: COURSE, title: 'What is a ledger?', message_count: 4, last_message_at: '2026-12-12T10:00:00Z' },
  { id: ITEM, course_id: EARLIER, title: 'Business plans', message_count: 2, last_message_at: '2026-11-02T09:00:00Z' }],
  courses: [{ id: COURSE, content_key: ACC, code: 'ACC101', title: 'Introduction to Financial Accounting I' },
    { id: EARLIER, content_key: ENT, code: 'ENT211', title: 'Entrepreneurship and Innovation' }],
  keep: '6-months', saved_messages: 6, exam_open: false, funded: true }

test('the list: current courses with a study guide (Direct Entry asked for), their chats, earlier courses and the keep period', async () => {
  const state = { rpc: { list_my_campus_bot_chats: listed }, courses: { status: 'ok', courses: [
    course(COURSE, ACC, 'ACC101', 'Introduction to Financial Accounting I'),
    course(ITEM2, 'principles-economics-1', 'ECO101', 'Principles of Economics I', false),
    course('91000000-0000-4000-8000-00000000000a', 'business-law', 'BUS101', 'Business Law', true, 'locked')] } }
  const { mocks, calls, client } = loadMocks(state)
  await withMocks(mocks, async () => {
    const { readCampusBotList } = require('./load.ts')
    const read = await readCampusBotList({ client, user: { id: USER } })
    assert.deepEqual(read, { current: [{ courseId: COURSE, slug: ACC, code: 'ACC101',
      title: 'Introduction to Financial Accounting I', current: true, chats: [CHAT_ROW] }],
    earlier: [{ courseId: EARLIER, slug: ENT, code: 'ENT211', title: 'Entrepreneurship and Innovation', current: false,
      chats: [{ id: ITEM, title: 'Business plans', lastMessageAt: '2026-11-02T09:00:00Z' }] }],
    keep: '6-months', hasChats: true, savedMessages: 6, send: { state: 'open' } })
    assert.deepEqual(calls.find(call => call[0] === 'courses'), ['courses', USER, { directEntry: true }])
    state.rpc.list_my_campus_bot_chats = { ...listed, funded: false }
    assert.deepEqual((await readCampusBotList({ client, user: { id: USER } })).send,
      { state: 'not-entitled', notice: 'free-pass' })
    state.rpc.list_my_campus_bot_chats = { ...listed, exam_open: true, funded: false }
    assert.deepEqual((await readCampusBotList({ client, user: { id: USER } })).send, { state: 'exam-open' })
    state.rpc.list_my_campus_bot_chats = { ...listed, extra: true }
    assert.equal(await readCampusBotList({ client, user: { id: USER } }), null, 'an answer it cannot trust is not shown')
    state.rpc.list_my_campus_bot_chats = listed
    state.courses = { status: 'unavailable' }
    assert.equal(await readCampusBotList({ client, user: { id: USER } }), null)
  })
})

test('a saved chat as the page shows it: turns in order, flashcards as a set, sources with their place now', async () => {
  const state = { rpc: { get_my_campus_bot_chat: { state: 'ok',
    chat: { id: CHAT, course_id: COURSE, title: 'What is a ledger?', message_count: 4, last_message_at: '2026-12-12T10:00:00Z' },
    messages: [
      { seq: 1, role: 'student', text: 'What is a ledger?', reply: null, action: null, topic_item_id: null, sources: [],
        created_at: '2026-12-12T09:59:00Z' },
      { seq: 2, role: 'bot', text: 'The book of accounts.', reply: { in_notes: true, verdict: 'none', check: 'What does it hold?',
        memory_trick: null }, action: null, topic_item_id: null, created_at: '2026-12-12T09:59:05Z',
      sources: [{ kind: 'guide', item_id: ITEM, ordinal: 2, topic_number: 3, lesson: '3.2', linked: true }] },
      { seq: 3, role: 'student', text: 'Make flashcards', reply: null, action: 'flashcards', topic_item_id: ITEM, sources: [],
        created_at: '2026-12-12T10:00:00Z' },
      { seq: 4, role: 'bot', text: '', reply: { cards: [{ term: 'Ledger', meaning: 'The book of accounts.' }] },
        action: null, topic_item_id: ITEM, sources: [], created_at: '2026-12-12T10:00:05Z' }] } } }
  const { mocks, calls, client } = loadMocks(state)
  await withMocks(mocks, async () => {
    const { readSavedChat } = require('./load.ts')
    const saved = await readSavedChat({ client, user: { id: USER } }, CHAT)
    assert.deepEqual(saved, { courseId: COURSE, title: 'What is a ledger?', revision: 4, turns: [
      { id: 'saved-1', role: 'student', text: 'What is a ledger?', topicItemId: null },
      { id: 'saved-2', role: 'bot', text: 'The book of accounts.', inNotes: true, verdict: 'none', check: 'What does it hold?',
        memoryTrick: null, sources: [{ itemId: ITEM, topicNumber: 3, lesson: '3.2', linked: true }] },
      { id: 'saved-3', role: 'student', text: 'Make flashcards', topicItemId: ITEM, action: 'flashcards' },
      { id: 'saved-4', role: 'bot', text: '', cards: [{ term: 'Ledger', meaning: 'The book of accounts.' }] }] })
    assert.deepEqual(calls, [['get_my_campus_bot_chat', { p_chat_id: CHAT }]])
    assert.equal(await readSavedChat({ client, user: { id: USER } }, 'not-a-chat'), null, 'never asked about')
    assert.equal(calls.length, 1)
    state.rpc.get_my_campus_bot_chat = { state: 'not-found' }
    assert.equal(await readSavedChat({ client, user: { id: USER } }, CHAT), null)
    state.rpc.get_my_campus_bot_chat = { state: 'ok', chat: {}, messages: [] }
    assert.equal(await readSavedChat({ client, user: { id: USER } }, CHAT), 'unavailable')
  })
})

test('a saved reply with its kind: the kind, the topics it offers and what they ask; one saved before keeps its shape', async () => {
  const bot = (seq, text, reply, sources = []) => ({ seq, role: 'bot', text, reply, action: null, topic_item_id: null, sources,
    created_at: '2026-12-15T10:00:00Z' })
  const kinded = { kind: 'clarify', in_notes: false, verdict: 'none', check: null, memory_trick: null, topics: [ITEM2, ITEM],
    topic_action: 'explain-topic' }
  const state = { rpc: { get_my_campus_bot_chat: { state: 'ok',
    chat: { id: CHAT, course_id: COURSE, title: 'Explain to me', message_count: 4, last_message_at: '2026-12-15T10:00:00Z' },
    messages: [
      { seq: 1, role: 'student', text: 'Explain to me', reply: null, action: null, topic_item_id: null, sources: [],
        created_at: '2026-12-15T09:59:00Z' },
      bot(2, 'Which topic do you mean?', kinded),
      { seq: 3, role: 'student', text: 'I don’t think so', reply: null, action: null, topic_item_id: ITEM, sources: [],
        created_at: '2026-12-15T09:59:30Z' },
      bot(4, 'Your study guide says a ledger holds accounts.', { kind: 'pushback', in_notes: true, verdict: 'none',
        check: null, memory_trick: null }, [{ kind: 'guide', item_id: ITEM, ordinal: 2, topic_number: 3, lesson: '3.2',
        linked: true }])] } } }
  const { mocks, client } = loadMocks(state)
  await withMocks(mocks, async () => {
    const { readSavedChat } = require('./load.ts')
    const saved = await readSavedChat({ client, user: { id: USER } }, CHAT)
    assert.deepEqual(saved.turns[1], { id: 'saved-2', role: 'bot', text: 'Which topic do you mean?', kind: 'clarify',
      topics: [ITEM2, ITEM], topicAction: 'explain-topic', inNotes: false, verdict: 'none', check: null, memoryTrick: null,
      sources: [] })
    assert.deepEqual(saved.turns[3], { id: 'saved-4', role: 'bot', text: 'Your study guide says a ledger holds accounts.',
      kind: 'pushback', topics: [], topicAction: null, inNotes: true, verdict: 'none', check: null, memoryTrick: null,
      sources: [{ itemId: ITEM, topicNumber: 3, lesson: '3.2', linked: true }] })
    for (const wrong of [{ kind: 'joke' }, { topics: ['T3'] }, { topic_action: 'quiz' }, { sources: [] }]) {
      state.rpc.get_my_campus_bot_chat.messages[1] = bot(2, 'Which topic do you mean?', { ...kinded, ...wrong })
      assert.equal(await readSavedChat({ client, user: { id: USER } }, CHAT), 'unavailable', JSON.stringify(wrong))
    }
  })
})

test('the topics a chat offers: the guide’s order, enough text for flashcards and a quiz, and the quiz switch', async () => {
  const words = count => Array.from({ length: count }, (_, index) => `word${index}`).join(' ')
  const state = { rpc: {}, notes: { status: 'ready', notes: [
    { itemId: ITEM, title: 'The ledger', body: words(200) }, { itemId: ITEM2, title: 'Trial balance', body: words(20) }] } }
  const { mocks, client } = loadMocks(state)
  await withMocks(mocks, async () => {
    const { readGuideTopics } = require('./load.ts')
    // Numbered as the topic pages are (/courses/<slug>/notes/<n>): by place in the guide.
    assert.deepEqual(await readGuideTopics({ client, user: { id: USER } }, ACC), { topics: [
      { itemId: ITEM, number: 1, title: 'The ledger', practice: true },
      { itemId: ITEM2, number: 2, title: 'Trial balance', practice: false }], quiz: true })
    state.features = { explain: true, ask: true, topicSets: false }
    assert.equal((await readGuideTopics({ client, user: { id: USER } }, ACC)).quiz, false)
    state.notes = { status: 'locked' }
    assert.equal(await readGuideTopics({ client, user: { id: USER } }, ACC), null)
  })
})

test('switched off, every Campus Bot page is not found, before anything else is read', async () => {
  const { mocks, calls } = loadMocks({ rpc: {}, open: false })
  await withMocks({ ...mocks, '@/components/auth/StudentAccessGate': { StudentAccessGate: () => null } }, async () => {
    await assert.rejects(require('./page.tsx').default(), /notFound/)
    await assert.rejects(require('./[slug]/page.tsx').default({ params: Promise.resolve({ slug: ACC }) }), /notFound/)
    await assert.rejects(require('./[slug]/[chatId]/page.tsx').default({ params: Promise.resolve({ slug: ACC, chatId: CHAT }) }),
      /notFound/)
    const { openCampusBot } = require('./load.ts')
    await assert.rejects(openCampusBot('/campus-bot'), /notFound/)
    assert.deepEqual(calls, [])
  })
})

/** A page, through its access gate, with the loader's answers. */
async function page(file, params, answers) {
  const mocks = {
    '@/components/auth/StudentAccessGate': { StudentAccessGate: () => null },
    '@/lib/campus-bot/page-switch': { readCampusBotPageOpen: async () => true },
    pathname: answers.pathname,
  }
  const loader = { openCampusBot: async () => ({ client: {}, user: { id: USER } }),
    readCampusBotList: async () => answers.list, readSavedChat: async () => answers.saved,
    readGuideTopics: async () => answers.guide ?? { topics: TOPICS, quiz: true } }
  for (const name of ['./load', '../load', '../../load']) mocks[name] = loader
  let html = null
  await withMocks(mocks, async () => {
    const Page = require(file).default
    const gated = await Page({ params: Promise.resolve(params) })
    const child = gated.props.children('page-token')
    html = renderToStaticMarkup(await child.type(child.props))
  })
  return html
}

test('the list page: the Campus Bot title with its image, the list, and a neutral line when no course has a study guide', async () => {
  const html = await page('./page.tsx', {}, { list: list(), pathname: '/campus-bot' })
  assert.match(html, /<h1 class="student-page-band-title" data-icon="">.*<img src="\/landing\/campus-bot\.png" alt="" class="student-campus-bot-mark"\/>Campus Bot<\/h1>/)
  assert.match(text(html), /^‹ Back to Dashboard Campus Bot Your courses ACC101/)
  const empty = await page('./page.tsx', {}, { list: list({ current: [] }), pathname: '/campus-bot' })
  assert.match(text(empty), /Your courses don’t have a study guide yet\. My Courses$/)
  assert.deepEqual(links(empty).at(-1), ['/my-courses', 'My Courses'])
  const failed = await page('./page.tsx', {}, { list: null, pathname: '/campus-bot' })
  assert.match(text(failed), /We couldn’t load your courses\. Try again$/)
})

test('a new chat: “Ask about ACC101”, what it answers from, the ways back, and the chats beside it', async () => {
  const html = await page('./[slug]/page.tsx', { slug: ACC }, { list: list({ current: [folder({ chats: [CHAT_ROW] })],
    hasChats: true }), pathname: `/campus-bot/${ACC}` })
  assert.match(text(html), /^‹ Back to Campus Bot ‹ Back to course Go to Dashboard Ask about ACC101 Campus Bot answers from your ACC101 study guide\. Your courses/)
  assert.match(html, /<section class="campus-bot-shell"><aside class="campus-bot-side" aria-label="Your courses">/)
  assert.match(html, /Explain a topic simply/)
  await assert.rejects(page('./[slug]/page.tsx', { slug: 'business-law' }, { list: list(), pathname: '/campus-bot/business-law' }),
    /notFound/, 'a course that is not the student’s is not found')
})

test('a saved chat: its title with Delete chat, its course, its turns; under another course’s address it moves to its own', async () => {
  const saved = { courseId: COURSE, title: 'What is a ledger?', revision: 2, turns: [
    { id: 'saved-1', role: 'student', text: 'What is a ledger?', topicItemId: null },
    { id: 'saved-2', role: 'bot', text: 'The book of accounts.', inNotes: true, verdict: 'none', check: null,
      memoryTrick: null, sources: [] }] }
  const answers = { list: list({ current: [folder({ chats: [CHAT_ROW] })], hasChats: true }), saved,
    pathname: `/campus-bot/${ACC}/${CHAT}` }
  const html = await page('./[slug]/[chatId]/page.tsx', { slug: ACC, chatId: CHAT }, answers)
  assert.match(text(html), /^‹ Back to Campus Bot ‹ Back to course Go to Dashboard ACC101 · Introduction to Financial Accounting I What is a ledger\? Delete chat Your courses/)
  assert.match(html, /<div class="student-page-band-title-row"><h1 class="student-page-band-title">What is a ledger\?<\/h1><button/)
  assert.match(text(html), /You What is a ledger\? Campus Bot The book of accounts\./)
  await assert.rejects(page('./[slug]/[chatId]/page.tsx', { slug: ENT, chatId: CHAT }, answers),
    new RegExp(`redirect:/campus-bot/${ACC}/${CHAT}`))
  await assert.rejects(page('./[slug]/[chatId]/page.tsx', { slug: ACC, chatId: 'nope' }, answers), /notFound/)
  const gone = await page('./[slug]/[chatId]/page.tsx', { slug: ACC, chatId: CHAT }, { ...answers, saved: null })
  assert.match(text(gone), /This chat was deleted\. New chat$/)
  const earlier = { ...answers, list: list({ current: [], earlier: [folder({ current: false, chats: [CHAT_ROW] })],
    hasChats: true }) }
  assert.match(text(await page('./[slug]/[chatId]/page.tsx', { slug: ACC, chatId: CHAT }, earlier)),
    /ACC101 isn’t one of your current courses\.$/)
  const goneEarlier = await page('./[slug]/[chatId]/page.tsx', { slug: ACC, chatId: CHAT }, { ...earlier, saved: null })
  assert.match(text(goneEarlier), /This chat was deleted\.$/, 'no New chat for a course that is not current')
})

test('a quiz opened from a chat goes back to that chat, only for the student’s own chat about this course', async () => {
  const SET = '91000000-0000-4000-8000-00000000000b'
  const question = index => ({ id: `ai_${String(index).repeat(24)}`, prompt: `Question ${index}?`,
    options: ['Right', 'Wrong one', 'Wrong two', 'Wrong three'], correctOption: 0, explanation: 'Because the guide says so.',
    section: 'Accounts', sourceQuote: 'the guide says so' })
  const view = { generationId: SET, createdAt: '2026-12-12T10:00:00Z', fileName: null,
    topic: { itemId: ITEM, title: 'The ledger', number: 2 }, questions: [1, 2, 3, 4, 5].map(question) }
  const route = { slug: ACC, href: `/courses/${ACC}`, course: { slug: ACC, code: 'ACC 101', title: 'Static' } }
  const calls = []
  const quiz = async ({ chat, open = true, owner = COURSE }) => {
    let html = null
    await withMocks({
      pathname: `/courses/${ACC}/campus-bot/${SET}`,
      '@/components/auth/StudentAccessGate': { StudentAccessGate: () => null },
      '@/lib/supabase/server': { createClient: async () => ({ rpc: async (name, args) => {
        calls.push([name, args]); return { data: { state: 'ok', chat: { id: CHAT, course_id: owner } }, error: null } } }) },
      '@/lib/auth/student-state': { getStudentSessionContext: async () => ({ user: { id: USER }, sessionId: 'session' }) },
      '@/lib/ai-practice/topic-set-read': { readTopicSet: async () => ({ view, courseId: COURSE, pinned: false }) },
      '@/lib/courses/read-model': { getStudentCourseBySlugForVerifiedStudent: async () => ({ status: 'ok',
        course: { code: 'ACC101', title: 'Introduction to Financial Accounting I',
          repository: { repositoryCourseId: COURSE, route } } }) },
      '../../notes/load': { getNotesForVerifiedStudent: async () => ({ status: 'ready',
        notes: [{ itemId: 'other' }, { itemId: ITEM }] }) },
      '@/lib/campus-bot/page-switch': { readCampusBotPageOpen: async () => open },
      '@/components/student/result-state': { redirectForStudentState: status => { throw new Error(`redirect:${status}`) } },
    }, async () => {
      const Page = require(path.join(root, 'app/courses/[slug]/campus-bot/[setId]/page.tsx')).default
      const gated = await Page({ params: Promise.resolve({ slug: ACC, setId: SET }),
        searchParams: Promise.resolve(chat === undefined ? {} : { chat }) })
      const child = gated.props.children('page-token')
      html = renderToStaticMarkup(await child.type(child.props))
    })
    return html
  }
  const topicBack = [[`/courses/${ACC}`, '‹ Back to course'], ['/dashboard', 'Go to Dashboard'],
    [`/courses/${ACC}/notes/2`, 'Back to topic']]
  const fromChat = await quiz({ chat: CHAT })
  assert.deepEqual(links(fromChat).slice(0, 2), [[`/campus-bot/${ACC}/${CHAT}`, '‹ Back to chat'], ['/dashboard', 'Go to Dashboard']])
  assert.equal(text(fromChat).includes('Back to topic'), false, 'one way back: the chat')
  assert.match(text(fromChat), /ACC101 · Topic 2 The ledger/)
  assert.deepEqual(calls, [['get_my_campus_bot_chat', { p_chat_id: CHAT }]])
  calls.length = 0
  assert.deepEqual(links(await quiz({ chat: 'new' })).slice(0, 2), [[`/campus-bot/${ACC}`, '‹ Back to chat'],
    ['/dashboard', 'Go to Dashboard']], 'a chat not saved yet goes back to a new chat')
  assert.deepEqual(calls, [])
  assert.deepEqual(links(await quiz({ chat: CHAT, owner: EARLIER })), topicBack, 'a chat about another course')
  calls.length = 0
  for (const options of [{}, { chat: 'not-a-chat' }, { chat: CHAT, open: false }, { chat: [CHAT, CHAT] }]) {
    assert.deepEqual(links(await quiz(options)), topicBack, JSON.stringify(options))
  }
  assert.deepEqual(calls, [], 'never asked about unless the page is open and the id is a chat id')
})

test('each study guide lesson is a place a source line links to', async () => withMocks({}, async () => {
  const { GuideTopicBody } = require(path.join(root, 'app/courses/[slug]/guide.tsx'))
  const span = value => [{ text: value }]
  const topic = { title: 'The ledger', body: 'x', noteType: 'guide_topic', number: 3, mustKnow: span('Know this.'),
    lessons: [{ number: '3.1', title: 'Accounts', mustKnow: [{ type: 'paragraph', text: span('One.') }] },
      { number: '3.12', title: 'Balancing', mustKnow: [{ type: 'paragraph', text: span('Two.') }] }],
    recap: [{ type: 'paragraph', text: span('Recap.') }] }
  const html = renderToStaticMarkup(h(GuideTopicBody, { topic }))
  assert.match(html, /<section id="lesson-3-1" class="student-guide-lesson student-anchor" aria-label="Lesson 3\.1: Accounts">/)
  assert.match(html, /<section id="lesson-3-12" class="student-guide-lesson student-anchor"/)
}))
