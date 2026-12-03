// Détails des immeubles haussmanniens : lucarnes sur le toit mansardé, balcons filants (2e et 5e étages),
// corniche, devantures colorées au rez-de-chaussée. Tout est statique (fusionné avec la ville).
import * as T from 'three';
import { mulberry } from '../../core/utils.js';
import { SHOPS } from '../../world/places.js';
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

/**
 * Les 4 façades sur rue d'un bloc : point de départ, direction le long de la façade (u) et normale vers la rue (n).
 * `origin` : coordonnée le long de la façade où la texture place ses fenêtres (centre du bloc + 40k + 20).
 */
function streetFaces(I) {
  const cx = (I.x0 + I.x1) / 2,
    cz = (I.y0 + I.y1) / 2;
  return [
    { side: 'N', a: [I.x0, I.y0], len: I.x1 - I.x0, u: [1, 0], n: [0, -1], origin: cx - I.x0 },
    { side: 'S', a: [I.x0, I.y1], len: I.x1 - I.x0, u: [1, 0], n: [0, 1], origin: cx - I.x0 },
    { side: 'W', a: [I.x0, I.y0], len: I.y1 - I.y0, u: [0, 1], n: [-1, 0], origin: cz - I.y0 },
    { side: 'E', a: [I.x1, I.y0], len: I.y1 - I.y0, u: [0, 1], n: [1, 0], origin: cz - I.y0 },
  ];
}

/**
 * @param b bloc haussmannien ; wallH : hauteur des façades ; roofInset, slope : retraits du toit mansardé.
 */
function buildHaussmannFacades(scene, b, { wallH, roofInset, slope }) {
  const rnd = mulberry(b.bx * 31 + b.by * 7 + 3);
  const I = b.in,
    fl = wallH / 6; // hauteur d'un étage (la texture en dessine 6)
  const doors = SHOPS.filter((s) => s.b === b);
  for (const f of streetFaces(I)) {
    const [ux, uz] = f.u,
      [nx, nz] = f.n;
    // rotation qui aligne l'axe x local des boîtes sur la façade (three : x local -> (cos ry, 0, -sin ry))
    const ry = Math.atan2(-uz, ux);
    // signe de l'axe z local par rapport à la rue (pour incliner les stores du bon côté)
    const zToStreet = Math.sign(Math.sin(ry) * nx + Math.cos(ry) * nz) || 1;
    const at = (t, out) => [f.a[0] + ux * t + nx * out, f.a[1] + uz * t + nz * out];
    const mid = f.len / 2;

    // corniche et balcons filants (2e et 5e étages), sur toute la longueur
    for (const [y, depth, thick, m] of [
      [wallH - 2, 4, 5, M.corniche],
      [wallH - 2 * fl, 9, 1.6, M.balcon], // un balcon haussmannien avance d'environ 70 cm
      [fl, 9, 1.6, M.balcon],
    ]) {
      const [x, z] = at(mid, depth / 2);
      piece(scene, BOX, m, x, y, z, f.len + (m === M.corniche ? 5 : 0), thick, depth, 0, ry);
      if (m === M.balcon) {
        const [gx, gz] = at(mid, depth - 0.3);
        piece(scene, BOX, M.fer, gx, y + 5, gz, f.len, 8.5, 0.6, 0, ry); // garde-corps en fer forgé
      }
    }

    // lucarnes alignées sur les colonnes de fenêtres, sur le pan du toit côté rue
    for (let t = ((f.origin + 20) % 40) + 40; t < f.len - 30; t += 40) {
      const [x, z] = at(t, -(roofInset + slope * 0.55));
      piece(scene, BOX, M.lucarne, x, wallH + 9, z, 10, 14, 8, 0, ry);
      const [wx, wz] = at(t, -(roofInset + slope * 0.55) + 4.1);
      piece(scene, BOX, M.vitre, wx, wallH + 8, wz, 6, 8, 0.4, 0, ry);
      piece(scene, CAP, M.lucarneToit, x, wallH + 19, z, 7.8, 5, 6.2, 0, ry + Math.PI / 4);
    }

    // devantures au rez-de-chaussée (sauf devant les boutiques du jeu, qui ont déjà leur enseigne)
    for (let t = 45; t < f.len - 45; t += 80) {
      const [px, pz] = at(t, 0);
      if (doors.some((d) => Math.hypot(d.dx - px, d.dy - pz) < 75)) continue;
      if (rnd() < 0.25) continue; // quelques porches d'immeuble restent nus
      const front = FRONTS[Math.floor(rnd() * FRONTS.length)];
      const [x, z] = at(t, 0.5);
      piece(scene, BOX, front, x, 17, z, 58, 30, 1, 0, ry);
      const [gx, gz] = at(t, 1.1);
      piece(scene, BOX, M.vitrine, gx, 14, gz, 46, 18, 0.4, 0, ry);
      if (rnd() < 0.45) {
        // store banne incliné vers la rue
        const awn = AWNINGS[Math.floor(rnd() * AWNINGS.length)];
        const [ax, az] = at(t, 6);
        const tilt = 0.38;
        const me = new T.Mesh(BOX, awn);
        me.position.set(ax, 32.5, az);
        me.scale.set(58, 1, 12);
        // incliner autour de l'axe de la façade : le bord côté rue descend
        me.rotation.set(0, ry, 0);
        me.rotateX(tilt * zToStreet);
        me.castShadow = true;
        scene.add(me);
      }
    }
  }
}

export { buildHaussmannFacades };
