// Voitures, motos et utilitaires : pièces de chaque modèle et placement à chaque image.
import * as T from 'three';
import { S, player } from '../../core/state.js';
import { PI, clamp, shade } from '../../core/utils.js';
import { CAR_LOOKS, SHAPES } from '../../entities/carLooks.js';
import { BODY } from '../../entities/carPhysics.js';
import { lightsOn, signalLit } from '../../entities/vehicles.js';
import { groundY } from '../../world/quais.js';
import { LOOKS } from '../../systems/poi.js';
import { color } from './instancing.js';
import { POOL, local } from './pools.js';
import { PSKIN } from './people3d.js';

// couleurs qui changent pendant le jeu (feux stop, gyrophares)
const LIGHTS = {
  tailOff: color(0x7a1515),
  tailOn: color(0xff2a2a),
  blueOn: color(0x4d8bff),
  blueOff: color(0x1d2f66),
  redOn: color(0xff3030),
  redOff: color(0x5a1010),
  tailNight: color(0xc41c1c), // feux de position la nuit
  headOn: color(0xffd84a), // phares allumés : jaune
  headHi: color(0xfff8dc), // pleins phares
  headOff: color(0x8e9399), // éteints : gris
  sig: color(0xffa21a),
};
/** Clignotants aux quatre coins : allumés seulement quand ils clignotent (rien à dessiner sinon). */
function indicators(add, xf, xr, yf, yr, z, s = 1.3) {
  for (const [x, y] of [
    [xf, yf],
    [xr, yr],
  ])
    for (const sz of [-1, 1])
      add('light', null, x, y, sz * z, s * 0.8, s, s * 1.3, 0, 0, { dyn: sz < 0 ? 'sigL' : 'sigR' });
}

const _p = new T.Vector3(),
  _s = new T.Vector3(),
  _q = new T.Quaternion(),
  _e = new T.Euler(),
  _base = new T.Matrix4(),
  _pivot = new T.Matrix4(),
  _world = new T.Matrix4();

/** Scooter, avec son pilote casqué quand quelqu'un le conduit (+x = l'avant). */
const riderOf = (c) => (c.player ? { skin: PSKIN, ...LOOKS[player.look] } : c.rider);

/** Motos (+x = l'avant) : mobylette, roadster, classique, sportive carénée, ou la Lazareth à quatre roues. */
function motoParts(c, col, parts, add) {
  const L = c.m.l,
    W = c.m.w,
    kind = c.m.moto,
    velo = kind === 'velo',
    moby = kind === 'moby' || velo,
    sport = kind === 'sport',
    r = moby ? 3.2 : 4.2,
    chrome = '#b9bec6';
  for (const x of [-L * 0.36, L * 0.36])
    for (const z of kind === 'quad' ? [-W * 0.32, W * 0.32] : [0]) {
      add('cyl', '#151515', x, r, z, r, moby ? 1.4 : 2.6, r, PI / 2);
      add('cyl', moby ? chrome : '#3a3d42', x, r, z, r * 0.55, moby ? 1.6 : 2.8, r * 0.55, PI / 2);
    }
  if (moby) {
    add('box', col, 0, 8, 0, L * 0.6, 2, 1.6, 0, 0.25); // cadre
    if (velo)
      add('box', '#2b2b2b', L * 0.36, 15, 0, L * 0.16, 4, W * 0.9); // panier
    else add('box', col, -L * 0.05, 6, 0, L * 0.25, 5, W * 0.6); // réservoir sous la selle
    add('box', '#2b2b2b', -L * 0.12, 12, 0, L * 0.3, 1.6, W * 0.6); // selle
    add('box', '#7a7f87', -L * 0.32, 11, 0, L * 0.22, 0.8, W * 0.7); // porte-bagages
  } else {
    add(
      'box',
      kind === 'quad' ? chrome : '#2b2b2b',
      -L * 0.02,
      7.5,
      0,
      L * 0.34,
      7,
      W * (kind === 'quad' ? 0.9 : 0.6),
    ); // moteur
    add('box', col, L * 0.08, 13, 0, L * 0.3, 5, W * 0.72); // réservoir
    add('box', '#1b1b1b', -L * 0.17, 12.8, 0, L * 0.26, 2, W * 0.55); // selle
    add('box', col, -L * 0.34, 14, 0, L * 0.16, 2.5, W * 0.45); // coque arrière
    add('cyl', '#9aa0a6', -L * 0.22, 5, W * 0.42, 1.2, L * 0.36, 1.2, 0, PI / 2); // échappement
    if (kind === 'classic') add('cyl', chrome, -L * 0.22, 5, -W * 0.42, 1.2, L * 0.36, 1.2, 0, PI / 2);
  }
  add('box', chrome, L * 0.3, r + 6, 0, 1.2, 12, W * 0.5, 0, 0.35); // fourche
  add('box', '#26282c', L * 0.27, 17, 0, 1.2, 1.2, W * (moby ? 1.6 : 1.4)); // guidon
  add('light', LAMP, L * 0.39, 14, 0, 1, moby ? 2 : 3, moby ? 2 : 3.4);
  add('light', null, -L * 0.43, 14, 0, 0.6, 1.5, 2.5, 0, 0, { dyn: 'tail' });
  if (!velo) indicators(add, L * 0.38, -L * 0.42, 15.5, 15.5, W * 0.38, 1);
  if (sport) {
    add('box', col, L * 0.3, 14, 0, L * 0.16, 8, W * 0.82, 0, 0.5); // carénage
    add('box', GLASS, L * 0.24, 19, 0, L * 0.06, 4, W * 0.6, 0, 0.7); // bulle
  }
  if (c.driver) {
    const rider = riderOf(c),
      lean = sport || kind === 'quad' ? -0.55 : kind === 'roadster' ? -0.3 : -0.1;
    add('box', rider.pants, -L * 0.12, 15, 0, 6, 3, 6); // cuisses
    add('box', rider.shirt, -L * 0.08, 21, 0, 5, 9, 9, 0, lean); // buste penché
    for (const sz of [-1, 1]) add('box', rider.shirt, L * 0.1, 19.5, sz * 5, 8, 2.4, 2.4, 0, -0.4); // bras vers le guidon
    add('sphere', rider.skin, -L * 0.02 + lean * 5, 27 + lean * 2, 0, 3.4, 3.4, 3.4);
    add(
      'sphere',
      moby ? rider.helmet || '#2b2b2b' : rider.helmet || '#151515',
      -L * 0.02 + lean * 5,
      28 + lean * 2,
      0,
      4.3,
      4,
      4.3,
    );
  }
  return parts;
}
function scooterParts(c, col, parts, add) {
  const L = c.m.l,
    W = c.m.w;
  add('box', col, -L * 0.08, 7, 0, L * 0.6, 5, W * 0.75); // carénage
  add('box', col, L * 0.3, 10, 0, 2.2, 12, W * 0.85); // tablier avant
  add('box', '#2b2b2b', -L * 0.16, 10.5, 0, L * 0.36, 2, W * 0.6); // selle
  add('box', '#26282c', L * 0.33, 17, 0, 1.2, 1.2, W * 1.5); // guidon
  add('light', LAMP, L * 0.37, 13, 0, 0.8, 2, 3);
  indicators(add, L * 0.36, -L * 0.36, 11, 11, W * 0.38, 1);
  for (const x of [-L * 0.34, L * 0.36]) {
    add('cyl', '#151515', x, 3.4, 0, 3.4, 2.2, 3.4, PI / 2);
    add('cyl', '#b9bec6', x, 3.4, 0, 1.8, 2.4, 1.8, PI / 2);
  }
  if (c.driver) {
    const rider = riderOf(c);
    add('box', rider.pants, -L * 0.12, 13.5, 0, 6, 3, 6); // cuisses
    add('box', rider.shirt, -L * 0.14, 20, 0, 5, 9, 9); // buste
    for (const sz of [-1, 1]) add('box', rider.shirt, L * 0.08, 20, sz * 5, 9, 2.4, 2.4, 0, -0.5); // bras vers le guidon
    add('sphere', rider.skin, -L * 0.13, 27.5, 0, 3.4, 3.4, 3.4);
    add('sphere', rider.helmet || '#c0392b', -L * 0.13, 28.6, 0, 4.3, 4, 4.3); // casque
  }
  return parts;
}

const GLASS = '#1c2a38';

function carParts(c, col) {
  const m = c.m,
    L = m.l,
    Wd = m.w,
    base = 3,
    dead = c.wreck,
    parts = [];
  // les phares (couleur LAMP) changent de teinte selon qu'ils sont allumés ou non
  const add = (pool, col, x, y, z, sx, sy, sz, rx, rz, extra) =>
    parts.push({
      pool,
      color: col && color(col),
      m: local(x, y, z, sx, sy, sz, rx, rz),
      ...(col === LAMP ? { dyn: 'head' } : null),
      ...extra,
    });
  if (m.moto) return motoParts(c, col, parts, add);
  if (m.scooter) return scooterParts(c, col, parts, add);
  // vitre inclinée (pare-brise, lunette) : boîte dont la face du dessus va de (x0, y0) à (x1, y1)
  const slope = (x0, y0, x1, y1, w, tint = GLASS, t = 4) => {
    const ang = Math.atan2(y1 - y0, x1 - x0);
    let nx = -Math.sin(ang),
      ny = Math.cos(ang);
    if (ny < 0) [nx, ny] = [-nx, -ny];
    add(
      'box',
      tint,
      (x0 + x1) / 2 - (nx * t) / 2,
      (y0 + y1) / 2 - (ny * t) / 2,
      0,
      Math.hypot(x1 - x0, y1 - y0),
      t,
      w,
      0,
      ang,
    );
  };
  // essieu : roue et enjoliveur de chaque côté (k : taille des roues)
  const axle = (x, k = 1) => {
    for (const sz of [-1, 1]) {
      const wheel = { x, z: sz * (Wd / 2 - 0.5 * k), front: x > 0, side: sz, k };
      parts.push({ pool: 'cyl', color: color('#151515'), wheel });
      parts.push({ pool: 'box', color: color('#b9bec6'), wheel, hub: true });
    }
  };
  // plaques (avec la bande bleue européenne) à l'avant et à l'arrière
  const plates = (y) => {
    for (const sx of [-1, 1]) {
      add('box', '#f2f2f2', sx * (L / 2 + 1.25), y, 0, 0.3, 1.8, 6.5);
      add('box', '#1d3f8f', sx * (L / 2 + 1.35), y, -2.6, 0.3, 1.8, 1.2);
    }
  };
  const tails = (y, h, w, z) => {
    for (const sz of [-1, 1]) add('light', null, -L / 2 - 0.3, y, sz * z, 1, h, w, 0, 0, { dyn: 'tail' });
  };
  const heads = (y, h, w, z) => {
    for (const sz of [-1, 1]) add('light', LAMP, L / 2 + 0.3, y, sz * z, 1, h, w);
  };
  const build = HEAVY[m.body] || carBody;
  const roofY = build({ c, m, L, Wd, base, dead, col, add, slope, axle, plates, tails, heads });
  if (!dead && !m.army && !m.beton) {
    // à l'arrière, au-dessus des feux ; à l'avant, à la hauteur des phares (sur un nez bas de sportive, la
    // hauteur des feux arrière les faisait flotter au-dessus du capot)
    const at = (dyn) => parts.find((p) => p.dyn === dyn)?.m.elements[13],
      ty = at('tail') ?? base + 8;
    indicators(add, L / 2 + 0.4, -L / 2 - 0.5, at('head') ?? ty + 1.6, ty + 1.6, Wd / 2 - 1.2);
  }
  if (!dead && m.police) {
    const van = m.body === 'van',
      rx = van ? L / 2 - L * (m.nose || 0.15) - 5 : -L * 0.06,
      ry = van ? base + m.bh + 1.2 : roofY + 1.6;
    if (m.bac)
      add('light', null, rx, ry - 0.6, -Wd * 0.2, 2.6, 2, 2.6, 0, 0, { dyn: 'blue' }); // gyrophare magnétique
    else {
      add('light', null, rx, ry, -Wd * 0.19, 3, 1.8, Wd * 0.36, 0, 0, { dyn: 'blue' });
      add('light', null, rx, ry, Wd * 0.19, 3, 1.8, Wd * 0.36, 0, 0, { dyn: 'red' });
    }
  }
  if (!dead && c.tuned) add('neon', '#00ffd0', 0, 0.5, 0, L + 6, 0.3, Wd + 6);
  return parts;
}

/** Voiture : silhouette de profil (SHAPES) et signes distinctifs du modèle (CAR_LOOKS). Renvoie la hauteur du toit. */
function carBody(o) {
  const { c, m, L, Wd, base, dead, col, add, slope, axle, plates, tails } = o;
  const look = CAR_LOOKS[c.model] || CAR_LOOKS.clio;
  if (look.custom) return CUSTOM[look.custom](o);
  const P = { ...SHAPES[look.shape], ...look },
    X = (f) => L * (f - 0.5),
    y = (h) => base + h,
    sport = m.tier >= 3,
    dark = shade(col, -0.3),
    plastic = look.plastic || (sport ? dark : '#2a2c30'),
    gw = Wd - 2.4,
    [xwr, xrr, xrf, xwf] = [X(P.wr), X(P.rr), X(P.rf), X(P.wf)],
    cab = P.roof - P.belt;
  // caisse : bas de caisse jusqu'au pare-brise, coffre ou hayon, capot qui plonge vers le nez
  add('box', col, (X(0) + xwf) / 2, y(P.belt / 2), 0, xwf - X(0), P.belt, Wd);
  if (P.tail > P.belt) add('box', col, (X(0) + xwr) / 2, y(P.tail / 2), 0, xwr - X(0), P.tail, Wd - 0.4);
  add('box', col, (xwf + L / 2) / 2, y(P.nose / 2), 0, L / 2 - xwf, P.nose, Wd);
  slope(xwf, y(P.belt), L / 2, y(P.nose), Wd - 0.4, col, P.belt - P.nose + 1.5);
  // habitacle : vitres latérales en trapèze (trois marches entre le pied et le haut des montants), pare-brise, lunette
  const g = P.glass ?? 1,
    xb = xrr + (xwr - xrr) * g, // bas de la partie vitrée de la pente arrière
    gy = P.roof - 0.6 + (Math.max(P.tail, P.belt) - P.roof + 0.6) * g;
  for (let k = 0; k < 3; k++) {
    const t = (k + 0.5) / 3,
      x0 = xb + (xrr - xb) * Math.max(0, (P.belt + (cab * (k + 0.5)) / 3 - gy) / (P.roof - gy)),
      x1 = xwf + (xrf - xwf) * t;
    add('box', GLASS, (x0 + x1) / 2, y(P.belt + (cab * (k + 0.5)) / 3 - 0.3), 0, x1 - x0, cab / 3, gw);
  }
  slope(xrf, y(P.roof - 0.6), xwf, y(P.belt), gw, GLASS, 1.5);
  slope(xrr, y(P.roof - 0.6), xb, y(gy), gw, GLASS, 1.5);
  if (g < 1) {
    // capot moteur ou fastback : pente en carrosserie jusqu'au coffre, comblée par des marches
    slope(xb, y(gy), xwr, y(Math.max(P.tail, P.belt)), Wd - 0.6, col, 1.5);
    for (let k = 1; k <= 3; k++) {
      const h = Math.max(P.tail, P.belt) + ((gy - Math.max(P.tail, P.belt)) * k) / 4;
      add(
        'box',
        col,
        (xwr + xb) / 2 + ((xb - xwr) * (k - 1)) / 6,
        y(h - (gy - P.tail) / 8),
        0,
        ((xb - xwr) * (4 - k)) / 4,
        (gy - P.tail) / 4,
        Wd - 0.8,
      );
    }
  }
  add(
    'box',
    dead ? '#1a1716' : look.roofCol || shade(col, -0.08),
    (xrr + xrf) / 2,
    y(P.roof),
    0,
    xrf - xrr + 0.6,
    1.4,
    Wd - 3,
  );
  add('box', col, xrr + (xrf - xrr) * 0.55, y(P.belt + cab / 2), 0, 1.4, cab, gw + 0.3); // montant central
  add('box', dark, xrr + (xrf - xrr) * 0.55, y(P.belt / 2 + 1), 0, 0.35, P.belt - 3, Wd + 0.1); // portières
  add('box', plastic, 0, base + 1, 0, L - 12, 2, Wd + 0.3); // bas de caisse
  const fa = X(0.83),
    ra = X(0.17);
  axle(fa, sport ? 1.08 : 1);
  axle(ra, sport ? 1.08 : 1);
  for (const sz of [-1, 1]) {
    if (look.flares)
      for (const ax of [fa, ra])
        add(
          'box',
          look.flares === true ? dark : look.flares,
          ax,
          y(P.belt * 0.62),
          sz * (Wd / 2 + 0.25),
          11,
          P.belt * 0.45,
          1,
        );
    if (look.cladding)
      for (const ax of [fa, ra]) add('box', '#1c1d20', ax, y(4.5), sz * (Wd / 2 + 0.2), 12, 4.5, 0.8);
  }
  if (dead) return y(P.roof);
  // pare-chocs, feux, plaques
  for (const sx of [-1, 1]) add('box', plastic, sx * (L / 2 + 0.4), base + 2, 0, 1.6, 3, Wd - 0.6);
  headlights(o, look.heads, y(P.nose - 1.6), xwf);
  grille(o, look.grille, y(P.nose));
  if (look.tailbar)
    add('light', null, -L / 2 - 0.3, y(Math.max(P.tail, P.belt) - 1.5), 0, 0.8, 1, Wd - 3, 0, 0, {
      dyn: 'tail',
    });
  tails(
    y(Math.max(P.tail, P.belt) - 1.8),
    2.2,
    look.shape === 'suv' || look.shape === 'mpv' ? 2.5 : 4,
    Wd / 2 - 3,
  );
  plates(base + 3.4);
  for (const sz of [-1, 1]) {
    add('box', col, xwf - 1, y(P.belt + 1.4), sz * (Wd / 2 + 0.8), 2, 1.6, 1.6); // rétroviseurs
    if (m.rails)
      add('box', '#2b2b2b', (xrr + xrf) / 2, y(P.roof + 1), sz * (Wd / 2 - 2), xrf - xrr, 0.8, 0.8);
    if (sport && look.extra !== 'quad')
      add('cyl', '#9aa0a6', -L / 2 - 0.6, base + 1.6, sz * Wd * 0.22, 1, 2, 1, 0, PI / 2); // échappements
  }
  if (m.police && !m.bac) {
    add('box', '#1d3f8f', 0, base + 3.5, 0, L - 8, 2.2, Wd + 0.4);
    add('box', '#d62828', 0, base + 5.1, 0, L - 8, 0.8, Wd + 0.5);
  }
  if (m.spoiler) {
    add('box', '#111', -L / 2 + 1.5, y(Math.max(P.tail, P.belt) + 3), 0, 2.5, 1, Wd + 1);
    for (const sz of [-1, 1])
      add('box', '#111', -L / 2 + 2, y(Math.max(P.tail, P.belt) + 1.5), sz * (Wd / 2 - 3), 1.5, 3, 1.2);
  }
  if (look.extra) EXTRAS[look.extra]({ ...o, P, X, y, dark, xrr, xrf, xwr, xwf });
  return y(P.roof);
}

const LAMP = '#fff6c2';
/** Phares, sous le bord du capot. */
function headlights({ L, Wd, add }, kind, hy, xwf) {
  for (const sz of [-1, 1]) {
    const z = sz * (Wd / 2 - 3.4);
    if (kind === 'square') add('light', LAMP, L / 2 + 0.3, hy, z, 1, 3, 3.6);
    else if (kind === 'swept') {
      add('light', LAMP, L / 2 + 0.3, hy + 0.4, z, 1, 1.6, 4.4);
      add('light', LAMP, L / 2 - 2.5, hy + 0.9, sz * (Wd / 2 - 0.9), 5, 1.2, 1.2, 0, -0.25); // remonte sur l'aile
    } else if (kind === 'quad')
      for (const dz of [-1.4, 1.4]) add('sphere', LAMP, L / 2 - 0.6, hy + 0.5, z + dz, 1.5, 1.5, 1.5);
    else if (kind === 'frog')
      add('sphere', LAMP, L / 2 - 3.5, hy + 2.4, z, 2.4, 2.1, 2.4); // gros yeux ronds sur le capot
    else add('light', LAMP, L / 2 + 0.3, hy, z, 1, 1.8, Wd * 0.2);
  }
}
/** Calandres : de quoi reconnaître une marque d'un coup d'oeil. */
function grille({ L, Wd, add }, kind, top) {
  const x = L / 2 + 0.25,
    gy = top - 3;
  if (kind === 'none') return;
  if (kind === 'kidney')
    for (const sz of [-1, 1]) {
      add('box', '#c9ccd1', x, gy, sz * 2.3, 0.5, 3.8, 3.4); // double haricot chromé
      add('box', '#111', x + 0.1, gy, sz * 2.3, 0.5, 3, 2.4);
    }
  else if (kind === 'golf') {
    add('box', '#111', x, gy + 0.4, 0, 0.5, 2, Wd * 0.55);
    add('box', '#d10f1f', x + 0.1, gy + 1.6, 0, 0.5, 0.5, Wd * 0.9); // le liseré rouge
  } else if (kind === 'hex') add('box', '#111', x, gy - 0.6, 0, 0.5, 4.6, Wd * 0.5);
  else if (kind === 'horseshoe') {
    add('box', '#c9ccd1', x, gy - 0.4, 0, 0.5, 4.6, 4.2);
    add('box', '#111', x + 0.1, gy - 0.4, 0, 0.5, 3.8, 3.4);
  } else if (kind === 'chevrons')
    for (const dy of [0.2, 1.6])
      for (const sz of [-1, 1]) add('box', '#c9ccd1', x, gy + dy, sz * 1.5, 0.5, 0.6, 3.4, sz * -0.45); // double chevron
  else if (kind === 'chrome') {
    add('box', '#111', x, gy, 0, 0.5, 2.2, Wd * 0.45);
    add('box', '#c9ccd1', x + 0.1, gy + 1.2, 0, 0.5, 0.5, Wd * 0.5);
  } else if (kind === 'mouth')
    add('box', '#111', x, gy - 1.2, 0, 0.5, 2.6, Wd * 0.62); // grande bouche basse
  else if (kind === 'slot') add('box', '#111', x, gy - 0.8, 0, 0.5, 1, Wd * 0.4);
  else add('box', '#15171a', x, gy, 0, 0.5, 2, Wd * 0.45);
}
/* signes distinctifs, modèle par modèle */
const EXTRAS = {
  r5: ({ L, add, y, P, xwf }) => add('box', '#151515', (xwf + L / 2) / 2, y(P.nose + 0.6), -3, 4, 0.6, 3), // prise d'air du capot
  claws: ({ L, Wd, add, base, P }) => {
    for (const sz of [-1, 1])
      for (const k of [0, 1, 2])
        add(
          'light',
          null,
          -L / 2 - 0.3,
          base + P.tail - 3 + k * 0.9,
          sz * (Wd / 2 - 3),
          0.6,
          0.5,
          3.4,
          0,
          0,
          { dyn: 'tail' },
        ); // feux griffes
  },
  gti205: ({ L, Wd, add, base }) => {
    for (const sx of [-1, 1]) add('box', '#d10f1f', sx * (L / 2 + 1.25), base + 2.6, 0, 0.3, 0.4, Wd - 0.6); // filet rouge des boucliers
    add('box', '#d10f1f', 0, base + 2.2, 0, L - 12, 0.4, Wd + 0.4);
  },
  blade: ({ L, Wd, add, base }) => add('box', '#2b2b2b', L / 2 + 0.6, base + 0.8, 0, 2, 0.5, Wd - 1), // lame façon F1
  cpillar: ({ col, add, y, P, xrr, Wd }) =>
    add('box', col, xrr + 2.5, y(P.belt + (P.roof - P.belt) / 2), 0, 5, P.roof - P.belt - 1, Wd - 2.2), // gros montant arrière
  flag: ({ add, y, P, xrr, Wd }) => {
    // drapeau sur chaque flanc, sous la custode
    for (const sz of [-1, 1])
      ['#1d3f8f', '#f2f2f2', '#d10f1f'].forEach((c, i) =>
        add('box', c, xrr + 1 + i * 1.2, y(P.belt - 1.6), sz * (Wd / 2 + 0.05), 1.2, 1.4, 0.3),
      );
  },
  quad: ({ L, Wd, add, base }) => {
    for (const z of [-0.3, -0.2, 0.2, 0.3])
      add('cyl', '#9aa0a6', -L / 2 - 0.6, base + 1.6, z * Wd, 1, 2, 1, 0, PI / 2);
  },
  p911: ({ L, Wd, col, add, y, P }) => {
    for (const sz of [-1, 1]) add('box', col, L / 2 - 6, y(P.nose + 1), sz * (Wd / 2 - 2.6), 10, 2.4, 5); // ailes avant bombées
    add('box', col, -L / 2 + 2, y(P.tail + 0.6), 0, 3, 0.8, Wd - 3); // becquet canard
    add('box', '#151515', -L / 2 + 6, y(P.tail + 0.6), 0, 5, 0.3, Wd - 8); // grille du moteur arrière
  },
  intakes: ({ add, y, P, xrr, Wd }) => {
    for (const sz of [-1, 1])
      add('box', '#111', xrr + 2, y(P.belt * 0.55), sz * (Wd / 2 + 0.1), 7, P.belt * 0.5, 0.6); // prises d'air latérales
  },
  chiron: ({ add, y, P, xrr, Wd, xrf }) => {
    for (const sz of [-1, 1])
      add(
        'box',
        '#151515',
        xrr + 3,
        y(P.belt * 0.55),
        sz * (Wd / 2 + 0.15),
        3,
        P.belt + 1,
        0.5,
        0,
        sz * 0.25,
      ); // le C sur le flanc
    add('box', '#9aa0a6', (xrr + xrf) / 2 - 6, y(P.roof + 1), 0, 14, 1, 1); // arête sur le toit
  },
};
/* voitures hors gabarit */
const CUSTOM = {
  /** 2 CV : caisse étroite et haute, ailes séparées, phares sur l'aile, capot nervuré, toit en toile. */
  deuxcv({ L, Wd, base, dead, col, add, slope, axle, plates, tails }) {
    const w = Wd - 4,
      top = base + 18,
      canvas = dead ? '#1a1716' : '#3b3b3b';
    add('box', col, -2, base + 5, 0, L - 10, 8, w); // caisse
    add('box', col, -L / 2 + 6, base + 10, 0, 8, 8, w); // malle arrière
    slope(-L / 2 + 10, top - 1, -L / 2 + 2, base + 9, w, col, 5); // dos arrondi
    add('box', GLASS, -1, base + 13, 0, 14, 6, w - 0.6);
    slope(6.5, top - 1, 8.5, base + 10, w - 0.6, GLASS, 2); // pare-brise presque droit
    add('box', canvas, -2, top - 0.6, 0, 16, 1.2, w - 0.6); // toit en toile bombé
    add('box', canvas, -2, top + 0.2, 0, 13, 0.8, w - 3);
    // capot étroit et plongeant, nervuré, jusqu'à la petite calandre
    slope(8.5, base + 10, L / 2 - 0.5, base + 6.5, w * 0.72, col, 4);
    for (let k = -1; k <= 1; k++) slope(9, base + 10.3, L / 2 - 1, base + 6.8, 0.4, shade(col, -0.18), 0.3);
    for (const sz of [-1, 1]) {
      add('box', col, L / 2 - 7, base + 5.5, sz * (Wd / 2 - 2), 12, 4, 4); // aile avant
      add('box', col, -L / 2 + 8, base + 5, sz * (Wd / 2 - 2.2), 9, 5, 3.6); // aile arrière (jupe)
      if (!dead) add('sphere', LAMP, L / 2 - 3, base + 9.5, sz * (Wd / 2 - 3.5), 2, 2, 2); // phare sur l'aile
    }
    axle(L / 2 - 7, 0.9);
    axle(-L / 2 + 8, 0.9);
    if (dead) return top;
    add('box', '#9aa0a6', L / 2 + 0.2, base + 5.5, 0, 0.5, 3, w * 0.42); // petite calandre
    for (const dy of [0.2, 1.2])
      for (const sz of [-1, 1])
        add('box', '#e6e6e6', L / 2 + 0.5, base + 5.4 + dy, sz * 1.1, 0.4, 0.4, 2.4, sz * -0.45);
    plates(base + 3);
    tails(base + 7, 1.6, 1.6, w / 2 - 1);
    return top;
  },
};
/* utilitaires et poids lourds (+x = l'avant, +z = le côté droit, celui des portes du bus) */
const HEAVY = {
  /** Char Leclerc : chenilles et galets, caisse basse, tourelle et long canon. */
  tank({ L, Wd, base, dead, col, add, tails }) {
    const dark = shade(col, -0.22);
    for (const sz of [-1, 1]) {
      add('box', '#2a2a26', 0, base + 4, sz * (Wd / 2 - 4), L * 0.96, 8, 8); // chenille
      for (let i = -3; i <= 3; i++)
        add('cyl', '#3a3a34', i * L * 0.13, base + 3.5, sz * (Wd / 2 - 4), 3.4, 8.6, 3.4, PI / 2); // galets
    }
    add('box', col, 0, base + 11, 0, L, 7, Wd - 2); // caisse
    add('box', dark, L / 2 - 6, base + 9, 0, 12, 4, Wd - 4); // glacis avant
    add('box', col, -L * 0.08, base + 18, 0, L * 0.42, 7, Wd * 0.62); // tourelle
    add('box', dark, -L * 0.27, base + 18, 0, L * 0.06, 5, Wd * 0.55); // panier arrière
    add('cyl', dark, L * 0.4, base + 18.5, 0, 1.7, L * 0.66, 1.7, 0, PI / 2); // canon
    add('cyl', '#222', L * 0.73, base + 18.5, 0, 2.3, 4, 2.3, 0, PI / 2); // frein de bouche
    add('cyl', '#222', -L * 0.02, base + 23, Wd * 0.12, 1.4, 3, 1.4); // tourelleau
    if (!dead) tails(base + 11, 1.6, 2, Wd / 2 - 3);
  },
  /** Bloc de béton de barrage (GBA) : base large, haut étroit, bandes rouges et blanches. */
  beton({ L, Wd, col, add }) {
    add('box', col, 0, 2, 0, L, 4, Wd);
    add('box', col, 0, 7, 0, L, 6, Wd * 0.5);
    for (let i = -2; i <= 2; i++)
      add('box', i % 2 ? '#f2f2f2' : '#d63a30', (i * L) / 5, 8, Wd * 0.26, L / 5, 2, 0.3);
  },
  /** Fourgon : capot court, pare-brise incliné, caisse haute (Kangoo, Trafic, Master, fourgon CRS). */
  van({ c, m, L, Wd, base, dead, col, add, slope, axle, plates, tails, heads }) {
    const bh = m.bh,
      nose = L * (m.nose || 0.15),
      front = L / 2 - nose, // pied de la caisse
      hh = bh * 0.5,
      dark = shade(col, -0.3);
    add('box', col, -nose / 2, base + bh / 2, 0, L - nose, bh, Wd);
    add('box', col, L / 2 - nose / 2, base + hh / 2, 0, nose, hh, Wd - 0.4); // capot
    slope(L / 2 - nose * 0.3, base + hh, front, base + bh - 2, Wd - 2);
    add('box', GLASS, front - 6, base + bh - 6, 0, 12, 7, Wd + 0.2); // vitres des portières
    if (m.crs) add('box', GLASS, -nose / 2 - 4, base + bh - 6, 0, L - nose - 22, 6, Wd + 0.2);
    add('box', dark, front - 13, base + bh / 2, 0, 0.35, bh - 2, Wd + 0.1); // porte latérale coulissante
    add('box', dark, -L / 2 - 0.05, base + bh / 2, 0, 0.3, bh - 2, 0.4); // portes arrière
    add('box', GLASS, -L / 2 - 0.1, base + bh - 6, 0, 0.3, 5, Wd - 6);
    axle(L / 2 - 9, m.mass > 2 ? 1.15 : 1);
    axle(-L / 2 + 9, m.mass > 2 ? 1.15 : 1);
    if (dead) return;
    if (m.crs || m.poste)
      add('box', m.poste ? '#1d3f8f' : '#ffffff', 0, base + bh * 0.42, 0, L - 4, 1.6, Wd + 0.4);
    if (m.rack) {
      add('box', '#555', -nose / 2, base + bh + 1.2, 0, L - nose - 6, 0.8, Wd - 2);
      for (const sz of [-1, 1])
        add('box', '#b9bec6', -nose / 2, base + bh + 2.2, sz * 3, L - nose - 12, 0.8, 0.8);
      for (let x = -L / 2 + 10; x < front - 8; x += 7)
        add('box', '#b9bec6', x, base + bh + 2.2, 0, 0.8, 0.8, 6.5);
    }
    heads(base + hh - 1.5, 2.2, 4.5, Wd / 2 - 3.5);
    tails(base + bh * 0.45, 6, 2, Wd / 2 - 1.5);
    add('box', '#15171a', L / 2 + 0.2, base + hh * 0.5, 0, 0.4, hh * 0.45, Wd * 0.5); // calandre
    for (const sx of [-1, 1]) add('box', '#26282c', sx * (L / 2 + 0.5), base + 2, 0, 1.8, 3, Wd);
    plates(base + 3.6);
    for (const sz of [-1, 1]) add('box', '#1b1b1b', front + 1, base + bh - 6, sz * (Wd / 2 + 1.5), 1.5, 4, 2);
  },
  /** Camion porteur : cabine avancée, caisse fourgon plus haute que la cabine. */
  truck(o) {
    const { c, m, L, Wd, base, dead, col, add } = o,
      box = dead ? col : c.color2 || '#f2f2f2',
      len = cab(o),
      cx = -L / 2 + len / 2,
      h = m.bh + 8,
      y0 = base + 6;
    add('box', box, cx, y0 + h / 2, 0, len, h, Wd + 1);
    o.slope(L / 2 - 4, base + 3 + m.bh, L / 2 - 23, y0 + h - 1, Wd - 2, col, 10); // déflecteur au-dessus de la cabine
    o.axle(L / 2 - 12, 1.5);
    o.axle(-L / 2 + 20, 1.5);
    if (dead) return;
    add('box', col, cx, y0 + h * 0.2, 0, len - 2, 3, Wd + 1.2); // bande aux couleurs de la cabine
    for (let i = 1; i < 6; i++)
      add('box', shade(box, -0.15), -L / 2 - 0.15, y0 + (i * h) / 6, 0, 0.3, 0.5, Wd - 2); // rideau
    add('box', '#9aa0a6', cx + 6, base + 4.5, 0, len * 0.45, 1.2, Wd + 0.6); // barres anti-encastrement
    heavyRear(o, base + 5);
  },
  /** Camion benne de chantier : trois essieux, benne ouverte avec ses gravats. */
  tipper(o) {
    const { c, m, L, Wd, base, dead, col, add } = o,
      bin = dead ? col : c.color2 || '#e07b1a',
      len = cab(o),
      cx = -L / 2 + len / 2,
      h = m.bh * 0.55,
      y0 = base + 7;
    add('box', bin, cx, y0 + h / 2, 0, len, h, Wd);
    add('box', '#4f463d', cx, y0 + h - 1.4, 0, len - 3, 3, Wd - 3); // fond de la benne, vu par-dessus
    if (!dead) add('box', '#8a7a66', cx - 3, y0 + h, 0, len * 0.45, 2.4, Wd - 7); // gravats
    for (const x of [cx - len * 0.3, cx, cx + len * 0.3])
      add('box', shade(bin, -0.2), x, y0 + h / 2, 0, 1.2, h, Wd + 0.6);
    o.axle(L / 2 - 12, 1.5);
    o.axle(-L / 2 + 14, 1.5);
    o.axle(-L / 2 + 28, 1.5);
    if (!dead) heavyRear(o, base + 5);
  },
  /** Bus RATP : plancher bas, bandeau vitré, trois portes à droite, girouette. */
  bus({ m, L, Wd, dead, col, add, axle, plates, tails, heads }) {
    const H = m.bh,
      y0 = 2,
      jade = dead ? col : '#00a88f';
    add('box', col, 0, y0 + H / 2, 0, L, H, Wd);
    add('box', jade, 0, y0 + 3.5, 0, L + 0.2, 7, Wd + 0.2); // jupe verte
    add('box', jade, 0, y0 + 14.5, 0, L + 0.2, 1.2, Wd + 0.2);
    add('box', GLASS, -3, y0 + 22, 0, L - 20, 11, Wd + 0.25); // bandeau des fenêtres
    add('box', GLASS, L / 2 + 0.15, y0 + H * 0.56, 0, 0.4, H * 0.66, Wd - 2); // pare-brise
    add('box', GLASS, -L / 2 - 0.15, y0 + H * 0.72, 0, 0.4, H * 0.3, Wd - 5);
    add('box', '#d0d4d8', L * 0.05, y0 + H + 2, 0, 34, 4, Wd - 8); // climatisation sur le toit
    for (const x of [L / 2 - 11, L * 0.04, -L * 0.3]) {
      add('box', '#2b3a44', x, y0 + 13, Wd / 2 + 0.2, 11, 24, 0.4); // portes
      add('box', '#9aa0a6', x, y0 + 13, Wd / 2 + 0.45, 0.4, 24, 0.2);
    }
    axle(L / 2 - 28, 1.5);
    axle(-L / 2 + 38, 1.5);
    if (dead) return;
    add('light', '#ffb000', L / 2 + 0.3, y0 + H - 3, 0, 0.4, 3, Wd * 0.6); // girouette
    heads(y0 + 5, 2.2, 5, Wd / 2 - 4);
    tails(y0 + 9, 8, 2, Wd / 2 - 2);
    for (const sx of [-1, 1]) add('box', '#2a2c30', sx * (L / 2 + 0.4), y0 + 2, 0, 1.4, 3.5, Wd);
    plates(y0 + 4.5);
    for (const sz of [-1, 1]) {
      add('box', '#1b1b1b', L / 2 + 1.5, y0 + H - 4, sz * (Wd / 2 - 1), 3, 6, 1); // rétroviseurs en oreilles de lapin
      add('box', '#1b1b1b', L / 2 + 3, y0 + H - 8, sz * (Wd / 2 - 1), 1.5, 4, 1.4);
    }
  },
};
/** Cabine avancée et châssis des camions ; renvoie la longueur libre derrière la cabine. */
function cab({ m, L, Wd, base, dead, col, add, slope, heads, plates }) {
  const cl = 24,
    h = m.bh,
    y0 = base + 3;
  add('box', '#1e1e1e', -4, base + 3, 0, L - 10, 4, Wd - 8); // châssis
  add('box', col, L / 2 - cl / 2, y0 + h / 2, 0, cl, h, Wd);
  slope(L / 2 + 0.2, y0 + h * 0.5, L / 2 - 3, y0 + h - 3, Wd - 3, GLASS, 2);
  add('box', GLASS, L / 2 - 8, y0 + h * 0.72, 0, 11, h * 0.32, Wd + 0.2); // vitres des portières
  add('box', shade(col, -0.3), L / 2 - 15, y0 + h * 0.45, 0, 0.35, h * 0.8, Wd + 0.1);
  if (!dead) {
    add('box', '#1b1d20', L / 2 + 0.2, y0 + h * 0.27, 0, 0.5, h * 0.3, Wd * 0.6); // calandre
    for (const k of [0.2, 0.32]) add('box', '#9aa0a6', L / 2 + 0.5, y0 + h * k, 0, 0.3, 0.6, Wd * 0.6);
    add('box', col, L / 2 + 1.5, y0 + h - 1, 0, 3, 1, Wd - 2); // pare-soleil
    add('box', '#2a2c30', L / 2 + 0.6, base + 3.5, 0, 2, 4, Wd);
    heads(base + 5, 2.5, 5, Wd / 2 - 4);
    plates(base + 7);
    for (const sz of [-1, 1]) add('box', '#1b1b1b', L / 2 + 1, y0 + h * 0.6, sz * (Wd / 2 + 2), 1.5, 7, 2);
  }
  return L - cl - 1;
}
function heavyRear({ L, Wd, add, tails }, y) {
  add('box', '#2a2c30', -L / 2 - 0.4, y - 1.5, 0, 1.4, 2.5, Wd - 2);
  tails(y, 2.5, 4, Wd / 2 - 3);
}

/** Place les pièces d'une voiture dans les réserves. */
function drawCar(c, blink, night) {
  const col = c.wreck ? '#2b2623' : c.color,
    key =
      col + (c.tuned ? 't' : '') + (c.m.scooter ? (c.player ? 'p' + player.look : c.driver ? 'd' : '') : '');
  if (c.__partsKey !== key) {
    c.__parts = carParts(c, col);
    c.__partsKey = key;
  }
  _q.setFromEuler(_e.set(0, -c.a, 0));
  _base.compose(_p.set(c.x, groundY(c.x, c.y, c.low), c.y), _q, _s.set(1, 1, 1));
  // caisse inclinée (roulis, tangage) autour de l'axe des roues ; les roues restent au sol
  _q.setFromEuler(_e.set(c.roll || 0, 0, (c.pitch || 0) + (c.wheelie || 0)));
  _pivot.compose(_p.set(0, 0, 0), _q, _s.set(1, 1, 1));
  // le scooter se couche autour de ses points de contact au sol, une voiture penche autour de ses essieux ;
  // en wheeling, la moto se cabre autour de sa roue arrière
  const pivotY = c.m.scooter ? 0 : AXLE,
    pivotX = c.wheelie ? -c.m.l * 0.36 : 0;
  _body
    .makeTranslation(pivotX, pivotY, 0)
    .multiply(_pivot)
    .multiply(_unpivot.makeTranslation(-pivotX, -pivotY, 0));
  _bodyBase.multiplyMatrices(_base, _body);
  const sig = signalLit(c) ? c.sig : 0,
    lit = lightsOn(c);
  spinWheels(c);
  for (const part of c.__parts) {
    if (part.wheel) {
      POOL[part.pool].push(_world.multiplyMatrices(_base, wheelMatrix(c, part)), part.color);
      continue;
    }
    let col = part.color;
    if (part.dyn === 'tail')
      col = c.brake ? LIGHTS.tailOn : night && !c.wreck ? LIGHTS.tailNight : LIGHTS.tailOff;
    else if (part.dyn === 'head') col = lit ? (c.beam ? LIGHTS.headHi : LIGHTS.headOn) : LIGHTS.headOff;
    else if (part.dyn === 'sigL' || part.dyn === 'sigR') {
      if (!sig || (sig !== 2 && sig !== (part.dyn === 'sigL' ? -1 : 1))) continue;
      col = LIGHTS.sig;
    } else if (part.dyn === 'blue') col = c.siren && blink ? LIGHTS.blueOn : LIGHTS.blueOff;
    else if (part.dyn === 'red') col = c.siren && !blink ? LIGHTS.redOn : LIGHTS.redOff;
    POOL[part.pool].push(_world.multiplyMatrices(_bodyBase, part.m), col);
  }
}

const AXLE = 3.6,
  _body = new T.Matrix4(),
  _bodyBase = new T.Matrix4(),
  _unpivot = new T.Matrix4(),
  _wheel = new T.Matrix4(),
  _off = new T.Vector3();
/**
 * Rotation affichée des roues, depuis la vitesse et le temps écoulé depuis la dernière image. La barre
 * d'enjoliveur a deux bouts identiques : au-delà d'un quart de tour par image, l'oeil la voit tourner à
 * l'envers ou s'arrêter (effet stroboscopique). On plafonne donc la rotation par image affichée.
 */
function spinWheels(c) {
  const step = (S.time - (c.spinT ?? S.time)) * (c.burn ? 2.5 : c.fwd || 0);
  c.spinT = S.time;
  c.spinShown = ((c.spinShown || 0) + clamp(step / BODY.wheelR, -1.2, 1.2)) % (PI * 2);
}
/** Matrice locale d'une roue (pneu ou barre d'enjoliveur) : braquage pour l'avant, rotation selon la vitesse. */
function wheelMatrix(c, part) {
  const w = part.wheel,
    steer = w.front ? -(c.wheelSteer || 0) : 0, // rotation positive autour de y = vers la gauche de la voiture
    spin = -(c.spinShown || 0);
  _e.set(PI / 2, steer, spin, 'YZX');
  _q.setFromEuler(_e);
  const k = w.k || 1;
  if (!part.hub) return _wheel.compose(_p.set(w.x, AXLE * k, w.z), _q, _s.set(3.6 * k, 3, 3.6 * k));
  // barre d'enjoliveur sur la face extérieure : un rayon qui tourne avec la roue
  _e.set(0, steer, spin, 'YZX');
  _q.setFromEuler(_e);
  _off.set(0, 0, w.side * 1.6).applyQuaternion(_q);
  return _wheel.compose(_p.set(w.x + _off.x, AXLE * k + _off.y, w.z + _off.z), _q, _s.set(4.6 * k, 1, 0.4));
}

export { drawCar };
