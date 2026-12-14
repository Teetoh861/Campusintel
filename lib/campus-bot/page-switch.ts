// lib/campus-bot/page-switch.ts — Whether the Campus Bot page is open: switched on by the team (course_chat_enabled,
// read through get_campus_bot_page, 20261214100000) with a provider configured to answer. The menu and the page read
// it at most once a minute per server instance; a failed read counts as off.
import 'server-only'
import { z } from 'zod'
import { campusBotProvider } from './provider'
import { createCampusBotServiceClient } from './service'

const CACHE_MS = 60_000
const answer = z.object({ course_chat: z.boolean() }).strict()

let cached: { open: boolean; until: number } | null = null

async function readSwitch(): Promise<boolean> {
  if (campusBotProvider() === null) return false
  const { data, error } = await createCampusBotServiceClient().rpc('get_campus_bot_page')
  const parsed = answer.safeParse(data)
  return !error && parsed.success && parsed.data.course_chat
}

/** Whether the Campus Bot page is open now, as last read within the minute. */
export async function readCampusBotPageOpen(now: () => number = Date.now,
  read: () => Promise<boolean> = readSwitch): Promise<boolean> {
  const at = now()
  if (cached !== null && cached.until > at) return cached.open
  const open = await read().catch(() => false)
  cached = { open, until: at + CACHE_MS }
  return open
}

/** Forget the last read (tests). */
export function resetCampusBotPageSwitch(): void {
  cached = null
}
