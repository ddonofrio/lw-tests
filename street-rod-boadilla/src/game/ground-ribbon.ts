import * as THREE from 'three'

const tracks = 6 // strips that can be laid at the same time

// A fading strip laid on the driving surface, joined from cross-sections like the
// tyre marks. `fragment` sets gl_FragColor from `tread` (side, strength times fade),
// `road` (world x and z), `age` in seconds and the clock `now`.
export function createGroundRibbon(...args: ConstructorParameters<typeof GroundRibbonSession>) {
  return new GroundRibbonSession(...args).api()
}

class GroundRibbonSession {
  capacity
  lifetime
  spacing
  geometry
  buffer
  now!: { value: number }
  material!: THREE.ShaderMaterial
  mesh!: THREE.Mesh<
    THREE.BufferGeometry<THREE.NormalBufferAttributes, THREE.BufferGeometryEventMap>,
    THREE.ShaderMaterial,
    THREE.Object3DEventMap
  >
  previous!: Float32Array<ArrayBuffer>[]
  joined!: boolean[]
  next = 0
  last = 0
  constructor({
    capacity,
    lifetime,
    fade,
    fragment,
    premultiplied = false,
    spacing = 0.12,
  }: {
    capacity: number // segments, at most 16383
    lifetime: number
    fade: number // seconds
    fragment: string
    premultiplied?: boolean // the colour already includes the opacity, so it can also add light
    spacing?: number // metres between two cross-sections
  }) {
    this.capacity = capacity
    this.lifetime = lifetime
    this.spacing = spacing

    this.geometry = new THREE.BufferGeometry()
    const indices = new Uint16Array(capacity * 6)
    for (let i = 0; i < capacity; i++) {
      const j = i * 4
      indices.set([j, j + 1, j + 2, j + 2, j + 1, j + 3], i * 6)
    }
    this.geometry.setIndex(new THREE.BufferAttribute(indices, 1))
    this.buffer = new THREE.InterleavedBuffer(new Float32Array(capacity * 4 * 6), 6)
    this.configureBuffer(lifetime, fade, fragment, premultiplied)

    this.clear()
  }

  clear = () => {
    this.mesh.visible = false
    this.now.value = this.next = this.last = 0
    this.geometry.setDrawRange(0, 0)
    this.joined.fill(false)
    this.buffer.clearUpdateRanges()
  }

  onLay = (track: number, lx: number, ly: number, lz: number, rx: number, ry: number, rz: number, strength: number) => {
    const pair = this.previous[track]
    const distance = Math.hypot(lx - pair[0], lz - pair[2])
    if (this.joined[track] && distance < this.spacing) return
    const join = this.joined[track] && distance < 1
    const start = this.next * 24
    if (join) this.buffer.array.set(pair, start)
    pair.set([lx, ly, lz, -1, this.now.value, strength, rx, ry, rz, 1, this.now.value, strength])
    this.joined[track] = true
    if (!join) return
    this.buffer.array.set(pair, start + 12)
    // Keep one dirty range. Upload everything only if the cursor wraps before the next draw.
    const dirty = this.buffer.updateRanges[0]
    if (!dirty) this.buffer.addUpdateRange(start, 24)
    else if (start === 0) {
      dirty.start = 0
      dirty.count = this.buffer.array.length
    } else dirty.count = Math.max(dirty.count, start + 24 - dirty.start)
    this.buffer.needsUpdate = true
    this.geometry.drawRange.count = Math.min(this.capacity * 6, this.geometry.drawRange.count + 6)
    this.mesh.visible = true
    this.last = this.now.value
    this.next = (this.next + 1) % this.capacity
  }

  // Break the strip of this track.
  onLift = (track: number) => {
    this.joined[track] = false
  }

  onAdvance = (seconds: number) => {
    this.now.value += seconds
    if (this.mesh.visible && this.now.value - this.last >= this.lifetime) this.clear()
  }

  onDispose = () => {
    this.mesh.removeFromParent()
    this.geometry.dispose()
    this.material.dispose()
  }

  api() {
    const owner = this
    return {
      mesh: owner.mesh,
      clear: owner.clear,
      lay: this.onLay,
      lift: this.onLift,
      advance: this.onAdvance,
      dispose: this.onDispose,
    }
  }

  configureBuffer(lifetime: number, fade: number, fragment: string, premultiplied: boolean) {
    this.buffer.setUsage(THREE.DynamicDrawUsage)
    this.geometry.setAttribute('position', new THREE.InterleavedBufferAttribute(this.buffer, 3, 0))
    this.geometry.setAttribute('trace', new THREE.InterleavedBufferAttribute(this.buffer, 3, 3))
    this.now = { value: 0 }
    this.material = new THREE.ShaderMaterial({
      uniforms: { now: this.now, lifetime: { value: lifetime }, fade: { value: fade } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      premultipliedAlpha: premultiplied,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
      vertexShader: `
      attribute vec3 trace;
      uniform float now, lifetime, fade;
      varying vec2 tread, road;
      varying float age;
      void main() {
        age = now - trace.y;
        tread = vec2(trace.x, trace.z * (1.0 - smoothstep(lifetime - fade, lifetime, age)));
        road = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
      fragmentShader: `
      uniform float now;
      varying vec2 tread, road;
      varying float age;
      void main() {
        ${fragment}
        #include <colorspace_fragment>
      }`,
    })
    this.mesh = new THREE.Mesh(this.geometry, this.material)
    this.mesh.frustumCulled = false
    this.previous = Array.from({ length: tracks }, () => new Float32Array(12))
    this.joined = this.previous.map(() => false)
  }
}

export type GroundRibbon = ReturnType<typeof createGroundRibbon>

// Glossy black oil with a blotchy edge.
export function createOilTrail() {
  return createGroundRibbon({
    capacity: 512,
    lifetime: 30,
    fade: 5,
    fragment: `
      vec3 q = fract(floor(road * 6.0).xyx * 0.1031);
      q += dot(q, q.yzx + 33.33);
      float n = fract((q.x + q.y) * q.z);
      float edge = 1.0 - smoothstep(0.55 + 0.35 * n, 1.0, abs(tread.x));
      gl_FragColor = vec4(0.012, 0.011, 0.014, tread.y * 0.85 * edge);`,
  })
}

// Fuel burning on the road for five seconds. It leaves a scorched line.
export function createFireTrail() {
  return createGroundRibbon({
    capacity: 1200,
    lifetime: 20,
    fade: 4,
    premultiplied: true,
    fragment: `
      vec2 p = road * 3.0;
      float n = 0.5 + 0.25 * sin(p.x * 2.1 + 9.0 * now) + 0.25 * sin(p.y * 2.7 - 7.0 * now + 2.0 * sin(p.x));
      float tongue = 0.5 + 0.5 * sin(road.x * 7.3 + road.y * 5.1 + 3.0 * n + 5.0 * now);
      float edge = 1.0 - smoothstep(0.15 + 0.5 * tongue, 0.6 + 0.4 * tongue, abs(tread.x));
      float fire = tread.y * edge * (0.45 + 0.55 * n) * sqrt(max(0.0, 1.0 - age / 5.0));
      float scorch = 0.5 * tread.y * edge * smoothstep(4.0, 5.0, age);
      vec3 flame = mix(vec3(1.0, 0.12, 0.01), vec3(1.0, 0.5, 0.12), n * (1.0 - abs(tread.x)));
      gl_FragColor = vec4(flame * fire, scorch + 0.3 * fire);`,
  })
}
