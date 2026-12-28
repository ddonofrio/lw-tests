import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Color, Raycaster, Texture, Vector3 } from 'three'
import { createCalvoBuildings } from '../src/editor/calvo-buildings.ts'
import { createCorridorFrontage } from '../src/editor/corridor-frontage.ts'
import { createTerrain } from '../src/editor/terrain.ts'

const read = path => JSON.parse(readFileSync(`public/${path}`, 'utf8'))

test('Calvo rebuild covers both sides without adding any park frontage or changing the collision plan', () => {
  const { envelopes, fronts, tiles } = read('map-details/corridors/repair-2-casco-frontage.json')
  const ids = Object.values(envelopes).flatMap(tile => tile.parcels.map(parcel => parcel.id))
  for (const prefix of [
    '5832802',
    '5833502',
    '5832813',
    '5832809',
    '5733405',
    '5733406',
    '5733407',
    '5732401',
    '5732406',
    '5732405',
    '5732001',
    '5732002',
    '5732003',
    '5732004',
  ]) {
    assert.ok(ids.includes(`${prefix}VK2753S`), prefix)
  }
  assert.equal(ids.length, new Set(ids).size)
  assert.equal(ids.includes('5732402VK2753S'), false)
  const baseline = [],
    browser = []
  const ground = (x, z) => 100 + x * 0.03 - z * 0.02
  createCorridorFrontage('Baseline', fronts, tiles, ground, baseline)
  createCorridorFrontage('Browser', fronts, tiles, ground, browser, new Set(ids))
  assert.ok(baseline.length > 0)
  assert.deepEqual(browser, baseline)
})

test('portal cuts the wall and follows a sloping sidewalk, while the courtyard stays open at roof level', () => {
  const group = createCalvoBuildings(
    {
      test: {
        remove: [],
        parcels: [
          {
            id: 'test',
            finish: 'cream',
            entrance: [3, 0],
            parts: [
              {
                floors: 3,
                rings: [
                  [
                    [0, 0],
                    [8, 0],
                    [8, 8],
                    [0, 8],
                  ],
                  [
                    [2, 2],
                    [2, 6],
                    [6, 6],
                    [6, 2],
                  ],
                ],
              },
            ],
          },
        ],
      },
    },
    x => x * 0.125,
  )
  group.updateMatrixWorld(true)
  const forward = new Vector3(0, 0, 1)
  const door = new Raycaster(new Vector3(3, 1, -1), forward).intersectObject(group)
  const wall = new Raycaster(new Vector3(0.25, 1, -1), forward).intersectObject(group)
  assert.ok(door[0].point.z > 0.12, 'door should be behind the front plane')
  assert.ok(Math.abs(wall[0].point.z) < 0.002, 'wall should remain on the footprint')
  const down = new Vector3(0, -1, 0)
  assert.equal(new Raycaster(new Vector3(4, 20, 4), down).intersectObject(group).length, 0)
  const roof = new Raycaster(new Vector3(4, 20, 1), down).intersectObject(group)
  assert.ok(roof[0].point.y > 10.12, 'tile roof should rise above its eaves beside the courtyard')
})

test('a shallow casing in front of a façade stays solid and cannot sprout a sill or shutter', () => {
  const group = createCalvoBuildings(
    {
      test: {
        remove: [],
        parcels: [
          {
            id: 'casing',
            finish: 'brick',
            parts: [
              {
                floors: 2,
                rings: [
                  [
                    [2, -0.38],
                    [6, -0.38],
                    [6, 0],
                    [2, 0],
                  ],
                ],
              },
              {
                floors: 3,
                rings: [
                  [
                    [0, 0],
                    [8, 0],
                    [8, 8],
                    [0, 8],
                  ],
                ],
              },
            ],
          },
        ],
      },
    },
    () => 0,
  )
  group.updateMatrixWorld(true)
  for (const y of [1.5, 4.45]) {
    const ray = new Raycaster(new Vector3(4, y, -2), new Vector3(0, 0, 1))
    assert.ok(Math.abs(ray.intersectObject(group)[0].point.z + 0.38) < 0.002, 'casing face must be continuous')
  }
})

test('the 324 m wood leaf stays clear and the market entrance shares its display reveal', () => {
  const { envelopes } = read('map-details/corridors/repair-2-casco-frontage.json')
  const data = readFileSync('public/map-details/elevations.bin')
  const bytes = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)
  const { ground } = createTerrain(bytes, [], new Texture())
  const group = createCalvoBuildings(envelopes, ground)
  group.updateMatrixWorld(true)
  function hitFace([ax, az], [bx, bz], [x, z], along, height) {
    const tangent = new Vector3(bx - ax, 0, bz - az).normalize()
    const outward = new Vector3(-tangent.z, 0, tangent.x)
    const wall = new Vector3(ax, 0, az)
    const target = new Vector3(x, 0, z).sub(wall).dot(tangent) + along
    wall.addScaledVector(tangent, target)
    wall.y = ground(wall.x, wall.z) + height
    const ray = new Raycaster(wall.add(outward), outward.clone().negate(), 0, 2)
    return ray.intersectObject(group)[0]
  }
  const house = [
    [632.83, -25.72],
    [627.29, -19.67],
    [630.1, -23.2],
  ]
  for (const height of [0.55, 0.76, 1.22]) {
    const leaf = hitFace(...house, 0, height)
    assert.ok(Math.abs(leaf.distance - 1.25) < 0.005, `door leaf crossed at ${height} m`)
    const color = new Color().fromBufferAttribute(leaf.object.geometry.getAttribute('color'), leaf.face.a)
    assert.equal(color.getHex(), 0x665044)
  }
  const market = [
    [599.65, -6.5],
    [615.96, -19.97],
    [607.8, -13.22],
  ]
  const display = hitFace(...market, -1, 1.2)
  const threshold = hitFace(...market, 1, 0.2)
  assert.ok(Math.abs(display.distance - 1.25) < 0.005, 'display glass must sit inside the reveal')
  assert.ok(Math.abs(threshold.distance - display.distance) < 0.005, 'the access must share the reveal and reach the footway')
})
