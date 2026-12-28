import { type Wrecked, setOff } from './wreck.ts'
import { type Loose, type Obstacle, type Contact, lineOfSight } from './collision.ts'
import { row, begin, topple, next, comes, falls, type Runaway, comboAt, crashComboBit } from './crash-combos.ts'
import { type PartId, squash } from './damage.ts'
import { toWay } from './chassis.ts'

// The first strike of the ball, and every one after it, at a steady speed so that they fall one after the other.
export function roll(car: Wrecked, body: Loose) {
  const { crashCombos: combos } = car,
    pin = car.obstacles.get(body.aim!)
  const dx = pin ? pin.ax - body.x : 0,
    dz = pin ? pin.az - body.z : 0,
    far = Math.hypot(dx, dz)
  if (!pin || far > row.first + 2 || body.age > 4) return void (body.aim = undefined)
  const gone = car.gone.includes(pin.id),
    reached = far < pin.radius + body.radius + 0.12 + combos.pace / 120
  if (!gone && !reached) {
    body.vx = (combos.pace * dx) / far
    body.vz = (combos.pace * dz) / far
    return
  }
  const way = Math.atan2(body.vz, body.vx),
    order = (body.order ?? 0) + 1
  if (!gone) {
    begin(car, 'bowling')
    // To one side and then the other, out of the way of the ball.
    topple(car, pin, way + (order % 2 ? 0.75 : -0.75), combos.pace, order)
    body.knocks++
    body.clout = combos.pace
    combos.pace *= 0.93
  }
  body.order = order
  const then = next(car, pin.ax, pin.az, way, 0.7, 0.5, row.far, false, pin.id)
  body.aim = then?.id
  if (!then) {
    body.vx *= 0.6
    body.vz *= 0.6
  }
}

const gravity = 9.81

// Something long that the car has thrown may come down across the next thing.
export function reach(car: Wrecked, body: Loose, seed: number) {
  const { x, z, vx, vz, vy, half } = body,
    pace = Math.hypot(vx, vz),
    seconds = (vy + Math.sqrt(vy * vy + 2 * gravity * half)) / gravity,
    far = pace * seconds
  if (body.rod!.ride || pace < 3) return
  const target = next(car, x, z, Math.atan2(vz, vx), 0.7, Math.max(1.5, 0.45 * far - half), 1.35 * far + half, body.kind !== 'fallenSign')
  if (!target || !comes(car, 'dominoes', seed)) return
  const dx = target.ax - x,
    dz = target.az - z,
    away = Math.hypot(dx, dz),
    share = Math.min(1.3 * far, Math.max(0.6 * far, away)) / away / seconds
  body.aim = target.id
  body.vx = share * dx
  body.vz = share * dz
}

// Whether the pole is where its target stands, as low as the target is high.
function touches({ x, y, z, half, rod, radius, resting }: Loose, { ax, az, base, top }: Obstacle) {
  const sin = Math.sin(rod!.tip),
    ux = sin * Math.cos(rod!.lay),
    uz = sin * Math.sin(rod!.lay),
    flat = ux * ux + uz * uz
  const along = flat < 1e-4 ? 0 : Math.max(-half, Math.min(half, ((ax - x) * ux + (az - z) * uz) / flat))
  return (
    !resting && Math.hypot(x + along * ux - ax, z + along * uz - az) < radius + 0.3 && y + along * Math.cos(rod!.tip) < base + top + 0.1
  )
}

export function fall(car: Wrecked, body: Loose) {
  const { crashCombos: combos } = car,
    met = body.met && !body.aim && body.clout > 1.5 ? car.obstacles.get(body.met) : undefined
  const target = body.aim ? car.obstacles.get(body.aim) : met && falls(car, met, body.kind !== 'fallenSign') ? met : undefined
  if (!target || car.gone.includes(target.id)) return void (body.aim = undefined)
  if (!met && !touches(body, target)) return
  body.aim = undefined
  if (met && !comes(car, 'dominoes', combos.seen + target.id)) return
  const lay = body.rod!.lay,
    sweep = Math.hypot(body.vx, body.vz),
    way = met ? Math.atan2(-body.metZ!, -body.metX!) : body.order || sweep < 2 ? lay : Math.atan2(body.vz, body.vx)
  begin(car, 'dominoes')
  topple(car, target, way, Math.max(5, sweep), (body.order ?? 0) + 1)
  // The strike takes some of its fall.
  body.spin *= 0.6
  body.vx *= 0.75
  body.vz *= 0.75
  body.knocks++
  body.clout = 4
}

// Seconds between two walls at the most, and the least, or it is the same blow. m/s of a rebound.
const pinball = { within: 4, apart: 0.22, closing: 2.5, needs: 3 }

export function rebound(car: Wrecked, { kind, closing, faceX, faceZ, aloft }: Contact) {
  const { crashCombos: combos } = car
  if ((kind !== 'wall' && kind !== 'parapet') || aloft || closing < pinball.closing) return
  const same = combos.sinceWall < pinball.apart || (combos.sinceWall < 0.8 && faceX * combos.wallX + faceZ * combos.wallZ > 0.9)
  if (same) return
  combos.rebounds = combos.sinceWall < pinball.within ? combos.rebounds + 1 : 1
  combos.sinceWall = 0
  combos.wallX = faceX
  combos.wallZ = faceZ
  if (combos.rebounds >= pinball.needs) begin(car, 'pinball')
}

const tyre = 0.34,
  run = { most: 45, least: 7, cone: 0.4 }

// A wheel that leaves a fast car picks something ahead of it.
export function rollAway(car: Wrecked, index: number, seed: number) {
  const { crashCombos: combos, wheels, point, heading, bodyY, speed } = car,
    { ahead, right } = wheels[index]
  if (speed < 9 || combos.wheel.index >= 0 || car.wreck.blasts) return
  const x = point[0] + ahead * Math.cos(heading) - right * Math.sin(heading),
    z = point[1] + ahead * Math.sin(heading) + right * Math.cos(heading),
    way = Math.atan2(car.vz, car.vx)
  const target = next(car, x, z, way, run.cone, run.least, run.most, false) ?? next(car, x, z, way, run.cone, run.least, run.most, true)
  if (!target || !comes(car, 'runaway', seed) || lineOfSight(car.obstacles, 0.1)(x, bodyY + 0.5, z, target.ax, bodyY + 0.5, target.az) < 1)
    return
  const pace = Math.max(13, 1.22 * speed),
    far = Math.hypot(target.ax - x, target.az - z)
  Object.assign(combos.wheel, {
    index,
    target: target.id,
    x,
    y: bodyY + tyre,
    z,
    vx: (pace * (target.ax - x)) / far,
    vy: 2.4,
    vz: (pace * (target.az - z)) / far,
    way,
    tilt: 0,
    turned: 0,
    resting: false,
  })
  begin(car, 'runaway')
}

export function stepWheel(car: Wrecked, wheel: Runaway, dt: number) {
  const pace = Math.hypot(wheel.vx, wheel.vz),
    target = wheel.target ? car.obstacles.get(wheel.target) : undefined
  if (target) {
    const dx = target.ax - wheel.x,
      dz = target.az - wheel.z,
      far = Math.hypot(dx, dz)
    wheel.vx = (pace * dx) / far
    wheel.vz = (pace * dz) / far
    if (car.gone.includes(target.id)) wheel.target = 0
    else if (far < target.radius + tyre + pace * dt) {
      wheel.target = 0
      topple(car, target, Math.atan2(dz, dx), 0.8 * pace, 1)
      // It jumps up off it, and has had enough.
      wheel.vx *= 0.3
      wheel.vz *= 0.3
      wheel.vy = 4.6
    }
  } else {
    const slower = Math.max(0, pace - (wheel.tilt > 0.8 ? 5 : 1.4) * dt) / (pace || 1)
    wheel.vx *= slower
    wheel.vz *= slower
  }
  wheel.vy -= gravity * dt
  wheel.x += wheel.vx * dt
  wheel.y += wheel.vy * dt
  wheel.z += wheel.vz * dt
  const height = car.ground(wheel.x, wheel.z),
    floor = (Number.isFinite(height) && height > -50 ? height : wheel.y - 1) + tyre * Math.cos(wheel.tilt) + 0.12 * Math.sin(wheel.tilt)
  if (wheel.y < floor) {
    wheel.y = floor
    wheel.vy = wheel.vy < -1 ? -0.42 * wheel.vy : 0
    if (!wheel.target && wheel.vy === 0) wheel.tilt = Math.min(Math.PI / 2, wheel.tilt + (0.25 + 5 * wheel.tilt) * dt)
  }
  if (pace > 0.4) wheel.way = Math.atan2(wheel.vz, wheel.vx)
  wheel.turned += (pace / tyre) * dt
  wheel.resting = !wheel.target && wheel.tilt > 1.57 && pace < 0.05
}

// Seconds from the moment the hubcap leaves until it touches what leans, and until that falls.
export const encore = { rolls: 1.9, falls: 2.5 }

export function lastTap(car: Wrecked) {
  let best = 8,
    goal = 0
  for (const { id } of car.leaning) {
    const obstacle = car.obstacles.get(id)
    if (!obstacle || !falls(car, obstacle, true)) continue
    const far = Math.hypot(obstacle.ax - car.point[0], obstacle.az - car.point[1])
    if (far < best) [best, goal] = [far, id]
  }
  if (!goal || !comes(car, 'encore', car.wreck.seed)) return
  car.crashCombos.goal = goal
  begin(car, 'encore')
}

export function stepEncore(car: Wrecked, dt: number) {
  const { crashCombos: combos } = car,
    age = combos.ages[comboAt.encore]
  if (age < encore.falls || age >= encore.falls + dt) return
  const target = car.obstacles.get(combos.goal),
    bent = car.leaning.find(({ id }) => id === combos.goal)
  if (target && bent) topple(car, target, bent.heading, 3, 1)
}

// The beat of the lamps of the car against the one on its roof, 1, 0 or -1 once it is over.
export const jingle = (age: number) => (age > 6.5 ? -1 : (age * 1.9) % 1 < 0.5 ? 1 : 0)

export const upwards = { x: 0, y: 0, z: 0 }

// Seconds that a part is in the air before it is back.
export const boomerang = 1.75

const flyers: readonly PartId[] = ['bonnet', 'spoiler', 'tailgate', 'frontBumper']

// Something that a blow has just torn off while the car stays nearly where it is.
export function throwBack(car: Wrecked, seed: number) {
  const {
    harm: { parts },
    crashCombos: combos,
  } = car
  let gone = 0
  for (const id of flyers) if (parts[id].state === 'gone') gone++
  if (
    gone > combos.parts &&
    !combos.flyer &&
    car.touchAge < 0.2 &&
    toWay(car, 0, 1, 0, upwards).y > 0.4 &&
    car.speed < 14 &&
    !car.wreck.blasts &&
    comes(car, 'boomerang', seed)
  ) {
    combos.flyer = flyers.find(id => parts[id].state === 'gone' && combos.parts === 0) ?? undefined
    if (combos.flyer) begin(car, 'boomerang')
  }
  combos.parts = gone
}

export function comeBack(car: Wrecked, dt: number) {
  const age = car.crashCombos.ages[comboAt.boomerang]
  if (age < boomerang || age >= boomerang + dt) return
  squash(car.harm, -0.2, 0.1, 0.13, 0.45, car.crashCombos.seen % 997)
  car.verticalSpeed -= 0.9
  car.rollRate += 0.5
}

// The lantern of a lamp that has stopped the car for good waits until the wreck stands still.
export function loosen(car: Wrecked, { obstacle, seed }: Contact) {
  const body = car.loose.find(({ id }) => id === -obstacle)
  if (!body || !car.wreck.crashes || !comes(car, 'christmasTree', seed)) return
  Object.assign(body, { sure: true, aimAhead: -0.15, aimRight: 0.1 })
  car.crashCombos.lantern = body.id
}

export function hold(car: Wrecked, dt: number) {
  const { wreck, flight, speed, crashCombos: combos } = car,
    body = car.loose.find(({ id }) => id === combos.lantern)
  if (!body || body.age >= 0 || wreck.blasts) combos.lantern = 0
  else if (body.age > -0.25 && wreck.age < 6 && (flight.flying || speed > 0.5)) body.age = -0.25 - dt
}

// It comes down on the roof and stays there, and the car gives a concert.
export function decorate(car: Wrecked, { obstacle, ahead, right }: Contact) {
  const { wreck } = car,
    body = car.loose.find(({ id }) => id === obstacle)
  if (!body?.sure || wreck.blasts || toWay(car, 0, 1, 0, upwards).y < 0.7) return
  body.perch = { ahead: Math.max(-0.7, Math.min(0.35, ahead)), right: Math.max(-0.35, Math.min(0.35, right)) }
  body.drop = false
  body.ghost = Infinity
  wreck.drawn = true
  setOff(car, 'horn')
  if (car.harm.lamps.some(lamp => lamp !== 'broken')) setOff(car, 'flicker')
  begin(car, 'christmasTree')
}

// On its roof, without a window that would hold it, the roof gives in after a few metres.
export function peel(car: Wrecked, dt: number) {
  const {
    flight,
    harm: { panes },
    crashCombos: combos,
    speed,
    wreck,
  } = car
  if (combos.begun & crashComboBit.convertible || !flight.touching || speed < 4.5 || toWay(car, 0, 1, 0, upwards).y > -0.9) return
  let burst = 0
  for (const pane of panes) if (pane.burst) burst++
  if (burst < 4) return
  const before = combos.slid
  combos.slid += dt
  if (before < 0.22 && combos.slid >= 0.22 && comes(car, 'convertible', wreck.seed || combos.seen)) begin(car, 'convertible')
}

export const blastReach = 9
