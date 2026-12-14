// app/campus-bot/flash.ts — "Chat deleted.", carried from the chat that was deleted to the list the student lands on,
// within this page's life in the browser. Set only from a tap, so the server never holds one.
let line: string | null = null

export function setFlash(text: string): void { line = text }
export function peekFlash(): string | null { return line }
export function clearFlash(): void { line = null }
