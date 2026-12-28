import assert from 'node:assert/strict'
import test from 'node:test'
import { prepareGrid, startGrid } from '../game/ai-grid.mjs'
import { gridSlot } from '../src/game/multiplayer-physics.ts'
import { pulloutSeconds } from '../src/game/multiplayer.ts'
import { signalSeconds } from '../src/game/starter.ts'
import { predictDriver } from '../src/game/ai/pack-prediction.ts'
import { tickSeconds } from '../src/game/clock.ts'
import { carPhysics, lockedRpm } from '../src/game/car-physics.ts'
import { racingShift } from '../src/game/ai/pack-driver.ts'

test('the Mini upshifts inside the perfect range and downshifts into the torque band', () => {
  const model = 'mini'
  const { maxRpm, perfectMargin, downshiftBand } = carPhysics[model]
  for (let gear = 1; gear < 5; gear++) {
    const frame = {}
    const ratio = lockedRpm(1, gear, model)
    const car = { model, gear, forwardSpeed: (maxRpm - perfectMargin[gear] - 1) / ratio }
    racingShift(car, frame)
    assert.equal(frame.shift, undefined)
    car.forwardSpeed = (maxRpm - 5) / ratio
    racingShift(car, frame)
    assert.equal(frame.shift, gear + 1)
    car.gear++
    car.forwardSpeed = (downshiftBand[1] - 1) / ratio
    racingShift(car, frame)
    assert.equal(frame.shift, gear)
  }
})

const players = ['hatch', 'mini', 'mini', 'mini', 'mini', 'mini'].map((car, index) => ({ id: String(index), car, ai: index > 0 }))

for (const track of ['track-1-v1-draft', 'track-2'])
  test(track + ' AI drivers line up, race and report a result', async () => {
    const { town, go } = await prepareRaceGrid(track)

    // Place the human across the front bumper during the launch. Recovery ghosts and
    // stale packets should leave the same trajectory as an empty lane.
    function launch(grace, age) {
      const solo = startGrid(town, players.slice(0, 2), 0)
      solo.advance(go + 1000)
      const { pose } = solo.snapshot()[0]
      const obstacle = {
        ...pose,
        id: 'human',
        speed: 0,
        vx: 0,
        vz: 0,
        grace,
        x: pose.x + Math.cos(pose.heading) * 3.8,
        z: pose.z + Math.sin(pose.heading) * 3.8,
      }
      solo.human({ driver: 'human', pose: obstacle, poseAt: go + 1000 - age })
      solo.advance(go + 1200)
      return solo.snapshot()[0].pose.speed
    }
    const clear = launch(true, 0)
    assert.equal(launch(false, 600), clear)
    assert.ok(launch(false, 0) < clear)
    if (track === 'track-2') {
      const { default: models } = await import('../src/game/ai/models/track-2-packs.json', { with: { type: 'json' } })
      for (const { count, total } of models) {
        // One bot with two human slots still uses the original pack model.
        const pack = count === 6 ? players.map(p => ({ ...p, ai: true, car: 'mini' })) : players.slice(0, count + 1)
        if (count === 1) pack.push({ id: 'guest', car: 'mini' })
        const trial = startGrid(town, pack, 0)
        trial.advance(90000)
        const runs = trial.snapshot().map(p => p.result)
        assert.equal(runs.filter(r => r.outcome === 'finish').length, count)
        assert.ok(Math.abs(runs.reduce((sum, r) => sum + r.elapsed, 0) / count - total) < 1e-6)
      }
    }
  })

async function prepareRaceGrid(track) {
  const town = await prepareGrid(track)
  const grid = startGrid(town, players, 0)
  const go = 1000 * (pulloutSeconds + signalSeconds)
  const solo = startGrid(town, players.slice(0, 2), 0)
  const prediction = predictDriver(town, track, '1', 1, 1)
  let pose
  for (let tick = 1; tick <= 1200; tick++) {
    solo.step()
    pose = prediction.tick(tick * tickSeconds, [])
    if (tick % 24 === 0 && tick < 600) {
      const [packet] = solo.snapshot()
      prediction.correct(packet.pose, packet.poseAt, 0)
      prediction.correct({ ...packet.pose, x: -300 }, packet.poseAt - 1, 0)
    }
  }
  const [{ pose: server }] = solo.snapshot()
  assert.ok(pose.speed > 5)
  assert.ok(Math.hypot(pose.x - server.x, pose.z - server.z) < 1)
  const [{ drive, controls }] = solo.bots
  const before = town.route.locate(drive.point)
  drive.heading = before.heading + Math.PI
  drive.contactCount++
  drive.speed = drive.forwardSpeed = 0
  for (let tick = 0; tick < 40; tick++) assert.equal(controls.recover(), false)
  assert.ok(Array.from({ length: 5 }, () => controls.recover()).some(Boolean))
  assert.ok(drive.collisionGrace > 0)
  assert.ok(town.route.locate(drive.point).distance <= before.distance)
  assert.ok(Math.cos(drive.heading - before.heading) > 0.9)
  grid.advance(go)
  const staged = grid.snapshot()
  assert.equal(staged.length, 5)
  for (const { id, pose } of staged) {
    const { point } = gridSlot(town.course, Number(id))
    assert.ok(Math.hypot(pose.x - point[0], pose.z - point[1]) < 0.2)
    assert.ok(pose.speed < 0.15)
  }
  grid.advance(go + 4000)
  assert.ok(grid.snapshot().every(({ pose }, index) => Math.hypot(pose.x - staged[index].pose.x, pose.z - staged[index].pose.z) > 5))
  grid.advance(go + 90000)
  const results = grid.snapshot().map(player => player.result)
  assert.ok(results.every(Boolean))
  assert.ok(
    results.some(result => result.outcome === 'finish'),
    JSON.stringify(results),
  )
  return { town, go }
}
