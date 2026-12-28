import { readFileSync } from 'node:fs'
import { streetBands } from '../src/editor/corridor-catalog.ts'
import { createTerrainMap, surfaceNumber } from '../src/game/surfaces.ts'
import { createTrack } from '../src/track.ts'
import { createDrive, lockedRpm, stepDrive } from '../src/game/course.ts'
import { createParticles } from '../src/game/particles.ts'
import { createDebris } from '../src/game/debris.ts'
import { createSurfaceEffects } from '../src/game/surface-effects.ts'

export const dt = 1 / 120

const course = { start: { point: [4, 0], direction: [1, 0] }, checkpoints: [], finish: { point: [1e6, 0], direction: [1, 0] } }

export const coast = { throttle: false, brake: false, steer: 0 }

export const gas = { ...coast, throttle: true },
  brake = { ...coast, brake: true }

export const read = path => JSON.parse(readFileSync(path, 'utf8'))

export const corridors = ['nacedero', ...streetBands.map(([id]) => id)].map(id => read(`public/map-details/corridors/${id}-surfaces.json`))

export const terrain = createTerrainMap(corridors)

export const track = createTrack(read('public/tracks/track-1-v1-draft.json'))

export const liftAt = (fromX, fromZ, x, z, out) => {
  out.height = 0
}

export const only = id => ({ liftAt, surfaceAt: () => surfaceNumber[id] })

// Asphalt to the left of the car and another surface to its right.
export const split = id => ({ liftAt, surfaceAt: (x, z) => surfaceNumber[z > 0 ? id : 'asphalt'] })

export function rolling(kmh, ground, gear = 3) {
  const car = createDrive(course, undefined, 3, undefined, ground)
  car.point = [0, 0]
  car.speed = car.forwardSpeed = kmh / 3.6
  car.gear = gear
  car.rpm = lockedRpm(car.speed, gear)
  return car
}

export function run(car, seconds, input = coast) {
  for (let i = 0; i < seconds / dt; i++) stepDrive(course, car, input, dt)
  return car
}

export const motion = ({ point, heading, speed, sideslip, yawRate, bodyY, pitch, roll, rpm, wheels }) => ({
  point,
  heading,
  speed,
  sideslip,
  yawRate,
  bodyY,
  pitch,
  roll,
  rpm,
  wheels: wheels.map(({ surface, x, z, ...rest }) => rest),
})

// Drive on one surface with everything that it shows and sounds like.
export function shown(ground, kmh, seconds = 1, input = coast) {
  const car = rolling(kmh, ground),
    calls = { roll: [], tremble: [], parts: [], kerb: [], beats: [] }
  const particles = createParticles(),
    debris = createDebris(() => 0)
  const effects = createSurfaceEffects({
    particles,
    debris: {
      throw: chunk => {
        calls.parts.push(chunk.part)
        debris.throw(chunk)
      },
      stats: debris.stats,
    },
    sound: { roll: (...levels) => calls.roll.push(levels), kerb: level => calls.kerb.push(level) },
    camera: { tremble: level => calls.tremble.push(level), direct: beat => calls.beats.push(beat) },
  })
  let most = 0
  for (let i = 0; i < seconds / dt; i++) {
    stepDrive(course, car, input, dt)
    effects.observe(car)
    if (i % 2) continue
    particles.advance(2 * dt)
    debris.update(2 * dt)
    effects.render(car, 2 * dt)
    most = Math.max(most, particles.stats().live)
  }
  const [gravel, grass] = effects.group.children
  return {
    car,
    calls,
    effects,
    most,
    emitted: particles.stats().emitted,
    tracks: { gravel: gravel.geometry.drawRange.count / 6, grass: grass.geometry.drawRange.count / 6 },
  }
}

// A long kerb across the way of the car, `metres` ahead, that it meets at an angle in degrees.
export function kerbAhead(angle, metres = 8) {
  const cos = Math.cos((angle * Math.PI) / 180),
    sin = Math.sin((angle * Math.PI) / 180)
  return createTerrainMap(
    [],
    [
      [
        [metres - 40 * cos, -40 * sin],
        [metres + 40 * cos, 40 * sin],
      ],
    ],
  )
}
