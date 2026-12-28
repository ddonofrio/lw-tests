import * as THREE from 'three'
import type { BuiltFigure } from './figure.ts'
import type { Figure } from './figure.ts'
import type { Point } from './loft.ts'

// Moves a figure that does more than stand: one that sits, flies, tumbles, crawls and runs. It turns the joints from numbers in a buffer,
// bends an arm or a leg to a place in the world, and says how far the body is off the ground. Nothing here allocates after it is built.

export type Turns = Record<string, Point> // degrees, with the signs of pose.ts
export type Baked = Float32Array // radians, three for each joint of the figure
export type LimbName = 'armL' | 'armR' | 'legL' | 'legR'

type Limb = { upper: THREE.Bone; lower: THREE.Bone; end: THREE.Bone; long: number; short: number; bends: 1 | -1 }
export type Touch = { joint: string; at: Point; radius: number } // a place of the body, drawn upright, that must stay out of the ground

const radians = Math.PI / 180

export function bakePoses<Name extends string>(figure: Figure, poses: Record<Name, Turns>): Record<Name, Baked> {
  const names = Object.keys(figure.joints)
  return Object.fromEntries(
    Object.entries<Turns>(poses).map(([name, turns]) => {
      const baked = new Float32Array(names.length * 3)
      for (const [joint, turn] of Object.entries(turns)) {
        const index = names.indexOf(joint)
        if (index < 0) throw new Error(`${figure.name} has no joint called ${joint}.`)
        turn.forEach((angle, i) => {
          baked[3 * index + i] = angle * radians
        })
      }
      return [name, baked]
    }),
  ) as Record<Name, Baked>
}

export function createRig(...args: ConstructorParameters<typeof RigSession>) {
  return new RigSession(...args).api()
}

class RigSession {
  plan
  bones
  group
  turns
  list
  indexOf
  limbs
  spots
  from = new THREE.Vector3()
  way = new THREE.Vector3()
  side = new THREE.Vector3()
  upperWay = new THREE.Vector3()
  lowerWay = new THREE.Vector3()
  axisX = new THREE.Vector3()
  axisY = new THREE.Vector3()
  axisZ = new THREE.Vector3()
  basis
  parent = new THREE.Quaternion()
  above = new THREE.Quaternion()
  below = new THREE.Quaternion()
  size = new THREE.Vector3()
  place = new THREE.Vector3()
  rig
  constructor(plan: Figure, figure: BuiltFigure, touches: readonly Touch[]) {
    const owner = this
    this.plan = plan

    const names = Object.keys(plan.joints)
    const { bones, group } = figure
    this.bones = bones
    this.group = group
    this.turns = new Float32Array(names.length * 3)
    this.list = names.map(name => this.bones[name])
    this.indexOf = Object.fromEntries(names.map((name, i) => [name, 3 * i])) as Record<string, number>
    // The figure hangs from its hips, so that it can turn about them.
    const hips = plan.joints.hips.at
    this.group.children[0].position.set(-hips[0], -hips[1], -hips[2]).multiplyScalar(figure.scale)
    this.limbs = createLimbs(this.bones)
    // Places of the body, relative to their joints.
    const local = (joint: string, [x, y, z]: Point) => {
      const [a, b, c] = plan.joints[joint].at
      return new THREE.Vector3(x - a, y - b, z - c)
    }
    this.spots = touches.map(({ joint, at, radius }) => ({ bone: this.bones[joint], at: local(joint, at), radius: radius * figure.scale }))

    this.basis = new THREE.Matrix4()

    this.rig = {
      turns: owner.turns,
      bones: owner.bones,
      limbs: owner.limbs,
      pose: this.onPose,
      keep: this.onKeep,
      turn: this.onTurn,
      write: this.onWrite,
      spot: this.onSpot,
      reach: this.onReach,
      face: this.onFace,
      clearance: this.onClearance,
    }
  }

  // The turn of a bone that hangs along `down`, with its hinge along `axisX`.
  hang = (down: THREE.Vector3, out: THREE.Quaternion) => {
    this.axisY.copy(down).negate()
    this.axisZ.crossVectors(this.axisX, this.axisY)
    return out.setFromRotationMatrix(this.basis.makeBasis(this.axisX, this.axisY, this.axisZ))
  }

  // Go to a pose, or a part of the way.
  onPose = (to: Baked, share = 1) => {
    if (share >= 1) this.turns.set(to)
    else for (let i = 0; i < this.turns.length; i++) this.turns[i] += (to[i] - this.turns[i]) * share
  }

  onKeep = (out: Baked) => {
    out.set(this.turns)
  }

  // Radians on top of the pose.
  onTurn = (joint: string, x: number, y = 0, z = 0) => {
    const i = this.indexOf[joint]
    this.turns[i] += x
    this.turns[i + 1] += y
    this.turns[i + 2] += z
  }

  // Write the turns to the joints. Call it once per frame, before anything that needs their places.
  onWrite = () => {
    for (let i = 0; i < this.list.length; i++) this.list[i].rotation.set(this.turns[3 * i], this.turns[3 * i + 1], this.turns[3 * i + 2])
    this.group.updateWorldMatrix(true, true)
  }

  // A place of the body in the world.
  onSpot = (joint: string, x: number, y: number, z: number, out: THREE.Vector3) => {
    const [a, b, c] = this.plan.joints[joint].at
    return this.bones[joint].localToWorld(out.set(x - a, y - b, z - c))
  }

  // Bend a limb so that its wrist or ankle gets to a place. The knee or the elbow points along `pole`. `share` goes from the pose to it.
  onReach = (name: LimbName, target: THREE.Vector3, pole: THREE.Vector3, share = 1) => {
    if (share <= 0) return
    const { upper, lower, end, long, short, bends } = this.limbs[name]
    upper.getWorldPosition(this.from)
    const scale = this.group.children[0].getWorldScale(this.size).x,
      a = long * scale,
      b = short * scale
    this.way.copy(target).sub(this.from)
    const far = THREE.MathUtils.clamp(this.way.length(), Math.abs(a - b) + 0.001, 0.998 * (a + b))
    this.way.normalize()
    bendLimb(this.way, this.side, this.upperWay, this.lowerWay, pole, a, b, far)
    this.axisX.crossVectors(this.side, this.way).multiplyScalar(bends)
    this.hang(this.upperWay, this.above)
    this.hang(this.lowerWay, this.below)
    this.below.premultiply(this.parent.copy(this.above).invert())
    upper.parent!.getWorldQuaternion(this.parent)
    this.above.premultiply(this.parent.invert())
    applyPose(this.above, this.below, share, upper, lower)
    upper.updateMatrixWorld(true)
    return end
  }

  // Turn a hand, a foot or the head to an attitude in the world.
  onFace = (joint: string, attitude: THREE.Quaternion, share = 1) => {
    const bone = this.bones[joint]
    bone.parent!.getWorldQuaternion(this.parent).invert().multiply(attitude)
    bone.quaternion.slerp(this.parent, share)
    bone.updateMatrixWorld(true)
  }

  // Metres between the lowest place of the body and the ground under it, negative when it is in the ground.
  onClearance = (ground: (x: number, z: number) => number, otherwise: number) => {
    let least = Infinity
    for (const { bone, at, radius } of this.spots) {
      bone.localToWorld(this.place.copy(at))
      const floor = ground(this.place.x, this.place.z)
      least = Math.min(least, this.place.y - radius * this.group.scale.x - (Number.isFinite(floor) ? floor : otherwise))
    }
    return least
  }

  api() {
    const owner = this
    return owner.rig
  }
}

function bendLimb(
  way: THREE.Vector3,
  side: THREE.Vector3,
  upperWay: THREE.Vector3,
  lowerWay: THREE.Vector3,
  pole: THREE.Vector3,
  a: number,
  b: number,
  far: number,
) {
  // The joint in the middle leaves the straight line on the side of the pole.
  side.copy(pole).addScaledVector(way, -pole.dot(way))
  if (side.lengthSq() < 1e-6) side.set(0, 0, 1).addScaledVector(way, -way.z)
  side.normalize()
  const cos = THREE.MathUtils.clamp((a * a + far * far - b * b) / (2 * a * far), -1, 1),
    sin = Math.sqrt(1 - cos * cos)
  upperWay.copy(way).multiplyScalar(cos).addScaledVector(side, sin)
  lowerWay.copy(way).multiplyScalar(far).addScaledVector(upperWay, -a).normalize()
}

function applyPose(
  above: THREE.Quaternion,
  below: THREE.Quaternion,
  share: number,
  upper: THREE.Bone<THREE.Object3DEventMap>,
  lower: THREE.Bone<THREE.Object3DEventMap>,
) {
  if (share >= 1) {
    upper.quaternion.copy(above)
    lower.quaternion.copy(below)
  } else {
    upper.quaternion.slerp(above, share)
    lower.quaternion.slerp(below, share)
  }
}

function createLimbs(bones: Record<string, THREE.Bone<THREE.Object3DEventMap>>) {
  const limb = (upper: string, lower: string, end: string, bends: 1 | -1): Limb => ({
    upper: bones[upper],
    lower: bones[lower],
    end: bones[end],
    bends,
    long: bones[lower].position.length(),
    short: bones[end].position.length(),
  })
  const limbs: Record<LimbName, Limb> = {
    armL: limb('upperArmL', 'foreArmL', 'handL', -1),
    armR: limb('upperArmR', 'foreArmR', 'handR', -1),
    legL: limb('thighL', 'shinL', 'footL', 1),
    legR: limb('thighR', 'shinR', 'footR', 1),
  }
  return limbs
}

export type Rig = ReturnType<typeof createRig>
