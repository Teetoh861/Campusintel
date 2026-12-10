// scripts/orientation/bank.cjs — Checked private question-bank format. Neither this module nor its CLI prints a key,
// prompt or option: a problem names only the question's number and the field to check.
const { z } = require('zod')

const GROUPS = ['unilag', 'lagos', 'nigeria', 'africa', 'world', 'entertainment', 'campusintell', 'opener', 'department']
/** The six groups that fill a quiz after its opener, department and CampusIntell questions. */
const GENERAL_GROUPS = GROUPS.slice(0, 6)
const MAX_QUESTIONS = 1000
/** A full quiz for any department: question 1 can fall back to UNILAG and the general groups can reach ten. */
const MIN_GENERAL = 9
/** Marks this module's own messages, which name no content; every other issue becomes "check its <field>". */
const OWN = { own: true }
const text = limit => z.string().trim().min(1).max(limit).refine(value => !/[\u0000-\u001f\u007f]/.test(value))
const departmentKey = z.string().max(64).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
const option = z.object({ text: text(120), correct: z.boolean() }).strict()
const question = z.object({
  key: text(80), group: z.enum(GROUPS), departments: departmentKey.array().min(1).max(50).optional(), prompt: text(240),
  options: option.array().length(4), order: z.enum(['shuffle', 'keep', 'firstFixed']),
}).strict().superRefine((value, ctx) => {
  const issue = (field, message) => ctx.addIssue({ code: 'custom', path: [field], message, params: OWN })
  const options = Array.isArray(value.options) ? value.options : []
  if (options.filter(item => item?.correct === true).length !== 1) issue('options', 'exactly one option must be correct')
  if (new Set(options.map(item => item?.text)).size !== options.length) issue('options', 'the four options must be different')
  const listed = value.group === 'opener' || value.group === 'department'
  if (listed && !value.departments) issue('departments', 'opener and department questions list their departments')
  if (!listed && value.departments !== undefined) issue('departments', 'only opener and department questions list departments')
  if (Array.isArray(value.departments) && new Set(value.departments).size !== value.departments.length) issue('departments', 'a department is listed twice')
})
const sameText = value => typeof value === 'string' ? value.toLowerCase().replace(/\s+/g, ' ') : null
const bank = z.object({ version: z.literal(1), questions: question.array().min(1).max(MAX_QUESTIONS) }).strict().superRefine((value, ctx) => {
  const questions = Array.isArray(value.questions) ? value.questions : []
  for (const [field, normal] of [['key', item => item?.key], ['prompt', item => sameText(item?.prompt)]]) {
    const first = new Map()
    questions.forEach((item, index) => {
      const seen = normal(item)
      if (typeof seen !== 'string') return
      if (first.has(seen)) ctx.addIssue({ code: 'custom', path: ['questions', index, field], message: `has the same ${field} as question ${first.get(seen) + 1}`, params: OWN })
      else first.set(seen, index)
    })
  }
  const count = group => questions.filter(item => item?.group === group).length
  const need = message => ctx.addIssue({ code: 'custom', path: [], message, params: OWN })
  if (count('campusintell') < 1) need('The bank needs a CampusIntell question.')
  for (const group of GENERAL_GROUPS) if (count(group) < 1) need(`The bank needs a question in the ${group} group.`)
  if (GENERAL_GROUPS.reduce((total, group) => total + count(group), 0) < MIN_GENERAL) need(`The bank needs at least ${MIN_GENERAL} questions in the six general groups.`)
})

/** One line per problem, by question number and field; never the bank's own text. */
function problem(issue) {
  const [top, index, field] = issue.path
  if (top === 'questions' && Number.isInteger(index)) {
    const where = `Question ${index + 1}`
    if (issue.params?.own) return `${where}: ${issue.message}.`
    return `${where}: check its ${typeof field === 'string' && field in question.innerType().shape ? field : 'fields'}.`
  }
  if (issue.params?.own) return issue.message
  if (top === 'version') return 'The bank needs "version": 1.'
  if (top === 'questions') return `The bank needs 1 to ${MAX_QUESTIONS} questions.`
  return 'The bank has only "version" and "questions".'
}

/** Validate the complete bank. A refusal carries `problems`, safe to print. */
function validateBank(input) {
  const result = bank.safeParse(input)
  if (result.success) return result.data
  throw Object.assign(new Error('Invalid question bank'), { problems: [...new Set(result.error.issues.map(problem))] })
}

/** Questions per group, in the bank's group order. */
function groupCounts(value) {
  return GROUPS.map(group => [group, value.questions.filter(item => item.group === group).length])
}

module.exports = { validateBank, groupCounts, GROUPS, GENERAL_GROUPS, MAX_QUESTIONS }
