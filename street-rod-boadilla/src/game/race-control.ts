import type { Track, TrackPoint } from '../track.ts'
import type { Roundabout } from './track-limits.ts'
import { tumbling } from './chassis.ts'
import type { Drive } from './course.ts'
import { driveTiming, type Timing } from './engine/timing.ts'

export type RaceResult = Timing & { outcome: 'finish' | 'wreck' | 'timeout' | 'falseStart' | 'engine' }

export type RaceFrame = {
  point: TrackPoint
  heading: number
  elapsed: number
  remaining: number
  budget: number
  hideBudget?: boolean
  countdown?: number
  checkpoint: number
  splits: readonly number[]
  turn?: 'left' | 'right'
  offTrack?: boolean
}

export type RacePlan = {
  roundabout?: Roundabout
  unlimited?: boolean
  after?: string
  metres?: number[]
  seconds: number[]
}

// The timed gates belong to the competition. A training drive can start anywhere on the same road.
export function prepareRace(track: Track, plan: RacePlan): Track {
  let checkpoints = track.checkpoints
  if (plan.metres) {
    const leg = plan.after === undefined ? track.legs[0] : track.legs.find(leg => 'from' in leg && leg.from === plan.after)
    if (!leg) throw new Error('Missing race checkpoint road.')
    checkpoints = plan.metres.map((distance, index, list) => {
      if (!(distance > (list[index - 1] ?? 0) && distance < leg.lengthMeters)) throw new Error('Invalid race checkpoint distance.')
      return leg.sample(distance)
    })
  }
  if (plan.unlimited && !plan.seconds.length) return { ...track, checkpoints }
  if (plan.seconds.length !== checkpoints.length + 1 || plan.seconds.some(s => !Number.isFinite(s) || s <= 0)) {
    throw new Error('Every sector needs a time limit.')
  }
  return { ...track, checkpoints }
}

const tolerance = 1e-6

export function raceControl(...args: ConstructorParameters<typeof RaceControlSession>) {
  return new RaceControlSession(...args).api()
}

class RaceControlSession {
  drive
  budgets
  unlimited
  warmup
  allowEarlyStart
  signal
  timing
  accepted = 0
  deadline
  result!: RaceResult | undefined
  recoveredCrashes = 0
  rolling = false
  constructor(drive: Drive, budgets: readonly number[], { unlimited = false, warmup = false, allowEarlyStart = false } = {}) {
    this.drive = drive
    this.budgets = budgets
    this.unlimited = unlimited
    this.warmup = warmup
    this.allowEarlyStart = allowEarlyStart

    if (drive.signalAt === undefined) throw new Error('A race needs a start signal.')
    this.unlimited ||= warmup
    this.signal = drive.signalAt
    this.timing = driveTiming(drive)

    this.deadline = this.unlimited ? Infinity : this.signal + budgets[0]
  }

  wrecked = () => {
    const { wreck, flight, harm, pilot } = this.drive
    // The impact starts the camera and damage effects immediately. A rollover
    // is only conclusive when the chassis settles or hands back to the tyres.
    if (wreck.crashes === 0) return false
    if (!pilot.aboard || harm.dead || wreck.rest) return true
    if (wreck.crashes === this.recoveredCrashes) return false
    if (flight.flying && !flight.asleep && (this.rolling || tumbling(this.drive) || wreck.cause === 'rolled')) {
      this.rolling = true
      return false
    }
    if (!this.rolling || flight.flying || this.drive.pinned || harm.limbs.some(wheel => wheel.lost)) return true
    this.recoveredCrashes = wreck.crashes
    this.rolling = false
    return false
  }

  end = (outcome: RaceResult['outcome'], time: number) => {
    this.result = { outcome, ...this.timing.snapshot(time, this.accepted) }
  }

  // Read exactly once after a physics tick, before any track-limit correction.
  onObserve = (metres: number) => {
    if (this.result) return
    this.timing.observe(metres)
    if (!this.allowEarlyStart && this.drive.falseStartAt !== undefined) return this.end('falseStart', this.drive.falseStartAt)
    if (this.wrecked()) return this.end('wreck', this.drive.activeTime)
    if (this.drive.engineFailed) return this.end('engine', this.drive.activeTime)
    while (this.accepted < this.drive.checkpointTimes.length) {
      const crossing = this.drive.checkpointTimes[this.accepted]
      if (crossing > this.deadline + tolerance) return this.end('timeout', this.deadline)
      this.accepted++
      if (!this.unlimited) this.deadline += this.budgets[this.accepted]
    }
    if (this.drive.finishedAt !== undefined && this.drive.finishedAt <= this.deadline + tolerance)
      return this.end('finish', this.drive.finishedAt)
    if (this.drive.activeTime >= this.deadline - tolerance) this.end('timeout', this.deadline)
  }

  onFrame = (): RaceFrame => {
    const splits = this.result?.splits ?? this.timing.splits
    const now = this.drive.activeTime
    const left = this.signal - now
    const elapsed = this.result?.elapsed ?? Math.max(0, -left)
    return {
      point: this.drive.point,
      heading: this.drive.heading,
      elapsed,
      remaining: Math.max(0, this.deadline - this.signal - elapsed),
      budget: Math.max(0, this.deadline - this.signal - (splits.at(-1) ?? 0)),
      checkpoint: this.accepted,
      splits,
      countdown: left > tolerance ? Math.ceil(left - tolerance) : elapsed < 0.85 ? 0 : undefined,
    }
  }

  api() {
    const owner = this
    return {
      warmup: owner.warmup,
      unlimited: owner.unlimited,
      get result() {
        return owner.result
      },
      observe: this.onObserve,
      frame: this.onFrame,
    }
  }
}

// Simulation time slows during a crash. Give the player real seconds to read the report.
const reportSeconds = 10

export function afterRace(outcome: RaceResult['outcome']) {
  const playOut = outcome === 'wreck' || outcome === 'engine'
  let pistonPending = outcome === 'engine'
  let age = 0,
    shownAt = playOut ? undefined : 0
  return {
    playOut,
    quiet: outcome === 'timeout' || outcome === 'falseStart',
    takeBrokenShift(drive: Drive) {
      // A false alarm can precede the real blast. The HUD follows the effects clock.
      if (!pistonPending || drive.held) return false
      pistonPending = false
      return drive.failureCause === 'forced'
    },
    step(drive: Drive, seconds: number) {
      age += seconds
      if (outcome === 'finish') {
        return drive.finishDrift || (drive.flight.flying && !drive.flight.asleep) ? 'report' : 'home'
      }
      if (shownAt === undefined) {
        const pendingFailure = outcome === 'engine' && (drive.held || drive.failureAge < 3)
        if (age < 3 || (age < 12 && (pendingFailure || drive.wreck.live || drive.wreck.fuse > 0))) return 'watch'
        shownAt = age
      }
      return age - shownAt + tolerance < reportSeconds ? 'report' : 'reset'
    },
  }
}
