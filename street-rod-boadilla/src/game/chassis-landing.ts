import {
  type Vehicle,
  turn,
  momentumOf,
  spin,
  spinOf,
  rollsOn,
  m,
  centre,
  flightGravity,
  energyOf,
  type Flight,
  motion,
} from './chassis.ts'
import { winding, report, guide } from './chassis-stunts.ts'
import { normal, wheels, floorAt, gap, measure, slope, points, calmer, ground, plough, blow, crush, corners } from './chassis-contact.ts'
import { carPhysics, crestDownforce } from './car-physics.ts'

// Move the box along its speed and turn it, keeping its angular momentum.
function advance(car: Vehicle, dt: number) {
  const { flight } = car
  flight.x += car.vx * dt
  flight.y += car.verticalSpeed * dt
  flight.z += car.vz * dt
  const { wx, wy, wz, qx, qy, qz, qw } = flight
  if (!wx && !wy && !wz) return
  turn(flight)
  momentumOf(wx, wy, wz)
  const lx = spin[0],
    ly = spin[1],
    lz = spin[2],
    before = wx * lx + wy * ly + wz * lz
  const h = dt / 2
  let x = qx + h * (wx * qw + wy * qz - wz * qy),
    y = qy + h * (wy * qw + wz * qx - wx * qz)
  let z = qz + h * (wz * qw + wx * qy - wy * qx),
    w = qw - h * (wx * qx + wy * qy + wz * qz)
  const long = Math.hypot(x, y, z, w)
  flight.qx = x / long
  flight.qy = y / long
  flight.qz = z / long
  flight.qw = w / long
  turn(flight)
  spinOf(lx, ly, lz)
  const after = spin[0] * lx + spin[1] * ly + spin[2] * lz,
    keep = after > before ? Math.sqrt(before / after) : 1
  flight.wx = spin[0] * keep
  flight.wy = spin[1] * keep
  flight.wz = spin[2] * keep
}

// Radians from the slope of the ground within which the springs can take the car back, and the rates and the sideways speed that they stand.
const upright = { pitch: 0.5, roll: 0.42, spin: 3.2, turn: 5, aside: 36 }

const droop = 0.12,
  bump = 0.09

// A free roll may be under way before the first roof impact.
export function tumbling(car: Vehicle) {
  return (
    car.flight.flying &&
    (!!car.flight.stunt ||
      !!car.flight.rears ||
      Math.abs(car.roll) > upright.roll ||
      Math.abs(car.pitch) > upright.pitch ||
      Math.abs(car.rollRate) > upright.spin ||
      Math.abs(car.pitchRate) > upright.spin)
  )
}

// Whether the car stands, or is about to land, on its wheels.
function lands(car: Vehicle) {
  const { flight } = car
  if (flight.stunt && flight.age < winding) return false
  // It has turns left to do, and the speed for them.
  if (rollsOn(flight) && Math.abs(flight.left) > 0.8 && Math.hypot(car.vx, car.vz) > 4) return false
  const { x: nx, y: ny, z: nz } = normal
  if (m[1] * nx + m[4] * ny + m[7] * nz < 0.8) return false
  // How far the nose and the right side point out of the ground.
  const nose = -(m[2] * nx + m[5] * ny + m[8] * nz),
    right = m[0] * nx + m[3] * ny + m[6] * nz
  // An end that is up comes all the way down first.
  if (flight.rears && (flight.age < winding || Math.abs(nose) > 0.15)) return false
  if (Math.abs(nose) > Math.sin(upright.pitch) || Math.abs(right) > Math.sin(upright.roll)) return false
  const { wx, wy, wz } = flight
  const pitchRate = m[0] * wx + m[3] * wy + m[6] * wz,
    rollRate = m[2] * wx + m[5] * wy + m[8] * wz
  if (Math.abs(pitchRate) > upright.spin || Math.abs(rollRate) > upright.spin || Math.abs(wy) > upright.turn) return false
  // It is still rolling away from its wheels.
  if (flight.stunt !== 'hero' && Math.abs(rollRate) > 1.2 && right * rollRate >= 0) return false
  // Sideways at speed, the tyres would trip it.
  if (Math.abs(m[0] * car.vx + m[6] * car.vz) > upright.aside) return false
  for (let i = 0; i < wheels; i++) {
    const { right: across, ahead } = car.wheels[i]
    const y = m[3] * across - m[4] * centre - m[5] * ahead,
      x = m[0] * across - m[1] * centre - m[2] * ahead,
      z = m[6] * across - m[7] * centre - m[8] * ahead
    // A wheel on its way up does not land.
    if (car.verticalSpeed + wz * x - wx * z + car.vx * nx + car.vz * nz > 0) continue
    if (flight.y + y - droop * m[4] <= floorAt(car, flight.x + x, flight.z + z, -Infinity)) return true
  }
  return false
}

const widest = 1.4

// Give the car back to its springs and its tyres. They take the fall as the blow of a landing.
function touchDown(car: Vehicle) {
  const { flight, heading } = car,
    cos = Math.cos(heading),
    sin = Math.sin(heading)
  report(car)
  const ahead = car.vx * cos + car.vz * sin,
    right = car.vz * cos - car.vx * sin,
    sign = ahead < 0 ? -1 : 1
  car.speed = Math.hypot(ahead, right)
  // Almost still, its way means nothing, and it must not turn the car.
  const slip = flight.rears && car.speed < 1 ? 0 : Math.atan2(sign * right, sign * ahead)
  car.sideslip = Math.max(-widest, Math.min(widest, slip))
  if (car.sideslip !== slip) car.speed *= Math.cos(Math.abs(slip) - widest)
  car.forwardSpeed = sign * car.speed * Math.cos(car.sideslip)
  car.vx = sign * car.speed * Math.cos(heading + car.sideslip)
  car.vz = sign * car.speed * Math.sin(heading + car.sideslip)
  for (const wheel of car.wheels) {
    const x = car.point[0] + wheel.ahead * cos - wheel.right * sin,
      z = car.point[1] + wheel.ahead * sin + wheel.right * cos
    wheel.height = floorAt(car, x, z, car.bodyY)
    wheel.recovering = false
    wheel.kerb = wheel.sink = 0
    wheel.x = x
    wheel.z = z
  }
  flight.flying = flight.asleep = false
  flight.rub = flight.altitude = 0
  car.grip = 0
  car.flightTime = 0
  car.landingCount++
  car.landingSpeed = Math.max(0, -car.verticalSpeed) + 0.8 * Math.abs(car.pitchRate) + 0.5 * Math.abs(car.rollRate)
  // Tired springs let a hard landing sink in and rebound.
  car.sway = Math.max(car.sway, Math.min(0.75, 0.12 * Math.max(0, -car.verticalSpeed)) * carPhysics[car.model ?? 'hatch'].rebound)
}

// How the wheels hang: at the end of their travel in the air, and pushed up where they touch.
function hang(car: Vehicle, dt: number) {
  const reach = Math.max(0.3, Math.abs(m[4]))
  for (let i = 0; i < wheels; i++) {
    const wheel = car.wheels[i]
    const wanted = m[4] > 0.3 ? Math.max(-droop, Math.min(bump, -gap[i] / reach)) : -0.04
    wheel.offset += Math.max(-1.6 * dt, Math.min(9 * dt, wanted - wheel.offset))
    wheel.contact = false
    wheel.load = wheel.skid = wheel.slip = 0
  }
}

// Give a car that comes down on its wheels back to the driving model, which then takes this tick.
export function landed(car: Vehicle) {
  if (car.flight.asleep) return false
  const below = measure(car)
  if (car.flight.altitude > 1.5) return false
  slope(car, below)
  if (!lands(car)) return false
  touchDown(car)
  return true
}

// A car that stood on one end falls over the way it leans, and it never rests on an edge.
// The crumpled metal under it takes much of its spin, so the fall gets a hand.
function fallOver(car: Vehicle, dt: number, pace: number) {
  const { flight } = car,
    end = Math.abs(m[5]),
    lean = Math.hypot(m[2], m[8])
  let ax = 0,
    ay = 0,
    az = 0,
    push = 0,
    least = 0
  // What is left of its turn would set it upright again.
  if (end > 0.5) flight.wy *= Math.exp(-5 * dt)
  if (end > 0.1 && lean <= 0.02) {
    // In perfect balance it goes over on its roof side.
    ax = m[0]
    az = m[6]
    push = 5
    least = 0.7
  } else if (end > 0.1) {
    // Across the way that the high end leans.
    const down = Math.sign(m[5]) / lean
    ax = down * m[8]
    az = -down * m[2]
    push = end > 0.5 ? 5 : 2.6 * lean
    least = end > 0.5 ? 0.7 : 0
  }
  const falling = flight.wx * ax + flight.wz * az
  // It rises first, and this waits for the top.
  if (push && falling > (least ? -0.3 : 0) && falling < 2.4) {
    const more = Math.max(least - falling, push * dt)
    flight.wx += more * ax
    flight.wz += more * az
  }
  // Down on an edge, it rolls on to its wheels or its roof. Flat on its side it may stay.
  if (end > 0.5 || pace > 1 || Math.abs(m[4]) < 0.2 || Math.abs(m[4]) > 0.93) return
  const side = -Math.sign(m[4] * m[3])
  ax = side * m[2]
  ay = side * m[5]
  az = side * m[8]
  const rolling = flight.wx * ax + flight.wy * ay + flight.wz * az
  if (rolling < 1.8) {
    const more = Math.max(0.6 - rolling, 5 * dt)
    flight.wx += more * ax
    flight.wy += more * ay
    flight.wz += more * az
  }
}

// One tick of the car off its wheels. `steps` cuts its way into pieces, and `meet` looks for obstacles after each.
export function stepFlight(car: Vehicle, dt: number, steps = 1, meet?: (car: Vehicle) => void) {
  const { flight } = car
  if (flight.asleep) return
  flight.age += dt
  car.flightTime += dt
  const below = measure(car)
  slope(car, below)
  guide(car, dt, below)
  const gravity = flightGravity + (flight.roadJump ? crestDownforce(car.model ?? 'hatch', car.speed) : 0)
  const before = energyOf(car, gravity)
  car.verticalSpeed -= gravity * dt
  // The air holds back a car at speed, and its long body turns against it.
  const air = 1 - 0.0006 * Math.hypot(car.vx, car.verticalSpeed, car.vz) * dt,
    swirl = Math.exp(-0.12 * dt)
  car.vx *= air
  car.verticalSpeed *= air
  car.vz *= air
  settleNose(car, dt, flight, swirl)
  // What an obstacle does may add, because a stone that is torn out throws the car up.
  let given = 0
  for (let i = 0; i < steps; i++) {
    advance(car, dt / steps)
    if (!meet) continue
    const had = energyOf(car, gravity)
    meet(car)
    given += Math.max(0, energyOf(car, gravity) - had)
  }
  measure(car)
  let deepest = 0
  for (let i = 0; i < points; i++) deepest = Math.min(deepest, gap[i])
  if (deepest < -0.012) flight.y += Math.min(-deepest - 0.012, 0.8 * dt)
  limitEnergy(car, dt, flight, gravity, before, given)
}

function limitEnergy(car: Vehicle, dt: number, flight: Flight, gravity: number, before: number, given: number) {
  // Whatever the ground did, it may not add to the motion.
  const height = gravity * flight.y,
    moving = motion(car)
  if (moving + height > before + given) {
    const keep = Math.sqrt(Math.max(0, before + given - height) / moving)
    car.vx *= keep
    car.verticalSpeed *= keep
    car.vz *= keep
    flight.wx *= keep
    flight.wy *= keep
    flight.wz *= keep
  }
  hang(car, dt)
  report(car)
  // Settle.
  const pace = Math.hypot(car.vx, car.verticalSpeed, car.vz),
    rate = Math.hypot(flight.wx, flight.wy, flight.wz)
  // A twist that never stood steep enough to begin is off.
  if (flight.rears && flight.touching && (!flight.left || (flight.left > 3 && flight.age > 1))) fallOver(car, dt, pace)
  flight.still = flight.touching && pace < 0.25 && rate < 0.25 ? flight.still + dt : 0
  if (flight.still > 0.35) {
    flight.asleep = true
    flight.rub = 0
    car.vx = car.vz = car.verticalSpeed = car.speed = car.forwardSpeed = 0
    car.yawRate = car.pitchRate = car.rollRate = flight.wx = flight.wy = flight.wz = 0
  }
}

function settleNose(car: Vehicle, dt: number, flight: Flight, swirl: number) {
  // A slow rise of the nose dies away, so a vault comes down on its tyres. A flip keeps going.
  const nose = m[0] * flight.wx + m[3] * flight.wy + m[6] * flight.wz,
    calm = Math.abs(nose) < 2 && !flight.rears ? 1 - Math.exp(-calmer * dt) : 0
  flight.wx = (flight.wx - calm * nose * m[0]) * swirl
  flight.wy = (flight.wy - calm * nose * m[3]) * swirl
  flight.wz = (flight.wz - calm * nose * m[6]) * swirl
  const lay = flight.touching
  ground(car, dt)
  if (flight.rub) {
    // Bodywork ploughs, the more the faster it slides.
    const drag = 1 - plough * flight.rub * dt
    car.vx *= drag
    car.vz *= drag
  }
  if (flight.rears && flight.touching) {
    // A broken nose digs in, so the car does not roll far from the wall.
    const pace = Math.hypot(car.vx, car.vz),
      slower = Math.max(0, 1 - (6 * dt) / (pace || 1))
    car.vx *= slower
    car.vz *= slower
  }
  if (blow.load > 0) {
    // Sheet metal that gives way swallows spin and speed, and it never throws the car back up like a ball.
    const spun = Math.exp(-crush.spin * blow.load),
      slowed = Math.exp(-crush.speed * blow.load)
    car.vx *= slowed
    car.vz *= slowed
    flight.wx *= spun
    flight.wy *= spun
    flight.wz *= spun
    if (car.verticalSpeed > crush.rise) car.verticalSpeed = crush.rise + 0.25 * (car.verticalSpeed - crush.rise)
  }
  if (blow.speed > (lay ? 2.5 : 0)) {
    flight.slams++
    flight.slam = blow.speed
    if (blow.point < wheels) {
      const { ahead, right } = car.wheels[blow.point]
      flight.slamX = right
      flight.slamY = 0
      flight.slamZ = -ahead
    } else [flight.slamX, flight.slamY, flight.slamZ] = corners[blow.point - wheels]
  }
}
