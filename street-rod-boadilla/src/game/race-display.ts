import type { TrackPoint, Track } from '../track.ts'
import type { RadioCommand } from './controls.ts'
import { trackBackdrop } from './track-backdrop.ts'
import type { Route } from './ai/route.ts'

export type RaceFrame = {
  point: TrackPoint
  heading: number
  elapsed: number
  remaining: number
  budget: number
  countdown?: number
  checkpoint: number
  splits: readonly number[]
  turn?: 'left' | 'right'
  offTrack?: boolean
}

export type RaceResult = {
  outcome: 'finish' | 'wreck' | 'timeout' | 'falseStart' | 'engine'
  elapsed: number
  splits: readonly number[]
  topSpeed: number
  distance: number
}

const svgNamespace = 'http://www.w3.org/2000/svg'

export const checkpointNoticeSeconds = 1.05

export const turnNoticeSeconds = 1.5

export const shiftNoticeMilliseconds = 1120

export function html<Tag extends keyof HTMLElementTagNameMap>(tag: Tag, name: string, text?: string) {
  const element = document.createElement(tag)
  element.className = `srb-race-${name}`
  if (text !== undefined) element.textContent = text
  return element
}

export function svg<Tag extends keyof SVGElementTagNameMap>(tag: Tag, name: string, attributes: Record<string, string> = {}) {
  const element = document.createElementNS(svgNamespace, tag)
  element.setAttribute('class', `srb-race-${name}`)
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value)
  return element
}

export function createRadioHud(...args: ConstructorParameters<typeof RadioHudSession>) {
  return new RadioHudSession(...args).api()
}

class RadioHudSession {
  radio
  dial
  title
  volume
  percent
  segments
  keys
  pressed!: HTMLElement | undefined
  releaseTimer!: ReturnType<typeof setTimeout> | undefined
  constructor() {
    this.radio = html('section', 'radio')
    this.radio.dataset.visible = 'false'
    this.radio.setAttribute('aria-label', 'Car radio')

    const deck = html('div', 'radio-deck')
    deck.setAttribute('aria-hidden', 'true')
    this.dial = html('div', 'radio-dial')
    const socket = html('div', 'radio-socket')
    socket.append(this.dial)
    const tape = html('div', 'radio-tape')
    tape.setAttribute('aria-hidden', 'true')
    deck.append(html('div', 'radio-brand', 'SRB'), socket, tape)
    const display = html('div', 'radio-display')
    this.title = html('span', 'radio-title')
    this.title.setAttribute('role', 'status')

    this.volume = html('div', 'radio-volume')
    this.volume.setAttribute('role', 'meter')
    this.volume.setAttribute('aria-label', 'Volume')
    this.volume.setAttribute('aria-valuemin', '0')
    this.volume.setAttribute('aria-valuemax', '100')
    const bars = html('span', 'radio-bars')
    this.percent = html('span', 'radio-percent')
    bars.setAttribute('aria-hidden', 'true')
    this.percent.setAttribute('aria-hidden', 'true')
    this.segments = Array.from({ length: 10 }, () => html('span', 'radio-segment'))
    bars.append(...this.segments)
    this.volume.append(bars, this.percent)

    const controls = html('ul', 'radio-controls')
    controls.setAttribute('aria-label', 'Radio keys')
    const actions = [
      ['volumeUp', 'VOL+', 'Volume up'],
      ['volumeDown', 'VOL−', 'Volume down'],
      ['previous', 'PREV', 'Previous song'],
      ['next', 'NEXT', 'Next song'],
    ] as const
    this.keys = new Map<RadioCommand, HTMLElement>()
    actions.forEach(([command, action, label], index) => {
      const control = html('li', 'radio-control')
      control.setAttribute('aria-label', `${index + 1}: ${label}`)
      control.append(html('kbd', 'radio-key', String(index + 1)), html('span', 'radio-action', action))
      controls.append(control)
      this.keys.set(command, control)
    })
    display.append(this.title, this.volume)
    this.radio.append(deck, display, controls)
  }

  release = () => {
    clearTimeout(this.releaseTimer)
    if (this.pressed) this.pressed.dataset.pressed = 'false'
    this.pressed = undefined
  }

  api() {
    const owner = this
    return {
      element: owner.radio,
      clear() {
        owner.release()
        owner.radio.dataset.visible = 'false'
        owner.title.textContent = ''
      },
      show(song: string | null, level = 1, command: RadioCommand = 'toggle') {
        const value = Math.round(Math.max(0, Math.min(1, level)) * 100)
        owner.release()
        owner.pressed = owner.keys.get(command)
        if (owner.pressed) {
          owner.pressed.dataset.pressed = 'true'
          owner.releaseTimer = setTimeout(owner.release, 180)
        }
        owner.dial.style.transform = `rotate(${(value * 27) / 10 - 135}deg)`
        const name = song ?? 'Radio Off'
        if (owner.title.textContent !== name) owner.title.textContent = name
        owner.radio.dataset.playing = String(song !== null)
        owner.volume.setAttribute('aria-valuenow', String(value))
        owner.percent.textContent = `${value}%`
        owner.segments.forEach((segment, index) => {
          segment.dataset.lit = String(index < Math.ceil(value / 10))
        })
        owner.radio.dataset.visible = 'true'
      },
    }
  }
}

export function clockText(seconds: number) {
  const milliseconds = Math.max(0, Math.round(seconds * 1000))
  const minutes = Math.floor(milliseconds / 60000)
  const wholeSeconds = String(Math.floor(milliseconds / 1000) % 60).padStart(2, '0')
  const fraction = String(milliseconds % 1000).padStart(3, '0')
  return `${minutes}:${wholeSeconds}.${fraction}`
}

function coursePoints(track: Track) {
  return track.legs.map(leg => {
    const steps = Math.min(600, Math.ceil(leg.lengthMeters / 4))
    return Array.from({ length: steps + 1 }, (_, step) => leg.sample((leg.lengthMeters * step) / steps).point)
  })
}

function courseMap(track: Track, legs: TrackPoint[][], project: (point: TrackPoint) => TrackPoint) {
  const course = svg('g', 'map-course')
  const route = legs
    .map(points =>
      points
        .map((point, index) => {
          const [x, y] = project(point)
          return `${index ? 'L' : 'M'}${x.toFixed(2)},${y.toFixed(2)}`
        })
        .join(''),
    )
    .join('')
  course.append(svg('path', 'route-edge', { d: route }), svg('path', 'route', { d: route }))

  const marker = (name: string, point: TrackPoint) => {
    const [x, y] = project(point)
    const mark = svg('g', name, { transform: `translate(${x} ${y})` })
    course.append(mark)
    return mark
  }
  const checkpoints = track.checkpoints.map(({ point }) => {
    const mark = marker('checkpoint', point)
    mark.append(svg('path', 'checkpoint-shape', { d: 'M0,-4.4 4.4,0 0,4.4 -4.4,0Z' }))
    return mark
  })
  marker('start', track.start.point).append(svg('circle', 'start-shape', { r: '3.2' }))
  const finish = marker('finish', track.finish.point)
  if ('lengthMeters' in track) {
    const [dx, dz] = track.finish.direction
    const degrees = (Math.atan2(dz, dx) * 180) / Math.PI
    appendFinish(finish, degrees)
  }
  finish.append(
    svg('path', 'finish-pole', { d: 'M0 0V-10', stroke: '#09121d', 'stroke-width': '1.8' }),
    svg('rect', 'finish-shape', { x: '0', y: '-10', width: '8.4', height: '6.6', rx: '.6' }),
    svg('path', 'finish-checks', {
      transform: 'translate(4.2 -6.7)',
      d: 'M-3.3,-2.4h2.2V0h-2.2ZM1.1,-2.4h2.2V0H1.1ZM-1.1,0h2.2v2.4h-2.2Z',
    }),
  )
  return { course, checkpoints }
}

function appendFinish(finish: SVGGElement, degrees: number) {
  finish.append(
    svg('path', 'finish-line', {
      d: 'M0 -5.6V5.6',
      transform: `rotate(${degrees})`,
      fill: 'none',
      stroke: 'var(--race-ink)',
      'stroke-width': '1.8',
      'stroke-linecap': 'round',
    }),
  )
}

function overviewMap(track: Track, legs: TrackPoint[][], width: number, height: number, padding: number) {
  let west = Infinity,
    east = -Infinity,
    north = Infinity,
    south = -Infinity
  for (const leg of legs)
    for (const [x, z] of leg) {
      west = Math.min(west, x)
      east = Math.max(east, x)
      north = Math.min(north, z)
      south = Math.max(south, z)
    }
  const scale = Math.min((width - padding * 2) / (east - west), (height - padding * 2) / (south - north))
  const centreX = (east + west) / 2,
    centreZ = (south + north) / 2
  const map = svg('svg', 'map-outline', { viewBox: `0 0 ${width} ${height}`, 'aria-hidden': 'true' })
  const project = ([x, z]: TrackPoint): TrackPoint => [width / 2 + (x - centreX) * scale, height / 2 + (z - centreZ) * scale]
  const name = track.name.toLowerCase()
  if (name === 'track 1' || name === 'track 2') map.append(trackBackdrop(project, name))
  map.append(courseMap(track, legs, project).course)
  return map
}

export function trackDistance(route: Route) {
  const metres = Math.min(...route.branches.map(branch => branch.length))
  return (metres / 1000).toFixed(2) + ' km'
}

export function trackPreview(track: Track): SVGSVGElement {
  return overviewMap(track, coursePoints(track), 480, 340, 30)
}

export function liveMap(track: Track) {
  const map = svg('svg', 'live-map', { viewBox: '0 0 250 222', 'aria-hidden': 'true' })
  const legs = coursePoints(track)
  const project = ([x, z]: TrackPoint): TrackPoint => [x * 0.14, z * 0.14]
  const { course, checkpoints } = courseMap(track, legs, project)
  const bounds = legs.flat().map(project)
  const centreX = 125,
    centreY = 130
  const car = svg('g', 'car', { transform: `translate(${centreX} ${centreY + 8})` })
  car.append(svg('path', 'car-pointer', { d: 'M0,-10 6,7 0,4 -6,7Z' }))
  map.append(course, car)
  return {
    map,
    move(point: TrackPoint, heading: number) {
      const [x, y] = project(point)
      const degrees = -90 - (heading * 180) / Math.PI
      // Fit the complete outline around the fixed player, with more room ahead than behind.
      const cos = Math.cos(heading),
        sin = Math.sin(heading)
      let extent = 0.65
      for (const [px, py] of bounds) {
        const dx = px - x,
          dy = py - y
        const across = dy * cos - dx * sin,
          ahead = dx * cos + dy * sin
        extent = Math.max(extent, Math.abs(across) / 116, ahead / 121, -ahead / 83)
      }
      const zoom = 1 / extent
      course.setAttribute('transform', `translate(${centreX} ${centreY}) rotate(${degrees}) scale(${zoom}) translate(${-x} ${-y})`)
    },
    mark(completed: number) {
      checkpoints.forEach((mark, index) =>
        mark.setAttribute('data-state', index < completed ? 'passed' : index === completed ? 'next' : 'pending'),
      )
    },
  }
}
