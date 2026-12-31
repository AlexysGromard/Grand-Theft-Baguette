// Personnages : joueur, passants, police, manifestants. Fait le lien entre leur état dans la simulation et ce
// qu'on dessine : le corps (motion.js, crowd.js), l'arme en main, les boucliers et les pancartes.
import * as T from 'three';
import { S, player } from '../../core/state.js';
import { PI, clamp } from '../../core/utils.js';
import { feetOf } from '../../entities/jump.js';
import { LOOKS } from '../../systems/poi.js';
import { addPerson, beginCrowd, endCrowd, theRig } from './crowd.js';
import { ctex, scene } from './engine.js';
import { carry, holdWeapon, makeHands, reachOut, steer, touch, weaponAt } from './hands.js';
import { UNIT_BOX, color } from './instancing.js';
import { lit, patchShader } from './materials.js';
import { animate, makeBody, makeSettled, ride, settle } from './motion.js';
import { dress } from './outfits.js';
import { POOL, local } from './pools.js';
import { axis, qmul, turn } from './rig.js';
import { GUNS, partShift } from './weapons.js';

const vested = (pl) => !!pl.vest && pl.armor > 0;
const plook = () => ({ type: 'player', skin: '#f1c9a5', ...LOOKS[player.look], vest: vested(player) });
/** Change avec l'apparence : le personnage se rhabille. */
const plookKey = () => (vested(player) ? player.look + '+vest' : player.look);
/**
 * Tenue d'un autre joueur, d'après ce que le serveur dit de lui (s) : ses habits et son gilet, avec le béret de la
 * couleur de son nom. Gardée pour ne pas le rhabiller à chaque image.
 */
function remoteOutfit(r, s) {
  const key = `${s.outfit}${s.vest ? '+vest' : ''}`;
  r.worn ||= new Map();
  if (!r.worn.has(key)) {
    const o = LOOKS[s.outfit],
      habits = o && { shirt: o.shirt, stripes: o.stripes, pants: o.pants };
    r.worn.set(key, { ...r.look, ...habits, vest: s.vest });
  }
  return { look: r.worn.get(key), key };
}

const _p = new T.Vector3(),
  _s = new T.Vector3(),
  _q = new T.Quaternion(),
  _root = new T.Matrix4(),
  _world = new T.Matrix4(),
  _pivot = new T.Matrix4(),
  _grip = new T.Matrix4(),
  _shift = new T.Matrix4(),
  at = { q: new Float32Array(4), p: [0, 0, 0], k: 1 };

/* ----- pancartes et boucliers : une seule réserve chacun, l'image de chaque pièce dans une planche */

/** Réserve d'instances d'une même forme, avec le numéro de l'image de chacune dans une planche cols x rows. */
function sheetPool(geometry, material, max, [cols, rows], shadow) {
  const mesh = new T.InstancedMesh(geometry, material, max),
    slot = new T.InstancedBufferAttribute(new Float32Array(max), 1);
  geometry.setAttribute('aSlot', slot);
  patchShader(material, `sheet ${cols} ${rows}`, (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aSlot;')
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
vMapUv = (vMapUv + vec2(mod(aSlot, ${cols}.0), floor(aSlot / ${cols}.0))) / vec2(${cols}.0, ${rows}.0);`,
      );
  });
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  scene.add(mesh);
  let n = 0;
  return {
    begin: () => (n = 0),
    push(matrix, i) {
      if (n >= max) return;
      slot.setX(n, i);
      mesh.setMatrixAt(n++, matrix);
    },
    end() {
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = slot.needsUpdate = n > 0;
    },
  };
}

// pancartes : un carton peint à la main par slogan, dessiné la première fois qu'on le voit
const CELL = [256, 192],
  SHEET = [4, 4],
  BOARDS = ['#f4f0e4', '#d9b98a', '#f3e27a', '#f4f0e4'],
  PAINTS = ['#b3261e', '#1b1b1b', '#1d3f8f', '#7a1f6b'];
let ink = null;
const signTex = ctex(CELL[0] * SHEET[0], CELL[1] * SHEET[1], (g, w, h) => {
  ink = g;
  g.fillStyle = '#f4f0e4';
  g.fillRect(0, 0, w, h);
});
const slogans = [];
/** Case de la planche où est peint ce slogan ; au-delà de seize, les plus anciens laissent leur place. */
let painted = 0;
function signSlot(text) {
  const known = slogans.indexOf(text);
  if (known >= 0) return known;
  const i = painted++ % (SHEET[0] * SHEET[1]),
    [w, h] = CELL,
    g = ink;
  slogans[i] = text;
  // trois lignes au plus, coupées entre les mots, aussi grandes que possible
  let lines = [],
    size = 84;
  for (; size > 20; size -= 4) {
    g.font = `900 ${size}px "Arial Black", Impact, system-ui`;
    lines = [''];
    for (const word of text.split(' ')) {
      const line = `${lines.at(-1)} ${word}`.trim();
      if (g.measureText(line).width < w - 30) lines[lines.length - 1] = line;
      else lines.push(word);
    }
    if (lines.length * size * 1.02 < h - 24 && lines.every((l) => g.measureText(l).width < w - 24)) break;
  }
  g.save();
  g.translate((i % SHEET[0]) * w, (SHEET[1] - 1 - Math.floor(i / SHEET[0])) * h);
  g.fillStyle = BOARDS[i % BOARDS.length];
  g.fillRect(0, 0, w, h);
  g.fillStyle = PAINTS[(i * 3 + 1) % PAINTS.length];
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  lines.forEach((l, j) => {
    g.save();
    g.translate(w / 2, h / 2 + (j - (lines.length - 1) / 2) * size * 1.02);
    g.rotate((((i * 7 + j * 5) % 5) - 2) * 0.012);
    g.fillText(l, 0, 0);
    g.restore();
  });
  g.restore();
  signTex.needsUpdate = true;
  return i;
}
const boards = sheetPool(UNIT_BOX.clone().rotateY(PI / 2), lit({ map: signTex }), 96, SHEET, true),
  BOARD = local(0.25, 12.6, 0, 0.18, 9.2, 12.4);

// plexiglas : le même panneau cintré sert de bouclier et de visière
const PANEL = new T.CylinderGeometry(1, 1, 1, 14, 1, true, PI / 2 - 1.3, 2.6),
  glassTex = ctex(512, 256, (g) => {
    // bouclier : cadre sombre, poignées en transparence, bandeau
    g.fillStyle = 'rgba(196,212,222,.2)';
    g.fillRect(0, 0, 256, 256);
    g.strokeStyle = 'rgba(18,20,24,.95)';
    g.lineWidth = 14;
    g.strokeRect(5, 5, 246, 246);
    g.fillStyle = 'rgba(18,20,24,.85)';
    g.fillRect(96, 128, 64, 20);
    g.fillStyle = 'rgba(16,24,48,.92)';
    g.fillRect(28, 56, 200, 44);
    g.fillStyle = '#eef1f4';
    g.font = 'bold 40px Arial, Helvetica, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('POLICE', 128, 79, 190);
    // visière : claire, plus sombre sur son bord
    g.fillStyle = 'rgba(150,170,182,.2)';
    g.fillRect(256, 0, 256, 256);
    g.fillStyle = 'rgba(14,16,20,.9)';
    g.fillRect(256, 0, 256, 34);
    g.fillRect(256, 238, 256, 18);
  }),
  glass = sheetPool(
    PANEL,
    lit({ map: glassTex, transparent: true, side: T.DoubleSide, roughness: 0.12 }),
    64,
    [2, 1],
    false,
  ),
  SHIELD = local(3.9, 10.6, -0.7, 1.5, 14.5, 4.3),
  VISOR = local(0.1, 0.55, 0, 1.95, 1.75, 1.55);

/* ----- armes */

const gunParts = {};
for (const w in GUNS)
  gunParts[w] = GUNS[w].parts.map(([pool, col, x, y, z, sx, sy, sz, rx, rz, move]) => ({
    pool,
    color: color(col),
    m: local(x, y, z, sx, sy, sz, rx, rz),
    move,
  }));
const FLASH_IN = color('#fffbe0'),
  FLASH_OUT = color('#ffb640');
/** L'arme dans la main droite, avec ses pièces mobiles et la flamme de bouche. */
function drawGun(w, h) {
  const f = h.shot,
    size = GUNS[w].size || 1;
  _grip.multiplyMatrices(_root, _pivot.compose(_p.fromArray(h.at), _q.fromArray(h.q), _s.setScalar(size)));
  for (const part of gunParts[w]) {
    const dx = partShift(part.move, f);
    _world.copy(_grip);
    if (dx) _world.multiply(_shift.makeTranslation(dx, 0, 0));
    POOL[part.pool].push(_world.multiply(part.m), part.color);
  }
  const { flash } = h.pose;
  if (!flash) return;
  const [x, y] = GUNS[w].tip,
    k = 0.5 + flash,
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
/** Arme d'un passant ou d'un agent : le policier ne sort la sienne que pour viser. */
function gunOf(p) {
  if (p.type === 'mil') return p.rocket ? 'lrac' : 'famas';
  if (p.type === 'raid') return 'hk416';
  // truands des missions : armes longues et battes toujours en main, pistolet sorti pour viser
  if (p.type === 'actor')
    return p.weapon === 'pistol' ? (p.aim ? 'pistol' : undefined) : ACTOR_GUNS[p.weapon];
  return p.type === 'cop' && p.aim ? 'pistol' : undefined;
}
const ACTOR_GUNS = { fists: 'fists', bat: 'bat', shotgun: 'shotgun', rifle: 'famas' };

/* ----- objets des passants */

const _r = new Float32Array(4),
  LAID = new Float32Array(4),
  LEASH = color('#3a2a20'),
  BATON = color('#17181a');
axis(LAID, 0, 0, 0, 1, -PI / 2);
/** Place les os ajoutés : poussette et canne devant soi, chien qui trotte à côté, objet en main. */
function placeProps(rig, b, h, kind, down) {
  const { Q, P } = b.pose,
    n = rig.bones.length,
    slot = (i, x, y, z, q = null) => {
      P.set([x, y, z], (n + i) * 3);
      Q.set(q || [0, 0, 0, 1], (n + i) * 4);
    };
  slot(0, kind === 'stroller' ? -1.4 : -1.6, 0, 0);
  if (kind === 'dog') {
    const swing = b.phase * 2 * PI * 2,
      go = b.walk * 0.55,
      bob = 0.18 * go * Math.sin(swing * 2);
    slot(1, 8.5, bob, 6.2);
    [
      [-2.7, -0.8, 0],
      [-2.7, 0.8, PI],
      [2.7, -0.8, PI],
      [2.7, 0.8, 0],
    ].forEach(([x, z, late], i) => {
      axis(_r, 0, 0, 0, 1, go * Math.sin(swing + late));
      slot(2 + i, 8.5 + x, 4.4 + bob, 6.2 + z, _r);
    });
  }
  if (kind === 'sign') down ? slot(6, 0, -400, 0) : slot(6, ...h.at, h.q);
  if (kind === 'baguette') {
    weaponAt(rig, b, Object.assign(h, { crosse: false }));
    qmul(_r, 0, h.q, 0, LAID, 0);
    slot(6, ...h.at, _r);
  }
}
const _a = new T.Vector3(),
  _b = new T.Vector3(),
  UP = new T.Vector3(0, 1, 0);
/** Tige fine entre deux points du repère du personnage : laisse, matraque. */
function rod(from, to, r, col) {
  _a.fromArray(from);
  _b.fromArray(to).sub(_a);
  const len = _b.length();
  _q.setFromUnitVectors(UP, _b.divideScalar(len));
  _pivot.compose(_a.addScaledVector(_b, len / 2), _q, _s.set(r, len, r));
  POOL.cyl.push(_world.multiplyMatrices(_root, _pivot), col);
}

/* ----- un personnage */

const NO_POSE = {},
  act = {};
/** Tenue de h, refaite si son apparence change (le joueur au vestiaire). */
function wearOf(rig, h, look, key) {
  if (h.__wearKey !== key || !h.__wear) {
    h.__wear = dress(look, rig.parts);
    h.__wearKey = key;
    h.__body = undefined;
  }
  h.__body ??= makeBody(rig, h.__wear.sex, h.__wear.seed);
  h.__hands ??= makeHands();
  return h.__wear;
}
/**
 * Un personnage o, d'apparence look. pose : hold, l'objet qui garde l'état de l'animation d'une image à l'autre
 * (o est parfois recréé à chaque image) ; key, à changer avec l'apparence ; gun, l'arme en main ; aim, il vise ;
 * n, son compteur de tirs et de coups ; flinch, sursaut d'un coup léger (0 à 1) ; crouch, recroquevillé ; sit,
 * assis ; air, en l'air ; push, sens du coup encaissé ; door et pick, compteurs de portes poussées et d'objets
 * ramassés.
 */
function drawPed(o, look, moving, down, pose = NO_POSE) {
  const rig = theRig();
  if (!rig) return;
  const hold = pose.hold || o,
    wear = wearOf(rig, hold, look, pose.key),
    b = hold.__body,
    h = hold.__hands,
    kind = pose.sit || pose.crouch ? null : wear.carry,
    k = wear.size;
  if (kind && !pose.gun) carry(h, kind, b.clock);
  else {
    holdWeapon(h, pose, dt);
    reachOut(h, pose, dt);
  }
  if (pose.crouch) cover(rig, b, h);
  act.moving = moving;
  act.down = down;
  act.sit = pose.sit;
  act.crouch = pose.crouch;
  act.air = pose.air;
  act.flinch = pose.flinch || 0;
  act.push = pose.push;
  act.y = feetOf(o); // quais bas, pont d'un bateau, et saut
  act.size = k;
  act.steady = pose.aim;
  act.idle = kind || pose.gun || wear.glass ? 'idle' : null;
  act.hands = h;
  act.grip = kind || GUNS[pose.gun]?.parts.length ? 1 : 0;
  act.lean = h.lean;
  act.dip = h.dip;
  act.punch = h.punch;
  act.twist = h.twist;
  act.up = h.up;
  animate(rig, b, o, act, dt);
  axis(at.q, 0, 0, 1, 0, -o.a);
  at.p[0] = o.x;
  at.p[1] = act.y;
  at.p[2] = o.y;
  at.k = k;
  _root.compose(_p.fromArray(at.p), _q.fromArray(at.q), _s.setScalar(k));
  if (wear.carry) placeProps(rig, b, h, wear.carry, down || !kind);
  addPerson(wear, b, at, act.flinch);
  const up = b.fall < 0.5;
  if (h.pose?.shown && up) {
    weaponAt(rig, b, h);
    drawGun(pose.gun, h);
  }
  if (wear.glass) drawVisor(rig, b);
  if (kind === 'sign' && up)
    boards.push(
      _world
        .multiplyMatrices(_root, _pivot.compose(_p.fromArray(h.at), _q.fromArray(h.q), _s.setScalar(1)))
        .multiply(BOARD),
      signSlot(look.sign),
    );
  else if (kind === 'dog') rod(palm3(rig, b, 'hand_r'), [11.6, 6.3, 6.2], 0.07, LEASH);
  else if (kind === 'shield' && up) {
    glass.push(_world.multiplyMatrices(_root, SHIELD), 0);
    const [x, y, z] = palm3(rig, b, 'hand_r');
    rod([x + 0.3, y - 0.4, z], [x + 7, y + 1.2, z + 0.3], 0.22, BATON);
  }
}
const palm3 = (rig, b, bone) => b.pose.P.subarray(rig.index[bone] * 3, rig.index[bone] * 3 + 3);
function drawVisor(rig, b) {
  const i = rig.index.head;
  _pivot.compose(_p.fromArray(b.pose.P, i * 3), _q.fromArray(b.pose.Q, i * 4), _s.setScalar(1));
  glass.push(_world.multiplyMatrices(_root, _pivot).multiply(VISOR), 1);
}
/** Mains sur la tête, d'après sa place à l'image précédente : à plat sur le crâne, doigts vers le milieu. */
function cover(rig, b, h) {
  const i = rig.index.head,
    { Q, P } = b.pose;
  for (const [s, side] of [
    ['r', 1],
    ['l', -1],
  ]) {
    const g = h[s];
    turn(g.at, 0, Q, i * 4, -0.45, 1.75, 0.6 * side, P, i * 3);
    axis(_r, 0, 1, 0, 0, 0.55 * side);
    qmul(_r, 0, Q, i * 4, _r, 0);
    axis(g.q, 0, 0, 1, 0, PI - 0.5 * side);
    qmul(g.q, 0, _r, 0, g.q, 0);
    g.w = b.crouch;
    g.out = 1.4;
  }
}

/**
 * Conducteur d'un deux-roues. h : objet qui garde sa pose d'une image à l'autre (l'engin) ; matrix : repère de
 * l'engin dans le monde (x vers l'avant, y vers le haut, z à droite, inclinaison comprise) ; look : apparence
 * ({ skin, shirt, pants, helmet... }) ; seat, voir ride() dans motion.js.
 */
function drawRider(h, matrix, look, seat) {
  const rig = theRig();
  if (!rig) return;
  const wear = wearOf(rig, h, look, look);
  steer(h.__hands, seat.bars);
  ride(rig, h.__body, seat, h.__hands, dt);
  matrix.decompose(_p, _q, _s);
  _q.toArray(at.q);
  _p.toArray(at.p);
  at.k = _s.x;
  addPerson(wear, h.__body, at, 0);
}

/**
 * Un personnage qui monte dans un véhicule ou en descend. h garde l'état de son animation ; look, son apparence, key,
 * à changer avec elle ; o, sa place debout { x, y, a, moving } dans le monde ; car, le repère du véhicule
 * { x, y, alt, a } ; seat, son siège (voir ride) avec z, son décalage ; sit, part assise ; hold : ce que touchent ses
 * mains, { l, r } en [point du repère du véhicule, part] ; astride : côté d'où il enfourche une selle.
 */
function drawBoarding(h, look, key, o, car, seat, sit, hold, astride) {
  const rig = theRig();
  if (!rig) return;
  const wear = wearOf(rig, h, look, key),
    b = h.__body,
    k = wear.size,
    c = Math.cos(car.a),
    n = Math.sin(car.a),
    local = {
      x: ((o.x - car.x) * c + (o.y - car.y) * n) / k,
      y: (feetOf(o) - car.alt) / k,
      z: ((o.y - car.y) * c - (o.x - car.x) * n) / k,
      a: o.a - car.a,
    };
  touch(h.__hands, hold, local, k);
  Object.assign(act, {
    down: false,
    sit: false,
    crouch: false,
    air: false,
    flinch: 0,
    push: null,
    punch: null,
  });
  Object.assign(act, { moving: o.moving, y: feetOf(o), size: k, steady: !o.moving, idle: 'idle', grip: 0 });
  Object.assign(act, { hands: h.__hands, lean: 0.35 * (hold?.lean || 0), twist: 0, dip: 0, up: 0 });
  animate(rig, b, o, act, dt);
  at.k = k;
  let body = b;
  if (sit > 0) {
    const s = (h.__seat ??= { body: makeBody(rig, wear.sex, wear.seed), hands: makeHands() });
    steer(s.hands, seat.bars);
    ride(rig, s.body, seat, s.hands, dt);
    body = settle(rig, (h.__settled ??= makeSettled(rig)), b, local, s.body, seat.z || 0, sit, {
      size: k,
      duck: astride ? 0.15 : 1,
      astride,
    });
    axis(at.q, 0, 0, 1, 0, -car.a);
    at.p = [car.x, car.alt, car.y];
  } else {
    axis(at.q, 0, 0, 1, 0, -o.a);
    at.p = [o.x, act.y, o.y];
  }
  addPerson(wear, body, at, 0);
}
/** Temps de jeu écoulé depuis l'image précédente, en images. */
const elapsed = () => dt;

let frameK = 1, // images de 60 i/s écoulées depuis la précédente : l'effet ne dépend pas de l'écran
  lastFrame = 0,
  dt = 0, // temps écoulé dans la partie : en pause, les personnages se figent avec elle
  lastTime = 0;
/** À chaque image, avant de placer les personnages, puis après. */
function beginPeople() {
  const now = performance.now();
  frameK = lastFrame ? clamp((now - lastFrame) / 16.67, 0, 4) : 1;
  lastFrame = now;
  dt = clamp(S.time - lastTime, 0, 4);
  lastTime = S.time;
  beginCrowd();
  boards.begin();
  glass.begin();
}
function endPeople() {
  endCrowd();
  boards.end();
  glass.end();
}

export {
  beginPeople,
  drawBoarding,
  drawPed,
  drawRider,
  elapsed,
  endPeople,
  frameK,
  gunOf,
  plook,
  plookKey,
  remoteOutfit,
};
