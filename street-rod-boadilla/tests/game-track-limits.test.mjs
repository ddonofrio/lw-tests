import test from 'node:test'
import assert from 'node:assert/strict'
import { prepare, trackFrom, follow, pointBeside, expectDistanceReset, straight, corner, setDrive } from './game-track-limits-fixtures.mjs'
import { tickSeconds } from '../src/game/clock.ts'
import { raceScore } from '../src/game/score.ts'
import { surfaceNumber, createTerrainMap } from '../src/game/surfaces.ts'
import { stepDrive, lockedRpm } from '../src/game/course.ts'

test('the distance grace requires two continuous seconds past the current limit on either side', () => {
  for (const [side, threshold] of [
    [-1, 2],
    [1, 5],
  ]) {
    const setup = prepare(
        trackFrom([
          [0, 0],
          [40, 0],
          [40, -40],
        ]),
      ),
      { route, drive, limits } = setup
    follow(setup, 0, 32)
    const at = gap => pointBeside(route, 0, 32, side * (4.5 + 0.91 + gap))
    for (const back of [threshold, threshold - 0.01, -0.01]) {
      drive.point = at(threshold + 0.01)
      for (let i = 0; i < 239; i++) assert.equal(limits.step(drive, tickSeconds), false)
      drive.point = at(back)
      assert.equal(limits.step(drive, tickSeconds), false)
      assert.equal(!!limits.outside, back > 0)
    }
    drive.point = at(threshold + 0.01)
    for (let i = 0; i < 239; i++) assert.equal(limits.step(drive, tickSeconds), false)
    assert.equal(limits.step(drive, tickSeconds), true)
    drive.point = at(threshold + 0.01)
    drive.heading = route.headingAt(0, 32)
    expectDistanceReset(setup)
  }
})

test('three short departures keep the clean run and a sustained one costs points just once', () => {
  const setup = prepare(straight),
    { drive, limits } = setup
  follow(setup, 0, 48)
  const score = raceScore()
  const finish = () => score.finish({ nickname: 'D', plate: 'X' }, undefined, 77, [32, 21, 24, 19, 21]).summary
  function run(z, ticks) {
    drive.point = [48, z]
    for (let i = 0; i < ticks; i++) {
      const recovered = limits.step(drive, tickSeconds)
      score.road(limits, recovered, 1, 0)
    }
  }
  score.shift('perfect')
  for (let i = 0; i < 3; i++) {
    run(6, 239)
    run(0, 1)
  }
  assert.equal(finish().total, (200 + 500 + 40) * 2)
  run(6, 480)
  run(11, 240)
  assert.equal(finish().total, 200 + 400 - 250 + 40)
})

test('the warning waits for two uninterrupted seconds off road and clears on reentry or recovery', () => {
  const setup = prepare(straight)
  const { drive, limits } = setup
  follow(setup, 0, 48)
  for (const side of [-1, 1]) {
    drive.point = [48, side * 6]
    for (let i = 0; i < 239; i++) limits.step(drive, tickSeconds)
    assert.ok(limits.outside)
    assert.equal(limits.warning, false)
    limits.step(drive, tickSeconds)
    assert.equal(limits.warning, true)
    drive.point = [48, side === -1 ? 0 : 11]
    if (side === 1) expectDistanceReset(setup)
    else assert.equal(limits.step(drive, tickSeconds), false)
    assert.equal(limits.warning, false)
  }
})

test('the straight allows five metres beyond either edge for any duration', () => {
  for (const side of [-1, 1]) {
    const setup = prepare(straight)
    const { drive, limits } = setup
    follow(setup, 0, 48)
    drive.point = [48, side * (9.5 + 0.91)]
    for (let i = 0; i < 1440; i++) assert.equal(limits.step(drive, tickSeconds), false)
    drive.point = [48, side * (9.51 + 0.91)]
    expectDistanceReset(setup)
    assert.deepEqual(drive.point, [38, 0])
  }
})

test('either curve has a two-metre inside limit and a five-metre outside limit', () => {
  for (const side of [-1, 1]) {
    for (const [offset, limit] of [
      [side, 2],
      [-side, 5],
    ]) {
      const setup = prepare(corner(side)),
        { route, drive, limits } = setup
      follow(setup, 0, 62)
      drive.point = pointBeside(route, 0, 62, offset * (4.5 + 0.91 + limit - 0.05))
      assert.equal(limits.step(drive, tickSeconds), false)
      drive.point = pointBeside(route, 0, 62, offset * (4.5 + 0.91 + limit + 0.05))
      expectDistanceReset(setup)
    }
  }
})

test('exactly two metres beyond the inside edge is allowed', () => {
  for (const side of [-1, 1]) {
    const setup = prepare(
        trackFrom([
          [0, 0],
          [40, 0],
          [40, side * 40],
        ]),
      ),
      { drive, limits } = setup
    follow(setup, 0, 32)
    drive.point = [32, side * (6.5 + 0.91)]
    assert.equal(limits.step(drive, tickSeconds), false)
    drive.point = [32, side * (6.51 + 0.91)]
    expectDistanceReset(setup)
  }
})

test('ten consecutive seconds are allowed on the inside, and returning resets the count', () => {
  const setup = prepare(corner(-1)),
    { route, drive, limits } = setup
  follow(setup, 0, 62)
  const justOver = pointBeside(route, 0, 62, -4.52 - 0.91)
  drive.point = justOver
  for (let i = 0; i < 480; i++) assert.equal(limits.step(drive, tickSeconds), false)
  drive.point = pointBeside(route, 0, 62, -4.48 - 0.91)
  assert.equal(limits.step(drive, tickSeconds), false)
  drive.point = justOver
  for (let i = 0; i < 1200; i++) assert.equal(limits.step(drive, tickSeconds), false, `tick ${i + 1}`)
  assert.equal(limits.step(drive, tickSeconds), true)
})

test('the two edges follow the actual carriageway and a separate strip of asphalt does not extend it', () => {
  const terrain = {
    surfaceAt: (x, z) => ((z >= -2 && z <= 6) || (z > 9 && z < 22) ? surfaceNumber.asphalt : surfaceNumber.grass),
    liftAt: (_fromX, _fromZ, _x, _z, out) => {
      out.height = 0
    },
  }
  for (const [at, beyond] of [
    [-7, -7.01],
    [11, 11.01],
  ]) {
    const setup = prepare(straight, terrain),
      { drive, limits } = setup
    follow(setup, 0, 45)
    drive.point = [45, at + Math.sign(at) * 0.91]
    assert.equal(limits.step(drive, tickSeconds), false)
    drive.point = [45, beyond + Math.sign(beyond) * 0.91]
    expectDistanceReset(setup)
  }
})

test('a visit to nearby asphalt does not skip to a later part of the track', () => {
  const hairpin = trackFrom([
    [0, 0],
    [90, 0],
    [90, 12],
    [0, 12],
  ])
  const setup = prepare(hairpin),
    { drive, limits } = setup
  follow(setup, 0, 35)
  drive.point = [36, 12]
  expectDistanceReset(setup)
  assert.deepEqual(drive.point, [26, 0])
  assert.equal(drive.heading, 0)
})

test('OFF TRACK waits for the entire rotated body to leave the road, including its last corner', () => {
  const surfaces = [
    {
      asphalt: [
        [
          [-10, -5],
          [120, -5],
          [120, 5],
          [-10, 5],
        ],
      ],
      paving: [],
      islands: [],
      paint: [],
    },
  ]
  const setup = prepare(straight, createTerrainMap(surfaces), undefined, surfaces),
    { drive, limits } = setup
  follow(setup, 0, 40)
  for (const heading of [0, 0.4, -1.1, Math.PI / 2]) {
    drive.heading = heading
    const extent = Math.abs(Math.sin(heading)) * 2.05 + Math.abs(Math.cos(heading)) * 0.91
    for (const side of [-1, 1])
      for (const depth of [-0.5, 0.2, extent - 0.01, extent, extent + 0.01, 0.4]) {
        drive.point = [40, side * (5 + depth)]
        assert.equal(limits.step(drive, tickSeconds), false)
        assert.equal(!!limits.outside, depth > extent, `heading ${heading}, depth ${depth}`)
      }
  }
})

test('a wide carriageway and an open junction both use the continuous asphalt edge', () => {
  const rectangle = (x, z, endX, endZ) => [
    [x, z],
    [endX, z],
    [endX, endZ],
    [x, endZ],
  ]
  for (const [width, connecting, edge] of [
    [12, [], 12],
    [4.5, [rectangle(40, 4, 50, 15)], 15],
  ]) {
    const surfaces = [{ asphalt: [rectangle(-10, -4.5, 120, width), ...connecting], paving: [], islands: [], paint: [] }]
    const setup = prepare(straight, createTerrainMap(surfaces), undefined, surfaces),
      { drive, limits } = setup
    follow(setup, 0, 45)
    drive.point = [45, edge - 0.01]
    assert.equal(limits.step(drive, tickSeconds), false)
    assert.equal(limits.outside, undefined)
    drive.point = [45, edge + 0.91 + 0.01]
    assert.equal(limits.step(drive, tickSeconds), false)
    assert.equal(limits.outside.side, 'outside')
    assert.ok(Math.abs(limits.outside.metres - 0.01) < 0.001)
    drive.point = [45, edge + 0.91 + 5]
    assert.equal(limits.step(drive, tickSeconds), false)
    drive.point = [45, edge + 0.91 + 5.01]
    expectDistanceReset(setup)
  }
})

test('the first manual tick after repositioning counts input and still checks the road', () => {
  const setup = prepare(straight),
    { drive, limits } = setup
  follow(setup, 0, 48)
  drive.point = [48, 11]
  expectDistanceReset(setup)
  assert.equal(limits.position.distance, 38)
  stepDrive(setup.course, drive, { steer: 1, brake: false, throttle: true }, tickSeconds)
  assert.ok(drive.steering < 0 && drive.throttle > 0 && drive.collisionGrace > 1.49)
  assert.equal(limits.step(drive, tickSeconds), false)
  drive.point = [38, 10.51]
  expectDistanceReset(setup)
  assert.deepEqual(drive.point, [28, 0])
})

test('a tumble beyond the limit completes before the wheels can rejoin the road', () => {
  const setup = prepare(straight),
    { drive, limits } = setup
  follow(setup, 0, 48)
  drive.point = [48, 11]
  drive.flight.flying = true
  drive.rollRate = 8
  assert.equal(limits.step(drive, tickSeconds), false, 'a free roll before its first roof impact')
  drive.rollRate = 0
  drive.wreck.live = true
  assert.equal(limits.step(drive, 2), false)
  assert.equal(drive.flight.flying, true)
  assert.deepEqual(drive.point, [48, 11])
  drive.flight.flying = false
  assert.equal(limits.step(drive, tickSeconds), true)
  assert.deepEqual(drive.point, [38, 0])
})

test('rejoining preserves speed and damage and resamples the road at the new pose', () => {
  const ground = (x, z) => 112 + x / 100 + z / 5
  const setup = prepare(straight, undefined, ground),
    { drive, course, limits } = setup
  follow(setup, 0, 48)
  const { harm, wreck, pilot } = drive
  harm.lamps[0] = 'dark'
  harm.limbs[0].drop = drive.wheels[0].drop = 0.08
  drive.flight.flying = true
  drive.flight.launches = 4
  drive.landingCount = 3
  setDrive(drive)
  expectDistanceReset(setup)
  assert.deepEqual(drive.point, [38, 0])
  assert.equal(drive.heading, 0)
  assert.equal(drive.speed, 28)
  assert.equal(drive.collisionGrace, 1.5)
  assert.equal(drive.forwardSpeed, 28)
  assert.deepEqual([drive.vx, drive.vz, drive.yawRate, drive.sideslip], [28, 0, 0, 0])
  assert.ok(drive.gear > 0 && drive.rpm === lockedRpm(28, drive.gear) && drive.rpm < 7700)
  assert.deepEqual([drive.activeTime, drive.startedAt, drive.checkpoint, drive.damage, drive.cylinders], [9, 2, 3, 0.6, 3])
  assert.equal(drive.harm, harm)
  assert.equal(drive.wreck, wreck)
  assert.equal(drive.pilot, pilot)
  assert.equal(drive.harm.lamps[0], 'dark')
  assert.equal(drive.wheels[0].drop, 0.08)
  assert.equal(drive.flight.flying, false)
  assert.equal(drive.flight.launches, 4)
  assert.equal(drive.landingCount, 3)
  assert.deepEqual([drive.pinned, drive.stun, drive.touching, drive.touchAge, drive.over], [0, 0, 0, Infinity, 0])
  assert.ok(Math.abs(drive.bodyY - ground(...drive.point)) < 0.001)
  stepDrive(course, drive, { steer: 0, throttle: false, brake: false }, tickSeconds)
  assert.ok(drive.point[0] > 38)
})
