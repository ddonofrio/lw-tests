import assert from 'node:assert/strict'
import test from 'node:test'
import { listObstacles } from '../src/game/engine/world.ts'
import { probe } from '../src/game/collision.ts'
import { surfaceNumber } from '../src/game/surfaces.ts'
import { diskFiles, loadWorld } from '../tools/ai/node-world.mjs'

const data = await diskFiles.json('map-details/corridors/martires-surfaces.json')
const world = await loadWorld('track-2')
const planters = [
  [
    [685.116, -299.142],
    [686.253, -297.258],
  ],
  [
    [687.341, -296.134],
    [688.246, -294.635],
  ],
  [
    [692.825, -286.566],
    [693.704, -285.111],
  ],
  [
    [695.496, -282.046],
    [696.633, -280.162],
  ],
]
const seat = [
  [695.026, -284.565],
  [695.801, -283.281],
]
const same = (a, b) => a.every((value, index) => Math.abs(value - b[index]) < 0.001)

test('Mártires has two short groups of solid window planters and a masonry seat', () => {
  const obstacles = listObstacles(world)
  for (const [a, b] of planters) {
    const run = data.brickWalls?.find(([first]) => same(first, a))
    assert.ok(run, `missing planter rim at ${a}`)
    assert.ok(same(run[0], run.at(-1)), `open planter rim at ${a}`)
    assert.equal(run.length, 5)
    for (const [i, edge] of run.slice(0, -1).entries()) {
      assert.equal(world.terrain.surfaceAt(...edge), surfaceNumber.paving)
      const next = run[i + 1]
      assert.ok(
        obstacles.some(o => o.kind === 'parapet' && same([o.ax, o.az], edge) && same([o.bx, o.bz], next)),
        `missing solid edge at ${edge}`,
      )
    }
    const midpoint = a.map((value, i) => (value + b[i]) / 2)
    assert.ok(
      obstacles.some(o => o.kind === 'hedge' && Math.hypot(o.ax - midpoint[0], o.az - midpoint[1]) < 1.5),
      `missing planting inside the rim at ${a}`,
    )
  }
  assert.ok(
    obstacles.some(o => o.kind === 'parapet' && same([o.ax, o.az], seat[0]) && same([o.bx, o.bz], seat[1])),
    'the masonry seat should be solid',
  )
})

test('the Mártires furniture leaves a continuous pedestrian strip and an open doorway approach', () => {
  const furniture = listObstacles(world).filter(
    o => (o.kind === 'parapet' || o.kind === 'hedge') && o.ax >= 685 && o.ax <= 698 && o.az >= -300 && o.az <= -280,
  )
  assert.ok(furniture.length >= 18)
  for (let s = 1441; s <= 1468; s += 0.25) {
    const {
      point: [x, z],
      direction: [dx, dz],
    } = world.track.sample(s)
    const heading = Math.atan2(dz, dx)
    for (const offset of [5.25, 6.25, 7.25]) {
      const point = [x + dz * offset, z - dx * offset]
      assert.equal(world.terrain.surfaceAt(...point), surfaceNumber.paving, `pedestrian strip at ${s}, ${offset}`)
      assert.ok(
        furniture.every(o => probe(...point, heading, o, {}) > 0),
        `blocked sidewalk at ${s}, ${offset}`,
      )
    }
  }
  const {
    point: [x, z],
    direction: [dx, dz],
  } = world.track.sample(1453.5)
  assert.ok(
    furniture.every(o => probe(x + dz * 9.8, z - dx * 9.8, Math.atan2(dz, dx), o, {}) > 0),
    'blocked approach to the door between the groups',
  )
})
