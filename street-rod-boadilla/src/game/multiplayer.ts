import type { CarModel } from './car-physics.ts'
import type { Drive } from './course.ts'
import type { LobbyState } from './multiplayer-menu.ts'
import type { RivalPose } from './multiplayer-physics.ts'
import type { Profile } from './player.ts'
import type { RaceResult } from './race-hud.ts'

export type AiUpdate = {
  room: string
  id: string
  poseAt: number
  pose: RivalPose
  result?: { outcome: string; elapsed: number }
}
type Driver = Omit<NonNullable<LobbyState['room']>['players'][number], 'car'> & {
  car: CarModel
  pose?: RivalPose
  poseAt?: number
  result?: { outcome: string; elapsed: number }
}
export type Party = Omit<NonNullable<LobbyState['room']>, 'players'> & { players: Driver[] }
export type RoomState = Omit<LobbyState, 'room'> & {
  room?: Party
  now: number
  notice?: { id: string; nickname: string }
  kicked?: boolean
}
type Command = {
  action: string
  value?: string
  pose?: RivalPose
  result?: Pick<RaceResult, 'outcome' | 'elapsed'>
  udp?: boolean
  restartVersion?: number
  proposal?: number
}

export const pulloutSeconds = 2.5

export { gridArrival } from './engine/staging.ts'

export function projectRival(pose: RivalPose, age: number): RivalPose {
  const dt = Math.min(0.18, Math.max(0, age))
  return { ...pose, x: pose.x + pose.vx * dt, z: pose.z + pose.vz * dt, grace: pose.grace || age > 0.5 }
}

export function drivingPose(id: string, drive: Drive): RivalPose {
  return {
    id,
    car: drive.model,
    x: drive.point[0],
    z: drive.point[1],
    y: drive.bodyY,
    heading: drive.heading,
    vx: drive.vx,
    vz: drive.vz,
    speed: drive.speed,
    steering: drive.steering,
    grace: drive.collisionGrace > 0,
  }
}

export async function sendRoom(profile: Profile, command: Command, send = fetch, now = () => performance.now()) {
  const sent = now()
  const response = await send('./api/rooms', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    mode: 'same-origin',
    cache: 'no-store',
    signal: AbortSignal.timeout(3500),
    keepalive: command.action === 'leave' || command.action === 'finish',
    body: JSON.stringify({ profile, ...command }),
  })
  const state = (await response.json()) as RoomState & { error?: string }
  if (!response.ok) throw Error(state.error || 'Race unavailable')
  const received = now()
  const start = state.room?.startAt === undefined ? undefined : (sent + received) / 2 + state.room.startAt - state.now
  return { state, start }
}

type Connection = {
  identity(): Profile | undefined
  inMenu(): boolean
  pose(): RivalPose | undefined
  receive(state: RoomState, start: number | undefined): void
  correction?(packet: AiUpdate, age: number): void
  error(message: string): void
}

// Send one request at a time. Never queue positions behind an outstanding request.
export function raceConnection(...args: ConstructorParameters<typeof RaceConnectionSession>) {
  return new RaceConnectionSession(...args).api()
}

class RaceConnectionSession {
  signal
  host
  commands: Command[] = []
  busy = false
  inRoom = false
  offline = false
  link!: RTCPeerConnection | undefined
  party!: string | undefined
  clockOffset = 0
  restartVersion = 0
  proposal?: number
  received
  timer!: ReturnType<typeof setTimeout>
  constructor(signal: AbortSignal, host: Connection) {
    this.signal = signal
    this.host = host

    this.received = new Map<string, number>()

    window.addEventListener('pagehide', this.leave, { signal })
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(this.timer)
        this.leave()
      },
      { once: true },
    )
    this.schedule(0)
  }

  connect = async (profile: Profile, id: string) => {
    if (typeof RTCPeerConnection === 'undefined') return
    try {
      const peer = (this.link = new RTCPeerConnection({ iceServers: [] }))
      const channel = peer.createDataChannel('ai', { negotiated: true, id: 0, ordered: false, maxRetransmits: 0 })
      channel.onmessage = event => {
        if (this.link !== peer || this.signal.aborted) return
        const packet = JSON.parse(event.data) as AiUpdate
        if (packet.room !== id || packet.poseAt <= (this.received.get(packet.id) ?? -Infinity)) return
        this.received.set(packet.id, packet.poseAt)
        this.host.correction?.(packet, Math.max(0, performance.now() + this.clockOffset - packet.poseAt))
      }
      const offer = await peer.createOffer()
      await peer.setLocalDescription(offer)
      if (this.link !== peer) return
      const response = await fetch('./api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        mode: 'same-origin',
        body: JSON.stringify({ profile, action: 'rtc', value: offer.sdp }),
        signal: AbortSignal.timeout(8000),
      })
      if (!response.ok) throw Error('Channel unavailable')
      await peer.setRemoteDescription({ type: 'answer', sdp: (await response.json()).answer })
    } catch {
      // The room snapshots still carry corrections when UDP is unavailable.
      if (this.party === id) this.link?.close()
    }
  }

  schedule = (ms: number) => {
    clearTimeout(this.timer)
    if (!this.signal.aborted) this.timer = setTimeout(this.pump, ms)
  }

  pump = async () => {
    if (this.busy || this.signal.aborted) return
    const profile = this.host.identity()
    if (!profile) return this.schedule(800)
    const pose = this.host.pose()
    const command = this.commands.shift() ?? (pose ? { action: 'drive', pose, restartVersion: this.restartVersion } : { action: 'poll' })
    this.busy = true
    const from = performance.now()
    try {
      const udp =
        this.link?.connectionState === 'connected' &&
        this.received.size > 0 &&
        [...this.received.values()].every(at => from + this.clockOffset - at < 500)
      const { state, start } = await sendRoom(profile, udp ? { ...command, udp } : command)
      if (this.signal.aborted || this.host.identity() !== profile) return
      this.inRoom = !!state.room
      this.restartVersion = state.room?.restartVersion ?? 0
      this.proposal = state.room?.vote?.startedAt
      this.clockOffset = state.now - (performance.now() + from) / 2
      const next = state.room?.players.some(p => p.ai) ? state.room.id : undefined
      if (next !== this.party) {
        this.link?.close()
        this.received.clear()
        this.link = undefined
        this.party = next
        if (next) void this.connect(profile, next)
      }
      for (const driver of state.room?.players ?? []) if (driver.result) this.received.delete(driver.id)
      this.offline = false
      this.host.receive(state, start)
    } catch (error) {
      if (this.signal.aborted) return
      const failed = error instanceof TypeError || error instanceof SyntaxError || error instanceof DOMException
      if (!failed && command.action === 'drive' && !this.commands.length) this.commands.push({ action: 'poll' })
      if (failed && (command.action === 'finish' || command.action === 'leave')) this.commands.unshift(command)
      if ((this.host.inMenu() || this.inRoom) && (!this.offline || !failed || (command.action !== 'poll' && command.action !== 'drive'))) {
        this.host.error(failed ? 'Server unavailable' : (error as Error).message)
      }
      this.offline = failed
    } finally {
      this.busy = false
      const delay = this.offline ? 1800 : this.commands.length ? 0 : pose ? 64 : this.inRoom ? 400 : this.host.inMenu() ? 850 : 2500
      this.schedule(Math.max(0, delay - (performance.now() - from)))
    }
  }

  leave = () => {
    this.link?.close()
    const profile = this.host.identity()
    if (this.inRoom && profile) void sendRoom(profile, { action: 'leave' }).catch(() => {})
  }

  api() {
    const owner = this
    return {
      command(action: string, value?: string) {
        if (action === 'castRestartVote')
          owner.commands.push({ action, value, proposal: owner.proposal, restartVersion: owner.restartVersion })
        else if (action !== 'poll') owner.commands.push({ action, value })
        owner.schedule(0)
      },
      finish({ outcome, elapsed }: RaceResult) {
        owner.commands.push({ action: 'finish', result: { outcome, elapsed }, restartVersion: owner.restartVersion })
        owner.schedule(0)
      },
    }
  }
}
