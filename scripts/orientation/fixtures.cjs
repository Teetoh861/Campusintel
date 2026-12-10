// Synthetic local-only questions. No event content or credentials belong in this file.
const { randomUUID } = require('node:crypto')
/** A complete disposable pack: ten main questions in an uneven mix of categories, then three spares. Every right
 * answer is A, making independent game calculations simple. */
function practicePack() {
  const categories = ['orientation','general','campusintell']
  const questions = Array.from({ length: 10 },(_,i) => ({ category: categories[i % 3],spare: false,
    prompt: `Local check question ${i + 1}: choose the first option.`,
    options: [{ text: 'First option',correct: true },{ text: 'Second option',correct: false }] }))
  for (const category of ['general','general','campusintell']) questions.push({ category,spare: true,prompt: `Local spare for ${category}: choose the first option.`,
    options: [{ text: 'First option',correct: true },{ text: 'Second option',correct: false }] })
  return { title: 'Local orientation check ' + randomUUID().slice(0,8),kind: 'practice',questions }
}
/** A small synthetic question bank: every group, two Accounting openers, one opener shared by three departments, none
 * for EHRM, three Accounting and one Finance department questions, and a few keep and firstFixed questions. */
function practiceBank() {
  const rows = [['unilag',3],['lagos',2],['nigeria',2],['africa',2],['world',2],['entertainment',2],['campusintell',2]]
    .flatMap(([group,count]) => Array.from({ length: count },(_,i) => ({ group,key: `${group}-${i + 1}` })))
  rows.push({ group: 'opener',key: 'opener-acc-1',departments: ['accounting'] },{ group: 'opener',key: 'opener-acc-2',departments: ['accounting'] },
    { group: 'opener',key: 'opener-msa',departments: ['accounting','business-administration','finance'] },
    ...[1,2,3].map(i => ({ group: 'department',key: `department-acc-${i}`,departments: ['accounting'] })),
    { group: 'department',key: 'department-fin-1',departments: ['finance'] })
  const orders = { 'nigeria-1': 'keep','world-1': 'keep','lagos-1': 'firstFixed','africa-1': 'firstFixed' }
  return { version: 1,questions: rows.map((row,i) => ({ ...row,prompt: `Local bank check ${row.key}: choose option ${'ABCD'[i % 4]}.`,
    options: ['First','Second','Third','Fourth'].map((text,j) => ({ text: `${text} option`,correct: j === i % 4 })),order: orders[row.key] ?? 'shuffle' })) }
}
module.exports = { practicePack,practiceBank }
