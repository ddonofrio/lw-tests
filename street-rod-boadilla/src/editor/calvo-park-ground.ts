import type { MeshLambertMaterial, WebGLRenderer, WebGLProgramParametersWithUniforms } from 'three'

export const calvoParkGroundTile = '1_0'

// The two exported water tints on the park slope remain in the source imagery.
// Use nearby turf from the same terrain image so both texture levels retain their own detail.
export function applyCalvoParkGround(material: MeshLambertMaterial, span: number) {
  const compile = material.onBeforeCompile
  const key = material.customProgramCacheKey()
  material.customProgramCacheKey = () => `${key} with Calvo park ground`
  material.onBeforeCompile = function (shader, renderer) {
    shadePark.call(this, span, compile, shader, renderer)
    shader.fragmentShader = `
      varying vec2 parkGroundPoint;
      uniform float parkGroundSpan;
      float parkWaterBounds(vec2 centre, vec2 halfSize) {
        vec2 edge = halfSize - abs(parkGroundPoint - centre);
        return smoothstep(0.0, 1.5, min(edge.x, edge.y));
      }
      ${shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
        #include <map_fragment>
        vec2 nearWater = vec2(579.0, 53.0);
        vec2 farWater = vec2(539.0, 72.0);
        float nearMask = parkWaterBounds(nearWater, vec2(10.0));
        float farMask = parkWaterBounds(farWater, vec2(12.0));
        float extent = nearMask + farMask;
        if (extent > 0.0) {
          vec3 base = diffuseColor.rgb;
          // The smaller patch has a filtered blue-green rim against yellower grass.
          float waterHue = nearMask > 0.0
            ? smoothstep(-0.16, 0.005, base.b - base.r)
            : smoothstep(-0.055, 0.085, base.b - base.r);
          if (nearMask > 0.0) {
            vec2 nearOffset = parkGroundPoint - nearWater;
            float lengthwise = abs(dot(nearOffset, vec2(0.644, 0.765)));
            float crosswise = abs(dot(nearOffset, vec2(0.765, -0.644)));
            float nearFootprint = (1.0 - smoothstep(5.3, 6.5, lengthwise))
                                * (1.0 - smoothstep(3.6, 4.7, crosswise));
            waterHue = max(waterHue, nearFootprint);
          }
          float turquoise = smoothstep(0.018, 0.12, base.g - base.r) * waterHue;
          vec2 grassPoint = nearMask > 0.0
            ? vec2(573.0, 64.0) + (parkGroundPoint - nearWater) * 0.17
            : vec2(568.0, 90.0) + (parkGroundPoint - farWater) * 0.25;
          vec2 delta = (grassPoint - parkGroundPoint) * vec2(1.0, -1.0) / parkGroundSpan;
          vec3 grass = texture2D(map, vMapUv + delta).rgb;
          diffuseColor.rgb = mix(base, grass, extent * turquoise);
        }
      `,
      )}
    `
  }
}

function shadePark(
  this: MeshLambertMaterial,
  span: number,
  compile: (parameters: WebGLProgramParametersWithUniforms, renderer: WebGLRenderer) => void,
  shader: WebGLProgramParametersWithUniforms,
  renderer: WebGLRenderer,
) {
  compile.call(this, shader, renderer)
  shader.uniforms.parkGroundSpan = { value: span }
  shader.vertexShader = `varying vec2 parkGroundPoint;\n${shader.vertexShader.replace(
    '#include <begin_vertex>',
    '#include <begin_vertex>\nparkGroundPoint = position.xz;',
  )}`
}
