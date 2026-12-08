import type { Room } from './contract'

export const FACT_HEADINGS = {
  department: ['What a department!', 'Going strong together'],
  toughest: ['Quite tough!', 'A tough one'],
  perfect: ['Still perfect', 'No misses yet'],
  close: ['Neck and neck', 'So close!'],
  climber: ['Big climb', 'Moving up!'],
  streak: ['On a roll', 'Keeping it going'],
  fastest: ['Lightning fast', 'Quick thinking!'],
  trend_up: ['Warming up', 'Finding your stride'],
  trend_down: ['Getting tougher', 'More of a challenge'],
  stakes: ['All to play for', 'Still in the running'],
  new_leader: ['A new leader!', 'Taking the lead'],
  only_one: ['One of a kind', 'One sharp answer'],
  clean_sweep: ['Everyone got it!', 'All correct!'],
  popular_wrong: ['A popular pick', 'A tricky choice'],
} satisfies Record<string, [string, string]>

function knownKind(kind: string): kind is keyof typeof FACT_HEADINGS {
  return Object.hasOwn(FACT_HEADINGS, kind)
}

/** Every device picks by question number; legacy and unknown kinds keep their text without a heading. */
export function factHeading(fact: Room['facts'][number], questionNumber: number): string | null {
  if (fact.kind === null || !knownKind(fact.kind)) return null
  const headings = FACT_HEADINGS[fact.kind]
  return headings[questionNumber % headings.length]
}
