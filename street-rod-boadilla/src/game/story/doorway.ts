import { Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, WebGLRenderTarget, type Group, type Scene } from 'three'
import type { ArcadeSession } from '../arcade-session.ts'
import type { Chapter } from './chapter.ts'
import { v } from './cast.ts'

const width = 3.18,
  height = 2.76
const sill = v(0, 0.48, 1.25)
const exit = 8.38

// A matching opening in each scene. Clip the other scene at the sill, so the real facade never fills the view.
export function doorway(game: ArcadeSession, hall: Scene, gate: Group) {
  const target = new WebGLRenderTarget(768, 672, { samples: 2 })
  const camera = new PerspectiveCamera()
  const geometry = new PlaneGeometry(width, height)
  const material = new MeshBasicMaterial({ map: target.texture, fog: false, toneMapped: false })
  const street = new Mesh(geometry, material)
  street.position.set(0, height / 2, exit)
  street.rotation.y = Math.PI
  hall.add(street)
  const corridor = new Mesh(geometry, material)
  corridor.position.copy(sill).y += height / 2
  gate.add(corridor)
  function project(out: boolean) {
    const { view, map } = game
    const eye = game.camera.position.clone()
    if (out) eye.z -= exit
    else gate.worldToLocal(eye).sub(sill)
    const near = Math.abs(eye.z)
    const x = out ? -eye.x : eye.x
    camera.near = near
    camera.far = out ? game.camera.far : near + 48
    camera.projectionMatrix.makePerspective(-width / 2 - x, width / 2 - x, height - eye.y, -eye.y, near, camera.far)
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
    camera.rotation.y = out ? gate.rotation.y + Math.PI : 0
    camera.position.copy(out ? gate.localToWorld(eye.add(sill)) : eye.add(v(0, 0, exit)))
    const other = out ? corridor : street
    other.visible = false
    const previous = view.getRenderTarget()
    try {
      view.setRenderTarget(target)
      view.render(out ? map.scene : hall, camera)
    } finally {
      view.setRenderTarget(previous)
      other.visible = true
    }
  }
  return {
    update({ beat, time }: Chapter) {
      if (beat === 'exit') project(true)
      if (beat === 'lot' && time < 3.7) project(false)
    },
    dispose() {
      street.removeFromParent()
      corridor.removeFromParent()
      target.dispose()
      geometry.dispose()
      material.dispose()
    },
  }
}
