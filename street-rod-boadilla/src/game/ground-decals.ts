import * as THREE from 'three'

const kinds = { ring: 0, glow: 1, scorch: 2, pool: 3 } as const
export type DecalKind = keyof typeof kinds

const vertexShader = `
  attribute vec4 a0, a1;
  attribute vec2 a2;
  uniform float time;
  varying vec2 disc;
  varying vec4 look;
  void main() {
    float t = time - a0.w, f = t / a1.w, kind = a2.x;
    disc = position.xy;
    look = vec4(kind, f, a2.y, t);
    if (t < 0.0 || f >= 1.0) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    // a1.xy is the slope of the ground along x and z.
    vec2 flat_ = position.xy * a1.z * (kind < 0.5 ? sqrt(f) : kind > 2.5 ? 0.12 + 0.88 * (1.0 - exp(-t / 5.0)) : 1.0);
    vec4 mv = viewMatrix * vec4(a0.xyz + vec3(flat_.x, dot(flat_, a1.xy) + 0.02, flat_.y), 1.0);
    gl_Position = projectionMatrix * mv;
    // The road is not flat. Test the depth a little closer to the camera, so it does not cut the decal.
    mv.z += min(kind > 1.5 ? 0.35 : 1.0, -mv.z * 0.4);
    vec4 front = projectionMatrix * mv;
    gl_Position.z = front.z / front.w * gl_Position.w;
  }`

const fragmentShader = `
  #include <common>
  varying vec2 disc;
  varying vec4 look;
  float hash(vec2 p) {
    vec3 q = fract(p.xyx * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  void main() {
    float kind = look.x, f = look.y, radius = length(disc);
    float n = noise(disc * 5.0 + look.z * 40.0) * 0.65 + noise(disc * 12.0 + look.z * 40.0) * 0.35;
    vec3 color;
    float opacity, cover;
    if (kind < 0.5) {
      float width = mix(0.3, 0.08, f);
      opacity = (1.0 - smoothstep(1.0 - 0.4 * width, 1.0, radius)) * smoothstep(1.0 - width, 1.0 - 0.4 * width, radius) * (1.0 - f) * (0.4 + 0.6 * n);
      color = vec3(0.9, 0.72, 0.5);
      cover = 0.3;
    } else if (kind < 1.5) {
      opacity = pow(max(0.0, 1.0 - radius), 1.5) * (1.0 - f);
      color = vec3(1.6, 0.75, 0.25);
      cover = 0.0;
    } else if (kind > 2.5) {
      // A film with a crooked edge and a dull shine of the sky.
      opacity = 0.8 * (1.0 - smoothstep(0.7, 0.8, radius + 0.5 * (n - 0.5))) * (1.0 - smoothstep(0.97, 1.0, f));
      color = mix(vec3(0.02, 0.018, 0.016), vec3(0.22, 0.2, 0.24), 0.55 * smoothstep(0.5, 0.75, noise(disc * 3.0 + look.z * 17.0)));
      cover = 1.0;
    } else {
      opacity = 0.75 * (1.0 - smoothstep(0.35, 1.0, radius + 0.55 * (n - 0.5))) * min(1.0, look.w / 0.3) * (1.0 - smoothstep(0.95, 1.0, f));
      color = vec3(0.012);
      cover = 1.0;
    }
    if (opacity < 0.002) discard;
    color = linearToOutputTexel(vec4(color, 1.0)).rgb;
    gl_FragColor = vec4(color * opacity, opacity * cover);
  }`

const missing = -50

// Marks and light on the ground. Each one is written once and the shader ages it.
export function createGroundDecals(...args: ConstructorParameters<typeof GroundDecalsSession>) {
  return new GroundDecalsSession(...args).api()
}

class GroundDecalsSession {
  ground
  capacity
  geometry
  places
  shapes
  looks
  uniforms
  material
  mesh
  next = 0
  last = 0
  constructor(ground: (x: number, z: number) => number, capacity = 8) {
    this.ground = ground
    this.capacity = capacity

    this.geometry = new THREE.InstancedBufferGeometry()
    this.geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
    this.geometry.setIndex([0, 1, 2, 0, 2, 3])
    this.places = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
    this.shapes = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
    this.looks = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 2), 2)
    this.geometry.setAttribute('a0', this.places)
    this.geometry.setAttribute('a1', this.shapes)
    this.geometry.setAttribute('a2', this.looks)
    this.uniforms = { time: { value: 0 } }
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader,
      fragmentShader,
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
      fog: false,
      premultipliedAlpha: true,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    })
    this.mesh = new THREE.Mesh(this.geometry, this.material)
    this.mesh.name = 'Ground decals'
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 3

    this.clear()
  }

  clear = () => {
    this.next = this.last = 0
    this.uniforms.time.value = 0
    this.geometry.instanceCount = 0
    this.mesh.visible = false
  }

  api() {
    const owner = this
    return {
      mesh: owner.mesh,
      clear: owner.clear,
      stamp(kind: DecalKind, x: number, z: number, radius: number, life: number) {
        const reach = Math.min(1, radius / 2)
        const [here, east, south] = [owner.ground(x, z), owner.ground(x + reach, z), owner.ground(x, z + reach)]
        if (![here, east, south].every(height => Number.isFinite(height) && height !== missing)) return
        const time = owner.uniforms.time.value
        owner.places.setXYZW(owner.next, x, here, z, time)
        owner.shapes.setXYZW(owner.next, (east - here) / reach, (south - here) / reach, radius, life)
        owner.looks.setXY(owner.next, kinds[kind], Math.random())
        for (const attribute of [owner.places, owner.shapes, owner.looks]) attribute.needsUpdate = true
        owner.next = (owner.next + 1) % owner.capacity
        owner.geometry.instanceCount = Math.min(owner.capacity, Math.max(owner.geometry.instanceCount, owner.next || owner.capacity))
        owner.last = Math.max(owner.last, time + life)
        owner.mesh.visible = true
      },
      advance(seconds: number) {
        if (!owner.mesh.visible) return
        owner.uniforms.time.value += seconds
        if (owner.uniforms.time.value >= owner.last) owner.clear()
      },
      dispose() {
        owner.mesh.removeFromParent()
        owner.geometry.dispose()
        owner.material.dispose()
      },
    }
  }
}

export type GroundDecals = ReturnType<typeof createGroundDecals>
