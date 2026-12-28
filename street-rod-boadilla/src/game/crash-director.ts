import { Vector3, Quaternion, type PerspectiveCamera, MathUtils } from 'three'
import { type Setup, type AngleId, type Point, type Subject, angles, isPost } from './crash-shots.ts'
import { createObstacles } from './collision.ts'
import type { Cast } from './driver-show.ts'
import { buried, sees, stage, cut, leave, travel, stageStar, crosses, placeStar, filmStar, reach, onPace, onFilm } from './crash-camera.ts'
import type { Drive } from './course.ts'
import type { Wreck } from './wreck.ts'
import type { Flight } from './chassis.ts'

// A moment of slow motion, in real seconds: it eases in, holds and eases out.
type Dip = { age: number; hold: number; depth: number }

export const ease = { in: 0.06, out: 0.4 }

export const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t))

export const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value))

export const slowest = 0.2

// The impact holds longer the harder it is. The top of a tumble slows down a little once more.
const impact = { least: 0.5, most: 1.2, from: 28, to: 55 }

// seconds, and m/s
// An explosion slows the game down once more. The camera is there `ahead` of it, stands back, and shakes with it in full for a while.
export const explosion = { depth: 1.5, hold: 0.6, ahead: 0.7, waits: 3.4, linger: 4.6, quake: 1.6, stands: [1.6, 1.3, 1] } as const

export const apex = { depth: 1.6, hold: 0.35, after: 0.45, high: 0.7 }

// times the slowest, seconds, seconds and metres

// Real seconds: no shot is shorter than `least`, a long one gives way at the next beat or after `most`, `linger` shows how the wreck lies,
// `leave` a car that drives on, and the camera takes `back` to travel home.
const cuts = { least: 0.95, most: 2.4, linger: 3, leave: 0.35, back: 1.15, shots: 3 }

// A shot must look from another side than the last one, in radians.
export const turned = 0.5

// How long something may hide the car, and how much of the shake of the chase camera reaches a shot.
export const hidden = 0.12,
  shaken = 0.55

// Degrees. It widens to keep the car and what it hits in the picture.
const widest = 74

const away = 15.5,
  closest = 2.5

// metres

// The camera that films the driver by himself: metres and degrees, the ways from him that it tries, from where he is going, and the seconds
// for which something may hide him.
export const solo = { far: [5.6, 4.4, 7.4], high: 1.15, lens: 34, ways: [0.42, 0.85, 1.35, 2, 2.7], hidden: 0.3 } as const

export type Jolt = { slide: number; rise: number; roll: number; pan: number; tilt: number }

// Where the car is on the screen: its middle and its nose, as a unit vector.
export type Star = { centre: Vector3; nose: Vector3 }

type Way = { angle: number; radius: number; height: number; high: number }

export function createCrashDirector(...args: ConstructorParameters<typeof CrashDirectorSession>) {
  return new CrashDirectorSession(...args).api()
}

export class CrashDirectorSession {
  ground
  bystander
  dips: Dip[]
  enabled = true
  depth
  crashes = 0
  rising = false
  rate = 1
  beat = false
  due = false
  shot!: Setup | undefined
  last!: AngleId | undefined
  shots = 0
  blasts = 0
  quake = 0
  age = 0
  since = 0
  blind = 0
  lens = 60
  still = 0
  slams = 0
  tall = 0
  forced!: AngleId | undefined
  wanted!: AngleId | undefined
  home = 1
  eye: Point
  trial: Point
  focus
  aim
  look
  right
  view
  left: Way
  subject: Subject
  scene
  tried: AngleId[] = []
  crown
  star
  leafy = 0
  wayHome
  sightOf
  constructor(ground: (x: number, z: number) => number = () => 0, bystander?: { visible: boolean; position: Point }) {
    this.ground = ground
    this.bystander = bystander

    this.dips = Array.from({ length: 4 }, () => ({ age: Infinity, hold: 0, depth: 1 }))

    this.depth = slowest

    // Something worth a cut has happened since the last one, and the first shot of a crash is due.

    // The way home, 0 to 1, or 1 when the camera is at the chase.

    this.eye = { x: 0, y: 0, z: 0 }
    this.trial = { x: 0, y: 0, z: 0 }
    this.focus = new Vector3()
    this.aim = new Vector3()
    this.look = new Vector3()
    this.right = new Vector3()
    this.view = new Quaternion()
    this.left = { angle: 0, radius: 0, height: 0, high: 0 }
    this.subject = {
      x: 0,
      y: 0,
      z: 0,
      noseX: 1,
      noseY: 0,
      noseZ: 0,
      speed: 0,
      struck: false,
      post: false,
      gave: false,
      hitX: 0,
      hitZ: 0,
      run: 0,
    }
    this.scene = { obstacles: createObstacles(), gone: [] as readonly number[], ground }

    this.crown = Array.from({ length: 4 }, () => ({ x: 0, y: 0, z: 0 }))
    // The scene of the driver that is on the screen, how far it has got, and where the camera stands from him.
    this.star = { scenes: 0, wait: 0, on: false, age: 0, blind: 0, turn: 0, far: 0, high: 0 }

    this.wayHome = { angle: 0, high: 0 }
    // The height at which one has to see him: his legs too, once he stands.
    this.sightOf = ({ x, y, z }: Cast) => (y - ground(x, z) > 0.8 ? y - 0.3 : y + 0.3)
  }
  // metres, the radius of the crown of a tree that comes down across the car, or 0

  dip = (hold: number, to: number) => {
    // The one that has finished, or the one that is nearest to its end.
    const free = this.dips.reduce((oldest, one) => (one.age - one.hold > oldest.age - oldest.hold ? one : oldest))
    Object.assign(free, { age: 0, hold, depth: Math.min(1, to) })
  }

  reset = () => {
    for (const one of this.dips) one.age = Infinity
    this.crashes = this.shots = this.blasts = this.quake = this.age = this.since = this.blind = this.still = 0
    this.rising = this.beat = this.due = this.star.on = false
    this.star.scenes = 0
    this.shot = this.last = this.forced = undefined
    this.home = this.rate = 1
  }
  buried = buried.bind(this)

  sees = sees.bind(this)

  stage = stage.bind(this)

  cut = cut.bind(this)

  leave = leave.bind(this)

  travel = travel.bind(this)

  stageStar = stageStar.bind(this)

  crosses = crosses.bind(this)

  placeStar = placeStar.bind(this)

  filmStar = filmStar.bind(this)

  reach = reach.bind(this)

  onPace = onPace.bind(this)

  onFilm = onFilm.bind(this)

  api() {
    const owner = this
    return {
      reset: owner.reset,
      get rate() {
        return owner.rate
      },
      // The angle on the screen, or nothing while the chase camera has it.
      get angle() {
        return owner.star.on ? 'driver' : owner.shot?.angle
      },
      get returning() {
        return owner.home > 0 && owner.home < 1
      },
      set enabled(on: boolean) {
        owner.enabled = on
      },
      // The share of its speed at which the action runs while it is slowest.
      set depth(value: number) {
        owner.depth = value
      },
      // Open the next crash with this angle, if it has a clear view.
      set plan(angle: AngleId | undefined) {
        owner.wanted = angle
      },
      pace: this.onPace,
      film: this.onFilm,
    }
  }

  frameSubject(camera: PerspectiveCamera, jolt: Jolt, seconds: number) {
    const { x, y, z, hitX, hitZ } = this.subject
    Object.assign(this.eye, this.trial)
    // The eye follows the car with a little lag, and leans to what it hits while both are close.
    const lag = 1 - Math.exp(-seconds * 24)
    this.focus.lerp(this.look.set(x, y, z), this.age ? lag : 1)
    const near = this.subject.struck && this.shots === 1 ? clamp(2 - Math.hypot(hitX - x, hitZ - z) / 5) : 0
    this.aim.set(
      this.focus.x + 0.3 * near * (hitX - this.focus.x),
      this.focus.y + 0.1 + 0.25 * near,
      this.focus.z + 0.3 * near * (hitZ - this.focus.z),
    )
    camera.position.set(this.eye.x, this.eye.y, this.eye.z)
    camera.lookAt(this.aim)
    camera.updateMatrixWorld()
    let need = Math.max(
      this.reach(camera, x + 2.2 * this.subject.noseX, y + 0.5 + 2.2 * this.subject.noseY, z + 2.2 * this.subject.noseZ),
      this.reach(camera, x - 2.2 * this.subject.noseX, y + 0.5 - 2.2 * this.subject.noseY, z - 2.2 * this.subject.noseZ),
      this.reach(camera, x, y - 0.8, z),
    )
    if (near > 0.3) need = Math.max(need, this.reach(camera, hitX, y + 0.6, hitZ))
    const open = Math.min(widest, Math.max(angles[this.shot!.angle].lens, 2 * MathUtils.RAD2DEG * Math.atan(1.18 * need)))
    this.lens = this.lens ? MathUtils.damp(this.lens, open, open > this.lens ? 14 : 2.5, seconds) : open
    zoom(camera, this.lens)
    // The shake of the blow reaches this camera too.
    const k = this.quake > 0 ? 1 : shaken * Math.min(1, camera.position.distanceTo(this.focus) / 6)
    this.right.setFromMatrixColumn(camera.matrixWorld, 0)
    camera.position.addScaledVector(this.right, k * jolt.slide)
    camera.position.y += k * Math.max(-0.2, jolt.rise)
    camera.rotateY(k * jolt.pan)
    camera.rotateX(k * jolt.tilt)
    camera.rotateZ(k * jolt.roll)
  }

  restoreView(camera: PerspectiveCamera, drive: Drive, centre: Vector3, jolt: Jolt, seconds: number) {
    if (this.shot) {
      angles[this.shot.angle].eye(this.shot, this.subject, this.age, this.trial)
      const floor = this.ground(this.trial.x, this.trial.z)
      if (Number.isFinite(floor)) this.trial.y = Math.max(this.trial.y, floor + 0.34)
      // The car must not run over the camera.
      this.blind =
        Math.hypot(this.trial.x - centre.x, this.trial.y - centre.y, this.trial.z - centre.z) < closest
          ? Infinity
          : this.sees(this.trial)
            ? 0
            : this.blind + seconds
      if (this.blind > hidden) {
        // Something came between. Look from elsewhere, or go home.
        Object.assign(this.eye, this.trial)
        this.since++
        if (!this.cut(drive)) this.leave(camera.position)
        else angles[this.shot.angle].eye(this.shot, this.subject, 0, this.trial)
      }
    }
    if (this.shot) {
      this.frameSubject(camera, jolt, seconds)
      return
    }
    if (this.home >= 1) return
    this.home = Math.min(1, this.home + seconds / cuts.back)
    if (this.home === 1) return
    // The chase has its own pose for this frame. Come to it, turning the view and the lens at the same pace.
    const share = smooth(this.home),
      wide = camera.fov
    const back = this.right.copy(camera.position),
      ahead = this.look.set(0, 0, -1).applyQuaternion(camera.quaternion)
    const distance = Math.max(2, back.distanceTo(centre))
    this.aim
      .copy(back)
      .addScaledVector(ahead, distance)
      .lerp(centre, 1 - share)
    this.travel(share, back, this.eye)
    const kept = this.view.copy(camera.quaternion)
    camera.position.set(this.eye.x, this.eye.y, this.eye.z)
    camera.lookAt(this.aim)
    // The last of the way takes over the exact view of the chase, with its tilt.
    camera.quaternion.slerp(kept, share ** 3)
    zoom(camera, MathUtils.lerp(this.lens, wide, share))
  }

  followDriver(
    camera: PerspectiveCamera,
    drive: Drive,
    centre: Vector3,
    jolt: Jolt,
    seconds: number,
    cast: Cast | undefined,
    wreck: Wreck,
  ) {
    // The driver has the picture as long as he does something in it.
    const filmed = this.star.on
    if (this.filmStar(camera, cast, drive, jolt, seconds)) {
      this.quake = Math.max(0, this.quake - seconds)
      this.shot = undefined
      this.beat = this.due = false
      this.home = 0
      return
    }
    if (filmed) this.leave(camera.position)
    if (!this.due && !this.shot && this.home === 1) return
    if (this.due) {
      const against = wreck.obstacle ? drive.obstacles.get(wreck.obstacle) : undefined
      Object.assign(this.subject, {
        struck: against !== undefined,
        post: against !== undefined && isPost(against.kind),
        gave: drive.gone.includes(wreck.obstacle),
        hitX: wreck.x,
        hitZ: wreck.z,
        run: against?.run ?? 0,
      })
      if (!this.shot) Object.assign(this.eye, { x: camera.position.x, y: camera.position.y, z: camera.position.z })
      this.cut(drive)
    }
    this.quake = Math.max(0, this.quake - seconds)
    if (this.shot) {
      this.age += seconds
      this.still = wreck.live ? 0 : this.still + seconds
      const over =
          wreck.fuse && wreck.fuse < explosion.waits ? Infinity : this.blasts ? explosion.linger : wreck.rest ? cuts.linger : cuts.leave,
        cutting = this.shots < cuts.shots && !this.forced
      if (this.still > over && this.age > cuts.least) this.leave(camera.position)
      // It has gone past a camera that stays behind.
      else if (this.age > 0.5 && Math.hypot(this.eye.x - centre.x, this.eye.z - centre.z) > away) {
        if (!this.cut(drive)) this.leave(camera.position)
      } else if (cutting && wreck.live && this.age > cuts.least && (this.beat || this.age > cuts.most)) this.cut(drive)
      // The wreck lies still. One more look at it.
      else if (cutting && wreck.rest && this.still < 1.6 && this.age > cuts.least && this.last !== 'orbit') this.cut(drive)
    }
    return this.restoreView(camera, drive, centre, jolt, seconds)
  }

  observeCrash(wreck: Wreck, flight: Flight, verticalSpeed: number) {
    if (wreck.crashes > this.crashes) {
      this.crashes = wreck.crashes
      this.due = true
      this.shots = this.since = this.still = 0
      this.slams = flight.slams
      this.tall = 0
      const hard = clamp((wreck.force - impact.from) / (impact.to - impact.from))
      // What starts without a blow has less to show at first.
      this.dip(
        wreck.cause === 'rolled' || wreck.cause === 'lostWheel' ? impact.least : impact.least + (impact.most - impact.least) * hard,
        this.depth,
      )
    }
    // Somebody knows that it is about to go, and has set up a camera.
    if (wreck.fuse && wreck.fuse < explosion.ahead && !this.shot) this.due = true
    if (wreck.blasts > this.blasts) {
      this.blasts = wreck.blasts
      this.dip(explosion.hold, explosion.depth * this.depth)
      this.beat = true
      this.due ||= !this.shot
      this.shots = Math.min(this.shots, 1)
      this.still = 0
      this.slams = flight.slams
      this.quake = explosion.quake
    }
    const up = wreck.live && flight.flying && verticalSpeed > 0.5
    if (this.rising && !up && wreck.live && wreck.age > apex.after && flight.altitude > apex.high) {
      this.dip(apex.hold, apex.depth * this.depth)
      this.beat = true
    }
    this.rising = up
  }

  frameDriver(camera: PerspectiveCamera, jolt: Jolt, seconds: number, x: number, y: number, z: number) {
    // Wide enough for the car behind him, as long as it is near.
    const near = clamp(1.9 - Math.hypot(this.subject.x - x, this.subject.z - z) / 5)
    const need = Math.max(
      this.reach(camera, x, y + 1.15, z),
      this.reach(camera, x, y - 1.05, z),
      near * this.reach(camera, this.subject.x, this.subject.y + 0.5, this.subject.z),
    )
    const open = clamp(2 * MathUtils.RAD2DEG * Math.atan(1.12 * need), solo.lens, 58)
    this.lens = this.star.age ? MathUtils.damp(this.lens, open, open > this.lens ? 9 : 2.5, seconds) : open
    zoom(camera, this.lens)
    const k = this.quake > 0 ? 1 : 0.3
    this.right.setFromMatrixColumn(camera.matrixWorld, 0)
    camera.position.addScaledVector(this.right, k * jolt.slide)
    camera.position.y += k * Math.max(-0.2, jolt.rise)
    camera.rotateY(k * jolt.pan)
    camera.rotateX(k * jolt.tilt)
    camera.rotateZ(k * jolt.roll)
    return true
  }
}

export type CrashDirector = ReturnType<typeof createCrashDirector>

function zoom(camera: PerspectiveCamera, fov: number) {
  if (camera.fov === fov) return
  camera.fov = fov
  camera.updateProjectionMatrix()
}
