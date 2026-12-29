// Dessin des personnages : une texture porte la pose et la tenue de chacun (une ligne par personnage), et le
// shader y lit de quoi plier un corps commun à tous. Chaque pièce (tête, veste, béret...) n'est dessinée que pour
// ceux qui la portent ; toutes celles d'un maillage partent en un seul appel (WEBGL_multi_draw), quel que soit le
// nombre de personnages. Fichiers préparés par tools/people/ (public/people/, voir CREDITS.md).
import * as T from 'three';
import { MAXANI, camLook, camera, renderer, scene } from './engine.js';
import { lit, patchShader } from './materials.js';
import { noiseTex } from './noise.js';
import { ROW } from './outfits.js';
import { EXTRA, openPeople, qmul, turn } from './rig.js';

const MAX = 256, // personnages affichés au plus
  WIDTH = 96, // textels d'une ligne : la tenue, puis deux par os (rotation, position et échelle)
  // au-delà, la version légère. Pas de finesse entre les deux : ses appels de plus coûtaient plus que ses triangles
  NEAR = 80,
  SHADE = 300,
  SIZE = 1024;

const data = new Float32Array(MAX * WIDTH * 4),
  poseTex = new T.DataTexture(data, WIDTH, MAX, T.RGBAFormat, T.FloatType);
poseTex.generateMipmaps = false;
/** Texture en couches ; d'ici la fin du chargement, un seul texel par couche. */
function layers(size, depth, pixels, space) {
  const t = new T.DataArrayTexture(pixels, size, size, depth);
  t.colorSpace = space;
  t.magFilter = T.LinearFilter;
  t.minFilter = T.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = Math.min(4, MAXANI);
  t.needsUpdate = true;
  return t;
}
/** Inscriptions des dos et des poitrines, une par ligne (MARK dans outfits.js). */
function markSheet() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.font = 'bold 50px Arial, Helvetica, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  ['POLICE', 'CRS', 'RAID', 'EN GRÈVE'].forEach((s, i) => g.fillText(s, 128, 34 + i * 64, 240));
  const t = new T.CanvasTexture(c);
  t.flipY = false;
  t.anisotropy = MAXANI;
  return t;
}
const uniforms = {
  uPose: { value: poseTex },
  uSkin: { value: layers(1, 1, new Uint8Array(4).fill(188), T.SRGBColorSpace) },
  uRelief: { value: layers(1, 1, new Uint8Array(4).fill(128), T.NoColorSpace) },
  uMarks: { value: markSheet() },
  uGrain: { value: noiseTex },
};

// qui porte chaque pièce : une ligne de texture par pièce, avec les numéros des personnages à la suite
const LINES = 192,
  wearers = new Float32Array(MAX * LINES),
  wearTex = new T.DataTexture(wearers, MAX, LINES, T.RedFormat, T.FloatType);
uniforms.uWear = { value: wearTex };
const multi = renderer.extensions.has('WEBGL_multi_draw');

const BONE_COUNT = 32 + EXTRA;
const VERTEX = `
uniform highp sampler2D uPose;
uniform vec3 uRest[${BONE_COUNT}];
uniform highp sampler2D uWear;
uniform int uLine;
${multi ? '#define PIECE gl_DrawID' : 'uniform int uPiece;\n#define PIECE uPiece'}
attribute vec4 aBone, aWeight, aTag;
int pRow;
vec4 pose(int x) { return texelFetch(uPose, ivec2(x, pRow), 0); }
vec3 spun(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void person(vec3 v, vec3 n, out vec3 p, out vec3 m) {
  p = m = vec3(0.0);
  pRow = int(texelFetch(uWear, ivec2(gl_InstanceID, uLine + PIECE), 0).r + 0.5);
  if (aBone.x < 31.5) {
    // corpulence : surtout le ventre et les hanches
    float fat = pose(0).a, belly = exp(-pow((v.y - 14.2) / 2.8, 2.0)) * smoothstep(3.6, 2.8, abs(v.z));
    vec2 out2 = normalize(vec2(v.x + 0.4, v.z) + 1e-4);
    v.xz += out2 * fat * belly * (0.8 + 0.8 * max(out2.x, 0.0));
    if (aTag.y < 3.5) v += n * fat * 0.16;
  }
  for (int i = 0; i < 4; i++) {
    float w = aWeight[i];
    if (w <= 0.0) break;
    int b = int(aBone[i] + 0.5);
    vec4 q = pose(${ROW} + b * 2), t = pose(${ROW + 1} + b * 2);
    p += w * (spun(q, v - uRest[b]) * t.w + t.xyz);
    m += w * spun(q, n);
  }
}`;
// les quatre derniers sont constants sur un triangle ; "flat" le dirait, mais il fait refaire les indices à chaque
// dessin sous Metal, ce qui coûte plus que tout le reste
const VARYINGS = `
varying vec3 vRest;
varying vec4 vCloth;
varying vec4 vTint, vAccent, vInfo;
varying vec2 vMore;`;
const FRAGMENT = `
${VARYINGS}
uniform mediump sampler2DArray uSkin, uRelief;
uniform sampler2D uMarks, uGrain;
float band(float x, float at, float half_) {
  float w = fwidth(x) + 0.001;
  return smoothstep(half_ + w, half_ - w, abs(x - at));
}
vec3 camo(vec3 base, vec2 p) {
  float a = texture2D(uGrain, p / 9.0).r, b = texture2D(uGrain, p / 7.0 + 0.4).r;
  vec3 c = mix(base, base * 0.42, smoothstep(0.5, 0.53, a));
  c = mix(c, base * vec3(1.9, 1.6, 1.35), smoothstep(0.56, 0.59, b));
  return mix(c, vec3(0.012), smoothstep(0.66, 0.68, texture2D(uGrain, p / 6.0 + 0.7).r));
}`;
// matières (tools/people/extras.py)
const COLOR = `
int mat = int(vInfo.x + 0.5), kind = int(vInfo.z + 0.5);
bool torso = vInfo.w < 0.5;
vec2 pUv = vCloth.xy, fab = vCloth.zw, pDx = dFdx(pUv), pDy = dFdy(pUv);
vec3 tint = vTint.rgb, pRelief = vec3(0.0, 0.0, 1.0);
float pRough = 0.92, pMetal = 0.0, seam = 0.5, ao = 1.0, cloth = 0.0;
if (vInfo.y < 250.0) {
  vec4 r = textureGrad(uRelief, vec3(pUv, vInfo.y), pDx, pDy);
  pRelief.xy = r.xy * 2.0 - 1.0;
  pRelief.z = sqrt(max(0.05, 1.0 - dot(pRelief.xy, pRelief.xy)));
  ao = r.z;
  seam = r.w;
}
if (mat == 0) {
  vec3 s = textureGrad(uSkin, vec3(pUv, vInfo.y), pDx, pDy).rgb;
  // la carte donne les creux et les rougeurs : une peau plus sombre y est aussi plus rouge
  tint *= pow(vec3(2.0 * dot(s, vec3(0.35, 0.5, 0.15))), vec3(0.75, 1.05, 1.15));
  float brow = smoothstep(0.6, 0.85, seam), scalp = smoothstep(0.2, 0.45, seam) * (1.0 - brow);
  tint = mix(tint, mix(vAccent.rgb, vec3(0.05, 0.03, 0.02), 0.5), max(brow * 0.75, scalp * vAccent.a * 0.8));
  pRough = 0.58;
  seam = 0.5;
} else if (mat == 1) {
  tint = textureGrad(uSkin, vec3(pUv, vInfo.y), pDx, pDy).rgb * 0.8;
  pRough = 0.12;
} else if (mat == 2) {
  cloth = 1.0;
  float sh = vMore.x;
  if (kind == 1) {
    // rayures à hauteur constante sur le buste, en anneaux sur les manches ; fondues en moyenne au loin
    float s = (torso ? vRest.y : abs(vRest.z)) / 0.48, w = fwidth(s);
    float line = smoothstep(0.17 + w * 0.7, 0.17 - w * 0.7, abs(fract(s) - 0.5));
    line *= torso ? smoothstep(sh + 0.05, sh - 0.35, vRest.y) : smoothstep(2.6, 2.75, abs(vRest.z));
    tint = mix(tint, vAccent.rgb, mix(line, 0.34, smoothstep(0.4, 0.9, w)));
  }
  else if (kind == 2) {
    tint = torso ? tint * 1.25 : vAccent.rgb;
    if (torso) {
      float refl = max(max(band(vRest.y, 14.1, 0.36), band(vRest.y, 15.9, 0.36)), band(abs(vRest.z), 1.45, 0.3) * step(15.9, vRest.y));
      tint = mix(tint, vec3(0.62, 0.64, 0.66), refl);
      pRough = mix(pRough, 0.35, refl);
      if (vRest.x > 0.0) tint *= 1.0 - 0.7 * band(vRest.z, 0.0, 0.05);
    }
  } else if (kind == 3 || kind == 7) {
    // l'ouverture de la veste laisse voir la chemise et la cravate, ou un pull
    float base = sh - 5.0, wide = 0.62 * clamp((fab.y - base) / 4.4, 0.0, 1.2);
    if (torso && fab.y > base) {
      float in_ = smoothstep(wide + 0.02, wide - 0.02, abs(fab.x));
      vec3 under = vAccent.rgb;
      if (kind == 3) under = mix(vec3(0.72), vAccent.rgb, smoothstep(0.015, -0.015, abs(fab.x) - 0.1 - 0.05 * (sh - fab.y) / 5.0));
      tint = mix(tint, under, in_);
    }
  } else if (kind == 4) tint = camo(tint, vRest.zy + vRest.x);
  else if (kind == 5) {
    if (!torso) tint = mix(tint, vec3(0.75), max(band(abs(fab.x), 0.16, 0.05), band(fab.x, 0.0, 0.05)));
    else if (vRest.x > 0.0) tint = mix(tint, vec3(0.75), band(vRest.z, 0.0, 0.07));
  } else if (kind == 6 && !torso) tint = vAccent.rgb;
} else if (mat == 3) {
  cloth = 1.0;
  if (kind == 1) {
    // jean : délavé sur les cuisses et les genoux, coutures plus claires, toile irrégulière
    float worn = max(seam - 0.5, 0.0) * 2.0;
    tint = mix(tint, tint * 1.7 + 0.09, worn * 1.5) * (0.86 + 0.28 * texture2D(uGrain, pUv * vec2(26.0, 9.0)).r);
    seam = min(seam, 0.5);
  } else if (kind == 2) tint = camo(tint, vRest.zy + vRest.x);
  else if (kind == 3) tint = mix(tint, vec3(0.75), max(band(abs(fab.x), 0.13, 0.04), band(fab.x, 0.0, 0.04)));
} else if (mat == 4) {
  pRough = 0.55;
  tint *= vRest.y < 0.32 ? 0.35 : 1.0;
} else if (mat == 5) {
  tint *= vInfo.y < 250.0 ? 0.35 + 1.1 * ao : 1.0;
  ao = 1.0;
  pRough = 0.62;
} else if (mat == 6) {
  if (kind == 1) {
    tint = mix(tint, vec3(0.62, 0.42, 0.03), max(band(vRest.y, 23.05, 0.07), band(vRest.y, 23.35, 0.07)));
    pRough = 0.3;
  } else if (kind == 2) tint = camo(tint, vRest.zy + vRest.x);
  else if (kind == 3) pRough = 0.45;
  else cloth = 1.0;
} else if (mat == 7) pRough = 0.75;
else if (mat == 8) tint = vec3(0.018), pRough = 0.6;
else if (mat == 9) tint = vec3(0.45), pRough = 0.35, pMetal = 0.9;
else if (mat == 10) tint = vec3(0.24, 0.14, 0.07);
else if (mat == 11) {
  float score = smoothstep(0.62, 0.75, sin(vRest.y * 4.2 + vRest.x * 5.0));
  tint = mix(vec3(0.42, 0.2, 0.06), vec3(0.72, 0.5, 0.26), score);
} else if (mat == 12) cloth = 1.0;
else if (mat == 13) tint = vec3(0.7);
if ((mat == 2 && torso || mat == 12) && vMore.y > 0.5) {
  bool back = vRest.x < -0.3;
  float half_ = back ? 1.75 : 1.35, y0 = back ? 17.0 : 16.6;
  vec2 m = vec2(0.5 + (back ? 0.5 : -0.5) * vRest.z / half_, 0.5 - (vRest.y - y0) / (half_ * 0.55));
  if (abs(m.x - 0.5) < 0.5 && abs(m.y - 0.5) < 0.5)
    tint = mix(tint, vec3(0.78), texture2D(uMarks, vec2(m.x, (m.y + vMore.y - 1.0) / 4.0)).a);
}
tint *= 1.0 + (seam - 0.5) * 1.5;
tint *= mix(1.0, ao, 0.8);
if (cloth > 0.0) {
  tint *= 0.9 + 0.2 * texture2D(uGrain, pUv * 14.0 + vRest.xy * 0.4).r;
  // duvet du tissu : le bord d'une manche accroche la lumière
  float edge = 1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition)));
  tint += (tint * 0.6 + 0.012) * edge * edge * edge;
}
diffuseColor.rgb = mix(tint, vec3(1.0), vTint.a * 0.6);`;

/** Retouche commune au dessin et aux ombres ; seule la position de repos des os diffère d'un corps à l'autre. */
const patchPerson = (rest, line, shadow) => (shader) => {
  Object.assign(shader.uniforms, uniforms, {
    uRest: { value: rest },
    uLine: { value: line },
    uPiece: { value: 0 },
  });
  shader.vertexShader = shader.vertexShader.replace(
    '#include <common>',
    `#include <common>\n${VERTEX}${shadow ? '' : `\n${VARYINGS}\nattribute vec2 aUv, aFab;`}`,
  );
  if (shadow) {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      'vec3 transformed, pNormal; person(position * 64.0, normal, transformed, pNormal); transformed -= pNormal * 0.1;',
    );
    return;
  }
  shader.vertexShader = shader.vertexShader
    .replace(
      '#include <beginnormal_vertex>',
      `vec3 pPlace, objectNormal;
person(position * 64.0, normal, pPlace, objectNormal);
int mat = int(aTag.y + 0.5);
vRest = position * 64.0;
vCloth = vec4(aUv, aFab * 32.0);
// couleur de chaque matière (outfits.js)
int slot = mat == 0 ? 0 : mat == 5 ? 4 : mat == 6 ? 5 : mat == 7 ? 6 : mat == 12 ? 7 : clamp(mat - 1, 1, 3);
vTint = vec4(pose(slot).rgb, pose(3).a);
vAccent = mat == 0 ? pose(4) : pose(8);
vInfo = vec4(aTag.yz, mat == 2 ? pose(1).a : mat == 3 ? pose(2).a : mat == 6 ? pose(7).a : 0.0, aTag.w);
vMore = vec2(uRest[20].y, pose(8).a);`,
    )
    .replace('#include <begin_vertex>', 'vec3 transformed = pPlace;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${FRAGMENT}`)
    .replace('#include <color_fragment>', COLOR)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = pRough;')
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = pMetal;')
    .replace(
      '#include <normal_fragment_maps>',
      `{
  // repère de la texture sur la surface, tiré des dérivées
  vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition),
    a = cross(dy, normal), b = cross(normal, dx),
    tu = a * pDx.x + b * pDy.x, tv = a * pDx.y + b * pDy.y;
  float len = max(dot(tu, tu), dot(tv, tv));
  if (len > 0.0) normal = normalize((tu * pRelief.x + tv * pRelief.y) * inversesqrt(len) + normal * pRelief.z);
}`,
    );
};

/** Pièces d'un maillage, rangées à la suite dans ses triangles : numéro, nombre d'indices et place en octets. */
function piecesOf(index, tag) {
  const ids = [],
    counts = [],
    starts = [];
  for (let i = 0; i < index.length; i += 3) {
    const id = tag[index[i] * 4];
    if (id !== ids.at(-1)) {
      ids.push(id);
      counts.push(0);
      starts.push(i * 2);
    }
    counts[counts.length - 1] += 3;
  }
  return { ids, counts: Int32Array.from(counts), starts: Int32Array.from(starts) };
}
/** Dessine chaque pièce autant de fois qu'elle est portée, avec le programme que three.js vient de préparer. */
function drawPieces(material, { pieces }, times) {
  const gl = renderer.getContext(),
    { counts, starts } = pieces;
  let total = 0;
  for (let i = 0; i < counts.length; i++) total += counts[i] * times[i];
  if (!total) return;
  // demandée à chaque fois : elle change quand le navigateur perd puis rend le contexte graphique
  if (multi)
    renderer.extensions
      .get('WEBGL_multi_draw')
      .multiDrawElementsInstancedWEBGL(
        gl.TRIANGLES,
        counts,
        0,
        gl.UNSIGNED_SHORT,
        starts,
        0,
        times,
        0,
        counts.length,
      );
  else {
    const uniforms = renderer.properties.get(material).currentProgram.getUniforms();
    for (let i = 0; i < counts.length; i++) {
      if (!times[i]) continue;
      uniforms.setValue(gl, 'uPiece', i);
      gl.drawElementsInstanced(gl.TRIANGLES, counts[i], gl.UNSIGNED_SHORT, starts[i], times[i]);
    }
  }
  renderer.info.update(total, gl.TRIANGLES, 1);
}

let rig = null; // squelette et animations, une fois chargés
const meshes = {};
function build(file) {
  const legs = [
      [-2.7, -0.8],
      [-2.7, 0.8],
      [2.7, -0.8],
      [2.7, 0.8],
    ].map(([x, z]) => new T.Vector3(x, 4.4, z)),
    restOf = (sex) => [
      ...file.bones.map((_, i) => new T.Vector3().fromArray(file.joint[sex], i * 3)),
      new T.Vector3(),
      new T.Vector3(),
      ...legs,
      new T.Vector3(),
    ];
  const rests = { m: restOf('m'), f: restOf('f') },
    skinned = (material, ...patch) => {
      material.extensions = { multiDraw: true };
      return patchShader(material, 'people', patchPerson(...patch));
    };
  let line = 0;
  for (const [name, m] of Object.entries(file.meshes)) {
    const g = new T.InstancedBufferGeometry();
    for (const [to, from, size, norm] of [
      ['position', 'pos', 4, true],
      ['normal', 'nrm', 4, true],
      ['aUv', 'uv', 2, true],
      ['aFab', 'fab', 2, true],
      ['aBone', 'bone', 4, false],
      ['aWeight', 'weight', 4, true],
      ['aTag', 'tag', 4, false],
    ])
      g.setAttribute(to, new T.BufferAttribute(file.read(m[from]), size, norm));
    const index = file.read(m.index);
    g.setIndex(new T.BufferAttribute(index, 1));
    g.instanceCount = 0; // three.js prépare le dessin, drawPieces le fait
    const rest = rests[name[0] === 'f' ? 'f' : 'm'],
      mesh = new T.Mesh(g, skinned(lit({ side: T.DoubleSide }), rest, line, false)),
      pieces = piecesOf(index, file.read(m.tag));
    mesh.frustumCulled = false; // tri fait personnage par personnage, dans endCrowd
    mesh.receiveShadow = true;
    const set = {
      mesh,
      line,
      pieces,
      seen: new Int32Array(pieces.ids.length),
      all: new Int32Array(pieces.ids.length),
    };
    mesh.onAfterRender = (r, s, c, geo, material) => drawPieces(material, set, set.seen);
    if (name.endsWith('-far')) {
      // les ombres de tous viennent de la version légère ; seuls les lointains sont dessinés avec elle
      mesh.castShadow = true;
      mesh.customDepthMaterial = skinned(new T.MeshDepthMaterial(), rest, line, true);
      mesh.onAfterShadow = (r, o, c, sc, geo, material) => drawPieces(material, set, set.all);
    }
    scene.add(mesh);
    meshes[name] = set;
    line += pieces.ids.length;
  }
  rig = file;
}

const url = (name) => `${import.meta.env?.BASE_URL ?? '/'}people/${name}`;
/** Pixels d'une image faite de `tiles` carrés côte à côte. */
async function pixels(name, tiles) {
  const img = new Image();
  img.src = url(name + '.webp');
  await img.decode();
  const c = document.createElement('canvas');
  c.width = SIZE * tiles;
  c.height = SIZE;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, SIZE * tiles, SIZE);
  return g.getImageData(0, 0, SIZE * tiles, SIZE).data;
}
async function loadLooks(names) {
  const N = SIZE * SIZE * 4,
    relief = new Uint8Array(N * names.length).fill(128),
    skins = names.filter((n) => n.startsWith('skin')),
    skin = new Uint8Array(N * skins.length).fill(188);
  const attempt = async (name, fill) => {
    try {
      await fill();
    } catch (e) {
      console.warn(`Texture ${name} illisible`, e);
    }
  };
  await Promise.all([
    ...names.map((name, i) =>
      attempt(name, async () => {
        // x et y de la normale, occlusion, teinte : quatre images grises
        const src = await pixels(name + '-n', 4);
        for (let y = 0, d = N * i; y < SIZE; y++)
          for (let x = 0; x < SIZE; x++, d += 4)
            for (let k = 0; k < 4; k++) relief[d + k] = src[(y * SIZE * 4 + x + k * SIZE) * 4];
      }),
    ),
    ...skins.map((name, i) => attempt(name, async () => skin.set(await pixels(name, 1), N * i))),
  ]);
  for (const [name, depth, bytes, space] of [
    ['uRelief', names.length, relief, T.NoColorSpace],
    ['uSkin', skins.length, skin, T.SRGBColorSpace],
  ]) {
    const old = uniforms[name].value;
    uniforms[name].value = layers(SIZE, depth, bytes, space);
    // les pixels ne servent plus une fois sur la carte graphique
    uniforms[name].value.onUpdate = (t) => (t.image.data = null);
    old.dispose();
  }
}
async function loadPeople(tries = 4) {
  try {
    const res = await fetch(url('people.bin'));
    if (!res.ok) throw new Error(res.status);
    const file = openPeople(await res.arrayBuffer());
    build(file);
    await loadLooks(file.layers);
  } catch (e) {
    console.warn('Personnages illisibles', e);
    if (rig || tries <= 1) return;
    await new Promise((done) => setTimeout(done, 3000));
    await loadPeople(tries - 1);
  }
}
const peopleReady = loadPeople();
renderer.domElement.addEventListener('webglcontextrestored', () => rig && loadLooks(rig.layers));

/* ----- à chaque image */

const seen = [],
  frustum = new T.Frustum(),
  sphere = new T.Sphere(new T.Vector3(), 34),
  _m = new T.Matrix4();
let count = 0,
  ox = 0,
  oz = 0;
function beginCrowd() {
  count = 0;
  // positions relatives à un point proche de la caméra : loin de l'origine, un float ne suffit plus
  ox = Math.round(camLook.x);
  oz = Math.round(camLook.z);
  frustum.setFromProjectionMatrix(_m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
}
/** Ajoute un personnage : tenue, corps posé (motion.js), repère { q, p, k } dans le monde et éclat d'un coup. */
function addPerson(outfit, body, at, flash) {
  if (count >= MAX) return;
  const { Q, P } = body.pose,
    { q, p, k } = at,
    o = count * WIDTH * 4;
  data.set(outfit.row, o);
  data[o + 15] = flash;
  p0[0] = p[0] - ox;
  p0[1] = p[1];
  p0[2] = p[2] - oz;
  const bones = outfit.carry ? BONE_COUNT : rig.bones.length;
  for (let b = 0, d = o + ROW * 4; b < bones; b++, d += 8) {
    qmul(data, d, q, 0, Q, b * 4);
    turn(data, d + 4, q, 0, P[b * 3] * k, P[b * 3 + 1] * k, P[b * 3 + 2] * k, p0, 0);
    data[d + 7] = k;
  }
  sphere.center.set(p[0], p[1] + 12, p[2]);
  const far = camera.position.distanceTo(sphere.center);
  const s = (seen[count] ??= {});
  s.row = count++;
  s.sex = outfit.sex;
  s.wear = outfit.parts;
  s.far = far;
  s.shown = frustum.intersectsSphere(sphere);
}
const p0 = new Float32Array(3);
function endCrowd() {
  if (!rig) return;
  const list = seen.slice(0, count).sort((a, b) => a.far - b.far);
  for (const k in meshes) meshes[k].all.fill(0);
  const put = (name, s) => {
    const { line, all, pieces } = meshes[name];
    for (let i = 0; i < all.length; i++)
      if (s.wear.has(pieces.ids[i])) wearers[(line + i) * MAX + all[i]++] = s.row;
  };
  // d'abord ceux qu'on voit, puis ceux dont la version légère ne donne que l'ombre
  for (const s of list) {
    if (!s.shown) continue;
    const level = s.far < NEAR ? '' : '-far';
    s.level = level;
    put(s.sex + level, s);
    put('x' + level, s);
  }
  for (const k in meshes) meshes[k].seen.set(meshes[k].all);
  for (const s of list) {
    // hors champ, seule l'ombre d'un personnage proche peut entrer dans l'image
    if (s.shown ? s.level === '-far' : s.far > SHADE) continue;
    put(s.sex + '-far', s);
    put('x-far', s);
  }
  for (const k in meshes) meshes[k].mesh.position.set(ox, 0, oz);
  if (count) poseTex.needsUpdate = wearTex.needsUpdate = true;
}
const theRig = () => rig;

export { addPerson, beginCrowd, endCrowd, peopleReady, theRig };
