import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Raycaster, Vector3 } from 'three'
import { createCalvoBuildings } from '../src/editor/calvo-buildings.ts'
import { createCorridorFrontage } from '../src/editor/corridor-frontage.ts'

const read = path => JSON.parse(readFileSync(`public/${path}`, 'utf8'))

test('Calvo rebuild covers both sides without adding any park frontage or changing the collision plan', () => {
  const { envelopes, fronts, tiles } = read('map-details/corridors/repair-2-casco-frontage.json')
  const ids = Object.values(envelopes).flatMap(tile => tile.parcels.map(parcel => parcel.id))
  for (const prefix of ['5832802', '5833502', '5832813', '5832809', '5733405', '5733406', '5733407',
    '5732401', '5732406', '5732405', '5732001', '5732002', '5732003', '5732004']) {
    assert.ok(ids.includes(`${prefix}VK2753S`), prefix)
  }
  assert.equal(ids.length, new Set(ids).size)
  assert.equal(ids.includes('5732402VK2753S'), false)
  const baseline = [], browser = []
  const ground = (x, z) => 100 + x * .03 - z * .02
  createCorridorFrontage('Baseline', fronts, tiles, ground, baseline)
  createCorridorFrontage('Browser', fronts, tiles, ground, browser, new Set(ids))
  assert.ok(baseline.length > 0)
  assert.deepEqual(browser, baseline)
})

test('portal cuts the wall and follows a sloping sidewalk, while the courtyard stays open at roof level', () => {
  const group = createCalvoBuildings({
    test: { remove: [], parcels: [{
      id: 'test', finish: 'cream', entrance: [3, 0],
      parts: [{ floors: 3, rings: [
        [[0, 0], [8, 0], [8, 8], [0, 8]],
        [[2, 2], [2, 6], [6, 6], [6, 2]],
      ] }],
    }] },
  }, x => x * .125)
  group.updateMatrixWorld(true)
  const forward = new Vector3(0, 0, 1)
  const door = new Raycaster(new Vector3(3, 1, -1), forward).intersectObject(group)
  const wall = new Raycaster(new Vector3(.25, 1, -1), forward).intersectObject(group)
  assert.ok(door[0].point.z > .12, 'door should be behind the front plane')
  assert.ok(Math.abs(wall[0].point.z) < .002, 'wall should remain on the footprint')
  const down = new Vector3(0, -1, 0)
  assert.equal(new Raycaster(new Vector3(4, 20, 4), down).intersectObject(group).length, 0)
  const roof = new Raycaster(new Vector3(4, 20, 1), down).intersectObject(group)
  assert.ok(roof[0].point.y > 10.12, 'tile roof should rise above its eaves beside the courtyard')
})
