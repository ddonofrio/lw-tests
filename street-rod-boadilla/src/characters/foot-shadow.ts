import { BufferAttribute, CircleGeometry, Mesh, MeshBasicMaterial } from 'three'

export function createFootShadow() {
  const geometry = new CircleGeometry(1, 16).rotateX(-Math.PI / 2)
  const colors = new Float32Array(geometry.attributes.position.count * 4)
  colors[3] = 0.5
  geometry.setAttribute('color', new BufferAttribute(colors, 4))
  return new Mesh(geometry, new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }))
}
