import * as THREE from 'three'
import type { Lighting } from './map.ts'

export function lightScene(
  anisotropy: number,
  lighting: Lighting,
  groundImage: THREE.Texture<HTMLImageElement, THREE.TextureEventMap>,
  sky: THREE.Texture<HTMLImageElement, THREE.TextureEventMap>,
  waterImage: THREE.Texture<HTMLImageElement, THREE.TextureEventMap>,
  canopy: THREE.Texture<HTMLImageElement, THREE.TextureEventMap>,
) {
  groundImage.anisotropy = waterImage.anisotropy = canopy.anisotropy = Math.min(8, anisotropy)

  const scene = new THREE.Scene()
  sky.mapping = THREE.EquirectangularReflectionMapping
  scene.background = sky
  const fog = new THREE.FogExp2(lighting.fog, 0.00135)
  scene.fog = fog
  const sun = new THREE.DirectionalLight(lighting.sun, lighting.sunIntensity)
  const sunDirection = new THREE.Vector3().fromArray(lighting.sunDirection)
  scene.add(sun, sun.target, new THREE.HemisphereLight(lighting.sky, lighting.ground, lighting.ambientIntensity))
  configureShadow(sun)
  return { scene, fog, sun, sunDirection }
}

export function updateLighting(
  fog: THREE.FogExp2,
  sun: THREE.DirectionalLight,
  sunDirection: THREE.Vector3,
  terrain: {
    group: THREE.Group<THREE.Object3DEventMap>
    ground: (x: number, z: number) => number
    addDetail: (id: string, texture: THREE.Texture) => void
    removeDetail: (id: string) => void
    dispose: () => void
  },
  previousCol: number,
  x: number,
  y: number,
  z: number,
) {
  const aboveGround = y - terrain.ground(x, z)
  fog.density = 0.00135 / Math.pow(1 + Math.max(0, aboveGround - 85) / 370, 1.15)
  if (Math.hypot(sun.target.position.x - x, sun.target.position.z - z) > 75 || previousCol === Infinity) {
    sun.target.position.set(x, terrain.ground(x, z), z)
    sun.position.copy(sun.target.position).addScaledVector(sunDirection, 860)
    sun.shadow.needsUpdate = true
  }
}

function configureShadow(sun: THREE.DirectionalLight) {
  sun.castShadow = true
  sun.shadow.autoUpdate = false
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.normalBias = 0.22
  sun.shadow.bias = -0.00012
  const shadowRadius = 345
  Object.assign(sun.shadow.camera, {
    left: -shadowRadius,
    right: shadowRadius,
    top: shadowRadius,
    bottom: -shadowRadius,
    near: 10,
    far: 1750,
  })
  sun.shadow.camera.updateProjectionMatrix()
}
