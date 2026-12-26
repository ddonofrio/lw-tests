import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Color, Matrix4, Vector3 } from 'three'
import { createCorridorFrontage } from '../src/editor/corridor-frontage.ts'
import { corridorSurfaceAt } from '../src/editor/corridor-surfaces.ts'
import { createStreetDetails } from '../src/editor/corridor-mesh.ts'
import { createTrack } from '../src/track.ts'

const read = path => JSON.parse(readFileSync(new URL(`../public/${path}`, import.meta.url), 'utf8'))
const casco = read('map-details/corridors/repair-2-casco-surfaces.json')
const paseo = read('map-details/corridors/repair-2-paseo-surfaces.json')
const track = createTrack(read('tracks/track-2.json'))

test('Calvo Sotelo fills both internal atlas joins with the same block pavement', () => {
  for (const [x, z] of [[648.623, -47], [653.929, -54]]) {
    // The raster fills each ring separately. A pixel spanning two abutting edges
    // must also have a solid fill behind it so the baked terrain cannot show through.
    assert.ok(casco.blockPaving.some(ring => [-.12, 0, .12].every(offset =>
      corridorSurfaceAt({ ...casco, blockPaving: [ring] }, x + offset, z) === 'asphalt',
    )), `unsealed block pavement join at ${x}, ${z}`)
  }
})

test('the sidewalk and the driving line retain distinct surfaces after the art pass', () => {
  for (const [distance, offset] of [[240, -4], [265, -4], [305, -2.75], [345, -3.25], [360, 4.5], [380, -4]]) {
    const { point: [x, z], direction: [dx, dz] } = track.sample(distance)
    assert.equal(corridorSurfaceAt(casco, x - dz * offset, z + dx * offset), 'paving')
    assert.equal(corridorSurfaceAt(casco, x, z), 'asphalt')
  }
})

test('the Calvo Sotelo corner keeps small planting back and renders a ground-level entrance', () => {
  const { fronts, tiles } = read('map-details/corridors/repair-2-casco-frontage.json')
  const entrance = fronts.find(({ id }) => id === '5732001VK2753S')
  assert.equal(entrance.details, 'glazed-bays')
  const mesh = createCorridorFrontage('Calvo Sotelo frontage', [entrance], tiles, () => 0)
  const position = new Vector3(), size = new Vector3(), color = new Color(), transform = new Matrix4()
  const wood = new Color(0x674f3e)
  const hasGroundLevelDoor = mesh.children.filter(child => child.isInstancedMesh).some(child => {
    for (let index = 0; index < child.count; index++) {
      child.getMatrixAt(index, transform)
      child.getColorAt(index, color)
      position.setFromMatrixPosition(transform)
      size.setFromMatrixScale(transform)
      if (Math.hypot(color.r - wood.r, color.g - wood.g, color.b - wood.b) < .001 &&
          Math.abs(position.y - size.y / 2 - .07) < .001) return true
    }
    return false
  })
  assert.ok(hasGroundLevelDoor)

  const plants = casco.flowerBeds.filter(({ point: [x, z] }) => x > 613 && x < 617 && z > -21 && z < -17)
  assert.equal(plants.length, 2)
  for (const { point: [x, z], radii: [rx, rz] } of plants) {
    for (const [dx, dz] of [[rx + .12, 0], [-rx - .12, 0], [0, rz + .12], [0, -rz - .12]]) {
      assert.equal(corridorSurfaceAt(casco, x + dx, z + dz), 'paving')
    }
  }
})

test('María Piedad gets low planting behind the path without adding obstacles', () => {
  const { areas, roads } = read('geo/1_-1.json')
  const park = areas.find(area => area.t === 'park' && area.p.some(([x, z]) => x === 769.77 && z === 0))
  assert.ok(park)
  const parkSurface = { asphalt: [], paving: [], islands: [park.p], paint: [] }
  const beds = casco.flowerBeds.filter(({ point: [x] }) => x > 715)
  assert.ok(beds.length >= 6, 'missing planting along the park frontage')

  const routes = Array.from({ length: 268 }, (_, index) => track.sample(138 + index).point)
  const footways = roads.filter(({ t }) => t === 'path' || t === 'footway')
  for (const { point: [x, z], radii: [rx, rz] } of beds) {
    assert.ok(routes.some(([px, pz]) => Math.hypot(px - x, pz - z) < 12))
    const edges = Array.from({ length: 16 }, (_, index) => {
      const angle = index * Math.PI / 8
      return [Math.cos(angle) * (rx + .25), Math.sin(angle) * (rz + .25)]
    })
    for (const [dx, dz] of [[0, 0], ...edges]) {
      const point = [x + dx, z + dz]
      assert.equal(corridorSurfaceAt(parkSurface, ...point), 'island')
      assert.equal(corridorSurfaceAt(paseo, ...point), undefined)
      for (const { p, w } of footways) {
        for (let i = 1; i < p.length; i++) {
          const [ax, az] = p[i - 1], vx = p[i][0] - ax, vz = p[i][1] - az
          const t = Math.max(0, Math.min(1, ((point[0] - ax) * vx + (point[1] - az) * vz) / (vx * vx + vz * vz)))
          assert.ok(Math.hypot(point[0] - ax - t * vx, point[1] - az - t * vz) >= w / 2, `path blocked at ${point}`)
        }
      }
    }
  }

  const bollards = [], kerbs = [], barriers = [], fixtures = []
  const planted = createStreetDetails('Park frontage', { paint: [], flowerBeds: beds }, () => 0,
    [], bollards, kerbs, barriers, fixtures)
  assert.ok(planted.getObjectByName('Street flower beds')?.count > 0)
  assert.deepEqual([bollards, kerbs, barriers, fixtures], [[], [], [], []])
})
