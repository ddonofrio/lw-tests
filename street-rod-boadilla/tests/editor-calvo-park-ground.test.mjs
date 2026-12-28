import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import * as THREE from 'three'
import { createTerrain } from '../src/editor/terrain.ts'

const elevation = readFileSync(new URL('../public/map-details/elevations.bin', import.meta.url))
const raw = elevation.buffer.slice(elevation.byteOffset, elevation.byteOffset + elevation.byteLength)

test('Calvo park tints are corrected only on the park tile, at both terrain levels of detail', () => {
  const overview = new THREE.Texture()
  const tile = '1_0'
  const atlas = new THREE.Texture()
  const bounds = new THREE.Vector4(528, 50, 30, 30)
  const layer = { texture: atlas, bounds, atlas: bounds, axis: new THREE.Vector2(1, 0) }
  const terrain = createTerrain(raw, ['1_-1', tile, '2_0'], overview, undefined, [layer])
  try {
    const [beforeTile, park, afterTile] = terrain.group.children
    assert.equal(beforeTile.material, afterTile.material)
    assert.notEqual(park.material, beforeTile.material, 'the park must have its own visual material')
    const ground = [terrain.ground(578.72, 52.92), terrain.ground(539.27, 71.97)]
    const overviewMaterial = park.material
    const detail = new THREE.Texture()
    terrain.addDetail(tile, detail)

    for (const [material, base, expectedScale] of [
      [overviewMaterial, overview, 11200],
      [park.material, detail, 400],
    ]) {
      assert.equal(material.map, base, 'the exported image remains the underlying texture')
      const shader = { uniforms: {}, vertexShader: '#include <begin_vertex>', fragmentShader: '#include <map_fragment>' }
      material.onBeforeCompile(shader)
      assert.equal(shader.uniforms.parkGroundSpan?.value, expectedScale, 'the material must correct its source texture')
      assert.match(shader.fragmentShader, /vMapUv\s*\+/)
      const grassBlend = shader.fragmentShader.indexOf('diffuseColor.rgb = mix(base, grass')
      assert.ok(
        grassBlend >= 0 && grassBlend < shader.fragmentShader.indexOf('vec4 streetSurface ='),
        'grass must be composited under the corridor atlas',
      )
    }

    terrain.removeDetail(tile)
    assert.equal(park.material, overviewMaterial)
    assert.deepEqual([terrain.ground(578.72, 52.92), terrain.ground(539.27, 71.97)], ground)
  } finally {
    terrain.dispose()
    atlas.dispose()
  }
})
