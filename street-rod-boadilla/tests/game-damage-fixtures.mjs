import { stageImpact } from '../src/game/dev/crash-stage.ts'
import { createObstacles } from '../src/game/collision.ts'
import { createDrive, stepDrive } from '../src/game/course.ts'
import { inflict } from '../src/game/damage.ts'

export const dt = 1 / 120

export const course = { start: { point: [4, 0], direction: [1, 0] }, checkpoints: [], finish: { point: [1e6, 0], direction: [1, 0] } }

export const coast = { throttle: false, brake: false, steer: 0 }

// Hit a post that stands next to the car with one zone, and run on.
export function struck(zone, kmh, { kind = 'tree', seed = 1, ticks = 60, plan = 0, each } = {}) {
  const radius = 0.15,
    stage = stageImpact(zone, kmh, radius),
    obstacles = createObstacles()
  obstacles.add({ kind, at: [stage.ahead, stage.right], radius, base: 0, bottom: 0, top: kind === 'bollard' ? 0.64 : 5 })
  const car = Object.assign(createDrive(course, undefined, seed, obstacles), {
    point: [0, 0],
    speed: stage.speed,
    forwardSpeed: stage.speed * (stage.reverse ? -1 : 1),
    sideslip: stage.sideslip,
    crashPlan: plan,
  })
  for (let i = 0; i < ticks; i++) {
    stepDrive(course, car, coast, dt)
    each?.(car, i)
  }
  return car
}

// Every device that the damage can use, with a note of each call.
export function devices() {
  const calls = {},
    note =
      name =>
      (...args) => {
        ;(calls[name] ??= []).push(args)
      }
  const kit = names => Object.fromEntries(names.map(name => [name, note(name)]))
  return {
    calls,
    particles: kit(['emit']),
    debris: { throw: note('chunks') },
    pebbles: { throw: note('pebbles'), update() {}, clear: note('swept') },
    loose: { observe() {}, render() {}, reset() {} },
    wheels: { observe() {}, render() {}, reset() {} },
    steam: { render() {}, reset() {} },
    sound: kit(['glass', 'shatter', 'tick']),
    random: () => 0.5,
  }
}

const bodies = car => ['Bonnet', 'RearBumper'].map(name => car.group.getObjectByName(name)).concat(car.group.children[0])

export const shapes = car => bodies(car).map(({ geometry }) => geometry.attributes.position.array.slice())

export const colors = car => bodies(car).map(({ geometry }) => geometry.attributes.color.array.slice())

export const blow = (over = {}) => ({ ahead: 0, right: 0.9, up: 0.5, tier: 'wreck', seed: 7, ...over })

export const parked = () => createDrive(course)

export const front = blow({ ahead: 1.9, right: 0.8, tier: 'crash' })

// Roll on straight for some seconds with some harm done to the car.
export function rolling(mask, seconds, { kmh = 100, input = coast, at = front, each } = {}) {
  const v = kmh / 3.6,
    car = Object.assign(parked(), { speed: v, forwardSpeed: v, vx: v })
  if (mask) inflict(car, mask, at)
  each?.(car)
  for (let i = 0; i < seconds / dt; i++) stepDrive(course, car, input, dt)
  return car
}
