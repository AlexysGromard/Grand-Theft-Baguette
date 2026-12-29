// Synchro de la scène avec l'état du jeu, à chaque image : place voitures et personnages (cars3d.js, people3d.js),
// bateaux, pigeons, projectiles et effets.
import * as T from 'three';
import { M, S, player } from '../../core/state.js';
import { PI, hyp } from '../../core/utils.js';
import { nearDoor } from '../../entities/player.js';
import { ENTRANCES, entranceHalos } from './city3d.js';
import { flowWater } from './water.js';
import { portalOf } from '../../systems/cathedral.js';
import { homeDoorOf } from '../../systems/homes.js';
import { PLANS, locate, spotsOf } from '../../world/homes.js';
import { nadeAt } from '../../systems/ballistics.js';
import { BOATS } from '../../systems/boats.js';
import { WATER_Y } from '../../world/quais.js';
import { camLook, ctex, scene } from './engine.js';
import { lit } from './materials.js';
import { BillboardPool, color } from './instancing.js';
import { flocks } from '../../systems/pigeons.js';
import { RADIUS } from '../../systems/petanque.js';
import { PROPS } from '../../world/props.js';
import { hideStatic, showStatic } from './staticMerge.js';
import { daylight } from '../../systems/daynight.js';
import { remotes } from '../../net/client.js';
import { drawCar } from './cars3d.js';
import { beginPeople, drawPed, frameK, gunOf, pedParts, plook, signMat } from './people3d.js';
import { POOL, local } from './pools.js';

const _p = new T.Vector3(),
  _s = new T.Vector3(),
  _q = new T.Quaternion(),
  _e = new T.Euler(),
  _base = new T.Matrix4(),
  _pivot = new T.Matrix4(),
  _world = new T.Matrix4();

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
function drawBullets() {
  for (const b of S.bullets) {
    const up = Math.atan2(b.vz, hyp(b.vx, b.vy));
    aimAt(b.x, b.boom ? b.z + 2 : b.z, b.y, Math.atan2(b.vy, b.vx), up, b.boom ? S.time * 0.3 : 0);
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
    const { x, y, z } = nadeAt(n),
      to = nadeAt(n, n.t + 1),
      a = Math.atan2(n.y1 - n.y0, n.x1 - n.x0);
    if (n.kind === 'mortier') {
      aimAt(x, z, y, a, Math.atan2(to.z - z, hyp(to.x - x, to.y - y)));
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
  lit({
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
      up: s.up,
      flinch: (r.hitT || 0) / 14,
      air: r.air,
    });
  }
}

function sync3D() {
  FR++;
  beginPeople();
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
      up: player.cmd.up,
      flinch: S.hurtT > 0 ? Math.min(1, S.hurtT / 20) : 0,
      air: player.air,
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
    a[i + 1] = (p.z ?? 6) + (p.type === 'muzzle' ? 0 : (p.max - p.life) * 0.5);
    a[i + 2] = p.y;
  });
  fillPts(PT.smoke, bk.smoke, (p, a, i) => {
    a[i] = p.x;
    a[i + 1] = (p.z ?? 10) + (p.max - p.life) * (p.z === undefined ? 0.8 : 0.3);
    a[i + 2] = p.y;
  });
  fillPts(PT.spark, bk.spark, (p, a, i) => {
    a[i] = p.x;
    a[i + 1] = p.z ?? 7;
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
    m.position.set(g.x, 6 + (g.z || 0), g.y);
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
  flowWater(S.time);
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
