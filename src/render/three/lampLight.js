// Lumière des réverbères, des phares et des explosions. Des centaines de lampes ne peuvent pas être de vraies
// lumières : on dessine leurs taches dans une carte vue du dessus autour de la caméra, que tous les matériaux
// éclairés lisent. Le coût ne dépend pas du nombre de lampes, et murs, voitures et passants sont éclairés aussi.
import * as T from 'three';

const SIZE = 512, // texels de la carte pour 2 x HALF unités
  HALF = 1400,
  LOW = -20; // en dessous : quais bas et tranchée du périph, dans la seconde moitié de la carte
const target = new T.WebGLRenderTarget(SIZE * 2, SIZE, { type: T.HalfFloatType, depthBuffer: false });
const uniforms = {
  uLampMap: { value: target.texture },
  uLampCenter: { value: new T.Vector2() },
  uLampOn: { value: 0 },
};

/** Retouche de shader (materials.js) : ajoute la lumière des lampes à un MeshStandardMaterial. */
function lampLight(shader) {
  Object.assign(shader.uniforms, uniforms);
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
uniform sampler2D uLampMap;
uniform vec2 uLampCenter;
uniform float uLampOn;
vec3 lampAt(vec2 uv, float low) { return texture2D(uLampMap, vec2((uv.x + low) * 0.5, uv.y)).rgb; }`,
    )
    .replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
if (uLampOn > 0.0) {
  vec3 lampPos = cameraPosition - vViewPosition * mat3(viewMatrix);
  vec2 lampUv = (lampPos.xz - uLampCenter) / ${(2 * HALF).toFixed(1)};
  float lampEdge = smoothstep(0.49, 0.42, max(abs(lampUv.x), abs(lampUv.y))),
    lampLow = step(lampPos.y, ${LOW.toFixed(1)});
  if (lampEdge > 0.0) {
    lampUv += 0.5;
    vec3 lampCol = lampAt(lampUv, lampLow);
    // la lumière vient du côté où la carte s'éclaircit, et d'en haut
    const vec2 e = vec2(${(2.5 / SIZE).toFixed(6)}, 0.0);
    float l0 = lampCol.r + lampCol.b,
      gx = dot(lampAt(lampUv + e.xy, lampLow) - lampAt(lampUv - e.xy, lampLow), vec3(1.0, 0.0, 1.0)),
      gz = dot(lampAt(lampUv + e.yx, lampLow) - lampAt(lampUv - e.yx, lampLow), vec3(1.0, 0.0, 1.0));
    vec3 lampDir = normalize(vec3(gx, 0.35 * l0 + 1e-4, gz));
    IncidentLight lamp;
    lamp.color = lampCol * lampEdge / max(lampDir.y, 0.45) * smoothstep(150.0, 40.0, lampPos.y);
    lamp.direction = normalize((viewMatrix * vec4(lampDir, 0.0)).xyz);
    lamp.visible = true;
    RE_Direct(lamp, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
    reflectedLight.indirectDiffuse += lamp.color * 0.12 * BRDF_Lambert(material.diffuseColor); // ce que la rue renvoie
  }
}`,
    );
}

const MAX = 1000;
const spots = new T.InstancedMesh(
  new T.PlaneGeometry(2, 2),
  new T.ShaderMaterial({
    blending: T.CustomBlending,
    blendSrc: T.OneFactor,
    blendDst: T.OneFactor,
    depthTest: false,
    depthWrite: false,
    vertexShader: `
      varying vec2 vP;
      varying vec3 vCol;
      varying float vHalf;
      void main() {
        vP = position.xy;
        vCol = instanceColor;
        vHalf = instanceMatrix[3].z;
        gl_Position = vec4((instanceMatrix * vec4(position, 1.0)).xy, 0.0, 1.0);
      }`,
    fragmentShader: `
      varying vec2 vP;
      varying vec3 vCol;
      varying float vHalf;
      void main() {
        if ((gl_FragCoord.x < ${SIZE.toFixed(1)}) != (vHalf < 0.0)) discard; // ne déborde pas sur l'autre moitié
        // éclairement au sol d'une lampe en hauteur, ramené à zéro au bord de la tache
        float d2 = dot(vP, vP), edge = max(0.0, 1.0 - d2);
        gl_FragColor = vec4(vCol * edge * edge / pow(1.0 + 5.0 * d2, 1.5), 1.0);
      }`,
  }),
  MAX,
);
spots.instanceMatrix.setUsage(T.DynamicDrawUsage);
spots.instanceColor = new T.InstancedBufferAttribute(new Float32Array(MAX * 3), 3).setUsage(
  T.DynamicDrawUsage,
);
spots.frustumCulled = false;
const scene = new T.Scene().add(spots),
  camera = new T.Camera();

const M = new T.Matrix4();
let n = 0,
  drawn = -1;
/** Commence la carte de l'image, centrée sur (x, z), au texel près pour que la lumière ne scintille pas. */
function beginLamps(x, z) {
  const texel = (2 * HALF) / SIZE;
  uniforms.uLampCenter.value.set(Math.round(x / texel) * texel, Math.round(z / texel) * texel);
  n = 0;
}
/** Tache de demi-axes sx, sz, tournée de `a`, à l'altitude y ; k : éclairement au centre. */
function putLamp(x, z, y, sx, sz, a, col, k) {
  const c = uniforms.uLampCenter.value,
    px = (x - c.x) / HALF,
    pz = (z - c.y) / HALF,
    reach = Math.max(sx, sz) / HALF;
  if (Math.abs(px) > 1 + reach || Math.abs(pz) > 1 + reach) return;
  const cos = Math.cos(a),
    sin = Math.sin(a);
  // dans une descente (y entre la rue et le fond), la tache éclaire des deux côtés de LOW : elle va dans les deux
  for (const low of y < -45 ? [0.5] : y < 0 ? [-0.5, 0.5] : [-0.5]) {
    if (n >= MAX) return;
    M.set(
      (cos * sx) / HALF / 2,
      (sin * sz) / HALF / 2,
      0,
      px / 2 + low,
      (-sin * sx) / HALF,
      (cos * sz) / HALF,
      0,
      pz,
      ...[0, 0, 0, low], // moitié de la carte, lue par le shader
      ...[0, 0, 0, 1],
    );
    spots.setMatrixAt(n, M);
    spots.instanceColor.setXYZ(n++, col.r * k, col.g * k, col.b * k);
  }
}
/** Dessine la carte (rien à faire s'il n'y a aucune lampe allumée, ni maintenant ni à l'image d'avant). */
function drawLamps(renderer) {
  uniforms.uLampOn.value = n;
  if (!n && !drawn) return;
  drawn = spots.count = n;
  for (const at of [spots.instanceMatrix, spots.instanceColor]) {
    at.clearUpdateRanges();
    at.addUpdateRange(0, n * at.itemSize);
    at.needsUpdate = true;
  }
  renderer.setRenderTarget(target);
  renderer.clear();
  renderer.render(scene, camera);
  renderer.setRenderTarget(null);
}

export { beginLamps, drawLamps, lampLight, putLamp };
