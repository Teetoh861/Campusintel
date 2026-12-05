import type { Room } from './contract'

export const FACT_HEADINGS = {
  department: 'What a department!', toughest: 'Quite tough!', perfect: 'Still perfect', close: 'Neck and neck',
  climber: 'Big climb', streak: 'On a roll', fastest: 'Lightning fast', trend_up: 'Warming up',
  trend_down: 'Getting tougher', stakes: 'All to play for',
} satisfies Record<NonNullable<Room['facts'][number]['kind']>, string>

/** Legacy text keeps its own wording without inventing a fact kind. */
export function factHeading(fact: Room['facts'][number]): string | null {
  return fact.kind === null ? null : FACT_HEADINGS[fact.kind]
}
