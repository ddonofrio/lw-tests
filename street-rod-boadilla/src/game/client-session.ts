import type * as THREE from 'three'
import type { MapAssets } from './map-assets.ts'
import type { loadMap } from '../editor/map.ts'
import type { createGarage } from './garage.ts'
import type { drivingInstruments } from './instruments.ts'
import type { Phase, prepareSimulation } from './client.ts'
import type { createDrive, Gear } from './course.ts'
import type { capturePose, pullOut } from './vehicle.ts'
import type { raceScore } from './score.ts'
import type { raceControl, afterRace } from './race-control.ts'
import type { createTrackLimits } from './track-limits.ts'
import type { homeDrive } from './home-drive.ts'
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
} from './client-world.ts'
import { type mountStandings, refreshStandings, showTrackScores, personalizeCar } from './client-standings.ts'
import type {
  mountEffects,
  mountFailures,
  mountDriver,
  mountWalls,
  mountCrashes,
  mountDamage,
  mountFinale,
  mountSurfaceEffects,
} from './client-effects.ts'
import {
  type connectParty,
  type bindControls,
  type bindShifter,
  type cameraTargets,
  setPace,
  partyAction,
  receiveRoom,
} from './client-controls.ts'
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
} from './client-menu.ts'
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
  showReport,
  finishDrive,
  driveHome,
} from './client-race.ts'
import { emitExhaust, lightParticles, updateStarter, showCar, followCar, renderDrive, update, draw, render } from './client-frame.ts'

export class GameSession {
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
  entry!: GameSession['circuits'][number]['entry']
  track!: GameSession['circuits'][number]['track']
  plan!: GameSession['circuits'][number]['plan']
  competition!: GameSession['circuits'][number]['competition']
  course!: GameSession['circuits'][number]['course']
  trackButton!: GameSession['circuits'][number]['trackButton']
  parked!: GameSession['garage']['selected']['parked']
  pulloutRadius!: number
  pulloutHeight!: number
  browsing!: GameSession['entry']
  route!: GameSession['circuits'][number]['route']
  checkpointLight!: GameSession['circuits'][number]['checkpointLight']
  guide!: GameSession['circuits'][number]['guide']
  finishScene!: GameSession['circuits'][number]['finishScene']
  setLabTrack!: ((id: string) => void) | undefined
  phase!: Phase
  lastHeading!: number
  lastFacing!: number
  drive!: ReturnType<typeof createDrive>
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
  travelled!: number
  settling!: number
  finishSceneTime!: number
  race!: ReturnType<typeof raceControl>
  limits!: ReturnType<typeof createTrackLimits>
  ending!: ReturnType<typeof afterRace>
  home!: ReturnType<typeof homeDrive>
  homeTime!: number
  homeDistance!: number
  reported!: boolean
  cameraAngle!: number
  pulloutAngle!: number
  pulloutTurn!: number
  warmup!: boolean
  departure!: ReturnType<typeof pullOut> | undefined
  stagedScene!: boolean
  inspect!: (() => void) | undefined
  clearLab!: (() => void) | undefined
  labTick!: GameSession['tick'] | undefined
  labCoast!: (() => void) | undefined
  creating!: boolean
  menuState!: string
  online!: { room: Party; self: string; start: number; index: number; onGrid: boolean } | undefined
  rivals!: ReturnType<typeof raceRivals> | undefined
  lifecycle!: ReturnType<typeof mountShell>['lifecycle']
  root!: ReturnType<typeof mountShell>['root']
  abort!: ReturnType<typeof mountShell>['abort']
  canvas!: ReturnType<typeof mountControls>['canvas']
  modes!: ReturnType<typeof mountControls>['modes']
  compete!: ReturnType<typeof mountControls>['compete']
  warmUp!: ReturnType<typeof mountControls>['warmUp']
  options!: ReturnType<typeof mountControls>['options']
  tracks!: ReturnType<typeof mountControls>['tracks']
  template!: ReturnType<typeof mountControls>['template']
  hud!: ReturnType<typeof mountControls>['hud']
  countFrame!: ReturnType<typeof mountControls>['countFrame']
  dials!: ReturnType<typeof mountControls>['dials']
  fade!: ReturnType<typeof mountControls>['fade']
  active!: ReturnType<typeof mountControls>['active']
  pedals!: ReturnType<typeof mountControls>['pedals']
  sound!: ReturnType<typeof mountControls>['sound']
  music!: ReturnType<typeof mountControls>['music']
  volumes!: ReturnType<typeof mountControls>['volumes']
  musicVolumeSlider!: ReturnType<typeof mountControls>['musicVolumeSlider']
  modeSelect!: ReturnType<typeof mountControls>['modeSelect']
  reducedMotion!: ReturnType<typeof setupRenderer>['reducedMotion']
  view!: ReturnType<typeof setupRenderer>['view']
  camera!: ReturnType<typeof setupRenderer>['camera']
  map!: Awaited<ReturnType<typeof openMap>>['map']
  catalogue!: Awaited<ReturnType<typeof readCatalogue>>['catalogue']
  survey!: Awaited<ReturnType<typeof readCatalogue>>['survey']
  tiles!: Awaited<ReturnType<typeof readCatalogue>>['tiles']
  races!: Awaited<ReturnType<typeof loadCircuits>>['races']
  initial!: Awaited<ReturnType<typeof loadCircuits>>['initial']
  raceHud!: ReturnType<typeof selectDefault>['raceHud']
  road!: Awaited<ReturnType<typeof loadRoads>>['road']
  houses!: Awaited<ReturnType<typeof loadRoads>>['houses']
  upright!: Awaited<ReturnType<typeof loadRoads>>['upright']
  surface!: ReturnType<typeof mountGarage>['surface']
  garage!: ReturnType<typeof mountGarage>['garage']
  car!: ReturnType<typeof mountGarage>['car']
  initialAngle!: ReturnType<typeof mountGarage>['initialAngle']
  picker!: ReturnType<typeof mountGarage>['picker']
  pulloutAim!: ReturnType<typeof mountGarage>['pulloutAim']
  player!: ReturnType<typeof mountStandings>['player']
  showStandings!: ReturnType<typeof mountStandings>['showStandings']
  boardButtons!: ReturnType<typeof mountStandings>['boardButtons']
  obstacles!: ReturnType<typeof mountEffects>['obstacles']
  chase!: ReturnType<typeof mountEffects>['chase']
  starter!: ReturnType<typeof mountEffects>['starter']
  marks!: ReturnType<typeof mountEffects>['marks']
  particles!: ReturnType<typeof mountEffects>['particles']
  debris!: ReturnType<typeof mountEffects>['debris']
  oil!: ReturnType<typeof mountEffects>['oil']
  fire!: ReturnType<typeof mountEffects>['fire']
  exhaust!: ReturnType<typeof mountEffects>['exhaust']
  fireballs!: ReturnType<typeof mountEffects>['fireballs']
  decals!: ReturnType<typeof mountEffects>['decals']
  flash!: ReturnType<typeof mountEffects>['flash']
  effects!: ReturnType<typeof mountFailures>['effects']
  terrain!: ReturnType<typeof mountRoutes>['terrain']
  circuits!: ReturnType<typeof mountRoutes>['circuits']
  standing!: ReturnType<typeof indexBollards>['standing']
  faces!: ReturnType<typeof mountObstacles>['faces']
  pieces!: ReturnType<typeof mountObstacles>['pieces']
  posts!: ReturnType<typeof mountObstacles>['posts']
  models!: ReturnType<typeof mountObstacles>['models']
  scars!: ReturnType<typeof mountDriver>['scars']
  shadows!: ReturnType<typeof mountDriver>['shadows']
  driver!: ReturnType<typeof mountDriver>['driver']
  wallMarks!: ReturnType<typeof mountWalls>['wallMarks']
  skins!: ReturnType<typeof mountWalls>['skins']
  breakage!: ReturnType<typeof mountWalls>['breakage']
  breakOff!: ReturnType<typeof mountWalls>['breakOff']
  crashes!: ReturnType<typeof mountCrashes>['crashes']
  wounds!: ReturnType<typeof mountDamage>['wounds']
  finale!: ReturnType<typeof mountFinale>['finale']
  together!: ReturnType<typeof mountSurfaceEffects>['together']
  touches!: ReturnType<typeof mountSurfaceEffects>['touches']
  underfoot!: ReturnType<typeof mountSurfaceEffects>['underfoot']
  backward!: ReturnType<typeof mountSurfaceEffects>['backward']
  shiftJudge!: ReturnType<typeof prepareSimulation>['shiftJudge']
  simulation!: ReturnType<typeof prepareSimulation>['simulation']
  director!: ReturnType<typeof prepareSimulation>['director']
  partyMenu!: ReturnType<typeof connectParty>['partyMenu']
  connection!: ReturnType<typeof connectParty>['connection']
  controls!: ReturnType<typeof bindControls>['controls']
  shifter!: ReturnType<typeof bindShifter>['shifter']
  middle!: ReturnType<typeof cameraTargets>['middle']
  aloft!: ReturnType<typeof cameraTargets>['aloft']
  star!: ReturnType<typeof cameraTargets>['star']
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
