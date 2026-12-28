// The body of the driver outside the car: how he falls, rolls, lies, stands, walks and runs. Presentation only.
// It is no physics. A point flies or slides, the joints go from pose to pose, and nothing of him sinks into the ground.
import * as THREE from 'three'
import { driver } from '../characters/driver.ts'
import { driverPoses as poses, driverTouches } from '../characters/driver-poses.ts'
import type { BuiltFigure } from '../characters/figure.ts'
import { createRig, type Baked, type LimbName } from '../characters/rig.ts'
import { angleBetween } from './chase.ts'

const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value))
const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t))
const missing = -50
export const fallGravity = 9.2

const names = ['footL', 'footR'] as const,
  arms = ['armL', 'armR'] as const
type Foot = { x: number; z: number; lift: number; pitch: number; yaw: number; step: number; fromX: number; fromZ: number; fromYaw: number }

// Metres that a cycle of two steps covers, the share of it that a foot spends on the ground, and how high it swings.
const gaits = { walk: { long: 1.62, stays: 0.6, lift: 0.1 }, run: { long: 3.1, stays: 0.36, lift: 0.34 } }
const stepSeconds = 0.26

export function createBody(...args: ConstructorParameters<typeof BodySession>) {
  return new BodySession(...args).api()
}

class BodySession {
  figure
  ground
  rig
  group!: THREE.Group<THREE.Object3DEventMap>
  bones!: Record<string, THREE.Bone<THREE.Object3DEventMap>>
  scale!: number
  base!: Float32Array<ArrayBuffer>
  at = new THREE.Vector3()
  velocity = new THREE.Vector3()
  feet!: Record<(typeof names)[number], Foot>
  target = new THREE.Vector3()
  pole = new THREE.Vector3()
  up!: THREE.Vector3
  across!: THREE.Vector3
  along!: THREE.Vector3
  turn = new THREE.Quaternion()
  tilt = new THREE.Quaternion()
  hipHeight!: number
  thigh!: number
  ankle!: number
  leg!: number
  apart!: number
  holds!: Record<'armL' | 'armR', { at: THREE.Vector3; share: number; wanted: number; back: number }>
  floor = 0
  walking = false
  floorAt!: (x: number, z: number) => number
  body
  constructor(figure: BuiltFigure, ground: (x: number, z: number) => number) {
    const owner = this
    this.figure = figure
    this.ground = ground

    this.rig = createRig(driver, figure, driverTouches)
    this.buildRig(figure, ground)

    this.body = {
      rig: owner.rig,
      figure: owner.figure,
      at: owner.at,
      velocity: owner.velocity,
      holds: owner.holds,
      yaw: 0,
      pitch: 0,
      roll: 0, // where he faces, how far he has turned over ahead, and to his left side
      size: 1,
      planted: 0, // the share by which his feet carry him, 0 when he lies, sits or flies
      distance: 0, // metres walked, which move the legs
      hop: 0, // metres that he stands in the air
      hipHeight: owner.hipHeight,
      grounded: false, // something of him touches the ground
      floorAt: owner.floorAt,
      leaveSeat: this.onLeaveSeat,
      towards: this.onTowards,
      mix: this.onMix,
      touch: this.onTouch,
      grab: this.onGrab,
      pin: this.onPin,
      fall: this.onFall,
      lie: this.onLie,
      lower: this.onLower,
      stand: this.onStand,
      plant: this.onPlant,
      footprints: this.onFootprints,
      get feet() {
        return owner.feet
      },
      go: this.onGo,
      halt: this.onHalt,
      turnTo: this.onTurnTo,
      hands: this.onHands,
    }
  }

  foot = (): Foot => {
    return { x: 0, z: 0, lift: 0, pitch: 0, yaw: 0, step: 1, fromX: 0, fromZ: 0, fromYaw: 0 }
  }

  // Take him over as he sits in the car.
  onLeaveSeat = (scene: THREE.Object3D) => {
    this.group.updateWorldMatrix(true, false)
    this.group.matrixWorld.decompose(this.at, this.turn, this.target)
    this.along.set(0, 0, 1).applyQuaternion(this.turn)
    this.body.yaw = Math.atan2(this.along.x, this.along.z)
    this.body.pitch = Math.asin(clamp(-this.along.y, -1, 1))
    // Whichever side of him is up.
    this.up.set(1, 0, 0).applyQuaternion(this.turn)
    this.body.roll = Math.atan2(this.up.y, this.across.set(0, 1, 0).applyQuaternion(this.turn).y)
    this.up.set(0, 1, 0)
    this.across.set(1, 0, 0)
    this.body.size = this.group.scale.x
    this.body.planted = this.body.distance = this.body.hop = 0
    this.body.grounded = this.walking = false
    this.floor = this.at.y - 1
    this.base.set(this.rig.turns)
    scene.add(this.group)
    for (const hold of Object.values(this.holds)) hold.share = hold.wanted = 0
  }

  // Go to a pose at a pace, in 1/s. Call it once per frame and before everything else.
  onTowards = (pose: Baked, pace: number, seconds: number) => {
    const share = 1 - Math.exp(-pace * seconds)
    for (let i = 0; i < this.base.length; i++) this.base[i] += (pose[i] - this.base[i]) * share
    this.rig.turns.set(this.base)
  }

  // A second pose over the first, by a share.
  onMix = (pose: Baked, share: number) => {
    this.rig.pose(pose, share)
  }

  // Hold a hand to a place of his own body, drawn upright. `share` is how firmly.
  onTouch = (name: 'armL' | 'armR', joint: string, x: number, y: number, z: number, share = 1, back = 1) => {
    this.rig.spot(joint, x, y, z, this.holds[name].at)
    this.holds[name].wanted = share
    this.holds[name].back = back
  }

  // Or to a place in the world.
  onGrab = (name: 'armL' | 'armR', where: THREE.Vector3, share = 1, back = 1) => {
    this.holds[name].at.copy(where)
    this.holds[name].wanted = share
    this.holds[name].back = back
  }

  // Write the root and the joints, before anything asks for a place on him.
  onPin = (seconds: number) => {
    this.body.size += (1 - this.body.size) * (1 - Math.exp(-4 * seconds))
    this.group.scale.setScalar(this.body.size)
    this.group.position.copy(this.at)
    this.group.quaternion
      .setFromAxisAngle(this.up, this.body.yaw)
      .multiply(this.tilt.setFromAxisAngle(this.along.set(0, 0, 1), this.body.roll))
      .multiply(this.tilt.setFromAxisAngle(this.across, this.body.pitch))
    this.rig.write()
  }

  // Fly on for a moment, and come down on whatever is lowest. Returns the speed at which he strikes the ground, or 0.
  // `rolls`: he keeps to the ground, over its bumps and his own.
  onFall = (seconds: number, bounce = 0, rolls = false) => {
    this.velocity.y -= fallGravity * seconds
    this.at.addScaledVector(this.velocity, seconds)
    this.body.pin(seconds)
    const clear = this.rig.clearance(this.ground, this.floorAt(this.at.x, this.at.z))
    this.body.grounded = clear <= 0.005
    if (clear > 0) {
      if (rolls && clear < 1.2) {
        this.at.y -= clear * (1 - Math.exp(-13 * seconds))
        this.velocity.y = Math.max(this.velocity.y, -1.5)
        this.group.position.copy(this.at)
        this.group.updateMatrixWorld(true)
      }
      return 0
    }
    this.at.y -= clear
    const hit = Math.max(0, -this.velocity.y)
    // One who takes off still has his feet on the ground.
    if (this.velocity.y <= 0) this.velocity.y = hit > 1.6 ? bounce * hit : 0
    this.group.position.copy(this.at)
    this.group.updateMatrixWorld(true)
    return hit
  }

  // Lie or crawl on the ground, on whatever is lowest.
  onLie = (seconds: number) => {
    this.body.pin(seconds)
    this.at.y -= this.rig.clearance(this.ground, this.floorAt(this.at.x, this.at.z))
    this.velocity.set(0, 0, 0)
    this.group.position.copy(this.at)
    this.group.updateMatrixWorld(true)
  }

  // From his feet down on his seat.
  onLower = (seconds: number) => {
    this.body.planted = Math.max(0, this.body.planted - seconds / 0.8)
    this.body.pin(seconds)
    const share = smooth(this.body.planted),
      sat = this.at.y - this.rig.clearance(this.ground, this.floorAt(this.at.x, this.at.z))
    this.at.y = Math.max(sat, this.at.y + (sat - this.at.y) * (1 - Math.exp(-(share ? 5 : 14) * seconds)))
    this.body.pin(seconds)
    if (share > 0) this.body.plant(share)
  }

  // His feet stay where they are and the body stands over them. `lower` sinks it. A foot that is too far away takes a step.
  onStand = (seconds: number, lower = 0, wide = 1) => {
    const sin = Math.sin(this.body.yaw),
      cos = Math.cos(this.body.yaw)
    this.positionFeet(seconds, wide, sin, cos)
    // As high as the legs reach.
    let hips = Infinity
    for (const name of names) {
      const { x, z, lift } = this.feet[name],
        side = (name === 'footL' ? 1 : -1) * 0.1 * this.scale
      const far = Math.min(0.9 * this.leg, Math.hypot(x - this.at.x - side * cos, z - this.at.z + side * sin))
      hips = Math.min(
        hips,
        this.floorAt(x, z) +
          this.ankle +
          (lift > 0.05 && this.walking ? lift : 0) +
          Math.sqrt((0.995 * this.leg) ** 2 - far * far) +
          this.thigh,
      )
    }
    hips = Math.min(hips, this.floorAt(this.at.x, this.at.z) + this.hipHeight - 0.01) - lower + this.body.hop
    this.body.planted = Math.min(1, this.body.planted + seconds / 0.5)
    const share = smooth(this.body.planted)
    if (share < 1) {
      // Still on his way up from the ground.
      this.body.pin(seconds)
      const sat = this.at.y - this.rig.clearance(this.ground, this.floor)
      this.at.y = Math.max(sat, this.at.y + (THREE.MathUtils.lerp(sat, hips, share) - this.at.y) * (1 - Math.exp(-14 * seconds)))
    } else this.at.y += (hips - this.at.y) * (1 - Math.exp(-24 * seconds))
    this.body.pin(seconds)
    this.body.plant(share)
    // Half way up a hand or a knee may still be on the ground.
    const sunk = share < 1 ? this.rig.clearance(this.ground, this.floor) : 0
    if (sunk >= 0) return
    this.group.position.y = this.at.y -= sunk
    this.group.updateMatrixWorld(true)
  }

  onPlant = (share: number) => {
    const sin = Math.sin(this.body.yaw),
      cos = Math.cos(this.body.yaw)
    for (const name of names) {
      const { x, z, lift, pitch, yaw } = this.feet[name],
        side = name === 'footL' ? 0.18 : -0.18
      // A foot that rolls over its toes takes the heel up.
      const heel = Math.max(0, pitch)
      this.target.set(
        x + 0.1 * heel * sin,
        this.floorAt(x, z) + this.ankle + lift + this.body.hop + 0.17 * this.scale * Math.sin(heel),
        z + 0.1 * heel * cos,
      )
      this.pole.set(sin + side * cos, 0.15, cos - side * sin).normalize()
      this.rig.reach(name === 'footL' ? 'legL' : 'legR', this.target, this.pole, share)
      this.turn.setFromAxisAngle(this.up, yaw).multiply(this.tilt.setFromAxisAngle(this.across, pitch))
      this.rig.face(name, this.turn, share)
    }
  }

  // From now on his feet are where the pose has put them.
  onFootprints = () => {
    this.walking = false
    for (const name of names) {
      this.bones[name].getWorldPosition(this.target)
      Object.assign(this.feet[name], { x: this.target.x, z: this.target.z, lift: 0, pitch: 0, yaw: this.body.yaw, step: 1 })
    }
  }

  // Walk or run on in the way that he faces, at a speed in m/s. `running` goes from a walk, 0, to a run, 1.
  onGo = (speed: number, running: number, seconds: number) => {
    const { walk, run } = gaits,
      sin = Math.sin(this.body.yaw),
      cos = Math.cos(this.body.yaw)
    const long = walk.long + (run.long - walk.long) * running,
      stays = walk.stays + (run.stays - walk.stays) * running,
      lift = walk.lift + (run.lift - walk.lift) * running
    // Short steps when he is slow.
    const stride = long * clamp(0.35 + (0.65 * speed) / (1.4 + 3.4 * running), 0.35, 1.15)
    if (!this.walking) {
      this.walking = true
      this.body.distance = 0
    }
    this.at.x += sin * speed * seconds
    this.at.z += cos * speed * seconds
    this.body.distance += (speed * seconds) / stride
    const swing = Math.sin(2 * Math.PI * this.body.distance),
      step = Math.sin(4 * Math.PI * this.body.distance)
    names.forEach((name, i) => {
      const cycle = (this.body.distance + 0.5 * i + 0.2) % 1,
        one = this.feet[name],
        side = (i ? -1 : 1) * (this.apart - 0.05 * running)
      const off = cycle < stays,
        part = off ? 0 : (cycle - stays) / (1 - stays)
      const ahead = stride * stays * (off ? 0.5 - cycle / stays : -0.5 + smooth(part)),
        share = this.body.distance < 0.5 ? 1 - Math.exp(-14 * seconds) : 1
      one.x += (this.at.x + ahead * sin + side * cos - one.x) * share
      one.z += (this.at.z + ahead * cos - side * sin - one.z) * share
      one.yaw = this.body.yaw
      one.step = 1
      one.lift = off ? 0 : lift * Math.sin(Math.PI * part) * (1 + 0.5 * running * (1 - part))
      one.pitch = off ? 0.5 * smooth((cycle / stays - 0.65) / 0.35) : (0.5 + 0.7 * running) * (1 - part) - 0.25 * part
    })
    // The arms swing against the legs, and the shoulders with them.
    const arms = (0.42 + 0.5 * running) * clamp(speed / 1.2, 0.2, 1)
    this.rig.turn('upperArmL', arms * swing + 0.1 * running)
    this.rig.turn('upperArmR', -arms * swing + 0.1 * running)
    this.rig.turn('foreArmL', -1.25 * running - 0.2 * Math.max(0, -swing))
    this.rig.turn('foreArmR', -1.25 * running - 0.2 * Math.max(0, swing))
    this.rig.turn('spine', 0.05 + 0.14 * running, 0.1 * swing)
    this.rig.turn('chest', 0.03 + 0.1 * running, 0.12 * swing)
    this.rig.turn('head', -0.08 - 0.16 * running, -0.18 * swing)
    this.body.stand(seconds, 0.02 + running * (0.07 - 0.05 * step))
  }

  onHalt = () => {
    this.walking = false
  }

  // Turn to face a way, no faster than `pace` rad/s.
  onTurnTo = (yaw: number, pace: number, seconds: number) => {
    const off = angleBetween(this.body.yaw, yaw)
    this.body.yaw += clamp(off * (1 - Math.exp(-7 * seconds)), -pace * seconds, pace * seconds)
    return Math.abs(off)
  }

  // The hands go last, once the body has its place.
  onHands = (seconds: number) => {
    const sin = Math.sin(this.body.yaw),
      cos = Math.cos(this.body.yaw)
    for (const name of arms) {
      const hold = this.holds[name],
        side = name === 'armL' ? 1 : -1
      hold.share += (hold.wanted - hold.share) * (1 - Math.exp(-9 * seconds))
      hold.wanted = 0
      if (hold.share < 0.01) continue
      this.pole.set(-sin * hold.back + 1.1 * side * cos, -0.5, -cos * hold.back - 1.1 * side * sin).normalize()
      this.rig.reach(name as LimbName, hold.at, this.pole, hold.share)
    }
  }

  api() {
    const owner = this
    return owner.body
  }

  positionFeet(seconds: number, wide: number, sin: number, cos: number) {
    if (!this.walking)
      for (const name of names) {
        const one = this.feet[name],
          other = this.feet[name === 'footL' ? 'footR' : 'footL'],
          side = (name === 'footL' ? 1 : -1) * this.apart * wide
        const x = this.at.x + side * cos,
          z = this.at.z - side * sin,
          off = angleBetween(one.yaw, this.body.yaw)
        if (one.step >= 1 && other.step >= 1 && (Math.hypot(one.x - x, one.z - z) > 0.13 || Math.abs(off) > 0.45))
          Object.assign(one, { step: 0, fromX: one.x, fromZ: one.z, fromYaw: one.yaw })
        if (one.step >= 1) continue
        one.step = Math.min(1, one.step + seconds / stepSeconds)
        const share = smooth(one.step)
        one.x = one.fromX + (x - one.fromX) * share
        one.z = one.fromZ + (z - one.fromZ) * share
        one.yaw = one.fromYaw + angleBetween(one.fromYaw, this.body.yaw) * share
        one.lift = 0.07 * Math.sin(Math.PI * one.step)
        one.pitch = 0
      }
  }

  setupLimbs(ground: (x: number, z: number) => number) {
    this.feet = { footL: this.foot(), footR: this.foot() }

    this.up = new THREE.Vector3(0, 1, 0)
    this.across = new THREE.Vector3(1, 0, 0)
    this.along = new THREE.Vector3(0, 0, 1)

    this.hipHeight = driver.joints.hips.at[1] * this.scale
    this.thigh = (driver.joints.hips.at[1] - driver.joints.thighL.at[1]) * this.scale
    this.ankle = driver.joints.footL.at[1] * this.scale
    this.leg = (driver.joints.thighL.at[1] - driver.joints.footL.at[1]) * this.scale
    this.apart = 0.13 * this.scale
    this.holds = {
      armL: { at: new THREE.Vector3(), share: 0, wanted: 0, back: 1 },
      armR: { at: new THREE.Vector3(), share: 0, wanted: 0, back: 1 },
    }

    this.floorAt = (x: number, z: number) => {
      const height = ground(x, z)
      if (Number.isFinite(height) && height !== missing) return (this.floor = height)
      return this.floor
    }
  }

  buildRig(figure: BuiltFigure, ground: (x: number, z: number) => number) {
    const { group, bones, scale } = figure
    this.group = group
    this.bones = bones
    this.scale = scale
    this.base = new Float32Array(this.rig.turns.length)

    this.setupLimbs(ground)
  }
}
export type Body = ReturnType<typeof createBody>
export { poses }
