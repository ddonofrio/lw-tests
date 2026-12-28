import * as THREE from 'three'
import type { ArcadeSession } from './arcade-session.ts'
import { showDriverLicense } from './driver-license.ts'
import { orbitRadius, orbitHeight } from './arcade-settings.ts'
import type { TrackPoint } from '../track.ts'
import { canDriveReport } from './controls.ts'
import type { DriveInput } from './course.ts'
import { showEscapeMenu } from './escape-menu.ts'

export async function openMenu(game: ArcadeSession) {
  game.map.update(game.camera.position.x, game.camera.position.y, game.camera.position.z)
  // The first map update aims the sun.
  game.lightParticles()
  await game.map.whenReady(650)
  game.active.throwIfAborted()
  game.draw()
  game.ready = true
  if (game.phase !== 'photo') {
    if (game.player.profile) game.modeSelect.show()
    else
      showDriverLicense(game.root, game.active, (nickname, plate) => {
        game.personalizeCar(game.player.register(nickname, plate).plate)
        game.modeSelect.show()
      })
  }
  game.frame = requestAnimationFrame(game.render)
  return () => game.dispose()
}

export function dispose(game: ArcadeSession, reason?: unknown) {
  if (game.disposed) return
  game.disposed = true
  game.lifecycle.abort(reason)
  game.signal.removeEventListener('abort', game.abort)
  cancelAnimationFrame(game.frame)
  game.story?.dispose()
  game.fleet?.dispose()
  game.world?.dispose()
  game.renderer?.dispose()
  game.root.remove()
}

export function updateVolume(game: ArcadeSession, slider: HTMLInputElement) {
  const key = slider.dataset.volume as keyof typeof game.volumes
  game.volumes[key] = Number(slider.value) / 100
  slider.nextElementSibling!.textContent = `${slider.value}%`
  if (key !== 'music') game.sound.setVolume(game.volumes.master * game.volumes.effects)
  if (key !== 'effects') game.music.setVolume(game.volumes.master * game.volumes.music)
}

export function showOptions(game: ArcadeSession, section = 'sound') {
  game.closeRadio()
  if (game.options.hidden) {
    game.optionsOrigin = game.modeSelect.visible ? 'main' : !game.modes.hidden ? 'arcade' : !game.tracks.hidden ? 'tracks' : 'canvas'
    game.modeSelect.hide()
    game.modes.hidden = true
    game.tracks.hidden = true
  }
  game.options.hidden = false
  for (const tab of game.options.querySelectorAll<HTMLButtonElement>('[data-section]')) {
    const selected = tab.dataset.section === section
    tab.setAttribute('aria-pressed', String(selected))
    game.options.querySelector<HTMLElement>(`[data-panel="${tab.dataset.section}"]`)!.hidden = !selected
  }
  game.options.querySelector<HTMLButtonElement>(`[data-section="${section}"]`)?.focus({ preventScroll: true })
}

export function closeOptions(game: ArcadeSession) {
  game.options.hidden = true
  if (game.optionsOrigin === 'main') game.modeSelect.show()
  else if (game.optionsOrigin === 'arcade') {
    game.modes.hidden = false
    game.showTrackScores(game.browsing)
    game.compete.focus({ preventScroll: true })
  } else if (game.optionsOrigin === 'tracks') {
    game.tracks.hidden = false
    game.trackButton.focus({ preventScroll: true })
  } else game.canvas.focus({ preventScroll: true })
}

export function menuRadius(game: ArcadeSession) {
  return orbitRadius * Math.max(1, 0.7 / game.camera.aspect)
}

export function cameraPose(
  game: ArcadeSession,
  position: THREE.Vector3,
  angle: number,
  radius: number,
  elevation: number,
  ahead: number,
  forward: TrackPoint,
  seconds: number,
) {
  const x = position.x + Math.cos(angle) * radius
  const z = position.z + Math.sin(angle) * radius
  const floor = game.surface(x, z) + 0.85
  const y = Math.max(floor, position.y + elevation)
  const cameraY = seconds > 0 ? Math.max(floor, THREE.MathUtils.damp(game.camera.position.y, y, 11, seconds)) : y
  game.camera.position.set(x, cameraY, z)
  game.camera.lookAt(position.x + forward[0] * ahead, position.y + 0.87, position.z + forward[1] * ahead)
}

export function orbit(game: ArcadeSession) {
  game.cameraAngle = game.initialAngle + game.orbitTime * 0.17
  game.cameraPose(game.parked.position, game.cameraAngle, game.menuRadius(), orbitHeight, 0, [0, 0], 0)
}

export function showModes(game: ArcadeSession, focus = false) {
  game.phase = 'menu'
  game.warmup = false
  game.tracks.hidden = true
  game.options.hidden = true
  game.modes.hidden = false
  game.showTrackScores(game.entry)
  if (focus) game.compete.focus({ preventScroll: true })
}

export function returnToMenu(game: ArcadeSession, main = false) {
  game.returnToMain = main
  game.root.querySelector<HTMLDialogElement>('.srb-escape-menu[open]')?.close()
  game.root.querySelector('.srb-restart-vote')?.remove()
  if (game.online) {
    game.connection.command('leave')
    game.rivals?.dispose()
    game.rivals = game.online = undefined
    game.partyMenu.update({ self: '', rooms: [] })
    game.menuState = ''
  }
  game.phase = 'returning'
  game.finishScene.group.visible = false
  game.pedals.hide()
  game.closeRadio()
  game.stopDriving()
  game.music.stop()
  game.controls.clear()
  game.hud.hidden = true
  game.raceHud.hide()
  game.fade.classList.add('srb-game-dark')
  game.fadeTime = 0
}

export function driving(game: ArcadeSession) {
  return !game.paused && game.phase === 'driving' && !game.race.result
}

export function drivingReport(game: ArcadeSession) {
  return !game.paused && game.phase === 'finish' && canDriveReport(game.race.result?.outcome, game.reported)
}

export function acceptsKeys(game: ArcadeSession) {
  if (game.root.querySelector('.srb-escape-menu[open]')) return false
  return (!game.story && !game.paused && game.phase === 'pullout') || game.driving() || game.drivingReport()
}

export function queueInput(game: ArcadeSession, input: DriveInput) {
  if (game.driving()) game.simulation.queue(performance.now(), { ...input, clutch: game.clutchHeld })
}

export function closeRadio(game: ArcadeSession) {
  if (!game.radioOpen) return
  game.radioOpen = false
  game.raceHud.clearRadio()
}

export function chooseSolo(game: ArcadeSession, event: Event) {
  if (game.phase !== 'menu') return
  game.warmup = event.currentTarget === game.warmUp
  game.phase = 'track'
  game.modes.hidden = true
  game.tracks.hidden = false
  game.trackButton.focus({ preventScroll: true })
}

export function selectCircuit(game: ArcadeSession, circuit: ArcadeSession['circuits'][number]) {
  if (game.entry !== circuit.entry) {
    game.checkpointLight.group.visible = false
    game.guide.update(undefined)
    ;({
      entry: game.entry,
      track: game.track,
      plan: game.plan,
      competition: game.competition,
      course: game.course,
      trackButton: game.trackButton,
      route: game.route,
      checkpointLight: game.checkpointLight,
      guide: game.guide,
      finishScene: game.finishScene,
    } = circuit)
    game.checkpointLight.group.visible = true
    game.raceHud.setTrack(game.competition)
    game.setLabTrack?.(game.entry.id)
  }
}

export function escapeMenu(game: ArcadeSession) {
  const pauseMenu = game.root.querySelector<HTMLDialogElement>('.srb-escape-menu[open]')
  if (pauseMenu) return pauseMenu.requestClose()
  if (game.story && game.phase !== 'returning') {
    if (game.story.subtitles.visible) return game.story.skipConversation()
    return showEscapeMenu(game)
  }
  if (!game.options.hidden) return game.closeOptions()
  if ((game.phase === 'menu' && !game.modes.hidden) || ['garage', 'party', 'track'].includes(game.phase))
    return showEscapeMenu(game, () => previousScreen(game))
  if (['pullout', 'driving', 'finish', 'home'].includes(game.phase)) showEscapeMenu(game)
}

function previousScreen(game: ArcadeSession) {
  if (game.phase === 'garage') {
    game.picker.close()
    game.phase = 'track'
    game.tracks.hidden = false
    game.trackButton.focus({ preventScroll: true })
  } else if (game.phase === 'menu' && !game.modes.hidden) {
    game.modes.hidden = true
    game.modeSelect.show()
  } else if (game.phase === 'party') game.partyMenu.back()
  else if (game.phase === 'track' && game.creating) {
    game.creating = false
    game.tracks.hidden = true
    game.phase = 'party'
    game.partyMenu.open()
  } else if (game.phase === 'track') game.showModes(true)
}
