// lib/student-emails/render.ts — One student payment email from its database snapshot: subject, plain text and a simple
// HTML version. No images, no style sheets, no tracking; every value is escaped; links go only to the site's own
// address, built from fixed paths and the order's checked id. Dates and money use the app's own formatters (Lagos time).
import { formatAccessDate, formatAccessDay, formatAccessLastDay, naira, paymentReference, planName }
  from '@/lib/entitlements/presentation'
import { studentEmailSnapshot } from './content'
import type { ConfirmationSnapshot, ReminderSnapshot, StudentEmailSnapshot } from './content'
import { STUDENT_EMAIL_COPY as COPY } from './copy'

export type StudentEmail = { subject: string; text: string; html: string }
type Row = [label: string, value: string]
type Link = { label: string; href: string }
// `dates` are kept on one line in the HTML, so a narrow screen never splits a date.
type Layout = { subject: string; heading: string; greeting: string | null; lines: string[]; rows: Row[];
  button: Link; link: Link; dates: string[] }

const NAVY = '#1E417C'
const INK = '#12274A'
const MUTED = '#465672'
const BORDER = '#DBE1EB'
const PAGE = '#F4F6FA'
const FONT = 'Arial,Helvetica,sans-serif'
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])

/** The site's own origin (NEXT_PUBLIC_SITE_URL): https, or http on this machine only, with nothing after the host. */
export function emailOrigin(origin: string): string {
  const url = new URL(origin)
  if (url.origin !== origin.replace(/\/$/, '') || url.username || url.password || url.search || url.hash ||
      !(url.protocol === 'https:' || (url.protocol === 'http:' && LOCAL_HOSTS.has(url.hostname)))) {
    throw new Error('Email links need the site address')
  }
  return url.origin
}

export function escapeHtml(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

/** The student's first name on one line, or null: control characters and line breaks become single spaces. */
function cleanName(name: string | null): string | null {
  const clean = (name ?? '').replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\s]+/gu, ' ').trim()
  return clean === '' ? null : clean
}

function confirmationLayout(s: ConfirmationSnapshot, origin: string): Layout {
  const c = s.content
  const plan = planName(c.tier, c.period)
  const courses = [c.department, c.level, c.session_label].filter((part): part is string => part !== null).join(' · ')
  const dates = [formatAccessDay(c.paid_at)]
  const rows: Row[] = [[COPY.plan, plan], [COPY.amount, naira(c.amount_kobo)], [COPY.paid, formatAccessDate(c.paid_at)],
    [COPY.reference, paymentReference(s.order_id)], [COPY.courses, courses],
    [c.first_period, c.first_ends_at === null ? COPY.datesToFollow : COPY.until(formatAccessLastDay(c.first_ends_at))]]
  if (c.first_ends_at !== null) dates.push(formatAccessLastDay(c.first_ends_at))
  if (c.period === 'session') {
    const set = c.second_starts_at !== null && c.second_ends_at !== null
    if (set) dates.push(formatAccessDay(c.second_starts_at!), formatAccessLastDay(c.second_ends_at!))
    rows.push([c.second_period ?? 'Second Semester', set
      ? COPY.range(formatAccessDay(c.second_starts_at!), formatAccessLastDay(c.second_ends_at!)) : COPY.opensWhenItResumes])
  }
  return { subject: COPY.subscribedSubject(plan), heading: COPY.subscribedHeading, greeting: cleanName(c.first_name),
    lines: [], rows, button: { label: COPY.viewReceipt, href: `${origin}/access/receipts/${s.order_id}` },
    link: { label: COPY.toDashboard, href: `${origin}/dashboard` }, dates }
}

function reminderLayout(s: ReminderSnapshot, origin: string): Layout {
  const c = s.content
  const plan = planName(c.tier, c.period)
  const lastDay = formatAccessLastDay(c.ends_at)
  const week = s.kind === 'ending-7d'
  const subject = week ? COPY.weekSubject(lastDay) : COPY.daySubject
  return { subject, heading: subject, greeting: cleanName(c.first_name),
    lines: [`${week ? COPY.weekLine(plan, lastDay) : COPY.dayLine(plan, lastDay)} ${COPY.afterEnd}`], rows: [],
    button: { label: COPY.viewPlan, href: `${origin}/access` }, link: { label: COPY.toDashboard, href: `${origin}/dashboard` },
    dates: [lastDay] }
}

function plainText(layout: Layout, confirmation: boolean): string {
  const parts: string[] = []
  if (layout.greeting !== null) parts.push(COPY.greeting(layout.greeting))
  if (confirmation) parts.push(COPY.subscribedLine)
  parts.push(...layout.lines)
  if (layout.rows.length > 0) parts.push(layout.rows.map(([label, value]) => `${label}: ${value}`).join('\n'))
  parts.push(`${layout.button.label}\n${layout.button.href}`, `${layout.link.label}\n${layout.link.href}`,
    `${COPY.helpBefore}${COPY.helpAddress}.`)
  return `${parts.join('\n\n')}\n`
}

/** Escaped text with each of the layout's dates held on one line (one pass, longest first, so none is wrapped twice). */
function keepDates(text: string, dates: string[]): string {
  const escaped = escapeHtml(text)
  const unique = [...new Set(dates.filter(date => date !== ''))].sort((a, b) => b.length - a.length)
  if (unique.length === 0) return escaped
  const pattern = new RegExp(unique.map(date => escapeHtml(date).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g')
  return escaped.replace(pattern, match => `<span style="white-space:nowrap;">${match}</span>`)
}

function html(layout: Layout): string {
  const e = escapeHtml
  const k = (text: string) => keepDates(text, layout.dates)
  const text = `font-family:${FONT};color:${INK};font-size:16px;line-height:24px`
  const cell = `padding:10px 0;border-bottom:1px solid ${BORDER};vertical-align:top;font-family:${FONT};font-size:15px;line-height:22px`
  const rows = layout.rows.length === 0 ? '' : `<table cellpadding="0" cellspacing="0" border="0" width="100%" ` +
    `style="border-collapse:collapse;margin:0 0 8px;">${layout.rows.map(([label, value]) =>
      `<tr><th scope="row" align="left" style="${cell};padding-right:16px;font-weight:normal;color:${MUTED};` +
      `white-space:nowrap;">${e(label)}</th><td align="right" style="${cell};color:${INK};">${k(value)}</td></tr>`).join('')}` +
    '</table>'
  const lines = layout.lines.map(line => `<p style="margin:0 0 16px;${text};">${k(line)}</p>`).join('')
  return '<!DOCTYPE html>' +
    '<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    `<meta name="color-scheme" content="light"><title>${e(layout.subject)}</title></head>` +
    `<body style="margin:0;padding:0;background-color:${PAGE};">` +
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:${PAGE};">` +
    '<tr><td align="center" style="padding:16px 8px;">' +
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" ' +
    `style="max-width:560px;background-color:#FFFFFF;border:1px solid ${BORDER};border-radius:12px;">` +
    `<tr><td style="padding:24px 20px;${text};">` +
    `<p style="margin:0 0 20px;font-family:${FONT};font-size:14px;line-height:20px;font-weight:bold;color:${NAVY};">` +
    `${e(COPY.brand)}</p>` +
    (layout.greeting === null ? '' : `<p style="margin:0 0 8px;${text};">${e(COPY.greeting(layout.greeting))}</p>`) +
    `<h1 style="margin:0 0 16px;font-family:${FONT};font-size:22px;line-height:28px;color:${INK};">${k(layout.heading)}</h1>` +
    lines + rows +
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0 16px;">' +
    `<tr><td style="border-radius:8px;background-color:${NAVY};"><a href="${e(layout.button.href)}" ` +
    `style="display:inline-block;padding:12px 20px;font-family:${FONT};font-size:16px;line-height:20px;font-weight:bold;` +
    `color:#FFFFFF;text-decoration:none;border-radius:8px;">${e(layout.button.label)}</a></td></tr></table>` +
    `<p style="margin:0 0 24px;${text};"><a href="${e(layout.link.href)}" style="color:${NAVY};` +
    `text-decoration:underline;">${e(layout.link.label)}</a></p>` +
    `<p style="margin:0;font-family:${FONT};font-size:14px;line-height:20px;color:${MUTED};">${e(COPY.helpBefore)}` +
    `<a href="mailto:${e(COPY.helpAddress)}" style="color:${MUTED};text-decoration:underline;">${e(COPY.helpAddress)}</a>.` +
    '</p></td></tr></table></td></tr></table></body></html>'
}

/** The email for one snapshot, rendered before it is queued; the queue then sends exactly this on every attempt. */
export function renderStudentEmail(input: StudentEmailSnapshot, siteOrigin: string): StudentEmail {
  const snapshot = studentEmailSnapshot.parse(input)
  const origin = emailOrigin(siteOrigin)
  const layout = snapshot.kind === 'confirmation' ? confirmationLayout(snapshot, origin) : reminderLayout(snapshot, origin)
  return { subject: layout.subject, text: plainText(layout, snapshot.kind === 'confirmation'), html: html(layout) }
}
