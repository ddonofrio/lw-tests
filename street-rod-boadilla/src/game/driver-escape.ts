import { type ActsSession, smooth } from './driver-acts.ts'
import type { Drive } from './course.ts'
import { poses } from './driver-body.ts'
import { roomAt } from './pilot.ts'
import { detail } from './random.ts'

export function hopAway(this: ActsSession, t: number, back: number, hits: number, hurts: number) {
  // Away from the car with every hop.
  const beat = 7.2 * t,
    away = hurts * 0.42 * this.seconds
  this.body.hop = 0.13 * hurts * Math.abs(Math.sin(beat))
  if (hurts > 0.1) {
    const dx = this.at.x - this.last.x,
      dz = this.at.z - this.last.z,
      far = Math.hypot(dx, dz) || 1
    this.at.x += (away * dx) / far
    this.at.z += (away * dz) / far
    this.body.yaw += 0.5 * hurts * this.seconds
    if (this.body.hop > 0.03)
      for (const name of this.soles) {
        this.body.feet[name].x += (away * dx) / far
        this.body.feet[name].z += (away * dz) / far
      }
  }
  this.body.stand(this.seconds, 0.04 * hurts)
  const sin = Math.sin(this.body.yaw),
    cos = Math.cos(this.body.yaw),
    legs = Math.max(back, hits, hurts)
  if (legs > 0.01) {
    // The place of his right foot, ahead of him, up and to his left.
    const ahead = -0.42 * back + 0.72 * hits + 0.3 * hurts,
      up = 0.3 * back + 0.42 * hits + 0.62 * hurts,
      aside = -0.1 * (1 - hurts)
    const floor = this.body.floorAt(this.at.x, this.at.z) + this.body.hop
    this.spot.set(this.at.x + ahead * sin + aside * cos, floor + 0.1 + up, this.at.z + ahead * cos - aside * sin)
    this.next.set(sin - 0.5 * cos * hurts, 0.3, cos + 0.5 * sin * hurts).normalize()
    this.rig.reach('legR', this.spot, this.next, legs)
    if (hurts > 0.02) {
      this.bones.footR.getWorldPosition(this.spot)
      this.spot.y += 0.04
      this.body.grab('armR', this.spot, hurts)
      this.body.grab('armL', this.spot, hurts)
    }
  }
  if (t >= 0 && t - this.seconds < 0) {
    this.sound.clang(0.7)
    this.sound.thud(0.5)
    this.bones.footR.getWorldPosition(this.spot)
    this.dust(5, this.spot.x, this.spot.z)
  }
}

export function cough(this: ActsSession, dizzy: number, puff: number) {
  // One cough, and a small cloud comes out of the visor.
  const cough = smooth(puff / 0.1) * (1 - smooth((puff - 0.15) / 0.35))
  this.rig.turn('chest', 0.3 * cough)
  this.rig.turn('head', 0.25 * cough)
  if (puff >= 0 && puff - this.seconds < 0) {
    this.rig.spot('head', 0, 1.69, 0.2, this.spot)
    for (let i = 0; i < 9; i++)
      this.particles.emit({
        x: this.spot.x,
        y: this.spot.y,
        z: this.spot.z,
        vx: (0.8 + 0.5 * this.random()) * Math.sin(this.body.yaw) + this.spread(0.25),
        vy: this.spread(0.2),
        vz: (0.8 + 0.5 * this.random()) * Math.cos(this.body.yaw) + this.spread(0.25),
        r: 0.05,
        g: 0.05,
        b: 0.055,
        alpha: 0.7,
        size: 0.12,
        grow: 0.5,
        life: 0.9 + 0.5 * this.random(),
        drag: 2.2,
        lift: 0.5,
        spin: this.spread(1),
      })
  }
  this.body.stand(this.seconds, 0.02 * dizzy, 1 + 0.5 * dizzy)
}

export function reactToBlast(this: ActsSession, drive: Drive) {
  if (this.stage === 3) {
    // Down for it, and up with it.
    const t = this.age - this.turned,
      bends = smooth(t / 0.3) * (1 - smooth((t - 0.5) / 0.3))
    this.face(
      this.shell.state === 'loose' ? this.shell.at.x : this.at.x + Math.sin(this.body.yaw),
      this.shell.state === 'loose' ? this.shell.at.z : this.at.z + Math.cos(this.body.yaw),
    )
    this.body.mix(poses.squat, 0.8 * bends)
    this.body.stand(this.seconds, 0.5 * bends)
    if (t < 0.4) {
      this.body.grab('armL', this.shell.at, bends)
      this.body.grab('armR', this.shell.at, bends)
      return
    }
    if (this.shell.state === 'loose') this.shell.state = 'held'
    this.body.touch('armL', 'chest', 0.14, 1.14, 0.3, 1, -0.2)
    this.body.touch('armR', 'chest', -0.14, 1.14, 0.3, 1, -0.2)
    if (t < 0.8) return
    this.stage = 4
    this.turned = 0
    this.pace = 0
  }
  const put = this.age > 6.6 ? smooth((this.age - 6.6) / 0.5) : 0
  if (this.stage === 4) {
    this.turned += this.run(drive, 5.4)
    this.body.touch('armL', 'chest', 0.14, 1.14, 0.28, 1, -0.2)
    this.body.touch('armR', 'chest', -0.14, 1.14, 0.28, 1, -0.2)
    if (this.turned < 14 && this.age < 6.4 && (this.pace > 0.4 || this.turned < 0.5)) return
    this.stage = 5
  }
  // Far enough. On with it.
  this.faceCar(drive)
  this.body.stand(this.seconds)
  if (this.shell.state === 'held') {
    this.body.touch('armL', 'chest', 0.15, 1.14 + 0.62 * put, 0.3 - 0.28 * put, 1, -0.2)
    this.body.touch('armR', 'chest', -0.15, 1.14 + 0.62 * put, 0.3 - 0.28 * put, 1, -0.2)
    if (put >= 1) this.wear()
  }
}

export function planMovement(this: ActsSession, owner: ActsSession) {
  this.room = (drive: Drive, x: number, z: number, y = this.at.y) => roomAt(drive, x, z, y)

  this.turns = [0.12, 0.3, 0.45, 0.6, 0.75, 0.95, 1.2]

  // Small stars go round his helmet.

  this.acts = {
    throwAhead: drive => owner.thrown(drive, false),
    throwSide: drive => owner.thrown(drive, true),
    daze: this.onDaze,
    staySitting: this.onStaySitting,
    runClear: this.onRunClear,
    walkAway: this.onWalkAway,
    backForHelmet: this.onBackForHelmet,
    caughtByBlast: this.onCaughtByBlast,
    getUp: this.onGetUp,
    stepOut: this.onStepOut,
    climbOut: this.onClimbOut,
    crawlOut: this.onCrawlOut,
    tailgateOut: this.onTailgateOut,
    handsOnHelmet: this.onHandsOnHelmet,
    kick: this.onKick,
    sitOnKerb: this.onSitOnKerb,
    throwHelmet: this.onThrowHelmet,
    wave: this.onWave,
  }

  this.faceCar = ({ point }: Drive) => this.face(point[0], point[1])

  // The keys of each way out. The last one stands him on the ground.
  this.steps = [
    { at: 0.75, x: 0.5, y: 0.72, z: 0.5, pose: poses.perch },
    { at: 1.25, x: 0.98, y: 0.78, z: 0.42, pose: poses.perch },
    { at: 1.75, x: 0, y: 0.8, z: 0.42, out: 1.55, pose: poses.squat },
  ]
  this.climbs = [
    { at: 0.7, x: 0.42, y: 0.74, z: 0.42, pose: poses.tuck },
    { at: 1.5, x: 1, y: 0.8, z: 0.42, pose: poses.stand },
    { at: 2.1, x: 1.12, y: 1.25, z: 0.42, pose: poses.perch },
    { at: 2.5, x: 1.12, y: 1.5, z: 0.42, pose: poses.perch },
  ]
}

export function prepareMovement(this: ActsSession, random: () => number, owner: ActsSession) {
  // The way that he is thrown or runs, on the map.
  this.way = { x: 1, z: 0 }

  // The hedge that catches him, whether he is in it, and the leaves that he still carries.

  this.chance = (slot: number) => detail(this.seed, 130 + this.act, slot)
  this.between = (range: readonly [number, number] | readonly number[], share: number) => range[0] + (range[1] - range[0]) * share
  this.spread = (reach: number) => (random() * 2 - 1) * reach

  this.planMovement(owner)
  this.crawls = [
    { at: 0.9, x: 0.35, y: 0.98, z: 0.42, pose: poses.crawl, pitch: 1.35 },
    { at: 3, x: 0, y: 0.32, z: 0.42, out: 2.15, pose: poses.crawl, pitch: 1.35 },
    { at: 3.5, x: 0, y: 0.5, z: 0.42, out: 2.2, pose: poses.squat, pitch: 0.5 },
  ]
  this.tails = [
    { at: 1.2, x: 0, y: 0.98, z: 1.05, pose: poses.crawl, pitch: 1.2 },
    { at: 1.9, x: 0, y: 1.02, z: 1.75, pose: poses.tuck, pitch: 0.3 },
    { at: 2.3, x: 0, y: 0.98, z: 2.02, pose: poses.perch },
    { at: 2.75, x: 0, y: 0.8, z: 2, out: 2.75, pose: poses.squat },
  ]
}
