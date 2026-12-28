import * as THREE from 'three'
import type { Point } from './roads.ts'
import type { Frontage, Elevation, Footprint } from './corridor-profile.ts'
import type { PlantedTree } from './features.ts'
import type { CalvoEnvelopes } from './calvo-buildings.ts'
import {
  assembleFrontage,
  type AddBuildingInput,
  type AddFacadeInput,
  type PlaceBaysInput,
  type DecorateBayInput,
} from './frontage-layout.ts'
import {
  addShop,
  registerFootprint,
  addFacade,
  frontageWalls,
  boxBuilder,
  addTrim,
  addBalcony,
  addShutters,
  addSill,
  addStripes,
} from './frontage-details.ts'

export type BuildingPart = { rings: Point[][]; floors: number; roof?: [number, number, number][][]; portalEdge?: number }

export type CorridorBuilding = { id: string; parts: BuildingPart[] }

export type BlockTile = {
  buildings: CorridorBuilding[]
  remove: { count: number; ranges: [number, number][] }[]
}

export type CorridorBlocks = Record<string, BlockTile>

export type StreetFrontage = {
  axis: Point
  fronts: Frontage[]
  tiles: CorridorBlocks
  trees: PlantedTree[]
  useSourceCollision?: boolean
  envelopes?: CalvoEnvelopes
}

// The exporter batches triangles by finish, preserving cadastral order inside each batch.
export function removeSourceBuildings(model: THREE.Group, ...tiles: Pick<BlockTile, 'remove'>[]) {
  const batches = model.getObjectByName('Buildings')
  if (!batches) throw new Error('Missing source buildings')
  const meshes: THREE.Mesh[] = []
  batches.traverse(child => {
    if (child instanceof THREE.Mesh) meshes.push(child)
  })
  for (const tile of tiles) {
    if (meshes.length !== tile.remove.length) throw new Error('Building batches changed')
    for (const [i, mesh] of meshes.entries()) {
      const { count, ranges } = tile.remove[i]
      const indices = mesh.geometry.index
      if (!indices || indices.count !== count) throw new Error('Building indices changed')
      let previous = 0
      for (const [first, end] of ranges) {
        if (first < previous || end <= first || end > count || first % 3 !== 0 || end % 3 !== 0) {
          throw new Error('Invalid building triangle range')
        }
        previous = end
      }
    }
  }
  const finishRanges = meshes.map((_, i) => tiles.flatMap(tile => tile.remove[i].ranges).sort((a, b) => a[0] - b[0]))
  if (finishRanges.some(ranges => ranges.some(([first], i) => i > 0 && first < ranges[i - 1][1]))) {
    throw new Error('Overlapping building triangle ranges')
  }
  for (const [i, mesh] of meshes.entries()) {
    const ranges = finishRanges[i]
    if (!ranges.length) continue
    const indices = mesh.geometry.index!
    let start = 0
    const kept: number[] = []
    for (const [first, end] of ranges) {
      for (; start < first; start++) kept.push(indices.getX(start))
      start = end
    }
    for (; start < indices.count; start++) kept.push(indices.getX(start))
    if (kept.length) mesh.geometry.setIndex(kept)
    else mesh.visible = false
  }
}

export type Detail = { matrix: THREE.Matrix4; color: THREE.Color }

export type Finish = 'plain' | 'brick' | 'lattice'

function outerNormal(a: Point, b: Point, ring: Point[]) {
  const winding = ring.reduce((area, p, i) => {
    const next = ring[(i + 1) % ring.length]
    return area + p[0] * next[1] - next[0] * p[1]
  }, 0)
  const dx = b[0] - a[0]
  const dz = b[1] - a[1]
  const length = Math.hypot(dx, dz) || 1
  const orientation = Math.sign(winding) || 1
  return {
    length,
    direction: [dx / length, dz / length] as Point,
    out: [(orientation * dz) / length, (-orientation * dx) / length] as Point,
  }
}

export function facadeMaterial(finish: Finish) {
  const material = new THREE.MeshLambertMaterial()
  if (finish === 'plain') return material
  material.customProgramCacheKey = () => finish
  material.onBeforeCompile = shader => {
    shader.vertexShader = `varying vec2 facadePoint;\n${shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
        facadePoint = position.xy * vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz));`,
    )}`
    shader.fragmentShader = `varying vec2 facadePoint;\n${shader.fragmentShader.replace(
      '#include <map_fragment>',
      `
      #include <map_fragment>
      vec2 course = facadePoint * vec2(${finish === 'lattice' ? '3.7, 4.2' : '5.1, 11.6'});
      course.x += 0.5 * mod(floor(course.y), 2.0);
      vec2 brick = abs(fract(course) - 0.5);
      float detail = 1.0 - smoothstep(0.20, 0.58, length(fwidth(course)));
      float joint = smoothstep(0.42, 0.49, max(brick.x, brick.y)) * detail;
      vec3 mortar = diffuseColor.rgb * 0.7 + vec3(0.065);
      diffuseColor.rgb = mix(diffuseColor.rgb, mortar, joint * 0.55);
      ${
        finish === 'lattice'
          ? `
        float recess = (1.0 - smoothstep(0.22, 0.29, max(brick.x, brick.y * 1.3))) * detail;
        diffuseColor.rgb = mix(diffuseColor.rgb * 0.9, vec3(0.038, 0.022, 0.017), recess * 0.92);
      `
          : ''
      }
    `,
    )}`
  }
  return material
}

export function createCorridorFrontage(...args: ConstructorParameters<typeof CorridorFrontageSession>) {
  return new CorridorFrontageSession(...args).api()
}

class CorridorFrontageSession {
  name
  placements: Record<Finish, Detail[]>
  roofGroups
  pediments: number[] = []
  constructor(
    name: string,
    fronts: Frontage[],
    tiles: CorridorBlocks,
    ground: Elevation,
    footprints?: Footprint[],
    hideBuildings?: ReadonlySet<string>,
  ) {
    this.name = name
    this.placements = { plain: [], brick: [], lattice: [] }
    const stone = new THREE.Color(0xb9ae9c)
    this.roofGroups = new Map<string | number, number[]>()
    const defaultRoofColor = fronts.some(front => front.details) ? 0x9f7356 : 0xb15b3e
    const glass = [0x506365, 0x63777a, 0x44585c, 0x9b8b73].map(c => new THREE.Color(c))
    const shutter = new THREE.Color(0x405e56)
    const terracotta = new THREE.Color(0xa65238)
    const shopGlass = new THREE.Color(0x415457)
    const iron = new THREE.Color(0x484742)
    const timber = new THREE.Color(0x674f3e)
    const awning = [0x78866b, 0xd3c5a6].map(tint => new THREE.Color(tint))
    const transform = new THREE.Object3D()
    for (const style of fronts) {
      this.addBuilding({
        tiles,
        style,
        defaultRoofColor,
        terracotta,
        stone,
        ground,
        footprints,
        hideBuildings,
        transform,
        shopGlass,
        timber,
        iron,
        glass,
        shutter,
        awning,
      })
    }
  }
  api() {
    const owner = this
    return assembleFrontage(owner.name, owner.placements, owner.roofGroups, owner.pediments)
  }
  plinthHeight(
    style: Frontage,
    streetDetails: 'balconies' | 'solid-balconies' | 'glazed-bays' | 'convent' | 'public-building' | undefined,
    base: number,
    top: number,
  ) {
    const plinthTop = Math.min(
      top - 0.25,
      base +
        (style.style === 'library' ? 1.68 : style.style === 'shopfront' ? 2.46 : streetDetails && style.style === 'stone' ? 2.87 : 0.34),
    )
    return plinthTop
  }
  addWindows(
    stone: THREE.Color,
    shutter: THREE.Color,
    shopGlass: THREE.Color,
    hero: boolean,
    streetDetails: 'balconies' | 'solid-balconies' | 'glazed-bays' | 'convent' | 'public-building' | undefined,
    trim: THREE.Color,
    box: (
      across: number,
      y: number,
      front: number,
      width: number,
      height: number,
      depth: number,
      tint: THREE.Color,
      finish?: Finish,
      tilt?: number,
    ) => void,
    across: number,
    threshold: number,
    width: number,
    y: number,
  ) {
    if (hero) {
      box(across, y + 1.15, 0.55, 2.24, 0.16, 1.12, shutter)
      box(across, y + 0.42, 0.19, width * 0.74, 0.66, 0.05, shopGlass)
      box(across, threshold, 0.42, 1.96, 0.14, 0.92, stone)
    }
    if (streetDetails) {
      box(across, y + 1.09, 0.29, 1.63, 0.13, 0.52, trim)
      box(across, threshold, 0.27, 1.66, 0.15, 0.55, stone)
      box(across, y + 0.45, 0.186, width * 0.62, 0.43, 0.037, shopGlass)
    }
  }
  addStorefront(
    terracotta: THREE.Color,
    style: Frontage,
    hero: boolean,
    trim: THREE.Color,
    base: number,
    top: number,
    index: number,
    length: number,
    box: (
      across: number,
      y: number,
      front: number,
      width: number,
      height: number,
      depth: number,
      tint: THREE.Color,
      finish?: Finish,
      tilt?: number,
    ) => void,
    span: number,
    library: boolean,
    shopfront: boolean,
    plinth: number,
  ) {
    if (style.style === 'stone' || shopfront || library) {
      box(length / 2, plinth, 0.17, span, 0.19, 0.23, trim)
      for (const end of [0.2, length - 0.2]) box(end, (plinth + top) / 2, 0.14, 0.32, top - plinth, 0.12, trim)
    }
    if (hero) {
      addShop(terracotta, trim, top, index, length, box)
      box(length / 2, top + 0.045, 0.12, span + 0.45, 0.11, 0.38, terracotta)
      for (const end of [0.23, length - 0.23]) box(end, (plinth + top) / 2, 0.133, 0.32, top - plinth, 0.09, trim)
      for (const level of [1, 2]) box(length / 2, base + level * 3.08, 0.13, span, 0.105, 0.13, trim)
    }
  }
  addBuilding(inputData: AddBuildingInput) {
    const { tiles, style, defaultRoofColor, terracotta, stone, ground, footprints, hideBuildings } = inputData

    const building = tiles[style.tile]?.buildings.find(candidate => candidate.id === style.id)
    if (!building) return
    const hero = style.id === '6030004VK2762N'
    const streetDetails = style.details
    const color = new THREE.Color(hero ? '#be7857' : style.color)
    const trim = new THREE.Color(style.trim)
    const roofColor = style.roofColor ?? defaultRoofColor
    const eave = style.roofColor ? new THREE.Color(style.roofColor) : terracotta
    const roofs = this.roofGroups.get(roofColor) ?? []
    this.roofGroups.set(roofColor, roofs)
    const lowerWall = color.clone().lerp(stone, 0.32)
    for (const part of building.parts) {
      const ring = part.rings[0]
      if (!ring || ring.length < 3 || part.floors < 1) continue
      const samples = ring.map(point => ground(...point)).sort((a, b) => a - b)
      const base = samples[Math.floor(samples.length / 2)]
      const top = base + part.floors * 3.08 + 0.32
      const plinthTop = this.plinthHeight(style, streetDetails, base, top)
      registerFootprint(footprints, style, color, ring, samples, top, plinthTop)
      if (hideBuildings?.has(style.id)) continue
      const rim = ring.map(([x, z]) => [x, top, z])
      addFacade(hero, streetDetails, roofs, part, ring, top, rim)
      const walls = frontageWalls(streetDetails, part, ring)
      for (const { a, b, index, boundary, inner } of walls) {
        this.addFacade({
          ...inputData,
          a,
          b,
          boundary,
          inner,
          samples,
          streetDetails,
          plinthTop,
          lowerWall,
          top,
          color,
          trim,
          eave,
          base,
          hero,
          index,
          part,
        })
      }
    }
  }
  addFacade(inputData: AddFacadeInput) {
    const { a, b, boundary, inner, transform, samples, style, streetDetails, plinthTop, lowerWall, stone } = inputData
    const { top, color, trim, eave, base, shopGlass, terracotta, hero, index } = inputData

    const { length, direction, out } = outerNormal(a, b, boundary)
    if (inner) {
      out[0] *= -1
      out[1] *= -1
    }
    if (length < 0.01) return
    const pointAt = (across: number, front = 0): Point => [
      a[0] + direction[0] * across + out[0] * front,
      a[1] + direction[1] * across + out[1] * front,
    ]

    const box = boxBuilder(this.placements, transform, direction, pointAt)

    const span = length + 0.015
    const wallFoot = samples[0] - 1
    const library = style.style === 'library'
    const shopfront = style.style === 'shopfront'
    const lowerFace = streetDetails && style.style === 'stone'
    const plinth = plinthTop
    box(length / 2, (wallFoot + plinth) / 2, 0.08, span, plinth - wallFoot, 0.16, lowerFace ? lowerWall : stone)
    const finish: Finish = library ? 'lattice' : style.style === 'stone' || streetDetails === 'convent' ? 'plain' : 'brick'
    box(length / 2, (plinth + top) / 2, 0.055, span, top - plinth, 0.12, color, finish)
    box(length / 2, top - 0.095, 0.14, span, 0.19, library ? 0.24 : 0.28, trim)
    if (streetDetails) {
      box(length / 2, top + 0.045, 0.12, span + 0.14, 0.12, 0.32, eave)
      if (length > 4.5) box(length / 2, base + 3.08, 0.135, span, 0.095, 0.19, trim)
      if (inner) return
    }
    if (style.style === 'church' && length < 2.25 && length > 1.2) {
      box(length / 2, base + 3.62, 0.14, 0.59, 2.98, 0.13, trim)
      box(length / 2, base + 3.62, 0.22, 0.39, 2.74, 0.05, shopGlass)
    }
    if (length < 2.25) return
    this.addStorefront(terracotta, style, hero, trim, base, top, index, length, box, span, library, shopfront, plinth)
    if (library && length < 3) return

    this.placeBays({ ...inputData, length, shopfront, pointAt, box, library })
  }
  placeBays(inputData: PlaceBaysInput) {
    const { streetDetails, part, index, length, shopfront, top, base, ground, stone, shopGlass, timber } = inputData
    const { trim, pointAt, box, hero } = inputData

    const civic = streetDetails === 'public-building'
    const convent = streetDetails === 'convent'
    const tallGlass = streetDetails === 'glazed-bays'
    const masonryBalcony = streetDetails === 'solid-balconies'
    const hasPortal = part.portalEdge === index
    const bays = Math.max(1, Math.round(length / (convent ? 5.2 : shopfront || civic ? 3.9 : 3.25)))
    const storeys = Math.min(part.floors, Math.max(1, Math.floor((top - base) / 2.05)))
    const levelHeight = (top - base) / storeys
    if (hasPortal) {
      addTrim(ground, stone, this.pediments, shopGlass, timber, trim, top, length, pointAt, box)
    }
    for (let bay = 0; bay < bays; bay++) {
      const across = ((bay + 0.5) * length) / bays
      if (hasPortal && Math.abs(across - length / 2) < 3.7) continue
      const threshold = ground(...pointAt(across)) + 0.07
      const entrance = bay === Math.floor((bays - 1) / 2) || (hero && bays > 9 && bay % 7 === 3)
      for (let floor = 0; floor < storeys; floor++) {
        this.decorateBay({
          ...inputData,
          entrance,
          floor,
          bays,
          civic,
          convent,
          tallGlass,
          levelHeight,
          threshold,
          across,
          bay,
          masonryBalcony,
        })
      }
    }
  }
  decorateBay(inputData: DecorateBayInput) {
    const { entrance, floor, length, shopfront, bays, civic, convent, tallGlass, levelHeight, threshold, base } = inputData
    const { top, iron, trim, box, across, timber, shopGlass, glass, bay, index, hero } = inputData
    const { stone, shutter, streetDetails, terracotta, library, style, masonryBalcony, color, awning } = inputData

    const door = entrance && floor === 0 && length > 4
    const shopWindow = shopfront && floor === 0 && !door
    const width = Math.min(
      (length / bays) * (shopWindow ? 0.8 : 0.7),
      shopWindow ? 3.85 : door ? 1.28 : civic ? 2.35 : convent ? 1.02 : 1.75,
    )
    const height = door ? 2.04 : shopWindow ? 1.78 : tallGlass ? 2.02 : civic ? 0.78 : Math.min(1.37, levelHeight * 0.61)
    const y = door ? threshold + height / 2 : shopWindow ? threshold + 1.18 : base + (floor + 0.57) * levelHeight
    if (y - height / 2 < threshold - 0.001 || y + height / 2 > top - 0.12) return
    const frame = shopWindow ? iron : trim
    box(across, y, 0.115, width + 0.115, height + 0.12, 0.085, frame)
    box(across, y, 0.166, width, height, 0.025, door ? timber : shopWindow ? shopGlass : glass[(bay * 5 + floor + index) % (hero ? 4 : 3)])
    if (door) {
      this.addWindows(stone, shutter, shopGlass, hero, streetDetails, trim, box, across, threshold, width, y)
      box(across + width * 0.32, y - 0.06, 0.193, 0.045, 0.15, 0.045, iron)
      return
    }
    box(across, y, 0.189, 0.035, height, 0.031, frame)
    addBalcony(terracotta, hero, box, bay, across, floor, y)
    addShutters(shutter, hero, trim, box, tallGlass, bay, across, width, height, y)
    if (shopWindow || library || style.style === 'stone') box(across, y - 0.21, 0.19, width, 0.038, 0.034, frame)
    const sill = y - height / 2 - 0.07
    const balcony =
      streetDetails === 'balconies' || masonryBalcony ? (bay + index) % 3 === 1 : hero ? bay % 3 === 1 : (bay + index) % 4 === 1
    if (floor && (style.style === 'residential' || streetDetails === 'balconies' || masonryBalcony) && bays > 1 && balcony) {
      addSill(iron, color, trim, box, masonryBalcony, across, width, sill)
      if (streetDetails === 'balconies' && bay % 2 !== index % 2) {
        addStripes(awning, box, across, width, y)
      }
    } else box(across, sill, 0.18, width + 0.22, 0.07, 0.19, trim)
  }
}
