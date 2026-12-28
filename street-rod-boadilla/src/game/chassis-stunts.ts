import {
  type Vehicle,
  type Stunt,
  rollsOn,
  m,
  setRates,
  type Flight,
  flightGravity,
  takeOff,
  turn,
  centre,
  spinOf,
  spin,
} from './chassis.ts'
import { detail } from './random.ts'
import { surfaces } from './surfaces.ts'

// Throw a car that has just taken off into one of the stunts. `side` is 1 when its right side goes up.
export function perform(car: Vehicle, stunt: Stunt, side: number, seed: number) {
  const { flight } = car,
    vary = 0.9 + 0.2 * detail(seed, 0, 40),
    rate = Math.abs(car.yawRate) > 1 ? Math.sign(car.yawRate) : car.yawRate
  // Thrown sideways it already lies across its way. Otherwise it turns until it does.
  const across = Math.abs(car.vz * Math.cos(car.heading) - car.vx * Math.sin(car.heading)) > 0.6 * Math.hypot(car.vx, car.vz)
  flight.stunt = stunt
  flight.toPitch = flight.toRoll = flight.toYaw = 0
  const climb = { barrel: 4.7, flip: 5.8, corkscrew: 5.8, side: 3.6, roof: 4.2, hero: 6.4, teeter: 3.6 }[stunt]
  car.verticalSpeed = Math.max(car.verticalSpeed, climb * vary)
  const wind = (pitch: number, roll: number, yaw: number) => {
    flight.toPitch = pitch * vary
    flight.toRoll = roll * vary
    flight.toYaw = yaw
  }
  if (rollsOn(flight)) {
    // One to four rolls, by its speed. Most end on the wheels, some on the roof or a side.
    const rolls = 1 + Math.floor(Math.min(3, car.speed / 13) * (0.55 + 0.45 * detail(seed, 0, 43))),
      end = detail(seed, 0, 44)
    flight.left = side * 2 * Math.PI * (rolls + (end < 0.55 ? 0 : end < 0.85 ? 0.5 : 0.25))
  }
  if (stunt === 'flip') flight.left = 1.9 * Math.PI
  if (stunt === 'barrel') wind(across ? 0 : 0.3, side * 6.2, across ? 0.2 * rate : side * -1.1)
  // The nose digs in and the tail goes over it, the way the car rolls.
  else if (stunt === 'flip') wind(-Math.sign(car.forwardSpeed || 1) * 5.4, 0.3 * side, 0.3 * rate)
  else if (stunt === 'corkscrew') wind(1.7, side * 5.4, side * -1.6)
  else flight.left = side * { side: 0.5, roof: 1, hero: 2, teeter: 0.5 }[stunt] * Math.PI
}

// Seconds in which a stunt gathers its spin.
export const winding = 0.3

// Seconds of rocking on its side, and the time that one swing there and back takes.
const rocking = { seconds: 2.2, swing: 1.1 }

// A car that comes to a stop on its side may balance on the edge, rock on it and fall over. Returns whether it does.
function balance(car: Vehicle, dt: number) {
  const { flight } = car
  if (!flight.teeter) {
    const slow =
      flight.touching &&
      flight.age > 1 &&
      Math.hypot(car.vx, car.verticalSpeed, car.vz) < 1.2 &&
      Math.hypot(flight.wx, flight.wy, flight.wz) < 1
    if (!slow || Math.abs(m[4]) > 0.45 || Math.abs(m[5]) > 0.35) return false
    const rocks = flight.stunt === 'teeter' || (flight.stunt !== 'side' && detail(car.seed, flight.launches, 47) < 0.35)
    flight.teeter = rocks ? dt : -1
    flight.left = 0
  }
  if (flight.teeter < 0) return false
  flight.teeter += dt
  const side = Math.sign(car.roll),
    over = detail(car.seed, flight.launches, 48) < 0.6 ? -1 : 1 // back on its wheels or over on its roof
  const past = flight.teeter - rocking.seconds
  let rate: number
  // Every swing goes a little further, until one goes too far.
  if (past < 0) rate = 0.8 * (0.3 + (0.7 * flight.teeter) / rocking.seconds) * Math.sin((2 * Math.PI * flight.teeter) / rocking.swing)
  else {
    const fallen = over < 0 ? Math.abs(car.roll) < 0.9 : Math.abs(car.roll) > 2.3
    if (fallen || past > 2) {
      flight.teeter = -1
      return false
    }
    rate = Math.min(2.2, 0.5 + 2 * past)
  }
  setRates(car, 0.5 * car.pitchRate, side * over * rate, 0.9 * car.yawRate)
  return true
}

// Radians from the heading to the way it goes.
const wayOff = ({ vx, vz, heading }: Vehicle) =>
  Math.atan2(vz * Math.cos(heading) - vx * Math.sin(heading), vx * Math.cos(heading) + vz * Math.sin(heading))

// How much of the tipping a car is spared at a speed in m/s: all of it up to 130 km/h, and none from 185.
export const steadiness = (pace: number) => Math.max(0, Math.min(1, (185 - pace * 3.6) / 55))

// A car that comes down more or less upright straightens out, so that its wheels take the fall. One that is rolling goes on.
function straighten(car: Vehicle, dt: number) {
  const { flight, pitch, roll } = car
  if (
    flight.touching ||
    flight.stunt ||
    car.verticalSpeed > 0 ||
    Math.cos(pitch) * Math.cos(roll) < 0.6 ||
    Math.abs(car.rollRate) > 1 ||
    Math.abs(car.pitchRate) > 2
  )
    return
  const share = steadiness(Math.hypot(car.vx, car.vz)) * (1 - Math.exp(-4 * dt))
  // The nose may stay up a little: a vault comes down on its rear wheels first.
  const nose = Math.max(-0.05, Math.min(0.2, pitch)) - pitch
  setRates(car, car.pitchRate + share * (1.5 * nose - car.pitchRate), car.rollRate - share * (1.5 * roll + car.rollRate), car.yawRate)
}

// Turn a guided roll so that it is through when the car comes down, faster at first.
export function guide(car: Vehicle, dt: number, below: number) {
  const { flight } = car
  if (flight.rears) {
    // Turn about its length while it stands steep.
    if (flight.left && (Math.abs(m[5]) > 0.78 || flight.left < 3)) {
      const more = flight.toRoll - (flight.wx * m[2] + flight.wy * m[5] + flight.wz * m[8])
      flight.wx += more * m[2]
      flight.wy += more * m[5]
      flight.wz += more * m[8]
      flight.left = Math.max(0, flight.left - Math.abs(flight.toRoll) * dt)
      if (!flight.left) flight.toRoll = 0
    }
    return
  }
  if (balance(car, dt)) return
  const rolling = rollsOn(flight)
  if (flight.stunt && flight.toPitch + flight.toRoll && flight.age < winding) {
    // It gathers its spin as it rises, or the low side would never clear the ground.
    const share = 1 - Math.exp(-dt / (0.4 * winding))
    setRates(
      car,
      car.pitchRate + share * (flight.toPitch - car.pitchRate),
      car.rollRate + share * (flight.toRoll - car.rollRate),
      car.yawRate + share * (flight.toYaw - car.yawRate),
    )
  }
  if (rolling && flight.left) {
    // Each time it strikes the ground, its speed keeps it rolling until it has done its turns.
    const side = Math.sign(flight.left),
      left = Math.abs(flight.left),
      rate = side * car.rollRate
    if (flight.touching && flight.age > winding) {
      const least = 2 + 3.6 * Math.min(1, left / 5)
      if (left > 0.7 && rate < least)
        setRates(car, car.pitchRate * Math.exp(-3 * dt), side * (rate + (least - rate) * (1 - Math.exp(-14 * dt))), car.yawRate)
      else if (left < 0.4) setRates(car, car.pitchRate, car.rollRate * Math.exp(-9 * dt), car.yawRate * Math.exp(-2 * dt))
    }
    flight.left = Math.max(1e-3, left - rate * dt) * side
    return
  }
  return guideFlip(car, dt, below, flight)
}

function guideFlip(car: Vehicle, dt: number, below: number, flight: Flight) {
  if (flight.stunt === 'flip') {
    // Over the level axis across its way, so that it does not hang on its nose or its tail.
    const pace = Math.hypot(car.vx, car.vz)
    if (pace < 3) return
    const ax = car.vz / pace,
      az = -car.vx / pace,
      rate = flight.wx * ax + flight.wz * az
    if (flight.touching && flight.left > 0.9 && rate < 2.8 && flight.age > winding) {
      const more = (2.8 - rate) * (1 - Math.exp(-9 * dt))
      flight.wx += more * ax
      flight.wz += more * az
    }
    flight.left = Math.max(1e-3, flight.left - rate * dt)
    return
  }
  if (flight.touching && flight.age > winding) {
    // It stays the way it came down and slides.
    if (flight.stunt === 'side' || flight.stunt === 'roof')
      setRates(car, car.pitchRate, car.rollRate * Math.exp(-7 * dt), car.yawRate * Math.exp(-1.5 * dt))
    flight.left = 0
  }
  if (!flight.left) return straighten(car, dt)
  // The centre of a car on its side or its roof lies higher.
  const drop = flight.y - below - 0.9,
    rest = Math.max(0.05, (car.verticalSpeed + Math.sqrt(Math.max(0, car.verticalSpeed ** 2 + 2 * flightGravity * drop))) / flightGravity)
  const rate = (1.35 * flight.left) / rest
  flight.left -= rate * dt
  // The hero comes down with its nose along its way, so that its tyres catch it.
  const astray = flight.stunt === 'hero' ? wayOff(car) : 0
  setRates(car, (-1.35 * car.pitch) / Math.max(0.2, rest), rate, 0.94 * car.yawRate + (0.06 * 1.6 * astray) / Math.max(0.3, rest))
}

// m/s sideways from which a wheel that catches on something throws the car over it.
const tripping = { kerb: 13, soft: 25 }

// The low outer edge of a car that slides sideways stops, and the rest goes on over it. `aside` is its speed to the right.
function trip(car: Vehicle, aside: number, share: number, seed: number) {
  const { flight } = car,
    { plan } = flight,
    side = Math.sign(aside),
    sin = Math.sin(car.heading),
    cos = Math.cos(car.heading)
  const stunt =
    plan ??
    (Math.abs(aside) > 22 + 15 * detail(seed, 0, 45) ? 'barrel' : Math.abs(aside) > 19 && detail(seed, 0, 46) < 0.1 ? 'hero' : undefined)
  takeOff(car)
  const stop = (stunt ? 0.5 : 1) * share * aside,
    reach = 0.8 * side
  push(car, -sin * reach, -0.42, cos * reach, sin * stop, 0, -cos * stop)
  car.verticalSpeed += Math.min(2.8, 0.8 + 0.09 * Math.abs(aside))
  flight.plan = undefined
  if (stunt) perform(car, stunt, -side, seed)
}

// Look for a cause to roll over while the springs carry the car. `kerbs` is the count before this tick.
export function stumble(car: Vehicle, kerbs: number, dt: number) {
  const { flight } = car,
    sin = Math.sin(car.heading),
    cos = Math.cos(car.heading),
    aside = car.vz * cos - car.vx * sin,
    pace = Math.abs(aside)
  if (pace < tripping.kerb) {
    flight.dug = 0
    return
  }
  const seed = (car.seed + car.kerbCount * 7919 + flight.launches * 104729) >>> 0
  if (car.kerbCount !== kerbs && (car.kerbX || car.kerbZ)) {
    // Only an edge that lies across the slide holds the wheels.
    const across = Math.abs(car.kerbZ * cos - car.kerbX * sin) / Math.hypot(car.kerbX, car.kerbZ)
    if (pace * across > tripping.kerb) return trip(car, aside, 0.34 + 0.14 * detail(seed, 0, 41), seed)
  }
  let loose = 0,
    digging = 0
  for (const wheel of car.wheels)
    if (wheel.right * aside > 0 && surfaces[wheel.surface].loose) {
      loose++
      if (wheel.load) digging++
    }
  // Rough ground shakes a wheel off for a moment. The furrow goes on, as long as both wheels run over soft ground.
  flight.dug = loose === 2 && pace > tripping.soft ? flight.dug + (pace * dt * digging) / 2 : 0
  if (flight.dug > 4 + 5 * detail(seed, 0, 42)) trip(car, aside, 0.3 + 0.1 * detail(seed, 0, 41), seed)
}

// Everybody else reads the pose and the motion from the drive. Keep them in step with the box.
export function report(car: Vehicle) {
  const { flight } = car,
    { wx, wy, wz } = flight
  turn(flight)
  car.point = [flight.x - m[1] * centre, flight.z - m[7] * centre]
  car.bodyY = flight.y - m[4] * centre
  const fx = -m[2],
    fy = -m[5],
    fz = -m[8]
  // Standing on its nose or tail, the car has no heading. Keep the last one.
  if (Math.hypot(fx, fz) > 0.05)
    car.heading += Math.atan2(
      Math.cos(car.heading) * fz - Math.sin(car.heading) * fx,
      Math.cos(car.heading) * fx + Math.sin(car.heading) * fz,
    )
  car.pitch = Math.asin(Math.max(-1, Math.min(1, fy)))
  car.roll = Math.atan2(m[3], m[4])
  const cos = Math.cos(car.heading),
    sin = Math.sin(car.heading),
    level = Math.max(0.2, Math.cos(car.pitch))
  car.pitchRate = wz * cos - wx * sin
  car.rollRate = -(wx * cos + wz * sin) / level
  car.yawRate = -wy + m[5] * car.rollRate
  car.speed = Math.hypot(car.vx, car.vz)
  car.forwardSpeed = car.vx * cos + car.vz * sin
  car.sideslip = 0
}

// Strike the car at a point given from its centre of mass, in world axes, with a change of speed for the whole car.
// `lever` weighs how much of it turns the car.
export function push(car: Vehicle, rx: number, ry: number, rz: number, jx: number, jy: number, jz: number, lever = 1) {
  const { flight } = car
  turn(flight)
  car.vx += jx
  car.verticalSpeed += jy
  car.vz += jz
  spinOf(lever * (ry * jz - rz * jy), lever * (rz * jx - rx * jz), lever * (rx * jy - ry * jx))
  flight.wx += spin[0]
  flight.wy += spin[1]
  flight.wz += spin[2]
  const rate = Math.hypot(flight.wx, flight.wy, flight.wz)
  if (rate > fastestSpin) {
    flight.wx *= fastestSpin / rate
    flight.wy *= fastestSpin / rate
    flight.wz *= fastestSpin / rate
  }
}

// rad/s. Faster than this a car looks like a toy.
const fastestSpin = 7
