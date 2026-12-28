import type { Drive } from '../course.ts'
import type { Timing } from '../engine/timing.ts'

export const responses = [
  { tone: 'cocky', line: "Yeah, relax. I'll bring it back with a new record.", reaction: 'astonished' },
  { tone: 'careful', line: "Yeah. I'll play it smart and bring it back in one piece.", reaction: 'thumbsUp' },
  { tone: 'nervous', line: "Yeah… I think so. Okay, yes. I'll risk it.", reaction: 'concerned' },
] as const
export const offers = ['Yes, pay €20', "No, I don't have it"]
export const borrowed = { owner: 'Rulo', plate: 'RULO-001', model: 'hatch' } as const

export function lapRecord(timing: Timing, drive: Drive, seconds: readonly number[]) {
  let reference = 0
  const checkpoints = timing.splits.map((crossing, index) => {
    reference += seconds[index]
    return { crossing, reference, lateBy: Math.max(0, crossing - reference) }
  })
  const { damage, harm, engineFailed, failureCause, cylinders, failures } = drive
  return {
    ...timing,
    splits: [...timing.splits],
    seconds: [...seconds],
    checkpoints,
    damage,
    harm: structuredClone(harm),
    engine: { engineFailed, failureCause, cylinders, failures },
  }
}

export type ChapterState = {
  profile: string
  car: typeof borrowed
  resumeBeat?: Beat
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
  outside: [5.8, 'end'],
}

export const greeting = 8

const dialogueSteps: Partial<Record<Beat, number[]>> = {
  walk: [3, 6.8, 10.8, 12.9, 13.5, 15],
  lot: [greeting, 12, 15, 19.9, 23.8, 26.9, 31.3, 34.6],
  window: [4.5, 8.3, 11.4, 14.9, 15.6, 18],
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

// A new playthrough replaces this chapter's entry. It never adds a second charge to a previous run.
export class Chapter {
  beat: Beat = 'walk'
  time = 0
  age = 0
  state: ChapterState
  reaction?: (typeof responses)[number]['reaction']
  private readonly save: (state: ChapterState) => void
  constructor(profile: string, save: (state: ChapterState) => void, restored?: ChapterState) {
    this.save = save
    this.state = restored
      ? structuredClone(restored)
      : { profile, car: borrowed, resumeBeat: 'walk', cashChange: 0, debtToDani: 0, complete: false }
    this.beat = this.state.resumeBeat ?? 'walk'
    if (!restored) this.save(this.state)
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
      this.save(this.state)
      this.cut(index === 1 ? 'loan' : 'pay')
    } else if (this.beat === 'answer' && responses[index]) {
      this.state.answer = responses[index].tone
      this.reaction = responses[index].reaction
      this.save(this.state)
      this.cut('reaction')
    }
  }
  advanceDialogue() {
    const next = dialogueSteps[this.beat]?.find(step => step > this.time + 1e-6)
    if (next === undefined) return false
    this.time = next
    this.advance(1e-4)
    return true
  }
  skipConversation() {
    if (this.beat === 'walk') this.beat = 'offer'
    if (this.beat === 'offer') this.choose(0)
    if (this.beat === 'appeal') this.beat = 'again'
    if (this.beat === 'again') this.choose(0)
    if (!this.state.answer) this.state.answer = 'careful'
    this.beat = 'drive'
    this.state.resumeBeat = 'drive'
    this.save(this.state)
  }
  onGrid() {
    if (this.beat === 'departure') this.cut('window')
  }
  finish(lap: NonNullable<ChapterState['lap']>) {
    if (this.beat !== 'drive') return
    this.state.lap = lap
    this.save(this.state)
    this.cut('return')
  }
  parked() {
    if (this.beat === 'return') this.cut('outside')
  }
}
