import assert from 'node:assert/strict'
import { access, readFile } from 'node:fs/promises'
import test from 'node:test'
import { createModeSelect } from '../src/game/mode-select.ts'

test('the menu fits the complete Golden Hour image and keeps the original loading art separate', async () => {
  const styles = new URL('../src/game/mode-select.css', import.meta.url)
  const css = await readFile(styles, 'utf8')
  const menu = css.match(/\.srb-mode-select\s*\{([^}]+)\}/)[1]
  const image = menu.match(/url\(['"]?([^'")]+)['"]?\)/)[1]
  assert.match(image, /\/assets\/images\/boadilla-drive-at-golden-hour\.png$/)
  assert.match(menu, /\bcontain\b/)
  assert.doesNotMatch(menu, /\b(?:scale|transform|zoom)\s*:/)
  await access(new URL(image, styles))
  const entry = new URL('../game/index.html', import.meta.url)
  const html = await readFile(entry, 'utf8')
  assert.match(html, /class="loading-image" src="\.\/assets\/images\/loading\.png"/)
  await access(new URL('./assets/images/loading.png', entry))
})

function mount(t) {
  const life = new AbortController()
  const document = { createElement }
  function createElement(tag) {
    return Object.assign(new EventTarget(), {
      tag,
      ownerDocument: document,
      dataset: {},
      children: [],
      append(...nodes) {
        this.children.push(...nodes)
      },
      getAnimations() {
        return []
      },
      setAttribute() {},
      focus() {
        document.activeElement = this
      },
      click() {
        if (!this.disabled) this.dispatchEvent(new Event('click'))
      },
      remove() {
        this.removed = true
      },
    })
  }
  const root = createElement('section')
  const openArcade = t.mock.fn()
  const openStory = t.mock.fn()
  const screen = createModeSelect(root, life.signal, openArcade, openStory)
  t.after(() => life.abort())
  const all = node => [node, ...node.children.flatMap(all)]
  const buttons = all(root).filter(node => node.tag === 'button')
  return { screen, root, openArcade, openStory, life, document, buttons }
}

test('the main menu starts hidden and focuses Arcade each time it opens', t => {
  const { screen, document, buttons } = mount(t)
  assert.equal(screen.visible, false)
  assert.deepEqual(
    buttons.map(button => button.textContent),
    ['ARCADE MODE', 'STORY MODE', 'OPTIONS'],
  )
  screen.show()
  assert.equal(screen.visible, true)
  assert.equal(document.activeElement, buttons[0])
  screen.hide()
  assert.equal(screen.visible, false)
  document.activeElement = undefined
  screen.show()
  assert.equal(document.activeElement, buttons[0])
})

test('moving between playable modes transfers focus without opening a mode', t => {
  const {
    screen,
    document,
    buttons: [arcade, story, options],
    openArcade,
    openStory,
  } = mount(t)
  screen.show()
  story.dispatchEvent(new Event('pointerenter'))
  assert.equal(document.activeElement, story)
  options.dispatchEvent(new Event('pointerenter'))
  assert.equal(document.activeElement, story)
  arcade.dispatchEvent(new Event('pointerenter'))
  assert.equal(document.activeElement, arcade)
  assert.equal(openArcade.mock.callCount(), 0)
  assert.equal(openStory.mock.callCount(), 0)
})

test('Story and Arcade hand off separately after closing the menu and Options stays disabled', t => {
  const {
    screen,
    buttons: [arcade, story, options],
    openArcade,
    openStory,
  } = mount(t)
  screen.show()
  assert.equal(options.disabled, true)
  options.click()
  assert.equal(screen.visible, true)
  openStory.mock.mockImplementation(() => assert.equal(screen.visible, false))
  story.click()
  arcade.click()
  assert.equal(openStory.mock.callCount(), 1)
  assert.equal(openArcade.mock.callCount(), 0)
  screen.show()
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

test('one exit animation hands off to Arcade once, even with repeated clicks', async t => {
  const {
    screen,
    root,
    buttons: [arcade],
    openArcade,
  } = mount(t)
  const exit = Promise.withResolvers()
  root.children[0].getAnimations = () => [{ finished: exit.promise }]
  screen.show()
  assert.equal(screen.coversScene, true)
  arcade.click()
  assert.equal(screen.coversScene, false)
  arcade.click()
  assert.equal(openArcade.mock.callCount(), 0)
  assert.equal(screen.visible, true)
  exit.resolve()
  await exit.promise
  assert.equal(openArcade.mock.callCount(), 1)
  assert.equal(screen.visible, false)
})

test('teardown during the exit animation cancels the handoff', async t => {
  const {
    screen,
    root,
    buttons: [arcade],
    life,
    openArcade,
  } = mount(t)
  const exit = Promise.withResolvers()
  root.children[0].getAnimations = () => [{ finished: exit.promise }]
  screen.show()
  arcade.click()
  life.abort()
  exit.resolve()
  await exit.promise
  assert.equal(openArcade.mock.callCount(), 0)
})
