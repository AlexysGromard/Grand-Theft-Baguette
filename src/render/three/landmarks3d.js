// Monuments vus de la rue : l'Arc de Triomphe et l'extérieur de Notre-Dame. Emprises au sol dans world/etoile.js et
// world/city.js ; ici, des plaques de pierre percées d'arcs, des moulures et des statues, fusionnées avec la ville.
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ARC, ETOILE_C } from '../../world/etoile.js';
import { ctex, scene } from './engine.js';
import { lit, patchShader } from './materials.js';
import { sheet } from './roofs.js';
import { seeThrough } from './seeThrough.js';
import { textured } from './surfaces.js';

const { PI } = Math;
const uFlood = { value: 0 };
/** Projecteurs au pied des monuments, la nuit : la pierre éclairée par en dessous, plus fort en bas. */
const flood = (m) =>
  patchShader(m, 'flood', (shader) => {
    shader.uniforms.uFlood = uFlood;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vHigh;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvHigh = transformed.y;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vHigh;\nuniform float uFlood;')
      .replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
vec3 fn = normal * mat3(viewMatrix);
// deux rangées de projecteurs au sol, de part et d'autre : le relief garde ses ombres
float beam = 0.1 + 1.25 * max(0.0, dot(fn, vec3(-0.66, -0.5, 0.56))) + 1.25 * max(0.0, dot(fn, vec3(0.66, -0.5, -0.56)));
totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.66, 0.33) * uFlood * beam * (0.3 + 0.9 * exp(-vHigh / 90.0));`,
      );
  });
const stone = flood(textured('stone', { color: '#d9cfba', vertexColors: true })),
  worn = flood(textured('stone', { color: '#c3b79f', vertexColors: true })),
  dark = lit({ color: '#17171a', roughness: 0.7 }),
  glass = lit({ color: '#1b2230', roughness: 0.2 }),
  wood = flood(lit({ color: '#5a2a1c', roughness: 0.6 })),
  lead = { x: sheet('#7d868c'), z: sheet('#7d868c') };
for (const m of [stone, worn]) seeThrough(m, true);

/* ---------- outils ---------- */
/** Occlusion dans les sommets : plus la pierre est en retrait du mur (z < 0), plus elle est sombre. */
function hollow(geo, material) {
  if (!material.vertexColors) return;
  const p = geo.getAttribute('position'),
    c = new Float32Array(p.count * 3);
  geo.computeBoundingBox();
  const depth = geo.boundingBox.min.z < -20 ? 0 : 0.06; // un volume qui traverse le monument n'est pas en retrait
  for (let i = 0; i < p.count; i++)
    c.fill(Math.min(1, Math.max(0.3, 1 + p.getZ(i) * depth)), i * 3, i * 3 + 3);
  geo.setAttribute('color', new T.BufferAttribute(c, 3));
}
/** Volume plein, à l'écart d'une façade. */
function solid(geo, material) {
  if (material.vertexColors)
    geo.setAttribute(
      'color',
      new T.BufferAttribute(new Float32Array(geo.getAttribute('position').count * 3).fill(1), 3),
    );
  const mesh = new T.Mesh(geo, material);
  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);
}
/**
 * Repère d'une façade : (x, z) son milieu au sol, (nx, nz) sa normale. put() place une géométrie dessinée en
 * (le long du mur, hauteur, avancée).
 */
function facing(x, z, nx, nz) {
  const m = new T.Matrix4().makeBasis(
    new T.Vector3(nz, 0, -nx),
    new T.Vector3(0, 1, 0),
    new T.Vector3(nx, 0, nz),
  );
  m.setPosition(x, 0, z);
  return (geo, material, shadow = true) => {
    hollow(geo, material);
    const mesh = new T.Mesh(geo.applyMatrix4(m), material);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    scene.add(mesh);
  };
}
const slab = (x0, x1, y0, y1, d0, d1) =>
  new T.BoxGeometry(x1 - x0, y1 - y0, d1 - d0).translate((x0 + x1) / 2, (y0 + y1) / 2, (d0 + d1) / 2);
const rect = (x0, x1, y0, y1) => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];
/** Contour d'une baie centrée en x, de largeur w, du sol y0 au sommet y1 : en ogive, ou en plein cintre. */
function bay(x, w, y0, y1, round = false) {
  const h = w / 2,
    pts = [
      [x - h, y0],
      [x + h, y0],
    ],
    N = 7;
  if (round)
    for (let k = 0; k <= 2 * N; k++)
      pts.push([x + h * Math.cos((PI * k) / (2 * N)), y1 - h + h * Math.sin((PI * k) / (2 * N))]);
  else {
    // ogive équilatérale : chaque côté est un arc centré sur le pied de l'autre
    const s = y1 - w * Math.sin(PI / 3);
    for (let k = 0; k <= N; k++)
      pts.push([x - h + w * Math.cos((PI / 3) * (k / N)), s + w * Math.sin((PI / 3) * (k / N))]);
    for (let k = N - 1; k >= 0; k--)
      pts.push([x + h - w * Math.cos((PI / 3) * (k / N)), s + w * Math.sin((PI / 3) * (k / N))]);
  }
  return pts;
}
const circle = (x, y, r, n = 24) =>
  Array.from({ length: n }, (_, k) => [
    x + r * Math.cos((2 * PI * k) / n),
    y + r * Math.sin((2 * PI * k) / n),
  ]);
const path = (pts, C = T.Path) => new C(pts.map(([x, y]) => new T.Vector2(x, y)));
/**
 * Plaque percée : contour, trous, de l'avancée d0 à d1. Un trou qui touche le bord du contour serait rebouché par
 * la triangulation : le bas du contour descend donc un peu sous celui des baies, dans le sol ou l'assise du dessous.
 */
function plate(outline, holes, d0, d1) {
  const s = path(outline, T.Shape),
    low = Math.min(...outline.map((p) => p[1]));
  s.holes = holes.map((h) => path(h));
  if (s.holes.some((h) => h.curves.some((c) => c.v1.y < low + 0.1)))
    for (const c of s.curves) for (const v of [c.v1, c.v2]) if (v.y === low) v.y = low - 1;
  return new T.ExtrudeGeometry(s, { depth: d1 - d0, bevelEnabled: false }).translate(0, 0, d0);
}
/** Baie à voussures : des anneaux de plus en plus petits et enfoncés, puis le fond. Renvoie le trou du mur. */
function portal(put, x, w, top, rings, back, { y0 = 0, step = 2.4, depth = 2.2, round = false } = {}) {
  for (let k = 0; k < rings; k++)
    put(
      plate(
        bay(x, w - 2 * k * step, y0, top - k * step * 1.1, round),
        [bay(x, w - 2 * (k + 1) * step, y0 - 0.01, top - (k + 1) * step * 1.1, round)],
        -(k + 2) * depth,
        -(k + 1) * depth + (k % 2 ? 0 : 0.7),
      ),
      k % 2 ? worn : stone,
    );
  const g = new T.ShapeGeometry(path(bay(x, w, y0, top, round), T.Shape)).translate(
    0,
    0,
    -(rings + 1) * depth,
  );
  put(g, back, false);
  return bay(x, w, y0, top, round);
}
/** Balustrade ajourée, de x0 à x1. */
function balustrade(put, x0, x1, y, d, h = 9) {
  const n = Math.max(1, Math.round((x1 - x0) / 6)),
    s = (x1 - x0) / n,
    holes = Array.from({ length: n }, (_, i) => bay(x0 + (i + 0.5) * s, s * 0.6, y + 1.4, y + h - 1.6));
  put(plate(rect(x0, x1, y, y + h), holes, d - 1.4, d), stone);
  put(slab(x0 - 0.4, x1 + 0.4, y + h - 0.9, y + h + 0.3, d - 2, d + 0.6), stone);
}
/** Statue drapée, haute de 16. */
const FIGURE = (() => {
  const body = new T.LatheGeometry(
      [
        [0, 0],
        [2.3, 0],
        [2, 3],
        [1.8, 7],
        [1.5, 9.2],
        [2.1, 11.6],
        [1.9, 12.8],
        [0.7, 13.4],
        [0.65, 13.9],
        [1.05, 14.7],
        [0.9, 15.6],
        [0, 16],
      ].map(([r, y]) => new T.Vector2(r, y)),
      8,
    ),
    arm = (s) =>
      new T.CylinderGeometry(0.55, 0.7, 5.6, 5)
        .rotateZ(s * 0.35)
        .rotateX(-0.35)
        .translate(s * 2.2, 10.2, 0.9);
  return mergeGeometries([body, arm(-1), arm(1)].map((g) => g.toNonIndexed()));
})();
const figure = (x, y, d, k = 1, turn = 0, lean = 0) =>
  FIGURE.clone().scale(k, k, k).rotateZ(lean).rotateY(turn).translate(x, y, d);
/** Pinacle : fût carré, fleuron pointu. */
function pinnacle(put, x, y, d, s = 1) {
  put(slab(x - 2.6 * s, x + 2.6 * s, y, y + 10 * s, d - 2.6 * s, d + 2.6 * s), stone);
  put(slab(x - 3.2 * s, x + 3.2 * s, y + 10 * s, y + 11.2 * s, d - 3.2 * s, d + 3.2 * s), worn);
  put(new T.ConeGeometry(3.2 * s, 17 * s, 4).rotateY(PI / 4).translate(x, y + 19.7 * s, d), stone);
}

/* ---------- Arc de Triomphe ---------- */
function buildArc() {
  const { hx, hz, open, side } = ARC,
    TOP = 175, // sommet de la grande arche ; ~300 au faîte, dans les proportions du vrai (50 m de haut)
    SIDE = 115, // sommet des petites arches
    BODY = 215,
    { x, y: z } = ETOILE_C,
    west = facing(x, z, -1, 0),
    faces = [
      [facing(x - hx, z, -1, 0), hz],
      [facing(x + hx, z, 1, 0), hz],
      [facing(x, z - hz, 0, -1), hx],
      [facing(x, z + hz, 0, 1), hx],
    ];
  // le haut, percé de part en part par la grande arche, puis les deux jambes percées par les petites
  west(
    plate(
      [
        [-hz, SIDE],
        [-open, SIDE],
        ...bay(0, 2 * open, SIDE, TOP, true)
          .slice(2)
          .reverse(),
        [open, SIDE],
        [hz, SIDE],
        [hz, BODY],
        [-hz, BODY],
      ].filter((p, i, a) => !i || p[0] !== a[i - 1][0] || p[1] !== a[i - 1][1]),
      [],
      -hx,
      hx,
    ),
    stone,
  );
  for (const s of [-1, 1]) {
    const put = facing(x, z + s * (open + (hz - open) / 2), 0, 1),
      half = (hz - open) / 2;
    put(
      plate(
        [
          [-hx, 0],
          [-side, 0],
          ...bay(0, 2 * side, 0, SIDE, true)
            .slice(2)
            .reverse(),
          [side, 0],
          [hx, 0],
          [hx, SIDE],
          [-hx, SIDE],
        ].filter((p, i, a) => !i || p[0] !== a[i - 1][0] || p[1] !== a[i - 1][1]),
        [],
        -half,
        half,
      ),
      stone,
    );
  }
  const ring = (put, w, top, spring, wide, d = 2) => {
    const outer = bay(0, w + 2 * wide, spring, top + wide, true),
      inner = bay(0, w, spring, top, true);
    // un seul contour, l'arc du dehors puis celui du dedans : la baie reste ouverte par le bas
    put(plate([...outer.slice(1), outer[0], inner[0], ...inner.slice(1).reverse()], [], 0, d), worn);
    put(slab(-3.5, 3.5, top - 1, top + wide + 5, 0, d + 2.4), stone); // clé
  };
  faces.forEach(([put, half], i) => {
    const main = i < 2,
      gap = main ? open : side,
      top = main ? TOP : SIDE;
    ring(put, 2 * gap, top, top - gap, main ? 9 : 5);
    for (const s of [-1, 1]) {
      const [a, b] = s < 0 ? [-half, -gap] : [gap, half];
      put(slab(a - 3, b + 3, 0, 8, -2, 3.4), worn);
      put(slab(a - 1.6, b + 1.6, 8, 14, -2, 2), stone);
      put(slab(a - 1.2, b + 1.2, top - gap - 4, top - gap, -2, 2.6), stone); // imposte
      if (!main) continue;
      const c = (a + b) / 2;
      // haut-relief sur son socle : une mêlée de figures en pyramide
      // à peine saillant jusqu'au-dessus des têtes : la collision s'arrête au nu du mur
      put(slab(c - 21, c + 21, 14, 27, 0, 3), stone);
      put(slab(c - 22, c + 22, 27, 31, 0, 7), worn);
      put(slab(c - 22.5, c + 22.5, 31, 34, 0, 10), stone);
      put(slab(c - 24, c + 24, 34, 37, 0, 12), worn);
      for (let k = 0; k < 9; k++) {
        const row = k < 5 ? 0 : k < 8 ? 1 : 2,
          t = row === 0 ? k - 2 : row === 1 ? k - 6 : 0;
        put(
          figure(
            c + t * (8.4 - row),
            37 + row * 17,
            7 - row * 1.8,
            1.65 + 0.12 * ((k * 7) % 3),
            t * 0.3,
            -t * 0.09,
          ),
          k % 2 ? stone : worn,
        );
      }
      for (const w of [-1, 1])
        put(
          plate(
            [
              [0, 0],
              [w * 17, 16],
              [w * 13, 3],
              [w * 7, -5],
            ],
            [],
            1,
            3,
          ).translate(c, 88, 0),
          stone,
        ); // ailes
      // bas-relief encadré au-dessus
      put(plate(rect(c - 27, c + 27, 136, 168), [rect(c - 25, c + 25, 138, 166)], 0, 2.2), worn);
      for (let k = 0; k < 11; k++)
        put(
          figure(c - 22.5 + k * 4.5, 139 + (k % 3), 0.4, 1.35 + 0.1 * (k % 2), 0.5 - (k % 4) * 0.3),
          k % 3 ? stone : worn,
        );
      put(plate(rect(a + 2, b - 2, 178, 206), [rect(a + 5, b - 5, 181, 203)], 0, 1.2), stone);
    }
    // entablement, frise de personnages, corniche à modillons, attique aux boucliers
    put(slab(-half - 5, half + 5, BODY, BODY + 9, -4, 5), stone);
    put(slab(-half - 2, half + 2, BODY + 9, BODY + 35, -4, 2), worn);
    for (let t = -half + 2; t <= half - 2; t += 5.2)
      put(figure(t, BODY + 11.5, 2, 1.32 + 0.1 * Math.sin(t * 9), Math.sin(t * 3) * 0.7), stone, false);
    put(slab(-half - 9, half + 9, BODY + 37, BODY + 42, -4, 9), stone);
    for (let t = -half - 6; t <= half + 6; t += 6)
      put(slab(t - 1.5, t + 1.5, BODY + 34, BODY + 37, 0, 7), stone, false);
    put(slab(-half, half, BODY + 42, BODY + 74, -4, 0), stone);
    const n = main ? 11 : 6;
    for (let k = 0; k < n; k++) {
      const t = (k - (n - 1) / 2) * ((2 * half - 16) / (n - 1));
      put(new T.CylinderGeometry(6.4, 7, 2.4, 18).rotateX(PI / 2).translate(t, BODY + 58, 0.8), worn);
      put(
        new T.SphereGeometry(4.2, 12, 5, 0, 2 * PI, 0, PI / 2)
          .scale(1, 0.5, 1)
          .rotateX(PI / 2)
          .translate(t, BODY + 58, 1.8),
        stone,
      );
      if (k < n - 1) put(slab(t + 9.4, t + 13.4, BODY + 46, BODY + 70, 0, 1.6), stone);
    }
    put(slab(-half - 4, half + 4, BODY + 74, BODY + 79, -5, 4), stone);
  });
  // plafond de la terrasse
  facing(x, z, 0, 1)(slab(-hx, hx, BODY + 40, BODY + 76, -hz + 3, hz - 3), stone);
  // caissons sculptés sous la grande voûte
  for (let k = 1; k < 12; k++)
    for (let j = -2; j <= 2; j++) {
      const a = (PI * k) / 12,
        r = open - 0.9;
      const g = plate(rect(-8, 8, -4.6, 4.6), [rect(-6, 6, -2.8, 2.8)], 0, 1.8);
      g.rotateX(-PI / 2);
      // repère de la voûte : x le long de l'axe, l'autre côté suit l'arc
      const m = new T.Matrix4().makeBasis(
        new T.Vector3(1, 0, 0),
        new T.Vector3(0, -Math.sin(a), -Math.cos(a)),
        new T.Vector3(0, Math.cos(a), -Math.sin(a)),
      );
      g.applyMatrix4(m).translate(x + j * 24, TOP - open + r * Math.sin(a), z + r * Math.cos(a));
      solid(g, worn);
    }
}

/* ---------- Notre-Dame ---------- */
/** Rosace : remplage de pierre dessiné sur le vitrail, qui luit un peu la nuit. */
const roseMap = ctex(512, 512, (g, w) => {
  const c = w / 2,
    ray = (r0, r1, n, width, off = 0) => {
      g.lineWidth = width;
      for (let k = 0; k < n; k++) {
        const a = ((k + off) / n) * 2 * PI;
        g.beginPath();
        g.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0);
        g.lineTo(c + Math.cos(a) * r1, c + Math.sin(a) * r1);
        g.stroke();
      }
    };
  g.fillStyle = '#141b3a';
  g.fillRect(0, 0, w, w);
  for (const [r, n, cols] of [
    [215, 24, ['#24408f', '#7d1f2b', '#2a4fa3', '#5a2a6b']],
    [150, 24, ['#7d1f2b', '#24408f', '#9a7420', '#24408f']],
    [92, 12, ['#2a4fa3', '#8a2331']],
    [40, 12, ['#9a7420', '#24408f']],
  ])
    for (let k = 0; k < n; k++) {
      const a = ((k + 0.5) / n) * 2 * PI;
      g.fillStyle = cols[k % cols.length];
      g.beginPath();
      g.arc(c + Math.cos(a) * r, c + Math.sin(a) * r, (r * PI) / n - 2, 0, 2 * PI);
      g.fill();
    }
  g.strokeStyle = '#a89c86';
  ray(34, 118, 12, 7);
  ray(118, 246, 24, 6);
  for (const [r, width] of [
    [250, 12],
    [182, 5],
    [118, 8],
    [34, 8],
  ]) {
    g.lineWidth = width;
    g.beginPath();
    g.arc(c, c, r, 0, 2 * PI);
    g.stroke();
  }
});
const roseMat = lit({ map: roseMap, emissiveMap: roseMap, emissive: '#000', roughness: 0.35 });
function rose(put, x, y, r, d) {
  put(new T.CircleGeometry(r, 40).translate(x, y, d - 3), roseMat, false);
  put(plate(circle(x, y, r + 3, 40), [circle(x, y, r, 40)], d - 3, d + 1.4), stone);
  put(plate(circle(x, y, r + 5, 40), [circle(x, y, r + 3, 40)], d - 3, d + 0.5), worn);
}
/** Fenêtre haute en ogive, à deux lancettes sous un oculus ; renvoie le trou à percer dans le mur. */
function lancets(put, x, w, y0, y1, d = 0) {
  const hole = bay(x, w, y0, y1);
  put(new T.ShapeGeometry(path(hole, T.Shape)).translate(0, 0, d - 4), glass, false);
  const s = w * 0.42,
    mid = y1 - w * 0.62;
  put(
    plate(
      hole,
      [
        bay(x - w * 0.23, s, y0 + 1, mid),
        bay(x + w * 0.23, s, y0 + 1, mid),
        circle(x, mid + w * 0.12, w * 0.17, 12),
      ],
      d - 3.4,
      d - 2,
    ),
    worn,
    false,
  );
  return hole;
}

function buildCathedral(N) {
  const { fx, cz } = N,
    HALF = 75, // demi-largeur de la façade
    front = facing(fx, cz, -1, 0), // le long du mur : du nord (-) au sud (+)
    box = (r, y0, y1, m = stone, inset = 0) => {
      const g = new T.BoxGeometry(r[2] - r[0] - 2 * inset, y1 - y0, r[3] - r[1] - 2 * inset);
      g.translate((r[0] + r[2]) / 2, (y0 + y1) / 2, (r[1] + r[3]) / 2);
      solid(g, m);
    };
  /* façade ouest, étage par étage */
  const door = (x, w, top) => {
    // vantaux à pentures, trumeau, linteau et tympan sculpté
    const d = -11.5,
      h = top * 0.55;
    for (const s of [-1, 1]) {
      front(slab(x + (s > 0 ? 0.8 : -w / 2), x + (s > 0 ? w / 2 : -0.8), 0, h, d - 1, d), wood);
      for (const y of [6, 15, 24])
        front(slab(x + (s > 0 ? 2 : -w / 2 + 1), x + (s > 0 ? w / 2 - 1 : -2), y, y + 1, d, d + 0.5), dark);
    }
    front(slab(x - 1.6, x + 1.6, 0, h, d, d + 2), stone);
    front(figure(x, 8, d + 2.4, 1.2), worn);
    front(slab(x - w / 2, x + w / 2, h, h + 4, d, d + 1.6), stone);
    const n = Math.floor(w / 4);
    for (let k = 0; k < n; k++)
      front(
        figure(
          x + (k - (n - 1) / 2) * 3.6,
          h + 4,
          d + 0.4,
          0.5 + 0.35 * (1 - Math.abs(k - (n - 1) / 2) / n),
          0,
        ),
        k % 2 ? stone : worn,
        false,
      );
  };
  const holes = [];
  for (const [x, w, top] of [
    [0, 40, 70],
    [-48, 33, 62],
    [48, 33, 62],
  ]) {
    holes.push(portal(front, x, w, top, 4, worn));
    door(x, w - 19, top - 10);
    // statues des ébrasements
    for (const s of [-1, 1])
      for (let k = 0; k < 4; k++)
        front(
          figure(x + s * (w / 2 - 1.2 - k * 2.4), 12, -1.4 - k * 2.2, 1.1, -s * 0.6),
          k % 2 ? stone : worn,
        );
    front(slab(x - w / 2 - 2, x + w / 2 + 2, 0, 0.5, -10, 2), worn);
  }
  // 2e étage : la rose entre deux paires de baies jumelles
  const ROSE = 24,
    RY = 128;
  holes.push(circle(0, RY, ROSE + 3, 40));
  rose(front, 0, RY, ROSE, 0);
  for (const s of [-1, 1]) {
    for (const o of [-9, 9]) holes.push(lancets(front, s * 48 + o, 14, 102, 146));
    holes.push(circle(s * 48, 150, 5, 16));
    front(new T.CircleGeometry(5, 16).translate(s * 48, 150, -3), glass, false);
  }
  front(plate(rect(-HALF, HALF, 0, 158), holes, -4, 0), stone);
  box([fx + 13, cz - HALF, fx + 55, cz + HALF], 0, 158);
  box([fx + 4, cz - HALF, fx + 13, cz + HALF], 72, 98);
  // contreforts
  for (const x of [-HALF + 5, -25, 25, HALF - 5]) {
    front(slab(x - 5.5, x + 5.5, 0, 76, -1, 4), stone);
    front(slab(x - 4.6, x + 4.6, 76, 196, -1, 2.8), stone);
    front(slab(x - 6.2, x + 6.2, 74, 77, -1, 5), worn);
    front(figure(x, 40, 4.6, 1.3), worn);
  }
  // galerie des rois : 28 statues sous leurs arcades
  front(slab(-HALF, HALF, 75, 77.5, -1, 4.5), worn);
  {
    const n = 28,
      s = (2 * HALF - 4) / n,
      arcs = [];
    for (let k = 0; k < n; k++) {
      const x = -HALF + 2 + (k + 0.5) * s;
      front(figure(x, 77.5, 1.8, 0.92, 0), k % 3 ? stone : worn);
      arcs.push(bay(x, s * 0.8, 77.4, 94.5));
    }
    front(plate(rect(-HALF, HALF, 77.5, 97), arcs, 2.6, 4), stone);
  }
  balustrade(front, -HALF, HALF, 97, 5);
  // grande galerie : colonnettes ajourées en travers des deux tours
  front(slab(-HALF, HALF, 157, 160, -1, 3.5), worn);
  {
    const n = 18,
      s = (2 * HALF) / n,
      arcs = Array.from({ length: n }, (_, k) => bay(-HALF + (k + 0.5) * s, s * 0.78, 159.9, 190));
    front(plate(rect(-HALF, HALF, 160, 195), arcs, -0.6, 1.6), stone);
    for (let k = 0; k <= n; k++)
      front(new T.CylinderGeometry(0.8, 0.8, 24, 6).translate(-HALF + k * s, 172, 2.2), worn, false);
  }
  box([fx + 12, cz - HALF, fx + 55, cz + HALF], 158, 197, worn);
  front(slab(-HALF - 1, HALF + 1, 195, 198, -14, 4), stone);
  balustrade(front, -HALF, HALF, 198, 3.6);
  // les tours : quatre faces à deux hautes baies garnies d'abat-son
  for (const t of N.towers) {
    const tx = (t[0] + t[2]) / 2,
      tz = (t[1] + t[3]) / 2,
      w = t[3] - t[1],
      l = t[2] - t[0];
    box(t, 197, 258, dark, 7);
    for (const [nx, nz, half, width] of [
      [-1, 0, l / 2, w],
      [1, 0, l / 2, w],
      [0, -1, w / 2, l],
      [0, 1, w / 2, l],
    ]) {
      const put = facing(tx + nx * half, tz + nz * half, nx, nz),
        h = width / 2,
        bays = [-1, 1].map((s) => bay(s * h * 0.42, 13, 206, 250));
      put(plate(rect(-h, h, 197, 258), bays, -5, 0), stone);
      for (const s of [-1, 1]) {
        put(plate(bay(s * h * 0.42, 15.4, 205, 252), [bay(s * h * 0.42, 13, 204.9, 250)], 0, 1.4), worn);
        for (let y = 209; y < 244; y += 5)
          put(
            slab(-6.4, 6.4, -0.4, 0.4, -2.6, 2.6)
              .rotateX(0.7)
              .translate(s * h * 0.42, y, -4.4),
            worn,
            false,
          );
      }
      for (const s of [-1, 1]) put(slab(s * h - 4, s * h + 4, 197, 258, -4, 1.6), stone);
      put(slab(-h - 3, h + 3, 256, 260, -3, 3.4), worn);
      balustrade(put, -h - 2, h + 2, 260, 3);
      // gargouilles
      for (const s of [-1, 1])
        put(new T.ConeGeometry(1.3, 11, 5).rotateX(PI / 2).translate(s * (h - 2), 255, 8), worn);
    }
    box(t, 256, 261, lead.x);
  }

  /* vaisseau : murs percés de baies, contreforts, arcs-boutants, toits de plomb */
  const [nx0, , nx1] = N.nave,
    [tx0, , tx1] = N.transept;
  for (const s of [-1, 1]) {
    const wall = (half, x0, x1) => facing((x0 + x1) / 2, cz + s * half, 0, s);
    for (const [x0, x1] of [
      [nx0, tx0],
      [tx1, nx1],
    ]) {
      const hi = wall(45, x0, x1),
        lo = wall(78, x0, x1),
        h = (x1 - x0) / 2,
        n = Math.round((x1 - x0) / 25),
        step = (x1 - x0) / n,
        up = [],
        down = [];
      for (let k = 0; k < n; k++) {
        const x = -h + (k + 0.5) * step;
        up.push(lancets(hi, x, 13, 102, 142));
        down.push(lancets(lo, x, 14, 26, 82));
        // gâble au-dessus de chaque fenêtre basse
        lo(
          plate(
            [
              [x - 10, 80],
              [x + 10, 80],
              [x, 104],
            ],
            [
              [
                [x - 6.4, 82],
                [x + 6.4, 82],
                [x, 97],
              ],
            ],
            0.2,
            1.6,
          ),
          stone,
        );
      }
      hi(plate(rect(-h, h, 92, 150), up, -5, 0), stone);
      lo(plate(rect(-h, h, 0, 95), down, -5, 0), stone);
      for (let k = 0; k <= n; k++) {
        lo(slab(-h + k * step - 2.6, -h + k * step + 2.6, 0, 88, -1, 5), stone);
        pinnacle(lo, -h + k * step, 88, 2, 0.8);
      }
      balustrade(lo, -h, h, 95, 0.6, 7);
      balustrade(hi, -h, h, 150, 0.6, 7);
      box([x0, s < 0 ? cz - 73 : cz + 45, x1, s < 0 ? cz - 45 : cz + 73], 0, 96, stone);
      box([x0, s < 0 ? cz - 40 : cz, x1, s < 0 ? cz : cz + 40], 90, 151, stone);
    }
    // pignon du transept : portail, rose, gâble
    const arm = facing((tx0 + tx1) / 2, cz + s * 100, 0, s);
    const wallHoles = [portal(arm, 0, 24, 52, 3, wood), circle(0, 104, 19, 40)];
    rose(arm, 0, 104, 16, 0);
    for (const o of [-14, 0, 14]) wallHoles.push(lancets(arm, o, 9, 58, 80));
    arm(plate(rect(-25, 25, 0, 150), wallHoles, -5, 0), stone);
    arm(
      plate(
        [
          [-26, 150],
          [26, 150],
          [0, 204],
        ],
        [circle(0, 168, 7, 16)],
        -5,
        0.6,
      ),
      stone,
    );
    arm(new T.CircleGeometry(7, 16).translate(0, 168, -2), glass, false);
    box([tx0, s < 0 ? cz - 95 : cz + 40, tx1, s < 0 ? cz - 40 : cz + 95], 0, 150, stone);
    for (const o of [-25, 25]) {
      arm(slab(o - 4, o + 4, 0, 152, -4, 3), stone);
      pinnacle(arm, o, 152, -0.5, 1.3);
    }
  }
  // culées et arcs-boutants
  for (const p of N.piers) {
    const px = (p[0] + p[2]) / 2,
      pz = (p[1] + p[3]) / 2,
      s = Math.sign(pz - cz),
      put = facing(px, pz, 1, 0);
    put(slab(-5, 5, 0, 104, -5, 5), stone);
    put(slab(-6, 6, 102, 105, -6, 6), worn);
    pinnacle(put, 0, 105, 0, 1.4);
    // l'arc monte de la culée vers le haut du mur : dessous en quart de cercle, dessus en pente
    const reach = Math.abs(pz - cz) - 45 - 4,
      under = Array.from({ length: 9 }, (_, k) => {
        const a = (PI / 16) * k;
        return [4 + reach * (1 - Math.cos(a)), 72 + 56 * Math.sin(a)];
      });
    put(
      plate(
        [...under, [4 + reach, 142], [4, 102]].map(([u, y]) => [u * s, y]),
        [],
        -2.2,
        2.2,
      ),
      stone,
    );
  }
  // chevet à pans, ses fenêtres et ses contreforts
  const ax = N.apse[0],
    CH = [
      [ax, -45],
      [ax + 24, -42],
      [ax + 47, -20],
      [ax + 47, 20],
      [ax + 24, 42],
      [ax, 45],
    ];
  {
    const shape = path(
        CH.map(([x, z]) => [x, -(z + cz)]),
        T.Shape,
      ),
      g = new T.ExtrudeGeometry(shape, { depth: 140, bevelEnabled: false }).rotateX(-PI / 2);
    solid(g, stone);
    for (let k = 0; k < CH.length - 1; k++) {
      const [x0, z0] = CH[k],
        [x1, z1] = CH[k + 1],
        len = Math.hypot(x1 - x0, z1 - z0),
        put = facing((x0 + x1) / 2, cz + (z0 + z1) / 2, (z1 - z0) / len, -(x1 - x0) / len),
        n = len > 35 ? 2 : 1;
      for (let j = 0; j < n; j++) {
        const x = (j - (n - 1) / 2) * 19;
        for (const [y0, y1] of [
          [22, 74],
          [92, 130],
        ]) {
          put(new T.ShapeGeometry(path(bay(x, 11, y0, y1), T.Shape)).translate(0, 0, 0.3), glass, false);
          put(plate(bay(x, 14, y0 - 1, y1 + 2), [bay(x, 10.5, y0, y1)], 0, 1.4), worn);
          put(slab(x - 0.5, x + 0.5, y0, y1 - 8, 0.2, 1), worn, false);
        }
      }
      put(slab(-len / 2 - 3, -len / 2 + 3, 0, 142, -3, 5), stone);
      pinnacle(put, -len / 2, 142, 1, 1);
      put(slab(-len / 2, len / 2, 80, 83, -1, 2.4), worn);
      balustrade(put, -len / 2, len / 2, 140, 1, 7);
    }
  }
  // toits de plomb, à deux pans ; croupe du chevet
  const gable = (len, half, y, h, m, cx, along) => {
    const g = plate(
      [
        [-half, y],
        [half, y],
        [0, y + h],
      ],
      [],
      -len / 2,
      len / 2,
    );
    solid((along === 'x' ? g.rotateY(PI / 2) : g).translate(cx, 0, cz), m);
  };
  gable(nx1 - fx - 45, 42, 151, 58, lead.x, (nx1 + fx + 45) / 2, 'x');
  gable(196, 23, 150, 52, lead.z, (tx0 + tx1) / 2, 'z');
  {
    const pos = [],
      apex = [ax, 209, cz];
    for (let k = 0; k < CH.length - 1; k++) {
      const [a, b] = [CH[k], CH[k + 1]].map(([x, z]) => [x - (x - ax) * 0.08, 141, cz + z * 0.93]);
      pos.push(...a, ...apex, ...b);
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
    g.computeVertexNormals();
    solid(g, lead.x);
  }
  // flèche de Viollet-le-Duc : deux étages ajourés, aiguille à crochets, coq
  const sx = (tx0 + tx1) / 2,
    spire = facing(sx, cz, 0, 1),
    eight = (r0, r1, y0, y1) =>
      new T.CylinderGeometry(r1, r0, y1 - y0, 8).rotateY(PI / 8).translate(0, (y0 + y1) / 2, 0);
  spire(eight(13, 11, 196, 214), lead.x);
  for (const [y0, y1, r] of [
    [214, 240, 9.6],
    [246, 268, 7.4],
  ]) {
    spire(eight(r * 0.5, r * 0.5, y0, y1), dark);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * 2 * PI;
      spire(
        new T.CylinderGeometry(0.9, 1.1, y1 - y0, 5).translate(
          Math.cos(a) * r,
          (y0 + y1) / 2,
          Math.sin(a) * r,
        ),
        lead.x,
      );
      spire(
        new T.ConeGeometry(1.5, 14, 4).translate(Math.cos(a) * (r + 1), y1 + 8, Math.sin(a) * (r + 1)),
        lead.x,
      );
    }
    spire(eight(r + 1.6, r + 1.2, y1, y1 + 3), lead.x);
  }
  spire(eight(7, 0.5, 271, 400), lead.x);
  for (let y = 280; y < 392; y += 9)
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * 2 * PI + PI / 8,
        r = 7 * (1 - (y - 271) / 132) + 0.7;
      spire(new T.SphereGeometry(0.9, 5, 4).translate(Math.cos(a) * r, y, Math.sin(a) * r), lead.x, false);
    }
  spire(slab(-0.4, 0.4, 398, 414, -0.4, 0.4), dark);
  spire(slab(-3, 3, 407, 408, -0.4, 0.4), dark);
}

/** Éclairage des monuments, de 0 (jour) à 1 (nuit). */
function lightLandmarks(k) {
  uFlood.value = 0.55 * k;
  roseMat.emissive.setScalar(0.9 * k);
}

export {
  balustrade,
  bay,
  buildArc,
  buildCathedral,
  circle,
  facing,
  figure,
  lightLandmarks,
  plate,
  rect,
  slab,
  solid,
  stone,
  worn,
};
