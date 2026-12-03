// Modèles 3D dynamiques (voitures, piétons, effets) et synchro avec l'état du jeu.
import * as T from 'three';
import { M, S, player } from '../../core/state.js';
import { PI, hyp, shade } from '../../core/utils.js';
import { nearDoor } from '../../entities/player.js';
import { shopRings } from './city3d.js';
import { camLook, ctex, scene } from './engine.js';
import { InstancePool, UNIT_BOX, UNIT_CYL, UNIT_SPHERE, color } from './instancing.js';
import { flocks } from '../../systems/pigeons.js';
import { RADIUS } from '../../systems/petanque.js';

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
};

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
function scooterParts(c, col, parts, add) {
  const L = c.m.l,
    W = c.m.w;
  add('box', col, -L * 0.08, 7, 0, L * 0.6, 5, W * 0.75); // carénage
  add('box', col, L * 0.3, 10, 0, 2.2, 12, W * 0.85); // tablier avant
  add('box', '#2b2b2b', -L * 0.16, 10.5, 0, L * 0.36, 2, W * 0.6); // selle
  add('box', '#26282c', L * 0.33, 17, 0, 1.2, 1.2, W * 1.5); // guidon
  add('light', '#fff6c2', L * 0.37, 13, 0, 0.8, 2, 3);
  for (const x of [-L * 0.34, L * 0.36]) {
    add('cyl', '#151515', x, 3.4, 0, 3.4, 2.2, 3.4, PI / 2);
    add('cyl', '#b9bec6', x, 3.4, 0, 1.8, 2.4, 1.8, PI / 2);
  }
  if (c.driver) {
    const rider = c.player ? { shirt: '#f5f5f5', pants: '#1f2a44', skin: '#f1c9a5' } : c.rider;
    add('box', rider.pants, -L * 0.12, 13.5, 0, 6, 3, 6); // cuisses
    add('box', rider.shirt, -L * 0.14, 20, 0, 5, 9, 9); // buste
    for (const sz of [-1, 1]) add('box', rider.shirt, L * 0.08, 20, sz * 5, 9, 2.4, 2.4, 0, -0.5); // bras vers le guidon
    add('sphere', rider.skin, -L * 0.13, 27.5, 0, 3.4, 3.4, 3.4);
    add('sphere', rider.helmet || '#c0392b', -L * 0.13, 28.6, 0, 4.3, 4, 4.3); // casque
  }
  return parts;
}

function carParts(c, col) {
  const m = c.m,
    L = m.l,
    Wd = m.w,
    van = !!m.crs,
    bh = van ? 17 : m.bh || 8,
    ch = m.cabinH || 6.5, // hauteur des vitres : basse pour les coupés et les hypercars
    base = 3,
    parts = [];
  const add = (pool, col, x, y, z, sx, sy, sz, rx, rz, extra) =>
    parts.push({ pool, color: col && color(col), m: local(x, y, z, sx, sy, sz, rx, rz), ...extra });
  if (m.scooter) return scooterParts(c, col, parts, add);
  add('box', col, 0, base + bh / 2, 0, L, bh, Wd);
  if (van) add('box', '#1c2a38', L / 2 - 2.5, base + bh - 4.5, 0, 4, 8, Wd - 1.5);
  else {
    const rl = L * (m.cabin || 0.46),
      rx = L * ((m.cabinX || 0) - 0.06);
    add('box', '#1c2a38', rx, base + bh + ch / 2, 0, rl + 6, ch, Wd - 2.4);
    add('box', c.wreck ? '#1a1716' : shade(col, -0.12), rx, base + bh + ch + 0.7, 0, rl, 1.6, Wd - 3);
    if (m.cv) add('box', '#3b3b3b', rx, base + bh + ch + 1.7, 0, rl * 0.7, 0.6, Wd - 5);
  }
  // roues : placées à chaque image (braquage, rotation), avec une barre d'enjoliveur pour voir tourner
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const wheel = { x: sx * (L / 2 - 7), z: sz * (Wd / 2 - 0.5), front: sx > 0, side: sz };
      parts.push({ pool: 'cyl', color: color('#151515'), wheel });
      parts.push({ pool: 'box', color: color('#b9bec6'), wheel, hub: true });
    }
  if (!c.wreck) {
    for (const sz of [-1, 1]) {
      add('light', '#fff6c2', L / 2 + 0.3, base + bh - 2.5, sz * (Wd / 2 - 3.5), 1, 2.5, 4);
      add('light', null, -L / 2 - 0.3, base + bh - 2.5, sz * (Wd / 2 - 3.5), 1, 2.5, 4, 0, 0, {
        dyn: 'tail',
      });
    }
    if (m.police && !m.crs) {
      add('box', '#1d3f8f', 0, base + 3, 0, L - 8, 2.2, Wd + 0.4);
      add('box', '#d62828', 0, base + 4.6, 0, L - 8, 0.8, Wd + 0.5);
    }
    if (m.crs || m.poste)
      add('box', m.poste ? '#1d3f8f' : '#ffffff', 0, base + bh * 0.55, 0, L - 4, 1.6, Wd + 0.4);
    if (m.police) {
      const rx = van ? L * 0.25 : -L * 0.06,
        ry = van ? base + bh + 1.2 : base + bh + ch + 2.4;
      add('light', null, rx, ry, -Wd * 0.19, 3, 1.8, Wd * 0.36, 0, 0, { dyn: 'blue' });
      add('light', null, rx, ry, Wd * 0.19, 3, 1.8, Wd * 0.36, 0, 0, { dyn: 'red' });
    }
    if (m.spoiler) {
      add('box', '#111', -L / 2 + 1, base + bh + 5, 0, 2, 1.2, Wd + 1);
      for (const sz of [-1, 1])
        add('box', '#111', -L / 2 + 1.5, base + bh + 2, sz * (Wd / 2 - 3), 1.5, 4, 1.5);
    }
    // détails : pare-chocs, plaques (avec la bande bleue européenne), rétroviseurs
    for (const sx of [-1, 1]) {
      add('box', '#26282c', sx * (L / 2 + 0.4), base + 2, 0, 1.6, 2.6, Wd - 1);
      add('box', '#f2f2f2', sx * (L / 2 + 1.25), base + 3.4, 0, 0.3, 1.8, 6.5);
      add('box', '#1d3f8f', sx * (L / 2 + 1.35), base + 3.4, -2.6, 0.3, 1.8, 1.2);
    }
    if (!van)
      for (const sz of [-1, 1]) add('box', col, L * 0.12, base + bh + 2, sz * (Wd / 2 + 0.8), 2, 1.6, 1.6);
    if (c.tuned) add('neon', '#00ffd0', 0, 0.5, 0, L + 6, 0.3, Wd + 6);
  }
  return parts;
}

// arme en main : pièces [réserve, couleur, x, y, z, sx, sy, sz, rx, rz] autour de la main (x vers l'avant)
const WOOD = '#6b4423',
  STEEL = '#26282c',
  OLIVE = '#3d4a2c';
const HELD = {
  opinel: [
    ['box', '#a87a4a', 3.5, 12, 6.6, 4, 1.4, 1.2],
    ['box', '#c9a227', 5.6, 12, 6.6, 0.5, 1.6, 1.4], // virole
    ['box', '#e0e0e0', 8, 12.2, 6.6, 4.5, 1, 0.4],
  ],
  pistol: [
    ['box', STEEL, 6, 12.8, 6.6, 7, 1.8, 1.5],
    ['box', '#1a1a1a', 3.6, 10.8, 6.6, 1.8, 3.2, 1.3],
  ],
  shotgun: [
    ['box', STEEL, 10, 12.6, 6.6, 15, 1.3, 1.3],
    ['box', WOOD, 11, 11.6, 6.6, 5, 1.4, 1.7], // pompe
    ['box', WOOD, 0.5, 11.8, 6.6, 7, 2.4, 1.6], // crosse
  ],
  frf2: [
    ['box', OLIVE, 11, 12.6, 6.6, 20, 1.2, 1.2],
    ['box', OLIVE, 1, 12, 6.6, 9, 2.6, 1.8],
    ['cyl', '#111', 5, 14.6, 6.6, 1, 7, 1, 0, PI / 2], // lunette
    ['box', STEEL, 17, 10.2, 5.4, 0.5, 4, 0.5, 0.35], // bipied
    ['box', STEEL, 17, 10.2, 7.8, 0.5, 4, 0.5, -0.35],
  ],
  famas: [
    ['box', OLIVE, 5, 12.6, 6.6, 14, 2.8, 1.8],
    ['box', '#222', 6, 15.4, 6.6, 9, 0.9, 0.8], // poignée de transport
    ['box', '#222', 13.5, 12.9, 6.6, 4, 0.8, 0.8], // canon
    ['box', '#222', 1, 10.4, 6.6, 2, 3, 1.2], // chargeur derrière la poignée
  ],
  aa52: [
    ['box', STEEL, 6, 12.6, 6.6, 12, 2.8, 2.2],
    ['box', STEEL, 15.5, 12.8, 6.6, 8, 1, 1],
    ['box', WOOD, -2, 12.2, 6.6, 6, 2.4, 1.6],
    ['box', '#c9a227', 4, 10.6, 8.6, 5, 0.8, 2.6], // bande de cartouches
    ['box', STEEL, 18, 10, 5.4, 0.5, 5, 0.5, 0.35],
    ['box', STEEL, 18, 10, 7.8, 0.5, 5, 0.5, -0.35],
  ],
  lrac: [
    ['cyl', '#4a5a3a', 6, 15, 6.6, 2.6, 24, 2.6, 0, PI / 2],
    ['box', '#222', 4, 12, 6.6, 2, 3.6, 1.6],
    ['box', '#222', 3, 17.8, 5, 3, 1.6, 1], // viseur
  ],
  mortier: [
    ['cyl', '#1d3f8f', 6, 14, 6.6, 2.4, 10, 2.4, 0, PI / 2 - 0.5],
    ['cyl', '#f2f2f2', 6.9, 14.6, 6.6, 2.5, 2, 2.5, 0, PI / 2 - 0.5],
    ['cyl', '#c8102e', 8.6, 15.5, 6.6, 2.5, 2, 2.5, 0, PI / 2 - 0.5],
  ],
  petanque: [['sphere', '#b9bec6', 5, 12, 6.6, 2, 2, 2]],
  grenade: [
    ['sphere', '#3b4a2a', 5, 12, 6.6, 1.8, 2.2, 1.8],
    ['box', '#9a9a9a', 5, 14.4, 6.6, 0.8, 0.8, 0.8],
  ],
};
function pedParts(p, weapon) {
  const parts = [],
    shirtPool = p.stripes ? 'stripe' : 'box',
    shirt = p.stripes ? '#ffffff' : p.shirt;
  const add = (pool, col, x, y, z, sx, sy, sz, rx, rz, extra) =>
    parts.push({ pool, color: color(col), m: local(x, y, z, sx, sy, sz, rx, rz), ...extra });
  // jambes : articulées à la hanche (y = 8), la pièce pend de 4 sous le pivot
  for (const s of [-1, 1]) add('box', p.pants || '#2c3440', 0, -4, 0, 3, 8, 3, 0, 0, { leg: s });
  add(shirtPool, shirt, 0, 12.5, 0, 5, 9, 10);
  add(shirtPool, shirt, 0, 12.5, -6.3, 2.6, 8, 2.6);
  add(shirtPool, shirt, 0, 12.5, 6.3, 2.6, 8, 2.6, 0, 0, { arm: true }); // bras qui frappe (joueur)
  add('sphere', p.skin, 0, 20.5, 0, 3.6, 3.6, 3.6);
  if (p.type === 'crs') {
    add('sphere', '#1b2740', 0, 21.3, 0, 4.6, 4.6, 4.6);
    add('shield', '#aac4dc', 6, 12, 0, 1, 15, 11);
  } else if (p.type === 'cop') {
    add('cyl', '#1a2547', 0, 23.6, 0, 3.9, 2.2, 3.9);
    add('box', '#111', 3.6, 22.8, 0, 3, 0.8, 6);
  } else if (p.hat === 'beret') add('cyl', '#151515', -0.4, 23.6, 0, 4.3, 1.6, 4.3, 0, 0.15);
  else if (p.hairStyle !== 'chauve') add('sphere', p.hair || '#2b1d12', -0.8, 21.4, 0, 3.8, 3.8 * 0.8, 3.8);
  if (p.hairStyle === 'long' && p.type !== 'crs' && p.type !== 'cop')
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
  if (p.baguette || weapon === 'baguette') add('cyl', '#d39b4a', 4, 11, 6.6, 1.1, 18, 1.1, 0, PI / 2);
  for (const g of HELD[weapon] || []) add(...g);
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
function drawCar(c, blink) {
  const col = c.wreck ? '#2b2623' : c.color,
    key = col + (c.tuned ? 't' : '') + (c.m.scooter ? (c.player ? 'p' : c.driver ? 'd' : '') : '');
  if (c.__partsKey !== key) {
    c.__parts = carParts(c, col);
    c.__partsKey = key;
  }
  _q.setFromEuler(_e.set(0, -c.a, 0));
  _base.compose(_p.set(c.x, 0, c.y), _q, _s.set(1, 1, 1));
  // caisse inclinée (roulis, tangage) autour de l'axe des roues ; les roues restent au sol
  _q.setFromEuler(_e.set(c.roll || 0, 0, c.pitch || 0));
  _pivot.compose(_p.set(0, 0, 0), _q, _s.set(1, 1, 1));
  // le scooter se couche autour de ses points de contact au sol, une voiture penche autour de ses essieux
  const pivotY = c.m.scooter ? 0 : AXLE;
  _body
    .makeTranslation(0, pivotY, 0)
    .multiply(_pivot)
    .multiply(_unpivot.makeTranslation(0, -pivotY, 0));
  _bodyBase.multiplyMatrices(_base, _body);
  for (const part of c.__parts) {
    if (part.wheel) {
      POOL[part.pool].push(_world.multiplyMatrices(_base, wheelMatrix(c, part)), part.color);
      continue;
    }
    let col = part.color;
    if (part.dyn === 'tail') col = c.brake ? LIGHTS.tailOn : LIGHTS.tailOff;
    else if (part.dyn === 'blue') col = c.siren && blink ? LIGHTS.blueOn : LIGHTS.blueOff;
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
/** Matrice locale d'une roue (pneu ou barre d'enjoliveur) : braquage pour l'avant, rotation selon la vitesse. */
function wheelMatrix(c, part) {
  const w = part.wheel,
    steer = w.front ? c.wheelSteer || 0 : 0,
    spin = -(c.wheelSpin || 0);
  _e.set(PI / 2, steer, spin, 'YZX');
  _q.setFromEuler(_e);
  if (!part.hub) return _wheel.compose(_p.set(w.x, AXLE, w.z), _q, _s.set(3.6, 3, 3.6));
  // barre d'enjoliveur sur la face extérieure : un rayon qui tourne avec la roue
  _e.set(0, steer, spin, 'YZX');
  _q.setFromEuler(_e);
  _off.set(0, 0, w.side * 1.6).applyQuaternion(_q);
  return _wheel.compose(_p.set(w.x + _off.x, AXLE + _off.y, w.z + _off.z), _q, _s.set(4.6, 1, 0.4));
}

/** Place les pièces d'un piéton (ou du joueur), avec la marche et le coup de poing. */
function drawPed(o, parts, t, moving, down, armSwing = 0) {
  _q.setFromEuler(_e.set(0, -o.a, down ? -PI / 2 : 0));
  const k = o.size || 1;
  _base.compose(_p.set(o.x, down ? 2.6 : 0, o.y), _q, _s.set(k, k, k));
  const sw = moving && !down ? Math.sin(t * 0.35) * 0.6 : 0;
  for (const part of parts) {
    if (part.leg) {
      // pivot de la hanche, puis la jambe
      local(0, 8, part.leg * 2.4, 1, 1, 1, 0, part.leg < 0 ? sw : -sw, _pivot);
      _world.multiplyMatrices(_base, _pivot).multiply(part.m);
    } else if (part.arm && armSwing) {
      _world.multiplyMatrices(_base, local(0, 12.5, 6.3, 2.6, 8, 2.6, 0, armSwing, _pivot));
    } else _world.multiplyMatrices(_base, part.m);
    POOL[part.pool].push(_world, part.color);
  }
}

const EMO = {};
const emoMat = (e) =>
  EMO[e] ||
  (EMO[e] = new T.SpriteMaterial({
    map: ctex(64, 64, (g) => {
      g.font = '48px system-ui';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(e, 32, 36);
    }),
  }));
function mkPts(size, color, add, op) {
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(new Float32Array(800 * 3), 3));
  const pts = new T.Points(
    geo,
    new T.PointsMaterial({
      size,
      color,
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
  bullet: mkPts(4, 0xfff2a0, true, 1),
};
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
  gasPool = [],
  nadePool = [];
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
const PLOOK = {
  type: 'player',
  skin: '#f1c9a5',
  shirt: '#f5f5f5',
  stripes: true,
  hat: 'beret',
  pants: '#1f2a44',
};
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

function sync3D() {
  FR++;
  const blink = Math.floor(S.time / 8) % 2;
  for (const pool of Object.values(POOL)) pool.begin();
  for (const c of S.cars)
    if (Math.abs(c.x - camLook.x) < 1400 && Math.abs(c.y - camLook.z) < 1400) drawCar(c, blink);
  for (const p of S.peds) {
    if (Math.abs(p.x - camLook.x) >= 1100 || Math.abs(p.y - camLook.z) >= 1100) continue;
    if (!p.__parts) p.__parts = pedParts(p);
    const down = p.state === 'dead' || p.state === 'knock';
    drawPed(p, p.__parts, p.t, p.moving, down);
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
    if (player.__partsKey !== player.weapon) {
      player.__parts = pedParts(PLOOK, player.weapon);
      player.__partsKey = player.weapon;
    }
    drawPed(player, player.__parts, player.walk, player.moving, dead, player.swing > 0 ? -1.3 : 0);
  }
  drawPigeons();
  drawBoules();
  for (const pool of Object.values(POOL)) pool.end();
  for (const k of S.pickups) {
    const e = k.kind === 'cash' ? (k.v >= 100 ? '💰' : '💶') : k.kind === 'merguez' ? '🌭' : '📦';
    const g = syncObj(k, e, () => {
      const s = new T.Sprite(emoMat(e));
      s.scale.set(15, 15, 1);
      return s;
    });
    g.position.set(k.x, 9 + Math.sin(k.t * 0.1) * 2.5, k.y);
  }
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
    a[i + 1] = p.type === 'muzzle' ? 12 : 6 + (p.max - p.life) * 0.5;
    a[i + 2] = p.y;
  });
  fillPts(PT.smoke, bk.smoke, (p, a, i) => {
    a[i] = p.x;
    a[i + 1] = 10 + (p.max - p.life) * 0.8;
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
    a[i + 1] = p.type === 'tire' ? 4 + (p.max - p.life) * 0.25 : 14;
    a[i + 2] = p.y;
  });
  fillPts(PT.bullet, S.bullets, (b, a, i) => {
    a[i] = b.x;
    a[i + 1] = 12;
    a[i + 2] = b.y;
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
  const NADE_COL = { boule: '#b9bec6', cochon: '#e67e22', grenade: '#3b4a2a', mortier: '#c0392b' };
  S.nades.forEach((n, i) => {
    const m =
      nadePool[i] ||
      (nadePool[i] = (() => {
        const x = new T.Mesh(new T.SphereGeometry(2.5, 8, 6), new T.MeshLambertMaterial());
        scene.add(x);
        return x;
      })());
    const t = n.t / n.dur;
    m.visible = true;
    m.position.set(n.x0 + (n.x1 - n.x0) * t, 8 + Math.sin(t * PI) * (n.h || 60), n.y0 + (n.y1 - n.y0) * t);
    m.material.color.set(NADE_COL[n.mode === 'cochonnet' ? 'cochon' : n.kind] || '#556');
    m.scale.setScalar(n.kind === 'boule' ? (n.mode === 'cochonnet' ? 0.5 : 0.8) : 1);
    // traînée : lacrymo blanche pour les CRS, fumée pour grenades et fusées, rien pour une boule
    if (n.kind !== 'boule' && Math.random() < 0.5)
      S.parts.push({
        x: m.position.x,
        y: m.position.z,
        vx: 0,
        vy: 0,
        life: 20,
        max: 20,
        size: 4,
        type: n.kind ? 'smoke' : 'gas',
      });
  });
  for (let i = S.nades.length; i < nadePool.length; i++) nadePool[i].visible = false;
  const nd = nearDoor(),
    pu = 1 + 0.15 * Math.sin(S.time * 0.12);
  for (const [s, r] of shopRings) {
    r.scale.set(pu, pu, pu);
    r.material.opacity = s === nd ? 1 : 0.6;
  }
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
