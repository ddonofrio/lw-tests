import * as THREE from 'three'
import type { ArcadeSession } from './arcade-session.ts'
import { type Act, signalSeconds } from './starter.ts'
import { pulloutSeconds } from './multiplayer.ts'
import { tickSeconds } from './clock.ts'
import { centre as centreHeight } from './chassis.ts'
import { returnSeconds, chaseRadius, chaseHeight } from './arcade-settings.ts'
import { resetEffects } from './arcade-race.ts'
import { recoveryVisible } from './recovery.ts'
import { afterRace } from './race-control.ts'
import type { pullOut } from './engine/staging.ts'

export function emitExhaust(game: ArcadeSession, vx: number, vz: number, seconds: number) {
  const { outlets } = game.car
  outlets.forEach((outlet, i) => game.car.tailpipe(i, outlet, game.backward))
  game.exhaust.emit(outlets, game.backward, vx, vz, seconds, game.reducedMotion.matches)
}

export function lightParticles(game: ArcadeSession) {
  const { children } = game.map.scene
  const sun = children.find(child => child instanceof THREE.DirectionalLight)
  const sky = children.find(child => child instanceof THREE.HemisphereLight)
  if (!sun || !sky) return
  game.particles.setLighting(
    sun.position.clone().sub(sun.target.position),
    sun.color.clone().multiplyScalar(sun.intensity),
    sky.color.clone().multiplyScalar(sky.intensity),
  )
}

export function updateStarter(game: ArcadeSession, seconds: number) {
  if (game.story && game.story.starter(seconds)) return
  // She is not there until the player has chosen a track.
  let act: Act = {
    name: game.phase === 'menu' || game.phase === 'party' || game.phase === 'track' || game.phase === 'garage' ? 'away' : 'wait',
  }
  if (game.phase === 'home' || (game.phase === 'returning' && (game.home?.time ?? 0) > 0)) act = { name: 'home' }
  else if (game.phase === 'pullout' && !game.story) act = { name: 'greet', progress: Math.min(1, game.pulloutTime / pulloutSeconds) }
  else if (game.phase === 'driving') act = { name: 'start', time: game.drive.activeTime + game.simulation.fraction * tickSeconds }
  game.starter.update(act, seconds, game.car.group.visible ? game.car.group.position : game.camera.position, game.camera.position)
}

export function showCar(game: ArcadeSession, fraction: number) {
  const facing = game.car.render(game.lastPose, game.drive, fraction, game.reducedMotion.matches)
  // Off its wheels the car may point anywhere. The eye stays on its way.
  if (!game.drive.flight.flying) game.lastHeading = game.lastFacing = facing
  // A car that a wall stops shows its flank while its tail is up.
  else if (game.drive.flight.rears) game.lastHeading = game.lastFacing + (game.drive.contactCount % 2 ? 1.1 : -1.1)
  else if (game.drive.speed > 2) game.lastHeading = Math.atan2(game.drive.vz, game.drive.vx)
}

export function followCar(game: ArcadeSession, seconds: number, directed: number, real: number) {
  const visualCentre = centreHeight * game.car.group.scale.y
  game.middle.set(0, visualCentre, 0).applyQuaternion(game.car.group.quaternion)
  Object.assign(game.aloft, {
    flying: game.drive.flight.flying,
    x: game.middle.x,
    y: game.middle.y - visualCentre,
    z: game.middle.z,
    altitude: game.drive.flight.altitude,
  })
  game.chase.follow(
    game.car.group.position,
    game.lastHeading,
    game.drive.vx,
    game.drive.vz,
    seconds,
    game.reducedMotion.matches,
    directed,
    game.aloft,
  )
  game.star.centre.addVectors(game.car.group.position, game.middle)
  game.star.nose.set(0, 0, -1).applyQuaternion(game.car.group.quaternion)
  game.director.film(
    game.camera,
    game.drive,
    game.star,
    game.chase.jolt,
    real,
    game.reducedMotion.matches,
    game.together.cast ?? game.driver.cast,
  )
}

export function renderDrive(game: ArcadeSession, seconds: number, shaking: number, real: number, fraction: number) {
  game.effects.render(game.drive, seconds, game.reducedMotion.matches)
  game.crashes.render(game.drive, seconds, fraction)
  game.wounds.render(game.drive, seconds)
  game.finale.render(game.drive, seconds)
  game.together.render(game.drive, seconds)
  game.touches.render(game.drive, seconds)
  game.driver.render(game.drive, seconds)
  game.underfoot.render(game.drive, seconds)
  game.followCar(seconds, shaking, real)
}

export function update(game: ArcadeSession, seconds: number, visibleSeconds: number) {
  // Whatever happens on the road keeps the time of the game. The camera shakes on in slow motion, less briskly.
  if (game.phase === 'cinematic') return game.story?.update(seconds)
  let shaking = seconds
  const real = seconds
  if (game.reported && (game.phase === 'home' || game.phase === 'finish')) {
    const cue = game.raceHud.advanceResults(real)
    if (cue) game.sound.tally(cue)
  }
  if (game.phase === 'driving' || game.phase === 'finish') {
    const rate = game.online && game.phase === 'driving' ? 1 : game.director.pace(game.drive, seconds, game.reducedMotion.matches)
    game.setPace(rate)
    shaking = seconds * (0.4 + 0.6 * rate)
    seconds *= rate
  }
  if (game.phase === 'pullout' || game.phase === 'driving' || game.phase === 'finish' || game.phase === 'home')
    game.particles.advance(seconds)
  if (game.phase === 'finish' || game.phase === 'home') game.finishSceneTime += seconds
  if (game.phase === 'finish') return game.finishDrive(seconds, shaking, real)
  if (game.phase === 'home') return game.driveHome(seconds)
  if (game.phase === 'returning') return returnFrame(game, visibleSeconds)
  if (game.phase === 'pullout' && game.departure) return departureFrame(game, seconds, visibleSeconds, game.departure)
  if (game.phase === 'driving') return drivingFrame(game, seconds, shaking, real)
  menuFrame(game, seconds)
}

function returnFrame(game: ArcadeSession, visibleSeconds: number) {
  game.fadeTime += visibleSeconds
  if (game.fadeTime >= returnSeconds) {
    game.marks.clear()
    game.particles.clear()
    resetEffects(game)
    game.setPace(1)
    game.driver.group.visible = false
    game.garage.park()
    const story = game.story
    story?.dispose()
    game.story = undefined
    game.starter.reset()
    game.orbitTime = 0
    game.chase.start(0)
    game.orbit()
    game.fade.classList.remove('srb-game-dark')
    if (story || game.returnToMain) {
      game.phase = 'menu'
      game.modeSelect.show()
    } else game.showModes(true)
  }
  return
}

function menuFrame(game: ArcadeSession, seconds: number) {
  if (game.phase === 'party' && game.online && performance.now() >= game.online.start) {
    const bay = game.garage.bays.find(row => row.model === game.online!.room.players[game.online!.index].car)
    if (bay) void game.startRace(bay)
    return
  }
  if (game.phase === 'menu' || game.phase === 'party' || game.phase === 'track') {
    if (!game.player.profile) return
    game.orbitTime += seconds
    game.orbit()
    return
  }
  if (game.phase === 'garage') return game.picker.update(seconds)
}

function departureFrame(game: ArcadeSession, seconds: number, visibleSeconds: number, departure: NonNullable<ArcadeSession['departure']>) {
  game.pulloutTime = game.online
    ? Math.max(0, (performance.now() - game.online.start) / 1000)
    : game.pulloutTime + Math.min(0.65, visibleSeconds)
  const progress = Math.min(1, game.pulloutTime / (game.story ? 3.5 : pulloutSeconds))
  game.rivals?.draw(seconds, progress)
  const blend = progress ** 2 * (3 - 2 * progress)
  const now = departure.sample(progress)
  if (!game.story)
    game.raceHud.update({
      ...game.race.frame(),
      point: now.point,
      heading: Math.atan2(now.forward[1], now.forward[0]),
      countdown: signalSeconds + Math.ceil((1 - progress) * 2),
    })
  const distance = now.distance - game.travelled
  const speed = distance / Math.max(0.001, visibleSeconds)
  const throttle = progress === 1 ? 0 : Math.min(0.55, Math.abs(speed) / 12)
  const engine = { ...game.drive, speed: Math.abs(speed), throttle, rpm: 900 + 2300 * throttle }
  game.sound.update(engine)
  game.exhaust.observe(engine, visibleSeconds)
  game.car.move(now.point, now.forward, distance, now.steering)
  game.driver.render({ ...engine, steering: now.steering, forwardSpeed: speed }, seconds)
  game.emitExhaust(now.forward[0] * speed, now.forward[1] * speed, seconds)
  game.travelled = now.distance
  departureCamera(game, seconds, progress, blend, now)
  if (progress === 1) {
    if (game.story && game.story.chapter.beat !== 'drive') return game.story.grid()
    launch(game)
  }
  return
}

export function launch(game: ArcadeSession) {
  game.phase = 'driving'
  game.pedals.ready()
  game.chase.start(game.drive.heading)
  game.startDriving()
  game.hud.hidden = false
  game.driveHud()
}

function drivingFrame(game: ArcadeSession, seconds: number, shaking: number, real: number) {
  game.pump()
  if (game.paused) return
  game.showCar(game.race.result ? 1 : game.simulation.fraction)
  game.rivals?.draw(seconds, undefined, game.race.result ? 1 : game.simulation.fraction)
  game.car.group.visible = !!game.race.result || game.reducedMotion.matches || recoveryVisible(game.drive.collisionGrace)
  game.emitExhaust(game.drive.vx, game.drive.vz, seconds)
  game.renderDrive(seconds, shaking, real, game.simulation.fraction)
  if (game.race.result) {
    if (game.online) game.connection.finish(game.race.result)
    game.rivals?.dispose()
    game.rivals = undefined
    game.finishSceneTime = game.drive.activeTime
    game.phase = 'finish'
    game.pedals.hide()
    game.closeRadio()
    game.ending = afterRace(game.race.result.outcome)
    if (game.race.result.outcome === 'engine') game.selectedGear = game.drive.gear
    else game.controls.clear()
    game.shifter.clear()
    game.hud.hidden = true
    if (game.story) game.story.finish(game.race.result)
    else if (game.ending.playOut) game.raceHud.hide()
    else game.showReport()
    if (game.ending.quiet) game.sound.quietRoad()
  } else game.driveHud()
}

export function draw(game: ArcadeSession) {
  game.story?.portal.update(game.story.chapter)
  if (game.story?.interior) return game.view.render(game.story.interior, game.camera)
  const { x, y, z } = game.camera.position
  game.map.update(x, y, z)
  game.inspect?.()
  const onCourse = game.phase === 'driving' && !game.stagedScene && !game.race.result
  game.guide.update(onCourse ? game.limits.position : undefined, game.drive.point)
  game.checkpointLight.update(
    onCourse ? (game.story ? 'all' : game.drive.checkpoint) : undefined,
    performance.now() / 1000,
    game.reducedMotion.matches,
  )
  game.finishScene.group.visible =
    !game.stagedScene && (game.phase === 'pullout' || game.phase === 'driving' || game.phase === 'finish' || game.phase === 'home')
  if (game.finishScene.group.visible && game.phase !== 'pullout') {
    const time = game.phase === 'driving' ? game.drive.activeTime - (1 - game.simulation.fraction) * tickSeconds : game.finishSceneTime
    game.finishScene.update(time, game.car.group.position, game.reducedMotion.matches)
  }
  game.view.render(game.map.scene, game.camera)
}

export function render(game: ArcadeSession) {
  game.frame = requestAnimationFrame(game.render)
  if (!game.online && game.root.querySelector('.srb-escape-menu[open]')) {
    game.previous = undefined
    return
  }
  if (game.modeSelect.coversScene || document.hidden || game.contextLost || (game.blurred && !game.online)) {
    game.previous = undefined
    return
  }
  if (game.paused) {
    game.paused = false
    if (game.acceptsKeys() || game.phase === 'pullout' || game.phase === 'home' || game.phase === 'finish') game.playSounds()
    if (game.phase === 'finish' && game.ending.quiet) game.sound.quietRoad()
    if (game.driving()) game.startDriving()
  }
  const now = performance.now()
  const visibleSeconds = game.previous === undefined ? 0 : Math.max(0, (now - game.previous) / 1000)
  game.previous = now
  if (visibleSeconds > 0) {
    game.trackCadence(visibleSeconds)
    game.countFrame(visibleSeconds)
    game.update(Math.min(0.5, visibleSeconds), visibleSeconds)
    if (game.phase !== 'photo' && !game.paused) game.updateStarter(Math.min(0.1, visibleSeconds))
  }
  game.draw()
  if (!game.story && game.phase === 'finish' && !game.reported && game.ending.takeBrokenShift(game.drive)) game.raceHud.brokenShift()
}

function departureCamera(
  game: ArcadeSession,
  seconds: number,
  progress: number,
  blend: number,
  now: ReturnType<ReturnType<typeof pullOut>['sample']>,
) {
  game.cameraAngle = game.pulloutAngle + game.pulloutTurn * blend
  game.cameraPose(
    game.car.group.position,
    game.cameraAngle,
    THREE.MathUtils.lerp(game.pulloutRadius, chaseRadius, blend),
    THREE.MathUtils.lerp(game.pulloutHeight, chaseHeight, blend),
    2.9 * blend,
    now.forward,
    seconds,
  )
  if (blend < 1) {
    const aim = game.car.group.position.clone()
    aim.x += 2.9 * blend * now.forward[0]
    aim.y += 0.87
    aim.z += 2.9 * blend * now.forward[1]
    game.camera.lookAt(aim.lerp(game.pulloutAim, 1 - THREE.MathUtils.smoothstep(progress, 0, 0.45)))
  }
}
