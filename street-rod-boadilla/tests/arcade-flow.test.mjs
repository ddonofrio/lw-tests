import { showReport } from '../src/game/arcade-results.ts'
import { driveHome } from '../src/game/arcade-race.ts'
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

function report(mode, outcome = 'finish') {
  const events = []
  const { car, race, cross } = run(mode)
  cross(40, outcome === 'timeout' ? 5.1 : 4)
  cross(100, 7.5)
  assert.equal(race.result.outcome, outcome)
  const game = {
    drive: car,
    race,
    eligible: true,
    online: mode === 'multiplayer',
    reducedMotion: { matches: false },
    plan: { seconds: [5, 3] },
    entry: { id: 'sprint' },
    score: { engine: () => events.push('engine'), bodywork: () => events.push('bodywork') },
    player: {
      finish: (track, score, elapsed, budget, splits, speed, options) => {
        events.push({ track, elapsed, budget, splits, speed, ...options })
        return { total: 250 }
      },
    },
    raceHud: { results: (result, reduced, summary) => events.push({ result, reduced, summary }) },
  }
  showReport(game)
  showReport(game)
  return { events, race, car }
}

test('Warm Up shows only the splits, with no ranking or score effects', () => {
  const { events, race } = report('warmup')
  assert.deepEqual(events, [{ result: race.result, reduced: false, summary: undefined }])
})

for (const mode of ['race', 'multiplayer']) {
  test(mode + ' submits the official crossing measurements once and displays the returned standings', () => {
    const { events, race, car } = report(mode)
    assert.deepEqual(events, [
      'engine',
      'bodywork',
      { track: 'sprint', elapsed: race.result.elapsed, budget: [5, 3], splits: race.result.splits, speed: car.finishSpeed, ranked: true },
      { result: race.result, reduced: false, summary: { total: 250 } },
    ])
  })
}

test('a late checkpoint neither submits a finish nor appears in the results', () => {
  const { events, race } = report('race', 'timeout')
  assert.deepEqual(race.result.splits, [])
  assert.deepEqual(events, ['engine', 'bodywork', { result: race.result, reduced: false, summary: undefined }])
})

test('Arcade waits for both the parking hold and the score animation', () => {
  let returns = 0
  const noop = () => {}
  const game = {
    home: {
      time: 0,
      duration: 1,
      step(seconds) {
        this.time += seconds
        return { arrival: this.time >= 1 }
      },
    },
    drive: {},
    car: { move: noop, group: {} },
    sound: { update: noop },
    driver: { render: noop },
    exhaust: { observe: noop },
    emitExhaust: noop,
    chase: { follow: noop },
    reducedMotion: { matches: false },
    raceHud: { resultsComplete: true },
    returnToMenu: () => returns++,
  }
  driveHome(game, 1)
  assert.equal(returns, 0)
  game.raceHud.resultsComplete = false
  driveHome(game, 1.25)
  assert.equal(returns, 0)
  game.raceHud.resultsComplete = true
  driveHome(game, 0.01)
  assert.equal(returns, 1)
})
