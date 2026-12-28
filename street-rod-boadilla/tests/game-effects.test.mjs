import test from 'node:test'
import assert from 'node:assert/strict'
import { createParticles } from '../src/game/particles.ts'
import { partSizes, chunk, placeOf } from './game-effects-fixtures.mjs'
import { looseParts } from '../src/game/engine-parts.ts'
import { createDebris } from '../src/game/debris.ts'
import { Matrix4 } from 'three'
import { createGroundRibbon, createOilTrail } from '../src/game/ground-ribbon.ts'
import { createFireballs } from '../src/game/fireball.ts'
import { createGroundDecals } from '../src/game/ground-decals.ts'
import { createFlash } from '../src/game/flash.ts'

test('the particle pool overwrites its oldest entries, expires and resets', () => {
  const particles = createParticles(8)
  const { mesh } = particles
  const { geometry, material } = mesh
  const birth = i => geometry.getAttribute('a0').getW(i)
  const particle = { x: 1, y: 2, z: 3, vx: 0, vy: 0, vz: 0, life: 0.5, size: 0.1, grow: 0.2, r: 1, g: 1, b: 1, alpha: 1 }
  assert.equal(mesh.visible, false)
  for (let i = 0; i < 20; i++) particles.emit(particle)
  assert.equal(mesh.visible, true)
  assert.equal(geometry.instanceCount, 8)
  assert.deepEqual(particles.stats(), { capacity: 8, live: 8, emitted: 20 })
  assert.equal(geometry.getAttribute('a0').data.updateRanges.length, 1)
  particles.advance(0.4)
  particles.emit({ ...particle, age: 0.25 })
  assert.ok(Math.abs(birth(20 % 8) - 0.15) < 1e-6)
  particles.advance(0.2)
  assert.equal(particles.stats().live, 1)
  particles.advance(1)
  assert.equal(particles.stats().live, 0)
  particles.clear()
  assert.equal(mesh.visible, false)
  assert.equal(geometry.instanceCount, 0)
  assert.deepEqual(particles.stats(), { capacity: 8, live: 0, emitted: 0 })
  particles.emit(particle)
  assert.equal(birth(0), 0)
  const disposed = []
  for (const resource of [geometry, material]) resource.addEventListener('dispose', () => disposed.push(resource))
  particles.dispose()
  assert.equal(disposed.length, 2)
})

test('the pool uploads only the instances born since the last draw until the cursor wraps', () => {
  const particles = createParticles(8)
  const { data } = particles.mesh.geometry.getAttribute('a0')
  const particle = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 1, size: 1, grow: 1, r: 1, g: 1, b: 1, alpha: 1 }
  for (let i = 0; i < 5; i++) particles.emit(particle)
  data.clearUpdateRanges()
  particles.emit(particle)
  particles.emit(particle)
  assert.deepEqual(data.updateRanges, [{ start: 5 * 20, count: 2 * 20 }])
  particles.emit(particle)
  particles.emit(particle)
  assert.deepEqual(data.updateRanges, [{ start: 0, count: 8 * 20 }])
})

test('the loose parts are light models of recognisable size, with the big ones first', () => {
  const sizes = partSizes()
  assert.ok(Object.values(sizes).every(({ longest, triangles }) => longest > 0.15 && longest < 0.7 && triangles < 700))
  const mild = looseParts.slice(0, 10)
  for (const part of ['piston', 'rod', 'carburettor', 'airFilter']) assert.ok(mild.includes(part))
  assert.equal(looseParts.length, 24)
  assert.equal(looseParts.filter(part => part === 'piston').length, 4)
  assert.ok(looseParts.every(part => sizes[part]))
})

test('debris bounces on a slope and comes to rest on it', () => {
  const ground = (x, z) => 12 + 0.03 * x + 0.08 * z
  const debris = createDebris(ground, 1)
  const bounces = []
  debris.throw(chunk)
  const { rest } = partSizes().piston
  for (let i = 0; i < 60 * 5; i++) {
    debris.update(1 / 60, (x, y, z, speed) => bounces.push(speed))
    const { x, y, z } = placeOf(debris)
    assert.ok(y >= ground(x, z) + rest - 1e-4)
  }
  assert.ok(bounces.length >= 1 && bounces[0] > 5)
  const { x, y, z } = placeOf(debris)
  assert.ok(Math.abs(y - ground(x, z) - rest) < 0.01)
  const { elements } = debris.mesh.getMatrixAt(0, new Matrix4())
  assert.ok(elements[5] > 0.99, 'it lies flat')
})

test('debris keeps its last floor when the ground is missing', () => {
  for (const hole of [NaN, -50]) {
    let samples = 0
    const debris = createDebris(() => (samples++ ? hole : 12), 1)
    debris.throw(chunk)
    for (let i = 0; i < 120; i++) debris.update(1 / 60)
    assert.ok(Math.abs(placeOf(debris).y - 12 - partSizes().piston.rest) < 0.01)
  }
})

test('debris at rest stops asking for the ground until it is thrown again', () => {
  let samples = 0
  const debris = createDebris(() => {
    samples++
    return 0
  }, 1)
  debris.throw(chunk)
  for (let i = 0; i < 360; i++) debris.update(1 / 60)
  const settled = samples
  for (let i = 0; i < 30; i++) debris.update(1 / 60)
  assert.equal(samples, settled)
  debris.throw(chunk)
  debris.update(1 / 60)
  assert.ok(samples > settled + 1)
  debris.dispose()
})

test('the debris pool stays bounded, frees worn pieces and resets', () => {
  const debris = createDebris(() => 0, 4)
  const { mesh } = debris
  assert.equal(mesh.visible, false)
  for (let i = 0; i < 10; i++) debris.throw({ ...chunk, life: 2 })
  assert.deepEqual(debris.stats(), { capacity: 4, live: 4 })
  assert.equal(mesh.visible, true)
  debris.update(1)
  debris.update(1.1)
  assert.equal(debris.stats().live, 0)
  assert.equal(mesh.visible, false)
  debris.throw(chunk)
  debris.clear()
  assert.deepEqual(debris.stats(), { capacity: 4, live: 0 })
  assert.equal(mesh.visible, false)
  const disposed = []
  for (const resource of [mesh.geometry, mesh.material]) resource.addEventListener('dispose', () => disposed.push(resource))
  debris.dispose()
  assert.equal(disposed.length, 2)
})

test('a ground ribbon joins cross-sections, breaks when lifted and stays bounded', () => {
  const ribbon = createGroundRibbon({ capacity: 8, lifetime: 2, fade: 1, fragment: 'gl_FragColor = vec4(1.0);' })
  const {
    mesh: { geometry },
    mesh,
  } = ribbon
  const ground = (x, z) => 12 + 0.03 * x + 0.08 * z
  let x = 0
  function lay(step = 0.5) {
    x += step
    ribbon.lay(0, x, ground(x, -0.2) + 0.014, -0.2, x, ground(x, 0.2) + 0.014, 0.2, 1)
    return geometry.drawRange.count / 6
  }
  assert.equal(mesh.visible, false)
  assert.equal(lay(), 0)
  assert.equal(lay(), 1)
  assert.equal(lay(0.05), 1)
  assert.equal(lay(), 2)
  const { position } = geometry.attributes
  for (let i = 0; i < 8; i++) {
    const clearance = position.getY(i) - ground(position.getX(i), position.getZ(i))
    assert.ok(clearance > 0 && clearance < 0.025)
  }
  ribbon.lift(0)
  assert.equal(lay(), 2)
  assert.equal(lay(), 3)
  assert.equal(lay(3), 3)
  for (let i = 0; i < 20; i++) lay()
  assert.equal(geometry.drawRange.count / 6, 8)
  assert.equal(position.data.updateRanges.length, 1)
  ribbon.advance(2.1)
  assert.equal(mesh.visible, false)
  assert.equal(lay(), 0)
  assert.equal(lay(), 1)
  ribbon.clear()
  assert.equal(lay(), 0)
  const disposed = []
  for (const resource of [geometry, mesh.material]) resource.addEventListener('dispose', () => disposed.push(resource))
  ribbon.dispose()
  assert.equal(disposed.length, 2)
  createOilTrail().dispose()
})

test('fireballs reuse the oldest one, move and burn out', () => {
  const fireballs = createFireballs(3),
    { group } = fireballs
  const burning = () => group.children.filter(mesh => mesh.visible).length
  assert.equal(burning(), 0)
  for (let i = 0; i < 4; i++) {
    fireballs.ignite({ x: i, y: 1, z: 0, radius: 2, life: 1, vx: 10 })
    fireballs.advance(0.1)
  }
  assert.equal(burning(), 3)
  const [first] = group.children
  assert.ok(first.position.x > 3.8 && first.position.y > 1.1)
  fireballs.advance(1)
  assert.equal(burning(), 0)
  fireballs.ignite({ x: 0, y: 1, z: 0, radius: 2 })
  fireballs.clear()
  assert.equal(burning(), 0)
  fireballs.dispose()
})

test('ground decals stay bounded, skip missing ground and keep a scorch mark', () => {
  let height = 0
  const decals = createGroundDecals(() => height, 4),
    { mesh } = decals
  assert.equal(mesh.visible, false)
  for (const hole of [NaN, -50]) {
    height = hole
    decals.stamp('scorch', 0, 0, 3, 600)
    assert.equal(mesh.visible, false)
  }
  height = 2
  decals.stamp('ring', 0, 0, 9, 0.35)
  decals.advance(1)
  assert.equal(mesh.visible, false)
  for (let i = 0; i < 6; i++) decals.stamp('scorch', i, 0, 3, 600)
  assert.equal(mesh.geometry.instanceCount, 4)
  decals.advance(100)
  assert.equal(mesh.visible, true)
  decals.clear()
  assert.equal(mesh.visible, false)
  decals.dispose()
})

test('the flash is short, never repeats within a second and respects reduced motion', () => {
  const flash = createFlash(),
    { mesh } = flash
  const { opacity } = mesh.material.uniforms
  flash.flash(1)
  assert.equal(mesh.visible, true)
  assert.equal(opacity.value, 0.35)
  flash.advance(0.19, false)
  assert.equal(mesh.visible, false)
  flash.flash(1)
  flash.advance(0.01, false)
  assert.equal(mesh.visible, false)
  flash.advance(1, false)
  flash.flash(1)
  flash.advance(0.01, true)
  assert.equal(mesh.visible, false)
  assert.equal(mesh.renderOrder, 1000)
  assert.equal(mesh.material.depthTest, false)
  flash.dispose()
})
