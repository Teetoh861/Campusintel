const { test } = require('node:test')
const assert = require('node:assert/strict')
const f = require('./database-fixture.cjs')
const opt = { skip:!f.enabled,timeout:60_000 }
const { practicePack } = require('../../scripts/orientation/fixtures.cjs')

test('official joins and the poll admit 100 and 200 level, refuse 300 level; practice admits all',opt,async () => f.fixture(async x => {
  f.sql(`update private.orientation_events set kind='official' where id='${x.event}'`)
  x.command('lobby')
  for (const [i,person] of x.players.entries()) {
    f.sql(`update public.profiles set academic_level_id=(select id from public.academic_levels where key='${[100,200,300][i]}-level') where id='${person.user}'`)
    assert.equal(x.poll(person).status,i===2?'ineligible':'join','dashboard reads this same status')
    assert.equal(x.join(person).status,i===2?'ineligible':'ok')
  }
  assert.equal(x.state().players.length,2)
  assert.equal(f.sql(`select count(*) from private.orientation_players where event_id='${x.event}' and department_id is not null and department_name='Business Administration'`),'2')
  f.sql(`update private.orientation_events set kind='practice' where id='${x.event}'`)
  assert.equal(x.poll(x.players[2]).status,'join')
  assert.equal(x.join(x.players[2]).status,'ok')
}))

test('short codes retry a clash, remain unique per event, and old codes still collect once',opt,async () => f.fixture(async x => {
  x.command('prizes',null,null,['Book','Bag']); x.command('lobby')
  x.join(x.players[0]); x.join(x.players[1])
  const players=x.state().players
  f.sql(`update private.orientation_events set phase='ended',ended_at=clock_timestamp(),frozen_prizes=prizes where id='${x.event}';
    insert into private.orientation_final_scores(event_id,player_id,score,time_us,position) values
    ('${x.event}','${players[0].id}',2,1000000,1),('${x.event}','${players[1].id}',1,1000000,2)`)
  // Roll back the injected generator as well as its receipts; no global test state survives.
  const clash=JSON.parse(f.sql(`begin; create sequence private.orientation_test_codes;
    create or replace function private.orientation_claim_code() returns text language sql volatile security definer set search_path='' as $$
      select case when nextval('private.orientation_test_codes')<=2 then 'K7P3XM' else 'Z2Y4X6' end $$;
    select private.orientation_finalize('${x.event}');
    select jsonb_agg(claim_code order by prize) from private.orientation_winners where event_id='${x.event}'; rollback;`).split('\n').filter(Boolean).at(-1))
  assert.deepEqual(clash,['K7P3XM','Z2Y4X6'])
  f.sql(`select private.orientation_finalize('${x.event}')`)
  const winners=x.state().winners
  assert.equal(new Set(winners.map(w=>w.code)).size,2)
  for(const winner of winners) assert.match(winner.code,/^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{6}$/)
  x.command('staff-add',null,null,null,x.staff.email)
  const code=winners[0].code.toLowerCase()
  const typed=code.slice(0,3)+' - '+code.slice(3)
  assert.equal(x.claim(x.staff,typed).status,'ok')
  const receipts=(await Promise.all([x.staff,x.host].map(person=>f.background(f.as(person,
    `public.orientation_staff_claim('${x.event}',${f.literal(typed)},true)`))))).map(JSON.parse)
  assert.ok(receipts[0].winner.collectedAt); assert.equal(receipts[0].winner.collectedAt,receipts[1].winner.collectedAt)
  f.sql(`update private.orientation_winners set claim_code='0123456789ABCDEF' where event_id='${x.event}' and player_id='${winners[1].playerId}'`)
  assert.equal(x.claim(x.staff,'0123 4567-89ab cdef').status,'ok')
  const other=crypto.randomUUID()
  try {
    f.call(x.host,`public.orientation_import('${other}',${f.literal(JSON.stringify(practicePack()))}::jsonb)`)
    f.sql(`insert into private.orientation_players(event_id,user_id,first_name,surname) values('${other}','${x.players[0].user}','Ada','Local');
      insert into private.orientation_winners(event_id,player_id,prize,prize_name,claim_code)
      select '${other}',id,1,'Book',${f.literal(winners[0].code)} from private.orientation_players where event_id='${other}'`)
    assert.equal(f.sql(`select count(*) from private.orientation_winners where claim_code=${f.literal(winners[0].code)}`),'2')
  } finally { f.sql(`delete from private.orientation_events where id='${other}'`) }
}))
