import type { Drive } from '../course.ts'
import type { Timing } from '../engine/timing.ts'

import { condition, type History, type Condition } from './condition.ts'
import { returnScene, type Cue } from './return.ts'

export const responses = [
  { tone: 'cocky', line: "Yeah, relax. I'll bring it back with a new record.", reaction: 'astonished' },
  { tone: 'careful', line: "Yeah. I'll play it smart and bring it back in one piece.", reaction: 'thumbsUp' },
  { tone: 'nervous', line: "Yeah… I think so. Okay, yes. I'll risk it.", reaction: 'concerned' },
] as const
export const offers = ['Yes, pay €20', "No, I don't have it"]
export const borrowed = { owner: 'Rulo', plate: 'RULO-001', model: 'hatch' } as const

export function lapRecord(timing: Timing, drive: Drive, seconds: readonly number[], history: History = { rolled: false, marks: [] }) {
  let reference = 0
  const checkpoints = timing.splits.map((crossing, index) => {
    reference += seconds[index]
    return { crossing, reference, lateBy: Math.max(0, crossing - reference) }
  })
  return {
    elapsed: timing.elapsed,
    distance: timing.distance,
    topSpeed: timing.topSpeed,
    splits: [...timing.splits],
    seconds: [...seconds],
    checkpoints,
    ...condition(drive, history),
  }
}

export type ChapterState = {
  profile: string
  car: typeof borrowed
  resumeBeat: Beat
  carLoan: boolean
  repairs: { body: boolean; engine: boolean }
  retryFees: number
  retryCar?: Condition
  settled?: 'fall' | 'board' | 'fade'
  funding?: 'first' | 'second' | 'loan'
  cashChange: number
  debtToDani: number
  answer?: (typeof responses)[number]['tone']
  lap?: ReturnType<typeof lapRecord>
  complete: boolean
}

export type Beat =
  | 'walk'
  | 'offer'
  | 'appeal'
  | 'again'
  | 'pay'
  | 'loan'
  | 'exit'
  | 'lot'
  | 'departure'
  | 'window'
  | 'answer'
  | 'reaction'
  | 'drive'
  | 'return'
  | 'outside'
  | 'meeting'
  | 'end'

const cuts: Partial<Record<Beat, [number, Beat]>> = {
  walk: [15, 'offer'],
  appeal: [5, 'again'],
  pay: [3, 'exit'],
  loan: [4, 'exit'],
  exit: [3, 'lot'],
  lot: [42, 'departure'],
  window: [18, 'answer'],
  reaction: [5.5, 'drive'],
  outside: [5.8, 'meeting'],
}

export const greeting = 8

const dialogueSkips: Partial<Record<Beat, Beat>> = {
  walk: 'offer',
  appeal: 'again',
  loan: 'answer',
  lot: 'answer',
  window: 'answer',
  reaction: 'drive',
}

const dialogueSteps: Partial<Record<Beat, number[]>> = {
  walk: [3, 6.8, 10.8, 13.5, 15],
  appeal: [5],
  loan: [4],
  reaction: [2.1],
  lot: [greeting, 12, 15, 19.9, 23.8, 26.9, 31.3, 34.6],
  window: [4.5, 8.3, 11.4, 15.6, 18],
}

// Stretch speech and its matching gestures together. Keep the approach to Rulo and the grid walk at their normal pace.
const speech: Partial<Record<Beat, [number, number]>> = {
  walk: [0, 15],
  appeal: [0, 5],
  loan: [0, 4],
  lot: [greeting, 34.6],
  window: [4.5, 18],
  reaction: [0, 2.1],
}

function sceneTime(beat: Beat, time: number, dt: number) {
  const span = speech[beat]
  if (!span) return time + dt
  const [start, end] = span
  const spoken = Math.max(0, Math.min(end - Math.max(start, time), (dt - Math.max(0, start - time)) / 1.15))
  return time + dt - spoken * 0.15
}

export function newCampaign(profile: string): ChapterState {
  return {
    profile,
    car: borrowed,
    resumeBeat: 'walk',
    cashChange: 0,
    debtToDani: 0,
    complete: false,
    carLoan: false,
    repairs: { body: false, engine: false },
    retryFees: 0,
  }
}

export class Chapter {
  beat: Beat = 'walk'
  time = 0
  age = 0
  state: ChapterState
  scene?: ReturnType<typeof returnScene>
  cueIndex = 0
  private readonly take: number
  get cue(): Cue | undefined {
    if (this.beat === 'meeting') return this.scene?.cues[this.cueIndex]
  }
  reaction?: (typeof responses)[number]['reaction']
  private readonly save: (state: ChapterState) => void
  constructor(profile: string, save: (state: ChapterState) => void, restored?: ChapterState, take = Math.random() < 0.5 ? 0 : 1) {
    this.take = take
    this.save = save
    this.state = restored ? structuredClone(restored) : newCampaign(profile)
    this.beat = this.state.resumeBeat
    if (this.state.lap && this.beat !== 'end') this.plan()
    this.reaction = responses.find(row => row.tone === this.state.answer)?.reaction
    if (!restored) this.save(this.state)
  }
  private plan() {
    this.scene = returnScene(this.state, (this.take + this.state.retryFees / 20) % 2)
    const settled = this.state.settled
    this.cueIndex = settled ? this.scene.cues.findIndex(c => c.action === settled) : 0
  }
  private nextCue() {
    const scene = this.scene!
    const action = this.cue!.action
    this.time = 0
    if (action === 'board') {
      const { damage, harm, engine, marks, rolled } = this.state.lap!
      this.state.retryCar = { damage, harm, engine, marks, rolled }
      return this.restartRace()
    }
    if (action === 'fade') {
      delete this.state.settled
      return this.cut('end')
    }
    this.cueIndex++
    if (action !== 'handoff' && action !== 'impact') return
    if (scene.effective === 2) {
      this.state.repairs.engine ||= scene.engine >= 2
      this.state.repairs.body ||= scene.body.level >= 2
    }
    if (scene.outcome === 'retry') this.state.retryFees += 20
    if (scene.outcome === 'loan') this.state.carLoan = true
    this.state.settled = scene.outcome === 'retry' ? 'board' : scene.outcome === 'loan' ? 'fade' : 'fall'
    this.save(this.state)
  }
  private cut(beat: Beat) {
    this.beat = beat
    this.state.resumeBeat = beat
    this.time = 0
    if (beat === 'end') this.state.complete = true
    this.save(this.state)
  }
  advance(dt: number) {
    if (this.beat === 'end') return
    this.age += dt
    if (this.beat === 'meeting') {
      this.time += dt
      while (this.cue && this.time >= this.cue.duration) {
        const left = this.time - this.cue.duration
        this.nextCue()
        if (this.beat === 'meeting') this.time = left
      }
      return
    }
    this.time = sceneTime(this.beat, this.time, dt)
    const cut = cuts[this.beat]
    if (cut && this.time >= cut[0]) this.cut(cut[1])
  }
  choose(index: number) {
    if (this.beat === 'offer' || this.beat === 'again') {
      if (!offers[index]) return
      if (index === 1 && this.beat === 'offer') return this.cut('appeal')
      this.state.funding = index === 1 ? 'loan' : this.beat === 'offer' ? 'first' : 'second'
      if (index === 1) this.state.debtToDani = 20
      else this.state.cashChange = -20
      this.cut(index === 1 ? 'loan' : 'pay')
    } else if (this.beat === 'answer' && responses[index]) {
      this.state.answer = responses[index].tone
      this.reaction = responses[index].reaction
      this.cut('reaction')
    }
  }
  advanceDialogue() {
    if (this.cue?.speaker) {
      this.nextCue()
      return true
    }
    const next = dialogueSteps[this.beat]?.find(step => step > this.time + 1e-6)
    if (next === undefined) return false
    this.time = next
    this.advance(0)
    return true
  }
  skipConversation() {
    if (this.cue?.speaker) {
      this.advanceDialogue()
      return this.beat
    }
    const next = dialogueSkips[this.beat]
    if (next) this.cut(next)
    return next
  }
  onGrid() {
    if (this.beat === 'departure') this.cut('window')
  }
  restartRace() {
    delete this.state.lap
    delete this.state.settled
    this.scene = undefined
    this.state.complete = false
    this.cut('drive')
  }
  finish(lap: NonNullable<ChapterState['lap']>) {
    if (this.beat !== 'drive') return
    this.state.lap = lap
    delete this.state.retryCar
    this.plan()
    this.cut('return')
  }
  parked() {
    if (this.beat === 'return') this.cut('outside')
  }
}
