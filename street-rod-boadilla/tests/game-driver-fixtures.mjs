import { createObstacles } from '../src/game/collision.ts'
import { createDrive, stepDrive } from '../src/game/course.ts'
import { createDrivingCar, capturePose } from '../src/game/vehicle.ts'
import { Group, Vector3, Quaternion } from 'three'
import { createDriver } from '../src/game/driver-show.ts'
import { driverBit } from '../src/game/driver-events.ts'
import { wreckHere } from '../src/game/wreck.ts'
import { endingBit } from '../src/game/endings.ts'

export const dt = 1 / 120

export const course = { start: { point: [4, 0], direction: [1, 0] }, checkpoints: [], finish: { point: [1e6, 0], direction: [1, 0] } }

export const coast = { throttle: false, brake: false, steer: 0 }

export const wallAt = x => ({ kind: 'wall', at: [x, -40], to: [x, 40], radius: 0.15, base: 0, bottom: 0, top: 15, eaves: 9 })

export function moving(kmh, things = [], seed = 1) {
  const obstacles = createObstacles()
  for (const thing of things) obstacles.add(thing)
  const v = kmh / 3.6
  return Object.assign(createDrive(course, undefined, seed, obstacles), { point: [0, 0], speed: v, forwardSpeed: v, vx: v, gear: 4 })
}

export const picture = drive => JSON.stringify(drive, (key, value) => (key === 'obstacles' || key === 'terrain' ? undefined : value))

const silent = new Proxy({}, { get: () => () => {} })

// Drive on with the car and its driver on the screen, a frame every other tick.
export function shown(drive, seconds, { input = coast, each, kerbs = [] } = {}) {
  const car = createDrivingCar(
      () => 0,
      () => 0,
    ),
    scene = new Group(),
    show = createDriver({
      car,
      scene,
      ground: () => 0,
      view: new Vector3(-9, 3, 4),
      kerbs,
      particles: { emit() {} },
      shadows: { cast() {} },
      sound: silent,
    })
  scene.add(car.group)
  car.takeOver({ position: new Vector3(), quaternion: new Quaternion(), up: new Vector3(0, 1, 0), children: car.group.children })
  const spot = new Vector3()
  for (let i = 0; i < seconds * 60; i++) {
    for (let k = 0; k < 2; k++) {
      stepDrive(course, drive, input, dt)
      show.observe(drive)
    }
    car.render(capturePose(drive), drive, 1, false)
    car.group.updateMatrixWorld(true)
    show.render(drive, 1 / 60)
    each?.({ i, car, show, head: car.group.worldToLocal(show.figure.bones.head.getWorldPosition(spot)) })
  }
  show.dispose()
}

export const trunkAt = x => ({ kind: 'tree', at: [x, 0], radius: 0.4, base: 0, bottom: 0, top: 9, crown: 2.4 })

export const planned = (drive, ...ids) => {
  drive.pilot.plan = ids.reduce((mask, id) => mask | driverBit[id], 0)
  return drive
}

export const run = (drive, seconds, input = coast) => {
  for (let i = 0; i < seconds * 120; i++) stepDrive(course, drive, input, dt)
  return drive
}

// A wreck that lies there, with its driver still in it.
export function lying(rest, ...ids) {
  const drive = planned(moving(0), ...ids)
  wreckHere(drive, rest, endingBit.ticking)
  planned(drive, ...ids)
  return drive
}

export const did = (drive, id) => (drive.pilot.begun & driverBit[id]) !== 0

// A wreck whose tank explodes about five seconds after the fuel begins to burn.
export function burning(rest, ...ids) {
  const drive = lying(rest, ...ids)
  drive.wreck.plan = endingBit.fuelFire
  return drive
}

export const farOf = ({ point }, { at }) => Math.hypot(at.x - point[0], at.z - point[1])
