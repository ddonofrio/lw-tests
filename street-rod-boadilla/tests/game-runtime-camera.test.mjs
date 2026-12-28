import test from 'node:test'
import * as THREE from 'three'
import assert from 'node:assert/strict'
import { chaseCamera } from '../src/game/chase.ts'
import { orbit, tilt, aim, film } from './game-runtime-fixtures.mjs'
import { createDrivingCar, capturePose } from '../src/game/vehicle.ts'
import { audioLevels, boomLevels, misfireLevels, popLevels, drivingSound } from '../src/game/sound.ts'
import { bit } from '../src/game/failure.ts'
import { createDrive } from '../src/game/course.ts'

test('a camera move ends alike at any frame rate, runs out over a still chase and is gone on a new start', () => {
  const pose = (fps, follow) => {
    const camera = new THREE.PerspectiveCamera(60),
      chase = chaseCamera(camera, () => 0)
    chase.start(0)
    const still = camera.position.clone()
    for (let i = 0; i < 60; i++) chase.follow(new THREE.Vector3(), 0, 0, 0, 1 / 60, false)
    still.copy(camera.position)
    chase.direct({ push: 1, hold: 0.31, release: 0.5 })
    follow(chase, fps)
    return { camera, chase, still }
  }
  const run = seconds => (chase, fps) => {
    for (let i = 0; i < seconds * fps; i++) chase.follow(new THREE.Vector3(), 0, 0, 0, 1 / fps, false)
  }
  assert.ok(pose(30, run(0.5)).camera.position.distanceTo(pose(120, run(0.5)).camera.position) < 1e-3)
  const frozen = (chase, fps) => {
    for (let i = 0; i < 8 * fps; i++) chase.follow(new THREE.Vector3(), 0, 0, 0, 0, false, 1 / fps)
  }
  const done = pose(60, frozen)
  assert.ok(done.camera.position.distanceTo(done.still) < 1e-3)
  const { camera, chase, still } = pose(60, run(0.2))
  assert.ok(camera.position.distanceTo(still) > 0.5)
  chase.start(0)
  for (let i = 0; i < 60; i++) chase.follow(new THREE.Vector3(), 0, 0, 0, 1 / 60, false)
  assert.ok(camera.position.distanceTo(still) < 1e-3)
})

test('the camera keeps looking down the road when the car is thrown sideways, but not in a handbrake slide', () => {
  function settle(slip) {
    const camera = new THREE.PerspectiveCamera(60),
      chase = chaseCamera(camera, () => 0)
    chase.start(0)
    for (let i = 0; i < 240; i++) chase.follow(new THREE.Vector3(), 0, 30 * Math.cos(slip), 30 * Math.sin(slip), 1 / 60, false)
    return Math.atan2(-camera.position.z, -camera.position.x)
  }
  assert.ok(Math.abs(settle(1.2) - 1.2) < (5 * Math.PI) / 180)
  assert.ok(Math.abs(settle(0.6) - Math.PI / 15) < 1e-3)
})

test('each camera move goes its own way, stays within its amount and returns to the plain pose', () => {
  // The car faces +X, so the camera sits at -X and its right is +Z.
  for (const [beat, measure, amount] of [
    [{ push: 1 }, camera => camera.position.x, 1],
    [{ push: -1 }, camera => camera.position.x, -1],
    [{ rise: 0.8 }, camera => camera.position.y, 0.8],
    [{ slide: 1 }, camera => camera.position.z, 1],
    [{ yaw: 0.4 }, orbit, 0.4],
    [{ roll: 0.1 }, tilt, 0.1],
    [{ look: 1 }, aim, 0.2],
    [{ fov: -5 }, camera => camera.fov, -5],
  ]) {
    const { plain, moved, play, chase, settled } = film()
    settled()
    chase.direct(beat)
    play(0.4)
    const share = (measure(moved) - measure(plain)) / amount
    assert.ok(share > 0.5 && share <= 1 + 1e-9, `${JSON.stringify(beat)}: ${share}`)
    play(0.6 * 12)
    settled()
  }
})

test('camera moves are limited, scaled and won by the stronger beat', () => {
  const wild = film()
  wild.chase.direct({ push: 10, roll: 3, yaw: 3, fov: 90, hold: 1 })
  wild.play(1, () => {
    const { x, z } = wild.moved.position
    assert.ok(Math.hypot(x, z) >= 3.5 && Math.hypot(x, z) >= 6.15 - 1.5 - 1e-9)
    assert.ok(orbit(wild.moved) <= 0.6 && Math.abs(tilt(wild.moved)) <= 0.14 && wild.moved.fov <= 68)
  })
  for (const [beats, reach] of [
    [[[{ push: 1 }], [{ push: 0.3 }]], 1],
    [[[{ push: 0.3 }], [{ push: 1 }]], 1],
    [[[{ push: 1 }, 0.5]], 0.5],
  ]) {
    const { plain, moved, play, chase } = film()
    for (const beat of beats) chase.direct(...beat)
    play(0.4)
    assert.ok(Math.abs(moved.position.x - plain.position.x - reach) < 0.02)
  }
})

test('a camera shake is strong, short and leaves nothing behind', () => {
  const { plain, moved, play, chase, settled } = film()
  let peak = 0
  chase.direct({ shake: 1 })
  play(1, () => {
    peak = Math.max(peak, moved.position.distanceTo(plain.position))
  })
  assert.ok(peak > 0.25 && peak < 0.6, `${peak} m`)
  settled()
})

test('camera moves stay above the ground, stop with reduced motion and end at the start', () => {
  const hill = film(x => (x < -4 ? 1.9 : 0))
  hill.chase.direct({ rise: -1.2, slide: 1, hold: 1 })
  hill.play(1, () => assert.ok(hill.moved.position.y >= (hill.moved.position.x < -4 ? 1.9 : 0) + 0.85 - 1e-9))
  const strong = { shake: 1, push: 1, rise: 1, slide: 1, yaw: 0.5, roll: 0.1, look: 1, fov: 5, hold: 2 }
  const calm = film(undefined, true)
  calm.chase.direct(strong)
  calm.play(1, calm.settled)
  const again = film()
  again.chase.direct(strong)
  again.play(0.3)
  again.chase.start(0)
  again.play(1)
  again.settled()
})

test('reversing straight keeps the camera centered behind the hatch', () => {
  const camera = new THREE.PerspectiveCamera(60)
  const chase = chaseCamera(camera, () => 0)
  chase.start(0)
  chase.follow(new THREE.Vector3(), 0, -6, 0, 0.1, false)
  assert.ok(Math.abs(camera.position.z) < 0.001 && camera.position.x < 0)
})

test('folded front wheels lean out by 70 degrees and stand up again on restore', () => {
  const car = createDrivingCar(
    () => 0,
    () => 0,
  )
  const drive = {
    point: [0, 0],
    bodyY: 0,
    heading: 0,
    pitch: 0,
    roll: 0,
    steering: 0,
    frontDrop: 0.113,
    wheels: Array.from({ length: 4 }, () => ({ offset: 0, spin: 0 })),
  }
  const fronts = () => car.group.children.filter(({ children, position }) => children.length && position.y < 0.4 && position.z < 0)
  const before = fronts().map(({ position }) => position.x)
  assert.equal(before.length, 2)
  car.render(capturePose(drive), drive, 1)
  fronts().forEach(({ position, rotation }, i) => {
    const side = Math.sign(before[i])
    assert.ok(Math.abs(rotation.z - side * 1.22) < 1e-9)
    assert.ok(Math.abs(position.x - before[i] - side * 0.7) < 1e-9)
  })
  car.restore()
  fronts().forEach(({ position, rotation }, i) => assert.ok(position.x === before[i] && rotation.z === 0))
})

test('airborne transforms interpolate shortest heading, droop, wheel spin and shadow on the road', () => {
  const car = createDrivingCar(
    () => 0,
    () => 0,
  )
  const drive = {
    point: [0, 0],
    bodyY: 0,
    heading: Math.PI - 0.1,
    pitch: 0,
    roll: 0,
    steering: 0,
    wheels: Array.from({ length: 4 }, () => ({ offset: 0, spin: 0 })),
  }
  const before = capturePose(drive)
  drive.bodyY = 2
  drive.heading = -Math.PI + 0.1
  drive.wheels[0].offset = -0.12
  drive.wheels[0].spin = -1
  const heading = car.render(before, drive, 0.5)
  assert.ok(Math.abs(Math.cos(heading) + 1) < 1e-6)
  assert.equal(car.group.position.y, 1)
  const [left, right] = car.group.children.filter(child => child.isGroup)
  assert.ok(Math.abs(right.position.y - left.position.y - 0.06) < 1e-6)
  assert.equal(left.children[0].rotation.x, -0.5)
  const shadow = car.group.children.at(-1)
  assert.ok(shadow.material.opacity < 1)
  assert.ok(Math.abs(shadow.geometry.attributes.position.getY(0) + 1 - 0.012) < 1e-6)
  car.dispose()
})

test('engine follows firing order, skid requires contact and combustion stops after failure', () => {
  const drive = { rpm: 900, throttle: 1, skid: 1, airborne: false, engineFailed: false, limiterCut: false }
  for (const [rpm, hz] of [
    [900, 30],
    [6000, 200],
    [7178, 239.27],
    [5310, 177],
  ]) {
    assert.ok(Math.abs(audioLevels({ ...drive, rpm }).frequency - hz) < 0.01)
  }
  assert.ok(audioLevels(drive).skid > 0)
  assert.equal(audioLevels({ ...drive, airborne: true }).skid, 0)
  assert.equal(audioLevels({ ...drive, limiterCut: true }).engine, 0)
  assert.equal(audioLevels({ ...drive, engineFailed: true }).engine, 0)
})

test('a stronger explosion is louder, deeper and longer, and quiets everything else more', () => {
  const small = boomLevels(0.45),
    big = boomLevels(1)
  for (const key of ['sub', 'blast', 'debris', 'echo', 'body', 'tail']) assert.ok(big[key] > small[key], key)
  assert.ok(big.pitch < small.pitch && big.duck < small.duck && big.duck > 0)
  assert.equal(boomLevels(0).duck, 1)
})

test('a dropped exhaust makes a running engine louder and raspier', () => {
  const drive = { rpm: 3000, throttle: 1, skid: 0, airborne: false, engineFailed: false, limiterCut: false }
  const whole = audioLevels(drive),
    open = audioLevels({ ...drive, failures: bit.exhaustDrop })
  assert.ok(Math.abs(open.engine / whole.engine - 1.35) < 1e-9)
  assert.ok(open.rasp > whole.rasp)
  assert.equal(audioLevels({ ...drive, failures: bit.exhaustDrop, engineFailed: true }).engine, 0)
})

test('above strength 1 an explosion gets deeper and longer, not louder, and has a second report', () => {
  const one = boomLevels(1),
    two = boomLevels(2)
  const { floor, drop, roll, ring, lull, second } = one
  assert.deepEqual([floor, drop, roll, ring, lull, second], [28, 0.7, 1.6, 1.2, 0.25, 0])
  for (const key of ['sub', 'blast', 'debris', 'echo', 'duck']) assert.equal(two[key], one[key], key)
  for (const key of ['drop', 'body', 'tail', 'roll', 'ring', 'lull', 'second']) assert.ok(two[key] > one[key], key)
  for (const key of ['pitch', 'floor']) assert.ok(two[key] < one[key], key)
  assert.deepEqual(boomLevels(3), two)
  for (let i = 1; i <= 20; i++) {
    const [less, more] = [boomLevels((i - 1) / 10), boomLevels(i / 10)]
    assert.ok(more.tail >= less.tail && more.body >= less.body && more.pitch <= less.pitch)
  }
})

test('the hardest shake is capped, holds and then stops', () => {
  const { plain, moved, play, chase, settled } = film()
  let peak = 0
  chase.direct({ shake: 5, shakeHold: 0.25 })
  const watch = () => {
    peak = Math.max(peak, moved.position.distanceTo(plain.position))
  }
  play(0.25, watch)
  play(1, watch)
  assert.ok(peak > 0.5 && peak < 0.9, `${peak} m`)
  play(0.2)
  settled()
})

test('a seized engine grinds louder with road speed', () => {
  const drive = { rpm: 0, throttle: 0, skid: 1, airborne: false, engineFailed: true, limiterCut: false }
  const grind = (seized, speed) => audioLevels({ ...drive, seized, speed }).grind
  assert.equal(grind(false, 20), 0)
  assert.equal(grind(true, 0), 0)
  assert.ok(grind(true, 20) > grind(true, 5) && grind(true, 5) > 0)
})

test('lugging pulses the engine and rocks the body without shaking the camera or lifting wheels', () => {
  const drive = createDrive({ start: { point: [4, 0], direction: [1, 0] } })
  const car = createDrivingCar(
    () => 0,
    () => 0,
  )
  const front = car.group.children.find(child => child.isGroup)
  const mountHeight = front.position.y
  const volume = []
  for (const shudder of [-1, 1]) {
    drive.shudder = shudder
    volume.push(audioLevels(drive).engine)
    const pose = capturePose(drive)
    car.render(pose, drive, 1)
    assert.ok(car.group.rotation.x * shudder > 0.005)
    assert.equal(car.group.position.y, 0)
    assert.ok(Math.abs(front.getWorldPosition(new THREE.Vector3()).y - mountHeight) < 0.001)
    car.render(pose, drive, 1, true)
    assert.equal(car.group.rotation.x, 0)
  }
  assert.ok(volume[1] > volume[0] * 1.5)
  car.dispose()
})

test('each lost cylinder weakens the engine note and deepens its missing beat', () => {
  const [four, three, two] = [4, 3, 2].map(misfireLevels)
  assert.equal(four.depth, 0)
  assert.ok(two.depth > three.depth && three.depth > 0)
  assert.equal(three.divisor, 2 * two.divisor)
  const drive = { rpm: 3000, throttle: 1, skid: 0, airborne: false, engineFailed: false, limiterCut: false }
  const [full, weak, weaker] = [undefined, 3, 2].map(cylinders => audioLevels({ ...drive, cylinders }).engine)
  assert.ok(full > weak && weak > weaker && weaker > 0)
})

test('a backfire cracks louder and rings longer with its strength', () => {
  const soft = popLevels(0.3),
    hard = popLevels(1)
  assert.ok(hard.crack > soft.crack && hard.thump > soft.thump && hard.decay > soft.decay)
  assert.equal(popLevels(0).crack, 0)
  assert.equal(popLevels(0).thump, 0)
})

test('a dropped exhaust hangs just above the road and its outlets go with it', () => {
  const car = createDrivingCar(
    () => 0,
    () => 0,
  )
  const pipes = car.group.getObjectByName('Exhausts')
  car.setExhaustDrop(0.43)
  car.group.updateMatrixWorld(true)
  const { min } = new THREE.Box3().setFromObject(pipes, true)
  assert.ok(min.y > -0.03 && min.y < 0.06, `${min.y}`)
  const outlet = new THREE.Vector3(),
    backward = new THREE.Vector3()
  car.tailpipe(0, outlet, backward)
  assert.ok(outlet.y < 0.06 && outlet.y > 0 && Math.abs(outlet.z - 2.1) < 0.02)
  assert.ok(backward.y < -0.4 && backward.z > 0.9)
  car.dispose()
})

test('the tailpipe outlets follow the turned and pitched car', () => {
  const car = createDrivingCar(
    () => 0,
    () => 0,
  )
  const drive = createDrive({ start: { point: [4, 0], direction: [1, 0] } })
  car.render(capturePose(drive), drive, 1)
  const outlet = new THREE.Vector3(),
    backward = new THREE.Vector3()
  car.tailpipe(0, outlet, backward)
  const [x, z] = drive.point
  assert.ok(x - outlet.x > 2.1 && Math.abs(outlet.z - z) > 0.4)
  assert.ok(backward.distanceTo(new THREE.Vector3(-1, 0, 0)) < 1e-6)
  const left = outlet.z
  car.tailpipe(1, outlet, backward)
  assert.ok(Math.abs(outlet.z - z + left - z) < 1e-6)
  drive.heading = Math.PI / 2
  drive.pitch = 0.2
  car.render(capturePose(drive), drive, 1)
  car.tailpipe(0, outlet, backward)
  assert.ok(z - outlet.z > 2 && backward.y < -0.1)
  assert.ok(Math.abs(backward.length() - 1) < 1e-6)
  car.dispose()
})

test('denied audio stays silent, retries only on trusted interaction and stops on teardown', () => {
  const original = globalThis.AudioContext
  let attempts = 0
  globalThis.AudioContext = class {
    constructor() {
      attempts++
      throw new Error('Audio unavailable')
    }
  }
  const owner = new AbortController()
  try {
    const sound = drivingSound(owner.signal)
    sound.play({}, false)
    assert.equal(attempts, 0)
    sound.play({}, true)
    sound.update({})
    sound.pop(1)
    sound.clang(1)
    sound.steam(1)
    sound.tick(1)
    sound.whistle(1)
    sound.knock(1)
    sound.thud(1)
    sound.grate(1)
    sound.screech(1)
    sound.beep('go')
    sound.tally('count')
    sound.tally('done')
    sound.quietRoad()
    sound.pause()
    sound.play({}, false)
    assert.equal(attempts, 1)
    sound.play({}, true)
    owner.abort()
    sound.play({}, true)
    assert.equal(attempts, 2)
  } finally {
    owner.abort()
    if (original === undefined) delete globalThis.AudioContext
    else globalThis.AudioContext = original
  }
})
