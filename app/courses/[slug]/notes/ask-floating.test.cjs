// The floating action follows the inline trigger and opens the existing Sheet; no request is sent by opening it.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const Module = require('node:module')
const React = require('react')
const { withTsx } = require('../../../../lib/test/tsx-loader.cjs')
const { elementNodes } = require('../../../../lib/test/element-walker.cjs')

async function fixture(run, observerAvailable = true) {
  const load = Module._load, previousObserver = global.IntersectionObserver
  const saved = new Map(['window', 'document', 'getComputedStyle'].map(key => [key, global[key]]))
  const slots = [], effects = [], cleanups = [], observed = [], focused = []
  let index = 0, notify, disconnected = false
  const hook = initial => { const slot = index++; if (!(slot in slots)) slots[slot] = initial(); return slot }
  const hooks = { ...React,
    useState: initial => { const slot = hook(() => typeof initial === 'function' ? initial() : initial)
      return [slots[slot], value => { slots[slot] = typeof value === 'function' ? value(slots[slot]) : value }] },
    useRef: initial => slots[hook(() => ({ current: initial }))],
    useCallback: callback => { index++; return callback },
    useEffect: (effect, deps) => { const slot = index++, old = slots[slot]
      if (!old || deps.some((value, i) => !Object.is(value, old[i]))) { slots[slot] = deps; effects.push(effect) } },
  }
  const sheet = Object.fromEntries(['Sheet', 'SheetContent', 'SheetHeader', 'SheetTitle', 'SheetDescription', 'SheetTrigger']
    .map(name => [name, function Stub({ children }) { return children }]))
  try {
    global.window = new EventTarget()
    global.document = { documentElement: {} }
    global.getComputedStyle = () => ({ getPropertyValue: () => '56px' })
    global.IntersectionObserver = observerAvailable ? class {
      constructor(callback) { notify = callback }
      observe(button) { observed.push(button) }
      disconnect() { disconnected = true }
    } : undefined
    await withTsx(async () => {
      Module._load = function(name, ...args) {
        if (name === 'react') return hooks
        if (name === 'next/navigation') return { useRouter: () => ({ push() { throw new Error('unexpected navigation') } }) }
        if (name === '@/components/ui/use-mobile') return { useIsDesktop: () => false }
        if (name === '@/components/ui/sheet') return sheet
        return load.call(this, name, ...args)
      }
      const { AskCampusBot } = require('./AskCampusBot.tsx')
      let requests = 0
      function render() {
        index = 0
        const tree = AskCampusBot({ courseSlug: 'course', itemId: 'topic', topicTitle: 'Demand', continuityToken: 'page-token',
          signInHref: '/login', reloadHref: '/topic', offers: { quiz: false, flashcards: false },
          send: async () => { requests++; throw new Error('opening a chat cannot send a request') } })
        const nodes = [...elementNodes(tree, { expand: ['FloatingAskTrigger'] })]
        const inline = nodes.find(node => typeof node.props.className === 'string' && node.props.className.includes('student-ask-inline'))
        const floating = nodes.find(node => node.props['aria-label'] === 'Ask Campus Bot')
        inline.props.ref.current = { focus: options => focused.push(['inline', options]) }
        if (floating) floating.props.ref.current = { focus: options => focused.push(['floating', options]) }
        while (effects.length) { const cleanup = effects.shift()(); if (cleanup) cleanups.push(cleanup) }
        return { tree, inline, floating, content: nodes.find(node => node.type === sheet.SheetContent) }
      }
      await run({ render, visible: value => notify([{ isIntersecting: value }]), observed, focused, requests: () => requests })
    })
  } finally {
    cleanups.reverse().forEach(cleanup => cleanup())
    if (observerAvailable) assert.equal(disconnected, true, 'observer disconnects when leaving the topic')
    Module._load = load
    for (const [key, value] of saved) { if (value === undefined) delete global[key]; else global[key] = value }
    if (previousObserver === undefined) delete global.IntersectionObserver; else global.IntersectionObserver = previousObserver
  }
}

test('floating Ask is hidden until visibility is known, follows the inline button and hides while the same chat is open', async () => fixture(f => {
  let view = f.render()
  assert.equal(view.floating, undefined)
  assert.equal(f.observed.length, 1)
  f.visible(false); view = f.render()
  assert.ok(view.floating)
  assert.equal(view.floating.type, 'button')
  assert.equal(view.floating.props.type, 'button')
  view.tree.props.onOpenChange(true); view = f.render()
  assert.equal(view.tree.props.open, true)
  assert.equal(view.floating, undefined)
  assert.equal(view.content.props.side, 'bottom')
  view.tree.props.onOpenChange(false); view = f.render()
  assert.ok(view.floating)
  view.content.props.onCloseAutoFocus({ preventDefault() {} })
  assert.deepEqual(f.focused.at(-1), ['floating', { preventScroll: true }])
  f.visible(true); view = f.render()
  assert.equal(view.floating, undefined)
  view.content.props.onCloseAutoFocus({ preventDefault() {} })
  assert.deepEqual(f.focused.at(-1), ['inline', { preventScroll: true }])
  f.visible(false)
  assert.ok(f.render().floating)
  assert.equal(f.requests(), 0)
}))

test('without an observer the existing in-page chat trigger remains available and the floating action stays hidden', async () => fixture(f => {
  const view = f.render()
  assert.equal(view.inline.props.hidden, undefined)
  assert.equal(view.floating, undefined)
}, false))
