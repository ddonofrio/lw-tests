import test from 'node:test'
import assert from 'node:assert/strict'
import {
  coast,
  gas,
  staged,
  outcomes,
  course,
  dt,
  shown,
  scratched,
  rolling,
  stage,
  run,
  rooted,
  rocking,
  peak,
  radius,
  hit,
} from './game-collision-fixtures.mjs'
import { stepDrive } from '../src/game/course.ts'
import { Group, Vector3 } from 'three'
import { zones, tiers, createObstacles, stepLoose, gapBetween } from '../src/game/collision.ts'
import { stageSpeeds } from '../src/game/dev/crash-stage.ts'
import { createRallyCar } from '../src/rally-car.ts'
import { createCrashEffects, impacts } from '../src/game/crash-effects.ts'
import { createGroundScars } from '../src/game/ground-scars.ts'
import { createDebris } from '../src/game/debris.ts'

test('the rare flights come down in view of the camera at any speed', () => {
  for (const kmh of [125, 160, 220])
    for (const input of [coast, gas])
      for (const seed of [1, 2, 3, 4]) {
        for (const [id, near, far] of [
          ['launch', 6.5, 17],
          ['overhead', -6.5, -3],
        ]) {
          const { car } = staged('front', kmh, seed)
          car.gear = 4
          car.crashPlan = outcomes[id]
          let peak = 0
          for (let i = 0; i < 400 && !car.loose[0]?.bounces; i++) {
            stepDrive(course, car, input, dt)
            peak = Math.max(peak, car.loose[0]?.y ?? 0)
          }
          const [{ x, z }] = car.loose,
            cos = Math.cos(car.heading),
            sin = Math.sin(car.heading)
          const ahead = (x - car.point[0]) * cos + (z - car.point[1]) * sin,
            right = (z - car.point[1]) * cos - (x - car.point[0]) * sin
          assert.ok(ahead > near && ahead < far && Math.abs(right) < 5, `${id} at ${kmh}: ${ahead}, ${right}`)
          assert.ok(peak > (id === 'launch' ? 7 : 3.5))
          assert.equal(car.contactCount, 1, 'it clears the car on the way')
        }
      }
})

test('the model of a bollard leans, or flies and lies down where the simulation says, and goes home', () => {
  const tilt = model => model.quaternion.angleTo(new Group().quaternion)
  const lean = shown(32)
  assert.ok(Math.abs(tilt(lean.model) - lean.car.leaning[0].angle) < 1e-6)
  assert.deepEqual(lean.scars.counts, { hole: 0, crack: 1 })
  assert.ok(lean.model.position.x === lean.at[0] && lean.shadows() > 0)

  const torn = shown(70)
  const [body] = torn.car.loose
  assert.ok(body.resting)
  assert.ok(Math.abs(new Vector3(0, 1, 0).applyQuaternion(torn.model.quaternion).y) < 0.05, 'it lies on its side')
  assert.ok(Math.hypot(torn.model.position.x - body.x, torn.model.position.z - body.z) < 0.33)
  assert.ok(Math.abs(torn.model.position.y - body.radius) < 0.02)
  assert.ok(torn.model.children[0].castShadow)
  assert.deepEqual(torn.scars.counts, { hole: 1, crack: 0 })

  for (const { model, at, effects, scars, scratches } of [lean, torn]) {
    assert.equal(model.children.length, 2, 'the stone keeps some of the paint')
    assert.ok(scratches.length > 0)
    effects.reset()
    assert.deepEqual([model.position.toArray(), tilt(model)], [[at[0], 0, at[1]], 0])
    assert.deepEqual(scars.counts, { hole: 0, crack: 0 })
    assert.deepEqual([model.children.length, scratches.length], [1, 0])
  }
})

test('every contact from a scrape up marks the car where it happened, more the harder it was', () => {
  for (const zone of zones) {
    let area = 0
    for (const tier of tiers.slice(1)) {
      const {
        contact: { ahead, right, normalAhead, normalRight, slideAhead, slideRight },
        points,
      } = scratched(zone, stageSpeeds[tier])
      assert.ok(points.length > 40, `${zone} ${tier}: ${points.length}`)
      assert.ok(points.length > area, `${zone} ${tier}`)
      area = points.length
      let past = 0,
        before = 0
      for (const { x, y, z } of points) {
        const dAhead = -z - ahead,
          dRight = x - right
        assert.ok(Math.abs(dAhead * normalAhead + dRight * normalRight) < 0.27 && y > 0.1 && y < 0.85, `${zone} ${tier}`)
        const along = dAhead * slideAhead + dRight * slideRight
        past = Math.max(past, along)
        before = Math.min(before, along)
      }
      assert.ok(past < 1.5 && before > -0.4)
      if (tier === 'crash' && (zone === 'left' || zone === 'right'))
        assert.ok(past > -2 * before, 'the scratch runs the way the stone went')
    }
  }
})

test('soot and scratches keep each other, and only polish() removes a scratch', () => {
  const { car, meshes, clean } = scratched('front', 90)
  const colors = () => meshes.map(({ geometry }) => geometry.attributes.color.array.slice())
  const marked = colors()
  assert.notDeepEqual(marked, clean)
  car.setSoot('front')
  assert.notDeepEqual(colors(), marked)
  car.setSoot('none')
  assert.deepEqual(colors(), marked)
  car.polish()
  assert.deepEqual(colors(), clean)
})

test('the finer bodywork keeps the shape and the triangles stay bounded', () => {
  const [coarse, fine] = [false, true].map(detail => createRallyCar(detail).group.children.filter(child => child.geometry))
  coarse.forEach(({ geometry }, i) => {
    for (const one of [geometry, fine[i].geometry]) one.computeBoundingBox()
    assert.deepEqual(fine[i].geometry.boundingBox, geometry.boundingBox)
  })
  assert.ok(fine.reduce((sum, { geometry }) => sum + geometry.attributes.position.count / 3, 0) < 60000)
})

test('a stone that slides along the flank draws a line as long as the contact', () => {
  const obstacles = createObstacles()
  obstacles.add({ kind: 'bollard', at: [-10, 2], to: [60, 2], radius: 0.13, base: 0, bottom: 0, top: 0.84 })
  const car = rolling(60, obstacles, 1, 0.2),
    scratches = []
  car.point = [0, 0]
  const effects = createCrashEffects({
    ...stage().devices,
    models: new Map(),
    scars: createGroundScars(() => 0),
    refreshShadows() {},
    car: { scratch: mark => scratches.push(mark), polish() {} },
  })
  run(car, 120, coast, () => effects.observe(car))
  assert.ok(scratches.length >= car.contactCount)
})

test('every tier sounds, shakes the camera and raises dust, each more than the last', () => {
  let last = 0
  for (const tier of tiers) {
    const { calls } = shown(stageSpeeds[tier], 0, 60)
    assert.ok(calls.knock.length && calls.puffs.length, tier)
    assert.equal(calls.grate.length > 0, tier !== 'tap')
    const [beat, scale] = calls.beats[0]
    assert.ok(beat.shake * scale > last, tier)
    last = beat.shake * scale
    assert.equal(Boolean(beat.push && beat.roll), tier === 'crash' || tier === 'wreck')
    assert.equal(calls.bang.length > 0, tier !== 'scrape' && tier !== 'tap')
  }
})

test('what flies is stone and soil, and a landing thuds', () => {
  const { calls, car } = shown(90)
  assert.deepEqual([...new Set(calls.chunks.map(([{ part }]) => part))].sort(), ['clod', 'graniteChip', 'pavingShard'])
  assert.ok(car.loose[0].bounces > 0)
  assert.ok(calls.thud.length > 1, 'the blow and at least one landing')
})

test('only the two rare flights lift the eye', () => {
  const looks = plan => shown(150, plan, 60).calls.beats.filter(([beat]) => beat.look).length
  assert.deepEqual([4, 8, 16].map(looks), [0, 1, 1])
})

test('bodywork stops grating when the car leaves the stone, or when the drive stops ticking', () => {
  const { calls, devices } = stage()
  const { car } = staged('right', 32)
  const effects = createCrashEffects({
    ...devices,
    models: new Map(),
    scars: createGroundScars(() => 0),
    refreshShadows() {},
    car: { scratch() {}, polish() {} },
  })
  run(car, 120, coast, () => {
    effects.observe(car)
    if (car.contactCount) effects.render(car, 1 / 120, 1)
  })
  car.touchAge = 0
  car.contacts.at(-1).sliding = 10
  effects.observe(car)
  effects.render(car, 1 / 60, 1)
  assert.ok(calls.grate.at(-1)[0] > 0)
  for (let i = 0; i < 4; i++) effects.render(car, 1 / 60, 1)
  assert.equal(calls.grate.at(-1)[0], 0)
})

test('stone falls without striking sparks', () => {
  const heard = part => {
    const debris = createDebris(() => 0, 1)
    let bounces = 0
    debris.throw({ x: 0, y: 3, z: 0, vx: 0, vy: 0, vz: 0, part, spin: 4, life: 5 })
    for (let i = 0; i < 120; i++)
      debris.update(1 / 60, () => {
        bounces++
      })
    debris.dispose?.()
    return bounces
  }
  assert.ok(heard('piston') > 0)
  assert.deepEqual(['graniteChip', 'pavingShard', 'clod'].map(heard), [0, 0, 0])
})

test('a tap knocks and rocks the car, and marks neither the car nor the stone', () => {
  const { calls, car, model, scratches } = shown(stageSpeeds.tap, 0, 240)
  assert.deepEqual(
    car.contacts.map(({ tier }) => tier),
    car.contacts.map(() => 'tap'),
  )
  assert.ok(car.contactCount >= 1 && car.speed < 0.3)
  assert.equal(scratches.length, 0)
  assert.equal(model.children.length, 1)
  assert.ok(calls.knock.length > 0 && calls.puffs.length <= 6)
  assert.equal(calls.chunks.length + calls.grate.length + calls.bang.length + calls.boom.length, 0)
})

test('a tap that turns into something harder starts a contact of its own', () => {
  const { car } = staged('front', stageSpeeds.tap)
  run(car, 60)
  assert.equal(car.contacts.at(-1).tier, 'tap')
  const count = car.contactCount
  car.touchAge = 0
  car.speed = car.forwardSpeed = 12 / 3.6
  run(car, 30)
  assert.equal(car.contacts[count]?.tier, 'scrape')
})

test('the body dives into a blow, or lifts the side that took it, more the harder it was', () =>
  rooted(() => {
    // Nose down is a negative pitch. The right side up is a positive roll.
    for (const [zone, angle, sign] of [
      ['front', 'pitch', -1],
      ['rear', 'pitch', 1],
      ['right', 'roll', 1],
      ['left', 'roll', -1],
    ]) {
      let last = 0
      for (const [kmh, low, high] of [
        [4, 0.15, 0.8],
        [14, 0.8, 2],
        [32, 2, 4],
        [90, 5, 9],
        [150, 6, 10],
        [220, 6, 10],
      ]) {
        const values = rocking(zone, kmh)[angle],
          first = sign * peak(values.slice(0, 40))
        assert.ok(first > low && first < high, `${zone} ${kmh}: ${first}`)
        assert.ok(first > last)
        last = first
      }
    }
    assert.ok(rocking('front', 150).lifted > 0, 'the rear wheels leave the ground')
  }))

test('the body swings back once or twice and comes to rest', () =>
  rooted(() => {
    for (const zone of zones)
      for (const kmh of [4, 14, 32, 55, 90, 150, 220]) {
        const { pitch, roll } = rocking(zone, kmh)
        for (const values of [pitch, roll]) {
          assert.ok(Math.abs(peak(values)) < 10, `${zone} ${kmh}: ${peak(values)}`)
          let swings = 0,
            side = 0
          for (const value of values)
            if (Math.abs(value) > 0.5 && Math.sign(value) !== side) {
              side = Math.sign(value)
              swings++
            }
          assert.ok(swings <= 3, `${zone} ${kmh}: ${swings} swings`)
          assert.ok(Math.abs(peak(values.slice(200))) < 1, `${zone} ${kmh}: ${peak(values.slice(200))} after 1.7 s`)
        }
      }
  }))

test('a loose bollard cannot pass through the obstacles that still stand', () => {
  let knocked = 0
  for (const kmh of [44, 70, 110, 220])
    for (let i = 0; i < 24; i++) {
      const { car, at, obstacles } = staged('front', kmh, i + 1)
      // A row across its way.
      const wall = []
      for (let j = -5; j <= 5; j++) wall.push([at[0] + 4, at[1] + j * 0.7])
      for (const point of wall) obstacles.add({ kind: 'bollard', at: point, radius, base: 0, bottom: 0, top: 40 })
      car.crashPlan = outcomes.tear
      run(car, 90, coast, () => {
        const [body] = car.loose
        if (!body) return
        for (const value of [body.x, body.y, body.z, body.vx, body.vz]) assert.ok(Number.isFinite(value))
        assert.ok(body.x < at[0] + 4 + 0.2, `${kmh} km/h, seed ${i + 1}: ${body.x - at[0]}`)
      })
      knocked += car.loose[0].knocks > 0
    }
  assert.ok(knocked > 60, `${knocked}`)
})

test('a loose bollard that rolls into another one pushes it on, and both come to rest', () => {
  const { car } = hit('front', 60, { plan: outcomes.tear })
  const [still] = car.loose
  const from = [still.x, still.z]
  const mover = { ...still, id: 99, x: still.x - 2, z: still.z, vx: 6, vz: 0.1, rolling: true, resting: false }
  car.loose.push(mover)
  Object.assign(car, { point: [-500, 0], speed: 0, forwardSpeed: 0, vx: 0, vz: 0 })
  for (let i = 0; i < 600; i++) {
    stepLoose(car, dt)
    assert.ok(gapBetween(mover, still, {}).gap > -0.05)
  }
  assert.ok(mover.knocks > 0 && Math.hypot(still.x - from[0], still.z - from[1]) > 0.3)
  assert.ok(mover.resting && still.resting)
})

test('two shapes know the gap between them, also when they cross', () => {
  const line = (ax, az, bx, bz, r) => ({ ax, az, bx, bz, radius: r })
  const near = (a, b, gap, x, z) => {
    const found = gapBetween(a, b, {})
    for (const [value, wanted] of [
      [found.gap, gap],
      [found.x, x],
      [found.z, z],
    ])
      assert.ok(Math.abs(value - wanted) < 1e-9, `${value}, not ${wanted}`)
  }
  near(line(0, 0, 0, 0, 0.1), line(3, 0, 3, 0, 0.2), 2.7, -1, 0)
  near(line(0, 1, 4, 1, 0.1), line(2, -3, 2, 0, 0.2), 0.7, 0, 1)
  near(line(-1, 0.2, 1, 0.2, 0.1), line(0, -1, 0, 1, 0.1), -0.2, 0, 1)
})

test('a bollard that comes out gets the show of a crash, and a loose one drags a shadow along', () => {
  const slow = shown(48, outcomes.tear),
    held = shown(32)
  assert.equal(slow.car.contacts[0].tier, 'hit')
  assert.deepEqual(slow.calls.bang[0], [impacts.crash.bang])
  assert.ok(slow.calls.beats[0][0].roll)
  assert.deepEqual(held.calls.bang[0], [impacts.hit.bang])
  assert.equal(held.calls.spots.length, 0)
  assert.ok(slow.calls.spots.length > 20)
  assert.ok(slow.car.loose[0].resting && slow.calls.spots.length < 590, 'the shadow map takes over where it stops')
})

test('a scrape on the nose throws sparks out past both flanks', () => {
  const sparks = shown(stageSpeeds.scrape, 0, 60)
    .calls.puffs.map(([spark]) => spark)
    .filter(({ glow }) => glow)
  assert.ok(sparks.some(({ vz }) => vz > 2) && sparks.some(({ vz }) => vz < -2))
})
