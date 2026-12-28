import assert from 'node:assert/strict'
import { createTrack } from '../src/track.ts'
import { readFileSync } from 'node:fs'
import { createRaceHud } from '../src/game/race-hud.ts'

export const track = createTrack({
  version: 2,
  name: 'Test track',
  start: 'start',
  finish: 'finish',
  nodes: { start: [0, 0], entry: [60, 0], exit: [100, 0], finish: [180, 0] },
  legs: [
    { from: 'start', to: 'entry', points: [] },
    { from: 'entry', to: 'exit', points: [[80, -15]] },
    { from: 'entry', to: 'exit', points: [[80, 15]] },
    { from: 'exit', to: 'finish', points: [] },
  ],
  checkpoints: ['exit'],
})

export const linear = createTrack(JSON.parse(readFileSync(new URL('../public/tracks/track-2.json', import.meta.url), 'utf8')))

export const circuitEntries = JSON.parse(readFileSync(new URL('../public/tracks/index.json', import.meta.url), 'utf8')).tracks

class Element {
  attributes = new Map()
  children = []
  dataset = {}
  style = {
    setProperty(name, value) {
      this[name] = value
    },
  }
  text = ''

  constructor(name) {
    this.name = name
  }
  setAttribute(name, value) {
    this.attributes.set(name, value)
  }
  getAttribute(name) {
    return this.attributes.get(name)
  }
  append(...children) {
    this.children.push(...children)
  }
  replaceChildren(...children) {
    this.children = children
  }
  getBoundingClientRect() {
    if (this.className === 'srb-race-sector') return { left: 600, top: 26 }
    return { left: 680, top: 51 }
  }
  get textContent() {
    return this.text + this.children.map(child => child.textContent).join('')
  }
  set textContent(value) {
    this.text = value
    this.children = []
  }
}

export function mount(t) {
  const previous = globalThis.document
  globalThis.document = {
    createElement: name => new Element(name),
    createElementNS: (_, name) => new Element(name),
  }
  t.after(() => {
    globalThis.document = previous
  })
  const root = new Element('section')
  const hud = createRaceHud(root, track)
  const update = (changes = {}) =>
    hud.update({
      point: [0, 0],
      heading: 0,
      elapsed: 0,
      remaining: 20,
      budget: 20,
      checkpoint: 0,
      splits: [],
      ...changes,
    })
  return { hud, view: root.children[0], update }
}

export function find(node, name) {
  if ((node.className ?? node.getAttribute('class') ?? '').split(' ').includes(`srb-race-${name}`)) return node
  return node.children.map(child => find(child, name)).find(Boolean)
}

export function findAll(node, name) {
  const classes = (node.className ?? node.getAttribute('class') ?? '').split(' ')
  return [...(classes.includes(`srb-race-${name}`) ? [node] : []), ...node.children.flatMap(child => findAll(child, name))]
}

export function checkRadio(t, hud, radio, title, volume) {
  assert.equal(title.textContent, 'Magical Sound Shower')
  assert.equal(radio.dataset.visible, 'true')
  assert.equal(radio.dataset.playing, 'true')
  assert.equal(find(radio, 'radio-tape').getAttribute('aria-hidden'), 'true')
  const dial = find(radio, 'radio-dial')
  assert.equal(dial.style.transform, 'rotate(27deg)')
  assert.equal(volume.getAttribute('aria-valuenow'), '60')
  assert.equal(find(radio, 'radio-percent').textContent, '60%')
  assert.equal(findAll(volume, 'radio-segment').filter(segment => segment.dataset.lit === 'true').length, 6)
  t.mock.timers.tick(10_000)
  assert.equal(radio.dataset.visible, 'true')

  hud.showRadio(null, 0.6, 'next')
  const keys = findAll(radio, 'radio-control')
  assert.equal(keys[3].dataset.pressed, 'true')
  hud.showRadio(null, 0.6, 'volumeDown')
  assert.equal(keys[3].dataset.pressed, 'false')
  assert.equal(keys[1].dataset.pressed, 'true')
  assert.equal(title.textContent, 'Radio Off')
  assert.equal(radio.dataset.playing, 'false')
  assert.equal(volume.getAttribute('aria-valuenow'), '60')
  t.mock.timers.tick(10_000)
  assert.equal(keys[1].dataset.pressed, 'false')
  assert.equal(radio.dataset.visible, 'true')
  hud.showRadio('Bad Times', 0)
  assert.equal(dial.style.transform, 'rotate(-135deg)')
  assert.equal(title.textContent, 'Bad Times')
  assert.equal(volume.getAttribute('aria-valuenow'), '0')
  assert.equal(
    findAll(volume, 'radio-segment').some(segment => segment.dataset.lit === 'true'),
    false,
  )
  hud.showRadio('Bad Times', 1)
  assert.equal(dial.style.transform, 'rotate(135deg)')
  assert.equal(volume.getAttribute('aria-valuenow'), '100')
  assert.equal(
    findAll(volume, 'radio-segment').every(segment => segment.dataset.lit === 'true'),
    true,
  )
}

export function checkFirstSplit(view, current, frozen, drive, race, refresh) {
  drive.checkpointTimes.push(7.125)
  drive.activeTime = 7.125
  race.observe(0)
  refresh()
  assert.equal(current.textContent, 'S20:00.000')
  assert.deepEqual(frozen(), ['S10:04.125'])
  const first = find(view, 'sector-split')
  assert.equal(first.style['--split-start-x'], '-80px')
  assert.equal(first.style['--split-start-y'], '-25px')
  drive.activeTime = 8
  refresh()
  refresh()
  assert.equal(current.textContent, 'S20:00.875')

  drive.checkpointTimes.push(9.25, 12.5, 14)
  drive.activeTime = 14.125
  race.observe(0)
  refresh()
  assert.equal(current.textContent, 'S50:00.125')
  assert.deepEqual(frozen(), ['S10:04.125', 'S20:02.125', 'S30:03.250', 'S40:01.500'])
}
