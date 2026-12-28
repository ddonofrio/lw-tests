import assert from 'node:assert/strict'
import test from 'node:test'
import { corridorAppearance } from '../src/editor/corridor-surfaces.ts'
import { createTrack } from '../src/track.ts'
import { insideRing } from '../src/game/walls.ts'
import { diskFiles } from '../tools/ai/node-world.mjs'

const corridor = name => diskFiles.json(`map-details/corridors/${name}.json`)
const [nacedero, banks, paseo, paseoFrontage, martires, martiresFrontage, second, first] = await Promise.all([
  corridor('nacedero'),
  corridor('nacedero-surfaces'),
  corridor('repair-2-paseo-surfaces'),
  corridor('repair-2-paseo-frontage'),
  corridor('martires-surfaces'),
  corridor('martires-frontage'),
  diskFiles.json('tracks/track-2.json'),
  diskFiles.json('tracks/track-1-v1-draft.json'),
])

function near(point, target, radius) {
  return Math.hypot(point[0] - target[0], point[1] - target[1]) <= radius
}

test('Track 2 has paired low planting groups at the start, in Paseo and beside the finish', () => {
  const compositions = [
    [paseo, [884, 48], 8],
    [paseo, [853, 42], 9],
    [paseo, [801, 4], 8],
    [paseo, [784, 2], 7],
    [martires, [641, -373], 8],
    [martires, [645, -330], 9],
    [martires, [673, -317], 9],
    [martires, [676, -280], 8],
    [martires, [687, -265], 7],
  ]
  for (const [layer, anchor, radius] of compositions) {
    const beds = (layer.flowerBeds ?? []).filter(({ point }) => near(point, anchor, radius))
    assert.ok(beds.length >= 2, `missing grouped planting around ${anchor}`)
    assert.ok(
      beds.some(({ radii: [x, z] }) => x > 0.8 || z > 0.8),
      `missing larger bed around ${anchor}`,
    )
  }
  assert.equal(paseoFrontage.trees.find(({ point }) => near(point, [783, 1], 1))?.species, 3)
  assert.equal(martiresFrontage.trees.find(({ point }) => near(point, [659, -346], 1))?.species, 3)
})

test('the Paseo overlook has two low stone seats with an open view between them', () => {
  const anchors = [
    [836.9, -5.85],
    [841.9, -9.2],
  ]
  const seats = anchors.map(anchor =>
    nacedero.walls.find(
      ({ points, height, width }) =>
        points.length === 2 && height >= 0.4 && height <= 0.5 && width >= 0.48 && points.every(point => near(point, anchor, 1.5)),
    ),
  )
  assert.ok(seats.every(Boolean), 'missing overlook seating')
  const midpoint = (a, b) => a.map((value, index) => (value + b[index]) / 2)
  const gap = midpoint(...anchors)
  assert.ok(!nacedero.walls.some(({ points, width }) => points.some(point => near(point, gap, 1.5 + width / 2))))
  assert.ok(!(paseo.flowerBeds ?? []).some(({ point }) => near(point, gap, 1.5)), 'planted across the view')
  for (const anchor of anchors) {
    assert.ok(
      corridorAppearance(paseo).stonePaving.some(ring => insideRing(anchor, ring)),
      `seat outside its stone pad at ${anchor}`,
    )
  }
  for (const track of [first, second]) {
    for (const leg of createTrack(track).legs) {
      for (let distance = 0; distance <= leg.lengthMeters; distance++) {
        assert.ok(
          seats.every(({ points }) => points.every(point => !near(point, leg.sample(distance).point, 10))),
          `seat too close to the shared race at ${distance} m`,
        )
      }
    }
  }
})

test('the nearest finish beds form compact planting pockets on both sides of the crossing', () => {
  for (const anchor of [
    [686.5, -263.9],
    [702.4, -267.3],
  ]) {
    const pair = (martires.flowerBeds ?? []).filter(({ point }) => near(point, anchor, 1.65))
    assert.equal(pair.length, 2, `expected two lobes in the planting pocket at ${anchor}`)
    const [a, b] = pair
    const [dx, dz] = a.point.map((value, i) => value - b.point[i])
    assert.ok(
      (dx / (a.radii[0] + b.radii[0])) ** 2 + (dz / (a.radii[1] + b.radii[1])) ** 2 < 1,
      `the finish blooms should read as one planted pocket at ${anchor}`,
    )
  }
})

test('the warm frontage and soft ground finishes frame the drive outside the shared lane', () => {
  const front = (data, id) => data.fronts.find(building => building.id === id)
  for (const [data, id] of [
    [nacedero, '6030004VK2762N'],
    [nacedero, '5835603VK2753S'],
    [martiresFrontage, '5735101VK2753N'],
    [martiresFrontage, '5738303VK2753N'],
  ]) {
    const roof = front(data, id).roofColor
    assert.match(roof ?? '', /^#[\da-f]{6}$/i, `missing authored roof finish for ${id}`)
    const rgb = roof
      .slice(1)
      .match(/../g)
      .map(channel => parseInt(channel, 16))
    assert.ok(rgb[0] > rgb[1] && rgb[1] > rgb[2], `roof finish should be warm for ${id}`)
  }

  checkLayers()

  const finishPolygons = [banks, paseo, martires].flatMap(layer => layer.dryVerge ?? [])
  const beds = [paseo, martires].flatMap(layer => layer.flowerBeds ?? [])
  for (const data of [first, second]) {
    for (const leg of createTrack(data).legs) {
      const steps = Math.ceil(leg.lengthMeters / 0.5)
      for (let i = 0; i <= steps; i++) {
        const {
          point: [x, z],
          direction: [dx, dz],
        } = leg.sample((i * leg.lengthMeters) / steps)
        for (const offset of [-2.3, 0, 2.3]) {
          const point = [x - dz * offset, z + dx * offset]
          assert.ok(!finishPolygons.some(ring => insideRing(point, ring)), `ground finish inside the lane at ${point}`)
          assert.ok(
            !beds.some(
              ({ point: [cx, cz], radii: [rx, rz] }) => ((point[0] - cx) / (rx + 0.25)) ** 2 + ((point[1] - cz) / (rz + 0.25)) ** 2 <= 1,
            ),
            `planting inside the lane at ${point}`,
          )
        }
      }
    }
  }
})

function checkLayers() {
  for (const [layer, spots] of [
    [
      banks,
      [
        [882.41, 46.04],
        [852.14, 41.52],
      ],
    ],
    [
      paseo,
      [
        [803.53, 3.86],
        [789.85, 3.75],
      ],
    ],
    [
      martires,
      [
        [637.76, -378.53],
        [644.79, -330.36],
        [672.07, -285.89],
      ],
    ],
  ]) {
    for (const point of spots) {
      assert.ok(
        (layer.dryVerge ?? []).some(ring => insideRing(point, ring)) || (layer.planters ?? []).some(ring => insideRing(point, ring)),
        `unframed roadside at ${point}`,
      )
    }
  }
}
