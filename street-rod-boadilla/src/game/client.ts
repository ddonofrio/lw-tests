import type { GaragePlan } from './garage.ts'
import type { RacePlan } from './race-control.ts'
import type { MapAssets } from './map-assets.ts'
import { GameSession } from './client-session.ts'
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
} from './client-world.ts'
import { mountStandings, refreshScores, applyProfile } from './client-standings.ts'
import {
  mountEffects,
  mountFailures,
  mountDriver,
  mountWalls,
  mountCrashes,
  mountDamage,
  mountFinale,
  mountSurfaceEffects,
} from './client-effects.ts'
import { connectParty, bindControls, bindShifter, bindTracks, bindAudio, bindVisibility, cameraTargets } from './client-controls.ts'
import { openMenu } from './client-menu.ts'
import { createDrive } from './course.ts'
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
import './pedal-hints.css'
import './frame-rate.css'

export const returnSeconds = 0.28

export const orbitRadius = 5.5

export const orbitHeight = 1.65

export const chaseRadius = 6.15

export const chaseHeight = 2.6

export const raceMusicUrls = [
  new URL('../../game/assets/audio/magical-sound-shower-cover.mp3', import.meta.url).href,
  new URL('../../game/assets/audio/bad-times-cover.mp3', import.meta.url).href,
] as const

export const radioTitles = ['Magical Sound Shower', 'Bad Times', null] as const

export type Phase = 'menu' | 'party' | 'track' | 'garage' | 'pullout' | 'driving' | 'finish' | 'home' | 'returning' | 'photo'

export type Catalogue = { active: string; tracks: { id: string; name: string; difficulty: string; garage: GaragePlan; race: RacePlan }[] }

export function formatTime(seconds: number) {
  const total = Math.floor(seconds * 1000)
  const minutes = Math.floor(total / 60000)
  const remainder = String(Math.floor(total / 1000) % 60).padStart(2, '0')
  const millis = String(total % 1000).padStart(3, '0')
  return `${minutes}:${remainder}.${millis}`
}

export async function mountGame(host: HTMLElement, assets: MapAssets, signal: AbortSignal): Promise<() => void> {
  const game = Object.assign(new GameSession(), { host, assets, signal })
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

export function prepareSimulation(game: GameSession) {
  game.phase = 'menu'
  game.lastHeading = 0
  game.lastFacing = 0
  game.drive = createDrive(game.course, game.surface, 1, game.obstacles, game.terrain)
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

function resetClocks(game: GameSession) {
  game.timer = 0
  game.paused = false
  game.blurred = false
  game.orbitTime = 0
  game.pulloutTime = 0
  game.fadeTime = 0
  game.travelled = 0
  game.settling = 0
  game.finishSceneTime = 0
  game.homeTime = 0
  game.homeDistance = 0
  game.reported = false
  game.cameraAngle = game.initialAngle
  game.pulloutAngle = game.initialAngle
  game.pulloutTurn = 0
  game.warmup = false
  game.stagedScene = false
  game.creating = false
  game.menuState = ''
}

async function prepareView(game: GameSession) {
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
