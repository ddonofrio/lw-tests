import * as THREE from 'three'
import type { Beat } from './chase.ts'
import type { Drive } from './course.ts'
import type { Debris } from './debris.ts'
import { createGroundRibbon, type GroundRibbon } from './ground-ribbon.ts'
import type { Particles } from './particles.ts'
import { surfaces, type SurfaceId } from './surfaces.ts'

// The slabs of a pavement rattle like the paving stones of a street, only softer.
const slabs = 0.6
const wide = 0.13 // half the width of a track
const missing = -50

// Broken noise along a track, shared by both kinds.
const grainNoise = `
  vec3 q = fract(floor(road * 24.0).xyx * 0.1031);
  q += dot(q, q.yzx + 33.33);
  float n = fract((q.x + q.y) * q.z);
  float side = abs(tread.x);`

// Tracks stay for the whole run. Only a drive of more than a kilometre off the road reuses the oldest.
const lasting = { capacity: 16000, lifetime: 1e5, fade: 100, spacing: 0.35 }

// The wheels push the weathered top aside and leave the pale gravel below, with a darker rim.
function gravelTracks() {
  return createGroundRibbon({
    ...lasting,
    fragment: `${grainNoise}
      float rim = smoothstep(0.62, 0.8, side) * (1.0 - smoothstep(0.86, 1.0, side));
      vec3 color = mix(vec3(0.7, 0.53, 0.37) * (0.85 + 0.3 * n), vec3(0.15, 0.12, 0.085), 0.8 * rim);
      gl_FragColor = vec4(color, tread.y * 0.75 * (1.0 - smoothstep(0.75 + 0.25 * n, 1.0, side)));`,
  })
}

// Torn turf shows the soil under it.
function grassTracks() {
  return createGroundRibbon({
    ...lasting,
    fragment: `${grainNoise}
      vec3 color = mix(vec3(0.075, 0.042, 0.02), vec3(0.15, 0.09, 0.045), n);
      gl_FragColor = vec4(color, tread.y * (1.0 - smoothstep(0.45 + 0.5 * n, 1.0, side)));`,
  })
}

export type SurfaceSound = {
  roll(stone: number, gravel: number, grass: number): void // lasting levels, 0 to 1
  kerb(level: number): void
}

const clamp = (value: number) => Math.max(0, Math.min(1, value))

// Presentation only: what each kind of ground throws up, keeps and sounds like. It never writes the drive.
export function createSurfaceEffects(...args: ConstructorParameters<typeof SurfaceEffectsSession>) {
  return new SurfaceEffectsSession(...args).api()
}

class SurfaceEffectsSession {
  particles
  debris
  sound
  camera
  random
  group
  tracks: Partial<Record<SurfaceId, GroundRibbon>>
  fine
  lumps
  sounding = false
  mounted = 0
  tilt = 0
  spread
  constructor({
    particles,
    debris,
    sound,
    camera,
    random = Math.random,
  }: {
    particles: Pick<Particles, 'emit'>
    debris: Pick<Debris, 'throw' | 'stats'>
    sound: SurfaceSound
    camera: { tremble(level: number): void; direct(beat: Beat, scale?: number): void }
    random?: () => number
  }) {
    this.particles = particles
    this.debris = debris
    this.sound = sound
    this.camera = camera
    this.random = random

    this.group = new THREE.Group()
    this.group.name = 'Wheel tracks'
    this.tracks = { gravel: gravelTracks(), grass: grassTracks() }
    for (const ribbon of Object.values(this.tracks)) this.group.add(ribbon.mesh)
    // What each wheel still has to throw: fine stuff and lumps.
    this.fine = [0, 0, 0, 0]
    this.lumps = [0, 0, 0, 0]

    this.spread = (reach: number) => (random() * 2 - 1) * reach
  }

  lay = (drive: Drive, i: number, cos: number, sin: number) => {
    const { ahead, right, surface, skid, contact, recovering } = drive.wheels[i],
      { id } = surfaces[surface]
    const on = contact && !recovering && drive.speed > 0.3 ? this.tracks[id] : undefined
    for (const ribbon of Object.values(this.tracks)) if (ribbon !== on) ribbon.lift(i)
    if (!on) return
    const x = drive.point[0] + ahead * cos - right * sin,
      z = drive.point[1] + ahead * sin + right * cos
    const yaw = drive.heading - (ahead > 0 ? drive.steering : 0),
      half = wide * (1 + 0.25 * skid)
    const wx = -half * Math.sin(yaw),
      wz = half * Math.cos(yaw)
    const left = drive.ground(x - wx, z - wz),
      rightY = drive.ground(x + wx, z + wz)
    if (!Number.isFinite(left + rightY) || left === missing || rightY === missing) return on.lift(i)
    on.lay(i, x - wx, left + 0.014, z - wz, x + wx, rightY + 0.014, z + wz, 0.75 + 0.25 * skid)
  }

  // Stones, blades and soil leave the back of the tyre in a fan. They keep part of the speed of the car, or they
  // would pass under the camera before they rise into the picture.
  throwUp = (drive: Drive, i: number, id: SurfaceId, seconds: number, cos: number, sin: number) => {
    const { ahead, right, skid } = drive.wheels[i],
      { speed } = drive
    const pace = clamp((speed - 1.5) / 18),
      work = pace * (0.45 + 0.55 * skid) + 0.35 * skid * clamp(speed / 5)
    const rate = id === 'gravel' ? 110 * work : id === 'grass' ? 85 * work : id === 'paving' ? 7 * pace : 5 * pace
    this.fine[i] = Math.min(9, this.fine[i] + rate * seconds)
    const x = drive.point[0] + (ahead - 0.3) * cos - right * sin,
      z = drive.point[1] + (ahead - 0.3) * sin + right * cos
    const y = drive.bodyY + 0.06,
      out = Math.sign(right)
    this.emitDust(drive, i, id, cos, sin, work, x, z, y, out)
    if (id !== 'grass' && id !== 'gravel') return
    // Lumps only come out where the tyre digs in.
    this.lumps[i] += seconds * clamp(speed / 8) * (id === 'grass' ? 1.2 * pace + 9 * skid : 5 * skid)
    if (this.lumps[i] < 1) return
    this.lumps[i] = 0
    if (this.debris.stats().live > 60) return
    const aside = out * (0.5 + 1.5 * this.random()),
      keep = 0.45 + 0.25 * this.random()
    this.debris.throw({
      x,
      y: y + 0.05,
      z,
      vx: keep * drive.vx - aside * sin,
      vy: 2.2 + 2.2 * this.random(),
      vz: keep * drive.vz + aside * cos,
      part: id === 'grass' ? 'turf' : 'graniteChip',
      spin: 5 + 9 * this.random(),
      life: 9 + 4 * this.random(),
    })
  }

  // An axle, or one wheel, runs over a kerb. The track crosses kerbs, so this must never look or sound like a crash:
  // a dull tap, and a picture that tilts by less than half a degree, up on the side that climbs.
  mount = ({ kerbSpeed, speed, wheels }: Drive) => {
    const force = clamp(0.1 + kerbSpeed / 40 + speed / 90)
    this.tilt = 0
    if (speed < 0.5) return
    this.sound.kerb(force)
    const side = Math.sign(wheels.reduce((sum, { right, kerb }) => sum + right * kerb, 0)) || 1
    this.tilt = side * (0.003 + 0.004 * force)
  }

  // Once a tick, so that no track has a gap and no kerb goes missing.
  onObserve = (drive: Drive) => {
    const cos = Math.cos(drive.heading),
      sin = Math.sin(drive.heading)
    if (drive.kerbCount !== this.mounted) {
      this.mounted = drive.kerbCount
      this.mount(drive)
    }
    // The tilt lasts while a wheel is on the kerb. Off it, the picture goes back to level.
    if (this.tilt && drive.wheels.some(({ kerb }) => kerb > 0))
      this.camera.direct({ roll: this.tilt, attack: 0.04, hold: 0.05, release: 0.08, faint: true })
    else this.tilt = 0
    for (let i = 0; i < 4; i++) this.lay(drive, i, cos, sin)
  }

  onRender = (drive: Drive, seconds: number) => {
    let stone = 0,
      gravel = 0,
      grass = 0,
      paving = 0
    const cos = Math.cos(drive.heading),
      sin = Math.sin(drive.heading)
    for (let i = 0; i < 4; i++) {
      const { surface, contact, load, skid } = drive.wheels[i],
        { id } = surfaces[surface]
      if (id === 'none' || id === 'asphalt' || !contact || !load) continue
      const level = 0.25 * clamp(drive.speed / 22)
      if (id === 'stone') stone += level
      else if (id === 'paving') paving += level
      else if (id === 'gravel') gravel += level + 0.12 * skid * clamp(drive.speed / 6)
      else grass += level + 0.08 * skid * clamp(drive.speed / 6)
      this.throwUp(drive, i, id, seconds, cos, sin)
    }
    const any = stone + paving + gravel + grass > 0
    if (any || this.sounding) this.sound.roll(stone + slabs * paving, clamp(gravel), clamp(grass))
    this.sounding = any
    this.camera.tremble(stone + 0.45 * paving + 0.7 * gravel + 0.4 * grass)
  }

  onReset = () => {
    for (const ribbon of Object.values(this.tracks)) ribbon.clear()
    this.fine.fill(0)
    this.lumps.fill(0)
    this.mounted = this.tilt = 0
    if (this.sounding) this.sound.roll(0, 0, 0)
    this.sounding = false
    this.camera.tremble(0)
  }

  onDispose = () => {
    this.group.removeFromParent()
    for (const ribbon of Object.values(this.tracks)) ribbon.dispose()
  }

  api() {
    const owner = this
    return {
      group: owner.group,
      observe: this.onObserve,
      render: this.onRender,
      reset: this.onReset,
      dispose: this.onDispose,
    }
  }

  throwGravel(work: number, x: number, z: number, y: number, vx: number, vz: number, gravel: boolean, shade: number) {
    if (this.random() < (gravel ? 0.3 : 0.22))
      this.particles.emit({
        x,
        y,
        z,
        vx,
        vy: 0.5 + 1.1 * this.random(),
        vz,
        alpha: gravel ? 0.8 : 0.6,
        r: gravel ? 0.6 : 0.2,
        g: gravel ? 0.53 : 0.135,
        b: gravel ? 0.4 : 0.07,
        size: 0.35,
        grow: (gravel ? 2 : 1.3) + 0.8 * this.random(),
        life: 0.8 + 0.6 * this.random(),
        drag: 1.6,
        lift: -0.1,
      })
    else {
      const up = (2 + 3.6 * this.random()) * (0.6 + 0.6 * work)
      // Stones are pale. Half of what grass throws is green.
      const green = !gravel && this.random() < 0.55
      this.particles.emit({
        x: x + this.spread(0.08),
        y,
        z: z + this.spread(0.08),
        vx,
        vy: up,
        vz,
        shape: 1,
        alpha: 1,
        r: shade * (gravel ? 0.6 : green ? 0.17 : 0.13),
        g: shade * (gravel ? 0.54 : green ? 0.27 : 0.075),
        b: shade * (gravel ? 0.43 : green ? 0.05 : 0.035),
        size: gravel ? 0.09 + 0.08 * this.random() : 0.08 + 0.08 * this.random(),
        grow: 0.07,
        life: 0.6 + 0.4 * this.random(),
        drag: 0.3,
        lift: -9.8,
      })
    }
  }

  emitDust(drive: Drive, i: number, id: SurfaceId, cos: number, sin: number, work: number, x: number, z: number, y: number, out: number) {
    for (; this.fine[i] >= 1; this.fine[i]--) {
      const aside = out * (0.4 + 1.6 * this.random()) + this.spread(0.6),
        keep = 0.3 + 0.4 * this.random()
      const vx = keep * drive.vx - aside * sin,
        vz = keep * drive.vz + aside * cos
      if (id === 'stone' || id === 'paving') {
        const pale = id === 'paving' ? 0.62 : 0.5
        this.particles.emit({
          x,
          y,
          z,
          vx,
          vy: 0.3 + 0.4 * this.random(),
          vz,
          r: pale,
          g: 0.93 * pale,
          b: 0.8 * pale,
          alpha: id === 'paving' ? 0.45 : 0.32,
          size: 0.25,
          grow: 1.3 + 0.5 * this.random(),
          life: 0.7 + 0.5 * this.random(),
          drag: 1.8,
        })
        continue
      }
      const gravel = id === 'gravel',
        shade = 0.7 + 0.5 * this.random()
      this.throwGravel(work, x, z, y, vx, vz, gravel, shade)
    }
  }
}
