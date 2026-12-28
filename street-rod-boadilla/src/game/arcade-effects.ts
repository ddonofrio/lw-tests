import * as THREE from 'three'
import type { ArcadeSession } from './arcade-session.ts'
import { createObstacles, lineOfSight } from './collision.ts'
import { chaseCamera } from './chase.ts'
import { createStarter } from './starter.ts'
import { createSkidMarks } from './skid-marks.ts'
import { createParticles } from './particles.ts'
import { createDebris } from './debris.ts'
import { createOilTrail, createFireTrail } from './ground-ribbon.ts'
import { createExhaust } from './exhaust.ts'
import { createFireballs } from './fireball.ts'
import { createGroundDecals } from './ground-decals.ts'
import { createFlash } from './flash.ts'
import { createFailureEffects } from './failure-effects.ts'
import { createProps } from './props.ts'
import { createGroundScars } from './ground-scars.ts'
import { createFallShadows } from './fall-shadows.ts'
import { createDriver } from './driver-show.ts'
import { createWallMarks } from './wall-marks.ts'
import type { Skin, Piece } from './wall-effects.ts'
import { createBreakage, blockAt } from './walls.ts'
import { createCrashEffects } from './crash-effects.ts'
import { createGlassPebbles } from './glass-pebbles.ts'
import { createLooseParts } from './loose-parts.ts'
import { createLimpingWheels } from './limping-wheels.ts'
import { createDamageEffects } from './damage-effects.ts'
import { createRadiatorSteam } from './radiator-steam.ts'
import { createWreckEffects } from './wreck-effects.ts'
import { createWreckFire } from './wreck-fire.ts'
import { createSootMarks } from './soot-marks.ts'
import { createSetPieces } from './set-pieces.ts'
import { createCrashComboShows } from './crash-combo-shows.ts'
import { createCrashTouchShows } from './crash-touch-shows.ts'
import { createSurfaceEffects } from './surface-effects.ts'

export function mountEffects(game: ArcadeSession) {
  const obstacles = createObstacles()
  const chase = chaseCamera(game.camera, game.surface, lineOfSight(obstacles))

  const starter = createStarter(game.course, game.surface)
  game.map.scene.add(starter.group)
  game.active.addEventListener('abort', starter.dispose, { once: true })
  const marks = createSkidMarks()
  game.map.scene.add(marks.mesh)
  game.active.addEventListener('abort', marks.dispose, { once: true })
  const particles = createParticles()
  game.map.scene.add(particles.mesh)
  game.active.addEventListener('abort', particles.dispose, { once: true })
  const debris = createDebris(game.surface)
  game.map.scene.add(debris.mesh)
  game.active.addEventListener('abort', debris.dispose, { once: true })
  const oil = createOilTrail()
  game.map.scene.add(oil.mesh)
  game.active.addEventListener('abort', oil.dispose, { once: true })
  const fire = createFireTrail()
  game.map.scene.add(fire.mesh)
  game.active.addEventListener('abort', fire.dispose, { once: true })
  const exhaust = createExhaust(particles, { pop: strength => game.sound.pop(strength) })
  const fireballs = createFireballs(),
    decals = createGroundDecals(game.surface),
    flash = createFlash()
  game.map.scene.add(fireballs.group, decals.mesh, flash.mesh)
  for (const { dispose } of [fireballs, decals, flash]) game.active.addEventListener('abort', dispose, { once: true })
  return { obstacles, chase, starter, marks, particles, debris, oil, fire, exhaust, fireballs, decals, flash }
}

export function mountFailures(game: ArcadeSession) {
  const effects = createFailureEffects({
    particles: game.particles,
    debris: game.debris,
    props: createProps(game.surface),
    oil: game.oil,
    fire: game.fire,
    fireballs: game.fireballs,
    decals: game.decals,
    flash: game.flash,
    scene: game.map.scene,
    ground: game.surface,
    sound: game.sound,
    car: game.car,
    camera: game.chase,
  })
  return { effects }
}

export function mountDriver(game: ArcadeSession) {
  const scars = createGroundScars(game.surface)
  const shadows = createFallShadows(game.surface)
  game.map.scene.add(scars.group, shadows.mesh)
  for (const { dispose } of [scars, shadows]) game.active.addEventListener('abort', dispose, { once: true })
  const driver = createDriver({
    car: game.car,
    scene: game.map.scene,
    ground: game.surface,
    view: game.camera.position,
    kerbs: game.map.kerbs,
    particles: game.particles,
    shadows,
    sound: game.sound,
  })
  driver.group.visible = false
  game.active.addEventListener('abort', driver.dispose, { once: true })
  return { scars, shadows, driver }
}

export function mountWalls(game: ArcadeSession) {
  const wallMarks = createWallMarks(),
    skins = new Map<number, Skin>(game.faces),
    breakage = createBreakage()
  // Take the drawn blocks of a low wall or a hedge out of the map, `reach` more on each side of a point.
  const breakOff = (id: number, x: number, z: number, reach: number) => {
    const barrier = game.pieces.get(id),
      found: Piece[] = []
    if (!barrier) return found
    const { from, to, width, blocks } = barrier,
      angle = Math.atan2(to[1] - from[1], to[0] - from[0]),
      step = blockAt(barrier, x, z)?.long ?? 0
    for (let i = -reach; i <= reach; i++) {
      const block = blockAt(barrier, x + i * step * Math.cos(angle), z + i * step * Math.sin(angle))
      if (block && breakage.take(blocks![block.index])) found.push({ x: block.x, z: block.z, angle, long: block.long, wide: width })
    }
    if (found.length) game.map.refreshShadows()
    return found
  }
  game.map.scene.add(wallMarks.group)
  return { wallMarks, skins, breakage, breakOff }
}

export function mountCrashes(game: ArcadeSession) {
  const crashes = createCrashEffects({
    models: game.models,
    scars: game.scars,
    car: game.car,
    particles: game.particles,
    debris: game.debris,
    shadows: game.shadows,
    sound: game.sound,
    camera: game.chase,
    refreshShadows: game.map.refreshShadows,
    walls: game.skins,
    marks: game.wallMarks,
    breakOff: game.breakOff,
  })
  game.active.addEventListener('abort', crashes.dispose, { once: true })
  return { crashes }
}

export function mountDamage(game: ArcadeSession) {
  const pebbles = createGlassPebbles(game.surface)
  game.map.scene.add(pebbles.mesh)
  game.active.addEventListener('abort', pebbles.dispose, { once: true })
  const loose = createLooseParts({
    car: game.car,
    scene: game.map.scene,
    ground: game.surface,
    particles: game.particles,
    sound: game.sound,
    sight: lineOfSight(game.obstacles, 0.12),
  })
  game.active.addEventListener('abort', loose.dispose, { once: true })
  const limping = createLimpingWheels({
    car: game.car,
    scene: game.map.scene,
    ground: game.surface,
    particles: game.particles,
    debris: game.debris,
    sound: game.sound,
    sight: lineOfSight(game.obstacles, 0.3),
  })
  game.map.scene.add(limping.marks)
  game.active.addEventListener('abort', limping.dispose, { once: true })
  const wounds = createDamageEffects({
    car: game.car,
    particles: game.particles,
    debris: game.debris,
    pebbles,
    loose,
    wheels: limping,
    steam: createRadiatorSteam({ car: game.car, particles: game.particles, sound: game.sound }),
    sound: game.sound,
  })
  return { wounds }
}

export function mountFinale(game: ArcadeSession) {
  // The marks of a wreck stay for the rest of the run, so they have a pool of their own.
  const stains = createGroundDecals(game.surface, 16)
  const blaze = createFireballs(5)
  // The plinth stands out from the rest of the wall.
  const faceOf = (skin?: Skin) => skin && (skin.plinth.top > 0 ? Math.max(skin.front, skin.plinth.front) : skin.front)
  game.map.scene.add(stains.mesh, blaze.group)
  const finale = createWreckEffects({
    car: game.car,
    scene: game.map.scene,
    view: game.camera.position,
    ground: game.surface,
    particles: game.particles,
    decals: stains,
    sound: game.sound,
    fire: createWreckFire({
      car: game.car,
      scene: game.map.scene,
      view: game.camera.position,
      ground: game.surface,
      particles: game.particles,
      decals: stains,
      lights: game.decals,
      fireballs: blaze,
      flash: game.flash,
      debris: game.debris,
      soot: createSootMarks(),
      front: id => faceOf(game.faces.get(id)),
      sound: game.sound,
      camera: game.chase,
    }),
    pieces: createSetPieces({
      car: game.car,
      scene: game.map.scene,
      models: game.models,
      ground: game.surface,
      particles: game.particles,
      debris: game.debris,
      sound: game.sound,
      camera: game.chase,
      refreshShadows: game.map.refreshShadows,
    }),
  })
  for (const { dispose } of [stains, blaze, finale]) game.active.addEventListener('abort', dispose, { once: true })
  return { finale }
}

export function mountSurfaceEffects(game: ArcadeSession) {
  const together = createCrashComboShows({
    car: game.car,
    scene: game.map.scene,
    ground: game.surface,
    particles: game.particles,
    debris: game.debris,
    sound: game.sound,
    camera: game.chase,
  })
  game.active.addEventListener('abort', together.dispose, { once: true })
  const touches = createCrashTouchShows({
    car: game.car,
    scene: game.map.scene,
    ground: game.surface,
    particles: game.particles,
    debris: game.debris,
    sound: game.sound,
  })
  game.active.addEventListener('abort', touches.dispose, { once: true })
  const underfoot = createSurfaceEffects({ particles: game.particles, debris: game.debris, sound: game.sound, camera: game.chase })
  game.map.scene.add(underfoot.group)
  game.active.addEventListener('abort', underfoot.dispose, { once: true })
  const backward = new THREE.Vector3()
  return { together, touches, underfoot, backward }
}
