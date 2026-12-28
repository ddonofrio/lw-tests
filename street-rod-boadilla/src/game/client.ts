import type { MapAssets } from './map-assets.ts'
import { ArcadeSession } from './arcade-session.ts'
import { mountShell, mountControls, bindOptions, setupRenderer, observeCanvas } from './client-shell.ts'
import {
  openMap,
  readCatalogue,
  loadCircuits,
  selectDefault,
  loadRoads,
  mountGarage,
  mountRoutes,
  defaultRoute,
  indexBollards,
  mountObstacles,
} from './arcade-world.ts'
import { mountStandings, refreshScores, applyProfile } from './arcade-standings.ts'
import {
  mountEffects,
  mountFailures,
  mountDriver,
  mountWalls,
  mountCrashes,
  mountDamage,
  mountFinale,
  mountSurfaceEffects,
} from './arcade-effects.ts'
import { connectParty, bindControls, bindShifter, bindTracks, bindAudio, bindVisibility, cameraTargets } from './arcade-controls.ts'
import { openMenu } from './arcade-menu.ts'
import { createSession } from './engine/session.ts'
import { capturePose } from './vehicle.ts'
import { createShiftJudge } from './shift-grade.ts'
import { raceScore } from './score.ts'
import { drivingClock } from './clock.ts'
import { createCrashDirector } from './crash-director.ts'

import './client.css'
import './garage.css'
import './track-picker.css'
import './driver-license.css'
import './race-hud.css'
import './score-show.css'
import './score-menu.css'
import './mode-select.css'
import './multiplayer-menu.css'
import './escape-menu.css'
import './pedal-hints.css'
import './frame-rate.css'

export async function mountGame(host: HTMLElement, assets: MapAssets, signal: AbortSignal): Promise<() => void> {
  const game = Object.assign(new ArcadeSession(), { host, assets, signal })
  Object.assign(game, mountShell(game))
  try {
    Object.assign(game, mountControls(game))
    bindOptions(game)
    Object.assign(game, setupRenderer(game))
    observeCanvas(game)
    Object.assign(game, await openMap(game))
    Object.assign(game, await readCatalogue(game))
    Object.assign(game, await loadCircuits(game))
    Object.assign(game, selectDefault(game))
    Object.assign(game, await loadRoads(game))
    Object.assign(game, mountGarage(game))
    Object.assign(game, mountStandings(game))
    refreshScores(game)
    applyProfile(game)
    Object.assign(game, mountEffects(game))
    Object.assign(game, mountFailures(game))
    Object.assign(game, mountRoutes(game))
    defaultRoute(game)
    Object.assign(game, indexBollards())
    Object.assign(game, mountObstacles(game))
    Object.assign(game, mountDriver(game))
    Object.assign(game, mountWalls(game))
    Object.assign(game, mountCrashes(game))
    Object.assign(game, mountDamage(game))
    Object.assign(game, mountFinale(game))
    Object.assign(game, mountSurfaceEffects(game))
    Object.assign(game, prepareSimulation(game))
    resetClocks(game)
    Object.assign(game, connectParty(game))
    Object.assign(game, bindControls(game))
    Object.assign(game, bindShifter(game))
    bindTracks(game)
    bindAudio(game)
    bindVisibility(game)
    Object.assign(game, cameraTargets())
    if (import.meta.env.DEV) await (await import('./lab-session.ts')).installLab(game)
    await prepareView(game)
    return await openMenu(game)
  } catch (error) {
    game.dispose()
    throw error
  }
}

export function prepareSimulation(game: ArcadeSession) {
  game.phase = 'menu'
  game.lastHeading = 0
  game.lastFacing = 0
  game.run = createSession(game.simulationWorld, 1)
  game.lastPose = capturePose(game.drive)
  game.selectedGear = game.drive.gear
  game.clutchHeld = false
  const shiftJudge = createShiftJudge()
  game.score = raceScore()
  game.eligible = true
  game.manual = true
  const simulation = drivingClock()
  // Slow motion and other angles on a crash that ends the race. The game takes fewer ticks for each real second.
  const director = createCrashDirector(game.surface, {
    get visible() {
      return game.starter.group.visible
    },
    position: game.starter.group.children[0].position,
  })
  return { shiftJudge, simulation, director }
}

function resetClocks(game: ArcadeSession) {
  game.timer = 0
  game.paused = false
  game.blurred = false
  game.orbitTime = 0
  game.pulloutTime = 0
  game.fadeTime = 0
  game.travelled = 0
  game.settling = 0
  game.finishSceneTime = 0
  game.reported = false
  game.cameraAngle = game.initialAngle
  game.pulloutAngle = game.initialAngle
  game.pulloutTurn = 0
  game.warmup = false
  game.stagedScene = false
  game.creating = false
  game.menuState = ''
}

async function prepareView(game: ArcadeSession) {
  game.orbit()
  if (import.meta.env.DEV) {
    const query = new URLSearchParams(location.search)
    if (query.has('photo')) {
      const { photographCharacter } = await import('./dev/character-photo.ts')
      game.active.throwIfAborted()
      photographCharacter(query, game.starter, game.camera, game.course.start.direction)
      game.phase = 'photo'
    }
  }
}
