// Intérieurs des appartements et de leurs parkings (#151). Un décor par type d'appartement, construit une fois
// (un maillage par matériau), puis posé dans la case du joueur où se trouve la caméra : chaque joueur a sa
// copie hors de la carte (world/homes.js). Les plafonds restent à part, cachés en vue de dessus.
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { cam } from '../../core/state.js';
import {
  CEIL,
  GARAGE_CEIL as G_CEIL,
  GARAGE_V,
  HOME_KINDS,
  PLANS,
  WALL,
  cellOf,
  locate,
} from '../../world/homes.js';
import { UNITS_PER_METER as M } from '../../world/layout.js';
import { ctex, mat, scene } from './engine.js';
import { occluders } from './city3d.js';

const rngOf = (seed) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

/* ---------- matériaux ---------- */
const parquetTex = ctex(
  128,
  128,
  (g, w, h) => {
    // point de Hongrie : des lames en chevrons, de tons un peu différents
    const r = rngOf(5);
    g.fillStyle = '#9a6a3c';
    g.fillRect(0, 0, w, h);
    for (let y = -32; y < h + 32; y += 16)
      for (let x = 0; x < w; x += 32)
        for (const s of [0, 1]) {
          const k = 0.85 + r() * 0.3;
          g.fillStyle = `rgb(${Math.round(168 * k)},${Math.round(116 * k)},${Math.round(66 * k)})`;
          g.save();
          g.translate(x + s * 16, y);
          g.transform(1, s ? -0.5 : 0.5, 0, 1, 0, 0);
          g.fillRect(0, 0, 16, 15);
          g.restore();
        }
    g.strokeStyle = 'rgba(60,35,15,.35)';
    for (let x = 0; x <= w; x += 32) {
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x, h);
      g.stroke();
    }
  },
  true,
);
const marbleTex = ctex(
  64,
  64,
  (g, w, h) => {
    for (let y = 0; y < 2; y++)
      for (let x = 0; x < 2; x++) {
        g.fillStyle = (x + y) % 2 ? '#2a2a2c' : '#ece8e0';
        g.fillRect(x * 32, y * 32, 32, 32);
      }
  },
  true,
);
const concreteTex = ctex(
  128,
  128,
  (g, w, h) => {
    const r = rngOf(9);
    g.fillStyle = '#8d8f92';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 300; i++) {
      const k = 120 + Math.floor(r() * 40);
      g.fillStyle = `rgba(${k},${k},${k + 3},.5)`;
      g.fillRect(r() * w, r() * h, 2, 2);
    }
    // taches d'huile
    g.fillStyle = 'rgba(40,40,45,.18)';
    for (let i = 0; i < 3; i++) {
      g.beginPath();
      g.ellipse(r() * w, r() * h, 10 + r() * 12, 6 + r() * 8, r() * 3, 0, 7);
      g.fill();
    }
  },
  true,
);
const tileTex = ctex(
  64,
  64,
  (g, w, h) => {
    g.fillStyle = '#e8e6e0';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#b9b5ab';
    for (let i = 0; i <= w; i += 16) {
      g.fillRect(i, 0, 1, h);
      g.fillRect(0, i, w, 1);
    }
  },
  true,
);
const rugTex = ctex(64, 96, (g, w, h) => {
  // tapis persan : fond rouge, bordure, médaillon
  g.fillStyle = '#8a1f24';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = '#d9b36a';
  g.lineWidth = 4;
  g.strokeRect(5, 5, w - 10, h - 10);
  g.strokeStyle = '#1f2d55';
  g.lineWidth = 3;
  g.strokeRect(11, 11, w - 22, h - 22);
  g.fillStyle = '#d9b36a';
  g.beginPath();
  g.ellipse(w / 2, h / 2, 14, 22, 0, 0, 7);
  g.fill();
  g.fillStyle = '#1f2d55';
  g.beginPath();
  g.ellipse(w / 2, h / 2, 8, 13, 0, 0, 7);
  g.fill();
});
// vue du balcon : les toits de zinc de Paris, cheminées, et la tour Eiffel au loin ; le ciel reste celui du jeu
const roofsTex = ctex(512, 160, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  const r = rngOf(21);
  // tour Eiffel, au fond
  g.fillStyle = '#5b6470';
  g.beginPath();
  g.moveTo(352, 14);
  g.lineTo(360, 14);
  g.lineTo(392, 120);
  g.lineTo(320, 120);
  g.closePath();
  g.fill();
  g.clearRect(345, 92, 22, 30);
  for (let x = 0; x < w;) {
    const bw = 30 + r() * 50,
      top = 70 + r() * 40;
    g.fillStyle = `rgb(${92 + r() * 20},${102 + r() * 20},${116 + r() * 18})`; // zinc
    g.beginPath();
    g.moveTo(x, h);
    g.lineTo(x, top + 12);
    g.lineTo(x + 8, top);
    g.lineTo(x + bw - 8, top);
    g.lineTo(x + bw, top + 12);
    g.lineTo(x + bw, h);
    g.fill();
    // cheminées et lucarnes
    g.fillStyle = '#b5876a';
    for (let k = 0; k < 2; k++) g.fillRect(x + 6 + r() * (bw - 16), top - 9, 6, 10);
    g.fillStyle = '#e8dfc8';
    g.fillRect(x + bw / 2 - 3, top + 4, 6, 7);
    // façades crème sous les toits
    g.fillStyle = `rgb(${222 + r() * 16},${208 + r() * 14},${182 + r() * 12})`;
    g.fillRect(x, top + 18, bw, h - top - 18);
    g.fillStyle = 'rgba(40,50,70,.55)';
    for (let wy = top + 26; wy < h - 6; wy += 16)
      for (let wx = x + 5; wx < x + bw - 6; wx += 11) g.fillRect(wx, wy, 5, 9);
    x += bw;
  }
});
const numTex = ctex(256, 64, (g, w, h) => {
  // numéros des places, côte à côte : chaque place prend sa case de la texture
  g.fillStyle = '#f2f2f2';
  g.font = 'bold 54px system-ui';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let i = 0; i < 4; i++) g.fillText(String(i + 1), i * 64 + 32, h / 2 + 2);
});
const sortieTex = ctex(128, 64, (g, w, h) => {
  g.fillStyle = '#1e8a46';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#fff';
  g.font = 'bold 26px system-ui';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('SORTIE', w / 2, h / 2);
});
const stripeTex = ctex(
  64,
  16,
  (g, w, h) => {
    g.fillStyle = '#f2c230';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#1b1b1b';
    for (let x = -16; x < w; x += 16) {
      g.beginPath();
      g.moveTo(x, h);
      g.lineTo(x + 8, 0);
      g.lineTo(x + 16, 0);
      g.lineTo(x + 8, h);
      g.fill();
    }
  },
  true,
);

const mParquet = new T.MeshLambertMaterial({ map: parquetTex }),
  mMarble = new T.MeshLambertMaterial({ map: marbleTex }),
  mTile = new T.MeshLambertMaterial({ map: tileTex }),
  mConcrete = new T.MeshLambertMaterial({ map: concreteTex }),
  mRug = new T.MeshLambertMaterial({ map: rugTex }),
  mRoofs = new T.MeshBasicMaterial({ map: roofsTex, transparent: true, fog: false }),
  mNum = new T.MeshBasicMaterial({ map: numTex, transparent: true }),
  mSortie = new T.MeshBasicMaterial({ map: sortieTex }),
  mStripe = new T.MeshLambertMaterial({ map: stripeTex }),
  mPaint = mat('#efe7d8'), // murs crème
  mWhite = mat('#f6f3ec'), // moulures, plinthes, plafond
  mCeil = new T.MeshLambertMaterial({ color: '#f6f3ec', side: T.DoubleSide }),
  mGCeil = new T.MeshLambertMaterial({ color: '#7d7f82', side: T.DoubleSide }),
  mGWall = mat('#a7a9ab'),
  mWood = mat('#6b4428'),
  mOak = mat('#b07c4a'),
  mDark = mat('#26221f'),
  mSteel = mat('#9aa1a8'),
  mBrass = mat('#c9a227'),
  mLinen = mat('#f2efe8'),
  mDuvet = mat('#3d5a80'),
  mVelvet = mat('#2f5d50'),
  mLeather = mat('#6b3a2a'),
  mScreen = new T.MeshBasicMaterial({ color: '#203a5c' }),
  mGlass = new T.MeshBasicMaterial({ color: '#cfe6f5', transparent: true, opacity: 0.35, depthWrite: false }),
  mSky = new T.MeshBasicMaterial({ color: '#d8ecf7' }), // jour derrière les vitres
  mLight = new T.MeshBasicMaterial({ color: '#fff4dc' }),
  mNeon = new T.MeshBasicMaterial({ color: '#f4f8ff' }),
  mPlant = mat('#3f7a3a'),
  mPot = mat('#b0603a'),
  mStone = mat('#d9d3c6'),
  mIron = mat('#1d1d1f'),
  mLine = mat('#eeeeee'),
  BOOKS = ['#7a1f2b', '#1d3f8f', '#2a6b45', '#c9a227', '#5b3a6b'].map(mat);

/* ---------- géométries (repère local de la case : x = u, z = v) ---------- */
let target = null, // matériau -> géométries de la pièce en cours
  ceilTarget = null;
function put(g, m, into = target) {
  g = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(g.attributes))
    if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
  if (!into.has(m)) into.set(m, []);
  into.get(m).push(g);
}
/** UV au mètre près : parquet et béton gardent la même taille de lame partout. */
function planarUV(g, tile) {
  const p = g.attributes.position,
    n = g.attributes.normal,
    uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ay = Math.abs(n.getY(i)),
      ax = Math.abs(n.getX(i));
    const [a, b] =
      ay > 0.5 ? [p.getX(i), p.getZ(i)] : ax > 0.5 ? [p.getZ(i), p.getY(i)] : [p.getX(i), p.getY(i)];
    uv.setXY(i, a / tile, b / tile);
  }
  return g;
}
/** Boîte de (u0, v0) à (u1, v1), de y0 à y0 + h. */
function box(u0, v0, u1, v1, y0, h, m, tile, into) {
  const g = new T.BoxGeometry(Math.max(0.5, Math.abs(u1 - u0)), h, Math.max(0.5, Math.abs(v1 - v0)));
  g.translate((u0 + u1) / 2, y0 + h / 2, (v0 + v1) / 2);
  put(tile ? planarUV(g.toNonIndexed(), tile) : g, m, into);
}
function cyl(u, v, y0, h, r0, r1, m, seg = 10) {
  const g = new T.CylinderGeometry(r1, r0, h, seg);
  g.translate(u, y0 + h / 2, v);
  put(g, m);
}
function ball(u, v, y, r, m) {
  const g = new T.IcosahedronGeometry(r, 1);
  g.translate(u, y, v);
  put(g, m);
}
/** Plan horizontal (tapis, lignes au sol) à la hauteur y. */
function flat(u0, v0, u1, v1, y, m) {
  const g = new T.PlaneGeometry(u1 - u0, v1 - v0).rotateX(-Math.PI / 2);
  g.translate((u0 + u1) / 2, y, (v0 + v1) / 2);
  put(g, m);
}
/** Plan vertical face à la direction (nx, nz). */
function panel(u, v, y, w, h, nx, nz, m, uv) {
  const g = new T.PlaneGeometry(w, h);
  if (uv) {
    const a = g.attributes.uv;
    for (let i = 0; i < a.count; i++) a.setXY(i, uv[0] + a.getX(i) * (uv[1] - uv[0]), a.getY(i));
  }
  g.rotateY(Math.atan2(nx, nz));
  g.translate(u, y + h / 2, v);
  put(g, m);
}

/* ---------- meubles ---------- */
/** Direction vers l'intérieur de la pièce, selon l'axe mince du meuble (le dos contre le mur). */
function facing(f, p) {
  const cu = (f.u0 + f.u1) / 2,
    cv = (f.v0 + f.v1) / 2;
  if (f.a !== undefined) return [Math.cos(f.a), Math.sin(f.a)];
  if (f.u1 - f.u0 < f.v1 - f.v0) return [cu < p.w / 2 ? 1 : -1, 0];
  return [0, cv < p.h / 2 ? 1 : -1];
}
function furniture(f, p) {
  const { u0, v0, u1, v1, h } = f,
    cu = (u0 + u1) / 2,
    cv = (v0 + v1) / 2,
    [nx, nz] = facing(f, p),
    // bord du meuble côté pièce, et son dos
    front = (d = 0) => (nx ? [nx > 0 ? u1 + d : u0 - d, cv] : [cu, nz > 0 ? v1 + d : v0 - d]);
  switch (f.k) {
    case 'bed': {
      box(u0, v0, u1, v1, 0, 6, mWood);
      box(u0 + 2, v0 + 2, u1 - 2, v1 - 2, 6, 5, mLinen);
      box(u0 + 2, v0 + (v1 - v0) * 0.32, u1 - 2, v1 - 1, 9, 3.5, mDuvet);
      for (const k of [0.27, 0.73])
        box(u0 + (u1 - u0) * k - 7, v0 + 3, u0 + (u1 - u0) * k + 7, v0 + 11, 11, 3, mLinen);
      box(u0 - 1, v0, u1 + 1, v0 + 2.5, 0, 22, mWood); // tête de lit
      for (const s of [-1, 1]) {
        const x = s < 0 ? u0 - 9 : u1 + 1;
        box(x, v0 + 1, x + 8, v0 + 9, 0, 8, mOak); // tables de chevet
        cyl(x + 4, v0 + 5, 8, 3, 1.5, 1.5, mBrass, 6);
        ball(x + 4, v0 + 5, 13, 2.6, mLight);
      }
      break;
    }
    case 'wardrobe': {
      box(u0, v0, u1, v1, 0, h, mOak);
      const [fu, fv] = front(0.2);
      for (const s of [-1, 1]) {
        const du = nx ? 0 : s * 2.5,
          dv = nx ? s * 2.5 : 0;
        box(fu + du - 0.6, fv + dv - 0.6, fu + du + 0.6, fv + dv + 0.6, h * 0.45, 4, mBrass);
      }
      box(
        fu - (nx ? 0.3 : 0.6),
        fv - (nx ? 0.6 : 0.3),
        fu + (nx ? 0.3 : 0.6),
        fv + (nx ? 0.6 : 0.3),
        2,
        h - 4,
        mDark,
      );
      break;
    }
    case 'fridge': {
      box(u0, v0, u1, v1, 0, h, mWhite);
      const [fu, fv] = front(0.3);
      box(fu - 0.6, fv - 0.6, fu + 0.6, fv + 0.6, h * 0.55, 8, mSteel);
      break;
    }
    case 'counter': {
      box(u0, v0, u1, v1, 0, h - 1.5, mWood);
      box(u0 - 0.5, v0 - 0.5, u1 + 0.5, v1 + 0.5, h - 1.5, 1.5, mStone);
      // plaque et évier
      box(cu - 4, cv - 4, cu + 4, cv + 4, h, 0.3, mDark);
      break;
    }
    case 'desk':
    case 'table':
    case 'console': {
      box(u0, v0, u1, v1, h - 1.5, 1.5, f.k === 'table' && h < 8 ? mOak : mWood);
      for (const [x, z] of [
        [u0 + 1, v0 + 1],
        [u1 - 2, v0 + 1],
        [u0 + 1, v1 - 2],
        [u1 - 2, v1 - 2],
      ])
        box(x, z, x + 1, z + 1, 0, h - 1.5, mWood);
      if (f.k === 'desk') {
        // l'ordinateur : écran face à la pièce, clavier devant
        const [bu, bv] = nx ? [nx > 0 ? u0 + 3 : u1 - 3, cv] : [cu, nz > 0 ? v0 + 3 : v1 - 3];
        box(
          bu - (nx ? 0.6 : 8),
          bv - (nx ? 8 : 0.6),
          bu + (nx ? 0.6 : 8),
          bv + (nx ? 8 : 0.6),
          h + 3,
          9,
          mDark,
        );
        panel(bu + nx * 0.8, bv + nz * 0.8, h + 4, 14, 7, nx, nz, mScreen);
        box(
          bu + nx * 6 - (nx ? 2 : 6),
          bv + nz * 6 - (nx ? 6 : 2),
          bu + nx * 6 + (nx ? 2 : 6),
          bv + nz * 6 + (nx ? 6 : 2),
          h,
          0.6,
          mDark,
        );
        box(bu - 1, bv - 1, bu + 1, bv + 1, h, 3, mDark);
      }
      if (f.k === 'console') cyl(cu, cv, h, 7, 2, 3, mStone);
      break;
    }
    case 'safe': {
      box(u0, v0, u1, v1, 0, h, mDark);
      const [fu, fv] = front(0.3);
      cyl(fu, fv, h * 0.45, 0.6, 2, 2, mBrass, 8);
      break;
    }
    case 'tv': {
      box(u0, v0, u1, v1, 0, h, mDark);
      // écran sur le meuble, face à la pièce
      const w = Math.max(u1 - u0, v1 - v0) * 0.85,
        [bu, bv] = [cu - nx * 1.5, cv - nz * 1.5];
      box(
        bu - (nx ? 0.8 : w / 2),
        bv - (nx ? w / 2 : 0.8),
        bu + (nx ? 0.8 : w / 2),
        bv + (nx ? w / 2 : 0.8),
        h + 1,
        w * 0.55,
        mDark,
      );
      panel(bu + nx * 0.9, bv + nz * 0.9, h + 2, w - 2, w * 0.55 - 2, nx, nz, mScreen);
      break;
    }
    case 'sofa':
    case 'armchair': {
      const m = f.k === 'sofa' ? mVelvet : mLeather,
        back = 4;
      box(u0, v0, u1, v1, 1, 6, m);
      // dossier à l'opposé du regard
      const bu0 = nx > 0.5 ? u0 : nx < -0.5 ? u1 - back : u0,
        bu1 = nx > 0.5 ? u0 + back : nx < -0.5 ? u1 : u1,
        bv0 = nz > 0.5 ? v0 : nz < -0.5 ? v1 - back : v0,
        bv1 = nz > 0.5 ? v0 + back : nz < -0.5 ? v1 : v1;
      if (Math.abs(nx) > 0.5 || Math.abs(nz) > 0.5) box(bu0, bv0, bu1, bv1, 1, h, m);
      else box(u0, v0, u1, v1, 1, h * 0.8, m); // fauteuil de biais : un simple bloc
      box(u0, v0, u1, v1, 0, 1, mDark);
      break;
    }
    case 'rug':
      flat(u0, v0, u1, v1, 0.3, mRug);
      break;
    case 'shelf': {
      // bibliothèque : des rangées de livres sur la face côté pièce
      box(u0, v0, u1, v1, 0, h, mWood);
      const r = rngOf(Math.round(u0 * 7 + v0 * 13)),
        along = Math.abs(nz) > 0.5,
        len = along ? u1 - u0 : v1 - v0,
        face = along ? (nz > 0 ? v1 : v0) : nx > 0 ? u1 : u0,
        n = along ? nz : nx;
      for (let y = 6; y < h - 4; y += 7)
        for (let t = 1; t < len - 2;) {
          const bw = 1 + r() * 1.4,
            bh = 4 + r() * 2,
            m = BOOKS[Math.floor(r() * BOOKS.length)],
            a = face - n * 3,
            b = face + n * 0.6;
          if (along) box(u0 + t, a, u0 + t + bw, b, y, bh, m);
          else box(a, v0 + t, b, v0 + t + bw, y, bh, m);
          t += bw + 0.3;
        }
      break;
    }
    case 'fireplace': {
      box(u0, v0, u1, v1, 0, h, mStone);
      const [fu, fv] = front(0.2);
      box(
        fu - (nx ? 0.4 : 5),
        fv - (nx ? 5 : 0.4),
        fu + (nx ? 0.4 : 5),
        fv + (nx ? 5 : 0.4),
        1,
        h * 0.6,
        mDark,
      );
      box(u0 - 1, v0 - 1, u1 + 1, v1 + 1, h, 1.2, mStone); // tablette
      // miroir au-dessus
      const [mu, mv] = [nx ? (nx > 0 ? u0 + 0.3 : u1 - 0.3) : cu, nx ? cv : nz > 0 ? v0 + 0.3 : v1 - 0.3];
      panel(mu + nx * 0.4, mv + nz * 0.4, h + 4, Math.max(u1 - u0, v1 - v0) * 0.9, 18, nx, nz, mSky);
      break;
    }
    case 'piano': {
      box(u0, v0, u1, v1, 3, h - 3, mIron);
      for (const [x, z] of [
        [u0 + 2, v0 + 2],
        [u1 - 3, v0 + 2],
        [cu, v1 - 3],
      ])
        box(x, z, x + 1.2, z + 1.2, 0, 3, mIron);
      box(u0 + 2, v1 - 4, u1 - 2, v1 - 1, h, 0.4, mLinen); // clavier
      break;
    }
    case 'shower': {
      box(u0, v0, u1, v1, 0, 1.5, mWhite);
      box(u0, v0, u1, v1, 1.5, h - 1.5, mGlass);
      break;
    }
    case 'wc': {
      box(u0 + 1, v0 + 1, u1 - 1, v1 - 1, 0, h, mWhite);
      box(u1 - 2.5, v0, u1, v1, 0, h + 5, mWhite);
      break;
    }
    case 'plant': {
      cyl(cu, cv, 0, 5, 2.6, 3.4, mPot);
      ball(cu, cv, h * 0.7, Math.min(u1 - u0, v1 - v0) * 0.55, mPlant);
      break;
    }
    case 'stairs': {
      // escalier d'honneur, marches de pierre et rampe en fer forgé
      const n = 12,
        along = v1 - v0 > u1 - u0;
      for (let i = 0; i < n; i++) {
        const t = i / n;
        if (along)
          box(u0, v1 - (v1 - v0) * (t + 1 / n), u1, v1 - (v1 - v0) * t, 0, (h * (i + 1)) / n, mStone);
        else box(u0 + (u1 - u0) * t, v0, u0 + (u1 - u0) * (t + 1 / n), v1, 0, (h * (i + 1)) / n, mStone);
      }
      box(u0 - 0.8, v0, u0, v1, 0, h + 12, mIron);
      break;
    }
    case 'coats': {
      cyl(cu, cv, 0, h, 0.6, 0.6, mWood, 6);
      box(cu - 2.5, cv - 1.5, cu + 2.5, cv + 1.5, h * 0.55, 9, mLeather);
      break;
    }
  }
}

/* ---------- appartement ---------- */
function buildFlat(p) {
  const { w, h } = p;
  // sols : parquet partout, marbre au vestibule, carrelage dans la salle d'eau du studio
  box(-WALL, -WALL, w + WALL, h + WALL, -4, 4, mParquet, 3 * M);
  if (p.hallFloor) flat(p.hallFloor.u0, p.hallFloor.v0, p.hallFloor.u1, p.hallFloor.v1, 0.15, mMarble);
  const bath = p.furn.find((f) => f.k === 'shower');
  if (bath)
    flat(bath.u0 - Math.round(1.5 * M), Math.min(bath.v0, p.h - Math.round(2.4 * M)), w, h, 0.15, mTile);
  box(-WALL, -WALL, w + WALL, h + WALL, CEIL, 4, mCeil, 0, ceilTarget);
  // murs : extérieurs et cloisons, avec plinthes et, chez l'haussmannien, des corniches
  for (const r of p.walls) {
    if (r.rail) continue;
    box(r.u0, r.v0, r.u1, r.v1, 0, CEIL, mPaint);
    box(r.u0 - 0.6, r.v0 - 0.6, r.u1 + 0.6, r.v1 + 0.6, 0, 2.2, mWhite);
    if (p.moulures) box(r.u0 - 1.2, r.v0 - 1.2, r.u1 + 1.2, r.v1 + 1.2, CEIL - 3.5, 2.5, mWhite);
  }
  for (const r of p.passages)
    box(r.u0, r.v0, r.u1, r.v1, Math.round(2.3 * M), CEIL - Math.round(2.3 * M), mPaint);
  // façade nord : fenêtres (vitres, ciel derrière) et portes-fenêtres ouvertes sur le balcon
  const sill = Math.round(0.9 * M),
    lintel = Math.round(2.6 * M);
  for (const win of p.windows) {
    if (win.door) {
      box(win.u0, -WALL, win.u1, 0, lintel, CEIL - lintel, mPaint);
      box(win.u0, -WALL, win.u0 + 1.5, 0, 0, lintel, mWhite);
      box(win.u1 - 1.5, -WALL, win.u1, 0, 0, lintel, mWhite);
    } else {
      // dans le mur plein : on y dessine l'ouverture
      box(win.u0, -WALL - 0.4, win.u1, 0.4, sill, lintel - sill, mSky);
      box(win.u0, 0.4, win.u1, 1.2, sill, lintel - sill, mGlass);
      box((win.u0 + win.u1) / 2 - 0.6, 0.4, (win.u0 + win.u1) / 2 + 0.6, 1.4, sill, lintel - sill, mWhite);
      if (p.juliet)
        for (let x = win.u0; x <= win.u1; x += 2.2)
          box(x, -WALL - 1.5, x + 0.5, -WALL - 1, sill * 0.4, sill, mIron);
    }
  }
  // balcon filant : dalle de pierre, garde-corps en fer forgé
  if (p.balcony) {
    const b = p.balcony;
    box(b.u0 - WALL, b.v0 - WALL, b.u1 + WALL, -WALL, -4, 4, mStone, 2 * M);
    for (const r of p.walls)
      if (r.rail) {
        box(r.u0, r.v0, r.u1, r.v1, Math.round(1 * M), 1.2, mIron);
        const along = r.u1 - r.u0 > r.v1 - r.v0;
        for (let t = 0; t < (along ? r.u1 - r.u0 : r.v1 - r.v0); t += 2.4)
          if (along) box(r.u0 + t, r.v0, r.u0 + t + 0.5, r.v1, 0, Math.round(1 * M), mIron);
          else box(r.u0, r.v0 + t, r.u1, r.v0 + t + 0.5, 0, Math.round(1 * M), mIron);
      }
  }
  // vue sur les toits, de l'autre côté de la rue, et la rue en contrebas
  const far = Math.round(22 * M);
  panel(w / 2, -far, -Math.round(2 * M), Math.round(70 * M), Math.round(24 * M), 0, 1, mRoofs);
  flat(w / 2 - 40 * M, -far - M, w / 2 + 40 * M, -WALL - 1, -Math.round(10 * M), mat('#4a4c50'));
  // porte palière et ascenseur, dans le mur sud
  const d = p.door,
    l = p.lift;
  box(d.u0, h - 1.2, d.u1, h, 0, Math.round(2.2 * M), mWood);
  box(d.u0 + 3, h - 2, d.u0 + 4.5, h - 1.2, Math.round(1 * M), 1.2, mBrass);
  box(l.u0, h - 1.2, l.u1, h, 0, Math.round(2.1 * M), mSteel);
  box((l.u0 + l.u1) / 2 - 0.3, h - 1.6, (l.u0 + l.u1) / 2 + 0.3, h - 1.2, 0, Math.round(2.1 * M), mDark);
  box(l.u1 + 1.5, h - 1.6, l.u1 + 3.5, h - 1.2, Math.round(1.1 * M), 4, mBrass);
  // meubles, et suspensions au-dessus des tapis, du lit et des tables
  for (const f of p.furn) {
    furniture(f, p);
    if (['rug', 'table', 'bed'].includes(f.k)) {
      const cu = (f.u0 + f.u1) / 2,
        cv = (f.v0 + f.v1) / 2;
      box(cu - 0.2, cv - 0.2, cu + 0.2, cv + 0.2, CEIL - 12, 12, mDark);
      ball(cu, cv, CEIL - 13, 3.2, mLight);
    }
  }
}

/* ---------- parking ---------- */
function buildGarage(p) {
  const g = p.garage,
    V = GARAGE_V,
    mid = (g.gate.v0 + g.gate.v1) / 2;
  box(-WALL, V - WALL, g.w + WALL + M, V + g.h + WALL, -4, 4, mConcrete, 4 * M);
  box(-WALL, V - WALL, g.w + WALL + M, V + g.h + WALL, G_CEIL, 4, mGCeil, 0, ceilTarget);
  for (const s of g.solids) {
    box(s.u0, V + s.v0, s.u1, V + s.v1, 0, G_CEIL, mGWall);
    box(s.u0 - 0.6, V + s.v0 - 0.6, s.u1 + 0.6, V + s.v1 + 0.6, 0, 6, mStripe);
  }
  // places : lignes blanches, numéros au sol et au mur
  const pw = g.places.length > 1 ? g.places[1].u - g.places[0].u : Math.round(3.2 * M);
  g.places.forEach((pl, i) => {
    const u0 = pl.u - pw / 2;
    for (const x of [u0, u0 + pw]) flat(x - 0.6, V, x + 0.6, V + Math.round(5.5 * M), 0.2, mLine);
    const g0 = new T.PlaneGeometry(14, 14).rotateX(-Math.PI / 2);
    const uv = g0.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setX(k, (i + uv.getX(k)) / 4);
    g0.translate(pl.u, 0.3, V + Math.round(4.6 * M));
    put(g0, mNum);
    panel(pl.u, V + 0.5, Math.round(1.6 * M), 16, 16, 0, 1, mNum, [i / 4, (i + 1) / 4]);
  });
  // allée : flèches vers la sortie, rampe éclairée par le jour, porte relevée
  for (let x = Math.round(5 * M); x < g.w - Math.round(3 * M); x += Math.round(4 * M)) {
    flat(x, V + mid - 1, x + 18, V + mid + 1, 0.2, mLine);
    const tip = new T.BufferGeometry().setFromPoints([
      new T.Vector3(x + 18, 0.2, V + mid - 6),
      new T.Vector3(x + 18, 0.2, V + mid + 6),
      new T.Vector3(x + 26, 0.2, V + mid),
    ]);
    tip.computeVertexNormals();
    tip.setAttribute('uv', new T.BufferAttribute(new Float32Array(6), 2));
    put(tip, mLine);
  }
  box(g.w, V + g.gate.v0, g.w + WALL, V + g.gate.v1, G_CEIL - 8, 8, mSteel); // rideau métallique relevé
  // la rampe qui monte vers la rue, et la lumière du jour au bout
  const ramp = new T.PlaneGeometry(Math.round(10 * M), g.gate.v1 - g.gate.v0)
    .rotateX(-Math.PI / 2)
    .rotateZ(0.32);
  ramp.translate(g.w + WALL + Math.round(4.6 * M), Math.round(1.5 * M), V + mid);
  put(planarUV(ramp.toNonIndexed(), 4 * M), mConcrete);
  panel(
    g.w + WALL + Math.round(9 * M),
    V + mid,
    Math.round(1.5 * M),
    g.gate.v1 - g.gate.v0,
    Math.round(5 * M),
    -1,
    0,
    mSky,
  );
  // néons, ascenseur, porte piétonne et panneau de sortie
  for (let x = Math.round(2 * M); x < g.w; x += Math.round(5 * M))
    box(x, V + mid - 1, x + 22, V + mid + 1, G_CEIL - 1.5, 1.5, mNeon);
  for (const pl of g.places) box(pl.u - 11, V + pl.v - 1, pl.u + 11, V + pl.v + 1, G_CEIL - 1.5, 1.5, mNeon);
  box(0, V + g.lift.v - 12, 1.2, V + g.lift.v + 12, 0, Math.round(2.1 * M), mSteel);
  box(0, V + g.lift.v + 14, 1.4, V + g.lift.v + 17, Math.round(1.1 * M), 4, mBrass);
  panel(g.gateFoot.u, V + g.h - 0.6, Math.round(2.1 * M), 22, 11, 0, -1, mSortie);
  box(g.gateFoot.u - 8, V + g.h - 1.2, g.gateFoot.u + 8, V + g.h, 0, Math.round(2.05 * M), mSteel);
}

/* ---------- un groupe par type d'appartement ---------- */
const homes = {};
function build(kind) {
  const p = PLANS[kind],
    group = new T.Group(),
    ceil = new T.Group();
  target = new Map();
  ceilTarget = new Map();
  buildFlat(p);
  buildGarage(p);
  const add = (map, into) => {
    for (const [m, list] of map) {
      const mesh = new T.Mesh(mergeGeometries(list), m);
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      into.add(mesh);
    }
  };
  add(target, group);
  add(ceilTarget, ceil);
  group.add(ceil);
  group.visible = false;
  scene.add(group);
  // murs et meubles hauts arrêtent la caméra (voir camera.js), comme les murs de Notre-Dame ; le plafond, lui,
  // la fait glisser dessous
  // murs, fenêtres et garde-corps montent très haut : la caméra, qui recule en montant puis redescend sous le
  // plafond, ne doit pas passer par-dessus et se retrouver dehors
  const TALL = 1e4;
  const local = [
    ...p.walls.map((r) => [r.u0, 0, r.v0, r.u1, TALL, r.v1]),
    ...p.windows.filter((o) => !o.door).map((o) => [o.u0, 0, -WALL, o.u1, TALL, 0]),
    ...p.furn.filter((f) => f.h > 25).map((f) => [f.u0, 0, f.v0, f.u1, f.h, f.v1]),
    ...p.garage.solids.map((s) => [s.u0, 0, GARAGE_V + s.v0, s.u1, TALL, GARAGE_V + s.v1]),
  ].map(([a, b, c, d, e, f]) => new T.Box3(new T.Vector3(a, b, c), new T.Vector3(d, e, f)));
  const boxes = local.map((b) => b.clone().translate(FAR));
  occluders.push(...boxes);
  homes[kind] = { group, ceil, local, boxes, at: null };
}
const FAR = new T.Vector3(0, -1e6, 0); // occulteurs d'un appartement qu'on ne regarde pas : rangés loin
for (const k of HOME_KINDS) build(k);

/** À chaque image : pose le décor dans la case où se trouve le joueur, cache les plafonds vus d'en haut. */
function syncHomes(camY) {
  const L = locate(cam.x, cam.y);
  for (const k of HOME_KINDS) {
    const h = homes[k],
      on = !!L && L.kind === k;
    h.group.visible = on;
    const key = on ? L.slot : null;
    if (key === h.at) continue;
    h.at = key;
    const o = on ? cellOf(k, L.slot) : null;
    if (on) h.group.position.set(o.x, 0, o.y);
    h.boxes.forEach((b, i) => b.copy(h.local[i]).translate(on ? new T.Vector3(o.x, 0, o.y) : FAR));
  }
  if (L) homes[L.kind].ceil.visible = camY < (L.part === 'garage' ? G_CEIL : CEIL);
  return L;
}

export { syncHomes };
