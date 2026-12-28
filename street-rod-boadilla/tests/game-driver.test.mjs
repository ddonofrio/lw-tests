import test from 'node:test'
import assert from 'node:assert/strict'
import { buildFigure } from '../src/characters/figure.ts'
import { driver } from '../src/characters/driver.ts'
import { Mesh, Vector3 } from 'three'
import { createRig } from '../src/characters/rig.ts'
import { driverTouches, driverPoses } from '../src/characters/driver-poses.ts'
import { cockpit } from '../src/rally-car.ts'
import { shown, moving, coast, wallAt, course, dt, picture, run, trunkAt, planned } from './game-driver-fixtures.mjs'
import { stepDrive } from '../src/game/course.ts'
import { driverEvents, drawDriverEvent, driverBit } from '../src/game/driver-events.ts'
import { requestShift } from '../src/game/dynamics.ts'

test('the driver is one skinned mesh within his budget', () => {
  const figure = buildFigure(driver)
  let meshes = 0
  figure.group.traverse(object => {
    if (object instanceof Mesh) meshes++
  })
  assert.equal(meshes, 1)
  assert.ok(figure.triangles < 7000, `${figure.triangles}`)
  assert.ok(Math.abs(figure.scale * driver.drawnHeight - 2.1) < 1e-9)
})

test('the rig bends an arm and a leg to a place, knees ahead and elbows behind', () => {
  const figure = buildFigure(driver),
    rig = createRig(driver, figure, driverTouches),
    at = new Vector3(),
    joint = new Vector3()
  figure.group.position.set(3, 1.1, -2)
  figure.group.quaternion.setFromAxisAngle(new Vector3(0, 1, 0), 0.7)
  rig.pose(driverPoses.stand)
  rig.write()
  const ahead = new Vector3(0, 0, 1).applyQuaternion(figure.group.quaternion),
    behind = ahead.clone().negate()
  for (const [limb, end, middle, pole] of [
    ['legL', 'footL', 'shinL', ahead],
    ['armR', 'handR', 'foreArmR', behind],
  ]) {
    const hip = rig.limbs[limb].upper.getWorldPosition(new Vector3()),
      target = hip.clone().add(new Vector3(0.1, -0.4, 0.1))
    rig.reach(limb, target, pole)
    assert.ok(figure.bones[end].getWorldPosition(at).distanceTo(target) < 1e-6, limb)
    const half = hip.clone().add(target).multiplyScalar(0.5)
    assert.ok(figure.bones[middle].getWorldPosition(joint).sub(half).dot(pole) > 0.1, limb)
  }
})

test('his hands stay on the wheel, and the wheel turns with the steering', () => {
  const {
      wheel: { at, radius },
    } = cockpit,
    middle = new Vector3(...at),
    hand = new Vector3()
  let turned = 0
  shown(moving(60), 1.5, {
    input: { ...coast, steer: 1 },
    each({ car, show }) {
      for (const name of ['handL', 'handR']) {
        const far = car.group.worldToLocal(show.figure.bones[name].getWorldPosition(hand)).distanceTo(middle)
        assert.ok(far > 0.7 * radius && far < radius + 0.13, `${name} ${far}`)
      }
      turned = car.skin.poses.at(-1).elements[0]
    },
  })
  assert.ok(turned < 0.95)
})

test('he leans out of a corner, and goes forward when the brakes bite', () => {
  const places = (input, kmh = 90) => {
    let last
    shown(moving(kmh), 0.8, {
      input,
      each({ head }) {
        last = head.clone()
      },
    })
    return last
  }
  const still = places(coast),
    right = places({ ...coast, steer: 1 }),
    left = places({ ...coast, steer: -1 }),
    braking = places({ ...coast, brake: true })
  assert.ok(right.x < still.x - 0.02 && left.x > still.x + 0.02, `${left.x} ${still.x} ${right.x}`)
  assert.ok(braking.z < still.z - 0.02)
})

test('a blow throws him towards what the car struck', () => {
  const reach = kmh => {
    let first,
      most = 0
    shown(moving(kmh, [wallAt(5)]), 1, {
      each({ head }) {
        first ??= head.z
        most = Math.max(most, first - head.z)
      },
    })
    return most
  }
  const mild = reach(35),
    hard = reach(100)
  assert.ok(mild > 0.04 && hard > mild + 0.05, `${mild} ${hard}`)
})

test('the driver on the screen never changes the drive', () => {
  const plain = moving(150, [wallAt(9)], 4),
    watched = moving(150, [wallAt(9)], 4)
  for (let i = 0; i < 360; i++) stepDrive(course, plain, coast, dt)
  shown(watched, 3)
  assert.equal(picture(watched), picture(plain))
})

test('the catalogue of the driver keeps its bits, and every event has something to follow', () => {
  driverEvents.forEach(({ id, index, bit, after }, i) => {
    assert.equal(index, i, id)
    assert.equal(bit, 1 << i, id)
    for (const name of after)
      assert.ok(
        driverEvents.some(one => one.id === name || one.group === name),
        `${id} after ${name}`,
      )
  })
  const daze = driverEvents.find(({ id }) => id === 'daze'),
    next = new Set()
  for (let seed = 1; seed < 60; seed++) next.add(drawDriverEvent(daze, 'wheels', seed, 1).id)
  assert.deepEqual([...next].sort(), ['getUp', 'staySitting'])
})

test('a square blow against a trunk throws him out now and then, and always the same way', () => {
  let thrown = 0,
    all = 0
  for (let seed = 1; seed <= 120; seed++) {
    const drive = run(moving(150, [trunkAt(5)], seed), 0.5)
    if (drive.wreck.cause !== 'square') continue
    all++
    if (drive.pilot.aboard) continue
    thrown++
    assert.ok(drive.harm.panes[0].burst)
    assert.equal(picture(run(moving(150, [trunkAt(5)], seed), 0.5)), picture(drive))
  }
  assert.ok(all > 80 && thrown / all > 0.03 && thrown / all < 0.2, `${thrown} of ${all}`)
})

test('in front of a house he stays in the car, and a mild blow never throws him', () => {
  assert.ok(run(planned(moving(150, [wallAt(6)]), 'throwAhead'), 1).pilot.aboard)
  assert.ok(run(planned(moving(35, [trunkAt(6)]), 'throwAhead'), 1).pilot.aboard)
})

test('a car without a driver answers nothing, and its steering comes back', () => {
  const free = moving(90),
    full = { throttle: true, brake: false, steer: 1 }
  run(free, 0.5, full)
  assert.ok(Math.abs(free.steering) > 0.05)
  free.pilot.aboard = false
  const { speed, gear } = free
  requestShift(free, 2)
  run(free, 2, full)
  assert.ok(Math.abs(free.steering) < 0.01 && free.speed < speed && free.speed > 5)
  assert.equal(free.gear, gear)
  // The same car without anybody touching a thing does the same.
  const still = moving(90),
    held = moving(90)
  still.pilot.aboard = held.pilot.aboard = false
  assert.equal(picture(run(still, 2)), picture(run(held, 2, { throttle: true, brake: true, steer: -1 })))
})

test('thrown out he tumbles, never sinks into the ground, keeps clear of the car and sits up', () => {
  const drive = planned(moving(150, [trunkAt(5)], 3), 'throwAhead', 'staySitting'),
    plain = planned(moving(150, [trunkAt(5)], 3), 'throwAhead', 'staySitting')
  let highest = 0,
    turned = 0,
    least = Infinity,
    last
  shown(drive, 9, {
    each({ show }) {
      if (drive.pilot.aboard) return
      const { body, cast } = show,
        { at } = body
      highest = Math.max(highest, at.y)
      turned = Math.max(turned, body.pitch)
      if (drive.pilot.age > 0.2)
        least = Math.min(
          least,
          body.rig.clearance(() => 0, 0),
        )
      last = { x: at.x, y: at.y, z: at.z, pitch: body.pitch, cast }
    },
  })
  run(plain, 9)
  assert.equal(picture(drive), picture(plain))
  assert.ok(highest > 1.8 && turned > 6, `${highest} ${turned}`)
  assert.ok(least > -0.03, `${least}`)
  assert.equal(driverEvents[drive.pilot.event].id, 'staySitting')
  assert.ok(last.y < 0.5 && Math.abs(last.pitch - 4 * Math.PI) < 0.1, JSON.stringify(last))
  assert.ok(last.x > 7 && Math.hypot(last.x - 5, last.z) > 1)
})

test('out of a rolling car he goes through a side window that has burst', () => {
  const roll = moving(100, [], 2)
  roll.flight.plan = 'roof'
  roll.obstacles.add({ kind: 'bollard', at: [4, 0.55], radius: 0.11, base: 0, bottom: 0, top: 1 })
  run(planned(roll, 'throwSide'), 4)
  assert.equal(roll.pilot.aboard, false)
  assert.ok(roll.pilot.begun & driverBit.throwSide)
  assert.ok(roll.harm.panes[roll.pilot.side < 0 ? 2 : 4].burst)
})
