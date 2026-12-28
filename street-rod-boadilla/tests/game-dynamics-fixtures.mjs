import assert from 'node:assert/strict'
import { createCourse, stepDrive, createDrive, lockedRpm, requestShift } from '../src/game/course.ts'
import { createTrack } from '../src/track.ts'
import { bit } from '../src/game/failure.ts'
import { readFileSync } from 'node:fs'
import { createTerrain } from '../src/editor/terrain.ts'
import { correctedRoadElevation } from '../src/editor/corridor-profile.ts'
import { createDrivingGround } from '../src/game/ground.ts'

export const dt = 1 / 120

export const straight = createCourse(
  createTrack({
    version: 1,
    name: 'Straight',
    points: [
      [0, 0],
      [5000, 0],
    ],
    checkpoints: [],
  }),
)

export const throttle = { throttle: true, brake: false, steer: 0 }

export const coast = { ...throttle, throttle: false }

export const brake = { ...throttle, brake: true }

export function driveTicks(car, ticks, input = throttle) {
  for (let i = 0; i < ticks; i++) stepDrive(straight, car, input, dt)
}

export function rolling(kmh, gear = 5, course = straight, ground) {
  const car = createDrive(course, ground)
  car.speed = kmh / 3.6
  car.gear = gear
  car.rpm = lockedRpm(car.speed, gear)
  car.verticalSpeed = car.speed * Math.sin(car.pitch)
  return car
}

export function seized(kmh = 140) {
  const car = rolling(kmh)
  car.failurePlan = bit.seize
  requestShift(car, 2)
  driveTicks(car, 8, coast)
  assert.equal(car.engineFailed, true)
  assert.equal(car.rpm, 0)
  return car
}

export function deceleration(car, ticks, input) {
  const { speed } = car
  driveTicks(car, ticks, input)
  return (speed - car.speed) / (ticks * dt)
}

export function dying(plan) {
  const car = createDrive(straight)
  car.failurePlan = plan
  requestShift(car, 0)
  for (let i = 0; i < 120 * 20 && !car.failures; i++) driveTicks(car, 1)
  assert.equal(car.engineFailed, false)
  assert.equal(car.damage, 1)
  return car
}

const six = [bit.hollywood, bit.bonnetBlast, bit.engineEject, bit.fireTrails, bit.broadside, bit.tankBlast]

export const combinations = size =>
  Array.from({ length: 64 }, (_, pick) => six.filter((_, i) => (pick >> i) & 1))
    .filter(picked => picked.length === size)
    .map(picked => picked.reduce((mask, one) => mask | one))

export function json(path) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

const terrain = createTerrain(readFileSync('public/map-details/elevations.bin').buffer, [], {})

export const { bridge } = json('public/map-details/corridors/nacedero.json')

export const surface = correctedRoadElevation(terrain.ground, bridge)

export const tiles = json('public/map-details/index.json').terrain

export const ground = createDrivingGround(surface, tiles, bridge)

export function onMap(point, direction, kmh) {
  const start = { point: point.map((p, i) => p + 4 * direction[i]), direction }
  return rolling(kmh, 5, { ...straight, start }, ground)
}
