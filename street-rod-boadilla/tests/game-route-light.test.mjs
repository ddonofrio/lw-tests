import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Scene } from 'three'
import { createTrack } from '../src/track.ts'
import { createRoute } from '../src/game/ai/route.ts'
import { createRouteLight } from '../src/game/route-light.ts'

const track = createTrack({
  version: 1,
  name: 'Bend',
  points: [
    [0, 0],
    [75, 0],
    [75, 180],
  ],
  checkpoints: [],
})
const slope = (x, z) => 4 + 0.05 * x - 0.03 * z
const visible = light => light.group.children.filter(mesh => mesh.visible)

function range(mesh) {
  const { drawRange, index } = mesh.geometry
  const uv = mesh.geometry.getAttribute('uv')
  return [uv.getY(index.getX(drawRange.start)), uv.getY(index.getX(drawRange.start + drawRange.count - 1))]
}

test('the local guide wraps around a bend for 100 road metres and samples the actual ground once', () => {
  let samples = 0
  const light = createRouteLight(track, (x, z) => {
    samples++
    return slope(x, z)
  })
  const scene = new Scene()
  scene.add(light.group)
  const before = samples
  assert.equal(visible(light).length, 0)
  light.update({ branch: 0, distance: 25 }, [25, 3])
  const [mesh] = visible(light)
  const vertices = mesh.geometry.getAttribute('position'),
    uv = mesh.geometry.getAttribute('uv')
  assert.deepEqual(range(mesh), [25, 125])
  assert.equal(mesh.material.depthWrite, false)
  assert.equal(mesh.material.depthTest, true)
  let centres = 0
  for (let i = 0; i < vertices.count; i++) {
    const x = vertices.getX(i),
      y = vertices.getY(i),
      z = vertices.getZ(i)
    assert.ok(y > slope(x, z) && y - slope(x, z) < 0.07)
    if (uv.getX(i) === 0) {
      centres++
      assert.deepEqual([x, z], track.sample(uv.getY(i)).point)
    }
  }
  assert.ok(centres >= 255)
  light.update({ branch: 0, distance: 245 })
  assert.deepEqual(range(mesh), [245, 255])
  light.update({ branch: 0, distance: 0 }, [-10, 1])
  assert.deepEqual(range(mesh), [0, 90])
  assert.equal(samples, before)
  light.update(undefined)
  assert.equal(visible(light).length, 0)
  light.dispose()
  assert.equal(scene.children.length, 0)
})

test('the guide shows either way around the island, then sticks to the driver’s route', () => {
  const track = createTrack(JSON.parse(readFileSync('public/tracks/track-1-v1-draft.json', 'utf8')))
  const route = createRoute(track)
  const light = createRouteLight(track, slope)
  const approach = track.legs[0].lengthMeters
  light.update({ branch: 0, distance: approach - 25 })
  assert.ok(visible(light).includes(light.group.children[1]))
  assert.ok(visible(light).includes(light.group.children[2]))
  for (const branch of [0, 1]) {
    light.update({ branch, distance: approach + 15 })
    assert.deepEqual(visible(light), [light.group.children[1 + branch], light.group.children[3]])
    light.update({ branch, distance: route.branches[branch].length - 12 })
    assert.deepEqual(visible(light), [light.group.children[3]])
  }
  light.dispose()
})
