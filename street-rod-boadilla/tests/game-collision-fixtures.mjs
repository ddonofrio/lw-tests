import { createObstacles, footprint, kinds } from '../src/game/collision.ts'
import { createDrive, stepDrive } from '../src/game/course.ts'
import { stageImpact } from '../src/game/dev/crash-stage.ts'
import { Group, Mesh, BoxGeometry, MeshBasicMaterial, Vector3 } from 'three'
import { createGroundScars } from '../src/game/ground-scars.ts'
import { createCrashEffects, scratchOf } from '../src/game/crash-effects.ts'
import { createRallyCar } from '../src/rally-car.ts'
import { harmBit } from '../src/game/damage-outcomes.ts'

export const dt = 1 / 120

export const course = { start: { point: [4, 0], direction: [1, 0] }, checkpoints: [], finish: { point: [1e6, 0], direction: [1, 0] } }

export const coast = { throttle: false, brake: false, steer: 0 }

export const gas = { ...coast, throttle: true }

export const radius = 0.15

// Every device that a crash can use, with a note of each call.
export function stage() {
  const calls = { knock: [], thud: [], grate: [], bang: [], clang: [], boom: [], screech: [], puffs: [], chunks: [], spots: [], beats: [] }
  const note =
    name =>
    (...args) => {
      calls[name].push(args)
    }
  return {
    calls,
    devices: {
      sound: Object.fromEntries(['knock', 'thud', 'grate', 'bang', 'clang', 'boom', 'screech'].map(name => [name, note(name)])),
      particles: { emit: note('puffs') },
      debris: { throw: note('chunks') },
      shadows: { cast: note('spots'), clear() {} },
      camera: { direct: note('beats') },
      random: () => 0.5,
    },
  }
}

export function field(...points) {
  const obstacles = createObstacles()
  for (const at of points) obstacles.add({ kind: 'bollard', at, radius, base: 0, bottom: 0, top: 0.64 })
  return obstacles
}

export function rolling(kmh, obstacles, seed = 1, slip = 0) {
  const car = createDrive(course, undefined, seed, obstacles)
  car.speed = car.forwardSpeed = kmh / 3.6
  car.sideslip = slip
  return car
}

export function run(car, ticks, input = coast, each) {
  for (let i = 0; i < ticks; i++) {
    stepDrive(course, car, input, dt)
    each?.(i)
  }
  return car
}

// The gap between the car and a bollard, negative when they overlap.
export function gap({ point: [x, z], heading }, [px, pz]) {
  const cos = Math.cos(heading),
    sin = Math.sin(heading)
  const ahead = (px - x) * cos + (pz - z) * sin,
    right = (pz - z) * cos - (px - x) * sin
  return Math.hypot(Math.max(0, Math.abs(ahead) - footprint.length), Math.max(0, Math.abs(right) - footprint.width)) - radius
}

export const staged = (zone, kmh, seed = 1) => {
  const stage = stageImpact(zone, kmh, radius)
  const at = [stage.ahead, stage.right],
    obstacles = field(at)
  const car = rolling(stage.speed * 3.6, obstacles, seed, stage.sideslip)
  car.point = [0, 0]
  if (stage.reverse) car.forwardSpeed = -car.speed
  return { car, at, obstacles }
}

export const outcomes = Object.fromEntries(kinds.bollard.outcomes.map(({ id, bit }) => [id, bit]))

export const hit = (zone, kmh, { seed = 1, plan = 0, ticks = 1200, input = coast } = {}) => {
  const { car, at, obstacles } = staged(zone, kmh, seed)
  car.crashPlan = plan
  let before = car.speed
  let loss
  run(car, ticks, input, () => {
    if (car.contactCount === 1 && loss === undefined) loss = 1 - car.speed / before
    before = car.speed
  })
  return { car, at, obstacles, loss }
}

export function shown(kmh, plan = 0, ticks = 1200) {
  const { car, at } = staged('front', kmh)
  car.crashPlan = plan
  const model = new Group().add(new Mesh(new BoxGeometry(), new MeshBasicMaterial()))
  model.position.set(at[0], 0, at[1])
  let shadows = 0
  const scratches = []
  const scars = createGroundScars(() => 0)
  const { calls, devices } = stage()
  const effects = createCrashEffects({
    ...devices,
    models: new Map([[1, model]]),
    scars,
    refreshShadows: () => shadows++,
    car: {
      scratch: mark => scratches.push(mark),
      polish: () => {
        scratches.length = 0
      },
    },
  })
  run(car, ticks, coast, i => {
    effects.observe(car)
    if (i % 2) effects.render(car, 1 / 60, 1)
  })
  return { calls, car, at, model, scars, effects, scratches, shadows: () => shadows }
}

// The painted vertices whose colour a contact has changed, in car space.
export function scratched(zone, kmh) {
  const { car: drive } = staged(zone, kmh)
  run(drive, 60)
  const [contact] = drive.contacts,
    car = createRallyCar(true)
  const meshes = car.group.children.filter(child => child.geometry)
  const clean = meshes.map(({ geometry }) => geometry.attributes.color.array.slice())
  car.scratch(scratchOf(contact, contact.ahead, contact.right, contact.ahead, contact.right, 0.035 * contact.sliding))
  const points = meshes.flatMap(
    (
      {
        geometry: {
          attributes: { color, position },
        },
        position: home,
      },
      m,
    ) => {
      const list = []
      for (let i = 0; i < color.count; i++)
        if (color.getX(i) !== clean[m][3 * i]) list.push(new Vector3().fromBufferAttribute(position, i).add(home))
      return list
    },
  )
  return { contact, points, car, meshes, clean }
}

// An obstacle that comes out of the ground throws the car up. Without that, the body only rocks on its springs.
export function rooted(check) {
  const { lift } = kinds.bollard
  kinds.bollard.lift = 0
  try {
    check()
  } finally {
    kinds.bollard.lift = lift
  }
}

// How the body moves on level ground after a staged impact, in degrees from the moment of the contact.
export function rocking(zone, kmh) {
  const { car } = staged(zone, kmh),
    pitch = [],
    roll = []
  let lifted = 0
  // This is about the springs. A broken wheel would leave the car leaning.
  car.harm.plan = harmBit.lensCracked
  run(car, 420, coast, () => {
    // The car may catch up with the stone and run into it again.
    if (!car.contactCount || car.contacts.some(({ kind }) => kind === 'looseBollard')) return
    pitch.push((car.pitch * 180) / Math.PI)
    roll.push((car.roll * 180) / Math.PI)
    lifted += car.wheels.filter(({ contact }) => !contact).length
  })
  return { pitch, roll, lifted }
}

export const peak = values => values.reduce((most, value) => (Math.abs(value) > Math.abs(most) ? value : most), 0)
