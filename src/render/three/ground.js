// Sol de la ville. Le plan 2D (draw2d.js) dit quelle matière se trouve où ; le shader y pose de vraies textures
// à l'échelle, avec usure et salissures. Le plan est converti une fois en masque net : peinture, bitume, dalles.
import * as T from 'three';
import { withCtx } from '../../core/canvas.js';
import { HALF_ROAD, NB, RC, UNITS_PER_METER, WORLD } from '../../world/layout.js';
import { roadOpen } from '../../world/roads.js';
import { BRIDGES, SEINE_ROW } from '../../world/seine.js';
import { blocks } from '../../world/city.js';
import { AVENUE, AV_ROAD, ETOILE_C, RO } from '../../world/etoile.js';
import { MAXANI, renderer, scene } from './engine.js';
import { lit, patchShader } from './materials.js';
import { LAYER, SURFACE_GLSL, WORLD_POS, surfaceUniforms } from './surfaces.js';

const TILES = 3, // une seule texture serait floue sur toute la ville (~1 px par unité ici)
  MASK = 2560,
  PLAN = 1024, // la couleur ne sert qu'aux pelouses, allées et teintes : elle peut être plus grossière
  SPAN = WORLD / TILES,
  GROUND_ORDER = 1; // après les immeubles et les voitures, qui en cachent une bonne partie

/* ---------- plan -> masque ---------- */
const maskScene = new T.Scene(),
  maskCam = new T.Camera(),
  maskMat = new T.ShaderMaterial({
    uniforms: { uPlan: { value: null } },
    depthTest: false,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    // R peinture, G bitume, B dalles de trottoir, A sol plein (0 : Seine, tranchée du périph, caniveaux)
    fragmentShader: `
      uniform sampler2D uPlan;
      varying vec2 vUv;
      void main() {
        vec4 c = texture2D(uPlan, vUv);
        c.rgb /= max(c.a, 0.001);
        float lum = dot(c.rgb, vec3(0.3, 0.6, 0.1)), warm = c.r - c.b,
          sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b)),
          grey = step(sat, 0.045) * step(warm, 0.032),
          slab = step(0.032, warm) * step(sat, 0.1) * step(0.45, lum);
        gl_FragColor = vec4(grey * smoothstep(0.32, 0.8, lum), grey, slab, step(0.5, c.a));
      }`,
  });
maskScene.add(new T.Mesh(new T.PlaneGeometry(2, 2), maskMat));

const canvas = (size) => Object.assign(document.createElement('canvas'), { width: size, height: size });
/** Dessin 2D d'une tuile de la ville. */
function planCanvas(tx, ty, draw) {
  const big = canvas(MASK),
    g = big.getContext('2d');
  g.scale(MASK / SPAN, MASK / SPAN);
  g.translate(-tx * SPAN, -ty * SPAN);
  withCtx(g, draw);
  return big;
}
function drawMask(plan, target) {
  const src = new T.CanvasTexture(plan);
  src.generateMipmaps = false;
  src.minFilter = src.magFilter = T.NearestFilter;
  src.premultiplyAlpha = true;
  maskMat.uniforms.uPlan.value = src;
  renderer.setRenderTarget(target);
  renderer.render(maskScene, maskCam);
  renderer.setRenderTarget(null);
  src.dispose();
}
/** Une tuile du sol : { plan, mask }, à partir du dessin 2D. */
function groundTile(tx, ty, draw) {
  const big = planCanvas(tx, ty, draw);
  const mask = new T.WebGLRenderTarget(MASK, MASK, {
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
    anisotropy: MAXANI,
  });
  drawMask(big, mask);
  // contexte WebGL perdu (veille, pilote relancé) : le masque n'existait que sur la carte graphique
  renderer.domElement.addEventListener('webglcontextrestored', () =>
    drawMask(planCanvas(tx, ty, draw), mask),
  );
  const small = canvas(PLAN),
    s = small.getContext('2d');
  s.fillStyle = '#8c877d'; // bords des trous : pas de liseré noir
  s.fillRect(0, 0, PLAN, PLAN);
  s.drawImage(big, 0, 0, PLAN, PLAN);
  big.width = big.height = 0; // 26 Mo par tuile, rendus tout de suite
  const plan = new T.CanvasTexture(small);
  plan.colorSpace = T.SRGBColorSpace;
  plan.anisotropy = MAXANI;
  return { plan, mask: mask.texture };
}

/* ---------- shader ---------- */
const L = (name) => `${LAYER[name].i}.0, gp, ${LAYER[name].size.toFixed(1)}, gdx, gdy, detail`;
/** map : couleurs du plan ; alphaMap : masque des matières. */
function groundShader(shader) {
  Object.assign(shader.uniforms, surfaceUniforms);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${SURFACE_GLSL}`)
    .replace(
      '#include <map_fragment>',
      `vec4 mask = texture2D(alphaMap, vAlphaMapUv);
if (mask.a < 0.5) discard;
vec3 plan = texture2D(map, vMapUv).rgb;
vec3 gw = ${WORLD_POS};
vec2 gp = gw.xz, gdx = dFdx(gp), gdy = dFdy(gp);
float dist = length(vViewPosition), detail = smoothstep(700.0, 260.0, dist);
// trois échelles d'irrégularités : le quartier, la rue, la semelle
float big = texture2D(uNoise, gp / 2300.0).r, mid = texture2D(uNoise, gp / 310.0 + 0.37).r,
  fine = texture2D(uNoise, gp / 46.0).r;
float asphalt = smoothstep(0.35, 0.65, mask.g), slab = smoothstep(0.35, 0.65, mask.b);
Surface g = Surface(vec3(0.0), vec2(0.0), 0.9);
float planLum = dot(plan, vec3(0.3, 0.6, 0.1));
if (asphalt > 0.0) {
  g = surface(${L('asphalt')});
  float worn = smoothstep(0.52, 0.62, mid * 0.7 + big * 0.3);
  if (worn > 0.0) g = blendSurface(g, surface(${L('asphalt-worn')}), worn);
  // rustines, traces de pneus et bouches d'égout viennent du plan
  g.color *= vec3(1.22, 1.24, 1.32) * clamp(planLum / 0.047, 0.5, 1.15);
  // peinture : usée par plaques, et mangée par le grain du bitume
  float paint = smoothstep(0.3, 0.55, mask.r + (fine - 0.5) * 0.35 - 0.06) *
    (1.0 - 0.75 * smoothstep(0.55, 0.75, mid * 0.5 + fine * 0.5));
  g.color = mix(g.color, vec3(0.62, 0.61, 0.57) * (0.75 + 0.5 * fine), paint * 0.92);
  g.rough = mix(g.rough, 0.6, paint);
}
if (asphalt < 1.0) {
  Surface o;
  float grass = smoothstep(0.02, 0.07, plan.g - max(plan.r, plan.b)),
    paves = smoothstep(0.05, 0.12, plan.b - plan.g),
    sand = smoothstep(0.1, 0.2, plan.r - plan.b) * (1.0 - grass) * step(plan.r * 0.2, plan.b);
  if (slab > 0.5) {
    o = surface(${L('slabs')});
    o.color *= vec3(1.75, 1.85, 2.0) * clamp(planLum / 0.45, 0.6, 1.35); // le béton de Paris est plus gris
  } else if (paves > 0.5) {
    o = surface(${L('paves')});
    o.color *= vec3(1.25, 1.2, 1.15);
  } else if (grass > 0.5) {
    o = surface(${L('grass')});
    o.color *= mix(vec3(1.0), vec3(1.5, 1.2, 0.9), smoothstep(0.42, 0.68, mid * 0.45 + big * 0.55)) * 1.25;
  } else if (sand > 0.5) {
    o = surface(${L('gravel')});
    o.color *= 1.2;
  } else {
    o = surface(${L('stone')});
    o.color = plan * o.color / 0.27;
  }
  g = blendSurface(o, g, asphalt);
}
// salissures : elles cassent la répétition des motifs et s'accumulent par plaques
g.color *= (0.78 + 0.44 * big) * (0.84 + 0.32 * mid) * (0.92 + 0.16 * fine);
diffuseColor.rgb = g.color;`,
    )
    .replace('#include <alphamap_fragment>', '')
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(g.rough, 0.35, 1.0);')
    .replace(
      '#include <normal_fragment_maps>',
      // le sol est vu de dessus : x de la texture = x du monde, y de la texture = -z du monde
      'normal = normalize(normal + (viewMatrix * vec4(g.n.x, 0.0, -g.n.y, 0.0)).xyz);',
    );
}
const groundMaterial = (plan, mask) =>
  patchShader(lit({ map: plan, alphaMap: mask }), 'ground', groundShader);
/** Texture d'un seul texel, pour un sol d'une seule matière. */
function texel(rgba, colorSpace = T.NoColorSpace) {
  const t = new T.DataTexture(Uint8Array.from(rgba), 1, 1);
  t.colorSpace = colorSpace;
  t.needsUpdate = true;
  return t;
}
/** Sol d'une seule matière, hors du plan (caniveaux, quais bas) : couleur du plan et masque constants. */
const plainGround = (rgb, mask) =>
  groundMaterial(texel([...rgb, 255], T.SRGBColorSpace), texel([...mask, 255]));

const asphaltMat = plainGround([58, 59, 64], [0, 255, 0]),
  slabMat = plainGround([186, 181, 170], [0, 0, 255]),
  pavesMat = plainGround([164, 150, 200], [0, 0, 0]),
  grassMat = plainGround([92, 128, 62], [0, 0, 0]);

/* ---------- bordures ---------- */
const CURB_W = 4.5, // 32 cm de granit
  DROP = 1.7, // fond du caniveau, 12 cm sous le trottoir
  GUTTER = 9;
/** Bordures : un bloc par mètre ; uv.x = distance le long de la bordure, en unités. */
const granite = patchShader(lit({ color: '#a7a39a', roughness: 0.8 }), 'curb', (shader) => {
  Object.assign(shader.uniforms, surfaceUniforms);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying float vAlong;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAlong = uv.x;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\nvarying float vAlong;\n${SURFACE_GLSL}`)
    .replace(
      '#include <color_fragment>',
      `#include <color_fragment>
vec3 cw = ${WORLD_POS};
float along = vAlong / ${UNITS_PER_METER.toFixed(1)}, cell = fract(along),
  joint = smoothstep(0.0, fwidth(along) + 0.012, min(cell, 1.0 - cell));
diffuseColor.rgb *= mix(0.45, 1.0, joint) * (0.82 + 0.36 * fract(sin(floor(along) * 12.9898) * 43758.5)) *
  (0.75 + 0.5 * texture2D(uNoise, (cw.xz + cw.y) / 40.0).r);`,
    );
});
/** Côtés de pâtés bordés par une chaussée : [x0, z0, x1, z1, normale vers la rue]. */
function curbLines() {
  const lines = [];
  for (const row of blocks)
    for (const b of row) {
      if (b.type === 'periph' || b.type === 'seine') continue;
      const { bx: i, by: j } = b,
        gx0 = RC(i) + HALF_ROAD,
        gy0 = RC(j) + HALF_ROAD,
        gx1 = RC(i + 1) - HALF_ROAD,
        gy1 = RC(j + 1) - HALF_ROAD;
      if (b.y0 === gy0 && roadOpen(i, j, i + 1, j)) lines.push([b.x0, b.y0, b.x1, b.y0, 0, -1]);
      if (b.y1 === gy1 && roadOpen(i, j + 1, i + 1, j + 1)) lines.push([b.x0, b.y1, b.x1, b.y1, 0, 1]);
      if (b.x0 === gx0 && roadOpen(i, j, i, j + 1)) lines.push([b.x0, b.y0, b.x0, b.y1, -1, 0]);
      if (b.x1 === gx1 && roadOpen(i + 1, j, i + 1, j + 1)) lines.push([b.x1, b.y0, b.x1, b.y1, 1, 0]);
    }
  // trottoirs des quais hauts, ouverts au débouché des ponts routiers
  const cuts = BRIDGES.filter((br) => br.cars).sort((a, b) => a.x - b.x);
  for (const [z, n] of [
    [RC(SEINE_ROW) + HALF_ROAD, -1],
    [RC(SEINE_ROW + 1) - HALF_ROAD, 1],
  ])
    for (let i = 2; i < NB - 2; i++) {
      const row = n < 0 ? SEINE_ROW : SEINE_ROW + 1;
      if (!roadOpen(i, row, i + 1, row)) continue;
      let x = RC(i) - HALF_ROAD;
      const end = RC(i + 1) - HALF_ROAD;
      for (const br of cuts) {
        if (br.x + HALF_ROAD <= x || br.x - HALF_ROAD >= end) continue;
        if (br.x - HALF_ROAD > x) lines.push([x, z, br.x - HALF_ROAD, z, 0, n]);
        x = br.x + HALF_ROAD;
      }
      if (x < end) lines.push([x, z, end, z, 0, n]);
    }
  // Champs-Élysées, coupés aux rues qui traversent
  const { x: ex, y: ey } = ETOILE_C;
  for (let k = AVENUE.i0; k < AVENUE.i1; k++) {
    const x = Math.max(ex + RO, RC(k) + HALF_ROAD);
    for (const s of [-1, 1])
      lines.push([x, ey + s * AV_ROAD, RC(k + 1) - HALF_ROAD, ey + s * AV_ROAD, 0, -s]);
  }
  return lines;
}
/** Coupe du trottoir vers la rue : [distance à la bordure, altitude], de l'intérieur vers la chaussée. */
const CURB_TOP = [
    [-CURB_W - 0.3, -0.2],
    [-CURB_W, 0.12],
    [-0.5, 0.12],
    [0, -0.35],
    [0.15, -DROP],
  ],
  CURB_LOW = [
    [0.15, -DROP],
    [2.2, -DROP],
    [GUTTER + 1.5, -0.25],
  ];
function strip(lines, profile) {
  const pos = [],
    uv = [];
  for (const [x0, z0, x1, z1, nx, nz] of lines) {
    // les coins : chaque bande est prolongée ou raccourcie en onglet
    const ux = Math.sign(x1 - x0),
      uz = Math.sign(z1 - z0),
      at = (end, [d, y]) =>
        end
          ? [x1 + nx * d + ux * d, y, z1 + nz * d + uz * d]
          : [x0 + nx * d - ux * d, y, z0 + nz * d - uz * d];
    for (let k = 0; k < profile.length - 1; k++) {
      const a = at(0, profile[k]),
        b = at(1, profile[k]),
        c = at(1, profile[k + 1]),
        d = at(0, profile[k + 1]);
      // sens des sommets : la face regarde vers le haut quel que soit le côté du pâté
      const up = ux * nz - uz * nx > 0;
      for (const p of up ? [a, d, c, a, c, b] : [a, c, d, a, b, c]) {
        pos.push(...p);
        uv.push(ux ? p[0] : p[2], 0);
      }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}
/** Ouvre le plan au-dessus des caniveaux, dans le dessin 2D : la bordure en relief prend la place. */
function cutGutters(ctx) {
  for (const [x0, z0, x1, z1, nx, nz] of curbLines())
    ctx.clearRect(
      Math.min(x0, x1) + (nx < 0 ? -GUTTER : 0),
      Math.min(z0, z1) + (nz < 0 ? -GUTTER : 0),
      nx ? GUTTER : x1 - x0,
      nz ? GUTTER : z1 - z0,
    );
}
function buildCurbs() {
  // une géométrie par ligne, pour que la fusion les range par tuile
  for (const line of curbLines())
    for (const [profile, material] of [
      [CURB_TOP, granite],
      [CURB_LOW, asphaltMat],
    ]) {
      const m = new T.Mesh(strip([line], profile), material);
      m.receiveShadow = true;
      scene.add(m);
    }
}

/** Construit le sol à partir du dessin du plan (`draw`, appelé une fois par tuile). */
function buildGround(draw) {
  for (let ty = 0; ty < TILES; ty++)
    for (let tx = 0; tx < TILES; tx++) {
      const { plan, mask } = groundTile(tx, ty, draw),
        m = new T.Mesh(new T.PlaneGeometry(SPAN, SPAN), groundMaterial(plan, mask));
      m.rotation.x = -Math.PI / 2;
      m.position.set((tx + 0.5) * SPAN, 0, (ty + 0.5) * SPAN);
      m.receiveShadow = true;
      m.renderOrder = GROUND_ORDER;
      scene.add(m);
    }
  buildCurbs();
}

export { asphaltMat, buildGround, cutGutters, granite, grassMat, pavesMat, slabMat };
