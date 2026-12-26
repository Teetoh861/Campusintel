// scripts/dev-workflow/verify.cjs — Run project checks and report required or skipped gates.
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const { base, branch, changed, git, lines0, sha } = require('./repo.cjs')

const TEST_RUNNER = path.join(__dirname, 'run-tests.cjs')
const APPLICATION_TEST_LOADER = './lib/auth/test-loader.cjs'
const TEST_ERROR_LINE_LIMIT = 4
// A have/want line can hold a whole course; its start is enough to find it.
const SQL_ERROR_LINE_WIDTH = 300
// Reads what `pnpm build` wrote, so it runs only after a build that finished.
const LANDING_BUILD_CHECK = 'scripts/landing/static-check.cjs'

/** Build the one node:test invocation shape: literal file paths through the runner, never CLI globs. */
function testCommand(files, { loader } = {}) {
  return { program: process.execPath,
    args: [...(loader ? ['--require', loader] : []), TEST_RUNNER, ...files] }
}

/** Collect application and workflow test files exactly as Git tracks them.
 * The review flow never stages, so a suite deleted in the working tree is still in the index;
 * it is excluded here rather than reported as a failed test file.
 */
function collectTestFiles(root) {
  const deleted = new Set(lines0(git(root, ['ls-files', '--deleted', '-z']).stdout))
  const files = lines0(git(root, ['ls-files', '--cached', '--others', '--exclude-standard', '-z']).stdout)
    .filter(file => /\.test\.(?:cjs|ts)$/.test(file) && !deleted.has(file))
  return {
    application: files.filter(file => !file.startsWith('scripts/dev-workflow/')),
    workflow: files.filter(file => file.startsWith('scripts/dev-workflow/') && file.endsWith('.test.cjs')),
  }
}

const DB_PREFIXES = [
  'supabase/', 'lib/supabase/', 'lib/auth/', 'lib/managed-content/',
  'lib/quiz-attempts/', 'lib/operator/', 'lib/bookmarks/', 'lib/profile/',
  'app/api/',
]

/** Decide whether changed paths require database and managed-content checks. */
function scope(paths) {
  const content = paths.some(file => file.startsWith('lib/data/') ||
    file.startsWith('scripts/managed-content/') ||
    file === 'supabase/migrations/20261002130000_repository_content_seed.sql' ||
    file === 'supabase/tests/repository_content_parity.test.sql')
  const db = content || paths.some(file => DB_PREFIXES.some(prefix => file.startsWith(prefix)) ||
    file === 'lib/data/course-registry.ts')
  return { db, content }
}

/** Retain each TAP failure's title, source location and opening error lines, including nested tests. */
function testFailures(output) {
  const failures = output.matchAll(/^([ \t]*)not ok \d+ - ([^\r\n]+)((?:\r?\n\1[ \t]+[^\r\n]*)*)/gm)
  return [...failures].map(([, , title, diagnostics]) => {
    const lines = diagnostics.split(/\r?\n/)
    const location = lines.find(line => /^[ \t]*location:/.test(line))
    const errorIndex = lines.findIndex(line => /^[ \t]*error:/.test(line))
    const error = errorIndex < 0 ? [] : [lines[errorIndex]]
    if (errorIndex >= 0) {
      const continuation = /^[ \t]*/.exec(lines[errorIndex])[0] + ' '
      for (const line of lines.slice(errorIndex + 1, errorIndex + TEST_ERROR_LINE_LIMIT)) {
        if (!line.startsWith(continuation)) break
        error.push(line)
      }
    }
    return [`  ${title}`, ...[location, ...error].filter(Boolean).map(line => `    ${line.trim()}`)].join('\n')
  })
}

/** Name each failing SQL test file, with its failed tests and their first lines, or the SQL error that stopped it.
 * pg_prove prints a file's failed tests under its name (stdout); psql prints an error with the file and line (stderr);
 * the closing report lists every file that failed, so one that printed neither is still named, with the reason there.
 */
function sqlTestFailures(stdout, stderr) {
  const [run, report = ''] = stdout.split(/^Test Summary Report\r?$/m)
  const name = file => file.replace(/^.*?(?=supabase\/tests\/)/, '')
  const short = line => line.length > SQL_ERROR_LINE_WIDTH ? `${line.slice(0, SQL_ERROR_LINE_WIDTH)}…` : line
  const files = new Map()
  const linesOf = file => files.get(name(file)) ?? files.set(name(file), []).get(name(file))
  let file = null
  let left = 0
  for (const line of run.split(/\r?\n/)) {
    const header = /^(\S.*\.(?:sql|pg)) \.\.+/.exec(line)
    if (header) [file, left] = [header[1], 0]
    else if (file && /^# Failed test /.test(line)) {
      linesOf(file).push(short(line.slice(2)))
      left = TEST_ERROR_LINE_LIMIT
    } else if (left > 0 && /^# {2,}\S/.test(line)) {
      linesOf(file).push(short(`  ${line.slice(1).trim()}`))
      left -= 1
    } else left = 0
  }
  for (const [, at, number, error] of stderr.matchAll(/^psql:(.+?):(\d+): ((?:ERROR|FATAL|PANIC):[^\r\n]*)/gm)) {
    linesOf(at).push(short(`line ${number}: ${error}`))
  }
  for (const [, failed, reasons] of report.matchAll(/^(\S.*\.(?:sql|pg)) +\(Wstat: .*\)\r?\n((?: {2}.*(?:\r?\n|$))*)/gm)) {
    const lines = linesOf(failed)
    if (!lines.length) lines.push(...reasons.trim().split(/\r?\n/).slice(0, TEST_ERROR_LINE_LIMIT).map(line => short(line.trim())))
  }
  return [...files].map(([failed, lines]) => [`  ${failed}`, ...lines.map(line => `    ${line}`)].join('\n'))
}

function pnpmCommand() {
  const probe = spawnSync('pnpm', ['--version'], { encoding: 'utf8' })
  return probe.error?.code === 'ENOENT'
    ? { program: 'corepack', prefix: ['pnpm'] }
    : { program: 'pnpm', prefix: [] }
}

/** Execute the applicable checks and return a pasteable summary with an exit code. */
function runVerification(repo, options = {}) {
  const execute = options.execute || spawnSync
  const { root } = repo
  const { develop, fork } = base(root)
  const paths = changed(root, fork)
  const needed = scope(paths.all)
  if (options.db) needed.db = true
  if (options.content) needed.content = needed.db = true
  const rows = []
  const failureDetails = []
  const environment = { ...process.env, DO_NOT_TRACK: '1' }
  const pnpm = pnpmCommand()

  function check(name, program, args, detail, { expectTests = false, expectSqlTests = false, explain = false } = {}) {
    const result = execute(program, args, {
      cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, env: environment,
    })
    const output = `${result.stdout || ''}\n${result.stderr || ''}`
    const counts = ['pass', 'fail', 'skipped', 'tests', 'cancelled'].map(key =>
      new RegExp(`^# ${key} (\\d+)$`, 'm').exec(output)?.[1])
    // A test batch with input files that executed nothing is a discovery failure, not a pass.
    const nothingRan = expectTests && (counts[3] === undefined || counts[3] === '0')
    // node:test reports a test that ran out of time as cancelled; here it is a failure like any other.
    const failedTests = Number(counts[1] || 0) + Number(counts[4] || 0)
    const testSummary = nothingRan ? 'no tests executed for the supplied files'
      : counts[0] === undefined ? null
        : `${counts[0]} passed, ${failedTests} failed, ${counts[2] || '0'} skipped`
    const blockedBuild = name === 'Production build' && result.status !== 0 &&
      /binding to a port[\s\S]*Operation not permitted/.test(output)
    const blockedDb = name === 'Database tests' && result.status !== 0 &&
      /(?:connection refused|cannot connect to (?:the )?docker|docker daemon|database is not running)/i.test(output)
    const status = result.error || result.status !== 0 || nothingRan
      ? blockedBuild || blockedDb ? 'BLOCKED' : 'FAIL'
      : 'PASS'
    // A check that explains itself prints one closing line; that line is the detail, pass or fail.
    const explained = explain ? output.trim().split('\n').at(-1).trim() : ''
    rows.push({ name, status, detail: result.error ? 'command unavailable'
      : blockedBuild ? 'Turbopack could not bind a local port; build did not complete'
        : blockedDb ? 'local database service failed during test run'
          : testSummary || explained || (result.status === 0 ? detail : `exit ${result.status}`) })
    if (expectTests && status === 'FAIL') {
      // A stuck test is named by the runner's watchdog, since its file never reports it.
      const stuck = output.match(/^run-tests: .* the batch was stopped$/gm) ?? []
      const failures = [...stuck.map(line => `  ${line}`), ...testFailures(output)]
      if (failures.length) failureDetails.push(`${name} failures:\n${failures.join('\n')}`)
    }
    if (expectSqlTests && status === 'FAIL') {
      // Without a file to name, the command's last lines say why (an image it could not pull, for one).
      const failures = sqlTestFailures(result.stdout || '', result.stderr || '')
      const last = output.trim().split(/\r?\n/).filter(Boolean).slice(-TEST_ERROR_LINE_LIMIT).map(line => `  ${line}`)
      if (failures.length || last.length) {
        failureDetails.push(`${name} failures:\n${(failures.length ? failures : last).join('\n')}`)
      }
    }
  }

  const { application: tests, workflow: toolingTests } = collectTestFiles(root)
  if (tests.length === 0) {
    rows.push({ name: 'Application tests', status: 'FAIL', detail: 'no test files found' })
  } else {
    const command = testCommand(tests, { loader: APPLICATION_TEST_LOADER })
    check('Application tests', command.program, command.args, `${tests.length} test files`, { expectTests: true })
  }
  if (toolingTests.length) {
    const command = testCommand(toolingTests)
    check('Workflow tests', command.program, command.args, `${toolingTests.length} test file(s)`, { expectTests: true })
  } else {
    rows.push({ name: 'Workflow tests', status: 'SKIP', detail: 'no workflow tests present' })
  }
  check('TypeScript', pnpm.program, [...pnpm.prefix, 'exec', 'tsc', '--noEmit'], 'pnpm exec tsc --noEmit')
  check('Production build', pnpm.program, [...pnpm.prefix, 'build'], 'pnpm build')
  // Only the build just finished can say what it prerendered; an older build folder proves nothing about this code.
  if (rows.at(-1).status === 'PASS') {
    check('Landing page build', process.execPath, [LANDING_BUILD_CHECK], 'the build lists / as a static page', { explain: true })
  } else {
    rows.push({ name: 'Landing page build', status: 'SKIP', detail: 'the production build did not finish' })
  }

  const trackedWhitespace = execute('git', ['diff', '--check', fork, '--'], {
    cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024,
  })
  let whitespaceOk = !trackedWhitespace.error && trackedWhitespace.status === 0
  for (const file of paths.untracked) {
    const result = execute('git', ['diff', '--no-index', '--check', '--', '/dev/null', file], {
      cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024,
    })
    // --no-index reports 1 for an ordinary difference; whitespace errors use 3.
    if (result.error || ![0, 1].includes(result.status) || result.stdout || result.stderr) {
      whitespaceOk = false
    }
  }
  rows.push({ name: 'Diff whitespace', status: whitespaceOk ? 'PASS' : 'FAIL',
    detail: 'tracked and untracked changes' })

  if (needed.content) {
    check('Managed-content parity', process.execPath,
      ['scripts/managed-content/generate.cjs', '--check'], 'generated SQL and parity snapshot')
  } else {
    rows.push({ name: 'Managed-content parity', status: 'SKIP', detail: 'no managed-content source/artifact paths changed' })
  }

  if (needed.db) {
    const health = execute('supabase', ['status', '--output', 'json'], {
      cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, env: environment,
    })
    if (health.error || health.status !== 0) {
      rows.push({ name: 'Database tests', status: 'BLOCKED',
        detail: 'local Supabase service unavailable; run supabase start' })
    } else {
      check('Database tests', 'supabase', ['test', 'db', '--local'], 'supabase test db --local', { expectSqlTests: true })
    }
  } else {
    rows.push({ name: 'Database tests', status: 'SKIP', detail: 'no database/Supabase paths changed' })
  }

  const exitCode = rows.some(row => row.status === 'FAIL' || row.status === 'BLOCKED') ? 1 : 0
  const output = [
    'CampusIntel verification',
    `Repository: ${repo.origin}`,
    `Branch: ${branch(root)}`,
    `HEAD: ${sha(root, 'HEAD')}`,
    `origin/develop: ${develop}`,
    `Review base: ${fork}`,
    `Changed files: ${paths.all.length}`,
    '',
    ...rows.map(row => `${row.status.padEnd(7)} ${row.name} — ${row.detail}`),
    ...(failureDetails.length ? ['', ...failureDetails] : []),
    '', `Result: ${exitCode ? 'FAIL' : 'PASS'}`,
  ].join('\n')
  return { output, exitCode, rows, scope: needed }
}

module.exports = { collectTestFiles, runVerification, scope, testCommand }
