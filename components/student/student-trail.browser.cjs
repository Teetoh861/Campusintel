// Real-browser regressions; the visual runner opens a student's Campus Bot set and supplies its CDP evaluator.
const assert = require('node:assert/strict')

/** Check the visible band destinations at a real question or completed set, including a topic's course fallback. */
async function practiceNavigation({ evaluate }, { finished, courseHref, code }) {
  const state = await evaluate(`(() => {
    const run = document.querySelector('.ai-practice-run');
    const band = document.querySelector('.student-page-band');
    const nav = band?.querySelector('nav[aria-label="Back to"]');
    const visible = element => element.getBoundingClientRect().width > 0 && element.getBoundingClientRect().height > 0;
    return {
      practice: Boolean(run), finished: Boolean(run?.querySelector('.ai-practice-summary')),
      trail: nav && visible(nav) ? [...nav.querySelectorAll('a')].map(a => [a.getAttribute('href'), a.textContent.trim()]) : [],
      destinations: band ? [...band.querySelectorAll('a')].filter(visible).map(a => a.getAttribute('href')) : [],
      fallbackVisible: band?.querySelector('[data-trail-duplicate]')
        ? visible(band.querySelector('[data-trail-duplicate]')) : null,
    };
  })()`)
  assert.equal(state.practice, true, 'a real Campus Bot practice set must be open')
  assert.equal(state.finished, finished)
  assert.deepEqual(state.trail, finished ? [['/dashboard', 'Dashboard'], [courseHref, code]] : [],
    finished ? 'the course trail returns at completion' : 'active practice has no trail')
  assert.equal(new Set(state.destinations).size, state.destinations.length, 'the band has no repeated visible destination')
  if (state.fallbackVisible !== null) assert.equal(state.fallbackVisible, !finished,
    'the course fallback remains available while active practice hides the trail')
  return state
}

module.exports = { practiceNavigation }
