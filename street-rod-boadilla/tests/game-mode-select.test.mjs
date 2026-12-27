import assert from 'node:assert/strict'
import test from 'node:test'
import { createModeSelect } from '../src/game/mode-select.ts'

function mount(t) {
  const life = new AbortController()
  const document = { createElement }
  function createElement(tag) {
    return Object.assign(new EventTarget(), {
      tag, ownerDocument: document, dataset: {}, children: [],
      append(...nodes) { this.children.push(...nodes) },
      setAttribute() {},
      focus() { document.activeElement = this },
      click() { if (!this.disabled) this.dispatchEvent(new Event('click')) },
      remove() { this.removed = true },
    })
  }
  const root = createElement('section')
  const openArcade = t.mock.fn()
  const screen = createModeSelect(root, life.signal, openArcade)
  t.after(() => life.abort())
  const all = node => [node, ...node.children.flatMap(all)]
  const buttons = all(root).filter(node => node.tag === 'button')
  return { screen, root, openArcade, life, document, buttons }
}

test('the main menu starts hidden and focuses Arcade each time it opens', t => {
  const { screen, document, buttons } = mount(t)
  assert.equal(screen.visible, false)
  assert.deepEqual(buttons.map(button => button.textContent), ['ARCADE MODE', 'STORY MODE', 'OPTIONS'])
  screen.show()
  assert.equal(screen.visible, true)
  assert.equal(document.activeElement, buttons[0])
  screen.hide()
  assert.equal(screen.visible, false)
  document.activeElement = undefined
  screen.show()
  assert.equal(document.activeElement, buttons[0])
})

test('only Arcade opens a menu and the main menu closes before the handoff', t => {
  const { screen, buttons: [arcade, story, options], openArcade } = mount(t)
  screen.show()
  for (const button of [story, options]) {
    assert.equal(button.disabled, true)
    button.click()
    assert.equal(openArcade.mock.callCount(), 0)
    assert.equal(screen.visible, true)
  }
  openArcade.mock.mockImplementation(() => assert.equal(screen.visible, false))
  arcade.click()
  assert.equal(openArcade.mock.callCount(), 1)
})

test('aborting removes the menu and disconnects Arcade', t => {
  const { screen, root, life, buttons, openArcade } = mount(t)
  screen.show()
  life.abort()
  assert.ok(root.children[0].removed)
  buttons[0].click()
  assert.equal(openArcade.mock.callCount(), 0)
})
