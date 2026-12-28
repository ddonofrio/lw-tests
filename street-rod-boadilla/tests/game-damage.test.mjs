import test from 'node:test'
import assert from 'node:assert/strict'
import { struck, course, coast, dt, devices, shapes, colors, parked, blow } from './game-damage-fixtures.mjs'
import { stageSpeeds } from '../src/game/dev/crash-stage.ts'
import { limits, biteOf, inflict, suffer, parts } from '../src/game/damage.ts'
import { kinds } from '../src/game/collision.ts'
import { stepDrive } from '../src/game/course.ts'
import { createDrivingCar } from '../src/game/vehicle.ts'
import { createDamageEffects } from '../src/game/damage-effects.ts'
import { harmsIn, drawHarm, harmBit } from '../src/game/damage-outcomes.ts'
import { pieceIndex } from '../src/car-parts.ts'

test('a tap and a scrape leave the shape alone, and harder blows dent deeper and wider', () => {
  for (const zone of ['front-left', 'left', 'rear-right', 'rear']) {
    let deepest = 0,
      widest = 0
    for (const tier of ['tap', 'scrape', 'hit', 'crash', 'wreck']) {
      const {
        harm: {
          dents: [dent],
          dentCount,
        },
      } = struck(zone, stageSpeeds[tier], { kind: 'bollard', ticks: 36 })
      if (tier === 'tap' || tier === 'scrape') {
        assert.equal(dentCount, 0, `${zone} ${tier}`)
        continue
      }
      assert.ok(dent.depth > deepest && dent.wide > widest && dent.depth <= limits.dent, `${zone} ${tier}: ${dent.depth}`)
      deepest = dent.depth
      widest = dent.wide
      // It goes into the car from where it was struck.
      assert.ok(dent.inX * dent.x + dent.inZ * dent.z < 0)
      assert.ok(Math.abs(Math.hypot(dent.inX, dent.inY, dent.inZ) - 1) < 1e-6)
    }
  }
})

test('what gives way hurts the car less than what holds', () => {
  const [tree, bollard, sign] = ['tree', 'bollard', 'sign'].map(kind => {
    const {
      contacts: [contact],
    } = struck('front', 90, { kind, plan: kinds[kind].outcomes.find(({ id }) => id === 'tear')?.bit ?? 0 })
    return biteOf(contact)
  })
  assert.ok(tree > bollard && bollard > sign && sign > 20, [tree, bollard, sign].join())
})

test('a wreck shortens the end that took it, a bit more each time, and never past the limit', () => {
  const nose = struck('front', 160).harm,
    tail = struck('rear', 160).harm
  assert.ok(nose.noseCrush > 0.1 && nose.tailCrush === 0)
  assert.ok(tail.tailCrush > 0.1 && tail.noseCrush === 0)
  assert.equal(struck('front', 50).harm.noseCrush, 0)
  const car = struck('front', 160)
  for (let i = 0; i < 20; i++) {
    car.contacts.push({ ...car.contacts[0], serial: ++car.contactCount })
    stepDrive(course, car, coast, dt)
  }
  assert.equal(car.harm.noseCrush, limits.crush)
})

test('a car that comes down on its roof lowers it, and one that lands on its wheels does not', () => {
  const thrown = (roll, up) => {
    const car = struck('front', 5, { ticks: 1 })
    Object.assign(car.flight, { flying: true, x: 0, y: 2.6, z: 0, qx: 0, qy: 0, qz: Math.sin(roll / 2), qw: Math.cos(roll / 2) })
    Object.assign(car, { point: [-30, 0], speed: 0, verticalSpeed: up })
    for (let i = 0; i < 240; i++) stepDrive(course, car, coast, dt)
    return car.harm
  }
  const roof = thrown(Math.PI, 0),
    wheels = thrown(0, 0)
  assert.ok(
    roof.roofLeft > 0.005 && roof.roofRight > 0.005 && roof.roofLeft + roof.roofRight > 0.05 && roof.roofLeft <= limits.roof,
    JSON.stringify([roof.roofLeft, roof.roofRight]),
  )
  assert.deepEqual([wheels.roofLeft, wheels.dentCount], [0, 0])
})

test('the same drive takes the same damage', () => {
  const [a, b] = [1, 2].map(() => JSON.stringify(struck('front-right', 150, { seed: 5, ticks: 300 }).harm))
  assert.equal(a, b)
})

test('the panels follow the dents, stay outside in, and come back exactly', () => {
  const car = createDrivingCar(
      () => 0,
      () => 0,
    ),
    effects = createDamageEffects({ car, ...devices() })
  const first = shapes(car),
    paint = colors(car)
  let moved = 0
  const drive = struck('rear-right', 150, { each: drive => effects.observe(drive) })
  const bent = shapes(car)
  bent.forEach((shape, m) => {
    for (let i = 0; i < shape.length; i += 3) {
      const far = Math.hypot(shape[i] - first[m][i], shape[i + 1] - first[m][i + 1], shape[i + 2] - first[m][i + 2])
      if (far > 0.05) moved++
      assert.ok(far < 0.75 && Number.isFinite(far))
      // Nothing goes through to the other side of the car.
      if (first[m][i] > 0.8) assert.ok(shape[i] > 0.2)
      // The cabin keeps its shape.
      if (m === 2 && first[m][i + 1] > 1.2 && Math.abs(first[m][i + 2]) < 1.3) assert.ok(far < 0.1, `${far}`)
    }
  })
  assert.ok(moved > 500, `${moved}`)
  assert.notDeepEqual(colors(car), paint, 'the folds are darker')
  assert.ok(drive.harm.dentCount > 0)
  effects.reset()
  assert.deepEqual(shapes(car), first)
  assert.deepEqual(colors(car), paint)
  car.dispose()
})

test('a scratch still finds a panel that a dent has moved', () => {
  const car = createDrivingCar(
    () => 0,
    () => 0,
  )
  const mark = { x: 0.91, z: 0.9, normalX: 1, normalZ: 0, from: 0, to: 0.4, low: 0.3, high: 0.6, spread: 0.2, depth: 0.9, seed: 3 }
  car.dent({ x: 0.91, y: 0.5, z: 0.9, inX: -1, inY: 0, inZ: 0, depth: 0.4, wide: 0.8, tall: 0.8, seed: 1 })
  assert.ok(car.scratch(mark) > 40)
  car.dispose()
})

test('a tap does nothing, a scrape cracks at most a lens, and harder blows break more', () => {
  const zones = ['front', 'front-left', 'left', 'rear-right', 'rear'],
    counts = {}
  for (const tier of ['tap', 'scrape', 'hit', 'crash', 'wreck']) {
    const seen = (counts[tier] = {})
    for (const zone of zones)
      for (let seed = 1; seed <= 400; seed++) {
        for (const { id } of harmsIn(drawHarm({ zone, band: 'bumper', top: 3, tier, seed: seed * 7919 }))) seen[id] = (seen[id] ?? 0) + 1
      }
  }
  assert.deepEqual(counts.tap, {})
  assert.deepEqual(Object.keys(counts.scrape), ['lensCracked'])
  assert.ok(counts.hit.lensCracked > counts.hit.lampHanging)
  assert.ok(counts.crash.sideBurst > 2 * counts.hit.sideBurst && counts.wreck.sideBurst > counts.crash.sideBurst)
  assert.ok(counts.wreck.endBurst > counts.crash.endBurst && !counts.hit.endBurst)
})

test('a violent blow on a flank bursts its windows at that moment', () => {
  let whole = 0
  for (let seed = 1; seed <= 20; seed++) {
    const {
      harm: { panes },
    } = struck('right', 150, { seed, ticks: 40 })
    if (!panes[4].burst && !panes[5].burst) whole++
  }
  assert.ok(whole <= 2, `${whole} of 20 kept both`)
  const car = parked()
  inflict(car, harmBit.sideBurst, blow())
  assert.deepEqual(
    car.harm.panes.map(({ burst }) => burst),
    [false, false, false, false, true, false],
    'the struck one goes first',
  )
  for (let i = 0; i < 40; i++) suffer(car, dt)
  assert.ok(car.harm.panes[5].burst, 'the other one of the flank goes with it')
})

test('a cracked window keeps its first crack, and the next blows burst it', () => {
  const car = parked(),
    strike = blow({ ahead: 2, right: 0.2, tier: 'hit' })
  inflict(car, harmBit.endCracked, strike)
  const { crack, right } = car.harm.panes[0]
  assert.ok(crack > 0.4 && crack <= 1 && right === 0.2 && !car.harm.panes[0].burst)
  for (let i = 0; i < 2; i++) inflict(car, harmBit.endCracked, { ...strike, right: -0.4 })
  assert.ok(car.harm.panes[0].burst && car.harm.panes[0].right === 0.2)
})

test('the windows of a rolling car go one after another', () => {
  const times = [],
    car = struck('front', 5, { ticks: 1 })
  Object.assign(car.flight, { flying: true, x: 0, y: 2.2, z: 0, qx: 0, qy: 0, qz: 0, qw: 1, wx: 0, wy: 0, wz: 7 })
  Object.assign(car, { point: [-60, 0], vx: 22, vz: 0, speed: 22, verticalSpeed: 2 })
  let gone = 0
  for (let i = 0; i < 600; i++) {
    stepDrive(course, car, coast, dt)
    const now = car.harm.panes.filter(({ burst }) => burst).length
    if (now > gone) times.push(i)
    gone = now
  }
  assert.ok(gone >= 2 && times.length >= 2, `${gone} windows at ${times}`)
})

test('lamps go dark or hang on their wire, windows leave as pebbles, and a repair puts everything back', () => {
  const car = createDrivingCar(
      () => 0,
      () => 0,
    ),
    kit = devices(),
    effects = createDamageEffects({ car, ...kit }),
    drive = parked()
  effects.observe(drive)
  assert.deepEqual(kit.calls, {})
  inflict(drive, harmBit.lampHanging, blow({ ahead: -2, right: 0.8 }))
  inflict(drive, harmBit.lensBroken, blow({ ahead: 2, right: -0.8, tier: 'crash' }))
  inflict(drive, harmBit.sideBurst, blow({ tier: 'crash' }))
  assert.deepEqual(drive.harm.lamps, ['broken', 'whole', 'whole', 'hanging'])
  effects.observe(drive)
  effects.render(drive, 1 / 60)
  const { poses, looks } = car.skin
  assert.equal(looks[pieceIndex.headLeft].y, 1)
  assert.equal(looks[pieceIndex.tailRight].y, 0, 'the one that hangs is still lit')
  assert.notDeepEqual(poses[pieceIndex.tailRight].elements, poses[0].elements)
  assert.equal(looks[pieceIndex.rightFront].x, 2)
  assert.ok(kit.calls.pebbles.length > 50 && kit.calls.shatter.length === 1)
  effects.reset()
  assert.ok(looks.every(look => look.lengthSq() === 0) && poses.every(pose => pose.equals(poses[0])))
  assert.equal(kit.calls.swept.length, 1)
  const counts = Object.fromEntries(Object.entries(kit.calls).map(([key, events]) => [key, events.length]))
  effects.observe(drive, true)
  assert.equal(looks[pieceIndex.headLeft].y, 1)
  assert.equal(looks[pieceIndex.rightFront].x, 2)
  assert.deepEqual(Object.fromEntries(Object.entries(kit.calls).map(([key, events]) => [key, events.length])), counts)
  car.dispose()
})

test('a part comes loose first, hangs for a while on the move, and leaves with whatever it carries', () => {
  const car = parked(),
    strike = blow({ tier: 'hit', seed: 3 })
  inflict(car, harmBit.door, strike)
  const { doorRight, mirrorRight } = car.harm.parts
  assert.deepEqual([doorRight.state, mirrorRight.state, car.harm.hanging], ['loose', 'fixed', 1])
  for (let i = 0; i < 120 * 60; i++) suffer(car, dt)
  assert.equal(doorRight.state, 'loose', 'a car that stands keeps it')
  car.speed = 20
  let seconds = 0
  for (; doorRight.state === 'loose' && seconds < 60; seconds += dt) suffer(car, dt)
  assert.ok(seconds > 3 && seconds < 20, `${seconds}`)
  assert.deepEqual([doorRight.state, mirrorRight.state, car.harm.hanging, car.harm.panes[4].burst], ['gone', 'gone', 0, true])
  // The next blow takes off one that is loose.
  inflict(car, harmBit.frontBumper, strike)
  inflict(car, harmBit.frontBumper, strike)
  assert.equal(car.harm.parts.frontBumper.state, 'gone')
})

test('harder blows take off more parts', () => {
  const lost = tier => {
    let sum = 0
    for (let seed = 1; seed <= 200; seed++) {
      const car = parked(),
        strike = { zone: 'rear-left', band: 'bumper', top: 3, tier, seed: seed * 7919 }
      inflict(car, drawHarm(strike, ['parts']), { ahead: -1.9, right: -0.8, up: 0.5, tier, seed: strike.seed })
      sum += parts.filter(id => car.harm.parts[id].state !== 'fixed').length
      assert.ok(['frontBumper', 'grille', 'bonnet', 'doorRight'].every(id => car.harm.parts[id].state === 'fixed'))
    }
    return sum / 200
  }
  const [scrape, hit, crash, wreck] = ['scrape', 'hit', 'crash', 'wreck'].map(lost)
  assert.ok(scrape === 0 && hit > 0.1 && hit < 0.8 && crash > hit + 0.3 && wreck > crash, [scrape, hit, crash, wreck].join())
})
