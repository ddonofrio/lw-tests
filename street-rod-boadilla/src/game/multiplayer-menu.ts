export interface LobbyState {
  self: string
  rooms: { id: string; host: string; track: string; count: number; full?: boolean }[]
  room?: {
    id: string
    host: string
    track: string
    players: { id: string; nickname: string; plate: string; ready: boolean; car: string; ai?: boolean }[]
    startAt?: number
  }
}

const cars = new Map([['hatch', 'Rally Hatch'], ['torino', 'Torino'], ['mini', 'Mini Cooper']])

export function createMultiplayerMenu(root: HTMLElement, modes: HTMLElement, signal: AbortSignal,
  action: (name: string, value?: string) => void) {
  const document = root.ownerDocument
  const view = document.defaultView!
  let state: LobbyState = { self: '', rooms: [] }
  let browsing = false

  function element<K extends keyof HTMLElementTagNameMap>(tag: K, name: string, label?: string) {
    const node = document.createElement(tag)
    node.className = 'srb-mp-' + name
    if (label !== undefined) node.textContent = label
    return node
  }

  function button(name: string, label: string, value?: string) {
    const node = element('button', name, label)
    node.type = 'button'
    node.dataset.action = name
    if (value !== undefined) node.dataset.value = value
    node.addEventListener('click', () => {
      if (signal.aborted) return
      if (name === 'browse' || name === 'back') {
        browsing = name === 'browse'
        draw()
      } else if (name === 'open') {
        if (!modes.hidden) action('open')
      } else if (value === undefined) action(name)
      else action(name, value)
    })
    return node
  }

  const entry = button('open', 'MULTIPLAYER')
  entry.dataset.mode = 'multiplayer'
  modes.querySelector('[data-mode="race"]')!.after(entry)

  const panel = element('section', 'menu')
  panel.setAttribute('aria-label', 'Multiplayer')
  panel.hidden = true
  const title = element('h1', 'title')
  const list = element('div', 'list')
  const lineup = element('div', 'lineup')
  lineup.setAttribute('role', 'group')
  lineup.setAttribute('aria-label', 'Select car')
  const commands = element('div', 'commands')
  panel.append(title, list, lineup, commands)

  const notice = element('div', 'notice')
  notice.setAttribute('role', 'status')
  notice.hidden = true
  root.append(panel, notice)
  let timeout: number | undefined
  function announce(line: HTMLElement) {
    view.clearTimeout(timeout)
    notice.replaceChildren(line)
    notice.hidden = false
    timeout = view.setTimeout(() => { notice.hidden = true }, 5000)
  }

  // Avoid replacing a pressed button when a poll repeats the visible state.
  let controls: HTMLButtonElement[] = []
  let lastView = ''
  function draw() {
    const { room, rooms, self } = state
    const stage = room ? 'party' : browsing ? 'rooms' : 'choice'
    const snapshot = JSON.stringify([stage, self, room ?? (browsing ? rooms : null)])
    if (snapshot === lastView) return
    lastView = snapshot
    const previous = controls.find(node => node === document.activeElement)
    const sameStage = panel.dataset.stage === stage
    panel.dataset.stage = stage
    title.textContent = room ? room.track : browsing ? 'JOIN' : 'MULTIPLAYER'
    lineup.hidden = !room
    controls = []
    function control(name: string, label: string, value?: string) {
      const node = button(name, label, value)
      controls.push(node)
      return node
    }

    let first: HTMLButtonElement | undefined
    if (room) {
      const host = self === room.host
      const me = room.players.find(player => player.id === self)
      const locked = room.startAt !== undefined
      list.replaceChildren(...room.players.map(player => {
        const row = element('div', 'driver')
        row.dataset.self = String(player.id === self)
        const identity = element('span', 'identity')
        identity.append(element('bdi', 'name', player.nickname), element('bdi', 'plate', player.plate))
        if (player.id === room.host) identity.append(element('span', 'host', 'HOST'))
        if (player.ai) identity.append(element('span', 'ai', 'AI'))
        row.append(identity, element('span', 'model', cars.get(player.car)),
          element('span', player.ready ? 'confirmed' : 'waiting', player.ready ? 'READY' : player.ai ? 'LOADING' : 'WAITING'))
        if (host && player.id !== self) {
          const kick = control('kick', 'KICK', player.id)
          kick.setAttribute('aria-label', 'Kick ' + player.nickname)
          kick.disabled = locked
          row.append(kick)
        }
        return row
      }))
      list.dataset.host = String(host)
      lineup.replaceChildren(...Array.from(cars, ([model, name]) => {
        const car = control('car', name, model)
        car.setAttribute('aria-pressed', String(me?.car === model))
        car.disabled = locked
        return car
      }))
      const ready = control('ready', me?.ready ? 'UNREADY' : 'READY')
      ready.setAttribute('aria-pressed', String(!!me?.ready))
      ready.disabled = locked || !me
      commands.replaceChildren(ready)
      first = ready
      if (host) {
        const add = control('addAI', '+ ADD AI')
        add.disabled = locked || room.players.length >= 6
        const start = control('start', 'START')
        start.disabled = locked || !me || room.players.length < 2 || !room.players.every(player => player.ready)
        commands.append(add, start)
      }
      commands.append(control('leave', 'LEAVE'))
    } else if (browsing) {
      list.replaceChildren(...rooms.map(({ id, host, track, count, full }) => {
        const join = control('join', '', id)
        join.disabled = !!full
        join.append(element('bdi', 'name', host), element('span', 'model', track),
          element('span', 'count', count + (count === 1 ? ' DRIVER' : ' DRIVERS')), element('strong', 'tag', full ? 'FULL' : 'JOIN'))
        return join
      }))
      if (!rooms.length) list.append(element('span', 'empty', 'NO OPEN RACES'))
      commands.replaceChildren(control('back', 'BACK'))
    } else {
      list.replaceChildren(control('browse', 'JOIN'), control('create', 'CREATE'))
      commands.replaceChildren(control('close', 'BACK'))
    }
    const focused = sameStage && previous && controls.find(node => !node.disabled &&
      node.dataset.action === previous.dataset.action && node.dataset.value === previous.dataset.value)
    if (!sameStage) list.scrollTop = 0
    if (!sameStage || previous) {
      const target = focused || (first && !first.disabled ? first : controls.find(node => !node.disabled))
      target?.focus({ preventScroll: true })
    }
  }

  panel.addEventListener('keydown', event => {
    const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 :
      event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0
    if (!step) return
    event.preventDefault()
    const enabled = controls.filter(node => !node.disabled)
    const index = enabled.findIndex(node => node === document.activeElement)
    enabled[(index + step + enabled.length) % enabled.length].focus()
  }, { signal })
  signal.addEventListener('abort', () => {
    view.clearTimeout(timeout)
    entry.remove()
    panel.remove()
    notice.remove()
  }, { once: true })

  return {
    open() {
      browsing = false
      panel.hidden = false
      panel.dataset.stage = ''
      lastView = ''
      draw()
    },
    close() { panel.hidden = true },
    get visible() { return !panel.hidden },
    update(next: LobbyState) {
      state = next
      if (state.room) browsing = false
      if (!panel.hidden) draw()
    },
    back() {
      if (panel.hidden) return
      if (state.room) action('leave')
      else if (browsing) { browsing = false; draw() }
      else action('close')
    },
    notice(nickname: string) {
      const line = button('open', nickname + ' started a race')
      line.disabled = !!modes.hidden
      line.append(element('strong', 'tag', ' · MULTIPLAYER'))
      announce(line)
    },
    error(message: string) { announce(element('span', 'error', message)) },
  }
}
