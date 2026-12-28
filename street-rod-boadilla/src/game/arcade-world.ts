import * as THREE from 'three'
import type { ArcadeSession } from './arcade-session.ts'
import { loadMap } from '../editor/map.ts'
import type { Catalogue } from './arcade-settings.ts'
import type { CorridorSurvey } from '../editor/corridor-profile.ts'
import { createTrack } from '../track.ts'
import { prepareRace } from './race-control.ts'
import { trackPreview, createRaceHud, trackDistance } from './race-hud.ts'
import { createCourse } from './course.ts'
import { centreline, tilesAlong, type SourceBuilding, addBuildings, sourceFootprints, addBarriers } from './walls.ts'
import { createDrivingGround } from './ground.ts'
import { createGarage } from './garage.ts'
import { garagePicker } from './garage-picker.ts'
import { createTerrainMap } from './surfaces.ts'
import { createRoadSurface } from './track-road-edge.ts'
import { lineOfSight } from './collision.ts'
import { createRoute } from './ai/route.ts'
import { createCheckpointLight } from './checkpoint-light.ts'
import { createRouteLight } from './route-light.ts'
import { createFinishScene } from './finish-scene.ts'
import { addPosts } from './posts.ts'
import { bollardSize } from '../editor/corridor-furniture.ts'

export async function openMap(game: ArcadeSession) {
  const map = await loadMap(game.active, game.view.capabilities.getMaxAnisotropy(), game.view.capabilities.maxTextureSize, {
    assets: game.assets,
    showParkedCar: false,
  })
  if (game.active.aborted) {
    map.dispose()
    game.active.throwIfAborted()
  }
  game.world = map
  return { map }
}

export async function readCatalogue(game: ArcadeSession) {
  const [catalogue, survey, tiles] = await Promise.all([
    game.map.readJson<Catalogue>('tracks/index.json'),
    game.map.readJson<CorridorSurvey>('map-details/corridors/nacedero.json'),
    game.map.readJson<{ terrain: string[] }>('map-details/index.json'),
  ])
  game.active.throwIfAborted()
  return { catalogue, survey, tiles }
}

export async function loadCircuits(game: ArcadeSession) {
  const races = await Promise.all(
    game.catalogue.tracks.map(async (entry, i) => {
      const track = createTrack(await game.map.readJson<unknown>(`tracks/${entry.id}.json`))
      const plan = entry.race
      const competition = prepareRace(track, plan)
      const trackButton = i ? (game.template.cloneNode(false) as HTMLButtonElement) : game.template
      if (i) trackButton.append(document.createElement('strong'))
      trackButton.prepend(trackPreview(track))
      trackButton.querySelector('strong')!.textContent = entry.name
      trackButton.dataset.track = entry.id
      return { entry, track, plan, competition, course: createCourse(competition), trackButton }
    }),
  )
  game.active.throwIfAborted()
  const initial = races.find(row => row.entry.id === game.catalogue.active)
  if (!initial) throw new Error('The active track is unavailable.')
  return { races, initial }
}

export function selectDefault(game: ArcadeSession) {
  ;({
    entry: game.entry,
    track: game.track,
    plan: game.plan,
    competition: game.competition,
    course: game.course,
    trackButton: game.trackButton,
  } = game.initial)
  const raceHud = createRaceHud(game.root, game.competition)
  if (game.races.length > 1) game.tracks.querySelector('.srb-game-locked')!.replaceWith(...game.races.slice(1).map(row => row.trackButton))
  return { raceHud }
}

export async function loadRoads(game: ArcadeSession) {
  // Both courses share a start, garage and map. Load the union of collision tiles once.
  const road = centreline(game.races.flatMap(row => row.track.legs))
  const built = new Set(await game.map.readJson<string[]>('buildings/index.json'))
  const houses = (
    await Promise.all(
      tilesAlong(road)
        .filter(id => built.has(id))
        .map(id => game.map.readJson<SourceBuilding[]>(`buildings/${id}.json`)),
    )
  ).flat()
  const upright = await game.map.standing(tilesAlong(road))
  game.active.throwIfAborted()
  return { road, houses, upright }
}

export function mountGarage(game: ArcadeSession) {
  const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0), 0, 1.3)
  const surface = createDrivingGround(game.map.ground, game.tiles.terrain, game.survey.bridge, (x, z) => {
    const ground = game.map.ground(x, z)
    ray.ray.origin.set(x, ground + 0.5, z)
    return game.map.terrainAt(ray)?.y ?? ground
  })
  const garage = createGarage(game.entry.garage, surface, game.map.scene)
  const { car } = garage
  game.fleet = garage
  game.parked = garage.selected.parked
  const nose = new THREE.Vector3(0, 0, -1).applyQuaternion(game.parked.quaternion)
  const initialAngle = Math.atan2(nose.z, nose.x) + 1.03
  const picker = garagePicker(game.root, game.camera, garage.bays, game.reducedMotion, game.active, game.startRace)
  const pulloutAim = new THREE.Vector3()
  game.pulloutRadius = 0
  game.pulloutHeight = 0
  return { surface, garage, car, initialAngle, picker, pulloutAim }
}

export function mountRoutes(game: ArcadeSession) {
  const terrain = createTerrainMap(game.map.surfaces, game.map.kerbs)
  const roadSurface = createRoadSurface(game.map.surfaces)
  const finishSight = lineOfSight(game.obstacles, 0.05)
  const circuits = game.races.map(row => {
    const route = createRoute(row.track, terrain)
    const info = document.createElement('span')
    info.className = 'srb-track-info'
    const difficulty = document.createElement('b')
    difficulty.textContent = row.entry.difficulty
    const distance = document.createElement('span')
    distance.textContent = trackDistance(route)
    info.append(difficulty, distance)
    row.trackButton.append(info)
    const checkpointLight = createCheckpointLight(row.competition.checkpoints, game.surface, roadSurface)
    const guide = createRouteLight(row.track, game.surface)
    const finishScene = createFinishScene(row.course, route, game.surface, game.map.surfaces, finishSight)
    game.map.scene.add(checkpointLight.group, guide.group, finishScene.group)
    game.active.addEventListener('abort', checkpointLight.dispose, { once: true })
    game.active.addEventListener('abort', guide.dispose, { once: true })
    game.active.addEventListener('abort', finishScene.dispose, { once: true })
    return { ...row, route, checkpointLight, guide, finishScene }
  })
  return { terrain, circuits }
}

export function defaultRoute(game: ArcadeSession) {
  ;({
    route: game.route,
    checkpointLight: game.checkpointLight,
    guide: game.guide,
    finishScene: game.finishScene,
  } = game.circuits.find(row => row.entry === game.entry)!)
}

export function indexBollards() {
  // The model of everything that a crash can move, by the id of its obstacle.
  const standing = new Map<number, THREE.Object3D>()
  return { standing }
}

export function mountObstacles(game: ArcadeSession) {
  for (const { model } of game.map.bollards) game.addBollard(model)
  const faces = addBuildings(
    game.obstacles,
    [...game.map.footprints, ...sourceFootprints(game.houses, game.map.replaced, game.map.ground)],
    game.road,
    building => {
      if (import.meta.env.DEV) console.warn(`Building ${building} stands on the road, so the car passes through it`)
    },
  )
  const pieces = addBarriers(game.obstacles, game.map.barriers, game.surface)
  const posts = addPosts(game.obstacles, { ...game.upright, fixtures: game.map.fixtures }, game.road, game.surface)
  for (const [id, model] of posts.models) game.standing.set(id, model)
  // A lamp or a tree of the exported map is one instance of many. It gets a model of its own when something touches it.
  const models = {
    get(id: number) {
      const known = game.standing.get(id),
        spot = !known && posts.drawn.get(id),
        lifted = spot ? game.map.lift(spot, spot.base) : undefined
      if (lifted) game.standing.set(id, lifted)
      return known ?? lifted
    },
  }
  return { faces, pieces, posts, models }
}

export function addBollard(game: ArcadeSession, model: THREE.Group) {
  const { x, y, z } = model.position
  const id = game.obstacles.add({ kind: 'bollard', at: [x, z], radius: bollardSize.radius, base: y, bottom: 0, top: bollardSize.height })
  game.standing.set(id, model)
  return id
}
