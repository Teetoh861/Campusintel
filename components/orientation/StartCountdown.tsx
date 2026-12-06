/** The start countdown leads straight into question 1, which the server opens as it ends. At zero it waits for the next reply. */
export function StartCountdown({ seconds }: { seconds: number | null }) {
  return <section className="orientation-phone-centre orientation-phone-countdown" aria-label="Quiz start countdown">
    <h1>The quiz is starting</h1>
    <p role="timer">{seconds === null ? '…' : seconds}</p>
  </section>
}
