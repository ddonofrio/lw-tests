import type { TrackPoint } from '../track.ts'
import type { CarModel } from './car-physics.ts'
import type { Drive } from './course.ts'
import type { LobbyState } from './multiplayer-menu.ts'
import type { RivalPose } from './multiplayer-physics.ts'
import type { Profile } from './player.ts'
import type { RaceResult } from './race-hud.ts'

export type AiUpdate = {
  room: string; id: string; poseAt: number; pose: RivalPose; result?: { outcome: string; elapsed: number }
}
type Driver = Omit<NonNullable<LobbyState['room']>['players'][number], 'car'> & {
  car: CarModel; pose?: RivalPose; poseAt?: number; result?: { outcome: string; elapsed: number }
}
export type Party = Omit<NonNullable<LobbyState['room']>, 'players'> & { players: Driver[] }
export type RoomState = Omit<LobbyState, 'room'> & {
  room?: Party; now: number; notice?: { id: string; nickname: string }; kicked?: boolean
}
type Command = { action: string; value?: string; pose?: RivalPose; result?: Pick<RaceResult, 'outcome' | 'elapsed'>; udp?: boolean }

export const pulloutSeconds = 2.5

export function gridArrival(target: TrackPoint, forward: TrackPoint) {
  return {
    sample(progress: number) {
      const distance = 2.4 * progress ** 2 * (3 - 2 * progress)
      const point: TrackPoint = [target[0] + forward[0] * (distance - 2.4), target[1] + forward[1] * (distance - 2.4)]
      return { point, forward, distance, steering: 0 }
    },
  }
}

export function projectRival(pose: RivalPose, age: number): RivalPose {
  const dt = Math.min(.18, Math.max(0, age))
  return { ...pose, x: pose.x + pose.vx * dt, z: pose.z + pose.vz * dt, grace: pose.grace || age > .5 }
}

export function drivingPose(id: string, drive: Drive): RivalPose {
  return { id, car: drive.model, x: drive.point[0], z: drive.point[1], y: drive.bodyY,
    heading: drive.heading, vx: drive.vx, vz: drive.vz, speed: drive.speed, steering: drive.steering,
    grace: drive.collisionGrace > 0 }
}

export async function sendRoom(profile: Profile, command: Command, send = fetch, now = () => performance.now()) {
  const sent = now()
  const response = await send('./api/rooms', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    mode: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(3500),
    keepalive: command.action === 'leave' || command.action === 'finish',
    body: JSON.stringify({ profile, ...command }),
  })
  const state = await response.json() as RoomState & { error?: string }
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
export function raceConnection(signal: AbortSignal, host: Connection) {
  const commands: Command[] = []
  let busy = false, inRoom = false, offline = false
  let link: RTCPeerConnection | undefined, party: string | undefined, clockOffset = 0
  const received = new Map<string, number>()
  async function connect(profile: Profile, id: string) {
    if (typeof RTCPeerConnection === 'undefined') return
    try {
      const peer = link = new RTCPeerConnection({ iceServers: [] })
      const channel = peer.createDataChannel('ai', { negotiated: true, id: 0, ordered: false, maxRetransmits: 0 })
      channel.onmessage = event => {
        if (link !== peer || signal.aborted) return
        const packet = JSON.parse(event.data) as AiUpdate
        if (packet.room !== id || packet.poseAt <= (received.get(packet.id) ?? -Infinity)) return
        received.set(packet.id, packet.poseAt)
        host.correction?.(packet, Math.max(0, performance.now() + clockOffset - packet.poseAt))
      }
      const offer = await peer.createOffer()
      await peer.setLocalDescription(offer)
      if (link !== peer) return
      const response = await fetch('./api/rooms', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, mode: 'same-origin',
        body: JSON.stringify({ profile, action: 'rtc', value: offer.sdp }), signal: AbortSignal.timeout(8000),
      })
      if (!response.ok) throw Error('Channel unavailable')
      await peer.setRemoteDescription({ type: 'answer', sdp: (await response.json()).answer })
    } catch {
      // The room snapshots still carry corrections when UDP is unavailable.
      if (party === id) link?.close()
    }
  }
  let timer: ReturnType<typeof setTimeout>
  function schedule(ms: number) {
    clearTimeout(timer)
    if (!signal.aborted) timer = setTimeout(pump, ms)
  }
  async function pump() {
    if (busy || signal.aborted) return
    const profile = host.identity()
    if (!profile) return schedule(800)
    const pose = host.pose()
    const command = commands.shift() ?? (pose ? { action: 'drive', pose } : { action: 'poll' })
    busy = true
    const from = performance.now()
    try {
      const udp = link?.connectionState === 'connected' && received.size > 0 &&
        [...received.values()].every(at => from + clockOffset - at < 500)
      const { state, start } = await sendRoom(profile, udp ? { ...command, udp } : command)
      if (signal.aborted || host.identity() !== profile) return
      inRoom = !!state.room
      clockOffset = state.now - (performance.now() + from) / 2
      const next = state.room?.players.some(p => p.ai) ? state.room.id : undefined
      if (next !== party) {
        link?.close()
        received.clear()
        link = undefined
        party = next
        if (next) void connect(profile, next)
      }
      for (const driver of state.room?.players ?? []) if (driver.result) received.delete(driver.id)
      offline = false
      host.receive(state, start)
    } catch (error) {
      if (signal.aborted) return
      const failed = error instanceof TypeError || error instanceof SyntaxError || error instanceof DOMException
      if (!failed && command.action === 'drive' && !commands.length) commands.push({ action: 'poll' })
      if (failed && (command.action === 'finish' || command.action === 'leave')) commands.unshift(command)
      if ((host.inMenu() || inRoom) && (!offline || !failed || command.action !== 'poll' && command.action !== 'drive')) {
        host.error(failed ? 'Server unavailable' : (error as Error).message)
      }
      offline = failed
    } finally {
      busy = false
      const delay = offline ? 1800 : commands.length ? 0 : pose ? 64 : inRoom ? 400 : host.inMenu() ? 850 : 2500
      schedule(Math.max(0, delay - (performance.now() - from)))
    }
  }
  function leave() {
    link?.close()
    const profile = host.identity()
    if (inRoom && profile) void sendRoom(profile, { action: 'leave' }).catch(() => {})
  }
  window.addEventListener('pagehide', leave, { signal })
  signal.addEventListener('abort', () => { clearTimeout(timer); leave() }, { once: true })
  schedule(0)
  return {
    command(action: string, value?: string) {
      if (action !== 'poll') commands.push({ action, value })
      schedule(0)
    },
    finish({ outcome, elapsed }: RaceResult) {
      commands.push({ action: 'finish', result: { outcome, elapsed } })
      schedule(0)
    },
  }
}
