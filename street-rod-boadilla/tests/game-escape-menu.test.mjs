import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { escapeMenu, acceptsKeys } from '../src/game/arcade-menu.ts'
import { newCampaign } from '../src/game/story/chapter.ts'

test('Escape shares the main menu button artwork and keeps unavailable actions hidden', async () => {
  const css = await readFile(new URL('../src/game/mode-select.css', import.meta.url), 'utf8')
  const shared = css.split('}').filter(rule => rule.includes('.srb-mode-select') && rule.includes('.srb-escape-menu'))
  assert.ok(shared.some(rule => rule.includes('skewX') && rule.includes('linear-gradient') && rule.includes(':not([hidden])')))
  assert.ok(shared.some(rule => rule.includes('::before') && rule.includes('conic-gradient')))
  assert.ok(shared.some(rule => rule.includes('::after') && rule.includes('clip-path')))
})

function makeDocument() {
  let dialog
  const document = { createElement: node }
  function node(tag) {
    return {
      tag,
      dataset: {},
      children: [],
      setAttribute() {},
      append(child) {
        dialog = child
      },
      replaceChildren(...nodes) {
        this.children = nodes
      },
      contains(child) {
        return this.children.includes(child)
      },
      querySelector(selector) {
        return selector.includes('[open]') && dialog?.open ? dialog : null
      },
      focus() {
        document.activeElement = this
      },
      showModal() {
        this.open = true
      },
      requestClose() {
        this.oncancel(new Event('cancel', { cancelable: true }))
      },
      close() {
        this.open = false
        this.onclose()
      },
      remove() {},
    }
  }
  return { document, getDialog: () => dialog }
}

function mount(t) {
  const { document, getDialog } = makeDocument()
  globalThis.document = document
  t.after(() => {
    delete globalThis.document
  })
  const game = {
    root: document.createElement('main'),
    phase: 'driving',
    options: { hidden: true },
    active: new AbortController().signal,
    player: { profile: { id: '1-2-3-4' } },
    pause: t.mock.fn(),
    driving: () => true,
    shifter: { clear: t.mock.fn() },
    controls: { clear: t.mock.fn() },
    connection: { command: t.mock.fn() },
    returnToMenu: t.mock.fn(),
  }
  const press = () => escapeMenu(game)
  const click = label =>
    getDialog()
      .children.find(row => row.textContent === label)
      .onclick()
  const labels = () => (getDialog().open ? getDialog().children.map(row => row.textContent) : [])
  return { game, press, click, labels, document }
}

test('Escape skips dialogue once, blocks input during pause and backs out of replacement one level at a time', async t => {
  const { game, press, click, labels, document } = mount(t)
  game.story = { subtitles: { visible: true }, skipConversation: t.mock.fn() }
  press()
  assert.equal(game.story.skipConversation.mock.callCount(), 1)
  assert.equal(game.pause.mock.callCount(), 0)
  game.story.subtitles.visible = false
  press()
  assert.deepEqual(labels(), ['Resume', 'Restart', 'Load Game', 'New Game', 'Main Menu', 'Quit Game'])
  assert.equal(acceptsKeys(game), false)
  const saves = [1, 2, 3].map(slot => ({ slot, revision: 1, savedAt: 1, state: newCampaign(game.player.profile.id) }))
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ saves }))
  click('New Game')
  await new Promise(resolve => setImmediate(resolve))
  click('Replace campaign 2 · walk')
  assert.equal(document.activeElement.textContent, 'Cancel')
  press()
  assert.equal(document.activeElement.textContent, 'Replace campaign 2 · walk')
  press()
  assert.equal(document.activeElement.textContent, 'New Game')
  press()
  assert.deepEqual(labels(), [])
  assert.equal(fetch.mock.callCount(), 1)
  assert.equal(acceptsKeys(game), true)
})

test('a successful finish commits Story to the return before any restart can bypass it', t => {
  const { game, press, labels } = mount(t)
  game.story = { subtitles: { visible: false } }
  game.race = { result: { outcome: 'finish' } }
  for (const phase of ['finish', 'home', 'cinematic']) {
    game.phase = phase
    press()
    assert.ok(!labels().includes('Restart'))
    assert.ok(labels().includes('Load Game'))
    press()
  }
  game.phase = 'finish'
  game.race.result.outcome = 'engine'
  press()
  assert.ok(labels().includes('Restart'))
})

test('leaving a pending New Game list cancels the transition before any write', async t => {
  const { game, press, click, labels } = mount(t)
  game.story = { subtitles: { visible: false } }
  const { promise, resolve } = Promise.withResolvers()
  const fetch = t.mock.method(globalThis, 'fetch', () => promise)
  press()
  click('New Game')
  await new Promise(done => setImmediate(done))
  press()
  resolve(Response.json({ saves: [] }))
  await new Promise(done => setImmediate(done))
  assert.ok(labels().includes('Resume'))
  assert.equal(fetch.mock.callCount(), 1)
})

test('a shared race clears local controls and only proposes a restart', t => {
  const { game, press, click, labels } = mount(t)
  game.online = { room: {}, start: 0 }
  press()
  assert.equal(game.pause.mock.callCount(), 0)
  assert.equal(game.controls.clear.mock.callCount(), 1)
  assert.equal(game.shifter.clear.mock.callCount(), 1)
  assert.deepEqual(labels(), ['Resume', 'Vote to Restart', 'Leave Session', 'Quit Game'])
  click('Vote to Restart')
  assert.deepEqual(game.connection.command.mock.calls[0].arguments, ['voteRestart'])
  assert.deepEqual(labels(), [])
})

test('Arcade selection and results only show actions for that screen', t => {
  const { game, press, click, labels } = mount(t)
  game.phase = 'menu'
  game.modes = { hidden: false }
  game.modeSelect = { show: t.mock.fn() }
  press()
  assert.deepEqual(labels(), ['Resume', 'Main Menu', 'Quit Game'])
  assert.equal(game.modes.hidden, false)
  click('Main Menu')
  assert.equal(game.modes.hidden, true)
  assert.equal(game.modeSelect.show.mock.callCount(), 1)
  for (const phase of ['garage', 'track', 'party']) {
    game.phase = phase
    press()
    assert.deepEqual(labels(), ['Resume', 'Back', 'Main Menu', 'Quit Game'])
    press()
  }
  game.phase = 'finish'
  press()
  assert.deepEqual(labels(), ['Resume', 'Restart', 'Main Menu', 'Quit Game'])
  click('Main Menu')
  assert.deepEqual(game.returnToMenu.mock.calls[0].arguments, [true])
})
