import {
  type RaceResult,
  clockText,
  html,
  type RaceFrame,
  liveMap,
  shiftNoticeMilliseconds,
  checkpointNoticeSeconds,
  turnNoticeSeconds,
  svg,
  createRadioHud,
} from './race-display.ts'
import type { RadioCommand } from './controls.ts'
import { scoreShow } from './score-show.ts'
import type { Track } from '../track.ts'
import type { ShiftGrade } from './shift-grade.ts'
import type { ScoreSummary } from './score.ts'

// Drive the digits and their clicks from the same clock. A slow frame skips clicks instead of queuing them.
function tallyResults(result: RaceResult, time: HTMLElement, splits: HTMLElement, statistics: HTMLElement) {
  const values: { field: HTMLElement; start: number; duration: number; format: (share: number) => string }[] = [
    { field: time, start: 0.21, duration: 1.18, format: share => clockText(result.elapsed * share) },
  ]
  function row(label: string, start: number, format: (share: number) => string) {
    const row = html('div', 'result-row')
    const field = html('dd', 'result-value')
    row.style.animationDelay = `${start - 0.18}s`
    row.append(html('dt', 'label', label), field)
    values.push({ field, start, duration: 0.83, format })
    return row
  }
  splits.replaceChildren(
    ...result.splits.map((split, index) => row(`Checkpoint ${index + 1}`, 0.88 + index * 0.24, share => clockText(split * share))),
  )
  statistics.replaceChildren(
    row('Top speed', 0.48, share => `${Math.round(result.topSpeed * 3.6 * share)} km/h`),
    row('Distance', 0.66, share =>
      result.distance < 1000 ? `${Math.round(result.distance * share)} m` : `${((result.distance * share) / 1000).toFixed(2)} km`,
    ),
  )
  for (const { field } of values) field.dataset.settled = 'false'
  let age = 0,
    lastSound = 0,
    done = false
  return (seconds: number): 'count' | 'lock' | 'done' | undefined => {
    if (done) return
    age += seconds
    let rolling = false,
      locked = false
    for (const { field, start, duration, format } of values) {
      if (field.dataset.settled === 'true') continue
      const share = Math.max(0, Math.min(1, (age - start) / duration))
      const value = format(1 - (1 - share) ** 2)
      if (field.textContent !== value) field.textContent = value
      if (share === 1) {
        field.dataset.settled = 'true'
        locked = true
      } else rolling = true
    }
    done = !rolling
    if (done) return 'done'
    if (locked || (age > 0.21 && age - lastSound >= 0.055)) {
      lastSound = age
      return locked ? 'lock' : 'count'
    }
  }
}

const resultTitles = {
  finish: 'FINISH',
  wreck: 'WRECKED',
  timeout: 'TIME UP',
  falseStart: 'FALSE START',
  engine: 'ENGINE BLOWN',
}

export function createRaceHud(...args: ConstructorParameters<typeof RaceHudSession>) {
  return new RaceHudSession(...args).api()
}

class RaceHudSession {
  track
  hud
  live
  timers
  totalTime
  sector
  sectorLabel
  sectorTime
  sectorHistory
  remaining
  secondsUnit
  remainingTime
  fill
  outline
  notice!: HTMLDivElement
  turn!: HTMLDivElement
  shiftFeedback!: HTMLDivElement
  piston!: HTMLImageElement
  mapArea!: HTMLDivElement
  radio!: { element: HTMLElement; clear(): void; show(song: string | null, level?: number, command?: RadioCommand): void }
  report!: HTMLElement
  resultTitle!: HTMLHeadingElement
  resultTime!: HTMLParagraphElement
  splits!: HTMLDListElement
  statistics!: HTMLDListElement
  tally!: ReturnType<typeof tallyResults> | undefined
  scores!: ReturnType<typeof scoreShow> | undefined
  shiftTimer!: ReturnType<typeof setTimeout> | undefined
  checkpoint = 0
  checkpointUntil = 0
  turnUntil = 0
  lastTurn!: RaceFrame['turn']
  noticeText = ''
  frozenSectors = 0
  previousX!: number | undefined
  previousZ!: number | undefined
  previousHeading!: number | undefined
  constructor(root: HTMLElement, track: Track) {
    this.track = track

    this.hud = html('div', 'hud')
    this.live = html('div', 'live')
    this.timers = html('div', 'timers')
    const total = html('div', 'total')
    this.totalTime = html('span', 'total-time')
    const sectors = html('div', 'sectors')
    this.sector = html('div', 'sector')
    this.sectorLabel = html('span', 'label', 'S1')
    this.sectorTime = html('span', 'sector-time')
    this.sectorHistory = html('div', 'sector-history')
    this.remaining = html('div', 'remaining')
    const runningTime = html('div', 'running-time')
    this.secondsUnit = html('span', 'seconds', 's')
    this.remainingTime = html('span', 'remaining-time')
    const drain = html('div', 'drain')
    this.fill = html('div', 'drain-fill')
    this.outline = liveMap(track)

    total.append(html('span', 'label', 'LAP'), this.totalTime)
    runningTime.append(this.remainingTime, this.secondsUnit)
    drain.setAttribute('aria-hidden', 'true')
    drain.append(this.fill)
    this.remaining.append(html('span', 'label', 'Time'), runningTime, drain)
    this.sector.append(this.sectorLabel, this.sectorTime)
    sectors.append(this.sector, this.sectorHistory)
    this.timers.append(this.remaining, total, sectors)

    this.mountNotices(root)
  }

  setState = (state: 'hidden' | 'driving' | 'brokenShift' | 'results') => {
    const showTimers = state === 'driving' || (state === 'results' && this.report.dataset.outcome === 'finish')
    const timersHidden = String(!showTimers)
    if (this.timers.getAttribute('aria-hidden') !== timersHidden) this.timers.setAttribute('aria-hidden', timersHidden)
    if (state !== 'driving') this.radio.clear()
    if (this.hud.dataset.state === state) return
    if (state !== 'driving') this.clearShiftFeedback()
    this.hud.dataset.state = state
    this.live.setAttribute('aria-hidden', String(state !== 'driving'))
    this.report.setAttribute('aria-hidden', String(state !== 'results'))
  }

  clearShiftFeedback = () => {
    clearTimeout(this.shiftTimer)
    this.shiftTimer = undefined
    this.shiftFeedback.replaceChildren()
  }

  showShift = (content: HTMLElement) => {
    clearTimeout(this.shiftTimer)
    this.shiftFeedback.replaceChildren(content)
    this.shiftTimer = setTimeout(this.clearShiftFeedback, shiftNoticeMilliseconds)
  }

  showNotice = (text: string, kind?: 'count' | 'go' | 'checkpoint' | 'outside') => {
    if (text === this.noticeText) return
    this.noticeText = text
    if (kind) {
      const stamp = html('span', 'stamp', text)
      stamp.dataset.kind = kind
      this.notice.replaceChildren(stamp)
    } else this.notice.replaceChildren()
  }

  showTimes = (elapsed: number, crossings: readonly number[], finished = false) => {
    const elapsedText = clockText(elapsed)
    if (this.totalTime.textContent !== elapsedText) this.totalTime.textContent = elapsedText
    const completed = crossings.length + Number(finished)
    const origin = completed > this.frozenSectors ? this.sector.getBoundingClientRect() : undefined
    let latest: HTMLElement | undefined
    while (this.frozenSectors < completed) {
      const index = this.frozenSectors++
      const start = crossings[index - 1] ?? 0
      const end = crossings[index] ?? elapsed
      const split = html('div', 'sector-split')
      split.append(html('span', 'label', `S${index + 1}`), html('span', 'split-time', clockText(end - start)))
      this.sectorHistory.append(split)
      latest = split
    }
    if (this.sector.hidden !== finished) this.sector.hidden = finished
    if (origin && latest) {
      // The right-aligned clocks reflow when a split is added. Start at the old sector position.
      const destination = latest.getBoundingClientRect()
      latest.style.setProperty('--split-start-x', `${origin.left - destination.left}px`)
      latest.style.setProperty('--split-start-y', `${origin.top - destination.top}px`)
      latest.dataset.slide = 'true'
    }
    if (finished) return
    const label = `S${completed + 1}`
    if (this.sectorLabel.textContent !== label) this.sectorLabel.textContent = label
    const text = clockText(elapsed - (crossings.at(-1) ?? 0))
    if (this.sectorTime.textContent !== text) this.sectorTime.textContent = text
  }

  hide = () => {
    this.scores?.dispose()
    this.scores = undefined
    this.tally = undefined
    this.setState('hidden')
    this.checkpoint = this.checkpointUntil = this.turnUntil = 0
    this.frozenSectors = 0
    this.sectorHistory.replaceChildren()
    this.lastTurn = undefined
    this.turn.dataset.visible = 'false'
    this.showNotice('')
    this.outline.mark(0)
  }

  onSetTrack = (next: Track) => {
    if (next === this.track) return
    this.track = next
    this.outline = liveMap(next)
    this.mapArea.replaceChildren(this.outline.map, this.radio.element)
    this.previousX = this.previousZ = this.previousHeading = undefined
    this.hide()
  }

  onUpdate = (frame: RaceFrame) => {
    if (this.hud.dataset.state === 'results') return
    this.setState('driving')
    this.showTimes(frame.elapsed, frame.splits)
    this.remaining.hidden = !!frame.hideBudget
    const unlimited = frame.remaining === Infinity
    if (this.secondsUnit.hidden !== unlimited) this.secondsUnit.hidden = unlimited
    const remainingText = frame.hideBudget ? '' : unlimited ? '\u221e' : String(Math.ceil(Math.max(0, frame.remaining)))
    if (this.remainingTime.textContent !== remainingText) this.remainingTime.textContent = remainingText
    const critical = String(frame.elapsed > 0 && frame.remaining <= 5)
    if (this.remaining.dataset.critical !== critical) this.remaining.dataset.critical = critical
    const fraction = unlimited ? 1 : frame.budget > 0 ? Math.max(0, Math.min(1, frame.remaining / frame.budget)) : 0
    this.fill.style.transform = `scaleX(${fraction})`
    const [x, z] = frame.point
    if (this.previousX !== x || this.previousZ !== z || this.previousHeading !== frame.heading) {
      this.outline.move(frame.point, frame.heading)
      this.previousX = x
      this.previousZ = z
      this.previousHeading = frame.heading
    }
    if (frame.checkpoint !== this.checkpoint) {
      if (frame.checkpoint > this.checkpoint) {
        this.checkpointUntil = frame.elapsed + checkpointNoticeSeconds
        if (this.turnUntil > frame.elapsed) this.turnUntil += checkpointNoticeSeconds
      }
      this.checkpoint = frame.checkpoint
      this.outline.mark(this.checkpoint)
    }
    if (frame.offTrack) this.showNotice('OFF TRACK', 'outside')
    else if (frame.countdown === 0) this.showNotice('GO', 'go')
    else if (frame.countdown !== undefined) this.showNotice(String(frame.countdown), 'count')
    else if (frame.elapsed < this.checkpointUntil) this.showNotice('CHECKPOINT', 'checkpoint')
    else this.showNotice('')

    if (frame.offTrack) this.turnUntil = 0
    else {
      if (frame.turn && frame.turn !== this.lastTurn) this.turnUntil = Math.max(frame.elapsed, this.checkpointUntil) + turnNoticeSeconds
      this.lastTurn = frame.turn
    }
    const direction = frame.elapsed < this.turnUntil ? (frame.turn ?? '') : ''
    // Leave the last direction in place until the fade has finished.
    if (direction && this.turn.dataset.direction !== direction) this.turn.dataset.direction = direction
    const visible = String(!!direction && frame.elapsed >= this.checkpointUntil)
    if (this.turn.dataset.visible !== visible) this.turn.dataset.visible = visible
  }

  onShift = (grade: ShiftGrade) => {
    if (this.hud.dataset.state !== 'driving') return
    const stamp = html('span', 'shift-stamp', grade === 'okay' ? 'GOOD ENOUGH!' : `${grade.toUpperCase()} SHIFT!`)
    stamp.dataset.grade = grade
    const sparks = html('span', 'shift-sparks')
    sparks.setAttribute('aria-hidden', 'true')
    stamp.append(sparks)
    stamp.style.animationDuration = `${shiftNoticeMilliseconds}ms`
    this.showShift(stamp)
  }

  onBrokenShift = () => {
    this.setState('brokenShift')
    this.showShift(this.piston)
  }

  onResults = (result: RaceResult, reduced = false, summary?: ScoreSummary) => {
    this.scores?.dispose()
    this.scores = summary && result.outcome === 'finish' ? scoreShow(this.report, summary, reduced) : undefined
    this.report.dataset.outcome = result.outcome
    if (result.outcome === 'finish') this.showTimes(result.elapsed, result.splits, true)
    this.resultTitle.textContent = resultTitles[result.outcome]
    this.tally = tallyResults(result, this.resultTime, this.splits, this.statistics)
    this.tally(reduced ? Infinity : 0)
    this.setState('results')
  }

  onAdvanceResults = (seconds: number) => {
    const cue = this.tally?.(seconds)
    return this.scores?.advance(seconds) ?? cue
  }

  api() {
    const owner = this
    return {
      hide: owner.hide,
      setTrack: this.onSetTrack,
      update: this.onUpdate,

      clearRadio: owner.radio.clear,
      showRadio: owner.radio.show,

      clearShift: owner.clearShiftFeedback,
      shift: this.onShift,
      brokenShift: this.onBrokenShift,
      results: this.onResults,
      get resultsComplete() {
        return owner.scores?.complete ?? true
      },
      advanceResults: this.onAdvanceResults,
    }
  }

  mountNotices(root: HTMLElement) {
    this.notice = html('div', 'notice')
    this.notice.setAttribute('role', 'status')
    this.turn = html('div', 'turn')
    const arrow = svg('svg', 'turn-arrow', { viewBox: '0 0 80 64', 'aria-hidden': 'true' })
    arrow.append(svg('path', 'arrow-shape', { d: 'M13,56V38Q13,19 33,19H47V7L70,27 47,47V35H33Q29,35 29,39V56Z' }))
    this.turn.append(arrow)
    this.shiftFeedback = html('div', 'shift-feedback')
    this.shiftFeedback.setAttribute('role', 'status')
    this.piston = html('img', 'broken-piston')
    this.piston.decoding = 'async'
    this.piston.alt = ''
    this.piston.src = new URL('../../game/assets/images/angry-broken-piston.png', import.meta.url).href

    this.mapArea = html('div', 'map-area')
    this.radio = createRadioHud()
    this.mapArea.append(this.outline.map, this.radio.element)
    this.live.append(this.mapArea, this.notice, this.turn)

    this.report = html('section', 'results')
    this.resultTitle = html('h2', 'result-title')
    this.resultTime = html('p', 'result-time')
    this.splits = html('dl', 'splits')
    this.statistics = html('dl', 'statistics')
    const resultDetails = html('div', 'result-detail')
    const resultHeader = html('div', 'result-header')
    this.report.setAttribute('aria-label', 'Race results')
    resultHeader.append(this.resultTitle, this.resultTime)
    resultDetails.append(this.splits, this.statistics)
    this.report.append(resultHeader, resultDetails)
    // The shift stamp can outlive the instruments while a blown engine plays out.
    this.hud.append(this.live, this.shiftFeedback, this.report, this.timers)
    root.append(this.hud)

    this.outline.mark(0)
    this.setState('hidden')
  }
}

export { type RaceFrame, type RaceResult, trackDistance, trackPreview } from './race-display.ts'
