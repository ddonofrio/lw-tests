export interface LobbyState {
  self: string
  rooms: { id: string; host: string; track: string; count: number; full?: boolean }[]
  room?: {
    id: string
    host: string
    track: string
    players: { id: string; nickname: string; plate: string; ready: boolean; car: string; ai?: boolean }[]
    startAt?: number
    restartVersion?: number
    vote?: {
      proposer: string
      startedAt: number
      expiresAt: number
      status: 'open' | 'approved' | 'rejected' | 'expired'
      eligible: number
      votes: { id: string; nickname: string; choice: 'yes' | 'no' }[]
    }
  }
}

const cars = new Map([
  ['hatch', 'Rally Hatch'],
  ['torino', 'Torino'],
  ['mini', 'Mini Cooper'],
])

export function createMultiplayerMenu(...args: ConstructorParameters<typeof MultiplayerMenuSession>) {
  return new MultiplayerMenuSession(...args).api()
}

class MultiplayerMenuSession {
  modes
  signal
  action
  document
  view
  state: LobbyState
  browsing = false
  panel
  title
  list
  lineup
  commands
  notice
  timeout!: number | undefined
  controls: HTMLButtonElement[] = []
  lastView = ''
  constructor(root: HTMLElement, modes: HTMLElement, signal: AbortSignal, action: (name: string, value?: string) => void) {
    this.modes = modes
    this.signal = signal
    this.action = action

    this.document = root.ownerDocument
    this.view = this.document.defaultView!
    this.state = { self: '', rooms: [] }

    const entry = this.button('open', 'MULTIPLAYER')
    entry.dataset.mode = 'multiplayer'
    modes.querySelector('[data-mode="race"]')!.after(entry)

    this.panel = this.element('section', 'menu')
    this.panel.setAttribute('aria-label', 'Multiplayer')
    this.panel.hidden = true
    this.title = this.element('h1', 'title')
    this.list = this.element('div', 'list')
    this.lineup = this.element('div', 'lineup')
    this.lineup.setAttribute('role', 'group')
    this.lineup.setAttribute('aria-label', 'Select car')
    this.commands = this.element('div', 'commands')
    this.panel.append(this.title, this.list, this.lineup, this.commands)

    this.notice = this.element('div', 'notice')
    this.notice.setAttribute('role', 'status')
    this.notice.hidden = true
    root.append(this.panel, this.notice)
    this.updateRoom(signal, entry)
  }

  element = <K extends keyof HTMLElementTagNameMap>(tag: K, name: string, label?: string) => {
    const node = this.document.createElement(tag)
    node.className = 'srb-mp-' + name
    if (label !== undefined) node.textContent = label
    return node
  }

  button = (name: string, label: string, value?: string) => {
    const node = this.element('button', name, label)
    node.type = 'button'
    node.dataset.action = name
    if (value !== undefined) node.dataset.value = value
    node.addEventListener('click', () => {
      if (this.signal.aborted) return
      if (name === 'browse' || name === 'back') {
        this.browsing = name === 'browse'
        this.draw()
      } else if (name === 'open') {
        if (!this.modes.hidden) this.action('open')
      } else if (value === undefined) this.action(name)
      else this.action(name, value)
    })
    return node
  }

  announce = (line: HTMLElement) => {
    this.view.clearTimeout(this.timeout)
    this.notice.replaceChildren(line)
    this.notice.hidden = false
    this.timeout = this.view.setTimeout(() => {
      this.notice.hidden = true
    }, 5000)
  }

  draw = () => {
    const owner = this
    const { room, rooms, self } = this.state
    const stage = room ? 'party' : this.browsing ? 'rooms' : 'choice'
    const snapshot = JSON.stringify([stage, self, room ?? (this.browsing ? rooms : null)])
    if (snapshot === this.lastView) return
    this.lastView = snapshot
    const previous = this.controls.find(node => node === this.document.activeElement)
    const sameStage = this.panel.dataset.stage === stage
    this.panel.dataset.stage = stage
    this.title.textContent = room ? room.track : this.browsing ? 'JOIN' : 'MULTIPLAYER'
    this.lineup.hidden = !room
    this.controls = []
    function control(name: string, label: string, value?: string) {
      const node = owner.button(name, label, value)
      owner.controls.push(node)
      return node
    }

    let first: HTMLButtonElement | undefined
    if (room) {
      const host = self === room.host
      const me = room.players.find(player => player.id === self)
      first = this.drawRoom(room, self, control, first, host, me)
    } else if (this.browsing) {
      this.showDrivers(rooms, control)
      if (!rooms.length) this.list.append(this.element('span', 'empty', 'NO OPEN RACES'))
      this.commands.replaceChildren(control('back', 'BACK'))
    } else {
      this.list.replaceChildren(control('browse', 'JOIN'), control('create', 'CREATE'))
      this.commands.replaceChildren(control('close', 'BACK'))
    }
    const focused =
      sameStage &&
      previous &&
      this.controls.find(
        node => !node.disabled && node.dataset.action === previous.dataset.action && node.dataset.value === previous.dataset.value,
      )
    if (!sameStage) this.list.scrollTop = 0
    if (!sameStage || previous) {
      const target = focused || (first && !first.disabled ? first : this.controls.find(node => !node.disabled))
      target?.focus({ preventScroll: true })
    }
  }

  onOpen = () => {
    this.browsing = false
    this.panel.hidden = false
    this.panel.dataset.stage = ''
    this.lastView = ''
    this.draw()
  }

  onClose = () => {
    this.panel.hidden = true
  }

  onUpdate = (next: LobbyState) => {
    this.state = next
    if (this.state.room) this.browsing = false
    if (!this.panel.hidden) this.draw()
  }

  onBack = () => {
    if (this.panel.hidden) return
    if (this.state.room) this.action('leave')
    else if (this.browsing) {
      this.browsing = false
      this.draw()
    } else this.action('close')
  }

  onNotice = (nickname: string) => {
    const line = this.button('open', nickname + ' started a race')
    line.disabled = !!this.modes.hidden
    line.append(this.element('strong', 'tag', ' · MULTIPLAYER'))
    this.announce(line)
  }

  onError = (message: string) => {
    this.announce(this.element('span', 'error', message))
  }

  api() {
    const owner = this
    return {
      open: this.onOpen,
      close: this.onClose,
      get visible() {
        return !owner.panel.hidden
      },
      update: this.onUpdate,
      back: this.onBack,
      notice: this.onNotice,
      error: this.onError,
    }
  }

  drawRoom(
    room: {
      id: string
      host: string
      track: string
      players: { id: string; nickname: string; plate: string; ready: boolean; car: string; ai?: boolean }[]
      startAt?: number
    },
    self: string,
    control: (name: string, label: string, value?: string) => HTMLButtonElement,
    first: HTMLButtonElement | undefined,
    host: boolean,
    me: { id: string; nickname: string; plate: string; ready: boolean; car: string; ai?: boolean } | undefined,
  ) {
    const locked = room.startAt !== undefined
    this.drawDrivers(room, self, control, host, locked)
    this.list.dataset.host = String(host)
    this.lineup.replaceChildren(
      ...Array.from(cars, ([model, name]) => {
        const car = control('car', name, model)
        car.setAttribute('aria-pressed', String(me?.car === model))
        car.disabled = locked
        return car
      }),
    )
    const ready = control('ready', me?.ready ? 'UNREADY' : 'READY')
    ready.setAttribute('aria-pressed', String(!!me?.ready))
    ready.disabled = locked || !me
    this.commands.replaceChildren(ready)
    first = ready
    if (host) {
      const add = control('addAI', '+ ADD AI')
      add.disabled = locked || room.players.length >= 6
      const start = control('start', 'START')
      start.disabled = locked || !me || room.players.length < 2 || !room.players.every(player => player.ready)
      this.commands.append(add, start)
    }
    this.commands.append(control('leave', 'LEAVE'))
    return first
  }

  drawDrivers(
    room: {
      id: string
      host: string
      track: string
      players: { id: string; nickname: string; plate: string; ready: boolean; car: string; ai?: boolean }[]
      startAt?: number
    },
    self: string,
    control: (name: string, label: string, value?: string) => HTMLButtonElement,
    host: boolean,
    locked: boolean,
  ) {
    this.list.replaceChildren(
      ...room.players.map(player => {
        const row = this.element('div', 'driver')
        row.dataset.self = String(player.id === self)
        const identity = this.element('span', 'identity')
        identity.append(this.element('bdi', 'name', player.nickname), this.element('bdi', 'plate', player.plate))
        if (player.id === room.host) identity.append(this.element('span', 'host', 'HOST'))
        if (player.ai) identity.append(this.element('span', 'ai', 'AI'))
        row.append(
          identity,
          this.element('span', 'model', cars.get(player.car)),
          this.element('span', player.ready ? 'confirmed' : 'waiting', player.ready ? 'READY' : player.ai ? 'LOADING' : 'WAITING'),
        )
        if (host && player.id !== self) {
          const kick = control('kick', 'KICK', player.id)
          kick.setAttribute('aria-label', 'Kick ' + player.nickname)
          kick.disabled = locked
          row.append(kick)
        }
        return row
      }),
    )
  }

  showDrivers(
    rooms: { id: string; host: string; track: string; count: number; full?: boolean }[],
    control: (name: string, label: string, value?: string) => HTMLButtonElement,
  ) {
    this.list.replaceChildren(
      ...rooms.map(({ id, host, track, count, full }) => {
        const join = control('join', '', id)
        join.disabled = !!full
        join.append(
          this.element('bdi', 'name', host),
          this.element('span', 'model', track),
          this.element('span', 'count', count + (count === 1 ? ' DRIVER' : ' DRIVERS')),
          this.element('strong', 'tag', full ? 'FULL' : 'JOIN'),
        )
        return join
      }),
    )
  }

  updateRoom(signal: AbortSignal, entry: HTMLButtonElement) {
    // Avoid replacing a pressed button when a poll repeats the visible state.

    this.panel.addEventListener(
      'keydown',
      event => {
        const step =
          event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0
        if (!step) return
        event.preventDefault()
        const enabled = this.controls.filter(node => !node.disabled)
        const index = enabled.findIndex(node => node === this.document.activeElement)
        enabled[(index + step + enabled.length) % enabled.length].focus()
      },
      { signal },
    )
    signal.addEventListener(
      'abort',
      () => {
        this.view.clearTimeout(this.timeout)
        entry.remove()
        this.panel.remove()
        this.notice.remove()
      },
      { once: true },
    )
  }
}
