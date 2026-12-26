import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Matrix4, Vector3 } from 'three'
import { createCascoDecoration } from '../src/editor/casco-decoration.ts'
import { corridorSurfaceAt } from '../src/editor/corridor-surfaces.ts'

const read = path => JSON.parse(readFileSync(new URL(`../public/${path}`, import.meta.url), 'utf8'))
const scene = () => createCascoDecoration((x, z) => 100 + x * .002 - z * .003)

function corners(mesh, index) {
  const matrix = new Matrix4()
  mesh.getMatrixAt(index, matrix)
  return [-.5, .5].flatMap(x => [-.5, .5].flatMap(y => [-.5, .5].map(z =>
    new Vector3(x, y, z).applyMatrix4(matrix),
  )))
}

function distanceToSegment({ x, z }, [ax, az], [bx, bz]) {
  const dx = bx - ax, dz = bz - az
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)))
  return Math.hypot(x - ax - dx * t, z - az - dz * t)
}

test('park benches are instanced, grounded, and leave the mapped paths and curb clear', () => {
  const benches = scene().getObjectByName('María Piedad benches')
  assert.ok(benches?.isInstancedMesh)
  assert.ok(benches.count >= 16)
  const { areas, roads } = read('geo/1_-1.json')
  const park = areas.find(area => area.t === 'park' && area.p.some(([x, z]) => x === 769.77 && z === 0))
  const parkSurface = { asphalt: [], paving: [], islands: [park.p], paint: [] }
  const courts = { asphalt: [], paving: areas.filter(({ t }) => t === 'sports').map(({ p }) => p), islands: [], paint: [] }
  const paseo = read('map-details/corridors/repair-2-paseo-surfaces.json')
  const paths = roads.filter(({ t }) => t === 'path' || t === 'footway')
  let grounded = 0
  for (let i = 0; i < benches.count; i++) {
    for (const point of corners(benches, i)) {
      assert.equal(corridorSurfaceAt(parkSurface, point.x, point.z), 'island')
      assert.equal(corridorSurfaceAt(paseo, point.x, point.z), undefined)
      assert.equal(corridorSurfaceAt(courts, point.x, point.z), undefined)
      for (const { p, w } of paths) {
        for (let index = 1; index < p.length; index++) {
          assert.ok(distanceToSegment(point, p[index - 1], p[index]) > w / 2 + .3, 'park path is obstructed')
        }
      }
      if (point.y < 100 + point.x * .002 - point.z * .003) grounded++
    }
  }
  assert.ok(grounded >= 8, 'bench feet do not reach the ground')
})

test('Calvo Sotelo portals stay against the cadastral buildings, outside the road and crossings', () => {
  const decoration = scene()
  const portals = decoration.getObjectByName('Calvo Sotelo portals')
  assert.ok(portals?.isInstancedMesh)
  const pots = decoration.getObjectByName('Calvo Sotelo planters')
  assert.ok(pots?.isInstancedMesh)
  const surfaces = read('map-details/corridors/repair-2-casco-surfaces.json')
  const paint = { asphalt: [], paving: surfaces.paint, islands: [], paint: [] }
  const rings = ['1_-1', '1_0'].flatMap(tile => read(`buildings/${tile}.json`))
    .filter(({ id }) => /^573200[234]VK2753S$/.test(id)).flatMap(({ parts }) => parts.map(part => part.rings[0]))
  for (let i = 0; i < portals.count; i++) {
    for (const point of corners(portals, i)) {
      assert.notEqual(corridorSurfaceAt(surfaces, point.x, point.z), 'asphalt')
      assert.equal(corridorSurfaceAt(paint, point.x, point.z), undefined)
      const wall = Math.min(...rings.flatMap(ring => ring.map((a, index) =>
        distanceToSegment(point, a, ring[(index + 1) % ring.length]),
      )))
      assert.ok(wall <= .11, 'portal projects into the sidewalk')
    }
  }
  for (let i = 0; i < pots.count; i++) {
    for (const { x, z } of corners(pots, i)) {
      assert.equal(corridorSurfaceAt(surfaces, x, z), 'paving')
      assert.equal(corridorSurfaceAt(paint, x, z), undefined)
    }
  }
})

test('the visible portal at 360 m covers the original first window bay', () => {
  const portals = scene().getObjectByName('Calvo Sotelo portals')
  const from = [599.65, -6.5], to = [587.98, 3.13]
  const x = from[0] + (to[0] - from[0]) * .1
  const z = from[1] + (to[1] - from[1]) * .1
  const matrix = new Matrix4(), position = new Vector3(), size = new Vector3()
  const doors = Array.from({ length: portals.count }, (_, index) => {
    portals.getMatrixAt(index, matrix)
    return {
      position: position.setFromMatrixPosition(matrix).clone(),
      height: size.setFromMatrixScale(matrix).y,
    }
  }).filter(({ height }) => Math.abs(height - 2.11) < .001)
  assert.ok(doors.some(({ position }) => Math.hypot(position.x - x, position.z - z) < .12))
})

test('only the visual map adds the decorative group', () => {
  const map = readFileSync(new URL('../src/editor/map.ts', import.meta.url), 'utf8')
  assert.match(map, /id === 'repair-2-casco'[^\n]+details\.add\(createCascoDecoration\(terrain\.ground\)\)/)
  const simulation = readFileSync(new URL('../src/game/ai/world.ts', import.meta.url), 'utf8')
  assert.doesNotMatch(simulation, /casco-decoration|createCascoDecoration/)
})
