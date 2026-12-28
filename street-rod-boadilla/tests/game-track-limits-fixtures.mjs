import assert from 'node:assert/strict'
import { createTrack } from '../src/track.ts'
import { createCourse, createDrive } from '../src/game/course.ts'
import { createRoute } from '../src/game/ai/route.ts'
import { createTrackLimits } from '../src/game/track-limits.ts'
import { tickSeconds } from '../src/game/clock.ts'
import { readFileSync } from 'node:fs'
import { streetBands } from '../src/editor/corridor-catalog.ts'
import { createTerrainMap } from '../src/game/surfaces.ts'
import { corridorSurfaceAt } from '../src/editor/corridor-surfaces.ts'

export const trackFrom = points => createTrack({ version: 1, name: 'Test track', points, checkpoints: [] })

export const straight = trackFrom([
  [0, 0],
  [120, 0],
])

export const corner = side =>
  trackFrom([
    [0, 0],
    ...Array.from({ length: 49 }, (_, i) => {
      const angle = (i * Math.PI) / 96
      return [45 + 24 * Math.sin(angle), side * 24 * (1 - Math.cos(angle))]
    }),
    [69, side * 70],
  ])

export function prepare(track, terrain, ground, surfaces, roundabout) {
  const course = createCourse(track)
  const route = createRoute(track, terrain)
  return {
    course,
    route,
    drive: createDrive(course, ground, 1, undefined, terrain),
    limits: createTrackLimits(route, track, surfaces, roundabout),
  }
}

export function pointBeside(route, branch, distance, offset) {
  const [x, z] = route.pointAt(branch, distance),
    heading = route.headingAt(branch, distance)
  return [x - offset * Math.sin(heading), z + offset * Math.cos(heading)]
}

export function follow({ route, drive, limits }, branch, to, offset = 0, from = 0) {
  for (let distance = from; distance <= to; distance += 0.5) {
    drive.point = pointBeside(route, branch, distance, offset)
    drive.heading = route.headingAt(branch, distance)
    assert.equal(limits.step(drive, tickSeconds), false, `route ${branch} at ${distance} m`)
  }
}

export function expectDistanceReset({ limits, drive }) {
  assert.equal(limits.step(drive, 2 - tickSeconds), false)
  assert.equal(limits.step(drive, tickSeconds), true)
  assert.equal(limits.outside, undefined)
  assert.equal(limits.warning, false)
}

export function setDrive(drive) {
  Object.assign(drive, {
    point: [48, 11],
    speed: 28,
    forwardSpeed: -8,
    vx: -8,
    vz: 25,
    yawRate: 4,
    steering: 1,
    activeTime: 9,
    startedAt: 2,
    checkpoint: 3,
    damage: 0.6,
    cylinders: 3,
    pinned: 1,
    stun: 0.2,
    touching: 2,
    touchAge: 0.02,
    over: 2,
  })
}

export const read = path => JSON.parse(readFileSync(path, 'utf8'))

const track1 = createTrack(read('public/tracks/track-1-v1-draft.json'))

export const surfaces1 = ['nacedero', ...streetBands.map(([id]) => id)].map(id => read(`public/map-details/corridors/${id}-surfaces.json`))

export const terrain1 = createTerrainMap(surfaces1)

export const roundaboutEntry = track1.legs.find(leg => leg.to === 'roundabout-entry').lengthMeters

export const prepareTrack1 = () => prepare(track1, terrain1, undefined, surfaces1)

export function markedEdge(route, distance, side) {
  const [x, z] = route.pointAt(0, distance)
  const [ax, az] = route.pointAt(0, distance - 0.1),
    [bx, bz] = route.pointAt(0, distance + 0.1)
  const heading = Math.atan2(bz - az, bx - ax)
  const at = offset => [x - side * offset * Math.sin(heading), z + side * offset * Math.cos(heading)]
  // Find the last corner on the road independently of the game's segment clipping.
  const facing = route.headingAt(0, distance),
    cos = Math.cos(facing),
    sin = Math.sin(facing)
  const asphalt = offset =>
    [-2.05, 2.05].some(ahead => {
      const [x, z] = at(offset)
      const point = [x + ahead * cos + side * 0.91 * sin, z + ahead * sin - side * 0.91 * cos]
      return surfaces1.map(layer => corridorSurfaceAt(layer, ...point)).findLast(Boolean) === 'asphalt'
    })
  let low = 0,
    high = 8
  assert.ok(asphalt(low) && !asphalt(high))
  while (high - low > 1e-8) {
    const middle = (low + high) / 2
    if (asphalt(middle)) low = middle
    else high = middle
  }
  return metres => at(low + metres)
}

export function prepareTrack2() {
  const { race } = read('public/tracks/index.json').tracks.find(entry => entry.id === 'track-2')
  const track = createTrack(read('public/tracks/track-2.json'))
  return { ...prepare(track, terrain1, undefined, surfaces1, race.roundabout), roundabout: race.roundabout }
}
