import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorld } from '../src/game/engine/world.ts'
import { probe } from '../src/game/collision.ts'
import { createDrive } from '../src/game/course.ts'
import { suffer } from '../src/game/damage.ts'
import { collideRivals, gridSlot, placeOnGrid } from '../src/game/multiplayer-physics.ts'
import { surfaceNumber } from '../src/game/surfaces.ts'
import { diskFiles } from '../tools/ai/node-world.mjs'

const dt = 1 / 120
const course = { start: { point: [4, 0], direction: [1, 0] }, checkpoints: [], finish: { point: [1e6, 0], direction: [1, 0] } }
const models = ['hatch', 'torino', 'mini']
const drivable = [surfaceNumber.asphalt, surfaceNumber.stone]

function driver(vx = 0, model = 'hatch') {
  return Object.assign(createDrive(course, undefined, 1, undefined, undefined, model), { vx, speed: Math.abs(vx), forwardSpeed: vx })
}

function rival(init = {}) {
  return { id: 'guest', car: 'hatch', x: 4, y: 0, z: 0, heading: Math.PI, vx: -14, vz: 0, speed: 14, steering: 0, grace: false, ...init }
}

test('all six staggered grid positions on both tracks keep every car clear of kerbs and obstacles', async () => {
  for (const track of ['track-1-v1-draft', 'track-2']) {
    const world = await createWorld(diskFiles, track)
    const { course, ground, obstacles, terrain } = world
    const {
      point: [sx, sz],
      direction: [dx, dz],
    } = course.start
    const slots = Array.from({ length: 6 }, (_, index) => gridSlot(course, index))
    const relative = slots.map(({ point: [x, z] }) => [(x - sx) * dx + (z - sz) * dz, (z - sz) * dx - (x - sx) * dz])
    for (const [index, slot] of slots.entries()) {
      const {
          point: [x, z],
          heading,
        } = slot,
        [ahead, side] = relative[index]
      assert.equal(heading, Math.atan2(dz, dx))
      assert.ok(ahead < -2.22, `${track}, slot ${index + 1} is behind the line`)
      assert.equal(Math.sign(side), index % 2 ? 1 : -1)
      if (index) assert.ok(ahead < relative[index - 1][0])
      for (const [otherAhead, otherSide] of relative.slice(0, index)) {
        assert.ok(
          Math.abs(ahead - otherAhead) > 4.44 || Math.abs(side - otherSide) > 1.84,
          `${track}, slot ${index + 1} clears all preceding cars`,
        )
      }
      for (const approach of [0, 0.8, 1.6, 2.4]) {
        const cx = x - dx * approach,
          cz = z - dz * approach
        // The Torino's bumper and every model's wheel arch fit inside this outline.
        for (const end of [-2.22, -1.11, 0, 1.11, 2.22])
          for (const across of [-0.92, 0, 0.92]) {
            const px = cx + dx * end - dz * across,
              pz = cz + dz * end + dx * across,
              lift = {}
            assert.ok(drivable.includes(terrain.surfaceAt(px, pz)), `${track}, slot ${index + 1} is on the road`)
            terrain.liftAt(px, pz, px, pz, lift)
            assert.ok(lift.height < 0.01, `${track}, slot ${index + 1} clears kerbs`)
          }
        for (const obstacle of obstacles.near(cx, cz, 3, [])) {
          assert.ok(
            probe(cx, cz, heading, { ...obstacle, radius: obstacle.radius + 0.25 }, {}) > 0,
            `${track}, slot ${index + 1} clears ${obstacle.kind}`,
          )
        }
      }
      checkModels(course, ground, obstacles, terrain, index, slot)
    }
  }
})

function checkModels(course, ground, obstacles, terrain, index, slot) {
  for (const model of models) {
    const drive = createDrive(course, ground, 1, obstacles, terrain, model)
    const [prior] = drive.wheels
    placeOnGrid(drive, course, index)
    assert.deepEqual({ point: drive.point, heading: drive.heading }, slot)
    assert.equal(drive.speed, 0)
    assert.ok(Number.isFinite(drive.bodyY))
    assert.notEqual(drive.wheels[0], prior)
    assert.ok(drive.wheels.every(wheel => drivable.includes(wheel.surface) && !wheel.recovering))
  }
}

test('a head-on blow sends both cars back and makes a damage contact', () => {
  const first = driver(14),
    second = driver(-14)
  const other = rival()
  Object.assign(second, { point: [other.x, other.z], heading: other.heading, forwardSpeed: 14 })
  collideRivals(first, [other], dt)
  collideRivals(second, [rival({ x: 0, heading: 0, vx: 14 })], dt)
  assert.ok(first.vx < 0 && second.vx > 0)
  assert.ok(first.point[0] < 0 && second.point[0] > other.x)
  assert.ok(Math.abs(first.vx + second.vx) < 1e-8)
  assert.equal(first.contacts[0]?.kind, 'rival')
  assert.equal(first.contacts[0]?.zone, 'front')
  assert.equal(second.contacts[0]?.zone, 'front')
  suffer(first, dt)
  assert.ok(first.harm.dentCount > 0)
})

test('a car striking the flank transfers speed and its mass changes the response', () => {
  const other = rival({ x: 1.2, z: 2.9, heading: -Math.PI / 2, vx: 0, vz: -18, speed: 18 })
  const light = driver(0, 'mini'),
    heavy = driver(0, 'torino')
  for (const drive of [light, heavy]) {
    collideRivals(drive, [other], dt)
    assert.ok(drive.vz < -1)
    assert.ok(drive.point[1] < 0)
    assert.ok(drive.yawRate < 0)
    assert.match(drive.contacts[0]?.zone, /right/)
  }
  assert.ok(light.vz < heavy.vz)
})

test('persistent overlap applies separation without counting the same blow each tick', () => {
  const drive = driver(14),
    other = rival()
  collideRivals(drive, [other], dt)
  for (let i = 0; i < 80; i++) {
    // Keep repeating a nearby incoming snapshot while the two drivers remain in contact.
    Object.assign(drive, { point: [0, 0], vx: 0, vz: 0, speed: 0, forwardSpeed: 0 })
    collideRivals(drive, [other], dt)
    assert.equal(drive.speed, 0)
    assert.ok(drive.point[0] < 0)
  }
  assert.equal(drive.contactCount, 1)
  for (let i = 0; i < 48; i++) collideRivals(drive, [], dt)
  Object.assign(drive, { point: [0, 0], vx: 14, speed: 14, forwardSpeed: 14 })
  collideRivals(drive, [other], dt)
  assert.equal(drive.contactCount, 2)
})

test('recovery protection and vertical separation keep cars from touching', () => {
  for (const { localGrace, other } of [
    { localGrace: 1, other: rival() },
    { localGrace: 0, other: rival({ grace: true }) },
    { localGrace: 0, other: rival({ y: 2 }) },
  ]) {
    const drive = driver(14)
    drive.collisionGrace = localGrace
    collideRivals(drive, [other], dt)
    assert.equal(drive.vx, 14)
    assert.deepEqual(drive.point, [0, 0])
    assert.equal(drive.contactCount, 0)
  }
})
