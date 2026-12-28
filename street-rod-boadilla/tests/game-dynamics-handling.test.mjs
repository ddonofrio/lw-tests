import test from 'node:test'
import assert from 'node:assert/strict'
import {
  rolling,
  driveTicks,
  coast,
  dt,
  combinations,
  bridge,
  surface,
  tiles,
  json,
  onMap,
  throttle,
  straight,
  ground,
} from './game-dynamics-fixtures.mjs'
import { blowEngine, requestShift, createCourse, lockedRpm, stepDrive } from '../src/game/course.ts'
import { bit, broadsideThrow, failureMoment } from '../src/game/failure.ts'
import { bridgeCoordinates } from '../src/editor/corridor-profile.ts'
import { createDrivingGround } from '../src/game/ground.ts'
import { createTrack } from '../src/track.ts'

test('folded front wheels drop the nose, hop briefly and settle', () => {
  const still = rolling(0, 0),
    rears = still.wheels.slice(2).map(w => w.offset)
  blowEngine(still, bit.bonnetBlast, 0.8)
  driveTicks(still, 240, coast)
  assert.equal(still.frontDrop, 0.113)
  const down = Math.atan(0.113 / 2.44)
  assert.ok(Math.abs(Math.abs(still.pitch) - down) < 0.2 * down, `${still.pitch}`)
  // An ejected engine pushes the nose down too, so it gives the sign.
  const pushed = rolling(0, 0)
  blowEngine(pushed, bit.engineEject, 0.8)
  driveTicks(pushed, 6, coast)
  assert.equal(Math.sign(still.pitch), Math.sign(pushed.pitch))
  still.wheels.slice(2).forEach((w, i) => assert.ok(Math.abs(w.offset - rears[i]) < 0.01))
  for (let seed = 1; seed <= 50; seed++) {
    const car = rolling(100)
    car.rng = seed
    blowEngine(car, bit.bonnetBlast, 0.8)
    let airborne = 0
    for (let i = 0; i < 240; i++) {
      driveTicks(car, 1, coast)
      airborne += car.airborne ? dt : 0
    }
    assert.ok(airborne < 0.5, `${airborne} s in the air`)
    assert.ok(!car.airborne && Math.abs(car.verticalSpeed) < 0.1 && Math.abs(car.pitchRate) < 0.1)
  }
})

test('folded front wheels drag, hardly steer and scrub the road', () => {
  function broken(mask, input) {
    const car = rolling(100)
    blowEngine(car, mask, 0.8)
    requestShift(car, 0)
    driveTicks(car, 120, coast)
    const { speed, heading } = car
    driveTicks(car, 60, input)
    return { car, slowed: (speed - car.speed) * 2, turned: Math.abs(car.heading - heading) }
  }
  const folded = broken(bit.bonnetBlast, coast),
    dead = broken(bit.puff, coast)
  const extra = folded.slowed - dead.slowed
  assert.ok(extra > 2.5 && extra < 5, `${extra}`)
  const [skidFront, , rear] = folded.car.wheels.map(w => w.skid)
  assert.ok(skidFront >= 0.7 && rear === 0)
  const steer = { ...coast, steer: 1 }
  assert.ok(broken(bit.bonnetBlast, steer).turned < 0.4 * broken(bit.puff, steer).turned)
})

test('the leaving engine pushes the car down and back at its moment', () => {
  for (const [mask, moment] of [
    [bit.engineEject, 0],
    [bit.engineEject | bit.bonnetBlast, 0.15],
  ]) {
    const car = rolling(100)
    blowEngine(car, mask, 0.8)
    let speed = car.speed,
      dropped = []
    for (let i = 0; i < 60; i++) {
      driveTicks(car, 1, coast)
      if (speed - car.speed > 1.4) dropped.push(car.failureAge)
      speed = car.speed
    }
    assert.equal(dropped.length, 1)
    assert.ok(Math.abs(dropped[0] - moment) <= 1.5 * dt, `${dropped[0]}`)
  }
})

test('the broadside throws the car sideways to its seeded side and lets it straighten', () => {
  for (let seed = 1; seed <= 100; seed++) {
    const car = rolling(140)
    car.rng = seed
    blowEngine(car, bit.broadside, 0.8)
    const { side, seconds } = broadsideThrow(car.failureSeed)
    let peak = 0,
      reached = Infinity
    const scrubbed = car.wheels.map(() => 0)
    for (let i = 0; i < 120 * 4; i++) {
      driveTicks(car, 1, coast)
      if (side * car.sideslip > 0.9) reached = Math.min(reached, i * dt)
      if (i * dt < seconds) peak = Math.max(peak, side * car.sideslip)
      assert.ok(Math.abs(car.sideslip) < 1.45, `seed ${seed}: ${car.sideslip}`)
      assert.ok([car.bodyY, car.pitch, car.roll, car.speed, car.heading, car.yawRate, ...car.point].every(Number.isFinite))
      car.wheels.forEach((w, n) => {
        scrubbed[n] = Math.max(scrubbed[n], w.skid)
      })
    }
    assert.ok(reached < 1.2 && peak > 0.9, `seed ${seed}: ${peak} at ${reached}`)
    assert.ok(scrubbed.every(skid => skid > 0.5))
    assert.ok(Math.abs(car.sideslip) < 0.1 || car.speed < 0.1)
  }
})

test('the clutch frees the wheels of the broadside but does not cancel the slide', () => {
  const car = rolling(140)
  blowEngine(car, bit.broadside, 0.8)
  driveTicks(car, 90, { ...coast, clutch: true })
  assert.equal(car.seized, false)
  assert.ok(Math.abs(car.sideslip) > 0.6)
  const slow = rolling(8, 1)
  blowEngine(slow, bit.broadside, 0.8)
  driveTicks(slow, 60, coast)
  assert.ok(Math.abs(slow.sideslip) < 0.02)
})

test('the tank blast kicks the tail up at its moment and the car lands on its wheels', () => {
  for (const kmh of [0, 100, 220])
    for (let seed = 1; seed <= 50; seed++) {
      const car = rolling(kmh, kmh ? 5 : 1)
      const rest = car.bodyY
      car.rng = seed
      blowEngine(car, bit.tankBlast, 0.9)
      const moment = failureMoment(car.failures, car.failureSeed, 'tankBlast')
      driveTicks(car, Math.floor(moment / dt) - 1, coast)
      assert.ok(Math.abs(car.verticalSpeed) < 0.5 && !car.airborne)
      const before = car.pitch
      driveTicks(car, 24, coast)
      assert.ok(car.airborne && car.pitch < before - 0.05, `${before} to ${car.pitch}`)
      driveTicks(car, 480, coast)
      assert.ok(!car.airborne && car.landingCount >= 1)
      assert.ok(Math.abs(car.pitch) < 0.2 && Math.abs(car.roll) < 0.2 && Math.abs(car.bodyY - rest) < 0.1)
    }
})

test('the slide reaches its angle before the Hollywood blast lifts the car', () => {
  for (let seed = 1; seed <= 50; seed++) {
    const car = rolling(140)
    car.rng = seed
    blowEngine(car, bit.hollywood | bit.broadside, 0.8)
    let peak = 0
    for (let i = 0; i < 1.2 / dt; i++) {
      driveTicks(car, 1, coast)
      peak = Math.max(peak, Math.abs(car.sideslip))
    }
    assert.ok(peak > 0.9, `seed ${seed}: ${peak}`)
  }
})

for (const [size, seeds] of [
  [4, 20],
  [5, 20],
  [6, 50],
])
  test(`any ${size} rare failures at once stay finite and end on the wheels`, () => {
    for (const mask of combinations(size))
      for (const kmh of [60, 140, 220])
        for (let seed = 1; seed <= seeds; seed++) {
          const car = rolling(kmh)
          car.rng = seed
          blowEngine(car, mask, 1)
          for (let i = 0; i < 1200; i++) {
            driveTicks(car, 1, coast)
            assert.ok(Math.abs(car.sideslip) < 1.5, `${mask}, ${kmh} km/h, seed ${seed}: ${car.sideslip}`)
            assert.ok([car.bodyY, car.pitch, car.roll, car.speed, car.heading, car.yawRate, ...car.point].every(Number.isFinite))
          }
          assert.ok(!car.airborne && Math.abs(car.pitch) < 0.2 && Math.abs(car.roll) < 0.2)
          assert.ok(car.speed < 0.1 || Math.abs(car.sideslip) < 0.1)
        }
  })

test('the same seed and input repeat a whole failure, field by field', () => {
  const [one, other] = [7, 7].map(seed => {
    const car = rolling(220)
    car.rng = car.seed = seed
    requestShift(car, 1)
    driveTicks(car, 1200, { ...coast, steer: 0.3 })
    return car
  })
  assert.ok(one.failures)
  const plain = ({ ground: _, ...state }) => JSON.stringify(state)
  assert.equal(plain(one), plain(other))
})

test('oil from a thrown rod loosens the tail under steering until it wears off', () => {
  function slip(mask, wait, steer = 1) {
    const car = rolling(80)
    blowEngine(car, mask, 0.5)
    requestShift(car, 0)
    driveTicks(car, wait, coast)
    car.speed = 80 / 3.6
    driveTicks(car, 60, { ...coast, steer })
    return car
  }
  const oiled = slip(bit.rodThrow, 12),
    dry = slip(bit.puff, 12)
  assert.ok(Math.abs(oiled.sideslip) > 1.5 * Math.abs(dry.sideslip), `${oiled.sideslip} against ${dry.sideslip}`)
  assert.equal(slip(bit.rodThrow, 12, 0).heading, 0)
  const worn = slip(bit.rodThrow, 120 * 5),
    plain = slip(bit.puff, 120 * 5)
  assert.ok(Math.abs(worn.sideslip - plain.sideslip) < 1e-3)
})

test('gate timing follows the path of a sliding, airborne car after engine failure', () => {
  const car = rolling(100)
  car.bodyY += 1
  driveTicks(car, 3, coast)
  car.heading = 0.35
  car.sideslip = -0.35
  car.engineFailed = true
  car.startedAt = 0
  car.point = [4999.9, 5.499]
  const time = car.activeTime
  driveTicks(car, 1, coast)
  assert.ok(car.airborne && car.finishedAt > time && car.finishedAt < time + dt)
  assert.deepEqual(car.point, [5000, 5.499])
  assert.equal(car.speed, 0)
})

test('deck hits are cached once and stream or missed hits use the corrected surface', () => {
  const deck = bridgeCoordinates(bridge)
  const center = deck.point(deck.length / 2)
  const base = surface(...center)
  let rays = 0
  const cached = createDrivingGround(surface, tiles, bridge, (x, z) => {
    rays++
    return surface(x, z) + 0.08
  })
  const initial = rays
  assert.ok(initial > 0)
  for (let i = 0; i < 10; ++i) assert.ok(Math.abs(cached(...center) - base - 0.08) < 0.001)
  assert.equal(rays, initial)
  for (const bad of [base - 3, base + 5, NaN]) {
    const fallback = createDrivingGround(surface, tiles, bridge, () => bad)
    assert.equal(fallback(...center), base)
  }
})

test('one right turn under power clears the tight approach to the first Track 1 roundabout', () => {
  const track = createTrack(json('public/tracks/track-1-v1-draft.json'))
  const course = createCourse(track)
  const leg = track.legs[0]
  const { point, direction } = leg.sample(300)
  const car = onMap(point, direction, 60)
  car.gear = 2
  car.rpm = lockedRpm(car.speed, car.gear)
  const entry = car.heading
  let distance = 300
  // Hold right for 1.1 seconds and release. The route is only a measuring stick.
  for (let i = 0; i < 270; ++i) {
    distance += stepDrive(course, car, { ...throttle, steer: i < 132 ? 1 : 0 }, dt)
    const {
      point: [x, z],
    } = leg.sample(distance)
    assert.ok(Math.hypot(car.point[0] - x, car.point[1] - z) < 2)
  }
  assert.ok(distance > 340 && car.speed * 3.6 > 80)
  assert.ok(Math.abs(((car.heading - entry) * 180) / Math.PI - 72) < 6)
})

test('the first mapped crest launches the car at speed and stays planted at 30 km/h', () => {
  const track = createTrack(json('public/tracks/track-1-v1-draft.json'))
  const { point, direction } = track.legs[0].sample(245)
  for (const kmh of [30, 140, 160]) {
    const car = onMap(point, direction, kmh)
    let flight = 0,
      gap = 0,
      distance = 0
    // The following crest begins a second launch about 59 m from this start.
    for (let i = 0; i < 1500 && distance < 55; i++) {
      distance += stepDrive(straight, car, kmh === 30 && car.speed < 8 ? throttle : coast, dt)
      flight = Math.max(flight, car.flightTime)
      gap = Math.max(gap, car.bodyY - ground(...car.point))
    }
    assert.ok(distance >= 55)
    if (kmh === 30) assert.equal(flight, 0)
    else {
      assert.ok(flight >= 0.12 && gap > 0.15)
      assert.equal(car.landingCount, 1)
      assert.ok(!car.airborne)
    }
  }
})

test('crossing the Nacedero deck and its approaches in either lane avoids a seam jump', () => {
  const deck = bridgeCoordinates(bridge)
  const direction = deck.point(1).map((p, i) => p - bridge.start[i])
  for (const offset of [-1.5, 0, 1.5]) {
    for (const kmh of [60, 100]) {
      const car = onMap(deck.point(-34, offset), direction, kmh)
      let distance = 0
      for (let i = 0; i < 1000 && distance < 82; i++) {
        distance += stepDrive(straight, car, coast, dt)
        const { distance: along } = deck.project(...car.point)
        if (along >= 0 && along <= deck.length) assert.ok(Math.abs(car.bodyY - deck.deck(along) - 0.075) < 0.16)
      }
      assert.ok(distance >= 82)
      assert.equal(car.landingCount, 0)
    }
  }
})

test('bad heights and missing tiles preserve finite poses and free horizontal motion', () => {
  const sample = createDrivingGround(() => 100, ['-1_0'], bridge)
  assert.ok(Number.isNaN(sample(2, 0)) && Number.isNaN(sample(5000, 0)))
  const car = rolling(100, 5, straight, x => (x < 0 ? 100 : x < 2 ? -50 : x < 10 ? NaN : x < 11 ? 500 : 100))
  driveTicks(car, 120, coast)
  assert.ok(car.point[0] > 20 && car.point[1] === 0)
  assert.ok(Math.abs(car.bodyY - 100) < 0.05)
  assert.equal(car.landingCount, 0)
})
