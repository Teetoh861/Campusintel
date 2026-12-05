'use client'

import { Printer } from 'lucide-react'
import { quizButton } from './parts'

/** The hall poster directs students to their own Dashboard; the host reads out the PIN. */
export function JoinPoster() {
  return <><button className={quizButton + ' orientation-print-control mb-6 max-w-sm'} onClick={() => window.print()}><Printer size={20} aria-hidden="true" />Print poster</button>
    <section id="orientation-poster" className="mx-auto grid max-w-2xl justify-items-center gap-8 py-8 text-center">
      <p className="text-2xl font-bold">CampusIntell</p>
      <h1 className="text-4xl font-bold leading-tight">Join the orientation quiz</h1>
      <p className="text-2xl leading-relaxed">Open CampusIntell. When the quiz opens, it&apos;s the first card on your Dashboard.</p>
      <p className="text-xl font-semibold">The PIN will be read out in the hall.</p>
    </section>
    <style>{'@media print {body * {visibility:hidden!important} #orientation-poster,#orientation-poster * {visibility:visible!important} #orientation-poster {position:absolute;inset:0;margin:0;max-width:none;padding:32px} .orientation-print-control {display:none!important}}'}</style>
  </>
}
