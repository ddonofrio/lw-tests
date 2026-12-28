import assert from 'node:assert/strict'
import { createObstacles, kinds, lineOfSight } from '../src/game/collision.ts'
import { createDrive, stepDrive } from '../src/game/course.ts'
import { stuntStages, stageImpact } from '../src/game/dev/crash-stage.ts'
import { tickSeconds } from '../src/game/clock.ts'
import { PerspectiveCamera, Vector3, Group } from 'three'
import { chaseCamera } from '../src/game/chase.ts'
import { createCrashDirector } from '../src/game/crash-director.ts'
import { toWorld, centre as centreHeight, toWay } from '../src/game/chassis.ts'
import { clearView } from '../src/game/crash-shots.ts'
import { wreckHere } from '../src/game/wreck.ts'
import { createSootMarks } from '../src/game/soot-marks.ts'
import { createWreckFire } from '../src/game/wreck-fire.ts'
import { endingBit } from '../src/game/endings.ts'

export const course = { start: { point: [4, 0], direction: [1, 0] }, checkpoints: [], finish: { point: [1e6, 0], direction: [1, 0] } }

export const coast = { throttle: false, brake: false, steer: 0 }

export const wallAt = (x, more = {}) => ({
  kind: 'wall',
  at: [x, -40],
  to: [x, 40],
  radius: 0.15,
  base: 0,
  bottom: 0,
  top: 15,
  eaves: 9,
  ...more,
})

export const post = (kind, x, z = 0.12) => ({
  kind,
  at: [x, z],
  radius: kind === 'tree' ? 0.2 : 0.13,
  base: 0,
  bottom: 0,
  top: kind === 'bollard' ? 0.64 : 6,
  crown: kind === 'tree' ? 2 : undefined,
})

export function car(things, kmh, { seed = 1, sideslip = 0, gear = 4, plan } = {}) {
  const obstacles = createObstacles()
  for (const thing of things) obstacles.add(thing)
  const speed = kmh / 3.6
  const drive = Object.assign(createDrive(course, undefined, seed, obstacles), {
    point: [0, 0],
    speed,
    forwardSpeed: speed * Math.cos(sideslip),
    sideslip,
    gear,
  })
  drive.flight.plan = plan
  return drive
}

export function stunt(plan, seed) {
  const { zone, kmh } = stuntStages[plan],
    stage = stageImpact(zone, kmh, 0.15)
  return car([{ ...post('bollard', stage.ahead, stage.right), radius: 0.15 }], kmh, { seed, plan })
}

export const run = (drive, seconds, each, input = coast) => {
  for (let i = 0; i < seconds * 120; i++) {
    stepDrive(course, drive, input, tickSeconds)
    if (each?.(i) === false) break
  }
  return drive
}

export const outcome = (kind, id) => kinds[kind].outcomes.find(one => one.id === id).bit

// Everything of a drive that is no function.
export const picture = drive => JSON.stringify(drive, (key, value) => (key === 'obstacles' || key === 'terrain' ? undefined : value))

// Play a crash with a camera, a frame of 1/60 s at a time.
export function filmed(drive, seconds, { look, scale = 1, forced, reduced = false, on = true } = {}) {
  const camera = new PerspectiveCamera(60, 16 / 9, 0.1, 500),
    ground = () => 0
  const chase = chaseCamera(camera, ground, lineOfSight(drive.obstacles)),
    director = createCrashDirector(ground)
  const centre = new Vector3(),
    nose = new Vector3(),
    foot = new Vector3(),
    place = { x: 0, y: 0, z: 0 },
    plain = new PerspectiveCamera()
  chase.start(drive.heading)
  director.enabled = on
  if (forced) director.plan = forced
  let left = 0,
    heading = drive.heading
  for (let frame = 0; frame < seconds * 60; frame++) {
    const rate = director.pace(drive, 1 / 60, reduced)
    for (left += rate * 2; left >= 1 - 1e-9; left--) stepDrive(course, drive, coast, tickSeconds)
    const at = toWorld(drive, 0, centreHeight, 0, place)
    centre.set(at.x, at.y, at.z)
    const way = toWay(drive, 0, 0, -1, place)
    nose.set(way.x, way.y, way.z)
    if (!drive.flight.flying) heading = drive.heading
    foot.set(drive.point[0], drive.bodyY, drive.point[1])
    chase.follow(foot, heading, drive.vx, drive.vz, rate / 60, reduced, 1 / 60, {
      flying: drive.flight.flying,
      x: centre.x - foot.x,
      y: centre.y - foot.y - centreHeight,
      z: centre.z - foot.z,
      altitude: drive.flight.altitude,
    })
    plain.copy(camera)
    director.film(camera, drive, { centre, nose }, chase.jolt, 1 / 60, reduced)
    camera.updateMatrixWorld()
    look?.({ frame, camera, director, centre, plain, rate })
  }
}

export const street = [
  // A house on each side of the way, with trees and a low wall in front of one.
  { ...wallAt(0), at: [-40, -7], to: [60, -7] },
  { ...wallAt(0), at: [-40, 9], to: [60, 9] },
  ...[4, 14, 24].map(x => ({ ...post('tree', x, 5.5), top: 7 })),
  { ...wallAt(0), kind: 'parapet', at: [-10, 7.5], to: [40, 7.5], top: 0.9 },
]

export function updateVisibility(drive, hiddenFor, camera, centre, run) {
  hiddenFor = clearView(
    { obstacles: drive.obstacles, gone: drive.gone, ground: () => 0 },
    camera.position,
    centre.x,
    centre.y + 0.2,
    centre.z,
    run,
  )
    ? 0
    : hiddenFor + 1
  return hiddenFor
}

// A car that lies there as a wreck, on open ground.
export const lying = (rest, { seed = 1, plan = 0 } = {}) => {
  const drive = car(rest === 'embedded' ? [wallAt(2.2)] : [], 0, { seed })
  wreckHere(drive, rest, plan)
  return drive
}

export function checkDebris(ending, drive, heard, stains, looks, puffs, scene, show) {
  let moved = 0,
    dark = 0
  const hubcap = scene.children[0],
    start = new Vector3()
  run(drive, 24, i => {
    show.observe(drive)
    if (i % 2) return
    if (!hubcap.visible) start.copy(hubcap.position)
    show.render(drive, 1 / 60)
    if (hubcap.visible) moved = Math.max(moved, hubcap.position.distanceTo(start))
    dark = Math.max(dark, looks[1].y)
  })
  const evidence = {
    wheelSpin: () => drive.wheels[drive.wreck.wheel].spin !== 0,
    hubcap: () => moved > 1.5 && hubcap.position.y < 0.1 && heard.tube.length > 4,
    ticking: () => heard.tick.length > 8 && puffs() > 40,
    horn: () => heard.horn[0][0] === 1 && heard.horn.at(-1)[0] === 0,
    flicker: () => dark === 1 && looks[1].y === 1,
    dropOpen: () => heard.knock.length === 1,
    lastPart: () => true,
    puddle: () => stains.length === 1 && stains[0][0] === 'pool',
  }
  assert.ok(evidence[ending.id](), ending.id)
  show.reset()
  assert.ok(!hubcap.visible && looks.every(({ y }) => y === 0) && !stains.length)
}

// Everything that the fire shows, noted down.
export function burning(drive, view = new Vector3(-6, 3, 4)) {
  const group = new Group(),
    scene = new Group(),
    noted = { stamps: [], lights: [], booms: [], beats: [], balls: 0, puffs: 0, thrown: [], char: [0, 0], fire: 0 },
    soot = createSootMarks()
  const show = createWreckFire({
    car: {
      group,
      char: (...levels) => {
        noted.char = levels
      },
      anchor: (point, target) => group.localToWorld(target.fromArray(point)),
    },
    scene,
    view,
    ground: () => 0,
    particles: { emit: () => noted.puffs++ },
    decals: { stamp: (...mark) => noted.stamps.push(mark) },
    lights: { stamp: (...mark) => noted.lights.push(mark) },
    fireballs: { ignite: () => noted.balls++, advance() {}, clear() {} },
    flash: {
      flash: strength => {
        noted.flash = strength
      },
    },
    debris: { throw: ({ part }) => noted.thrown.push(part) },
    soot,
    sound: {
      boom: level => noted.booms.push(level),
      bang() {},
      tick() {},
      fire: level => {
        noted.fire = level
      },
    },
    camera: { direct: beat => noted.beats.push(beat) },
  })
  return {
    noted,
    soot,
    show,
    step(i) {
      group.position.set(drive.point[0], 0, drive.point[1])
      group.updateMatrixWorld(true)
      show.observe(drive)
      if (i % 2) show.render(drive, 1 / 60)
    },
  }
}

// A real crash that is asked for a set piece.
export const staged = (thing, id, { seed = 2, crashPlan = 0 } = {}) => {
  const drive = Object.assign(car([thing], 150, { seed }), { crashPlan })
  drive.wreck.plan = endingBit[id]
  return drive
}
