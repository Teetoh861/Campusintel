// lib/practice/progress-release.ts — Whether Your progress opens on this site. The owner decided on 16 Dec 2026 that
// the content updates go live without it, and that it follows once her changes to it are in. Until then it opens only
// where the app talks to the test site's database (lib/tester/site.cjs, which fails closed): the live site shows no way
// in and its address is not found. The follow-up that adds her changes removes this file and its two calls.
import { isTesterSite } from '@/lib/tester/site.cjs'

/** True on the test site and in a local run; false everywhere else, the live site included. */
export function progressReportOpen(env: Readonly<Record<string, string | undefined>> = process.env): boolean {
  return isTesterSite(env)
}
