import * as THREE from 'three'
import type { StarterSession } from './starter.ts'
import { pamela } from '../characters/pamela.ts'
import { type Pose, tiptoe, type Footing, add } from '../characters/pose.ts'
import {
  walked,
  type FootName,
  ease,
  shown,
  hipHeight,
  ankleHeight,
  toeAhead,
  legLength,
  stride,
  stepSeconds,
  turnSlack,
  stepTurn,
  type Face,
  walkFrom,
  runUp,
  waitMoment,
} from './starter-steps.ts'
import { angleBetween } from './chase.ts'

// The point and heading at a part of the path's length, from 0 to 1.
export function pathAt(this: StarterSession, part: number) {
  const wanted = THREE.MathUtils.clamp(part, 0, 1) * this.walkLength
  let i = 1
  while (i < 32 && this.lengths[i] < wanted) i++
  const t = (i - 1 + (wanted - this.lengths[i - 1]) / Math.max(1e-9, this.lengths[i] - this.lengths[i - 1])) / 32
  const hx = (1 - t) * (this.path[1][0] - this.path[0][0]) + t * (this.path[2][0] - this.path[1][0]),
    hz = (1 - t) * (this.path[1][1] - this.path[0][1]) + t * (this.path[2][1] - this.path[1][1])
  return { x: this.along(t, 0), z: this.along(t, 1), yaw: part >= 1 ? this.home : Math.atan2(hx, hz) }
}

export function hang(this: StarterSession, seconds: number) {
  this.bones.fingersL.localToWorld(this.hand.set(0, -0.03, 0))
  // The knuckles run along the hand's depth.
  this.grip.set(0, 0, 1).applyQuaternion(this.bones.fingersL.getWorldQuaternion(this.palm)).setY(0)
  if (this.grip.lengthSq() < 0.01) this.grip.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw))
  this.grip.normalize()
  this.breeze.set(-this.dz, 0, this.dx).multiplyScalar(0.5)
  this.flag.update(seconds, this.hand, this.grip, this.breeze, this.py, [
    { x: this.px, z: this.pz, low: this.py + 0.3 * this.size, high: this.py + 1.4 * this.size, radius: 0.22 * this.size },
    { x: this.px, z: this.pz, low: this.py + 1.4 * this.size, high: this.py + 1.8 * this.size, radius: 0.15 * this.size },
  ])
}

// The ponytail lags behind the head like a spring.
export function swingTail(this: StarterSession, seconds: number) {
  this.bones.head.getWorldPosition(this.head)
  this.motion
    .copy(this.head)
    .sub(this.before)
    .divideScalar(Math.max(seconds, 1e-3) * this.size)
    .applyQuaternion(this.bones.head.getWorldQuaternion(this.turn).invert())
  this.before.copy(this.head)
  if (this.fresh) this.motion.set(0, 0, 0)
  const steps = Math.ceil(seconds * 120),
    dt = seconds / Math.max(1, steps)
  const goalX = THREE.MathUtils.clamp(-0.35 * this.motion.z + 0.25 * this.motion.y, -0.5, 0.5),
    goalZ = THREE.MathUtils.clamp(-0.35 * this.motion.x, -0.5, 0.5)
  for (let i = 0; i < steps; i++) {
    this.swing.vx += (130 * (goalX - this.swing.x) - 7 * this.swing.vx) * dt
    this.swing.vz += (130 * (goalZ - this.swing.z) - 7 * this.swing.vz) * dt
    this.swing.x += this.swing.vx * dt
    this.swing.z += this.swing.vz * dt
  }
  pamela
    .tail!.slice(1)
    .forEach((name, i) => this.bones[name].rotation.set(this.swing.x * (0.4 + 0.3 * i), 0, this.swing.z * (0.4 + 0.3 * i)))
}

export function stand(this: StarterSession) {
  this.px = this.x
  this.pz = this.z
  this.py = this.y
  this.yaw = this.home
  this.lead = 0
  for (const name of this.names) Object.assign(this.feet[name], { x: this.x, z: this.z, yaw: this.home, lift: 0, pitch: 0 })
  this.step = this.walking = undefined
  this.inAir = false
}

// Her walk in, by the part of the pull-out that has passed. The same part always gives the same place and step.
export function walkIn(this: StarterSession, progress: number): Pose {
  const pace = walked / this.strides,
    span = 0.82 * pace
  const footOf = (k: number): FootName => ((this.strides - 1 - k) % 2 === 0 ? 'footL' : 'footR')
  // The last two footfalls are both at her place: the second closes the stance.
  const fall = (k: number) => (k < 0 ? 0 : Math.min(1, (k + 1) / (this.strides - 1)))
  this.walking = undefined
  for (const name of this.names) Object.assign(this.feet[name], this.pathAt(0), { lift: 0, pitch: 0 })
  for (let k = 0; k < this.strides && progress >= k * pace; k++) {
    const part = THREE.MathUtils.clamp((progress - k * pace) / span, 0, 1),
      name = footOf(k)
    const eased = THREE.MathUtils.smoothstep(part, 0, 1)
    Object.assign(this.feet[name], this.pathAt(THREE.MathUtils.lerp(fall(k - 2), fall(k), eased)), {
      // The foot leaves the ground heel first and lands heel first.
      lift: 0.06 * Math.sin(Math.PI * part),
      pitch: part < 0.8 ? 26 - 47.5 * part : (-12 * (1 - part)) / 0.2,
    })
    if (part < 1) this.walking = name
    // The heel of the other foot comes up before its own step, with its toes still on the ground.
    const next = THREE.MathUtils.smoothstep((progress - k * pace) / pace, 0.3, 1)
    if (k + 1 < this.strides && part < 1 + 1e-9 && progress < (k + 1) * pace) this.feet[footOf(k + 1)].pitch = 26 * next
  }
  // The body is over the standing foot in the middle of each step, and slows into the last one.
  const straight = (progress - span / 2) / (pace * (this.strides - 1))
  const slowing = THREE.MathUtils.clamp((straight - 0.8) / 0.4, 0, 1)
  const here = this.pathAt(straight < 0.8 ? Math.max(0, straight) : 0.8 + 0.2 * slowing * (2 - slowing))
  this.px = here.x
  this.pz = here.z
  this.yaw = here.yaw
  this.fade = ease(0.02, shown, progress)
  const now = Math.min(this.strides - 1, Math.floor(progress / pace)),
    part = THREE.MathUtils.clamp(progress / pace - now, 0, 1)
  const side = footOf(now) === 'footL' ? 1 : -1
  // The standing foot is the other one, so the pelvis goes to that side.
  // The pelvis sinks just enough for both legs to reach their feet, as it does between the steps of a real walk.
  let hip = hipHeight - 0.004
  for (const name of this.names) {
    const foot = this.feet[name],
      rolled = tiptoe(Math.max(0, foot.pitch), ankleHeight, toeAhead)
    const reach = Math.max(0, Math.hypot(foot.x - this.px, foot.z - this.pz) / this.size - rolled[2]),
      longest = 0.988 * legLength
    const needed = ankleHeight + rolled[1] + Math.sqrt(longest * longest - Math.min(reach, 0.95 * longest) ** 2)
    // A foot in the air starts to count as it comes down.
    const landing = name === this.walking ? THREE.MathUtils.smoothstep((progress - now * pace) / span, 0.45, 1) : 1
    hip = Math.min(hip, THREE.MathUtils.lerp(hipHeight, needed, landing))
  }
  return stride(-side * Math.cos(Math.PI * part), part, -side, hipHeight - hip)
}

// Turns her on the spot with small steps: one foot opens towards where she wants to face and the other closes.
// In the air both feet are free.
export function turnFeet(this: StarterSession, seconds: number, wanted: number) {
  const { footL, footR } = this.feet
  if (this.inAir) {
    for (const foot of [footL, footR]) foot.yaw += angleBetween(foot.yaw, wanted) * (1 - Math.exp(-10 * seconds))
    this.step = undefined
    footL.lift = footR.lift = 0
  } else if (this.step) {
    this.step.age += seconds
    const part = Math.min(1, this.step.age / stepSeconds),
      foot = this.feet[this.step.foot]
    foot.yaw = this.step.from + this.step.turn * THREE.MathUtils.smoothstep(part, 0, 1)
    foot.lift = 0.045 * Math.sin(Math.PI * part)
    if (part === 1) {
      this.stepped = this.step.foot
      this.step = undefined
    }
  } else {
    const apart = angleBetween(this.feet[this.stepped].yaw, this.feet[this.stepped === 'footL' ? 'footR' : 'footL'].yaw)
    const off = angleBetween(this.yaw, wanted)
    if (Math.abs(apart) > 0.01) {
      const foot = this.stepped === 'footL' ? 'footR' : 'footL'
      this.step = { foot, from: this.feet[foot].yaw, turn: -apart, age: 0 }
    } else if (Math.abs(off) > turnSlack) {
      // Turning to her left, the left foot opens first.
      const foot = off > 0 ? 'footL' : 'footR'
      this.step = { foot, from: this.feet[foot].yaw, turn: THREE.MathUtils.clamp(off, -stepTurn, stepTurn), age: 0 }
    }
  }
  this.yaw = footR.yaw + angleBetween(footR.yaw, footL.yaw) / 2
  // Her chest goes first and her feet catch up.
  this.lead = THREE.MathUtils.damp(this.lead, THREE.MathUtils.clamp(angleBetween(this.yaw, wanted), -0.7, 0.7), 9, seconds)
}

export function poseStarter(
  this: StarterSession,
  pose: Pose,
  face: Face,
  degrees: number,
  breath: number,
  giggle: number,
  grounds: number[],
  footing: Record<string, Footing>,
  steps: Record<string, readonly [number, number, number]>,
  turns: Record<string, readonly [number, number, number]>,
) {
  this.poseBones(degrees, grounds, footing, steps, turns)
  // On a turning step the pelvis goes over the standing foot.
  const over = this.step ? Math.sin(Math.PI * Math.min(1, this.step.age / stepSeconds)) * (this.step.foot === 'footL' ? -1 : 1) : 0
  this.person.position.set(this.px, this.py, this.pz)
  this.person.rotation.y = this.yaw
  this.figure.setPose({
    ...add(
      pose,
      {
        ...turns,
        hips: [0, 0, 3 * over],
        spine: [0, 0.25 * this.lead * degrees, -3 * over],
        chest: [0.8 * breath + 1.4 * giggle, 0.35 * this.lead * degrees, 0],
        shoulderL: [0, 0, 0.8 * breath + giggle],
        shoulderR: [0, 0, -0.8 * breath - giggle],
        neck: [0.4 * this.lookPitch * degrees, 0.4 * this.lookYaw * degrees, 0],
        head: [0.6 * this.lookPitch * degrees - (face === 'laugh' ? 4 : 0), 0.6 * this.lookYaw * degrees, 0],
      },
      [0.035 * over, 0, 0],
      steps,
    ),
    feet: footing,
  })
  this.setFade(this.fade)
  this.shadow.material.opacity = this.fade / (1 + 4 * (pose.lift ?? 0))
}

export function poseBones(
  this: StarterSession,
  degrees: number,
  grounds: number[],
  footing: Record<string, Footing>,
  steps: Record<string, readonly [number, number, number]>,
  turns: Record<string, readonly [number, number, number]>,
) {
  this.names.forEach((name, i) => {
    const { x: fx, z: fz, yaw: turned, lift, pitch } = this.feet[name],
      vx = (fx - this.px) / this.size,
      vz = (fz - this.pz) / this.size
    footing[name] = {
      at: [
        vx * Math.cos(this.yaw) - vz * Math.sin(this.yaw),
        (grounds[i] - this.py) / this.size,
        vx * Math.sin(this.yaw) + vz * Math.cos(this.yaw),
      ],
      yaw: angleBetween(this.yaw, turned) * degrees,
      lift,
    }
    turns[name] = [pitch, 0, 0]
    steps[name] = tiptoe(Math.max(0, pitch), ankleHeight, toeAhead)
  })
}

export function walkPath(this: StarterSession, owner: StarterSession) {
  // The path of her walk: a curve from the pavement that ends at her place, heading the way she will face.
  const facing = [Math.sin(this.home), Math.cos(this.home)]
  this.path = [
    [this.x + this.dx * walkFrom[0] - this.dz * walkFrom[1], this.z + this.dz * walkFrom[0] + this.dx * walkFrom[1]],
    [this.x - facing[0] * runUp, this.z - facing[1] * runUp],
    [this.x, this.z],
  ]
  this.along = (t: number, i: 0 | 1) => (1 - t) ** 2 * this.path[0][i] + 2 * t * (1 - t) * this.path[1][i] + t * t * this.path[2][i]
  this.lengths = [0]
  for (let i = 1; i <= 32; i++)
    this.lengths.push(
      this.lengths[i - 1] +
        Math.hypot(this.along(i / 32, 0) - this.along((i - 1) / 32, 0), this.along(i / 32, 1) - this.along((i - 1) / 32, 1)),
    )
  this.walkLength = this.lengths[32]
  // The last stride only closes the stance, so it covers no ground.
  this.strides = Math.max(4, Math.round(this.walkLength / (0.48 * this.size)) + 1)

  this.yaw = owner.home

  this.px = owner.x
  this.pz = owner.z
  this.py = owner.y

  this.feet = {
    footL: { x: this.x, z: this.z, yaw: this.home, lift: 0, pitch: 0 },
    footR: { x: this.x, z: this.z, yaw: this.home, lift: 0, pitch: 0 },
  }
  this.names = ['footL', 'footR'] as const

  this.last = waitMoment(0)
  this.from = owner.last

  this.swing = { x: 0, z: 0, vx: 0, vz: 0 }

  this.reset()
  this.group.visible = false
}

export function addDepthPass(this: StarterSession) {
  // While she fades in, these fill the depth first, so that her far side and the inside of her clothes never show through.
  const veilOf = (mesh: THREE.Mesh) => {
    const material = new THREE.MeshBasicMaterial({
      colorWrite: false,
      transparent: true,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 2,
    })
    const veil =
      mesh instanceof THREE.SkinnedMesh ? new THREE.SkinnedMesh(mesh.geometry, material) : new THREE.Mesh(mesh.geometry, material)
    if (veil instanceof THREE.SkinnedMesh && mesh instanceof THREE.SkinnedMesh) veil.bind(mesh.skeleton, mesh.bindMatrix)
    veil.frustumCulled = false
    veil.renderOrder = 1
    veil.visible = false
    mesh.parent!.add(veil)
    return veil
  }
  return veilOf
}
