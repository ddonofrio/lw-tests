import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { gunzipSync } from 'node:zlib'
import * as THREE from 'three'
import { createCorridorFrontage, removeSourceBuildings } from '../src/editor/corridor-frontage.ts'
import { streetBands } from '../src/editor/corridor-catalog.ts'
import { corridorSurfaceAt, remainingKerbSpans } from '../src/editor/corridor-surfaces.ts'
import { coversTree } from '../src/editor/standing.ts'

const read = path => JSON.parse(readFileSync(`public/${path}`, 'utf8'))
const frontage = read('map-details/corridors/san-sebastian-frontage.json')
const surfaces = read('map-details/corridors/san-sebastian-surfaces.json')

test('San Sebastián street faces keep cadastral rings and floor counts', () => {
  const required = ['5535401VK2753N', '5535402VK2753N', '5636702VK2753N', '5735102VK2753N']
  for (const id of required) assert.ok(frontage.fronts.some(front => front.id === id), id)
  const footprints = []
  const ground = (x, z) => .08 * x - .05 * z
  const group = createCorridorFrontage('San Sebastián', frontage.fronts, frontage.tiles, ground, footprints)
  for (const { id, tile } of frontage.fronts) {
    const source = read(`buildings/${tile}.json`).find(building => building.id === id)
    const replacement = frontage.tiles[tile].buildings.find(building => building.id === id)
    assert.deepEqual(replacement.parts.map(({ rings, floors }) => ({ rings, floors })),
      source.parts.map(({ rings, floors }) => ({ rings, floors })), id)
    const faces = footprints.filter(face => face.building === id)
    assert.deepEqual(faces.map(face => face.ring), source.parts.map(part => part.rings[0]), id)
    for (const { ring, bottom } of faces) assert.ok(ring.every(point => bottom < ground(...point)), id)
  }
  for (const child of group.children) {
    child.geometry.dispose()
    child.material.dispose()
  }
})

test('San Sebastián glTF ranges can remove the original volumes alongside adjacent corridors', () => {
  for (const [id, tile] of Object.entries(frontage.tiles)) {
    const data = gunzipSync(readFileSync(`public/map-details/objects/${id}.glb.gz`))
    const gltf = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)))
    const node = gltf.nodes.find(node => node.name === 'Buildings')
    const batches = new THREE.Group()
    batches.name = node.name
    for (const primitive of gltf.meshes[node.mesh].primitives) {
      const geometry = new THREE.BufferGeometry()
      geometry.setIndex(Array(gltf.accessors[primitive.indices].count).fill(0))
      batches.add(new THREE.Mesh(geometry))
    }
    const adjoining = streetBands.filter(([name]) => name !== 'san-sebastian')
      .map(([name]) => read(`map-details/corridors/${name}-frontage.json`).tiles[id]).filter(Boolean)
    assert.ok(tile.remove.some(batch => batch.ranges.length > 0), id)
    removeSourceBuildings(batches, tile, ...adjoining)
    for (const child of batches.children) {
      child.geometry.dispose()
      child.material.dispose()
    }
  }
})

test('the accessible path extends outside the former narrow sidewalk without changing the road', () => {
  for (const point of [[372.395, -468.762], [377.605, -462.038], [467.664, -443.952], [577.48, -347.447]]) {
    assert.equal(corridorSurfaceAt(surfaces, ...point), 'paving', point.join(', '))
  }
  for (const point of [[375, -465.4], [470, -447.8], [575, -351.2]]) {
    assert.equal(corridorSurfaceAt(surfaces, ...point), 'asphalt', point.join(', '))
  }
  for (const run of surfaces.kerbs) {
    for (let index = 1; index < run.length; index++) {
      const edge = [run[index - 1], run[index]]
      const intact = remainingKerbSpans(...edge, surfaces.oldKerbClear)
        .reduce((length, [a, b]) => length + Math.hypot(b[0] - a[0], b[1] - a[1]), 0)
      assert.ok(intact >= Math.hypot(edge[1][0] - edge[0][0], edge[1][1] - edge[0][1]) - .002)
    }
  }
})

test('flower beds stay away from the running lane and tree pits preserve the original trees', () => {
  assert.ok(surfaces.flowerBeds.length > 0)
  const standing = { roundabout: [0, 0], bands: [surfaces] }
  for (const point of [[351, -429.1], [396, -489.2], [476.1, -439.1]]) {
    assert.equal(corridorSurfaceAt(surfaces, ...point), 'verge')
    assert.equal(coversTree(standing, ...point), false)
  }
  for (const { point, radii } of surfaces.flowerBeds) {
    assert.equal(corridorSurfaceAt(surfaces, ...point), 'verge')
    for (let direction = 0; direction < 8; direction++) {
      const angle = direction * Math.PI / 4
      const x = point[0] + Math.cos(angle) * radii[0]
      const z = point[1] + Math.sin(angle) * radii[1]
      assert.notEqual(corridorSurfaceAt(surfaces, x, z), 'asphalt')
    }
  }
})

test('the photographed portals, junction and garden paths have defined ground finishes', () => {
  for (const point of [[348.43, -432.96], [362.57, -446.36], [372.43, -470.91],
    [490.11, -442.08], [553.65, -370.11], [564.53, -336.93], [573.99, -344.76]]) {
    assert.equal(corridorSurfaceAt(surfaces, ...point), 'paving', point.join(', '))
  }
  assert.equal(corridorSurfaceAt(surfaces, 441.75, -456.39), 'asphalt')
  for (const point of [[492.47, -443.92], [554.63, -374.72]]) {
    assert.equal(corridorSurfaceAt(surfaces, ...point), 'verge', point.join(', '))
  }
})
