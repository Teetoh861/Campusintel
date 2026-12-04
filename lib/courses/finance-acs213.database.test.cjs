// Replay the actual migration only on an explicitly selected, isolated local stack.
// FINANCE_ACS213_DB_TEST=1 FINANCE_ACS213_DB_CONTAINER=supabase_db_<project>
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { spawnSync } = require('node:child_process')

const enabled = process.env.FINANCE_ACS213_DB_TEST === '1'
const container = process.env.FINANCE_ACS213_DB_CONTAINER || ''
const migration = readFileSync('supabase/migrations/20261203100000_finance_200_level_acs213.sql', 'utf8')
const course = "(select id from public.institutional_courses where course_code = 'LAG-ACS213')"
const department = "(select id from public.departments where key = 'finance')"
const level = "(select id from public.academic_levels where key = '200-level')"
const period = "(select id from public.academic_periods where key = 'first-semester')"
const addition = `institutional_course_id = ${course} and department_id = ${department}
  and academic_level_id = ${level} and academic_period_id = ${period}`
const predecessor = `begin; set local statement_timeout = '90s';
  delete from public.course_applicability where ${addition};`

function execute(sql) {
  assert.match(container, /^supabase_db_[a-zA-Z0-9_-]+$/, 'name an isolated local Supabase container')
  assert.notEqual(container, 'supabase_db_Campusintel', 'never use the shared database')
  return spawnSync('docker', ['exec', '-i', container, 'psql', '-U', 'postgres', '-d', 'postgres',
    '-XAtq', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8', timeout: 110_000 })
}

test('the committed catalogue has exactly the approved Finance list and the two LAG-ACS213 offerings',
  { skip: !enabled }, () => {
    const result = execute(`select jsonb_build_object(
      'row_count', (select count(*) from public.course_applicability),
      'finance_courses', (select jsonb_agg(c.course_code order by c.course_code)
        from public.course_applicability a join public.institutional_courses c on c.id = a.institutional_course_id
        where a.department_id = ${department} and a.academic_level_id = ${level} and a.academic_period_id = ${period}),
      'offerings', (select jsonb_agg(d.key || '/' || l.key || '/' || p.key order by d.key, l.key, p.key)
        from public.course_applicability a join public.departments d on d.id = a.department_id
        join public.academic_levels l on l.id = a.academic_level_id
        join public.academic_periods p on p.id = a.academic_period_id where a.institutional_course_id = ${course}));`)
    assert.equal(result.status, 0, result.stderr)
    assert.deepEqual(JSON.parse(result.stdout.trim()), {
      row_count: 289,
      finance_courses: ['ECO201', 'ECO203', 'ENT211', 'FIN-CM209', 'FIN-CM215', 'FIN-CM217',
        'LAG-ACS209', 'LAG-ACS213', 'LAG-FIN203'],
      offerings: ['actuarial-science/200-level/first-semester', 'finance/200-level/first-semester'],
    })
  })

test('the real migration adds exactly one row, rolls back, reapplies and preserves every other list and stored value',
  { skip: !enabled }, () => {
    const tables = ['public.courses', 'public.institutional_courses', 'public.profiles', 'public.entitlement_grants',
      'public.managed_content_items', 'public.managed_content_revisions', 'public.managed_content_publications',
      'private.plan_catalogue', 'private.payment_policy', 'private.payment_orders', 'private.payment_fulfilments',
      'private.course_selection_events', 'private.student_course_additions']
    const comparisons = `select jsonb_build_object(
      'row_count', (select count(*) from public.course_applicability),
      'added_once', (select count(*) = 1 from public.course_applicability where ${addition}),
      'only_addition', not exists (
        (select * from before_applicability except select * from public.course_applicability)
        union all (select * from public.course_applicability where not (${addition})
          except select * from before_applicability)),
      'unchanged', (select bool_and(digest = pg_temp.digest_table(name::regclass)) from before_tables),
      'selection_locked', private.course_selection_state('640a0000-0000-4000-8000-000000000001')->>'state');`
    const result = execute(`${predecessor}
      insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
        raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
      values ('00000000-0000-0000-0000-000000000000', '640a0000-0000-4000-8000-000000000001',
        'authenticated', 'authenticated', 'finance-acs213-replay@example.test', 'x', now(), '{}', '{}', now(), now());
      update public.profiles set first_name = 'Ada', department_id = ${department},
        academic_level_id = ${level}, academic_period_id = ${period}
      where id = '640a0000-0000-4000-8000-000000000001';
      insert into public.entitlement_grants (user_id, source, starts_at, ends_at, ai_terms, ai_units, created_by)
      values ('640a0000-0000-4000-8000-000000000001', 'early_access', now() - interval '1 hour',
        now() + interval '7 days', 'uncapped', null, 'finance-acs213-replay');
      create temporary table before_applicability as select * from public.course_applicability;
      create function pg_temp.digest_table(p_table regclass) returns text language plpgsql as $digest$
      declare v_digest text;
      begin
        execute format('select md5(coalesce(string_agg(md5(to_jsonb(t)::text), '''' order by md5(to_jsonb(t)::text)), '''')) from %s t', p_table)
          into v_digest;
        return v_digest;
      end $digest$;
      create temporary table before_tables as
      select name, pg_temp.digest_table(name::regclass) as digest
      from unnest(array[${tables.map(name => `'${name}'`).join(',')}]) name;
      savepoint before_apply;
      ${migration}
      ${comparisons}
      rollback to savepoint before_apply;
      select jsonb_build_object('rollback_exact', not exists (
        (select * from before_applicability except select * from public.course_applicability)
        union all (select * from public.course_applicability except select * from before_applicability)),
        'unchanged', (select bool_and(digest = pg_temp.digest_table(name::regclass)) from before_tables));
      ${migration}
      ${comparisons}
      rollback;`)
    assert.equal(result.status, 0, result.stderr)
    const expected = { row_count: 289, added_once: true, only_addition: true, unchanged: true, selection_locked: 'locked' }
    assert.deepEqual(result.stdout.trim().split('\n').map(line => JSON.parse(line)),
      [expected, { rollback_exact: true, unchanged: true }, expected])
  })

for (const [name, drift, message] of [
  ['the exact row already exists', `insert into public.course_applicability values (${course}, ${department}, ${level}, ${period});`,
    /LAG-ACS213 already applies to Finance/],
  ['Finance already has it at another level', `insert into public.course_applicability values (${course}, ${department},
    (select id from public.academic_levels where key = '300-level'), ${period});`, /LAG-ACS213 already applies to Finance/],
  ['Finance already has it in another semester', `insert into public.course_applicability values (${course}, ${department},
    ${level}, (select id from public.academic_periods where key = 'second-semester'));`, /LAG-ACS213 already applies to Finance/],
  ['its course code has changed', "update public.institutional_courses set course_code = 'OTHER213' where course_code = 'LAG-ACS213';",
    /query returned no rows/],
  ['its title has changed', "update public.institutional_courses set display_title = 'Another title' where course_code = 'LAG-ACS213';",
    /query returned no rows/],
  ['its content link has changed', "update public.institutional_courses set repository_course_id = null where course_code = 'LAG-ACS213';",
    /query returned no rows/],
  ['its price classification has changed', "update public.institutional_courses set is_free = true where course_code = 'LAG-ACS213';",
    /query returned no rows/],
  ...[['departments', 'finance'], ['academic_levels', '200-level'], ['academic_periods', 'first-semester']]
    .map(([table, key]) => [`the ${key} reference is inactive`, `update public.${table} set is_active = false where key = '${key}';`,
      /query returned no rows/]),
]) {
  test(`the real migration refuses ${name} without leaving a partial row`, { skip: !enabled }, () => {
    const result = execute(`${predecessor}\n${drift}\n${migration}\nrollback;`)
    assert.notEqual(result.status, 0, 'catalogue drift must be refused')
    assert.match(result.stderr, message)
    // psql disconnects with the failing transaction still open; PostgreSQL rolls it back.
    const after = execute(`select count(*) from public.course_applicability where ${addition};`)
    assert.equal(after.status, 0, after.stderr)
    assert.equal(after.stdout.trim(), '1', 'the committed catalogue is unchanged after a refused migration')
  })
}
