// Modèles 3D dynamiques (voitures, piétons, effets) et synchro avec l'état du jeu.
import * as T from 'three';
import { M, S, player } from '../../core/state.js';
import { PI, clamp, hyp, shade } from '../../core/utils.js';
import { BODY } from '../../entities/carPhysics.js';
import { nearDoor } from '../../entities/player.js';
import { ENTRANCES, entranceHalos, waterTex } from './city3d.js';
import { portalOf } from '../../systems/cathedral.js';
import { homeDoorOf } from '../../systems/homes.js';
import { PLANS, locate, spotsOf } from '../../world/homes.js';
import { BOATS, deckY } from '../../systems/boats.js';
import { WATER_Y, groundY } from '../../world/quais.js';
import { camLook, ctex, scene } from './engine.js';
import { BillboardPool, color, InstancePool, UNIT_BOX, UNIT_CYL, UNIT_SPHERE } from './instancing.js';
import { flocks } from '../../systems/pigeons.js';
import { RADIUS } from '../../systems/petanque.js';
import { PROPS } from '../../world/props.js';
import { hideStatic, showStatic } from './staticMerge.js';
import { LOOKS } from '../../systems/poi.js';
import { daylight } from '../../systems/daynight.js';
import { lightsOn, signalLit } from '../../entities/vehicles.js';
import { remotes } from '../../net/client.js';
import { GUNS, MAX_ARM, SHOULDER_Y, SHOULDER_Z, partShift, weaponPose } from './weapons.js';

/* ---------- voitures et piétons : pièces instanciées ---------- */
// Chaque voiture / piéton est une liste de pièces (forme, couleur, transformation locale) calculée une fois ;
// à chaque frame on les place dans les réserves d'instances (un appel GPU par réserve, pas par pièce).
const mStripe = new T.MeshLambertMaterial({
  map: ctex(
    16,
    16,
    (g) => {
      g.fillStyle = '#f5f5f5';
      g.fillRect(0, 0, 16, 16);
      g.fillStyle = '#1d3f8f';
      for (let y = 0; y < 16; y += 5) g.fillRect(0, y, 16, 2);
    },
    true,
  ),
});
const POOL = {
  box: new InstancePool(UNIT_BOX, new T.MeshLambertMaterial(), 8192),
  stripe: new InstancePool(UNIT_BOX, mStripe, 512), // marinières
  cyl: new InstancePool(UNIT_CYL, new T.MeshLambertMaterial(), 2048),
  sphere: new InstancePool(UNIT_SPHERE, new T.MeshLambertMaterial(), 1024),
  light: new InstancePool(UNIT_BOX, new T.MeshBasicMaterial(), 1024, { shadow: false }), // phares, feux, gyrophares
  neon: new InstancePool(
    UNIT_BOX,
    new T.MeshBasicMaterial({ transparent: true, opacity: 0.5, depthWrite: false }),
    64,
    { shadow: false },
  ),
  shield: new InstancePool(UNIT_BOX, new T.MeshLambertMaterial({ transparent: true, opacity: 0.55 }), 64, {
    shadow: false,
  }),
};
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
/** Transformation locale d'une pièce : position, taille, rotations éventuelles autour de x et z. */
function local(x, y, z, sx, sy, sz, rx = 0, rz = 0, out = new T.Matrix4()) {
  _q.setFromEuler(_e.set(rx, 0, rz));
  return out.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
}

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

/**
 * Silhouettes vues de profil. Abscisses en fraction de la longueur, de l'arrière (0) au nez (1) : wr pied de la
 * lunette (ou du capot moteur), rr fin du toit, rf début du toit, wf pied du pare-brise. Hauteurs au-dessus du bas
 * de caisse : belt ligne de caisse, nose haut du nez (le capot descend de belt à nose), tail haut du coffre ou du
 * hayon, roof toit. glass : part vitrée de la pente arrière (le reste est carrosserie : capot moteur, fastback).
 */
const SHAPES = {
  hatch: { wr: 0.05, rr: 0.16, rf: 0.56, wf: 0.71, belt: 10, nose: 7.5, tail: 11, roof: 17.5 },
  sedan: { wr: 0.17, rr: 0.31, rf: 0.6, wf: 0.72, belt: 10, nose: 7.5, tail: 11, roof: 16.5 },
  wagon: { wr: 0.02, rr: 0.05, rf: 0.58, wf: 0.7, belt: 10, nose: 7.5, tail: 15, roof: 16.5 },
  suv: { wr: 0.04, rr: 0.1, rf: 0.58, wf: 0.73, belt: 12.5, nose: 10, tail: 14, roof: 20.5 },
  mpv: { wr: 0.02, rr: 0.05, rf: 0.68, wf: 0.93, belt: 10, nose: 8, tail: 17, roof: 21 },
  coupe: { wr: 0.06, rr: 0.3, rf: 0.56, wf: 0.68, belt: 7, nose: 5.5, tail: 7.5, roof: 13 },
  mid: { wr: 0.05, rr: 0.4, rf: 0.6, wf: 0.77, belt: 7, nose: 4.5, tail: 8, roof: 12.5, glass: 0.2 }, // moteur central
};
/**
 * Allure de chaque modèle : silhouette (et retouches), phares (slim, square, round, frog, quad), calandre,
 * pare-chocs en plastique noir (plastic), toit d'une autre couleur (roofCol), ailes élargies (flares) et détails
 * qui font reconnaître la voiture (extra).
 */
const CAR_LOOKS = {
  clio: { shape: 'hatch', heads: 'slim', grille: 'wide' },
  twingo: {
    shape: 'hatch',
    wr: 0.03,
    rr: 0.1,
    rf: 0.62,
    wf: 0.82,
    belt: 8.5,
    nose: 7.5,
    tail: 11,
    roof: 18.5,
    heads: 'frog',
    grille: 'none',
    plastic: '#8d9399',
  },
  r5: {
    shape: 'hatch',
    wr: 0.04,
    rr: 0.12,
    rf: 0.58,
    wf: 0.73,
    belt: 9.5,
    nose: 8.5,
    tail: 11,
    heads: 'square',
    grille: 'none',
    roofCol: '#151515',
    flares: '#151515',
    extra: 'r5',
  },
  p206: { shape: 'hatch', wr: 0.07, rr: 0.2, rf: 0.56, wf: 0.72, nose: 6, heads: 'swept', grille: 'mouth' },
  p308: { shape: 'hatch', wr: 0.06, rr: 0.18, nose: 7, heads: 'swept', grille: 'wide', extra: 'claws' },
  bac: { shape: 'hatch', wr: 0.06, rr: 0.18, nose: 7, heads: 'swept', grille: 'wide', extra: 'claws' },
  sandero: { shape: 'hatch', roof: 18, heads: 'slim', grille: 'chrome', plastic: '#26282c' },
  espace: { shape: 'mpv', heads: 'slim', grille: 'wide', plastic: '#3b3d40' },
  deuxcv: { custom: 'deuxcv' },
  police: {
    shape: 'suv',
    wr: 0.03,
    rr: 0.08,
    rf: 0.6,
    roof: 20.5,
    heads: 'swept',
    grille: 'wide',
    cladding: true,
  },
  p3008: { shape: 'suv', heads: 'swept', grille: 'wide', cladding: true, roofCol: '#151515', extra: 'claws' },
  c5: { shape: 'sedan', heads: 'slim', grille: 'chevrons' },
  gti205: {
    shape: 'hatch',
    wr: 0.03,
    rr: 0.11,
    rf: 0.57,
    wf: 0.71,
    nose: 8,
    tail: 10.5,
    heads: 'square',
    grille: 'slot',
    plastic: '#151515',
    extra: 'gti205',
  },
  cliors: {
    shape: 'hatch',
    roof: 16.5,
    nose: 6.5,
    heads: 'swept',
    grille: 'mouth',
    flares: true,
    extra: 'blade',
  },
  golfgti: {
    shape: 'hatch',
    wr: 0.03,
    rr: 0.14,
    rf: 0.56,
    tail: 11,
    heads: 'slim',
    grille: 'golf',
    extra: 'cpillar',
  },
  meganers: {
    shape: 'hatch',
    roof: 16.5,
    nose: 6,
    heads: 'swept',
    grille: 'mouth',
    flares: true,
    extra: 'blade',
  },
  a110: { shape: 'coupe', heads: 'quad', grille: 'slot', extra: 'flag' },
  m3: {
    shape: 'sedan',
    wr: 0.15,
    rr: 0.28,
    rf: 0.58,
    wf: 0.7,
    belt: 9,
    nose: 7,
    tail: 10,
    roof: 16,
    heads: 'slim',
    grille: 'kidney',
    flares: true,
    extra: 'quad',
  },
  rs6: { shape: 'wagon', heads: 'slim', grille: 'hex', flares: true, tailbar: true },
  p911: {
    shape: 'coupe',
    wr: 0.02,
    rr: 0.36,
    rf: 0.57,
    wf: 0.68,
    belt: 7.5,
    tail: 8.5,
    roof: 13.5,
    glass: 0.45,
    heads: 'frog',
    grille: 'none',
    tailbar: true,
    extra: 'p911',
  },
  ferrari: { shape: 'mid', heads: 'swept', grille: 'mouth', extra: 'intakes' },
  lambo: {
    shape: 'mid',
    wr: 0.04,
    rr: 0.42,
    rf: 0.6,
    wf: 0.86,
    belt: 6.5,
    nose: 4,
    roof: 11.5,
    glass: 0.15,
    heads: 'swept',
    grille: 'mouth',
    plastic: '#151515',
    extra: 'intakes',
  },
  chiron: {
    shape: 'mid',
    wr: 0.04,
    rr: 0.42,
    belt: 7.5,
    nose: 5,
    tail: 9,
    heads: 'quad',
    grille: 'horseshoe',
    extra: 'chiron',
  },
};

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

function pedParts(p) {
  const parts = [],
    shirtPool = p.stripes ? 'stripe' : 'box',
    shirt = p.stripes ? '#ffffff' : p.shirt;
  const add = (pool, col, x, y, z, sx, sy, sz, rx, rz, extra) =>
    parts.push({ pool, color: color(col), m: local(x, y, z, sx, sy, sz, rx, rz), ...extra });
  // jambes : articulées à la hanche (y = 8), la pièce pend de 4 sous le pivot
  for (const s of [-1, 1]) add('box', p.pants || '#2c3440', 0, -4, 0, 3, 8, 3, 0, 0, { leg: s });
  add(shirtPool, shirt, 0, 12.5, 0, 5, 9, 10);
  for (const s of [-1, 1]) add(shirtPool, shirt, 0, 12.5, s * SHOULDER_Z, 2.6, 8, 2.6, 0, 0, { arm: s });
  parts.skin = color(p.skin);
  add('sphere', p.skin, 0, 20.5, 0, 3.6, 3.6, 3.6);
  if (p.type === 'crs') {
    add('sphere', '#1b2740', 0, 21.3, 0, 4.6, 4.6, 4.6);
    add('shield', '#aac4dc', 6, 12, 0, 1, 15, 11);
  } else if (p.type === 'cop') {
    add('cyl', '#1a2547', 0, 23.6, 0, 3.9, 2.2, 3.9);
    add('box', '#111', 3.6, 22.8, 0, 3, 0.8, 6);
  } else if (p.type === 'mil') {
    add('sphere', '#4f5a33', 0, 21.4, 0, 4.7, 4.4, 4.7); // casque
    add('box', '#3e4530', 0, 13, 0, 5.8, 7, 10.8); // gilet de combat
  } else if (p.type === 'raid') {
    add('sphere', '#111', 0, 21.3, 0, 4.6, 4.6, 4.6); // casque
    add('box', '#1c2a38', 3.6, 21, 0, 1, 2.2, 5.5); // visière
    add('box', '#2b2b2b', 0, 13, 0, 5.6, 7, 10.6); // gilet pare-balles
  } else if (p.hat === 'beret') add('cyl', p.hatColor || '#151515', -0.4, 23.6, 0, 4.3, 1.6, 4.3, 0, 0.15);
  else if (p.hairStyle !== 'chauve') add('sphere', p.hair || '#2b1d12', -0.8, 21.4, 0, 3.8, 3.8 * 0.8, 3.8);
  if (p.hairStyle === 'long' && !['crs', 'cop', 'raid', 'mil'].includes(p.type))
    add('box', p.hair || '#2b1d12', -2.6, 18, 0, 2.6, 8, 7.2); // cheveux longs dans le dos
  // accessoires des passants (+x = devant eux, z = sur le côté)
  const ac = p.accColor;
  if (p.acc === 'sac') add('box', ac, 0, 10, 7.6, 4.5, 5, 1.8);
  else if (p.acc === 'sacados') add('box', ac, -4.2, 14, 0, 3.4, 8, 7);
  else if (p.acc === 'poussette') {
    add('box', ac, 13, 9, 0, 10, 6, 7); // nacelle
    add('box', ac, 9.5, 12.5, 0, 3, 4, 7, 0, 0.5); // capote
    add('box', '#222', 6, 12, 0, 1, 1, 8); // poignée
    for (const [x, z] of [
      [9, -3.6],
      [9, 3.6],
      [17, -3.6],
      [17, 3.6],
    ])
      add('cyl', '#151515', x, 2, z, 2, 1, 2, PI / 2);
  } else if (p.acc === 'chien') {
    add('box', ac, 12, 6, 9, 9, 4, 3.6); // corps
    add('box', ac, 17, 8.5, 9, 4, 4, 3.4); // tête
    add('box', '#151515', 19.2, 8.2, 9, 0.8, 1.2, 1.2); // truffe
    add('box', ac, 7.2, 8.5, 9, 3, 1, 1, 0, 0.7); // queue
    for (const [x, z] of [
      [8.5, 7.6],
      [8.5, 10.4],
      [15.5, 7.6],
      [15.5, 10.4],
    ])
      add('box', ac, x, 2, z, 1.2, 4, 1.2);
  }
  if (p.rod) {
    // canne à pêche, sa ligne dans l'eau
    add('cyl', '#7a4a1f', 17, 22, 5, 0.5, 30, 0.5, 0, -1.05);
    add('box', '#dfe4e8', 30, -1, 5, 0.25, 62, 0.25);
    add('sphere', '#e74c3c', 30, -19, 5, 1.1, 1.1, 1.1);
  }
  if (p.baguette) add('cyl', '#d39b4a', 4, 11, 6.6, 1.1, 18, 1.1, 0, PI / 2);
  if (p.sign) add('cyl', '#6b4a2a', 1, 27, 0, 0.6, 16, 0.6);
  return parts;
}

/** Texture d'un panneau de manif (une par slogan). */
const SIGNM = {};
const signMat = (s) =>
  SIGNM[s] ||
  (SIGNM[s] = new T.SpriteMaterial({
    map: ctex(s.length * 15 + 24, 44, (g, w, h) => {
      g.fillStyle = '#fdfdf6';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#999';
      g.lineWidth = 3;
      g.strokeRect(1, 1, w - 2, h - 2);
      g.fillStyle = '#c0392b';
      g.font = 'bold 24px system-ui';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(s, w / 2, h / 2 + 1);
    }),
  }));

/* pétanque : boules et cochonnet au sol (rayon dans RADIUS) */
const BOULE_COL = { boule: color('#b9bec6'), cochon: color('#e67e22') };
// mobilier effacé du décor fusionné, tenu à jour quand S.propsV change (casse ou réparation)
const hidden = new Set();
let propsSeen = -1;
function syncProps() {
  if (S.propsV === propsSeen) return;
  propsSeen = S.propsV;
  const now = new Set(S.broken);
  for (const p of hidden)
    if (!now.has(p)) {
      showStatic(PROPS.indexOf(p));
      hidden.delete(p);
    }
  for (const p of now)
    if (!hidden.has(p)) {
      hideStatic(PROPS.indexOf(p));
      hidden.add(p);
    }
}

/** Débris du mobilier renversé. */
function drawDebris() {
  for (const d of S.debris) {
    _q.setFromEuler(_e.set(0, -d.a, d.tilt));
    POOL.box.push(
      _world.compose(_p.set(d.x, d.z, d.y), _q, _s.set(d.sx, d.sy, d.sz)),
      (d.c ||= color(d.col)),
    );
  }
}
function drawBoules() {
  for (const b of S.boules) {
    const r = RADIUS[b.kind];
    POOL.sphere.push(local(b.x, r, b.y, r, r, r, 0, 0, _pivot), BOULE_COL[b.kind]);
  }
}

/* pigeons : corps, tête qui picore au sol, ailes qui battent en vol */
const PIGEON = {
  body: [color('#8a8f99'), local(0, 2.4, 0, 2.6, 2, 1.8)],
  head: color('#5f6673'),
  wing: color('#7d838e'),
};
function drawPigeons() {
  for (const f of flocks) {
    if (Math.abs(f.x - camLook.x) > 1000 || Math.abs(f.y - camLook.z) > 1000) {
      if (!f.flying) continue;
    }
    for (const b of f.birds) {
      _q.setFromEuler(_e.set(0, -b.a, 0));
      _base.compose(_p.set(b.x, b.z, b.y), _q, _s.set(1, 1, 1));
      POOL.sphere.push(_world.multiplyMatrices(_base, PIGEON.body[1]), PIGEON.body[0]);
      const peck = !f.flying && Math.sin(b.t * 0.15) > 0.7 ? -1.6 : 0; // coups de bec
      POOL.sphere.push(
        _world.multiplyMatrices(_base, local(2.4, 4 + peck, 0, 1.1, 1.1, 1.1, 0, 0, _pivot)),
        PIGEON.head,
      );
      if (f.flying) {
        const flap = Math.sin(b.t * 0.9) * 0.9;
        for (const s of [-1, 1])
          POOL.box.push(
            _world.multiplyMatrices(_base, local(0, 3, s * 2.4, 2.6, 0.3, 3.6, s * flap, 0, _pivot)),
            PIGEON.wing,
          );
      }
    }
  }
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

/* armes en main (formes et gestes dans weapons.js) */
const gunParts = {};
for (const w in GUNS)
  gunParts[w] = GUNS[w].parts.map(([pool, col, x, y, z, sx, sy, sz, rx, rz, move]) => ({
    pool,
    color: color(col),
    m: local(x, y, z, sx, sy, sz, rx, rz),
    move,
  }));
const _grip = new T.Matrix4(),
  _shift = new T.Matrix4(),
  _from = new T.Vector3(),
  _dir = new T.Vector3(),
  DOWN = new T.Vector3(0, -1, 0),
  FLASH_IN = color('#fffbe0'),
  FLASH_OUT = color('#ffb640'),
  AIM_HAND = [7.9, 15.5, SHOULDER_Z], // bras tendu devant soi, sans arme
  HOLD_AIM = 45; // images pendant lesquelles on garde l'arme épaulée après un tir
/** Fait avancer le geste du personnage (état gardé dans h) et renvoie sa pose, ou null s'il a les bras ballants. */
function gesture(h, pose) {
  const n = pose.n || 0;
  if (h.__gun !== pose.gun || h.__n === undefined) {
    h.__gun = pose.gun;
    h.__n = n;
    h.__f = 999;
  } else if (h.__n !== n) {
    h.__n = n;
    h.__f = 0;
  } else h.__f += frameK;
  const G = GUNS[pose.gun],
    fired = h.__f < HOLD_AIM && (G?.tip || G?.hold === 'sky');
  h.__aim = clamp((h.__aim || 0) + (pose.aim || fired ? 0.2 : -0.1) * frameK, fired ? 0.6 : 0, 1);
  if (G) return weaponPose(pose.gun, h.__aim, h.__f, n);
  return pose.aim ? { right: AIM_HAND, left: null } : null;
}
/** Bras tendu de l'épaule (side : -1 gauche, 1 droite) vers la main : matrice locale dans _pivot, bout du bras dans _p. */
function reach(side, hand, from) {
  if (from) _from.fromArray(from);
  else _from.set(0, SHOULDER_Y, side * SHOULDER_Z);
  _dir.set(hand[0], hand[1], hand[2]).sub(_from);
  const len = clamp(_dir.length(), 5, MAX_ARM);
  _q.setFromUnitVectors(DOWN, _dir.normalize());
  _pivot.compose(_p.copy(_from).addScaledVector(_dir, len / 2), _q, _s.set(2.6, len, 2.6));
  _p.copy(_from).addScaledVector(_dir, len);
}
/** L'arme dans la main droite, avec ses pièces mobiles et la flamme de bouche (_base : le personnage). */
function drawGun(w, g, f) {
  _grip.multiplyMatrices(_base, local(g.right[0], g.right[1], g.right[2], 1, 1, 1, 0, g.tilt, _pivot));
  for (const part of gunParts[w]) {
    const dx = partShift(part.move, f);
    _world.copy(_grip);
    if (dx) _world.multiply(_shift.makeTranslation(dx, 0, 0));
    POOL[part.pool].push(_world.multiply(part.m), part.color);
  }
  if (!g.flash) return;
  const [x, y] = GUNS[w].tip,
    k = 0.5 + g.flash,
    put = (sx, sy, sz, rx, col) =>
      POOL.light.push(
        _world.multiplyMatrices(_grip, local(x + sx / 2, y, 0, sx, sy, sz, rx, 0, _pivot)),
        col,
      );
  const turn = Math.random() * PI;
  put(6 * k, 1 * k, 1 * k, turn, FLASH_IN);
  put(1.2 * k, 4 * k, 0.5 * k, turn, FLASH_OUT);
  put(1.2 * k, 4 * k, 0.5 * k, turn + PI / 2, FLASH_OUT);
}

/**
 * Un personnage. pose : hold, l'objet qui garde l'état de l'animation d'une image à l'autre (o est parfois
 * recréé à chaque image) ; gun, l'arme en main ; aim, il vise ; n, son compteur de tirs et de coups ; flinch,
 * sursaut d'un coup léger (0 à 1) ; crouch, recroquevillé ; sit, assis (sur une chaise de Notre-Dame : les
 * hanches à hauteur d'assise, les jambes vers l'avant).
 */
function drawPed(o, parts, t, moving, down, pose = NO_POSE) {
  const h = pose.hold || o;
  // chute et relevé progressifs, plutôt qu'une bascule d'une image à l'autre ; un corps déjà au sol quand
  // il entre dans la vue y reste
  if (h.__fall === undefined) h.__fall = down ? 1 : 0;
  h.__fall = clamp(h.__fall + (down ? 0.1 : -0.07) * frameK, 0, 1);
  const fall = h.__fall * h.__fall * (3 - 2 * h.__fall),
    flinch = pose.flinch || 0;
  _q.setFromEuler(_e.set(0, -o.a, -(PI / 2) * fall - flinch * 0.35));
  const k = o.size || 1;
  const gy = o.boat ? deckY(o.boat) : groundY(o.x, o.y, o.low); // quais bas, pont d'un bateau
  _base.compose(
    _p.set(o.x, 2.6 * fall + gy - (pose.sit ? 1.5 * k : 0), o.y),
    _q,
    _s.set(k, pose.crouch ? k * 0.68 : k, k),
  );
  const sw = moving && fall < 0.5 ? Math.sin(t * 0.35) * 0.6 : 0,
    sit = pose.sit && fall < 0.5,
    act = gesture(h, pose),
    g = fall < 0.5 ? act : null;
  for (const part of parts) {
    const hand = part.arm && g && (part.arm > 0 ? g.right : g.left);
    if (part.leg) {
      // pivot de la hanche, puis la jambe
      local(0, 8, part.leg * 2.4, 1, 1, 1, 0, sit ? 1.45 : part.leg < 0 ? sw : -sw, _pivot);
      _world.multiplyMatrices(_base, _pivot).multiply(part.m);
    } else if (hand) {
      reach(part.arm, hand, part.arm < 0 ? g.from : null);
      _world.multiplyMatrices(_base, _pivot);
      _shift.makeScale(1.5, 1.5, 1.5).setPosition(_p);
      POOL.sphere.push(_grip.multiplyMatrices(_base, _shift), parts.skin);
    } else _world.multiplyMatrices(_base, part.m);
    // un coup encaissé fait pâlir le personnage un court instant
    POOL[part.pool].push(_world, flinch > 0 ? _flash.copy(part.color).lerp(WHITE, flinch * 0.6) : part.color);
  }
  if (g?.shown) drawGun(pose.gun, g, h.__f);
}
/** Arme d'un passant ou d'un agent : le policier ne sort la sienne que pour viser. */
function gunOf(p) {
  if (p.type === 'mil') return p.rocket ? 'lrac' : 'famas';
  if (p.type === 'raid') return 'hk416';
  return p.type === 'cop' && p.aim ? 'pistol' : undefined;
}
const NO_POSE = {},
  _flash = new T.Color();
let frameK = 1, // images de 60 i/s écoulées depuis la précédente : l'animation ne dépend pas de l'écran
  lastFrame = 0;

// ramassables : un pool de panneaux par emoji
const EMO = {};
const emoPool = (e) =>
  EMO[e] ||
  (EMO[e] = new BillboardPool(
    ctex(64, 64, (g) => {
      g.font = '48px system-ui';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(e, 32, 36);
    }),
    256,
  ));
const _ring = new T.Matrix4(),
  WHITE = new T.Color(1, 1, 1);
// point rond et doux pour toutes les particules (sans texture, un point est un carré)
const DOT = ctex(32, 32, (g) => {
  const r = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.5, 'rgba(255,255,255,.7)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 32, 32);
});
function mkPts(size, color, add, op) {
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(new Float32Array(800 * 3), 3));
  const pts = new T.Points(
    geo,
    new T.PointsMaterial({
      size,
      color,
      map: DOT,
      transparent: true,
      opacity: op,
      depthWrite: false,
      blending: add ? T.AdditiveBlending : T.NormalBlending,
    }),
  );
  pts.frustumCulled = false;
  scene.add(pts);
  return pts;
}
const PT = {
  fire: mkPts(10, 0xff8a2a, true, 0.9),
  smoke: mkPts(17, 0x555555, false, 0.35),
  spark: mkPts(3, 0xffe066, true, 1),
  gas: mkPts(18, 0xe3f0da, false, 0.3),
};
// feux d'artifice : un point par étoile, plus ceux de sa traînée ; couleur et grosseur propres à chaque point
const FW_PTS = 12000;
const fwGeo = new T.BufferGeometry();
for (const [name, size] of [
  ['position', 3],
  ['color', 3],
  ['aSize', 1],
])
  fwGeo.setAttribute(
    name,
    new T.BufferAttribute(new Float32Array(FW_PTS * size), size).setUsage(T.DynamicDrawUsage),
  );
const fwMat = new T.PointsMaterial({
  size: 24,
  map: DOT,
  vertexColors: true,
  transparent: true,
  depthWrite: false,
  blending: T.AdditiveBlending,
  fog: false,
});
fwMat.onBeforeCompile = (s) => {
  s.vertexShader =
    'attribute float aSize;\n' +
    s.vertexShader.replace('gl_PointSize = size;', 'gl_PointSize = size * aSize;');
};
const fwPts = new T.Points(fwGeo, fwMat);
fwPts.frustumCulled = false;
scene.add(fwPts);
const TRAIL_STEP = 2.2; // images entre deux points d'une traînée
function drawFireworks() {
  const { position, color: tint, aSize } = fwGeo.attributes;
  let n = 0;
  const put = (x, y, z, r, g, b, size) => {
    if (n >= FW_PTS) return;
    position.setXYZ(n, x, y, z);
    tint.setXYZ(n, r, g, b);
    aSize.setX(n++, size);
  };
  for (const s of S.fw) {
    const { r, g, b } = s.col;
    if (s.fuse !== undefined) {
      drawShell(s);
      put(s.x, s.z - 5, s.y, 1, 0.8, 0.45, 1.2);
      continue;
    }
    const age = 1 - s.life / s.max,
      hot = Math.max(0, 1 - age * 7); // blanche à la naissance, puis sa couleur
    let k = Math.min(1, (1 - age) * 1.8);
    if (s.glitter && age > 0.4) k *= Math.random() < 0.45 ? 0.25 : 1.2;
    put(s.x, s.z, s.y, (r + (1 - r) * hot) * k, (g + (1 - g) * hot) * k, (b + (1 - b) * hot) * k, s.size);
    const len = s.trail || 0;
    for (let j = 1; j <= len; j++) {
      const back = j * TRAIL_STEP,
        dim = k * 0.6 * (1 - j / (len + 1));
      put(s.x - s.vx * back, s.z - s.vz * back, s.y - s.vy * back, r * dim, g * dim, b * dim, s.size * 0.7);
    }
  }
  fwGeo.setDrawRange(0, n);
  fwPts.visible = n > 0;
  if (!n) return;
  for (const at of [position, tint, aSize]) {
    at.clearUpdateRanges();
    at.addUpdateRange(0, n * at.itemSize);
    at.needsUpdate = true;
  }
}

/* projectiles en vol : les mêmes réserves que le reste, aucun appel de dessin en plus */
const SHOT = {
  red: color('#c8102e'),
  white: color('#f2f2f2'),
  blue: color('#1d3f8f'),
  olive: color('#3b4a2a'),
  dark: color('#26282c'),
  grey: color('#8d9299'),
  tracer: color('#fff0a8'),
  flame: color('#ffb640'),
  glow: color('#fffbe0'),
};
/** Repère d'un projectile dans _base : x vers l'avant, cap a, montée up, et roulis. */
function aimAt(x, y, z, a, up = 0, roll = 0) {
  _q.setFromEuler(_e.set(roll, -a, up, 'YZX'));
  _e.order = 'XYZ';
  _base.compose(_p.set(x, y, z), _q, _s.set(1, 1, 1));
}
const shot = (pool, col, x, y, z, sx, sy, sz, rx = 0, rz = 0) =>
  POOL[pool].push(_world.multiplyMatrices(_base, local(x, y, z, sx, sy, sz, rx, rz, _pivot)), col);
/** Fusée tricolore (feu d'artifice qui monte, mortier), dans le sens de sa course. */
function rocketBody() {
  shot('cyl', SHOT.blue, -3, 0, 0, 1.5, 3, 1.5, 0, PI / 2);
  shot('cyl', SHOT.white, 0, 0, 0, 1.5, 3, 1.5, 0, PI / 2);
  shot('cyl', SHOT.red, 3, 0, 0, 1.5, 3, 1.5, 0, PI / 2);
  shot('sphere', SHOT.red, 4.5, 0, 0, 2.2, 1.4, 1.4);
  shot('light', SHOT.flame, -6, 0, 0, 2 + Math.random() * 3, 1.2, 1.2);
}
function drawShell(s) {
  aimAt(s.x, s.z, s.y, Math.atan2(s.vy, s.vx), Math.atan2(s.vz, hyp(s.vx, s.vy)));
  rocketBody();
}
const SHOT_Y = 13;
function drawBullets() {
  for (const b of S.bullets) {
    aimAt(b.x, b.boom ? SHOT_Y + 2 : SHOT_Y, b.y, Math.atan2(b.vy, b.vx), 0, b.boom ? S.time * 0.3 : 0);
    if (!b.boom) {
      shot('light', SHOT.tracer, -5, 0, 0, 12, 0.6, 0.6);
      continue;
    }
    shot('cyl', SHOT.olive, 0, 0, 0, 1.5, 9, 1.5, 0, PI / 2);
    shot('sphere', SHOT.dark, 4.5, 0, 0, 3.2, 1.5, 1.5); // ogive
    for (const rx of [0, PI / 2]) shot('box', SHOT.grey, -4, 0, 0, 2.4, 6, 0.3, rx); // ailettes
    shot('light', SHOT.glow, -6, 0, 0, 3, 1.4, 1.4);
    shot('light', SHOT.flame, -8, 0, 0, 5 + Math.random() * 4, 0.9, 0.9);
  }
}
function drawNades() {
  for (const n of S.nades) {
    const t = Math.min(1, n.t / n.dur),
      h = n.h || 60,
      dx = n.x1 - n.x0,
      dy = n.y1 - n.y0,
      x = n.x0 + dx * t,
      y = n.y0 + dy * t,
      z = 14 * (1 - t) + 2 + Math.sin(t * PI) * h,
      a = Math.atan2(dy, dx);
    if (n.kind === 'mortier') {
      aimAt(x, z, y, a, Math.atan2(Math.cos(t * PI) * PI * h - 14, hyp(dx, dy)));
      rocketBody();
    } else {
      aimAt(x, z, y, a, -n.t * 0.25); // tourne sur elle-même en vol
      if (n.kind === 'boule') {
        const cochon = n.mode === 'cochonnet',
          r = RADIUS[cochon ? 'cochon' : 'boule'];
        shot('sphere', BOULE_COL[cochon ? 'cochon' : 'boule'], 0, 0, 0, r, r, r);
        continue; // pas de traînée derrière une boule
      }
      if (n.kind === 'grenade') {
        shot('sphere', SHOT.olive, 0, 0, 0, 1.7, 2.1, 1.7);
        shot('cyl', SHOT.grey, 0, 2.3, 0, 0.7, 1.1, 0.7);
      } else shot('cyl', SHOT.grey, 0, 0, 0, 1.4, 4, 1.4);
    }
    if (Math.random() < 0.5 * frameK)
      S.parts.push({
        x,
        y,
        z,
        vx: 0,
        vy: 0,
        life: 20,
        max: 20,
        size: 4,
        type: n.kind ? 'smoke' : 'gas',
      });
  }
}
function fillPts(pts, list, fn) {
  const a = pts.geometry.attributes.position.array;
  let n = 0;
  for (const o of list) {
    if (n >= 800) break;
    fn(o, a, n * 3);
    n++;
  }
  pts.geometry.setDrawRange(0, n);
  pts.geometry.attributes.position.needsUpdate = true;
}
const skidGeo = new T.BufferGeometry();
skidGeo.setAttribute('position', new T.BufferAttribute(new Float32Array(1500 * 3), 3));
const skidLines = new T.LineSegments(
  skidGeo,
  new T.LineBasicMaterial({ color: 0x151515, transparent: true, opacity: 0.5 }),
);
skidLines.frustumCulled = false;
scene.add(skidLines);
const GASGEO = new T.SphereGeometry(1, 14, 10),
  gasPool = [];
const jobBeam = new T.Mesh(
  new T.CylinderGeometry(14, 14, 170, 18, 1, true),
  new T.MeshBasicMaterial({
    color: 0x2ee86b,
    transparent: true,
    opacity: 0.35,
    side: T.DoubleSide,
    depthWrite: false,
  }),
);
jobBeam.visible = false;
scene.add(jobBeam);
const banner = new T.Mesh(
  new T.PlaneGeometry(1, 13),
  new T.MeshLambertMaterial({
    side: T.DoubleSide,
    map: ctex(512, 64, (g, w, h) => {
      g.fillStyle = '#fffdf2';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#c0392b';
      g.lineWidth = 6;
      g.strokeRect(3, 3, w - 6, h - 6);
      g.fillStyle = '#c0392b';
      g.font = 'bold 40px system-ui';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('LA RUE EST À NOUS !', w / 2, h / 2 + 2);
    }),
  }),
);
banner.visible = false;
scene.add(banner);
const PSKIN = '#f1c9a5';
const plook = () => ({ type: 'player', skin: PSKIN, ...LOOKS[player.look] });
const dyn = new Set();
let FR = 0;
function syncObj(o, key, build) {
  let g = o.__g;
  if (!g || g.userData.key !== key || !dyn.has(g)) {
    if (g) {
      scene.remove(g);
      dyn.delete(g);
    }
    g = build();
    g.userData.key = key;
    o.__g = g;
    scene.add(g);
    dyn.add(g);
  }
  g.userData.fr = FR;
  return g;
}

/* bateaux-mouches et péniches : des boîtes dans les pools, comme les voitures (aucun appel de dessin en plus) */
const BOAT_COL = {
  black: color(0x1e1d1c),
  white: color(0xf2f2ee),
  glass: color(0x8fb3c9),
  wood: color(0x6b4a2a),
  cargo: color(0xb89a6a),
  red: color(0xb0302b),
};
function drawBoats() {
  for (const b of BOATS) {
    if (Math.abs(b.x - camLook.x) > 1800 || Math.abs(b.y - camLook.z) > 1800) continue;
    const L = b.len,
      W = b.w,
      y = WATER_Y,
      f = b.dir; // l'avant
    const hc = color(b.hull);
    const put = (pool, dx, dy, dz, sx, sy, sz, col) =>
      POOL[pool].push(local(b.x + dx * f, y + dy, b.y + dz, sx, sy, sz), col);
    put('box', 0, b.deck / 2 - 3, 0, L, b.deck + 6, W, hc); // coque
    put('box', L / 2 - 8, b.deck / 2, 0, 16, b.deck + 2, W * 0.7, hc); // étrave
    if (b.kind === 'peniche') {
      put('box', -L / 2 + 26, b.deck + 10, 0, 40, 20, W - 8, BOAT_COL.white); // timonerie à l'arrière
      put('box', -L / 2 + 26, b.deck + 21, 0, 44, 2, W - 4, BOAT_COL.black);
      put('box', 30, b.deck + 3, 0, 120, 6, W - 12, BOAT_COL.cargo); // cargaison bâchée
      put('cyl', -L / 2 + 10, b.deck + 30, 0, 2, 20, 2, BOAT_COL.red);
    } else {
      put('box', -10, b.deck + 14, 0, L - 60, 28, W - 6, BOAT_COL.glass); // salle vitrée
      put('box', -10, b.deck + 29, 0, L - 56, 3, W - 2, BOAT_COL.white);
      put('box', L / 2 - 24, b.deck + 6, 0, 14, 12, W - 10, BOAT_COL.white);
    }
  }
}

/** Autres joueurs en ligne : mêmes pièces que les voitures et les piétons, donc aucun appel de dessin en plus. */
function drawRemotes(blink) {
  for (const r of remotes.values()) {
    const s = r.view;
    if (!s || Math.abs(s.x - camLook.x) >= 1400 || Math.abs(s.y - camLook.z) >= 1400) continue;
    if (r.car) {
      drawCar(r.car, blink);
      continue;
    }
    r.__parts ||= pedParts(r.look);
    drawPed(s, r.__parts, r.walk, s.moving, s.dead, {
      hold: r,
      gun: s.weapon,
      n: s.act,
      flinch: (r.hitT || 0) / 14,
    });
  }
}

function sync3D() {
  FR++;
  const now = performance.now();
  frameK = lastFrame ? clamp((now - lastFrame) / 16.67, 0, 4) : 1;
  lastFrame = now;
  const blink = Math.floor(S.time / 8) % 2,
    night = daylight(S.clock).day < 0.45;
  for (const pool of Object.values(POOL)) pool.begin();
  drawBoats();
  for (const c of S.cars)
    if (Math.abs(c.x - camLook.x) < 1400 && Math.abs(c.y - camLook.z) < 1400) drawCar(c, blink, night);
  for (const p of S.peds) {
    if (Math.abs(p.x - camLook.x) >= 1100 || Math.abs(p.y - camLook.z) >= 1100) continue;
    if (!p.__parts) p.__parts = pedParts(p);
    const down = p.state === 'dead' || p.state === 'knock';
    drawPed(p, p.__parts, p.t, p.moving, down, {
      gun: gunOf(p),
      aim: p.aim,
      flinch: p.flinch > 0 ? Math.min(1, p.flinch / 14) : 0,
      crouch: p.state === 'cower',
      sit: p.state === 'sit',
    });
    if (p.sign && p.state === 'march') {
      // panneau de manif : sprite à part (texte différent pour chacun)
      const holder = p.__signHolder || (p.__signHolder = {});
      const sp = syncObj(holder, p.sign, () => {
        const s = new T.Sprite(signMat(p.sign));
        s.scale.set(p.sign.length * 3.4 + 8, 10, 1);
        return s;
      });
      sp.position.set(p.x, 38, p.y);
    }
  }
  if (!player.car) {
    const dead = S.over && S.over.type === 'dead';
    if (player.__partsKey !== player.look) {
      player.__parts = pedParts(plook());
      player.__partsKey = player.look;
    }
    drawPed(player, player.__parts, player.walk, player.moving, dead, {
      gun: player.weapon,
      aim: player.cmd.aiming,
      n: player.actN,
      flinch: S.hurtT > 0 ? Math.min(1, S.hurtT / 20) : 0,
    });
  }
  drawRemotes(blink);
  drawPigeons();
  drawBoules();
  drawFireworks();
  drawBullets();
  drawNades();
  drawDebris();
  syncProps();
  for (const pool of Object.values(POOL)) pool.end();
  for (const p of Object.values(EMO)) p.begin();
  for (const k of S.pickups) {
    const e = k.kind === 'cash' ? (k.v >= 100 ? '💰' : '💶') : k.kind === 'merguez' ? '🌭' : '📦';
    emoPool(e).put(k.x, 9 + Math.sin(k.t * 0.1) * 2.5, k.y, 15);
  }
  for (const p of Object.values(EMO)) p.end();
  for (const g of dyn)
    if (g.userData.fr !== FR) {
      scene.remove(g);
      dyn.delete(g);
    }
  const bk = { fire: [], smoke: [], spark: [], gas: [], tire: [] };
  for (const p of S.parts) {
    const b = bk[p.type === 'muzzle' ? 'fire' : p.type];
    if (b) b.push(p);
  }
  fillPts(PT.fire, bk.fire, (p, a, i) => {
    a[i] = p.x;
    a[i + 1] = p.type === 'muzzle' ? SHOT_Y + 1 : (p.z ?? 6) + (p.max - p.life) * 0.5;
    a[i + 2] = p.y;
  });
  fillPts(PT.smoke, bk.smoke, (p, a, i) => {
    a[i] = p.x;
    a[i + 1] = (p.z ?? 10) + (p.max - p.life) * (p.z === undefined ? 0.8 : 0.3);
    a[i + 2] = p.y;
  });
  fillPts(PT.spark, bk.spark, (p, a, i) => {
    a[i] = p.x;
    a[i + 1] = 7;
    a[i + 2] = p.y;
  });
  // gaz lacrymogène et fumée de pneus partagent la même réserve de points (même teinte claire)
  fillPts(PT.gas, bk.gas.concat(bk.tire), (p, a, i) => {
    a[i] = p.x;
    a[i + 1] = p.type === 'tire' ? 4 + (p.max - p.life) * 0.25 : (p.z ?? 14);
    a[i + 2] = p.y;
  });
  {
    const a = skidGeo.attributes.position.array,
      n = Math.min(S.skids.length, 750);
    for (let i = 0; i < n; i++) {
      const s = S.skids[S.skids.length - n + i],
        j = i * 6;
      a[j] = s[0];
      a[j + 1] = 0.5;
      a[j + 2] = s[1];
      a[j + 3] = s[2];
      a[j + 4] = 0.5;
      a[j + 5] = s[3];
    }
    skidGeo.setDrawRange(0, n * 2);
    skidGeo.attributes.position.needsUpdate = true;
  }
  S.gas.forEach((g, i) => {
    const m =
      gasPool[i] ||
      (gasPool[i] = (() => {
        const x = new T.Mesh(
          GASGEO,
          new T.MeshBasicMaterial({ color: 0xe3f0da, transparent: true, depthWrite: false }),
        );
        scene.add(x);
        return x;
      })());
    m.visible = true;
    m.position.set(g.x, 6, g.y);
    m.scale.set(g.r, g.r * 0.5, g.r);
    m.material.opacity = Math.min(1, g.life / 120) * 0.4;
  });
  for (let i = S.gas.length; i < gasPool.length; i++) gasPool[i].visible = false;
  // l'entrée devant laquelle on se tient : boutique ou métro, sinon le portail de Notre-Dame ('in' ou 'out')
  const hd = !player.car && homeDoorOf(player),
    nd =
      nearDoor(player) ||
      portalOf(player) ||
      (hd ? (hd.type === 'enter' ? 'home:' : hd.type + ':') + hd.kind : null),
    pu = 1 + 0.15 * Math.sin(S.time * 0.12);
  waterTex.offset.x = S.time * 0.0009; // la Seine coule vers l'ouest
  waterTex.offset.y = Math.sin(S.time * 0.004) * 0.02;
  entranceHalos.near.begin();
  entranceHalos.far.begin();
  for (const e of ENTRANCES)
    (e.door === nd ? entranceHalos.near : entranceHalos.far).push(
      _ring.makeScale(pu, 1, pu).setPosition(e.x, (e.h || 0) + 0.8, e.y),
      WHITE,
    );
  // chez soi : meubles, porte palière, ascenseur ; au parking : ascenseur et porte piétonne
  const L = locate(player.x, player.y);
  if (L) {
    const p = PLANS[L.kind],
      g = p.garage,
      list =
        L.part === 'flat'
          ? [
              ...spotsOf(L).map((s) => [s.dx, s.dy, s]),
              [L.ox + p.door.u, L.oy + p.door.v, 'leave:' + L.kind],
              [L.ox + p.lift.u, L.oy + p.lift.v, 'down:' + L.kind],
            ]
          : [
              [L.ox + g.lift.u, L.oy + g.lift.v, 'up:' + L.kind],
              [L.ox + g.gateFoot.u, L.oy + g.gateFoot.v, 'gate:' + L.kind],
            ];
    for (const [x, y, key] of list)
      (key === nd ? entranceHalos.near : entranceHalos.far).push(
        _ring.makeScale(pu, 1, pu).setPosition(x, 0.8, y),
        WHITE,
      );
  }
  entranceHalos.near.end();
  entranceHalos.far.end();
  if (S.job) {
    jobBeam.visible = true;
    jobBeam.position.set(S.job.x, 85, S.job.y);
    jobBeam.rotation.y += 0.02;
  } else jobBeam.visible = false;
  const ms = S.peds.filter((p) => p.type === 'manif' && p.state === 'march'),
    f0 = ms.find((p) => p.slot === 0),
    f4 = ms.find((p) => p.slot === 4);
  if (f0 && f4) {
    const dx = f4.x - f0.x,
      dz = f4.y - f0.y;
    banner.visible = true;
    banner.position.set((f0.x + f4.x) / 2 + (M.dir > 0 ? 7 : -7), 24, (f0.y + f4.y) / 2);
    banner.rotation.set(0, -Math.atan2(dz, dx), 0);
    banner.scale.x = hyp(dx, dz) + 10;
  } else banner.visible = false;
}

export { sync3D };
