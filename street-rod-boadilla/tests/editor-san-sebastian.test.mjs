import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { gunzipSync } from 'node:zlib'
import * as THREE from 'three'
import { createCorridorFrontage, removeSourceBuildings } from '../src/editor/corridor-frontage.ts'
import { streetBands } from '../src/editor/corridor-catalog.ts'
import { corridorAppearance, corridorSurfaceAt } from '../src/editor/corridor-surfaces.ts'
import { coversTree } from '../src/editor/standing.ts'
import { createWorld, listObstacles } from '../src/game/engine/world.ts'
import { diskFiles } from '../tools/ai/node-world.mjs'

const read = path => JSON.parse(readFileSync(`public/${path}`, 'utf8'))
const frontage = read('map-details/corridors/san-sebastian-frontage.json')
const surfaces = read('map-details/corridors/san-sebastian-surfaces.json')
const appearance = corridorAppearance(surfaces)

test('San Sebastián façade and paving finishes leave the original driving surface and building obstacles intact', async () => {
  assert.equal(corridorSurfaceAt(surfaces, 372.395, -468.762), undefined)
  assert.equal(corridorSurfaceAt(surfaces, 441.75, -456.39), undefined)
  assert.ok(surfaces.kerbs.some(run => run.some(([x, z]) => x === 399.041 && z === -490.334)))
  assert.ok(surfaces.kerbs.every(run => run.every(([x]) => x > 342)))

  const world = await createWorld(diskFiles, 'track-2')
  const originalBuildings = await createWorld(
    {
      ...diskFiles,
      async json(path) {
        const data = await diskFiles.json(path)
        return path.endsWith('/san-sebastian-frontage.json') ? { ...data, fronts: [], tiles: {} } : data
      },
    },
    'track-2',
  )
  assert.deepEqual(listObstacles(world), listObstacles(originalBuildings))
})

test('San Sebastián street faces keep cadastral rings and floor counts', () => {
  const required = ['5535401VK2753N', '5535402VK2753N', '5636702VK2753N', '5735102VK2753N']
  for (const id of required)
    assert.ok(
      frontage.fronts.some(front => front.id === id),
      id,
    )
  const footprints = []
  const ground = (x, z) => 0.08 * x - 0.05 * z
  const group = createCorridorFrontage('San Sebastián', frontage.fronts, frontage.tiles, ground, footprints)
  for (const { id, tile } of frontage.fronts) {
    const source = read(`buildings/${tile}.json`).find(building => building.id === id)
    const replacement = frontage.tiles[tile].buildings.find(building => building.id === id)
    assert.deepEqual(
      replacement.parts.map(({ rings, floors }) => ({ rings, floors })),
      source.parts.map(({ rings, floors }) => ({ rings, floors })),
      id,
    )
    const faces = footprints.filter(face => face.building === id)
    assert.deepEqual(
      faces.map(face => face.ring),
      source.parts.map(part => part.rings[0]),
      id,
    )
    for (const { ring, bottom } of faces)
      assert.ok(
        ring.every(point => bottom < ground(...point)),
        id,
      )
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
    const adjoining = streetBands
      .filter(([name]) => name !== 'san-sebastian')
      .map(([name]) => read(`map-details/corridors/${name}-frontage.json`).tiles[id])
      .filter(Boolean)
    assert.ok(
      tile.remove.some(batch => batch.ranges.length > 0),
      id,
    )
    removeSourceBuildings(batches, tile, ...adjoining)
    for (const child of batches.children) {
      child.geometry.dispose()
      child.material.dispose()
    }
  }
})

test('the accessible path extends outside the former narrow sidewalk without changing the road', () => {
  for (const point of [
    [372.395, -468.762],
    [377.605, -462.038],
    [467.664, -443.952],
    [577.48, -347.447],
  ]) {
    assert.equal(corridorSurfaceAt(appearance, ...point), 'paving', point.join(', '))
  }
  for (const point of [
    [375, -465.4],
    [470, -447.8],
    [575, -351.2],
  ]) {
    assert.equal(corridorSurfaceAt(appearance, ...point), 'asphalt', point.join(', '))
  }
  assert.equal(appearance.kerbs, surfaces.kerbs)
  assert.equal(appearance.asphalt, surfaces.asphalt)
})

test('flower beds stay away from the running lane and tree pits preserve the original trees', () => {
  assert.ok(appearance.flowerBeds.length > 0)
  const standing = { roundabout: [0, 0], bands: [surfaces] }
  for (const point of [
    [351, -429.1],
    [396, -489.2],
    [476.1, -439.1],
  ]) {
    assert.equal(corridorSurfaceAt(appearance, ...point), 'verge')
    assert.equal(coversTree(standing, ...point), false)
  }
  for (const { point, radii } of appearance.flowerBeds) {
    assert.equal(corridorSurfaceAt(appearance, ...point), 'verge')
    for (let direction = 0; direction < 8; direction++) {
      const angle = (direction * Math.PI) / 4
      const x = point[0] + Math.cos(angle) * radii[0]
      const z = point[1] + Math.sin(angle) * radii[1]
      assert.notEqual(corridorSurfaceAt(surfaces, x, z), 'asphalt')
    }
  }
})

test('the photographed portals, junction and garden paths have defined ground finishes', () => {
  for (const point of [
    [348.43, -432.96],
    [362.57, -446.36],
    [372.43, -470.91],
    [490.11, -442.08],
    [553.65, -370.11],
    [564.53, -336.93],
    [573.99, -344.76],
  ]) {
    assert.equal(corridorSurfaceAt(appearance, ...point), 'paving', point.join(', '))
  }
  assert.equal(corridorSurfaceAt(appearance, 441.75, -456.39), 'paving')
  for (const point of [
    [492.47, -443.92],
    [554.63, -374.72],
  ]) {
    assert.equal(corridorSurfaceAt(appearance, ...point), 'verge', point.join(', '))
  }
})

test('Camino San Sebastián has two low planting pockets outside the footway', () => {
  const hearts = [
    [492.18, -428.18],
    [499.45, -423.12],
  ]
  const pockets = hearts.map(([x, z]) => appearance.flowerBeds.filter(({ point }) => Math.hypot(x - point[0], z - point[1]) < 2))
  const underlyingFinish = { ...appearance, planters: [] }
  for (const pocket of pockets) {
    assert.ok(pocket.length >= 2)
    for (const { point, radii } of pocket) {
      assert.equal(corridorSurfaceAt(appearance, ...point), 'verge')
      for (let direction = 0; direction < 8; direction++) {
        const angle = (direction * Math.PI) / 4
        const x = point[0] + Math.cos(angle) * (radii[0] + 0.25)
        const z = point[1] + Math.sin(angle) * (radii[1] + 0.25)
        assert.equal(corridorSurfaceAt(surfaces, x, z), undefined)
        assert.notEqual(corridorSurfaceAt(underlyingFinish, x, z), 'paving')
      }
    }
  }
  assert.equal(corridorSurfaceAt(appearance, 496, -425.8), undefined, 'leave a break between the pockets')
})

test('the garden bench sits beyond the through footway and is solid in the driving world', async () => {
  assert.equal(surfaces.benches?.length, 1)
  const [
    {
      point: [x, z],
      angle,
    },
  ] = surfaces.benches
  assert.equal(corridorSurfaceAt(appearance, x, z), 'paving')
  assert.equal(corridorSurfaceAt(surfaces, x, z), undefined)

  const world = await createWorld(diskFiles, 'track-2')
  const track = world.track.legs[0]
  const {
    point,
    direction: [dx, dz],
  } = track.sample(1182)
  assert.ok((z - point[1]) * dx - (x - point[0]) * dz > 5.2)
  assert.ok(Math.cos(angle) * dx + Math.sin(angle) * dz > 0.99, 'face the garden')
  const matches = listObstacles(world).filter(
    ({ kind, ax, az, bx, bz }) => kind === 'parapet' && Math.hypot((ax + bx) / 2 - x, (az + bz) / 2 - z) < 0.025,
  )
  assert.equal(matches.length, 1)
  const [{ ax, az, bx, bz, radius, top }] = matches
  assert.ok(Math.hypot(bx - ax, bz - az) + radius * 2 >= 1.75)
  assert.ok(top > 0.7 && top < 1)
})
