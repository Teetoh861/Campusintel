// Real PostgreSQL transactions prove that display work cannot queue phone or host connections.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const f = require('./database-fixture.cjs')
const { playerStateSchema, hostStateSchema, screenStateSchema } = require('./contract.ts')
const opt = { skip: !f.enabled, timeout: 60_000 }
const bounded = expression => `set local lock_timeout='250ms'; set local statement_timeout='1500ms'; ${expression}`

function closed(x) {
  x.command('lobby', null, null, 1)
  for (const p of x.players) x.join(p)
  const round = x.command('start').questionId
  x.age(round, 1)
  x.answer(x.players[0], round, 0)
  x.answer(x.players[1], round, 1)
  x.age(round)
  return round
}
function tally(x, round) {
  return f.sql(`select private.orientation_tally_base('${x.event}','${round}')`)
}
function readiness(x, round) {
  return f.sql(`select event_stats_ready from private.orientation_tallies where event_id='${x.event}' and round_id='${round}'`)
}

test('a second stats transaction and every projection return while the computing transaction is uncommitted', opt, async () => f.fixture(async x => {
  const round = closed(x), id = tally(x, round)
  const release = await f.hold(`select private.orientation_store_event_stats('${x.event}','${round}',${id})`)
  try {
    assert.equal(readiness(x, round), 'f')
    await f.background(`begin; ${bounded(`select private.orientation_store_event_stats('${x.event}','${round}',${id})`)}; commit;`)
    assert.equal(readiness(x, round), 'f', 'the losing transaction leaves the uncommitted computation alone')
    const requests = [
      [x.players[0], `public.orientation_poll('${x.event}')`, playerStateSchema],
      [x.host, `public.orientation_host_state('${x.event}')`, hostStateSchema],
      [x.host, `public.orientation_screen('${x.event}')`, screenStateSchema],
    ]
    for (const [person, expression, schema] of requests) {
      const state = JSON.parse(await f.background(f.as(person, expression).replace('begin;', `begin; ${bounded('')}`)))
      schema.parse(state)
      assert.equal(state.room.question.correct, 0)
      assert.equal(state.room.question.counts, null)
      assert.equal(state.room.question.right, null)
      assert.equal(state.room.question.fastest, null)
      assert.deepEqual(state.room.facts, [])
      assert.deepEqual(state.room.moments, [])
      assert.deepEqual(state.room.top, [])
      if (person === x.players[0]) {
        assert.equal(state.question.correct, 0)
        assert.equal(state.question.selected, 0)
        assert.equal(state.question.gotIt, true)
        assert.equal(state.me.score, 1)
      }
    }
    // Next is independent of the display claim and still obeys the existing six-second gate.
    const moved = JSON.parse(await f.background(f.as(x.host, `public.orientation_host_command('${x.event}','next','${round}')`)
      .replace('begin;', `begin; ${bounded('')}`)))
    assert.equal(moved.number, 2)
  } finally { await release() }
  const state = x.poll(x.players[0])
  assert.equal(readiness(x, round), 't')
  assert.equal(state.room.top.length, 3)
  assert.equal(f.sql(`select count(*) from private.orientation_round_stats where round_id='${round}'`), '1')
}))

test('a busy base tally returns stored standings until a later poll includes the closed round', opt, async () => f.fixture(async x => {
  const round = closed(x)
  const release = await f.hold(`select private.orientation_tally_base('${x.event}','${round}')`)
  try {
    assert.equal(f.sql(`begin; ${bounded(`select private.orientation_tally_base('${x.event}','${round}') is null`)}; commit;`), 't')
    const state = JSON.parse(await f.background(f.as(x.players[0], `public.orientation_poll('${x.event}')`)
      .replace('begin;', `begin; ${bounded('')}`)))
    playerStateSchema.parse(state)
    assert.equal(state.question.correct, 0)
    assert.equal(state.question.gotIt, true)
    assert.deepEqual(state.top, [])
    assert.equal(state.me.score, 0, 'no uncommitted standings are invented')
    const host = JSON.parse(await f.background(f.as(x.host, `public.orientation_host_state('${x.event}')`)
      .replace('begin;', `begin; ${bounded('')}`)))
    hostStateSchema.parse(host)
    assert.ok(host.players.every(p => p.score === 0))
  } finally { await release() }
  const state = x.poll(x.players[0])
  assert.equal(state.me.score, 1)
  assert.deepEqual(state.room.question.counts, [1, 1])
  assert.equal(state.room.top.length, 3)
}))

test('a failed stats insertion rolls back its claim and every partial display write; the next poll retries', opt, async () => f.fixture(async x => {
  const round = closed(x), id = tally(x, round)
  await assert.rejects(f.background(`begin;
    create function pg_temp.fail_stats() returns trigger language plpgsql as $$ begin raise exception 'injected stats failure'; end $$;
    create trigger fail_stats before insert on private.orientation_round_stats for each row execute function pg_temp.fail_stats();
    select private.orientation_store_event_stats('${x.event}','${round}',${id}); commit;`), /injected stats failure/)
  assert.equal(readiness(x, round), 'f')
  assert.equal(f.sql(`select count(*) from private.orientation_round_stats where round_id='${round}'`), '0')
  assert.equal(f.sql(`select max(streak) from private.orientation_tally_scores where tally_id=${id}`), '0')
  const state = x.poll(x.players[0])
  assert.equal(state.question.gotIt, true)
  assert.equal(state.personal.streak, 1)
  assert.equal(readiness(x, round), 't')
  assert.equal(state.room.question.right, 1)
}))

test('a busy predecessor defers display stats instead of storing an incomplete streak or movement', opt, async () => f.fixture(async x => {
  const first = closed(x)
  const firstTally = tally(x, first)
  const release = await f.hold(`select private.orientation_store_event_stats('${x.event}','${first}',${firstTally})`)
  let second
  try {
    second = x.command('next', first).questionId
    x.age(second, 1); x.answer(x.players[0], second, 0); x.age(second)
    const state = x.poll(x.players[0])
    assert.equal(state.question.gotIt, true)
    assert.equal(state.me.score, 2)
    assert.equal(readiness(x, second), 'f')
    assert.equal(state.room.question.counts, null)
  } finally { await release() }
  const state = x.poll(x.players[0])
  assert.equal(state.personal.streak, 2)
  assert.equal(state.personal.movement, 0)
  assert.equal(readiness(x, second), 't')
  assert.deepEqual(state.room.question.counts, [1, 0])
}))

test('a busy later tally uses the last committed standings, then catches up on the next poll', opt, async () => f.fixture(async x => {
  const first = closed(x)
  const prior = x.poll(x.players[0])
  assert.equal(prior.me.score, 1)
  const second = x.command('next', first).questionId
  x.age(second, 1); x.answer(x.players[0], second, 0); x.age(second)
  const release = await f.hold(`select private.orientation_tally_base('${x.event}','${second}')`)
  try {
    const state = JSON.parse(await f.background(f.as(x.players[0], `public.orientation_poll('${x.event}')`)
      .replace('begin;', `begin; ${bounded('')}`)))
    playerStateSchema.parse(state)
    assert.equal(state.question.gotIt, true)
    assert.deepEqual(state.me, prior.me, 'personal standings remain the last committed result')
    assert.deepEqual(state.top, prior.top, 'the losing poll never computes a live replacement leaderboard')
    assert.deepEqual(state.room.top, [])
    const host = JSON.parse(await f.background(f.as(x.host, `public.orientation_host_state('${x.event}')`)
      .replace('begin;', `begin; ${bounded('')}`)))
    assert.deepEqual(Object.fromEntries(host.players.map(p => [p.name, [p.score, p.position]])),
      Object.fromEntries(x.players.map((p, i) => [p.name + ' Local', [i === 0 ? 1 : 0, i === 0 ? 1 : 2]])))
  } finally { await release() }
  const caughtUp = x.poll(x.players[0])
  assert.equal(caughtUp.me.score, 2)
  assert.equal(caughtUp.personal.streak, 2)
  assert.equal(caughtUp.room.top[0].score, 2)
}))

