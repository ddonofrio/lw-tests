import test from 'node:test'
import assert from 'node:assert/strict'
import {
  failureSeverity,
  failureTier,
  maxRpm,
  rareCount,
  outcomesIn,
  pickOutcome,
  nextRandom,
  failureParam,
  bit,
  catalogue,
  drawFailure,
} from '../src/game/failure.ts'
import { lockedRpm, createDrive, stepDrive, blowEngine } from '../src/game/course.ts'
import { moneyShift, rolling, mean, draws, headliners, rares, overrev, course, gas, coast } from './game-failure-fixtures.mjs'
import { tickSeconds } from '../src/game/clock.ts'

test('severity follows the cause, the shaft speed and the road speed', () => {
  for (const [cause, kmh, gear, expected, tier] of [
    ['limiter', 0, 0, 0.1, 'mild'],
    ['limiter', 200, 0, 0.2, 'mild'],
    ['forced', 70, 1, 0.19, 'mild'],
    ['forced', 140, 2, 0.45, 'serious'],
    ['forced', 120, 1, 0.56, 'serious'],
    ['forced', 220, 3, 0.67, 'serious'],
    ['forced', 130, 1, 0.77, 'extreme'],
    ['forced', 150, 1, 0.83, 'extreme'],
    ['forced', 190, 2, 0.69, 'serious'],
    ['forced', 220, 2, 0.89, 'extreme'],
    ['forced', 200, 1, 0.98, 'extreme'],
  ]) {
    const severity = failureSeverity(cause, gear ? lockedRpm(kmh / 3.6, gear) : 7700, kmh / 3.6)
    assert.ok(Math.abs(severity - expected) < 0.01, `${cause} ${kmh} in ${gear}: ${severity}`)
    assert.equal(failureTier(severity), tier)
  }
  assert.equal(failureSeverity('forced', lockedRpm(220 / 3.6, 1), 220 / 3.6), 1)
})

test('any gear forced past twice the maximum revs is extreme, and nothing below that is', () => {
  for (const kmh of [0, 60, 120, 220]) {
    for (let rpm = 8000; rpm <= 30000; rpm += 50) {
      const tier = failureTier(failureSeverity('forced', rpm, kmh / 3.6))
      assert.equal(tier === 'extreme', rpm > 2 * maxRpm, `${rpm} RPM at ${kmh} km/h: ${tier}`)
    }
  }
  for (const [gear, below, above] of [
    [1, 125, 132],
    [2, 188, 198],
  ]) {
    for (const [kmh, extreme] of [
      [below, false],
      [above, true],
    ]) {
      const car = moneyShift(rolling(kmh), gear)
      assert.equal(failureTier(car.failureSeverity) === 'extreme', extreme, `${kmh} into ${gear}`)
    }
  }
})

test('the number of rare outcomes grows with speed, from the line to all six in first gear', () => {
  for (const gear of [1, 2, 3, 4, 5]) {
    let last = 0
    for (let kmh = 0; kmh <= 220; kmh++) {
      const rpm = lockedRpm(kmh / 3.6, gear),
        count = rareCount(failureSeverity('forced', rpm, kmh / 3.6))
      assert.equal(count === 0, rpm <= 15400, `${kmh} km/h into ${gear}`)
      assert.equal(count === 6, gear === 1 && kmh >= 210, `${kmh} km/h into ${gear}`)
      assert.ok(count >= last)
      last = count
    }
  }
  for (const [kmh, gear, expected] of [
    [127, 1, 0],
    [128, 1, 1.53],
    [130, 1, 1.6],
    [150, 1, 2.5],
    [170, 1, 3.63],
    [180, 1, 4.27],
    [190, 1, 4.96],
    [200, 1, 5.68],
    [210, 1, 6],
    [220, 1, 6],
    [191, 2, 0],
    [192, 2, 2.42],
    [220, 2, 3.63],
    [220, 3, 0],
  ]) {
    const drawn = mean(failureSeverity('forced', lockedRpm(kmh / 3.6, gear), kmh / 3.6))
    assert.ok(Math.abs(drawn - expected) < 0.04, `${kmh} km/h into ${gear}: ${drawn}`)
  }
})

test('the top of the scale always gives all six rare outcomes', () => {
  for (const severity of [0.99, 1]) assert.ok(draws(severity).every(mask => headliners(mask) === 6))
})

test('below the top the count follows its curve', () => {
  for (const [severity, expected] of [
    [0.7, 1],
    [0.77, 1.59],
    [0.83, 2.5],
    [0.89, 3.65],
    [0.92, 4.3],
    [0.95, 5],
    [0.98, 5.74],
  ]) {
    const n = rareCount(severity)
    assert.ok(Math.abs(n - expected) < 0.006, `${severity}: ${n}`)
    for (const mask of draws(severity)) assert.ok([Math.floor(n), Math.ceil(n)].includes(headliners(mask)))
    assert.ok(Math.abs(mean(severity) - n) < 0.04, `${severity}: ${mean(severity)}`)
  }
  // The draw at the line itself has not changed.
  assert.deepEqual(draws(0.7).slice(0, 5), [1280, 2112, 1664, 2128, 16416])
})

test('every rare outcome takes part', () => {
  const masks = draws(0.86)
  for (const { id, bit: one } of outcomesIn(rares)) {
    const count = masks.filter(mask => mask & one).length
    assert.ok(count / 4000 >= 0.35, `${id}: ${count}`)
  }
})

test('each outcome is picked as often as its weight says', () => {
  const state = { rng: 5, cylinders: 4 }
  for (const [tier, rare, shares] of [
    ['mild', false, { puff: 29, limp: 25, backfireBlast: 25, smokeScreen: 12, geyser: 5, seize: 5 }],
    ['extreme', true, { hollywood: 20, bonnetBlast: 20, engineEject: 13, fireTrails: 17, broadside: 17, tankBlast: 13 }],
  ]) {
    const counts = {}
    for (let i = 0; i < 4000; i++) {
      const [{ id }] = outcomesIn(pickOutcome(state, 0, tier, false, rare))
      counts[id] = (counts[id] ?? 0) + 1
    }
    assert.deepEqual(Object.keys(counts).sort(), Object.keys(shares).sort())
    for (const [id, share] of Object.entries(shares)) assert.ok(Math.abs(counts[id] / 40 - share) < 3, `${id}: ${counts[id]}`)
  }
  const before = state.rng
  assert.equal(pickOutcome(state, rares, 'extreme', false, true), 0)
  assert.equal(state.rng, before)
})

test('real shifts give rare outcomes past twice the maximum revs and never below', () => {
  function shift(kmh, gear, seed) {
    return moneyShift(rolling(kmh, seed), gear)
  }
  for (let seed = 1; seed <= 200; seed++) {
    const worst = shift(220, 1, seed)
    assert.ok(worst.failureSeverity >= 0.99 && headliners(worst.failures) === 6)
    for (const [kmh, gear, least] of [
      [135, 1, 1],
      [180, 1, 4],
      [200, 2, 2],
    ]) {
      const { failureSeverity: severity, failures } = shift(kmh, gear, seed)
      assert.ok(severity >= 0.7 && [least, least + 1].includes(headliners(failures)), `${kmh} into ${gear}`)
    }
    for (const [kmh, gear] of [
      [150, 2],
      [220, 3],
    ]) {
      const { failureSeverity: severity, failures } = shift(kmh, gear, seed)
      assert.ok(severity < 0.7 && headliners(failures) === 0, `${kmh} into ${gear}`)
    }
  }
})

test('the seeded generator is stable and stays inside its range', () => {
  const state = { rng: 1 }
  // Changing these values changes what a recorded drive does. It needs a new generator id.
  assert.deepEqual(
    [nextRandom(state), nextRandom(state), nextRandom(state)],
    [0.6270739405881613, 0.002735721180215478, 0.5274470399599522],
  )
  const a = { rng: 77 },
    b = { rng: 77 }
  for (let i = 0; i < 2000; i++) {
    const value = nextRandom(a)
    assert.equal(value, nextRandom(b))
    assert.ok(value >= 0 && value < 1)
    const param = failureParam(77, i % 16, i)
    assert.equal(param, failureParam(77, i % 16, i))
    assert.ok(param >= 0 && param < 1)
  }
  assert.notEqual(failureParam(77, 2, 0), failureParam(77, 2, 1))
  assert.notEqual(failureParam(77, 2, 0), failureParam(77, 3, 0))
})

test('the catalogue keeps its fixed indexes and mutual exclusions', () => {
  assert.equal(Object.keys(bit).length, 16)
  assert.equal(new Set(Object.values(bit)).size, 16)
  for (const [i, outcome] of catalogue.entries()) {
    assert.equal(outcome.bit, bit[outcome.id])
    assert.equal(outcome.bit, 1 << outcome.index)
    if (i) assert.ok(outcome.index > catalogue[i - 1].index)
    assert.equal(outcome.excludes & outcome.bit, 0)
    for (const other of catalogue) {
      assert.equal(Boolean(outcome.excludes & other.bit), Boolean(other.excludes & outcome.bit))
    }
  }
})

test('every draw is possible, compatible and as violent as its cause', () => {
  for (const severity of [0.1, 0.3, 0.5, 0.69, 0.8, 1]) {
    for (let seed = 1; seed <= 2000; seed++) {
      const mask = drawFailure({ rng: seed, cylinders: 4 }, severity)
      const drawn = outcomesIn(mask)
      assert.ok(drawn.length > 0)
      assert.equal(
        drawn.reduce((sum, outcome) => sum | outcome.bit, 0),
        mask,
      )
      assert.ok(drawn.every(outcome => !(outcome.excludes & mask)))
      assert.ok(drawn.some(outcome => !outcome.addOn))
      if (severity < 0.35) assert.ok(drawn.every(outcome => !outcome.rare && outcome.id !== 'bonnetPop'))
    }
  }
})

test('a real money shift and real limiter abuse fail with their own severity', () => {
  const shifted = moneyShift(rolling(220))
  assert.ok(shifted.engineFailed && shifted.failures)
  assert.ok(shifted.failureSeverity > 0.99)
  assert.ok(overrev(createDrive(course)).failures)
  const abused = createDrive(course)
  abused.failurePlan = bit.puff
  overrev(abused)
  assert.ok(abused.engineFailed)
  assert.ok(Math.abs(abused.failureSeverity - 0.1) < 1e-9)
  assert.equal(abused.throttle, 0)
  assert.equal(abused.limiterCut, false)
  assert.equal(abused.failureAge, 0)
  stepDrive(course, abused, gas, tickSeconds)
  assert.equal(abused.failureAge, tickSeconds)
})

test('the same seed repeats a failure and other seeds vary it', () => {
  const [a, b] = [9, 9].map(seed => moneyShift(rolling(220, seed)))
  for (const key of ['failures', 'failureSeed', 'rng', 'failureAge']) assert.equal(a[key], b[key])
  assert.equal(a.seed, 9)
  assert.notEqual(moneyShift(rolling(220, 10)).failureSeed, a.failureSeed)
  const masks = new Set()
  for (let seed = 1; seed <= 50; seed++) masks.add(drawFailure({ rng: seed, cylinders: 4 }, 0.5))
  assert.ok(masks.size >= 2)
})

test('a gear forced past twice the maximum revs blows even a dying engine, once', () => {
  for (const plan of [bit.smokeScreen, bit.geyser])
    for (let seed = 1; seed <= 100; seed++) {
      const car = rolling(200, seed)
      blowEngine(car, plan, 0.3)
      for (let i = 0; i < 24; i++) stepDrive(course, car, coast, tickSeconds)
      assert.equal(car.engineFailed, false)
      const { failureSeed } = car
      moneyShift(car)
      for (let i = 0; i < 20 && car.failureSeed === failureSeed; i++) stepDrive(course, car, coast, tickSeconds)
      assert.notEqual(car.failureSeed, failureSeed)
      assert.ok(car.failureSeverity >= 0.95 && car.engineFailed && headliners(car.failures) >= 3)
      const { rng } = car
      for (let i = 0; i < 240; i++) stepDrive(course, car, coast, tickSeconds)
      assert.equal(car.rng, rng)
    }
})

test('an armed failure replaces one draw', () => {
  const car = createDrive(course)
  car.failurePlan = bit.backfireBlast
  overrev(car)
  assert.equal(car.failures, bit.backfireBlast)
  assert.equal(car.failurePlan, 0)
})

test('the failure state is flat numbers that survive a shallow copy', () => {
  const car = createDrive(course, undefined, 5)
  const copy = { ...car }
  for (const key of [
    'seed',
    'rng',
    'failures',
    'failureSeverity',
    'failureSeed',
    'failureAge',
    'failurePlan',
    'combos',
    'comboPlan',
    'cylinders',
  ]) {
    assert.equal(typeof car[key], 'number')
    assert.equal(copy[key], car[key])
  }
  assert.equal(car.cylinders, 4)
})
