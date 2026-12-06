// Phase 2 concurrency: stored standings never miss an answer saved across the close, polls never wait for a row lock,
// and simultaneous polls store a round once. Opt-in like the phase 1 database tests (ORIENTATION_DB_TEST=1).
const { test } = require('node:test')
const assert = require('node:assert/strict')
const f = require('./database-fixture.cjs')
const opt = { skip:!f.enabled,timeout:60_000 }
const pause = ms => new Promise(resolve => setTimeout(resolve,ms))
const within = (promise,ms,what) => Promise.race([promise,pause(ms).then(() => { throw new Error(`${what} waited more than ${ms} ms`) })])

test('polls do not wait for an answer saved across the close; a later tally includes it',opt,async () => f.fixture(async x => {
  x.command('lobby',null,null,1); x.join(x.players[0]); x.join(x.players[1])
  const round = x.command('start').questionId
  x.age(round,13.5) // closes in 1.5 seconds
  const [first,second] = x.players
  const claims = f.literal(JSON.stringify({ sub:first.user,session_id:first.session,role:'authenticated' }))
  // The answer is accepted now, but its transaction stays open past the close.
  const release = await f.hold(`set local role authenticated; set local request.jwt.claims = ${claims};
    select public.orientation_answer('${x.event}','${round}',0)`)
  let poll
  try {
    await pause(2_000)
    poll = f.background(f.as(second,`public.orientation_poll('${x.event}')`))
    const early = JSON.parse(await within(poll,3_000,'a poll beside an answer still committing'))
    assert.equal(early.question.correct,0)
    assert.equal(early.question.gotIt,false)
    assert.equal(f.sql(`select count(*) from private.orientation_tallies where event_id='${x.event}'`),'0',
      'no tally is frozen before the accepted answer commits')
  } finally { await release() }
  const state = x.poll(second)
  assert.equal(state.question.correct,0)
  assert.deepEqual(state.top.map(row => [row.name,row.score,row.position]),[[first.name+' Local',1,1],[second.name+' Local',0,2]])
  assert.deepEqual([state.me.score,state.me.position],[0,2])
  assert.equal(f.sql(`select s.score from private.orientation_tally_scores s join private.orientation_tallies t on t.id=s.tally_id
    join private.orientation_players p on p.id=s.player_id where t.event_id='${x.event}' and p.user_id='${first.user}'`),'1')
  assert.equal(x.poll(first).me.score,1)
}))

test('polls take no row locks: they answer while a host command, the round or the account row is locked',opt,async () => f.fixture(async x => {
  x.command('lobby',null,null,1); x.join(x.players[0])
  const round = x.command('start').questionId
  x.age(round,1); x.answer(x.players[0],round,0); x.age(round)
  for (const lock of [`select 1 from private.orientation_events where id='${x.event}' for update`,
    `select 1 from private.orientation_rounds where id='${round}' for update`,
    `select 1 from auth.users where id='${x.players[0].user}' for update`,
    `select 1 from auth.users where id='${x.host.user}' for update`]) {
    const release = await f.hold(lock)
    try {
      const player = JSON.parse(await within(f.background(f.as(x.players[0],`public.orientation_poll('${x.event}')`)),3_000,`a poll beside "${lock}"`))
      assert.equal(player.question.correct,0); assert.equal(player.me.score,1)
      const host = JSON.parse(await within(f.background(f.as(x.host,`public.orientation_host_state('${x.event}')`)),3_000,`a host poll beside "${lock}"`))
      assert.equal(host.players[0].score,1)
    } finally { await release() }
  }
}))

test('simultaneous polls store a round once, return immediately and agree once stored',opt,async () => f.fixture(async x => {
  x.command('lobby',null,null,1); for (const person of x.players) x.join(person)
  const round = x.command('start').questionId
  x.age(round,1); x.answer(x.players[0],round,0); x.answer(x.players[1],round,1); x.age(round)
  const polls = (await Promise.all(Array.from({ length:12 },(_,i) => f.background(f.as(x.players[i % 3],
    `public.orientation_poll('${x.event}')`))))).map(JSON.parse)
  assert.equal(f.sql(`select count(*) from private.orientation_tallies where event_id='${x.event}'`),'1')
  for (const state of polls) {
    assert.equal(state.question.correct,0)
    assert.equal(state.question.gotIt,state.question.selected===0)
    if (state.top.length===0) continue // The first transaction may still be storing the tally.
    assert.deepEqual(state.top.map(row => [row.score,row.position]),[[1,1],[0,2],[0,2]])
    assert.equal(state.me.position,state.me.score === 1 ? 1 : 2)
  }
  for (const person of x.players) {
    const state = x.poll(person)
    assert.deepEqual(state.top.map(row => [row.score,row.position]),[[1,1],[0,2],[0,2]])
    assert.equal(state.me.position,state.me.score === 1 ? 1 : 2)
  }
}))

test('End freezes the stored standings with a late joiner who has none, and a practice reset clears them',opt,async () => f.fixture(async x => {
  x.command('lobby',null,null,1); x.join(x.players[0]); x.join(x.players[1])
  let state = x.command('start')
  for (let number = 1; number <= 15; number++) {
    const round = state.questionId; x.age(round,1)
    x.answer(x.players[0],round,0); x.answer(x.players[1],round,number % 3 ? 0 : 1)
    if (number === 15) x.join(x.players[2])
    x.age(round); x.poll(x.players[0])
    state = number === 15 ? x.command('end',round) : x.command('next',round)
  }
  const frozen = JSON.parse(f.sql(`select jsonb_object_agg(p.first_name,jsonb_build_array(s.score,s.position))
    from private.orientation_final_scores s join private.orientation_players p on p.id=s.player_id where s.event_id='${x.event}'`))
  assert.deepEqual(frozen,{ [x.players[0].name]:[15,1],[x.players[1].name]:[10,2],[x.players[2].name]:[0,3] })
  assert.equal(x.poll(x.players[2]).me.position,3)
  // Enable reset only inside this reset's transaction, restoring the previous setting before commit.
  const resetSql = f.as(x.host, `public.orientation_host_command('${x.event}','reset','${state.questionId}')`)
    .replace('begin;', 'begin; create temporary table prior_reset_setting as select reset_allowed from private.orientation_settings for update; update private.orientation_settings set reset_allowed=true;')
    .replace('commit;', 'reset role; update private.orientation_settings set reset_allowed=(select reset_allowed from prior_reset_setting); commit;')
  const reset = JSON.parse(f.sql(resetSql))
  assert.equal(reset.phase,'draft'); assert.equal(reset.players.length,0)
  assert.equal(f.sql(`select count(*) from private.orientation_tallies where event_id='${x.event}'`),'0')
}))
