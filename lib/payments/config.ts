// lib/payments/config.ts — Which provider takes new checkouts and which can verify an existing order. Fails closed:
// without a valid Bachs key nothing is sold, and the fake provider exists only in a verified local environment (the
// same rule as AI_PRACTICE_ACCEPT_TEST_GRANTS), so asking for it anywhere else sells nothing rather than faking money.
// Secrets are read here and passed to the adapter only; they are never logged or returned.
import 'server-only'
import { isVerifiedLocalEnvironment } from '@/lib/ai-practice/entitlement'
import { matchesSupabaseProject } from '@/lib/supabase/projects.cjs'
import { bachsApiBase, createBachsProvider } from './bachs'
import { createFakeProvider } from './fake'
import type { FakeProvider } from './fake'
import type { PaymentProvider, ProviderId } from './provider'

type Env = Readonly<Record<string, string | undefined>>
const MIN_WEBHOOK_SECRET_LENGTH = 16

export type PaymentsConfig = {
  /** The provider new checkouts go to, or null when payments are not configured here. */
  checkoutProvider: PaymentProvider | null
  /** The provider an existing order (by its stored provider id) is verified with, or null when it is not allowed here. */
  providerFor(id: string): PaymentProvider | null
}

let localFake: FakeProvider | null = null
/** One fake per process, so a local checkout and its later verification see the same answers. */
export function localFakeProvider(): FakeProvider {
  localFake ??= createFakeProvider()
  return localFake
}

export function fakeProviderAllowed(env: Env = process.env): boolean {
  return env.PAYMENTS_PROVIDER === 'fake' && isVerifiedLocalEnvironment(env)
}

function webhookSecrets(env: Env): string[] {
  return [env.BACHS_WEBHOOK_SECRET, env.BACHS_WEBHOOK_SECRET_PREVIOUS]
    .filter((secret): secret is string => typeof secret === 'string' && secret === secret.trim()
      && secret.length >= MIN_WEBHOOK_SECRET_LENGTH)
}

/** The refund alert channel (lib/payments/alerts.ts): a sending-only Resend key and the team's inbox, and which project
 *  this deployment serves, so an alert names the command to run. */
export type AlertSettings = { apiKey: string; to: string[]; project: 'production' | 'test' | null }
const RESEND_KEY = /^re_[A-Za-z0-9_-]{8,200}$/
const INBOX = /^[^\s@,<>"()]{1,64}@[A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63})+$/
const MAX_ALERT_INBOXES = 5

/** PAYMENT_ALERTS_RESEND_KEY and PAYMENT_ALERTS_TO (one address, or up to five separated by commas). Without both, null:
 *  nothing is sent and the alerts wait, listed by payments-health. A malformed one is refused the same way, and neither
 *  value is ever logged. */
export function readAlertSettings(env: Env = process.env): AlertSettings | null {
  const apiKey = env.PAYMENT_ALERTS_RESEND_KEY ?? ''
  const list = env.PAYMENT_ALERTS_TO ?? ''
  if (apiKey.trim() === '' || list.trim() === '') return null
  const to = list.split(',').map(inbox => inbox.trim())
  if (!RESEND_KEY.test(apiKey) || to.length > MAX_ALERT_INBOXES || !to.every(inbox => INBOX.test(inbox))) {
    console.error('payments: alert settings refused')
    return null
  }
  const project = matchesSupabaseProject('production', env.NEXT_PUBLIC_SUPABASE_URL) ? 'production'
    : matchesSupabaseProject('test', env.NEXT_PUBLIC_SUPABASE_URL) ? 'test' : null
  return { apiKey, to, project }
}

export function readPaymentsConfig(env: Env = process.env, options: { fetch?: typeof fetch; fake?: FakeProvider } = {}):
  PaymentsConfig {
  const key = env.BACHS_API_KEY ?? ''
  const base = bachsApiBase(key)
  // A production build can also be a preview or the test site. Only the live deployment may move real money.
  const liveAllowed = env.VERCEL_ENV === 'production'
    && matchesSupabaseProject('production', env.NEXT_PUBLIC_SUPABASE_URL)
  const keyAllowed = base !== null && (key.startsWith('sk_sandbox_') || liveAllowed)
  if (base !== null && key.startsWith('sk_live_') && !liveAllowed) {
    console.error('payments: live key refused outside the production deployment of the live Supabase project')
  }
  const secrets = webhookSecrets(env)
  const bachs = keyAllowed && secrets.length > 0
    ? createBachsProvider({ apiKey: key, webhookSecrets: secrets, fetch: options.fetch }) : null
  const fake = fakeProviderAllowed(env) ? options.fake ?? localFakeProvider() : null
  const providers: Partial<Record<ProviderId, PaymentProvider>> = { ...(bachs ? { bachs } : {}), ...(fake ? { fake } : {}) }
  return {
    checkoutProvider: env.PAYMENTS_PROVIDER === 'fake' ? fake : bachs,
    providerFor: id => (id === 'bachs' || id === 'fake') ? providers[id] ?? null : null,
  }
}
