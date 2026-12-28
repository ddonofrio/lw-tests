import { kinds, createObstacles } from '../src/game/collision.ts'
import { createDrive, stepDrive } from '../src/game/course.ts'
import { takeOff } from '../src/game/chassis.ts'
import { createRallyCar } from '../src/rally-car.ts'
import { createCrashEffects } from '../src/game/crash-effects.ts'

export const dt = 1 / 120

export const course = { start: { point: [4, 0], direction: [1, 0] }, checkpoints: [], finish: { point: [1e6, 0], direction: [1, 0] } }

export const coast = { throttle: false, brake: false, steer: 0 }

export const radius = 0.15

export const tear = kinds.bollard.outcomes.find(({ id }) => id === 'tear').bit

export function plant(places, top = 0.64) {
  const obstacles = createObstacles()
  for (const { ahead, right } of places) obstacles.add({ kind: 'bollard', at: [ahead, right], radius, base: 0, bottom: 0, top })
  return obstacles
}

export function rolling(kmh, places = [], seed = 1) {
  const car = createDrive(course, undefined, seed, plant(places))
  car.point = [0, 0]
  car.speed = car.forwardSpeed = car.vx = kmh / 3.6
  return car
}

// A car in the air, with its nose up or its right side up by an angle, falling or turning.
export function aloft({
  height = 1,
  kmh = 0,
  aside = 0,
  pitch = 0,
  roll = 0,
  pitchRate = 0,
  rollRate = 0,
  yawRate = 0,
  climb = 0,
  places,
  seed,
} = {}) {
  const car = rolling(kmh, places, seed)
  Object.assign(car, { bodyY: height, pitch, roll, pitchRate, rollRate, yawRate, vz: aside, verticalSpeed: climb })
  takeOff(car)
  return car
}

export function run(car, seconds, each, input = coast) {
  for (let i = 0; i < seconds * 120; i++) {
    stepDrive(course, car, input, dt)
    each?.(i)
  }
  return car
}

export const numbers = car => [
  ...car.point,
  car.bodyY,
  car.heading,
  car.pitch,
  car.roll,
  car.speed,
  car.vx,
  car.vz,
  car.verticalSpeed,
  car.yawRate,
  ...Object.values(car.flight).filter(value => typeof value === 'number'),
]

export const upright = car => Math.cos(car.pitch) * Math.cos(car.roll)

// A kerb along the road, two metres to the right of the car, and nothing else.
export const kerb = [
  [
    [-50, 3],
    [400, 3],
  ],
]

export function sliding(kmh, slip, terrain) {
  const car = createDrive(course, undefined, 1, undefined, terrain)
  car.point = [0, 0]
  Object.assign(car, {
    speed: kmh / 3.6,
    forwardSpeed: (kmh / 3.6) * Math.cos(slip),
    sideslip: slip,
    vx: (kmh / 3.6) * Math.cos(slip),
    vz: (kmh / 3.6) * Math.sin(slip),
  })
  return car
}

// What the presentation paints on the real car while a drive runs.
export function painted(car, seconds) {
  const model = createRallyCar(true),
    nothing = () => {}
  const meshes = model.group.children.filter(child => child.geometry)
  const clean = meshes.map(({ geometry }) => geometry.attributes.color.array.slice())
  const effects = createCrashEffects({
    models: new Map(),
    scars: { mark: nothing, clear: nothing },
    particles: { emit: nothing },
    debris: { throw: nothing },
    shadows: { cast: nothing, clear: nothing },
    sound: { knock: nothing, thud: nothing, grate: nothing, bang: nothing, clang: nothing, boom: nothing, screech: nothing },
    camera: { direct: nothing },
    refreshShadows: nothing,
    car: { scratch: mark => ('wayX' in mark ? model.graze(mark) : model.scratch(mark)), polish: model.polish },
  })
  const marks = { roof: 0, left: 0, right: 0, under: 0 }
  let half
  const count = () => {
    for (const side in marks) marks[side] = 0
    meshes.forEach(
      (
        {
          geometry: {
            attributes: { color, position, normal },
          },
          position: home,
        },
        m,
      ) => {
        for (let i = 0; i < color.count; i++) {
          if (color.array[3 * i] === clean[m][3 * i]) continue
          const x = position.getX(i) + home.x,
            y = position.getY(i) + home.y
          if (normal.getY(i) > 0.7 && y > 1.4) marks.roof++
          else if (Math.abs(normal.getX(i)) > 0.5) marks[x < 0 ? 'left' : 'right']++
        }
      },
    )
    return marks.roof
  }
  run(car, seconds, i => {
    effects.observe(car)
    if (half === undefined && car.flight.rub > 1 && car.speed < 8) half = count()
  })
  count()
  return { marks, half, meshes, clean, effects }
}

// Watch a drive with the effects and note what they ask for.
export function watched(car, seconds) {
  const calls = { knock: [], thud: [], grate: [], bang: [], clang: [], boom: [], screech: [] },
    beats = [],
    nothing = () => {}
  let sparks = 0,
    puffs = 0
  const effects = createCrashEffects({
    models: new Map(),
    scars: { mark: nothing, clear: nothing },
    particles: { emit: ({ shape }) => (shape ? sparks++ : puffs++) },
    debris: { throw: nothing },
    shadows: { cast: nothing, clear: nothing },
    sound: Object.fromEntries(Object.entries(calls).map(([name, list]) => [name, level => list.push(level)])),
    camera: { direct: (beat, scale = 1) => beats.push(beat.shake * scale) },
    refreshShadows: nothing,
    car: { scratch: nothing, polish: nothing },
    random: () => 0.5,
  })
  run(car, seconds, i => {
    effects.observe(car)
    if (i % 2) effects.render(car, 1 / 60, 1)
  })
  return { calls, beats, effects, sparks, puffs }
}
