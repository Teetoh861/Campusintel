// Real-browser regressions; the visual runner opens a student's Campus Bot set and supplies its CDP evaluator.
const assert = require('node:assert/strict')

/** Check the visible band destinations at a real question or completed set, including a topic's course fallback. */
async function practiceNavigation({ evaluate }, { finished, courseHref }) {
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
  assert.deepEqual(state.trail, finished ? [[courseHref, '‹ Back to course'], ['/dashboard', 'Go to Dashboard']] : [],
    finished ? 'the course trail returns at completion' : 'active practice has no trail')
  assert.equal(new Set(state.destinations).size, state.destinations.length, 'the band has no repeated visible destination')
  if (state.fallbackVisible !== null) assert.equal(state.fallbackVisible, !finished,
    'the course fallback remains available while active practice hides the trail')
  return state
}

/** Check the actual rendered row and keyboard focus at the runner's current viewport. */
async function navigationLayout({ evaluate, tab }, { courseHref }) {
  const state = await evaluate(`(() => {
    const nav = document.querySelector('nav.student-page-trail');
    const rect = element => { const r = element.getBoundingClientRect(); return { x: r.x, y: r.y, right: r.right, height: r.height, width: r.width }; };
    return {
      label: nav?.getAttribute('aria-label'), rect: nav && rect(nav), color: nav && getComputedStyle(nav).color,
      wrap: nav && getComputedStyle(nav).flexWrap,
      links: nav ? [...nav.querySelectorAll('a')].map(a => ({
        href: a.getAttribute('href'), label: a.textContent.trim(), rect: rect(a),
        nowrap: getComputedStyle(a).whiteSpace === 'nowrap', clipped: a.scrollWidth > a.clientWidth,
        decoration: getComputedStyle(a).textDecorationLine, color: getComputedStyle(a).color,
        textLines: [...a.childNodes].filter(n => n.nodeType === Node.TEXT_NODE && n.textContent.trim()).flatMap(n => {
          const range = document.createRange(); range.selectNodeContents(n);
          return [...range.getClientRects()].map(r => r.y);
        }),
      })) : [],
      overflow: document.documentElement.scrollWidth > innerWidth,
    };
  })()`)
  assert.equal(state.label, 'Back to')
  assert.deepEqual(state.links.map(a => [a.href, a.label]), courseHref
    ? [[courseHref, '‹ Back to course'], ['/dashboard', 'Go to Dashboard']]
    : [['/dashboard', '‹ Back to Dashboard']])
  assert.equal(state.wrap, 'nowrap')
  assert.equal(state.overflow, false, 'the viewport has no horizontal overflow')
  for (const link of state.links) {
    assert.ok(link.rect.height >= 44 && link.rect.width >= 44, 'a complete touch target: ' + link.label)
    assert.equal(link.nowrap, true)
    assert.equal(link.clipped, false, 'no truncated label: ' + link.label)
    assert.ok(new Set(link.textLines).size <= 1, 'one text line: ' + link.label)
    assert.equal(link.rect.y, state.links[0].rect.y, 'both links on the same row')
    assert.ok(link.rect.x >= state.rect.x && link.rect.right <= state.rect.right + 1, 'inside the navigation row')
    assert.equal(link.decoration, 'none', 'links follow the student app treatment')
    assert.equal(link.color, state.color, 'both links use the navigation link colour')
  }
  if (courseHref) {
    assert.ok(state.links[1].rect.x - state.links[0].rect.right >= 8, 'targets do not overlap')
    assert.ok(Math.abs(state.links[1].rect.right - state.rect.right) < 1, 'Dashboard is right aligned')
  }
  await evaluate(`(() => {
    const marker = document.createElement('button'); marker.id = 'trail-focus-marker';
    marker.style.cssText = 'position:fixed;left:-1000px;top:0';
    const nav = document.querySelector('nav.student-page-trail'); nav.before(marker); marker.focus();
  })()`)
  try {
    for (let index = 0; index < state.links.length; index++) {
      await tab()
      const focus = await evaluate(`(() => {
        const link = document.querySelectorAll('nav.student-page-trail a')[${index}];
        const style = getComputedStyle(link);
        return { active: document.activeElement === link, visible: link.matches(':focus-visible'),
          paint: style.boxShadow !== 'none' || style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0 };
      })()`)
      assert.deepEqual(focus, { active: true, visible: true, paint: true }, 'visible keyboard focus: ' + state.links[index].label)
    }
  } finally { await evaluate("document.getElementById('trail-focus-marker')?.remove()") }
  return state
}

module.exports = { practiceNavigation, navigationLayout }
