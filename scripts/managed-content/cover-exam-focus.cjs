// Only the optional, parsed cover section supplies a course's Exam focus.
const { plainInline } = require('./study-guides/parse.cjs')

/** Publish the list, omitting its guide-description intro and using the student answer label. */
function coverExamFocus(cover) {
  return cover.examFocus?.at(-1).items.map(item =>
    plainInline(item.text).replace(/\bmodel answer(s?)\b/gi, 'suggested answer$1')) ?? []
}

module.exports = { coverExamFocus }
