// A second car that the trained driver races against the player: seen through, and touching nothing. It has a simulation of its own, on the
// ticks of the player, and sets off with the signal. Nobody observes it, so it leaves no mark, no debris and no sound.
// Development only, like the driver. The client loads it behind import.meta.env.DEV.
import * as THREE from 'three'
import type { Track } from '../../track.ts'
import type { CorridorSurfaces } from '../../editor/corridor-surfaces.ts'
import type { Route } from '../ai/route.ts'
import { carFactories } from '../garage.ts'
import { tickSeconds } from '../clock.ts'
import type { Obstacles } from '../collision.ts'
import { coastOut, createDrive, requestShift, stepDrive, type Course, type Drive, type DriveInput } from '../course.ts'
import { raceControl } from '../race-control.ts'
import type { TerrainMap } from '../surfaces.ts'
import { createTrackLimits } from '../track-limits.ts'
import { capturePose, createDrivingCar } from '../vehicle.ts'
import type { createAiDriver } from './ai-driver.ts'

type World = {
  course: Course
  track: Track
  route: Route
  budgets: readonly number[]
  unlimited?: boolean
  surfaces?: readonly CorridorSurfaces[]
  ground: (x: number, z: number) => number
  obstacles: Obstacles
  terrain: TerrainMap
}
type Lap = {
  drive: Drive
  pose: ReturnType<typeof capturePose>
  race: ReturnType<typeof raceControl>
  limits: ReturnType<typeof createTrackLimits>
}
const nobody: DriveInput = { throttle: false, brake: false, steer: 0 }
const opacity = 0.45,
  glow = new THREE.Color(0.42, 0.8, 1) // pale enough to follow from afar on dark asphalt
const hidden = 0.6,
  clear = 3 // metres between the two cars where it is gone, and where it is all there

// What a drive knocks over it notes in its own state. Of the obstacles it only reads, and here it could not do anything else.
function readOnly(obstacles: Obstacles): Obstacles {
  const refuse = () => {
    throw new Error('The ghost must not change the obstacles.')
  }
  return {
    near: obstacles.near,
    get: obstacles.get,
    get size() {
      return obstacles.size
    },
    add: refuse,
    remove: refuse,
    run: refuse,
  }
}

// The car, drawn in two passes: first only its depth and then its colour, so that one does not see its inside through its doors.
function createBody(ground: World['ground'], scene: THREE.Object3D, model: Drive['model']) {
  const car = createDrivingCar(ground, ground, carFactories[model](true)),
    meshes: THREE.Mesh[] = [],
    materials = new Map<THREE.Material, THREE.Material>()
  car.restore()
  car.group.traverse(object => {
    if (object instanceof THREE.Mesh) meshes.push(object)
  })
  const passes: { mesh: THREE.Mesh; depth: THREE.Mesh }[] = []
  for (const mesh of meshes) {
    mesh.castShadow = false
    const material = mesh.material as THREE.Material
    // The soft shadow on the road is the only part without lighting. A ghost has none.
    if (material instanceof THREE.MeshBasicMaterial) {
      mesh.layers.disableAll()
      continue
    }
    let first = materials.get(material)
    if (!first) {
      first = material.clone()
      // `clone` leaves out what moves the pieces of the bodywork.
      first.onBeforeCompile = material.onBeforeCompile
      first.customProgramCacheKey = material.customProgramCacheKey
      Object.assign(first, { transparent: true, colorWrite: false })
      Object.assign(material, { transparent: true, depthWrite: false })
      if (material instanceof THREE.MeshStandardMaterial) material.emissive.copy(glow)
      materials.set(material, first)
    }
    const depth = new THREE.Mesh(mesh.geometry, first)
    depth.renderOrder = 20
    mesh.renderOrder = 21
    mesh.add(depth)
    passes.push({ mesh, depth })
  }
  scene.add(car.group)
  return {
    car,
    model,
    show(share: number) {
      car.group.visible = share > 0.01
      for (const material of materials.keys()) material.opacity = opacity * share
      // A wheel can change its shape.
      for (const { mesh, depth } of passes) depth.geometry = mesh.geometry
    },
  }
}

export function createGhost(...args: ConstructorParameters<typeof GhostSession>) {
  return new GhostSession(...args).api()
}

class GhostSession {
  course
  track
  route
  budgets
  unlimited
  surfaces
  ground
  terrain
  ai
  scene
  around
  on = false
  player!: Drive | undefined
  lap!: Lap | undefined
  body!: ReturnType<typeof createBody> | undefined
  signalled
  constructor(
    { course, track, route, budgets, unlimited, surfaces, ground, obstacles, terrain }: World,
    ai: ReturnType<typeof createAiDriver>,
    scene: THREE.Object3D,
  ) {
    this.course = course
    this.track = track
    this.route = route
    this.budgets = budgets
    this.unlimited = unlimited
    this.surfaces = surfaces
    this.ground = ground
    this.terrain = terrain
    this.ai = ai
    this.scene = scene

    this.around = readOnly(obstacles)

    ai.enable(true)

    this.signalled = (time: number, signalAt = 0) => time >= signalAt - 1e-6
  }

  // Each drive of the player gets a new one. A drive that has already had its signal goes on without.
  join = (of: Drive) => {
    if (of === this.player) return
    this.player = of
    this.lap = undefined
    if (of.activeTime > 0 && this.signalled(of.activeTime, of.signalAt)) return
    const drive = createDrive(this.course, this.ground, 1, this.around, this.terrain, this.ai.ghostCar(of.model))
    drive.signalAt = 0 // it does nothing before the signal, so its own clock starts there
    this.lap = {
      drive,
      pose: capturePose(drive),
      race: raceControl(drive, this.budgets, { unlimited: this.unlimited }),
      limits: createTrackLimits(this.route, this.track, this.surfaces),
    }
  }

  onEnable = (wanted: boolean) => {
    this.on = wanted
    this.player = this.lap = undefined
    if (!this.on) this.body?.show(0)
  }

  // After each tick of the player, and after the finish of the player for as long as the game goes on.
  onTick = (of: Drive) => {
    if (!this.on) return
    this.join(of)
    // The tick that ends with the third beep is still one of waiting.
    if (!this.lap || (of.finishedAt === undefined && !this.signalled(of.activeTime - tickSeconds, of.signalAt))) return
    const { drive, race, limits } = this.lap
    this.lap.pose = capturePose(drive)
    if (race.result) {
      if (race.result.outcome === 'finish') coastOut(drive, tickSeconds)
      return
    }
    const [input, gear] = this.ai.frame(drive, nobody)
    if (gear !== undefined) requestShift(drive, gear)
    race.observe(stepDrive(this.course, drive, input, tickSeconds))
    if (!race.result && limits.step(drive, tickSeconds)) this.lap.pose = capturePose(drive)
  }

  // Where the car of the player is on the screen, or nothing while there is none.
  onRender = (of: Drive, fraction: number, beside?: THREE.Vector3) => {
    if (this.on && beside) this.join(of)
    if (!this.on || !beside || !this.lap) {
      this.body?.show(0)
      return
    }
    if (this.body?.model !== this.lap.drive.model) {
      this.body?.car.dispose()
      this.body = createBody(this.ground, this.scene, this.lap.drive.model)
    }
    this.body.car.render(this.lap.pose, this.lap.drive, fraction)
    // Both cars start on the same spot, where one would flicker inside the other.
    this.body.show(THREE.MathUtils.smoothstep(this.body.car.group.position.distanceTo(beside), hidden, clear))
  }

  onDispose = () => {
    this.body?.car.dispose()
  }

  api() {
    const owner = this
    return {
      get drive() {
        return owner.lap?.drive
      },
      get result() {
        return owner.lap?.race.result
      },
      enable: this.onEnable,
      tick: this.onTick,
      render: this.onRender,
      dispose: this.onDispose,
    }
  }
}
