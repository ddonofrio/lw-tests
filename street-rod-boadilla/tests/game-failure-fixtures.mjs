import assert from 'node:assert/strict'
import * as THREE from 'three'
import { createDrive, lockedRpm, requestShift, stepDrive, blowEngine } from '../src/game/course.ts'
import { tickSeconds } from '../src/game/clock.ts'
import { catalogue, outcomesIn, drawFailure, bit } from '../src/game/failure.ts'
import { createFailureEffects } from '../src/game/failure-effects.ts'

export const course = { start: { point: [4, 0], direction: [1, 0] }, checkpoints: [], finish: { point: [1e6, 0], direction: [1, 0] } }

export const coast = { throttle: false, brake: false, steer: 0 }

export const gas = { ...coast, throttle: true }

export function rolling(kmh, seed) {
  const car = createDrive(course, undefined, seed)
  car.speed = car.forwardSpeed = kmh / 3.6
  car.gear = 5
  car.rpm = lockedRpm(car.speed, 5)
  return car
}

export function moneyShift(car, gear = 1) {
  requestShift(car, gear)
  for (let i = 0; i < 300 && !car.failures; i++) stepDrive(course, car, coast, tickSeconds)
  return car
}

export function overrev(car) {
  for (let i = 0; i < 120 * 20 && !car.failures; i++) stepDrive(course, car, gas, tickSeconds)
  return car
}

export const rares = catalogue.reduce((mask, { rare, bit: one }) => (rare ? mask | one : mask), 0)

export const headliners = mask => outcomesIn(mask & rares).length

export const draws = severity => Array.from({ length: 4000 }, (_, i) => drawFailure({ rng: i + 1, cylinders: 4 }, severity))

export const mean = severity => draws(severity).reduce((sum, mask) => sum + headliners(mask), 0) / 4000

// Drive with timely shifts and return the top speed in km/h.
export function topSpeed(car, seconds) {
  let peak = 0
  for (let i = 0; i < seconds * 120; i++) {
    if (car.rpm >= 7300 && car.gear < 5 && !car.shiftTime) requestShift(car, car.gear + 1)
    stepDrive(course, car, gas, tickSeconds)
    peak = Math.max(peak, car.speed * 3.6)
  }
  return peak
}

export function limping(cylinders, kmh = 0, gear = 1) {
  const car = rolling(kmh)
  car.gear = gear
  car.rpm = Math.max(900, lockedRpm(car.speed, gear))
  if (cylinders < 4) {
    blowEngine(car, bit.limp, 0.1)
    if (cylinders === 2) blowEngine(car, bit.limp, 0.1)
  }
  assert.equal(car.cylinders, cylinders)
  return car
}

// Stand-ins for the parts of an explosion that only matter on screen.
export function silentBlast() {
  const quiet = () => {}
  return {
    props: { launch: quiet, update: quiet, clear: quiet },
    fireballs: { ignite: quiet, advance: quiet, clear: quiet },
    fire: { lay: quiet, lift: quiet, advance: quiet, clear: quiet },
    decals: { stamp: quiet, advance: quiet, clear: quiet },
    flash: { flash: quiet, advance: quiet, clear: quiet },
    scene: new THREE.Scene(),
  }
}

export function stage(...args) {
  return new StageSession(...args).api()
}

class StageSession {
  laid = []
  ticks = []
  whistles = []
  chunks = []
  clangs = []
  bonnet = []
  beats = []
  particles = []
  bangs = []
  booms = []
  drops = []
  scrapes = []
  fires = []
  soots = []
  balls = []
  stamps = []
  flashes = []
  launches = []
  pops = []
  heat = []
  burning = []
  pieces = {}
  constructor(mask, reduced = false, live = 0, realFlash) {
    const owner = this
    this.reduced = reduced

    this.effects = createFailureEffects({
      ...this.recordEffects(live),
      fireballs: { ignite: ball => this.balls.push(ball), advance() {}, clear() {} },
      decals: { stamp: kind => this.stamps.push(kind), advance() {}, clear() {} },
      flash: realFlash ?? { flash: strength => this.flashes.push(strength), advance() {}, clear() {} },
      scene: new THREE.Scene(),
      ground: () => 0,
      sound: {
        bang: levels => this.bangs.push(levels),
        boom: strength => this.booms.push(strength),
        pop: strength => this.pops.push(strength),
        clang: level => this.clangs.push(level),
        steam() {},
        tick: level => this.ticks.push(level),
        whistle: level => this.whistles.push(level),
        scrape: level => this.scrapes.push(level),
        fire: level => this.fires.push(level),
      },
      car: {
        outlets: [new THREE.Vector3(), new THREE.Vector3()],
        tailpipe(index, position, backward) {
          position.set(0, 0.2, index ? 0.42 : -0.42)
          backward.set(-1, 0, 0)
        },
        anchor: (_, target) => target,
        setExhaustHeat: level => this.heat.push(level),
        setBonnet: angle => this.bonnet.push(angle),
        setExhaustDrop: angle => this.drops.push(angle),
        setSoot: area => this.soots.push(area),
        detach: part => (this.pieces[part] ? undefined : part),
        restore() {
          owner.heat.push(0)
          owner.bonnet.push(0)
        },
      },
      camera: { direct: (beat, scale) => this.beats.push([beat, scale]) },
      random: () => 0.5,
    })
    this.drive = createDrive(course)
    observeFailure(mask, reduced, this.effects, this.drive)
  }
  recordEffects(live) {
    const owner = this
    return {
      particles: { emit: particle => this.particles.push({ ...particle }), stats: () => ({ live }) },
      debris: {
        throw: chunk => this.chunks.push(chunk),
        update() {},
        clear() {
          owner.chunks.length = 0
        },
      },
      oil: {
        lay: (...strip) => this.laid.push(strip),
        lift() {},
        advance() {},
        clear() {
          owner.laid.length = 0
        },
      },
      fire: {
        lay: (...strip) => this.burning.push(strip),
        lift() {},
        advance() {},
        clear() {
          owner.burning.length = 0
        },
      },
      props: {
        launch: (part, _, flight) => {
          this.launches.push([part, flight])
          return (this.pieces[part] = { at: { x: 0, y: 2, z: 0 }, velocity: { x: 0, y: 0, z: 0 }, landed: false })
        },
        update() {},
        clear() {},
      },
    }
  }

  api() {
    const owner = this
    return {
      effects: owner.effects,
      drive: owner.drive,
      beats: owner.beats,
      laid: owner.laid,
      ticks: owner.ticks,
      whistles: owner.whistles,
      chunks: owner.chunks,
      clangs: owner.clangs,
      bonnet: owner.bonnet,
      particles: owner.particles,
      bangs: owner.bangs,
      booms: owner.booms,
      drops: owner.drops,
      scrapes: owner.scrapes,
      fires: owner.fires,
      soots: owner.soots,
      balls: owner.balls,
      stamps: owner.stamps,
      flashes: owner.flashes,
      launches: owner.launches,
      pops: owner.pops,
      heat: owner.heat,
      pieces: owner.pieces,
      burning: owner.burning,
      play(seconds) {
        for (let i = 0; i < Math.round(seconds * 60); i++) owner.effects.render(owner.drive, 1 / 60, owner.reduced)
      },
    }
  }
}

function observeFailure(mask, reduced, effects, drive) {
  effects.observe(drive)
  effects.render(drive, 1 / 60, reduced)
  assert.equal(effects.running, 0)
  drive.failures = mask
  drive.failureSeverity = 0.5
  effects.observe(drive)
  effects.observe(drive)
}

export function describe(car) {
  return car.group.children.map(child => ({
    name: child.name,
    visible: child.visible,
    position: child.position.toArray(),
    rotation: child.rotation.toArray(),
    colors: child.geometry?.attributes.color?.array.slice(),
  }))
}
