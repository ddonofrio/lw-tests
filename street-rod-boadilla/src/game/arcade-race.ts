import type { ArcadeSession } from './arcade-session.ts'
import type { Bay } from './garage.ts'
import { unlimitedCalibration } from './dev/capture-lap.ts'
import { drivingInstruments } from './instruments.ts'
import { type DriveInput, type Gear, requestShift, coastOut, sampleCar } from './course.ts'
import { placeOnGrid, onStartStraight } from './multiplayer-physics.ts'
import { raceRivals } from './rivals.ts'
import { signalSeconds, startBeep } from './starter.ts'
import { raceControl } from './race-control.ts'
import { raceScore } from './score.ts'
import { createTrackLimits } from './track-limits.ts'
import { capturePose } from './vehicle.ts'
import { stepMotion } from './dynamics.ts'
import { tickSeconds } from './clock.ts'
import { pulloutSeconds } from './multiplayer.ts'
import { nobody } from './pilot.ts'
import { stepLoose } from './collision.ts'
import { stepWreck } from './wreck.ts'
import { automaticParking } from './engine/parking.ts'
import { departure, startCountdown } from './engine/staging.ts'
import { createSession } from './engine/session.ts'
import { angleBetween } from './chase.ts'

export async function startRace(game: ArcadeSession, bay: Bay, event?: Event) {
  if (game.phase !== 'garage' && !(game.phase === 'party' && game.online)) return
  const selected = game.entry
  const unlimited =
    !game.online &&
    !game.warmup &&
    (game.plan.unlimited || (import.meta.env.DEV && game.manual && (await unlimitedCalibration(fetch, game.entry.id))))
  if (game.active.aborted || (game.phase !== 'garage' && !game.online) || selected !== game.entry) return
  if (game.online) {
    game.root.querySelector<HTMLDialogElement>('.srb-escape-menu[open]')?.close()
    game.partyMenu.close()
  } else game.pulloutAim.copy(game.picker.close())
  beginDrive(game, bay, !!unlimited, event)
}

export function beginDrive(game: ArcadeSession, bay: Bay, unlimited: boolean, event?: Event) {
  game.garage.choose(bay)
  game.parked = bay.parked
  game.dials.replaceChildren()
  game.updateInstruments = drivingInstruments(game.dials, bay.model)
  game.controls.clear()
  game.run = createSession(game.simulationWorld, crypto.getRandomValues(new Uint32Array(1))[0], bay.model)
  if (game.online) {
    placeOnGrid(game.drive, game.course, game.online.index)
    game.rivals = raceRivals(game.map.scene, game.surface, game.course, game.online.room, game.online.self, {
      track: game.track,
      terrain: game.terrain,
      route: game.route,
      obstacles: game.obstacles,
    })
  }
  if (!game.story) armRace(game, unlimited)
  game.score = raceScore()
  game.eligible = !game.story && (!!game.online || game.manual)
  game.limits = createTrackLimits(game.route, game.track, game.map.surfaces, game.plan.roundabout)
  game.settling = 0
  game.home = undefined
  game.reported = game.stagedScene = false
  game.finishScene.reset()
  game.clearLab?.()
  resetEffects(game)
  prepareDeparture(game)
  game.phase = 'pullout'
  if (!game.story) game.pedals.show()
  game.music.start()
  game.playSounds(event?.isTrusted)
  game.driver.group.visible = true
  game.canvas.focus({ preventScroll: true })
}

export function clearActivity(game: ArcadeSession) {
  game.stopDriving()
  game.controls.clear()
  game.closeRadio()
  game.music.stop()
  game.pedals.hide()
  game.hud.hidden = true
  game.raceHud.hide()
  game.finishScene.group.visible = false
  game.marks.clear()
  game.particles.clear()
  game.setPace(1)
  resetEffects(game)
  game.garage.park()
  game.starter.reset()
  game.chase.start(0)
}

export function restartOnlineRace(game: ArcadeSession, bay: Bay) {
  if (!game.online) return
  clearActivity(game)
  game.rivals?.dispose()
  game.online.onGrid = true
  beginDrive(game, bay, false)
}

export function armRace(game: ArcadeSession, unlimited: boolean) {
  startCountdown(game.drive, signalSeconds)
  game.race = raceControl(game.drive, game.plan.seconds, { unlimited, warmup: game.warmup })
}

export function playSounds(game: ArcadeSession, trusted = false) {
  game.music.play(game.sound.play(game.drive, trusted))
}

export function retryAudio(game: ArcadeSession, event: Event) {
  if (!event.isTrusted) return
  if (game.acceptsKeys()) game.playSounds(true)
  else if (game.story?.interior || (event.target instanceof HTMLElement && event.target.dataset.mode === 'story')) game.sound.unlock(true)
}

export function stopDriving(game: ArcadeSession) {
  clearTimeout(game.timer)
  game.shifter.clear()
  game.shiftJudge.reset()
  game.story?.audio?.pause()
  game.sound.pause()
}

export function pause(game: ArcadeSession) {
  game.previous = undefined
  game.paused = true
  game.selectedGear = game.drive.gear
  game.stopDriving()
  game.music.pause()
  game.controls.clear()
}

export function tick(game: ArcadeSession, input: DriveInput, gear?: Gear) {
  if (game.race.result) return
  game.lastPose = capturePose(game.drive)
  if ((game.online || game.manual) && !game.stagedScene) {
    const grade = game.shiftJudge.tick(game.drive, !!input.clutch, gear)
    if (!game.story && grade && game.drive.activeTime >= signalSeconds) game.score.shift(grade)
    if (grade && !game.clutchHeld) game.raceHud.shift(grade)
  } else if (gear !== undefined) requestShift(game.drive, gear)
  if (gear === game.selectedGear) game.selectedGear = game.drive.gear
  const before = game.drive.activeTime
  const sector = game.drive.checkpoint
  if (game.stagedScene) {
    stepMotion(game.drive, input, tickSeconds)
    game.drive.activeTime += tickSeconds
  } else {
    const waiting = game.story && game.drive.activeTime < signalSeconds - 1e-6
    const metres = game.run.step(waiting ? { ...input, brake: true, throttle: false } : input)
    if (game.drive.finishedAt === undefined) game.rivals?.tick(game.drive, tickSeconds)
    game.race.observe(metres)
  }
  if (game.online?.onGrid) {
    // The last row is behind the normal solo recovery boundary. Only exempt
    // the start straight, and permanently end the exemption at the line.
    game.online.onGrid = onStartStraight(game.drive, game.course)
  }
  const recovered = !game.online?.onGrid && !game.stagedScene && !game.race.result && game.limits.step(game.drive, tickSeconds)
  if (!game.story && !game.stagedScene && game.drive.startedAt !== undefined)
    game.score.road(game.limits, recovered, sector, game.drive.contactCount)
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

export function observeFinish(game: ArcadeSession) {
  if (!game.race.result || game.race.result.outcome === 'finish') game.finishScene.observe(game.drive, game.limits.position, game.car)
  else game.finishScene.stop()
}

export function observeCar(game: ArcadeSession) {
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

export function pump(game: ArcadeSession) {
  clearTimeout(game.timer)
  if (!game.driving()) return
  if (game.simulation.pump(performance.now(), game.online || game.story ? game.tick : (game.labTick ?? game.tick)) === 'paused')
    return game.pause()
  if (!game.race.result) game.timer = window.setTimeout(game.pump, game.simulation.behind ? 0 : 10)
}

export function startDriving(game: ArcadeSession) {
  const now = performance.now()
  const start = game.online ? game.online.start + pulloutSeconds * 1000 : now
  if (game.online) game.drive.activeTime = Math.max(game.drive.activeTime, (now - start) / 1000)
  game.simulation.start(now, game.controls.read())
  game.pump()
}

export function driveHud(game: ArcadeSession) {
  game.updateInstruments(game.drive.speed * 3.6, game.drive.rpm, {
    gear: game.drive.gear,
    damage: game.drive.damage,
    time: game.drive.activeTime,
    limiter: game.drive.limiterCut || game.drive.limiterExposure > 0,
    failed: game.drive.engineFailed,
  })
  if (!game.stagedScene)
    game.raceHud.update({ ...game.race.frame(), hideBudget: !!game.story, turn: game.limits.turn, offTrack: game.limits.warning })
  game.shifter.refresh()
}

export function finishDrive(game: ArcadeSession, seconds: number, shaking: number, real: number) {
  const drifting = !!game.drive.finishDrift
  const manualReport = game.drivingReport()
  const input = manualReport ? { ...game.controls.read(), clutch: game.clutchHeld } : nobody
  // The race clock is frozen. The impact, engine failure, pilot and camera keep moving.
  for (game.settling += seconds; game.settling >= tickSeconds; game.settling -= tickSeconds) {
    const pose = capturePose(game.drive)
    if (!game.online && !game.story) game.labCoast?.()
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
  if (!game.story && action === 'report') game.showReport()
  if (!game.story && action === 'reset') game.returnToMenu()
  if (action === 'home') {
    game.home = automaticParking(game.track, game.entry.id, game.drive, game.parked, game.race.result!)
    game.setPace(1)
    game.phase = 'home'
  }
}

export function driveHome(game: ArcadeSession, seconds: number) {
  const home = game.home!
  const now = home.step(seconds)
  game.car.move(now.point, now.forward, now.travel, now.steering)
  game.sound.update(game.drive)
  game.exhaust.observe(game.drive, seconds)
  game.emitExhaust(game.drive.vx, game.drive.vz, seconds)
  game.driver.render(game.drive, seconds)
  game.chase.follow(game.car.group.position, game.drive.heading, game.drive.vx, game.drive.vz, seconds, game.reducedMotion.matches)
  if (game.story) {
    game.story.home(seconds, home.duration - home.time)
    return
  }
  if (now.arrival && home.time >= home.duration + 1.25 && game.raceHud.resultsComplete) game.returnToMenu()
}

export function resetEffects(game: ArcadeSession) {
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

function prepareDeparture(game: ArcadeSession) {
  game.selectedGear = game.drive.gear
  game.lastPose = capturePose(game.drive)
  const staging = sampleCar(game.drive)
  game.departure = game.story?.leaveBay() ?? departure(game.drive, game.parked, !!game.online)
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
