import test from 'node:test'
import assert from 'node:assert/strict'
import { createDrive, requestShift, blowEngine, stepDrive, lockedRpm } from '../src/game/course.ts'
import { course, overrev, topSpeed, limping, gas, rolling, coast, stage } from './game-failure-fixtures.mjs'
import { bit, failureParam, endingMask, catalogue, drawFailure } from '../src/game/failure.ts'
import { tickSeconds } from '../src/game/clock.ts'

test('limiter abuse can cost one cylinder and leave a car that tops out at 110 km/h', () => {
  let car
  // Mild severity still drops a second cylinder for some seeds.
  for (let seed = 1; !car || car.cylinders !== 3; seed++) {
    car = createDrive(course, undefined, seed)
    car.failurePlan = bit.limp
    overrev(car)
  }
  assert.equal(car.engineFailed, false)
  assert.equal(car.damage, 0.6)
  assert.ok(Math.abs(car.failureSeverity - 0.1) < 1e-9)
  requestShift(car, 1)
  const peak = topSpeed(car, 40)
  assert.ok(peak > 100 && peak <= 111, `${peak} km/h`)
  assert.equal(car.engineFailed, false)
})

test('a harder failure drops two cylinders and the car crawls', () => {
  let seed = 1,
    car
  for (; ; seed++) {
    car = createDrive(course, undefined, seed)
    blowEngine(car, bit.limp, 0.6)
    if (failureParam(car.failureSeed, 1, 0) < 0.96) break
  }
  assert.equal(car.cylinders, 2)
  assert.equal(car.damage, 0.8)
  assert.equal(car.engineFailed, false)
  requestShift(car, 1)
  const peak = topSpeed(car, 40)
  assert.ok(peak > 38 && peak <= 45, `${peak} km/h`)
})

test('lost cylinders cost half and then four fifths of the pull', () => {
  function gain(cylinders, kmh, gear) {
    const car = limping(cylinders, kmh, gear)
    const start = car.speed
    for (let i = 0; i < 60; i++) stepDrive(course, car, gas, tickSeconds)
    return car.speed - start
  }
  const three = gain(3, 80, 3) / gain(4, 80, 3),
    two = gain(2, 25, 1) / gain(4, 25, 1)
  assert.ok(three > 0.4 && three < 0.58, `${three}`)
  assert.ok(two > 0.12 && two < 0.28, `${two}`)
})

test('three cylinders give half of the healthy pull and two give a fifth', () => {
  function gain(cylinders, kmh, gear) {
    const car = rolling(kmh)
    car.gear = gear
    car.rpm = lockedRpm(car.speed, gear)
    Object.assign(car, cylinders === 4 ? {} : { cylinders, damage: cylinders === 3 ? 0.6 : 0.8 })
    for (let i = 0; i < 60; i++) stepDrive(course, car, gas, tickSeconds)
    return car.speed - kmh / 3.6
  }
  const three = gain(3, 50, 2) / gain(4, 50, 2),
    two = gain(2, 15, 1) / gain(4, 15, 1)
  assert.ok(three > 0.475 && three < 0.52, `${three}`)
  assert.ok(two > 0.19 && two < 0.24, `${two}`)
  // The lab can ask for a third loss. It never gives a cylinder back.
  for (let seed = 1; seed <= 50; seed++) {
    const car = rolling(50, seed)
    car.cylinders = 2
    blowEngine(car, bit.limp, 0.1)
    assert.equal(car.cylinders, 2)
  }
})

test('a limping engine can lose another cylinder, and on two cylinders it dies', () => {
  const car = limping(3)
  car.failurePlan = bit.limp
  car.failures = 0
  requestShift(car, 0)
  overrev(car)
  assert.equal(car.cylinders, 2)
  assert.equal(car.engineFailed, false)
  for (let seed = 1; seed <= 200; seed++) {
    const last = createDrive(course, undefined, seed)
    last.cylinders = 2
    last.damage = 0.999
    last.limiterExposure = 5
    last.limiterCut = true
    last.rpm = 7700
    overrev(last)
    assert.ok(last.failures & endingMask)
    // A head gasket keeps it going for a few seconds more.
    for (let i = 0; i < 1201 && !last.engineFailed; i++) stepDrive(course, last, coast, tickSeconds)
    assert.equal(last.engineFailed, true)
  }
})

test('losing a cylinder at speed never brakes the car', () => {
  const lame = limping(3, 180, 5),
    coasting = rolling(180)
  for (let i = 0; i < 240; i++) {
    stepDrive(course, lame, gas, tickSeconds)
    stepDrive(course, coasting, coast, tickSeconds)
  }
  assert.ok(lame.speed < 180 / 3.6 && lame.speed >= coasting.speed - 1e-6)
})

test('a missing cylinder shakes the idle', () => {
  function swing(cylinders) {
    const car = limping(cylinders)
    requestShift(car, 0)
    const values = []
    for (let i = 0; i < 240; i++) {
      stepDrive(course, car, coast, tickSeconds)
      values.push(car.shudder)
    }
    return Math.max(...values) - Math.min(...values)
  }
  assert.equal(swing(4), 0)
  assert.ok(swing(3) > 0.4)
  assert.ok(swing(2) > swing(3))
})

test('limping only ever joins a dropped exhaust', () => {
  for (const { id, excludes } of catalogue)
    if (id === 'limp') {
      assert.equal(excludes, 0xffff & ~bit.limp & ~bit.exhaustDrop)
    }
  assert.ok(catalogue.some(({ id }) => id === 'limp'))
  for (let seed = 1; seed <= 2000; seed++) {
    assert.ok(!(drawFailure({ rng: seed, cylinders: 2 }, 0.1) & (bit.limp | bit.hollywood)))
  }
})

test('the puff leaves dark smoke balls with a soft thump and then ends', () => {
  const { effects, particles, bangs, play } = stage(bit.puff)
  play(0.5)
  const dark = particles.filter(p => !p.glow && p.r < 0.1)
  assert.ok(dark.length >= 30)
  assert.ok(dark.every(p => Math.abs(Math.abs(p.z) - 0.42) < 0.1))
  assert.equal(particles.filter(p => p.glow).length, 0)
  assert.deepEqual(
    bangs.map(levels => levels.crack),
    [0],
  )
  play(6)
  assert.equal(effects.running, 0)
  const count = particles.length
  play(1)
  assert.equal(particles.length, count)
})

test('the backfire blast shoots flames, heats the pipes and respects reduced motion', () => {
  for (const reduced of [false, true]) {
    const { effects, particles, bangs, pops, heat, play } = stage(bit.backfireBlast, reduced)
    play(0.3)
    assert.equal(bangs.length, 1)
    assert.equal(heat[0], 1)
    assert.ok(particles.filter(p => p.glow && !p.shape).length > 50)
    assert.equal(
      particles.some(p => p.shape === 2),
      !reduced,
    )
    play(4)
    assert.equal(pops.length, 3)
    assert.equal(heat.at(-1), 0)
    assert.equal(effects.running, 0)
  }
})

test('each failure moves the camera once, by an amount that follows its severity', () => {
  for (const [id, beat] of Object.entries({
    puff: { push: 0.4, hold: 0.5, attack: 0.25, release: 1.2 },
    backfireBlast: { push: -0.5, fov: 2, hold: 0.15, attack: 0.04, release: 0.5 },
    limp: { rise: -0.15, hold: 0.4, release: 0.8 },
    geyser: { push: -1, look: 1.2, attack: 0.3, hold: 2.5, release: 1.5 },
    rodThrow: { roll: -0.05, rise: -0.3, hold: 1.5, release: 1.2 },
    bonnetPop: { push: 0.8, look: 0.4, roll: 0.03, hold: 0.3, release: 0.9 },
    hollywood: { fov: 5, push: -2, look: 1.5, roll: -0.08, attack: 0.05, hold: 1.2, release: 1.5 },
    exhaustDrop: { rise: -0.5, push: 0.6, attack: 0.25, hold: 1.2, release: 1.5 },
    engineFire: { yaw: -0.35, push: -0.5, attack: 1.2, hold: 4, release: 2 },
    seize: { push: 1.2, rise: -0.2, hold: 0.35, attack: 0.1, release: 0.8 },
  })) {
    const { beats, play } = stage(bit[id])
    play(2)
    assert.deepEqual(
      beats.filter(([{ shake }]) => !shake),
      [[beat, 0.75]],
      id,
    )
  }
})

test('every explosion booms and shakes the camera, and nothing else booms', () => {
  // A soft puff, a leaking gasket and a falling pipe.
  const quiet = ['puff', 'smokeScreen', 'exhaustDrop']
  for (const { id, bit: mask } of catalogue) {
    const { beats, booms, play } = stage(mask)
    // The tank waits for its fuse.
    play(id === 'tankBlast' ? 2.6 : 0.1)
    const explodes = !quiet.includes(id)
    assert.equal(booms.length, explodes ? 1 : 0, id)
    // The shake keeps its full strength in a mild failure too.
    assert.deepEqual(
      beats.filter(([{ shake }]) => shake >= 0.8).map(([, scale]) => scale),
      explodes ? [undefined] : [],
      id,
    )
  }
})
