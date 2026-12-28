import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Group } from 'three'
import { createTrack } from '../src/track.ts'
import { createCourse } from '../src/game/course.ts'
import { createSession, idleFrame } from '../src/game/engine/session.ts'
import { departure, startCountdown } from '../src/game/engine/staging.ts'
import { driveTiming } from '../src/game/engine/timing.ts'
import { automaticParking } from '../src/game/engine/parking.ts'

const sprint = createTrack({
  version: 1,
  name: 'Practice',
  points: [
    [0, 0],
    [100, 0],
  ],
  checkpoints: [40],
})
const world = { course: createCourse(sprint), ground: () => 0 }

test('the caller chooses the car, course, staging path and instant of the start signal', () => {
  const session = createSession(world, 13, 'torino')
  const { drive } = session
  const parked = new Group()
  parked.position.set(-10, 0, 2)
  const path = departure(drive, parked)
  assert.deepEqual(path.sample(0).point, [-10, 2])
  assert.deepEqual(path.sample(1).point, drive.point)
  assert.equal(drive.model, 'torino')
  assert.equal(drive.signalAt, undefined)
  for (let tick = 0; tick < 120; tick++) session.step(idleFrame)
  assert.equal(drive.startedAt, undefined)
  assert.throws(() => startCountdown(drive, -1), RangeError)
  startCountdown(drive, 2)
  assert.ok(Math.abs(drive.signalAt - 3) < 1e-8)
  for (let tick = 0; tick < 121; tick++) session.step(idleFrame)
  assert.equal(drive.startedAt, undefined)
  for (let tick = 0; tick < 120; tick++) session.step(idleFrame)
  assert.equal(drive.startedAt, drive.signalAt)
})

test('checkpoint and finish times work without deadlines, a HUD or a start signal', () => {
  const session = createSession(world, 2, 'mini')
  const { drive } = session
  const timing = driveTiming(drive)
  for (const [gate, time] of [
    [0, 2],
    [40, 102],
    [100, 202],
  ]) {
    Object.assign(drive, { point: [gate - 0.04, 0], activeTime: time, speed: 10, gear: 1 })
    timing.observe(session.step(idleFrame))
  }
  const result = timing.snapshot()
  assert.deepEqual(result.splits.map(Math.round), [100])
  assert.equal(Math.round(result.elapsed), 200)
  assert.ok(result.topSpeed > 9 && result.distance > 0)
  assert.equal(result.elapsed, drive.finishedAt - drive.startedAt)
})

for (const entry of JSON.parse(readFileSync('public/tracks/index.json', 'utf8')).tracks) {
  test('parking returns timing and damage in the selected bay on ' + entry.id, () => {
    const track = createTrack(JSON.parse(readFileSync('public/tracks/' + entry.id + '.json', 'utf8')))
    const bay = entry.garage.bays.at(-1),
      parked = new Group()
    parked.position.set(bay.point[0], 0, bay.point[1])
    const [x, z] = entry.garage.forward
    parked.rotation.y = Math.atan2(-x, -z)
    const { drive } = createSession({ course: createCourse(track), ground: () => 0 }, 2, bay.model)
    const timing = driveTiming(drive)
    Object.assign(drive, {
      point: track.finish.point,
      heading: Math.atan2(track.finish.direction[1], track.finish.direction[0]),
      startedAt: 3,
      finishedAt: 63,
      finishSpeed: 21,
      checkpointTimes: [32],
      damage: 0.31,
    })
    timing.observe(810)
    const parking = automaticParking(track, entry.id, drive, parked, timing.snapshot())
    assert.equal(parking.step(0.1).arrival, undefined)
    const last = parking.step(parking.duration)
    assert.ok(Math.hypot(last.point[0] - bay.point[0], last.point[1] - bay.point[1]) < 1e-5)
    assert.equal(drive.speed, 0)
    assert.equal(last.arrival.elapsed, 60)
    assert.deepEqual(last.arrival.splits, [29])
    assert.equal(last.arrival.damage, 0.31)
    assert.deepEqual(last.arrival.harm, drive.harm)
    assert.notEqual(last.arrival.harm, drive.harm)
    assert.equal(last.arrival.topSpeed, 21)
    assert.equal(last.arrival.distance, 810)
    assert.equal(last.arrival.model, bay.model)
    assert.equal(parking.step(1).arrival, last.arrival)
  })
}
