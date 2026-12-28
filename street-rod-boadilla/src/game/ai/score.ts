// What a drive is worth, and when a car is out. It only watches the drive.
import { tickSeconds } from '../clock.ts'
import type { Drive } from '../course.ts'
import { driverConfig, type DriverConfig, type ScoreVersion } from './config.ts'
import type { Place, Route } from './route.ts'

export const endings = ['finished', 'engine', 'wreck', 'stalled', 'backwards', 'offRoad', 'leftRoad', 'timeout', 'shortcut'] as const
export type Ending = (typeof endings)[number]

// Half widths off the centreline beyond which a metre costs no more.
const dearest: Readonly<Record<ScoreVersion, number>> = { 'score-v1': 1, 'score-v2': 3 }
export const isScoreVersion = (name: unknown): name is ScoreVersion => typeof name === 'string' && Object.hasOwn(dearest, name)

export type Episode = {
  progress: number // metres along the route at its furthest point
  length: number // of the branch that the car took
  centre: number // 0 in the middle of the road all the way, 1 at its edge, and up to 9 beyond it with score-v2
  time?: number // seconds from the start crossing to the finish crossing, only after the whole route
  ending?: Ending
}

export function scoreOf(
  { progress, centre, time }: Pick<Episode, 'progress' | 'centre' | 'time'>,
  points: DriverConfig['score'] = driverConfig.score,
) {
  const metres = progress * (1 - points.centre * centre)
  return time === undefined ? metres : metres + points.finish + points.second * (points.par - time)
}

// A drive that began on the way, as if the whole route had been like the part that it had left. The score then counts the way and the par time from there.
export function wholeRoute({ progress, length, centre, time }: Episode, from: number): Pick<Episode, 'progress' | 'centre' | 'time'> {
  const share = (length - from) / length
  return { progress: (progress - from) / share, centre, time: time === undefined ? undefined : time / share }
}

export function watchDrive(...args: ConstructorParameters<typeof WatchDriveSession>) {
  return new WatchDriveSession(...args).api()
}

class WatchDriveSession {
  drive
  route
  score
  out: DriverConfig['out']
  place: Place
  best
  travelled = 0
  strayed = 0
  offRoadSince!: number | undefined
  ticksOut = 0
  ending!: Ending | undefined
  most
  trail: number[] = []
  reach
  constructor(drive: Drive, route: Route, { score, out, decisionTicks }: DriverConfig = driverConfig) {
    this.drive = drive
    this.route = route
    this.score = score
    this.out = out

    this.place = route.locate(drive.point)
    this.best = this.place.distance

    this.most = dearest[score.version]
    // The distance at each decision of the last few seconds.

    this.reach = Math.round(out.stall.seconds / tickSeconds / decisionTicks)
  }

  judge = (): Ending | undefined => {
    const { wreck, harm, pilot, activeTime } = this.drive
    this.trail.push(this.place.distance)
    if (this.trail.length > this.reach + 1) this.trail.shift()
    if (this.drive.engineFailed) return 'engine'
    if (harm.dead || wreck.rest !== undefined || !pilot.aboard) return 'wreck'
    if (this.best - this.place.distance > this.out.lost) return 'backwards'
    if (this.offRoadSince !== undefined && activeTime - this.offRoadSince >= this.out.offRoad.seconds - 1e-6) return 'offRoad'
    if (this.out.stayOnRoad && this.ticksOut * tickSeconds > this.out.stayOnRoad.seconds + 1e-6) return 'leftRoad'
    if (activeTime >= this.out.stall.grace && this.trail.length > this.reach && this.place.distance - this.trail[0] < this.out.stall.metres)
      return 'stalled'
    if (activeTime >= this.out.seconds - 1e-6) return 'timeout'
  }

  // After every tick, with the metres it covered. The rules are checked on the ticks of a decision. On a pardoned tick the car may be beside the road.
  onObserve = (metres: number, decision: boolean, pardoned = false) => {
    if (this.ending) return this.ending
    this.place = this.route.locate(this.drive.point, this.place)
    this.best = Math.max(this.best, this.place.distance)
    this.travelled += metres
    this.strayed += metres * Math.min(this.most, Math.abs(this.place.offset) / this.place.halfWidth) ** 2
    if (Math.abs(this.place.offset) <= this.place.halfWidth + this.out.offRoad.metres) this.offRoadSince = undefined
    else this.offRoadSince ??= this.drive.activeTime
    if (this.out.stayOnRoad) {
      const { metres: limit, strictMetres = 0 } = this.out.stayOnRoad,
        beside = !pardoned && this.route.beyondRoad(this.drive.point, this.place) > limit
      this.ticksOut = beside ? this.ticksOut + 1 : 0
      // Near the end the lap would be over before the seconds are. Checked before the finish, so that crossing it beside the road does not count.
      if (beside && strictMetres && this.place.distance >= this.route.branches[this.place.branch].length - strictMetres)
        return (this.ending = 'leftRoad')
    }
    // The track has no checkpoints, and its end passes close to its beginning. Only a car that has come all the way has finished.
    if (this.drive.finishedAt !== undefined)
      this.ending = this.best >= this.route.branches[this.place.branch].length - this.score.arrival ? 'finished' : 'shortcut'
    else if (decision) this.ending = this.judge()
    return this.ending
  }

  onResult = (): Episode => {
    return {
      progress: this.best,
      length: this.route.branches[this.place.branch].length,
      centre: this.travelled ? this.strayed / this.travelled : 0,
      ending: this.ending,
      time: this.ending === 'finished' ? this.drive.finishedAt! - this.drive.startedAt! : undefined,
    }
  }

  api() {
    const owner = this
    return {
      get place() {
        return owner.place
      },
      get ending() {
        return owner.ending
      },
      observe: this.onObserve,
      result: this.onResult,
    }
  }
}
