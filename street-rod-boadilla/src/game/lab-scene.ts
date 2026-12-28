import * as THREE from 'three'
import type { ArcadeSession } from './arcade-session.ts'
import type { LabSession } from './lab-session.ts'
import { type Gear, lockedRpm } from './course.ts'
import { renewWreck, wreckHere } from './wreck.ts'
import { createSuspension } from './suspension.ts'
import { createFlight } from './chassis.ts'
import { capturePose } from './vehicle.ts'
import type { TrackPoint } from '../track.ts'
import type { PostKind } from './dev/crash-stage.ts'
import { trunkRadius, crownWidth } from '../editor/standing.ts'
import { bollardSize } from '../editor/corridor-furniture.ts'
import { carPhysics } from './car-physics.ts'
import { lineOfSight, type OutcomeId, kinds, type Outcome } from './collision.ts'
import { createHarm } from './damage.ts'
import { tickSeconds } from './clock.ts'
import type { CrashComboId } from './crash-combos.ts'
import { stageBowlingActions, stageEncoreActions, stageConvertibleActions, stageSoftLandingActions } from './lab-actions.ts'
import type { CrashTouchId } from './crash-touches.ts'
import type { Rest } from './endings.ts'

export function positionCar(game: ArcadeSession, lab: LabSession) {
  const settle = (speed: number, sideslip: number, reverse: boolean, gear: Gear) => {
    game.stagedScene = true
    game.eligible = false
    game.drive.collisionGrace = 0
    game.car.group.visible = true
    game.closeRadio()
    game.raceHud.hide()
    if (game.drive.flight.flying) lab.rightCar()
    game.drive.pinned = 0
    renewWreck(game.drive)
    Object.assign(game.drive, {
      speed,
      sideslip,
      forwardSpeed: (reverse ? -1 : 1) * speed * Math.cos(sideslip),
      yawRate: 0,
      steering: 0,
      rearSlide: 0,
    })
    game.drive.gear = game.selectedGear = gear
    game.drive.rpm = Math.max(900, lockedRpm(game.drive.forwardSpeed, gear, game.drive.model))
    game.drive.shiftTime = 0
    game.drive.engagementPending = false
  }
  return { settle }
}

export function positionScene(game: ArcadeSession, lab: LabSession) {
  // Put the car back on its wheels where it lies.
  const rightCar = () => {
    Object.assign(game.drive, createSuspension(game.drive.point, game.drive.heading, game.surface, game.terrain, game.drive.model), {
      flight: createFlight(),
      pinned: 0,
      stun: 0,
      speed: 0,
      forwardSpeed: 0,
      vx: 0,
      vz: 0,
      yawRate: 0,
      sideslip: 0,
    })
    renewWreck(game.drive)
    game.lastPose = capturePose(game.drive)
  }
  // Stand the car still at a place, ready to go.
  const setDown = ({ point, direction }: { point: TrackPoint; direction: TrackPoint }) => {
    const heading = Math.atan2(direction[1], direction[0])
    lab.settle(0, 0, false, 1)
    Object.assign(game.drive, createSuspension(point, heading, game.surface, game.terrain, game.drive.model), {
      flight: createFlight(),
      point,
      heading,
      vx: 0,
      vz: 0,
      checkpoint: game.course.checkpoints.length,
    })
    game.lastPose = capturePose(game.drive)
    game.chase.start(heading)
  }
  return { rightCar, setDown }
}

export function preparePosts(game: ArcadeSession, lab: LabSession) {
  const unplant = ({ id, model }: { id: number; model: THREE.Object3D }) => {
    game.obstacles.remove(id)
    game.standing.delete(id)
    game.drive.loose = game.drive.loose.filter(body => body.id !== id)
    model.removeFromParent()
  }
  const pristine = game.map.bollards[0].model.clone()
  const planted: { id: number; model: THREE.Object3D }[] = []
  const pristinePosts = new Map<PostKind, { model: THREE.Object3D; radius: number; height: number; crown?: number }>()
  for (const kind of ['sign', 'lamppost', 'tallLamp'] as const) {
    const { model, radius, height } = game.map.fixtures.find(fixture => fixture.kind === kind)!
    pristinePosts.set(kind, { model: model.clone(), radius, height })
  }
  for (const kind of ['tree', 'youngTree'] as const) {
    const { height, species } = lab.stageTrees[kind]
    pristinePosts.set(kind, {
      model: game.map.tree(height, species),
      radius: trunkRadius(height, species),
      height,
      crown: crownWidth(height, species),
    })
  }
  const radiusOf = (kind: PostKind) => pristinePosts.get(kind)?.radius ?? bollardSize.radius
  return { unplant, pristine, planted, pristinePosts, radiusOf }
}

export function plantPost(game: ArcadeSession, lab: LabSession) {
  // Stand a real bollard or another post next to the car.
  const plant = (ahead: number, right: number, kind: PostKind = 'bollard') => {
    const {
        point: [x, z],
        heading,
      } = game.drive,
      dx = Math.cos(heading),
      dz = Math.sin(heading)
    const px = x + ahead * dx - right * dz,
      pz = z + ahead * dz + right * dx
    const post = lab.pristinePosts.get(kind),
      model = (post?.model ?? lab.pristine).clone(),
      base = game.surface(px, pz)
    model.position.set(px, base, pz)
    // The plate of a sign faces the car.
    const plate = kind === 'sign' && model.children.find(({ userData }) => userData.part === 'plate')
    if (plate) model.rotation.y = Math.atan2(-dx, -dz) - plate.rotation.y
    game.map.scene.add(model)
    game.map.refreshShadows()
    let id: number
    if (post && kind !== 'bollard') {
      const { radius, height, crown } = post
      game.standing.set((id = game.obstacles.add({ kind, at: [px, pz], radius, base, bottom: 0, top: height, crown })), model)
    } else id = game.addBollard(model as THREE.Group)
    lab.planted.push({ id, model })
    if (lab.planted.length > 16) lab.unplant(lab.planted.shift()!)
  }
  return { plant }
}

export function prepareWall(game: ArcadeSession, lab: LabSession) {
  const cruise = (speed: number): Gear =>
    ([1, 2, 3, 4, 5] as const).find(gear => lockedRpm(speed, gear, game.drive.model) < carPhysics[game.drive.model].shiftLampRpm) ?? 5
  const clearSight = lineOfSight(game.obstacles)
  const wallFor = (kind: 'wall' | 'parapet' | 'hedge') => {
    if (kind === 'wall')
      return lab.openWall(
        [...game.faces].filter(([, { front }]) => front).map(([id]) => game.obstacles.get(id)!),
        game.terrain,
        game.road,
        clearSight,
        game.drive.point,
      )
    const walls = game.map.barriers
      .filter(barrier => (kind === 'hedge' ? barrier.kind === kind : barrier.bridge))
      .map(({ from: [ax, az], to: [bx, bz] }) => ({ ax, az, bx, bz }))
    return lab.openWall(walls, game.terrain, game.road, clearSight, game.drive.point, 4, kind === 'hedge' ? 14 : 0)
  }
  game.clearLab = () => {
    for (const plant of lab.planted.splice(0)) lab.unplant(plant)
  }
  return { cruise, clearSight, wallFor }
}

export function prepareRepairs(game: ArcadeSession, lab: LabSession) {
  const mendBody = () => {
    game.drive.harm = createHarm()
    game.drive.harm.contacts = game.drive.contactCount
    for (const wheel of game.drive.wheels) wheel.drop = 0
    game.drive.harm.slams = game.drive.flight.slams
    renewWreck(game.drive)
    game.wounds.reset()
    game.finale.reset()
    game.together.reset()
    game.touches.reset()
    game.car.polish()
  }
  lab.cues = []
  const later = (seconds: number, play: () => void) => lab.cues.push({ at: game.drive.activeTime + seconds, play })
  const nothing = 1 << 30
  game.inspect = () => {
    lab.colliders.update(game.drive)
    lab.ghost.render(
      game.drive,
      game.phase === 'finish' ? game.settling / tickSeconds : game.simulation.fraction,
      !game.online && game.phase === 'driving' ? game.car.group.position : undefined,
    )
    const due = lab.cues.filter(({ at }) => at <= game.drive.activeTime)
    if (due.length) lab.cues = lab.cues.filter(cue => !due.includes(cue))
    for (const { play } of due) play()
  }
  return { mendBody, later, nothing }
}

export function prepareStunts(game: ArcadeSession, lab: LabSession) {
  const staged = (play: () => void) => {
    lab.cues = []
    const { point, heading, crashRng } = game.drive,
      spot = { point, direction: [Math.cos(heading), Math.sin(heading)] as TrackPoint }
    lab.take = () => {
      game.clearLab?.()
      lab.setDown(spot)
      lab.mendBody()
      game.drive.crashRng = crashRng
      lab.cues = []
      play()
    }
    play()
  }
  return { staged }
}

export function prepareCombos(game: ArcadeSession, lab: LabSession) {
  // Everything that a combo needs, and the crash that brings it about.
  const comboStages: Record<CrashComboId, () => void> = {
    ...stageBowlingActions(game, lab),
    ...stageEncoreActions(game, lab),
    ...stageConvertibleActions(game, lab),
    ...stageSoftLandingActions(game, lab),
  }
  return { comboStages }
}

export function prepareTouches(game: ArcadeSession, lab: LabSession) {
  // Any crash will do for most of the touches, so these are plain ones.
  const strike = (kind: 'bollard' | 'tree' | 'lamppost', kmh: number, right: number, plan = 0) => {
    lab.settle(kmh / 3.6, 0, false, lab.cruise(kmh / 3.6))
    game.drive.crashPlan = plan
    lab.plant(9, right, kind)
  }
  const touchStages: Record<CrashTouchId, () => void> = {
    plate: () => strike('tree', 75, 0.1, lab.outcomeBit('tree', 'strip')),
    wiper: () => strike('tree', 45, 0.1, lab.outcomeBit('tree', 'strip')),
    birds: () => strike('tree', 60, 0.3, lab.outcomeBit('tree', 'strip')),
    alarm: () => strike('lamppost', 40, 0.1, lab.outcomeBit('lamppost', 'hold')),
    nut: () => strike('lamppost', 45, 0.6, lab.outcomeBit('lamppost', 'hold')),
    trickle() {
      lab.settle(13, 0, false, 2)
      lab.plantWall(12, 2.6, 78)
    },
  }
  // Lay the car down as a wreck, with the combo still in force.
  const wreckAgain = (rest: Rest, plan: number) => {
    lab.settle(0, 0, false, 1)
    const { plan: kept } = game.drive.crashCombos
    wreckHere(game.drive, rest, plan)
    game.drive.crashCombos.plan = kept
  }
  return { touchStages, wreckAgain }
}

export function prepareHedge(game: ArcadeSession, lab: LabSession) {
  const plantHedge = (ahead: number, right: number) => {
    const {
        point: [x, z],
        heading,
      } = game.drive,
      dx = Math.cos(heading),
      dz = Math.sin(heading),
      half = 2.4
    const px = x + ahead * dx - right * dz,
      pz = z + ahead * dz + right * dx,
      base = game.surface(px, pz)
    const model = new THREE.Mesh(
      new THREE.BoxGeometry(2 * half, 1.05, 0.8).translate(0, 0.5, 0),
      new THREE.MeshLambertMaterial({ color: 0x5d7a3c }),
    )
    model.position.set(px, base, pz)
    model.rotation.y = -heading - Math.PI / 2
    model.castShadow = model.receiveShadow = true
    game.map.scene.add(model)
    game.map.refreshShadows()
    lab.planted.push({
      id: game.obstacles.add({
        kind: 'hedge',
        at: [px + half * dz, pz - half * dx],
        to: [px - half * dz, pz + half * dx],
        radius: 0.4,
        base,
        bottom: 0,
        top: 1.05,
      }),
      model,
    })
  }
  return { plantHedge }
}

export function prepareChicane(game: ArcadeSession, lab: LabSession) {
  const outcomeBit = (kind: 'wall' | 'lamppost' | 'sign' | 'tree', name: OutcomeId) =>
    (kinds[kind].outcomes as readonly Outcome[]).find(({ id }) => id === name)!.bit
  // Metres ahead and to the right of the car, and the degrees by which each wall stands across its way.
  const chicane = [
    [12, 2.3, 24],
    [24, -4.2, 2],
    [34, -1.4, 22],
    [45, -6.6, 0],
  ] as const
  const plaster = new THREE.MeshLambertMaterial({ color: 0xe9dcc3 })
  const plantWall = (ahead: number, right: number, degrees: number) => {
    const {
        point: [x, z],
        heading,
      } = game.drive,
      dx = Math.cos(heading),
      dz = Math.sin(heading),
      way = heading - (degrees * Math.PI) / 180,
      half = 4
    const px = x + ahead * dx - right * dz,
      pz = z + ahead * dz + right * dx,
      base = game.surface(px, pz)
    const model = new THREE.Mesh(new THREE.BoxGeometry(2 * half, 2.6, 0.3).translate(0, 1.2, 0), plaster)
    model.position.set(px, base, pz)
    model.rotation.y = -way
    model.castShadow = model.receiveShadow = true
    game.map.scene.add(model)
    game.map.refreshShadows()
    const ex = half * Math.cos(way),
      ez = half * Math.sin(way)
    lab.planted.push({
      id: game.obstacles.add({ kind: 'wall', at: [px - ex, pz - ez], to: [px + ex, pz + ez], radius: 0.15, base, bottom: 0, top: 2.5 }),
      model,
    })
  }
  return { outcomeBit, chicane, plantWall }
}
