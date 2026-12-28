import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Matrix4, Texture } from 'three'
import { createTreeLayer } from '../src/editor/features.ts'
import { crownWidth, readTrees } from '../src/editor/standing.ts'

function treeTile(points, height = 5) {
  const bytes = new ArrayBuffer(points.length * 6)
  const view = new DataView(bytes)
  for (const [index, [x, z]] of points.entries()) {
    view.setInt16(index * 6, Math.round(x * 10), true)
    view.setInt16(index * 6 + 2, Math.round(z * 10), true)
    view.setInt16(index * 6 + 4, height * 10, true)
  }
  return bytes
}

function instances(meshes) {
  const matrix = new Matrix4()
  const trees = new Map()
  for (const mesh of meshes) {
    for (let index = 0; index < mesh.count; index++) {
      mesh.getMatrixAt(index, matrix)
      const { elements } = matrix
      trees.set(`${elements[12].toFixed(1)},${elements[14].toFixed(1)}`, { mesh, matrix: matrix.clone() })
    }
  }
  return trees
}

test('trees get conical meshes for 40 m on both sides and around both ends', () => {
  const points = [
    [150, 140],
    [150, 60],
    [60, 100],
    [240, 100],
    [150, 140.1],
    [59.9, 100],
    [240.1, 100],
  ]
  const atlas = new Texture()
  const layer = createTreeLayer(atlas, [
    [100, 100],
    [200, 100],
  ])
  const tile = treeTile(points)
  const drawn = instances(
    layer.tile(
      '0_0',
      tile,
      () => 17,
      () => false,
      () => false,
    ),
  )
  const conifer = layer.single(5, 2).children[0].geometry

  assert.equal(drawn.size, points.length)
  for (const [index, { x, z, species }] of readTrees('0_0', tile).entries()) {
    const { mesh, matrix } = drawn.get(`${x.toFixed(1)},${z.toFixed(1)}`)
    assert.equal(matrix.elements[13], 17, `tree ${index} keeps its ground level`)
    assert.equal(matrix.elements[5], 5, `tree ${index} keeps its height`)
    assert.ok(Math.abs(Math.hypot(matrix.elements[0], matrix.elements[2]) - crownWidth(5, species)) < 1e-5)
    if (index < 4) {
      assert.ok(mesh.geometry === conifer, `tree ${index} should use the existing conical mesh`)
      assert.equal(mesh.castShadow, true)
      assert.equal(mesh.isInstancedMesh, true)
    } else {
      assert.equal(mesh.material.map, atlas, `tree ${index} is outside the corridor`)
    }
  }
  layer.dispose()
  atlas.dispose()
})

test('the saved Track 2 route promotes exported trees by Pedro González and preserves existing street meshes', () => {
  const { points } = JSON.parse(readFileSync(new URL('../public/tracks/track-2.json', import.meta.url)))
  const raw = Uint8Array.from(readFileSync(new URL('../public/trees/0_-2.bin', import.meta.url))).buffer
  const atlas = new Texture()
  const baseline = createTreeLayer(atlas)
  const layer = createTreeLayer(atlas, points)
  const onRoad = (x, z) => x === 396 && z === -489.2
  const streetTree = (x, z) => x === 396 && z === -489.2
  const treeKey = '396.0,-489.2'
  const draw = (trees, blocked = () => false, street = () => false) => instances(trees.tile('0_-2', raw, () => 0, blocked, street))

  assert.equal(draw(baseline).get(treeKey).mesh.material.map, atlas)
  assert.ok(draw(layer).get(treeKey).mesh.geometry === layer.single(5, 2).children[0].geometry)
  assert.equal(draw(layer, onRoad).has(treeKey), false)
  const before = draw(baseline, undefined, streetTree).get(treeKey)
  const after = draw(layer, undefined, streetTree).get(treeKey)
  assert.deepEqual(after.matrix.elements, before.matrix.elements)
  assert.deepEqual(after.mesh.geometry.attributes.position.array, before.mesh.geometry.attributes.position.array)

  baseline.dispose()
  layer.dispose()
  atlas.dispose()
})

test('the corridor reaches trees across a tile boundary and measures to a segment rather than its bounds', () => {
  const atlas = new Texture()
  const layer = createTreeLayer(atlas, [
    [380, 380],
    [395, 395],
  ])
  const tile = treeTile([
    [0, 0],
    [30, 30],
    [80, 80],
  ])
  const drawn = instances(
    layer.tile(
      '1_1',
      tile,
      () => 0,
      () => false,
      () => false,
    ),
  )

  assert.equal(drawn.get('400.0,400.0').mesh.material.map, null)
  assert.equal(drawn.get('430.0,430.0').mesh.material.map, atlas)
  assert.equal(drawn.get('480.0,480.0').mesh.material.map, atlas)

  layer.dispose()
  atlas.dispose()
})
