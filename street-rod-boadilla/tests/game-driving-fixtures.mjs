import assert from 'node:assert/strict'
import { createTrack } from '../src/track.ts'
import { readFileSync } from 'node:fs'
import { createCourse } from '../src/game/course.ts'
import { shiftIndicator } from '../src/game/shift-indicator.ts'

const track = createTrack(JSON.parse(readFileSync('public/tracks/track-1-v1-draft.json', 'utf8')))

export const course = createCourse(track)

export const dt = 1 / 120

export function send(target, type, clientX = 0, clientY = 0, fields = {}) {
  return target.dispatchEvent(
    Object.assign(new Event(type, { cancelable: true }), {
      button: type === 'pointermove' ? -1 : 0,
      buttons: type.endsWith('up') ? 0 : 1,
      pointerId: 1,
      pointerType: 'mouse',
      clientX,
      clientY,
      ...fields,
    }),
  )
}

export function mockDocument(t) {
  class Element extends EventTarget {
    children = []
    style = Object.defineProperty({}, 'setProperty', {
      value(name, value) {
        this[name] = value
      },
    })
    attributes = {}
    classList = new Set()
    constructor() {
      super()
      this.classList.toggle = (name, value) => (value ? this.classList.add(name) : this.classList.delete(name))
      this.classList.remove = name => this.classList.delete(name)
    }
    append(...children) {
      this.children.push(...children)
    }
    insertBefore(child, target) {
      this.children.splice(this.children.indexOf(target), 0, child)
    }
    setAttribute(name, value) {
      this.attributes[name] = value
    }
    setPointerCapture(id) {
      this.captured = id
    }
    hasPointerCapture(id) {
      return this.captured === id
    }
    releasePointerCapture(id) {
      this.captured = undefined
    }
  }
  const original = [globalThis.window, globalThis.document]
  const lifecycle = new AbortController()
  t.after(() => {
    lifecycle.abort()
    Object.assign(globalThis, { window: original[0], document: original[1] })
  })
  Object.assign(globalThis, {
    window: new EventTarget(),
    document: Object.assign(new EventTarget(), {
      createElement: () => new Element(),
    }),
  })
  return { host: new Element(), canvas: new Element(), lifecycle }
}

export function shifter(t, mechanicalRpm) {
  const { host, canvas, lifecycle } = mockDocument(t)
  const state = { gear: 0, rpm: 7000, enabled: true, blocked: undefined, events: [] }
  const indicator = shiftIndicator(host, lifecycle.signal, {
    canvas,
    gear: () => state.gear,
    forecastRpm: () => state.rpm,
    acceptsShift: () => state.enabled,
    mechanicalRpm,
    canEngage: gear => gear !== state.blocked,
    shift: gear => {
      state.gear = gear
      state.events.push(gear)
    },
    clutch: held => state.events.push(held),
  })
  const frame = host.children[0]
  const lever = frame.children.at(-1)
  const candidate = () => frame.children.find(child => child.classList.has('is-candidate'))?.textContent
  return { lifecycle, state, indicator, frame, lever, canvas, candidate }
}

// Reference mouse positions in CSS pixels. The board keeps its own percentage layout.
export const positions = {
  1: [168, 176],
  3: [200, 176],
  5: [232, 176],
  0: [200, 200],
  2: [168, 224],
  4: [200, 224],
  [-1]: [232, 224],
}

export const gearLabel = gear => (gear === -1 ? 'R' : String(gear || 'N'))

export function checkShift(state, canvas, candidate, from, to, path) {
  state.gear = from
  state.events = []
  send(canvas, 'pointerdown', 200, 200)
  for (const [x, y] of path) send(canvas, 'pointermove', 200 + x, 200 + y)
  assert.equal(candidate(), from === to ? undefined : gearLabel(to), `${from} to ${to}`)
  const [x, y] = path.at(-1)
  send(canvas, 'pointerup', 200 + x, 200 + y)
  assert.deepEqual(state.events, from === to ? [true, false] : [true, to, false])
}

export const gatePaths = [
  [
    2,
    1,
    [
      [3, -22],
      [4, -43],
    ],
  ],
  [
    4,
    5,
    [
      [0, -16],
      [18, -23],
      [35, -35],
      [37, -45],
    ],
  ],
  [
    1,
    5,
    [
      [0, 24],
      [60, 24],
      [62, 1],
    ],
  ],
  [
    5,
    2,
    [
      [0, 24],
      [-61, 24],
      [-62, 44],
    ],
  ],
  [
    0,
    -1,
    [
      [32, 1],
      [32, 18],
    ],
  ],
  [
    0,
    0,
    [
      [2, -2],
      [4, -3],
      [3, 0],
    ],
  ],
]
