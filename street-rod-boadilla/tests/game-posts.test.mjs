import test from 'node:test'
import assert from 'node:assert/strict'
import {
  fixturesOf,
  bands,
  withObjects,
  exported,
  corridors,
  tiles,
  treesOf,
  read,
  road,
  checkPieces,
  meet,
  sizes,
  coast,
  bitOf,
} from './game-posts-fixtures.mjs'
import { besideAsphalt } from '../src/editor/corridor-furniture.ts'
import { corridorSurfaceAt } from '../src/editor/corridor-surfaces.ts'
import { createObstacles, footprint, kinds } from '../src/game/collision.ts'
import { readFurniture, coversTree } from '../src/editor/standing.ts'
import { streetBands } from '../src/editor/corridor-catalog.ts'
import { addPosts } from '../src/game/posts.ts'
import { postKinds, stageImpact, facingPost } from '../src/game/dev/crash-stage.ts'

test('every sign of the survey is drawn, beside the road and not on it', () => {
  const signs = fixturesOf().filter(({ kind }) => kind === 'sign')
  assert.equal(
    signs.length,
    bands.reduce((sum, { signs = [] }) => sum + signs.length, 0),
  )
  for (const band of bands)
    for (const { point } of band.signs ?? []) {
      const spot = besideAsphalt(band, point)
      assert.notEqual(corridorSurfaceAt(band, ...spot), 'asphalt')
      assert.ok(Math.hypot(spot[0] - point[0], spot[1] - point[1]) < 2.6, 'close to where the survey has it')
    }
})

test('every lamp, sign and tree that the map draws near the track is solid', () => {
  const ground = () => 0,
    obstacles = createObstacles(),
    fixtures = fixturesOf(),
    lamps = [],
    walls = [],
    trees = []
  for (const tile of withObjects) {
    const furniture = readFurniture(exported(tile), corridors)
    lamps.push(...furniture.lamps.map(lamp => ({ ...lamp, tile })))
    walls.push(...furniture.walls)
  }
  for (const tile of tiles)
    trees.push(
      ...treesOf(tile)
        .filter(({ x, z }) => !coversTree(corridors, x, z))
        .map(tree => ({ ...tree, tile })),
    )
  for (const [id] of streetBands)
    trees.push(
      ...read(`map-details/corridors/${id}-frontage.json`).trees.map(({ point: [x, z], height, species }) => ({ x, z, height, species })),
    )
  const { models, drawn } = addPosts(obstacles, { fixtures, lamps, walls, trees }, road, ground)
  const solid = (x, z) =>
    obstacles
      .near(x, z, 0.5, [])
      .some(({ ax, az, bx, bz, radius }) => Math.hypot((ax + bx) / 2 - x, (az + bz) / 2 - z) < 0.06 + (ax === bx ? 0 : radius))
  checkPieces(fixtures, trees, models, drawn, solid)
  // Kinds and sizes follow the map.
  const count = kind => [...models.keys(), ...drawn.keys()].filter(id => obstacles.get(id).kind === kind).length
  assert.deepEqual([count('sign'), count('lamppost'), count('mast')], [20, 22, 1])
  assert.ok(count('youngTree') > 150 && count('tree') > 400)
})

test('a trunk stops the car at any speed and never lets it through', () => {
  for (const kmh of [30, 90, 160, 220])
    for (const right of [0, 0.4]) {
      const { car, contact } = meet('tree', kmh, {
        right,
        each: car =>
          assert.ok(
            !car.flight.flying && Math.abs(car.point[1]) < 0.3 ? car.point[0] < (0.1 * kmh) / 3.6 + 0.3 : true,
            `${kmh} km/h at ${right}`,
          ),
      })
      assert.equal(contact.kind, 'tree')
      assert.ok(car.speed < (0.3 * kmh) / 3.6)
    }
})

test('off its middle the car turns round the trunk, and a glancing blow only turns it aside', () => {
  const turned = ({ car }) => (car.heading * 180) / Math.PI
  assert.ok(turned(meet('tree', 90, { right: 0.5 })) > 60, 'its nose stays at the trunk and its tail comes round')
  for (const right of [0.6, 0.66, 0.72]) assert.ok(turned(meet('tree', 90, { right })) > 60, `also ${right} m off it`)
  const corner = meet('tree', 90, { right: 0.8, seconds: 0.6 })
  assert.ok(turned(corner) < -40 && corner.car.speed > 3, 'a corner folds back and slips past')
  const brushed = meet('tree', 90, { right: footprint.width + 0.18 })
  assert.ok(brushed.car.contacts.length && brushed.car.speed * 3.6 > 45, `${brushed.car.speed * 3.6} km/h left`)
})

test('driving past without a touch does nothing', () => {
  for (const kind of Object.keys(sizes)) {
    const { car } = meet(kind, 120, { right: footprint.width + sizes[kind][0] + 0.05 })
    assert.equal(car.contactCount, 0)
    assert.equal(car.gone.length + car.leaning.length, 0)
  }
})

test('the lab can plant every kind of post, and finds a real one ahead of the road', () => {
  for (const kind of postKinds) assert.ok(kinds[kind] && stageImpact('front', 90, 0.1).ahead > 0)
  const line = Array.from({ length: 80 }, (_, i) => [2 * i, 0]),
    clear = () => 1
  const spot = facingPost([{ ax: 100, az: 6 }], line, clear, [0, 0])
  const way = [100 - spot.point[0], 6 - spot.point[1]],
    long = Math.hypot(...way)
  assert.ok(long > 20 && long < 35 && Math.abs(way[0] / long - spot.direction[0]) < 1e-9)
  assert.equal(
    facingPost([{ ax: 100, az: 6 }], line, () => 0.5, [0, 0]),
    undefined,
  )
})

test('a sign quivers at a tap, leans for good when pushed and gives way when the car keeps pushing', () => {
  const tap = meet('sign', 4)
  assert.equal(tap.contact.tier, 'tap')
  assert.equal(tap.car.leaning.length + tap.car.gone.length, 0)
  const lean = meet('sign', 18),
    softer = meet('sign', 10)
  assert.ok(lean.car.leaning[0].angle > softer.car.leaning[0].angle && softer.car.leaning[0].angle > 0.1)
  assert.equal(lean.car.gone.length, 0)
  const pushed = meet('sign', 10, { input: { ...coast, throttle: true }, gear: 1, seconds: 5 })
  assert.deepEqual(pushed.car.gone, [pushed.id])
  assert.ok(pushed.car.leaning[0].angle > 1.4 && pushed.car.point[0] > 5, 'flat, and the car goes on over it')
})

test('from 20 km/h a sign folds or flies and takes 2 to 5% of the speed', () => {
  const drawn = new Set()
  for (let seed = 1; seed <= 40; seed++)
    for (const kmh of [24, 40, 90, 150]) {
      const { car, contact } = meet('sign', kmh, { seed, seconds: 0.4 + 0.1 }),
        id = kinds.sign.outcomes.find(({ bit }) => bit === contact.outcome).id
      drawn.add(id)
      assert.ok(id !== 'hold' && id !== 'lean')
      assert.ok(car.speed * 3.6 > (kmh < 30 ? 0.88 : 0.92) * kmh, `${car.speed * 3.6} of ${kmh} km/h left after ${id}`)
      assert.ok(!car.flight.flying)
    }
  assert.deepEqual([...drawn].sort(), ['fold', 'hook', 'shear', 'tear'])
})

test('a torn-out pole cartwheels, comes to lie on the ground and stays an obstacle', () => {
  for (let seed = 1; seed <= 25; seed++) {
    let highest = 0,
      turned = 0
    const { car } = meet('sign', 90, {
      seed,
      seconds: 9,
      plan: bitOf('sign', 'tear'),
      each: ({ loose: [body] }) => {
        if (!body) return
        highest = Math.max(highest, body.y)
        turned = Math.max(turned, Math.abs(body.rod.tip))
      },
    })
    const [body] = car.loose
    assert.ok(body.resting && body.y < 0.12, `seed ${seed}: at rest ${body.y} m up`)
    assert.ok(Math.abs(Math.cos(body.rod.tip)) < 0.05, 'flat')
    assert.ok(highest > 2 && turned > 1.5, `${highest} m, ${turned} rad`)
    assert.ok(body.top < 0.2, 'low enough to drive over')
  }
})

test('the plate of a sign can sail on ahead, and the pole can hang on for a while', () => {
  const shear = meet('sign', 90, { plan: bitOf('sign', 'shear'), seconds: 8 }),
    [plate] = shear.car.loose
  assert.equal(plate.kind, 'plate')
  assert.ok(plate.resting && plate.x > 30 && shear.car.leaning[0].angle > 1.4)
  let carried = 0
  const hook = meet('sign', 90, {
    plan: bitOf('sign', 'hook'),
    seconds: 9,
    each: ({ loose: [body] }) => {
      if (body?.rod.ride) carried++
    },
  })
  assert.ok(carried > 2 * 120 && carried < 5 * 120, `${carried} ticks`)
  assert.ok(hook.car.loose[0].resting && hook.car.loose[0].x < hook.car.point[0] - 10, 'left behind')
})

test('the same seed breaks a post in the same way', () => {
  const run = () => JSON.stringify(meet('sign', 90, { seed: 7, seconds: 5 }).car.loose)
  assert.equal(run(), run())
})

export { meet, stagePost } from './game-posts-fixtures.mjs'
