// lib/campus-bot/follow-up.ts — Whether a message typed in a Campus Bot page chat only follows on from the chat
// ("explain to me", "why?", "abeg explain am", "I don't think this is correct"), so it is about the topic the chat is on
// rather than a search of the whole course, and whether it asks for flashcards (owner decisions of 14 December 2026, D2
// and D3). Words only: no model call. A message is a follow-up when it has at most 12 words and every one is a common
// English word, a word that asks for more of the same or reacts to the last reply, or a filler students type, Nigerian
// English and Pidgin included. "What is going concern?" is not: "going" and "concern" name what it asks about.
import { ENGLISH_STOPWORDS, wordsOf } from './reply-text'

/** The most words a follow-up has: longer messages say what they ask about. */
export const FOLLOW_UP_MAX_WORDS = 12

// Words that ask for more of the same, or say what the student makes of the last reply.
const FOLLOW_UP_WORDS = new Set(('explain explains explained explaining explanation elaborate expand clarify break '
  + 'simplify simpler simple simply simplest easier easy plain plainly brief briefly short shorter summary summarise '
  + 'summarize repeat rephrase again more further detail details detailed example examples instance illustrate '
  + 'illustration another next continue go keep give show tell teach say said saying talk talking mean means meant '
  + 'meaning understand understood understanding get got follow confused confusing lost clear unclear sure wrong right '
  + 'correct incorrect true false really think thought agree disagree believe doubt yes yeah yea yep okay alright '
  + 'please kindly help topic lesson point part bit little step steps idea concept one word words slowly way ways '
  + 'differently different better well still stuff thing things make makes made sense take enter head term terms '
  + 'language layman manner').split(' '))

// Fillers students type: Nigerian English and Pidgin ("abeg", "wetin", "na", "dey", "oya"), forms of address, and what
// is left of a contraction once its apostrophe splits it ("I'm", "you'll", "isn't").
const FILLERS = new Set(('abeg biko jor joor jare wetin na dey oya sha shey abi ehn ehen una dis dat wey fit nau sef '
  + 'kuku dem im wan e sir ma mah madam maam oga bro boss guy m ll re ve d isn doesn didn wasn aren ain couldn wouldn '
  + 'shouldn won haven hasn').split(' '))

// Spellings that stretch: "ok", "okk", "pls", "plss", "plz", "oo", "ooo", "oh", "ohh", "ah", "hmm", "eh", "huh".
const STRETCHED = /^(?:o+k+a*y*|pl+[sz]+|plea+s+e*|o+|o+h+|a+h+|h+m+|e+h+|h+u+h+|y+a+|y+e+s+)$/

const FLASHCARDS = /\bflash[\s-]*cards?\b/i

// Words a request for flashcards is made of, beyond those of a follow-up.
const FLASHCARD_WORDS = new Set(('flash card cards flashcard flashcards create generate produce prepare write set '
  + 'some few quick revise revision study practice practise want need like').split(' '))

const plain = (word: string): boolean => ENGLISH_STOPWORDS.has(word) || FOLLOW_UP_WORDS.has(word) || FILLERS.has(word)
  || STRETCHED.test(word)

/** Whether a typed message only follows on from the chat: nothing in it names what it asks about. A message with no
 *  word at all ("??") follows on too. */
export function isFollowUp(text: string): boolean {
  const words = wordsOf(text)
  return words.length <= FOLLOW_UP_MAX_WORDS && words.every(plain)
}

/** Whether a message asks for flashcards ("make flashcards", "flash cards on depreciation"). */
export function asksForFlashcards(text: string): boolean {
  return FLASHCARDS.test(text)
}

/** Whether a message asks for flashcards and names nothing else ("make flashcards abeg", "flashcards for this topic"):
 *  they are for the topic the chat is on. */
export function onlyAsksForFlashcards(text: string): boolean {
  if (!asksForFlashcards(text)) return false
  const words = wordsOf(text)
  return words.length <= FOLLOW_UP_MAX_WORDS && words.every(word => plain(word) || FLASHCARD_WORDS.has(word))
}
