// Personnages : joueur, passants, police, manifestants. Pièces de chaque tenue, gestes et arme en main.
import * as T from 'three';
import { player } from '../../core/state.js';
import { PI, clamp } from '../../core/utils.js';
import { feetOf } from '../../entities/jump.js';
import { LOOKS } from '../../systems/poi.js';
import { ctex } from './engine.js';
import { color } from './instancing.js';
import { POOL, local } from './pools.js';
import { GUNS, MAX_ARM, SHOULDER_Y, SHOULDER_Z, partShift, weaponPose } from './weapons.js';

const _p = new T.Vector3(),
  _s = new T.Vector3(),
  _q = new T.Quaternion(),
  _e = new T.Euler(),
  _base = new T.Matrix4(),
  _pivot = new T.Matrix4(),
  _world = new T.Matrix4(),
  WHITE = new T.Color(1, 1, 1);

const PSKIN = '#f1c9a5';
const plook = () => ({ type: 'player', skin: PSKIN, ...LOOKS[player.look] });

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
  h.__up = (h.__up || 0) + ((pose.up || 0) - (h.__up || 0)) * Math.min(1, 0.35 * frameK);
  if (G) return weaponPose(pose.gun, h.__aim, h.__f, n, h.__up);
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
  // quais bas, pont d'un bateau, et saut
  const gy = feetOf(o);
  _base.compose(
    _p.set(o.x, 2.6 * fall + gy - (pose.sit ? 1.5 * k : 0), o.y),
    _q,
    _s.set(k, pose.crouch ? k * 0.68 : k, k),
  );
  const sw = moving && fall < 0.5 ? Math.sin(t * 0.35) * 0.6 : 0,
    sit = pose.sit && fall < 0.5,
    air = pose.air && fall < 0.5,
    act = gesture(h, pose),
    g = fall < 0.5 ? act : null;
  for (const part of parts) {
    const hand = part.arm && g && (part.arm > 0 ? g.right : g.left);
    if (part.leg) {
      // pivot de la hanche, puis la jambe
      local(
        0,
        8,
        part.leg * 2.4,
        1,
        1,
        1,
        0,
        sit ? 1.45 : air ? (part.leg < 0 ? 0.85 : -0.45) : part.leg < 0 ? sw : -sw,
        _pivot,
      );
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
/** À chaque image, avant de placer les personnages. */
function beginPeople() {
  const now = performance.now();
  frameK = lastFrame ? clamp((now - lastFrame) / 16.67, 0, 4) : 1;
  lastFrame = now;
}

export { PSKIN, beginPeople, drawPed, frameK, gunOf, pedParts, plook, signMat };
