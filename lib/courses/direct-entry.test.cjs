// lib/courses/direct-entry.test.cjs — The Direct Entry save acts only for the verified session's student, sends the whole
// choice in one database call and maps every refusal to a status the page can act on. Run with lib/auth/test-loader.cjs.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const Module = require('node:module')
const { randomUUID } = require('node:crypto')

const GST111 = '50000000-0000-4000-8000-000000000005'
const GST102 = '50000000-0000-4000-8000-000000000007'

function fixture() {
  const state = { enabled: true, context: { user: { id: 'student-a' }, sessionId: 'session-a' }, reply: null, throws: false }
  const calls = []
  const client = {
    async rpc(name, args) {
      calls.push(['rpc', name, args])
      if (state.throws) throw new Error('network failure')
      // As the database answers: the student's courses from the offer after the save, without repeats.
      return state.reply ?? { data: [...new Set(args.p_course_ids)].sort(), error: null }
    },
  }
  const mocks = {
    '@/lib/auth/config': { isStudentAuthEnabled: () => state.enabled },
    '@/lib/auth/account-continuity': {
      matchesAccountContinuityToken: (token, id, sid) => token === `${id}:${sid}`,
    },
    '@/lib/auth/student-state': { getStudentSessionContext: async (_response, supplied) => {
      assert.equal(supplied, client, 'the session is read on the client that writes')
      calls.push(['session'])
      return state.context
    } },
    '@/lib/supabase/server': { createClient: async () => { calls.push(['client']); return client } },
  }
  const original = Module._load
  Module._load = function (name, ...args) {
    if (Object.hasOwn(mocks, name)) return mocks[name]
    return original.call(this, name, ...args)
  }
  let module
  try {
    delete require.cache[require.resolve('./direct-entry.ts')]
    module = require('./direct-entry.ts')
  } finally { Module._load = original }
  const save = (courseIds, token = 'student-a:session-a') =>
    module.saveCurrentDirectEntryCourses({ courseIds }, {}, token)
  return { module, state, calls, save }
}

test('a save sends the ticked courses for the verified student in one call and returns them', async () => {
  const f = fixture()
  assert.deepEqual(await f.save([GST111, GST102]), { status: 'saved', courseIds: [GST111, GST102].sort() })
  assert.deepEqual(f.calls, [['client'], ['session'], ['rpc', 'save_direct_entry_courses', { p_course_ids: [GST111, GST102] }]],
    'no student id travels in the call: the database takes it from the session')
  assert.deepEqual(await f.save([GST111, GST111]), { status: 'saved', courseIds: [GST111] }, 'a repeated tick is one course')
  assert.deepEqual(await f.save([]), { status: 'saved', courseIds: [] }, 'unticking everything is a choice too')
})

test('no session, another session or switched-off sign-in never reaches the database', async () => {
  const f = fixture()
  f.state.context = null
  assert.deepEqual(await f.save([GST111]), { status: 'signed-out' })
  f.state.context = { user: { id: 'student-a' }, sessionId: 'session-a' }
  for (const token of [null, '', 'student-b:session-a', 'student-a:session-b']) {
    assert.deepEqual(await f.save([GST111], token), { status: 'session-changed' })
  }
  f.state.enabled = false
  assert.deepEqual(await f.save([GST111]), { status: 'unavailable' })
  assert.equal(f.calls.some(call => call[0] === 'rpc'), false)
})

test('every refusal and failure maps to a status; a reply that is not the choice is never reported saved', async () => {
  const f = fixture()
  for (const [error, status] of [
    [{ code: '42501', message: 'Account session required' }, 'signed-out'],
    [{ code: 'CI424', message: 'First-year GST courses are added at 200 Level' }, 'changed'],
    [{ code: 'CI424', message: 'Not a first-year GST course for this student this semester' }, 'changed'],
    [{ code: '22023', message: 'Course identities required' }, 'invalid-request'],
    [{ code: '40P01', message: 'deadlock detected' }, 'unavailable'],
    [{ code: 'PGRST000', message: 'down' }, 'unavailable'],
  ]) {
    f.state.reply = { data: null, error }
    assert.deepEqual(await f.save([GST111]), { status }, error.code)
  }
  for (const data of [[GST102], [GST111, GST102], [], null, 'GST111', [42]]) {
    f.state.reply = { data, error: null }
    assert.deepEqual(await f.save([GST111]), { status: 'unavailable' }, JSON.stringify(data))
  }
  f.state.reply = null
  f.state.throws = true
  assert.deepEqual(await f.save([GST111]), { status: 'unavailable' })
})

test('the command is the whole choice: course ids only, at most twenty, nothing else', () => {
  const { directEntryCommand, MAX_DIRECT_ENTRY_COURSES, DIRECT_ENTRY_PATH, DIRECT_ENTRY_API } = fixture().module
  assert.equal(MAX_DIRECT_ENTRY_COURSES, 20)
  assert.equal(DIRECT_ENTRY_PATH, '/my-courses/direct-entry')
  assert.equal(DIRECT_ENTRY_API, '/api/direct-entry-courses')
  assert.equal(directEntryCommand.safeParse({ courseIds: [] }).success, true)
  assert.equal(directEntryCommand.safeParse({ courseIds: [GST111, GST102] }).success, true)
  for (const input of [
    {}, { courseIds: null }, { courseIds: ['GST111'] }, { courseIds: [GST111], userId: randomUUID() },
    { courseIds: Array.from({ length: 21 }, () => randomUUID()) }, { courseIds: GST111 },
  ]) assert.equal(directEntryCommand.safeParse(input).success, false, JSON.stringify(input).slice(0, 80))
})
