import assert from 'node:assert/strict'
import * as THREE from 'three'
import { readFileSync, existsSync } from 'node:fs'
import { streetBands } from '../src/editor/corridor-catalog.ts'
import { centreline, tilesAlong } from '../src/game/walls.ts'
import { createTrack } from '../src/track.ts'
import { alongLine } from '../src/game/posts.ts'
import { gunzipSync } from 'node:zlib'
import { readTrees, readInstances, lampColors, keepsFurniture, lampFootOf } from '../src/editor/standing.ts'
import { createJunctionFixtures, createRoundaboutFurniture } from '../src/editor/corridor-furniture.ts'
import { createObstacles, footprint, kinds } from '../src/game/collision.ts'
import { createDrive, stepDrive } from '../src/game/course.ts'
import { createCrashEffects } from '../src/game/crash-effects.ts'
import { takeOff } from '../src/game/chassis.ts'

export const read = path => JSON.parse(readFileSync(`public/${path}`, 'utf8'))

const corridor = id => read(`map-details/corridors/${id}-surfaces.json`)

export const nacedero = corridor('nacedero'),
  bands = streetBands.map(([id]) => corridor(id))

export const corridors = { nacedero, roundabout: read('map-details/corridors/nacedero.json').roundabout.center, bands }

export const road = centreline(createTrack(read('tracks/track-1-v1-draft.json')).legs),
  tiles = tilesAlong(road),
  near = alongLine(road)

export const exported = id => {
  const bytes = gunzipSync(readFileSync(`public/map-details/objects/${id}.glb.gz`))
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length)
}

export const withObjects = tiles.filter(id => existsSync(`public/map-details/objects/${id}.glb.gz`))

export const treesOf = id => {
  const bytes = readFileSync(`public/trees/${id}.bin`)
  return readTrees(id, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length))
}

// Draw the street details without a browser.
export function fixturesOf(ground = () => 0) {
  const context = new Proxy({}, { get: () => () => {}, set: () => true }),
    before = globalThis.document
  globalThis.document = { createElement: () => ({ getContext: () => context }) }
  const fixtures = []
  try {
    for (const band of bands) createJunctionFixtures(band, ground, undefined, undefined, fixtures)
    for (const surfaces of [nacedero, ...bands]) createRoundaboutFurniture(surfaces, ground, fixtures)
  } finally {
    globalThis.document = before
  }
  return fixtures
}

export function checkPieces(fixtures, trees, models, drawn, solid) {
  // Look at the drawn pieces themselves and not at the lists above.
  let poles = 0,
    crowns = 0
  for (const tile of withObjects)
    for (const { tint, matrix, size } of readInstances(exported(tile))) {
      if (!lampColors.has(tint) || !keepsFurniture(corridors, tint, matrix.elements)) continue
      const foot = lampFootOf(tint, matrix.elements)
      if (!near(...foot)) continue
      assert.ok(solid(...foot), `${tile}: part of a lamp at ${foot}`)
      if (size.y > 5) poles++
    }
  for (const { x, z } of trees)
    if (near(x, z)) {
      assert.ok(solid(x, z))
      crowns++
    }
  for (const { kind, point } of fixtures) assert.ok(solid(...point), `${kind} at ${point}`)
  assert.equal(models.size, fixtures.length)
  assert.equal(drawn.size, poles + crowns)
  assert.ok(poles > 50 && crowns > 600, `${poles} lamps and ${crowns} trees`)
}

export const dt = 1 / 120

export const course = { start: { point: [4, 0], direction: [1, 0] }, checkpoints: [], finish: { point: [1e6, 0], direction: [1, 0] } }

export const coast = { throttle: false, brake: false, steer: 0 }

export const sizes = { sign: [0.035, 2.6], lamppost: [0.13, 4.3], tallLamp: [0.12, 5.6], tree: [0.22, 8.4], youngTree: [0.12, 4.4] }

// Send the car at a post that stands `right` metres off its middle.
export function meet(kind, kmh, { right = 0, seed = 1, seconds = 3, input = coast, plan = 0, gear = 4, each } = {}) {
  const obstacles = createObstacles(),
    [radius, height] = sizes[kind],
    speed = kmh / 3.6
  const id = obstacles.add({
    kind,
    at: [footprint.length + radius + 0.1 * speed, right],
    radius,
    base: 0,
    bottom: 0,
    top: height,
    crown: kind.endsWith('ree') ? 0.4 * height : undefined,
  })
  const car = Object.assign(createDrive(course, undefined, seed, obstacles), {
    point: [0, 0],
    heading: 0,
    speed,
    forwardSpeed: speed,
    vx: speed,
    gear,
    crashPlan: plan,
  })
  for (let i = 0; i < seconds * 120; i++) {
    stepDrive(course, car, input, dt)
    each?.(car, i)
  }
  return { car, id, obstacles, contact: car.contacts[0] }
}

export const bitOf = (kind, id) => kinds[kind].outcomes.find(outcome => outcome.id === id).bit

// Play a crash with its presentation, on a post made of plain parts.
export function stagePost(kind, kmh, options = {}) {
  const calls = {},
    note =
      name =>
      (...args) => {
        ;(calls[name] ??= []).push(args)
      },
    model = new THREE.Group(),
    material = new THREE.MeshLambertMaterial()
  model.position.set(options.x ?? 0, 0, 0)
  checkPostHeight(model, material)
  const scene = new THREE.Group()
  scene.add(model)
  const sound = Object.fromEntries(
    ['knock', 'thud', 'grate', 'bang', 'clang', 'boom', 'screech', 'tube', 'brush', 'scrape', 'glass', 'wood', 'iron'].map(name => [
      name,
      note(name),
    ]),
  )
  const effects = createCrashEffects({
    models: { get: () => model },
    scars: { mark: note('scar'), clear() {} },
    car: { scratch: note('scratch'), polish: note('polish') },
    particles: { emit: note('emit') },
    debris: { throw: note('throw') },
    shadows: { cast: note('shadow'), clear() {} },
    sound,
    camera: { direct: note('camera') },
    refreshShadows: note('refresh'),
    random: () => 0.5,
  })
  let ticks = 0
  const result = meet(kind, kmh, {
    ...options,
    each: (car, i) => {
      if (!i) model.position.copy({ x: car.obstacles.near(0, 0, 200, [])[0].ax, y: 0, z: options.right ?? 0 })
      const before = options.pure && JSON.stringify([car.loose, car.leaning, car.vx, car.contacts])
      effects.observe(car)
      if (++ticks % 2 === 0) effects.render(car, 1 / 60, 1)
      if (options.pure) assert.equal(JSON.stringify([car.loose, car.leaning, car.vx, car.contacts]), before)
      options.watch?.(car, model, i)
    },
  })
  return { ...result, model, scene, effects, calls }
}

function checkPostHeight(model, material) {
  for (const [name, y] of [
    [undefined, 1],
    ['head', 3],
    ['glass', 3.1],
    ['plate', 2.3],
    ['crown', 3],
  ]) {
    const part = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), material)
    part.position.y = y
    part.castShadow = true
    if (name) part.userData.part = name
    model.add(part)
  }
}

export const topOf = model => new THREE.Vector3(0, 1, 0).applyQuaternion(model.quaternion)

export const drawnBy = ({ contact }) => kinds[contact.kind].outcomes.find(({ bit }) => bit === contact.outcome).id

// Throw the car at a post through the air: `high` metres up, turned by `roll`.
export function throwAt(kind, kmh, { high = 0, roll = 0, right = 0, plan = 0, seconds = 6, wx = 0 } = {}) {
  const obstacles = createObstacles(),
    [radius, height] = sizes[kind],
    speed = kmh / 3.6
  const id = obstacles.add({
    kind,
    at: [footprint.length + radius + 0.1 * speed, right],
    radius,
    base: 0,
    bottom: 0,
    top: height,
    crown: kind.endsWith('ree') ? 0.4 * height : undefined,
  })
  const car = Object.assign(createDrive(course, undefined, 3, obstacles), {
    point: [0, 0],
    heading: 0,
    speed,
    forwardSpeed: speed,
    vx: speed,
    gear: 4,
    crashPlan: plan,
    bodyY: high,
    roll,
    verticalSpeed: 1,
  })
  takeOff(car)
  car.flight.wx = wx
  let after
  for (let i = 0; i < seconds * 120; i++) {
    stepDrive(course, car, coast, dt)
    if (car.contactCount && after === undefined) after = Math.hypot(car.vx, car.vz) * 3.6
    assert.ok(Number.isFinite(car.point[0] + car.bodyY + car.vx))
  }
  return { car, id, contact: car.contacts[0], after }
}
