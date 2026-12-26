// lib/auth/security.test.ts — Regression checks for redirects, rollout, request bounds and cookie policy.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { getSafeReturnPath } from './redirect'
import { getStudentCookieOptions } from './cookies'
import { isStudentAuthEnabled } from './config'
import { readAuthRequest } from './request'
import { codeSchema, confirmSchema, emailRequestSchema, loginSchema, recoveryVerificationSchema,
  registerSchema, resetSchema } from './schemas'
import { DEFAULT_AUTH_REDIRECT } from './constants'
import { checkoutHref } from '../payments/paths'
import { PROMO_CODE, typedPromoCode } from '../payments/promo'

// Executed in Node with the test-only server-only shim; no provider calls or real secrets.
test('redirects reject external, encoded, control, privileged and looping destinations', () => {
  assert.equal(DEFAULT_AUTH_REDIRECT, '/dashboard')
  for (const path of ['https://evil.test', '//evil.test', '/\\evil.test', '/%2f%2fevil.test',
    '/api/auth/login', '/admin/settings', '/ADMIN', '/ADMIN/users', '/auth/confirm', '/login', '/confirm-email',
    '/courses?code=123', '/courses#code', '/courses\n', '/a/../admin', '/a/%2e%2e/admin']) {
    assert.equal(getSafeReturnPath(path), DEFAULT_AUTH_REDIRECT)
  }
  assert.equal(getSafeReturnPath('/account'), '/account')
  assert.equal(getSafeReturnPath('/admin'), '/admin')
  assert.equal(getSafeReturnPath('/dashboard'), '/dashboard')
  assert.equal(getSafeReturnPath('/courses/business-statistics'), '/courses/business-statistics')
})

test('only five return paths keep a query string, each with one strictly shaped value', () => {
  const attempt = '9e4a1d85-6f70-4182-9d9e-0f1a2b3c4d5e'
  for (const path of [`/courses/business-statistics/quiz?attempt=${attempt}`, `/courses/use-of-english/theory?question=${attempt}`,
    '/courses/business-statistics/quiz?mode=exam', '/access/checkout?plan=standard_semester', '/access/checkout?plan=plus_session', `/access/checkout/return?order=${attempt}`]) {
    assert.equal(getSafeReturnPath(path), path)
  }
  for (const path of [`/courses/x/quiz?attempt=${attempt}&code=1`, '/access/checkout?plan=gold_semester',
    '/access/checkout?plan=standard_semester&next=//evil.test', `/access/checkout/return?order=${attempt}#x`,
    '/access/checkout/return?order=not-a-uuid', `/admin/quiz?attempt=${attempt}`, `//evil.test/access/checkout?plan=plus_session`,
    `/courses/x/quiz?code=${attempt}`, '/courses/x/theory?question=not-a-uuid', `/courses/x/theory?question=${attempt}&next=//evil.test`,
    `/courses/x/theory?question=${attempt}#x`, `/courses/x/notes?question=${attempt}`, `//evil.test/courses/x/theory?question=${attempt}`,
    '/courses/x/quiz?mode=instant', '/courses/x/quiz?mode=exam&next=//evil.test', '/courses/x/quiz?mode=exam#x',
    '/courses/x/quiz?mode=', '/courses/x/theory?mode=exam', '/admin/quiz?mode=exam', '//evil.test/courses/x/quiz?mode=exam',
    '/courses/X/quiz?mode=exam']) {
    assert.equal(getSafeReturnPath(path), DEFAULT_AUTH_REDIRECT, path)
  }
})

test('signing in from Confirm courses keeps the promo code: exactly the address that page writes, and nothing else', () => {
  const plans = ['standard_semester', 'standard_session', 'plus_semester', 'plus_session'] as const
  for (const plan of plans) {
    assert.equal(getSafeReturnPath(`/access/checkout?plan=${plan}&code=LEGACY500`), `/access/checkout?plan=${plan}&code=LEGACY500`)
  }
  // Whatever the page makes of a typed code, sign-in keeps it exactly when the page would (PROMO_CODE).
  for (const typed of ['LEGACY500', ' legacy500 ', 'A1B', 'AB', 'A'.repeat(32), 'A'.repeat(33), 'LEGACY-500', 'LEGACY 500', 'ÉCOLE', '//evil.test']) {
    const code = typedPromoCode(typed)
    const page = checkoutHref('plus_session', code)
    assert.equal(getSafeReturnPath(page), code !== null && PROMO_CODE.test(code) ? page : DEFAULT_AUTH_REDIRECT, typed)
  }
  const checkout = '/access/checkout?plan=standard_semester'
  for (const path of [
    // A code that isn't one.
    `${checkout}&code=`, `${checkout}&code=AB`, `${checkout}&code=${'A'.repeat(33)}`, `${checkout}&code=legacy500`,
    `${checkout}&code=LEGACY-500`, `${checkout}&code=LEGACY%20500`, `${checkout}&code=LEGACY500%26next%3D//evil.test`,
    `${checkout}&code=<script>`, `${checkout}&code=LEGACY500\n`,
    // Anything more than the plan and the code, or in another order.
    `${checkout}&code=LEGACY500&next=//evil.test`, `${checkout}&code=LEGACY500&status=signed-out`,
    `${checkout}&code=LEGACY500&code=LEGACY500`, `${checkout}&code=LEGACY500#promo`, `${checkout}&status=signed-out&code=LEGACY500`,
    '/access/checkout?code=LEGACY500&plan=standard_semester', '/access/checkout?code=LEGACY500',
    // Another plan, page or site.
    '/access/checkout?plan=gold_semester&code=LEGACY500', '/access/checkout?plan=&code=LEGACY500', '/access?plan=standard_semester&code=LEGACY500',
    '/access/checkout/return?plan=standard_semester&code=LEGACY500', `//evil.test${checkout}&code=LEGACY500`,
    `https://evil.test${checkout}&code=LEGACY500`, `/\\evil.test${checkout}&code=LEGACY500`]) {
    assert.equal(getSafeReturnPath(path), DEFAULT_AUTH_REDIRECT, path)
  }
})

test('schemas normalize email but preserve passwords and reject extra identifiers', () => {
  const parsed = registerSchema.parse({ email: ' Student@Example.test ', password: '  unchanged  ' })
  assert.equal(parsed.email, 'student@example.test')
  assert.equal(parsed.password, '  unchanged  ')
  assert.equal(resetSchema.safeParse({ email: 'a@example.test', code: '123456', password: 'password', user_id: 'x' }).success, false)
  assert.equal(codeSchema.safeParse('12345678').success, true)
  assert.equal(codeSchema.safeParse('12a').success, false)
  assert.equal(codeSchema.safeParse('1'.repeat(100)).success, false)
})

test('every student auth email surface uses the same format rule and normalization', () => {
  const schemas = [
    { schema: emailRequestSchema, rest: {} },
    { schema: registerSchema, rest: { password: 'password' } },
    { schema: loginSchema, rest: { password: 'x' } },
    { schema: confirmSchema, rest: { code: '123456' } },
    { schema: recoveryVerificationSchema, rest: { code: '123456' } },
    { schema: resetSchema, rest: { password: 'password' } },
  ]
  for (const { schema, rest } of schemas) {
    assert.equal(schema.parse({ email: ' Student@Example.test ', ...rest }).email, 'student@example.test')
    for (const email of ['plain-address', '@example.test', 'student@', 'student example@test.com']) {
      const result = schema.safeParse({ email, ...rest })
      assert.equal(result.success, false)
      if (!result.success) assert.equal(result.error.issues[0].message, 'Enter a valid email.')
    }
  }
})

test('rollout is exact; disabled, cross-origin, malformed and oversized requests fail closed', async () => {
  const oldFlag = process.env.STUDENT_AUTH_ENABLED
  const oldOrigin = process.env.NEXT_PUBLIC_SITE_URL
  const req = (body: string, origin = 'http://localhost:3000') => new Request('http://localhost:3000/api/auth/register', {
    method: 'POST', headers: { origin, 'content-type': 'application/json' }, body,
  })
  try {
    for (const value of [undefined, 'false', 'TRUE', '1', 'true ']) {
      if (value === undefined) delete process.env.STUDENT_AUTH_ENABLED
      else process.env.STUDENT_AUTH_ENABLED = value
      assert.equal(isStudentAuthEnabled(), false)
      await assert.rejects(readAuthRequest(req('{}'), registerSchema), { status: 503 })
    }
    process.env.STUDENT_AUTH_ENABLED = 'true'
    process.env.NEXT_PUBLIC_SITE_URL = 'http://localhost:3000'
    assert.equal(isStudentAuthEnabled(), true)
    await assert.rejects(readAuthRequest(req('{}', 'https://evil.test'), registerSchema), { status: 403 })
    await assert.rejects(readAuthRequest(req('{'), registerSchema), { status: 400 })
    await assert.rejects(readAuthRequest(req(' '.repeat(5000)), registerSchema), { status: 413 })
  } finally {
    if (oldFlag === undefined) delete process.env.STUDENT_AUTH_ENABLED
    else process.env.STUDENT_AUTH_ENABLED = oldFlag
    if (oldOrigin === undefined) delete process.env.NEXT_PUBLIC_SITE_URL
    else process.env.NEXT_PUBLIC_SITE_URL = oldOrigin
  }
})

test('cookie hardening preserves rotation metadata and enforces production Secure', () => {
  const previous = process.env.NODE_ENV
  try {
    Object.assign(process.env, { NODE_ENV: 'production' })
    const expires = new Date('2030-01-01')
    const options = getStudentCookieOptions({ expires, maxAge: 99, httpOnly: false, secure: false, sameSite: 'none' })
    assert.equal(options.expires, expires)
    assert.equal(options.maxAge, 99)
    assert.equal(options.httpOnly, true)
    assert.equal(options.sameSite, 'lax')
    assert.equal(options.secure, true)
    assert.equal(options.path, '/')
  } finally {
    if (previous === undefined) Reflect.deleteProperty(process.env, 'NODE_ENV')
    else Object.assign(process.env, { NODE_ENV: previous })
  }
})

test('login accepts short non-empty credentials while password creation retains its minimum', async () => {
  const { loginSchema, registerSchema, resetSchema } = await import('./schemas')
  const input = { email: 'student@example.test', password: 'x' }
  assert.equal(loginSchema.safeParse(input).success, true)
  assert.equal(registerSchema.safeParse(input).success, false)
  assert.equal(resetSchema.safeParse(input).success, false)
  for (const [field, value, message] of [
    ['email', '', 'Enter your email.'],
    ['email', 'invalid', 'Enter a valid email.'],
    ['password', '', 'Enter your password.'],
  ]) {
    const result = loginSchema.safeParse({ ...input, [field]: value })
    assert.equal(result.success, false)
    if (!result.success) assert.equal(result.error.issues[0].message, message)
  }
})
