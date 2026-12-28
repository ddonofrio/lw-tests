import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { corridorSurfaceAt } from '../src/editor/corridor-surfaces.ts'
import { calvoJoinFinish } from '../src/editor/calvo-join-finish.ts'

test('Calvo join finish covers the visible sidewalk gaps without painting the carriageway', () => {
  const corridors = ['repair-2-casco', 'repair-2-ronda'].map(name =>
    JSON.parse(readFileSync(new URL(`../public/map-details/corridors/${name}-surfaces.json`, import.meta.url), 'utf8')),
  )

  for (const point of [
    [641.77, -58.43],
    [649.32, -72.77],
    [576.73, 29.19],
    [580.55, 34.73],
  ]) {
    assert.equal(corridorSurfaceAt(calvoJoinFinish, ...point), 'paving', `uncovered sidewalk at ${point}`)
  }
  for (const ring of calvoJoinFinish.stonePaving) {
    const xs = ring.map(([x]) => x),
      zs = ring.map(([, z]) => z)
    for (let x = Math.min(...xs); x <= Math.max(...xs); x += 0.1) {
      for (let z = Math.min(...zs); z <= Math.max(...zs); z += 0.1) {
        if (!corridorSurfaceAt(calvoJoinFinish, x, z)) continue
        assert.ok(
          corridors.every(corridor => corridorSurfaceAt(corridor, x, z) !== 'asphalt'),
          `visual finish overlaps carriageway at ${x}, ${z}`,
        )
      }
    }
  }
})

test('the visual carriageway underlay closes the texture leaks without adding paint or widening Vega', () => {
  const ronda = JSON.parse(readFileSync(new URL('../public/map-details/corridors/repair-2-ronda-surfaces.json', import.meta.url), 'utf8'))
  assert.deepEqual(calvoJoinFinish.paint, [])
  for (const [x, z] of [
    [653.86, -58.2],
    [653.6, -59.58],
    [654.9, -59.54],
    [655.55, -60.48],
    [656.1, -61.2],
  ]) {
    assert.equal(corridorSurfaceAt(calvoJoinFinish, x, z), 'asphalt', `block paving leaks at ${x}, ${z}`)
  }
  for (const [x, z] of [
    [562.16, 0.095],
    [561.36, 0.397],
    [561, 0.61],
    [559.85, -3.23],
  ]) {
    assert.equal(corridorSurfaceAt(ronda, x, z), 'asphalt')
    assert.equal(corridorSurfaceAt(calvoJoinFinish, x, z), 'asphalt', `Vega leaks at ${x}, ${z}`)
  }
  for (let distance = 1; distance <= 9; distance++) {
    const at = offset => [561 + 0.749 * distance + 0.663 * offset, -2 - 0.663 * distance + 0.749 * offset]
    assert.equal(corridorSurfaceAt(calvoJoinFinish, ...at(-0.5)), 'asphalt', `blend ends early at ${distance} m`)
    for (const offset of [-3.65, 2.8]) {
      assert.notEqual(corridorSurfaceAt(calvoJoinFinish, ...at(offset)), 'asphalt', `material extends past the Vega curb at ${distance} m`)
    }
  }
})
