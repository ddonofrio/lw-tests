import test from 'node:test'
import assert from 'node:assert/strict'
import { rolling, driveTicks, coast, dt, straight, brake, throttle, seized, deceleration, dying } from './game-dynamics-fixtures.mjs'
import { bit, engineLife } from '../src/game/failure.ts'
import { requestShift, createDrive, blowEngine, lockedRpm } from '../src/game/course.ts'
import { comboBit, silence } from '../src/game/combos.ts'

test('a bad shift keeps its cause through a delayed shutdown and the false-alarm combo', () => {
  const delayed = rolling(140)
  delayed.failurePlan = bit.geyser
  requestShift(delayed, 2)
  driveTicks(delayed, 8, coast)
  assert.equal(delayed.failures, bit.geyser)
  assert.equal(delayed.engineFailed, false)
  assert.equal(delayed.failureCause, 'forced')
  driveTicks(delayed, 190, coast)
  assert.equal(delayed.engineFailed, true)
  assert.equal(delayed.failureCause, 'forced')

  const alarm = rolling(180)
  alarm.failurePlan = bit.hollywood
  alarm.comboPlan = comboBit.falseAlarm
  requestShift(alarm, 1)
  driveTicks(alarm, 8, coast)
  assert.equal(alarm.engineFailed, true)
  assert.equal(alarm.held, bit.hollywood)
  assert.equal(alarm.failureCause, 'forced')
  driveTicks(alarm, Math.ceil(silence / dt) + 1, coast)
  assert.equal(alarm.held, 0)
  assert.ok(alarm.failures & bit.hollywood)
  assert.equal(alarm.failureCause, 'forced')

  const staged = createDrive(straight)
  blowEngine(staged, bit.hollywood, 0.8)
  assert.equal(staged.engineFailed, true)
  assert.equal(staged.failureCause, undefined)
})

test('braking wins over throttle and stops without reverse or creep', () => {
  for (const [kmh, min, max] of [
    [100, 25, 32],
    [200, 95, 120],
  ]) {
    const car = rolling(kmh)
    const start = car.point[0]
    driveTicks(car, 600, brake)
    assert.equal(car.speed, 0)
    assert.ok(car.point[0] - start >= min && car.point[0] - start <= max)
    const stopped = car.point
    driveTicks(car, 60, brake)
    assert.deepEqual(car.point, stopped)
  }
})

test('full throttle still turns the path tightly, with a wider radius at speed', () => {
  for (const steer of [-1, 1]) {
    for (const [kmh, gear, min, max] of [
      [60, 2, 12, 21],
      [90, 3, 25, 40],
      [160, 4, 80, 125],
    ]) {
      const car = rolling(kmh, gear)
      const start = car.point[0]
      driveTicks(car, 120, { ...throttle, steer })
      const [x, z] = car.point
      const radius = ((x - start) ** 2 + z ** 2) / (2 * z * steer)
      assert.ok(radius > min && radius < max, `${kmh} km/h turned with radius ${radius} m`)
      assert.ok((car.heading + car.sideslip) * steer > (18 * Math.PI) / 180)
      assert.ok(car.speed * 3.6 > kmh - 10)
      const heading = car.heading
      driveTicks(car, 72)
      assert.ok(Math.abs(car.heading - heading) < 0.24)
      assert.ok(Math.abs(car.sideslip) < 0.03)
    }
  }
})

test('the handbrake locks the rear wheels and rotates into a recoverable slide on either side', () => {
  for (const steer of [-1, 1]) {
    const normal = rolling(80, 2),
      sliding = rolling(80, 2),
      foot = rolling(80, 2)
    driveTicks(normal, 72, { ...throttle, steer })
    driveTicks(sliding, 72, { ...throttle, steer, handbrake: true })
    driveTicks(foot, 72, { ...brake, steer })
    assert.ok(sliding.speed < normal.speed && sliding.speed > foot.speed)
    assert.ok((sliding.heading - normal.heading) * steer > 0.35)
    assert.ok(sliding.sideslip * -steer > 0.32 && Math.abs(sliding.sideslip) < 0.65)
    assert.ok(Math.abs(foot.sideslip) < Math.abs(sliding.sideslip))
    assert.ok(sliding.wheels.every(w => (w.ahead > 0 ? Math.abs(w.slip) < 0.2 : w.slip < -0.8)))
    assert.ok(sliding.skid > 0.8)
    const exitSpeed = sliding.speed
    driveTicks(sliding, 18, { ...throttle, steer: -steer })
    driveTicks(sliding, 66)
    assert.ok(sliding.heading * steer > 0.2 && Math.abs(sliding.sideslip) < 0.04)
    assert.ok(sliding.speed > exitSpeed && sliding.skid === 0)
  }
  const straight = rolling(80, 2)
  driveTicks(straight, 120, { ...coast, handbrake: true })
  assert.equal(straight.heading, 0)
  assert.ok(straight.speed * 3.6 < 65 && straight.speed * 3.6 > 40)
})

test('a high-speed slide settles without a sudden change in travel direction on release', () => {
  const car = rolling(220)
  driveTicks(car, 120, { ...throttle, steer: 1, handbrake: true })
  assert.ok(car.sideslip < -0.35 && car.heading < 1)
  for (let i = 0; i < 72; i++) {
    const direction = car.heading + car.sideslip
    driveTicks(car, 1)
    const turn = car.heading + car.sideslip - direction
    assert.ok(Math.abs(turn) < 0.006)
  }
  assert.ok(Math.abs(car.sideslip) < 0.03 && car.speed * 3.6 > 165)
})

test('brake steering breaks grip and countersteer recovers on either side', () => {
  for (const steer of [-1, 1]) {
    const car = rolling(90)
    let skid = 0,
      slip = 0
    for (let i = 0; i < 216; i++) {
      driveTicks(car, 1, { throttle: false, brake: i < 42, steer: i < 72 ? steer : i < 96 ? -steer : 0 })
      skid = Math.max(skid, car.skid)
      slip = Math.max(slip, (-steer * car.sideslip * 180) / Math.PI)
    }
    assert.ok(slip > 10 && slip < 25 && skid > 0.5)
    assert.ok(Math.abs(car.sideslip) < (5 * Math.PI) / 180)
    assert.equal(car.skid, 0)
  }
  const car = rolling(180)
  driveTicks(car, 12, { ...coast, steer: 1 })
  driveTicks(car, 144, coast)
  assert.ok(Math.abs(car.sideslip) < (5 * Math.PI) / 180)
})

test('a single-wheel bump compresses that spring and a one-metre fall gives one damped touchdown', () => {
  let bump = 0
  const car = createDrive(straight, (x, z) => (x > -4 && z < 0 ? bump : 0))
  driveTicks(car, 120, coast)
  assert.ok(car.wheels.every(w => w.contact && Math.abs(w.offset) < 0.01))
  bump = 0.06
  // The wheel climbs the step over a few ticks, and the spring takes up most of it.
  driveTicks(car, 8, coast)
  assert.ok(car.wheels[0].offset - car.wheels[1].offset > 0.04)
  driveTicks(car, 88, coast)
  assert.ok(Math.abs(car.verticalSpeed) < 0.01)
  bump = 0
  driveTicks(car, 120, coast)
  car.bodyY += 1
  driveTicks(car, 40, coast)
  assert.ok(car.airborne && car.wheels.every(w => !w.contact && w.load === 0))
  assert.ok(car.wheels.every(w => w.spin === 0))
  driveTicks(car, 28, coast)
  assert.equal(car.landingCount, 1)
  assert.ok(Math.abs(car.landingSpeed - 4) < 0.4)
  for (let i = 0; i < 120; i++) {
    driveTicks(car, 1, coast)
    assert.ok(car.wheels.every(w => car.bodyY + w.offset > -0.03))
    assert.ok(car.bodyY < 0.15)
  }
  assert.equal(car.landingCount, 1)
})

test('airborne wheels load the engine until neutral or an open clutch frees it', () => {
  function jump(gear, clutch = false) {
    const car = rolling(90, 5)
    car.bodyY += 6
    driveTicks(car, 1, coast)
    assert.ok(car.airborne)
    if (gear === 0) requestShift(car, gear)
    const start = car.rpm
    let half
    for (let i = 1; i <= 120; i++) {
      const before = car.wheels[0].spin
      driveTicks(car, 1, { ...throttle, clutch })
      if (i === 60) half = car.rpm - start
      if (gear && !clutch) {
        const tyreSpeed = ((before - car.wheels[0].spin) * 0.34) / dt
        assert.ok(Math.abs(lockedRpm(tyreSpeed, gear) - car.rpm) < 0.001)
      }
    }
    assert.ok(car.airborne && car.damage === 0)
    return { car, half, full: car.rpm - start }
  }
  const { car, half, full } = jump(5)
  assert.ok(half > 500 && half < 1300, `gained ${half} RPM in half a second`)
  assert.ok(full > 1000 && full < 2600)
  assert.equal(car.clutch, 1)
  assert.equal(car.limiterExposure, 0)
  for (const free of [jump(0), jump(5, true)]) {
    assert.equal(free.car.clutch, 0)
    assert.ok(Math.abs(free.half - 4500) < 0.01 && free.car.limiterExposure > 0)
    assert.deepEqual(free.car.point, car.point)
    assert.equal(free.car.speed, car.speed)
  }
  driveTicks(car, 42)
  assert.equal(car.landingCount, 1)
  assert.ok(Math.abs(car.rpm - lockedRpm(car.forwardSpeed, car.gear)) < 30)
})

test('a midair downshift, steering and braking cannot affect horizontal travel until contact', () => {
  const car = rolling(140)
  car.failurePlan = bit.puff
  car.bodyY += 1
  driveTicks(car, 1, coast)
  requestShift(car, 2)
  driveTicks(car, 45, { ...brake, steer: 1, handbrake: true })
  assert.ok(car.airborne && car.speed * 3.6 > 138)
  assert.equal(car.damage, 0)
  assert.equal(car.skid, 0)
  assert.equal(car.heading, 0)
  driveTicks(car, 20, coast)
  assert.equal(car.landingCount, 1)
  assert.equal(car.engineFailed, true)
})

test('a seized engine locks the driven wheels until the clutch or neutral frees them', () => {
  const car = seized()
  driveTicks(car, 30, coast)
  assert.equal(car.seized, true)
  for (const { ahead, slip, skid } of car.wheels) {
    if (ahead > 0) assert.ok(slip < -0.8 && skid > 0.8)
    else assert.ok(Math.abs(slip) < 0.05)
  }
  const locked = deceleration(car, 60, coast)
  assert.ok(locked > 6 && locked < 12, `${locked} m/s²`)
  const open = { ...coast, clutch: true }
  driveTicks(car, 30, open)
  assert.equal(car.seized, false)
  assert.equal(car.skid, 0)
  assert.ok(car.wheels.every(({ slip }) => slip > -0.2))
  assert.ok(deceleration(car, 30, open) < 1.5)
  driveTicks(car, 12, coast)
  assert.equal(car.seized, true)
  requestShift(car, 0)
  driveTicks(car, 60, coast)
  assert.equal(car.seized, false)
  assert.equal(car.skid, 0)
})

test('locked front wheels barely steer', () => {
  const turned = [false, true].map(clutch => {
    const car = seized()
    driveTicks(car, 60, { ...coast, steer: 1, clutch })
    return Math.abs(car.heading)
  })
  assert.ok(turned[0] > 0 && turned[0] < turned[1] / 2, `${turned}`)
})

test('a seized car skids straight to a complete stop', () => {
  const car = seized()
  driveTicks(car, 120 * 8, coast)
  assert.equal(car.heading, 0)
  assert.equal(car.speed, 0)
  assert.equal(car.skid, 0)
  const [x] = car.point
  driveTicks(car, 60)
  assert.equal(car.point[0], x)
})

test('a head gasket leaves an engine that fades for seconds, fails only once and then stops', () => {
  const car = dying(bit.smokeScreen)
  const healthy = createDrive(straight)
  for (const each of [car, healthy]) {
    requestShift(each, 1)
    driveTicks(each, 120)
  }
  assert.ok(car.speed > 1 && car.speed < 0.7 * healthy.speed, `${car.speed} of ${healthy.speed}`)
  const { failures, rng } = car
  requestShift(car, 0)
  const life = engineLife(car.failures, car.failureSeed)
  assert.ok(life >= 6 && life <= 10)
  while (!car.engineFailed) {
    assert.ok(car.failureAge < life)
    driveTicks(car, 1)
  }
  assert.ok(car.failureAge >= life && car.failureAge < life + 2 * dt)
  assert.equal(car.failures, failures)
  assert.equal(car.rng, rng)
})

test('a burst radiator stops the engine in 1.5 s, and an outright failure at once', () => {
  const car = dying(bit.geyser)
  driveTicks(car, 178, coast)
  assert.equal(car.engineFailed, false)
  driveTicks(car, 4, coast)
  assert.equal(car.engineFailed, true)
  const mixed = createDrive(straight)
  blowEngine(mixed, bit.smokeScreen | bit.seize, 0.5)
  assert.equal(mixed.engineFailed, true)
})

test('the Hollywood blast throws the car up and it lands on its wheels', () => {
  for (const kmh of [0, 100, 220])
    for (let seed = 1; seed <= 50; seed++) {
      const car = rolling(kmh, kmh ? 5 : 1)
      const rest = car.bodyY
      car.rng = seed
      blowEngine(car, bit.hollywood, 0.9)
      let peak = 0
      driveTicks(car, 24, coast)
      assert.ok(car.airborne)
      for (let i = 0; i < 120 * 4; i++) {
        driveTicks(car, 1, coast)
        peak = Math.max(peak, car.bodyY - rest)
        assert.ok([car.bodyY, car.pitch, car.roll, car.speed, ...car.point].every(Number.isFinite))
      }
      assert.ok(peak > 1.1 && peak < 3.1, `${kmh} km/h, seed ${seed}: ${peak} m`)
      assert.ok(!car.airborne && car.landingCount >= 1)
      assert.ok(Math.abs(car.pitch) < 0.2 && Math.abs(car.roll) < 0.2, `${car.pitch} ${car.roll}`)
      assert.ok(Math.abs(car.bodyY - rest) < 0.1)
    }
})

test('the blast waits for the smaller explosions', () => {
  const car = rolling(100)
  blowEngine(car, bit.hollywood | bit.bonnetBlast, 0.9)
  driveTicks(car, 54, coast)
  assert.ok(!car.airborne && Math.abs(car.verticalSpeed) < 0.5)
  driveTicks(car, 1, coast)
  assert.ok(car.verticalSpeed > 4)
})
