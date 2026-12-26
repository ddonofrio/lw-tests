import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Box3, Color, Matrix4, Texture, Vector3 } from 'three'
import { createCascoDecoration } from '../src/editor/casco-decoration.ts'
import { corridorSurfaceAt } from '../src/editor/corridor-surfaces.ts'
import { createTerrain } from '../src/editor/terrain.ts'

const read = path => readFileSync(new URL(`../public/${path}`, import.meta.url))
const elevation = read('map-details/elevations.bin')
const { ground } = createTerrain(elevation.buffer.slice(elevation.byteOffset, elevation.byteOffset + elevation.byteLength), [], new Texture())
const surfaces = JSON.parse(read('map-details/corridors/repair-2-casco-surfaces.json'))

test('Calvo Sotelo has one recognizable striped canopy and selective façade details', () => {
  const scene = createCascoDecoration(ground)
  const canopy = scene.getObjectByName('Calvo Sotelo striped canopy')
  assert.ok(canopy?.isInstancedMesh)
  const colors = new Set()
  const color = new Color()
  for (let i = 0; i < canopy.count; i++) {
    canopy.getColorAt(i, color)
    colors.add(color.getHex())
  }
  assert.equal(colors.size, 2)
  for (const name of ['Calvo Sotelo shutters', 'Calvo Sotelo balcony flowers', 'Calvo Sotelo portal trim']) {
    assert.ok(scene.getObjectByName(name)?.isInstancedMesh, name)
  }
})

test('Calvo Sotelo canopy stays above the pedestrian path and off the carriageway', () => {
  const scene = createCascoDecoration(ground)
  const canopy = scene.getObjectByName('Calvo Sotelo striped canopy')
  assert.ok(canopy?.isInstancedMesh)
  const matrix = new Matrix4(), point = new Vector3(), bounds = new Box3()
  for (let i = 0; i < canopy.count; i++) {
    canopy.getMatrixAt(i, matrix)
    for (const x of [-.5, .5]) for (const y of [-.5, .5]) for (const z of [-.5, .5]) {
      point.set(x, y, z).applyMatrix4(matrix)
      bounds.expandByPoint(point)
      assert.notEqual(corridorSurfaceAt(surfaces, point.x, point.z), 'asphalt')
      assert.ok(point.y - ground(point.x, point.z) >= 2.4)
    }
  }
  assert.ok(bounds.getSize(point).length() < 4, 'keep the marquee over a single bay')
})

test('the checkpoint corner has a wall-mounted entrance and the low window remnants get a solid base course', () => {
  const scene = createCascoDecoration(ground)
  const entry = scene.getObjectByName('Calvo Sotelo checkpoint entrance')
  const plinths = scene.getObjectByName('Calvo Sotelo stone plinths')
  assert.ok(entry?.isInstancedMesh)
  assert.ok(plinths?.isInstancedMesh)
  const matrix = new Matrix4(), point = new Vector3()
  for (let i = 0; i < entry.count; i++) {
    entry.getMatrixAt(i, matrix)
    for (const x of [-.5, .5]) for (const z of [-.5, .5]) {
      point.set(x, 0, z).applyMatrix4(matrix)
      assert.notEqual(corridorSurfaceAt(surfaces, point.x, point.z), 'asphalt')
    }
  }
  const covers = (x, z, height) => Array.from({ length: plinths.count }).some((_, i) => {
    plinths.getMatrixAt(i, matrix)
    point.set(x, ground(x, z) + height, z).applyMatrix4(matrix.invert())
    return Math.max(Math.abs(point.x), Math.abs(point.y), Math.abs(point.z)) <= .5
  })
  assert.ok(covers(598.164, 7.754, .55), 'base below the left-hand windows')
  assert.ok(covers(574.44, 14.36, .21), 'base below the right-hand windows')
  assert.equal(covers(572.731, 15.65, .21), false, 'leave the nearby portal clear')
})
