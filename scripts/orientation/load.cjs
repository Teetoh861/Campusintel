#!/usr/bin/env node
// scripts/orientation/load.cjs — Load test for the orientation quiz: a host and N players (default 300) play a full
// practice game at the phones' polling intervals with the phones' jitter.
//
// --direct (the hosted run, test project only): every player calls the same database functions the site's routes call
// (orientation_join, orientation_poll, orientation_answer, and orientation_host_state and orientation_host_command for
// the host) on the project's Data API, each with its own session, as the routes forward them. Nothing goes to the site:
// Vercel allows load testing only on Enterprise plans, and the test site shares an account with the live site.
//   NEXT_PUBLIC_SUPABASE_URL=https://znwluaiylogqapansuht.supabase.co, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY and
//   SUPABASE_SECRET_KEY (the test key) in the environment, then:
//   ORIENTATION_OPERATOR_EMAIL=<operator> node scripts/orientation/load.cjs --direct [--players 300]
// --local --site http://127.0.0.1:<port> (local only): the same game through a local copy of the site, against a local
// stack. A hosted site is always refused.
//
// The test project (znwluaiylogqapansuht) is the only hosted target; a local stack needs --local. Every other target is
// refused before any key is read or anything is sent. The run creates its own player accounts with the test key, signs
// them in and completes their profiles as each student does, and hosts with an existing operator account
// (ORIENTATION_OPERATOR_EMAIL; the password is asked for with a hidden prompt, or read as one line from a pipe, and never
// taken from the command line or the environment; the operator's other sessions stay signed in). It plays, then
// switches the game off, purges it, deletes every account it created and signs its operator session out, also after a
// failure or Ctrl-C. Its practice event is reused between runs (reset first): the host screen shows one
// "Orientation load test".
//
// Options: --players N (1-1000, default 300)  --join-seconds S (arrivals spread over S, default 60)  --results-seconds S
// (pause after each question closes, default 4)  --event UUID (default: the shared load-test event)  --report FILE (also
// write JSON)  --clean-only (only delete accounts left by an earlier run that was killed; every run also does this first).
const { createHmac, randomBytes, randomUUID } = require('node:crypto')
const fs = require('node:fs')
const { readHidden } = require('./prompt.cjs')

const TEST_PROJECT_REF = 'znwluaiylogqapansuht'
const LOOPBACK = ['127.0.0.1', 'localhost', '[::1]']
// A new event for the ten-question pack: an event keeps the first pack imported into it.
const DEFAULT_EVENT = 'ac09defd-598f-49fd-9f9d-42d85b88918e'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const LOAD_ACCOUNT = /^orientation-load-[0-9a-f]{8}-\d+@example\.test$/
// What the run is doing now: named in the failure report if the run ever stops before it finishes.
let currentStep = 'starting'
// The site's own constants (lib/orientation/contract.ts, lib/orientation/client.ts, lib/auth/constants.ts).
const LOBBY_POLL_MS = 5_000, LIVE_POLL_MS = 2_000, HOST_POLL_MS = 1_000, REQUEST_TIMEOUT_MS = 6_000
const CONTINUITY_HEADER = 'x-campus-account-continuity'
const CONTINUITY_PURPOSE = 'student-session-continuity:v2'
const COOKIE_CHUNK = 3180 // @supabase/ssr MAX_CHUNK_SIZE
// Reference data rows created by supabase/migrations/20260918190000_profile_reference_data.sql.
const PROFILE = { department_id: '10000000-0000-4000-8000-000000000002', academic_level_id: '20000000-0000-4000-8000-000000000001',
  academic_period_id: '30000000-0000-4000-8000-000000000001' }

/** Refuse every target but the test project's Data API (--direct) or a local run. Reads no key and sends nothing. */
function checkTarget({ supabaseUrl, site, local, direct }) {
  const plain = (value, name) => {
    let url
    try { url = new URL(value) } catch { throw new Error(`${name} must be an origin, for example https://example.test`) }
    if (url.username || url.password || url.search || url.hash || url.pathname !== '/') throw new Error(`${name} must be an origin only`)
    return url
  }
  const supabase = plain(supabaseUrl ?? '', 'NEXT_PUBLIC_SUPABASE_URL')
  const loopback = LOOPBACK.includes(supabase.hostname)
  if (direct) {
    if (site) throw new Error('--direct sends nothing to a site; leave out --site')
    if (local ? !loopback : supabase.protocol !== 'https:' || supabase.hostname !== `${TEST_PROJECT_REF}.supabase.co` || supabase.port) {
      throw new Error(local ? '--local needs a loopback Supabase URL; nothing was sent'
        : `the load test runs only against the test project (${TEST_PROJECT_REF}); nothing was sent`)
    }
    return { supabase, site: null, cookieName: null }
  }
  if (!local) {
    throw new Error('a hosted run uses --direct: the load test never goes through the site (Vercel allows load testing only on ' +
      'Enterprise plans); nothing was sent')
  }
  const origin = plain(site ?? '', '--site')
  if (!loopback || !LOOPBACK.includes(origin.hostname)) throw new Error('--local needs a loopback Supabase URL and a loopback --site; nothing was sent')
  return { supabase, site: origin, cookieName: `sb-${supabase.hostname.split('.')[0]}-auth-token` }
}

/** The database call each phone or host action makes in --direct mode: the RPC and arguments the site's routes send. */
function directRequest(kind, args) {
  switch (kind) {
    case 'poll': return { fn: 'orientation_poll', body: { p_event: args.eventId ?? null } }
    case 'join': return { fn: 'orientation_join', body: { p_pin: args.pin, p_first_name: args.firstName, p_surname: args.surname } }
    case 'answer': return { fn: 'orientation_answer', body: { p_event: args.eventId, p_question: args.questionId, p_option: args.option } }
    case 'host state': return { fn: 'orientation_host_state', body: { p_event: args.eventId } }
    case 'host command': return { fn: 'orientation_host_command', body: { p_event: args.eventId, p_action: args.action,
      p_question: args.questionId ?? null, p_target: args.target ?? null, p_prizes: args.prizes ?? null, p_email: args.email ?? null } }
    default: throw new Error(`unknown request ${kind}`)
  }
}

/** The SSR session cookie(s) the site reads: base64url JSON, split like @supabase/ssr above 3,180 characters. */
function sessionCookies(name, session) {
  const value = 'base64-' + Buffer.from(JSON.stringify(session)).toString('base64url')
  if (value.length <= COOKIE_CHUNK) return [[name, value]]
  const chunks = []
  for (let i = 0; i * COOKIE_CHUNK < value.length; i++) chunks.push([`${name}.${i}`, value.slice(i * COOKIE_CHUNK, (i + 1) * COOKIE_CHUNK)])
  return chunks
}

/** The page token a rendered quiz page carries (lib/auth/account-continuity.ts), signed with the same secret key. */
function continuityToken(secretKey, userId, sessionId, nonce = randomBytes(16).toString('base64url')) {
  const signature = createHmac('sha256', secretKey).update(JSON.stringify([CONTINUITY_PURPOSE, nonce, userId, sessionId])).digest('base64url')
  return `${nonce}.${signature}`
}

function jwtClaims(token) {
  const part = String(token).split('.')[1]
  return JSON.parse(Buffer.from(part ?? '', 'base64url').toString('utf8'))
}

function percentiles(values) {
  const sorted = [...values].sort((a, b) => a - b)
  const at = q => sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)] : null
  return { count: sorted.length, p50: at(0.5), p95: at(0.95), p99: at(0.99), max: sorted.length ? sorted[sorted.length - 1] : null }
}

/** When a player taps, after the options open: most within five seconds, some later, a few near the deadline. */
function answerDelayMs(random = Math.random) {
  const r = random()
  if (r < 0.7) return 1_000 + random() * 4_000
  if (r < 0.95) return 5_000 + random() * 6_000
  return 11_000 + random() * 3_500
}

function parseArgs(argv) {
  const opts = { players: 300, joinSeconds: 60, resultsSeconds: 4, event: DEFAULT_EVENT, local: false, direct: false, site: null,
    report: null, cleanOnly: false }
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i], value = argv[i + 1]
    const number = (min, max) => {
      const n = Number(value)
      if (!Number.isInteger(n) || n < min || n > max) throw new Error(`${flag} must be a whole number from ${min} to ${max}`)
      i++; return n
    }
    if (flag === '--local') opts.local = true
    else if (flag === '--direct') opts.direct = true
    else if (flag === '--clean-only') opts.cleanOnly = true
    else if (flag === '--players') opts.players = number(1, 1000)
    else if (flag === '--join-seconds') opts.joinSeconds = number(5, 900)
    else if (flag === '--results-seconds') opts.resultsSeconds = number(0, 60)
    else if (flag === '--site') { opts.site = value; i++ }
    else if (flag === '--report') { opts.report = value; i++ }
    else if (flag === '--event') {
      if (!UUID.test(value ?? '')) throw new Error('--event must be a UUID')
      opts.event = value; i++
    } else throw new Error(`unknown option ${flag}`)
  }
  if (!opts.direct && !opts.site) throw new Error('use --direct for the test project (or --local --site <local origin> for a local copy of the site)')
  return opts
}

/** A disposable practice pack: 10 main questions (mixed categories) and 3 spares, the first option always correct. */
function loadPack() {
  const options = ['First option', 'Second option', 'Third option', 'Fourth option'].map((text, i) => ({ text, correct: i === 0 }))
  const categories = ['orientation', 'general', 'campusintell']
  const questions = Array.from({ length: 10 }, (_, i) => ({ category: categories[i % 3], spare: false,
    prompt: `Load test question ${i + 1}: choose the first option.`, options }))
  for (const category of ['general', 'general', 'campusintell']) questions.push({ category, spare: true, prompt: `Load test spare (${category}).`, options })
  return { title: 'Orientation load test', kind: 'practice', questions }
}

const sleep = (ms, signal) => new Promise(resolve => {
  if (signal?.aborted) return resolve()
  const timer = setTimeout(resolve, Math.max(0, ms))
  signal?.addEventListener('abort', () => { clearTimeout(timer); resolve() }, { once: true })
})

/** Metrics: latency per request type, failures by kind, and answer outcomes. */
function createMetrics() {
  const samples = new Map(), failures = new Map()
  return {
    record(type, ms, failure = null) {
      if (!samples.has(type)) samples.set(type, [])
      samples.get(type).push(ms)
      if (failure) failures.set(`${type}: ${failure}`, (failures.get(`${type}: ${failure}`) ?? 0) + 1)
    },
    summary() {
      const rows = {}
      for (const [type, values] of [...samples].sort()) {
        const errors = [...failures].filter(([key]) => key.startsWith(type + ': ')).reduce((sum, [, n]) => sum + n, 0)
        rows[type] = { ...percentiles(values), errors }
      }
      return { requests: rows, failures: Object.fromEntries([...failures].sort()) }
    },
  }
}

async function main(argv = process.argv.slice(2), env = process.env, { readPassword = readHidden } = {}) {
  const opts = parseArgs(argv)
  const target = checkTarget({ supabaseUrl: env.NEXT_PUBLIC_SUPABASE_URL, site: opts.site, local: opts.local, direct: opts.direct })
  const secret = env.SUPABASE_SECRET_KEY, publishable = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  if (!secret || !publishable || (!opts.local && !/^sb_secret_[A-Za-z0-9_-]+$/.test(secret))) {
    throw new Error('Provide SUPABASE_SECRET_KEY (the test key) and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY through the environment')
  }
  const operator = { email: env.ORIENTATION_OPERATOR_EMAIL, password: null }
  if (!opts.cleanOnly) {
    if (!operator.email) throw new Error('Provide ORIENTATION_OPERATOR_EMAIL (an operator account on this project) through the environment')
    operator.password = await readPassword(`Operator password for ${operator.email}: `)
    if (!operator.password) throw new Error('No operator password was entered')
  }
  const metrics = createMetrics(), runId = randomUUID().slice(0, 8), password = randomBytes(18).toString('base64url')
  const stop = new AbortController(), log = text => process.stderr.write(`[load ${new Date().toISOString().slice(11, 19)}] ${text}\n`)
  const adminHeaders = { apikey: secret, 'Content-Type': 'application/json', ...(secret.startsWith('sb_secret_') ? {} : { Authorization: `Bearer ${secret}` }) }
  const supabase = path => new URL(path, target.supabase)

  async function admin(method, path, body) {
    const response = await fetch(supabase(path), { method, headers: adminHeaders, body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(30_000) })
    const text = await response.text()
    if (!response.ok) throw new Error(`${method} ${new URL(path, 'http://x').pathname} refused (${response.status})`)
    return text ? JSON.parse(text) : null
  }
  async function pool(items, size, work) {
    const results = new Array(items.length); let next = 0
    await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) { const index = next++; results[index] = await work(items[index], index) }
    }))
    return results
  }

  // Accounts an earlier run left behind (killed before its clean-up): found by their address pattern, then deleted.
  async function removeLeftovers() {
    const stale = []
    for (let page = 1; page <= 100; page++) {
      const list = await admin('GET', `/auth/v1/admin/users?page=${page}&per_page=1000`)
      const users = Array.isArray(list?.users) ? list.users : []
      stale.push(...users.filter(user => LOAD_ACCOUNT.test(user.email ?? '')))
      if (users.length < 1000) break
    }
    const results = await pool(stale, 10, user => admin('DELETE', `/auth/v1/admin/users/${user.id}`).then(() => true, () => false))
    return results.filter(Boolean).length
  }
  const leftovers = await removeLeftovers()
  if (leftovers) log(`deleted ${leftovers} accounts left by an earlier run`)
  if (opts.cleanOnly) return { cleaned: leftovers }

  const accounts = []
  let host = null, eventId = opts.event, stage = 'setup'
  const cleanup = async () => {
    currentStep = 'cleaning up'
    stop.abort()
    if (host?.account?.session) {
      await host.command('off', {}, { final: true }).catch(() => {})
      await admin('POST', '/rest/v1/rpc/admin_orientation_purge', { p_event: eventId, p_actor: 'load-test', p_reason: `Load test ${runId} cleanup` })
        .then(result => log(`purged the load-test event: ${JSON.stringify(result?.removed ?? result)}`)).catch(error => log(`purge failed: ${error.message}`))
      // Only the session this run started; the operator's other devices stay signed in.
      await fetch(supabase('/auth/v1/logout?scope=local'), { method: 'POST', signal: AbortSignal.timeout(10_000),
        headers: { apikey: publishable, Authorization: `Bearer ${host.account.session.access_token}` } }).catch(() => {})
    }
    const removed = await pool(accounts.filter(account => account.id && account.role === 'player'), 10, account =>
      admin('DELETE', `/auth/v1/admin/users/${account.id}`).then(() => true, () => false))
    log(`deleted ${removed.filter(Boolean).length} of ${removed.length} test accounts`)
  }
  const interrupted = () => { log('interrupted: cleaning up'); cleanup().finally(() => process.exit(130)) }
  process.once('SIGINT', interrupted)

  /** One phone (or the host): its requests, timed and counted, through the site or straight to the database. */
  class Client {
    constructor(account) { this.account = account; this.jar = new Map() }
    signal(final) {
      // Only the clean-up's last command outlives the stop signal.
      return final ? AbortSignal.timeout(REQUEST_TIMEOUT_MS) : AbortSignal.any([stop.signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)])
    }
    async timed(type, final, request) {
      const started = performance.now()
      try {
        const response = await request()
        const text = await response.text(), ms = performance.now() - started
        let json = null
        if ((response.headers.get('content-type') ?? '').includes('json')) { try { json = JSON.parse(text) } catch { /* counted by status */ } }
        metrics.record(type, ms, response.ok ? null : `HTTP ${response.status}`)
        return { status: response.status, json, sentAt: started, receivedAt: performance.now() }
      } catch (error) {
        if (stop.signal.aborted && !final) return null
        metrics.record(type, performance.now() - started, error?.name === 'TimeoutError' ? 'timeout' : 'network')
        return null
      }
    }
    // --direct: the database function the route calls, with this player's own session.
    rpc(type, kind, args, final = false) {
      const { fn, body } = directRequest(kind, args)
      return this.timed(type, final, () => fetch(supabase(`/rest/v1/rpc/${fn}`), { method: 'POST', signal: this.signal(final),
        headers: { apikey: publishable, Authorization: `Bearer ${this.account.session.access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body) }))
    }
    // Local site: the phone's own route, with its session cookie and page token.
    route(type, path, body, final = false) {
      return this.timed(type, final, async () => {
        const response = await fetch(new URL(path, target.site), { method: body ? 'POST' : 'GET', redirect: 'manual', signal: this.signal(final),
          headers: { cookie: [...this.jar].map(([name, value]) => `${name}=${value}`).join('; '),
            ...(body ? { 'Content-Type': 'application/json', Origin: target.site.origin, [CONTINUITY_HEADER]: this.token } : {}) },
          body: body ? JSON.stringify(body) : undefined })
        for (const line of response.headers.getSetCookie?.() ?? []) {
          const [pair, ...attributes] = line.split(';'), at = pair.indexOf('=')
          if (at < 1) continue
          const name = pair.slice(0, at).trim(), value = pair.slice(at + 1).trim()
          const expired = attributes.some(a => /^\s*max-age=0\s*$/i.test(a) || (/^\s*expires=/i.test(a) && Date.parse(a.split('=')[1]) < Date.now()))
          if (expired || value === '') this.jar.delete(name); else this.jar.set(name, value)
        }
        return response
      })
    }
    page() { return opts.direct ? null : this.route('page', '/orientation') }
    poll(type, eventId) {
      return opts.direct ? this.rpc(type, 'poll', { eventId }) : this.route(type, '/api/orientation' + (eventId ? `?event=${eventId}` : ''))
    }
    join(pin) {
      const args = { pin, firstName: this.account.first, surname: this.account.surname }
      return opts.direct ? this.rpc('join', 'join', args) : this.route('join', '/api/orientation', { action: 'join', ...args })
    }
    answer(eventId, questionId, option) {
      return opts.direct ? this.rpc('answer', 'answer', { eventId, questionId, option })
        : this.route('answer', '/api/orientation', { action: 'answer', eventId, questionId, option })
    }
    hostState(eventId) {
      return opts.direct ? this.rpc('host poll', 'host state', { eventId }) : this.route('host poll', `/api/orientation/host?event=${eventId}`)
    }
    hostCommand(command, final = false) {
      return opts.direct ? this.rpc('host command', 'host command', command, final) : this.route('host command', '/api/orientation', command, final)
    }
  }

  try {
    // 1. Accounts: players created confirmed with the test key, then every account signs in (spread over test
    // addresses) and each player completes its profile with its own session, as the profile screen does.
    currentStep = 'creating players'
    log(`creating ${opts.players} players on ${target.supabase.hostname}${opts.direct ? ' (direct to the Data API)' : ''}`)
    accounts.push({ index: 0, role: 'host', email: operator.email, password: operator.password })
    for (let i = 1; i <= opts.players; i++) accounts.push({ index: i, role: 'player', email: `orientation-load-${runId}-${i}@example.test`,
      password, first: `Player${i}`, surname: 'Load' })
    await pool(accounts.slice(1), 10, async account => {
      const user = await admin('POST', '/auth/v1/admin/users', { email: account.email, password, email_confirm: true })
      account.id = user.id ?? user.user?.id
    })
    currentStep = 'signing in'
    log('signing the accounts in')
    await pool(accounts, 8, async account => {
      const forwarded = `198.18.${account.index >> 8}.${account.index & 255}` // RFC 2544 benchmark range, one per account
      for (let attempt = 0; ; attempt++) {
        let response = null
        try {
          response = await fetch(supabase('/auth/v1/token?grant_type=password'), { method: 'POST',
            headers: { ...adminHeaders, 'sb-forwarded-for': forwarded }, body: JSON.stringify({ email: account.email, password: account.password }),
            signal: AbortSignal.timeout(30_000) })
        } catch { /* a dropped connection retries below */ }
        if (response?.ok) { account.session = await response.json(); account.id ??= account.session.user?.id; break }
        if (response && account.role === 'host' && [400, 401].includes(response.status)) throw new Error('the operator account could not sign in; check ORIENTATION_OPERATOR_EMAIL and the password')
        // Rate limits, server errors and dropped connections retry with backoff; anything else is a real refusal.
        const transient = response === null || response.status === 429 || response.status >= 500
        if (!transient || attempt >= 12) throw new Error(`sign-in refused (${response?.status ?? 'no reply'}); raise the Auth rate limits first (README)`)
        await sleep(Math.min(30_000, 1_000 * 2 ** attempt))
      }
    })
    operator.password = null
    accounts[0].password = null
    await pool(accounts.slice(1), 10, async account => {
      // A busy project can drop one request; the same update is retried a few times before the run gives up.
      for (let attempt = 1; ; attempt++) {
        let response = null, rows = null
        try {
          response = await fetch(supabase(`/rest/v1/profiles?id=eq.${account.id}`), { method: 'PATCH', signal: AbortSignal.timeout(30_000),
            headers: { apikey: publishable, Authorization: `Bearer ${account.session.access_token}`, 'Content-Type': 'application/json', Prefer: 'return=representation' },
            body: JSON.stringify({ first_name: account.first, ...PROFILE }) })
          rows = response.ok ? await response.json() : null
        } catch { /* a dropped connection retries below */ }
        if (Array.isArray(rows) && rows.length === 1) break
        if (attempt >= 4) throw new Error(`a player's profile set-up was refused (${response?.status ?? 'no reply'}); check that a semester is running on this project`)
        await sleep(500 * 2 ** attempt)
      }
    })
    const clientFor = account => {
      const client = new Client(account)
      if (!opts.direct) {
        for (const [name, value] of sessionCookies(target.cookieName, account.session)) client.jar.set(name, value)
        client.token = continuityToken(secret, account.id, jwtClaims(account.session.access_token).session_id)
      }
      return client
    }

    // 2. The host: import (or reuse and reset) the practice event, three prizes, the lobby.
    host = clientFor(accounts[0])
    host.state = null
    host.command = async (action, extra = {}, { final = false } = {}) => {
      const reply = await host.hostCommand({ action, eventId, questionId: host.state?.questionId ?? null, ...extra }, final)
      if (reply?.json?.status === 'ok') host.state = reply.json
      return reply?.json
    }
    host.poll = async () => {
      const reply = await host.hostState(eventId)
      if (reply?.json?.status === 'ok') { host.state = reply.json; host.sync = { serverNow: Date.parse(reply.json.serverNow), receivedAt: reply.receivedAt, sentAt: reply.sentAt } }
      return reply?.json
    }
    const imported = await fetch(supabase('/rest/v1/rpc/orientation_import'), { method: 'POST',
      headers: { apikey: publishable, Authorization: `Bearer ${host.account.session.access_token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_event: eventId, p_pack: loadPack() }), signal: AbortSignal.timeout(30_000) })
    if (!imported.ok) throw new Error(`the load-test event could not be imported (${imported.status}); is ORIENTATION_OPERATOR_EMAIL an operator?`)
    await host.poll()
    if (host.state?.phase !== 'draft') { await host.command('reset'); await host.poll() }
    await host.command('prizes', { prizes: ['Load prize one', 'Load prize two', 'Load prize three'] })
    await host.command('lobby')
    if (host.state?.phase !== 'lobby') await host.poll() // a lost reply: the lobby may still have opened
    if (host.state?.phase !== 'lobby' || !host.state.pin) throw new Error('the host could not open the lobby')
    const pin = host.state.pin
    stage = 'lobby'; currentStep = 'joining'
    log(`lobby open (PIN hidden). ${opts.players} players join over ${opts.joinSeconds} s`)
    const hostLoop = (async () => { while (!stop.signal.aborted) { await host.poll(); await sleep(HOST_POLL_MS * (0.9 + Math.random() * 0.2), stop.signal) } })()

    // 3. Players: arrive, poll like the phone, join, answer every question.
    const players = accounts.slice(1).map(clientFor)
    const outcomes = { locked: 0, closed: 0, other: 0, missed: 0 }
    const playerLoop = async player => {
      player.answers = new Map(); player.pending = new Set(); player.last = null
      // Students arrive over the joining window: each opens the quiz page, then types the PIN and names.
      const arriveAt = performance.now() + Math.random() * opts.joinSeconds * 1_000
      const joinAt = arriveAt + 5_000 + Math.random() * 15_000
      let wake = null
      const nudge = () => { const resolve = wake; wake = null; resolve?.() }
      await sleep(arriveAt - performance.now(), stop.signal)
      if (stop.signal.aborted) return
      await player.page()
      while (!stop.signal.aborted) {
        if (!player.joined && performance.now() >= joinAt) {
          const reply = await player.join(pin)
          if (reply?.json?.status === 'ok') { player.joined = true; player.eventId = reply.json.eventId; player.last = reply.json }
          else if (reply) metrics.record('join outcome', 0, reply.json?.status ?? `HTTP ${reply.status}`)
        }
        const reply = await player.poll(stage === 'live' ? 'poll (live)' : stage === 'ended' ? 'poll (results)' : 'poll (lobby)', player.eventId)
        const data = reply?.json
        if (data?.status === 'ok') {
          player.last = data
          const q = data.question
          if (q && q.correct === null && q.selected === null && !player.answers.has(q.id) && !player.pending.has(q.id)) {
            const serverNow = Date.parse(data.serverNow)
            const opensLocal = reply.receivedAt + (Date.parse(q.opensAt) - serverNow)
            const closesLocal = reply.sentAt + (Date.parse(q.closesAt) - serverNow)
            const at = Math.min(opensLocal + answerDelayMs(), closesLocal - 250)
            if (at <= performance.now() && closesLocal <= performance.now()) { outcomes.missed++; player.answers.set(q.id, 'missed') }
            else {
              player.pending.add(q.id)
              setTimeout(async () => {
                if (stop.signal.aborted) return
                const option = Math.random() < 0.6 ? 0 : 1 + Math.floor(Math.random() * (q.options.length - 1))
                const answer = await player.answer(data.eventId, q.id, option)
                const status = answer?.json?.status
                player.pending.delete(q.id)
                player.answers.set(q.id, status === 'locked' ? { option: answer.json.selected } : status ?? 'failed')
                if (status === 'locked') outcomes.locked++
                else if (status === 'closed') outcomes.closed++
                else { outcomes.other++; metrics.record('answer outcome', 0, status ?? 'no reply') }
                nudge() // the phone polls straight after an answer
              }, Math.max(0, at - performance.now()))
            }
          }
          if (data.phase === 'off' && (!data.me.claimCode || data.me.collected)) break
        } else if (data?.status === 'inactive' && player.joined) break
        const delay = (data?.status === 'ok' && (data.phase === 'live' || (data.phase === 'ended' && data.drawPending)) ? LIVE_POLL_MS : LOBBY_POLL_MS)
          * (0.9 + Math.random() * 0.2)
        const joinWait = player.joined ? Infinity : Math.max(0, joinAt - performance.now())
        await Promise.race([sleep(Math.min(delay, joinWait), stop.signal), new Promise(resolve => { wake = resolve })])
        wake = null
      }
    }
    const playing = Promise.all(players.map(playerLoop))

    // 4. The game: start once everyone has joined, then each question closes, results show, and the host moves on.
    const joinDeadline = performance.now() + (opts.joinSeconds + 50) * 1_000
    while (players.some(player => !player.joined) && performance.now() < joinDeadline) await sleep(1_000)
    const joined = players.filter(player => player.joined).length
    if (joined < 3) throw new Error(`only ${joined} players joined; the game needs at least 3 for its prizes`)
    await sleep(5_000)
    stage = 'live'
    const started = performance.now()
    if ((await host.command('start'))?.status !== 'ok') {
      await host.poll() // a lost reply: the game may still have started
      if (host.state?.phase !== 'live') throw new Error('the host could not start the game')
    }
    log(`started with ${joined} players`)
    for (let number = 1; number <= 10 && !stop.signal.aborted; number++) {
      currentStep = `question ${number}`
      // Wait for the host's own view of this question's close, plus the results pause.
      const deadline = performance.now() + 90_000
      for (;;) {
        if (performance.now() > deadline) throw new Error(`the host never saw question ${number} close`)
        const state = host.state
        if (state?.number === number && state.closesAt && host.sync) {
          const closesLocal = host.sync.sentAt + (Date.parse(state.closesAt) - host.sync.serverNow)
          if (performance.now() >= closesLocal + opts.resultsSeconds * 1_000) break
        }
        await sleep(250, stop.signal)
      }
      // Next and End carry the current question, so a lost reply is checked against the host's state before one retry.
      const action = number === 10 ? 'end' : 'next'
      const moved = () => number === 10 ? host.state?.phase === 'ended' : host.state?.number === number + 1
      const reply = await host.command(action)
      if (reply?.status !== 'ok') {
        await host.poll()
        if (!moved()) {
          log(`host ${action} after question ${number}: ${reply?.status ?? 'no reply'}; retrying once`)
          const retry = await host.command(action)
          if (retry?.status !== 'ok') { await host.poll(); if (!moved()) throw new Error(`the host could not move on after question ${number}`) }
        } else log(`host ${action} after question ${number}: the reply was lost, but the game moved on`)
      }
      log(`question ${number} done`)
    }
    stage = 'ended'
    if (host.state?.ties?.needed) { currentStep = 'the draw'; await sleep(3_000); await host.command('draw'); log('draw recorded') }
    currentStep = 'the results pause'
    await sleep(12_000)
    currentStep = 'reading final results'
    // Each phone has polled since End; only a phone whose last poll is older reads once more, on its own clock.
    const final = await Promise.all(players.filter(player => player.joined).map(async player => {
      if (player.last?.phase !== 'ended') {
        await sleep(Math.random() * 3_000)
        const reply = await player.poll('poll (results)', player.eventId)
        if (reply?.json?.status === 'ok') player.last = reply.json
      }
      return { player, me: player.last?.phase === 'ended' ? player.last.me : null }
    }))
    log(`final results read for ${final.filter(row => row.me).length} players`)
    currentStep = 'switching off'
    await host.command('off')
    stage = 'off'; currentStep = 'stopping the players'
    stop.abort(); await Promise.allSettled([playing, hostLoop])
    log('players stopped')

    // 5. Checks: every joined player's final score equals their own locked first-option answers; ranks follow scores.
    let scoreMismatches = 0, rankInversions = 0
    const rows = final.filter(row => row.me).map(row => ({ score: row.me.score, position: row.me.position,
      expected: [...row.player.answers.values()].filter(answer => answer && typeof answer === 'object' && answer.option === 0).length,
      answered: [...row.player.answers.values()].filter(answer => answer && typeof answer === 'object').length }))
    for (const row of rows) if (row.score !== row.expected) scoreMismatches++
    for (const a of rows) for (const b of rows) if (a.score > b.score && a.position >= b.position) rankInversions++
    const report = {
      target: { supabase: target.supabase.hostname, mode: opts.direct ? 'direct' : target.site.origin }, players: opts.players, joined,
      gameSeconds: Math.round((performance.now() - started) / 1000),
      answers: { ...outcomes, everyQuestionAnswered: rows.filter(row => row.answered === 10).length },
      checks: { finalResultsRead: rows.length, scoreMismatches, rankInversions, winners: host.state?.winners?.length ?? null },
      ...metrics.summary(),
    }
    return report
  } catch (error) {
    // What was measured before the failure helps as much as the failure itself.
    error.partial = { step: currentStep, ...metrics.summary() }
    throw error
  } finally {
    process.removeListener('SIGINT', interrupted)
    await cleanup()
  }
}

function printReport(report) {
  const lines = ['', `Players ${report.players}, joined ${report.joined}, game ${report.gameSeconds} s (${report.target.mode})`,
    `Answers: ${report.answers.locked} locked, ${report.answers.closed} too late, ${report.answers.other} failed, ${report.answers.missed} missed;` +
      ` ${report.answers.everyQuestionAnswered} players answered all 10`,
    `Checks: ${report.checks.finalResultsRead} final results read, ${report.checks.scoreMismatches} score mismatches, ${report.checks.rankInversions} rank inversions, ${report.checks.winners} winners`,
    '', 'request            count     p50 ms    p95 ms    p99 ms    max ms   errors']
  for (const [type, row] of Object.entries(report.requests)) {
    const cell = value => value === null ? '-' : Math.round(value).toString()
    lines.push(`${type.padEnd(18)} ${String(row.count).padStart(6)} ${cell(row.p50).padStart(9)} ${cell(row.p95).padStart(9)} ${cell(row.p99).padStart(9)} ${cell(row.max).padStart(9)} ${String(row.errors).padStart(8)}`)
  }
  if (Object.keys(report.failures).length) lines.push('', 'Failures:', ...Object.entries(report.failures).map(([key, n]) => `  ${key}: ${n}`))
  process.stdout.write(lines.join('\n') + '\n')
}

if (require.main === module) {
  const argv = process.argv.slice(2)
  let settled = false
  // An empty event loop with the run unfinished is a failure, never a silent exit 0.
  process.on('beforeExit', () => {
    if (settled) return
    settled = true
    process.stderr.write(`load test: stopped while ${currentStep} without finishing; active: ${process.getActiveResourcesInfo().join(', ') || 'none'}\n`)
    process.exitCode = 1
  })
  main(argv).finally(() => { settled = true }).then(report => {
    if (report.cleaned !== undefined) { process.stdout.write(`Deleted ${report.cleaned} leftover load-test accounts.\n`); return }
    printReport(report)
    const at = argv.indexOf('--report')
    if (at >= 0) fs.writeFileSync(argv[at + 1], JSON.stringify(report, null, 2) + '\n')
    const failed = report.checks.scoreMismatches || report.checks.rankInversions || report.joined < report.players
    process.exitCode = failed ? 1 : 0
  }).catch(error => {
    process.stderr.write(`load test: ${error.message}\n`)
    if (error.partial) {
      process.stderr.write(`Measured before the failure (during ${error.partial.step}):\n`)
      for (const [type, row] of Object.entries(error.partial.requests)) {
        process.stderr.write(`  ${type}: ${row.count} requests, p50 ${Math.round(row.p50 ?? 0)} ms, p95 ${Math.round(row.p95 ?? 0)} ms, ${row.errors} errors\n`)
      }
      for (const [key, n] of Object.entries(error.partial.failures)) process.stderr.write(`  ${key}: ${n}\n`)
    }
    process.exitCode = 1
  })
}

module.exports = { checkTarget, directRequest, readHidden, sessionCookies, continuityToken, jwtClaims, percentiles, answerDelayMs,
  parseArgs, loadPack, main, LOAD_ACCOUNT }
