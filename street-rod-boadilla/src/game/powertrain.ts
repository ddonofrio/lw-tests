import type { Gear, DriveInput } from './course.ts'
import {
  type FailureCause,
  nextRandom,
  outcomesIn,
  bit,
  failureParam,
  seizedMask,
  endingMask,
  failureSeverity,
  drawFailure,
  engineLife,
  dyingFraction,
  failureMoment,
} from './failure.ts'
import { type createMotion, clamp, curve, kerbKick, jump, radians, steering, move } from './dynamics.ts'
import { comboBit, silence, pickCombos, cryWolf } from './combos.ts'
import { pickExtras } from './extras.ts'
import { carPhysics, lockedRpm, wheelRadius as radius } from './car-physics.ts'
import { coughing, suffer } from './damage.ts'
import { setVelocity, gyration, fly, stepLoose } from './collision.ts'
import { stepFlight } from './chassis.ts'
import { stepSuspension } from './suspension.ts'
import { surfaces } from './surfaces.ts'
import { nobody } from './pilot.ts'
import { stepWreck } from './wreck.ts'

export function initialDrivetrain() {
  return {
    steering: 0,
    speed: 0,
    forwardSpeed: 0,
    vx: 0,
    vz: 0,
    yawRate: 0,
    sideslip: 0,
    rearSlide: 0,
    skid: 0,
    gear: 0 as Gear,
    rpm: 900,
    throttle: 0,
    clutch: 0,
    shiftTime: 0,
    shudder: 0,
    firingPhase: 0,
    engagementPending: false,
    limiterCut: false,
    limiterExposure: 0,
    damage: 0,
    engineFailed: false,
  }
}

export function initialFailures(seed: number) {
  return {
    seed: seed >>> 0,
    rng: seed >>> 0,
    // The trigger stays available if the failure shuts down the engine later.
    failureCause: undefined as FailureCause | undefined,
    failures: 0,
    failureSeverity: 0,
    failureSeed: 0,
    failureAge: 0,
    failurePlan: 0,
    combos: 0,
    comboPlan: 0,
    held: 0,
    heldFor: 0,
    extras: 0,
    extraPlan: 0,
    cylinders: 4,
    missPhase: 0,
    seized: false,
  }
}

export type Motion = ReturnType<typeof createMotion>

export function canShift(car: Motion, gear: Gear) {
  // Match the direction of travel even when the previous gear was neutral.
  return gear === 0 || car.speed < 0.5 || gear < 0 === car.forwardSpeed < 0
}

export function requestShift(car: Motion, gear: Gear) {
  if (!car.pilot.aboard) return
  if (gear === car.gear || !canShift(car, gear)) return
  car.gear = gear
  car.shiftTime = gear === 0 ? 0 : 0.16
  car.engagementPending = gear !== 0
}

function stopEngine(car: Motion) {
  car.engineFailed = true
  car.throttle = car.clutch = 0
  car.limiterCut = false
}

export function blowEngine(car: Motion, mask: number, severity: number, cause?: FailureCause) {
  car.failurePlan = 0
  car.failureCause = cause
  car.failureSeverity = severity
  car.damage = 1
  // A false alarm: the engine dies with a puff, and the real failure comes after a silence.
  if (car.comboPlan & comboBit.falseAlarm) {
    car.combos |= comboBit.falseAlarm
    car.comboPlan &= ~comboBit.falseAlarm
    car.held = mask
    car.heldFor = silence
    stopEngine(car)
    return
  }
  car.held = 0
  car.failures |= mask
  car.failureSeed = (nextRandom(car) * 4294967296) >>> 0
  car.failureAge = 0
  car.combos |= car.comboPlan || pickCombos(car.failures, mask, car.failureSeed, severity)
  car.comboPlan = 0
  car.extras = car.extraPlan || pickExtras(car.failures, car.failureSeed)
  car.extraPlan = 0
  car.engineFailed ||= outcomesIn(mask).some(outcome => outcome.ends === 'now')
  if (mask & bit.limp) {
    const two = car.cylinders < 4 || failureParam(car.failureSeed, 1, 0) < clamp((severity - 0.12) / 0.5)
    car.cylinders = two ? 2 : 3
    car.damage = two ? 0.8 : 0.6
    car.limiterExposure = 0
  }
  if (!car.engineFailed) return
  stopEngine(car)
  if (mask & seizedMask) car.rpm = 0
}

export function powertrain(car: Motion, input: DriveInput, forward: number, loaded: boolean, dt: number) {
  const { ratios, finalDrive, torque, maxRpm, mechanicalRpm, topSpeed, mass } = carPhysics[car.model]
  const pedal = input.throttle && !input.brake && !coughing(car.harm)
  car.shiftTime = input.clutch && car.gear !== 0 ? 0.16 : Math.max(0, car.shiftTime - dt)
  car.shudder = 0
  if (car.harm.dead) {
    car.throttle = car.clutch = 0
    car.limiterCut = false
  }
  if (car.engineFailed || car.harm.dead) {
    car.rpm = Math.max(0, car.rpm - dt * 9500)
    // An engine that a crash has stopped holds the car back through the gearbox, until the driver lets it roll.
    return !car.engineFailed && loaded && car.gear !== 0 && !input.clutch ? -1.2 : 0
  }
  const bite = clamp(1 - car.shiftTime / 0.1)
  const disengaged = car.gear === 0 || input.clutch
  const roadCoupled = loaded && !disengaged && bite > 0
  const shaft = lockedRpm(forward, car.gear, car.model)
  const forced = roadCoupled && shaft > mechanicalRpm
  engageClutch(car, mechanicalRpm, roadCoupled, shaft, forced)
  if (forced) car.damage += 0.2 * dt
  if (pedal && (car.limiterCut || (car.limiterExposure > 0 && car.rpm >= maxRpm - 400))) {
    car.limiterExposure += dt
    if (car.limiterExposure > 1.25) car.damage += 0.12 * dt
  } else car.limiterExposure = Math.max(0, car.limiterExposure - dt * 2)
  if (car.damage >= 1) {
    car.damage = 1
    // A dying engine does not fail again, except once more by a gear forced past twice its maximum revs.
    const extreme = forced && shaft > 2 * maxRpm && car.failureSeverity < 0.7
    if (!(car.failures & endingMask) || extreme) {
      const cause = forced ? 'forced' : 'limiter'
      const severity = failureSeverity(cause, forced ? shaft : car.rpm, car.speed, car.model)
      const mask = car.failurePlan || drawFailure(car, severity)
      if (!car.comboPlan && cryWolf(car.rng, mask, car.failures, severity)) car.comboPlan = comboBit.falseAlarm
      blowEngine(car, mask, severity, cause)
      if (car.engineFailed) return 0
    }
  }
  const { ratio, torqueFactor } = applyThrottle(car, forward, loaded, dt, ratios, pedal, bite, disengaged, roadCoupled, shaft)
  if (car.rpm >= maxRpm) car.limiterCut = true
  else if (car.rpm < maxRpm - 150) car.limiterCut = false
  if (!roadCoupled) return 0
  if (forced) return -5
  if (car.limiterCut || !pedal) return -(0.4 + (1.6 * car.rpm) / maxRpm) * car.clutch
  return engineOutput(car, forward, finalDrive, torque, topSpeed, mass, ratio, torqueFactor)
}

function engineOutput(
  car: Motion,
  forward: number,
  finalDrive: number,
  torque: readonly (readonly [rpm: number, newtonMetres: number])[],
  topSpeed: number,
  mass: number,
  ratio: number,
  torqueFactor: number,
) {
  // A limping engine starts from the damage of its lost cylinders. Only further abuse costs more.
  const worn = car.cylinders === 4 ? 0.5 : car.cylinders === 3 ? 0.6 : 0.8
  const health = 1 - 0.6 * Math.max(0, car.damage - worn)
  // Meter torque in the short reverse gear so keyboard taps permit parking.
  const throttleLimit = car.gear === -1 ? 0.3 : 1
  // Lost cylinders cost power and top speed. The pull fades out below the limit and never brakes.
  const power = car.cylinders === 4 ? 1 : car.cylinders === 3 ? 0.5 : 0.2
  const taper = car.cylinders === 4 ? 1 : clamp((topSpeed * power - Math.abs(forward)) / 2)
  const output = curve(torque, car.rpm) * torqueFactor * throttleLimit * health * car.clutch * power * taper
  const fade = engineLife(car.failures, car.failureSeed) === Infinity ? 1 : 0.6 * (1 - dyingFraction(car))
  return (fade * output * ratio * finalDrive * 0.9) / (mass * radius)
}

function engageClutch(car: Motion, mechanicalRpm: number, roadCoupled: boolean, shaft: number, forced: boolean) {
  if (car.engagementPending && roadCoupled) {
    car.engagementPending = false
    if (forced) {
      car.damage += clamp((shaft - mechanicalRpm) / 2500)
      car.rpm = shaft
      for (const wheel of car.wheels) wheel.slip = -0.23
    }
  }
}

function applyThrottle(
  car: Motion,
  forward: number,
  loaded: boolean,
  dt: number,
  ratios: Readonly<Record<Gear, number>>,
  pedal: boolean,
  bite: number,
  disengaged: boolean | undefined,
  roadCoupled: boolean,
  shaft: number,
) {
  car.throttle = pedal ? (disengaged || !loaded ? 1 : bite) : 0
  car.clutch = 0
  const ratio = ratios[car.gear]
  let torqueFactor = 1
  if (disengaged || !loaded) {
    // A jump removes road torque, but the crank still spins the transmission
    // and wheels. Reflect wheel inertia through the square of the gear ratio.
    car.clutch = disengaged ? 0 : bite
    const inertia = disengaged ? 1 : 1 + bite * (2 + 3 / ratio ** 2)
    const freeRev = car.throttle && !car.limiterCut ? 9000 : -5000
    car.rpm = Math.max(900, car.rpm + (freeRev * dt) / inertia)
  } else if (roadCoupled) {
    // The rear handbrake can lock both back wheels while the engine is pulling.
    const slip = (car.wheels[0].slip + car.wheels[1].slip) / 2
    const wheelRpm = shaft * (1 + slip)
    // The automatic launch clutch can slip more in the short ratios. In a
    // tall gear the engine bogs close to idle until road speed catches up.
    const leverage = clamp((ratio - ratios[5]) / (ratios[1] - ratios[5]))
    const launch = 900 + 1900 * leverage * car.throttle
    const revReserve = clamp((car.rpm - launch) / 4000)
    car.clutch = bite * clamp(wheelRpm / launch + car.throttle * (0.4 + 0.6 * revReserve))
    const load = car.throttle * clamp((ratios[2] - ratio) / (ratios[2] - ratios[5])) * clamp((2200 - wheelRpm) / 1100)
    // Alternate strong and weak combustion cycles. Use the same oscillation
    // for the crank, wheel torque, sound and body, independent of render FPS.
    car.firingPhase = (car.firingPhase + (dt * car.rpm) / 240) % 1
    car.shudder = load * Math.sin(2 * Math.PI * car.firingPhase)
    torqueFactor = 1 - 0.6 * load + 1.25 * car.shudder
    const target = Math.max(launch - 150 * load, wheelRpm) + 230 * car.shudder
    // Spare revs drain slowly into the clutch while the car gets away. Near the
    // launch speed the crank answers fast enough to flare from idle and to pulse
    // in a tall gear, and a change on the move still matches the new ratio.
    const launching = pedal && revReserve > 0.05 && (wheelRpm < launch || (forward < 14 && car.rpm > wheelRpm + 500))
    const response = launching ? 0.8 : wheelRpm < launch || bite < 1 ? 0.055 : 0.012
    car.rpm += (target - car.rpm) * (1 - Math.exp(-dt / response))
  } else car.rpm = Math.max(900, car.rpm - dt * 3500)
  return { ratio, torqueFactor }
}

// The missing beat rocks the body and colours the sound. The torque already lost its share.
export function misfire(car: Motion, dt: number) {
  car.missPhase = (car.missPhase + (dt * car.rpm) / 120) % 1
  const depth = (car.cylinders === 3 ? 0.3 : 0.5) * clamp((3000 - car.rpm) / 2000)
  car.shudder = clamp(car.shudder + depth * Math.sin(2 * Math.PI * car.missPhase), -1, 1)
}

// Whether the blow of an outcome lands on this tick. A moment of 0 is the tick after the failure.
export function struck(car: Motion, id: 'hollywood' | 'bonnetBlast' | 'engineEject' | 'tankBlast', dt: number) {
  return (car.failures & bit[id]) !== 0 && landsOn(car, failureMoment(car.failures, car.failureSeed, id), dt)
}

export function landsOn({ failureAge }: Motion, moment: number, dt: number) {
  return Math.round(failureAge / dt) === Math.round(moment / dt) + 1
}

// How far the driven tyres spin on a surface that cannot take the push. Loose ground lets them spin a little under any power.
export function wheelspin(effort: number, loose: boolean, speed: number) {
  return effort > 0
    ? 0.35 * clamp(effort - 1) * clamp((40 - speed) / 20) + (loose ? 0.12 * clamp(2 * effort) * clamp((30 - speed) / 15) : 0)
    : 0
}

// The edge of a kerb holds the car back, turns it and unsettles the tyres. Met at a shallow angle, most of that goes into the turn.
export function mountKerb(car: Motion, dt: number) {
  const { mass } = carPhysics[car.model]
  const push = Math.hypot(car.kerbX, car.kerbZ),
    nx = car.kerbX / push,
    nz = car.kerbZ / push
  // It can stop the car, and it never throws it back.
  const change = Math.min((push * dt) / mass, Math.max(0, -(car.vx * nx + car.vz * nz)))
  setVelocity(car, car.vx + change * nx, car.vz + change * nz, car.speed, 0)
  car.yawRate = clamp(car.yawRate + (kerbKick * car.kerbTurn * dt) / (mass * gyration), -3, 3)
  car.grip = Math.min(car.grip, 1 - 0.5 * clamp(push / 40000))
}

// How fast a wheel without a load turns: with the engine, or on by itself.
export function idle(car: Motion, input: DriveInput, forward: number) {
  return car.gear === 0 || input.clutch ? forward : ((car.gear < 0 ? -1 : 1) * car.rpm) / lockedRpm(1, car.gear, car.model)
}

export function uprightOnRoad(car: Motion) {
  return !car.failures && !car.wreck.live && car.touchAge > 0.25 && Math.abs(car.roll) < jump.lean && Math.abs(car.rollRate) < 1
}

// A tick off the wheels. The pedals reach the engine and nothing else.
export function soar(car: Motion, input: DriveInput, dt: number) {
  const [fromX, fromZ] = car.point
  powertrain(car, input, 0, false, dt)
  if (car.cylinders < 4 && !car.engineFailed && !car.harm.dead) misfire(car, dt)
  car.steering += (-input.steer * radians * steering[0][1] - car.steering) * (1 - Math.exp(-dt / 0.12))
  car.rearSlide *= Math.exp(-dt / 0.16)
  // The wheels of a wreck that lies still run down by themselves, unless the driver revs the engine.
  const turned = car.wreck.rest && !input.throttle ? 0 : (idle(car, input, car.forwardSpeed) * dt) / radius
  for (const wheel of car.wheels) if (!(input.handbrake && wheel.ahead < 0)) wheel.spin -= turned
  car.skid = 0
  if (car.flight.roadJump && (!uprightOnRoad(car) || car.flight.stunt || car.flight.rears)) car.flight.roadJump = false
  if (car.collisionGrace > 0) stepFlight(car, dt)
  else fly(car, dt)
  if (car.loose.length) stepLoose(car, dt)
  return Math.hypot(car.point[0] - fromX, car.point[1] - fromZ)
}

// Stuck in a wall. The driven wheels spin and take the car nowhere. The revs stay below the limiter, so the engine survives it.
export function struggle(car: Motion, input: DriveInput, dt: number) {
  car.pinned += dt
  car.touchAge += dt
  powertrain(car, { ...input, throttle: input.throttle && car.rpm < 6200 }, 0, false, dt)
  if (car.cylinders < 4 && !car.engineFailed && !car.harm.dead) misfire(car, dt)
  car.steering += (-input.steer * radians * steering[0][1] - car.steering) * (1 - Math.exp(-dt / 0.12))
  car.speed = car.forwardSpeed = car.vx = car.vz = car.yawRate = car.sideslip = car.stun = 0
  stepSuspension(car, car.point, car.heading, 0, 0, 0, dt)
  const turned = Math.min(26, Math.abs(idle(car, input, 0))) * Math.sign(car.gear)
  const pulls = !car.engineFailed && !car.harm.dead && car.gear !== 0 && !input.clutch && input.throttle && !input.brake
  car.skid = 0
  for (const wheel of car.wheels) {
    const driven = wheel.ahead > 0 && pulls
    if (driven) wheel.spin -= (turned * dt) / radius
    wheel.slip = driven ? 0.4 : 0
    wheel.skid = driven && wheel.contact ? 0.8 : 0
    if (!surfaces[wheel.surface].loose) car.skid = Math.max(car.skid, wheel.skid)
  }
  if (car.loose.length) stepLoose(car, dt)
  return 0
}

export function stepMotion(car: Motion, input: DriveInput, dt: number) {
  const travel = move(car, car.pilot.aboard ? input : nobody, dt)
  suffer(car, dt)
  stepWreck(car, dt)
  if (car.collisionGrace > 0) {
    const remaining = car.collisionGrace - dt
    car.collisionGrace = remaining > 1e-9 ? remaining : 0
  }
  return travel
}
