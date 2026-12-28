import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { createJunctionFixtures } from '../src/editor/corridor-furniture.ts'
import { corridorSurfaceAt } from '../src/editor/corridor-surfaces.ts'
import { insideRing } from '../src/game/walls.ts'

const surfaces = JSON.parse(readFileSync(new URL('../public/map-details/corridors/repair-2-ronda-surfaces.json', import.meta.url)))
const contains = (rings, point) => rings.some(ring => insideRing(point, ring))

test('the northern garden has separate raised flower groups and a clear center for the fountain', () => {
  const anchors = [
    [294.2, -422.2],
    [313.7, -424.1],
    [316.1, -415.4],
    [315.5, -409.1],
    [300.2, -399.2],
    [304.3, -397.5],
  ]
  for (const [x, z] of anchors) {
    const bed = surfaces.flowerBeds.find(({ point }) => point[0] === x && point[1] === z)
    assert.ok(bed, `missing flowering group at ${x},${z}`)
    for (let i = 0; i < 16; i++) {
      const angle = (i * Math.PI) / 8
      const point = [x + bed.radii[0] * Math.cos(angle), z + bed.radii[1] * Math.sin(angle)]
      assert.ok(contains(surfaces.asphaltHoles, point), `flower bed encroaches on the roundabout at ${point}`)
    }
  }
  const group = createJunctionFixtures({ flowerBeds: surfaces.flowerBeds }, () => 0)
  const plants = group.getObjectByName('Street flower beds')
  assert.ok(plants?.isInstancedMesh)
  assert.ok(plants.count >= 250 && plants.count <= 650)
  const center = [302.3, -412]
  for (const {
    point: [x, z],
    radii,
  } of surfaces.flowerBeds) {
    assert.ok(Math.hypot(center[0] - x, center[1] - z) >= 2.5 + Math.max(...radii))
  }
  for (const angle of Array.from({ length: 24 }, (_, i) => (Math.PI * i) / 12)) {
    const point = [center[0] + 2.5 * Math.cos(angle), center[1] + 2.5 * Math.sin(angle)]
    assert.ok(contains(surfaces.gravel, point))
    assert.ok(!contains(surfaces.planters, point))
  }
})

test('the planted splitters and bus bay are readable without placing fixtures in a lane', () => {
  for (const point of [
    [303, -443.5],
    [264, -409],
  ]) {
    assert.ok(surfaces.flowerBeds.some(bed => bed.point[0] === point[0] && bed.point[1] === point[1]))
    assert.ok(contains(surfaces.asphaltHoles, point), `splitter encroaches on the carriageway at ${point}`)
  }
  for (const {
    point: [x, z],
    radii: [rx, rz],
  } of surfaces.flowerBeds) {
    for (let i = 0; i < 16; i++) {
      const angle = (i * Math.PI) / 8
      assert.notEqual(corridorSurfaceAt(surfaces, x + rx * Math.cos(angle), z + rz * Math.sin(angle)), 'asphalt')
    }
  }
  assert.ok(contains(surfaces.greenPaving, [533.6, -61.1]), 'the kerbed wedge has one continuous finish')
  const busBay = [331.696, -341.22]
  assert.ok(contains(surfaces.paint, busBay), 'the bus bay has its own ground marking')
  assert.equal(corridorSurfaceAt(surfaces, ...busBay), 'asphalt')
  assert.ok(!contains(surfaces.planters, busBay))
})

test('shallow finishes close the sampled gaps at the park and street frontages', () => {
  for (const point of [
    [538, -49],
    [554.46, -51.31],
    [428.8, -251.1],
    [414.3, -267.3],
    [346, -362.2],
  ]) {
    assert.ok(corridorSurfaceAt(surfaces, ...point), `map image still exposed at ${point}`)
  }
})

test('the San Babilés parapet follows the median behind the three lamp bases', () => {
  const lamps = [
    [552.841, 6.613],
    [546.387, -15.549],
    [541.409, -50.242],
  ]
  for (const [x, z] of lamps) {
    for (const run of surfaces.brickWalls) {
      for (const [i, [endX, endZ]] of run.slice(1).entries()) {
        const [startX, startZ] = run[i]
        const dx = endX - startX,
          dz = endZ - startZ
        const t = Math.max(0, Math.min(1, ((x - startX) * dx + (z - startZ) * dz) / (dx * dx + dz * dz)))
        const distance = Math.hypot(x - startX - t * dx, z - startZ - t * dz)
        assert.ok(distance >= 0.31, `lamp at ${x},${z} intersects the parapet`)
      }
    }
  }
})
