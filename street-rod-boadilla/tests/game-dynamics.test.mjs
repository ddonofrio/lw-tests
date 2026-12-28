import test from 'node:test'
import assert from 'node:assert/strict'
import { createDrive, requestShift, lockedRpm } from '../src/game/course.ts'
import { straight, driveTicks, throttle, brake, rolling, coast, dt } from './game-dynamics-fixtures.mjs'
import { surfaceNumber } from '../src/game/surfaces.ts'
import { bit } from '../src/game/failure.ts'

test('reverse propels the car backwards, reverses the steering response and rolls the wheels', () => {
  for (const steer of [-1, 1]) {
    const car = createDrive(straight)
    const start = car.point[0]
    requestShift(car, -1)
    driveTicks(car, 120)
    assert.ok(car.point[0] < start - 1 && car.vx < -3 && car.forwardSpeed < -3)
    assert.ok(car.speed * 3.6 < 20, 'reverse allows small corrections on a keyboard')
    assert.ok(car.speed > 0 && car.rpm > 900 && lockedRpm(car.forwardSpeed, -1) > 0)
    assert.ok(car.wheels.every(wheel => wheel.spin > 0))
    assert.equal(car.startedAt, undefined)
    driveTicks(car, 36, { ...throttle, steer })
    assert.ok(car.heading * steer < -0.15 && car.point[1] * steer > 0)
    driveTicks(car, 240, brake)
    assert.equal(car.speed, 0)
  }
})

test('the short reverse gear reaches its own limiter on a long straight', () => {
  const car = createDrive(straight)
  requestShift(car, -1)
  let peak = 0
  for (let i = 0; i < 360; i++) {
    driveTicks(car, 1)
    peak = Math.max(peak, car.speed * 3.6)
  }
  assert.ok(peak > 38 && peak < 42)
  assert.ok(car.limiterExposure > 0 && car.damage === 0)
  assert.ok(car.point[0] < -20 && car.vx < 0 && car.forwardSpeed < 0)
})

test('direction changes are locked out at speed, including in neutral and with the clutch open', () => {
  const car = rolling(50, 2)
  requestShift(car, -1)
  assert.equal(car.gear, 2)
  driveTicks(car, 240, brake)
  requestShift(car, -1)
  driveTicks(car, 96)
  const speed = car.speed
  for (const clutch of [true, false]) {
    if (!clutch) requestShift(car, 0)
    requestShift(car, 1)
    assert.equal(car.gear, clutch ? -1 : 0)
    const before = car.point[0]
    driveTicks(car, 36, { ...coast, clutch })
    assert.ok(car.point[0] < before && car.vx < -speed * 0.9)
    assert.equal(car.clutch, 0)
  }
  driveTicks(car, 120, brake)
  requestShift(car, 1)
  driveTicks(car, 120)
  assert.ok(car.vx > 0)
})

test('a loaded tall gear bogs and pulses under throttle, then recovers on downshift', () => {
  function sample(car) {
    const rpm = [],
      acceleration = []
    for (let i = 0; i < 80; i++) {
      const speed = car.speed
      driveTicks(car, 1)
      rpm.push(car.rpm)
      acceleration.push((car.speed - speed) / dt)
    }
    return { rpm, acceleration }
  }
  for (const kmh of [0, 40]) {
    const car = rolling(kmh, 5)
    car.rpm = Math.max(900, car.rpm)
    driveTicks(car, 60)
    const { rpm, acceleration } = sample(car)
    assert.ok(Math.max(...rpm) < 1800)
    assert.ok(Math.max(...rpm) - Math.min(...rpm) > 150)
    assert.ok(Math.max(...acceleration) - Math.min(...acceleration) > 0.5)
    assert.ok(Math.min(...acceleration) < 0 && Math.max(...acceleration) > 0)
    assert.ok(car.speed * 3.6 < kmh + 4)
    requestShift(car, 1)
    driveTicks(car, 60)
    assert.ok(car.rpm > 2300 && car.speed * 3.6 > kmh + 6)
    assert.equal(car.damage, 0)
  }
})

test('spare revs at the start pull harder than a start from idle', () => {
  const [idle, revved] = [900, 7000].map(rpm => {
    const car = rolling(0, 1)
    car.rpm = rpm
    driveTicks(car, 24)
    return car
  })
  assert.ok(revved.speed > idle.speed * 1.8)
  assert.ok(revved.rpm > 5500, 'the clutch keeps slipping through the launch')
  assert.ok(revved.wheels[0].slip > 0.2 && idle.wheels[0].slip < 0.05, 'only spare revs spin the driven wheels')
  assert.ok(idle.rpm > 2500, 'the engine still flares from idle')
})

test('a change at crawling speed brakes the old direction before powering the new one', () => {
  for (const sign of [-1, 1]) {
    const car = createDrive(straight)
    car.speed = 0.4
    car.forwardSpeed = sign * car.speed
    requestShift(car, -sign)
    assert.equal(car.gear, -sign)
    driveTicks(car, 1)
    assert.ok(car.vx * sign > 0)
    for (let i = 0; i < 120 && car.speed > 0; i++) {
      driveTicks(car, 1)
      assert.ok(car.vx * sign >= 0)
    }
    assert.equal(car.speed, 0)
    driveTicks(car, 48)
    assert.ok(car.vx * sign < 0)
  }
})

test('a loaded fifth locks to the wheel speed below 3000 RPM and releasing the clutch takes time', () => {
  const car = rolling(72)
  driveTicks(car, 120)
  assert.ok(Math.abs(car.rpm - lockedRpm(car.forwardSpeed, 5)) < 20)
  driveTicks(car, 30, { ...throttle, clutch: true })
  const revs = car.rpm
  driveTicks(car, 1)
  assert.ok(car.clutch < 0.25 && car.rpm > revs - 200)
  driveTicks(car, 48)
  assert.equal(car.clutch, 1)
  assert.ok(Math.abs(car.rpm - lockedRpm(car.forwardSpeed, 5)) < 20)
})

test('a new run free-revs in neutral without moving until first gear engages', () => {
  const car = createDrive(straight, x => -0.05 * x)
  const start = car.point
  assert.equal(car.gear, 0)
  assert.equal(car.rpm, 900)
  driveTicks(car, 60)
  assert.ok(car.rpm > 5000 && car.throttle > 0)
  for (let i = 0; i < 60 && !car.limiterCut; i++) driveTicks(car, 1)
  assert.ok(car.limiterCut)
  assert.equal(car.clutch, 0)
  assert.equal(car.speed, 0)
  assert.deepEqual(car.point, start)
  assert.equal(car.startedAt, undefined)
  assert.ok(car.wheels.every(w => w.spin === 0))
  driveTicks(car, 180, coast)
  assert.equal(car.rpm, 900)
  assert.equal(car.damage, 0)
  requestShift(car, 1)
  driveTicks(car, 180)
  assert.ok(car.speed > 5 && car.clutch > 0)
  assert.ok(car.startedAt > 0)
})

test('selecting neutral disconnects the engine while coasting, steering and braking', () => {
  const car = rolling(160)
  requestShift(car, 2)
  requestShift(car, 0)
  assert.equal(lockedRpm(car.speed, 0), 0)
  driveTicks(car, 120, { ...coast, steer: 1 })
  assert.equal(car.rpm, 900)
  assert.equal(car.damage, 0)
  assert.equal(car.clutch, 0)
  assert.ok(car.heading > 0 && car.speed > 0 && car.speed < 160 / 3.6)
  driveTicks(car, 600, brake)
  assert.equal(car.speed, 0)
})

test('a car left to roll in neutral stops soon, and revving the engine does not carry it further', () => {
  const rollOut = pedals => {
    const car = rolling(30, 0)
    let ticks = 0
    // Short blips keep the engine clear of the damage that sustained revs do.
    while (car.speed && ticks < 60 / dt) driveTicks(car, 1, pedals(ticks++))
    assert.ok(!car.engineFailed)
    return { time: ticks * dt, distance: car.point[0] }
  }
  const quiet = rollOut(() => coast),
    revved = rollOut(tick => (tick % 120 < 30 ? throttle : coast))
  assert.ok(quiet.time > 30 && quiet.time < 40, `${quiet.time} s from 30 km/h`)
  assert.deepEqual(revved, quiet)
})

test('a rolling car gains resistance only below 29 km/h and off the brake, in proportion to its surface', () => {
  const lost = (kmh, gear, input, surface = 'asphalt') => {
    const car = rolling(kmh, gear)
    car.shiftTime = 0.16
    for (const wheel of car.wheels) wheel.surface = surfaceNumber[surface]
    const { speed } = car
    driveTicks(car, 1, input)
    return (speed - car.speed) / dt
  }
  const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} is not ${expected}`)
  const before = kmh => 0.015 * 9.81 + (0.47 * (kmh / 3.6) ** 2) / 1100
  for (const kmh of [29, 40, 90, 200]) for (const input of [coast, throttle]) near(lost(kmh, 0, input), before(kmh))
  for (const input of [coast, throttle]) {
    near(lost(14.4, 0, input), before(14.4) + 0.09)
    near(lost(3.6, 0, input), before(3.6) + 0.1575)
  }
  near(lost(14.4, 0, coast, 'grass') - lost(14.4, 0, coast), 6 * (0.015 * 9.81 + 0.09))
  // In gear the throttle ends it, here before the clutch bites and the engine pulls.
  near(lost(14.4, 1, throttle), before(14.4))
  // Under the brake only the air tells two speeds on either side of the limit apart.
  near(lost(40, 0, brake) - lost(14.4, 0, brake), before(40) - before(14.4))
})

test('holding the lever frees the engine until release, even without changing gear', () => {
  const car = createDrive(straight)
  requestShift(car, 1)
  driveTicks(car, 120, { ...throttle, clutch: true })
  assert.equal(car.gear, 1)
  assert.equal(car.clutch, 0)
  assert.equal(car.speed, 0)
  assert.ok(car.rpm > 7300)
  driveTicks(car, 60)
  assert.ok(car.speed > 0 && car.clutch > 0)
  assert.equal(car.damage, 0)
  assert.equal(car.limiterExposure, 0)
})

test('the limiter allows a brief burst but sustained revs can destroy an uncoupled engine', () => {
  for (const clutch of [false, true]) {
    const car = createDrive(straight)
    car.failurePlan = bit.puff
    if (clutch) requestShift(car, 1)
    const input = { ...throttle, clutch }
    driveTicks(car, 210, input)
    assert.ok(car.limiterExposure > 0.8)
    assert.equal(car.damage, 0)
    driveTicks(car, 120, input)
    assert.ok(car.damage > 0 && !car.engineFailed)
    driveTicks(car, 1200, input)
    assert.ok(car.engineFailed && car.damage === 1)
    assert.equal(car.rpm, 0)
    requestShift(car, 1)
    driveTicks(car, 120)
    assert.equal(car.speed, 0)
  }
})

test('timely shifts deliver 220 km/h in fifth and sustain real travel without damage', () => {
  const car = createDrive(straight)
  requestShift(car, 1)
  const start = car.point[0]
  for (const [kmh, min, max] of [
    [60, 1.4, 2],
    [100, 3, 4],
    [160, 6, 8],
    [219.5, 0, 14],
  ]) {
    while (car.speed * 3.6 < kmh && car.activeTime < max) {
      if (car.rpm >= 7400 && car.gear < 5 && !car.shiftTime) requestShift(car, car.gear + 1)
      driveTicks(car, 1)
    }
    assert.ok(car.activeTime >= min && car.activeTime <= max && car.speed * 3.6 >= kmh)
  }
  assert.equal(car.gear, 5)
  assert.ok(car.point[0] - start < 560)
  const cruise = car.point[0]
  for (let i = 1; i <= 1200; ++i) {
    driveTicks(car, 1)
    assert.ok(Math.abs(car.speed * 3.6 - 220) <= 0.5)
    if (i === 600) assert.ok(Math.abs(car.point[0] - cruise - 305.56) < 1)
  }
  assert.equal(car.damage, 0)
  assert.equal(car.skid, 0)
  assert.ok(Math.abs(car.rpm - 7178) < 1)
})

test('shifting disengages the clutch and drops RPM without removing momentum', () => {
  const car = rolling(92, 2)
  requestShift(car, 3)
  assert.equal(car.gear, 3)
  driveTicks(car, 6)
  assert.equal(car.clutch, 0)
  assert.ok(car.speed > 91 / 3.6)
  driveTicks(car, 20)
  assert.ok(car.rpm > 5200 && car.rpm < 5600)
  assert.equal(car.clutch, 1)
})

test('a short limiter touch is harmless, sustained abuse permanently disables only this engine', () => {
  const car = createDrive(straight)
  car.failurePlan = bit.puff
  requestShift(car, 1)
  for (let i = 0; i < 300 && !car.limiterCut; i++) driveTicks(car, 1)
  assert.ok(car.limiterCut)
  const cut = car.activeTime
  driveTicks(car, 120)
  const clean = { ...car, wheels: car.wheels.map(wheel => ({ ...wheel })) }
  requestShift(clean, 2)
  driveTicks(clean, 120)
  assert.equal(clean.damage, 0)
  assert.equal(clean.limiterExposure, 0)
  for (let i = 0; i < 1200 && !car.engineFailed; i++) driveTicks(car, 1)
  assert.ok(car.engineFailed && car.damage === 1)
  assert.equal(car.failureCause, 'limiter')
  assert.ok(car.activeTime - cut > 9 && car.activeTime - cut < 11)
  const speed = car.speed
  requestShift(car, 3)
  driveTicks(car, 240, { ...throttle, steer: -1 })
  assert.ok(car.speed > 0 && car.speed < speed && car.heading < 0)
  assert.equal(car.rpm, 0)
  driveTicks(car, 300, brake)
  assert.equal(car.speed, 0)
  assert.equal(createDrive(straight).damage, 0)
})

test('forecasting does no harm and one mechanical hit is applied at clutch bite', () => {
  for (const [kmh, gear, rpm, damage] of [
    [120, 3, 6948, 0],
    [160, 3, 9263, 0.51],
    [140, 2, 11285, 1],
  ]) {
    const car = rolling(kmh)
    car.failurePlan = bit.puff
    assert.ok(Math.abs(lockedRpm(car.speed, gear) - rpm) < 3)
    assert.equal(car.damage, 0)
    requestShift(car, gear)
    driveTicks(car, 7, coast)
    assert.equal(car.damage, 0)
    driveTicks(car, 1, coast)
    assert.ok(Math.abs(car.damage - damage) < 0.02)
    assert.equal(car.engineFailed, damage === 1)
    assert.equal(car.failureCause, damage === 1 ? 'forced' : undefined)
    assert.ok(car.speed * 3.6 > kmh - 1)
    requestShift(car, gear)
    driveTicks(car, 12, coast)
    assert.ok(Math.abs(car.damage - damage) < 0.04)
  }
})
