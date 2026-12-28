import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { streetBands } from '../src/editor/corridor-catalog.ts'
import { createStreetDetails } from '../src/editor/corridor-mesh.ts'
import { corridorSurfaceAt } from '../src/editor/corridor-surfaces.ts'
import { createTrack } from '../src/track.ts'

const read = path => JSON.parse(readFileSync(new URL(`../public/${path}`, import.meta.url), 'utf8'))
const gardenId = 'radio-peninsular-garden'
const gardenPath = `map-details/corridors/${gardenId}`

test('the Radio Peninsular garden covers the exported water tint without covering the racing line', () => {
  assert.ok(
    streetBands.some(([id]) => id === gardenId),
    'the garden is not registered in the map',
  )
  const surfaces = read(`${gardenPath}-surfaces.json`)
  const water = read('geo/1_-1.json').areas.find(({ t, p }) => t === 'water' && p[0][0] === 602.17)
  assert.ok(water, 'the exported water footprint is missing')
  const [a, b, c, d] = water.p
  for (let along = 0; along <= 16; along++) {
    const t = along / 16
    for (let across = 0; across <= 4; across++) {
      const u = across / 4
      const point = a.map((coordinate, index) => (1 - t) * ((1 - u) * coordinate + u * d[index]) + t * ((1 - u) * b[index] + u * c[index]))
      assert.ok(corridorSurfaceAt(surfaces, ...point), `uncovered water tint at ${point}`)
    }
  }

  const track = createTrack(read('tracks/track-2.json'))
  for (let metres = 1250; metres <= 1320; metres++) {
    const {
      point: [x, z],
      direction: [dx, dz],
    } = track.sample(metres)
    for (const offset of [-3, 0, 3]) {
      assert.equal(corridorSurfaceAt(surfaces, x - dz * offset, z + dx * offset), undefined)
    }
  }
})

test('the garden places raised flower clusters without registering road obstacles', () => {
  const surfaces = read(`${gardenPath}-surfaces.json`)
  const frontage = read(`${gardenPath}-frontage.json`)
  assert.deepEqual(frontage.trees, [])
  assert.ok(surfaces.flowerBeds.every(({ point }) => corridorSurfaceAt(surfaces, ...point) === 'verge'))
  const bollards = [],
    kerbs = [],
    barriers = [],
    fixtures = []
  const garden = createStreetDetails('Radio Peninsular garden', surfaces, () => 0, [], bollards, kerbs, barriers, fixtures)
  assert.ok(garden.getObjectByName('Street flower beds')?.count > 0)
  assert.deepEqual([bollards, kerbs, barriers, fixtures], [[], [], [], []])
})
