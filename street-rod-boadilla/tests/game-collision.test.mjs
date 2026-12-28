import test from 'node:test'
import assert from 'node:assert/strict'
import { field, rolling, run, coast, gap, staged, radius, gas, hit, outcomes } from './game-collision-fixtures.mjs'
import {
  zones,
  tiers,
  footprint,
  crashTier,
  tapSpeed,
  tapSlide,
  zoneAt,
  heightBand,
  createObstacles,
  kinds,
} from '../src/game/collision.ts'
import { stageSpeeds, approach } from '../src/game/dev/crash-stage.ts'

test('no speed, angle or offset lets a bollard slip through the car', () => {
  for (const kmh of [30, 90, 220])
    for (const slip of [0, 0.3, -0.8])
      for (let i = 0; i < 40; i++) {
        const offset = -1.6 + i * 0.08
        const at = [5 + Math.sin(slip) * -offset + 1.1, Math.sin(slip) * 6 + offset]
        const obstacles = field(at)
        const car = rolling(kmh, obstacles, 1, slip)
        car.point = [0, 0]
        run(car, 60, coast, () => {
          if (obstacles.get(1) && !car.contacts.some(({ outcome }) => outcome > 2))
            assert.ok(gap(car, at) > -0.01, `${kmh} km/h, slip ${slip}, offset ${offset}: ${gap(car, at)}`)
        })
      }
})

test('a contact names the zone of the car, the height and the tier', () => {
  for (const zone of zones)
    for (const tier of tiers) {
      const { car } = staged(zone, stageSpeeds[tier])
      run(car, 60)
      const [contact] = car.contacts
      assert.equal(contact?.zone, zone, `${zone} ${tier}`)
      assert.equal(contact.tier, tier, `${zone} at ${contact.closing * 3.6}`)
      assert.equal(contact.band, 'bumper')
      assert.equal(contact.kind, 'bollard')
      assert.ok(Math.abs(Math.hypot(contact.normalAhead, contact.normalRight) - 1) < 1e-9)
      const { ahead, right } = contact
      assert.ok(Math.abs(Math.max(Math.abs(ahead) / footprint.length, Math.abs(right) / footprint.width) - 1) < 1e-9, 'on the outline')
    }
})

test('the tiers, zones and height bands change where the plan says', () => {
  const at = kmh => crashTier(kmh / 3.6)
  assert.deepEqual([0, tapSpeed - 0.1, tapSpeed + 0.1, 19.9, 20.1, 59.9, 60.1, 119.9, 120.1, 300].map(at), [
    'tap',
    'tap',
    'scrape',
    'scrape',
    'hit',
    'hit',
    'crash',
    'crash',
    'wreck',
    'wreck',
  ])
  // A fast brush scratches, however softly it presses.
  assert.deepEqual(
    [tapSlide - 1, tapSlide + 1].map(kmh => crashTier(0.2, kmh / 3.6)),
    ['tap', 'scrape'],
  )
  assert.deepEqual(
    [
      [2, 0],
      [2, 0.8],
      [2, -0.8],
      [0, 0.9],
      [0, -0.9],
      [-2, 0.8],
      [-2, -0.8],
      [-2, 0],
    ].map(([a, r]) => zoneAt(a, r)),
    ['front', 'front-right', 'front-left', 'right', 'left', 'rear-right', 'rear-left', 'rear'],
  )
  assert.deepEqual(
    [
      [0, 0.2],
      [0, 0.64],
      [0, 4],
      [0.9, 1.1],
      [1.9, 2.4],
    ].map(([a, b]) => heightBand(a, b)),
    ['under', 'bumper', 'bumper', 'body', 'above'],
  )
})

test('what the car clears does not touch it', () => {
  const obstacles = createObstacles()
  obstacles.add({ kind: 'bollard', at: [6, 0], radius, base: 0, bottom: 1.9, top: 2.4 })
  obstacles.add({ kind: 'bollard', at: [12, 0], radius, base: 0, bottom: 0, top: 0.1 })
  assert.equal(run(rolling(50, obstacles), 240).contactCount, 0)
  const jumping = rolling(50, field([6, 0]))
  jumping.bodyY += 1.5
  jumping.verticalSpeed = 3
  run(jumping, 60)
  assert.equal(jumping.contactCount, 0)
})

test('the car never gains speed from a contact and its numbers stay finite', () => {
  for (const zone of zones)
    for (const kmh of [3, 14, 32, 55, 90, 150, 220])
      for (const input of [coast, gas]) {
        const { car } = staged(zone, kmh)
        let speed = car.speed,
          count = 0
        run(car, 360, input, () => {
          if (car.contactCount > count) assert.ok(car.speed <= speed + 0.1, `${zone} ${kmh}: ${speed} to ${car.speed}`)
          count = car.contactCount
          speed = car.speed
          for (const value of [
            ...car.point,
            car.heading,
            car.speed,
            car.sideslip,
            car.yawRate,
            car.vx,
            car.vz,
            car.bodyY,
            car.pitch,
            car.roll,
          ])
            assert.ok(Number.isFinite(value))
          assert.ok(Math.abs(car.sideslip) < Math.PI / 2, `${zone} ${kmh}: slip ${car.sideslip}`)
        })
      }
})

test('an off-centre hit turns the car towards the bollard', () => {
  for (const [zone, side] of [
    ['front-left', -1],
    ['front-right', 1],
  ]) {
    const { car } = staged(zone, 32)
    const before = car.heading
    run(car, 60)
    assert.ok((car.heading - before) * side > 0.1, `${zone}: ${car.heading - before}`)
  }
  const { car } = staged('front', 32)
  run(car, 60)
  assert.ok(Math.abs(car.heading) < 0.15)
})

test('a slow car stops at a bollard, and pushing on neither moves it nor makes the car tremble', () => {
  const at = [6, 0],
    obstacles = field(at)
  const car = rolling(12, obstacles)
  car.gear = 1
  run(car, 360, gas)
  const { point, heading } = car
  run(car, 240, gas, () => {
    assert.ok(gap(car, at) > -0.001 && gap(car, at) < 0.02)
    assert.ok(Math.hypot(car.point[0] - point[0], car.point[1] - point[1]) < 0.01 && Math.abs(car.heading - heading) < 0.01)
    assert.ok(car.speed < 0.1)
  })
  assert.equal(car.contactCount, 2, 'the blow, and one lasting contact after the bounce')
})

test('the crash generator has its own state, and a seed repeats its crash', () => {
  const crash = seed => {
    const { car } = staged('front-right', 150, seed)
    run(car, 120, gas)
    return JSON.stringify([car.contacts, car.point, car.heading, car.speed, car.crashRng])
  }
  assert.equal(crash(7), crash(7))
  assert.notEqual(crash(7), crash(8))
  const { car } = staged('front', 150, 7)
  const { rng } = car
  run(car, 60)
  assert.equal(car.rng, rng, 'the engine failures keep their numbers')
  assert.equal(car.failures, 0)
})

test('a drive without obstacles, or far from them, stays the same', () => {
  const drive = obstacles => {
    const car = rolling(80, obstacles)
    car.gear = 3
    run(car, 240, { ...gas, steer: 1 })
    return [car.point, car.heading, car.speed, car.bodyY]
  }
  assert.deepEqual(drive(field([500, 500])), drive(undefined))
})

test('the grid returns the neighbourhood of a point and follows walls across cells', () => {
  const obstacles = createObstacles()
  const near = obstacles.add({ kind: 'bollard', at: [1, 1], radius, base: 0, bottom: 0, top: 0.64 })
  const wall = obstacles.add({ kind: 'bollard', at: [-20, 5], to: [40, 35], radius: 0.2, base: 0, bottom: 0, top: 2 })
  const ids = (x, z) =>
    obstacles
      .near(x, z, 1, [])
      .map(({ id }) => id)
      .sort()
  assert.deepEqual(ids(1, 1), [near])
  assert.deepEqual(ids(10, 20), [wall])
  assert.deepEqual(ids(-15, 30), [])
  assert.deepEqual(ids(200, 200), [])
  obstacles.remove(near)
  assert.deepEqual(ids(1, 1), [])
  assert.equal(obstacles.size, 1)
})

test('a wall stops the flank along its whole length', () => {
  const obstacles = createObstacles()
  obstacles.add({ kind: 'bollard', at: [-10, 2], to: [60, 2], radius: 0.13, base: 0, bottom: 0, top: 0.84 })
  const car = rolling(60, obstacles, 1, 0.2)
  car.point = [0, 0]
  run(car, 120, coast, () => assert.ok(car.point[1] < 2 - 0.13 - footprint.width + 0.3))
  assert.ok(car.contactCount >= 1 && car.contacts[0].incidence > 0.8)
  assert.ok(car.speed * 3.6 > 35, `a glancing wall lets the car go on: ${car.speed * 3.6}`)
})

test('each kind has fixed bits and an outcome for every speed', () => {
  for (const { outcomes } of Object.values(kinds)) {
    outcomes.forEach(({ index, bit }, i) => assert.ok(index === i && bit === 1 << i))
    for (let kmh = 0; kmh < 300; kmh++) assert.ok(outcomes.some(({ from, to, rare }) => !rare && kmh >= from && kmh < to))
  }
})

test('the lab finds the road 60 m before the bollards', () => {
  const legs = [{ lengthMeters: 200, sample: distance => ({ point: [distance, 0], direction: [1, 0] }) }]
  const { point } = approach(legs, [{ point: [150, 5] }, { point: [180, 5] }])
  assert.ok(150 - point[0] >= 60 && 150 - point[0] < 68)
})

test('a bollard holds below 20 km/h, leans up to 40 and comes out above', () => {
  for (const [kmh, expected] of [
    [14, 'hold'],
    [19, 'hold'],
    [22, 'lean'],
    [38, 'lean'],
    [44, 'tear'],
    [90, 'tear'],
  ]) {
    const { car } = hit('front', kmh)
    assert.equal(car.contacts[0].outcome, outcomes[expected], `${kmh} km/h`)
    assert.equal(car.leaning.length, expected === 'lean' ? 1 : 0)
    assert.equal(car.loose.length, expected === 'tear' ? 1 : 0)
  }
  const angle = kmh => (hit('front', kmh).car.leaning[0].angle * 180) / Math.PI
  assert.ok(angle(21) >= 8 && angle(21) < angle(30) && angle(30) < angle(39) && angle(39) <= 25)
  const {
    car: {
      leaning: [{ heading }],
    },
  } = hit('front', 30)
  assert.ok(Math.abs(heading) < 0.1, 'it leans away from the car')
})

test('a leaning bollard still holds, and gives way sooner', () => {
  const { car, at } = hit('front', 30)
  assert.ok(gap(car, at) > 0)
  car.point = [at[0] - 2.6, at[1]]
  Object.assign(car, { heading: 0, sideslip: 0, yawRate: 0, speed: 31 / 3.6, forwardSpeed: 31 / 3.6 })
  run(car, 60)
  assert.equal(car.contacts.at(-1).outcome, outcomes.tear)
})

test('tearing one out costs 6 to 12% of the speed, and the car drives on', () => {
  for (const zone of ['front', 'front-left', 'front-right'])
    for (const kmh of [45, 60, 90, 120, 160, 220]) {
      const { loss, car } = hit(zone, kmh, { ticks: 60 })
      assert.ok(loss > 0.055 && loss < 0.125, `${zone} at ${kmh}: ${loss}`)
      assert.ok(car.speed > (0.8 * kmh) / 3.6)
    }
  const { car } = hit('front-right', 90, { ticks: 60 })
  assert.ok(car.heading > 0.05, 'the kick turns the car')
})

test('a torn-out bollard frees its place, goes further the harder the blow, and stays where it stops', () => {
  let reach = 0
  for (const kmh of [44, 70, 110]) {
    const { car, at } = hit('front', kmh, { plan: outcomes.tear })
    const [body] = car.loose
    assert.ok(body.resting && body.bounces > 0 && Math.abs(body.y - body.radius) < 1e-9)
    const travel = Math.hypot(body.x - at[0], body.z - at[1])
    assert.ok(travel > reach + 5, `${kmh} km/h: ${travel}`)
    reach = travel
    const place = [body.x, body.z]
    // Its old place is empty.
    const count = car.contactCount
    Object.assign(car, { point: [at[0] - 6, at[1]], heading: 0, sideslip: 0, yawRate: 0, speed: 12, forwardSpeed: 12 })
    run(car, 60)
    assert.ok(car.point[0] > at[0] + 1 - 2)
    assert.equal(car.contactCount, count)
    assert.deepEqual([body.x, body.z], place)
  }
})

test('a loose bollard is lighter than a standing one and gets knocked along', () => {
  const { car } = hit('front', 60)
  const [body] = car.loose,
    from = [body.x, body.z],
    count = car.contactCount
  Object.assign(car, { point: [body.x - 5, body.z], heading: 0, sideslip: 0, yawRate: 0, speed: 8, forwardSpeed: 8 })
  run(car, 480)
  assert.ok(car.contactCount > count)
  assert.equal(car.contacts[count].kind, 'looseBollard')
  assert.ok(Math.hypot(body.x - from[0], body.z - from[1]) > 1.5)
  assert.ok(body.resting)
  assert.ok(car.speed > 4, 'it does not stop the car')
})

test('the rare flights come up about 1 time in 10 each, and only from 120 km/h', () => {
  const count = (kmh, id) => {
    let n = 0
    for (let seed = 1; seed <= 1000; seed++) if (hit('front', kmh, { seed, ticks: 40 }).car.contacts[0].outcome === outcomes[id]) n++
    return n
  }
  for (const id of ['launch', 'overhead']) {
    assert.equal(count(115, id), 0)
    const n = count(150, id)
    assert.ok(n > 70 && n < 130, `${id}: ${n}`)
  }
})
