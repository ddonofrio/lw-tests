import test from 'node:test'
import assert from 'node:assert/strict'
import { kerbAhead, rolling, only, run, dt, gas, shown, track, read, corridors, terrain } from './game-surfaces-fixtures.mjs'
import { kerbSize } from '../src/editor/corridor-profile.ts'
import { PerspectiveCamera, Vector3 } from 'three'
import { chaseCamera } from '../src/game/chase.ts'
import { createSurfaceEffects } from '../src/game/surface-effects.ts'
import { createParticles } from '../src/game/particles.ts'
import { createDebris } from '../src/game/debris.ts'
import { createStreetDetails } from '../src/editor/corridor-mesh.ts'
import { loadWorld } from '../tools/ai/node-world.mjs'
import { surfaceNumber, createTerrainMap } from '../src/game/surfaces.ts'
import { facingKerb } from '../src/game/dev/surface-stage.ts'

test('a kerb lifts a wheel by its height in a curve, and no speed skips it', () => {
  const ground = kerbAhead(90),
    out = { height: 0, x: 0, z: 0 }
  const height = x => {
    ground.liftAt(x - 0.01, 0, x, 0, out)
    return out.height
  }
  assert.ok(Math.abs(height(8) - kerbSize.height) < 1e-9)
  assert.equal(height(7.6), 0)
  assert.ok(height(7.75) > 0 && height(7.75) < height(7.85) && height(7.85) < kerbSize.height)
  assert.ok(out.x < 0, 'the push points back at the car')
  for (let x = 7.4; x < 8; x += 0.07) {
    ground.liftAt(x, 0, x + 0.7, 0, out)
    assert.ok(out.height > 0, 'a wheel that jumps over the kerb in one tick still climbs it')
  }
})

test('a kerb rocks the body a little, once for each axle, never throws it up, and costs a little speed', () => {
  for (const kmh of [25, 50, 100, 180]) {
    const car = rolling(kmh, kerbAhead(90)),
      flat = rolling(kmh, only('none'))
    let low = 0,
      high = 0,
      top = 0,
      before = car.speed
    for (let i = 0; i < 240; i++) {
      run(car, dt)
      run(flat, dt)
      low = Math.min(low, car.pitch)
      high = Math.max(high, car.pitch)
      top = Math.max(top, car.bodyY)
      assert.ok(!car.airborne, `${kmh} km/h leaves the ground`)
      assert.ok(car.speed <= before + 1e-9, 'a kerb never pushes the car on')
      before = car.speed
    }
    assert.equal(car.kerbCount, 2, `${kmh} km/h`)
    assert.ok((high - low) * 57 > 0.4 && (high - low) * 57 < 5.5, `${kmh} km/h: ${low * 57} to ${high * 57}`)
    assert.ok(top > 0.01 && top < 0.06, `${kmh} km/h lifts the body by ${top} m`)
    assert.ok(car.speed > 0.6 * flat.speed)
    assert.ok(Math.abs(car.pitch) < 0.01, 'and it settles')
  }
})

test('a kerb met at a shallow angle at speed rolls and turns the car, and one met square does not', () => {
  const nudge = angle => {
    const car = rolling(90, kerbAhead(angle, 14))
    let turn = 0,
      roll = 0
    for (let i = 0; i < 200; i++) {
      run(car, dt)
      turn = Math.max(turn, Math.abs(car.yawRate))
      roll = Math.max(roll, Math.abs(car.roll))
    }
    return { turn, roll }
  }
  const [square, shallow] = [90, 15].map(nudge)
  assert.ok(square.turn < 0.01 && square.roll < 0.01)
  assert.ok(shallow.turn > 0.3 && shallow.roll > 0.03, `${shallow.turn}, ${shallow.roll}`)
})

test('a car that stands at a kerb climbs it under power, and one that crawls against it stops', () => {
  const car = rolling(0, kerbAhead(90, 1.7), 1)
  run(car, 4, gas)
  assert.ok(car.point[0] > 5)
  const slow = rolling(2, kerbAhead(90, 2), 0)
  run(slow, 4)
  assert.ok(slow.speed < 0.05 && slow.point[0] < 1 && slow.forwardSpeed >= 0)
})

test('a kerb leaves no contact, no mark and no engine damage, and taps louder with speed', () => {
  const [slow, fast] = [20, 90].map(kmh => shown(kerbAhead(90), kmh, 2))
  for (const { car, calls } of [slow, fast]) {
    assert.deepEqual([car.contactCount, car.damage, car.failures], [0, 0, 0])
    assert.equal(calls.kerb.length, 2)
    assert.ok(calls.beats.length)
    // The picture tilts by less than half a degree and never shakes.
    for (const { shake, roll } of calls.beats) assert.ok(!shake && Math.abs(roll) > 0.003 && Math.abs(roll) < 0.0088)
  }
  assert.ok(fast.calls.kerb[0] > slow.calls.kerb[0] && Math.abs(fast.calls.beats[0].roll) > Math.abs(slow.calls.beats[0].roll))
})

test('the picture stays tilted while a wheel is on a kerb and goes back to level when it is off', () => {
  const view = new PerspectiveCamera(),
    chase = chaseCamera(view, () => 0),
    car = rolling(20, {
      surfaceAt: () => 0,
      liftAt(fromX, fromZ, x, z, out) {
        out.height = z > 0 && x > 3 && x < 12 ? 0.1 : 0
        out.x = -1
        out.z = 0
      },
    })
  chase.start(0)
  const effects = createSurfaceEffects({
    particles: createParticles(),
    debris: createDebris(() => 0),
    sound: { roll() {}, kerb() {} },
    camera: chase,
  })
  const tilt = () => Math.asin(new Vector3(1, 0, 0).applyQuaternion(view.quaternion).y)
  let on = 0,
    off = 0
  for (let i = 0; i < 480; i++) {
    run(car, dt)
    effects.observe(car)
    chase.follow(new Vector3(car.point[0], 0, 0), 0, car.speed, 0, dt, false)
    if (!car.wheels.some(({ kerb }) => kerb > 0)) {
      if (on) off++
      if (off === 60) break
    } else if (++on > 30) assert.ok(tilt() > 0.003, `${tilt()} on the kerb`)
  }
  assert.ok(on > 60)
  assert.equal(off, 60)
  assert.ok(Math.abs(tilt()) < 1e-6, `${tilt()} half a second after it`)
})

test('the tilt of a kerb never cuts the camera move of a crash short', () => {
  const rolls = kerb => {
    const view = new PerspectiveCamera(),
      chase = chaseCamera(view, () => 0)
    chase.start(0)
    chase.direct({ roll: 0.05, attack: 0.04, hold: 0.2, release: 0.6 })
    return Array.from({ length: 60 }, () => {
      if (kerb) chase.direct({ roll: -0.005, attack: 0.04, hold: 0.05, release: 0.08, faint: true })
      chase.follow(new Vector3(), 0, 0, 0, 1 / 60, false)
      return Math.asin(new Vector3(1, 0, 0).applyQuaternion(view.quaternion).y)
    })
  }
  assert.deepEqual(rolls(true), rolls(false))
})

test('the picture tilts up on the side that climbs the kerb first', () => {
  const [right, left] = [15, -15].map(angle => shown(kerbAhead(angle), 60, 1).calls.beats[0].roll)
  assert.ok(right * left < 0, `${right}, ${left}`)
  const { car, calls } = shown(
    {
      surfaceAt: () => 0,
      liftAt(fromX, fromZ, x, z, out) {
        out.height = z > 0 && x > 8 ? 0.1 : 0
        out.x = -1
        out.z = 0
      },
    },
    60,
    1,
  )
  assert.ok(car.kerbCount && calls.beats[0].roll > 0, 'the right side goes up')
})

test('the map hands over every kerb that it draws', () => {
  const kerbs = [],
    ground = () => 0
  const surfaces = {
    asphalt: [],
    paving: [],
    islands: [],
    paint: [],
    kerbs: [
      [
        [0, 0],
        [4, 0],
        [4, 3],
      ],
    ],
  }
  const details = createStreetDetails('Test', surfaces, ground, [], [], kerbs)
  assert.deepEqual(kerbs, [
    [
      [0, 0],
      [4, 0],
    ],
    [
      [4, 0],
      [4, 3],
    ],
  ])
  assert.ok(details.children.length)
})

test('the start straight and the left turn onto Paseo de Madrid stay clear of kerbs and paving seams', async () => {
  const { terrain: street } = await loadWorld()
  const check = (x, z) => {
    const lift = {}
    street.liftAt(x, z, x, z, lift)
    assert.equal(lift.height, 0, 'raised kerb at ' + [x, z])
    assert.equal(street.surfaceAt(x, z), surfaceNumber.asphalt, 'pavement at ' + [x, z])
  }
  for (let distance = 58; distance <= 101; distance += 0.125) {
    const {
      point: [x, z],
      direction: [dx, dz],
    } = track.legs[0].sample(distance)
    const halfWidth = distance < 59 ? 3.5 : 3.75
    for (let offset = -halfWidth; offset <= halfWidth; offset += 0.125) check(x - offset * dz, z + offset * dx)
  }
  for (let step = 0; step <= 60; step++) {
    const t = step / 60
    for (const tyre of [-0.754, 0.754]) check(820 - 4 * (2 * t - t * t) + tyre, -7 + 7 * t)
  }
  for (let z = -3; z <= 1; z += 0.125) {
    for (let x = 813; x <= 818.5; x += 0.125) check(x, z)
  }
})

test('the grass island between the two side streets has a continuous raised perimeter', () => {
  const paseo = read('public/map-details/corridors/repair-2-paseo-surfaces.json')
  const island = paseo.islands.find(ring => ring.every(([x, z]) => x > 817 && x < 824 && z > -3 && z < 5))
  assert.ok(island)
  const border = paseo.kerbs.find(run => run[0][0] === island[0][0] && run[0][1] === island[0][1])
  assert.deepEqual(border, [...island, island[0]])
})

test('the lab finds a kerb to drive at', () => {
  const kerbs = corridors.flatMap(({ kerbs = [] }) => kerbs.flatMap(run => run.slice(1).map((point, i) => [run[i], point])))
  for (const angle of [70, 15]) {
    const spot = facingKerb(kerbs, createTerrainMap(corridors, kerbs), angle, [667, -300])
    assert.ok(spot)
    assert.equal(terrain.surfaceAt(...spot.point), surfaceNumber.asphalt)
  }
})
