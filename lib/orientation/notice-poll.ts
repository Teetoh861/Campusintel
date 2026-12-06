import { quizRequest, QuizRequestError } from './client'
import { QUIZ_NOTICE_NONE, QUIZ_NOTICE_IDLE_MS, quizNoticeSchema } from './contract'
import type { QuizNotice } from './contract'

type PollEnvironment = {
  hidden: () => boolean
  schedule: (run: () => void,delay: number) => ReturnType<typeof setTimeout>
  cancel: (timer: ReturnType<typeof setTimeout>) => void
  listen: (resume: () => void) => () => void
  request: (signal: AbortSignal) => Promise<unknown>
}

/** One request in flight, no hidden-page requests, and one timer shared by the card and banner. */
export function startQuizNoticePoll(publish: (data: QuizNotice | null) => void, environment: PollEnvironment): () => void {
  let stopped = false, signedOut = false, controller: AbortController | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  const clear = () => { if (timer !== undefined) environment.cancel(timer); timer = undefined }
  async function tick() {
    clear()
    if (stopped || signedOut || controller || environment.hidden()) return
    const request = new AbortController()
    controller = request
    let delay = QUIZ_NOTICE_IDLE_MS
    try {
      const data = quizNoticeSchema.parse(await environment.request(request.signal))
      if (!stopped && !request.signal.aborted && !environment.hidden()) { publish(data); delay = data.recheckAfter * 1_000 }
    } catch (error) {
      if (!stopped && !request.signal.aborted) {
        publish(null)
        signedOut = error instanceof QuizRequestError && error.signedOut
      }
    } finally {
      if (controller === request) {
        controller = null
        if (!stopped && !signedOut && !environment.hidden()) timer = environment.schedule(() => { void tick() },delay)
      }
    }
  }
  const visible = () => {
    clear()
    if (environment.hidden()) { controller?.abort(); return }
    if (controller?.signal.aborted) controller = null
    void tick()
  }
  const unlisten = environment.listen(visible)
  void tick()
  return () => { stopped = true; clear(); controller?.abort(); unlisten() }
}

/** Browser adapter kept separate so the scheduling and cancellation contract can be tested without a DOM. */
export function pollQuizNotice(publish: (data: QuizNotice | null) => void): () => void {
  return startQuizNoticePoll(publish,{
    hidden: () => document.hidden,
    schedule: (run,delay) => setTimeout(run,delay), cancel: timer => clearTimeout(timer),
    listen: resume => {
      document.addEventListener('visibilitychange',resume)
      window.addEventListener('online',resume)
      return () => { document.removeEventListener('visibilitychange',resume); window.removeEventListener('online',resume) }
    },
    request: signal => quizRequest('/api/orientation/notice',undefined,undefined,signal).catch(error => {
      if (error instanceof QuizRequestError && error.status === 404) return QUIZ_NOTICE_NONE
      throw error
    }),
  })
}
