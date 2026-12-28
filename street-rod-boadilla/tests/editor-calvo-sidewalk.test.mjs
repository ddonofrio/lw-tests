import assert from 'node:assert/strict'
import test from 'node:test'
import { corridorAppearance, corridorSurfaceAt } from '../src/editor/corridor-surfaces.ts'
import { createWorld, listObstacles } from '../src/game/engine/world.ts'
import { probe } from '../src/game/collision.ts'
import { createTrack } from '../src/track.ts'
import { diskFiles } from '../tools/ai/node-world.mjs'

const path = 'map-details/corridors/repair-2-casco-surfaces.json'
const surfaces = await diskFiles.json(path)

function sidewalkPoint(track, distance, offset) {
  const {
    point: [x, z],
    direction: [dx, dz],
  } = track.sample(distance)
  return [x + dz * offset, z - dx * offset]
}

function gap([x, z], [ax, az], [bx, bz]) {
  const dx = bx - ax,
    dz = bz - az
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)))
  return Math.hypot(x - ax - t * dx, z - az - t * dz)
}

test('Calvo Sotelo has a continuous warm border on the left sidewalk only', async () => {
  const track = createTrack(await diskFiles.json('tracks/track-2.json'))
  const appearance = corridorAppearance(surfaces)
  assert.ok(appearance.stonePaving?.length, 'the warm sidewalk band is missing')
  const band = { asphalt: [], paving: appearance.stonePaving, islands: [] }
  for (let distance = 354; distance <= 391; distance += 0.25) {
    const point = sidewalkPoint(track, distance, 3.65)
    assert.equal(corridorSurfaceAt(band, ...point), 'paving', `band at ${distance} m`)
    assert.equal(corridorSurfaceAt(surfaces, ...point), 'paving')
    for (const offset of [-2, 0, 2]) {
      assert.equal(corridorSurfaceAt(band, ...sidewalkPoint(track, distance, offset)), undefined)
    }
  }
})

test('fired-clay planter fronts and planting have collision while the sidewalk stays open', async () => {
  const isExit = run => run[0][0] < 604 && run[0][1] > 0
  const fronts = surfaces.brickWalls?.filter(isExit)
  const hedges = surfaces.hedges?.filter(isExit)
  assert.equal(fronts?.length, 2, 'two ceramic planter fronts are missing')
  assert.equal(hedges?.length, 2, 'two planted recesses are missing')
  assert.ok(
    fronts.every(run => run.length === 4),
    'the clay fronts must wrap both planter ends',
  )
  const baseline = {
    ...surfaces,
    brickWalls: surfaces.brickWalls.filter(run => !isExit(run)),
    hedges: surfaces.hedges.filter(run => !isExit(run)),
    appearance: undefined,
  }
  const beforeFiles = { ...diskFiles, json: file => (file === path ? Promise.resolve(baseline) : diskFiles.json(file)) }
  const [after, before] = await Promise.all([createWorld(diskFiles, 'track-2'), createWorld(beforeFiles, 'track-2')])
  const obstacles = listObstacles(after)
  const samePosition = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.001
  const fixtures = [
    ['parapet', fronts],
    ['hedge', hedges],
  ].flatMap(([kind, rows]) =>
    rows
      .map(run => {
        const start = run[0],
          end = run.at(-1)
        const first = obstacles.find(({ kind: candidate, ax, az }) => candidate === kind && samePosition([ax, az], start))
        assert.ok(first, `missing ${kind} at ${start}`)
        const pieces = obstacles.filter(obstacle => obstacle.run === first.run)
        const { bx, bz } = pieces.at(-1)
        assert.ok(samePosition([bx, bz], end))
        assert.ok(probe(...start, 0, first, {}) <= 0, `car can pass through ${kind}`)
        return pieces
      })
      .flat(),
  )
  checkSidewalk(after, before, fixtures)
})

function checkSidewalk(after, before, fixtures) {
  for (let distance = 352; distance <= 392; distance += 0.25) {
    for (const offset of [-2, -1, 0, 1, 2]) {
      const point = sidewalkPoint(after.track, distance, offset)
      assert.equal(after.terrain.surfaceAt(...point), before.terrain.surfaceAt(...point))
      assert.equal(after.ground(...point), before.ground(...point))
      for (const { ax, az, bx, bz, radius } of fixtures) {
        assert.ok(gap(point, [ax, az], [bx, bz]) > radius + 0.9, `fixture close to driving line at ${distance} m`)
      }
    }
    for (const offset of [2.55, 3, 3.45, 3.9, 4.35]) {
      const point = sidewalkPoint(after.track, distance, offset)
      if (distance >= 365 && distance <= 379) assert.equal(corridorSurfaceAt(surfaces, ...point), 'paving')
      for (const { ax, az, bx, bz, radius } of fixtures) {
        assert.ok(gap(point, [ax, az], [bx, bz]) > radius, `sidewalk obstructed at ${distance} m and ${offset} m`)
      }
    }
  }
}
