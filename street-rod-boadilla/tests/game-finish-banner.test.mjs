import assert from 'node:assert/strict'
import test from 'node:test'
import { Box3, FrontSide, Scene, Vector3 } from 'three'
import { createFinishBanner } from '../src/game/finish-banner.ts'

const gate = { point: [100, -200], direction: [0.6, 0.8] }
const placement = { across: [-3, 5], roadY: 10 }

test('the banner spans asymmetric finish edges in an upright plane facing approaching cars', () => {
  const { mesh, dispose } = createFinishBanner(gate, placement)
  const { position } = mesh.geometry.attributes
  assert.equal(mesh.geometry.index.count, 6)
  mesh.updateMatrixWorld()
  const across = []
  for (let index = 0; index < position.count; index++) {
    const { x, z } = new Vector3().fromBufferAttribute(position, index).applyMatrix4(mesh.matrixWorld)
    const dx = x - gate.point[0],
      dz = z - gate.point[1]
    assert.ok(Math.abs(dx * 0.6 + dz * 0.8) < 1e-8)
    across.push(dx * -0.8 + dz * 0.6)
  }
  assert.ok(Math.abs(Math.min(...across) + 3) < 1e-8)
  assert.ok(Math.abs(Math.max(...across) - 5) < 1e-8)
  const bounds = new Box3().setFromObject(mesh, true)
  assert.ok(Math.abs(bounds.min.y - 13.6) < 1e-6)
  assert.ok(Math.abs(bounds.max.y - 15) < 1e-6)
  const normal = new Vector3(0, 0, 1).applyQuaternion(mesh.quaternion)
  assert.ok(normal.distanceTo(new Vector3(-0.6, 0, -0.8)) < 1e-8)
  assert.equal(mesh.material.side, FrontSide)
  assert.equal(mesh.material.depthTest, true)
  assert.equal(mesh.material.depthWrite, false)
  dispose()
})

test('the sky-blue pattern alternates translucent and clear squares around a centered label', () => {
  const { mesh, dispose } = createFinishBanner(gate, placement)
  const { material } = mesh
  const { data, width, height } = material.map.image
  const pixel = (x, y) => [...data.slice((x + y * width) * 4, (x + y * width) * 4 + 4)]
  const solid = pixel(12, 12)
  assert.ok(solid[2] > solid[1] && solid[1] > solid[0])
  assert.ok(solid[3] > 0 && solid[3] < 128)
  assert.equal(pixel(36, 12)[3], 0)
  assert.equal(pixel(12, 36)[3], 0)
  assert.deepEqual(pixel(36, 36), solid)
  let minX = width,
    maxX = -1,
    minY = height,
    maxY = -1
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      if (data[(x + y * width) * 4 + 3] <= 230) continue
      minX = Math.min(minX, x)
      maxX = Math.max(maxX, x)
      minY = Math.min(minY, y)
      maxY = Math.max(maxY, y)
    }
  assert.ok(maxX - minX > 100)
  assert.ok(maxY - minY > 20)
  assert.ok(Math.abs(minX + maxX - (width - 1)) <= 1)
  assert.ok(Math.abs(minY + maxY - (height - 1)) <= 1)
  assert.equal(material.transparent, true)
  assert.equal(material.map.generateMipmaps, true)
  dispose()
})

test('disposing a banner detaches it and frees its geometry, material and texture', () => {
  const { mesh, dispose } = createFinishBanner(gate, placement)
  const scene = new Scene()
  scene.add(mesh)
  const resources = [mesh.geometry, mesh.material, mesh.material.map]
  const freed = new Set()
  for (const resource of resources) resource.addEventListener('dispose', () => freed.add(resource))
  dispose()
  assert.equal(mesh.parent, null)
  assert.deepEqual(freed, new Set(resources))
})
