/** Conservative shared deadline: charge the complete request round trip to the phone. */
export function quizRemaining(serverNow: string, deadline: string, sentAt: number, monotonicNow: number): number {
  return Math.max(0,Date.parse(deadline) - Date.parse(serverNow) - Math.max(0,monotonicNow - sentAt))
}
/** Display the current six-character code in threes and keep legacy codes readable. */
export function formatClaimCode(code: string): string { return code.match(code.length === 6 ? /.{1,3}/g : /.{1,4}/g)?.join(' ') ?? code }
/** A zero-based option always carries its letter as well as its text. */
export function optionLetter(index: number): string { return String.fromCharCode(65 + index) }
