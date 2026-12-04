// Modèles de voitures, physique, collisions, dégâts et trafic.
import { emit } from '../core/events.js';
import { sfxDriver, sfxFor, sfxNear } from '../core/sfx.js';
import { S, cam, nextId, viewR } from '../core/state.js';
import { angDiff, clamp, hyp, PI, pick, rand, ri, rnd, shade } from '../core/utils.js';
import { STEERING, carPhysics, smoothInput, updEngine } from './carPhysics.js';
import { hitPed, makePed, say } from './peds.js';
import { addWanted, hurtPlayer } from './player.js';
import { deploy, updCopCar } from './police.js';
import { toast } from '../game/objectives.js';
import { popText, sparks } from '../systems/effects.js';
import { closestOnSeg, collideCircle, nearestBlock } from '../world/city.js';
import { ANG, DX, DY, LANE, NB, RC, RING } from '../world/layout.js';
import { ETOILE, ETOILE_C, RING_R, RO, circleEntry, exitPoint, ringPos } from '../world/etoile.js';
import { LANES, ringNearest, ringPoint } from '../world/periph.js';
import { roadOpen } from '../world/roads.js';

/* ================= VÉHICULES ================= */
const MODELS = {
  clio: {
    name: 'Renault Clio',
    nick: 'la Clio de ta tante',
    l: 36,
    w: 19,
    acc: 0.17,
    max: 8.6,
    turn: 0.052,
    grip: 0.2,
    sound: 'city',
    colors: ['#c8102e', '#f2f2f2', '#1d3c78', '#7a7f87', '#2b2b2b', '#e3a21a'],
  },
  twingo: {
    name: 'Renault Twingo',
    nick: 'petite mais vaillante',
    l: 31,
    w: 18,
    acc: 0.15,
    max: 7.6,
    turn: 0.06,
    grip: 0.22,
    sound: 'city',
    round: 8,
    colors: ['#3fa7d6', '#f4d35e', '#ee6c4d', '#6ab04c', '#c44569'],
  },
  r5: {
    name: 'Renault 5',
    nick: 'le retour de la légende',
    l: 34,
    w: 19,
    acc: 0.19,
    max: 8.8,
    turn: 0.055,
    grip: 0.21,
    sound: 'sport',
    colors: ['#f2c14e', '#5b8c5a', '#e0e0e0', '#2d6cdf'],
  },
  p206: {
    name: 'Peugeot 206',
    nick: 'avec le spoiler tuning',
    l: 36,
    w: 19,
    acc: 0.17,
    max: 8.8,
    turn: 0.053,
    grip: 0.19,
    sound: 'sport',
    spoiler: true,
    colors: ['#151515', '#c0c0c0', '#0a5bd3', '#b30000'],
  },
  p308: {
    name: 'Peugeot 308',
    nick: 'la caisse du commercial',
    l: 40,
    w: 20,
    acc: 0.18,
    max: 9.4,
    turn: 0.05,
    grip: 0.2,
    sound: 'city',
    colors: ['#5d6670', '#e8e8e8', '#24324a', '#7b1e1e'],
  },
  espace: {
    name: 'Renault Espace',
    nick: 'direction La Baule',
    l: 46,
    w: 23,
    acc: 0.14,
    max: 8,
    turn: 0.042,
    grip: 0.17,
    sound: 'diesel',
    roll: 1.3,
    colors: ['#4a5a3a', '#3b4b6b', '#9a9a9a'],
  },
  deuxcv: {
    name: 'Citroën 2CV',
    nick: 'ça passe… doucement',
    l: 34,
    w: 18,
    acc: 0.09,
    max: 5.6,
    turn: 0.06,
    grip: 0.15,
    sound: 'small',
    roll: 2.2, // suspension très souple : beaucoup de roulis
    round: 9,
    cv: true,
    colors: ['#b8a07a', '#8c2f39', '#3d5a80'],
  },
  scooter: {
    name: 'Scooter',
    nick: 'le roi des couloirs de bus',
    l: 19,
    w: 7,
    acc: 0.2,
    max: 8,
    turn: 0.07,
    grip: 0.24,
    sound: 'scooter',
    scooter: true,
    colors: ['#7fc7c0', '#e8d8b0', '#c0392b', '#f2f2f2', '#2b2b2b'],
  },
  kangoo: {
    name: 'Renault Kangoo La Poste',
    nick: 'le facteur est pressé',
    l: 38,
    w: 21,
    acc: 0.14,
    max: 7.5,
    turn: 0.05,
    grip: 0.2,
    sound: 'diesel',
    poste: true,
    colors: ['#f6c500'],
  },
  police: {
    name: 'Peugeot 5008 Police',
    nick: 'pin-pon pin-pon',
    l: 42,
    w: 21,
    acc: 0.2,
    max: 9.6,
    turn: 0.055,
    grip: 0.22,
    sound: 'sport',
    police: true,
    colors: ['#f5f5f5'],
  },
  crs: {
    name: 'Renault Master CRS',
    nick: 'le fourgon',
    l: 54,
    w: 25,
    acc: 0.15,
    max: 8.4,
    turn: 0.04,
    grip: 0.2,
    sound: 'diesel',
    roll: 1.3,
    mass: 2.2, // lourd : pousse les voitures légères
    police: true,
    crs: true,
    colors: ['#1b2a4a'],
  },
};
for (const k in MODELS) {
  const m = MODELS[k];
  m.max *= 0.72;
  // gabarit réaliste à côté des piétons (une Clio fait ~50 unités ~ 3,6 m)
  m.l *= 1.4;
  m.w *= 1.4;
  m.acc *= 0.8;
  m.turn *= 1.08;
}
const TRAFFIC = [
  'clio',
  'clio',
  'clio',
  'twingo',
  'twingo',
  'p206',
  'p206',
  'p308',
  'espace',
  'deuxcv',
  'kangoo',
  'r5',
  'scooter',
  'scooter',
];

function makeCar(model, x, y, a, color) {
  const m = MODELS[model];
  const col = color || pick(m.colors);
  // les scooters ont un pilote visible : on lui choisit une tenue
  const rider = m.scooter
    ? {
        shirt: pick(['#2c3e50', '#c0392b', '#7f8c8d', '#e8e2d4', '#16a085']),
        pants: pick(['#2c3440', '#3b4a6b', '#222']),
        skin: pick(['#f1c9a5', '#e0ac80', '#c68863', '#8d5a3b']),
        helmet: pick(['#c0392b', '#f2f2f2', '#2b2b2b', '#c9a227']),
      }
    : null;
  return {
    id: nextId(),
    rider,
    m,
    model,
    x,
    y,
    a,
    vx: 0,
    vy: 0,
    fwd: 0,
    lat: 0,
    hp: 100,
    color: col,
    roofCol: shade(col, -0.12),
    ai: false,
    driver: false,
    player: false,
    cop: false,
    siren: false,
    dir: 0,
    ti: 0,
    tj: 0,
    turn: 0,
    trig: 0,
    spd: 0,
    cur: 0,
    stuck: 0,
    ghost: 0,
    burning: 0,
    wreck: false,
    deployed: false,
    nav: null,
    navT: 0,
    rev: 0,
    angry: 0,
    say: '',
    sayT: 0,
    skid: null,
    lastHitBy: null,
    brake: false,
  };
}
/*
 * Murs : un choc de face arrête la voiture (rebond, dégâts) ; un choc de biais la fait glisser le long
 * du mur. Le nez est réorienté parallèlement au mur, sinon l'adhérence transformerait la vitesse le long
 * du mur en glissement latéral et l'effacerait : la voiture resterait collée au mur.
 */
const WALL = {
  bounce: 1.3, // 1 = plus de vitesse vers le mur, au-delà : rebond
  glance: 0.75, // sinus de l'angle d'impact en dessous duquel on glisse le long du mur (~50 degrés)
  align: 0.3, // part de l'écart de cap corrigée par image de contact
  scrape: 0.993, // frottement le long du mur, par image
  damageFrom: 2.5, // vitesse d'impact à partir de laquelle la voiture s'abîme
};
function carWalls(c, dt) {
  const fx = Math.cos(c.a),
    fy = Math.sin(c.a),
    off = c.m.l / 2 - c.m.w / 2,
    r = c.m.w / 2 + 1;
  c.scraping = 0;
  for (const s of [off, -off]) {
    const n = collideCircle(c, fx * s, fy * s, r);
    if (!n) continue;
    const vn = c.vx * n.nx + c.vy * n.ny;
    if (vn >= 0) continue;
    const speed = Math.hypot(c.vx, c.vy),
      imp = -vn,
      sin = imp / Math.max(speed, 0.001);
    c.vx -= n.nx * vn * WALL.bounce;
    c.vy -= n.ny * vn * WALL.bounce;
    const px = c.x + fx * s - n.nx * r,
      py = c.y + fy * s - n.ny * r;
    if (sin < WALL.glance && speed > 1) {
      // de biais : le nez suit le mur, dans le sens du mouvement, et on frotte
      const tx = -n.ny,
        ty = n.nx,
        vt = c.vx * tx + c.vy * ty,
        along = Math.atan2(ty * Math.sign(vt), tx * Math.sign(vt));
      const fwdDir = (c.fwd || 0) >= 0 ? along : along + Math.PI;
      c.a += angDiff(c.a, fwdDir) * WALL.align;
      c.vx *= WALL.scrape;
      c.vy *= WALL.scrape;
      c.scraping = Math.abs(vt);
      if (rnd() < 0.35 * dt) sparks(px, py, Math.min(4, Math.abs(vt) * 0.5));
    }
    if (imp > WALL.damageFrom) {
      carDamage(c, (imp - WALL.damageFrom) * 6);
      sparks(px, py, imp);
    }
    if (c.player) {
      if (imp > 1.2) sfxDriver(c.player, 'crash', imp);
      else if (imp > 0.5) sfxDriver(c.player, 'thump', imp);
      // secousse proportionnelle au choc (coupée par le réglage « secousses »)
      c.player.shake = Math.max(c.player.shake, imp * 1.4);
    }
  }
  if (c.player && c.scraping > 1 && rnd() < 0.3 * dt) sfxDriver(c.player, 'scrape', c.scraping);
}
/** Le joueur responsable de ce qui arrive à cette voiture : son conducteur, ou le dernier à l'avoir touchée. */
const culprit = (c) => c.player || c.lastHitBy || null;
function carDamage(c, d) {
  if (c.wreck || c.mirrored || d <= 0) return;
  c.hp -= d;
  if (c.player && d > 6) hurtPlayer(c.player, d * 0.25);
  if (c.hp <= 0 && !c.burning) {
    c.hp = 0;
    c.burning = 150;
    if (c.ai) wake(c);
    if (c.player) toast('🔥 Ça sent le cramé ! Sors de là (F) !', c.player);
  }
}
function wake(c) {
  if (!c.ai) return;
  c.ai = false;
  c.driver = true;
  c.angry = rand(90, 170);
  c.say = pick(['EH OH !', "MAIS T'ES MALADE ?!", 'MA CAISSE !', 'RHOOO !']);
  c.sayT = 90;
}
function driverExit(c) {
  if (!c.driver || c.player) return;
  c.driver = false;
  const lx = Math.sin(c.a),
    ly = -Math.cos(c.a);
  if (c.cop) {
    c.cop = false;
    c.siren = false;
    deploy(c);
    return;
  }
  const p = makePed('civ', c.x + lx * (c.m.w / 2 + 10), c.y + ly * (c.m.w / 2 + 10));
  p.blk = nearestBlock(p.x, p.y);
  p.state = 'return';
  p.fleeT = 200;
  collideCircle(p, 0, 0, 7);
  say(p, pick(['Ma voiture !', 'Au voleur !', "Mais c'est pas vrai !", "J'appelle mon assurance !"]));
  S.peds.push(p);
}
function explode(c) {
  c.wreck = true;
  c.burning = 0;
  c.siren = false;
  c.ai = false;
  for (let i = 0; i < 34; i++)
    S.parts.push({
      x: c.x,
      y: c.y,
      vx: rand(-4, 4),
      vy: rand(-4, 4),
      life: rand(30, 60),
      max: 60,
      size: rand(8, 20),
      type: i % 3 ? 'fire' : 'smoke',
    });
  emit('explosion', c.x, c.y);
  popText(c.x, c.y - 20, 'BOUM !', '#ff9f1a', 26);
  const R0 = 115,
    by = culprit(c),
    src = by ? 'player' : 'boom';
  for (const p of S.peds) {
    if (p.state === 'dead') continue;
    const d = hyp(p.x - c.x, p.y - c.y);
    if (d < R0) {
      const f = 1 - d / R0;
      hitPed(p, 120 * f, ((p.x - c.x) / (d || 1)) * 8 * f, ((p.y - c.y) / (d || 1)) * 8 * f, src, 0, by);
    }
  }
  for (const o of S.cars) {
    if (o === c || o.wreck) continue;
    const d = hyp(o.x - c.x, o.y - c.y);
    if (d < R0) {
      const f = 1 - d / R0;
      if (o.ai) wake(o);
      o.lastHitBy = by;
      carDamage(o, 75 * f);
      o.vx += ((o.x - c.x) / (d || 1)) * 5 * f;
      o.vy += ((o.y - c.y) / (d || 1)) * 5 * f;
    }
  }
  for (const pl of S.players) {
    if (pl.car === c) hurtPlayer(pl, 999);
    else if (!pl.car) {
      const d = hyp(pl.x - c.x, pl.y - c.y);
      if (d < R0) hurtPlayer(pl, 85 * (1 - d / R0));
    }
  }
  c.vx *= 0.2;
  c.vy *= 0.2;
  c.driver = false;
}
function carCircles(c) {
  const fx = Math.cos(c.a),
    fy = Math.sin(c.a),
    o = c.m.l / 2 - c.m.w / 2;
  return [
    [c.x + fx * o, c.y + fy * o],
    [c.x - fx * o, c.y - fy * o],
  ];
}
/**
 * Rayon de contact entre deux véhicules. Le scooter, fin, se faufile entre deux files de voitures :
 * face à lui, les voitures n'ont pas de marge au-delà de leur largeur réelle.
 */
const bumper = (c, other) => (c.m.scooter ? c.m.w / 2 - 1.5 : c.m.w / 2 + (other.m.scooter ? -0.5 : 1));
const heavy = (c) => (c.m.mass || 1) > 1.5;
/**
 * Chocs entre véhicules. Avec `own` (en ligne, dans le navigateur) : seulement ceux de la voiture du joueur,
 * contre les autres qui ne bougent pas (le serveur, qui les fait rouler, décide de la suite).
 */
function carPairs(own = null) {
  const cs = S.cars,
    n = cs.length;
  const fixed = (c) => c.ai || (own && c !== own);
  for (let i = 0; i < n; i++) {
    const a = cs[i];
    for (let j = i + 1; j < n; j++) {
      const b = cs[j];
      if (a.ai && b.ai) continue;
      if (own && a !== own && b !== own) continue;
      if (Math.abs(a.x - b.x) > 90 || Math.abs(a.y - b.y) > 90) continue;
      const ca = carCircles(a),
        cb = carCircles(b),
        ra = bumper(a, b),
        rb = bumper(b, a);
      let best = null;
      for (const p of ca)
        for (const q of cb) {
          const dx = q[0] - p[0],
            dy = q[1] - p[1],
            d = hyp(dx, dy);
          if (d < ra + rb && (!best || d < best.d)) best = { d, dx, dy };
        }
      if (!best) continue;
      const d = best.d || 0.01,
        nx = best.dx / d,
        ny = best.dy / d,
        pen = ra + rb - d;
      const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (vn < -3.5) {
        if (a.ai) wake(a);
        if (b.ai) wake(b);
      }
      // un véhicule lourd (fourgon CRS) bouscule les voitures de la circulation au lieu de buter dessus
      if (vn < -0.5 && a.ai && heavy(b) && !heavy(a)) wake(a);
      if (vn < -0.5 && b.ai && heavy(a) && !heavy(b)) wake(b);
      const ma = fixed(a) ? 0 : 1 / (a.m.l * a.m.w * (a.m.mass || 1)),
        mb = fixed(b) ? 0 : 1 / (b.m.l * b.m.w * (b.m.mass || 1)),
        mt = ma + mb;
      if (mt === 0) continue;
      a.x -= (nx * pen * ma) / mt;
      a.y -= (ny * pen * ma) / mt;
      b.x += (nx * pen * mb) / mt;
      b.y += (ny * pen * mb) / mt;
      if (vn < 0) {
        const J = (-1.3 * vn) / mt;
        a.vx -= nx * J * ma;
        a.vy -= ny * J * ma;
        b.vx += nx * J * mb;
        b.vy += ny * J * mb;
        const imp = -vn;
        if (a.player) b.lastHitBy = a.player;
        if (b.player) a.lastHitBy = b.player;
        if (imp > 2.2) {
          carDamage(a, (imp - 2.2) * 5);
          carDamage(b, (imp - 2.2) * 5);
          sparks((a.x + b.x) / 2, (a.y + b.y) / 2, imp);
          for (const pl of [a.player, b.player]) if (pl) sfxDriver(pl, 'crash', imp);
          if (a.player) a.player.shake = Math.max(a.player.shake, imp * 1.5);
          if (b.player) b.player.shake = Math.max(b.player.shake, imp * 1.5);
        }
        if (imp > 1.5 && !own) {
          ramCop(a.player, b);
          ramCop(b.player, a);
        }
      }
    }
  }
}
/** Un joueur qui percute une voiture de police : refus d'obtempérer. */
function ramCop(pl, o) {
  if (!pl || !o.cop || pl.ramCd > 0) return;
  addWanted(pl, 1, "Refus d'obtempérer !");
  pl.ramCd = 120;
}
function carPeds() {
  for (const c of S.cars) {
    if (c.wreck) continue;
    const sp = hyp(c.vx, c.vy),
      fx = Math.cos(c.a),
      fy = Math.sin(c.a),
      off = c.m.l / 2 - c.m.w / 2;
    const ax = c.x + fx * off,
      ay = c.y + fy * off,
      bx = c.x - fx * off,
      by = c.y - fy * off,
      rad = c.m.w / 2 + 6;
    const lethal = sp > 1.6 && !c.ai && !c.cop;
    for (const p of S.peds) {
      if (p.state === 'dead') continue;
      if (Math.abs(p.x - c.x) > 70 || Math.abs(p.y - c.y) > 70) continue;
      const q = closestOnSeg(p.x, p.y, ax, ay, bx, by),
        dx = p.x - q[0],
        dy = p.y - q[1],
        d = hyp(dx, dy);
      if (d < rad) {
        if (lethal && p.state !== 'knock') {
          const guilty = culprit(c);
          hitPed(
            p,
            sp * 15,
            c.vx * 1.15 + (dx / (d || 1)) * 1.5,
            c.vy * 1.15 + (dy / (d || 1)) * 1.5,
            guilty ? 'player' : 'car',
            0,
            guilty,
          );
          const slow = p.type === 'crs' ? 0.8 : 0.93;
          c.vx *= slow;
          c.vy *= slow;
          if (c.player) {
            c.player.shake = Math.max(c.player.shake, 3);
            sfxFor(c.player, 'thump');
          }
        } else {
          const n = d || 1;
          p.x = q[0] + (dx / n) * rad;
          p.y = q[1] + (dy / n) * rad;
        }
      }
    }
    // les joueurs à pied : renversés par une voiture rapide, sinon poussés sur le côté
    for (const pl of S.players) {
      if (pl.car || pl.over) continue;
      if (Math.abs(pl.x - c.x) > 70 || Math.abs(pl.y - c.y) > 70) continue;
      const q = closestOnSeg(pl.x, pl.y, ax, ay, bx, by),
        dx = pl.x - q[0],
        dy = pl.y - q[1],
        d = hyp(dx, dy);
      if (d < rad + 1) {
        if (sp > 2.2 && !c.ai && pl.hitCd <= 0) {
          hurtPlayer(pl, sp * 5);
          pl.kx = c.vx * 1.2;
          pl.ky = c.vy * 1.2;
          pl.hitCd = 30;
          popText(pl.x, pl.y - 16, 'OUCH !', '#ff6b6b');
        }
        const n = d || 1;
        pl.x = q[0] + (dx / n) * (rad + 1);
        pl.y = q[1] + (dy / n) * (rad + 1);
      }
    }
  }
}

/* trafic */
// tronçon de la manif, ou rue qui s'arrête au bord de la Seine
const segBlocked = (i, j, d) =>
  (j === RING + 2 && ((i === RING + 2 && d === 0) || (i === RING + 3 && d === 2))) ||
  !roadOpen(i, j, i + DX[d], j + DY[d]);
function planTurn(c) {
  const i = c.ti,
    j = c.tj,
    d = c.dir,
    opts = [];
  for (let nd = 0; nd < 4; nd++) {
    if (nd === (d + 2) % 4) continue;
    const ni = i + DX[nd],
      nj = j + DY[nd];
    if (ni < 0 || ni > NB || nj < 0 || nj > NB) continue;
    if (segBlocked(i, j, nd)) continue;
    opts.push(nd);
    if (nd === d) opts.push(nd, nd);
  }
  const nd = opts.length ? pick(opts) : (d + 2) % 4;
  c.turn = nd;
  if (nd === d || nd === (d + 2) % 4) c.trig = d === 0 || d === 2 ? RC(i) : RC(j);
  else c.trig = d === 0 || d === 2 ? RC(i) - DY[nd] * LANE : RC(j) + DX[nd] * LANE;
}
function spawnTraffic(P, init) {
  for (let t = 0; t < 20; t++) {
    const i = ri(0, NB),
      j = ri(0, NB),
      d = ri(0, 3),
      ni = i + DX[d],
      nj = j + DY[d];
    if (ni < 0 || ni > NB || nj < 0 || nj > NB || segBlocked(i, j, d)) continue;
    const tt = rand(90, 678),
      x = RC(i) + DX[d] * tt - DY[d] * LANE,
      y = RC(j) + DY[d] * tt + DX[d] * LANE;
    const dd = hyp(x - P.x, y - P.y);
    if ((!init && dd < viewR() + 60) || dd > 1500) continue;
    if (S.cars.some((c) => Math.abs(c.x - x) < 95 && Math.abs(c.y - y) < 95)) continue;
    const c = makeCar(pick(TRAFFIC), x, y, ANG[d]);
    c.ai = true;
    c.driver = true;
    c.dir = d;
    c.ti = ni;
    c.tj = nj;
    c.spd = rand(2.2, 3);
    c.cur = c.spd;
    planTurn(c);
    S.cars.push(c);
    return;
  }
}
/** Devant la voiture (cap fx, fy) : 1 voiture, 2 passant, 3 joueur à pied, 0 rien. */
function aheadBlock(c, fx, fy) {
  const reach = c.m.l / 2 + 30;
  for (const o of S.cars) {
    if (o === c) continue;
    const rx = o.x - c.x,
      ry = o.y - c.y;
    if (Math.abs(rx) > 120 || Math.abs(ry) > 120) continue;
    const ah = rx * fx + ry * fy;
    if (ah > 0 && ah < reach + o.m.l / 2 && Math.abs(-rx * fy + ry * fx) < (c.m.w + o.m.w) / 2) return 1;
  }
  for (const p of S.peds) {
    if (p.state === 'dead') continue;
    const rx = p.x - c.x,
      ry = p.y - c.y,
      ah = rx * fx + ry * fy;
    if (ah > 0 && ah < c.m.l / 2 + 26 && Math.abs(-rx * fy + ry * fx) < c.m.w / 2 + 6) return 2;
  }
  return 0;
}

/* place de l'Étoile : on tourne autour de l'Arc avant de ressortir vers la rue prévue */
const ETOILE_SAY = ['PRIORITÉ À DROITE !', 'AVANCE !', 'POUET POUET !', "C'EST MOI QUI PASSE !"];
function updCircle(c, dt) {
  const k = c.circ,
    a = k.th - PI / 2,
    block = c.ghost > 0 ? 0 : aheadBlock(c, Math.cos(a), Math.sin(a));
  if (c.ghost > 0) c.ghost -= dt;
  c.cur += clamp((block ? 0 : c.spd * 0.85) - c.cur, -0.22 * dt, 0.06 * dt);
  if (block && c.cur < 0.15) {
    c.stuck += dt;
    if (c.stuck > 240 && block === 1) {
      c.ghost = 90;
      c.stuck = 0;
    }
  } else c.stuck = Math.max(0, c.stuck - dt);
  if (c.sayT <= 0 && rnd() < 0.004 * dt) {
    c.say = pick(ETOILE_SAY);
    c.sayT = 70;
    sfxNear(c.x, c.y, 500, 'honk', 0.4);
  }
  const step = (c.cur * dt) / RING_R;
  k.th -= step;
  k.left -= step;
  k.r += (RING_R - k.r) * Math.min(1, 0.08 * dt); // on rejoint le milieu de l'anneau en douceur
  const q = ringPos(k.th, k.r);
  c.x = q.x;
  c.y = q.y;
  c.vx = Math.cos(q.a) * c.cur;
  c.vy = Math.sin(q.a) * c.cur;
  c.fwd = c.cur;
  c.lat = 0;
  c.brake = block > 0;
  c.a += angDiff(c.a, q.a) * Math.min(1, 0.3 * dt);
  if (k.left > 0) return;
  // sortie : sur la voie de droite de la rue choisie, vers le carrefour suivant
  const nd = k.nd,
    e = exitPoint(nd);
  c.circ = null;
  c.x = e.x;
  c.y = e.y;
  c.dir = nd;
  c.ti = ETOILE.i + DX[nd];
  c.tj = ETOILE.j + DY[nd];
  planTurn(c);
}

function updTraffic(c, dt) {
  if (c.circ) {
    updCircle(c, dt);
    return;
  }
  if (c.ti === ETOILE.i && c.tj === ETOILE.j && hyp(c.x - ETOILE_C.x, c.y - ETOILE_C.y) < RO - 10) {
    const e = circleEntry(c.x, c.y, c.turn);
    c.circ = { ...e, nd: c.turn, r: hyp(c.x - ETOILE_C.x, c.y - ETOILE_C.y) };
    return;
  }
  const d = c.dir,
    fx = DX[d],
    fy = DY[d];
  let block = 0,
    who = null;
  if (c.ghost > 0) c.ghost -= dt;
  else {
    const reach = c.m.l / 2 + 30;
    for (const o of S.cars) {
      if (o === c) continue;
      const rx = o.x - c.x,
        ry = o.y - c.y;
      if (Math.abs(rx) > 120 || Math.abs(ry) > 120) continue;
      const ah = rx * fx + ry * fy;
      if (ah <= 0) continue;
      if (ah < reach + o.m.l / 2 && Math.abs(-rx * fy + ry * fx) < (c.m.w + o.m.w) / 2) {
        block = 1;
        who = o;
        break;
      }
    }
    if (!block)
      for (const p of S.peds) {
        if (p.state === 'dead') continue;
        const rx = p.x - c.x,
          ry = p.y - c.y;
        if (Math.abs(rx) > 90 || Math.abs(ry) > 90) continue;
        const ah = rx * fx + ry * fy;
        if (ah > 0 && ah < c.m.l / 2 + 26 && Math.abs(-rx * fy + ry * fx) < c.m.w / 2 + 6) {
          block = 2;
          break;
        }
      }
    if (!block)
      for (const pl of S.players) {
        if (pl.car) continue;
        const rx = pl.x - c.x,
          ry = pl.y - c.y,
          ah = rx * fx + ry * fy;
        if (ah > 0 && ah < c.m.l / 2 + 26 && Math.abs(-rx * fy + ry * fx) < c.m.w / 2 + 6) block = 3;
      }
  }
  c.cur += clamp((block ? 0 : c.spd) - c.cur, -0.22 * dt, 0.06 * dt);
  if (block && c.cur < 0.15) {
    c.stuck += dt;
    if ((block > 1 || who?.player) && c.stuck > 60 && c.sayT <= 0 && rnd() < 0.03 * dt) honkAt(c);
    if (c.stuck > 240 && block === 1 && !who?.player) {
      c.ghost = 90;
      c.stuck = 0;
    }
  } else c.stuck = Math.max(0, c.stuck - dt);
  const st = c.cur * dt;
  c.x += fx * st;
  c.y += fy * st;
  c.vx = fx * c.cur;
  c.vy = fy * c.cur;
  c.fwd = c.cur;
  c.lat = 0;
  c.brake = block > 0;
  c.a += angDiff(c.a, ANG[d]) * Math.min(1, 0.3 * dt);
  const pos = d === 0 || d === 2 ? c.x : c.y;
  if (
    (d === 0 && pos >= c.trig) ||
    (d === 2 && pos <= c.trig) ||
    (d === 1 && pos >= c.trig) ||
    (d === 3 && pos <= c.trig)
  ) {
    const nd = c.turn;
    if (nd !== d) {
      if (d === 0 || d === 2) c.x = c.trig;
      else c.y = c.trig;
      if (nd === 0 || nd === 2) c.y = RC(c.tj) + DX[nd] * LANE;
      else c.x = RC(c.ti) - DY[nd] * LANE;
      c.dir = nd;
    }
    c.ti += DX[c.dir];
    c.tj += DY[c.dir];
    if (c.ti < 0 || c.ti > NB || c.tj < 0 || c.tj > NB) {
      c.remove = true;
      return;
    }
    planTurn(c);
  }
}
/* circulation du périph : chaque voiture suit l'anneau dans sa voie */
function spawnRingCar(P, init) {
  const near = ringNearest(P.x, P.y);
  if (near.d > 1500) return;
  for (let t = 0; t < 12; t++) {
    const dir = rnd() < 0.5 ? 1 : -1,
      off = dir * LANES[ri(0, 2)],
      s = near.s + rand(-1400, 1400),
      q = ringPoint(s, off),
      dd = hyp(q.x - P.x, q.y - P.y);
    if ((!init && dd < viewR() + 60) || dd > 1500) continue;
    if (S.cars.some((c) => Math.abs(c.x - q.x) < 90 && Math.abs(c.y - q.y) < 90)) continue;
    const c = makeCar(pick(TRAFFIC), q.x, q.y, q.a + (dir > 0 ? 0 : PI));
    c.ai = true;
    c.driver = true;
    c.ring = { s, dir, off, want: rand(3.4, 4.9) }; // ~60 à 90 km/h
    c.cur = c.ring.want;
    S.cars.push(c);
    return;
  }
}
function updRing(c, dt) {
  const R = c.ring,
    fx = Math.cos(c.a),
    fy = Math.sin(c.a);
  // bouchons : des zones lentes qui glissent le long de l'anneau
  let want = Math.sin(R.s / 2600 + S.time * 0.0007) > 0.82 ? 1.1 : R.want,
    block = 0;
  if (c.ghost > 0) c.ghost -= dt;
  else {
    for (const o of S.cars) {
      if (o === c) continue;
      const rx = o.x - c.x,
        ry = o.y - c.y;
      if (Math.abs(rx) > 170 || Math.abs(ry) > 170) continue;
      const ah = rx * fx + ry * fy;
      if (ah <= 0 || Math.abs(-rx * fy + ry * fx) > (c.m.w + o.m.w) / 2) continue;
      const gap = ah - (c.m.l + o.m.l) / 2;
      if (gap < 25) {
        block = 1;
        want = 0;
        break;
      }
      if (gap < 120) want = Math.min(want, Math.max(0, Math.abs(o.fwd ?? o.cur ?? 0)) * 0.95);
    }
    for (const pl of S.players) {
      if (pl.car) continue;
      const rx = pl.x - c.x,
        ry = pl.y - c.y,
        ah = rx * fx + ry * fy;
      if (ah > 0 && ah < c.m.l / 2 + 40 && Math.abs(-rx * fy + ry * fx) < c.m.w / 2 + 8) {
        block = 3;
        want = 0;
      }
    }
  }
  c.cur += clamp(want - c.cur, -0.25 * dt, 0.05 * dt);
  if (block && c.cur < 0.15) {
    c.stuck += dt;
    if (c.stuck > 60 && c.sayT <= 0 && rnd() < 0.02 * dt) honkAt(c);
    if (c.stuck > 240 && block === 1) {
      c.ghost = 90;
      c.stuck = 0;
    }
  } else c.stuck = Math.max(0, c.stuck - dt);
  R.s += R.dir * c.cur * dt;
  const q = ringPoint(R.s, R.off),
    a = q.a + (R.dir > 0 ? 0 : PI);
  c.x = q.x;
  c.y = q.y;
  c.vx = Math.cos(a) * c.cur;
  c.vy = Math.sin(a) * c.cur;
  c.fwd = c.cur;
  c.lat = 0;
  c.brake = want < c.cur - 0.05;
  c.a += angDiff(c.a, a) * Math.min(1, 0.4 * dt);
}

function honkAt(c) {
  c.say = 'POUET POUET !';
  c.sayT = 70;
  sfxNear(c.x, c.y, 500, 'honk', 0.5);
}

/** Fumée et flammes d'une voiture abîmée (décor : aussi pour les voitures reçues du serveur). */
function carFx(c, dt) {
  if (c.wreck) {
    if (rnd() < 0.08 * dt)
      S.parts.push({
        x: c.x + rand(-8, 8),
        y: c.y + rand(-8, 8),
        vx: rand(-0.3, 0.3),
        vy: rand(-0.8, -0.2),
        life: 70,
        max: 70,
        size: rand(6, 12),
        type: 'smoke',
      });
  } else if (c.burning > 0) {
    if (rnd() < 0.6 * dt)
      S.parts.push({
        x: c.x + rand(-10, 10),
        y: c.y + rand(-6, 6),
        vx: rand(-0.4, 0.4),
        vy: rand(-1.2, -0.3),
        life: 30,
        max: 30,
        size: rand(5, 11),
        type: 'fire',
      });
  } else if (c.hp < 45 && rnd() < ((45 - c.hp) / 120) * dt)
    S.parts.push({
      x: c.x + Math.cos(c.a) * c.m.l * 0.4,
      y: c.y + Math.sin(c.a) * c.m.l * 0.4,
      vx: rand(-0.3, 0.3),
      vy: rand(-0.8, -0.2),
      life: 50,
      max: 50,
      size: rand(5, 10),
      type: 'smoke',
    });
}

/**
 * Une image d'une voiture. c.mirrored : copie d'une voiture du serveur (en ligne), qui décide seul de son
 * état ; c.player.remote : sur le serveur, voiture conduite depuis le navigateur de son joueur, qui envoie
 * sa position (on la prolonge entre deux messages pour sentir les chocs).
 */
function updCar(c, dt) {
  if (c.sayT > 0) c.sayT -= dt;
  carFx(c, dt);
  if (c.wreck) {
    const f = Math.pow(0.92, dt);
    c.vx *= f;
    c.vy *= f;
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    carWalls(c, dt);
    return;
  }
  if (c.burning > 0 && !c.mirrored) {
    c.burning -= dt;
    if (c.driver && !c.player && c.burning < 135) driverExit(c);
    if (c.burning <= 0) {
      explode(c);
      return;
    }
  }
  if (c.ai) {
    if (c.ring) updRing(c, dt);
    else updTraffic(c, dt);
    return;
  }
  const remote = c.player && c.player.remote;
  if (remote) {
    c.x += c.vx * dt;
    c.y += c.vy * dt;
  } else if (c.player) {
    const pl = c.player,
      cmd = pl.cmd;
    const [thr, steer] = smoothInput(
      c,
      pl.over ? 0 : cmd.fwd,
      pl.over ? 0 : cmd.strafe,
      dt,
      Object.hasOwn(STEERING, cmd.steering) ? STEERING[cmd.steering] : 1,
    );
    carPhysics(c, thr, steer, cmd.brake, dt);
    updEngine(c, dt);
  } else if (c.cop) updCopCar(c, dt);
  else {
    carPhysics(c, 0, 0, false, dt);
    if (c.driver && c.angry > 0) {
      c.angry -= dt;
      if (c.angry <= 0) driverExit(c);
    }
  }
  carWalls(c, dt);
  if (!remote && (Math.abs(c.lat) > 1.5 || (c.player && c.player.cmd.brake && Math.abs(c.fwd) > 2.5)))
    addSkid(c);
  else c.skid = null;
  if (c.player) {
    c.player.x = c.x;
    c.player.y = c.y;
  }
}
function addSkid(c) {
  const fx = Math.cos(c.a),
    fy = Math.sin(c.a),
    lx = -fy,
    ly = fx,
    bx = c.x - fx * c.m.l * 0.32,
    by = c.y - fy * c.m.l * 0.32,
    w = c.m.w * 0.38;
  const pts = [bx + lx * w, by + ly * w, bx - lx * w, by - ly * w];
  // fumée de pneus, d'autant plus dense que la voiture glisse (seulement près de la caméra)
  const slide = Math.min(1, (Math.abs(c.lat) - 1) / 2.5 + (c.hb ? 0.4 : 0));
  if (slide > 0 && hyp(c.x - cam.x, c.y - cam.y) < 900 && rnd() < slide * 0.7)
    for (const k of [1, -1])
      S.parts.push({
        x: bx + lx * w * k + rand(-2, 2),
        y: by + ly * w * k + rand(-2, 2),
        vx: rand(-0.3, 0.3) - c.vx * 0.1,
        vy: rand(-0.3, 0.3) - c.vy * 0.1,
        life: 45,
        max: 45,
        size: rand(6, 10),
        type: 'tire',
      });
  if (c.skid) {
    S.skids.push([c.skid[0], c.skid[1], pts[0], pts[1]], [c.skid[2], c.skid[3], pts[2], pts[3]]);
    if (S.skids.length > 700) S.skids.splice(0, S.skids.length - 700);
  }
  c.skid = pts;
}

export {
  MODELS,
  TRAFFIC,
  carCircles,
  carDamage,
  carFx,
  carPairs,
  carPeds,
  makeCar,
  spawnRingCar,
  spawnTraffic,
  updCar,
  wake,
};
