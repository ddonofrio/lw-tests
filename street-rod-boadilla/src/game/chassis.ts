import type { CarModel } from './car-physics.ts'
import type { Suspension } from './suspension.ts'
import type { TrackPoint } from '../track.ts'

// m/s². A little less than on Earth, so that a flight can be read.
export const flightGravity = 9.2

// Body space is that of the model: x to the right, y up from the road under the tyres, and the nose along -z.
// The centre of mass sits on the middle line.
export const centre = 0.55

// Squares of the radii of gyration about the three axes of the body: pitch, yaw and roll.
const inertia = [1.6, 1.72, 0.56] as const

export const tyre = 0.34

// What a flight does beyond the plain one. barrel: rolls about its length. flip: nose over tail. corkscrew: both.
// side, roof: comes down on that and slides on it. hero: one whole roll in the air, and it lands on its wheels and drives on.
// teeter: slides to a stop on its side, rocks there and falls, on its wheels or on its roof.
export type Stunt = 'barrel' | 'flip' | 'corkscrew' | 'side' | 'roof' | 'hero' | 'teeter'

export const stunts: readonly Stunt[] = ['barrel', 'flip', 'corkscrew', 'side', 'roof', 'hero', 'teeter']

export type Flight = {
  flying: boolean // the box is in charge. Otherwise the driving model and the springs are
  roadJump: boolean // ordinary takeoff from the road, clear of an impact or a stunt
  asleep: boolean // lying still off its wheels
  y: number // height of the centre of mass. Its place on the map follows from `point`
  x: number
  z: number
  qx: number
  qy: number
  qz: number
  qw: number // attitude, body to world
  wx: number
  wy: number
  wz: number // rad/s, in world axes
  age: number // seconds since it left the ground model
  still: number // seconds of almost no motion
  touching: boolean // something other than air held it up on the last tick
  altitude: number // metres between the lowest point of the car and the ground
  launches: number // how often it took off
  slams: number
  slam: number // how often it struck the ground, and how fast the last time, in m/s
  slamX: number
  slamY: number
  slamZ: number // where on the car
  rub: number // m/s at which bodywork slides over the ground, 0 when none does
  rubX: number
  rubY: number
  rubZ: number // where on the car
  dug: number // metres that the wheels have ploughed sideways through soft ground
  stunt?: Stunt // what this flight does
  plan?: Stunt // what the next one has to do, for the lab and the tests
  toPitch: number
  toRoll: number
  toYaw: number // rates that a stunt winds up to while it leaves the ground
  teeter: number // seconds that it has rocked on its side, -1 once it has fallen or lies still
  rears: number // 1 while its tail or its nose is up from a blow against a wall
  left: number // radians that a guided roll still has to turn before it lands
}

export function createFlight(): Flight {
  return {
    flying: false,
    roadJump: false,
    asleep: false,
    x: 0,
    y: 0,
    z: 0,
    qx: 0,
    qy: 0,
    qz: 0,
    qw: 1,
    wx: 0,
    wy: 0,
    wz: 0,
    age: 0,
    still: 0,
    touching: false,
    altitude: 0,
    launches: 0,
    slams: 0,
    slam: 0,
    slamX: 0,
    slamY: 0,
    slamZ: 0,
    rub: 0,
    rubX: 0,
    rubY: 0,
    rubZ: 0,
    dug: 0,
    toPitch: 0,
    toRoll: 0,
    toYaw: 0,
    teeter: 0,
    rears: 0,
    left: 0,
  }
}

// What the box shares with the driving model. Both keep the speed of the car in the same three numbers.
export type Vehicle = { seed: number; kerbCount: number; kerbX: number; kerbZ: number; model?: CarModel } & Pick<
  Suspension,
  | 'ground'
  | 'terrain'
  | 'wheels'
  | 'bodyY'
  | 'pitch'
  | 'roll'
  | 'verticalSpeed'
  | 'pitchRate'
  | 'rollRate'
  | 'airborne'
  | 'flightTime'
  | 'landingSpeed'
  | 'landingCount'
  | 'grip'
  | 'shovePitch'
  | 'shoveRoll'
  | 'shoveUp'
  | 'sway'
> & {
    point: TrackPoint
    heading: number
    sideslip: number
    yawRate: number
    speed: number
    forwardSpeed: number
    vx: number
    vz: number
    flight: Flight
  }

// The axes of the body in the world, right, up and back, in the columns of a matrix.
export const m = new Float64Array(9)

export function turn({ qx, qy, qz, qw }: Flight) {
  m[0] = 1 - 2 * (qy * qy + qz * qz)
  m[1] = 2 * (qx * qy - qw * qz)
  m[2] = 2 * (qx * qz + qw * qy)
  m[3] = 2 * (qx * qy + qw * qz)
  m[4] = 1 - 2 * (qx * qx + qz * qz)
  m[5] = 2 * (qy * qz - qw * qx)
  m[6] = 2 * (qx * qz - qw * qy)
  m[7] = 2 * (qy * qz + qw * qx)
  m[8] = 1 - 2 * (qx * qx + qy * qy)
}

// The attitude of the springs as a quaternion, in the order of turns that the renderer uses.
function attitude(flight: Flight, heading: number, pitch: number, roll: number) {
  const yaw = -Math.PI / 2 - heading
  const c1 = Math.cos(pitch / 2),
    s1 = Math.sin(pitch / 2),
    c2 = Math.cos(yaw / 2),
    s2 = Math.sin(yaw / 2),
    c3 = Math.cos(roll / 2),
    s3 = Math.sin(roll / 2)
  flight.qx = s1 * c2 * c3 + c1 * s2 * s3
  flight.qy = c1 * s2 * c3 - s1 * c2 * s3
  flight.qz = c1 * c2 * s3 - s1 * s2 * c3
  flight.qw = c1 * c2 * c3 + s1 * s2 * s3
}

export type Place = { x: number; y: number; z: number }

// Where a point of the car is in the world, whoever is in charge.
export function toWorld(car: Vehicle, x: number, y: number, z: number, out: Place) {
  const { flight } = car
  if (!flight.flying) attitude(flight, car.heading, car.pitch, car.roll)
  turn(flight)
  out.x = car.point[0] + m[0] * x + m[1] * y + m[2] * z
  out.y = car.bodyY + m[3] * x + m[4] * y + m[5] * z
  out.z = car.point[1] + m[6] * x + m[7] * y + m[8] * z
  return out
}

// A direction of the car in the world.
export function toWay(car: Vehicle, x: number, y: number, z: number, out: Place) {
  const { flight } = car
  if (!flight.flying) attitude(flight, car.heading, car.pitch, car.roll)
  turn(flight)
  out.x = m[0] * x + m[1] * y + m[2] * z
  out.y = m[3] * x + m[4] * y + m[5] * z
  out.z = m[6] * x + m[7] * y + m[8] * z
  return out
}

// A place in the world as a point of a flying car, and a direction in the world as one of the car.
export function toCar({ flight }: Vehicle, x: number, y: number, z: number, out: Place) {
  turn(flight)
  const dx = x - flight.x,
    dy = y - flight.y,
    dz = z - flight.z
  out.x = m[0] * dx + m[3] * dy + m[6] * dz
  out.y = m[1] * dx + m[4] * dy + m[7] * dz + centre
  out.z = m[2] * dx + m[5] * dy + m[8] * dz
  return out
}

export const spin = new Float64Array(3)

// Turn an angular momentum into a rate of turn, in world axes.
export function spinOf(lx: number, ly: number, lz: number) {
  const a = (m[0] * lx + m[3] * ly + m[6] * lz) / inertia[0]
  const b = (m[1] * lx + m[4] * ly + m[7] * lz) / inertia[1]
  const c = (m[2] * lx + m[5] * ly + m[8] * lz) / inertia[2]
  spin[0] = m[0] * a + m[1] * b + m[2] * c
  spin[1] = m[3] * a + m[4] * b + m[5] * c
  spin[2] = m[6] * a + m[7] * b + m[8] * c
}

// And back. The axes of the box have to be up to date for both.
export function momentumOf(wx: number, wy: number, wz: number) {
  const a = (m[0] * wx + m[3] * wy + m[6] * wz) * inertia[0]
  const b = (m[1] * wx + m[4] * wy + m[7] * wz) * inertia[1]
  const c = (m[2] * wx + m[5] * wy + m[8] * wz) * inertia[2]
  spin[0] = m[0] * a + m[1] * b + m[2] * c
  spin[1] = m[3] * a + m[4] * b + m[5] * c
  spin[2] = m[6] * a + m[7] * b + m[8] * c
}

// Energy of the motion per kilogram, in J.
export function motion(car: Vehicle) {
  const { wx, wy, wz } = car.flight
  momentumOf(wx, wy, wz)
  return (car.vx ** 2 + car.verticalSpeed ** 2 + car.vz ** 2 + wx * spin[0] + wy * spin[1] + wz * spin[2]) / 2
}

export function energyOf(car: Vehicle, gravity = flightGravity) {
  turn(car.flight)
  return motion(car) + gravity * car.flight.y
}

// Hand the car from its springs to the box, just as it stands and moves.
export function takeOff(car: Vehicle, roadJump = false) {
  const { flight, heading, pitch, pitchRate, rollRate } = car
  if (flight.flying) return
  attitude(flight, heading, pitch, car.roll)
  turn(flight)
  flight.x = car.point[0] + m[1] * centre
  flight.y = car.bodyY + m[4] * centre
  flight.z = car.point[1] + m[7] * centre
  flight.wx = -Math.sin(heading) * pitchRate + m[2] * rollRate
  flight.wy = -car.yawRate + m[5] * rollRate
  flight.wz = Math.cos(heading) * pitchRate + m[8] * rollRate
  flight.flying = true
  flight.roadJump = roadJump
  flight.asleep = flight.touching = false
  flight.age = flight.still = flight.rub = flight.dug = flight.left = flight.teeter = flight.rears = 0
  flight.stunt = undefined
  flight.launches++
  car.shovePitch = car.shoveRoll = car.shoveUp = car.sway = 0
  car.airborne = true
  car.grip = 0
}

// Give the box the rates of turn that the springs talk about: the rise of the nose, the rise of the right side, and the turn of the heading.
export function setRates(car: Vehicle, pitchRate: number, rollRate: number, yawRate: number) {
  const { flight, heading } = car
  turn(flight)
  flight.wx = -Math.sin(heading) * pitchRate + m[2] * rollRate
  flight.wy = -yawRate + m[5] * rollRate
  flight.wz = Math.cos(heading) * pitchRate + m[8] * rollRate
}

// Throw up the end away from a wall that has stopped the car. `pitchRate` is below 0 when the tail goes up.
// With a `twist` it turns half round on its nose and falls on its roof.
export function rearUp(car: Vehicle, pitchRate: number, yawRate: number, up: number, twist: number) {
  takeOff(car)
  setRates(car, pitchRate, 0, yawRate)
  car.verticalSpeed = Math.max(car.verticalSpeed, up)
  car.flight.toRoll = twist
  car.flight.left = Math.abs(twist) && Math.PI
  car.flight.rears = 1
}

// Lay a flying car over to one side, for the lab and the tests. `roll` is in radians, positive with its right side up.
export function setAttitude(car: Vehicle, roll: number) {
  attitude(car.flight, car.heading, 0, roll)
  Object.assign(car.flight, { wx: 0, wy: 0, wz: 0 })
}

export const rollsOn = ({ stunt }: Flight) => stunt === 'barrel' || stunt === 'corkscrew'

// How fast the car turns about its width and about its length, in rad/s. Its turn about the upright axis is left out.
export function tiltOf(car: Vehicle, out: { pitch: number; roll: number }) {
  const { flight } = car
  turn(flight)
  out.pitch = m[0] * flight.wx + m[3] * flight.wy + m[6] * flight.wz
  out.roll = m[2] * flight.wx + m[5] * flight.wy + m[8] * flight.wz
  return out
}

// Take some of that away.
export function calmTilt(car: Vehicle, pitch: number, roll: number) {
  const { flight } = car
  turn(flight)
  flight.wx -= pitch * m[0] + roll * m[2]
  flight.wy -= pitch * m[3] + roll * m[5]
  flight.wz -= pitch * m[6] + roll * m[8]
}

// How easily a push along a direction moves a point of the car, compared with its centre of mass, which gives 1.
export function yieldAt(car: Vehicle, rx: number, ry: number, rz: number, nx: number, ny: number, nz: number) {
  turn(car.flight)
  return ease(rx, ry, rz, nx, ny, nz)
}

export function ease(rx: number, ry: number, rz: number, nx: number, ny: number, nz: number) {
  const lx = ry * nz - rz * ny,
    ly = rz * nx - rx * nz,
    lz = rx * ny - ry * nx
  spinOf(lx, ly, lz)
  return 1 + lx * spin[0] + ly * spin[1] + lz * spin[2]
}

export { perform, steadiness, stumble, push } from './chassis-stunts.ts'

export { tumbling, landed, stepFlight } from './chassis-landing.ts'
