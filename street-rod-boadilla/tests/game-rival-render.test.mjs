import assert from 'node:assert/strict'
import test from 'node:test'
import { prepareGrid, startGrid } from '../game/ai-grid.mjs'
import { predictDriver } from '../src/game/ai/pack-prediction.ts'
import { tickSeconds } from '../src/game/clock.ts'
import { signalSeconds } from '../src/game/starter.ts'

const town = await prepareGrid('track-2')
const cars = [
  { id: 'human', car: 'mini' },
  { id: 'ai', ai: true, car: 'mini' },
]

test('AI visuals interpolate at the player clock and absorb a delayed correction without a jump', () => {
  const ai = predictDriver(town, 'track-2', 'ai', 1, 1)
  const server = startGrid(town, cars, 0)
  for (let i = 1; i <= (signalSeconds + 3) * 120; i++) {
    server.step()
    ai.tick(i * tickSeconds, [])
  }
  function sample(f) {
    let result
    ai.render(
      {
        render(from, drive, blend) {
          result = [from.x, from.z].map((x, i) => x + (drive.point[i] - x) * blend)
        },
      },
      f,
    )
    return result
  }
  const start = sample(0),
    mid = sample(0.5),
    end = sample(1)
  assert.ok(Math.hypot(end[0] - start[0], end[1] - start[1]) > 0.1)
  assert.ok(Math.abs((start[0] + end[0]) / 2 - mid[0]) < 1e-6)
  const [packet] = server.snapshot()
  ai.correct({ ...packet.pose, x: packet.pose.x + 1.4 }, packet.poseAt, 0)
  assert.deepEqual(sample(1), end)
  ai.tick(signalSeconds + 3 + tickSeconds, [])
  const next = sample(1)
  const discontinuity = Math.hypot(...next.map((p, i) => p - 2 * end[i] + start[i]))
  assert.ok(discontinuity < 0.018, String(discontinuity))
})

test('delayed updates with small errors leave the predicted corner unchanged', () => {
  const ai = predictDriver(town, 'track-2', 'ai', 1, 1)
  const reference = predictDriver(town, 'track-2', 'ai', 1, 1)
  const server = startGrid(town, cars, 0)
  const queue = []
  for (let i = 1; i < (signalSeconds + 8) * 120; i++) {
    server.step()
    if (i % 24 === 0) queue.push(server.snapshot()[0])
    if (queue.length > 1 && i % 24 === 4) {
      const { pose, poseAt } = queue.shift()
      ai.correct({ ...pose, x: pose.x + 0.08 }, poseAt, 233)
    }
    const pose = ai.tick(i * tickSeconds, [])
    const clean = reference.tick(i * tickSeconds, [])
    assert.ok(Math.hypot(pose.x - clean.x, pose.z - clean.z) < 0.001, String(i))
  }
})
