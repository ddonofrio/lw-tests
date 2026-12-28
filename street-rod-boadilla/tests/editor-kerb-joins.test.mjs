import assert from 'node:assert/strict'
import test from 'node:test'
import { Box3 } from 'three'
import { createStreetDetails } from '../src/editor/corridor-mesh.ts'
import { diskFiles } from '../tools/ai/node-world.mjs'

test('a visual kerb join moves only the drawn end, keeping the physical span', () => {
  const original = [
    [1, 2],
    [4, 2],
  ]
  const ground = () => 10
  const kerbs = []
  const group = createStreetDetails(
    'Kerb join',
    {
      asphalt: [],
      paving: [],
      islands: [],
      paint: [],
      kerbs: [original],
      kerbJoins: [
        {
          ends: [
            [4, 2],
            [5, 2],
          ],
          point: [4.5, 2],
        },
      ],
    },
    ground,
    undefined,
    undefined,
    kerbs,
  )

  assert.deepEqual(kerbs, [original])
  assert.equal(new Box3().setFromObject(group).max.x, 4.5)
})

test('the two Mártires kerb joins pair original ends from both sides of the layer boundary', async () => {
  const source = name => diskFiles.json(`map-details/corridors/${name}-surfaces.json`)
  const [nacedero, martires] = await Promise.all([source('nacedero'), source('martires')])
  const joins = martires.kerbJoins ?? []
  assert.equal(joins.length, 2)
  for (const {
    ends: [oldEnd, newEnd],
    point,
  } of joins) {
    assert.ok(nacedero.asphalt.flat().some(p => p[0] === oldEnd[0] && p[1] === oldEnd[1]))
    assert.ok(martires.kerbs.some(run => [run[0], run.at(-1)].some(p => p[0] === newEnd[0] && p[1] === newEnd[1])))
    for (const end of [oldEnd, newEnd]) assert.ok(Math.hypot(point[0] - end[0], point[1] - end[1]) < 1)
  }
})
