import { showReport } from './arcade-results.ts'
import type * as THREE from 'three'
import type { MapAssets } from './map-assets.ts'
import type { loadMap } from '../editor/map.ts'
import type { createGarage } from './garage.ts'
import type { drivingInstruments } from './instruments.ts'
import type { prepareSimulation } from './client.ts'
import type { Phase } from './arcade-settings.ts'
import type { Gear } from './course.ts'
import type { Session } from './engine/session.ts'
import type { capturePose } from './vehicle.ts'
import type { departure } from './engine/staging.ts'
import type { raceScore } from './score.ts'
import type { raceControl, afterRace } from './race-control.ts'
import type { createTrackLimits } from './track-limits.ts'
import type { automaticParking } from './engine/parking.ts'
import type { Party } from './multiplayer.ts'
import type { raceRivals } from './rivals.ts'
import { type mountShell, type mountControls, type setupRenderer, resize, trackCadence } from './client-shell.ts'
import {
  type openMap,
  type readCatalogue,
  type loadCircuits,
  type selectDefault,
  type loadRoads,
  type mountGarage,
  type mountRoutes,
  type indexBollards,
  type mountObstacles,
  addBollard,
} from './arcade-world.ts'
import { type mountStandings, refreshStandings, showTrackScores, personalizeCar } from './arcade-standings.ts'
import type {
  mountEffects,
  mountFailures,
  mountDriver,
  mountWalls,
  mountCrashes,
  mountDamage,
  mountFinale,
  mountSurfaceEffects,
} from './arcade-effects.ts'
import {
  type connectParty,
  type bindControls,
  type bindShifter,
  type cameraTargets,
  setPace,
  partyAction,
  receiveRoom,
} from './arcade-controls.ts'
import {
  dispose,
  updateVolume,
  showOptions,
  closeOptions,
  menuRadius,
  cameraPose,
  orbit,
  showModes,
  returnToMenu,
  driving,
  drivingReport,
  acceptsKeys,
  queueInput,
  closeRadio,
  chooseSolo,
  selectCircuit,
} from './arcade-menu.ts'
import {
  startRace,
  playSounds,
  retryAudio,
  stopDriving,
  pause,
  tick,
  observeFinish,
  observeCar,
  pump,
  startDriving,
  driveHud,
  finishDrive,
  driveHome,
} from './arcade-race.ts'
import { emitExhaust, lightParticles, updateStarter, showCar, followCar, renderDrive, update, draw, render } from './arcade-frame.ts'

export class ArcadeSession {
  get simulationWorld() {
    return { course: this.course, ground: this.surface, obstacles: this.obstacles, terrain: this.terrain }
  }

  host!: HTMLElement
  assets!: MapAssets
  signal!: AbortSignal
  renderer!: THREE.WebGLRenderer | undefined
  world!: Awaited<ReturnType<typeof loadMap>> | undefined
  fleet!: ReturnType<typeof createGarage> | undefined
  frame!: number
  disposed!: boolean
  updateInstruments!: ReturnType<typeof drivingInstruments>
  radioOpen!: boolean
  shiftSensitivity!: number
  optionsOrigin!: 'main' | 'arcade' | 'tracks' | 'canvas'
  resolution!: number
  samplingTime!: number
  frames!: number
  ready!: boolean
  contextLost!: boolean
  entry!: ArcadeSession['circuits'][number]['entry']
  track!: ArcadeSession['circuits'][number]['track']
  plan!: ArcadeSession['circuits'][number]['plan']
  competition!: ArcadeSession['circuits'][number]['competition']
  course!: ArcadeSession['circuits'][number]['course']
  trackButton!: ArcadeSession['circuits'][number]['trackButton']
  parked!: ArcadeSession['garage']['selected']['parked']
  pulloutRadius!: number
  pulloutHeight!: number
  browsing!: ArcadeSession['entry']
  route!: ArcadeSession['circuits'][number]['route']
  checkpointLight!: ArcadeSession['circuits'][number]['checkpointLight']
  guide!: ArcadeSession['circuits'][number]['guide']
  finishScene!: ArcadeSession['circuits'][number]['finishScene']
  setLabTrack!: ((id: string) => void) | undefined
  phase!: Phase
  story?: import('./story/director.ts').Director
  lastHeading!: number
  lastFacing!: number
  run!: Session
  get drive() {
    return this.run.drive
  }
  lastPose!: ReturnType<typeof capturePose>
  selectedGear!: Gear
  clutchHeld!: boolean
  score!: ReturnType<typeof raceScore>
  eligible!: boolean
  manual!: boolean
  previous!: number | undefined
  timer!: number
  paused!: boolean
  blurred!: boolean
  orbitTime!: number
  pulloutTime!: number
  fadeTime!: number
  returnToMain = false
  travelled!: number
  settling!: number
  finishSceneTime!: number
  race!: ReturnType<typeof raceControl>
  limits!: ReturnType<typeof createTrackLimits>
  ending!: ReturnType<typeof afterRace>
  home?: ReturnType<typeof automaticParking>
  reported!: boolean
  cameraAngle!: number
  pulloutAngle!: number
  pulloutTurn!: number
  warmup!: boolean
  departure!: ReturnType<typeof departure> | undefined
  stagedScene!: boolean
  inspect!: (() => void) | undefined
  clearLab!: (() => void) | undefined
  labTick!: ArcadeSession['tick'] | undefined
  labCoast!: (() => void) | undefined
  creating!: boolean
  menuState!: string
  online!:
    { room: Party; self: string; start: number; index: number; onGrid: boolean; restartVersion: number; lastVote?: string } | undefined
  rivals!: ReturnType<typeof raceRivals> | undefined
  // The client installs these groups in dependency order.
  declare lifecycle: ReturnType<typeof mountShell>['lifecycle']
  declare root: ReturnType<typeof mountShell>['root']
  declare abort: ReturnType<typeof mountShell>['abort']
  declare canvas: ReturnType<typeof mountControls>['canvas']
  declare modes: ReturnType<typeof mountControls>['modes']
  declare compete: ReturnType<typeof mountControls>['compete']
  declare warmUp: ReturnType<typeof mountControls>['warmUp']
  declare options: ReturnType<typeof mountControls>['options']
  declare tracks: ReturnType<typeof mountControls>['tracks']
  declare template: ReturnType<typeof mountControls>['template']
  declare hud: ReturnType<typeof mountControls>['hud']
  declare countFrame: ReturnType<typeof mountControls>['countFrame']
  declare dials: ReturnType<typeof mountControls>['dials']
  declare fade: ReturnType<typeof mountControls>['fade']
  declare active: ReturnType<typeof mountControls>['active']
  declare pedals: ReturnType<typeof mountControls>['pedals']
  declare sound: ReturnType<typeof mountControls>['sound']
  declare music: ReturnType<typeof mountControls>['music']
  declare volumes: ReturnType<typeof mountControls>['volumes']
  declare musicVolumeSlider: ReturnType<typeof mountControls>['musicVolumeSlider']
  declare modeSelect: ReturnType<typeof mountControls>['modeSelect']
  declare reducedMotion: ReturnType<typeof setupRenderer>['reducedMotion']
  declare view: ReturnType<typeof setupRenderer>['view']
  declare camera: ReturnType<typeof setupRenderer>['camera']
  declare map: Awaited<ReturnType<typeof openMap>>['map']
  declare catalogue: Awaited<ReturnType<typeof readCatalogue>>['catalogue']
  declare survey: Awaited<ReturnType<typeof readCatalogue>>['survey']
  declare tiles: Awaited<ReturnType<typeof readCatalogue>>['tiles']
  declare races: Awaited<ReturnType<typeof loadCircuits>>['races']
  declare initial: Awaited<ReturnType<typeof loadCircuits>>['initial']
  declare raceHud: ReturnType<typeof selectDefault>['raceHud']
  declare road: Awaited<ReturnType<typeof loadRoads>>['road']
  declare houses: Awaited<ReturnType<typeof loadRoads>>['houses']
  declare upright: Awaited<ReturnType<typeof loadRoads>>['upright']
  declare surface: ReturnType<typeof mountGarage>['surface']
  declare garage: ReturnType<typeof mountGarage>['garage']
  declare car: ReturnType<typeof mountGarage>['car']
  declare initialAngle: ReturnType<typeof mountGarage>['initialAngle']
  declare picker: ReturnType<typeof mountGarage>['picker']
  declare pulloutAim: ReturnType<typeof mountGarage>['pulloutAim']
  declare player: ReturnType<typeof mountStandings>['player']
  declare showStandings: ReturnType<typeof mountStandings>['showStandings']
  declare boardButtons: ReturnType<typeof mountStandings>['boardButtons']
  declare obstacles: ReturnType<typeof mountEffects>['obstacles']
  declare chase: ReturnType<typeof mountEffects>['chase']
  declare starter: ReturnType<typeof mountEffects>['starter']
  declare marks: ReturnType<typeof mountEffects>['marks']
  declare particles: ReturnType<typeof mountEffects>['particles']
  declare debris: ReturnType<typeof mountEffects>['debris']
  declare oil: ReturnType<typeof mountEffects>['oil']
  declare fire: ReturnType<typeof mountEffects>['fire']
  declare exhaust: ReturnType<typeof mountEffects>['exhaust']
  declare fireballs: ReturnType<typeof mountEffects>['fireballs']
  declare decals: ReturnType<typeof mountEffects>['decals']
  declare flash: ReturnType<typeof mountEffects>['flash']
  declare effects: ReturnType<typeof mountFailures>['effects']
  declare terrain: ReturnType<typeof mountRoutes>['terrain']
  declare circuits: ReturnType<typeof mountRoutes>['circuits']
  declare standing: ReturnType<typeof indexBollards>['standing']
  declare faces: ReturnType<typeof mountObstacles>['faces']
  declare pieces: ReturnType<typeof mountObstacles>['pieces']
  declare posts: ReturnType<typeof mountObstacles>['posts']
  declare models: ReturnType<typeof mountObstacles>['models']
  declare scars: ReturnType<typeof mountDriver>['scars']
  declare shadows: ReturnType<typeof mountDriver>['shadows']
  declare driver: ReturnType<typeof mountDriver>['driver']
  declare wallMarks: ReturnType<typeof mountWalls>['wallMarks']
  declare skins: ReturnType<typeof mountWalls>['skins']
  declare breakage: ReturnType<typeof mountWalls>['breakage']
  declare breakOff: ReturnType<typeof mountWalls>['breakOff']
  declare crashes: ReturnType<typeof mountCrashes>['crashes']
  declare wounds: ReturnType<typeof mountDamage>['wounds']
  declare finale: ReturnType<typeof mountFinale>['finale']
  declare together: ReturnType<typeof mountSurfaceEffects>['together']
  declare touches: ReturnType<typeof mountSurfaceEffects>['touches']
  declare underfoot: ReturnType<typeof mountSurfaceEffects>['underfoot']
  declare backward: ReturnType<typeof mountSurfaceEffects>['backward']
  declare shiftJudge: ReturnType<typeof prepareSimulation>['shiftJudge']
  declare simulation: ReturnType<typeof prepareSimulation>['simulation']
  declare director: ReturnType<typeof prepareSimulation>['director']
  declare partyMenu: ReturnType<typeof connectParty>['partyMenu']
  declare connection: ReturnType<typeof connectParty>['connection']
  declare controls: ReturnType<typeof bindControls>['controls']
  declare shifter: ReturnType<typeof bindShifter>['shifter']
  declare middle: ReturnType<typeof cameraTargets>['middle']
  declare aloft: ReturnType<typeof cameraTargets>['aloft']
  declare star: ReturnType<typeof cameraTargets>['star']

  dispose = dispose.bind(null, this)
  updateVolume = updateVolume.bind(null, this)
  showOptions = showOptions.bind(null, this)
  closeOptions = closeOptions.bind(null, this)
  resize = resize.bind(null, this)
  trackCadence = trackCadence.bind(null, this)
  refreshStandings = refreshStandings.bind(null, this)
  showTrackScores = showTrackScores.bind(null, this)
  personalizeCar = personalizeCar.bind(null, this)
  addBollard = addBollard.bind(null, this)
  setPace = setPace.bind(null, this)
  partyAction = partyAction.bind(null, this)
  receiveRoom = receiveRoom.bind(null, this)
  menuRadius = menuRadius.bind(null, this)
  cameraPose = cameraPose.bind(null, this)
  orbit = orbit.bind(null, this)
  showModes = showModes.bind(null, this)
  returnToMenu = returnToMenu.bind(null, this)
  driving = driving.bind(null, this)
  drivingReport = drivingReport.bind(null, this)
  acceptsKeys = acceptsKeys.bind(null, this)
  queueInput = queueInput.bind(null, this)
  closeRadio = closeRadio.bind(null, this)
  chooseSolo = chooseSolo.bind(null, this)
  selectCircuit = selectCircuit.bind(null, this)
  startRace = startRace.bind(null, this)
  playSounds = playSounds.bind(null, this)
  retryAudio = retryAudio.bind(null, this)
  stopDriving = stopDriving.bind(null, this)
  pause = pause.bind(null, this)
  tick = tick.bind(null, this)
  observeFinish = observeFinish.bind(null, this)
  observeCar = observeCar.bind(null, this)
  pump = pump.bind(null, this)
  startDriving = startDriving.bind(null, this)
  driveHud = driveHud.bind(null, this)
  emitExhaust = emitExhaust.bind(null, this)
  lightParticles = lightParticles.bind(null, this)
  updateStarter = updateStarter.bind(null, this)
  showCar = showCar.bind(null, this)
  followCar = followCar.bind(null, this)
  renderDrive = renderDrive.bind(null, this)
  showReport = showReport.bind(null, this)
  finishDrive = finishDrive.bind(null, this)
  driveHome = driveHome.bind(null, this)
  update = update.bind(null, this)
  draw = draw.bind(null, this)
  render = render.bind(null, this)
}
