// app/campus-bot/quiz-topic.ts — The topic a Campus Bot page chat last started a quiz on, kept in this tab for an hour
// (owner decision of 14 December 2026: a chat remembers a quiz started from it). It goes once, with the next message the
// student types in that chat; the server uses it only when that message follows on ("explain it"), and checks it as
// any topic. Nothing else is kept: no answers, no scores.

/** How long the topic is remembered. */
export const QUIZ_TOPIC_MS = 60 * 60 * 1_000

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

const key = (slug: string, chatId: string | null) => `campus-bot-quiz-topic:${slug}:${chatId ?? 'new'}`

/** This tab's session storage; null where it cannot be used (a private window that refuses it, or the server). */
function sessionStore(): Store | null {
  try { return typeof window === 'undefined' ? null : window.sessionStorage } catch { return null }
}

/** Remember the topic a quiz was started on from this chat. */
export function rememberQuizTopic(slug: string, chatId: string | null, itemId: string,
  store: Store | null = sessionStore(), now = Date.now()): void {
  try { store?.setItem(key(slug, chatId), JSON.stringify({ itemId, at: now })) } catch { /* not kept: no topic */ }
}

/** The topic a quiz was started on from this chat within the hour, once: it is forgotten as it is read. Null when there
 *  is none, it is older, or it is not one of `topics` (the study guide topics the page shows). */
export function takeQuizTopic(slug: string, chatId: string | null, topics: ReadonlyArray<{ itemId: string }> | null,
  store: Store | null = sessionStore(), now = Date.now()): string | null {
  try {
    const saved = store?.getItem(key(slug, chatId)) ?? null
    if (saved === null) return null
    store?.removeItem(key(slug, chatId))
    const parsed: unknown = JSON.parse(saved)
    if (typeof parsed !== 'object' || parsed === null) return null
    const { itemId, at } = parsed as { itemId?: unknown; at?: unknown }
    if (typeof itemId !== 'string' || typeof at !== 'number' || now - at > QUIZ_TOPIC_MS || now < at) return null
    return topics?.some(topic => topic.itemId === itemId) ? itemId : null
  } catch { return null }
}
