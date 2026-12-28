import type { CarPhysics } from './car-physics.ts'
import type { Elevation } from '../editor/corridor-profile.ts'
import type { TrackPoint } from '../track.ts'
import { carPhysics, type CarModel } from './car-physics.ts'
import { softness, surfaces, type Lift, type TerrainMap } from './surfaces.ts'

export const gravity = 9.81
export const mass = carPhysics.hatch.mass
export const halfBase = 1.22
const halfTrack = 0.754
const bump = 0.11
const droop = 0.18

export type Wheel = {
  ahead: number
  right: number
  height: number
  offset: number
  contact: boolean
  load: number
  spin: number
  slip: number
  skid: number
  recovering: boolean
  surface: number // its row in `surfaces`
  sink: number // metres that the ground may give way here. It changes over the distance rolled, without a step
  x: number
  z: number // where it stood after the last tick
  kerb: number // metres that a kerb lifts it
  drop: number // metres that a broken wheel lets its corner sink
}

function heightAt(ground: Elevation, [x, z]: TrackPoint, dx: number, dz: number, ahead: number, right: number) {
  return ground(x + ahead * dx - right * dz, z + ahead * dz + right * dx)
}

function valid(height: number) {
  return Number.isFinite(height) && height !== -50
}

export function createSuspension(point: TrackPoint, heading: number, ground: Elevation, terrain?: TerrainMap, model: CarModel = 'hatch') {
  const dx = Math.cos(heading),
    dz = Math.sin(heading)
  const staticLoad = (carPhysics[model].mass * gravity) / 4
  const center = ground(...point)
  const wheels: Wheel[] = [halfBase, -halfBase].flatMap(ahead =>
    [-halfTrack, halfTrack].map(right => {
      const height = heightAt(ground, point, dx, dz, ahead, right)
      return {
        ahead,
        right,
        height: valid(height) ? height : valid(center) ? center : 0,
        offset: 0,
        contact: true,
        load: staticLoad,
        spin: 0,
        slip: 0,
        skid: 0,
        recovering: !valid(height),
        surface: terrain ? terrain.surfaceAt(point[0] + ahead * dx - right * dz, point[1] + ahead * dz + right * dx) : 0,
        sink: 0,
        x: NaN,
        z: NaN,
        kerb: 0,
        drop: 0,
      }
    }),
  )
  const [fl, fr, rl, rr] = wheels.map(wheel => wheel.height)
  const bodyY = (fl + fr + rl + rr) / 4
  const pitch = Math.atan((fl + fr - rl - rr) / (4 * halfBase))
  const roll = Math.atan((fr + rr - fl - rl) / (4 * halfTrack))
  for (const w of wheels) w.offset = w.height - bodyY - Math.tan(pitch) * w.ahead - Math.tan(roll) * w.right
  return wheelState(ground, terrain, wheels, bodyY, pitch, roll)
}

function wheelState(
  ground: Elevation,
  terrain:
    | {
        liftAt: (fromX: number, fromZ: number, x: number, z: number, out: Lift) => void
        surfaceAt: (x: number, z: number) => number
        readonly chunks: number
      }
    | undefined,
  wheels: Wheel[],
  bodyY: number,
  pitch: number,
  roll: number,
) {
  return {
    ground,
    terrain,
    wheels,
    bodyY,
    pitch,
    roll,
    verticalSpeed: 0,
    pitchRate: 0,
    rollRate: 0,
    airborne: false,
    flightTime: 0,
    landingSpeed: 0,
    landingCount: 0,
    grip: 1,
    // Metres that a broken front end sits lower. The front wheels then reach the road later.
    frontDrop: 0,
    // The wheels that have started to climb a kerb, how fast the last one met it in m/s, and the push of the edges on the car in N and Nm.
    kerbCount: 0,
    kerbSpeed: 0,
    kerbX: 0,
    kerbZ: 0,
    kerbTurn: 0,
    collisionGrace: 0, // seconds of impact protection remaining after a track recovery
    // What an impact still has to give to the body, in rad/s and m/s, and how loose it has left the dampers, 0 to 1.
    shovePitch: 0,
    shoveRoll: 0,
    shoveUp: 0,
    sway: 0,
  }
}

export type Suspension = ReturnType<typeof createSuspension>

// What the suspension wants to know of an impact. A contact of a collision has all of it.
export type Blow = {
  closing: number // m/s
  normalAhead: number
  normalRight: number // unit vector out of the car, towards what it hit
  ahead: number
  right: number // where, from the centre
}
type Shaken = Pick<Suspension, 'shovePitch' | 'shoveRoll' | 'shoveUp' | 'sway'>

// How hard a blow leans the body, in radians before the springs and the ground have their say.
// On level ground that gives about 3 degrees at 30 km/h and 8 at any higher speed.
export function leanOf(closing: number) {
  return 0.175 * (1 - Math.exp(-closing / 25))
}

// Rad/s that the springs need to reach a radian of lean, and the seconds in which the blow gives them.
const kick = { pitch: 21, roll: 27, up: 5, seconds: 0.025 }

// Throw the body about on its springs. The nose dives into what it hits, the tail squats, and a blow on a flank lifts that side.
// `heft` is how solid the thing was: 1 for a wall, less for something that gives way at once.
export function shake(car: Shaken, { closing, normalAhead, normalRight, ahead, right }: Blow, heft = 1) {
  const lean = leanOf(closing * heft)
  // A blow off the centre also dips the corner that took it, so no two hits rock the car alike.
  const corner = Math.abs(normalAhead) * Math.max(-1, Math.min(1, right / 0.9)),
    end = Math.abs(normalRight) * Math.max(-1, Math.min(1, ahead / 2))
  // Once wheels leave the ground only the weight of the car holds it back, so a hard blow needs less than its share.
  const spent = 1 - 3.4 * Math.max(0, lean - 0.07)
  car.shovePitch = -kick.pitch * spent * lean * (normalAhead * (1 - 0.13 * Math.abs(corner)) + 0.2 * end)
  car.shoveRoll = kick.roll * spent * lean * (normalRight - 0.52 * corner)
  car.shoveUp = kick.up * lean * lean
  car.sway = Math.max(car.sway, Math.min(1, 0.6 + 4 * lean))
}

// Radians from the ground at which the body stops leaning further.
const furthest = 0.17

// On a slope or over a crest nothing but the weight of the car would stop a lifted end, and the same blow would throw it twice as far.
function restrain(car: Suspension, dt: number) {
  const [frontLeft, frontRight, rearLeft, rearRight] = car.wheels
  const pitch =
    car.pitch - (frontLeft.height + frontRight.height - rearLeft.height - rearRight.height) / (2 * (frontLeft.ahead - rearLeft.ahead))
  const roll =
    car.roll - (frontRight.height + rearRight.height - frontLeft.height - rearLeft.height) / (2 * (frontRight.right - frontLeft.right))
  if (pitch * car.pitchRate > 0) car.pitchRate *= Math.exp(-40 * (pitch / furthest) ** 4 * dt)
  if (roll * car.rollRate > 0) car.rollRate *= Math.exp(-40 * (roll / furthest) ** 4 * dt)
}

const lift: Lift = { height: 0, x: 0, z: 0 }
// The share of the load on a climbing wheel that the edge of the kerb turns against the car.
const steep = 0.5
// How fast a wheel on a kerb can work the damper, in m/s. The tyre swallows what comes faster, so the body hardly feels it.
const cushion = 0.8

// How the ground gives way under a wheel.
function soften(terrain: TerrainMap, wheel: Wheel, x: number, z: number, travel: number) {
  wheel.surface = terrain.surfaceAt(x, z)
  const { sink } = surfaces[wheel.surface]
  if (!sink && !wheel.sink) return 0
  wheel.sink += (sink - wheel.sink) * (1 - Math.exp(-travel / 0.5))
  if (wheel.sink < 1e-5) wheel.sink = 0
  return -wheel.sink * softness(x, z)
}

function absorb(car: Suspension, dt: number) {
  const share = 1 - Math.exp(-dt / kick.seconds)
  car.pitchRate += share * car.shovePitch
  car.rollRate += share * car.shoveRoll
  car.verticalSpeed += share * car.shoveUp
  car.shovePitch -= share * car.shovePitch
  car.shoveRoll -= share * car.shoveRoll
  car.shoveUp -= share * car.shoveUp
  car.sway = Math.max(0, car.sway - dt / 1.5)
  if (!car.sway) car.shovePitch = car.shoveRoll = car.shoveUp = 0
}

export function stepSuspension(
  car: Suspension & { model?: CarModel },
  point: TrackPoint,
  heading: number,
  travel: number,
  acceleration: number,
  lateral: number,
  dt: number,
  downforce = 0,
) {
  const dx = Math.cos(heading),
    dz = Math.sin(heading)
  const physics = carPhysics[car.model ?? 'hatch']
  const scale = physics.mass / mass
  // For a second after an impact the body rocks on its springs before the dampers gather it.

  // The tyres slide after it, so the turn that it forces on the car leans the body less.
  const leaning = lateral * (1 - 0.7 * car.sway)
  const damper = physics.damping * (1 - 0.82 * car.sway)
  if (car.sway) absorb(car, dt)
  const { pitchTorque, rollTorque, grounded, penetration } = wheelForces(car, point, { travel, dt, downforce, dx, dz, physics, damper })
  car.bodyY += car.verticalSpeed * dt + penetration
  const lever = grounded ? physics.mass * 0.34 : 0
  car.pitchRate += ((pitchTorque + acceleration * lever) / (1500 * scale) - car.pitchRate) * dt
  car.rollRate += ((rollTorque + leaning * lever) / (650 * scale) - car.rollRate) * dt
  if (car.sway) restrain(car, dt)
  car.pitch = Math.max(-0.55, Math.min(0.55, car.pitch + car.pitchRate * dt))
  car.roll = Math.max(-0.55, Math.min(0.55, car.roll + car.rollRate * dt))
}

type WheelStep = {
  travel: number
  dt: number
  downforce: number
  dx: number
  dz: number
  physics: Readonly<CarPhysics>
  damper: number
}
function wheelForces(car: Suspension & { model?: CarModel }, point: TrackPoint, step: WheelStep) {
  const { travel, dt, downforce, dx, dz, physics, damper } = step
  const scale = physics.mass / mass,
    staticLoad = (physics.mass * gravity) / 4
  let force = 0,
    pitchTorque = 0,
    rollTorque = 0,
    impact = 0
  let grounded = false
  let penetration = 0,
    met = false
  car.kerbX = car.kerbZ = car.kerbTurn = 0
  const slope = Math.tan(car.pitch),
    bank = Math.tan(car.roll)
  for (const wheel of car.wheels) {
    const { ahead, right, height } = wheel
    const { climbing, over, encountered } = sampleWheel(car, point, travel, dt, dx, dz, met, wheel, ahead, right, height)

    met = encountered
    const relative = car.verticalSpeed + car.pitchRate * ahead + car.rollRate * right
    const compression = wheel.height - (ahead > 0 ? car.frontDrop : 0) - wheel.drop - car.bodyY - slope * ahead - bank * right
    const rate = (wheel.height - height) / dt - relative
    const predicted = compression - relative * dt
    wheel.offset = Math.max(-droop, Math.min(bump, predicted))
    wheel.contact = predicted >= -droop
    wheel.load = 0
    if (!wheel.contact) continue
    grounded = true
    // A tyre meeting the surface mid-tick supports the car for the remainder.
    const fraction = rate > 0 ? Math.min(1, (predicted + droop) / (rate * dt)) : 1
    impact = Math.max(impact, rate)
    const stop = Math.max(0, predicted - 0.06)
    const spring = staticLoad + 33000 * scale * predicted + 1200000 * scale * stop * stop
    const loadAt = (pace: number) => Math.min(staticLoad * 15, Math.max(0, spring + damper * pace) * fraction)
    // At high compression speed the damper valve opens, taking the edge off a bump without losing rebound damping.
    wheel.load = loadAt(over ? Math.max(-cushion, Math.min(cushion, rate)) : Math.min(physics.dampingCompressionLimit, rate))
    force += wheel.load
    supportClimb(car, point, wheel, climbing, rate, loadAt)
    pitchTorque += wheel.load * ahead
    rollTorque += wheel.load * right
    penetration = Math.max(penetration, predicted - bump)
  }

  integrateForces(car, dt, downforce, physics, force, impact, grounded, met)
  return { pitchTorque, rollTorque, grounded, penetration }
}

function sampleWheel(
  car: Suspension & { model?: CarModel },
  point: TrackPoint,
  travel: number,
  dt: number,
  dx: number,
  dz: number,
  met: boolean,
  wheel: Wheel,
  ahead: number,
  right: number,
  height: number,
) {
  let next = heightAt(car.ground, point, dx, dz, ahead, right)
  let climbing = false,
    over = false
  if (car.terrain) {
    const x = point[0] + ahead * dx - right * dz,
      z = point[1] + ahead * dz + right * dx
    ;({ met, climbing } = wheelTravel(car, dt, met, wheel, climbing, x, z))
    // The tick in which the wheel leaves the kerb belongs to it too.
    over = lift.height > 0 || wheel.kerb > 0
    wheel.kerb = lift.height
    wheel.x = x
    wheel.z = z
    next += lift.height + soften(car.terrain, wheel, x, z, travel)
  }
  sampleSupport(travel, wheel, height, next)
  return { climbing, over, encountered: met }
}

function wheelTravel(
  car: Suspension & { model?: CarModel },
  dt: number,
  met: boolean,
  wheel: Wheel,
  climbing: boolean,
  x: number,
  z: number,
) {
  // A wheel that was put somewhere else has not rolled there.
  const rolled = Math.abs(x - wheel.x) + Math.abs(z - wheel.z) < 2,
    fromX = rolled ? wheel.x : x,
    fromZ = rolled ? wheel.z : z
  if (car.collisionGrace > 0) wheel.kerb = lift.height = 0
  else car.terrain!.liftAt(fromX, fromZ, x, z, lift)
  climbing = lift.height > wheel.kerb
  if (climbing && !wheel.kerb) {
    const pace = Math.abs((x - fromX) * lift.x + (z - fromZ) * lift.z) / dt
    car.kerbSpeed = Math.max(met ? car.kerbSpeed : 0, pace)
    met = true
  }
  return { met, climbing }
}

function supportClimb(
  car: Suspension & { model?: CarModel },
  point: TrackPoint,
  wheel: Wheel,
  climbing: boolean,
  rate: number,
  loadAt: (pace: number) => number,
) {
  if (climbing) {
    // The edge meets the whole wheel, however little of it reaches the body.
    const push = steep * loadAt(Math.min(7, rate)),
      rx = wheel.x - point[0],
      rz = wheel.z - point[1]
    car.kerbX += push * lift.x
    car.kerbZ += push * lift.z
    car.kerbTurn += push * (rx * lift.z - rz * lift.x)
  }
}

function integrateForces(
  car: Suspension & { model?: CarModel },
  dt: number,
  downforce: number,
  physics: Readonly<CarPhysics>,
  force: number,
  impact: number,
  grounded: boolean,
  met: boolean,
) {
  if (met) {
    car.kerbCount++
    // Springs without dampers would throw the car off the kerb.
    car.sway *= 0.15
  }
  if (!grounded) {
    car.flightTime += dt
    car.grip = 0
  } else {
    if (car.flightTime > 0.05) {
      car.landingCount++
      car.landingSpeed = impact
    }
    car.flightTime = 0
    car.grip = Math.min(1, car.grip + dt / 0.12)
  }
  car.airborne = !grounded
  const support = force / physics.mass
  // The aero assist gathers the car as it unloads over a crest. The normal ride height and grip need no extra load.
  const unloading =
    downforce && car.wheels.every(wheel => !wheel.kerb && !wheel.recovering && !surfaces[wheel.surface].loose)
      ? downforce * Math.max(0, 1 - support / gravity)
      : 0
  car.verticalSpeed += (support - gravity - unloading) * dt
}

function sampleSupport(travel: number, wheel: Wheel, height: number, next: number) {
  // Keep the last support over holes. Rejoin a new surface gradually, without
  // passing an elevation discontinuity into the damper as an impact.
  const delta = next - height
  const smooth = 0.008 + travel * 0.08
  if (!valid(next)) wheel.recovering = true
  else if (wheel.recovering || Math.abs(delta) > 0.14 + travel * 0.8) {
    wheel.height += Math.max(-smooth, Math.min(smooth, delta))
    wheel.recovering = Math.abs(delta) > smooth
  } else {
    // Rolling over sound ground, the wheel must keep up with the steepest ramps of the map, or the car sinks into them.
    const climb = 0.008 + travel * 0.2
    wheel.height += Math.max(-climb, Math.min(climb, delta))
  }
}
