import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { Element, simulateKeys, checkShortcuts, checkEscape, gas } from './game-runtime-fixtures.mjs'
import { drivingControls, canDriveReport } from '../src/game/controls.ts'
import { createDrive, blowEngine, requestShift, stepDrive } from '../src/game/course.ts'
import { bit } from '../src/game/failure.ts'
import { raceControl, afterRace } from '../src/game/race-control.ts'
import { drivingClock, tickSeconds } from '../src/game/clock.ts'
import { chaseCamera } from '../src/game/chase.ts'
import { louderBang } from '../src/game/sound.ts'

test('Q toggles the radio and only an open radio captures numbers without interrupting driving', t => {
  const window = new EventTarget(),
    document = new EventTarget(),
    abort = new AbortController()
  const original = { window: globalThis.window, document: globalThis.document, HTMLElement: globalThis.HTMLElement }
  Object.assign(globalThis, { window, document, HTMLElement: Element })
  t.after(() => {
    abort.abort()
    for (const [name, value] of Object.entries(original)) {
      if (value === undefined) delete globalThis[name]
      else globalThis[name] = value
    }
  })
  let open = false,
    available = true,
    escaped = false
  const commands = []
  let drivingInputs = 0
  const controls = drivingControls(new EventTarget(), abort.signal, {
    acceptsKeys: () => true,
    inputChanged: () => {
      drivingInputs++
    },
    radio: {
      available: () => available,
      isOpen: () => open,
      command(command) {
        commands.push(command)
        if (command === 'toggle') open = !open
      },
    },
    escape: () => {
      escaped = true
    },
  })
  const press = simulateKeys(window)

  checkShortcuts(commands, drivingInputs, press)
  assert.equal(controls.read().throttle, true)
  assert.equal(escaped, true)
  press('KeyQ')
  assert.equal(open, false)
  assert.equal(press('Digit4').defaultPrevented, false)
  available = false
  assert.equal(press('KeyQ').defaultPrevented, false)
  assert.equal(open, false)
})

test('the visible engine report accepts real steering and braking while its result stays frozen', () => {
  const gate = x => ({ point: [x, 0], direction: [1, 0] })
  const course = { start: gate(4), checkpoints: [], finish: gate(1000) }
  const drive = createDrive(course)
  Object.assign(drive, { signalAt: 3, startedAt: 3, activeTime: 9, speed: 20, forwardSpeed: 20, vx: 20, gear: 3 })
  blowEngine(drive, bit.puff, 1)
  assert.ok(drive.engineFailed)
  drive.failureAge = 3
  const race = raceControl(drive, [60])
  race.observe(80)
  const result = structuredClone(race.result)
  const ending = afterRace(race.result.outcome)
  let action = ending.step(drive, 2.99)
  assert.equal(action, 'watch')

  const original = { window: globalThis.window, document: globalThis.document }
  const window = new EventTarget(),
    document = new EventTarget(),
    abort = new AbortController()
  Object.assign(globalThis, { window, document })
  try {
    action = checkEscape(drive, race, result, ending, action, window, abort)
  } finally {
    abort.abort()
    for (const [name, value] of Object.entries(original)) {
      if (value === undefined) delete globalThis[name]
      else globalThis[name] = value
    }
  }
})

test('engine controls are specific to its visible report and leave the other endings alone', () => {
  assert.equal(canDriveReport('engine', true), true)
  assert.equal(canDriveReport('engine', false), false)
  for (const outcome of ['wreck', 'finish', 'timeout', 'falseStart', undefined]) {
    assert.equal(canDriveReport(outcome, true), false)
  }
})

test('slow renders retain debt, interleaved timer pumps never double count or backdate commands', () => {
  function replay(hz) {
    const clock = drivingClock()
    let ticks = 0,
      gasTicks = 0
    const shifts = []
    function tick(input, gear) {
      if (gear !== undefined) shifts.push([ticks, gear])
      if (input.throttle) gasTicks++
      ticks++
    }
    clock.start(0)
    clock.queue(250, gas)
    clock.queue(1300, 2)
    clock.queue(1350, 0)
    clock.queue(2550, { ...gas, throttle: false })
    for (let frame = 1; frame <= 30 * hz; frame++) {
      const time = (frame * 1000) / hz
      if (time > 1000 && time < 1350) continue
      const now = time === 1000 || time === 1500 ? time : Math.min(30000, time + Math.sin(frame) * 2)
      const before = ticks
      clock.pump(now, tick)
      assert.ok(ticks - before <= 12)
      while (clock.behind) clock.pump(now, tick)
      clock.pump(now, tick)
    }
    clock.pump(30000, tick)
    return { ticks, gasTicks, shifts }
  }
  for (const hz of [4, 15, 30, 60, 120]) {
    assert.deepEqual(replay(hz), {
      ticks: 3600,
      gasTicks: 276,
      shifts: [
        [156, 2],
        [162, 0],
      ],
    })
  }
})

test('a two-second stall discards elapsed time, held pedals and pending shifts', () => {
  const clock = drivingClock()
  clock.start(0, gas)
  let ticks = 0
  clock.pump(10, input => {
    assert.ok(input.throttle)
    ticks++
  })
  clock.queue(20, 2)
  assert.equal(
    clock.pump(2010, () => ticks++),
    'paused',
  )
  assert.equal(clock.behind, false)
  clock.pump(2020, (input, gear) => {
    assert.equal(input.throttle, false)
    assert.equal(gear, undefined)
    ticks++
  })
  assert.equal(ticks, 2)
})

test('real drive positions and crossing times replay identically through a 350 ms gap', () => {
  const gate = x => ({ point: [x, 0], direction: [1, 0] })
  const course = { start: gate(0), checkpoints: [gate(30), gate(100)], finish: gate(1200) }
  function replay(hz) {
    const drive = createDrive(course)
    const clock = drivingClock()
    clock.start(0, gas)
    for (const [t, gear] of [
      [0, 1],
      [1500, 2],
      [2600, 3],
      [4300, 4],
      [7100, 5],
    ])
      clock.queue(t, gear)
    const points = []
    let ticks = 0
    function tick(input, gear) {
      if (gear !== undefined) requestShift(drive, gear)
      stepDrive(course, drive, input, tickSeconds)
      if (++ticks % 120 === 0) points.push(drive.point)
    }
    let now = 0
    while (now < 30000) {
      now = now === 1400 ? 1750 : Math.min(now < 1400 ? 1400 : 30000, now + 1000 / hz + Math.sin(now))
      do {
        assert.notEqual(clock.pump(now, tick), 'paused')
      } while (clock.behind)
    }
    assert.equal(ticks, 3600)
    assert.equal(drive.checkpoint, 2)
    assert.ok(drive.finishedAt > drive.startedAt)
    return { points, start: drive.startedAt, finish: drive.finishedAt, activeTime: drive.activeTime }
  }
  const expected = replay(120)
  for (const hz of [4, 15, 30, 60]) assert.deepEqual(replay(hz), expected)
})

test('chase widens smoothly at speed, respects reduced motion and terrain clearance', () => {
  const camera = new THREE.PerspectiveCamera(60)
  const car = new THREE.Vector3()
  const chase = chaseCamera(camera, () => 0)
  chase.start(0)
  for (const [speed, distance, height, fov] of [
    [0, 6.15, 2.6, 60],
    [100, 7.2, 3.64, 65],
    [220, 8.6, 5, 71],
  ]) {
    for (let i = 0; i < 180; i++) chase.follow(car, 0, speed / 3.6, 0, 1 / 60, false)
    assert.ok(camera.position.distanceTo(new THREE.Vector3(-distance, height, 0)) < 0.15)
    assert.ok(Math.abs(camera.fov - fov) < 1)
  }
  chase.follow(car, 0, 60, 0, 0.1, true)
  assert.equal(camera.fov, 60)
  const hill = chaseCamera(camera, x => (x < -4 ? 5 : 0))
  hill.start(0)
  hill.follow(car, 0, 0, 0, 0.1, false)
  assert.ok(camera.position.x >= -4 || camera.position.y >= 5.85)
})

test('the chase camera rises progressively with speed and returns to its rest pose', () => {
  const camera = new THREE.PerspectiveCamera(60),
    car = new THREE.Vector3()
  const chase = chaseCamera(camera, () => 0)
  const drive = (kmh, seconds, reduced = false, check) => {
    for (let i = 0; i < seconds * 60; i++) {
      chase.follow(car, 0, kmh / 3.6, 0, 1 / 60, reduced)
      check?.()
    }
  }
  const elevation = () => (Math.atan2(camera.position.y - 0.87, -camera.position.x) * 180) / Math.PI
  chase.start(0)
  const angles = []
  for (const [speed, height] of [
    [0, 2.6],
    [50, 2.9156],
    [100, 3.6368],
    [150, 4.4257],
    [220, 5],
    [300, 5],
  ]) {
    drive(speed, 4)
    assert.ok(Math.abs(camera.position.y - height) < 1e-3, `${speed} km/h: ${camera.position.y}`)
    angles.push(elevation())
  }
  // The camera looks down on the car from a steeper angle as it rises. The pull back alone made it shallower.
  assert.ok(angles[2] - angles[0] > 4 && angles[4] - angles[0] > 8 && angles[4] < 27, angles.join(' '))

  chase.start(0)
  let last = 2.6
  for (let speed = 10; speed <= 220; speed += 10) {
    drive(speed, 4)
    const step = camera.position.y - last
    assert.ok(step > 0 && step < 0.18, `${speed} km/h: ${step}`)
    last = camera.position.y
  }
  // A dead stop from top speed: the camera only sinks, never faster than 8 m/s, and ends where it rests.
  drive(0, 3, false, () => {
    const fall = (last - camera.position.y) * 60
    assert.ok(fall >= 0 && fall < 8, `${fall} m/s`)
    last = camera.position.y
  })
  assert.ok(camera.position.distanceTo(new THREE.Vector3(-6.15, 2.6, 0)) < 1e-3)

  // Reduced motion keeps the rise and the fixed lens.
  drive(220, 4, true)
  assert.ok(camera.position.distanceTo(new THREE.Vector3(-8.6, 5, 0)) < 1e-3)
  assert.equal(camera.fov, 60)
})

test('bangs that start together keep the loudest of each part', () => {
  const blast = { crack: 1.1, thump: 0.9, decay: 0.12, hold: 0.03 },
    pop = { crack: 0.2, thump: 0.3, decay: 0.05 }
  assert.deepEqual(louderBang(blast, pop), blast)
  assert.deepEqual(louderBang(pop, blast), blast)
  assert.deepEqual(louderBang({ crack: 0.9, thump: 0.8, decay: 0.1 }, { crack: 0.3, thump: 1, decay: 0.1 }), {
    crack: 0.9,
    thump: 1,
    decay: 0.1,
    hold: 0,
  })
})
