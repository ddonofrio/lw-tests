import {
  positionCar,
  positionScene,
  preparePosts,
  plantPost,
  prepareWall,
  prepareRepairs,
  prepareStunts,
  prepareCombos,
  prepareTouches,
  prepareHedge,
  prepareChicane,
} from './lab-scene.ts'
import type { ArcadeSession } from './arcade-session.ts'
import {
  labForgetUserActions,
  labArmActions,
  labStuntActions,
  labVisitWallActions,
  labWreckHereActions,
  labHideDriverActions,
} from './lab-actions.ts'

export class LabSession {
  ai!: LabSession['drivers'][number]['ai']
  ghost!: LabSession['drivers'][number]['ghost']
  ghostEnabled!: boolean
  cues!: { at: number; play(): void }[]
  take!: (() => void) | undefined
  repair!: ReturnType<typeof repairTools>['repair']
  mountFailureLab!: Awaited<ReturnType<typeof loadLabTools>>['mountFailureLab']
  approach!: Awaited<ReturnType<typeof loadLabTools>>['approach']
  facingPost!: Awaited<ReturnType<typeof loadLabTools>>['facingPost']
  openWall!: Awaited<ReturnType<typeof loadLabTools>>['openWall']
  placeOf!: Awaited<ReturnType<typeof loadLabTools>>['placeOf']
  stageImpact!: Awaited<ReturnType<typeof loadLabTools>>['stageImpact']
  stageRow!: Awaited<ReturnType<typeof loadLabTools>>['stageRow']
  stageTrees!: Awaited<ReturnType<typeof loadLabTools>>['stageTrees']
  stageWall!: Awaited<ReturnType<typeof loadLabTools>>['stageWall']
  stuntStages!: Awaited<ReturnType<typeof loadLabTools>>['stuntStages']
  createColliderView!: Awaited<ReturnType<typeof loadLabTools>>['createColliderView']
  besideSurface!: Awaited<ReturnType<typeof loadLabTools>>['besideSurface']
  facingKerb!: Awaited<ReturnType<typeof loadLabTools>>['facingKerb']
  loadAiDriver!: Awaited<ReturnType<typeof loadLabTools>>['loadAiDriver']
  createGhost!: Awaited<ReturnType<typeof loadLabTools>>['createGhost']
  drivers!: Awaited<ReturnType<typeof loadDrivers>>['drivers']
  colliders!: ReturnType<typeof bindDrivers>['colliders']
  settle!: ReturnType<typeof positionCar>['settle']
  rightCar!: ReturnType<typeof positionScene>['rightCar']
  setDown!: ReturnType<typeof positionScene>['setDown']
  unplant!: ReturnType<typeof preparePosts>['unplant']
  pristine!: ReturnType<typeof preparePosts>['pristine']
  planted!: ReturnType<typeof preparePosts>['planted']
  pristinePosts!: ReturnType<typeof preparePosts>['pristinePosts']
  radiusOf!: ReturnType<typeof preparePosts>['radiusOf']
  plant!: ReturnType<typeof plantPost>['plant']
  cruise!: ReturnType<typeof prepareWall>['cruise']
  clearSight!: ReturnType<typeof prepareWall>['clearSight']
  wallFor!: ReturnType<typeof prepareWall>['wallFor']
  mendBody!: ReturnType<typeof prepareRepairs>['mendBody']
  later!: ReturnType<typeof prepareRepairs>['later']
  nothing!: ReturnType<typeof prepareRepairs>['nothing']
  staged!: ReturnType<typeof prepareStunts>['staged']
  comboStages!: ReturnType<typeof prepareCombos>['comboStages']
  touchStages!: ReturnType<typeof prepareTouches>['touchStages']
  wreckAgain!: ReturnType<typeof prepareTouches>['wreckAgain']
  plantHedge!: ReturnType<typeof prepareHedge>['plantHedge']
  outcomeBit!: ReturnType<typeof prepareChicane>['outcomeBit']
  chicane!: ReturnType<typeof prepareChicane>['chicane']
  plantWall!: ReturnType<typeof prepareChicane>['plantWall']
}

export async function installLab(game: ArcadeSession) {
  const lab = new LabSession()
  Object.assign(lab, repairTools(game))
  Object.assign(lab, await loadLabTools())
  Object.assign(lab, await loadDrivers(game, lab))
  Object.assign(lab, bindDrivers(game, lab))
  Object.assign(lab, positionCar(game, lab))
  Object.assign(lab, positionScene(game, lab))
  Object.assign(lab, preparePosts(game, lab))
  Object.assign(lab, plantPost(game, lab))
  Object.assign(lab, prepareWall(game, lab))
  Object.assign(lab, prepareRepairs(game, lab))
  Object.assign(lab, prepareStunts(game, lab))
  Object.assign(lab, prepareCombos(game, lab))
  Object.assign(lab, prepareTouches(game, lab))
  Object.assign(lab, prepareHedge(game, lab))
  Object.assign(lab, prepareChicane(game, lab))
  bindLab(game, lab)
}

function repairTools(game: ArcadeSession) {
  const repair = () => {
    Object.assign(game.drive, {
      engineFailed: false,
      failureCause: undefined,
      damage: 0,
      frontDrop: 0,
      limiterExposure: 0,
      rpm: 900,
      failures: 0,
      combos: 0,
      held: 0,
      extras: 0,
      failureAge: 0,
      failureSeverity: 0,
      cylinders: 4,
      missPhase: 0,
    })
    game.car.restore()
    game.effects.reset()
  }
  return { repair }
}

async function loadLabTools() {
  const [
    { mountFailureLab },
    { approach, facingPost, openWall, placeOf, stageImpact, stageRow, stageTrees, stageWall, stuntStages },
    { createColliderView },
    { besideSurface, facingKerb },
    { loadAiDriver },
    { createGhost },
  ] = await Promise.all([
    import('./dev/failure-lab.ts'),
    import('./dev/crash-stage.ts'),
    import('./dev/collider-view.ts'),
    import('./dev/surface-stage.ts'),
    import('./dev/ai-driver.ts'),
    import('./dev/ghost.ts'),
  ])
  return {
    mountFailureLab,
    approach,
    facingPost,
    openWall,
    placeOf,
    stageImpact,
    stageRow,
    stageTrees,
    stageWall,
    stuntStages,
    createColliderView,
    besideSurface,
    facingKerb,
    loadAiDriver,
    createGhost,
  }
}

async function loadDrivers(game: ArcadeSession, lab: LabSession) {
  const drivers = await Promise.all(
    game.circuits.map(async circuit => {
      const { track, competition, route, course, plan, entry } = circuit
      const ai = await lab.loadAiDriver(track, game.terrain, entry.id)
      const rival = await lab.loadAiDriver(track, game.terrain, entry.id)
      game.active.throwIfAborted()
      const ghost = lab.createGhost(
        {
          course,
          track: competition,
          route,
          budgets: plan.seconds,
          unlimited: plan.unlimited,
          surfaces: game.map.surfaces,
          ground: game.surface,
          obstacles: game.obstacles,
          terrain: game.terrain,
        },
        rival,
        game.map.scene,
      )
      game.active.addEventListener('abort', ghost.dispose, { once: true })
      return { id: entry.id, ai, ghost }
    }),
  )
  return { drivers }
}

function bindDrivers(game: ArcadeSession, lab: LabSession) {
  ;({ ai: lab.ai, ghost: lab.ghost } = lab.drivers.find(row => row.id === game.entry.id)!)
  lab.ghostEnabled = false
  game.setLabTrack = id => {
    lab.ai.enable(false)
    lab.ghost.enable(false)
    const current = lab.drivers.find(row => row.id === id)!
    lab.ai = current.ai
    lab.ghost = current.ghost
    lab.ai.enable(!game.manual)
    lab.ghost.enable(lab.ghostEnabled)
  }
  game.labCoast = () => lab.ghost.tick(game.drive)
  game.labTick = (input, gear) => {
    game.tick(...lab.ai.frame(game.drive, input, gear))
    lab.ghost.tick(game.drive)
  }
  const colliders = lab.createColliderView(game.surface)
  game.map.scene.add(colliders.lines)
  game.active.addEventListener('abort', colliders.dispose, { once: true })
  return { colliders }
}

function bindLab(game: ArcadeSession, lab: LabSession) {
  lab.mountFailureLab(game.root, game.active, {
    ...labForgetUserActions(game, lab),
    ...labArmActions(game, lab),
    ...labStuntActions(game, lab),
    ...labVisitWallActions(game, lab),
    ...labWreckHereActions(game, lab),
    ...labHideDriverActions(game, lab),
  })
}
