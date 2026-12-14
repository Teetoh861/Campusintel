// lib/campus-bot/course-chat.database.test.cjs — Real concurrent sessions against a LOCAL database for the Campus Bot
// page's saved chats (20261214100000_campus_bot_page.sql): two tabs never answer two messages at once or make two new
// chats, a double settlement saves once, a chat deleted while its reply is written keeps nothing and costs nothing, the
// daily job never waits on or deletes a chat a send holds, and a lost response is retried safely. Every racer queues
// behind a held lock first, so the race is real. Opt in, one file at a time:
//   CAMPUS_BOT_DB_TEST=1 CAMPUS_BOT_DB_CONTAINER=supabase_db_<isolated project> \
//     node -r ./lib/auth/test-loader.cjs scripts/dev-workflow/run-tests.cjs lib/campus-bot/course-chat.database.test.cjs
const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const { spawn, spawnSync } = require('node:child_process')
const { createBoundaryTools, until } = require('../payments/campus-bot-race-tools.cjs')

const enabled = process.env.CAMPUS_BOT_DB_TEST === '1'
const container = process.env.CAMPUS_BOT_DB_CONTAINER
if (enabled) assert.ok(container?.startsWith('supabase_db_') && container !== 'supabase_db_Campusintel',
  'set CAMPUS_BOT_DB_CONTAINER to the isolated test stack')
const psql = ['exec', '-i', container, 'psql', '-U', 'postgres', '-d', 'postgres', '-XAtq', '-v', 'ON_ERROR_STOP=1']
const GST111 = '40000000-0000-4000-8000-000000000008'
const BUA = '10000000-0000-4000-8000-000000000002'
const L200 = '20000000-0000-4000-8000-000000000002'
const FIRST = '30000000-0000-4000-8000-000000000001'
const CHAT_USAGE = `'{"provider":"anthropic","model":"claude-haiku-5-5","inputTokens":6000,"outputTokens":350,"cacheReadInputTokens":0,"cacheCreationInputTokens":0}'`
const REPLY = `'{"text":"Notes keep what you hear in your own words.","in_notes":true,"verdict":"none","check":null,"memory_trick":null}'`
const users = []
let saved

function sql(statement) {
  const result = spawnSync('docker', psql, { input: statement, encoding: 'utf8' })
  assert.equal(result.status, 0, result.stderr)
  return result.stdout.trim()
}
function background(statement) {
  const child = spawn('docker', [...psql, '-c', `set statement_timeout = '30s'; set lock_timeout = '30s'; ${statement}`],
    { stdio: ['ignore', 'pipe', 'pipe'] })
  let out = ''
  let error = ''
  child.stdout.on('data', value => { out += value })
  child.stderr.on('data', value => { error += value })
  return new Promise((resolve, reject) => child.on('error', reject).on('close', code => {
    if (code !== 0) reject(new Error(error)); else resolve(out.trim().split('\n').pop())
  }))
}
const json = text => JSON.parse(text)
const service = call => `set role service_role; select ${call}::text;`
const tools = createBoundaryTools({ sql, psql })

/** Hold the student's lock until every racer is queued behind it, then let them all go. */
async function raceBehind(lockKey, racers) {
  const marker = `chat-holder-${randomUUID()}`
  const holder = background(`/* ${marker} */ begin;
    select pg_advisory_xact_lock(hashtextextended('${lockKey}', 0)); select pg_sleep(300); commit;`).catch(() => undefined)
  await until(() => sql(`select count(*) from pg_stat_activity where wait_event = 'PgSleep'
    and query like '%${marker}%'`) !== '0', 'the lock holder')
  const tags = racers.map(() => `chat-racer-${randomUUID()}`)
  const running = racers.map((statement, i) => background(`/* ${tags[i]} */ ${statement}`))
  await until(() => Number(sql(`select count(*) from pg_stat_activity where wait_event_type = 'Lock'
    and (${tags.map(tag => `query like '%${tag}%'`).join(' or ')}) and query not like '%pg_stat_activity%'`))
    >= racers.length, 'every racer to queue')
  sql(`select pg_terminate_backend(pid) from pg_stat_activity where query like '%${marker}%'
    and query not like '%pg_stat_activity%'`)
  await holder
  return Promise.all(running)
}

/** A confirmed student with one session and the free month (Standard Campus Bot limits), on BUA 200 Level. */
function student() {
  const user = randomUUID()
  const session = randomUUID()
  users.push(user)
  sql(`insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,
    raw_user_meta_data,created_at,updated_at) values('00000000-0000-0000-0000-000000000000','${user}','authenticated',
    'authenticated','bot-chat-race-${user}@example.test','fixture-only',now(),'{}','{}',now(),now());
    insert into auth.sessions(id,user_id,created_at,updated_at) values('${session}','${user}',now(),now());
    update public.profiles set first_name='Ada',department_id='${BUA}',academic_level_id='${L200}',
      academic_period_id='${FIRST}' where id='${user}';
    insert into public.entitlement_grants(user_id,source,starts_at,ends_at,ai_terms,ai_units,created_by)
      values('${user}','early_access',clock_timestamp()-interval '1 day',clock_timestamp()+interval '20 days','uncapped',null,'race');`)
  return { user, session }
}
const lockKey = p => `ai-practice-generation:${p.user}`
const quoted = value => value === null ? 'null' : `'${value}'`
const begin = (p, request, chat = null) => service(`public.begin_campus_bot_course_chat('${p.session}','${request}',
  '${GST111}',${quoted(chat)},null,'What is note-taking?',true)`)
const finish = (p, reply) => service(`public.finish_campus_bot_course_chat('${p.user}','${reply}','answered',
  'What is note-taking?',null,null,${REPLY},'[]','course-chat-v1',${CHAT_USAGE})`)
const removeChat = (p, chat) => `set role authenticated; set request.jwt.claims = '${JSON.stringify(
  { sub: p.user, role: 'authenticated', session_id: p.session })}'; select public.delete_my_campus_bot_chat('${chat}')::text;`
const settledAs = reply => sql(`select state||':'||charged_tokens from private.campus_bot_replies where id='${reply}'`)
const chatsOf = p => sql(`select coalesce(string_agg(id::text, ',' order by id), '') from private.campus_bot_chats
  where user_id='${p.user}'`).split(',').filter(Boolean)
const messagesOf = chat => sql(`select coalesce(string_agg(seq||role, ',' order by seq), '') from
  private.campus_bot_chat_messages where chat_id='${chat}'`)
/** A chat with one answered message. */
function savedChat(p) {
  const started = json(sql(begin(p, randomUUID())))
  assert.equal(started.state, 'started', JSON.stringify(started).slice(0, 200))
  assert.equal(json(sql(finish(p, started.reply_id))).outcome, 'answered')
  return started.chat_id
}

before(() => {
  if (!enabled) return
  saved = sql('select course_chat_enabled from private.campus_bot_settings')
  sql('update private.campus_bot_settings set course_chat_enabled = true where singleton')
})
after(() => {
  if (!enabled) return
  sql(`update private.campus_bot_settings set course_chat_enabled = ${saved === 't'} where singleton`)
  const ids = users.map(id => `'${id}'`).join(',')
  if (users.length) assert.equal(sql(`delete from auth.users where id in (${ids});
    select (select count(*) from private.campus_bot_replies where user_id in (${ids}))
      + (select count(*) from private.campus_bot_chats where user_id in (${ids}));`), '0',
  'the race file leaves no Campus Bot rows behind')
})

test('two tabs: one new chat, one message answered at a time, and two settlements save once', { skip: !enabled }, async () => {
  const p = student()
  const fresh = (await raceBehind(lockKey(p), [begin(p, randomUUID()), begin(p, randomUUID())])).map(json)
  assert.deepEqual(fresh.map(result => result.state).sort(), ['busy', 'started'])
  assert.equal(chatsOf(p).length, 1, 'the tab told to wait made no chat')
  const first = fresh.find(result => result.state === 'started')
  const settled = (await raceBehind(lockKey(p), [finish(p, first.reply_id), finish(p, first.reply_id)])).map(json)
  assert.deepEqual(settled.map(result => result.state).sort(), ['already-finished', 'finished'])
  assert.equal(messagesOf(first.chat_id), '1student,2bot')
  assert.equal(settledAs(first.reply_id), 'consumed:7750', 'charged once')
  // Both tabs continue the same chat.
  const next = (await raceBehind(lockKey(p), [begin(p, randomUUID(), first.chat_id), begin(p, randomUUID(), first.chat_id)]))
    .map(json)
  assert.deepEqual(next.map(result => result.state).sort(), ['busy', 'started'])
  assert.equal(json(sql(finish(p, next.find(result => result.state === 'started').reply_id))).outcome, 'answered')
  assert.equal(messagesOf(first.chat_id), '1student,2bot,3student,4bot', 'in order, nothing lost or doubled')
})

test('a chat deleted while its reply is written keeps nothing and costs nothing, whichever goes first', { skip: !enabled }, async () => {
  const p = student()
  const chat = savedChat(p)
  const started = json(sql(begin(p, randomUUID(), chat)))
  assert.equal(started.state, 'started')
  assert.deepEqual(json(sql(removeChat(p, chat))), { state: 'deleted' })
  const late = json(sql(finish(p, started.reply_id)))
  assert.deepEqual([late.state, late.outcome, late.chat_deleted], ['finished', 'failed', true])
  assert.equal(settledAs(started.reply_id), 'released:0')
  assert.equal(messagesOf(chat), '')
  // The save and the delete at once: never a half-saved chat, and a charge only for a reply that was saved.
  const other = savedChat(p)
  const again = json(sql(begin(p, randomUUID(), other)))
  assert.equal(again.state, 'started')
  const [save, removed] = (await raceBehind(lockKey(p), [finish(p, again.reply_id), removeChat(p, other)])).map(json)
  assert.equal(removed.state, 'deleted')
  assert.deepEqual([chatsOf(p), messagesOf(other)], [[], ''])
  assert.equal(settledAs(again.reply_id), save.outcome === 'answered' ? 'consumed:7750' : 'released:0', save.outcome)
})

test('the daily job never waits on a chat a send holds, skips one being answered, and a re-run deletes nothing more', { skip: !enabled }, async () => {
  const p = student()
  const [writing, idle, held] = [savedChat(p), savedChat(p), savedChat(p)]
  sql(`update private.campus_bot_chats set last_message_at = clock_timestamp() - interval '400 days'
    where id in ('${writing}','${idle}','${held}')`)
  const started = json(sql(begin(p, randomUUID(), writing)))
  assert.equal(started.state, 'started')
  const holder = await tools.holdTransaction(`select 1 from private.campus_bot_chats where id = '${held}' for update`)
  try {
    // A wait would end in the statement timeout, and sql() would fail.
    sql(`set statement_timeout = '5s'; select private.purge_campus_bot_chats(2000);`)
  } finally { await holder.commit() }
  assert.deepEqual(chatsOf(p), [writing, held].sort(), 'only the idle chat past its keep period goes')
  assert.equal(json(sql(finish(p, started.reply_id))).outcome, 'answered', 'the reply is saved into its chat')
  sql('select private.purge_campus_bot_chats(2000);')
  assert.deepEqual(chatsOf(p), [writing], 'the held chat goes on the next run; the chat just answered is fresh again')
  sql('select private.purge_campus_bot_chats(2000);')
  assert.deepEqual(chatsOf(p), [writing], 'a re-run deletes nothing more')
  assert.equal(messagesOf(writing), '1student,2bot,3student,4bot')
  assert.equal(sql(`select count(*) from private.campus_bot_replies where user_id='${p.user}' and state='consumed'`), '4',
    'usage is never deleted')
})

test('a lost response: the retry waits, then gets the saved chat free; an abandoned request starts over and its late save keeps nothing', { skip: !enabled }, async () => {
  const p = student()
  const request = randomUUID()
  const first = json(sql(begin(p, request)))
  assert.equal(first.state, 'started')
  assert.equal(json(sql(begin(p, request))).state, 'busy', 'still being written')
  assert.equal(json(sql(finish(p, first.reply_id))).outcome, 'answered')
  assert.deepEqual(json(sql(begin(p, request))), { state: 'saved', chat_id: first.chat_id })
  assert.deepEqual(json(sql(begin(p, request, first.chat_id))), { state: 'saved', chat_id: first.chat_id })
  assert.equal(sql(`select count(*) from private.campus_bot_replies where user_id='${p.user}'`), '1', 'the retries are free')
  // The server sending the next message dies; its reservation lapses.
  const lost = randomUUID()
  const dead = json(sql(begin(p, lost, first.chat_id)))
  assert.equal(dead.state, 'started')
  sql(`update private.campus_bot_replies set reserved_at = reserved_at - interval '1 hour' where id = '${dead.reply_id}'`)
  const retry = json(sql(begin(p, lost, first.chat_id)))
  assert.equal(retry.state, 'started')
  assert.notEqual(retry.reply_id, dead.reply_id)
  assert.equal(json(sql(finish(p, dead.reply_id))).state, 'already-finished', 'the abandoned request saves nothing')
  assert.equal(settledAs(dead.reply_id), 'released:0')
  assert.equal(json(sql(finish(p, retry.reply_id))).outcome, 'answered')
  assert.equal(messagesOf(first.chat_id), '1student,2bot,3student,4bot')
})
