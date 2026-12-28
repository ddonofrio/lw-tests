import { startCountdown } from '../engine/staging.ts'
import { createSuspension } from '../suspension.ts'
import { tickSeconds } from '../clock.ts'
import type { Drive } from '../course.ts'
import { drivingPose } from '../multiplayer.ts'
import { capturePose, type createDrivingCar } from '../vehicle.ts'
import { collideRivals, placeOnGrid, type RivalPose } from '../multiplayer-physics.ts'
import { signalSeconds } from '../starter.ts'
import { createSession, type SessionWorld } from '../engine/session.ts'
import { packDriver } from './pack-driver.ts'
import { packModel } from './pack-model.ts'
import { wrap, type Route } from './route.ts'
import type { Track } from '../../track.ts'

export type PredictionWorld = SessionWorld & { track: Track; route: Route }
type State = RivalPose & Pick<Drive, 'gear' | 'rpm' | 'checkpoint' | 'yawRate' | 'forwardSpeed' | 'shiftTime' | 'activeTime'>

// Keep a local driver running at the physics rate between server corrections.
// Only the server decides a finish, failure, checkpoint deadline or recovery.
export function predictDriver(...args: ConstructorParameters<typeof PredictDriverSession>) {
  return new PredictDriverSession(...args).api()
}

class PredictDriverSession {
  world
  id
  index
  model
  local
  stamp
  pending!: State | undefined
  correcting = false
  recovering = false
  history: (RivalPose & { time: number })[] = []
  previous
  x
  z
  heading
  constructor(world: PredictionWorld, track: string, id: string, index: number, count: number, seats = count + 1) {
    this.world = world
    this.id = id
    this.index = index

    this.model = packModel(track, count, seats)
    this.local = this.start()
    this.stamp = -Infinity

    // Compare the packet with the tick it describes, even if it arrived half a
    // second late. Projecting it straight ahead would cut every bend.

    this.previous = capturePose(this.local.drive)
    this.x = spring()
    this.z = spring()
    this.heading = spring()
  }

  start = () => {
    const session = createSession(this.world, this.index + 1, 'mini')
    const drive = session.drive
    placeOnGrid(drive, this.world.course, this.index)
    startCountdown(drive, signalSeconds)
    return { session, drive, controls: packDriver(this.world.track, this.world.route, drive, this.model, this.index) }
  }

  reconcile = (time: number) => {
    if (!this.pending || this.pending.activeTime > time + tickSeconds / 2) return
    const state = this.pending
    this.pending = undefined
    const { drive } = this.local
    const then = this.history.at(-1 - Math.round((time - state.activeTime) / tickSeconds))
    const past = then && Math.abs(then.time - state.activeTime) < tickSeconds ? then : undefined
    const latency = Math.min(0.18, Math.max(0, time - state.activeTime))
    const age = past ? 0 : latency
    const dx = state.x + age * state.vx - (past?.x ?? drive.point[0])
    const dz = state.z + age * state.vz - (past?.z ?? drive.point[1])
    const angle = wrap(state.heading + age * state.yawRate - (past?.heading ?? drive.heading))
    const distance = Math.hypot(dx, dz)
    const reset =
      (state.grace && !this.recovering) ||
      distance > 7 ||
      Math.abs(angle) > 1.2 ||
      drive.engineFailed ||
      drive.harm.dead ||
      drive.finishedAt !== undefined ||
      drive.flight.asleep
    this.recovering = state.grace
    drive.collisionGrace = state.grace ? 0.5 : 0
    drive.checkpoint = state.checkpoint
    const vx = state.vx - (past?.vx ?? drive.vx),
      vz = state.vz - (past?.vz ?? drive.vz)
    // Enter correction outside the outer band. Stop inside the smaller band.
    this.correcting =
      distance > (this.correcting ? 0.035 : 0.14) ||
      Math.abs(angle) > (this.correcting ? 0.007 : 0.025) ||
      Math.hypot(vx, vz) > (this.correcting ? 0.35 : 1)
    if (!reset && !this.correcting) return
    if (reset) {
      this.restartPrediction(state, latency)
    } else {
      // Apply the correction to physics immediately. Preserve the position
      // and velocity of the visible car and ease out just the discrepancy.
      drive.point = [drive.point[0] + dx, drive.point[1] + dz]
      drive.heading += angle
      this.x.correct(dx, vx)
      this.z.correct(dz, vz)
      this.heading.correct(angle, state.yawRate - drive.yawRate)
      if (distance > 3) this.local.controls.reset()
    }
    this.applyCorrection(time, state, reset, vx, vz)
  }

  onCorrect = (pose: RivalPose, poseAt: number, ageMs: number) => {
    if (poseAt <= this.stamp || ageMs > 500) return
    this.stamp = poseAt
    this.pending = pose as State
  }

  onRender = (vehicle: Pick<ReturnType<typeof createDrivingCar>, 'render'>, fraction: number) => {
    const { drive } = this.local
    const point: [number, number] = [drive.point[0] + this.x.value, drive.point[1] + this.z.value]
    vehicle.render(this.previous, { ...drive, point, heading: drive.heading + this.heading.value }, fraction)
  }

  onTick = (time: number, traffic: RivalPose[]) => {
    this.previous = capturePose(this.local.drive)
    this.previous.x += this.x.value
    this.previous.z += this.z.value
    this.previous.heading += this.heading.value
    this.reconcile(time - tickSeconds)
    const { session, drive, controls } = this.local
    if (drive.finishedAt === undefined) {
      drive.activeTime = Math.max(0, time - tickSeconds)
      session.step(controls.frame(traffic, this.id))
      collideRivals(
        drive,
        traffic.filter(p => p.id !== this.id),
        tickSeconds,
      )
      if (controls.recover()) {
        this.previous = capturePose(drive)
        this.x.clear()
        this.z.clear()
        this.heading.clear()
      }
    }
    const rate = 12 + 10 * Math.min(1, Math.hypot(this.x.value, this.z.value) / 3)
    this.x.step(rate)
    this.z.step(rate)
    this.heading.step(rate)
    const pose = drivingPose(this.id, drive)
    this.history.push({ ...pose, time })
    if (this.history.length > 64) this.history.shift()
    return pose
  }

  api() {
    return { correct: this.onCorrect, render: this.onRender, tick: this.onTick }
  }

  restartPrediction(state: State, latency: number) {
    this.local = this.start()
    const point: [number, number] = [state.x + state.vx * latency, state.z + state.vz * latency]
    const facing = state.heading + latency * state.yawRate
    Object.assign(this.local.drive, createSuspension(point, facing, this.world.ground, this.world.terrain, 'mini'), {
      point,
      heading: facing,
      checkpoint: state.checkpoint,
      collisionGrace: state.grace ? 0.5 : 0,
    })
    this.history.length = 0
    this.x.clear()
    this.z.clear()
    this.heading.clear()
    this.previous = capturePose(this.local.drive)
  }

  applyCorrection(time: number, state: State, reset: boolean, vx: number, vz: number) {
    const car = this.local.drive
    car.vx = reset ? state.vx : car.vx + vx
    car.vz = reset ? state.vz : car.vz + vz
    car.speed = Math.hypot(car.vx, car.vz)
    car.forwardSpeed = car.vx * Math.cos(car.heading) + car.vz * Math.sin(car.heading)
    car.yawRate = state.yawRate
    if (reset || time - state.activeTime < 0.08) {
      car.gear = state.gear
      car.rpm = state.rpm
      car.shiftTime = Math.max(0, state.shiftTime - (time - state.activeTime))
      car.steering = state.steering
    }
  }
}

// Exact critically damped spring for a visual offset, integrated at 120 Hz.
function spring() {
  let value = 0,
    speed = 0
  return {
    get value() {
      return value
    },
    clear() {
      value = speed = 0
    },
    correct(delta: number, velocity: number) {
      value -= delta
      speed -= velocity
    },
    step(rate: number) {
      const decay = Math.exp(-rate * tickSeconds),
        advance = (speed + rate * value) * tickSeconds
      value = (value + advance) * decay
      speed = (speed - rate * advance) * decay
    },
  }
}
