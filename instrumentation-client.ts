// instrumentation-client.ts — Next runs this in the browser before the app starts. iPhones on iOS 15 to 16.3 lack
// three features the app calls: AbortSignal.timeout, AbortSignal.any and crypto.randomUUID. Each is added only where
// it is missing, and browsers that have it keep their own. Nothing here may throw: the app would not start at all.

/** AbortSignal.timeout (Safari 16): a signal that aborts with a TimeoutError once `milliseconds` have passed. */
function fillAbortSignalTimeout(): void {
  if (typeof AbortSignal !== 'function' || typeof AbortSignal.timeout === 'function' ||
    typeof AbortController !== 'function' || typeof DOMException !== 'function' ||
    typeof setTimeout !== 'function') return
  AbortSignal.timeout = function timeout(milliseconds: number): AbortSignal {
    const controller = new AbortController()
    setTimeout(() => controller.abort(new DOMException('The operation timed out.', 'TimeoutError')), milliseconds)
    return controller.signal
  }
}

/** AbortSignal.any (Safari 17.4): a signal that aborts with the reason of the first of `signals` to abort, at once if
 * one already has. */
function fillAbortSignalAny(): void {
  if (typeof AbortSignal !== 'function' || typeof AbortSignal.any === 'function' ||
    typeof AbortController !== 'function') return
  AbortSignal.any = function any(signals: Iterable<AbortSignal>): AbortSignal {
    const controller = new AbortController()
    const inputs = Array.from(signals)
    // Runs with the aborting signal as `this`, and stops following the rest so no signal keeps the listener.
    function follow(this: AbortSignal): void {
      for (const signal of inputs) signal.removeEventListener('abort', follow)
      controller.abort(this.reason)
    }
    const aborted = inputs.find(signal => signal.aborted)
    if (aborted) controller.abort(aborted.reason)
    else for (const signal of inputs) signal.addEventListener('abort', follow)
    return controller.signal
  }
}

/** crypto.randomUUID (Safari 15.4): an RFC 4122 version 4 id made from crypto.getRandomValues. */
function fillRandomUUID(): void {
  if (typeof crypto !== 'object' || crypto === null || typeof crypto.randomUUID === 'function' ||
    typeof crypto.getRandomValues !== 'function') return
  crypto.randomUUID = function randomUUID() {
    const bytes = new Uint8Array(16)
    crypto.getRandomValues(bytes)
    bytes[6] = (bytes[6] & 0x0f) | 0x40 // version 4
    bytes[8] = (bytes[8] & 0x3f) | 0x80 // RFC 4122 variant
    const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
  }
}

// A fill-in that cannot be added (on a locked object, say) leaves only that feature missing, as before.
for (const fill of [fillAbortSignalTimeout, fillAbortSignalAny, fillRandomUUID]) {
  try { fill() } catch { /* The app starts either way. */ }
}

export {} // A module, so the helpers above stay private to this file.
