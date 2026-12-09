// Détails des façades sur rue, immeuble par immeuble : corniches, balcons filants (haussmannien),
// lucarnes sur les toits en zinc, devantures colorées au rez-de-chaussée. Tout est statique (fusionné avec la ville).
import * as T from 'three';
import { mulberry } from '../../core/utils.js';
import { SHOPS } from '../../world/places.js';
import { BAY, FLOOR, GROUND, streetSides } from '../../world/buildings.js';
import { seeThrough } from './seeThrough.js';

// Matériaux propres aux façades (ajourés comme les murs quand ils cachent le joueur).
const lambert = (c) => {
  const m = new T.MeshLambertMaterial({ color: c });
  seeThrough(m);
  return m;
};
const M = {
  balcon: lambert('#cfc0a0'),
  fer: lambert('#1d1d1d'), // garde-corps en fer forgé
  corniche: lambert('#dccca8'),
  lucarne: lambert('#e6d6b4'),
  lucarneToit: lambert('#66717f'),
  vitre: lambert('#3d4752'),
  vitrine: lambert('#2a3139'),
  bandeau: lambert('#e9e3d6'), // corniche simple des immeubles de faubourg
};
const FRONTS = ['#6b1e23', '#1f4a33', '#1d2b4f', '#2b2b2b', '#7a4a1f', '#4b2e5a'].map(lambert);
const AWNINGS = ['#b0302b', '#1f6b45', '#c9a227', '#2a4f8f'].map(lambert);

const BOX = new T.BoxGeometry(1, 1, 1),
  CAP = new T.ConeGeometry(1, 1, 4);

function piece(scene, geo, m, x, y, z, sx, sy, sz, rx = 0, ry = 0) {
  const me = new T.Mesh(geo, m);
  me.position.set(x, y, z);
  me.scale.set(sx, sy, sz);
  me.rotation.set(rx, ry, 0);
  me.castShadow = true;
  me.receiveShadow = true;
  scene.add(me);
}

/** Façades sur rue d'une parcelle : départ, direction (u), normale vers la rue (n), longueur, et si c'est le grand côté. */
function streetFaces(p, I) {
  const st = streetSides(p, I),
    main = p.axis === 'x' ? 'NS' : 'WE',
    w = p.x1 - p.x0,
    d = p.y1 - p.y0,
    faces = [];
  if (st.N) faces.push({ side: 'N', a: [p.x0, p.y0], len: w, u: [1, 0], n: [0, -1] });
  if (st.S) faces.push({ side: 'S', a: [p.x0, p.y1], len: w, u: [1, 0], n: [0, 1] });
  if (st.W) faces.push({ side: 'W', a: [p.x0, p.y0], len: d, u: [0, 1], n: [-1, 0] });
  if (st.E) faces.push({ side: 'E', a: [p.x1, p.y0], len: d, u: [0, 1], n: [1, 0] });
  for (const f of faces) f.main = main.includes(f.side);
  return faces;
}

/**
 * @param parcels immeubles du bloc (world/buildings.js) ; roofInset, slope : retraits du toit mansardé.
 */
function buildFacades(scene, b, parcels, { roofInset, slope }) {
  const rnd = mulberry(b.bx * 31 + b.by * 7 + 3);
  const doors = SHOPS.filter((s) => s.b === b);
  for (const p of parcels)
    for (const f of streetFaces(p, b.in)) {
      const [ux, uz] = f.u,
        [nx, nz] = f.n;
      // rotation qui aligne l'axe x local des boîtes sur la façade (three : x local -> (cos ry, 0, -sin ry))
      const ry = Math.atan2(-uz, ux);
      // signe de l'axe z local par rapport à la rue (pour incliner les stores du bon côté)
      const zToStreet = Math.sign(Math.sin(ry) * nx + Math.cos(ry) * nz) || 1;
      const at = (t, out) => [f.a[0] + ux * t + nx * out, f.a[1] + uz * t + nz * out];
      const mid = f.len / 2,
        haus = p.style === 'haussmann';
      // centres des travées : les fenêtres de la texture sont centrées sur la parcelle
      const nb = Math.floor(f.len / BAY),
        t0 = (f.len - nb * BAY) / 2 + BAY / 2;

      // corniche ; balcons filants au 2e et au dernier étage (haussmannien seulement)
      const bands = [[p.h - 2, haus ? 4 : 2.5, haus ? 5 : 2.5, haus ? M.corniche : M.bandeau]];
      if (haus) bands.push([GROUND + FLOOR, 9, 1.6, M.balcon], [p.h - FLOOR, 9, 1.6, M.balcon]);
      if (p.roof !== 'flat')
        for (const [y, depth, thick, m] of bands) {
          const [x, z] = at(mid, depth / 2);
          piece(scene, BOX, m, x, y, z, f.len + (m === M.balcon ? 0 : 3), thick, depth, 0, ry);
          if (m === M.balcon) {
            const [gx, gz] = at(mid, depth - 0.3);
            piece(scene, BOX, M.fer, gx, y + 5, gz, f.len, 8.5, 0.6, 0, ry); // garde-corps en fer forgé
          }
        }

      // lucarnes sur le pan côté rue (toits en zinc), alignées sur les travées
      if (f.main && (p.roof === 'mansard' || p.roof === 'low')) {
        const big = p.roof === 'mansard',
          back = big ? roofInset + slope * 0.55 : 9,
          s = big ? 1 : 0.75;
        for (let k = 0; k < nb; k++) {
          if (!big && k % 2) continue;
          const t = t0 + k * BAY,
            [x, z] = at(t, -back);
          piece(scene, BOX, M.lucarne, x, p.h + 9 * s, z, 10 * s, 14 * s, 8 * s, 0, ry);
          const [wx, wz] = at(t, -back + 4.1 * s);
          piece(scene, BOX, M.vitre, wx, p.h + 8 * s, wz, 6 * s, 8 * s, 0.4, 0, ry);
          piece(scene, CAP, M.lucarneToit, x, p.h + 19 * s, z, 7.8 * s, 5 * s, 6.2 * s, 0, ry + Math.PI / 4);
        }
      }

      // devantures au rez-de-chaussée (sauf devant les boutiques du jeu, qui ont déjà leur enseigne)
      if (!f.main) continue;
      for (let t = t0 + BAY / 2; t < f.len - 30; t += 2 * BAY) {
        const [px, pz] = at(t, 0);
        if (doors.some((d) => Math.hypot(d.dx - px, d.dy - pz) < 75)) continue;
        const front = FRONTS[Math.floor(rnd() * FRONTS.length)];
        const [x, z] = at(t, 0.5);
        if (rnd() < (haus ? 0.3 : 0.15)) {
          // porche d'immeuble : une porte cochère en bois peint
          piece(scene, BOX, front, x, 21, z, 26, 42, 1, 0, ry);
          continue;
        }
        piece(scene, BOX, front, x, 24, z, 58, 46, 1, 0, ry);
        const [gx, gz] = at(t, 1.1);
        piece(scene, BOX, M.vitrine, gx, 21, gz, 46, 32, 0.4, 0, ry);
        if (rnd() < 0.45) {
          // store banne incliné vers la rue
          const awn = AWNINGS[Math.floor(rnd() * AWNINGS.length)];
          const [ax, az] = at(t, 6);
          const me = new T.Mesh(BOX, awn);
          me.position.set(ax, 50, az);
          me.scale.set(58, 1, 12);
          // incliner autour de l'axe de la façade : le bord côté rue descend
          me.rotation.set(0, ry, 0);
          me.rotateX(0.38 * zToStreet);
          me.castShadow = true;
          scene.add(me);
        }
      }
    }
}

export { buildFacades };
