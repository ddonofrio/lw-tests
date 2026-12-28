import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { streetBands } from '../src/editor/corridor-catalog.ts'
import { createTrack } from '../src/track.ts'
import { createRoute } from '../src/game/ai/route.ts'
import { createCourse, createDrive, stepDrive } from '../src/game/course.ts'
import { prepareRace } from '../src/game/race-control.ts'
import { createFinishCue } from '../src/game/finish-cue.ts'
import { createFinishScene, finishPaintSpan } from '../src/game/finish-scene.ts'
import { carFactories } from '../src/game/garage.ts'
import { surfaceNumber } from '../src/game/surfaces.ts'
import { createRoadSurface } from '../src/game/track-road-edge.ts'
import { createDrivingCar } from '../src/game/vehicle.ts'

const read = path => JSON.parse(readFileSync(new URL(`../public/tracks/${path}.json`, import.meta.url)))
const paintedSurfaces = ['nacedero', ...streetBands.map(([id]) => id)].map(id =>
  JSON.parse(readFileSync(new URL(`../public/map-details/corridors/${id}-surfaces.json`, import.meta.url))),
)
const road = createRoadSurface(paintedSurfaces)

for (const { id, race } of read('index').tracks) {
  test(`${id}: the final 200 m use the valid race progression on each route`, () => {
    const track = prepareRace(createTrack(read(id)), race)
    const route = createRoute(track),
      course = createCourse(track)
    for (const [branch, { length }] of route.branches.entries()) {
      const cue = createFinishCue(course, route)
      const drive = createDrive(course)
      const sample = (distance, point = route.pointAt(branch, distance)) => {
        drive.point = point
        cue.observe(drive, { branch, distance }, point, true)
        return cue.frame(drive.activeTime)
      }
      assert.equal(sample(length - 10).visible, false, 'the car has not qualified for the final sector')
      drive.startedAt = 0
      drive.checkpoint = course.checkpoints.length
      assert.equal(sample(length - 200.01).visible, false)
      assert.equal(sample(length - 200).visible, true)
      assert.equal(sample(length - 199.99).visible, true)
      assert.equal(sample(length - 230, course.finish.point).visible, false, 'a nearby earlier route station does not trigger the scene')
      cue.reset()
      assert.equal(cue.frame(drive.activeTime).visible, false)
    }
  })

  test(`${id}: the banner fits the painted crossing and Claudia stands on its right`, () => {
    const track = createTrack(read(id)),
      route = createRoute(track)
    const {
      point: [x, z],
      direction: [dx, dz],
    } = track.finish
    const across = finishPaintSpan(track.finish, paintedSurfaces)
    assert.ok(across[0] > -3.9 && across[0] < -3.5 && across[1] < 3.9 && across[1] > 3.5, across)
    const scene = createFinishScene(
      createCourse(track),
      route,
      () => 10,
      paintedSurfaces,
      () => 1,
    )
    const [banner, claudia] = scene.group.children
    const offsetX = claudia.position.x - x,
      offsetZ = claudia.position.z - z
    assert.ok(offsetZ * dx - offsetX * dz > across[1])
    assert.ok(Math.abs(offsetX * dx + offsetZ * dz) < 1e-9)
    assert.equal(claudia.position.y, 10)
    assert.ok([surfaceNumber.asphalt, surfaceNumber.stone].includes(road(claudia.position.x, claudia.position.z)))
    assert.ok(dx * Math.sin(claudia.rotation.y) + dz * Math.cos(claudia.rotation.y) < -0.8)
    assert.equal(banner.visible, true)
    assert.equal(claudia.visible, false)
    scene.dispose()
  })
}

const track = createTrack({
  version: 1,
  name: 'Straight',
  points: [
    [0, 0],
    [300, 0],
  ],
  checkpoints: [],
})
const course = createCourse(track)
const route = createRoute(track)

test('a visible marshal waves on the approaching straight, then lowers on a valid nose crossing', () => {
  const cue = createFinishCue(course, route),
    drive = createDrive(course)
  drive.startedAt = 0
  function observe(time, x, z, nose, clear = true) {
    drive.activeTime = time
    drive.point = [x, z]
    drive.vx = 10
    cue.observe(drive, { branch: 0, distance: Math.min(x, 300) }, nose, clear)
  }

  observe(10, 270, 8, [272, 8])
  assert.equal(cue.frame(10.5).wave, 0, 'a nearby parallel approach is not the racing straight')
  observe(11, 274, 0, [276, 0], false)
  assert.equal(cue.frame(11.5).wave, 0, 'the approaching car is obscured')
  observe(12, 280, 0, [282, 0])
  assert.equal(cue.frame(12.75).wave, 1)
  observe(13, 297, 0, [299, 0])
  observe(13.2, 299, 0, [301, 0])
  assert.equal(cue.frame(13.099).lowering, 0)
  assert.ok(cue.frame(13.101).lowering > 0)
  assert.equal(cue.frame(14).lowering, 1)
  observe(16, 275, 0, [277, 0])
  assert.equal(cue.frame(17).lowering, 1, 'a return past the finish does not restart the finish ceremony')
  cue.reset()
  assert.deepEqual(cue.frame(17), { visible: false, wave: 0, lowering: 0 })
})

test('the finish cue rejects a gap, wrong-way crossing and a crossing beyond the timed gate width', () => {
  const drive = createDrive(course)
  drive.startedAt = 0
  drive.vx = 10
  for (const [from, to, gap] of [
    [[299, 6], [301, 6], false],
    [[301, 0], [299, 0], false],
    [[299, 0], [301, 0], true],
  ]) {
    const cue = createFinishCue(course, route)
    drive.activeTime = 20
    drive.point = [298, 0]
    cue.observe(drive, { branch: 0, distance: 298 }, from, true)
    if (gap) cue.breakSweep()
    drive.activeTime = 20.1
    cue.observe(drive, { branch: 0, distance: 298.1 }, to, true)
    assert.equal(cue.frame(21).lowering, 0)
  }
})

test('each scaled road car trips the scarf with its own bumper before the race clock stops at the centre', () => {
  const reaches = []
  for (const [model, createCar] of Object.entries(carFactories)) {
    const vehicle = createDrivingCar(
      () => 0,
      () => 0,
      createCar(true),
    )
    const drive = createDrive(course, () => 0, 1, undefined, undefined, model)
    const cue = createFinishCue(course, route)
    drive.point = [293, 0]
    drive.startedAt = 0
    drive.activeTime = 20
    drive.gear = 2
    drive.vx = drive.speed = drive.forwardSpeed = 15
    const observe = () => cue.observe(drive, { branch: 0, distance: drive.point[0] }, vehicle.noseAt(drive), true)
    reaches.push(vehicle.noseAt(drive)[0] - drive.point[0])
    observe()
    let loweredAt
    for (let tick = 0; tick < 180 && drive.finishedAt === undefined; tick++) {
      stepDrive(course, drive, { throttle: false, brake: false, steer: 0 }, 1 / 120)
      observe()
      if (cue.frame(drive.activeTime).lowering > 0 && loweredAt === undefined) loweredAt = drive.activeTime
    }
    assert.ok(loweredAt < drive.finishedAt, model)
    assert.equal(drive.point[0], 300, model)
    vehicle.dispose()
  }
  assert.ok(reaches[1] > reaches[0] && reaches[0] > reaches[2], `Torino, Hatch and Mini: ${reaches}`)
})
