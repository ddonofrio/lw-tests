import test from 'node:test'
import assert from 'node:assert/strict'
import { shifter, send, gatePaths, checkShift, positions, gearLabel } from './game-driving-fixtures.mjs'

test('second to third catches short diagonals, curved strokes and both edges of the centre magnet', t => {
  const { state, canvas, lever, candidate } = shifter(t)
  const diagonal = Array.from({ length: 22 }, (_, i) => [i + 1, -2 * (i + 1)])
  for (const path of [
    [[22, -44]],
    diagonal,
    [
      [0, -16],
      [14, -23],
      [23, -35],
      [26, -42],
    ],
    [
      [1, -23],
      [11, -25],
      [11, -41],
    ],
    [
      [0, -24],
      [54, -24],
      [53, -41],
    ],
  ]) {
    state.gear = 2
    state.events = []
    send(canvas, 'pointerdown', 200, 200)
    for (const [x, y] of path) send(canvas, 'pointermove', 200 + x, 200 + y)
    assert.equal(candidate(), '3', JSON.stringify(path))
    assert.deepEqual(lever.style, { left: '55%', top: '32%' })
    assert.deepEqual(state.events, [true])
    const [x, y] = path.at(-1)
    send(canvas, 'pointerup', 200 + x, 200 + y)
    assert.deepEqual(state.events, [true, 3, false])
  }
})

test('short gestures distinguish a straight downshift, the outer slots and neutral jitter', t => {
  const { state, canvas, candidate } = shifter(t)
  for (const [from, to, path] of gatePaths) {
    checkShift(state, canvas, candidate, from, to, path)
  }
})

test('a left hold grabs the lever at the current gear from anywhere on the road', t => {
  const { state, frame, lever, canvas, candidate } = shifter(t)
  send(canvas, 'pointerdown', 130, 170)
  assert.equal(frame.hidden, false)
  assert.ok(frame.classList.has('is-grabbed'))
  assert.deepEqual(state.events, [true])
  assert.deepEqual(lever.style, { left: '55%', top: '58%' })
  send(canvas, 'pointermove', 720, 384, { pointerId: 2 })
  assert.deepEqual(lever.style, { left: '55%', top: '58%' })
  send(canvas, 'pointermove', 10, 170)
  assert.deepEqual(lever.style, { left: '25%', top: '58%' })
  send(canvas, 'pointermove', 10, 118)
  assert.equal(candidate(), '1')
  send(canvas, 'pointerup', 10, 118)
  assert.deepEqual(state.events, [true, 1, false])
  assert.equal(frame.hidden, true)
})

test('the H gate keeps the lever in its branch until it reaches the crossbar', t => {
  const { state, frame, lever, canvas, candidate } = shifter(t)
  state.gear = 1
  send(canvas, 'pointerdown', 200, 200)
  send(canvas, 'pointermove', 360, 200)
  assert.deepEqual(lever.style, { left: '25%', top: '32%' })
  send(canvas, 'pointermove', 378, 203)
  send(canvas, 'pointermove', 378, 200)
  assert.deepEqual(lever.style, { left: '25%', top: '32%' })
  send(canvas, 'pointermove', 382, 212)
  assert.deepEqual(lever.style, { left: '25%', top: '45%' })
  assert.equal(candidate(), 'N')
  send(canvas, 'pointermove', 382, 224)
  send(canvas, 'pointermove', 408, 224)
  assert.deepEqual(lever.style, { left: '55%', top: '58%' })
  send(canvas, 'pointermove', 411, 236)
  assert.deepEqual(lever.style, { left: '55%', top: '71%' })
  assert.equal(candidate(), 'N')
  send(canvas, 'pointerup', 411, 240)
  assert.deepEqual(state.events, [true, 4, false])
  assert.equal(frame.classList.has('is-grabbed'), false)
})

test('a sideways stroke from either side snaps to the middle without precise alignment', t => {
  const { state, canvas, lever, candidate } = shifter(t)
  for (const [from, direction] of [
    [1, 1],
    [5, -1],
  ]) {
    for (const distance of [10, 57]) {
      state.gear = from
      send(canvas, 'pointerdown', 250, 200)
      send(canvas, 'pointermove', 250, 220)
      const x = 250 + direction * distance
      send(canvas, 'pointermove', x, 224)
      assert.deepEqual(lever.style, { left: '55%', top: '58%' })
      send(canvas, 'pointermove', x, 242)
      assert.equal(candidate(), '4')
      send(canvas, 'pointerup', x, 242)
      assert.equal(state.gear, 4)
    }
  }
})

test('release selects neutral up to 14 pixels from the crossbar and engages a gear past it', t => {
  const { state, canvas, lever, candidate } = shifter(t)
  for (const direction of [-1, 1]) {
    const gear = direction < 0 ? 3 : 4
    for (const distance of [13, 14, 15]) {
      state.gear = 0
      state.events = []
      send(canvas, 'pointerdown', 200, 200)
      send(canvas, 'pointermove', 200, 200 + direction * distance)
      const visibleTravel = distance > 14 ? 26 : 26 * (distance / 24)
      assert.deepEqual(lever.style, { left: '55%', top: 58 + direction * visibleTravel + '%' })
      assert.equal(candidate(), distance > 14 ? String(gear) : undefined)
      assert.equal(state.gear, 0)
      send(canvas, 'pointerup', 200, 200 + direction * distance)
      assert.deepEqual(state.events, distance > 14 ? [true, gear, false] : [true, false])
    }
  }
})

test('both axes reverse immediately after overshooting their stops', t => {
  const { state, canvas, lever, candidate } = shifter(t)
  send(canvas, 'pointerdown', 200, 200)
  send(canvas, 'pointermove', 900, 200)
  assert.deepEqual(lever.style, { left: '85%', top: '58%' })
  send(canvas, 'pointermove', 892, 200)
  assert.deepEqual(lever.style, { left: '77.5%', top: '58%' })
  send(canvas, 'pointermove', 892, 80)
  assert.deepEqual(lever.style, { left: '85%', top: '32%' })
  send(canvas, 'pointermove', 892, 88)
  assert.deepEqual(lever.style, { left: '85%', top: '32%' })
  assert.equal(candidate(), '5')
  send(canvas, 'pointermove', 892, 92)
  assert.deepEqual(lever.style, { left: '85%', top: '45%' })
  send(canvas, 'pointermove', 892, 200)
  assert.deepEqual(lever.style, { left: '85%', top: '84%' })
  send(canvas, 'pointerup', 892, 200)
  assert.deepEqual(state.events, [true, -1, false])
})

test('releasing without moving preserves each gear and a new gesture can reach every gear', t => {
  const { state, frame, lever, canvas, candidate } = shifter(t)
  const gears = Object.keys(positions).map(Number)
  for (const from of gears) {
    for (const to of gears) {
      const [fromX, fromY] = positions[from]
      const [toX, toY] = positions[to]
      state.gear = from
      state.events = []
      assert.equal(send(canvas, 'pointerdown', 250, 250), false)
      assert.equal(canvas.captured, 1)
      assert.equal(frame.hidden, false)
      assert.equal(frame.children.find(child => child.classList.has('is-engaged')).textContent, gearLabel(from))
      const x = 250 + (toX - fromX)
      const neutral = 250 + (positions[0][1] - fromY)
      const y = 250 + (toY - fromY)
      if (from !== to) {
        send(canvas, 'pointermove', 250, neutral)
        send(canvas, 'pointermove', x, neutral)
        send(canvas, 'pointermove', x, y)
      }
      assert.equal(candidate(), from === to ? undefined : gearLabel(to))
      assert.deepEqual(state.events, [true])
      send(canvas, 'pointerup', x, y)
      send(window, 'mouseup', x, y)
      assert.deepEqual(lever.style, { left: 55 + ((toX - 200) / 32) * 30 + '%', top: 58 + ((toY - 200) / 24) * 26 + '%' })
      assert.deepEqual(state.events, from === to ? [true, false] : [true, to, false])
      assert.equal(canvas.captured, undefined)
      assert.equal(frame.hidden, true)
    }
  }
})

test('a locked reverse slot cannot engage and refreshes as the car slows down', t => {
  const { state, indicator, canvas, frame } = shifter(t)
  state.gear = 2
  state.blocked = -1
  for (const stop of [false, true]) {
    send(canvas, 'pointerdown', ...positions[2])
    send(canvas, 'pointermove', positions[2][0], positions[0][1])
    send(canvas, 'pointermove', positions[-1][0], positions[0][1])
    send(canvas, 'pointermove', ...positions[-1])
    assert.ok(frame.classList.has('is-blocked'))
    if (stop) {
      state.blocked = undefined
      indicator.refresh()
      assert.ok(!frame.classList.has('is-blocked'))
    }
    send(canvas, 'pointerup', ...positions[-1])
    assert.equal(state.gear, stop ? -1 : 2)
  }
})

test('a dangerous downshift warns without blocking release', t => {
  const { state, indicator, canvas, frame } = shifter(t)
  state.gear = 5
  send(canvas, 'pointerdown', ...positions[5])
  send(canvas, 'pointermove', positions[5][0], positions[0][1])
  send(canvas, 'pointermove', positions[2][0], positions[0][1])
  send(canvas, 'pointermove', ...positions[2])
  assert.equal(frame.classList.has('is-hazardous'), false)
  state.rpm = 11285
  indicator.refresh()
  assert.equal(frame.classList.has('is-hazardous'), true)
  send(window, 'mouseup', ...positions[2])
  assert.deepEqual(state.events, [true, 2, false])
  assert.equal(frame.hidden, true)
})

test('the shifter uses the selected car’s mechanical limit and refreshes it during a grab', t => {
  let threshold = 6500
  const { state, indicator, canvas, frame } = shifter(t, () => threshold)
  state.rpm = 6700
  send(canvas, 'pointerdown', ...positions[0])
  send(canvas, 'pointermove', ...positions[3])
  assert.equal(frame.classList.has('is-hazardous'), true)
  threshold = 6700
  indicator.refresh()
  assert.equal(frame.classList.has('is-hazardous'), false)
})

test('only a left mouse press while driving opens the clutch and every cancellation releases it once', t => {
  const { state, indicator, frame, canvas, lifecycle } = shifter(t)
  send(canvas, 'pointerdown', 0, 0, { button: 2, buttons: 2 })
  send(canvas, 'pointerdown', 0, 0, { pointerType: 'touch' })
  state.enabled = false
  send(canvas, 'pointerdown')
  assert.deepEqual(state.events, [])
  assert.equal(frame.hidden, true)
  for (const cancel of [
    () => send(window, 'blur'),
    () => send(document, 'visibilitychange'),
    () => send(canvas, 'pointercancel'),
    () => send(canvas, 'lostpointercapture'),
    () => send(window, 'keydown', 0, 0, { code: 'Escape' }),
    () => send(canvas, 'pointermove', ...positions[3], { buttons: 0, button: -1 }),
    () => {
      state.enabled = false
    },
    indicator.clear,
    () => lifecycle.abort(),
  ]) {
    state.enabled = true
    state.events = []
    send(canvas, 'pointerdown', ...positions[0])
    send(canvas, 'pointermove', ...positions[3])
    cancel()
    send(canvas, 'pointerup', ...positions[3])
    send(window, 'mouseup', ...positions[3])
    assert.deepEqual(state.events, [true, false])
    assert.equal(canvas.captured, undefined)
    assert.equal(frame.hidden, true)
    assert.equal(state.gear, 0)
  }
})

test('releasing the left button engages the gear even with the right button still held', t => {
  const { state, frame, canvas } = shifter(t)
  send(canvas, 'pointerdown', ...positions[0])
  send(canvas, 'pointermove', positions[1][0], positions[0][1])
  send(canvas, 'pointermove', ...positions[1], { buttons: 3 })
  send(canvas, 'pointermove', ...positions[1], { button: 0, buttons: 2 })
  assert.deepEqual(state.events, [true, 1, false])
  assert.equal(frame.hidden, true)
})
