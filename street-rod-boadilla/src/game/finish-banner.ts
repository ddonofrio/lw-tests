import * as THREE from 'three'
import type { Track } from '../track.ts'

const clearance = 3.6
const height = 1.4
const square = 24
const rows = 3
const checks = [112, 217, 255] as const
const outline = [8, 34, 54, 218] as const
const lettering = [235, 251, 255, 248] as const

// Block lettering stays consistent without a font file or browser canvas.
const finish = [
  '##### ##### #...# ##### .#### #...#',
  '#.... ..#.. ##..# ..#.. #.... #...#',
  '#.... ..#.. ##..# ..#.. #.... #...#',
  '####. ..#.. #.#.# ..#.. .###. #####',
  '#.... ..#.. #..## ..#.. ....# #...#',
  '#.... ..#.. #..## ..#.. ....# #...#',
  '#.... ##### #...# ##### ####. #...#',
]

function bannerTexture(span: number) {
  const columns = Math.min(24, Math.max(2, Math.round((span / height) * rows)))
  const width = columns * square,
    heightPx = rows * square
  const pixels = new Uint8Array(width * heightPx * 4)
  for (let y = 0; y < heightPx; y++)
    for (let x = 0; x < width; x++) {
      const check = (Math.floor(x / square) + Math.floor(y / square)) % 2 === 0
      const offset = (y * width + x) * 4
      pixels.set(checks, offset)
      pixels[offset + 3] = check ? 104 : 0
    }

  const lettersWidth = finish[0].length
  const block = Math.min(5, Math.floor((width - 4) / lettersWidth))
  const startX = Math.floor((width - lettersWidth * block) / 2)
  const startY = Math.floor((heightPx - finish.length * block) / 2)
  function paint(colour: typeof outline | typeof lettering, border: number) {
    for (const [row, line] of finish.entries())
      for (let col = 0; col < line.length; col++) {
        if (line[col] !== '#') continue
        const left = startX + col * block
        const bottom = startY + (finish.length - 1 - row) * block
        for (let y = bottom - border; y < bottom + block + border; y++) {
          for (let x = left - border; x < left + block + border; x++) pixels.set(colour, (y * width + x) * 4)
        }
      }
  }
  paint(outline, Math.min(2, block))
  paint(lettering, 0)

  const texture = new THREE.DataTexture(pixels, width, heightPx)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}

type FinishBannerPlacement = {
  // Signed road-edge offsets in metres along [-direction.z, direction.x].
  across: readonly [number, number]
  // Highest road elevation, in world metres, between the two edges.
  roadY: number
}

export function createFinishBanner(gate: Pick<Track['finish'], 'point' | 'direction'>, { across, roadY }: FinishBannerPlacement) {
  const [x, z] = gate.point,
    [dx, dz] = gate.direction
  const [left, right] = across
  const span = right - left,
    middle = (left + right) / 2
  const heading = Math.atan2(dz, dx)
  const geometry = new THREE.PlaneGeometry(span, height)
  const texture = bannerTexture(span)
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    toneMapped: false,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'Finish banner'
  mesh.position.set(x - Math.sin(heading) * middle, roadY + clearance + height / 2, z + Math.cos(heading) * middle)
  mesh.rotation.y = Math.atan2(-dx, -dz)
  return {
    mesh,
    dispose() {
      mesh.removeFromParent()
      texture.dispose()
      material.dispose()
      geometry.dispose()
    },
  }
}
