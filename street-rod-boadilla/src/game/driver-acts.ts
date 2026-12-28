import * as THREE from 'three'
import type { poses, Body } from './driver-body.ts'
import type { Drive } from './course.ts'
import { type DriverEventId, driverEvents } from './driver-events.ts'
import {
  choose,
  keepClear,
  dust,
  stars,
  drag,
  windmill,
  aim,
  thrown,
  dive,
  kickAbout,
  shed,
  clamber,
  launch,
  tumble,
  level,
  onSeat,
} from './driver-motion.ts'
import {
  onDaze,
  onStaySitting,
  onRunClear,
  onWalkAway,
  onBackForHelmet,
  onCaughtByBlast,
  onGetUp,
  onStepOut,
  onClimbOut,
  onCrawlOut,
  onTailgateOut,
  onHandsOnHelmet,
  onKick,
  onSitOnKerb,
  onThrowHelmet,
  onWave,
} from './driver-reactions.ts'
import {
  upright,
  reel,
  placeOf,
  along,
  lookOut,
  fromAside,
  walk,
  chooseWay,
  run,
  pant,
  face,
  settleDown,
  nearestKerb,
  begin,
  wear,
  takeOff,
  hurl,
  carryShell,
  tint,
  fume,
  touchHelmet,
} from './driver-gestures.ts'
import { rush } from './pilot.ts'
import { hopAway, cough, reactToBlast, planMovement, prepareMovement } from './driver-escape.ts'
import type { Kerb } from '../editor/corridor-profile.ts'
import type { Particles } from './particles.ts'
import type { DriverSound } from './driver-show.ts'

export const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value))

export const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t))

export const circle = 2 * Math.PI

// The flight out of the car: seconds until he is through the window, the speeds in m/s, the radians that he has turned over when he comes
// down on his shoulders, and the ones at which he sits.
export const throwing = {
  out: 0.12,
  ahead: [5.8, 8],
  side: [4.6, 6],
  up: [4.6, 3.4],
  shoulders: 3.65,
  sits: 2 * circle - 0.3,
  rolls: 3.6,
  slides: 6.5,
} as const

// Where his hips go through a window, in the space of the car.
export const windows = { ahead: [0, 1.02, -1.15], side: [1.2, 1, 0.45] } as const

// Half of the car on the map, in metres, with the room that he keeps.
export const berth = { long: 2.5, wide: 1.4 }

// Along a line of places, each with the way he faces and the pose he has there.
export type Key = { at: number; x: number; y: number; z: number; out?: number; pose: typeof poses.stand; pitch?: number; turn?: number }

export function createActs(...args: ConstructorParameters<typeof ActsSession>) {
  return new ActsSession(...args).api()
}

export class ActsSession {
  body
  car
  scene
  view
  kerbs
  particles
  sound
  random
  at
  velocity
  rig
  spot = new THREE.Vector3()
  start = new THREE.Vector3()
  way!: { x: number; z: number }
  act = -1
  age = 0
  seed = 0
  down = 0
  lying = 0
  owed = 0
  rubs = 0
  turned = 0
  seconds = 0
  pace = 0
  stage = 0
  scenes = 0
  over = false
  soot = 0
  smokes = 0
  fumes = 0
  nest!: { x: number; z: number; top: number } | undefined
  nested = false
  leaves = 0
  footing = 0
  chance!: (slot: number) => number
  between!: (range: readonly [number, number] | readonly number[], share: number) => number
  spread!: (reach: number) => number
  room!: (drive: Drive, x: number, z: number, y?: number) => number
  turns!: number[]
  twinkle = 0
  acts!: Record<DriverEventId, (drive: Drive) => void>
  last = new THREE.Vector3()
  next = new THREE.Vector3()
  outward = new THREE.Vector3()
  faceCar!: ({ point }: Drive) => void
  target = new THREE.Vector3()
  steps!: readonly Key[]
  climbs!: readonly Key[]
  crawls!: readonly Key[]
  tails!: readonly Key[]
  bones
  helmet
  home
  shell
  shellRadius = 0.17
  soles
  material
  constructor({ body, car, scene, view, kerbs, particles, sound, random = Math.random }: ActDependencies) {
    const owner = this
    this.body = body
    this.car = car
    this.scene = scene
    this.view = view
    this.kerbs = kerbs
    this.particles = particles
    this.sound = sound
    this.random = random

    const { at, velocity, rig } = body
    this.at = at
    this.velocity = velocity
    this.rig = rig
    this.prepareMovement(random, owner)

    // The helmet leaves the figure as a joint of its own, so it costs no draw call.
    const { bones } = body.figure
    this.bones = bones
    const { helmet } = this.bones
    this.helmet = helmet
    this.home = this.helmet.position.clone()
    this.shell = {
      at: new THREE.Vector3(),
      velocity: new THREE.Vector3(),
      turn: new THREE.Quaternion(),
      spin: new THREE.Quaternion(),
      axis: new THREE.Vector3(1, 0, 0),
      rate: 0,
      state: 'worn' as 'worn' | 'held' | 'loose',
    }

    this.soles = ['footL', 'footR'] as const

    const { material } = body.figure.mesh
    this.material = material
  }
  choose = choose.bind(this)

  keepClear = keepClear.bind(this)

  dust = dust.bind(this)

  stars = stars.bind(this)

  drag = drag.bind(this)

  windmill = windmill.bind(this)

  aim = aim.bind(this)

  thrown = thrown.bind(this)

  dive = dive.bind(this)

  kickAbout = kickAbout.bind(this)

  shed = shed.bind(this)

  clamber = clamber.bind(this)

  launch = launch.bind(this)

  tumble = tumble.bind(this)

  level = level.bind(this)

  onSeat = onSeat.bind(this)

  onDaze = onDaze.bind(this)

  onStaySitting = onStaySitting.bind(this)

  onRunClear = onRunClear.bind(this)

  onWalkAway = onWalkAway.bind(this)

  onBackForHelmet = onBackForHelmet.bind(this)

  onCaughtByBlast = onCaughtByBlast.bind(this)

  onGetUp = onGetUp.bind(this)

  onStepOut = onStepOut.bind(this)

  onClimbOut = onClimbOut.bind(this)

  onCrawlOut = onCrawlOut.bind(this)

  onTailgateOut = onTailgateOut.bind(this)

  onHandsOnHelmet = onHandsOnHelmet.bind(this)

  onKick = onKick.bind(this)

  onSitOnKerb = onSitOnKerb.bind(this)

  onThrowHelmet = onThrowHelmet.bind(this)

  onWave = onWave.bind(this)

  upright = upright.bind(this)

  reel = reel.bind(this)

  placeOf = placeOf.bind(this)

  along = along.bind(this)

  lookOut = lookOut.bind(this)

  fromAside = fromAside.bind(this)

  walk = walk.bind(this)

  chooseWay = chooseWay.bind(this)

  run = run.bind(this)

  pant = pant.bind(this)

  face = face.bind(this)

  settleDown = settleDown.bind(this)

  nearestKerb = nearestKerb.bind(this)

  begin = begin.bind(this)

  wear = wear.bind(this)

  takeOff = takeOff.bind(this)

  hurl = hurl.bind(this)

  carryShell = carryShell.bind(this)

  tint = tint.bind(this)

  fume = fume.bind(this)

  touchHelmet = touchHelmet.bind(this)

  onReset = () => {
    this.act = -1
    this.over = this.nested = false
    this.nest = undefined
    this.soot = this.smokes = this.leaves = 0
    this.tint()
    this.wear()
  }

  // One frame of what he does now.
  onPlay = (drive: Drive, dt: number) => {
    this.seconds = dt
    const { pilot } = drive
    if (pilot.event !== this.act) {
      this.act = pilot.event
      this.age = 0
      this.over = false
      this.seed = pilot.seed
      if (this.body.figure.group.parent !== this.scene) this.body.leaveSeat(this.scene)
    } else this.age += dt * (pilot.hurry && driverEvents[this.act].out ? rush : 1)
    const { id } = driverEvents[this.act]
    this.acts[id](drive)
    this.body.hands(dt)
    this.carryShell()
    this.tint()
    if (this.smokes > 0) this.fume()
    // They fall off him wherever he goes.
    if (this.leaves > 0 && !this.nested && driverEvents[this.act].group !== 'throw') {
      this.leaves -= dt
      if (this.random() < 14 * dt * Math.min(1, this.leaves / 2)) this.shed(1, 0.25)
    }
  }

  api() {
    const owner = this
    return {
      way: owner.way,
      get scenes() {
        return owner.scenes
      },
      // Nothing new comes from here on.
      get over() {
        return owner.over
      },
      reset: this.onReset,
      play: this.onPlay,
    }
  }
  hopAway = hopAway.bind(this)

  cough = cough.bind(this)

  reactToBlast = reactToBlast.bind(this)

  planMovement = planMovement.bind(this)

  prepareMovement = prepareMovement.bind(this)
}

type ActDependencies = {
  body: Body
  car: THREE.Object3D
  scene: THREE.Object3D
  view: THREE.Vector3
  kerbs: readonly Kerb[]
  particles: Pick<Particles, 'emit'>
  sound: DriverSound
  random?: () => number
}
