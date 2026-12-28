import { Scene, Vector3 } from 'three'
import { createClaudia } from '../../characters/claudia.ts'
import { setCarRegistration } from '../../car-registration.ts'
import type { ArcadeSession } from '../arcade-session.ts'
import { armRace, beginDrive, clearActivity } from '../arcade-race.ts'
import { launch } from '../arcade-frame.ts'
import { createSession } from '../engine/session.ts'
import { automaticParking } from '../engine/parking.ts'
import { updateHomeDrive } from '../home-drive.ts'
import { sampleCar } from '../course.ts'
import { createDriver } from '../driver-show.ts'
import type { RaceResult } from '../race-control.ts'
import { Chapter, borrowed, lapRecord } from './chapter.ts'
import type { StorySave } from './save.ts'
import { readStorySave, writeStorySave } from './save.ts'
import { dialogue } from './dialogue.ts'
import { actor, costume, perform, v, yawTo, clamp } from './cast.ts'
import { hallway, university, disposeSet } from './sets.ts'
import { atWindow, hinge, pane, leaveBay } from './car.ts'
import { approach, favour, hotshot, lastShot } from './scenes.ts'
import { chapterSound } from './sound.ts'
import { doorway } from './doorway.ts'
import { prepareHatch, observeRoll, type History } from './condition.ts'
import { waitForCar, meeting, pamela, exitCar } from './meeting.ts'
import { props } from './props.ts'

export async function openStory(game: ArcadeSession, save?: StorySave) {
  if (game.phase !== 'menu' || game.online || !game.player.profile || game.story) return
  const profile = game.player.profile
  game.phase = 'cinematic'
  try {
    save ??= await readStorySave(profile)
    if (game.active.aborted || game.phase !== 'cinematic') return
    game.story = new Director(game, save, save?.slot ?? 1)
    game.story.resume()
    if (!game.story.subtitles.visible || !game.root.querySelector('.srb-dialogue button')) game.canvas.focus({ preventScroll: true })
  } catch (error) {
    if (game.active.aborted) return
    console.error('Could not open Story', error)
    if (game.story) {
      clearActivity(game)
      game.story.dispose()
    }
    game.story = undefined
    game.phase = 'menu'
    game.modeSelect.show()
    const message = document.createElement('p')
    message.className = 'srb-story-save-error'
    message.setAttribute('role', 'alert')
    message.textContent = 'Story save could not be loaded. Check the game server and try again.'
    game.root.append(message)
    setTimeout(() => message.remove(), 6000)
  }
}

export class Director {
  readonly chapter
  readonly audio
  readonly subtitles
  readonly previous
  readonly protagonist
  readonly dani = actor('Dani')
  readonly rulo = actor('Rulo')
  readonly claudia = createClaudia()
  readonly portal
  readonly gate
  readonly props = props()
  readonly hall = hallway()
  readonly route
  interior?: Scene = this.hall.scene
  readonly originalDoor
  door
  from = new Vector3()
  private history: History = { rolled: false, marks: [] }
  private pamelaStep = 0
  readonly game: ArcadeSession
  constructor(game: ArcadeSession, save?: StorySave, slot = 1) {
    this.game = game
    const { player, garage, map, car, circuits, entry, driver, shadows, surface, camera, particles, sound } = game
    const { run, race, score, limits, ending, lastPose, eligible, reported, warmup } = game
    this.previous = {
      driver,
      bay: garage.selected,
      circuit: circuits.find(c => c.entry === entry)!,
      arcade: { run, race, score, limits, ending, lastPose, eligible, reported, warmup },
    }
    this.chapter = new Chapter(
      player.profile!.id,
      state => {
        void writeStorySave(player.profile!, state, slot).catch(() => this.saveError())
      },
      save?.state,
    )
    this.subtitles = dialogue(game.root, player.profile!.nickname, this.chapter)
    game.selectCircuit(circuits.find(c => c.entry.id === 'track-1-v1-draft')!)
    garage.choose(garage.bays.find(b => b.model === borrowed.model)!)
    game.parked = garage.selected.parked
    for (const bay of garage.bays) bay.vehicle.group.visible = bay === garage.selected
    setCarRegistration(car.group, borrowed.plate)
    game.driver = createDriver({
      car,
      scene: map.scene,
      ground: surface,
      view: camera.position,
      kerbs: map.kerbs,
      particles,
      shadows,
      sound,
      costume: costume('protagonist'),
    })
    this.protagonist = actor('protagonist', game.driver.body)
    this.audio = this.sound()
    this.gate = university(surface)
    map.scene.add(this.gate, this.claudia.group, this.rulo.group, this.rulo.shadow)
    this.portal = doorway(game, this.hall.scene, this.gate)
    this.route = approach(this)
    this.originalDoor = this.door = hinge(game)
    this.cast(this.hall.scene)
    game.warmup = false
    game.starter.group.visible = false
  }

  private sound() {
    const ctx = this.game.sound.unlock(true)
    if (!ctx) return
    const audio = chapterSound(ctx, this.chapter, this.game.volumes)
    this.dani.step = this.rulo.step = () => audio.step(-1)
    this.protagonist.step = () => audio.step(1)
    return audio
  }

  point = (x: number, y: number, z: number) => this.game.parked.localToWorld(v(x, y, z))
  floor = (x: number, z: number) => {
    const at = this.point(x, 0, z)
    return at.setY(this.game.surface(at.x, at.z))
  }

  private cast(scene: Scene) {
    for (const { group, shadow } of [this.protagonist, this.dani]) scene.add(group, shadow)
    scene.add(this.props.cash)
    if (scene === this.game.map.scene) {
      scene.add(this.props.keys, this.props.loan, this.props.blood)
      this.interior = undefined
    }
  }

  resume() {
    const { game, chapter } = this
    const { beat } = chapter
    if (['departure', 'window', 'answer', 'reaction', 'drive', 'return', 'outside', 'meeting', 'end'].includes(beat)) {
      if (this.interior) this.cast(game.map.scene)
      this.claudia.group.visible = false
      this.protagonist.shadow.visible = false
      perform(this.rulo, this.floor(1.61, 2.18), yawTo(this.floor(1.61, 2.18), game.parked.position), 0, {})
      this.from.copy(this.floor(-3.65, -0.25))
      perform(this.dani, this.from, 0, 0, {})
      if (beat === 'outside' || beat === 'meeting' || beat === 'end') {
        if (beat !== 'end') {
          game.run = createSession(game.simulationWorld, 1, borrowed.model)
          game.garage.park()
          this.history = prepareHatch(game, chapter.state.lap)
          this.door = hinge(game)
          this.starter(0)
        }
      } else if (beat !== 'departure') {
        this.depart()
        if (beat === 'return') return this.resumeReturn()
        const { point, forward } = sampleCar(game.drive)
        game.car.move(point, forward, 0, 0)
        game.phase = 'cinematic'
        if (beat !== 'drive') pane(game, true)
      }
    }
    this.update(0)
  }

  private depart() {
    const { game } = this
    this.door(0)
    this.protagonist.shadow.visible = false
    this.lens()
    game.pulloutAim.copy(this.point(0, 0.9, 0))
    beginDrive(game, game.garage.selected, true)
    this.history = prepareHatch(game, this.chapter.state.lap ?? this.chapter.state.retryCar)
  }

  private resumeReturn() {
    const { game, chapter } = this
    const lap = chapter.state.lap!
    const { point, direction } = game.track.finish
    updateHomeDrive(game.drive, { point, forward: direction, speed: 0, steering: 0, distance: 0 })
    game.drive.finishSpeed = 0
    game.home = automaticParking(game.track, game.entry.id, game.drive, game.parked, lap)
    game.phase = 'home'
    game.finishSceneTime = lap.elapsed
    game.chase.start(game.drive.heading)
    this.subtitles.update()
    this.audio?.update()
    game.driveHome(0)
  }

  observe() {
    observeRoll(this.history, this.game.drive)
  }

  update(seconds: number) {
    const { chapter, subtitles, game, props } = this
    const before = chapter.beat
    chapter.advance(seconds)
    this.audio?.update()
    props.keys.visible = props.cash.visible = props.loan.visible = false
    subtitles.update()
    switch (chapter.beat) {
      case 'lot':
        if (this.interior) this.cast(game.map.scene)
        hotshot(this)
        break
      case 'departure':
        this.depart()
        break
      case 'window':
      case 'answer':
      case 'reaction':
        atWindow(game, this.dani, chapter, this.from)
        break
      case 'drive':
        if (before === 'meeting') return this.retry()
        this.start()
        break
      case 'outside':
        lastShot(this, chapter.time)
        exitCar(this)
        break
      case 'meeting':
        meeting(this)
        break
      case 'end':
        if (game.fade.style.opacity !== '1') this.fade(1)
        break
      default:
        this.hall.update(chapter.age)
        favour(this)
    }
  }

  fade(opacity: number) {
    const { style } = this.game.fade
    style.transition = 'none'
    style.background = 'black'
    style.zIndex = '5'
    style.opacity = String(opacity)
  }

  private retry() {
    const { game } = this
    game.marks.clear()
    game.particles.clear()
    this.depart()
    this.dani.group.visible = this.dani.shadow.visible = false
    armRace(game, true)
  }

  skipConversation() {
    const atWindow = this.chapter.beat === 'window'
    const next = this.chapter.skipConversation()
    if (!next) return
    if (next === 'answer' && !atWindow) this.resume()
    else this.update(0)
  }

  restart() {
    if (this.chapter.beat === 'departure') this.depart()
    else {
      this.chapter.restartRace()
      this.resume()
    }
  }

  private saveError() {
    const message = document.createElement('p')
    message.className = 'srb-story-save-error'
    message.setAttribute('role', 'alert')
    message.textContent = 'Story progress could not be saved. Check the game server.'
    this.game.root.querySelector('.srb-story-save-error')?.remove()
    this.game.root.append(message)
    setTimeout(() => message.remove(), 6000)
  }

  leaveBay() {
    return leaveBay(this.game)
  }

  private lens() {
    const { camera } = this.game
    camera.fov = 60
    camera.near = 0.2
    camera.updateProjectionMatrix()
  }

  grid() {
    const { game } = this
    game.phase = 'cinematic'
    this.from.copy(this.dani.shadow.position)
    this.chapter.onGrid()
    pane(game, true)
    this.update(0)
  }

  private start() {
    if (this.game.phase !== 'cinematic') return
    const { game } = this
    this.lens()
    game.driver.group.visible = true
    this.dani.group.visible = this.dani.shadow.visible = false
    this.claudia.group.visible = false
    if (!this.chapter.state.retryCar) pane(game, false)
    game.controls.clear()
    game.canvas.focus({ preventScroll: true })
    if (!game.paused) game.playSounds()
    armRace(game, true)
    launch(game)
    game.followCar(0, 0, 0)
  }

  starter(seconds: number) {
    const { beat, time } = this.chapter
    if (beat === 'exit') {
      this.game.starter.approach(this.route.path, this.route.steps, 0, seconds, this.rulo.group.position)
      return true
    }
    if (this.interior) return true
    if (beat === 'lot' && time < 33.9) {
      const progress = clamp((time - 24.65) / 9.25)
      const footfall = Math.floor(progress * this.route.steps)
      if (footfall > this.pamelaStep) this.audio?.step(-1)
      this.pamelaStep = footfall
      this.game.starter.approach(this.route.path, this.route.steps, progress, Math.min(seconds, 0.1), this.rulo.group.position)
      return true
    }
    if (beat === 'outside' || beat === 'meeting' || (beat === 'return' && this.game.phase === 'home')) {
      pamela(this, seconds)
      return true
    }
    return false
  }

  arrive(result: RaceResult) {
    const { game } = this
    this.chapter.finish(lapRecord(result, game.drive, game.plan.seconds, this.history))
  }

  home(seconds: number, left: number) {
    const { chapter, game } = this
    chapter.advance(seconds)
    waitForCar(this, left)
    if (left > 0) return
    game.phase = 'cinematic'
    game.stopDriving()
    game.music.stop()
    chapter.parked()
    this.door = hinge(game)
    this.update(0)
  }

  dispose() {
    const { game, previous } = this
    for (const key of ['opacity', 'background', 'transition', 'z-index']) game.fade.style.removeProperty(key)
    this.originalDoor(0)
    this.audio?.dispose()
    this.subtitles.dispose()
    this.lens()
    game.driver.dispose()
    this.protagonist.dispose()
    this.rulo.dispose()
    this.dani.dispose()
    this.claudia.dispose()
    this.props.dispose()
    this.portal.dispose()
    disposeSet(this.gate)
    this.hall.dispose()
    game.driver = previous.driver
    game.home = undefined
    game.departure = undefined
    Object.assign(game, previous.arcade)
    game.garage.choose(previous.bay)
    game.parked = previous.bay.parked
    for (const bay of game.garage.bays) bay.vehicle.group.visible = true
    game.personalizeCar(game.player.profile!.plate)
    game.selectCircuit(previous.circuit)
  }
}
