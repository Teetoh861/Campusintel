// app/materials/material-request.fixture.cjs — Drives the Ask for specific material form as a student would, for the
// tests of both materials pages; never imported by production code.
const { fixture } = require('../../components/student/control-fixture.cjs')

/** Mount the form with a page's own props and hand `run` a student's controls: pick a kind, write details, ask. What
 * the email app would open is in `opened`; whatever takes focus, by id or value, is in `focused`. */
async function driveRequestForm(props, run) {
  await fixture(async f => {
    const opened = [], focused = []
    global.window.location = { assign: url => opened.push(url) }
    const { MaterialRequestForm } = require('./MaterialRequestForm.tsx')
    // Stand-in nodes where React would attach the form's refs.
    const view = f.mount(MaterialRequestForm, props, { onCommit: tree => {
      for (const node of f.nodes(tree)) {
        const ref = node.props?.ref
        if (ref && typeof ref === 'object') ref.current = { focus: () => focused.push(node.props.id ?? node.props.value) }
      }
    } })
    const find = predicate => f.nodes(view.render()).find(predicate)
    const html = () => f.html(view.render())
    await run({
      html, opened, focused,
      nodes: () => f.nodes(view.render()),
      pick: id => find(node => node.type === 'input' && node.props.value === id).props.onChange(),
      write: value => find(node => node.type === 'textarea').props.onChange({ target: { value } }),
      ask: () => find(node => node.type === 'form').props.onSubmit({ preventDefault() {} }),
      errors: () => [...html().matchAll(/<p id="(material-[a-z]+-error)"[^>]*>([^<]*)<\/p>/g)].map(match => [match[1], match[2]]),
    })
  })
}

/** The mailto links the form opened, readable. */
const readable = urls => urls.map(url => decodeURIComponent(url))

module.exports = { driveRequestForm, readable }
