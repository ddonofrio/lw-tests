import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Matrix4, Texture, Vector3 } from 'three'
import { corridorSurfaceAt } from '../src/editor/corridor-surfaces.ts'
import { createRoundaboutFountain } from '../src/editor/roundabout-fountain.ts'
import { createTerrain } from '../src/editor/terrain.ts'
import { insideRing } from '../src/game/walls.ts'

const mapFile = name => readFileSync(new URL(`../public/map-details/${name}`, import.meta.url))
const surfaces = JSON.parse(mapFile('corridors/repair-2-ronda-surfaces.json'))
const elevations = Uint8Array.from(mapFile('elevations.bin')).buffer
const terrain = createTerrain(elevations, [], new Texture())

test('the stone footprint sits on the northern island without extending into the road', () => {
  const { group } = createRoundaboutFountain(terrain.ground)
  const stone = group.getObjectByName('Fountain stonework')
  const vertices = stone.geometry.getAttribute('position')
  const [x, , z] = group.position.toArray()
  assert.deepEqual([x, z], [302.3, -412])
  const point = new Vector3()
  group.updateMatrixWorld(true)
  let radius = 0
  let buriedVertices = 0
  for (let i = 0; i < vertices.count; i++) {
    point.fromBufferAttribute(vertices, i).applyMatrix4(stone.matrixWorld)
    assert.ok(surfaces.gravel.some(ring => insideRing([point.x, point.z], ring)))
    assert.notEqual(corridorSurfaceAt(surfaces, point.x, point.z), 'asphalt')
    radius = Math.max(radius, Math.hypot(point.x - x, point.z - z))
    if (point.y < terrain.ground(point.x, point.z)) buriedVertices++
  }
  assert.ok(radius >= 2 && radius <= 2.5)
  assert.ok(buriedVertices >= 32, 'the continuous footing reaches below grade around the basin')
})

test('the basin has level water and the fountain batches stone, water and moving spray', () => {
  const { group, update } = createRoundaboutFountain(terrain.ground)
  const water = group.getObjectByName('Fountain water')
  const spray = group.getObjectByName('Fountain spray')
  const vertices = water.geometry.getAttribute('position')
  const outside = []
  for (let i = 0; i < vertices.count; i++) {
    if (Math.hypot(vertices.getX(i), vertices.getZ(i)) > 2) outside.push(vertices.getY(i))
  }
  assert.ok(outside.length >= 32)
  assert.ok(
    outside.every(height => height === outside[0]),
    'the outer pool stays horizontal on the slope',
  )
  assert.equal(group.children.length, 3)
  assert.ok(group.children.every(mesh => mesh.isMesh && !Array.isArray(mesh.material) && !mesh.material.transparent))
  assert.ok(spray.isInstancedMesh && spray.count > 0 && spray.count <= 48)
  const matrix = new Matrix4()
  update(0, group.position.x, group.position.z)
  spray.getMatrixAt(0, matrix)
  const first = matrix.clone()
  update(0.25, group.position.x, group.position.z)
  spray.getMatrixAt(0, matrix)
  assert.ok(!matrix.equals(first), 'the spray advances with render time')
})
