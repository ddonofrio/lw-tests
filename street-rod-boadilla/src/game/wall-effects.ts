import type { Footprint } from '../editor/corridor-profile.ts'
import { type Contact, kinds, type Kind, type OutcomeId, type Obstacle, footprint, outcomeOf } from './collision.ts'
import { type Place, toWorld } from './chassis.ts'
import type { Harm, Spot, WallMarks } from './wall-marks.ts'
import type { Scratch } from '../rally-car.ts'
import type { Particles } from './particles.ts'
import type { Debris } from './debris.ts'
import type { Drive } from './course.ts'
import { wear, shed, cloud, shower, shedFragments, emitSparks } from './wall-fragments.ts'

// How a wall is drawn: its colour, and how far its face stands out from the line of the obstacle, above its foot and at it.
export type Skin = Pick<Footprint, 'front' | 'plinth' | 'color'>

export type Piece = { x: number; z: number; angle: number; long: number; wide: number }

export type WallSound = { grate(level: number, seconds?: number): void; screech(level: number): void; brush?(level: number): void }

// Walls. A post is as hard, but the car cannot rub along it.
export const isSolid = ({ kind }: Pick<Contact, 'kind'>) => Boolean((kinds[kind] as Kind).solid && !(kinds[kind] as Kind).post)

const reach: Place = { x: 0, y: 0, z: 0 }

const tick = 1 / 120

export const clamp = (value: number) => Math.max(0, Math.min(1, value))

// The part of a flank that a wall reaches, in metres above the wheels: from the sill to the belt line.
export const flank = { low: 0.2, high: 0.76 }

// A car that rubs along a wall touches it again and again. After this many seconds without a touch it has left.
export const lapse = 0.12

// Metres rubbed after which the flank gets another, deeper layer of scratches.
export const layers = [1, 6, 20, 50]

// What each kind of damage looks like: metres round the blow at the least and the most, and what flies off at once.
type Look = { harm: Harm; from: number; more: number; bricks: number; slabs: number; chips: number; dust: number }

const looks: Partial<Record<OutcomeId, Look>> = {
  scuff: { harm: 'scuff', from: 0.14, more: 0.3, bricks: 0, slabs: 0, chips: 2, dust: 2 },
  chip: { harm: 'chip', from: 0.24, more: 0.34, bricks: 1, slabs: 5, chips: 10, dust: 8 },
  crack: { harm: 'crack', from: 0.52, more: 0.36, bricks: 9, slabs: 9, chips: 12, dust: 18 },
  breach: { harm: 'breach', from: 1.05, more: 0.5, bricks: 16, slabs: 9, chips: 10, dust: 26 },
}

looks.cornice = looks.embed = looks.breach

// m/s at which each of them has reached its most.
const fullest: Record<Harm, number> = { scuff: 6, chip: 17, crack: 33, breach: 58 }

// The loose rim falls once, then the pile settles underneath it.
type Slide = { spot: Spot; ground: number; hole: number; wide: number; age: number }

const sliding = { bricks: 12, drop: 0.42, settled: 1.1 }

export function createWallEffects(...args: ConstructorParameters<typeof WallEffectsSession>) {
  return new WallEffectsSession(...args).api()
}

export class WallEffectsSession {
  marks
  skins
  car
  particles
  debris
  sound
  breakOff
  random
  plain: Skin
  spot: Spot
  slides: Slide[] = []
  flattened = 0
  brushed = 0
  stroke = 0
  reached = 0
  onward = 0
  penX = 0
  penZ = 0
  serial = 0
  layer = 0
  from = 0
  to = 0
  pressed = 0
  press = 0
  idle
  since
  sparks = 0
  dust = 0
  sounding = false
  spread
  constructor({
    marks,
    skins,
    car,
    particles,
    debris,
    sound,
    breakOff = () => [],
    random = Math.random,
  }: {
    marks: Pick<WallMarks, 'strokes' | 'harm' | 'heap' | 'leave'>
    skins: ReadonlyMap<number, Skin> // by obstacle
    car: { scratch(mark: Scratch): unknown }
    particles: Pick<Particles, 'emit'>
    debris: Pick<Debris, 'throw'>
    sound: WallSound
    // Break the drawn pieces of a low wall or a hedge off next to a point, `reach` more on each side.
    breakOff?: (obstacle: number, x: number, z: number, reach: number) => readonly Piece[]
    random?: () => number
  }) {
    this.marks = marks
    this.skins = skins
    this.car = car
    this.particles = particles
    this.debris = debris
    this.sound = sound
    this.breakOff = breakOff
    this.random = random

    this.plain = { front: NaN, plinth: { top: -Infinity, front: 0 }, color: '#a7967f' }
    this.spot = { x: 0, y: 0, z: 0, outX: 0, outZ: 0, color: '#fff' }

    // pieces of hedge seen so far

    // the wall under the pen, how far along it the line goes, and which way

    // of the scratch on the car

    this.idle = Infinity
    this.since = tick // seconds between the last two touches

    this.spread = (reach: number) => (random() * 2 - 1) * reach
  }

  // The spot on the drawn face of a wall, `along` metres from its start. The answer is reused.
  place = (drive: Drive, wall: Obstacle, along: number, faceX: number, faceZ: number, up: number) => {
    const dx = wall.bx - wall.ax,
      dz = wall.bz - wall.az,
      long = Math.hypot(dx, dz) || 1,
      side = -dz * faceX + dx * faceZ < 0 ? -1 : 1
    const { front, plinth, color } = this.skins.get(wall.id) ?? this.plain
    this.spot.outX = (-dz / long) * side
    this.spot.outZ = (dx / long) * side
    const x = wall.ax + (dx / long) * along,
      z = wall.az + (dz / long) * along,
      ground = drive.ground(x + this.spot.outX * 0.4, z + this.spot.outZ * 0.4)
    this.spot.y = (Number.isFinite(ground) ? ground : drive.bodyY) + up
    const out = this.spot.y < plinth.top ? plinth.front : Number.isNaN(front) ? wall.radius : front
    this.spot.x = x + out * this.spot.outX
    this.spot.z = z + out * this.spot.outZ
    this.spot.color = color
    return this.spot
  }

  draw = (drive: Drive, contact: Contact, depth: number) => {
    const owner = this
    const wall = drive.obstacles.get(contact.against)
    if (!wall) return
    const dx = wall.bx - wall.ax,
      dz = wall.bz - wall.az,
      long = Math.hypot(dx, dz)
    if (long < 0.05) return
    // A low wall stands in pieces, and the car leans on the one behind while its nose is already at the next.
    const next = drive.obstacles.get(wall.id + 1)?.run === wall.run || drive.obstacles.get(wall.id - 1)?.run === wall.run,
      over = next && !this.skins.has(wall.id) ? 2 * footprint.length : 0
    const cos = Math.cos(drive.heading),
      sin = Math.sin(drive.heading),
      way = drive.vx * dx + drive.vz * dz >= 0 ? 1 : -1
    // The front end of whatever lies against the wall draws the line.
    let x = contact.x,
      z = contact.z
    if (Math.abs(cos * contact.faceX + sin * contact.faceZ) < 0.05 && Math.abs(contact.toRight) > 0.8) {
      const lead = Math.sign(cos * dx + sin * dz) * way * footprint.length
      x = drive.point[0] + lead * cos - contact.toRight * sin
      z = drive.point[1] + lead * sin + contact.toRight * cos
    }
    const along = Math.max(-over, Math.min(long + over, ((x - wall.ax) * dx + (z - wall.az) * dz) / long)),
      top = Math.min(flank.high + 0.09, wall.top - 0.02),
      up = (flank.low + top) / 2
    this.updateStroke(wall, dx, dz, long, over, way, along, begin)
    function begin(at: number) {
      owner.stroke = wall!.id
      owner.onward = way
      owner.reached = at
      owner.marks.strokes.begin(owner.place(drive, wall!, at, contact.faceX, contact.faceZ, up), depth, contact.seed + wall!.id)
    }
    if (way * (along - this.reached) < 0.06) return
    this.reached = along
    this.penX = wall.ax + (dx / long) * along
    this.penZ = wall.az + (dz / long) * along
    this.stroke = wall.id
    this.marks.strokes.extend(this.place(drive, wall, along, contact.faceX, contact.faceZ, up), depth, top - flank.low)
  }
  wear = wear.bind(this)

  shed = shed.bind(this)

  cloud = cloud.bind(this)

  shower = shower.bind(this)

  // The mark of a blow, and what flies off.
  strike = (drive: Drive, contact: Contact) => {
    const outcome = outcomeOf(contact)
    if (outcome === 'chunk' || outcome === 'vault') return this.shatter(drive, contact)
    const look = looks[outcome],
      wall = drive.obstacles.get(contact.obstacle)
    if (!look || !wall) return
    const dx = wall.bx - wall.ax,
      dz = wall.bz - wall.az,
      long = Math.hypot(dx, dz) || 1,
      { harm, from, more, bricks, slabs, chips, dust } = look
    const force = clamp(contact.closing / fullest[harm]),
      along = ((contact.x - wall.ax) * dx + (contact.z - wall.az) * dz) / long
    const radius = Math.min(from + more * force, 0.55 * long),
      edge = Math.min(0.7 * radius, long / 2)
    const up = Math.min(
      contact.aloft
        ? Math.max(0.2, toWorld(drive, contact.right, contact.up, -contact.ahead, reach).y - wall.base)
        : harm === 'breach'
          ? 0.82
          : harm === 'crack'
            ? 0.66
            : 0.5,
      wall.top - 0.1,
    )
    const spot = { ...this.place(drive, wall, Math.max(edge, Math.min(long - edge, along)), contact.faceX, contact.faceZ, up) }
    const hole = this.marks.harm(harm, spot, radius, wall.base + wall.top - spot.y, contact.seed)
    // What comes off the wall is swept along with the car, and thrown back at it.
    const vx = 0.35 * drive.vx,
      vz = 0.35 * drive.vz
    this.shower(spot, 'brick', Math.ceil(0.6 * bricks), radius, force, vx, vz)
    this.shower(spot, 'halfBrick', Math.floor(0.4 * bricks), radius, force, vx, vz)
    this.shower(spot, 'plasterSlab', slabs, radius, force, vx, vz)
    this.shower(spot, 'plasterChip', chips, radius, force, vx, vz)
    this.cloud(
      spot,
      dust,
      0.5 + radius,
      vx,
      vz,
      harm === 'breach' ? 1.5 : 0.8 + 0.4 * radius,
      harm === 'breach' ? 3.4 : harm === 'crack' ? 2 : 1.3,
    )
    if (hole < 0) return
    const ground = drive.ground(spot.x + 0.5 * spot.outX, spot.z + 0.5 * spot.outZ)
    this.slides.push({ spot, ground: Number.isFinite(ground) ? ground : wall.base, hole, wide: radius, age: 0 })
  }

  // The top of a low wall comes off in blocks, which the car pushes on ahead.
  shatter = (drive: Drive, contact: Contact) => {
    const { closing, x, z, faceX, faceZ, obstacle } = contact,
      force = clamp(closing / 40)
    const wall = drive.obstacles.get(obstacle)!
    const pieces = this.breakOff(obstacle, x, z, closing > 25 ? 1 : 0)
    for (const piece of pieces) this.marks.leave('stub', piece.x, wall.base, piece.z, piece.angle, piece.long, piece.wide / 0.43)
    const count = Math.max(2, 2 * pieces.length)
    for (let i = 0; i < 3 * count; i++) {
      const on = (0.2 + 0.35 * this.random()) * closing,
        aside = this.spread(1.2),
        part = i < count ? 'masonryBlock' : i % 3 ? 'halfBrick' : 'plasterSlab'
      this.debris.throw({
        x: x - 0.3 * faceX - aside * faceZ,
        y: wall.base + 0.45 + 0.4 * this.random(),
        z: z - 0.3 * faceZ + aside * faceX,
        vx: -on * faceX - aside * 2 * faceZ,
        vy: (1.4 + 2.4 * this.random()) * (0.7 + force),
        vz: -on * faceZ + aside * 2 * faceX,
        part,
        spin: 3 + 6 * this.random(),
        life: 18 + 8 * this.random(),
      })
    }
    Object.assign(this.spot, { x, y: wall.base + 0.6, z, outX: faceX, outZ: faceZ })
    this.cloud(this.spot, 22, 1, 0.2 * drive.vx, 0.2 * drive.vz, 1.1, 2.2)
  }

  // Leaves in the air, and a gap that stays.
  rustle = (drive: Drive, id: number, first: boolean) => {
    const bush = drive.obstacles.get(id)
    if (!bush || bush.kind !== 'hedge') return
    const x = (bush.ax + bush.bx) / 2,
      z = (bush.az + bush.bz) / 2,
      pace = Math.hypot(drive.vx, drive.vz),
      force = clamp(pace / 22)
    for (const piece of this.breakOff(id, x, z, 0))
      this.marks.leave('litter', piece.x, bush.base, piece.z, piece.angle, piece.long, piece.wide)
    for (let i = 0; i < 9 + 20 * force; i++) {
      const keep = 0.25 + 0.7 * this.random(),
        dark = this.random()
      this.particles.emit({
        x: x + this.spread(0.35),
        y: bush.base + 0.25 + 0.5 * this.random(),
        z: z + this.spread(0.35),
        vx: keep * drive.vx + this.spread(2.2),
        vy: 1.2 + (2 + 3 * force) * this.random(),
        vz: keep * drive.vz + this.spread(2.2),
        r: 0.16 + 0.1 * dark,
        g: 0.26 + 0.12 * dark,
        b: 0.08 + 0.05 * dark,
        alpha: 1,
        size: 0.18 + 0.14 * this.random(),
        grow: 0.2,
        life: 0.9 + 1.1 * this.random(),
        drag: 1.6,
        lift: -3.4,
      })
    }
    for (let i = 0; i < 1 + 2 * force; i++)
      this.debris.throw({
        x,
        y: bush.base + 0.45,
        z,
        vx: (0.35 + 0.5 * this.random()) * drive.vx + this.spread(1.6),
        vy: 1.5 + 2.5 * this.random(),
        vz: (0.35 + 0.5 * this.random()) * drive.vz + this.spread(1.6),
        part: this.random() < 0.55 ? 'leafClump' : 'twig',
        spin: 5 + 8 * this.random(),
        life: 12 + 6 * this.random(),
      })
    if (first) this.sound.brush?.(0.25 + 0.75 * force)
    // Twigs draw fine lines along both flanks.
    if (this.brushed++ % 4 || this.brushed > 24) return
    this.shedFragments(id)
  }

  // Only the impact throws material outwards. The rest falls along the wall.
  crumble = (slide: Slide, seconds: number) => {
    const { spot, wide, age } = slide
    slide.age += seconds
    if (age < sliding.drop && slide.age >= sliding.drop) {
      for (let i = 0; i < sliding.bricks; i++) {
        const aside = this.spread(0.65 * wide),
          out = 0.16 + 0.22 * this.random()
        this.debris.throw({
          x: spot.x + out * spot.outX - aside * spot.outZ,
          y: spot.y + wide * (0.35 + 0.5 * this.random()),
          z: spot.z + out * spot.outZ + aside * spot.outX,
          vx: out * spot.outX,
          vy: -0.5 - 1.8 * this.random(),
          vz: out * spot.outZ,
          part: this.random() < 0.5 ? 'halfBrick' : 'brick',
          spin: 3 + 5 * this.random(),
          life: 16 + 8 * this.random(),
        })
      }
      this.cloud(spot, 5, wide, 0, 0, 0.8, 1.2)
    }
    const share = Math.min(1, slide.age / sliding.settled)
    this.marks.heap(slide.hole, spot, slide.ground - 0.03, 0.8 * wide, share * (2 - share))
    return share < 1
  }

  // Once a tick, after a new contact has been shown.
  onObserve = (drive: Drive) => {
    for (let first = true; this.flattened < drive.gone.length; this.flattened++, first = false)
      this.rustle(drive, drive.gone[this.flattened], first)
    this.idle += tick
    const contact = drive.contacts[drive.contacts.length - 1]
    if (!contact || drive.touchAge > 0 || !isSolid(contact)) {
      this.press *= Math.exp(-tick / 0.12)
      return
    }
    this.since = this.idle
    this.idle = 0
    if (contact.serial !== this.serial) {
      this.serial = contact.serial
      this.layer = 0
      this.from = this.to = contact.ahead
      this.pressed = 0
    }
    const push = clamp((contact.pressed - this.pressed) / tick / 25)
    this.press += (push - this.press) * (1 - Math.exp(-tick / 0.12))
    this.pressed = contact.pressed
    if (contact.tier === 'tap' || contact.aloft) return
    const depth = 0.5 + 0.5 * clamp(contact.closing / 9 + 0.4 * this.press)
    this.draw(drive, contact, depth)
    this.wear(contact, depth)
    if (contact.sliding > 2) this.shed(drive, contact)
  }

  // Whether it holds the sound of rubbing in this frame.
  onRender = (drive: Drive, seconds: number) => {
    for (let i = this.slides.length - 1; i >= 0; i--) if (!this.crumble(this.slides[i], seconds)) this.slides.splice(i, 1)
    this.idle += seconds
    const contact = drive.contacts[drive.contacts.length - 1]
    const pace = this.idle < 0.08 && contact && isSolid(contact) ? clamp((contact.sliding - 0.3) / 24) : 0
    if (!pace && !this.sounding) return false
    // At walking pace it only murmurs. The scream of the metal needs speed.
    this.sound.grate(pace * (0.4 + 0.6 * this.press))
    if (!drive.flight.flying) this.sound.screech(0.5 * clamp(2 * pace - 0.5) * (0.45 + 0.55 * this.press))
    this.sounding = pace > 0
    return true
  }

  onReset = () => {
    this.slides.length = this.flattened = this.brushed = 0
    this.stroke =
      this.reached =
      this.onward =
      this.serial =
      this.layer =
      this.from =
      this.to =
      this.pressed =
      this.press =
      this.sparks =
      this.dust =
        0
    this.idle = Infinity
    if (this.sounding) {
      this.sound.grate(0)
      this.sound.screech(0)
    }
    this.sounding = false
  }

  api() {
    const owner = this
    return {
      strike: owner.strike,
      observe: this.onObserve,
      render: this.onRender,
      reset: this.onReset,
    }
  }
  shedFragments = shedFragments.bind(this)

  emitSparks = emitSparks.bind(this)

  updateStroke(
    wall: Obstacle,
    dx: number,
    dz: number,
    long: number,
    over: number,
    way: 1 | -1,
    along: number,
    begin: (at: number) => void,
  ) {
    if (this.stroke !== wall.id) {
      // On to the next piece of the same face the line goes on. Round a corner a new one begins at the edge.
      const px = this.penX - wall.ax,
        pz = this.penZ - wall.az,
        before = (px * dx + pz * dz) / long
      const same =
        this.stroke && this.onward === way && this.since < lapse && Math.abs(px * dz - pz * dx) / long < 0.1 && Math.abs(along - before) < 5
      if (same) this.reached = before
      else
        begin(
          this.stroke && this.onward === way && this.since < lapse && over === 0 && Math.min(along, long - along) < 1
            ? way > 0
              ? 0
              : long
            : along,
        )
    } else if (this.onward !== way || this.since > lapse || Math.abs(along - this.reached) > 5) begin(along)
  }
}
