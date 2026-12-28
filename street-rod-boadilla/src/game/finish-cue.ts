import type { TrackPoint } from '../track.ts'
import type { Hint, Route } from './ai/route.ts'
import { gateCrossing, gateDistance, gateHalfWidth, type Course, type Drive } from './course.ts'

const visibleMetres = 200
export const finishStraightMetres = 38
const raiseSeconds = 0.4
const lowerSeconds = 0.2
const unit = (n: number) => Math.max(0, Math.min(1, n))

export function createFinishCue(...args: ConstructorParameters<typeof FinishCueSession>) {
  return new FinishCueSession(...args).api()
}

class FinishCueSession {
  finish
  checkpoints
  route
  visible = false
  previous!: { point: TrackPoint; time: number } | undefined
  wavingAt!: number | undefined
  crossedAt!: number | undefined
  constructor({ finish, checkpoints }: Course, route: Pick<Route, 'branches'>) {
    this.finish = finish
    this.checkpoints = checkpoints
    this.route = route
  }

  remaining = ({ branch, distance }: Hint) => {
    return this.route.branches[branch].length - distance
  }

  eligible = (drive: Drive, position: Hint) => {
    return (
      drive.startedAt !== undefined &&
      drive.checkpoint === this.checkpoints.length &&
      position.distance >= this.route.branches[position.branch].length - visibleMetres
    )
  }

  onObserve = (drive: Drive, position: Hint, nose: TrackPoint | undefined, clear: boolean) => {
    if (this.crossedAt !== undefined) return
    this.visible = this.eligible(drive, position)
    if (!this.visible || !nose) {
      this.previous = this.wavingAt = undefined
      return
    }
    const time = drive.activeTime
    if (this.previous) {
      const fraction = gateCrossing(this.finish, this.previous.point, nose)
      if (fraction !== undefined) {
        this.crossedAt = this.previous.time + fraction * (time - this.previous.time)
        return
      }
    }
    this.previous = { point: nose, time }
    const [dx, dz] = this.finish.direction
    const [x, z] = this.finish.point
    const along = gateDistance(this.finish, drive.point)
    const across = (drive.point[1] - z) * dx - (drive.point[0] - x) * dz
    const approaching =
      this.remaining(position) <= finishStraightMetres &&
      along < 0 &&
      Math.abs(across) <= gateHalfWidth &&
      dx * drive.vx + dz * drive.vz > 0.5 &&
      clear
    if (approaching) this.wavingAt ??= time
    else this.wavingAt = undefined
  }

  onFrame = (time: number) => {
    const waveTime = Math.min(time, this.crossedAt ?? time)
    return {
      visible: this.visible,
      wave: this.wavingAt === undefined ? 0 : unit((waveTime - this.wavingAt) / raiseSeconds),
      lowering: this.crossedAt === undefined ? 0 : unit((time - this.crossedAt) / lowerSeconds),
    }
  }

  onBreakSweep = () => {
    this.previous = undefined
  }

  onStop = () => {
    if (this.crossedAt === undefined) this.wavingAt = undefined
  }

  onReset = () => {
    this.visible = false
    this.previous = this.wavingAt = this.crossedAt = undefined
  }

  api() {
    const owner = this
    return {
      eligible: owner.eligible,
      observe: this.onObserve,
      frame: this.onFrame,
      breakSweep: this.onBreakSweep,
      stop: this.onStop,
      reset: this.onReset,
    }
  }
}
