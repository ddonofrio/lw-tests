// What the road and the car do to each other when the car comes down: dust, sparks, noise and scratches.
// Presentation only. It watches the drive and never writes it.
import { centre, toCar, toWorld, type Place } from './chassis.ts'
import type { Beat } from './chase.ts'
import type { Drive } from './course.ts'
import type { Debris } from './debris.ts'
import type { Particles } from './particles.ts'
import type { BangLevels } from './sound.ts'
import { surfaces } from './surfaces.ts'
import type { Graze } from '../rally-car.ts'

export type FlightSound = {
  knock(level: number): void
  thud(level: number): void
  bang(levels: BangLevels): void
  clang(level: number): void
  screech(level: number): void
}

const tick = 1 / 120
const clamp = (value: number) => Math.max(0, Math.min(1, value))

// A patch on a panel with a normal, whose lines run along a slide.
export function grazeAt(
  x: number,
  y: number,
  z: number,
  normalX: number,
  normalY: number,
  normalZ: number,
  slideX: number,
  slideY: number,
  slideZ: number,
  long: number,
  wide: number,
  depth: number,
  seed: number,
): Graze {
  const inward = slideX * normalX + slideY * normalY + slideZ * normalZ
  let wayX = slideX - inward * normalX,
    wayY = slideY - inward * normalY,
    wayZ = slideZ - inward * normalZ
  const length = Math.hypot(wayX, wayY, wayZ)
  if (length < 0.05) {
    // A blow without a slide. Any direction along the panel will do.
    const level = Math.hypot(normalX, normalZ)
    wayX = level > 0.1 ? -normalZ / level : 1
    wayY = 0
    wayZ = level > 0.1 ? normalX / level : 0
  } else {
    wayX /= length
    wayY /= length
    wayZ /= length
  }
  return { x, y, z, normalX, normalY, normalZ, wayX, wayY, wayZ, long, wide, depth, seed }
}

export function createFlightEffects(...args: ConstructorParameters<typeof FlightEffectsSession>) {
  return new FlightEffectsSession(...args).api()
}

class FlightEffectsSession {
  car
  particles
  debris
  sound
  camera
  random
  place: Place
  way: Place
  aloft = false
  slams = 0
  rubbed = 0
  quiet = 0
  screech = 0
  heard = false
  spread
  soft
  constructor({
    car,
    particles,
    debris,
    sound,
    camera,
    random,
  }: {
    car: { scratch(mark: Graze): unknown }
    particles: Pick<Particles, 'emit'>
    debris: Pick<Debris, 'throw'>
    sound: FlightSound
    camera: { direct(beat: Beat, scale?: number): void }
    random: () => number
  }) {
    this.car = car
    this.particles = particles
    this.debris = debris
    this.sound = sound
    this.camera = camera
    this.random = random

    this.place = { x: 0, y: 0, z: 0 }
    this.way = { x: 0, y: 0, z: 0 }

    // seconds until the next slam may be heard

    // level of the sliding metal
    this.spread = (reach: number) => (random() * 2 - 1) * reach

    this.soft = (drive: Drive, x: number, z: number) => surfaces[drive.terrain?.surfaceAt(x, z) ?? 0].loose
  }

  dust = (
    x: number,
    y: number,
    z: number,
    count: number,
    vx: number,
    vz: number,
    up: number,
    wide: number,
    earthy: boolean,
    size: number,
  ) => {
    for (let i = 0; i < count; i++)
      this.particles.emit({
        x: x + this.spread(0.25),
        y: y + 0.1 * this.random(),
        z: z + this.spread(0.25),
        vx: vx + this.spread(wide),
        vy: up * (0.3 + 0.8 * this.random()),
        vz: vz + this.spread(wide),
        r: earthy ? 0.42 : 0.86,
        g: earthy ? 0.32 : 0.76,
        b: earthy ? 0.18 : 0.62,
        alpha: 0.75,
        size: 0.5 * size,
        grow: (1.5 + this.random()) * size,
        life: 0.9 + 0.9 * this.random(),
        drag: 2.4,
        lift: -0.12,
      })
  }

  sparks = (x: number, y: number, z: number, count: number, vx: number, vz: number, wild: number) => {
    for (let i = 0; i < count; i++) {
      const share = 0.15 + 0.6 * this.random()
      this.particles.emit({
        x: x + this.spread(0.12),
        y: y + 0.03,
        z: z + this.spread(0.12),
        vx: share * vx + this.spread(wild),
        vy: 0.6 + 3.2 * this.random(),
        vz: share * vz + this.spread(wild),
        shape: 1,
        glow: 1,
        r: 1,
        g: 0.74,
        b: 0.36,
        alpha: 1,
        size: 0.045,
        grow: 0.045,
        life: 0.3 + 0.5 * this.random(),
        drag: 0.5,
        lift: -9.8,
      })
    }
  }

  clods = (x: number, y: number, z: number, count: number, vx: number, vz: number, up: number) => {
    for (let i = 0; i < count; i++)
      this.debris.throw({
        x: x + this.spread(0.3),
        y: y + 0.1,
        z: z + this.spread(0.3),
        vx: vx * (0.2 + 0.5 * this.random()) + this.spread(1.6),
        vy: up * (0.5 + 0.7 * this.random()),
        vz: vz * (0.2 + 0.5 * this.random()) + this.spread(1.6),
        part: this.random() < 0.5 ? 'turf' : 'clod',
        spin: 5 + 9 * this.random(),
        life: 9 + 5 * this.random(),
      })
  }

  // It stands on its wheels again: the springs hit their stops and dust squirts out from all four tyres.
  alight = (drive: Drive) => {
    const force = clamp((drive.landingSpeed - 0.8) / 7)
    if (!force) return
    this.sound.thud(0.35 + 0.65 * force)
    if (force > 0.3) this.sound.bang({ crack: 0.3 * force, thump: 1.1 * force, decay: 0.07 + 0.05 * force })
    if (force > 0.45) this.sound.clang(0.4 * force)
    this.camera.direct({ shake: 0.2 + 0.95 * force, rise: -0.5 * force, hold: 0.1, attack: 0.04, release: 0.45 })
    const cos = Math.cos(drive.heading),
      sin = Math.sin(drive.heading)
    for (const { ahead, right, height } of drive.wheels) {
      const x = drive.point[0] + ahead * cos - right * sin,
        z = drive.point[1] + ahead * sin + right * cos
      const out = Math.sign(right) * (1.5 + 2.5 * force),
        loose = this.soft(drive, x, z)
      this.dust(
        x,
        height,
        z,
        3 + Math.round(6 * force),
        0.45 * drive.vx - out * sin,
        0.45 * drive.vz + out * cos,
        0.7 + 1.2 * force,
        0.8,
        loose,
        0.7 + 0.4 * force,
      )
      if (loose) this.clods(x, height, z, Math.round(3 * force), drive.vx, drive.vz, 2 + 2 * force)
    }
  }

  // A corner of the car strikes the ground.
  slam = (drive: Drive) => {
    const { flight } = drive,
      { slam, slamX, slamY, slamZ } = flight,
      body = slamY > 0.2,
      force = clamp((slam - 1) / (body ? 7 : 9))
    const { x, y, z } = toWorld(drive, slamX, slamY, slamZ, this.place),
      loose = this.soft(drive, x, z)
    this.dust(x, y, z, 3 + Math.round(12 * force), 0.5 * drive.vx, 0.5 * drive.vz, 0.7 + 1.4 * force, 0.9 + force, loose, 0.7 + 0.5 * force)
    if (loose) this.clods(x, y, z, Math.round(7 * force), drive.vx, drive.vz, 2 + 2.5 * force)
    else if (body) this.sparks(x, y, z, 6 + Math.round(26 * force), drive.vx, drive.vz, 3)
    if (this.quiet > 0) return
    this.quiet = 0.1
    this.sound.thud(0.25 + 0.75 * force)
    if (body) {
      this.sound.knock((loose ? 0.5 : 0.8) * (0.35 + 0.65 * force))
      if (force > 0.15) this.sound.clang((loose ? 0.4 : 0.85) * force)
      if (force > 0.3)
        this.sound.bang({ crack: (loose ? 0.5 : 1) * force, thump: 1.2 * force, decay: 0.06 + 0.07 * force, hold: 0.02 * force })
    }
    this.camera.direct({ shake: (body ? 0.3 : 0.15) + 0.9 * force })
  }

  // Bodywork that slides sheds sparks on stone and asphalt, and tears up soft ground.
  slide = (drive: Drive) => {
    const { rub, rubX, rubY, rubZ, qx, qz } = drive.flight
    // On its roof the car lies on all four edges of it, and it hides what flies from the front one.
    const flat = 1 - 2 * (qx * qx + qz * qz) < -0.8
    const { x, y, z } = toWorld(
        drive,
        flat ? (this.random() < 0.5 ? -0.7 : 0.7) : rubX,
        flat ? 1.48 : rubY,
        flat ? this.spread(0.9) + 0.4 : rubZ,
        this.place,
      ),
      loose = this.soft(drive, x, z)
    const many = loose || rub < 1 ? 0 : 0.25 * rub
    this.sparks(x, y, z, Math.floor(many) + (this.random() < many % 1 ? 1 : 0), drive.vx, drive.vz, 2.2)
    if (this.random() < (loose ? 0.03 : 0.014) * rub) this.dust(x, y, z, 1, 0.3 * drive.vx, 0.3 * drive.vz, 0.8, 0.7, loose, 0.8)
    if (loose && this.random() < 0.008 * rub) this.clods(x, y, z, 1, drive.vx, drive.vz, 2.4)
    this.screech = Math.max(this.screech, (loose ? 0.22 : 1) * clamp(0.15 + rub / 16))
  }

  // The road takes the paint off whatever lies on it: a patch for each blow, and one more for every bit of the slide.
  chafe = (drive: Drive, struck: boolean) => {
    const { flight } = drive
    this.rubbed += flight.rub * tick
    if (!struck && this.rubbed < 0.5) return
    this.rubbed = 0
    // The way down as the car sees it.
    toCar(drive, flight.x, flight.y - 1, flight.z, this.place)
    const downX = this.place.x,
      downY = this.place.y - centre,
      downZ = this.place.z
    // The road passes the car the other way.
    toCar(drive, flight.x - drive.vx, flight.y, flight.z - drive.vz, this.way)
    const slideX = this.way.x,
      slideY = this.way.y - centre,
      slideZ = this.way.z
    const seed = (drive.seed + flight.launches * 31 + flight.slams) % 997
    const depth = struck ? Math.min(1, 0.35 + 0.07 * flight.slam) : Math.min(0.62, 0.3 + 0.02 * flight.rub)
    if (downY > 0.8) {
      // On its roof the whole top lies on the road, and the lines run its full length.
      this.car.scratch(grazeAt(0, 1.46, 0.5, 0, 1, 0, slideX, slideY, slideZ, 1.1, 0.72, Math.min(0.55, depth), seed))
      return
    }
    const x = struck ? flight.slamX : flight.rubX,
      y = struck ? flight.slamY : flight.rubY,
      z = struck ? flight.slamZ : flight.rubZ
    // An edge marks each panel that meets at it and that looks at the road.
    const sideX = Math.sign(downX),
      sideZ = Math.sign(downZ)
    if (downY > 0.3) this.car.scratch(grazeAt(x, y, z, 0, 1, 0, slideX, slideY, slideZ, 0.45, 0.2, depth, seed))
    if (Math.abs(downX) > 0.35)
      this.car.scratch(grazeAt(sideX * 0.88, Math.min(y, 0.62), z, sideX, 0, 0, slideX, slideY, slideZ, 0.5, 0.3, depth, seed))
    if (Math.abs(downZ) > 0.4)
      this.car.scratch(grazeAt(x, Math.min(y, 0.6), sideZ * 2, 0, 0, sideZ, slideX, slideY, slideZ, 0.4, 0.25, depth, seed))
  }

  api() {
    const owner = this
    return {
      // Once per tick.
      observe(drive: Drive) {
        const { flight } = drive
        owner.quiet -= tick
        if (flight.flying) {
          const struck = flight.slams !== owner.slams
          if (struck) owner.slam(drive)
          if (flight.rub > 0.3) owner.slide(drive)
          owner.chafe(drive, struck && flight.slamY > 0.2)
        } else if (owner.aloft && drive.landingCount) owner.alight(drive)
        owner.aloft = flight.flying
        owner.slams = flight.slams
      },
      render(seconds: number) {
        if (!owner.screech && !owner.heard) return
        owner.sound.screech(owner.screech)
        owner.heard = owner.screech > 0
        // A car that hops along keeps a trace of the noise between two touches.
        owner.screech = owner.screech < 0.02 ? 0 : owner.screech * Math.exp(-seconds / 0.07)
      },
      reset() {
        if (owner.heard) owner.sound.screech(0)
        owner.aloft = owner.heard = false
        owner.slams = owner.rubbed = owner.quiet = owner.screech = 0
      },
    }
  }
}
