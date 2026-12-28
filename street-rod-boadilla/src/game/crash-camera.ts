import {
  type CrashDirectorSession,
  explosion,
  turned,
  hidden,
  solo,
  clamp,
  type Jolt,
  apex,
  smooth,
  ease,
  type Star,
} from './crash-director.ts'
import { type Point, clearView, type AngleId, type Setup, angles, angleIds } from './crash-shots.ts'
import type { Drive } from './course.ts'
import { detail } from './random.ts'
import { angleBetween } from './chase.ts'
import { type Vector3, MathUtils, type PerspectiveCamera } from 'three'
import type { Cast } from './driver-show.ts'
import { felling } from './wreck.ts'

// Whether the crown of the tree that comes down is around a point or between it and the car. It counts as it will lie, from the crack on,
// so that the camera does not wait where the tree falls.
export function buried(this: CrashDirectorSession, at: Point) {
  if (!this.leafy) return false
  const dx = this.subject.x - at.x,
    dy = this.subject.y - at.y,
    dz = this.subject.z - at.z,
    long = dx * dx + dy * dy + dz * dz || 1
  for (const { x, y, z } of this.crown) {
    const share = ((x - at.x) * dx + (y - at.y) * dy + (z - at.z) * dz) / long
    if (Math.hypot(x - at.x, y - at.y, z - at.z) < this.leafy + 0.5) return true
    // Leaves that lie behind the middle of the car hide nothing.
    if (share > 0 && share < 1 && Math.hypot(at.x + share * dx - x, at.y + share * dy - y, at.z + share * dz - z) < this.leafy) return true
  }
  return false
}

// The middle of the car and both of its ends.
export function sees(this: CrashDirectorSession, at: Point) {
  const { x, y, z, noseX, noseY, noseZ, run } = this.subject
  if (this.buried(at)) return false
  return (
    clearView(this.scene, at, x, y + 0.2, z, run) &&
    clearView(this.scene, at, x + 1.5 * noseX, y + 0.2 + 1.5 * noseY, z + 1.5 * noseZ, run) &&
    clearView(this.scene, at, x - 1.5 * noseX, y + 0.2 - 1.5 * noseY, z - 1.5 * noseZ, run)
  )
}

// Find a place for an angle from which the car is in plain sight now and, for the ones that move by themselves, a moment later.
export function stage(this: CrashDirectorSession, angle: AngleId, { wreck, speed, roll, heading }: Drive, slot: number): Setup | undefined {
  const first = detail(wreck.seed, 60 + slot, 1) < 0.5 ? -1 : 1,
    { eye: at, sides } = angles[angle]
  const floor = this.ground(this.subject.x, this.subject.z),
    base = Math.max(Number.isFinite(floor) ? floor + 0.55 : -Infinity, Math.min(this.subject.y, floor + 1.4))
  for (const far of wreck.blasts || wreck.fuse ? explosion.stands : sides)
    for (const side of [first, -first] as (-1 | 1)[]) {
      const setup: Setup = {
        angle,
        side,
        far,
        x: this.subject.x,
        y: base,
        z: this.subject.z,
        wayX: wreck.wayX,
        wayZ: wreck.wayZ,
        turn: 0,
      }
      // Of a car on its side it shows the wheels, and not the roof.
      setup.turn =
        angle === 'orbit'
          ? wreck.rest === 'side'
            ? heading + (Math.sign(roll) * Math.PI) / 2 - side * 0.8
            : Math.atan2(this.eye.z - this.subject.z, this.eye.x - this.subject.x) + side * 0.9
          : 4.5 + 0.34 * Math.min(26, speed)
      let open = true
      for (const later of angle === 'orbit' ? [0, 1, 2] : [0]) {
        at(setup, this.subject, later, this.trial)
        open &&= this.sees(this.trial)
      }
      if (!open) continue
      at(setup, this.subject, 0, this.trial)
      // A cut to almost the same picture looks like a fault.
      if (
        this.shot &&
        Math.abs(
          angleBetween(
            Math.atan2(this.eye.z - this.subject.z, this.eye.x - this.subject.x),
            Math.atan2(this.trial.z - this.subject.z, this.trial.x - this.subject.x),
          ),
        ) < turned &&
        Math.abs(this.trial.y - this.eye.y) < 3
      )
        continue
      return setup
    }
}

// Cut to another angle, drawn from those that fit and can see the car.
export function cut(this: CrashDirectorSession, drive: Drive) {
  const { cause = 'square', seed, live } = drive.wreck,
    slot = this.shots + 8 * this.since
  this.tried.length = 0
  let next: Setup | undefined
  if (this.wanted) {
    next = this.stage(this.wanted, drive, slot)
    this.forced = next && this.wanted
    this.wanted = undefined
  }
  while (!next && this.tried.length < angleIds.length) {
    let sum = 0
    const weigh = (id: AngleId) => {
      // What was hidden may do from the other side.
      if (this.tried.includes(id) || (id === this.last && this.blind <= hidden)) return 0
      const { fits, later } = angles[id]
      // From above, the smoke of a fire hides everything.
      const smoky = id === 'overhead' && (drive.wreck.blasts || drive.wreck.fuse) ? 0.15 : 1
      return smoky * (this.shots ? later * (id === 'orbit' && live ? 0.4 : 1) : (fits[cause] ?? 0))
    }
    for (const id of angleIds) sum += weigh(id)
    if (!sum) break
    let pick = detail(seed, 40 + slot, this.tried.length) * sum
    const id = angleIds.find(id => (pick -= weigh(id)) < 0) ?? angleIds[0]
    this.tried.push(id)
    next = this.stage(id, drive, slot)
  }
  this.beat = this.due = false
  if (!next) return false
  this.shot = next
  this.last = next.angle
  this.shots++
  this.age = this.blind = 0
  this.home = 0
  this.focus.set(this.subject.x, this.subject.y, this.subject.z)
  this.lens = 0
  return true
}

// Let go of the car. The camera goes back round it on the side that is open, or over it.
export function leave(this: CrashDirectorSession, chase: Vector3) {
  this.shot = undefined
  this.home = 1e-6
  this.left.radius = Math.hypot(this.eye.x - this.subject.x, this.eye.z - this.subject.z)
  this.left.height = this.eye.y - this.subject.y
  const start = Math.atan2(this.eye.z - this.subject.z, this.eye.x - this.subject.x),
    turn = angleBetween(start, Math.atan2(chase.z - this.subject.z, chase.x - this.subject.x))
  let best = Infinity,
    leaves = 0
  for (const [way, high] of [
    [turn, 0],
    [turn, 3],
    [turn - Math.sign(turn) * 2 * Math.PI, 0],
    [turn, 7],
  ]) {
    let shut = 0,
      under = 0
    this.left.angle = way
    this.left.high = high
    for (let i = 1; i < 6; i++) {
      this.travel(i / 6, chase, this.trial)
      if (this.buried(this.trial)) under++
      if (
        this.buried(this.trial) ||
        !clearView(this.scene, this.trial, this.subject.x, this.subject.y + 0.4, this.subject.z, this.subject.run)
      )
        shut++
    }
    if (shut >= best) continue
    best = shut
    leaves = under
    this.wayHome.angle = way
    this.wayHome.high = high
    if (!shut) break
  }
  Object.assign(this.left, this.wayHome)
  // Every way leads through the crown of a fallen tree, or it is already around the camera. Cut to the chase.
  if (leaves || this.buried(this.eye)) this.home = 1
}

// A point of the way home, round the car, that ends where the chase camera is by then.
export function travel(this: CrashDirectorSession, share: number, chase: Vector3, out: Point) {
  const end = Math.atan2(chase.z - this.subject.z, chase.x - this.subject.x),
    angle = end - (1 - share) * this.left.angle
  const radius = MathUtils.lerp(this.left.radius, Math.hypot(chase.x - this.subject.x, chase.z - this.subject.z), share)
  out.x = this.subject.x + radius * Math.cos(angle)
  out.z = this.subject.z + radius * Math.sin(angle)
  out.y = this.subject.y + MathUtils.lerp(this.left.height, chase.y - this.subject.y, share) + this.left.high * Math.sin(Math.PI * share)
  const floor = this.ground(out.x, out.z)
  if (Number.isFinite(floor)) out.y = Math.max(out.y, floor + 0.5)
}

// Find a place from which the driver is in plain sight, with the car behind him if it can be.
export function stageStar(this: CrashDirectorSession, cast: Cast, seed: number) {
  const { x, y, z, wayX, wayZ } = cast,
    low = this.sightOf(cast)
  const ahead = Math.atan2(wayZ, wayX),
    first = detail(seed, 66, this.star.scenes) < 0.5 ? -1 : 1
  for (const off of solo.ways)
    for (const far of solo.far)
      for (const side of [first, -first]) {
        const turn = ahead + side * off
        this.trial.x = x + far * Math.cos(turn)
        this.trial.z = z + far * Math.sin(turn)
        this.trial.y = Math.max(this.ground(this.trial.x, this.trial.z) || -Infinity, y - 1) + solo.high
        if (
          this.buried(this.trial) ||
          !clearView(this.scene, this.trial, x, low, z) ||
          !clearView(this.scene, this.trial, x + 1.5 * wayX, y + 0.3, z + 1.5 * wayZ) ||
          this.crosses(this.trial, x, z)
        )
          continue
        Object.assign(this.star, { on: true, age: 0, blind: 0, turn, far })
        return true
      }
  return false
}

// Whether the car stands between the camera and him, or around the camera.
export function crosses(this: CrashDirectorSession, at: Point, x: number, z: number) {
  const dx = x - at.x,
    dz = z - at.z,
    share = clamp(((this.subject.x - at.x) * dx + (this.subject.z - at.z) * dz) / (dx * dx + dz * dz))
  if (share < 0.75 && Math.hypot(at.x + share * dx - this.subject.x, at.z + share * dz - this.subject.z) < 1.9) return true
  // And the one who starts the race, if she is there.
  if (!this.bystander?.visible) return false
  const { x: px, z: pz } = this.bystander.position,
    along = clamp(((px - at.x) * dx + (pz - at.z) * dz) / (dx * dx + dz * dz))
  return along < 0.95 && Math.hypot(at.x + along * dx - px, at.z + along * dz - pz) < 0.3 + 0.5 * (1 - along)
}

// Where the camera stands from him now, in `trial`.
export function placeStar(this: CrashDirectorSession, seconds: number) {
  this.trial.x = this.focus.x + this.star.far * Math.cos(this.star.turn)
  this.trial.z = this.focus.z + this.star.far * Math.sin(this.star.turn)
  const floor = this.ground(this.trial.x, this.trial.z)
  const height = (Number.isFinite(floor) ? Math.max(floor, this.focus.y - 1.6) : this.focus.y - 1) + solo.high
  this.trial.y = this.star.age ? this.eye.y + (height - this.eye.y) * (1 - Math.exp(-seconds * 5)) : height
  if (Number.isFinite(floor)) this.trial.y = Math.max(this.trial.y, floor + 0.4)
}

// Follow him, at the pace of the game, from in front of him. Returns false when there is nothing more to see.
export function filmStar(
  this: CrashDirectorSession,
  camera: PerspectiveCamera,
  cast: Cast | undefined,
  drive: Drive,
  jolt: Jolt,
  seconds: number,
) {
  if (!cast || cast.scenes < this.star.scenes) this.star.scenes = cast?.scenes ?? 0
  if (cast && cast.scenes !== this.star.scenes) {
    // Without a clear view it tries again in a moment.
    if ((this.star.wait -= seconds) <= 0 && this.stageStar(cast, drive.wreck.seed)) {
      this.star.scenes = cast.scenes
      this.focus.set(cast.x, cast.y, cast.z)
    } else if (this.star.wait <= 0) this.star.wait = 0.12
  } else this.star.wait = 0
  if (!this.star.on) return false
  if (!cast) {
    this.star.on = false
    return false
  }
  const { x, y, z } = cast
  this.star.age += seconds
  this.star.turn += 0.035 * seconds
  this.focus.lerp(this.look.set(x, y, z), this.star.age ? 1 - Math.exp(-seconds * 16) : 1)
  this.placeStar(seconds)
  this.star.blind =
    clearView(this.scene, this.trial, x, this.sightOf(cast), z) && !this.crosses(this.trial, x, z) ? 0 : this.star.blind + seconds
  if (this.star.blind > solo.hidden) {
    if (!this.stageStar(cast, drive.wreck.seed)) {
      this.star.on = false
      return false
    }
    this.placeStar(seconds)
  }
  Object.assign(this.eye, this.trial)
  camera.position.set(this.eye.x, this.eye.y, this.eye.z)
  camera.lookAt(this.focus.x, this.focus.y + 0.12, this.focus.z)
  camera.updateMatrixWorld()
  return this.frameDriver(camera, jolt, seconds, x, y, z)
}

// Degrees that the lens needs to hold a point of the scene, from the axes of the camera.
export function reach(this: CrashDirectorSession, camera: PerspectiveCamera, x: number, y: number, z: number) {
  this.look.set(x, y, z).applyMatrix4(camera.matrixWorldInverse)
  return this.look.z > -0.5 ? 0 : Math.max(Math.abs(this.look.y), Math.abs(this.look.x) / camera.aspect) / -this.look.z
}

// Look at the last ticks and return the speed of the game for the next frame, 1 for normal. `seconds` are real ones.
export function onPace(this: CrashDirectorSession, { wreck, flight, verticalSpeed, pitch }: Drive, seconds: number, reduced: boolean) {
  if (wreck.crashes < this.crashes || wreck.blasts < this.blasts) this.reset()
  if (!this.enabled || reduced) {
    for (const one of this.dips) one.age = Infinity
    this.crashes = wreck.crashes
    this.blasts = wreck.blasts
    this.due = this.beat = false
    return (this.rate = 1)
  }
  this.observeCrash(wreck, flight, verticalSpeed)
  // A tail that goes up on a wall has its own top.
  const steep = wreck.live && flight.rears > 0 && Math.abs(pitch) > 0.6 ? Math.abs(pitch) : 0
  if (steep && this.tall && steep < this.tall - 0.01) {
    this.dip(0.6 * apex.hold, apex.depth * this.depth)
    this.beat = true
    this.tall = -1
  } else if (this.tall >= 0) this.tall = Math.max(this.tall, steep)
  // It comes down, and the next shot shows it.
  if (flight.slams !== this.slams) {
    this.beat ||= wreck.live && wreck.age > apex.after && flight.slam > 3
    this.slams = flight.slams
  }
  this.rate = 1
  for (const one of this.dips) {
    one.age += seconds
    const share = Math.min(smooth(one.age / ease.in), 1 - smooth((one.age - ease.in - one.hold) / ease.out))
    if (share > 0) this.rate = Math.min(this.rate, 1 - (1 - one.depth) * share)
  }
  return this.rate
}

// Take the camera from the chase, which has just placed it, and give it back. `jolt` is the shake of the chase camera.
export function onFilm(
  this: CrashDirectorSession,
  camera: PerspectiveCamera,
  drive: Drive,
  { centre, nose }: Star,
  jolt: Jolt,
  seconds: number,
  reduced: boolean,
  cast?: Cast,
) {
  const { wreck } = drive
  if (!this.enabled || reduced) {
    this.shot = undefined
    this.star.on = false
    this.home = 1
    return
  }
  if (!this.due && !this.shot && this.home === 1 && !cast && !this.star.on) return
  Object.assign(this.subject, { x: centre.x, y: centre.y, z: centre.z, noseX: nose.x, noseY: nose.y, noseZ: nose.z, speed: drive.speed })
  this.scene.obstacles = drive.obstacles
  this.scene.gone = drive.gone
  const down = wreck.felled ? drive.obstacles.get(wreck.obstacle) : undefined
  this.leafy = down?.crown ?? 0
  if (down && this.leafy)
    this.crown.forEach((leaf, i) => {
      const up = (0.4 + 0.18 * i) * down.top,
        along = up * Math.sin(felling.rests)
      leaf.x = down.ax + along * Math.cos(wreck.fellWay)
      leaf.y = down.base + up * Math.cos(felling.rests)
      leaf.z = down.az + along * Math.sin(wreck.fellWay)
    })
  return this.followDriver(camera, drive, centre, jolt, seconds, cast, wreck)
}
