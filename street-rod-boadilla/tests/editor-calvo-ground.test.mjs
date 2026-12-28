import assert from 'node:assert/strict'
import test from 'node:test'
import { corridorAppearance, corridorSurfaceAt } from '../src/editor/corridor-surfaces.ts'
import { diskFiles } from '../tools/ai/node-world.mjs'

const read = name => diskFiles.json(`map-details/corridors/repair-2-${name}-surfaces.json`)
const [casco, ronda] = await Promise.all([read('casco'), read('ronda')])
const historic = corridorAppearance(casco)
const ringRoad = corridorAppearance(ronda)

test('Calvo Sotelo and the Ronda entrance have no flush flower clusters', () => {
  assert.deepEqual(
    historic.flowerBeds.filter(({ point: [x] }) => x < 715),
    [],
  )
  assert.deepEqual(
    ringRoad.flowerBeds.filter(({ point: [x, z] }) => x > 540 && z > -35),
    [],
  )
})

test('the former flower cutouts have the same finish as the adjoining paving', () => {
  for (const point of [
    [623.02, -27.72],
    [610.44, -30.2],
  ]) {
    assert.equal(corridorSurfaceAt(historic, ...point), 'paving', String(point))
  }
  for (const point of [
    [648.253, -61.719],
    [648.673, -61.519],
    [648.959, -61.596],
    [654.02, -59.18],
  ]) {
    assert.equal(corridorSurfaceAt(historic, ...point), 'asphalt', `the block carriageway is interrupted at ${point}`)
  }
})

test('warm stone reaches the sampled doorways and lateral returns', () => {
  const finish = surface => ({ asphalt: [], paving: surface.stonePaving, islands: [] })
  for (const point of [
    [679.9, -52.3],
    [647.8, -68.6],
    [643.12, -47.33],
    [623.03, -8.14],
    [630.34, 1.07],
    [615.86, -21.93],
  ]) {
    assert.equal(corridorSurfaceAt(finish(historic), ...point), 'paving', String(point))
  }
  for (const point of [
    [631.86, -58.78],
    [634.06, -60.64],
    [635.8, -61.9],
    [637.24, -62.84],
  ]) {
    assert.equal(corridorSurfaceAt(finish(historic), ...point), 'paving', `exposed ground at the Arco return: ${point}`)
  }
  assert.equal(corridorSurfaceAt(finish(ringRoad), 565.76, 13.22), 'paving')
})

test('the 383 m left sidewalk reaches the plinth without covering the carriageway', () => {
  const finish = { asphalt: [], paving: historic.stonePaving, islands: [] }
  const outline = [
    [590.34, 14.325],
    [588.976, 15.469],
    [588.678, 15.212],
    [590.101, 13.977],
  ]
  const blend = ([ax, az], [bx, bz], t) => [ax + (bx - ax) * t, az + (bz - az) * t]
  assert.equal(corridorSurfaceAt(finish, 589.632, 14.634), 'paving', 'green wedge beside the plinth')
  for (const t of [0, 0.25, 0.5, 0.75, 1]) {
    const wall = blend(outline[0], outline[1], t)
    const sidewalk = blend(outline[3], outline[2], t)
    for (const across of [0, 0.25, 0.5, 0.75, 1]) {
      const point = blend(wall, sidewalk, across)
      assert.equal(corridorSurfaceAt(finish, ...point), 'paving', String(point))
      assert.notEqual(corridorSurfaceAt(casco, ...point), 'asphalt', String(point))
    }
  }
  assert.equal(corridorSurfaceAt(casco, 586.1, 11), 'asphalt')
  assert.equal(corridorSurfaceAt(finish, 586.1, 11), undefined)
})
