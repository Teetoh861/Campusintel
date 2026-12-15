// lib/campus-bot/provider.ts — The provider Explain and Ask Campus Bot call: the configured Claude adapter, or, on a
// developer's own machine only, a scripted stand-in so every screen state can be checked in a browser without a
// provider call. The stand-in needs CAMPUS_BOT_FAKE_PROVIDER=true and a positively verified local environment
// (lib/ai-practice/entitlement.ts isVerifiedLocalEnvironment): every `next build` / `next start`, and every hosted
// deployment, ignores the variable.
import 'server-only'
import { readFileSync } from 'node:fs'
import { createConfiguredProvider, readAiPracticeConfig } from '@/lib/ai-practice/config'
import { isVerifiedLocalEnvironment } from '@/lib/ai-practice/entitlement'
import { ProviderError } from '@/lib/ai-practice/provider'
import { EXPLAIN_AGAIN_MESSAGE } from './prompts'
import type { ProviderRequest, ProviderResponse, QuestionGenerationProvider, TokenUsage } from '@/lib/ai-practice/provider'

type Env = Readonly<Record<string, string | undefined>>

export function fakeCampusBotProviderAllowed(env: Env = process.env): boolean {
  return env.CAMPUS_BOT_FAKE_PROVIDER === 'true' && isVerifiedLocalEnvironment(env)
}

/** What the stand-in does next, per kind of call. Read from the JSON file CAMPUS_BOT_FAKE_SCRIPT names on every call,
 *  so a browser check changes it between steps; anything missing or unreadable means the plain successful reply. */
export type FakeScript = {
  explain?: 'ok' | 'not-covered' | 'wrong-option' | 'long' | 'invalid' | 'refused' | 'timeout'
  check?: 'pass' | 'fail' | 'timeout'
  /** Ask Campus Bot and the Campus Bot page. 'ok' asks a check question, then marks the answer to it: correct when the
   *  student's message names the scripted answer, otherwise not quite. 'leak' gives the check's answer away in the
   *  reply. On the Campus Bot page, 'outside' answers from beyond the study guide; 'clarify', 'pushback' and 'redirect'
   *  are those kinds of reply; 'ungrounded' asks a check question whose answer is in no passage. */
  chat?: 'ok' | 'outside' | 'long' | 'leak' | 'invalid' | 'refused' | 'timeout' | 'clarify' | 'pushback' | 'redirect'
    | 'ungrounded'
  /** Make flashcards in the chat: 8 cards whose terms are words of the passages given, 3 (too few: a failure), or a
   *  failure. */
  flashcards?: 'ok' | 'few' | 'invalid' | 'refused' | 'timeout'
  /** Quiz me on this topic: five questions grounded in the notes given, too few of them, or a failure. */
  set?: 'ok' | 'few' | 'invalid' | 'refused' | 'timeout'
  /** The check of a set on a calculation course: every question passes, the first fails, all fail, or no answer. */
  setCheck?: 'pass' | 'drop-one' | 'fail' | 'timeout'
}
type FakeKind = keyof FakeScript

function readScript(path: string | undefined): FakeScript {
  if (!path) return {}
  try {
    const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'))
    return typeof parsed === 'object' && parsed !== null ? parsed as FakeScript : {}
  } catch { return {} }
}

// Illustrative figures, close to the estimates in lib/ai-practice/README.md; never measurements.
const USAGE: Record<FakeKind, TokenUsage> = {
  explain: { inputTokens: 3_300, outputTokens: 400, cacheReadInputTokens: 0, cacheCreationInputTokens: 0 },
  check: { inputTokens: 1_700, outputTokens: 700, cacheReadInputTokens: 0, cacheCreationInputTokens: 0 },
  chat: { inputTokens: 6_000, outputTokens: 350, cacheReadInputTokens: 0, cacheCreationInputTokens: 0 },
  flashcards: { inputTokens: 6_000, outputTokens: 600, cacheReadInputTokens: 0, cacheCreationInputTokens: 0 },
  set: { inputTokens: 6_150, outputTokens: 3_000, cacheReadInputTokens: 0, cacheCreationInputTokens: 0 },
  setCheck: { inputTokens: 4_200, outputTokens: 1_800, cacheReadInputTokens: 0, cacheCreationInputTokens: 0 },
}
const LONG = Array.from({ length: 60 }, (_, index) => `Sentence ${index + 1} repeats the point from the notes.`).join(' ')

function keys(request: ProviderRequest): unknown[] {
  const required = (request.outputSchema as { required?: unknown }).required
  return Array.isArray(required) ? required : []
}

function kindOf(request: ProviderRequest): FakeKind {
  const required = keys(request)
  // A chat reply also has a verdict (its marking), so it is told apart first: Ask's by "inNotes", the Campus Bot page's
  // by its kind.
  return required.includes('cards') ? 'flashcards'
    : required.includes('inNotes') || required.includes('kind') ? 'chat' : required.includes('verdict') ? 'check'
      : required.includes('questions') ? 'set' : required.includes('results') ? 'setCheck' : 'explain'
}

const QUOTE_WORDS = 12
const KEY_WORDS = 6
const SET_SIZE = 5
const DISTRACTORS = ['A point from another topic', 'A rule these notes never give', 'An idea the notes reject']

/** Five questions whose quotes are words of the passages given, as the sets' validation requires (validate.ts). A set
 *  written after earlier ones numbers its questions on, so it never repeats them. */
function fakeSet(user: string, few: boolean): Record<string, unknown> {
  const passages = [...user.matchAll(/<passage id="(N\d+)" topic="[^"]*" heading="([^"]*)">\n([\s\S]*?)\n<\/passage>/g)]
    .map(match => ({ id: match[1]!, heading: match[2]!, words: match[3]!.split(/\s+/).filter(Boolean) }))
    .filter(passage => passage.words.length >= QUOTE_WORDS)
  const asked = /<asked_before>\n([\s\S]*?)\n<\/asked_before>/.exec(user)?.[1]?.split('\n').length ?? 0
  const round = Math.floor(asked / SET_SIZE) + 1
  const questions = passages.length === 0 ? [] : Array.from({ length: few ? 2 : SET_SIZE }, (_, index) => {
    const passage = passages[index % passages.length]!
    const use = Math.floor(index / passages.length)
    const start = Math.min(use * QUOTE_WORDS, passage.words.length - QUOTE_WORDS)
    const quote = passage.words.slice(start, start + QUOTE_WORDS).join(' ')
    const key = passage.words.slice(start, start + KEY_WORDS).join(' ')
    const correct = index % 4
    const options = [...DISTRACTORS]
    options.splice(correct, 0, key)
    return { prompt: `Set ${round}, question ${index + 1}: which words open this part of the notes on ${passage.heading}?`,
      options, correctOptionIndex: correct, explanation: `The notes on ${passage.heading} say: “${quote}”.`,
      section: passage.heading.slice(0, 120), sourcePassageId: passage.id, sourceQuote: quote }
  })
  return { assessment: { sufficientMaterial: true, relatedToCourse: true, appropriate: true, confidence: 'high',
    assessmentNote: 'Scripted set.' }, questions }
}

function fakeSetCheck(user: string, mode: 'pass' | 'drop-one' | 'fail'): Record<string, unknown> {
  const labels = [...user.matchAll(/<question label="(Q\d+)">/g)].map(match => match[1]!)
  return { results: labels.map((question, index) => ({ question,
    correct: mode === 'pass' || (mode === 'drop-one' && index > 0) })) }
}

const FLASHCARD_TERM_WORDS = 3
const FLASHCARD_MEANING_WORDS = 12

/** Flashcards whose terms are words of the passages given, so they pass the grounding guard (flashcards.ts): 8 cards,
 *  or 3 for 'few'. Each passage is walked a few words at a time, the passages in turn, skipping a term already used. */
function fakeFlashcards(user: string, few: boolean): Record<string, unknown> {
  const passages = [...user.matchAll(/<passage id="N\d+" topic="[^"]*" heading="([^"]*)">\n([\s\S]*?)\n<\/passage>/g)]
    // Whole words only: punctuation around a word goes, and a token with a symbol inside (d/dx) is skipped, never merged.
    .map(match => ({ heading: match[1]!, words: match[2]!.split(/\s+/)
      .map(word => word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
      .filter(word => /^[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*$/u.test(word)) }))
  const want = few ? 3 : 8
  const cards: Array<{ term: string; meaning: string }> = []
  const terms = new Set<string>()
  const longest = Math.max(0, ...passages.map(passage => passage.words.length))
  for (let start = 0; start + FLASHCARD_TERM_WORDS < longest && cards.length < want; start += FLASHCARD_TERM_WORDS) {
    for (const passage of passages) {
      const rest = passage.words.slice(start + FLASHCARD_TERM_WORDS, start + FLASHCARD_TERM_WORDS + FLASHCARD_MEANING_WORDS)
      const term = passage.words.slice(start, start + FLASHCARD_TERM_WORDS).join(' ')
      if (cards.length >= want || rest.length === 0 || terms.has(term.toLowerCase())) continue
      terms.add(term.toLowerCase())
      cards.push({ term, meaning: `In ${passage.heading.slice(0, 60)}, the notes go on: ${rest.join(' ')}.`.slice(0, 200) })
    }
  }
  return { cards }
}

// The stand-in's check questions and their answers. A marked reply opens with a verdict word, as a model might, so a
// browser check shows the server removing it; its key words are bold, as mock 8 shows them.
const FIRST_CHECK = { check: 'Which lesson of this topic states its main idea?', checkAnswer: 'the first lesson' }
const NEXT_CHECK = { check: 'What do the later lessons do with the main idea?', checkAnswer: 'build on it' }
const NO_CHECK = { check: '', checkAnswer: '' }

/** A chat reply. A check question is answered when the last Campus Bot turn of the conversation asked one. */
function fakeChat(user: string, mode: string): Record<string, unknown> {
  if (mode === 'long') return { verdict: 'none', inNotes: true, reply: LONG, memoryTrick: '', ...NO_CHECK }
  if (mode === 'outside') {
    return { verdict: 'none', inNotes: false, memoryTrick: '', ...NO_CHECK,
      reply: 'Your notes for this topic do not go into that. In general, it is the idea that a firm weighs the cost of a choice against what it gives up.' }
  }
  const conversation = /<conversation>\n([\s\S]*?)\n<\/conversation>/.exec(user)?.[1] ?? ''
  const lastBot = conversation.split('\n').reduce<string[]>((turn, line) =>
    line.startsWith('Campus Bot: ') ? [line] : turn.length > 0 && !line.startsWith('Student: ') ? [...turn, line] : turn, [])
  const message = /<student_message>\n([\s\S]*?)\n<\/student_message>/.exec(user)?.[1] ?? ''
  // Explain again, as the prompt asks: no check question and no answer. Marked not quite, as a model might, so a browser
  // check shows the server never marking it.
  if (message === EXPLAIN_AGAIN_MESSAGE) {
    return { verdict: 'not-quite', inNotes: true, memoryTrick: '', ...NO_CHECK,
      reply: 'Put simply: the notes give the main idea at the start, and each later lesson adds a little more to it.' }
  }
  if (mode === 'leak') {
    return { verdict: 'none', inNotes: true, memoryTrick: '', ...FIRST_CHECK,
      reply: 'Your notes state the main idea of this topic in the first lesson.' }
  }
  // Flashcards asked for in words: the button that makes them, and no check question.
  if (/\bflashcards?\b/i.test(message)) {
    return { verdict: 'none', inNotes: true, memoryTrick: '', ...NO_CHECK,
      reply: 'Tap Make flashcards and Campus Bot will make a set from this topic’s notes.' }
  }
  if (!lastBot.some(line => line.startsWith('Quick check: '))) {
    return { verdict: 'none', inNotes: true, memoryTrick: '', ...FIRST_CHECK,
      reply: 'Your notes put it this way: the main idea of this topic comes at the start, and everything after builds on it.' }
  }
  const memoryTrick = '**F**irst lesson, **f**irst idea.'
  return /\bfirst\b/i.test(message)
    ? { verdict: 'correct', inNotes: true, memoryTrick, ...NEXT_CHECK,
      reply: 'Yes, that’s right! The opening lesson is where the notes state the main idea of this topic.' }
    : { verdict: 'not-quite', inNotes: true, memoryTrick, ...NEXT_CHECK,
      reply: 'No. The answer is the **first lesson**. The notes state the main idea there, before the later lessons add detail.' }
}

const PASSAGE = /<passage id="(N\d+)" topic="[^"]*" heading="([^"]*)">\n([\s\S]*?)\n<\/passage>/g
const COURSE_REPLY = 'Your study guide puts it this way: the main idea comes at the start, and everything after builds on it.'

/** A word of a passage the reply does not use, at least 6 letters, as a check question's answer: the first such word,
 *  or the one after it (`second`). Null when the passage has none. */
function keyWord(text: string, reply: string, second = false): string | null {
  const used = new Set(reply.toLowerCase().match(/\p{L}+/gu) ?? [])
  const words = [...new Set((text.toLowerCase().match(/\p{L}+/gu) ?? []).filter(word => word.length >= 6 && !used.has(word)))]
  return words[second ? 1 : 0] ?? null
}

/** A Campus Bot page reply, in the course chat's shape (its kind, the passages it used, the topics it offers). 'ok'
 *  answers from the first passage given, with a check question whose answer is a word of that passage, then marks the
 *  answer to it; with no passages, or for flashcards asked for in words, it asks which topic and offers the first three
 *  topics it was sent; when the student says a reply is wrong, it pushes back from the first passage. */
function fakeCourseChat(user: string, mode: string): Record<string, unknown> {
  const passages = [...user.matchAll(PASSAGE)].map(match => ({ id: match[1]!, heading: match[2]!, text: match[3]! }))
  const topics = (/<topics>\n([\s\S]*?)\n<\/topics>/.exec(user)?.[1] ?? '').split('\n')
    .map(line => /^(T\d+): /.exec(line)?.[1]).filter((id): id is string => id !== undefined).slice(0, 3)
  const message = /<student_message>\n([\s\S]*?)\n<\/student_message>/.exec(user)?.[1] ?? ''
  const conversation = /<conversation>\n([\s\S]*?)\n<\/conversation>/.exec(user)?.[1] ?? ''
  const lastBot = conversation.split('\n').reduce<string[]>((turn, line) =>
    line.startsWith('Campus Bot: ') ? [line] : turn.length > 0 && !line.startsWith('Student: ') ? [...turn, line] : turn, [])
  const first = passages[0]
  const none = { verdict: 'none', memoryTrick: '', ...NO_CHECK, sources: [] as string[], topics: [] as string[] }
  const clarify = (reply: string) => ({ ...none, kind: 'clarify', reply, topics })
  if (mode === 'redirect') return { ...none, kind: 'redirect', reply: 'I can help with this course, so tell me what you would like to go over.' }
  if (mode === 'outside') {
    return { ...none, kind: 'beyond',
      reply: 'In general, a firm weighs the cost of a choice against what it gives up, and that cost is called the opportunity cost.' }
  }
  if (mode === 'clarify') return clarify('Which topic would you like me to explain?')
  if (/\bflash[\s-]*cards?\b/i.test(message)) return clarify('Which topic would you like flashcards on?')
  if (first === undefined) return clarify('Which topic would you like me to explain?')
  const sources = [first.id]
  if (mode === 'pushback' || /\b(?:wrong|incorrect|not (?:correct|right|true)|don[’']?t think|disagree)\b/i.test(message)) {
    const said = first.text.split(/\s+/).slice(0, 18).join(' ').replace(/[.,;:]$/, '')
    return { ...none, kind: 'pushback', sources, reply: `Your study guide says: ${said}. That is the point to go by.` }
  }
  if (mode === 'long') return { ...none, kind: 'answer', sources, reply: LONG }
  if (message === EXPLAIN_AGAIN_MESSAGE) {
    return { ...none, kind: 'answer', verdict: 'not-quite', sources,
      reply: 'Put simply: your study guide gives the main idea at the start, and each later lesson adds a little more to it.' }
  }
  const answer = keyWord(first.text, COURSE_REPLY) ?? 'income'
  const ask = { check: 'Which word does your study guide use for this idea?', checkAnswer: answer }
  if (mode === 'ungrounded') return { ...none, kind: 'answer', sources, reply: COURSE_REPLY, check: ask.check, checkAnswer: 'zygomorphic quasar' }
  if (mode === 'leak') return { ...none, kind: 'answer', sources, ...ask, reply: `${COURSE_REPLY} The word is ${answer}.` }
  if (!lastBot.some(line => line.startsWith('Quick check: '))) return { ...none, kind: 'answer', sources, ...ask, reply: COURSE_REPLY }
  const next = keyWord(first.text, COURSE_REPLY, true)
  const then = next === null ? NO_CHECK : { check: 'Which other word does this part of your study guide use?', checkAnswer: next }
  const memoryTrick = '**F**irst lesson, **f**irst idea.'
  return new RegExp(`\\b${answer}\\b`, 'i').test(message)
    ? { ...none, kind: 'answer', verdict: 'correct', memoryTrick, sources, ...then,
      reply: 'Yes, that’s right! Your study guide uses that word for this idea.' }
    : { ...none, kind: 'answer', verdict: 'not-quite', memoryTrick, sources, ...then,
      reply: `No. The answer is **${answer}**. Your study guide uses that word for this idea.` }
}

/** A scripted provider with the adapter's interface. It never touches the network. */
export function createFakeCampusBotProvider(script: () => FakeScript = () => ({})): QuestionGenerationProvider {
  return {
    id: 'anthropic',
    model: 'claude-haiku-5-5',
    async generate(request: ProviderRequest): Promise<ProviderResponse> {
      const kind = kindOf(request)
      const mode = script()[kind] ?? (kind === 'check' || kind === 'setCheck' ? 'pass' : 'ok')
      const model = request.model ?? 'claude-haiku-5-5'
      const usage = USAGE[kind]
      if (mode === 'timeout') throw new ProviderError('timeout')
      if (mode === 'refused') return { kind: 'refused', model, usage }
      if (mode === 'invalid') return { kind: 'completed', text: 'not json', model, usage }
      if (kind === 'check') return { kind: 'completed', text: JSON.stringify({ verdict: mode }), model, usage }
      if (kind === 'set') return { kind: 'completed', text: JSON.stringify(fakeSet(request.user, mode === 'few')), model, usage }
      if (kind === 'setCheck') {
        const verdicts = mode === 'drop-one' || mode === 'fail' ? mode : 'pass'
        return { kind: 'completed', text: JSON.stringify(fakeSetCheck(request.user, verdicts)), model, usage }
      }
      if (kind === 'flashcards') {
        return { kind: 'completed', text: JSON.stringify(fakeFlashcards(request.user, mode === 'few')), model, usage }
      }
      if (kind === 'chat') {
        // The Campus Bot page's replies name their kind and the passages they used.
        const reply = keys(request).includes('kind') ? fakeCourseChat(request.user, mode) : fakeChat(request.user, mode)
        return { kind: 'completed', text: JSON.stringify(reply), model, usage }
      }
      const passage = /<passage id="(N\d+)"/.exec(request.user)?.[1] ?? 'N1'
      const official = /Official correct option: ([A-H])/.exec(request.user)?.[1] ?? 'A'
      const other = official === 'A' ? 'B' : 'A'
      const explanation = mode === 'long' ? LONG : mode === 'wrong-option' ? `The correct answer is ${other}.`
        : `Option ${official} is right because your notes state the rule this question tests, and the other options leave part of it out.`
      return { kind: 'completed', model, usage, text: JSON.stringify(mode === 'not-covered'
        ? { supported: false, passage: '', explanation: '' } : { supported: true, passage, explanation }) }
    },
  }
}

/** The provider for a Campus Bot reply, or null when nothing can be written (saved explanations are still served). */
export function campusBotProvider(env: Env = process.env): QuestionGenerationProvider | null {
  if (fakeCampusBotProviderAllowed(env)) return createFakeCampusBotProvider(() => readScript(env.CAMPUS_BOT_FAKE_SCRIPT))
  return createConfiguredProvider(readAiPracticeConfig(env))
}
