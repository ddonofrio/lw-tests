import test from 'node:test'
import assert from 'node:assert/strict'
import {
  car,
  wallAt,
  post,
  outcome,
  stunt,
  run,
  course,
  picture,
  coast,
  street,
  filmed,
  updateVisibility,
} from './game-finales-fixtures.mjs'
import { createCrashDirector, slowest } from '../src/game/crash-director.ts'
import { tickSeconds, drivingClock } from '../src/game/clock.ts'
import { stepDrive } from '../src/game/course.ts'
import { slowLevels } from '../src/game/sound.ts'
import { angleIds, clearView } from '../src/game/crash-shots.ts'
import { createObstacles } from '../src/game/collision.ts'

test('a crash that ends the race is judged on the tick of the blow', () => {
  for (const [name, drive] of [
    ['square', car([wallAt(8)], 160)],
    ['square', car([post('tree', 8)], 150)],
    ['square', car([post('lamppost', 8)], 150)],
    ['embed', Object.assign(car([wallAt(8)], 160), { crashPlan: outcome('wall', 'embed') })],
    ...['side', 'roof', 'flip', 'teeter'].map(id => ['stunt', stunt(id, 2)]),
  ]) {
    let first
    run(drive, 2, i => {
      if (drive.contactCount && first === undefined) first = drive.wreck.crashes
    })
    assert.equal(first, 1, name)
    assert.equal(drive.wreck.cause, name)
    assert.equal(drive.wreck.crashes, 1, 'one crash is one event')
  }
})

test('a wheel lost at speed and a radiator burst by a wreck count, and the slow ones do not', () => {
  for (const [kmh, crashes] of [
    [120, 1],
    [30, 0],
  ]) {
    const drive = car([], kmh)
    run(drive, 0.1)
    Object.assign(drive.harm.limbs[1], { lost: true })
    drive.harm.lame = true
    run(drive, 0.1)
    assert.equal(drive.wreck.crashes, crashes)
    if (crashes) assert.equal(drive.wreck.cause, 'lostWheel')
  }
  let burst = 0
  for (let seed = 1; seed <= 40; seed++) {
    const drive = run(car([post('bollard', 8)], 150, { seed }), 1.5)
    assert.equal(drive.wreck.cause, drive.harm.steaming ? 'radiator' : undefined, 'a bollard flies and the car drives on')
    burst += drive.wreck.crashes
  }
  assert.ok(burst > 5 && burst < 35)
})

test('the director leaves every other contact alone', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const quiet = [
      ...[4, 14, 32, 90].flatMap(kmh => [
        car([wallAt(6)], kmh, { seed }),
        car([post('tree', 6)], kmh, { seed }),
        car([post('bollard', 6)], kmh, { seed }),
        car([post('sign', 6)], kmh, { seed }),
      ]),
      car([post('sign', 8)], 110, { seed }),
      car([post('youngTree', 8, 0.3)], 100, { seed }),
      Object.assign(car([{ ...wallAt(0), at: [-5, 1.6], to: [400, -14] }], 160, { seed })),
      stunt('hero', seed),
    ]
    for (const drive of quiet) {
      const director = createCrashDirector()
      run(drive, 3, () => assert.equal(director.pace(drive, tickSeconds, false), 1))
      assert.equal(drive.wreck.crashes, 0)
    }
  }
})

test('a crash takes the same ticks with the director and without it', () => {
  for (const make of [
    () => car([wallAt(8)], 160, { seed: 3 }),
    () => stunt('flip', 5),
    () => car([post('lamppost', 8)], 150, { seed: 2 }),
  ]) {
    const results = [false, true].map(on => {
      const drive = make(),
        clock = drivingClock(),
        director = createCrashDirector()
      director.enabled = on
      let ticks = 0,
        now = 0,
        frames = 0
      const seen = [],
        real = performance.now
      performance.now = () => now
      try {
        clock.start(0)
        for (; ticks < 480; frames++) {
          now += 1000 / 60
          clock.setRate(now, director.pace(drive, 1 / 60, false))
          clock.pump(now, () => {
            if (ticks++ >= 480) return
            stepDrive(course, drive, { throttle: ticks < 200, brake: ticks > 300, steer: ticks % 90 < 40 ? 1 : 0 }, tickSeconds)
            if (ticks % 40 === 0) seen.push(picture(drive))
          })
          assert.ok(clock.fraction >= 0 && clock.fraction <= 1)
        }
      } finally {
        performance.now = real
      }
      return { seen, frames, time: drive.activeTime }
    })
    assert.deepEqual(results[1].seen, results[0].seen)
    assert.equal(results[1].time, results[0].time)
    assert.ok(results[1].frames > results[0].frames + 25, 'it only takes longer to watch')
  }
})

test('the slow motion eases in, holds by the force of the blow, and gives the full speed back', () => {
  const length = kmh => {
    const drive = car([wallAt((kmh / 3.6) * 0.2 + 2.2)], kmh),
      director = createCrashDirector()
    let rate = 1,
      least = 1,
      slow = 0,
      left = 0,
      last = 1
    for (let frame = 0; frame < 420; frame++) {
      for (left += rate * 2; left >= 1; left--) stepDrive(course, drive, coast, tickSeconds)
      rate = director.pace(drive, 1 / 60, false)
      assert.ok(Math.abs(rate - last) < 0.5, 'no jump')
      last = rate
      least = Math.min(least, rate)
      if (rate < slowest + 0.02) slow += 1 / 60
    }
    assert.ok(least >= slowest - 1e-9 && least < slowest + 0.01)
    assert.equal(rate, 1)
    return slow
  }
  const mild = length(125),
    hard = length(210)
  assert.ok(mild > 0.45 && hard > mild + 0.2 && hard < 1.35, `${mild} ${hard}`)
  // Reduced motion keeps the normal speed, and so does the switch of the lab.
  for (const off of ['reduced', 'switch']) {
    const drive = car([wallAt(8)], 160),
      director = createCrashDirector()
    director.enabled = off !== 'switch'
    run(drive, 2, () => assert.equal(director.pace(drive, tickSeconds, off === 'reduced'), 1))
    assert.equal(drive.wreck.crashes, 1)
  }
})

test('the clock carries the started part of a tick over a change of speed', () => {
  const clock = drivingClock(),
    real = performance.now
  let now = 0,
    ticks = 0
  performance.now = () => now
  try {
    clock.start(0)
    clock.pump((now = 12), () => ticks++)
    const before = clock.fraction
    clock.setRate(now, 0.2)
    clock.pump(now, () => ticks++)
    assert.ok(Math.abs(clock.fraction - before) < 1e-4)
    clock.pump((now += (1000 / 120) * 5), () => ticks++)
    assert.equal(ticks, 2)
    clock.setRate(now, 1)
    for (let i = 0; i < 60; i++) clock.pump((now += 1000 / 60), () => ticks++)
    assert.equal(ticks, 122)
  } finally {
    performance.now = real
  }
})

test('slow motion pulls the sound down and closes it, and normal speed leaves it as it is', () => {
  assert.deepEqual(slowLevels(1), { cents: 0, open: Infinity })
  const slow = slowLevels(0.2)
  assert.ok(slow.cents < -900 && slow.cents > -1800 && slow.open < 1200)
  assert.ok(slowLevels(0.6).open > 3000)
})

test('every angle sees the car, near walls and trees, and stands free', () => {
  const used = new Set()
  for (const [name, make] of [
    ['wall', seed => car([wallAt(8), ...street], 160, { seed })],
    ['tree', seed => car([post('tree', 8), ...street], 150, { seed })],
    ['lamppost', seed => car([post('lamppost', 8), ...street], 150, { seed })],
    ['trees', seed => car([post('tree', 8), post('tree', 3, 4), post('tree', 3, -4), post('tree', 13, 0)], 150, { seed })],
    ...['barrel', 'roof', 'flip', 'side'].map(plan => [
      plan,
      seed => {
        const drive = stunt(plan, seed)
        for (const thing of street) drive.obstacles.add(thing)
        return drive
      },
    ]),
  ])
    for (let seed = 1; seed <= 8; seed++) {
      const drive = make(seed)
      let hiddenFor = 0,
        longest = 0
      filmed(drive, 7, {
        look({ camera, director, centre }) {
          if (!director.angle) return
          used.add(director.angle)
          const { x, y, z } = camera.position,
            run = drive.obstacles.get(drive.wreck.obstacle)?.run ?? 0
          hiddenFor = updateVisibility(drive, hiddenFor, camera, centre, run)
          longest = Math.max(longest, hiddenFor)
          // The middle of the car stays well inside the picture.
          const shown = centre.clone().project(camera)
          assert.ok(
            Math.abs(shown.x) < 0.8 && Math.abs(shown.y) < 0.8 && shown.z < 1,
            `${name} ${seed}: ${director.angle} ${shown.x} ${shown.y}`,
          )
          assert.ok(camera.position.distanceTo(centre) > 1.5, `${name} ${seed}: ${director.angle} too close`)
          assert.ok(y > 0.2 && Number.isFinite(x + z))
        },
      })
      assert.ok(longest <= 10, `${name} ${seed}: hidden for ${longest} frames`)
    }
  assert.deepEqual([...used].sort(), [...angleIds].sort(), 'each angle has its use')
})

test('a wall, a trunk, the leaves of a tree and a hill close the view, and a low wall does not', () => {
  const view = (thing, eye, ground = () => 0) => {
    const obstacles = createObstacles()
    if (thing) obstacles.add(thing)
    return clearView({ obstacles, gone: [], ground }, eye, 0, 0.8, 0)
  }
  const eye = { x: -8, y: 1.2, z: 0 }
  assert.equal(view(undefined, eye), true)
  assert.equal(view(wallAt(-4), eye), false)
  assert.equal(view(wallAt(4), eye), true)
  assert.equal(view({ ...wallAt(-4), kind: 'parapet', top: 0.7 }, eye), true)
  assert.equal(view({ ...wallAt(-4), kind: 'hedge', top: 1.4 }, eye), false)
  assert.equal(view({ ...post('tree', -5, 0), radius: 0.25 }, eye), false)
  assert.equal(view(post('tree', -5, 3), eye), true)
  assert.equal(view({ ...post('tree', -8, 1.2), top: 8 }, { ...eye, y: 6 }), false, 'inside the leaves')
  assert.equal(
    view(undefined, eye, x => (x < -3 && x > -6 ? 3 : 0)),
    false,
  )
  assert.equal(view(wallAt(-8.3), eye), false, 'the eye against the wall')
})

test('the camera goes back to the chase without a jump, and reduced motion never leaves it', () => {
  for (const make of [
    () => car([wallAt(8)], 160, { seed: 3 }),
    () => stunt('roof', 3),
    () => car([post('tree', 8)], 150, { seed: 4 }),
    () => car([post('lamppost', 8)], 150, { seed: 4 }),
  ]) {
    let shots = 0,
      was,
      before,
      home = 0
    // Long enough for an explosion that comes after the crash.
    filmed(make(), 26, {
      look({ camera, director, plain }) {
        if (director.angle && director.angle !== was) shots++
        if (!director.angle && !director.returning && shots) {
          home++
          assert.ok(
            camera.position.distanceTo(plain.position) < 1e-9 &&
              camera.fov === plain.fov &&
              camera.quaternion.angleTo(plain.quaternion) < 1e-6,
          )
        }
        if (before && (director.returning || home === 1))
          assert.ok(camera.position.distanceTo(before) < 1.6, `${camera.position.distanceTo(before)}`)
        was = director.angle
        before = camera.position.clone()
      },
    })
    assert.ok(shots >= 1 && shots <= 9, `${shots} shots`)
    assert.ok(home > 60, 'back at the chase')
  }
  for (const options of [{ reduced: true }, { on: false }])
    filmed(car([wallAt(8)], 160), 3, {
      ...options,
      look({ camera, plain, director, rate }) {
        assert.ok(!director.angle && rate === 1 && camera.position.equals(plain.position))
      },
    })
})

test('the angles of a crash follow from its seed, and the lab can ask for one', () => {
  const sequence = (seed, options) => {
    const list = []
    filmed(car([post('tree', 8)], 150, { seed }), 5, {
      ...options,
      look({ director }) {
        if (director.angle && director.angle !== list.at(-1)) list.push(director.angle)
      },
    })
    return list.join()
  }
  assert.equal(sequence(5), sequence(5))
  assert.ok(new Set([1, 2, 3, 4, 5, 6, 7, 8].map(seed => sequence(seed))).size > 2)
  for (const id of angleIds) assert.equal(sequence(2, { forced: id }).split(',')[0], id)
})
