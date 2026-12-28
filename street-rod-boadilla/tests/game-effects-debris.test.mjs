import test from 'node:test'
import assert from 'node:assert/strict'
import { Scene, Box3, Vector3 } from 'three'
import { createDrivingCar } from '../src/game/vehicle.ts'
import { createProps } from '../src/game/props.ts'
import { exhaustLevels } from '../src/game/exhaust.ts'
import { idle, rig, left, smoke, outlets, flames, tick, glows } from './game-effects-fixtures.mjs'

test('a guided bonnet lands behind a braking car, lies flat and goes back to its place', () => {
  const scene = new Scene(),
    car = createDrivingCar(
      () => 0,
      () => 0,
    ),
    props = createProps(() => 0)
  const order = car.group.children.map(({ name }) => name)
  scene.add(car.group)
  const carrier = { x: 0, z: 0, heading: 0, vx: 40, vz: 0 }
  car.group.rotation.y = -Math.PI / 2
  car.group.updateMatrixWorld(true)
  const bonnet = car.detach('bonnet')
  props.launch(bonnet, scene, { vy: 9, spin: [7, 1, 2], radius: 0.4, guide: { back: 5, side: 1.5, carrier: () => carrier } })
  assert.equal(bonnet.parent, scene)
  const hits = []
  const centre = () => new Box3().setFromObject(bonnet, true).getCenter(new Vector3())
  for (let i = 0; i < 60 * 6; i++) {
    carrier.vx = Math.max(0, carrier.vx - 0.2)
    carrier.x += carrier.vx / 60
    props.update(1 / 60, (x, y, z, speed, heavy) => hits.push({ x: x - carrier.x, z, speed, heavy }))
  }
  assert.ok(hits.length >= 2 && hits.every(({ heavy }) => heavy))
  assert.ok(Math.abs(hits[0].x + 5) < 1 && Math.abs(hits[0].z - 1.5) < 1, `${hits[0].x} ${hits[0].z}`)
  assert.equal(props.flying, 0)
  assert.ok(centre().y < 0.1 && centre().y > 0)
  const { min, max } = new Box3().setFromObject(bonnet, true)
  assert.ok(max.y - min.y < 0.12)
  props.clear()
  car.restore()
  assert.deepEqual(
    car.group.children.map(({ name }) => name),
    order,
  )
  assert.ok(bonnet.position.distanceTo(new Vector3(0, 0.905, -1.13)) < 1e-9 && bonnet.quaternion.w > 0.999999)
  car.dispose()
})

test('smoke follows idling, lugging and damage and stops with the engine', () => {
  const levels = frame => exhaustLevels({ ...idle, ...frame })
  assert.equal(levels({ rpm: 4000, speed: 100 / 3.6, throttle: 1, gear: 3 }).rate, 0)
  assert.ok(levels({}).rate > 0)
  assert.equal(levels({ engineFailed: true, damage: 1 }).rate, 0)
  const cruising = { rpm: 4000, speed: 30, gear: 3 }
  const worn = levels({ ...cruising, damage: 0.4 }),
    broken = levels({ ...cruising, damage: 0.9 })
  assert.ok(broken.rate > worn.rate && worn.rate > 0)
  assert.ok(broken.alpha > worn.alpha && worn.blue > 0)
  const standing = levels({ rpm: 900, damage: 0.9 })
  assert.ok(standing.rate > 0 && standing.rate < broken.rate / 2 && standing.alpha < broken.alpha / 2)
  const lugging = levels({ rpm: 1300, speed: 8, throttle: 1, shudder: -0.7 })
  assert.ok(lugging.rate > 10 && lugging.shade < 0.2)
})

test('missing drive values never reach the smoke as NaN', () => {
  const { rpm, throttle, limiterCut, engineFailed, gear, speed } = idle
  const levels = exhaustLevels({ rpm, throttle, limiterCut, engineFailed, gear, speed })
  assert.ok(Object.values(levels).every(Number.isFinite))
})

test('smoke debt survives between frames and a long frame stays capped', () => {
  const steady = rig()
  steady.run({}, 1)
  for (let i = 0; i < 60; i++) steady.emit()
  const count = left(smoke(steady.particles)).length
  assert.ok(count >= 4 && count <= 6)
  assert.equal(smoke(steady.particles).length, 2 * count)
  const stalled = rig()
  stalled.run({ damage: 0.99, rpm: 3000 }, 3)
  assert.equal(left(smoke(stalled.emit(0.5))).length, 12)
})

test('opening the throttle at low revs puffs once from both pipes', () => {
  const { run, emit } = rig()
  run({ rpm: 3000, speed: 20, gear: 2 }, 0.1)
  run({ rpm: 3000, speed: 20, gear: 2, throttle: 1 }, 0.1)
  assert.equal(smoke(emit()).length, 10)
  assert.equal(smoke(emit()).length, 0)
})

test('smoke fills the gap between two frames with matching ages', () => {
  let u = 0
  const { run, emit } = rig(() => (u = (u + 0.37) % 1))
  emit()
  run({ damage: 0.99, rpm: 3000, speed: 30 }, 0.3)
  const moved = outlets.map(outlet => ({ ...outlet, x: 1 }))
  const trail = left(smoke(emit(0.1, moved)))
  assert.ok(trail.length > 5)
  assert.ok(Math.max(...trail.map(p => p.x)) - Math.min(...trail.map(p => p.x)) > 0.5)
  for (const p of trail) assert.ok(Math.abs(p.age - (1 - p.x) * 0.1) < 1e-9)
  run({ damage: 0.99, rpm: 3000, speed: 30 }, 0.3)
  const teleported = outlets.map(outlet => ({ ...outlet, x: 40 }))
  assert.ok(smoke(emit(0.1, teleported)).every(p => p.x === 40))
})

test('the rev limiter bangs repeatedly and alternates between the pipes', () => {
  for (const u of [0, 0.5, 0.999]) {
    const { run, pops } = rig(() => u)
    run({ rpm: 7700, throttle: 1, limiterCut: true, gear: 2, speed: 25 }, 2)
    assert.ok(pops.length >= 10 && pops.length <= 19, `${pops.length} pops`)
  }
  const { run, emit } = rig()
  const sides = []
  for (let i = 0; i < 30; i++) {
    run({ rpm: 7700, throttle: 1, limiterCut: true, gear: 2 }, 1 / 60)
    const fired = flames(emit())
    if (fired.length) sides.push(Math.sign(fired[0].z))
    assert.equal(new Set(fired.map(p => p.z)).size, fired.length ? 1 : 0)
  }
  assert.ok(sides.length >= 3)
  for (let i = 1; i < sides.length; i++) assert.equal(sides[i], -sides[i - 1])
})

test('a forced over-rev fires faster and harder than the limiter', () => {
  const { run, pops } = rig()
  run({ rpm: 9500, gear: 1, speed: 40 }, 2)
  assert.ok(pops.length > 20)
  assert.ok(pops.every(strength => strength >= 0.8))
})

test('lifting off at high revs crackles, while a low-rev lift and a shift stay quiet', () => {
  for (const u of [0, 0.5, 0.999]) {
    const { run, pops } = rig(() => u)
    run({ rpm: 7000, throttle: 1, gear: 3 }, 0.1)
    run({ rpm: 7000, gear: 3 }, 0.71)
    const count = pops.length
    assert.ok(count >= 2 && count <= 5)
    run({ rpm: 7000, gear: 3 }, 1)
    assert.equal(pops.length, count)
  }
  const low = rig()
  low.run({ rpm: 3000, throttle: 1, gear: 3 }, 0.1)
  low.run({ rpm: 3000, gear: 3 }, 1)
  assert.equal(low.pops.length, 0)
  // Engaging a gear closes the throttle for a moment. The driver has not lifted.
  const shift = rig()
  shift.run({ rpm: 6000, throttle: 1, gear: 2 }, 0.1)
  shift.run({ rpm: 6000, gear: 3 }, 0.06)
  shift.run({ rpm: 4500, throttle: 1, gear: 3 }, 1)
  assert.equal(shift.pops.length, 0)
})

test('a hard upshift fires both pipes once', () => {
  const { run, emit, pops } = rig()
  run({ rpm: 7000, throttle: 1, gear: 2 }, 0.1)
  run({ rpm: 7000, throttle: 1, gear: 3 }, 0.2)
  assert.deepEqual(pops, [0.8])
  assert.equal(new Set(flames(emit()).map(p => p.z)).size, 2)
  const gentle = rig()
  gentle.run({ rpm: 5000, throttle: 1, gear: 2 }, 0.1)
  gentle.run({ rpm: 5000, throttle: 1, gear: 3 }, 0.2)
  assert.equal(gentle.pops.length, 0)
})

test('a badly damaged engine misfires under throttle only', () => {
  const { run, pops } = rig(() => 0)
  run({ rpm: 3000, damage: 0.8, gear: 3 }, 0.5)
  assert.equal(pops.length, 0)
  run({ rpm: 3000, damage: 0.8, gear: 3, throttle: 1 }, 0.1)
  assert.ok(pops.length > 0)
})

test('a lost cylinder smokes from one pipe, two lost cylinders from both, with pops under throttle', () => {
  const cruising = { rpm: 3000, speed: 20, gear: 3 }
  const rate = (cylinders, pipe) => exhaustLevels({ ...idle, ...cruising, cylinders }, pipe).misfire
  assert.deepEqual([rate(4, 0), rate(4, 1), rate(3, 1)], [0, 0, 0])
  assert.ok(rate(3, 0) > 0)
  assert.ok(rate(2, 0) > rate(3, 0) && rate(2, 1) === rate(2, 0))
  for (const [cylinders, sides] of [
    [3, 1],
    [2, 2],
  ]) {
    const { run, emit } = rig()
    let born = []
    for (let i = 0; i < 120; i++) {
      run({ ...cruising, cylinders }, 1 / 60)
      born = born.concat(smoke(emit()))
    }
    assert.ok(born.length >= 16 * sides)
    assert.equal(new Set(born.map(p => Math.sign(p.z))).size, sides)
  }
  const { run, pops } = rig(() => 0.01)
  run({ ...cruising, cylinders: 2 }, 1)
  assert.equal(pops.length, 0)
  run({ ...cruising, cylinders: 2, throttle: 1 }, 1)
  assert.ok(pops.length > 0)
})

test('a dead engine drops its smoke and every pending pop', () => {
  const { run, emit, pops } = rig()
  run({ rpm: 7000, throttle: 1, gear: 3, damage: 0.9 }, 0.1)
  run({ rpm: 7000, gear: 3, damage: 0.9 }, tick)
  const before = pops.length
  run({ rpm: 6000, gear: 3, damage: 1, engineFailed: true, limiterCut: true }, 2)
  assert.equal(pops.length, before)
  assert.equal(emit().length, 0)
})

test('reset forgets pending pops, smoke and the last throttle', () => {
  const { run, emit, exhaust, pops } = rig()
  run({ rpm: 7000, throttle: 1, gear: 3, damage: 0.9 }, 0.2)
  exhaust.reset()
  run({ rpm: 7000, gear: 3 }, 1)
  assert.equal(pops.length, 0)
  assert.equal(emit().length, 0)
})

test('backfire flashes stay under three per second and respect reduced motion', () => {
  for (const reduced of [false, true]) {
    const { run, emit } = rig()
    let flashes = 0,
      flameCount = 0
    for (let i = 0; i < 60; i++) {
      run({ rpm: 9500, gear: 1 }, 1 / 60)
      const born = emit(1 / 60, outlets, reduced)
      flashes += glows(born).length
      flameCount += flames(born).length
    }
    assert.ok(flameCount > 50)
    if (reduced) assert.equal(flashes, 0)
    else assert.ok(flashes >= 1 && flashes <= 3)
  }
})

test('no engine state exceeds the particle budget of one frame', () => {
  const { run, emit } = rig(() => 0.999)
  for (const seconds of [0.01, 0.5, 3]) {
    run({ rpm: 9500, throttle: 1, damage: 0.99, limiterCut: true, shudder: 1, gear: 1 }, seconds)
    run({ rpm: 9500, damage: 0.99, gear: 2 }, seconds)
    const born = emit(seconds)
    assert.ok(born.length > 0 && born.length <= 2 * 12 + 4 * 2 * 20)
  }
})
