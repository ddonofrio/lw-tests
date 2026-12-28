import assert from 'node:assert/strict'
import test from 'node:test'
import { Box3, Raycaster, Vector3 } from 'three'
import { createMirageF1 } from '../src/editor/mirage-f1.ts'

test('the display aircraft is full-size and sits at its local belly mount', () => {
  const aircraft = createMirageF1()
  aircraft.updateMatrixWorld(true)
  assert.deepEqual(aircraft.position.toArray(), [0, 0, 0])
  assert.deepEqual(aircraft.quaternion.toArray(), [0, 0, 0, 1])
  const { min, max } = new Box3().setFromObject(aircraft)
  assert.ok(Math.abs(max.z - min.z - 15.3) < 0.05)
  assert.ok(Math.abs(max.x - min.x - 8.4) < 0.05)
  assert.ok(max.y > 3.4 && max.y < 4.2)

  const hit = (origin, direction) => new Raycaster(new Vector3(...origin), new Vector3(...direction)).intersectObject(aircraft)[0]
  assert.ok(hit([0, -1, 0], [0, 1, 0]).point.length() < 0.02, 'the belly meets the support')
  assert.ok(hit([0, 0.79, 9], [0, 0, -1]).point.z > 7.6, 'the nose faces positive Z')
  const exhaust = hit([0, 0.87, -9], [0, 0, 1]).point
  assert.ok(exhaust.z > -7.44 && exhaust.z < -7, 'the nozzle is visibly recessed')
  assert.ok(hit([0, 5, -6.4], [0, -1, 0]).point.y > 3.4, 'the single fin stands above the aft fuselage')
  for (const x of [-3.5, 3.5]) {
    assert.ok(hit([x, 4, -1.65], [0, -1, 0]).point.y > 1, 'the swept wings are mounted high')
    assert.ok(hit([x, 4, 0.6], [0, -1, 0]) === undefined, 'the outer wing is swept aft')
  }
})

test('the aircraft batches solid geometry and markings without textures', () => {
  const aircraft = createMirageF1()
  const meshes = []
  aircraft.traverse(object => {
    if (object.isMesh) meshes.push(object)
  })
  assert.ok(meshes.length > 0 && meshes.length <= 2)
  let triangles = 0
  for (const { geometry, material } of meshes) {
    const positions = geometry.getAttribute('position')
    triangles += (geometry.index?.count ?? positions.count) / 3
    assert.equal(material.transparent, false)
    assert.equal(material.map, null)
    assert.equal(geometry.getAttribute('color').count, positions.count)
  }
  assert.ok(triangles <= 1800, `triangle budget: ${triangles}`)
})
