import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { bridge, survey, traced, checkClearance, checkBounds } from './editor-corridor-fixtures.mjs'
import { bridgeCoordinates, correctedRoadElevation } from '../src/editor/corridor-profile.ts'
import { corridorSurfaceAt } from '../src/editor/corridor-surfaces.ts'
import { removeOverlappingRoadFurniture } from '../src/editor/corridor-furniture.ts'
import { readFileSync } from 'node:fs'
import { createStreetDetails } from '../src/editor/corridor-mesh.ts'

test('the mapped Avenida de España bridge carries the road above the channel', () => {
  assert.equal(bridge.osmWay, 259997602)
  const frame = bridgeCoordinates(bridge)
  const ground = () => 98.4
  const surface = correctedRoadElevation(ground, bridge)
  assert.ok(frame.length > 9 && frame.length < 10)
  assert.ok(surface(...frame.point(frame.length / 2)) > ground() + 2)
  assert.equal(surface(...frame.point(frame.length / 2, bridge.width)), ground())
  assert.equal(surface(...frame.point(-bridge.approach - 1)), ground())
  assert.equal(surface(...frame.point(frame.length + bridge.approach + 1)), ground())
})

test('the source corridor covers the three recorded roads and connects through the roundabout', () => {
  const names = new Set(survey.roads.flat().map(vertex => vertex.street))
  assert.ok(names.has('Avenida de España'))
  assert.ok(names.has('Avenida de Adolfo Suárez'))
  assert.ok(names.has('Calle de los Mártires'))
  const ring = survey.roundabout.ring
  assert.deepEqual(ring[0], ring.at(-1))
  assert.deepEqual(survey.roads[0].at(-1).point, ring[0])
  assert.ok(ring.some(point => JSON.stringify(point) === JSON.stringify(survey.roads[1][0].point)))
})

test('street surface replacement distinguishes pavement, islands and unedited ground', () => {
  const surfaces = {
    asphalt: [
      [
        [0, 0],
        [20, 0],
        [20, 20],
        [0, 20],
      ],
    ],
    asphaltHoles: [
      [
        [7, 7],
        [13, 7],
        [13, 13],
        [7, 13],
      ],
    ],
    paving: [
      [
        [20, 0],
        [22, 0],
        [22, 20],
        [20, 20],
      ],
    ],
    islands: [
      [
        [8, 8],
        [12, 8],
        [12, 12],
        [8, 12],
      ],
    ],
    paint: [],
  }
  assert.equal(corridorSurfaceAt(surfaces, 2, 2), 'asphalt')
  assert.equal(corridorSurfaceAt(surfaces, 7.5, 7.5), undefined)
  assert.equal(corridorSurfaceAt(surfaces, 9, 9), 'island')
  assert.equal(corridorSurfaceAt(surfaces, 21, 2), 'paving')
  assert.equal(corridorSurfaceAt(surfaces, 25, 2), undefined)
})

test('the traced road covers the full saved corridor and keeps the three lights inside the island', () => {
  for (const run of [...survey.roads.map(road => road.map(vertex => vertex.point)), survey.roundabout.ring]) {
    for (let i = 1; i < run.length; i++) {
      const [x, z] = run[i - 1]
      const [endX, endZ] = run[i]
      for (const t of [0.2, 0.5, 0.8]) {
        assert.equal(corridorSurfaceAt(traced, x + (endX - x) * t, z + (endZ - z) * t), 'asphalt')
      }
    }
  }
  assert.equal(traced.islandLights.length, 3)
  for (const light of traced.islandLights) assert.equal(corridorSurfaceAt(traced, ...light), 'island')
})

test('a pole and its projecting lamp head are removed together from the replaced carriageway', () => {
  const model = new THREE.Group()
  const geometry = new THREE.BoxGeometry()
  const material = new THREE.MeshStandardMaterial()
  const furniture = new THREE.InstancedMesh(geometry, material, 4)
  const fixtures = [
    [6.2, 0x40474a],
    [5.87, 0x343d3a],
    [3, 0x40474a],
    [14, 0x777777],
  ]
  for (const [index, [x, tint]] of fixtures.entries()) {
    furniture.setMatrixAt(index, new THREE.Matrix4().makeTranslation(x, 0, 3))
    furniture.setColorAt(index, new THREE.Color(tint))
  }
  model.add(furniture)
  const surfaces = {
    asphalt: [
      [
        [6, 0],
        [9, 0],
        [9, 10],
        [6, 10],
      ],
    ],
    paving: [],
    islands: [],
    paint: [],
  }
  const clearing = checkClearance()
  removeOverlappingRoadFurniture(model, surfaces, [100, 100], [clearing])
  assert.equal(furniture.count, 1)
  const remaining = new THREE.Matrix4()
  furniture.getMatrixAt(0, remaining)
  assert.equal(remaining.elements[12], 3)
  geometry.dispose()
  material.dispose()
})

test('both lanes stay clear at the Adolfo Suárez approach', () => {
  for (const side of [-1, 1]) {
    assert.equal(corridorSurfaceAt(traced, 694 + side * 3, -206 + side * 2.1), 'asphalt')
  }
})

test('all painted corners land on asphalt, including both roundabout exits', () => {
  for (const polygon of traced.paint) {
    for (const point of polygon) assert.equal(corridorSurfaceAt(traced, ...point), 'asphalt', String(point))
  }
  for (const point of [
    [741.2, -249.98],
    [690, -273.6],
  ]) {
    assert.equal(corridorSurfaceAt(traced, ...point), 'asphalt')
  }
})

test('six garage bays follow the parked cars and stay on the parking apron', () => {
  const { tracks } = JSON.parse(readFileSync('public/tracks/index.json', 'utf8'))
  const { bays, forward } = tracks[0].garage
  assert.deepEqual(tracks[1].garage, tracks[0].garage)
  const [fx, fz] = forward.map(component => component / Math.hypot(...forward))
  const [originX, originZ] = bays[0].point
  const project = ([x, z]) => {
    const dx = x - originX,
      dz = z - originZ
    return [-fz * dx + fx * dz, fx * dx + fz * dz]
  }
  const paint = traced.paint
    .map(polygon => polygon.map(project))
    .filter(polygon => polygon.every(([across, depth]) => across > -5.3 && across < 21 && depth + 0.48 * across < 3.5 && depth > -13))
  checkBounds(bays, project, paint)

  const toMap = ([across, depth]) => [originX - fz * across + fx * depth, originZ + fx * across + fz * depth]
  for (const polygon of paint) {
    for (const [i, [a, d]] of polygon.entries()) {
      const [b, e] = polygon[(i + 1) % polygon.length]
      const samples = Math.ceil(Math.hypot(b - a, e - d) / 0.1)
      for (let sample = 0; sample <= samples; sample++) {
        const t = sample / samples
        const [x, z] = toMap([a + (b - a) * t, d + (e - d) * t])
        assert.equal(corridorSurfaceAt(traced, x, z), 'asphalt')
        // The stone path from the garden gate starts at garden depth 9.2.
        const along = (x - 884.05) * 0.7 + (z - 60.95) * 0.714
        const gardenDepth = -(x - 884.05) * 0.714 + (z - 60.95) * 0.7
        assert.ok(along < 12.92 || along > 15.48 || gardenDepth < 9.05, 'keep paint away from the gate path')
      }
    }
  }
})

test('a paint ribbon follows both triangles of a sloped terrain cell', () => {
  const ground = (x, z) => Math.min(x + z, 10) + Math.max(x + z - 10, 0) * 0.2
  const surfaces = {
    asphalt: [],
    paving: [],
    islands: [],
    paint: [
      [
        [1, 3],
        [9, 3],
        [9, 3.2],
        [1, 3.2],
      ],
    ],
  }
  const detail = createStreetDetails('Test street', surfaces, ground)
  const paint = detail.children[0]
  const position = paint.geometry.getAttribute('position')
  for (let i = 0; i < position.count; i += 3) {
    const midpoint = read => (read.call(position, i) + read.call(position, i + 1) + read.call(position, i + 2)) / 3
    assert.ok(Math.abs(midpoint(position.getY) - ground(midpoint(position.getX), midpoint(position.getZ)) - 0.012) < 1e-5)
  }
  paint.geometry.dispose()
  paint.material.dispose()
})

test('block carriageways and green paving use distinct finishes and support blue parking paint', () => {
  const surfaces = {
    asphalt: [],
    paving: [],
    islands: [],
    paint: [],
    blockPaving: [
      [
        [0, 0],
        [8, 0],
        [8, 10],
        [0, 10],
      ],
    ],
    greenPaving: [
      [
        [8, 0],
        [10, 0],
        [10, 10],
        [8, 10],
      ],
    ],
    bluePaint: [
      [
        [5, 1],
        [6, 1],
        [6, 1.15],
        [5, 1.15],
      ],
    ],
  }
  assert.equal(corridorSurfaceAt(surfaces, 4, 5), 'asphalt')
  assert.equal(corridorSurfaceAt(surfaces, 9, 5), 'paving')
  const details = createStreetDetails('Test parking', surfaces, () => 10)
  const blue = details.children.find(child => child instanceof THREE.Mesh && child.material.color.getHex() === 0x4a81b3)
  assert.ok(blue?.geometry.getAttribute('position').count > 0)
  for (const child of details.children) {
    if (!(child instanceof THREE.Mesh)) continue
    child.geometry.dispose()
    child.material.dispose()
  }
})
