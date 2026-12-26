import { createSuspension } from '../suspension.ts'
import { tickSeconds } from '../clock.ts'
import type { Drive } from '../course.ts'
import { drivingPose } from '../multiplayer.ts'
import { capturePose, type createDrivingCar } from '../vehicle.ts'
import { collideRivals, placeOnGrid, type RivalPose } from '../multiplayer-physics.ts'
import { signalSeconds } from '../starter.ts'
import { createSession, type SessionWorld } from './session.ts'
import { packDriver } from './pack-driver.ts'
import { packModel } from './pack-model.ts'
import { wrap, type Route } from './route.ts'
import type { Track } from '../../track.ts'

export type PredictionWorld = SessionWorld & { track: Track; route: Route }
type State = RivalPose & Pick<Drive, 'gear' | 'rpm' | 'checkpoint' | 'yawRate' | 'forwardSpeed' | 'shiftTime' | 'activeTime'>

// Keep a local driver running at the physics rate between server corrections.
// Only the server decides a finish, failure, checkpoint deadline or recovery.
export function predictDriver(world: PredictionWorld, track: string, id: string, index: number, count: number, seats = count + 1) {
  const model = packModel(track, count, seats)
  function start() {
    const session = createSession(world, index + 1, 'mini')
    const drive = session.drive
    placeOnGrid(drive, world.course, index)
    drive.signalAt = signalSeconds
    return { session, drive, controls: packDriver(world.track, world.route, drive, model, index) }
  }
  let local = start(), stamp = -Infinity, pending: State | undefined, correcting = false, recovering = false
  // Compare the packet with the tick it describes, even if it arrived half a
  // second late. Projecting it straight ahead would cut every bend.
  const history: (RivalPose & { time: number })[] = []
  let previous = capturePose(local.drive)
  const x = spring(), z = spring(), heading = spring()

  function reconcile(time: number) {
    if (!pending || pending.activeTime > time + tickSeconds / 2) return
    const state = pending
    pending = undefined
    const { drive } = local
    const then = history.at(-1 - Math.round((time - state.activeTime) / tickSeconds))
    const past = then && Math.abs(then.time - state.activeTime) < tickSeconds ? then : undefined
    const latency = Math.min(.18, Math.max(0, time - state.activeTime))
    const age = past ? 0 : latency
    const dx = state.x + age * state.vx - (past?.x ?? drive.point[0])
    const dz = state.z + age * state.vz - (past?.z ?? drive.point[1])
    const angle = wrap(state.heading + age * state.yawRate - (past?.heading ?? drive.heading))
    const distance = Math.hypot(dx, dz)
    const reset = state.grace && !recovering || distance > 7 || Math.abs(angle) > 1.2 ||
      drive.engineFailed || drive.harm.dead || drive.finishedAt !== undefined || drive.flight.asleep
    recovering = state.grace
    drive.collisionGrace = state.grace ? .5 : 0
    drive.checkpoint = state.checkpoint
    const vx = state.vx - (past?.vx ?? drive.vx), vz = state.vz - (past?.vz ?? drive.vz)
    // Enter correction outside the outer band. Stop inside the smaller band.
    correcting = distance > (correcting ? .035 : .14) || Math.abs(angle) > (correcting ? .007 : .025) ||
      Math.hypot(vx, vz) > (correcting ? .35 : 1)
    if (!reset && !correcting) return
    if (reset) {
      local = start()
      const point: [number, number] = [state.x + state.vx * latency, state.z + state.vz * latency]
      const facing = state.heading + latency * state.yawRate
      Object.assign(local.drive, createSuspension(point, facing, world.ground, world.terrain, 'mini'),
        { point, heading: facing, checkpoint: state.checkpoint, collisionGrace: state.grace ? .5 : 0 })
      history.length = 0
      x.clear(); z.clear(); heading.clear()
      previous = capturePose(local.drive)
    } else {
      // Apply the correction to physics immediately. Preserve the position
      // and velocity of the visible car and ease out just the discrepancy.
      drive.point = [drive.point[0] + dx, drive.point[1] + dz]
      drive.heading += angle
      x.correct(dx, vx)
      z.correct(dz, vz)
      heading.correct(angle, state.yawRate - drive.yawRate)
      if (distance > 3) local.controls.reset()
    }
    const car = local.drive
    car.vx = reset ? state.vx : car.vx + vx
    car.vz = reset ? state.vz : car.vz + vz
    car.speed = Math.hypot(car.vx, car.vz)
    car.forwardSpeed = car.vx * Math.cos(car.heading) + car.vz * Math.sin(car.heading)
    car.yawRate = state.yawRate
    if (reset || time - state.activeTime < .08) {
      car.gear = state.gear
      car.rpm = state.rpm
      car.shiftTime = Math.max(0, state.shiftTime - (time - state.activeTime))
      car.steering = state.steering
    }
  }
  return {
    correct(pose: RivalPose, poseAt: number, ageMs: number) {
      if (poseAt <= stamp || ageMs > 500) return
      stamp = poseAt
      pending = pose as State
    },
    render(vehicle: Pick<ReturnType<typeof createDrivingCar>, 'render'>, fraction: number) {
      const { drive } = local
      const point: [number, number] = [drive.point[0] + x.value, drive.point[1] + z.value]
      vehicle.render(previous, { ...drive, point, heading: drive.heading + heading.value }, fraction)
    },
    tick(time: number, traffic: RivalPose[]) {
      previous = capturePose(local.drive)
      previous.x += x.value
      previous.z += z.value
      previous.heading += heading.value
      reconcile(time - tickSeconds)
      const { session, drive, controls } = local
      if (drive.finishedAt === undefined) {
        drive.activeTime = Math.max(0, time - tickSeconds)
        session.step(controls.frame(traffic, id))
        collideRivals(drive, traffic.filter(p => p.id !== id), tickSeconds)
        if (controls.recover()) {
          previous = capturePose(drive)
          x.clear(); z.clear(); heading.clear()
        }
      }
      const rate = 12 + 10 * Math.min(1, Math.hypot(x.value, z.value) / 3)
      x.step(rate); z.step(rate); heading.step(rate)
      const pose = drivingPose(id, drive)
      history.push({ ...pose, time })
      if (history.length > 64) history.shift()
      return pose
    },
  }
}

// Exact critically damped spring for a visual offset, integrated at 120 Hz.
function spring() {
  let value = 0, speed = 0
  return {
    get value() { return value },
    clear() { value = speed = 0 },
    correct(delta: number, velocity: number) {
      value -= delta
      speed -= velocity
    },
    step(rate: number) {
      const decay = Math.exp(-rate * tickSeconds), advance = (speed + rate * value) * tickSeconds
      value = (value + advance) * decay
      speed = (speed - rate * advance) * decay
    },
  }
}
