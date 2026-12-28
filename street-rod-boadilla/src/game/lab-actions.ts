import type { ArcadeSession } from './arcade-session.ts'
import type { LabSession } from './lab-session.ts'
import { type CrashComboId, crashComboBit } from './crash-combos.ts'
import { inflict, drop as dropPart, burstWindow } from './damage.ts'
import { harmBit, drawHarm } from './damage-outcomes.ts'
import { endingBit } from './endings.ts'
import { bollardSize } from '../editor/corridor-furniture.ts'
import { knockOver } from './collision.ts'
import { driverBit } from './driver-events.ts'
import type { LabHost } from './dev/failure-lab.ts'
import { crashTouchBit } from './crash-touches.ts'
import { endingMask } from './failure.ts'
import { blowEngine } from './course.ts'
import { wreckHere } from './wreck.ts'
import { capturePose } from './vehicle.ts'
import { seatPilot } from './pilot.ts'
import { formatTime } from './arcade-settings.ts'

export function stageBowlingActions(
  game: ArcadeSession,
  lab: LabSession,
): Pick<Record<CrashComboId, () => void>, 'bowling' | 'dominoes' | 'pinball' | 'runaway'> {
  return {
    // A row that leads away from the car, or it would drive through it.
    bowling() {
      lab.settle(17, 0, false, 2)
      lab.plant(7, -0.1)
      for (let i = 0; i < 6; i++) lab.plant(16.5 + 1.9 * i, 2.2 + 0.3 * i)
    },
    dominoes() {
      lab.settle(25, 0, false, 3)
      lab.plant(8, -0.4, 'lamppost')
      lab.plant(23, 3.6, 'tallLamp')
      lab.plant(28.5, 3.8, 'youngTree')
      lab.plant(32, 3.9, 'sign')
      lab.plant(34, 4, 'bollard')
    },
    pinball() {
      lab.settle(20, 0, false, 3)
      for (const [ahead, right, turn] of lab.chicane) lab.plantWall(ahead, right, turn)
    },
    runaway() {
      lab.settle(21, 0, false, 3)
      lab.plant(27, 1.6, 'sign')
      lab.later(0.35, () =>
        inflict(game.drive, harmBit.lostWheel, {
          ...lab.placeOf('front-right'),
          up: 0.5,
          tier: 'crash',
          seed: 1 + Math.floor(1e6 * Math.random()),
        }),
      )
    },
  }
}

export function stageEncoreActions(
  game: ArcadeSession,
  lab: LabSession,
): Pick<Record<CrashComboId, () => void>, 'encore' | 'boomerang' | 'christmasTree'> {
  return {
    // A gentle blow bends the sign, and then the car dies in front of it.
    encore() {
      lab.settle(5, 0, false, 1)
      game.drive.crashPlan = lab.outcomeBit('sign', 'lean')
      lab.plant(3.4, 0.7, 'sign')
      lab.later(1.1, () => {
        lab.wreckAgain('wheels', endingBit.hubcap)
      })
    },
    // Against a low obstacle that holds, so that nothing stands in the way of what comes back.
    boomerang() {
      lab.settle(25, 0, false, 3)
      lab.plant(8, 0.1, 'tree')
      game.drive.crashPlan = lab.outcomeBit('tree', 'strip')
      game.drive.wreck.plan = endingBit.ticking
      game.drive.harm.parts.bonnet.state = 'loose'
      const thrown = () => {
        if (game.drive.contactCount && game.drive.harm.parts.bonnet.state !== 'gone' && game.drive.touchAge < 1)
          dropPart(game.drive.harm, 'bonnet')
        else if (!game.drive.contactCount) lab.later(0.01, thrown)
      }
      thrown()
    },
    christmasTree() {
      lab.settle(42, 0, false, 4)
      lab.plant(13, 0.1, 'lamppost')
      game.drive.crashPlan = lab.outcomeBit('lamppost', 'drop')
      game.drive.wreck.plan = endingBit.ticking
    },
  }
}

export function stageConvertibleActions(
  game: ArcadeSession,
  lab: LabSession,
): Pick<Record<CrashComboId, () => void>, 'convertible' | 'chainReaction' | 'lastStraw'> {
  return {
    convertible() {
      const { zone, kmh } = lab.stuntStages.roof,
        stage = lab.stageImpact(zone, kmh, bollardSize.radius)
      lab.settle(stage.speed, 0, false, lab.cruise(stage.speed))
      for (let pane = 0; pane < 6; pane++) burstWindow(game.drive.harm, pane)
      game.drive.flight.plan = 'roof'
      game.drive.wreck.plan = endingBit.ticking
      lab.plant(stage.ahead, stage.right)
    },
    // What has just been knocked over lies around a car that is about to go.
    chainReaction() {
      const places = [
        [4.6, 2.6, 'bollard'],
        [3.2, -3.4, 'bollard'],
        [-1, 4.4, 'sign'],
        [-3.5, -3.6, 'bollard'],
        [5.4, -1, 'sign'],
        [1.5, -7.5, 'youngTree'],
        [6.5, 5.5, 'lamppost'],
      ] as const
      for (const [ahead, right, kind] of places) lab.plant(ahead, right, kind)
      for (const { id } of lab.planted.slice(0, 5))
        knockOver(game.drive, game.obstacles.get(id)!, Math.cos(game.drive.heading), Math.sin(game.drive.heading), 3)
      for (const body of game.drive.loose) body.order = 1
      lab.later(1.4, () => lab.wreckAgain('wheels', endingBit.lateBlast))
    },
    lastStraw() {
      game.drive.pilot.plan = driverBit.kick
      lab.wreckAgain('wheels', endingBit.ticking)
    },
  }
}

export function stageSoftLandingActions(
  game: ArcadeSession,
  lab: LabSession,
): Pick<Record<CrashComboId, () => void>, 'softLanding' | 'buriedTwice'> {
  return {
    softLanding() {
      lab.settle(39, 0, false, 4)
      lab.plant(14, 0.1, 'tree')
      lab.plantHedge(24, 0.6)
      game.drive.pilot.plan = driverBit.throwAhead
      game.drive.wreck.plan = endingBit.ticking
    },
    buriedTwice() {
      const face = lab.wallFor('wall')
      if (!face) return
      lab.setDown(lab.stageWall(face, 90, 160, 0.16, 0.3))
      const speed = 160 / 3.6
      lab.settle(speed, 0, false, lab.cruise(speed))
      Object.assign(game.drive, {
        vx: speed * Math.cos(game.drive.heading),
        vz: speed * Math.sin(game.drive.heading),
        crashPlan: lab.outcomeBit('wall', 'embed'),
      })
      game.drive.wreck.plan = endingBit.buried
    },
  }
}

export function labForgetUserActions(
  game: ArcadeSession,
  lab: LabSession,
): Pick<LabHost, 'forgetUser' | 'crashCombo' | 'crashTouch' | 'drive' | 'driving' | 'blow'> {
  return {
    async forgetUser() {
      if (!window.confirm("Forget this user? This will delete this driver's license and all their saved records.")) return
      if (!(await game.player.removeRemote())) return window.alert('Cannot reach the score server. Try again when connected.')
      if (!game.player.forget(() => true)) return
      game.dispose()
      window.location.reload()
    },
    crashCombo: id =>
      lab.staged(() => {
        game.clearLab?.()
        lab.mendBody()
        game.drive.crashCombos.plan = crashComboBit[id]
        lab.comboStages[id]()
      }),
    crashTouch: id =>
      lab.staged(() => {
        game.clearLab?.()
        lab.mendBody()
        lab.touchStages[id]()
        game.drive.crashTouches.plan = crashTouchBit[id]
        game.drive.crashCombos.plan = lab.nothing
      }),
    drive: () => game.drive,
    driving: game.driving,
    blow(mask, severity, combos = 0, extras = 0) {
      // Mend a dead or dying engine first, so the same outcome can play again.
      if (game.drive.engineFailed || game.drive.failures & endingMask) lab.repair()
      game.drive.comboPlan = combos
      game.drive.extraPlan = extras
      blowEngine(game.drive, mask, severity)
      // An outcome that leaves the engine running must not draw a real failure on the next tick.
      if (!(game.drive.failures & endingMask) && game.drive.damage === 1) game.drive.damage = 0
    },
  }
}

export function labArmActions(
  game: ArcadeSession,
  lab: LabSession,
): Pick<LabHost, 'arm' | 'place' | 'visitBollards' | 'visitSurface' | 'visitKerb' | 'vault'> {
  return {
    arm(mask) {
      game.drive.failurePlan = mask
    },
    place(kmh, gear) {
      lab.settle(kmh / 3.6, 0, false, gear)
    },
    visitBollards() {
      const spot = lab.approach(
        game.track.legs,
        game.map.bollards.filter(({ corridor }) => corridor === 'Palace approach'),
      )
      if (spot) lab.setDown(spot)
    },
    visitSurface(id) {
      const spot = lab.besideSurface(game.track.legs, game.terrain, id)
      if (spot) lab.setDown(spot)
    },
    visitKerb(angle) {
      const spot = lab.facingKerb(game.map.kerbs, game.terrain, angle, game.drive.point)
      if (spot) lab.setDown(spot)
    },
    vault: kmh =>
      lab.staged(() => {
        lab.settle(kmh / 3.6, 0, false, lab.cruise(kmh / 3.6))
        // Nothing clears the row before the car gets there.
        game.drive.crashCombos.plan = lab.nothing
        for (const { ahead, right } of lab.stageRow(kmh, bollardSize.radius)) lab.plant(ahead, right)
      }),
  }
}

export function labStuntActions(game: ArcadeSession, lab: LabSession): Pick<LabHost, 'stunt' | 'tripKerb' | 'visitPost' | 'impact'> {
  return {
    stunt: id =>
      lab.staged(() => {
        const { zone, kmh } = lab.stuntStages[id],
          stage = lab.stageImpact(zone, kmh, bollardSize.radius)
        lab.settle(stage.speed, 0, false, lab.cruise(stage.speed))
        game.drive.flight.plan = id
        lab.plant(stage.ahead, stage.right)
      }),
    // Slide sideways into a kerb.
    tripKerb(kmh) {
      const speed = kmh / 3.6,
        spot = lab.facingKerb(game.map.kerbs, game.terrain, 70, game.drive.point, 3 + 0.12 * speed)
      if (!spot) return
      const way = Math.atan2(spot.direction[1], spot.direction[0]) - 1.2
      lab.setDown({ point: spot.point, direction: [Math.cos(way), Math.sin(way)] })
      lab.settle(speed, 1.2, false, 0)
      Object.assign(game.drive, { vx: speed * spot.direction[0], vz: speed * spot.direction[1] })
    },
    visitPost(kind) {
      const found = [...game.posts.models.keys(), ...game.posts.drawn.keys()]
        .map(id => game.obstacles.get(id)!)
        .filter(post => post.kind === kind && !game.drive.gone.includes(post.id))
      const spot = lab.facingPost(found, game.road, lab.clearSight, game.drive.point)
      if (spot) lab.setDown(spot)
    },
    impact: (zone, kmh, plan = 0, kind = 'bollard') =>
      lab.staged(() => {
        const stage = lab.stageImpact(zone, kmh, lab.radiusOf(kind))
        const forward = !stage.reverse && !stage.sideslip
        lab.settle(stage.speed, stage.sideslip, stage.reverse, forward ? lab.cruise(stage.speed) : 0)
        game.drive.crashPlan = plan
        lab.plant(stage.ahead, stage.right, kind)
      }),
  }
}

export function labVisitWallActions(game: ArcadeSession, lab: LabSession): Pick<LabHost, 'visitWall' | 'hitWall' | 'harm' | 'repairBody'> {
  return {
    visitWall(kind) {
      const face = lab.wallFor(kind)
      if (face) lab.setDown(lab.stageWall(face, kind === 'wall' ? 30 : 60, 60, 0.25, kind === 'wall' ? 0.8 : 0.15))
    },
    hitWall: (kind, angle, kmh, plan = 0) =>
      lab.staged(() => {
        const face = lab.wallFor(kind)
        if (!face) return
        // The bridge has no room for a long run.
        lab.setDown(lab.stageWall(face, angle, kmh, kind === 'wall' ? 0.16 : 0.25, kind === 'wall' ? 0.3 : Math.min(0.3, 9 / kmh)))
        const speed = kmh / 3.6
        lab.settle(speed, 0, false, lab.cruise(speed))
        Object.assign(game.drive, { vx: speed * Math.cos(game.drive.heading), vz: speed * Math.sin(game.drive.heading), crashPlan: plan })
      }),
    harm(mask, zone) {
      inflict(game.drive, mask, { ...lab.placeOf(zone), up: 0.55, tier: 'crash', seed: crypto.getRandomValues(new Uint32Array(1))[0] })
    },
    repairBody: lab.mendBody,
  }
}

export function labWreckHereActions(
  game: ArcadeSession,
  lab: LabSession,
): Pick<LabHost, 'wreckHere' | 'showColliders' | 'direct' | 'replay' | 'angle' | 'slowTo'> {
  return {
    // Lay the car down where it is, as if a crash had just left it there.
    wreckHere(rest, plan) {
      if (game.drive.wreck.crashes || game.drive.wreck.rest) lab.mendBody()
      if (game.drive.flight.flying) lab.rightCar()
      if (rest === 'embedded') {
        const face = lab.wallFor('wall')
        if (!face) return
        lab.setDown(lab.stageWall(face, 90, 0, 0.16, 0))
      }
      lab.settle(0, 0, false, 1)
      wreckHere(game.drive, rest, plan)
      const seed = crypto.getRandomValues(new Uint32Array(1))[0],
        front = rest === 'wheels' || rest === 'embedded'
      inflict(game.drive, drawHarm({ zone: front ? 'front' : 'left', band: 'body', top: 1.2, tier: 'wreck', seed }) & ~harmBit.lostWheel, {
        ...lab.placeOf(front ? 'front' : 'left'),
        up: 0.6,
        tier: 'wreck',
        seed,
      })
      game.lastPose = capturePose(game.drive)
    },
    showColliders: lab.colliders.show,
    direct(on) {
      game.director.enabled = on
    },
    replay(angle) {
      game.director.plan = angle
      lab.take?.()
      return lab.take !== undefined
    },
    angle: () => game.director.angle,
    slowTo(depth) {
      game.director.depth = depth
    },
  }
}

export function labHideDriverActions(
  game: ArcadeSession,
  lab: LabSession,
): Pick<
  LabHost,
  'hideDriver' | 'seatDriver' | 'rightCar' | 'freeCar' | 'repair' | 'boom' | 'openOptions' | 'aiDrive' | 'ghost' | 'aiFinish' | 'stats'
> {
  return {
    hideDriver(on) {
      game.driver.hidden = on
    },
    seatDriver: () => seatPilot(game.drive),
    rightCar: lab.rightCar,
    // Pull it back out of the wall it is stuck in.
    freeCar() {
      if (!game.drive.pinned) return
      const back = 2
      game.drive.point = [
        game.drive.point[0] - back * Math.cos(game.drive.heading),
        game.drive.point[1] - back * Math.sin(game.drive.heading),
      ]
      lab.rightCar()
    },
    repair: lab.repair,
    boom: game.effects.boom,
    openOptions: () => game.showOptions(),
    aiDrive(on) {
      lab.ai.enable(on)
      game.manual = !on
      if (on) game.eligible = false
      game.shiftJudge.reset()
      // The lever of the player goes on from the gear that the car is in.
      game.selectedGear = game.drive.gear
    },
    ghost(on) {
      lab.ghostEnabled = on
      lab.ghost.enable(on)
    },
    aiFinish: () => (lab.ai.finish === undefined ? undefined : formatTime(lab.ai.finish)),
    stats: () => ({ particles: game.particles.stats().live, debris: game.debris.stats().live, calls: game.view.info.render.calls }),
  }
}
