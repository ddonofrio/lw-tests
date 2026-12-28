import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { createClaudia } from '../src/characters/claudia.ts'

const near = (a, b, precision = 1e-5) => assert.ok(Math.abs(a - b) < precision, `${a} differs from ${b}`)
const point = (attribute, i) => new THREE.Vector3().fromBufferAttribute(attribute, i)

test('Claudia has one skinned body and one black-and-white scarf within the character budget', t => {
  const claudia = createClaudia()
  t.after(() => claudia.dispose())
  const meshes = []
  claudia.group.traverse(object => {
    if (object.isMesh) meshes.push(object)
  })
  assert.deepEqual(meshes, [claudia.figure.mesh, claudia.scarf])
  assert.ok(claudia.figure.mesh.isSkinnedMesh)
  assert.ok(claudia.figure.triangles <= 17000)
  assert.ok(claudia.scarf.geometry.index.count / 3 <= 400)
  const checker = claudia.scarf.material.map.image
  for (let y = 0; y < checker.height; y++)
    for (let x = 0; x < checker.width; x++) {
      const i = (y * checker.width + x) * 4
      assert.ok((x + y) % 2 ? checker.data[i] < 40 : checker.data[i] > 220)
    }
  const bounds = new THREE.Box3().setFromObject(claudia.figure.mesh, true)
  near(bounds.min.y, 0)
  assert.ok(bounds.max.y > 1.95 && bounds.max.y < 2.25, `height ${bounds.max.y}`)
})

test('Claudia raises and shakes the scarf, then lowers it with the finish gesture and keeps both feet planted', t => {
  const { figure, scarf, setPose, dispose } = createClaudia()
  t.after(dispose)
  const positions = scarf.geometry.attributes.position
  const hand = () => figure.bones.fingersL.getWorldPosition(new THREE.Vector3())
  const feet = () =>
    ['footL', 'footR'].flatMap(name => {
      const foot = figure.bones[name]
      const sole = foot.localToWorld(new THREE.Vector3(0, -0.09, 0))
      near(sole.y, 0)
      return [sole.x, sole.z]
    })
  const snapshot = () => [...positions.array, ...hand().toArray()]

  setPose(0, 0, 0)
  const rest = snapshot()
  const stance = feet()
  near((stance[0] + stance[2]) / 2, 0)
  near((stance[1] + stance[3]) / 2, 0)
  const hangingHand = hand()
  const hanging = new THREE.Box3().setFromBufferAttribute(positions)
  assert.ok(hangingHand.y - hanging.min.y > 0.6 && hanging.min.y > 0)

  const wave = assertRaised(setPose, positions, hand, snapshot, hangingHand)
  feet().forEach((value, i) => near(value, stance[i]))
  setPose(0.12, 1, 1)
  assert.deepEqual(snapshot(), rest)
  setPose(0.12, 1, 0)
  assert.deepEqual(snapshot(), wave)
  setPose(0.12, 2, -1)
  assert.deepEqual(snapshot(), wave)
})

function assertRaised(setPose, positions, hand, snapshot, hangingHand) {
  setPose(0.12, 1, 0)
  const wave = snapshot()
  const high = hand()
  assert.ok(high.y > 2.15 && high.y - hangingHand.y > 1)
  const raised = new THREE.Box3().setFromBufferAttribute(positions)
  assert.ok(raised.max.x - high.x > 0.5 && raised.max.y > 2.15)
  setPose(0.35, 1, 0)
  assert.ok(high.distanceTo(hand()) > 0.08)
  // Independent flex: even after subtracting the hand's motion, the free end moves.
  const last = 3 * (positions.count - 1)
  const previousEnd = new THREE.Vector3(...wave.slice(last, last + 3)).sub(high)
  assert.ok(
    point(positions, positions.count - 1)
      .sub(hand())
      .distanceTo(previousEnd) > 0.08,
  )

  setPose(0.12, 1, 0.5)
  assert.ok(hand().y < high.y && hand().y > hangingHand.y)
  assert.ok(raised.max.y > new THREE.Box3().setFromBufferAttribute(positions).max.y)
  return wave
}

test('Claudia can be placed and turned using her group and disposal frees the scarf resources', () => {
  const claudia = createClaudia()
  const scene = new THREE.Scene()
  scene.add(claudia.group)
  const { figure, scarf, setPose } = claudia
  setPose(0.61, 1, 0.25)
  const bind = [...scarf.geometry.attributes.position.array]
  claudia.group.position.set(21, 4.5, -32)
  claudia.group.rotation.y = 1.2
  setPose(0.61, 1, 0.25)
  const actual = scarf.geometry.attributes.position.array
  bind.forEach((value, i) => near(value, actual[i]))
  const hand = figure.bones.fingersL.getWorldPosition(new THREE.Vector3())
  const first = scarf.localToWorld(point(scarf.geometry.attributes.position, 4))
  assert.ok(hand.distanceTo(first) < 0.07)
  let disposed = 0
  for (const resource of [figure.mesh.geometry, scarf.geometry, scarf.material, scarf.material.map]) {
    resource.addEventListener('dispose', () => disposed++)
  }
  claudia.dispose()
  assert.equal(scene.children.length, 0)
  assert.equal(disposed, 4)
})
