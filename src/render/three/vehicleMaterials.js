// Les deux matériaux de tous les véhicules (carrosserie et vitres) : la matière est dans les sommets, et ce qui
// change d'un véhicule à l'autre (couleurs, feux, roulis, rotation des roues) dans une petite texture de valeurs
// lue par le shader, une ligne par véhicule.
import * as T from 'three';
import { lampLight } from './lampLight.js';
import { lit, patchShader } from './materials.js';
import { FIXED } from './meshBuilder.js';
import { noiseTex } from './noise.js';

const MAX = 320, // véhicules dessinés à la fois
  COLS = 6;
const data = new Float32Array(MAX * COLS * 4),
  carTex = new T.DataTexture(data, COLS, MAX, T.RGBAFormat, T.FloatType);
const uniforms = { uCars: { value: carTex }, uCarNoise: { value: noiseTex } };

/*
 * Colonnes : 0 roulis, tangage, pivot x, pivot y ; 1 rotation des roues, braquage, flou des roues, épave ;
 * 2 phares, feux arrière, clignotants gauche et droit ; 3 bleu, rouge, conducteur, tuning ;
 * 4 peinture, seconde peinture, haut, pantalon ; 5 peau, saleté, rayures du haut, portière (0 fermée, 1 ouverte). Les couleurs sont en 0xrrggbb.
 */
const POSE = `
attribute vec4 aTint;
attribute vec4 aSurf;
attribute vec4 aMove;
uniform highp sampler2D uCars;
vec4 carAt(int col) { return texelFetch(uCars, ivec2(col, int(getIndirectIndex(gl_DrawID))), 0); }
vec2 carTurn(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(v.x * c - v.y * s, v.x * s + v.y * c); }
// roues, puis roulis et tangage de la caisse ; move : 1.0 pour un point, 0.0 pour une direction
vec3 carPose(vec3 p, float move) {
  int kind = int(aMove.w + 0.5);
  bool shut = kind >= 50, open = !shut && kind >= 30;
  kind -= shut ? 50 : open ? 30 : 0;
  bool blurred = kind > 10;
  if (blurred) kind -= 10;
  float door = carAt(5).w;
  vec4 roll = carAt(0), spin = carAt(1), state = carAt(3);
  vec3 c = aMove.xyz * ${(1 / FIXED).toFixed(6)} * move;
  if (move > 0.5) {
    bool gone = (kind == 5 && state.z < 0.5) || (blurred && spin.z < 0.02) || (kind == 7 && state.w < 0.5) ||
      (open && door <= 0.0) || (shut && door > 0.0);
    if (gone) return vec3(0.0);
  }
  if (kind == 6 || kind == 7) return p;
  if (kind >= 1 && kind <= 4) {
    p -= c;
    p.xy = carTurn(p.xy, -spin.x);
    if (kind == 2) p.xz = carTurn(p.xz, spin.y);
    p += c;
    if (kind <= 2) return p;
  }
  if (kind == 8) {
    p.xz = carTurn(p.xz - c.xz, radians(aMove.y * ${(1 / FIXED).toFixed(6)}) * door) + c.xz;
  } else if (kind == 9) {
    p -= c;
    p.xy = carTurn(p.xy, -1.15 * door);
    p.yz = carTurn(p.yz, 0.2 * door); // un peu vers l'extérieur
    p += c;
  }
  vec3 pivot = vec3(roll.zw, 0.0) * move;
  p -= pivot;
  p.xy = carTurn(p.xy, roll.y);
  p.yz = carTurn(p.yz, roll.x);
  return p + pivot;
}
`;
const poseVertex = (shader) => {
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = shader.vertexShader
    .replace('#include <batching_pars_vertex>', '#include <batching_pars_vertex>' + POSE)
    .replace('#include <begin_vertex>', 'vec3 transformed = carPose(position, 1.0);');
};

/** Sommets : pose, puis couleur, matière et lumière propres au véhicule. */
function vehicleVertex(shader) {
  poseVertex(shader);
  shader.vertexShader = shader.vertexShader
    .replace(
      '#include <common>',
      `#include <common>
varying vec4 vTint;
varying vec4 vSurf;
varying vec3 vGlow;
varying vec3 vOwn;`,
    )
    .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = carPose(normal, 0.0);')
    .replace(
      '#include <fog_vertex>',
      `#include <fog_vertex>
  {
    int slot = int(aSurf.x * 255.0 + 0.5), glow = int(aTint.w * 255.0 + 0.5);
    vec4 paints = carAt(4), more = carAt(5), lamps = carAt(2), state = carAt(3), spin = carAt(1);
    vec3 own = carLinear(aTint.rgb);
    vTint.rgb = slot == 0 ? own : slot == 1 ? carColor(paints.x) : slot == 2 ? carColor(paints.y) :
      slot == 3 ? carColor(paints.z) : slot == 4 ? carColor(paints.w) : slot == 5 ? carColor(more.x) : mix(own, carColor(paints.x), smoothstep(90.0, 420.0, -mvPosition.z));
    vTint.a = more.y;
    vSurf = vec4(aSurf.yzw, 0.0);
    if (slot == 3) vSurf.w = more.z;
    if (slot == 1) {
      // les gris et les teintes sombres sont métallisés, le blanc et les couleurs vives sont unis
      float hi = max(vTint.r, max(vTint.g, vTint.b)), lo = min(vTint.r, min(vTint.g, vTint.b)),
        vivid = (hi - lo) / max(hi, 0.001);
      vSurf.y *= hi > 0.6 && vivid < 0.3 ? 0.1 : mix(1.5, 0.75, vivid);
    }
    vGlow = glow == 1 ? (lamps.x > 1.5 ? vec3(10.0, 9.2, 7.5) : lamps.x > 0.5 ? vec3(7.0, 5.0, 1.9) : vec3(0.0)) :
      glow == 2 ? vec3(3.0, 0.05, 0.03) * lamps.y :
      glow == 3 ? vec3(7.0, 2.3, 0.06) * lamps.z :
      glow == 4 ? vec3(7.0, 2.3, 0.06) * lamps.w :
      glow == 5 ? vec3(0.3, 1.1, 10.0) * state.x :
      glow == 6 ? vec3(9.0, 0.15, 0.15) * state.y :
      glow == 7 ? own * 1.6 * (1.0 - spin.w) : vec3(0.0);
    // épave : tôle brûlée, plus rien ne brille
    vec3 burnt = vec3(0.018, 0.014, 0.012) + own * 0.012;
    vTint.rgb = mix(vTint.rgb, burnt, spin.w);
    vSurf.xyz = mix(vSurf.xyz, vec3(0.95, 0.0, 0.0), spin.w);
    vSurf.w = mix(vSurf.w, 2.0, spin.w);
    vOwn = position;
    if (int(aMove.w + 0.5) >= 1 && int(aMove.w + 0.5) <= 4) vOwn.y = 6.5; // une roue est sale tout autour
  }`,
    )
    .replace(
      'void main() {',
      `vec3 carLinear(vec3 c) { return pow(c, vec3(2.2)); }
vec3 carColor(float v) {
  return carLinear(vec3(floor(v / 65536.0), mod(floor(v / 256.0), 256.0), mod(v, 256.0)) / 255.0) * 0.86;
}
void main() {`,
    );
}

const PARS = `#include <common>
varying vec4 vTint;
varying vec4 vSurf;
varying vec3 vGlow;
varying vec3 vOwn;
uniform sampler2D uCarNoise;
// en ville, le bas du ciel est caché : une carrosserie reflète des façades, puis la chaussée
vec3 cityMirror(vec3 sky, vec3 ambient, vec3 n, vec3 v, float blur) {
  vec3 r = transformDirectionByInverseViewMatrix(reflect(-v, n), viewMatrix);
  float az = atan(r.z, r.x),
    roofs = 0.36 + 0.1 * sin(az * 3.0 + 0.7) + 0.05 * sin(az * 11.0),
    soft = 0.035 + blur * 0.5,
    windows = 0.88 + 0.12 * smoothstep(-0.6, 0.6, sin(az * 22.0)) * smoothstep(-0.4, 0.6, sin(r.y * 40.0));
  vec3 stone = ambient * vec3(0.5, 0.45, 0.38) * mix(windows, 0.9, min(1.0, blur * 3.0)),
    road = ambient * vec3(0.12, 0.12, 0.125);
  return mix(road, mix(stone, sky, smoothstep(roofs - soft, roofs + soft, r.y)), smoothstep(-0.06 - soft, 0.03 + soft, r.y));
}`;
const COLOR = `
  float carGrain = texture2D(uCarNoise, vOwn.xz * 0.021 + vOwn.yy * 0.017).r,
    carDust = vSurf.w > 1.5 ? 0.0 : vTint.a * smoothstep(11.0, 2.0, vOwn.y + carGrain * 5.0 - 2.5) * (0.45 + 0.55 * carGrain);
  diffuseColor.rgb = vTint.rgb;
  if (vSurf.w > 1.5) diffuseColor.rgb += vec3(0.055, 0.02, 0.006) * smoothstep(0.45, 0.8, carGrain); // rouille
  else if (vSurf.w > 0.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.035, 0.16), step(0.5, fract(vOwn.y * 0.62)));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.17, 0.135), carDust * 0.62);`;

/** Carrosserie : peinture vernie, chrome, plastique, pneus. */
function vehiclePaint(shader) {
  vehicleVertex(shader);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', PARS)
    .replace('#include <color_fragment>', COLOR)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(vSurf.x, 0.95, carDust);')
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.y * (1.0 - carDust);')
    .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vGlow;')
    .replace(
      '#include <lights_physical_fragment>',
      `#include <lights_physical_fragment>
  material.clearcoat = vSurf.z * (1.0 - carDust);
  material.clearcoatF0 = vec3(0.055);`,
    )
    .replace(
      '#include <lights_fragment_maps>',
      `#include <lights_fragment_maps>
  vec3 carAmbient = iblIrradiance * RECIPROCAL_PI;
  radiance = cityMirror(radiance, carAmbient, geometryNormal, geometryViewDir, material.roughness);
  clearcoatRadiance = cityMirror(clearcoatRadiance, carAmbient, geometryClearcoatNormal, geometryViewDir, 0.0);`,
    );
}
/** Vitres et ombre de contact : teinte transparente, mais reflets entiers (alpha prémultiplié). */
function vehicleGlass(shader) {
  vehicleVertex(shader);
  shader.vertexShader = shader.vertexShader.replace(
    'vOwn = position;',
    `vOwn = position;
    int glassMove = int(aMove.w + 0.5);
    if (glassMove == 6) vSurf.z *= spin.z; // roues floues
    else if (glassMove != 7) vSurf.z *= 1.0 - spin.w; // une épave n'a plus de vitres
    if (glassMove == 7) vSurf.yz = aSurf.zw; // l'ombre de contact reste sous une épave`,
  );
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', PARS)
    // nappes au sol (ombre de contact, halo de tuning) : pas d'éclairage à calculer
    .replace(
      'void main() {',
      `void main() {
  if (vSurf.y > 0.4) {
    vec3 sheet = vSurf.y > 0.9 ? vec3(0.0) : vTint.rgb * 0.9;
    gl_FragColor = vec4(mix(sheet, fogColor, smoothstep(fogNear, fogFar, vFogDepth)) * vSurf.z, vSurf.z);
    return;
  }`,
    )
    .replace('#include <color_fragment>', 'diffuseColor.rgb = vTint.rgb;')
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = min(vSurf.x, 0.9);')
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = 0.0;')
    .replace(
      '#include <lights_fragment_maps>',
      `#include <lights_fragment_maps>
  radiance = cityMirror(radiance, iblIrradiance * RECIPROCAL_PI, geometryNormal, geometryViewDir, material.roughness);`,
    )
    .replace(
      '#include <opaque_fragment>',
      `float veil = vSurf.z;
  gl_FragColor = vec4(vGlow * 0.14 + totalDiffuse * veil + totalSpecular * step(0.001, veil), veil);`,
    )
    .replace(
      '#include <fog_fragment>',
      `gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor * gl_FragColor.a, smoothstep(fogNear, fogFar, vFogDepth));`,
    )
    .replace('#include <premultiplied_alpha_fragment>', '');
}

const paintMaterial = patchShader(
  patchShader(new T.MeshPhysicalMaterial({ clearcoat: 1, clearcoatRoughness: 0.04 }), 'lamps', lampLight),
  'vehiclePaint',
  vehiclePaint,
);
const glassMaterial = patchShader(
  lit({ transparent: true, premultipliedAlpha: true, depthWrite: false }),
  'vehicleGlass',
  vehicleGlass,
);
const shadowMaterial = patchShader(new T.MeshDepthMaterial(), 'vehiclePose', poseVertex);

export { COLS, MAX, carTex, glassMaterial, paintMaterial, shadowMaterial };
