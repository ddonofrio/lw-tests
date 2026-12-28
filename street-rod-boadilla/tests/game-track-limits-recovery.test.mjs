import test from 'node:test'
import assert from 'node:assert/strict'
import {
  prepare,
  straight,
  follow,
  trackFrom,
  prepareTrack1,
  surfaces1,
  expectDistanceReset,
  markedEdge,
  roundaboutEntry,
  terrain1,
  prepareTrack2,
  read,
  pointBeside,
} from './game-track-limits-fixtures.mjs'
import { tickSeconds } from '../src/game/clock.ts'
import { corridorSurfaceAt } from '../src/editor/corridor-surfaces.ts'
import { createTerrainMap, surfaceNumber } from '../src/game/surfaces.ts'
import { wrap } from '../src/game/ai/route.ts'
import { createTrack } from '../src/track.ts'

test('the start queue is legal and running beyond a missed finish brings the car back', () => {
  const setup = prepare(straight),
    { drive, limits } = setup
  assert.equal(limits.step(drive, tickSeconds), false)
  follow(setup, 0, 120)
  drive.point = [125, 0]
  assert.equal(limits.step(drive, tickSeconds), false)
  drive.point = [125.01, 0]
  assert.equal(limits.step(drive, tickSeconds), true)
  assert.deepEqual(drive.point, [110, 0])
})

test('the warning comes earlier at faster speeds, mirrors turns, and clears at the turn', () => {
  for (const side of [-1, 1]) {
    const setup = prepare(
        trackFrom([
          [0, 0],
          [85, 0],
          [85, side * 80],
        ]),
      ),
      { drive, limits } = setup
    follow(setup, 0, 30)
    drive.speed = drive.forwardSpeed = 8
    limits.step(drive, tickSeconds)
    assert.equal(limits.turn, undefined)
    drive.speed = drive.forwardSpeed = 35
    limits.step(drive, tickSeconds)
    assert.equal(limits.turn, side < 0 ? 'left' : 'right')
    follow(setup, 0, 96, 0, 30)
    assert.equal(limits.turn, undefined)
  }
})

test('straight roads and gentle bends do not show turn advice', () => {
  for (const track of [
    straight,
    trackFrom([
      [0, 0],
      [60, 0],
      [120, 8],
    ]),
  ]) {
    const setup = prepare(track),
      { drive, limits } = setup
    drive.speed = drive.forwardSpeed = 35
    for (let distance = 0; distance < 118; distance++) {
      follow(setup, 0, distance, 0, distance)
      assert.equal(limits.turn, undefined)
    }
  }
})

test('a single route through a roundabout gives its exit direction once, even with another bend ahead', () => {
  for (const sign of [-1, 1])
    for (const speed of [10, 25, 60]) {
      const track = trackFrom([
        [0, 0],
        [120, 0],
        [120, sign * 12],
        [138, sign * 12],
        [138, sign * 105],
        [200, sign * 105],
      ])
      const setup = prepare(track, undefined, undefined, undefined, { entry: 120, exit: 150 })
      const { drive, limits } = setup
      const cues = []
      let before
      for (let distance = 0; distance <= 150; distance++) {
        drive.forwardSpeed = distance === 115 ? 1 : speed
        follow(setup, 0, distance, 0, distance)
        if (limits.turn && limits.turn !== before) cues.push(limits.turn)
        before = limits.turn
      }
      assert.deepEqual(cues, [sign < 0 ? 'left' : 'right'])
      follow(setup, 0, 220, 0, 151)
      assert.equal(limits.turn, sign < 0 ? 'right' : 'left')
    }
})

test('a paving join between lanes cannot trigger OFF TRACK on the asphalt beyond it', () => {
  const setup = prepareTrack1(),
    { drive, limits } = setup
  for (const [distance, point] of [
    [59, [846.62, 15.16]],
    [92, [819.32, -4.47]],
    [94, [821.6, -9.35]],
  ]) {
    follow(setup, 0, distance, 0, Math.max(0, limits.position.distance))
    drive.point = point
    assert.equal(surfaces1.map(layer => corridorSurfaceAt(layer, ...point)).findLast(Boolean), 'asphalt')
    assert.equal(limits.step(drive, tickSeconds), false)
    assert.equal(limits.outside, undefined)
  }
})

test('an angled kerb measures the perpendicular distance to the asphalt', () => {
  const surfaces = [
    {
      asphalt: [
        [
          [-10, -5],
          [120, -5],
          [120, 25],
          [-10, -1],
        ],
      ],
      paving: [],
      islands: [],
      paint: [],
    },
  ]
  const setup = prepare(straight, createTerrainMap(surfaces), undefined, surfaces),
    { drive, limits } = setup
  follow(setup, 0, 20)
  for (const gap of [0.01, 5, 5.01]) {
    drive.point = [20, 5 + 0.91 + 2.05 * 0.2 + gap * Math.hypot(1, 0.2)]
    if (gap > 5) expectDistanceReset(setup)
    else assert.equal(limits.step(drive, tickSeconds), false)
    if (gap <= 5) assert.ok(Math.abs(limits.outside.metres - gap) < 0.0001)
  }
})

test('Track 1 does not reset the car on the asphalt at flared junctions', () => {
  for (const [distance, point] of [
    [72.5, [827.54, 14.54]],
    [257.5, [700.92, -120.59]],
    [622.5, [596.73, -447.02]],
  ]) {
    const setup = prepareTrack1(),
      { drive, limits } = setup
    follow(setup, 0, distance)
    assert.equal(surfaces1.map(layer => corridorSurfaceAt(layer, ...point)).findLast(Boolean), 'asphalt')
    drive.point = point
    assert.equal(limits.step(drive, tickSeconds), false)
    assert.equal(limits.outside, undefined)
  }
})

test('on the Nacedero straight the first centimetre and the five-metre threshold use the painted edge', () => {
  const setup = prepareTrack1(),
    { route, drive, limits } = setup
  follow(setup, 0, 120)
  for (const side of [-1, 1]) {
    const edge = markedEdge(route, 120, side)
    drive.point = edge(-0.01)
    assert.equal(limits.step(drive, tickSeconds), false)
    assert.equal(limits.outside, undefined)
    drive.point = edge(0.01)
    assert.equal(limits.step(drive, tickSeconds), false)
    assert.equal(limits.outside.side, 'outside')
    assert.ok(Math.abs(limits.outside.metres - 0.01) < 0.001)
    assert.equal(limits.outside.seconds, tickSeconds)
    drive.point = edge(5)
    assert.equal(limits.step(drive, tickSeconds), false)
  }
  drive.point = markedEdge(route, 120, 1)(5.01)
  expectDistanceReset(setup)
  assert.equal(limits.outside, undefined)
  assert.ok(Math.abs(limits.position.distance - 110) < 0.01)
})

test('the inner edge of the real Nacedero curve starts both limits as the car leaves it', () => {
  for (const timer of [false, true]) {
    const setup = prepareTrack1(),
      { route, drive, limits } = setup
    follow(setup, 0, 300)
    const edge = markedEdge(route, 300, 1)
    drive.point = edge(-0.2)
    for (let i = 0; i < 1440; i++) assert.equal(limits.step(drive, tickSeconds), false)
    assert.equal(limits.outside, undefined)
    drive.point = edge(timer ? 0.01 : 2)
    assert.equal(limits.step(drive, tickSeconds), false)
    assert.equal(limits.outside.side, 'inside')
    assert.ok(Math.abs(limits.outside.metres - (timer ? 0.01 : 2)) < 0.001)
    if (timer) {
      for (let i = 1; i < 1200; i++) assert.equal(limits.step(drive, tickSeconds), false)
      assert.ok(Math.abs(limits.outside.seconds - 10) < 1e-7)
      assert.equal(limits.step(drive, tickSeconds), true)
    } else {
      drive.point = edge(2.01)
      expectDistanceReset(setup)
    }
  }
})

test('only one left cue covers the approach and the entire roundabout at any speed', () => {
  for (const line of [0, 1])
    for (const speed of [10, 25, 60]) {
      const setup = prepareTrack1(),
        { drive, limits } = setup
      const start = Math.floor(roundaboutEntry - 100)
      follow(setup, line, start)
      const cues = []
      let previous
      for (let distance = start; distance <= roundaboutEntry + 100; distance++) {
        drive.forwardSpeed = distance === 346 ? 1 : speed
        follow(setup, line, distance, 0, distance)
        if (limits.turn && limits.turn !== previous) cues.push(limits.turn)
        previous = limits.turn
      }
      assert.deepEqual(cues, ['left'])
    }
})

test('Track 1 allows the pavement of the roundabout and gives one left warning', () => {
  for (const side of [-2.5, 0, 2.5])
    for (const line of [0, 1]) {
      const setup = prepareTrack1(),
        { route, drive, limits } = setup
      follow(setup, line, Math.floor(roundaboutEntry - 32))
      drive.speed = drive.forwardSpeed = 20
      const to = Math.ceil(roundaboutEntry + 84)
      const warnings = []
      for (let distance = Math.floor(roundaboutEntry - 32); distance <= to; distance += 0.5) {
        follow(setup, line, distance, side, distance)
        if (limits.turn !== warnings.at(-1)) warnings.push(limits.turn)
      }
      assert.deepEqual(warnings, ['left', undefined])
      assert.ok(Math.abs(wrap(drive.heading - route.headingAt(line, to))) < 0.01)
    }
})

test('the open asphalt by the roundabout permits crossing, and the island still prevents cutting across', () => {
  for (const crossing of [
    { from: 20.5, to: 26.5, legal: true },
    { from: 33.5, to: 38.5, legal: false },
  ]) {
    const setup = prepareTrack1(),
      { route, drive, limits } = setup
    const from = roundaboutEntry + crossing.from,
      to = roundaboutEntry + crossing.to
    follow(setup, 0, from)
    const a = route.pointAt(0, from),
      b = route.pointAt(1, to)
    const steps = Math.ceil(4 * Math.hypot(b[0] - a[0], b[1] - a[1]))
    let replaced = false
    for (let step = 1; step <= steps; step++) {
      drive.point = a.map((value, i) => value + ((b[i] - value) * step) / steps)
      if (crossing.legal) assert.equal(terrain1.surfaceAt(...drive.point), surfaceNumber.asphalt)
      // Cross at walking pace so the island remains over the limit for two seconds.
      if (limits.step(drive, 0.25)) {
        replaced = true
        const place = route.locate(drive.point)
        assert.equal(place.branch, 0)
        assert.ok(place.distance < from - 5)
        break
      }
      if (crossing.legal) assert.equal(limits.outside, undefined)
    }
    assert.equal(replaced, !crossing.legal)
    if (crossing.legal) follow(setup, 1, to + 50, 0, to)
  }
})

test('the stone carriageway on Track 1 extends across its narrow paving seam', () => {
  const setup = prepareTrack1(),
    { route } = setup
  const distance = route.locate([924, -405]).distance
  follow(setup, 0, distance - 1)
  follow(setup, 0, distance + 36, 2.5, distance - 1)
})

test('the paved crossing in front of the Palace never warns a car following its lane', () => {
  const setup = prepareTrack1()
  follow(setup, 0, 2194)
  for (let at = 2194; at < 2201; at += 0.25) {
    follow(setup, 0, at, 0.5, at)
    assert.equal(setup.limits.outside, undefined)
  }
})

test('the Track 2 overlook does not count as road for the two-second recovery', () => {
  const setup = prepareTrack2(),
    { drive, limits, route } = setup
  follow(setup, 0, 77.5)
  const {
    point: [x, z],
    direction: [dx, dz],
  } = createTrack(read('public/tracks/track-2.json')).sample(77.75)
  drive.point = [x - 17 * dz, z + 17 * dx]
  drive.heading = Math.atan2(dz, dx)
  assert.equal(limits.step(drive, 2 - tickSeconds), false)
  assert.ok(limits.outside, 'the overlook is outside the racing surface')
  assert.equal(limits.outside.side, 'outside')
  assert.equal(Math.round(limits.outside.metres * 100) / 100, 5.25)
  assert.equal(limits.step(drive, tickSeconds), true)
  assert.equal(limits.outside, undefined)
  assert.ok(limits.position.distance < route.locate([x, z]).distance)
})

test('Track 2 stays on road from the grid through Paseo and the northern roundabout to the finish', () => {
  for (const [speed, offset] of [
    [10, -1.25],
    [22, 0],
    [60, 1.25],
  ]) {
    const { drive, limits, route, roundabout } = prepareTrack2()
    assert.equal(route.branches.length, 1)
    const { length } = route.branches[0]
    const approach = [],
      north = []
    let previous
    for (let d = 0; d <= length; d += 0.5) {
      drive.point = pointBeside(route, 0, d, offset)
      drive.heading = route.headingAt(0, d)
      drive.forwardSpeed = speed
      assert.equal(limits.step(drive, 0.5 / speed), false, `reset at ${d} m`)
      assert.equal(limits.outside, undefined, `off road at ${d} m, offset ${offset}`)
      assert.ok(Math.abs(limits.position.distance - d) < 2, `wrong route position at ${d} m`)
      if (limits.turn && limits.turn !== previous) {
        if (d < 100) approach.push(limits.turn)
        if (d >= roundabout.entry - 100 && d <= roundabout.exit) north.push(limits.turn)
      }
      previous = limits.turn
    }
    assert.deepEqual(approach, ['left'])
    assert.deepEqual(north, ['right'])
  }
})

test('cutting across the northern island still triggers the inside rule on Track 2', () => {
  const setup = prepareTrack2(),
    { drive, limits, route } = setup
  follow(setup, 0, 920)
  drive.point = pointBeside(route, 0, 920, -8)
  assert.equal(limits.step(drive, tickSeconds), false)
  assert.equal(limits.outside.side, 'inside')
  assert.ok(limits.outside.metres > 2)
  assert.equal(limits.step(drive, 2 - tickSeconds), true)
  assert.ok(limits.position.distance < 911)
})
