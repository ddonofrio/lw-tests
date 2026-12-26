import type { TrackPoint } from '../track.ts'
import type { CarModel } from './car-physics.ts'
import type { Drive } from './course.ts'
import type { LobbyState } from './multiplayer-menu.ts'
import type { RivalPose } from './multiplayer-physics.ts'
import type { Profile } from './player.ts'
import type { RaceResult } from './race-hud.ts'

type Driver = Omit<NonNullable<LobbyState['room']>['players'][number], 'car'> & {
  car: CarModel; pose?: RivalPose; poseAt?: number; result?: { outcome: string; elapsed: number }
}
export type Party = Omit<NonNullable<LobbyState['room']>, 'players'> & { players: Driver[] }
export type RoomState = Omit<LobbyState, 'room'> & {
  room?: Party; now: number; notice?: { id: string; nickname: string }; kicked?: boolean
}
type Command = { action: string; value?: string; pose?: RivalPose; result?: Pick<RaceResult, 'outcome' | 'elapsed'> }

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
  error(message: string): void
}

// Send one request at a time. Never queue positions behind an outstanding request.
export function raceConnection(signal: AbortSignal, host: Connection) {
  const commands: Command[] = []
  let busy = false, inRoom = false, offline = false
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
      const { state, start } = await sendRoom(profile, command)
      if (signal.aborted || host.identity() !== profile) return
      inRoom = !!state.room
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
