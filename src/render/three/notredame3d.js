// Intérieur de Notre-Dame (#105) : nef à trois niveaux, voûtes d'ogives, rosaces, orgue, chœur et mobilier.
// Construit avant la fusion du décor (city3d.js) : tout ce qui est fixe devient un maillage par matériau. Les
// voûtes et plafonds restent à part, pour les cacher quand la caméra passe au-dessus (vue de dessus).
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ctex, mat } from './engine.js';
import {
  AISLE1,
  AISLE2,
  BAY,
  CHAIRS,
  CY,
  FURNITURE as F,
  H,
  LENGTH,
  NAVE,
  PILLARS,
  TRANS,
  U_APSE,
  U_CROSS0,
  U_CROSS1,
  U_NAVE,
  WALL,
  apse,
  wx,
  wy,
} from '../../world/notredame.js';

const STONE_TILE = 56; // une assise de pierre tous les ~1 m sur la texture
const rngOf = (seed) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

/* ---------- matériaux ---------- */
const stoneTex = ctex(
  128,
  128,
  (g, w, h) => {
    // pierre claire, nettoyée lors de la restauration : assises régulières, joints fins
    const r = rngOf(7);
    g.fillStyle = '#e9e1d1';
    g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 32)
      for (let x = (y / 32) % 2 ? -32 : 0; x < w; x += 64) {
        const k = 228 + Math.floor(r() * 16);
        g.fillStyle = `rgb(${k},${k - 6},${k - 18})`;
        g.fillRect(x + 1, y + 1, 62, 30);
      }
    g.fillStyle = 'rgba(120,105,85,.35)';
    for (let y = 0; y < h; y += 32) g.fillRect(0, y, w, 1);
  },
  true,
);
const floorTex = ctex(
  128,
  128,
  (g, w, h) => {
    const r = rngOf(11);
    for (let y = 0; y < h; y += 64)
      for (let x = 0; x < w; x += 64) {
        const k = 205 + Math.floor(r() * 22);
        g.fillStyle = `rgb(${k},${k - 5},${k - 14})`;
        g.fillRect(x, y, 64, 64);
      }
    g.fillStyle = 'rgba(70,60,50,.5)';
    for (let i = 0; i < w; i += 64) {
      g.fillRect(i, 0, 1, h);
      g.fillRect(0, i, w, 1);
    }
  },
  true,
);
const mStone = new T.MeshLambertMaterial({ map: stoneTex }),
  mCeil = new T.MeshLambertMaterial({ map: stoneTex, side: T.DoubleSide }),
  mFloor = new T.MeshLambertMaterial({ map: floorTex }),
  mRib = mat('#d9cfbd'),
  mDark = mat('#2d2823'), // fond des tribunes
  mOak = mat('#c49a62'),
  mWood = mat('#5a3a22'),
  mOrganWood = mat('#3e2717'),
  mGold = mat('#cfa43c'),
  mBronze = mat('#7d5a34'),
  mMarble = mat('#f3efe6'),
  mTin = mat('#c3c8cf'),
  mIron = mat('#26231f'),
  mWax = mat('#f4ecd6'),
  mFlame = new T.MeshBasicMaterial({ color: '#ffc457' });

/** Vitrail : verre coloré entre des plombs. */
function glass(g, x, y, w, h, r, pal) {
  for (let yy = y; yy < y + h; yy += 8)
    for (let xx = x; xx < x + w; xx += 8) {
      g.fillStyle = pal[Math.floor(r() * pal.length)];
      g.fillRect(xx, yy, 8, 8);
    }
}
const BLUES = ['#1d3f9e', '#244fb8', '#173276', '#2f63c9', '#b3262a', '#d1a52e', '#1d3f9e', '#6b2a8a'],
  REDS = ['#a51f25', '#c3322d', '#1f3f9a', '#d8a83a', '#7a1f4f', '#c3322d', '#2b56b5'];
// lancettes (fenêtres hautes, chapelles, claire-voie) : découpées dans la texture, transparentes autour
const lancetTex = ctex(64, 128, (g, w, h) => {
  const r = rngOf(3);
  g.clearRect(0, 0, w, h);
  const lancet = (x0, x1, y0, y1) => {
    const m = (x0 + x1) / 2;
    g.save();
    g.beginPath();
    g.moveTo(x0, y1);
    g.lineTo(x0, y0 + (x1 - x0) * 0.6);
    g.quadraticCurveTo(x0, y0, m, y0 - 2);
    g.quadraticCurveTo(x1, y0, x1, y0 + (x1 - x0) * 0.6);
    g.lineTo(x1, y1);
    g.closePath();
    g.clip();
    glass(g, x0, y0 - 4, x1 - x0, y1 - y0 + 4, r, BLUES);
    g.fillStyle = 'rgba(25,20,18,.9)';
    for (let yy = y0 + 10; yy < y1; yy += 14) g.fillRect(x0, yy, x1 - x0, 1.5);
    g.restore();
  };
  lancet(6, 28, 34, 124);
  lancet(36, 58, 34, 124);
  // petite rose au-dessus des deux lancettes
  g.save();
  g.beginPath();
  g.arc(32, 16, 12, 0, Math.PI * 2);
  g.clip();
  glass(g, 20, 4, 24, 24, r, REDS);
  g.restore();
});
const mLancet = new T.MeshBasicMaterial({ map: lancetTex, alphaTest: 0.5, side: T.DoubleSide }),
  // verrière continue derrière les fenêtres hautes : on ne la voit qu'à travers les baies
  mClear = new T.MeshBasicMaterial({
    map: ctex(
      64,
      64,
      (g) => {
        glass(g, 0, 0, 64, 64, rngOf(5), BLUES);
        g.fillStyle = 'rgba(25,20,18,.85)';
        for (let i = 0; i < 64; i += 16) {
          g.fillRect(i, 0, 1.5, 64);
          g.fillRect(0, i, 64, 1.5);
        }
      },
      true,
    ),
    side: T.DoubleSide,
  });
/** Les trois rosaces côte à côte dans une seule texture : ouest, nord, sud. */
const roseTex = ctex(1536, 512, (g) => {
  const draw = (cx, pal, petals, seed) => {
    const r = rngOf(seed),
      cy = 256,
      R = 250;
    g.fillStyle = '#16110e';
    g.beginPath();
    g.arc(cx, cy, R, 0, Math.PI * 2);
    g.fill();
    // couronnes de médaillons, de plus en plus nombreuses vers le bord
    for (const [r0, r1, n] of [
      [0, 46, 1],
      [50, 110, petals],
      [114, 176, petals],
      [180, 244, petals * 2],
    ])
      for (let k = 0; k < n; k++) {
        const a0 = (k / n) * Math.PI * 2,
          a1 = ((k + 1) / n) * Math.PI * 2;
        g.beginPath();
        if (n === 1) g.arc(cx, cy, r1, 0, Math.PI * 2);
        else {
          g.arc(cx, cy, r1, a0 + 0.02, a1 - 0.02);
          g.arc(cx, cy, r0, a1 - 0.02, a0 + 0.02, true);
        }
        g.closePath();
        g.fillStyle = pal[Math.floor(r() * pal.length)];
        g.fill();
        // médaillon au milieu de chaque pétale
        if (n > 1) {
          const am = (a0 + a1) / 2,
            rm = (r0 + r1) / 2;
          g.beginPath();
          g.arc(cx + Math.cos(am) * rm, cy + Math.sin(am) * rm, (r1 - r0) * 0.28, 0, Math.PI * 2);
          g.fillStyle = pal[Math.floor(r() * pal.length)];
          g.fill();
        }
      }
    g.strokeStyle = 'rgba(20,16,14,.9)';
    g.lineWidth = 4;
    for (const rr of [46, 110, 176, 244]) {
      g.beginPath();
      g.arc(cx, cy, rr, 0, Math.PI * 2);
      g.stroke();
    }
  };
  draw(256, BLUES, 12, 21); // ouest : bleue
  draw(768, ['#1b2f86', '#2c3fa8', '#5b2a87', '#1b2f86', '#b62c2a', '#d5ab3a'], 16, 33); // nord : bleu et violet
  draw(1280, REDS, 16, 45); // sud : plus rouge
});
const mRose = new T.MeshBasicMaterial({ map: roseTex, alphaTest: 0.5, side: T.DoubleSide }),
  // reliefs peints de la clôture du chœur : scènes sous des arcatures, en couleurs
  mRelief = new T.MeshLambertMaterial({
    map: ctex(
      128,
      64,
      (g) => {
        const r = rngOf(17);
        g.fillStyle = '#d9c9a6';
        g.fillRect(0, 0, 128, 64);
        for (let x = 0; x < 128; x += 32) {
          g.fillStyle = '#2b3f7a';
          g.fillRect(x + 2, 8, 28, 52);
          for (let k = 0; k < 3; k++) {
            g.fillStyle = ['#b0302b', '#d8b24a', '#3c6b3c', '#ead7b8', '#6b3a7a'][Math.floor(r() * 5)];
            const fx = x + 6 + k * 8;
            g.fillRect(fx, 26, 6, 30);
            g.fillStyle = '#e6c9a0';
            g.beginPath();
            g.arc(fx + 3, 22, 3.2, 0, Math.PI * 2);
            g.fill();
          }
          g.fillStyle = '#c9a04a';
          g.fillRect(x, 0, 32, 5);
          g.fillRect(x, 0, 2, 64);
        }
      },
      true,
    ),
  }),
  // taches de lumière colorée des vitraux sur le dallage
  mSpots = new T.MeshBasicMaterial({
    map: ctex(256, 256, (g) => {
      const r = rngOf(29);
      g.clearRect(0, 0, 256, 256);
      for (let k = 0; k < 40; k++) {
        const x = 20 + r() * 216,
          y = 20 + r() * 216,
          rad = 10 + r() * 26,
          col = ['255,60,50', '60,90,255', '255,200,70', '170,70,230'][Math.floor(r() * 4)];
        const gr = g.createRadialGradient(x, y, 0, x, y, rad);
        gr.addColorStop(0, `rgba(${col},.75)`);
        gr.addColorStop(1, `rgba(${col},0)`);
        g.fillStyle = gr;
        g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      }
    }),
    transparent: true,
    opacity: 0.4,
    depthWrite: false,
    blending: T.AdditiveBlending,
  });

/* ---------- géométries ---------- */
const buckets = new Map(), // matériau -> géométries du décor fusionné
  ceil = new Map(); // matériau -> voûtes et plafonds (cachés en vue de dessus)
let target = buckets; // où va le décor en cours : la tribune de l'orgue, vue d'en haut, cacherait le portail
function put(g, m, into = target) {
  g = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(g.attributes))
    if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
  if (!g.attributes.uv)
    g.setAttribute('uv', new T.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  if (!into.has(m)) into.set(m, []);
  into.get(m).push(g);
}
/** UV en coordonnées du monde, projetées selon la face : la pierre garde la même taille d'assise partout. */
function worldUV(g, tile = STONE_TILE) {
  if (!g.attributes.uv)
    g.setAttribute('uv', new T.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  const p = g.attributes.position,
    n = g.attributes.normal,
    uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)),
      ay = Math.abs(n.getY(i)),
      az = Math.abs(n.getZ(i));
    const [a, b] =
      ay >= ax && ay >= az
        ? [p.getX(i), p.getZ(i)]
        : ax >= az
          ? [p.getZ(i), p.getY(i)]
          : [p.getX(i), p.getY(i)];
    uv.setXY(i, a / tile, b / tile);
  }
  return g;
}
/** Boîte en repère local (u, v, y). */
function box(u0, v0, u1, v1, y0, h, m, into, tile) {
  const g = new T.BoxGeometry(Math.abs(u1 - u0), h, Math.abs(v1 - v0));
  g.translate(wx((u0 + u1) / 2), y0 + h / 2, wy((v0 + v1) / 2));
  put(tile === false ? g : worldUV(g.toNonIndexed(), tile), m, into);
}
/** Cylindre vertical (ou évasé : r0 en bas, r1 en haut). */
function cyl(u, v, y0, h, r0, r1 = r0, m = mStone, seg = 12) {
  const g = new T.CylinderGeometry(r1, r0, h, seg);
  g.translate(wx(u), y0 + h / 2, wy(v));
  put(m === mStone ? worldUV(g.toNonIndexed()) : g, m);
}
function sphere(u, v, y, r, m) {
  const g = new T.SphereGeometry(r, 10, 8);
  g.translate(wx(u), y, wy(v));
  put(g, m);
}
/** Plan vertical : de (u0, v0) à (u1, v1), entre y0 et y1, avec la région [ua, ub] de la texture. */
function panel(u0, v0, u1, v1, y0, y1, m, ua = 0, ub = 1, va = 0, vb = 1) {
  const g = new T.BufferGeometry(),
    A = [wx(u0), y0, wy(v0)],
    B = [wx(u1), y0, wy(v1)],
    C = [wx(u1), y1, wy(v1)],
    D = [wx(u0), y1, wy(v0)];
  g.setAttribute(
    'position',
    new T.BufferAttribute(new Float32Array([...A, ...B, ...C, ...A, ...C, ...D]), 3),
  );
  g.setAttribute(
    'uv',
    new T.BufferAttribute(new Float32Array([ua, va, ub, va, ub, vb, ua, va, ub, vb, ua, vb]), 2),
  );
  g.computeVertexNormals();
  put(g, m);
}

/** Arc brisé de a à b, naissant à y0 et montant à y0 + rise : points de gauche à droite. */
function pointed(a, b, y0, rise, n = 8) {
  const h = (b - a) / 2,
    R = (rise * rise + h * h) / (2 * h),
    out = [];
  for (let i = 0; i <= n; i++) {
    const x = a + (h * i) / n; // moitié gauche : centre en (a + R)
    out.push([x, y0 + Math.sqrt(Math.max(0, R * R - (x - a - R) ** 2))]);
  }
  for (let i = n - 1; i >= 0; i--) {
    const x = b - (h * i) / n; // moitié droite : centre en (b - R)
    out.push([x, y0 + Math.sqrt(Math.max(0, R * R - (b - R - x) ** 2))]);
  }
  return out;
}
const lancetHole = (c, w, y0, y1) => {
  const p = new T.Path(),
    pts = [[c - w / 2, y0], ...pointed(c - w / 2, c + w / 2, y1 - w * 0.7, w * 0.7), [c + w / 2, y0]];
  p.setFromPoints(pts.map(([x, y]) => new T.Vector2(x, y)));
  return p;
};
const roundHole = (c, y, r) => {
  const p = new T.Path();
  p.absarc(c, y, r, 0, Math.PI * 2, false);
  return p;
};

/**
 * Mur d'élévation entre des piliers placés en `posts` (abscisses le long du mur) : arcades en bas, puis les
 * baies du dessus (tribunes, fenêtres hautes). Rendu en repère du mur : x le long, y en hauteur, épaisseur e.
 */
function elevation(posts, o) {
  const s = new T.Shape(),
    first = posts[0],
    last = posts[posts.length - 1],
    y0 = o.spring;
  s.moveTo(first, y0);
  for (let k = 0; k < posts.length - 1; k++) {
    const a = posts[k] + o.post,
      b = posts[k + 1] - o.post;
    s.lineTo(a, y0);
    for (const [x, y] of pointed(a, b, y0, o.arch - y0)) s.lineTo(x, y);
    s.lineTo(posts[k + 1], y0);
  }
  s.lineTo(last, o.top);
  s.lineTo(first, o.top);
  s.lineTo(first, y0);
  for (let k = 0; k < posts.length - 1; k++) {
    const m = (posts[k] + posts[k + 1]) / 2,
      w = posts[k + 1] - posts[k];
    if (o.tribune)
      for (const d of [-0.2, 0.2]) s.holes.push(lancetHole(m + d * w, w * 0.26, H.trib0, H.trib1));
    if (o.windows) {
      if (o.oculus?.(k)) s.holes.push(roundHole(m, (H.win0 + H.win1) / 2, w * 0.24));
      else s.holes.push(lancetHole(m, w * 0.4, H.win0, H.win1 - 6));
    }
  }
  const g = new T.ExtrudeGeometry(s, { depth: o.thick, bevelEnabled: false, curveSegments: 6 });
  g.translate(0, 0, -o.thick / 2);
  return g;
}
/** Place une géométrie de mur (x le long) entre deux points du plan, en world. */
function placeWall(g, u0, v0, u1, v1) {
  const ang = Math.atan2(v1 - v0, u1 - u0);
  g.rotateY(-ang);
  g.translate(wx(u0), 0, wy(v0));
  put(worldUV(g), mStone);
}

/** Voûte en berceau brisé le long de x (u0 -> u1), de demi-portée hw, entre ressort et clé. */
function barrel(u0, u1, hw, alongV = false, c = 0) {
  const prof = pointed(-hw, hw, H.spring, H.vault - H.spring, 10),
    pos = [];
  for (let i = 0; i < prof.length - 1; i++) {
    const [a, ya] = prof[i],
      [b, yb] = prof[i + 1];
    const P = (u, v, y) => (alongV ? [wx(c + v), y, wy(u)] : [wx(u), y, wy(c + v)]);
    pos.push(
      ...P(u0, a, ya),
      ...P(u1, a, ya),
      ...P(u1, b, yb),
      ...P(u0, a, ya),
      ...P(u1, b, yb),
      ...P(u0, b, yb),
    );
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3));
  g.computeVertexNormals();
  put(worldUV(g), mCeil, ceil);
  return prof;
}
/** Nervure : tube le long des points donnés (en world). */
function rib(points, r = 3) {
  const curve = new T.CatmullRomCurve3(points.map(([x, y, z]) => new T.Vector3(x, y, z)));
  put(new T.TubeGeometry(curve, 24, r, 5, false), mRib, ceil);
}
/** Hauteur de la voûte de la nef en travers (v entre -NAVE et NAVE). */
function vaultY(v, hw = NAVE) {
  const h = hw,
    rise = H.vault - H.spring,
    R = (rise * rise + h * h) / (2 * h),
    c = v < 0 ? -h + R : h - R;
  return H.spring + Math.sqrt(Math.max(0, R * R - (v - c) ** 2));
}

/* ---------- construction ---------- */
function buildNotreDame(scene, occluders) {
  /* sol, murs extérieurs, plafonds des bas-côtés */
  put(
    worldUV(
      new T.BoxGeometry(LENGTH + 80, 4, 2 * TRANS + 80).translate(wx(LENGTH / 2), -2, CY).toNonIndexed(),
      28,
    ),
    mFloor,
  );
  const wall = (u0, v0, u1, v1, y0, h) => {
    box(u0, v0, u1, v1, y0, h, mStone);
    occluders.push(
      new T.Box3(
        new T.Vector3(wx(Math.min(u0, u1)), y0, wy(Math.min(v0, v1))),
        new T.Vector3(wx(Math.max(u0, u1)), y0 + h, wy(Math.max(v0, v1))),
      ),
    );
  };
  wall(-24, -WALL - 20, 0, WALL + 20, 0, H.vault + 20); // revers de la façade
  for (const s of [-1, 1]) {
    for (const [a, b] of [
      [0, U_CROSS0],
      [U_CROSS1, U_APSE],
    ]) {
      wall(a, s * WALL, b, s * (WALL + 20), 0, H.aisle2 + 10);
      box(a, s * AISLE1, b, s * WALL, H.aisle2, 10, mCeil, ceil); // voûte des bas-côtés extérieurs et chapelles
      box(a === 0 ? 0 : a, s * NAVE, b, s * AISLE1, H.aisle1, 10, mCeil, ceil); // sous les tribunes
      box(a, s * NAVE, b, s * AISLE1, H.trib1 + 18, 10, mCeil, ceil); // plafond des tribunes
      // mur du fond des tribunes, au-dessus des arcades des bas-côtés
      box(a, s * (AISLE1 - 6), b, s * (AISLE1 + 6), H.aisle2, H.trib1 + 18 - H.aisle2, mDark);
      // contreforts entre les chapelles, et une fenêtre par chapelle
      for (let u = a + (a === 0 ? U_NAVE : BAY); u <= b - (b === U_APSE ? 0 : BAY); u += BAY)
        box(u - 8, s * AISLE2, u + 8, s * WALL, 0, H.aisle2, mStone);
      for (let u = Math.max(a, U_NAVE); u < b; u += BAY)
        panel(u + 18, s * (WALL - 1), u + BAY - 18, s * (WALL - 1), 30, 150, mLancet);
    }
    // bras du transept : pignon avec sa rosace et la claire-voie dessous, murs de côté
    wall(U_CROSS0, s * TRANS, U_CROSS1, s * (TRANS + 20), 0, H.vault + 20);
    wall(U_CROSS0 - 20, s * WALL, U_CROSS0, s * TRANS, 0, H.vault + 20);
    wall(U_CROSS1, s * WALL, U_CROSS1 + 20, s * TRANS, 0, H.vault + 20);
    for (const u of [U_CROSS0 - 8, U_CROSS1 + 8]) {
      box(u - 8, s * NAVE, u + 8, s * AISLE1, H.aisle1, H.vault - H.aisle1, mStone);
      box(u - 8, s * AISLE1, u + 8, s * WALL, H.aisle2, H.vault - H.aisle2, mStone);
    }
    const rv = s * (TRANS - 1),
      ru = (U_CROSS0 + U_CROSS1) / 2,
      R = 74;
    const third = s < 0 ? 1 : 2;
    roseDisc(ru, rv, 318, R, third, true); // sous le berceau brisé du transept
    for (let k = 0; k < 6; k++) {
      const u0 = U_CROSS0 + 14 + k * 28;
      panel(u0, rv, u0 + 26, rv, 170, 240, mLancet);
    }
  }
  // façade intérieure : rosace ouest au-dessus de l'orgue, lancettes du revers
  roseDisc(1, 0, 362, 64, 0, false);
  for (const s of [-1, 1]) panel(1, s * 130, 1, s * 230, 40, 160, mLancet);

  /* rond-point de l'abside : mur extérieur, chapelles rayonnantes, plafonds */
  for (let k = 0; k < 24; k++) {
    const t0 = -Math.PI / 2 + (k * Math.PI) / 24,
      t1 = t0 + Math.PI / 24,
      [ua, va] = apse(WALL + 10, t0),
      [ub, vb] = apse(WALL + 10, t1);
    const g = new T.BoxGeometry(Math.hypot(ub - ua, vb - va) + 6, H.aisle2 + 10, 20);
    g.translate(Math.hypot(ub - ua, vb - va) / 2, (H.aisle2 + 10) / 2, 0);
    placeWall(g, ua, va, ub, vb);
    if (k % 3 === 1) {
      const [pa, qa] = apse(WALL - 1, t0 + 0.02),
        [pb, qb] = apse(WALL - 1, t1 - 0.02);
      panel(pa, qa, pb, qb, 30, 150, mLancet);
    }
  }
  for (let k = -4; k <= 3; k++) {
    const t = ((k + 0.5) * Math.PI) / 8,
      [ua, va] = apse(AISLE2, t),
      [ub, vb] = apse(WALL, t),
      g = new T.BoxGeometry(Math.hypot(ub - ua, vb - va), H.aisle2, 16);
    g.translate(Math.hypot(ub - ua, vb - va) / 2, H.aisle2 / 2, 0);
    placeWall(g, ua, va, ub, vb);
  }
  for (const [r0, r1, y] of [
    [AISLE1, WALL + 20, H.aisle2],
    [NAVE, AISLE1, H.aisle1],
  ]) {
    const g = new T.RingGeometry(r0, r1, 32, 1, -Math.PI / 2, Math.PI);
    g.rotateX(Math.PI / 2);
    g.translate(wx(U_APSE), y + 5, CY);
    put(worldUV(g.toNonIndexed()), mCeil, ceil);
  }

  /* élévation de la nef et du chœur : grandes arcades, tribunes, fenêtres hautes */
  const naveU = [];
  for (let u = U_NAVE; u <= U_CROSS0; u += BAY) naveU.push(u);
  const choirU = [];
  for (let u = U_CROSS1; u <= U_APSE; u += BAY) choirU.push(u);
  const upper = {
    spring: H.pillar + 10,
    arch: H.arch,
    top: H.spring,
    post: 12,
    thick: 16,
    tribune: true,
    windows: true,
  };
  const lower = { spring: 100 + 8, arch: 155, top: H.aisle2 + 2, post: 10, thick: 12 };
  for (const s of [-1, 1]) {
    for (const [posts, last] of [
      [naveU, true],
      [choirU, false],
    ]) {
      // les rosaces de Viollet-le-Duc, en haut des travées voisines de la croisée
      const near = (k) => (last ? k === posts.length - 2 : k === 0);
      const g = elevation(posts, { ...upper, oculus: near });
      g.translate(0, 0, s * NAVE);
      g.translate(X0off(), 0, CY);
      put(worldUV(g), mStone);
      const g2 = elevation(posts, lower);
      g2.translate(X0off(), 0, CY + s * AISLE1);
      put(worldUV(g2), mStone);
      // verrière derrière les fenêtres hautes ; noir derrière les tribunes
      panel(
        posts[0],
        s * (NAVE + 10),
        posts[posts.length - 1],
        s * (NAVE + 10),
        H.trib1 + 10,
        H.spring + 4,
        mClear,
        0,
        (posts[posts.length - 1] - posts[0]) / 40,
        0,
        1.4,
      );
      box(
        posts[0],
        s * (NAVE + 30),
        posts[posts.length - 1],
        s * (NAVE + 34),
        H.aisle1,
        H.trib1 + 18 - H.aisle1,
        mDark,
      );
    }
    // travée sous les tours : mur plein jusqu'à la voûte
    box(0, s * (NAVE - 8), U_NAVE, s * (NAVE + 8), H.pillar + 10, H.spring - H.pillar - 10, mStone);
  }
  // rond-point : les mêmes élévations, pan par pan
  const ring = (r, step, o) => {
    for (let t = -Math.PI / 2; t < Math.PI / 2 - 1e-6; t += step) {
      const [ua, va] = apse(r, t),
        [ub, vb] = apse(r, Math.min(Math.PI / 2, t + step)),
        L = Math.hypot(ub - ua, vb - va);
      placeWall(elevation([0, L], o), ua, va, ub, vb);
      if (o.windows) {
        const [pa, qa] = apse(r + 10, t),
          [pb, qb] = apse(r + 10, Math.min(Math.PI / 2, t + step));
        panel(pa, qa, pb, qb, H.trib1 + 10, H.spring + 4, mClear, 0, L / 40, 0, 1.4);
      }
    }
  };
  ring(NAVE, Math.PI / 5, { ...upper, tribune: false });
  // autour du rond-point, le mur monte jusqu'au plafond du déambulatoire (pas de tribune derrière)
  ring(AISLE1, Math.PI / 8, { ...lower, top: H.aisle1 + 10 });

  /* piliers ronds à chapiteau, gros piliers de la croisée, colonnettes qui montent à la voûte */
  for (const p of PILLARS) {
    if (p.cross) {
      box(p.u - p.r, p.v - p.r, p.u + p.r, p.v + p.r, 0, H.spring, mStone);
      for (const [du, dv] of [
        [p.r, 0],
        [-p.r, 0],
        [0, p.r],
        [0, -p.r],
      ])
        cyl(p.u + du, p.v + dv, 0, H.spring, 6);
      continue;
    }
    const big = Math.abs(Math.hypot(p.u - U_APSE, p.v) - NAVE) < 2 || Math.abs(Math.abs(p.v) - NAVE) < 1;
    const h = big ? H.pillar : 100;
    box(p.u - p.r - 3, p.v - p.r - 3, p.u + p.r + 3, p.v + p.r + 3, 0, 6, mStone); // base
    cyl(p.u, p.v, 6, h - 6, p.r);
    box(p.u - p.r - 5, p.v - p.r - 5, p.u + p.r + 5, p.v + p.r + 5, h, 9, mStone); // tailloir
    cyl(p.u, p.v, h - 10, 10, p.r, p.r + 4); // corbeille du chapiteau
    if (big && Math.abs(Math.abs(p.v) - NAVE) < 1)
      cyl(p.u, p.v - Math.sign(p.v) * 9, h + 9, H.spring - h - 9, 3);
  }

  /* voûtes d'ogives : berceaux brisés, nervures sexpartites, clés */
  barrel(0, U_CROSS0, NAVE);
  barrel(U_CROSS1, U_APSE, NAVE);
  barrel(-TRANS, TRANS, (U_CROSS1 - U_CROSS0) / 2, true, (U_CROSS0 + U_CROSS1) / 2);
  {
    // cul-de-four : moitié du profil de la nef, du mur (r = NAVE) jusqu'à la clé (r = 0)
    const prof = pointed(-NAVE, NAVE, H.spring, H.vault - H.spring, 10).slice(0, 11),
      g = new T.LatheGeometry(
        prof.map(([x, y]) => new T.Vector2(Math.max(0, -x), y)),
        16,
        0,
        Math.PI,
      );
    g.translate(wx(U_APSE), 0, CY);
    put(worldUV(g.toNonIndexed()), mCeil, ceil);
    for (let k = 0; k <= 5; k++) {
      const t = -Math.PI / 2 + (k * Math.PI) / 5,
        pts = [];
      for (let i = 0; i <= 10; i++) {
        const r = NAVE * (1 - i / 10);
        pts.push([wx(U_APSE + Math.cos(t) * r), vaultY(-NAVE + NAVE * (i / 10)), wy(Math.sin(t) * r)]);
      }
      rib(pts);
    }
  }
  const across = (u) => {
    const pts = [];
    for (let i = 0; i <= 12; i++) {
      const v = -NAVE + (2 * NAVE * i) / 12;
      pts.push([wx(u), vaultY(v), wy(v)]);
    }
    rib(pts);
  };
  const diag = (u0, u1, s) => {
    const pts = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12,
        v = s * (-NAVE + 2 * NAVE * t);
      pts.push([wx(u0 + (u1 - u0) * t), vaultY(v), wy(v)]);
    }
    rib(pts);
  };
  for (const [a, b] of [
    [U_NAVE, U_CROSS0],
    [U_CROSS1, U_APSE],
  ]) {
    for (let u = a; u <= b; u += BAY) across(u);
    for (let u = a; u + 2 * BAY <= b + 1; u += 2 * BAY) for (const s of [-1, 1]) diag(u, u + 2 * BAY, s);
    put(new T.BoxGeometry(b - a, 3, 3).translate(wx((a + b) / 2), H.vault - 2, CY), mRib, ceil); // lierne de faîte
  }
  across(0);
  for (const s of [-1, 1]) diag(0, U_NAVE, s);
  // croisée : nervures en diagonale et clé dorée sous la flèche
  {
    const hw = (U_CROSS1 - U_CROSS0) / 2,
      cu = U_CROSS0 + hw;
    for (const s of [-1, 1]) {
      const pts = [];
      for (let i = 0; i <= 12; i++) {
        const t = i / 12,
          d = -1 + 2 * t;
        pts.push([wx(cu + d * hw), vaultY(d * hw, hw) - 4, wy(s * d * NAVE)]);
      }
      rib(pts);
    }
    put(new T.CylinderGeometry(10, 10, 4, 16).translate(wx(cu), H.vault - 6, CY), mGold, ceil);
  }

  /* tribune et grand orgue au-dessus du portail */
  target = ceil;
  {
    const o = F.organ;
    box(o.u0, -o.v, o.u1, o.v, H.organ, 12, mStone);
    for (let v = -o.v + 6; v < o.v; v += 10) box(o.u1 - 3, v - 1.5, o.u1, v + 1.5, H.organ + 12, 14, mStone);
    box(o.u1 - 4, -o.v, o.u1 + 1, o.v, H.organ + 26, 3, mStone);
    for (const s of [-1, 1]) cyl(102, s * 60, 0, H.organ, 6);
    // buffet : tourelles et plates-faces, tuyaux de façade en étain
    const towers = [
      [0, 210, 20],
      [-44, 180, 15],
      [44, 180, 15],
      [-78, 150, 11],
      [78, 150, 11],
    ];
    box(8, -86, 56, 86, H.organ + 12, 130, mOrganWood);
    for (const [v, h, w] of towers) {
      box(18, v - w, 62, v + w, H.organ + 12, h, mOrganWood);
      box(16, v - w - 2, 64, v + w + 2, H.organ + 12 + h, 4, mGold);
      sphere(40, v, H.organ + 20 + h, 4, mGold);
      const n = Math.max(3, Math.round(w / 3));
      for (let i = 0; i < n; i++) {
        const pv = v - w + 3 + ((2 * w - 6) * i) / Math.max(1, n - 1),
          ph = h * (0.55 + 0.35 * (1 - Math.abs(i - (n - 1) / 2) / ((n - 1) / 2 || 1)));
        cyl(64, pv, H.organ + 24, ph, 2.4, 2.4, mTin, 8);
      }
    }
    for (const [a, b] of [
      [-29, 29],
      [-66, -59],
      [59, 66],
    ])
      for (let pv = a; pv <= b; pv += 5)
        cyl(62, pv, H.organ + 30, 70 - Math.abs(pv) * 0.25, 1.8, 1.8, mTin, 6);
  }

  target = buckets;

  /* chœur : clôture sculptée et peinte, stalles, Vœu de Louis XIII */
  for (const s of [-1, 1]) {
    box(U_CROSS1 + 20, s * (NAVE - 5), U_APSE, s * (NAVE + 5), 0, 14, mStone);
    box(U_CROSS1 + 20, s * (NAVE - 5), U_APSE, s * (NAVE + 5), 50, 6, mGold);
    panel(
      U_CROSS1 + 20,
      s * (NAVE + 5.5),
      U_APSE,
      s * (NAVE + 5.5),
      14,
      50,
      mRelief,
      0,
      (U_APSE - U_CROSS1 - 20) / 32,
    );
    box(U_CROSS1 + 20, s * (NAVE - 4), U_APSE, s * (NAVE + 4), 14, 36, mStone);
    for (const st of [F.stalls[s < 0 ? 0 : 1]]) {
      const lo = Math.min(st.v0, st.v1),
        hi = Math.max(st.v0, st.v1);
      box(st.u0, lo, st.u1, hi, 0, 11, mWood); // sièges
      const back = s < 0 ? lo : hi;
      box(st.u0, back - 2 * s, st.u1, back, 0, 44, mWood); // hauts dossiers
      box(st.u0, back - 12 * s, st.u1, back, 44, 5, mWood); // dais
      for (let u = st.u0; u <= st.u1; u += 13) box(u - 0.8, lo, u + 0.8, hi, 11, 8, mWood);
    }
  }
  for (let t = -Math.PI / 2; t < Math.PI / 2 - 1e-6; t += Math.PI / 10) {
    const [ua, va] = apse(NAVE + 0.5, t),
      [ub, vb] = apse(NAVE + 0.5, t + Math.PI / 10),
      L = Math.hypot(ub - ua, vb - va);
    const g = new T.BoxGeometry(L, 50, 10);
    g.translate(L / 2, 25, 0);
    placeWall(g, ua, va, ub, vb);
    const [pa, qa] = apse(NAVE + 6, t),
      [pb, qb] = apse(NAVE + 6, t + Math.PI / 10);
    panel(pa, qa, pb, qb, 14, 50, mRelief, 0, L / 32);
  }
  {
    // Pietà de Nicolas Coustou : la Vierge assise, le Christ mort sur ses genoux, devant la croix dorée
    const { u, v } = F.pieta;
    box(u - 22, v - 30, u + 26, v + 30, 0, 26, mMarble);
    box(u - 24, v - 32, u + 28, v + 32, 26, 3, mGold);
    box(u - 2, v - 12, u + 14, v + 12, 29, 10, mMarble); // rocher
    box(u + 2, v - 7, u + 12, v + 7, 39, 16, mMarble); // la Vierge, assise
    sphere(u + 7, v, 60, 4.5, mMarble);
    box(u + 3, v - 9, u + 9, v - 5, 48, 3, mMarble); // bras levés vers le ciel
    box(u + 3, v + 5, u + 9, v + 9, 48, 3, mMarble);
    box(u - 6, v - 15, u + 2, v + 12, 41, 5, mMarble); // le Christ, en travers
    sphere(u - 2, v - 16, 45, 3.6, mMarble);
    box(u + 18, v - 2, u + 22, v + 2, 29, 90, mGold); // croix
    box(u + 18, v - 18, u + 22, v + 18, 96, 4, mGold);
    for (let k = 0; k < 14; k++) {
      // gloire : rayons dorés autour de la croix
      const a = (k / 14) * Math.PI * 2,
        g = new T.BoxGeometry(1.2, 30, 1.2);
      g.translate(0, 26, 0);
      g.rotateX(a);
      g.translate(wx(u + 21), 98, wy(v));
      put(g, mGold);
    }
    // Louis XIII et Louis XIV à genoux, offrant leur couronne
    for (const k of F.kings) {
      box(k.u - 9, k.v - 9, k.u + 9, k.v + 9, 0, 22, mMarble);
      box(k.u - 6, k.v - 5, k.u + 4, k.v + 5, 22, 6, mMarble); // genoux et manteau
      box(k.u - 4, k.v - 4, k.u + 3, k.v + 4, 28, 13, mMarble);
      sphere(k.u, k.v, 45, 3.5, mMarble);
      cyl(k.u, k.v, 48, 2.5, 3, 3.2, mGold, 8); // couronne
      box(k.u + 3, k.v - 2, k.u + 9, k.v + 2, 34, 2, mMarble); // bras tendus vers la Vierge
    }
  }

  /* croisée : estrade, autel de bronze, ambon, cathèdre ; baptistère près de l'entrée */
  {
    const p = F.podium;
    box(p.u0, p.v0, p.u1, p.v1, 0, 3.5, mStone);
    box(p.u0 + 8, p.v0 + 8, p.u1 - 8, p.v1 - 8, 3.5, 3.5, mStone);
    const a = F.altar,
      g = new T.CylinderGeometry(a.w / 2, a.w / 2 - 6, a.h, 24);
    g.scale(a.l / a.w, 1, 1);
    g.translate(wx(a.u), p.h + a.h / 2, wy(a.v));
    put(g, mBronze);
    cyl(F.ambon.u, F.ambon.v, p.h, 16, 3, 3, mBronze);
    box(F.ambon.u - 5, F.ambon.v - 5, F.ambon.u + 5, F.ambon.v + 5, p.h + 16, 2, mBronze);
    box(F.cathedra.u - 5, F.cathedra.v - 6, F.cathedra.u + 5, F.cathedra.v + 6, p.h, 7, mBronze);
    box(F.cathedra.u + 3, F.cathedra.v - 6, F.cathedra.u + 5, F.cathedra.v + 6, p.h + 7, 14, mBronze);
    cyl(F.font.u, F.font.v, 0, 12, 7, 7, mStone);
    cyl(F.font.u, F.font.v, 12, 6, 7, 12, mBronze, 20);
  }

  /* Vierge à l'Enfant et ses bougies, lustres de la nef */
  {
    const { u, v } = F.virgin;
    box(u - 6, v - 6, u + 6, v + 6, 0, 30, mStone);
    cyl(u, v, 30, 26, 6, 3.5, mMarble, 10); // robe
    sphere(u, v, 60, 3.4, mMarble);
    cyl(u, v, 63, 2.6, 3, 3.4, mGold, 8); // couronne
    sphere(u - 2, v - 4, 50, 2.6, mMarble); // l'Enfant, sur son bras
    const c = F.candles;
    box(c.u0, c.v0, c.u1, c.v1, 0, 14, mIron);
    for (let tier = 0; tier < 2; tier++)
      for (let cu = c.u0 + 3; cu < c.u1 - 1; cu += 4)
        for (let cv = c.v0 + 3 + tier * 6; cv < c.v0 + 9 + tier * 6; cv += 6) {
          const y = 14 + tier * 4;
          if (tier) box(c.u0, c.v0 + 6, c.u1, c.v1, 14, 4, mIron);
          cyl(cu, cv, y, 4, 0.9, 0.9, mWax, 6);
          sphere(cu, cv, y + 5.2, 0.9, mFlame);
        }
  }
  for (const u of [330, 560, 790]) chandelier(u, 0, 230);
  chandelier((U_CROSS0 + U_CROSS1) / 2, -250, 220);
  chandelier((U_CROSS0 + U_CROSS1) / 2, 250, 220);

  /* chaises de chêne à dossier bas, tournées vers l'autel */
  for (const c of CHAIRS) {
    box(c.u - 3, c.v - 3, c.u + 3, c.v + 3, 6, 1.2, mOak, buckets, false);
    box(c.u - 3.6, c.v - 3, c.u - 2.6, c.v + 3, 0, 13, mOak, buckets, false);
    box(c.u - 3, c.v - 3, c.u + 3, c.v - 2.3, 0, 6, mOak, buckets, false);
    box(c.u - 3, c.v + 2.3, c.u + 3, c.v + 3, 0, 6, mOak, buckets, false);
  }

  /* lumière des vitraux au sol */
  const spot = (u0, v0, u1, v1) => {
    const g = new T.PlaneGeometry(Math.abs(u1 - u0), Math.abs(v1 - v0));
    g.rotateX(-Math.PI / 2);
    g.translate(wx((u0 + u1) / 2), 0.4, wy((v0 + v1) / 2));
    put(g, mSpots);
  };
  spot(U_CROSS0 + 10, 200, U_CROSS1 - 10, 380);
  spot(U_CROSS0 + 10, -380, U_CROSS1 - 10, -260);
  for (let u = 320; u < 940; u += 210) spot(u, 96, u + 120, 170);

  /* tout le fixe est fusionné avec la ville ; les voûtes restent à part */
  for (const [m, list] of buckets) {
    const me = new T.Mesh(mergeGeometries(list), m);
    me.receiveShadow = false;
    scene.add(me);
  }
  const vaults = new T.Group();
  for (const [m, list] of ceil) {
    const me = new T.Mesh(mergeGeometries(list), m);
    me.userData.keep = true;
    vaults.add(me);
  }
  vaults.userData.keep = true;
  scene.add(vaults);
  buckets.clear();
  ceil.clear();
  return { vaults };
}
const X0off = () => wx(0);

/** Rosace : disque de verre, avec le tiers `third` de la texture des rosaces. */
function roseDisc(u, v, y, r, third, acrossU) {
  const g = new T.CircleGeometry(r, 48),
    uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, (third + uv.getX(i)) / 3);
  if (!acrossU) g.rotateY(Math.PI / 2);
  g.translate(wx(u), y, wy(v));
  put(g, mRose);
  // remplage de pierre autour
  const ringG = new T.RingGeometry(r, r + 7, 48);
  if (!acrossU) ringG.rotateY(Math.PI / 2);
  ringG.translate(wx(u), y, wy(v) + (acrossU ? Math.sign(-v) * 0.5 : 0));
  put(ringG, mRib);
}
/** Couronne de lumière suspendue à la voûte. */
function chandelier(u, v, y) {
  const g = new T.TorusGeometry(24, 1.4, 6, 32);
  g.rotateX(Math.PI / 2);
  g.translate(wx(u), y, wy(v));
  put(g, mGold);
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    sphere(u + Math.cos(a) * 24, v + Math.sin(a) * 24, y + 3, 1.3, mFlame);
  }
  put(new T.BoxGeometry(0.8, vaultY(v) - y, 0.8).translate(wx(u), (y + vaultY(v)) / 2, wy(v)), mIron);
}

export { buildNotreDame, mClear, mLancet, mRose, mSpots };
