import { MathUtils, Vector3, type PerspectiveCamera } from 'three'
import { angleBetween } from './chase.ts'
import { garageView, pickBay, type Bay } from './garage.ts'

// The buttons label the cars in screen order. The cars themselves are targets too.
export function garagePicker(...args: ConstructorParameters<typeof GaragePickerSession>) {
  return new GaragePickerSession(...args).api()
}

class GaragePickerSession {
  camera
  bays
  reduced
  panel
  order
  focus!: Bay | undefined
  pan = 0
  incoming = 0
  target!: Vector3
  offset!: Vector3
  buttons!: HTMLButtonElement[]
  constructor(
    root: HTMLElement,
    camera: PerspectiveCamera,
    bays: Bay[],
    reduced: MediaQueryList,
    signal: AbortSignal,
    choose: (bay: Bay, event: Event) => void,
  ) {
    this.camera = camera
    this.bays = bays
    this.reduced = reduced

    this.panel = document.createElement('section')
    this.panel.className = 'srb-garage'
    this.panel.hidden = true
    const heading = document.createElement('h1')
    heading.className = 'srb-garage-title'
    heading.textContent = 'Select Car'
    const row = document.createElement('div')
    row.className = 'srb-garage-lineup'
    this.panel.append(heading, row)
    root.append(this.panel)

    const overview = garageView(bays, undefined, camera.aspect)
    const right = overview.target.clone().sub(overview.eye).cross(camera.up).normalize()
    this.order = [...bays].sort((a, b) => a.parked.position.dot(right) - b.parked.position.dot(right))

    this.bindPicker(signal, choose, row)
  }

  highlight = (bay?: Bay) => {
    if (bay === this.focus) return
    this.focus = bay
    for (const [i, button] of this.buttons.entries()) button.classList.toggle('is-focused', this.order[i] === this.focus)
    this.panel.classList.toggle('is-aimed', !!this.focus)
  }

  point = (event: MouseEvent) => {
    const rect = this.panel.getBoundingClientRect()
    const x = (2 * (event.clientX - rect.left)) / rect.width - 1
    const y = 1 - (2 * (event.clientY - rect.top)) / rect.height
    this.pan = x
    const label = this.buttons.indexOf(event.target as HTMLButtonElement)
    if (label >= 0) return this.order[label]
    return this.incoming < 0.25 ? pickBay(this.bays, this.camera, x, y) : undefined
  }

  api() {
    const owner = this
    return {
      open(from: Vector3) {
        owner.panel.hidden = false
        owner.focus = undefined
        owner.pan = 0
        owner.incoming = owner.reduced.matches ? 0 : 1
        owner.target.copy(from).y += 0.87
        owner.panel.focus({ preventScroll: true })
      },
      close() {
        owner.highlight()
        owner.panel.hidden = true
        return owner.target
      },
      update(seconds: number) {
        const shot = garageView(owner.bays, owner.reduced.matches ? undefined : owner.focus, owner.camera.aspect)
        const aim = shot.eye.sub(shot.target)
        const end = Math.atan2(aim.z, aim.x) - (owner.reduced.matches ? 0 : owner.pan * 0.095)
        owner.offset.subVectors(owner.camera.position, owner.target)
        const start = Math.atan2(owner.offset.z, owner.offset.x)
        const blend = owner.reduced.matches ? 1 : 1 - Math.exp(-seconds * (owner.incoming > 0.25 ? 5.4 : 7.5))
        owner.incoming *= 1 - blend
        const angle = start + angleBetween(start, end) * blend
        const radius = MathUtils.lerp(Math.hypot(owner.offset.x, owner.offset.z), Math.hypot(aim.x, aim.z), blend)
        owner.target.lerp(shot.target, blend)
        owner.camera.position.set(
          owner.target.x + Math.cos(angle) * radius,
          owner.target.y + MathUtils.lerp(owner.offset.y, aim.y, blend),
          owner.target.z + Math.sin(angle) * radius,
        )
        owner.camera.lookAt(owner.target)
      },
    }
  }

  bindPicker(signal: AbortSignal, choose: (bay: Bay, event: Event) => void, row: HTMLDivElement) {
    this.target = new Vector3()
    this.offset = new Vector3()
    this.buttons = this.order.map(bay => {
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = bay.name
      button.dataset.model = bay.model
      button.addEventListener('focus', () => this.highlight(bay), { signal })
      button.addEventListener('click', event => choose(bay, event), { signal })
      row.append(button)
      return button
    })

    this.panel.addEventListener('pointermove', event => this.highlight(this.point(event)), { signal })
    this.panel.addEventListener(
      'pointerleave',
      () => {
        this.highlight()
        this.pan = 0
      },
      { signal },
    )
    this.panel.addEventListener(
      'click',
      event => {
        if (event.target instanceof HTMLButtonElement) return
        const bay = this.point(event)
        if (bay) choose(bay, event)
      },
      { signal },
    )
    this.panel.addEventListener(
      'keydown',
      event => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
        event.preventDefault()
        const i = this.focus ? this.order.indexOf(this.focus) : event.key === 'ArrowLeft' ? 0 : -1
        this.buttons[(i + (event.key === 'ArrowLeft' ? -1 : 1) + this.order.length) % this.order.length].focus({ preventScroll: true })
      },
      { signal },
    )
    this.panel.tabIndex = -1
  }
}
