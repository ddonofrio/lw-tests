import { MathUtils, type PerspectiveCamera, type Vector3 } from 'three'
import type { LineOfSight } from './collision.ts'

export function angleBetween(from: number, to: number) {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from))
}

// A camera move that dramatises an event. Every amount is optional.
export type Beat = {
  shake?: number // trauma added, up to 1.3 in all
  shakeHold?: number // seconds before the shake starts to fade
  push?: number // metres towards the car, or away from it when negative
  rise?: number // metres up
  slide?: number // metres to the camera's right
  yaw?: number // radians of orbit round the car
  roll?: number // radians of tilt about the view axis
  look?: number // metres the aim point rises
  fov?: number // degrees added to the lens
  attack?: number // seconds to ease in
  hold?: number // seconds from the beat until the release starts, above 0
  release?: number // seconds to ease out
  faint?: boolean // gives way to any larger move, even one that is easing out
}

const limits = {
  push: [-2.5, 1.5],
  rise: [-1.2, 1.2],
  slide: [-1.5, 1.5],
  yaw: [-0.6, 0.6],
  roll: [-0.14, 0.14],
  look: [0, 2.5],
  fov: [-6, 8],
} as const
type ChannelName = keyof typeof limits
const channelNames = Object.keys(limits) as ChannelName[]

function cameraDirector(...args: ConstructorParameters<typeof CameraDirectorSession>) {
  return new CameraDirectorSession(...args).api()
}

class CameraDirectorSession {
  still
  channels
  trauma = 0
  shakeHold = 0
  time = 0
  hum = 0
  wave
  constructor() {
    this.still = () => ({ value: 0, target: 0, hold: 0, attack: 0.08, release: 0.6 })
    this.channels = Object.fromEntries(channelNames.map(name => [name, this.still()])) as Record<ChannelName, ReturnType<typeof this.still>>

    this.wave = (x: number) => Math.sin(x) * 0.6 + Math.sin(2.3 * x + 1.7) * 0.4
  }

  onClear = () => {
    for (const name of channelNames) this.channels[name] = this.still()
    this.trauma = this.shakeHold = this.time = this.hum = 0
  }

  onTremble = (level: number) => {
    this.hum = level
  }

  // While a move holds, only an equal or stronger one replaces it.
  onDirect = (beat: Beat, scale: number) => {
    this.trauma = Math.min(1.3, this.trauma + (beat.shake ?? 0) * scale)
    this.shakeHold = Math.max(this.shakeHold, beat.shakeHold ?? 0)
    const { attack = 0.08, hold = 0.4, release = 0.6 } = beat
    for (const name of channelNames) {
      const amount = beat[name]
      if (amount === undefined) continue
      const target = MathUtils.clamp(amount * scale, limits[name][0], limits[name][1])
      const channel = this.channels[name]
      if (channel.hold > 0 && Math.abs(target) < Math.abs(channel.target)) continue
      if (beat.faint && Math.abs(channel.value) > Math.abs(target)) continue
      Object.assign(channel, { target, hold, attack, release })
    }
  }

  onAdvance = (seconds: number) => {
    this.time += seconds
    if (this.shakeHold > 0) this.shakeHold -= seconds
    else this.trauma = Math.max(0, this.trauma - 1.2 * seconds)
    for (const name of channelNames) {
      const channel = this.channels[name]
      // The hold can end inside a frame. The rest of the frame belongs to the release.
      const held = Math.min(seconds, channel.hold)
      if (held > 0) {
        channel.value += (channel.target - channel.value) * (1 - Math.exp(-held / channel.attack))
        channel.hold -= held
      }
      if (seconds > held) {
        channel.value *= Math.exp(-(seconds - held) / channel.release)
        if (Math.abs(channel.value) < 1e-4) channel.value = 0
      }
    }
  }

  api() {
    const owner = this
    return {
      clear: this.onClear,
      tremble: this.onTremble,
      direct: this.onDirect,
      advance: this.onAdvance,
      // The offsets of this frame. The shake is part of the slide, the rise and the roll, and turns the lens by `pan` and `tilt`.
      get pose() {
        const k = owner.trauma ** 1.5
        return {
          push: owner.channels.push.value,
          yaw: owner.channels.yaw.value,
          look: owner.channels.look.value,
          fov: owner.channels.fov.value,
          slide: owner.channels.slide.value + 0.5 * k * owner.wave(26 * owner.time),
          rise: owner.channels.rise.value + 0.4 * k * owner.wave(34 * owner.time + 5) + 0.011 * owner.hum * owner.wave(97 * owner.time),
          roll: owner.channels.roll.value + 0.06 * k * owner.wave(29 * owner.time + 9),
          pan: 0.07 * k * owner.wave(31 * owner.time + 2),
          tilt: 0.06 * k * owner.wave(37 * owner.time + 4) + 0.0016 * owner.hum * owner.wave(113 * owner.time + 3),
        }
      },
    }
  }
}

const plain = { push: 0, rise: 0, slide: 0, yaw: 0, roll: 0, look: 0, fov: 0, pan: 0, tilt: 0 }

// A car off its wheels, for the camera: from the road under its tyres to the point it turns about, and how high it is.
export type Aloft = { flying: boolean; x: number; y: number; z: number; altitude: number }

export function chaseCamera(...args: ConstructorParameters<typeof ChaseCameraSession>) {
  return new ChaseCameraSession(...args).api()
}

class ChaseCameraSession {
  camera
  ground
  sight
  heading = 0
  speed = 0
  baseY!: number | undefined
  room = 1
  air = 0
  high = 0
  director
  constructor(camera: PerspectiveCamera, ground: (x: number, z: number) => number, sight?: LineOfSight) {
    this.camera = camera
    this.ground = ground
    this.sight = sight

    // The share of its distance that the walls leave the camera.

    // How far the camera has gone over to a car in the air, 0 to 1, and how high it follows it.

    this.director = cameraDirector()
  }

  lens = (fov: number) => {
    if (this.camera.fov === fov) return
    this.camera.fov = fov
    this.camera.updateProjectionMatrix()
  }

  onStart = (angle: number) => {
    this.heading = angle
    this.speed = 0
    this.baseY = undefined
    this.air = this.high = 0
    this.room = 1
    this.director.clear()
    this.lens(60)
  }

  onDirect = (beat: Beat, scale = 1) => {
    this.director.direct(beat, scale)
  }

  // `directed` lets a move run out over a chase that stands still.
  onFollow = (
    position: Vector3,
    yaw: number,
    vx: number,
    vz: number,
    seconds: number,
    reduced: boolean,
    directed = seconds,
    aloft?: Aloft,
  ) => {
    const mps = Math.hypot(vx, vz)
    // Off its wheels it follows the middle of the car, so that a roll does not swing the picture, and it backs off to show the flight.
    // Back on the road it takes its time to come in and to line up again.
    this.air = MathUtils.damp(this.air, aloft?.flying ? 1 : 0, aloft?.flying ? 5 : 1.6, seconds)
    this.high = MathUtils.damp(this.high, aloft?.flying ? Math.min(6, aloft.altitude) : 0, aloft?.flying ? 4 : 1.8, seconds)
    if (this.air < 0.001) this.air = 0
    const px = position.x + this.air * (aloft?.x ?? 0),
      py = position.y + this.air * (aloft?.y ?? 0),
      pz = position.z + this.air * (aloft?.z ?? 0)
    const forward = vx * Math.cos(yaw) + vz * Math.sin(yaw)
    const slip = forward > 1 ? angleBetween(yaw, Math.atan2(vz, vx)) : 0
    // In a slide far beyond the handbrake's, keep looking down the road, so the car shows its flank.
    const hold = MathUtils.smoothstep(Math.abs(slip), 0.75, 1)
    const aim = yaw + MathUtils.lerp(MathUtils.clamp(slip * 0.35, -Math.PI / 15, Math.PI / 15), slip, hold)
    this.heading += angleBetween(this.heading, aim) * (1 - Math.exp(-seconds / (0.12 + 0.38 * this.air)))
    this.speed = MathUtils.damp(this.speed, Math.min(220, mps * 3.6), 3.4, seconds)
    const low = Math.min(1, this.speed / 100),
      fast = Math.max(0, (this.speed - 100) / 120)
    this.director.advance(directed)
    this.aimCamera(seconds, reduced, px, py, pz, low, fast)
  }

  api() {
    const owner = this
    return {
      start: this.onStart,
      direct: this.onDirect,
      // A fine, lasting vibration from the ground, 0 to 1. It holds until the next call.
      tremble: owner.director.tremble,
      // The moves and the shake of this moment, for another camera that takes its place.
      get jolt() {
        return owner.director.pose
      },
      follow: this.onFollow,
    }
  }

  aimCamera(seconds: number, reduced: boolean, px: number, py: number, pz: number, low: number, fast: number) {
    const move = reduced ? plain : this.director.pose
    const distance = Math.max(3.5, 6.15 + 1.05 * low + 1.4 * fast + 1.3 * this.air + 0.55 * this.high - move.push)
    const height = 2.6 + 2.4 * MathUtils.smoothstep(this.speed, 0, 220) + 0.1 * this.air + 0.3 * this.high
    const ahead = (2.9 + 2.3 * low + 2.8 * fast) * (1 - 0.45 * this.air)
    this.lens(reduced ? 60 : 60 + 5 * low + 6 * fast + move.fov)

    this.baseY = MathUtils.damp(this.baseY ?? py, py, 11, seconds)
    const dx = Math.cos(this.heading),
      dz = Math.sin(this.heading)
    const backX = Math.cos(this.heading + move.yaw),
      backZ = Math.sin(this.heading + move.yaw)
    const y = this.baseY + height + move.rise
    let radius = distance
    for (let r = 2.5; r < distance; r += 0.75) {
      const floor = this.ground(px - backX * r, pz - backZ * r)
      if (floor + 0.85 > this.baseY + 1 + ((height - 1) * r) / distance) {
        radius = Math.max(2.5, r - 0.75)
        break
      }
    }
    if (this.sight) {
      // A wall between the car and the eye pushes the eye in at once. It backs off again slowly, so a corner that flits past does not pump the picture.
      const clear = this.sight(
        px,
        this.baseY + 1.2,
        pz,
        px - backX * radius - backZ * move.slide,
        y,
        pz - backZ * radius + backX * move.slide,
      )
      this.room = clear < this.room ? clear : Math.min(clear, MathUtils.damp(this.room, 1, 2.5, seconds))
      radius = Math.max(1.2, radius * this.room)
    }
    const x = px - backX * radius - backZ * move.slide * this.room
    const z = pz - backZ * radius + backX * move.slide * this.room
    const floor = this.ground(x, z)
    this.camera.position.set(x, Number.isFinite(floor) ? Math.max(floor + 0.85, y) : y, z)
    this.camera.lookAt(px + dx * ahead, this.baseY + 0.87 + move.look, pz + dz * ahead)
    if (move.pan) this.camera.rotateY(move.pan)
    if (move.tilt) this.camera.rotateX(move.tilt)
    if (move.roll) this.camera.rotateZ(move.roll)
  }
}
