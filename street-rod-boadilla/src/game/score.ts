import type { ShiftGrade } from './shift-grade.ts'
import type { Drive } from './course.ts'
import type { Harm } from './damage.ts'
import type { MenuPage } from './track-records.ts'

export type Driver = { nickname: string; plate: string }
export type Entry = Driver & { value: number | null; player: boolean; rank?: number }
export type Board = { before: Entry[]; after: Entry[] }
export type Records = { time: number; score: number }
export type Standings = { times: Entry[]; scores: Entry[] }
export type ScoreSummary = {
  pages?: MenuPage[]
  lines: { label: string; points: number }[]
  bonuses: { label: string; factor: number }[]
  total: number
  times: Board
  scores: Board
}

// Driver names from the 2024 Rally Finland entry list. Plates and results are fictional.
const opponents = [
  { nickname: 'Roope Korhonen', plate: 'ROO-027' },
  { nickname: 'Hikaru Kogure', plate: 'HK-044' },
  { nickname: 'Jan Solans', plate: 'SOL-023' },
  { nickname: 'Robert Virves', plate: 'RV-028' },
  { nickname: 'Yuki Yamamoto', plate: 'YUKI-37' },
  { nickname: 'Mikko Heikkilä', plate: 'MH-032' },
  { nickname: 'Benjamin Korhola', plate: 'BK-043' },
  { nickname: 'Juhana Raitanen', plate: 'JR-046' },
  { nickname: 'Anssi Rytkönen', plate: 'AR-047' },
  { nickname: 'Tatu Nukki', plate: 'TATU-5' },
]

// The list is ordered by lap time. Vary the points order independently.
const scoreRanks = [1, 0, 3, 2, 5, 6, 4, 8, 7, 9]
export const defaultPace = { time: 86000, score: 1200 }

// Round each target independently so a lower daily target can never
// overtake the same driver's all-time mark through rounding.
export function below(target: number, rank: number) {
  const best = target - 1
  return Math.max(0, Math.min(best - rank, Math.round((best * (10 - rank)) / 10)))
}

export function paceForTrack(track: string) {
  return track === 'track-2' ? { time: 76000, score: 1100 } : defaultPace
}

export function trackOpponents(track: string, pace: Records = paceForTrack(track)) {
  if (track !== 'track-1-v1-draft' && track !== 'track-2') return []
  const time = pace.time || defaultPace.time,
    score = pace.score || defaultPace.score
  const gap = Math.max(1, Math.min(2400, Math.floor((116000 - time) / opponents.length)))
  return opponents.map((driver, i) => ({
    ...driver,
    time: time + 100 + i * gap,
    score: below(score, scoreRanks[i]),
  }))
}

// Keep real drivers visible. Synthetic rows fill the remaining places in a small field.
export function rankedRows(seeds: Entry[], peers: Entry[], own: Entry | undefined, order: number) {
  const compare = (a: Entry, b: Entry) =>
    a.value === null
      ? 1
      : b.value === null
        ? -1
        : order * (a.value - b.value) || a.nickname.localeCompare(b.nickname, 'en') || a.plate.localeCompare(b.plate, 'en')
  const rows = [...peers, ...seeds.sort(compare).slice(0, Math.max(0, 10 - peers.length))]
  if (own) rows.push(own)
  rows.sort(compare)
  if (rows.length <= 11) return rows
  const top = rows.slice(0, 11)
  if (own && !top.includes(own)) top[10] = { ...own, rank: rows.indexOf(own) + 1 }
  return top
}

export function raceStandings(
  track: string,
  driver?: Driver,
  records?: Records,
  pace?: Records,
  peers: readonly (Driver & Records)[] = [],
): Standings {
  function rank(key: keyof Records) {
    const rows: Entry[] = trackOpponents(track, pace).map(row => ({
      nickname: row.nickname,
      plate: row.plate,
      value: row[key],
      player: false,
    }))
    const others = peers.map(row => ({ nickname: row.nickname, plate: row.plate, value: row[key], player: false }))
    const own = driver && { nickname: driver.nickname, plate: driver.plate, value: records?.[key] ?? null, player: true }
    return rankedRows(rows, others, own, key === 'time' ? 1 : -1)
  }
  return { times: rank('time'), scores: rank('score') }
}

const points: Record<ShiftGrade, number> = {
  perfect: 200,
  excellent: 140,
  great: 100,
  good: 65,
  okay: 25,
  poor: -40,
  horrible: -100,
}

// Round the whole clock once, to the same precision as the recorded finish.
export function spareMilliseconds(budgets: readonly number[], time: number) {
  const total = budgets.reduce((sum, seconds) => sum + seconds, 0)
  return Math.max(0, Math.round(total * 1000) - time)
}

export function raceScore(...args: ConstructorParameters<typeof RaceScoreSession>) {
  return new RaceScoreSession(...args).api()
}

class RaceScoreSession {
  streak = 0
  longest = 0
  body!: number | undefined
  shifts = 0
  excursions = 0
  outside = false
  contacts = 0
  drift = false
  intact = false
  dirty
  constructor() {
    this.dirty = new Set<number>()
  }

  onShift = (grade: ShiftGrade) => {
    this.shifts += points[grade]
    this.streak = grade === 'perfect' ? this.streak + 1 : 0
    this.longest = Math.max(this.longest, this.streak)
  }

  onStats = () => {
    return { clean: !this.excursions, untouched: !this.contacts, streak: this.longest, drift: this.drift }
  }

  onDriftFinish = () => {
    this.drift = true
  }

  onBodywork = (harm: Harm) => {
    // The damage model keeps the latest 64 dents. Even the smallest
    // deductions exhaust the pool before an old dent can fall off the list.
    let lost = 5 * harm.dentCount + 200 * (harm.noseCrush + harm.tailCrush + harm.roofLeft + harm.roofRight)
    for (const dent of harm.dents) lost += 100 * dent.depth
    for (const pane of harm.panes) lost += pane.burst ? 25 : 15 * pane.crack
    for (const lamp of harm.lamps) lost += lamp === 'whole' ? 0 : lamp === 'cracked' ? 5 : 12
    for (const [id, part] of Object.entries(harm.parts)) {
      if (id === 'exhaust' || part.state === 'fixed') continue
      const cost = id.startsWith('mirror') || id === 'plate' || id === 'grille' ? 10 : 30
      lost += part.state === 'gone' ? cost : cost / 2
    }
    this.body = Math.max(0, 300 - Math.ceil(lost))
  }

  onEngine = ({
    damage,
    engineFailed,
    failures,
    cylinders,
    harm,
  }: Pick<Drive, 'damage' | 'engineFailed' | 'failures' | 'cylinders' | 'harm'>) => {
    this.intact = damage === 0 && !engineFailed && !failures && cylinders === 4 && !harm.dead && !harm.steaming
  }

  onRoad = ({ warning: offTrack }: { readonly warning: boolean }, recovered: boolean, sector = 0, contactCount = 0) => {
    if (offTrack || recovered || contactCount > this.contacts) this.dirty.add(sector)
    this.contacts = contactCount
    // Short departures are legal. A return to the road can clear the warning on the very tick it was due.
    if (!this.outside && (offTrack || recovered)) this.excursions++
    this.outside = offTrack && !recovered
  }

  onFinish = (
    driver: Driver,
    old: Records | undefined,
    elapsed: number,
    budgets: readonly number[],
    track = 'track-1-v1-draft',
    pace?: Records,
  ) => {
    const time = Math.round(elapsed * 1000)
    const timePoints = Math.floor(spareMilliseconds(budgets, time) / 1000)
    const sectors = Math.max(0, budgets.length - this.dirty.size) * 100
    // Settle driving deductions before the finish awards. Each displayed
    // deduction is the amount actually removed from the running score.
    const lines = [{ label: 'Clean sectors', points: sectors }]
    const shiftLine = { label: 'Shifts', points: Math.max(-sectors, this.shifts) }
    if (this.shifts >= 0) lines.unshift(shiftLine)
    else lines.push(shiftLine)
    if (this.excursions) lines.push({ label: 'Off track', points: -Math.min(250 * this.excursions, sectors + shiftLine.points) })
    if (budgets.some(seconds => seconds > 0)) lines.push({ label: 'Spare time', points: timePoints })
    if (this.intact) lines.push({ label: 'Engine intact', points: 100 })
    if (this.body !== undefined) lines.push({ label: 'Bodywork', points: this.body })
    if (this.drift) lines.push({ label: 'Drift finish', points: 350 })
    const bonuses: ScoreSummary['bonuses'] = []
    if (!this.excursions) bonuses.push({ label: 'Clean run', factor: 2 })
    const base = lines.reduce((sum, line) => sum + line.points, 0)
    const total = Math.max(
      0,
      bonuses.reduce((sum, bonus) => sum * bonus.factor, base),
    )
    const records = {
      time: Math.min(old?.time ?? time, time),
      score: Math.max(old?.score ?? 0, total),
    }
    const before = raceStandings(track, driver, old, pace),
      after = raceStandings(track, driver, records, pace)
    const summary: ScoreSummary = {
      lines,
      bonuses,
      total,
      times: { before: before.times, after: after.times },
      scores: { before: before.scores, after: after.scores },
    }
    return { records, summary }
  }

  api() {
    return {
      shift: this.onShift,
      stats: this.onStats,
      driftFinish: this.onDriftFinish,
      bodywork: this.onBodywork,
      engine: this.onEngine,
      road: this.onRoad,
      finish: this.onFinish,
    }
  }
}
