import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { corridorSurfaceAt } from '../src/editor/corridor-surfaces.ts'

test('Calvo join finish covers the visible sidewalk gaps without painting the carriageway', async () => {
  assert.ok(existsSync(new URL('../src/editor/calvo-join-finish.ts', import.meta.url)), 'the sidewalk gaps need a visual finish')
  const { calvoJoinFinish } = await import('../src/editor/calvo-join-finish.ts')
  const corridors = ['repair-2-casco', 'repair-2-ronda'].map(name => JSON.parse(readFileSync(
    new URL(`../public/map-details/corridors/${name}-surfaces.json`, import.meta.url), 'utf8',
  )))

  for (const point of [[641.77, -58.43], [649.32, -72.77], [576.73, 29.19], [580.55, 34.73]]) {
    assert.equal(corridorSurfaceAt(calvoJoinFinish, ...point), 'paving', `uncovered sidewalk at ${point}`)
  }
  for (const ring of calvoJoinFinish.stonePaving) {
    const xs = ring.map(([x]) => x), zs = ring.map(([, z]) => z)
    for (let x = Math.min(...xs); x <= Math.max(...xs); x += .1) {
      for (let z = Math.min(...zs); z <= Math.max(...zs); z += .1) {
        if (!corridorSurfaceAt(calvoJoinFinish, x, z)) continue
        assert.ok(corridors.every(corridor => corridorSurfaceAt(corridor, x, z) !== 'asphalt'),
          `visual finish overlaps carriageway at ${x}, ${z}`)
      }
    }
  }
})
