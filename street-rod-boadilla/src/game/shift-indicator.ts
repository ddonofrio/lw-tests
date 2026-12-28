import type { Gear } from './course.ts'

const slots: readonly (readonly Gear[])[] = [
  [1, 2],
  [3, 4],
  [5, -1],
]
const allGears: readonly Gear[] = [0, ...slots.flat()]
const gearLabel = (gear: Gear) => (gear === -1 ? 'R' : String(gear || 'N'))
const pitch = 30
const travel = 26
const slotX = (column: number) => 25 + pitch * column
const slotY = (row: number) => 58 + travel * row
const labelOffsetX = 12
const labelOffsetY = 8
const shiftButton = 0
const shiftButtonMask = 1
type Point = { x: number; y: number }

// Mouse distances are CSS pixels. The board layout uses percentages independently.
const columnStep = 32
const slotDepth = 24
const halfway = 14
const centreCapture = 22
const centreRelease = 26
type Lever = { x: number; y: number; column: number; seated: boolean }

function slot(gear: Gear) {
  const index = allGears.indexOf(gear) - 1
  return gear === 0 ? { column: 1, row: 0 } : { column: Math.floor(index / 2), row: index % 2 ? 1 : -1 }
}

function position(gear: Gear) {
  const { column, row } = slot(gear)
  return { x: slotX(column), y: slotY(row) }
}

function labelPosition(gear: Gear) {
  const slot = position(gear)
  // Neutral's label sits on the left end of the bar, its detent in the middle.
  return { x: (gear === 0 ? slotX(0) : slot.x) - labelOffsetX, y: slot.y - labelOffsetY }
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value))
}

function magneticColumn(x: number, column: number) {
  // The centre catches early from either side. A few extra pixels release it.
  if (x <= -centreRelease || (column === 0 && x < -centreCapture)) return 0
  if (x >= centreRelease || (column === 2 && x > centreCapture)) return 2
  return 1
}

function moveOnGate(lever: Lever, dx: number, dy: number): Gear {
  const previousY = lever.y
  lever.y = clamp(previousY + dy, -slotDepth, slotDepth)
  const neutral = Math.abs(lever.y) <= halfway
  // Carry the lateral component of a diagonal through the junction, even if a
  // single pointer event crosses both slots. Pure sideways pushes stay in gear.
  if (neutral || previousY !== lever.y) {
    lever.x = clamp(lever.x + dx, -columnStep, columnStep)
  }
  if (neutral || previousY * lever.y < 0) lever.seated = false
  if (!lever.seated) lever.column = magneticColumn(lever.x, lever.column)
  if (Math.abs(lever.y) === slotDepth) {
    lever.seated = true
    lever.x = (lever.column - 1) * columnStep
  }
  return neutral ? 0 : slots[lever.column][lever.y < 0 ? 0 : 1]
}

export function shiftIndicator(...args: ConstructorParameters<typeof ShiftIndicatorSession>) {
  return new ShiftIndicatorSession(...args).api()
}

class ShiftIndicatorSession {
  options
  canvas
  frame
  labels!: Map<Gear, HTMLElement>
  knob!: HTMLSpanElement
  grab!: { id: number; mouse: Point; lever: Lever } | undefined
  engaged!: Gear | undefined
  candidate!: Gear | undefined
  hazardous = false
  blocked = false
  constructor(
    host: HTMLElement,
    signal: AbortSignal,
    options: {
      canvas: HTMLCanvasElement
      gear: () => Gear
      shift: (gear: Gear) => void
      clutch: (held: boolean) => void
      forecastRpm: (gear: Gear) => number
      acceptsShift: () => boolean
      canEngage: (gear: Gear) => boolean
      sensitivity?: () => number
      mechanicalRpm?: () => number
    },
  ) {
    this.options = options

    const { canvas } = options
    this.canvas = canvas
    this.frame = document.createElement('div')
    this.frame.className = 'srb-game-shifter'
    this.frame.hidden = true
    this.frame.setAttribute('role', 'img')
    host.append(this.frame)

    this.createGate()

    this.canvas.addEventListener(
      'pointerdown',
      event => {
        if (event.button !== shiftButton || event.pointerType === 'touch' || this.grab || !options.acceptsShift()) return
        event.preventDefault()
        this.canvas.setPointerCapture(event.pointerId)
        const current = options.gear()
        const { column, row } = slot(current)
        const lever = { x: (column - 1) * columnStep, y: row * slotDepth, column, seated: row !== 0 }
        this.grab = { id: event.pointerId, mouse: { x: event.clientX, y: event.clientY }, lever }
        this.frame.hidden = false
        this.frame.classList.add('is-grabbed')
        options.clutch(true)
        this.moveLever(position(current))
        this.render(undefined)
      },
      { signal },
    )
    this.bindPointer(signal)
  }

  labelGear = (gear: Gear) => {
    const { x, y } = labelPosition(gear)
    const label = document.createElement('span')
    label.className = 'srb-game-shifter-gear'
    label.style.left = `${x}%`
    label.style.top = `${y}%`
    label.textContent = gearLabel(gear)
    this.labels.set(gear, label)
  }

  moveLever = ({ x, y }: Point) => {
    this.knob.style.left = `${x}%`
    this.knob.style.top = `${y}%`
  }

  render = (next: Gear | undefined) => {
    const current = this.options.gear()
    const locked = next !== undefined && next !== current && !this.options.canEngage(next)
    const danger =
      !locked &&
      next !== undefined &&
      next !== 0 &&
      next !== current &&
      this.options.forecastRpm(next) > (this.options.mechanicalRpm?.() ?? 8000)
    if (this.engaged === current && this.candidate === next && this.hazardous === danger && this.blocked === locked) return

    this.engaged = current
    this.candidate = next
    this.hazardous = danger
    this.blocked = locked
    this.frame.classList.toggle('is-blocked', this.blocked)
    this.frame.classList.toggle('is-hazardous', this.hazardous)
    for (const [value, label] of this.labels) {
      label.classList.toggle('is-engaged', value === this.engaged)
      label.classList.toggle('is-candidate', value === this.candidate && value !== this.engaged)
    }
    const selection = next === undefined || next === current ? '' : `, gear ${gearLabel(next)} ${this.blocked ? 'locked' : 'selected'}`
    this.frame.setAttribute(
      'aria-label',
      `Gear lever, gear ${gearLabel(current)} engaged${selection}${this.hazardous ? ', over-rev risk' : ''}`,
    )
  }

  clear = () => {
    if (!this.grab) return
    const { id } = this.grab
    this.grab = undefined
    this.frame.hidden = true
    this.frame.classList.remove('is-grabbed')
    this.moveLever(position(this.options.gear()))
    this.render(undefined)
    if (this.canvas.hasPointerCapture(id)) this.canvas.releasePointerCapture(id)
    this.options.clutch(false)
  }

  preview = (held: NonNullable<typeof this.grab>, event: MouseEvent) => {
    const mouse = { x: event.clientX, y: event.clientY }
    const sensitivity = this.options.sensitivity?.() ?? 1
    const next = moveOnGate(held.lever, (mouse.x - held.mouse.x) * sensitivity, (mouse.y - held.mouse.y) * sensitivity)
    held.mouse = mouse
    if (next === 0) {
      const { x, y, column } = held.lever
      const row = Math.abs(y) <= 4 ? 0 : y / slotDepth
      const lateral = row === 0 && column !== 1 ? 1 + x / columnStep : column
      this.moveLever({ x: slotX(lateral), y: slotY(row) })
    } else {
      this.moveLever(position(next))
    }
    this.render(next)
    return next
  }

  release = (event: MouseEvent) => {
    if (event.button !== shiftButton || !this.grab) return
    const next = this.preview(this.grab, event)
    if (next !== this.options.gear() && !this.blocked && this.options.acceptsShift()) this.options.shift(next)
    this.clear()
  }

  api() {
    const owner = this
    return {
      clear: owner.clear,
      refresh: () => {
        if (owner.grab) owner.render(owner.candidate)
      },
    }
  }

  bindPointer(signal: AbortSignal) {
    this.canvas.addEventListener(
      'pointermove',
      event => {
        if (this.grab?.id !== event.pointerId) return
        if (event.buttons & shiftButtonMask) this.preview(this.grab, event)
        // Releasing the shift button while another stays down produces pointermove instead of pointerup.
        else if (event.button === shiftButton && event.buttons) this.release(event)
        else this.clear()
      },
      { signal },
    )
    this.canvas.addEventListener(
      'pointerup',
      event => {
        if (this.grab?.id === event.pointerId) this.release(event)
      },
      { signal },
    )
    window.addEventListener('mouseup', this.release, { signal })
    for (const type of ['pointercancel', 'lostpointercapture'] as const) {
      this.canvas.addEventListener(
        type,
        event => {
          if (this.grab?.id === event.pointerId) this.clear()
        },
        { signal },
      )
    }
    window.addEventListener('blur', this.clear, { signal })
    window.addEventListener(
      'keydown',
      event => {
        if (event.code === 'Escape') this.clear()
      },
      { signal },
    )
    document.addEventListener('visibilitychange', this.clear, { signal })
    signal.addEventListener('abort', this.clear, { once: true })
  }

  createGate() {
    this.labels = new Map<Gear, HTMLElement>()

    let gate = `M${slotX(0)} ${slotY(0)}H${slotX(slots.length - 1)}`
    this.labelGear(0)
    for (const [column, gears] of slots.entries()) {
      gate += `M${slotX(column)} ${slotY(-1)}V${slotY(gears.length - 1)}`
      gears.forEach(this.labelGear)
    }
    const nodes = allGears
      .map(gear => {
        const { x, y } = position(gear)
        return `<circle cx="${x}" cy="${y}" r="2.6"/>`
      })
      .join('')
    this.frame.innerHTML = `
    <svg class="srb-game-shifter-gate" viewBox="0 0 100 100" preserveAspectRatio="none" fill="none" stroke-linecap="round">
      <path d="${gate}" vector-effect="non-scaling-stroke"/>
      <path d="${gate}" vector-effect="non-scaling-stroke"/>
      ${nodes}
    </svg>`
    this.knob = document.createElement('span')
    this.knob.className = 'srb-game-shifter-knob'
    this.knob.innerHTML = `
    <svg viewBox="0 0 32 32" stroke="currentColor" stroke-width="2.4" stroke-linecap="round">
      <path d="M5 6V26 M16 6V26 M27 6V26 M5 16H27"/>
    </svg>`
    this.frame.append(...this.labels.values(), this.knob)
  }
}
