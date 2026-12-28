import test from 'node:test'
import assert from 'node:assert/strict'
import { createDrivingCar } from '../src/game/vehicle.ts'
import { Scene, Mesh, BoxGeometry } from 'three'
import { devices, parked, blow, rolling, front, coast, dt, course } from './game-damage-fixtures.mjs'
import { createLooseParts } from '../src/game/loose-parts.ts'
import { pieceIndex } from '../src/car-parts.ts'
import { inflict, suffer } from '../src/game/damage.ts'
import { harmBit, drawHarm, harmOutcomes, harmsIn } from '../src/game/damage-outcomes.ts'
import { createLimpingWheels } from '../src/game/limping-wheels.ts'
import { stepDrive } from '../src/game/course.ts'
import { audioLevels } from '../src/game/sound.ts'
import { createRadiatorSteam } from '../src/game/radiator-steam.ts'
import { kinds, createObstacles, lineOfSight } from '../src/game/collision.ts'
import { createProps } from '../src/game/props.ts'

test('a loose part moves with one end on the car, a lost one lies on the road, and a repair brings them back', () => {
  const car = createDrivingCar(
      () => 0,
      () => 0,
    ),
    scene = new Scene(),
    kit = devices()
  scene.add(car.group)
  const sound = { ...kit.sound, clang() {}, knock() {}, tube() {}, hold: (voice, level) => (kit.calls.hold ??= []).push([voice, level]) }
  const loose = createLooseParts({ car, scene, ground: () => 0, particles: kit.particles, sound }),
    drive = parked()
  Object.assign(drive, { speed: 20, forwardSpeed: 20, vx: 20 })
  const pose = name => car.skin.poses[pieceIndex[name]],
    first = pose('body').clone(),
    bumper = car.group.getObjectByName('RearBumper'),
    at = bumper.position.clone()
  const strike = blow({ ahead: -1.9, right: 0.8, tier: 'hit', seed: 3 })
  inflict(drive, harmBit.door | harmBit.rearBumper, strike)
  for (let i = 0; i < 60; i++) {
    loose.observe(drive)
    loose.render(drive, 1 / 60)
  }
  assert.ok(!pose('doorRight').equals(first) && !pose('mirrorRight').equals(first), 'the mirror swings with its door')
  assert.ok(bumper.position.distanceTo(at) > 0.05 && kit.calls.emit.length > 20, 'the bumper drags with sparks')
  assert.ok(kit.calls.hold.at(-1)[1] > 0.5)
  inflict(drive, harmBit.door | harmBit.rearBumper, strike)
  loose.observe(drive)
  assert.equal(scene.children.length, 4, 'the door, its mirror and the bumper fly')
  assert.ok(!bumper.visible && pose('doorRight').elements[0] === 0)
  for (let i = 0; i < 600; i++) loose.render(drive, 1 / 60)
  for (const mesh of scene.children.slice(1)) {
    mesh.geometry.computeBoundingBox()
    const y = mesh.localToWorld(mesh.geometry.boundingBox.getCenter(mesh.position.clone())).y
    assert.ok(y > 0 && y < 0.4, `${y}`)
  }
  loose.reset()
  assert.ok(scene.children.length === 1 && bumper.visible && bumper.position.equals(at) && pose('doorRight').equals(first))
  loose.observe(drive, true)
  assert.equal(scene.children.length, 1, 'returning to a saved car must not launch its missing parts again')
  assert.ok(!bumper.visible && pose('doorRight').elements[0] === 0)
  loose.reset()
  assert.ok(bumper.visible && pose('doorRight').equals(first))
  car.dispose()
})

test('the pieces that can leave are cut out without changing the car', () => {
  const car = createDrivingCar(
      () => 0,
      () => 0,
    ),
    door = car.copyPiece('doorRight')
  door.geometry.computeBoundingBox()
  const { min, max } = door.geometry.boundingBox
  assert.ok(min.x > 0.6 && max.x < 0.95 && min.y > 0.3 && max.y < 0.95 && max.z - min.z > 1.1 && max.z - min.z < 1.25)
  car.dispose()
})

test('a whole car drives exactly as if there were no damage at all', () => {
  const plain = rolling(0, 4, { input: { throttle: true, brake: false, steer: 0.4 } })
  const marked = rolling(harmBit.lensBroken | harmBit.sideBurst | harmBit.door, 4, { input: { throttle: true, brake: false, steer: 0.4 } })
  for (const key of ['point', 'heading', 'speed', 'sideslip', 'bodyY', 'pitch', 'roll', 'rpm'])
    assert.deepEqual(marked[key], plain[key], key)
  assert.ok(!marked.harm.lame && marked.harm.limbs.every(({ hold, drag, drop }) => hold === 1 && !drag && !drop))
})

test('each trouble of a wheel slows the car and pulls it to that side, and the driver can hold it', () => {
  const plain = rolling(0, 2)
  for (const id of ['wingJam', 'flatTyre', 'bentWheel', 'lostWheel'])
    for (const ahead of [1.9, -1.9]) {
      const right = rolling(harmBit[id], 2, { at: { ...front, ahead } }),
        left = rolling(harmBit[id], 2, { at: { ...front, ahead, right: -0.8 } })
      assert.ok(right.speed < plain.speed - 1.5, `${id}: ${right.speed}`)
      if (id !== 'bentWheel')
        assert.ok(right.heading > 0.05 && right.heading < 0.5 && Math.abs(right.heading + left.heading) < 0.01, `${id}: ${right.heading}`)
      const held = rolling(harmBit[id], 2, { at: { ...front, ahead }, input: { ...coast, steer: -1 } })
      assert.ok(held.heading < -0.1, `${id}: ${held.heading}`)
    }
  const steered = rolling(harmBit.bentSteering, 2)
  assert.ok(steered.heading > 0.05 && steered.speed > plain.speed - 1)
})

test('a car without a wheel still moves, badly, and its corner hangs low', () => {
  const car = rolling(harmBit.lostWheel, 5, {
    kmh: 0,
    at: { ...front, ahead: -1.9 },
    input: { throttle: true, brake: false, steer: 0 },
    each: car => {
      car.gear = 1
    },
  })
  assert.ok(car.speed * 3.6 > 15 && car.speed * 3.6 < 110, `${car.speed * 3.6}`)
  const [fl, , , rr] = rolling(harmBit.lostWheel, 2, { at: { ...front, ahead: -1.9 } }).wheels
  assert.ok(rr.drop > 0.2 && fl.drop === 0)
  assert.ok(rolling(harmBit.lostWheel, 2).roll < -0.04)
})

test('a jammed tyre rubs itself free or bursts, and a flat one goes to pieces', () => {
  const ends = new Set()
  for (let seed = 1; seed <= 12; seed++) {
    const car = rolling(harmBit.wingJam, 0, { at: { ...front, seed } }),
      limb = car.harm.limbs[1]
    assert.ok(limb.jam >= 4 && limb.jam <= 9)
    for (let i = 0; i < 120 * 10; i++) {
      car.speed = 10
      suffer(car, dt)
    }
    assert.equal(limb.jam, 0)
    ends.add(limb.flat)
    for (let i = 0; i < 120 * 30; i++) suffer(car, dt)
    assert.equal(limb.rim, limb.flat)
    assert.equal(car.harm.lame, limb.flat)
  }
  assert.equal(ends.size, 2)
})

test('wheels break from a hit on, seldom before a crash, and only a wreck takes one off', () => {
  const share = tier => {
    let lame = 0,
      lost = 0
    for (let seed = 1; seed <= 600; seed++) {
      const mask = drawHarm({ zone: 'front-right', band: 'bumper', top: 3, tier, seed: seed * 7919 }, ['wheels'])
      if (mask) lame++
      if (mask & harmBit.lostWheel) lost++
    }
    return [lame / 600, lost]
  }
  const [scrape, hit, crash, wreck] = ['scrape', 'hit', 'crash', 'wreck'].map(share)
  assert.equal(scrape[0], 0)
  assert.ok(hit[0] > 0.05 && hit[0] < 0.25 && crash[0] > 0.5 && wreck[0] > 0.8, [hit, crash, wreck].join(' '))
  assert.ok(!hit[1] && !crash[1] && wreck[1] > 30)
})

test('the wheels show it: smoke, a bare rim, a wheel that rolls away, and whole again after a repair', () => {
  const car = createDrivingCar(
      () => 0,
      () => 0,
    ),
    scene = new Scene(),
    kit = devices()
  scene.add(car.group)
  const sound = { clang() {}, knock() {}, thud() {}, pop() {}, hold: (voice, level) => (kit.calls.hold ??= []).push([voice, level]) }
  const wheels = createLimpingWheels({ car, scene, ground: () => 0, particles: kit.particles, debris: kit.debris, sound }),
    drive = rolling(0, 0)
  const show = frames => {
    for (let i = 0; i < frames; i++) {
      wheels.observe(drive)
      wheels.render(drive, 1 / 60)
    }
  }
  show(5)
  assert.deepEqual(kit.calls, {})
  inflict(drive, harmBit.wingJam, front)
  show(30)
  assert.ok(kit.calls.emit.length > 10 && kit.calls.hold.at(-1)[0] === 'howl')
  inflict(drive, harmBit.lostWheel, front)
  show(1)
  assert.equal(scene.children.length, 2)
  show(120)
  assert.deepEqual(kit.calls.hold.at(-1), ['rim', 1])
  const axles = car.group.children.filter(child => child.type === 'Group').map(({ children: [axle] }) => axle)
  assert.deepEqual(
    axles.map(({ visible }) => visible),
    [true, false, true, true],
  )
  wheels.reset()
  assert.ok(axles.every(({ visible }) => visible) && scene.children.length === 1)
  assert.deepEqual(kit.calls.hold.at(-1), ['rim', 0])
  car.dispose()
})

test('a burst radiator stops the engine a few seconds later, and the car coasts to a stop without a failure', () => {
  const nose = blow({ ahead: 2, right: 0, tier: 'crash' }),
    gas = { throttle: true, brake: false, steer: 0 }
  const car = rolling(harmBit.radiator, 2, {
    kmh: 40,
    at: nose,
    input: gas,
    each: car => {
      car.gear = 2
    },
  })
  assert.ok(car.harm.steaming > 1.9 && !car.harm.dead && car.speed * 3.6 > 45)
  for (let i = 0; i < 5 * 120; i++) stepDrive(course, car, gas, dt)
  assert.ok(car.harm.dead && car.throttle === 0)
  const { speed } = car
  for (let i = 0; i < 25 * 120; i++) stepDrive(course, car, gas, dt)
  assert.ok(car.speed < 0.3 && speed > 10 && car.rpm === 0, `${speed} ${car.speed} ${car.rpm}`)
  assert.deepEqual([car.failures, car.engineFailed, car.combos, car.extras, car.failureSeverity], [0, false, 0, 0, 0])
  assert.equal(audioLevels(car).engine, 0)
})

test('only hard blows at the front burst the radiator', () => {
  const share = (zone, tier) => {
    let burst = 0
    for (let seed = 1; seed <= 400; seed++)
      if (drawHarm({ zone, band: 'bumper', top: 3, tier, seed: seed * 7919 }) & harmBit.radiator) burst++
    return burst / 400
  }
  assert.ok(share('front', 'crash') > 0.2 && share('front', 'wreck') > 0.5 && share('front-left', 'crash') < share('front', 'crash'))
  assert.equal(share('front', 'hit') + share('rear', 'wreck') + share('left', 'wreck'), 0)
})

test('the steam blows hard until the engine stops, dies away, and ends with a repair', () => {
  const car = createDrivingCar(
      () => 0,
      () => 0,
    ),
    calls = [],
    levels = []
  const steam = createRadiatorSteam({
    car,
    particles: { emit: puff => calls.push(puff) },
    sound: { hold: (_, level) => levels.push(level), pop() {}, knock() {}, clang() {} },
  })
  const drive = parked(),
    second = () => {
      calls.length = 0
      for (let i = 0; i < 60; i++) steam.render(drive, 1 / 60)
      return calls.length
    }
  assert.equal(second(), 0)
  Object.assign(drive.harm, { steaming: 1, life: 4 })
  const hard = second()
  Object.assign(drive.harm, { steaming: 20, dead: true })
  const soft = second()
  Object.assign(drive.harm, { steaming: 60 })
  assert.ok(hard > 60 && soft > 5 && soft < hard / 2 && second() === 0)
  steam.reset()
  assert.equal(levels.at(-1), 0)
  car.dispose()
})

test('every obstacle draws from the catalogue, and nothing small does more than its blow allows', () => {
  assert.equal(new Set(harmOutcomes.map(({ index }) => index)).size, harmOutcomes.length)
  const seen = {}
  for (const kind of Object.keys(kinds)) {
    let mask = 0
    for (let seed = 1; seed <= 60; seed++) {
      const car = parked(),
        radius = 0.15
      car.contacts.push({
        serial: ++car.contactCount,
        kind,
        zone: 'front',
        band: 'bumper',
        ahead: 2,
        right: 0,
        up: 0.5,
        bottom: 0,
        top: 1.2,
        closing: 40,
        normalAhead: 1,
        normalRight: 0,
        normalUp: 0,
        aloft: false,
        tier: 'wreck',
        outcome: kinds[kind].outcomes[0].bit,
        seed: seed * 7919,
        radius,
      })
      suffer(car, dt)
      mask |= car.harm.outcomes
    }
    seen[kind] = harmsIn(mask).length
  }
  assert.ok(
    Object.values(seen).every(count => count > 0),
    JSON.stringify(seen),
  )
  assert.ok(seen.wall > seen.plate, JSON.stringify(seen))
})

test('a part that flies off bounces back from a wall', () => {
  const walls = createObstacles()
  walls.add({ kind: 'wall', at: [6, -8], to: [6, 8], radius: 0.15, base: 0, bottom: 0, top: 4 })
  for (const [sight, passes] of [
    [undefined, true],
    [lineOfSight(walls, 0.1), false],
  ]) {
    const scene = new Scene(),
      props = createProps(() => 0, 1, sight),
      mesh = new Mesh(new BoxGeometry(0.4, 0.1, 0.4))
    mesh.position.set(0, 1, 0)
    props.launch(mesh, scene, { vx: 14, vy: 3, vz: 1, spin: [3, 0, 0], radius: 0.15 })
    for (let i = 0; i < 240; i++) props.update(1 / 60)
    assert.equal(mesh.position.x > 6, passes, `${mesh.position.x}`)
    assert.ok(Math.abs(mesh.position.y) < 0.3)
  }
})
