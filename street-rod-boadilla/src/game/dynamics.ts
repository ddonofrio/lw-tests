import { gravity, createSuspension, halfBase, type Wheel, stepSuspension } from './suspension.ts'
import type { TrackPoint } from '../track.ts'
import type { Elevation } from '../editor/corridor-profile.ts'
import { type Obstacles, createCrashState, collide, stepLoose } from './collision.ts'
import { type TerrainMap, type Surface, surfaces } from './surfaces.ts'
import { type CarModel, carPhysics, crestDownforce, wheelRadius as radius } from './car-physics.ts'
import {
  initialDrivetrain,
  initialFailures,
  type Motion,
  soar,
  struggle,
  powertrain,
  misfire,
  wheelspin,
  uprightOnRoad,
  mountKerb,
  blowEngine,
  struck,
  landsOn,
  idle,
} from './powertrain.ts'
import { createFlight, landed, stumble, takeOff } from './chassis.ts'
import { createHarm, type Harm } from './damage.ts'
import { createWreck } from './wreck.ts'
import { createPilot } from './pilot.ts'
import { createCrashCombos } from './crash-combos.ts'
import { createCrashTouches } from './crash-touches.ts'
import type { DriveInput } from './course.ts'
import { seizedMask, bit, failureParam, broadsideSlip, endingMask, engineLife } from './failure.ts'
import { comboBit, returnMoment } from './combos.ts'

export { lockedRpm } from './car-physics.ts'

export const steering = [
  [0, 32],
  [30, 25],
  [60, 14],
]

export const radians = Math.PI / 180

// Rolling resistance on asphalt, in times the weight on the wheels. A car left to roll gains the coasting share as it slows down
// from `below`, in m/s. At a standstill that is .18 m/s² more.
const rolling = { base: 0.015, coasting: 0.18 / gravity, below: 8 }

// m/s² that a hard turn asks of the tyres. A surface with less hold gives its share of it and no more.
const cornering = 22

// How much of the push that a wheel loses to its surface, and of the extra drag, turns the car towards that side.
const pull = { push: 1, drag: 3 }

// How much lower the centre of a front wheel sits once it lies out at 70 degrees.
export const foldedDrop = 0.113

// How far it also moves outward, so the chase camera sees it beside the car.
export const foldedReach = 0.7

// From this many metres off the ground the springs hand over a car that still climbs, in m/s, or that hangs askew, in radians.
export const jump = { height: 0.35, climb: 2, lean: 0.4 }

// The tyres gather the car within a tenth of a second, so the turn from a kerb has to be sharper than its lever to show.
export const kerbKick = 3.6

export function clamp(value: number, min = 0, max = 1) {
  return Math.max(min, Math.min(max, value))
}

export function curve(points: readonly (readonly number[])[], x: number) {
  for (let i = 1; i < points.length; i++) {
    const [end, b] = points[i]
    if (x > end) continue
    const [start, a] = points[i - 1]
    return a + (b - a) * clamp((x - start) / (end - start))
  }
  return points[points.length - 1][1]
}

export function createMotion(
  point: TrackPoint,
  heading: number,
  ground: Elevation,
  seed = 1,
  obstacles?: Obstacles,
  terrain?: TerrainMap,
  model: CarModel = 'hatch',
) {
  return {
    ...createSuspension(point, heading, ground, terrain, model),
    model,
    point,
    heading,
    ...initialDrivetrain(),
    ...initialFailures(seed),
    ...createCrashState(seed, obstacles),
    flight: createFlight(),
    harm: createHarm(),
    wreck: createWreck(),
    pilot: createPilot(),
    crashCombos: createCrashCombos(),
    crashTouches: createCrashTouches(),
  }
}

export function move(car: Motion, input: DriveInput, dt: number) {
  const splayed = applyFailures(car, dt)
  if (car.flight.flying && !landed(car)) return soar(car, input, dt)
  if (car.pinned) return struggle(car, input, dt)
  const { speed, heading, sideslip } = car
  const { mass, brake, topSpeed, capSpeed } = carPhysics[car.model]
  // Integrate speed along the current path. A direction change has to pass
  // through zero, even when the opposite gear engages at a crawl.
  const sign = (speed > 0 ? car.forwardSpeed : car.gear) < 0 ? -1 : 1
  const gearSign = car.gear < 0 ? -1 : 1
  const forward = speed * Math.cos(sideslip),
    side = speed * Math.sin(sideslip)
  const load = car.wheels.reduce((sum, w) => sum + w.load, 0)
  const torqueDemand = powertrain(car, input, forward, load > 0, dt)
  // A seized engine holds the driven wheels through the gearbox. The clutch
  // pedal, neutral, or a clutch that has not bitten yet lets them roll.
  car.seized = (car.failures & seizedMask) !== 0 && car.gear !== 0 && !input.clutch && car.shiftTime < 0.1
  if (car.cylinders < 4 && !car.engineFailed && !car.harm.dead) misfire(car, dt)
  const drive = sign === gearSign ? torqueDemand : -Math.abs(torqueDemand)
  const support = clamp(load / (mass * gravity))
  const grip = support * car.grip
  const kmh = speed * 3.6
  const { lock, harm } = adjustSteering(car, input, dt, speed, kmh)
  const forces = tyreForces({ car, input, dt, splayed, speed, drive, lock, harm, sign, forward, load, grip, brake, side, support })
  let { hold, answer, tailOut, resistance, tug, longitudinal, steer, forcedSlip } = forces
  if (splayed && speed > 0.3) longitudinal -= 3.5 * support
  // When the rear steps out the nose leads the path. On release the tyres
  // pull the path back towards the nose, with little rotation in reverse.
  const rollingSlip = input.brake ? 15 : 4
  const slipAngle = rollingSlip + (28 - rollingSlip) * car.rearSlide + tailOut * (1 - car.rearSlide)
  const targetSlip =
    forcedSlip || -sign * steer * clamp((speed - 3) / 10) * radians * slipAngle + (harm.lame ? harm.crab * clamp((speed - 3) / 10) : 0)
  const correction = clamp((sideslip - targetSlip) / 0.16, -1.6, 1.6)
  const steerRate = ((sign * speed * Math.tan(steer * lock)) / (2 * halfBase)) * (1 + 0.15 * car.rearSlide)
  const bendRate = correctSlide(car, dt, speed, sideslip, sign, grip, hold, answer, tug, correction, steerRate)
  let { lateral, acceleration } = launchCar(car, input, speed, sideslip, mass, sign, support, grip, longitudinal, resistance, bendRate)
  if (load && speed > capSpeed) {
    acceleration = Math.min(acceleration, Math.max(-3, (topSpeed - speed) * 2.8))
  }
  if (drive <= 0 && speed < 0.1) acceleration = Math.min(0, acceleration)
  car.speed = Math.max(0, speed + acceleration * dt)
  return integrateHeading(car, dt, speed, heading, sideslip, sign, bendRate, lateral)
}

function updateSlip(
  input: DriveInput,
  dt: number,
  speed: number,
  drive: number,
  steer: number,
  wheel: Wheel,
  under: Surface,
  locked: boolean | undefined,
  folded: boolean,
  traction: number,
  demand: number,
) {
  const excess = locked
    ? -1
    : folded
      ? -0.6
      : input.brake
        ? -0.15 * clamp(-demand / traction) ** 4
        : 0.3 * clamp((drive - 11.6) / 3) * clamp((14 - speed) / 6) * (1 - steer ** 2) +
          (under.grip < 1 ? wheelspin(demand / traction, under.loose, speed) : 0)
  wheel.slip += (excess - wheel.slip) * (1 - Math.exp(-dt / 0.065))
}

function launchCar(
  car: Motion,
  input: DriveInput,
  speed: number,
  sideslip: number,
  mass: number,
  sign: 1 | -1,
  support: number,
  grip: number,
  longitudinal: number,
  resistance: number,
  bendRate: number,
) {
  // A car that another blast throws up in mid-slide, or that something solid spins, has no grip to stop its spin. Stop it before it travels backwards.
  if ((car.failures & bit.broadside || (car.contactCount && !car.stun)) && car.yawRate * sideslip < 0)
    car.yawRate *= 1 - clamp((Math.abs(sideslip) - 1.1) / 0.3) * (1 - grip)
  const lateral = sign * speed * bendRate
  const drag = (0.47 * speed * speed) / mass
  // The throttle drives nothing in neutral, so revving the engine there still lets the car roll out.
  const coasting = !input.brake && (!input.throttle || car.gear === 0)
  const roll = rolling.base + (coasting ? rolling.coasting * clamp(1 - speed / rolling.below) : 0)
  const [fl, fr, rl, rr] = car.wheels
  const grade = (fl.height + fr.height - rl.height - rr.height) / (4 * halfBase)
  const slope = (gravity * grade) / Math.hypot(1, grade)
  let acceleration = longitudinal - drag - support * (roll * gravity * resistance + sign * slope) - 0.55 * Math.abs(lateral * sideslip)
  return { lateral, acceleration }
}

function steerWithDamage(
  car: Motion,
  input: DriveInput,
  dt: number,
  splayed: boolean,
  speed: number,
  drive: number,
  lock: number,
  harm: Harm,
) {
  // A bent steering is off by the same share of the lock, whatever the driver does. Folded or locked front wheels barely steer.
  const steer = clamp(-car.steering / lock + (harm.lame ? harm.bias + harm.toe : 0), -1, 1) * (splayed ? 0.3 : car.seized ? 0.35 : 1)
  const sliding = input.handbrake && car.wheels.some(w => w.ahead < 0 && w.load > 0)
  // A thrown rod sprays oil on the rear tyres. The tail steps out under steering until it wears off.
  const oiled = (car.failures & bit.rodThrow) !== 0 && car.failureAge < 2.5 + 1.5 * failureParam(car.failureSeed, 7, 0)
  const forcedSlip = broadsideSlip(car, speed)
  const slide = sliding || forcedSlip ? 1 : oiled ? 0.55 : 0
  car.rearSlide += (slide - car.rearSlide) * (1 - Math.exp(-dt / (slide ? 0.085 : 0.16)))
  // Reserve grip for steering instead of letting full power saturate the tyres.
  const effort = drive > 0 ? Math.min(11.6, drive) * harm.push * (1 - 0.72 * steer ** 2) : drive
  let longitudinal = 0
  return { steer, forcedSlip, effort, longitudinal }
}

function correctSlide(
  car: Motion,
  dt: number,
  speed: number,
  sideslip: number,
  sign: 1 | -1,
  grip: number,
  hold: number,
  answer: number,
  tug: number,
  correction: number,
  steerRate: number,
) {
  const catchUp = correction * sideslip > 0 ? 0.8 * correction : 0
  const maxRate = 30 / Math.max(1, speed)
  let pathRate = clamp(steerRate - catchUp, -maxRate, maxRate),
    noseRate = pathRate
  if (hold < 1) {
    const enough = (cornering * hold) / Math.max(1, speed)
    const drift = (sign * tug * clamp(speed / 6)) / Math.max(6, speed)
    pathRate = clamp(pathRate, -enough, enough) + drift
    noseRate = clamp(noseRate, -1.15 * enough, 1.15 * enough) + drift
  }
  const bendRate = pathRate * grip
  car.yawRate += (noseRate + correction - car.yawRate) * grip * (1 - Math.exp((-dt * answer) / 0.055))
  return bendRate
}

function adjustSteering(car: Motion, input: DriveInput, dt: number, speed: number, kmh: number) {
  // The Mini has more steering lock and a quicker rack in town. Blend back to the common response by 75 km/h.
  const citySteering = car.model === 'mini' ? clamp((75 - kmh) / 40) : 0
  // Limit keyboard lock by both the rack and a 22 m/s² lateral acceleration
  // budget, with some extra room for the Mini in slow corners.
  const rack = radians * curve(steering, kmh) * (1 + 0.3 * citySteering)
  const cornerLock = Math.atan2(2 * halfBase * cornering * (1 + 0.18 * citySteering), speed ** 2)
  const lock = Math.min(rack, cornerLock)
  const response = (input.steer ? 0.075 : 0.055) * (1 - 0.32 * citySteering)
  car.steering += (-input.steer * lock - car.steering) * (1 - Math.exp(-dt / response))
  const { harm } = car
  return { lock, harm }
}

function integrateHeading(
  car: Motion,
  dt: number,
  speed: number,
  heading: number,
  sideslip: number,
  sign: 1 | -1,
  bendRate: number,
  lateral: number,
) {
  const yaw = car.yawRate * dt
  const direction = heading + sideslip
  car.heading += yaw
  car.sideslip += bendRate * dt - yaw
  const next = car.heading + car.sideslip
  car.vx = sign * car.speed * Math.cos(next)
  car.vz = sign * car.speed * Math.sin(next)
  car.forwardSpeed = sign * car.speed * Math.cos(car.sideslip)
  const x = ((Math.cos(direction) * sign * speed + car.vx) * dt) / 2
  const z = ((Math.sin(direction) * sign * speed + car.vz) * dt) / 2
  const [fromX, fromZ] = car.point,
    gained = car.speed - speed
  car.point = [fromX + x, fromZ + z]
  if (car.collisionGrace <= 0) collide(car, fromX, fromZ, heading, dt)
  if (car.loose.length) stepLoose(car, dt)
  const travel = Math.hypot(car.point[0] - fromX, car.point[1] - fromZ)
  // A blow has thrown it off its wheels.
  if (car.flight.flying) return travel
  const kerbs = car.kerbCount
  const downforce = carPhysics[car.model].crestDownforce && uprightOnRoad(car) ? crestDownforce(car.model, car.speed) : 0
  // Keep the arcade cornering boost out of the body's roll torque.
  stepSuspension(car, car.point, car.heading, travel, (sign * gained) / dt, clamp(lateral, -14, 14), dt, downforce)
  stumble(car, kerbs, dt)
  if (car.flight.flying) return travel
  return handleJump(car, dt, travel, downforce)
}

function handleJump(car: Motion, dt: number, travel: number, downforce: number) {
  // A real jump, off a crest or a kerb. An engine that blows up under the car keeps its own flight.
  if (car.airborne && !car.failures) {
    let below = 0
    for (const wheel of car.wheels) below += wheel.height / 4
    if (
      car.bodyY - below > jump.height &&
      (car.verticalSpeed > jump.climb || Math.max(Math.abs(car.pitch), Math.abs(car.roll)) > jump.lean)
    ) {
      const roadJump = downforce > 0 && car.wheels.every(wheel => !wheel.kerb && !wheel.recovering && !surfaces[wheel.surface].loose)
      takeOff(car, roadJump)
    }
  }
  if (car.kerbX || car.kerbZ) mountKerb(car, dt)
  car.skid = 0
  for (const wheel of car.wheels) {
    if (!wheel.contact || !wheel.load || wheel.recovering) wheel.skid = 0
    // Tyres only squeal where the ground is firm.
    if (!surfaces[wheel.surface].loose) car.skid = Math.max(car.skid, wheel.skid)
  }
  return travel
}

function applyFailures(car: Motion, dt: number) {
  if (car.held && (car.heldFor -= dt) <= 0) blowEngine(car, car.held, car.failureSeverity, car.failureCause)
  if (car.failures) car.failureAge += dt
  // The blast throws the car up. From there the suspension handles the flight and the landing.
  if (struck(car, 'hollywood', dt)) {
    car.verticalSpeed += 5 + 2.5 * failureParam(car.failureSeed, 10, 0)
    car.pitchRate += 0.5
    car.rollRate += failureParam(car.failureSeed, 10, 1) < 0.5 ? -0.3 : 0.3
    car.speed *= 0.9
  }
  if (car.failures & bit.bonnetBlast) {
    // The front wheels fold outward over a quarter of a second, so the springs get no step.
    car.frontDrop = foldedDrop * clamp(car.failureAge / 0.25)
    if (struck(car, 'bonnetBlast', dt)) {
      car.verticalSpeed += 1.5
      car.pitchRate += 0.4
    }
  }
  if (struck(car, 'engineEject', dt)) {
    car.pitchRate -= 0.8
    car.speed = Math.max(0, car.speed - 1.5)
  }
  // The engine comes down on the roof and the car sags under it.
  if (car.combos & comboBit.returnToSender && landsOn(car, returnMoment(car.failures, car.failureSeed), dt)) {
    car.verticalSpeed -= 1.6
    car.pitchRate += 0.35
    car.speed *= 0.92
  }
  // The blast at the rear kicks the tail up.
  if (struck(car, 'tankBlast', dt)) {
    car.verticalSpeed += 3.5 + 1.5 * failureParam(car.failureSeed, 15, 1)
    car.pitchRate -= 0.8
    car.speed += 2
  }
  const splayed = car.frontDrop > 0
  if (!car.engineFailed && car.failures & endingMask && car.failureAge >= engineLife(car.failures, car.failureSeed)) {
    car.engineFailed = true
    car.throttle = car.clutch = 0
    car.limiterCut = false
  }
  return splayed
}

type TyreForcesInput = {
  car: Motion
  input: DriveInput
  dt: number
  splayed: boolean
  speed: number
  drive: number
  lock: number
  harm: Harm
  sign: 1 | -1
  forward: number
  load: number
  grip: number
  brake: number
  side: number
  support: number
}

function tyreForces(inputData: TyreForcesInput) {
  const { car, input, dt, splayed, speed, drive, lock, harm, sign, forward, load } = inputData
  const { grip, brake, side, support } = inputData

  let { steer, forcedSlip, effort, longitudinal } = steerWithDamage(car, input, dt, splayed, speed, drive, lock, harm)
  // What the surfaces under the wheels change, as the mean over the loaded wheels. On asphalt none of it changes a number.
  let { hold, answer, tailOut, resistance, tug } = asphaltResponse()
  const skidScale = clamp((speed - 2) / 4)
  for (let i = 0; i < 4; i++) {
    const wheel = car.wheels[i],
      limb = harm.limbs[i]
    if (!wheel.load) {
      freeWheel(car, input, wheel, sign * forward, dt)
      continue
    }
    const front = wheel.ahead > 0,
      under = surfaces[wheel.surface],
      share = wheel.load / load
    const locked = front ? car.seized : input.handbrake
    const folded = front && splayed
    const full = ((1.55 * gravity * grip * wheel.load) / load) * (folded ? 0.45 : 1),
      traction = full * under.grip * limb.hold
    const demand = locked ? -traction : ((input.brake ? -brake : effort) * wheel.load) / load
    const push = clamp(demand, -traction, traction)
    const angle = (front ? -car.steering : 0) - Math.atan2(side + sign * car.yawRate * wheel.ahead, Math.max(4, forward))
    longitudinal += push
    if (under.grip < 1) {
      hold -= share * (1 - under.grip)
      answer -= share * (1 - under.answer)
      tailOut += share * under.slip
      resistance += share * (under.drag - 1)
      // The side with less hold holds the car back.
      const lost =
        pull.push * Math.abs(clamp(demand, -full, full) - push) + pull.drag * (under.drag - 1) * rolling.base * gravity * share * support
      tug += Math.sign(wheel.right) * lost
    }
    if (limb.hold < 1) {
      // Less grip on that side, and something that rubs or drags. Both pull the car towards it.
      const drag = limb.drag * (1 + speed / 25) * support * clamp(speed)
      hold -= share * (1 - limb.hold)
      longitudinal -= drag
      tug += Math.sign(wheel.right) * drag
    }
    updateSlip(input, dt, speed, drive, steer, wheel, under, locked, folded, traction, demand)
    wheel.spin -= (sign * forward * (1 + wheel.slip) * dt) / radius
    setSkid(wheel, angle, folded, skidScale)
  }
  return { hold, answer, tailOut, resistance, tug, longitudinal, steer, forcedSlip }
}

function setSkid(wheel: Wheel, angle: number, folded: boolean, skidScale: number) {
  const scrub = clamp((Math.abs(wheel.slip) - 0.08) / 0.17)
  const squeal = clamp((Math.abs(angle) / radians - 5) / 13)
  wheel.skid = Math.max(scrub, squeal, folded ? 0.7 : 0) * skidScale
}

function asphaltResponse() {
  return { hold: 1, answer: 1, tailOut: 0, resistance: 1, tug: 0 }
}

function freeWheel(car: Motion, input: DriveInput, wheel: Wheel, speed: number, dt: number) {
  wheel.spin -= (idle(car, input, speed) * dt) / radius
  wheel.slip = wheel.skid = 0
}

export { type Motion, canShift, requestShift, blowEngine, stepMotion } from './powertrain.ts'
