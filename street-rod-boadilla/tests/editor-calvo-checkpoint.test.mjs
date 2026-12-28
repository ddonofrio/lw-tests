import assert from 'node:assert/strict'
import test from 'node:test'
import { corridorAppearance, corridorSurfaceAt } from '../src/editor/corridor-surfaces.ts'
import { createWorld, listObstacles } from '../src/game/engine/world.ts'
import { createTrack } from '../src/track.ts'
import { diskFiles } from '../tools/ai/node-world.mjs'

const directory = 'map-details/corridors'
const path = `${directory}/repair-2-casco-surfaces.json`
const frontagePath = `${directory}/repair-2-casco-frontage.json`
const surfaces = await diskFiles.json(path)
const frontage = await diskFiles.json(frontagePath)
const track = createTrack(await diskFiles.json('tracks/track-2.json'))
const gatePocket = ([x, z]) => x >= 642 && x <= 647 && z >= -54.5 && z <= -50.5

function distanceToSegment([x, z], [ax, az], [bx, bz]) {
  const dx = bx - ax,
    dz = bz - az
  const projection = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)
  const t = Math.max(0, Math.min(1, projection))
  return Math.hypot(x - ax - dx * t, z - az - dz * t)
}

test('Calvo Sotelo marks the approach and the gate with warm sidewalk finishes', () => {
  const band = { asphalt: [], paving: corridorAppearance(surfaces).stonePaving ?? [], islands: [] }
  for (const [distance, offset] of [
    [252, -3.85],
    [300, 3.35],
    [365, -3.65],
    [399, -4.35],
  ]) {
    const {
      point: [x, z],
      direction: [dx, dz],
    } = track.sample(distance)
    const point = [x - dz * offset, z + dx * offset]
    assert.equal(corridorSurfaceAt(surfaces, ...point), 'paving')
    assert.equal(corridorSurfaceAt(band, ...point), 'paving', `${distance} m sidewalk has no warm accent`)
    assert.equal(corridorSurfaceAt(band, x, z), undefined)
  }
  assert.deepEqual(track.checkpoints[0].point, track.sample(300).point)
  const patches = [
    [646.65, -52.19],
    [645.9, -50.7],
    [641.9, -54.6],
    [641.75, -49.47],
    [647.25, -70.24],
    [646.12, -64.74],
  ]
  for (const point of patches) {
    assert.equal(corridorSurfaceAt(corridorAppearance(surfaces), ...point), 'paving', `exposed terrain at ${point}`)
  }
  for (const ring of band.paving) {
    const xs = ring.map(([x]) => x),
      zs = ring.map(([, z]) => z)
    const polygon = { ...band, paving: [ring] }
    for (let x = Math.min(...xs); x <= Math.max(...xs); x += 0.2) {
      for (let z = Math.min(...zs); z <= Math.max(...zs); z += 0.2) {
        if (corridorSurfaceAt(polygon, x, z)) assert.notEqual(corridorSurfaceAt(surfaces, x, z), 'asphalt')
      }
    }
  }
})

test('the outside pocket has seating, a hedge and a tree, with all solids behind the footway', async () => {
  const bench = surfaces.benches?.find(({ point }) => gatePocket(point))
  const wall = surfaces.brickWalls?.find(run => run.every(gatePocket))
  const hedge = surfaces.hedges?.find(run => run.every(gatePocket))
  const tree = frontage.trees.find(({ point }) => gatePocket(point))
  assert.ok(bench && wall && hedge && tree, 'the checkpoint pocket needs its seat, clay edge, hedge and tree')
  assert.ok(tree.height >= 2.4)
  const beforeFiles = {
    ...diskFiles,
    json: file => {
      if (file === path) {
        return Promise.resolve({
          ...surfaces,
          benches: [],
          appearance: undefined,
          brickWalls: surfaces.brickWalls.filter(run => !run.every(gatePocket)),
          hedges: surfaces.hedges.filter(run => !run.every(gatePocket)),
        })
      }
      if (file === frontagePath) return Promise.resolve({ ...frontage, trees: frontage.trees.filter(({ point }) => !gatePocket(point)) })
      return diskFiles.json(file)
    },
  }
  const [after, before] = await Promise.all([createWorld(diskFiles, 'track-2'), createWorld(beforeFiles, 'track-2')])
  const geometry = ({ kind, ax, az, bx, bz }) => JSON.stringify([kind, ax, az, bx, bz])
  const previous = new Set(listObstacles(before).map(geometry))
  const pocket = listObstacles(after).filter(obstacle => gatePocket([obstacle.ax, obstacle.az]) && !previous.has(geometry(obstacle)))
  checkBarriers(bench, after, before, pocket)
})

function checkBarriers(bench, after, before, pocket) {
  for (const kind of ['hedge', 'parapet', 'youngTree']) {
    assert.ok(
      pocket.some(obstacle => obstacle.kind === kind),
      `missing ${kind} collision`,
    )
  }
  assert.ok(
    pocket.some(
      ({ kind, ax, az, bx, bz, top }) => kind === 'parapet' && top > 0.65 && distanceToSegment(bench.point, [ax, az], [bx, bz]) < 0.03,
    ),
    'the accessible bench must be solid independently of the clay edge',
  )
  const edges = surfaces.blockPaving.flatMap(ring => ring.map((point, index) => [point, ring[(index + 1) % ring.length]]))
  for (const { ax, az, bx, bz, radius } of pocket) {
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const point = [ax + (bx - ax) * t, az + (bz - az) * t]
      const distance = Math.min(...edges.map(([a, b]) => distanceToSegment(point, a, b)))
      assert.notEqual(corridorSurfaceAt(surfaces, ...point), 'asphalt', 'the pocket enters the carriageway')
      assert.ok(distance - radius >= 1.8, `less than 1.8 m of footway at ${point}`)
    }
  }
  for (let distance = 250; distance <= 405; distance += 0.5) {
    const {
      point: [x, z],
      direction: [dx, dz],
    } = track.sample(distance)
    for (const offset of [-1.3, 0, 1.3]) {
      const point = [x - dz * offset, z + dx * offset]
      assert.equal(after.terrain.surfaceAt(...point), before.terrain.surfaceAt(...point))
      assert.equal(after.ground(...point), before.ground(...point))
    }
  }
}
