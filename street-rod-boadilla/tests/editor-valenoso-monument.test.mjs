import assert from 'node:assert/strict'
import test from 'node:test'
import { Box3, Group, Mesh, Vector3 } from 'three'
import { tileCoordinates } from '../src/editor/terrain.ts'
import { createValenosoMonument, valenosoTile } from '../src/editor/valenoso-monument.ts'

test('the Valenoso monument is grounded on its tile with the aircraft mounted at the surveyed pose', () => {
  const ground = (x, z) => 139 + 0.05 * (x + 1852.3) + 0.03 * (z + 534.24)
  const aircraft = new Group()
  const monument = createValenosoMonument(ground, aircraft)
  monument.updateMatrixWorld(true)

  const { x, z } = monument.position
  assert.equal(tileCoordinates(x, z).join('_'), valenosoTile)
  assert.equal(valenosoTile, '-5_-2')
  assert.ok(Math.hypot(x + 1852.3, z + 534.24) < 3)
  const support = monument.children.find(child => child instanceof Mesh)
  assert.ok(support.castShadow && support.receiveShadow)
  assert.equal(monument.children.filter(child => child instanceof Mesh).length, 1)
  const bounds = new Box3().setFromObject(support)
  assert.ok(bounds.min.y < ground(bounds.min.x, bounds.min.z))
  assert.ok(bounds.min.y < ground(bounds.max.x, bounds.max.z))
  assert.ok(bounds.max.y - ground(x, z) > 5 && bounds.max.y - ground(x, z) < 8)
  assert.ok(Math.abs(aircraft.getWorldPosition(new Vector3()).y - bounds.max.y) < 0.01)

  const nose = new Vector3(0, 0, 1).applyQuaternion(aircraft.quaternion)
  const degrees = 180 / Math.PI
  assert.ok(Math.abs(Math.atan2(nose.x, -nose.z) * degrees + 120) < 0.01)
  assert.ok(Math.abs(Math.asin(nose.y) * degrees - 15) < 0.01)
})
