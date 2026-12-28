import test from 'node:test'
import assert from 'node:assert/strict'
import { createCourse, createDrive, stepDrive } from '../src/game/course.ts'
import { createTrack } from '../src/track.ts'
import { signalSeconds, startBeep } from '../src/game/starter.ts'
import { placeOnGrid } from '../src/game/multiplayer-physics.ts'
import { raceControl, afterRace } from '../src/game/race-control.ts'

const course = createCourse(
  createTrack({
    version: 1,
    name: 'Sprint',
    points: [
      [0, 0],
      [100, 0],
    ],
    checkpoints: [40],
  }),
)
const idle = { throttle: false, brake: false, steer: 0 }

function run(mode) {
  const car = createDrive(course, () => 0, 23, undefined, undefined, 'mini')
  if (mode === 'multiplayer') placeOnGrid(car, course, 3)
  car.signalAt = signalSeconds
  const race = raceControl(car, [5, 3], { warmup: mode === 'warmup' })
  function cross(x, t) {
    Object.assign(car, { point: [x - 0.04, 0], speed: 10, gear: 1, activeTime: signalSeconds + t })
    race.observe(stepDrive(course, car, idle, 1 / 120))
  }
  return { car, race, cross }
}

for (const mode of ['warmup', 'race', 'multiplayer']) {
  test(mode + ' counts down, banks a split and freezes the result on return', () => {
    const { car, race, cross } = run(mode)
    assert.equal(car.model, 'mini')
    assert.equal(race.frame().countdown, 3)
    assert.ok(startBeep(signalSeconds - 0.001, signalSeconds))
    cross(40, 4)
    assert.equal(race.frame().checkpoint, 1)
    assert.equal(race.frame().remaining === Infinity, mode === 'warmup')
    cross(100, 7.5)
    assert.equal(race.result.outcome, 'finish')
    const frozen = structuredClone(race.result)
    assert.equal(afterRace('finish').step(car, 1 / 60), 'home')
    car.activeTime += 30
    race.observe(80)
    assert.deepEqual(race.result, frozen)
  })
  test(mode + ' enforces the correct first deadline', () => {
    const { race, cross } = run(mode)
    cross(40, 5.1)
    if (mode === 'warmup') assert.equal(race.frame().checkpoint, 1)
    else assert.equal(race.result.outcome, 'timeout')
  })
}
