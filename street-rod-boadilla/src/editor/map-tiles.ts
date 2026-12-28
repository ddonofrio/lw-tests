import * as THREE from 'three'
import { type MapSession, baseUrl, type Tile, exportDir, readModel, disposeModel, detailRadius, maxRequests } from './map.ts'
import { tileOrigin, tileSize, tileCoordinates } from './terrain.ts'
import { surfaceOverlapsTile, isCorridorTreeZone, applyCorridorSurfaceLayers } from './corridor-surfaces.ts'
import { replaceTileBuildings } from './map-scenery.ts'
import { coversTree } from './standing.ts'
import { valenosoTile, createValenosoMonument } from './valenoso-monument.ts'
import { createMirageF1 } from './mirage-f1.ts'
import { removeOverlappingRoadFurniture } from './corridor-furniture.ts'
import { updateLighting } from './map-lighting.ts'

export async function request(world: MapSession, path: string) {
  const response = world.assets ? await world.assets(path, world.signal) : await fetch(baseUrl + path, { signal: world.signal })
  if (!response.ok) throw new Error(`Could not load ${path} (${response.status})`)
  return response
}

export async function json<T>(world: MapSession, path: string): Promise<T> {
  return (await world.request(path)).json()
}

export async function bytes(world: MapSession, path: string) {
  return (await world.request(path)).arrayBuffer()
}

export async function image(world: MapSession, path: string) {
  const url = world.assets ? URL.createObjectURL(await (await world.request(path)).blob()) : baseUrl + path
  try {
    world.signal.throwIfAborted()
    const texture = await world.loader.loadAsync(url)
    if (world.signal.aborted) texture.dispose()
    world.signal.throwIfAborted()
    texture.colorSpace = THREE.SRGBColorSpace
    return texture
  } finally {
    if (world.assets) URL.revokeObjectURL(url)
  }
}

export async function initialImage(world: MapSession, path: string) {
  const texture = await world.image(path)
  if (world.initialLoadFailed) texture.dispose()
  else world.initialTextures.push(texture)
  return texture
}

export function release(world: MapSession, id: string, tile: Tile) {
  releaseTile(world.scene, world.terrain, id, tile)
}

export async function loadTile(world: MapSession, id: string) {
  const [ground, model, vegetation] = await Promise.allSettled([
    world.image(`${exportDir}/terrain/${id}.webp`),
    world.objects.has(id) ? world.bytes(`${exportDir}/objects/${id}.glb.gz`).then(data => readModel(data, world.gltf, world.signal)) : null,
    world.trees.has(id) ? world.bytes(`trees/${id}.bin`) : null,
  ])
  if (
    world.disposed ||
    world.signal.aborted ||
    !world.wanted.has(id) ||
    ground.status === 'rejected' ||
    model.status === 'rejected' ||
    vegetation.status === 'rejected'
  ) {
    if (ground.status === 'fulfilled') ground.value.dispose()
    if (model.status === 'fulfilled' && model.value) disposeModel(model.value)
    if (ground.status === 'rejected') throw ground.reason
    if (model.status === 'rejected') throw model.reason
    if (vegetation.status === 'rejected') throw vegetation.reason
    return
  }

  attachTile(world, id, ground, model, vegetation)
}

function attachTile(
  world: MapSession,
  id: string,
  ground: PromiseFulfilledResult<THREE.Texture<HTMLImageElement>>,
  model: PromiseFulfilledResult<THREE.Group | null>,
  vegetation: PromiseFulfilledResult<ArrayBuffer | null>,
) {
  const [x, z] = tileOrigin(id)
  const inCorridor = surfaceOverlapsTile(world.streetSurface.bounds, x, z, tileSize)
  const tileBands = world.bands.filter(band => surfaceOverlapsTile(band.layer.bounds, x, z, tileSize))
  const blockReplacements = [
    world.blocks[id],
    ...world.bands.flatMap(({ frontage }) => [frontage.tiles[id], frontage.envelopes?.[id]]),
  ].filter(plan => plan !== undefined)
  if (model.value && blockReplacements.length) {
    replaceTileBuildings(ground, model, blockReplacements)
  }
  const tile = {
    model: model.value,
    trees: vegetation.value
      ? world.treesLayer.tile(
          id,
          vegetation.value,
          world.terrain.ground,
          (x, z) =>
            coversTree(
              {
                ...world.corridors,
                nacedero: inCorridor ? world.corridorSurfaces : undefined,
                bands: tileBands.map(band => band.surfaces),
              },
              x,
              z,
            ),
          (x, z) => tileBands.some(({ surfaces }) => isCorridorTreeZone(surfaces, x, z)),
        )
      : [],
    monument: id === valenosoTile ? createValenosoMonument(world.terrain.ground, createMirageF1()) : undefined,
  }
  displayTile(world, id, ground.value, tile, inCorridor, tileBands)
}

function displayTile(
  world: MapSession,
  id: string,
  texture: THREE.Texture<HTMLImageElement>,
  tile: Tile,
  inCorridor: boolean,
  tileBands: MapSession['bands'],
) {
  world.terrain.addDetail(id, texture)
  if (tile.model) {
    if (inCorridor || tileBands.length) {
      const layers = tileBands.map(band => band.layer)
      if (inCorridor) layers.unshift(world.streetSurface)
      tile.model.traverse(object => {
        if (object instanceof THREE.Mesh && object.name === 'RoadMarkings') {
          applyCorridorSurfaceLayers(object.material, layers, 'hide replaced road paint', 'if (streetSurface.a > 0.3) discard;')
        }
      })
      removeOverlappingRoadFurniture(
        tile.model,
        inCorridor ? world.corridorSurfaces : undefined,
        world.corridorSurvey.roundabout.center,
        tileBands.map(band => band.surfaces),
      )
    }
    world.scene.add(tile.model)
  }
  if (tile.monument) world.scene.add(tile.monument)
  for (const tree of tile.trees) world.scene.add(tree)
  world.resident.set(id, tile)
  for (const [mesh, index] of world.lifted.flatMap(spot => (spot.tile === id ? world.drawnAt(spot) : []))) world.hide(mesh, index)
  world.sun.shadow.needsUpdate = true
}

export function schedule(world: MapSession) {
  if (world.disposed || world.signal.aborted) return
  scheduleTiles(
    world.signal,
    world.resident,
    world.pending,
    world.failed,
    world.readinessChecks,
    world.disposed,
    world.wanted,
    world.loadTile,
    world.schedule,
  )
}

export function update(world: MapSession, x: number, y: number, z: number) {
  if (world.disposed || world.signal.aborted) return
  const seconds = performance.now() / 1000
  for (const animate of world.fixtureAnimations) animate(seconds)
  world.fountain.update(seconds, x, z)
  const [col, row] = tileCoordinates(x, z)
  updateLighting(world.fog, world.sun, world.sunDirection, world.terrain, world.previousCol, x, y, z)
  if (col === world.previousCol && row === world.previousRow) return
  world.previousCol = col
  world.previousRow = row
  world.wanted = nearbyTiles(world.origins, world.wanted, x, z)
  evictTiles(world.resident, world.failed, world.wanted, world.release)
  world.schedule()
  for (const check of world.readinessChecks) check()
}

export function whenReady(world: MapSession, radius = detailRadius) {
  return new Promise<void>((resolve, reject) => {
    function check() {
      let error: unknown
      let incomplete = false
      if (world.signal.aborted) error = world.signal.reason
      else if (world.disposed) error = new DOMException('The map was disposed', 'AbortError')
      else {
        ;({ error, incomplete } = checkReadiness(world.resident, world.failed, world.wanted, radius, error, incomplete))
        if (!error && incomplete) return
      }
      world.readinessChecks.delete(check)
      world.signal.removeEventListener('abort', check)
      if (error) reject(error)
      else resolve()
    }
    world.readinessChecks.add(check)
    world.signal.addEventListener('abort', check, { once: true })
    check()
  })
}

function nearbyTiles(origins: Map<string, readonly [number, number]>, wanted: Map<string, number>, x: number, z: number) {
  const nearby: { id: string; distance: number }[] = []
  for (const [id, [left, top]] of origins) {
    const distance = Math.hypot(left + tileSize / 2 - x, top + tileSize / 2 - z)
    if (distance < detailRadius) nearby.push({ id, distance })
  }
  nearby.sort((a, b) => a.distance - b.distance)
  wanted = new Map(nearby.map(({ id, distance }) => [id, distance]))
  return wanted
}

function evictTiles(
  resident: Map<string, Tile>,
  failed: Set<string>,
  wanted: Map<string, number>,
  release: (id: string, tile: Tile) => void,
) {
  for (const [id, tile] of resident) {
    if (wanted.has(id)) continue
    release(id, tile)
    resident.delete(id)
  }
  for (const id of failed) {
    if (!wanted.has(id)) failed.delete(id)
  }
}

function scheduleTiles(
  signal: AbortSignal,
  resident: Map<string, Tile>,
  pending: Set<string>,
  failed: Set<string>,
  readinessChecks: Set<() => void>,
  disposed: boolean,
  wanted: Map<string, number>,
  loadTile: (id: string) => Promise<void>,
  schedule: () => void,
) {
  for (const id of wanted.keys()) {
    if (pending.size >= maxRequests) break
    if (resident.has(id) || pending.has(id) || failed.has(id)) continue
    pending.add(id)
    loadTile(id)
      .catch(error => {
        if (disposed || signal.aborted || !wanted.has(id)) return
        failed.add(id)
        console.warn(`Could not load map tile ${id}`, error)
      })
      .finally(() => {
        pending.delete(id)
        schedule()
        for (const check of readinessChecks) check()
      })
  }
}

function checkReadiness(
  resident: Map<string, Tile>,
  failed: Set<string>,
  wanted: Map<string, number>,
  radius: number,
  error: unknown,
  incomplete: boolean,
) {
  for (const [id, distance] of wanted) {
    if (distance >= radius) break
    if (failed.has(id)) {
      error = new Error(`Required map tile ${id} failed to load`)
      break
    }
    if (!resident.has(id)) incomplete = true
  }
  return { error, incomplete }
}

function releaseTile(
  scene: THREE.Scene<THREE.Object3DEventMap>,
  terrain: {
    group: THREE.Group<THREE.Object3DEventMap>
    ground: (x: number, z: number) => number
    addDetail: (id: string, texture: THREE.Texture) => void
    removeDetail: (id: string) => void
    dispose: () => void
  },
  id: string,
  tile: Tile,
) {
  terrain.removeDetail(id)
  if (tile.model) {
    scene.remove(tile.model)
    disposeModel(tile.model)
  }
  if (tile.monument) {
    scene.remove(tile.monument)
    disposeModel(tile.monument)
  }
  for (const tree of tile.trees) {
    scene.remove(tree)
    tree.dispose()
  }
}
