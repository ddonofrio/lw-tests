import type { GameSession } from './client-session.ts'
import type { Bay } from './garage.ts'
import { unlimitedCalibration, captureLap } from './dev/capture-lap.ts'
import { drivingInstruments } from './instruments.ts'
import { createDrive, type DriveInput, type Gear, requestShift, stepDrive, coastOut, sampleCar } from './course.ts'
import { placeOnGrid, onStartStraight } from './multiplayer-physics.ts'
import { raceRivals } from './rivals.ts'
import { signalSeconds, startBeep } from './starter.ts'
import { raceControl } from './race-control.ts'
import { raceScore } from './score.ts'
import { createTrackLimits } from './track-limits.ts'
import { capturePose, pullOut } from './vehicle.ts'
import { stepMotion } from './dynamics.ts'
import { tickSeconds } from './clock.ts'
import { pulloutSeconds, gridArrival } from './multiplayer.ts'
import { nobody } from './pilot.ts'
import { stepLoose } from './collision.ts'
import { stepWreck } from './wreck.ts'
import { homeDrive, updateHomeDrive } from './home-drive.ts'
import { angleBetween } from './chase.ts'

export async function startRace(game: GameSession, bay: Bay, event?: Event) {
  if (game.phase !== 'garage' && !(game.phase === 'party' && game.online)) return
  const selected = game.entry
  const unlimited =
    !game.online &&
    !game.warmup &&
    (game.plan.unlimited || (import.meta.env.DEV && game.manual && (await unlimitedCalibration(fetch, game.entry.id))))
  if (game.active.aborted || (game.phase !== 'garage' && !game.online) || selected !== game.entry) return
  if (game.online) game.partyMenu.close()
  else game.pulloutAim.copy(game.picker.close())
  game.garage.choose(bay)
  game.parked = bay.parked
  game.dials.replaceChildren()
  game.updateInstruments = drivingInstruments(game.dials, bay.model)
  game.controls.clear()
  game.drive = createDrive(
    game.course,
    game.surface,
    crypto.getRandomValues(new Uint32Array(1))[0],
    game.obstacles,
    game.terrain,
    bay.model,
  )
  if (game.online) {
    placeOnGrid(game.drive, game.course, game.online.index)
    game.rivals = raceRivals(game.map.scene, game.surface, game.course, game.online.room, game.online.self, {
      track: game.track,
      terrain: game.terrain,
      route: game.route,
      obstacles: game.obstacles,
    })
  }
  game.drive.signalAt = signalSeconds
  game.race = raceControl(game.drive, game.plan.seconds, { unlimited, warmup: game.warmup })
  game.score = raceScore()
  game.eligible = !!game.online || game.manual
  game.limits = createTrackLimits(game.route, game.track, game.map.surfaces, game.plan.roundabout)
  game.settling = game.homeTime = game.homeDistance = 0
  game.reported = game.stagedScene = false
  game.finishScene.reset()
  game.clearLab?.()
  resetEffects(game)
  prepareDeparture(game)
  game.phase = 'pullout'
  game.pedals.show()
  game.music.start()
  game.playSounds(event?.isTrusted)
  game.driver.group.visible = true
  game.canvas.focus({ preventScroll: true })
}

export function playSounds(game: GameSession, trusted = false) {
  game.music.play(game.sound.play(game.drive, trusted))
}

export function retryAudio(game: GameSession, event: Event) {
  if (event.isTrusted && game.acceptsKeys()) game.playSounds(true)
}

export function stopDriving(game: GameSession) {
  clearTimeout(game.timer)
  game.shifter.clear()
  game.shiftJudge.reset()
  game.sound.pause()
}

export function pause(game: GameSession) {
  game.previous = undefined
  game.paused = true
  game.selectedGear = game.drive.gear
  game.stopDriving()
  game.music.pause()
  game.controls.clear()
}

export function tick(game: GameSession, input: DriveInput, gear?: Gear) {
  if (game.race.result) return
  game.lastPose = capturePose(game.drive)
  if ((game.online || game.manual) && !game.stagedScene) {
    const grade = game.shiftJudge.tick(game.drive, !!input.clutch, gear)
    if (grade && game.drive.activeTime >= signalSeconds) game.score.shift(grade)
    if (grade && !game.clutchHeld) game.raceHud.shift(grade)
  } else if (gear !== undefined) requestShift(game.drive, gear)
  if (gear === game.selectedGear) game.selectedGear = game.drive.gear
  const before = game.drive.activeTime
  const sector = game.drive.checkpoint
  if (game.stagedScene) {
    stepMotion(game.drive, input, tickSeconds)
    game.drive.activeTime += tickSeconds
  } else {
    const metres = stepDrive(game.course, game.drive, input, tickSeconds)
    if (game.drive.finishedAt === undefined) game.rivals?.tick(game.drive, tickSeconds)
    game.race.observe(metres)
  }
  if (game.online?.onGrid) {
    // The last row is behind the normal solo recovery boundary. Only exempt
    // the start straight, and permanently end the exemption at the line.
    game.online.onGrid = onStartStraight(game.drive, game.course)
  }
  const recovered = !game.online?.onGrid && !game.stagedScene && !game.race.result && game.limits.step(game.drive, tickSeconds)
  if (!game.stagedScene && game.drive.startedAt !== undefined) game.score.road(game.limits, recovered, sector, game.drive.contactCount)
  if (recovered) {
    game.shiftJudge.reset()
    game.selectedGear = game.drive.gear
    game.lastPose = capturePose(game.drive)
    game.chase.start(game.drive.heading)
    game.finishScene.breakSweep()
  }
  const beep = startBeep(before, game.drive.activeTime)
  if (beep) game.sound.beep(beep)
  game.observeCar()
  if (!game.stagedScene) game.observeFinish()
}

export function observeFinish(game: GameSession) {
  if (!game.race.result || game.race.result.outcome === 'finish') game.finishScene.observe(game.drive, game.limits.position, game.car)
  else game.finishScene.stop()
}

export function observeCar(game: GameSession) {
  game.exhaust.observe(game.drive, tickSeconds)
  game.effects.observe(game.drive)
  game.crashes.observe(game.drive)
  game.wounds.observe(game.drive)
  game.finale.observe(game.drive)
  game.together.observe(game.drive)
  game.touches.observe(game.drive)
  game.driver.observe(game.drive)
  game.underfoot.observe(game.drive)
  game.marks.update(game.drive)
  game.sound.update(game.drive)
}

export function pump(game: GameSession) {
  clearTimeout(game.timer)
  if (!game.driving()) return
  if (game.simulation.pump(performance.now(), game.online ? game.tick : (game.labTick ?? game.tick)) === 'paused') return game.pause()
  if (!game.race.result) game.timer = window.setTimeout(game.pump, game.simulation.behind ? 0 : 10)
}

export function startDriving(game: GameSession) {
  const now = performance.now()
  const start = game.online ? game.online.start + pulloutSeconds * 1000 : now
  if (game.online) game.drive.activeTime = Math.max(game.drive.activeTime, (now - start) / 1000)
  game.simulation.start(now, game.controls.read())
  game.pump()
}

export function driveHud(game: GameSession) {
  game.updateInstruments(game.drive.speed * 3.6, game.drive.rpm, {
    gear: game.drive.gear,
    damage: game.drive.damage,
    time: game.drive.activeTime,
    limiter: game.drive.limiterCut || game.drive.limiterExposure > 0,
    failed: game.drive.engineFailed,
  })
  if (!game.stagedScene) game.raceHud.update({ ...game.race.frame(), turn: game.limits.turn, offTrack: game.limits.warning })
  game.shifter.refresh()
}

export function showReport(game: GameSession) {
  if (game.reported) return
  game.reported = true
  const result = game.race.result!
  // Warm Up keeps the splits on screen without submitting a lap or consuming a Lab capture.
  if (game.race.warmup) return game.raceHud.results(result, game.reducedMotion.matches)
  game.score.engine(game.drive)
  game.score.bodywork(game.drive.harm)
  if (game.drive.finishDrift) game.score.driftFinish()
  const ranked = game.eligible && (!game.race.unlimited || game.plan.unlimited === true)
  const summary =
    result.outcome === 'finish'
      ? game.player.finish(game.entry.id, game.score, result.elapsed, game.plan.seconds, result.splits, game.drive.finishSpeed, { ranked })
      : undefined
  if (import.meta.env.DEV && !game.online) void captureLap(game.eligible, game.entry.id, result)
  game.raceHud.results(result, game.reducedMotion.matches, summary)
}

export function finishDrive(game: GameSession, seconds: number, shaking: number, real: number) {
  const drifting = !!game.drive.finishDrift
  const manualReport = game.drivingReport()
  const input = manualReport ? { ...game.controls.read(), clutch: game.clutchHeld } : nobody
  // The race clock is frozen. The impact, engine failure, pilot and camera keep moving.
  for (game.settling += seconds; game.settling >= tickSeconds; game.settling -= tickSeconds) {
    const pose = capturePose(game.drive)
    if (!game.online) game.labCoast?.()
    if (game.ending.playOut) {
      stepMotion(game.drive, input, tickSeconds)
      game.drive.activeTime += tickSeconds
      game.lastPose = pose
      game.observeCar()
    } else if ((game.drive.flight.flying || game.drive.finishDrift) && coastOut(game.drive, tickSeconds)) {
      game.lastPose = pose
      game.observeCar()
    } else {
      stepLoose(game.drive, tickSeconds)
      stepWreck(game.drive, tickSeconds)
      game.finale.observe(game.drive)
      game.together.observe(game.drive)
      game.touches.observe(game.drive)
      game.driver.observe(game.drive)
    }
  }
  const fraction = game.settling / tickSeconds
  if (manualReport) game.shifter.refresh()
  if (game.ending.playOut || game.drive.flight.flying || drifting) game.showCar(fraction)
  game.renderDrive(seconds, shaking, real, fraction)
  const action = game.ending.step(game.drive, real)
  if (action === 'report') game.showReport()
  if (action === 'reset') game.returnToMenu()
  if (action === 'home') {
    // A landing on the roof after the line cannot take the wheel. Rejoin upright at the crossing.
    const arrival = game.drive.flight.asleep
      ? { point: game.track.finish.point, forward: game.track.finish.direction, speed: 0 }
      : {
          ...sampleCar(game.drive),
          speed: game.drive.speed ? Math.sign(game.drive.forwardSpeed) * game.drive.speed : game.drive.finishSpeed!,
        }
    game.home = homeDrive(game.track, arrival, game.parked, game.entry.id)
    updateHomeDrive(game.drive, game.home.sample(0))
    game.setPace(1)
    game.phase = 'home'
  }
}

export function driveHome(game: GameSession, seconds: number) {
  game.homeTime += seconds
  const now = game.home.sample(game.homeTime)
  updateHomeDrive(game.drive, now)
  game.car.move(now.point, now.forward, now.distance - game.homeDistance, now.steering)
  game.homeDistance = now.distance
  game.sound.update(game.drive)
  game.exhaust.observe(game.drive, seconds)
  game.emitExhaust(game.drive.vx, game.drive.vz, seconds)
  game.driver.render(game.drive, seconds)
  game.chase.follow(game.car.group.position, game.drive.heading, game.drive.vx, game.drive.vz, seconds, game.reducedMotion.matches)
  if (game.homeTime >= game.home.duration + 1.25 && game.raceHud.resultsComplete) game.returnToMenu()
}

export function resetEffects(game: GameSession) {
  game.exhaust.reset()
  game.effects.reset()
  game.crashes.reset()
  game.wounds.reset()
  game.finale.reset()
  game.together.reset()
  game.touches.reset()
  game.driver.reset()
  game.breakage.restore()
  game.underfoot.reset()
  game.director.reset()
}

function prepareDeparture(game: GameSession) {
  game.selectedGear = game.drive.gear
  game.lastPose = capturePose(game.drive)
  const staging = sampleCar(game.drive)
  game.departure = game.online ? gridArrival(staging.point, staging.forward) : pullOut(game.parked, staging)
  game.pulloutTime = game.travelled = 0
  const { x, y, z } = game.camera.position.clone().sub(game.parked.position)
  game.pulloutRadius = Math.hypot(x, z)
  game.pulloutHeight = y
  game.pulloutAngle = Math.atan2(z, x)
  game.pulloutTurn = angleBetween(game.pulloutAngle, Math.atan2(-staging.forward[1], -staging.forward[0]))
  if (game.online) {
    const from = game.departure.sample(0)
    game.rivals?.draw(0, 0)
    game.car.move(from.point, from.forward, 0, 0)
    game.pulloutAim.copy(game.car.group.position)
    game.pulloutAim.y += 0.87
    game.pulloutAngle = Math.atan2(-staging.forward[1], -staging.forward[0]) + 0.58
    game.pulloutTurn = -0.58
    game.pulloutRadius = 9
    game.pulloutHeight = 4.2
  }
}
