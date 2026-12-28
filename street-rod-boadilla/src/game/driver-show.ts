// Shows the driver of the car. Presentation only: it reads the drive and never writes it.
import * as THREE from 'three'
import { cockpit } from '../rally-car.ts'
import { pieceIndex, type Piece } from '../car-parts.ts'
import { driver } from '../characters/driver.ts'
import type { Kerb } from '../editor/corridor-profile.ts'
import { buildFigure } from '../characters/figure.ts'
import type { Drive } from './course.ts'
import { createActs } from './driver-acts.ts'
import { createBody, poses } from './driver-body.ts'
import type { FallShadows } from './fall-shadows.ts'
import type { Particles } from './particles.ts'
import type { drivingSound } from './sound.ts'

export type DriverSound = Pick<ReturnType<typeof drivingSound>, 'thud' | 'knock' | 'brush' | 'clang'>
export type DrivenCar = { group: THREE.Object3D; skin: { poses: THREE.Matrix4[] } }

const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value))
// The car is small next to the people of this world, so he sits in it a little smaller.
export function seatFigure(group: THREE.Group) {
  group.position.set(...cockpit.hips)
  group.rotation.set(0, Math.PI, 0)
  group.scale.setScalar(0.87)
}
// Radians that the steering wheel turns for each one of the front wheels, and the places of his hands on it from the top.
const rack = 2.7,
  grips = 1.25
// How his body answers a push: a spring per s², its damping per s, and the furthest that he goes, in radians.
const belt = { stiff: 95, damp: 8.5, ahead: 0.62, back: 0.2, side: 0.5 }

// Where he is while he is on the screen by himself. `way` is where he is thrown or goes, as a unit vector, and the camera cuts to him when `scenes` changes.
export type Cast = { x: number; y: number; z: number; wayX: number; wayZ: number; scenes: number; busy: boolean }

export function createDriver(...args: ConstructorParameters<typeof DriverSession>) {
  return new DriverSession(...args).api()
}

class DriverSession {
  car
  scene
  shadows
  figure
  body
  rig
  group
  frame
  acts
  cast: Cast
  wheelX!: -0.36
  wheelY!: 0.945
  wheelZ!: 0.02
  radius!: 0.15
  tilt!: number
  axis!: THREE.Vector3
  step!: THREE.Matrix4
  hand = new THREE.Vector3()
  pole = new THREE.Vector3()
  down = new THREE.Vector3()
  turn = new THREE.Quaternion()
  lean!: { ahead: number; side: number; aheadRate: number; sideRate: number }
  before = 0
  contacts = 0
  slams = 0
  push = 0
  steer = 0
  hidden = false
  constructor({
    car,
    scene,
    ground,
    view,
    kerbs,
    particles,
    shadows,
    sound,
    costume = driver,
  }: {
    car: DrivenCar
    scene: THREE.Object3D
    ground(x: number, z: number): number
    view: THREE.Vector3 // where the camera is
    kerbs: readonly Kerb[]
    particles: Pick<Particles, 'emit'>
    shadows: Pick<FallShadows, 'cast'>
    sound: DriverSound
    costume?: typeof driver
  }) {
    this.car = car
    this.scene = scene
    this.shadows = shadows

    this.figure = buildFigure(costume)
    this.body = createBody(this.figure, ground)
    const { rig } = this.body
    this.rig = rig
    const { group } = this.figure
    this.group = group
    // The driver can leave the car. His stunts still need its moving coordinate frame.
    this.frame = new THREE.Group()
    this.acts = createActs({ body: this.body, car: this.frame, scene, view, kerbs, particles, sound })
    this.cast = { x: 0, y: 0, z: 0, wayX: 1, wayZ: 0, scenes: 0, busy: false }
    car.group.add(this.frame, this.group)
    this.prepareDriver()
  }

  sit = () => {
    if (this.frame.parent !== this.car.group) this.car.group.add(this.frame)
    if (this.group.parent !== this.car.group) this.car.group.add(this.group)
    seatFigure(this.group)
  }

  // Back at the wheel, as if nothing had happened.
  comeBack = () => {
    this.cast.busy = false
    this.acts.reset()
    this.figure.setFace('helmet')
    this.sit()
  }

  reset = () => {
    Object.assign(this.lean, { ahead: 0, side: 0, aheadRate: 0, sideRate: 0 })
    this.before = this.contacts = this.slams = this.push = this.steer = 0
    this.comeBack()
  }

  // Held by his belt he sways against every push, and a blow throws him about. Without the glass there is less to hold on to.
  sway = (drive: Drive, seconds: number) => {
    const { harm, flight } = drive,
      loose = harm.panes.some(({ burst }) => burst) ? 1.45 : 1
    // What he weighs in the car, whichever way up it is.
    this.down.set(0, -1, 0).applyQuaternion(this.turn.copy(this.car.group.quaternion).invert())
    const pushed = clamp((drive.forwardSpeed - this.before) / seconds, -22, 22)
    this.before = drive.forwardSpeed
    this.push += (pushed - this.push) * (1 - Math.exp(-seconds / 0.07))
    const across = flight.flying ? 0 : clamp(drive.yawRate * drive.forwardSpeed, -16, 16)
    const ahead = -0.011 * this.push * loose + 0.16 * -this.down.z,
      side = -0.0125 * across * loose + 0.3 * this.down.x
    for (let left = Math.min(seconds, 0.1); left > 1e-6; left -= 0.01) {
      const dt = Math.min(0.01, left)
      this.lean.aheadRate += (belt.stiff * (ahead - this.lean.ahead) - belt.damp * this.lean.aheadRate) * dt
      this.lean.sideRate += (belt.stiff * (side - this.lean.side) - belt.damp * this.lean.sideRate) * dt
      this.lean.ahead = clamp(this.lean.ahead + this.lean.aheadRate * dt, -belt.back, belt.ahead * (loose > 1 ? 1.25 : 1))
      this.lean.side = clamp(this.lean.side + this.lean.sideRate * dt, -belt.side, belt.side)
    }
  }

  hold = (steering: number) => {
    const wheel = this.car.skin.poses[pieceIndex['steeringWheel' as Piece]]
    wheel
      .makeTranslation(this.wheelX, this.wheelY, this.wheelZ)
      .multiply(this.step.makeRotationAxis(this.axis, steering * rack))
      .multiply(this.step.makeTranslation(-this.wheelX, -this.wheelY, -this.wheelZ))
    for (const side of [-1, 1] as const) {
      const angle = side * grips - clamp(steering * rack, -1.7, 1.7),
        up = this.radius * Math.cos(angle),
        right = this.radius * Math.sin(angle)
      // The wrist stays behind the rim, on the side of the driver.
      this.hand.set(
        this.wheelX + right + side * 0.02,
        this.wheelY + up * Math.sin(this.tilt) - 0.03,
        this.wheelZ - up * Math.cos(this.tilt) + 0.1,
      )
      this.pole.set(side * 0.75, -1, 0.35).transformDirection(this.car.group.matrixWorld)
      this.rig.reach(side < 0 ? 'armL' : 'armR', this.car.group.localToWorld(this.hand), this.pole)
    }
  }

  ride = (drive: Drive, seconds: number) => {
    if (seconds > 0) this.sway(drive, seconds)
    this.steer = drive.steering
    const { ahead, side } = this.lean,
      { roofLeft, roofRight } = drive.harm
    this.rig.pose(poses.seat)
    this.rig.turn('hips', 0.25 * ahead, 0, 0.2 * side)
    this.rig.turn('spine', 0.35 * ahead, 0, 0.25 * side)
    this.rig.turn('chest', 0.3 * ahead, 0.1 * this.steer, 0.25 * side)
    // The head goes further than the trunk, and looks where the car is going.
    this.rig.turn('neck', 0.5 * ahead + 1.6 * roofLeft + 1.6 * roofRight, 0.25 * this.steer, 0.35 * side)
    this.rig.turn('head', 0.5 * ahead, 0.45 * this.steer, 0.4 * side)
    this.rig.write()
    this.hold(this.steer)
  }

  // Once per tick. A blow throws him towards what the car struck.
  onObserve = (drive: Drive) => {
    if (drive.contactCount < this.contacts) this.reset()
    if (drive.contactCount !== this.contacts) {
      for (const { serial, tier, closing, normalAhead, normalRight } of drive.contacts) {
        if (serial <= this.contacts || tier === 'tap') continue
        const force = Math.min(9, 0.42 * closing) * (tier === 'scrape' ? 0.4 : 1)
        this.lean.aheadRate += force * normalAhead
        this.lean.sideRate += 0.9 * force * normalRight
      }
      this.contacts = drive.contactCount
    }
    if (drive.flight.slams !== this.slams) {
      const { slam, slamX, slamZ } = drive.flight
      this.slams = drive.flight.slams
      this.lean.sideRate += clamp(0.7 * slam, 0, 5) * Math.sign(slamX)
      this.lean.aheadRate += clamp(0.5 * slam, 0, 4) * (slamZ < 0 ? 1 : -1)
    }
  }

  onRender = (drive: Drive, seconds: number) => {
    const { pilot } = drive
    this.group.visible = !this.hidden
    if (pilot.aboard) {
      if (this.group.parent !== this.car.group) this.comeBack()
      return this.ride(drive, seconds)
    }
    if (this.group.parent !== this.scene) {
      // His hands let go of the wheel.
      this.car.group.updateMatrixWorld(true)
      this.ride(drive, 0)
    }
    this.acts.play(drive, seconds)
    const { x, y, z } = this.body.at
    this.cast.x = x
    this.cast.y = y
    this.cast.z = z
    this.cast.wayX = this.acts.way.x
    this.cast.wayZ = this.acts.way.z
    this.cast.scenes = this.acts.scenes
    this.cast.busy = !this.acts.over
    if (!this.hidden)
      this.shadows.cast(x, y - 0.75 * this.body.planted, z, Math.PI / 2 - this.body.yaw, 0.42 + 0.2 * (1 - this.body.planted), 0.34)
  }

  onDispose = () => {
    this.frame.removeFromParent()
    this.figure.dispose()
  }

  api() {
    const owner = this
    return {
      group: owner.group,
      figure: owner.figure,
      body: owner.body,
      reset: owner.reset,
      // The lab can take him out of the picture.
      set hidden(on: boolean) {
        owner.hidden = on
      },
      observe: this.onObserve,
      // Where the camera finds him outside the car, or nothing.
      get cast() {
        return owner.cast.busy && !owner.hidden ? owner.cast : undefined
      },
      render: this.onRender,
      dispose: this.onDispose,
    }
  }

  prepareDriver() {
    const {
      at: [wheelX, wheelY, wheelZ],
      radius,
      tilt,
    } = cockpit.wheel
    this.wheelX = wheelX
    this.wheelY = wheelY
    this.wheelZ = wheelZ
    this.radius = radius
    this.tilt = tilt
    this.axis = new THREE.Vector3(0, Math.cos(this.tilt), Math.sin(this.tilt))
    this.step = new THREE.Matrix4()

    // How far he leans ahead and to the right, in radians, and how fast that changes.
    this.lean = { ahead: 0, side: 0, aheadRate: 0, sideRate: 0 }

    this.reset()
  }
}
export type DriverShow = ReturnType<typeof createDriver>
