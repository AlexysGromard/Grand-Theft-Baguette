// Piétons : civils, manifestants, CRS et policiers.
import { sfxNear } from '../core/sfx.js';
import { M, S, nearestPlayer, nextId, posOf, viewR } from '../core/state.js';
import { angDiff, clamp, hyp, PI, pick, rand, ri, rnd, TAU } from '../core/utils.js';
import { addWanted, hurtPlayer } from './player.js';
import { navTarget } from '../world/navigation.js';
import { carDamage } from './vehicles.js';
import { chased } from './police.js';
import { popText, spawnBullet, throwNade } from '../systems/effects.js';
import { spawnPickup } from '../systems/pickups.js';
import { PARVIS_WALK, blocks, collideCircle, nearestBlock, nearestS, perimPos } from '../world/city.js';
import { NB, ORIGIN, RC, RING } from '../world/layout.js';
import { BRIDGE_WALKS } from '../world/seine.js';
import { QUAY_WALKS } from '../world/quais.js';
import { PEDESTRIAN_WALKS } from '../world/roads.js';

/* ================= PIÉTONS ================= */
const SKINS = ['#f1c9a5', '#e0ac80', '#c68863', '#8d5a3b', '#5e3a24', '#f5d6b8'];
const SHIRTS = [
  '#2e86de',
  '#e74c3c',
  '#27ae60',
  '#8e44ad',
  '#f39c12',
  '#34495e',
  '#16a085',
  '#d35400',
  '#7f8c8d',
  '#c0392b',
  '#ecf0f1',
  '#2c3e50',
];
const HAIRS = ['#2b1d12', '#5a3a1e', '#111', '#a8763e', '#d9c27a', '#888'];
const SIGNS = [
  'GRÈVE !',
  'ON LÂCHE RIEN',
  'NON !',
  'TOUS ENSEMBLE',
  'RENDEZ-NOUS NOS RTT',
  'CROISSANT À 1€ !',
  'PAS TOUCHE À LA BAGUETTE',
  'MERGUEZ POUR TOUS',
  'AUGMENTEZ LE GOÛTER',
  'NON AUX LUNDIS',
  '6 SEMAINES DE CONGÉS !',
  'LE FROMAGE EST UN DROIT',
];
const CHANTS = [
  'ON LÂCHE RIEN !',
  'TOUS ENSEMBLE ! OUAIS !',
  'GRÈVE GÉNÉRALE !',
  'LA RUE EST À NOUS !',
  'SO-LI-DA-RI-TÉ !',
  'HOU HOU HOU !',
];
const CIV_SAY = [
  'Oh là là !',
  'Non mais allô ?',
  'Ça va pas la tête ?!',
  'Sacrebleu !',
  'Bah alors ?!',
  "Mais c'est un malade !",
  'Au secours !',
  "J'appelle ma mère !",
];
const CIV_IDLE = [
  'Il fait beau, hein',
  'Encore une grève…',
  'Une tradition, svp',
  "C'est la crise…",
  'Bonjour !',
  "T'as vu le prix du beurre ?",
];
const CRS_SAY = ['DISPERSEZ-VOUS !', 'RECULEZ !', 'ON NE BOUGE PAS !'];
const COP_SAY = ['Police ! Pas un geste !', 'Vos papiers !', 'Contrôle de police !', 'Arrêtez-vous !'];
function makePed(type, x, y) {
  const p = {
    id: nextId(),
    type,
    x,
    y,
    a: rnd() * TAU,
    vx: 0,
    vy: 0,
    hp: type === 'crs' ? 140 : type === 'cop' ? 80 : 40,
    state: 'walk',
    t: rnd() * 100,
    timer: 0,
    skin: pick(SKINS),
    shirt: pick(SHIRTS),
    hair: pick(HAIRS),
    pants: pick(['#2c3440', '#3b4a6b', '#4a3b2c', '#222']),
    hat: null,
    stripes: false,
    baguette: false,
    spd: rand(0.55, 0.95),
    say: '',
    sayT: 0,
    cd: rand(0, 60),
    moving: true,
    navT: 0,
    nav: null,
    scan: rand(0, 12),
    fleeT: 0,
    dirS: 1,
    s: 0,
  };
  // un peu de variété : taille, coiffure, accessoire
  p.size = rand(0.9, 1.08);
  p.hairStyle = pick(['court', 'court', 'long', 'long', 'chauve']);
  if (type === 'civ') {
    if (rnd() < 0.28) p.hat = 'beret';
    if (rnd() < 0.22) p.stripes = true;
    if (rnd() < 0.2) p.baguette = true;
    const r = rnd();
    p.acc = r < 0.15 ? 'sac' : r < 0.27 ? 'sacados' : r < 0.35 ? 'poussette' : r < 0.45 ? 'chien' : null;
    if (p.acc) p.accColor = pick(['#7a4a1f', '#2b2b2b', '#b0302b', '#1d2b4f', '#c9a227', '#e8e2d4']);
  }
  if (type === 'manif') {
    p.state = 'march';
    p.shirt = pick(['#e74c3c', '#c0392b', '#f1c40f', '#e67e22', '#ecf0f1', '#2c3e50', '#8e44ad']);
    if (rnd() < 0.45) p.sign = pick(SIGNS);
    if (rnd() < 0.25) p.hat = 'beret';
    p.jx = rand(-4, 4);
    p.jy = rand(-3, 3);
  }
  if (type === 'crs') {
    p.state = 'hold';
    p.shirt = '#1d2a44';
    p.pants = '#1d2a44';
  }
  if (type === 'cop') {
    p.state = 'chase';
    p.shirt = '#22305a';
    p.pants = '#1a2340';
  }
  return p;
}
function say(p, s) {
  p.say = s;
  p.sayT = 110;
}
function scare(p, tx, ty) {
  if (p.type === 'civ') {
    if (p.state === 'knock' || p.state === 'dead') return;
    if (p.state === 'return') {
      p.fleeT = 180;
      return;
    }
    const a = perimPos(p.blk.pr, p.s + 6),
      b = perimPos(p.blk.pr, p.s - 6);
    p.dirS = hyp(a[0] - tx, a[1] - ty) > hyp(b[0] - tx, b[1] - ty) ? 1 : -1;
    if (p.fleeT <= 0 && rnd() < 0.45) say(p, pick(CIV_SAY));
    p.fleeT = 180;
    p.state = 'flee';
  } else if (p.type === 'manif' && p.state !== 'knock' && p.state !== 'dead') {
    p.state = 'flee';
    p.fx = tx;
    p.fy = ty;
    p.timer = rand(100, 170);
    if (rnd() < 0.25) say(p, pick(CIV_SAY));
  }
}
function copsNear(e, r) {
  for (const c of S.cars) if (c.cop && !c.wreck && hyp(c.x - e.x, c.y - e.y) < r) return true;
  for (const p of S.peds)
    if ((p.type === 'cop' || p.type === 'crs') && p.state !== 'dead' && hyp(p.x - e.x, p.y - e.y) < r)
      return true;
  return false;
}
/** src : 'player', 'cop', 'car' ou 'boom' ; by : le joueur responsable, s'il y en a un. */
function hitPed(p, dmg, kx, ky, src, kt, by = null) {
  if (p.state === 'dead') return;
  const alive = p.hp > 0;
  p.hp -= p.type === 'crs' ? dmg * 0.6 : dmg;
  p.vx = kx;
  p.vy = ky;
  p.spin = rand(-0.25, 0.25);
  p.state = 'knock';
  p.timer = kt || (hyp(kx, ky) > 3 ? 45 : 14);
  if (rnd() < 0.5)
    popText(p.x, p.y - 14, pick(['AÏE !', 'OUILLE !', 'PAF !', 'BOUM !', 'AÏEUH !']), '#ffd93b');
  sfxNear(p.x, p.y, 500, 'hit');
  if (alive && p.hp <= 0) {
    if (p.type === 'civ') spawnPickup(p.x, p.y, 'cash', ri(15, 60));
    else if (p.type === 'manif') spawnPickup(p.x, p.y, rnd() < 0.5 ? 'merguez' : 'cash', ri(3, 12));
    else if (p.type === 'cop') {
      const armed = (by || nearestPlayer(p.x, p.y))?.owned.pistol;
      spawnPickup(p.x, p.y, armed ? 'ammo' : 'cash', armed ? 8 : 20);
    } else spawnPickup(p.x, p.y, 'cash', 40);
  }
  if (src === 'player' && by) {
    if (p.type === 'cop' || p.type === 'crs') {
      if (p.type === 'crs') by.crsAngry = 1500;
      if (by.lawHitCd <= 0) {
        addWanted(
          by,
          p.hp <= 0 ? 2 : 1,
          p.hp <= 0 ? 'Agent à terre ! Toutes les unités !' : "Agression d'un agent !",
        );
        by.lawHitCd = 40;
      }
    } else if (alive && p.hp <= 0) {
      if (copsNear(p, 600)) addWanted(by, 1, 'Un agent a tout vu !');
      else if (rnd() < 0.3) addWanted(by, 1, 'Un témoin a appelé le 17 !');
    }
    if (p.type === 'manif')
      for (const q of S.peds)
        if (q.type === 'manif' && q !== p && q.state === 'march' && hyp(q.x - p.x, q.y - p.y) < 150)
          scare(q, p.x - kx * 5, p.y - ky * 5);
  }
}
function recover(p) {
  if (p.type === 'civ') {
    p.state = 'return';
    p.fleeT = 200;
    if (rnd() < 0.5) say(p, pick(CIV_SAY));
  } else if (p.type === 'manif') {
    p.state = 'flee';
    p.fx = p.x - p.vx * 10;
    p.fy = p.y - p.vy * 10;
    p.timer = 120;
  } else p.state = p.type === 'crs' && !p.van ? 'hold' : 'chase';
}
function updPed(p, dt) {
  p.t += dt;
  if (p.sayT > 0) p.sayT -= dt;
  if (p.state === 'dead') {
    p.deadT -= dt;
    return;
  }
  if (p.state === 'knock') {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    const f = Math.pow(0.9, dt);
    p.vx *= f;
    p.vy *= f;
    p.a += p.spin * dt;
    collideCircle(p, 0, 0, 6);
    p.timer -= dt;
    if (p.timer <= 0) {
      if (p.hp <= 0) {
        p.state = 'dead';
        p.deadT = 1100;
      } else recover(p);
    }
    return;
  }
  if (p.type === 'civ') updCiv(p, dt);
  else if (p.type === 'manif') updManif(p, dt);
  else if (p.type === 'crs') updCrs(p, dt);
  else updCop(p, dt);
}
function updCiv(p, dt) {
  if (p.state === 'return') {
    const pr = p.blk.pr,
      s = nearestS(pr, p.x, p.y),
      q = perimPos(pr, s),
      dx = q[0] - p.x,
      dy = q[1] - p.y,
      d = hyp(dx, dy);
    if (p.fleeT > 0) p.fleeT -= dt;
    if (d < 3) {
      p.s = s;
      p.state = p.fleeT > 0 ? 'flee' : 'walk';
    } else {
      const sp = Math.min(d, (p.fleeT > 0 ? 2.4 : 1.2) * dt);
      p.x += (dx / d) * sp;
      p.y += (dy / d) * sp;
      p.a = Math.atan2(dy, dx);
      p.moving = true;
      collideCircle(p, 0, 0, 6);
    }
    return;
  }
  if (p.fleeT > 0) {
    p.fleeT -= dt;
    if (p.fleeT <= 0) p.state = 'walk';
  }
  const fl = p.fleeT > 0;
  p.s += p.dirS * (fl ? 2.5 : p.spd * 0.75) * dt;
  const q = perimPos(p.blk.pr, p.s),
    dx = q[0] - p.x,
    dy = q[1] - p.y;
  if (dx || dy) p.a = Math.atan2(dy, dx);
  p.x = q[0];
  p.y = q[1];
  p.moving = true;
  p.scan -= dt;
  if (p.scan <= 0) {
    p.scan = 12;
    let tx = null,
      ty = null;
    for (const c of S.cars) {
      if (c.ai || c.wreck) continue;
      if (Math.abs(c.x - p.x) < 90 && Math.abs(c.y - p.y) < 90 && hyp(c.vx, c.vy) > 3.5) {
        tx = c.x;
        ty = c.y;
        break;
      }
    }
    if (tx === null && S.noise && S.time - S.noise.t < 25 && hyp(S.noise.x - p.x, S.noise.y - p.y) < 380) {
      tx = S.noise.x;
      ty = S.noise.y;
    }
    if (tx === null)
      for (const g of S.gas)
        if (hyp(g.x - p.x, g.y - p.y) < g.r + 30) {
          tx = g.x;
          ty = g.y;
          break;
        }
    if (tx !== null) scare(p, tx, ty);
    else if (!fl && rnd() < 0.002 * dt && S.players.some((pl) => hyp(pl.x - p.x, pl.y - p.y) < 300))
      say(p, pick(CIV_IDLE));
  }
}
function updManif(p, dt) {
  if (p.state === 'flee') {
    p.timer -= dt;
    const dx = p.x - p.fx,
      dy = p.y - p.fy,
      d = hyp(dx, dy) || 1;
    p.x += (dx / d) * 2.3 * dt;
    p.y += (dy / d) * 2.3 * dt;
    p.a = Math.atan2(dy, dx);
    p.moving = true;
    collideCircle(p, 0, 0, 7);
    if (p.timer <= 0) p.state = 'march';
    return;
  }
  const r = Math.floor(p.slot / 5),
    c = p.slot % 5,
    tx = M.x - M.dir * r * 24 + p.jx,
    ty = RC(RING + 2) + (c - 2) * 18 + p.jy,
    dx = tx - p.x,
    dy = ty - p.y,
    d = hyp(dx, dy);
  if (d > 2) {
    const sp = Math.min(d, (d > 40 ? 1.6 : 0.6) * dt);
    p.x += (dx / d) * sp;
    p.y += (dy / d) * sp;
    p.a = Math.atan2(dy, dx);
    p.moving = true;
  } else {
    p.a = M.dir > 0 ? 0 : PI;
    p.moving = M.pause <= 0;
  }
  collideCircle(p, 0, 0, 7);
  p.scan -= dt;
  if (p.scan <= 0) {
    p.scan = 15;
    for (const g of S.gas)
      if (hyp(g.x - p.x, g.y - p.y) < g.r) {
        scare(p, g.x, g.y);
        break;
      }
    if (S.noise && S.time - S.noise.t < 25 && hyp(S.noise.x - p.x, S.noise.y - p.y) < 300)
      scare(p, S.noise.x, S.noise.y);
  }
}
function updCrs(p, dt) {
  if (p.van) {
    if (!chased(p)) leave(p, dt);
    else chaseP(p, dt, 1.7);
    return;
  }
  // la ligne de CRS charge le joueur qui les a provoqués, ou un joueur très recherché qui passe près
  const angry = nearestPlayer(p.x, p.y, (q) => {
    const P = posOf(q);
    return q.crsAngry > 0 || (q.wanted >= 3 && hyp(P.x - p.x, P.y - p.y) < 650);
  });
  if (angry) {
    p.target = angry;
    p.state = 'chase';
    chaseP(p, dt, 1.7);
    return;
  }
  p.state = 'hold';
  const dx = p.hx - p.x,
    dy = p.hy - p.y,
    d = hyp(dx, dy);
  if (d > 2) {
    const sp = Math.min(d, 1.3 * dt);
    p.x += (dx / d) * sp;
    p.y += (dy / d) * sp;
    p.a = Math.atan2(dy, dx);
    p.moving = true;
  } else {
    p.a += angDiff(p.a, PI) * 0.1;
    p.moving = false;
  }
  collideCircle(p, 0, 0, 7);
}
function updCop(p, dt) {
  if (!chased(p)) leave(p, dt);
  else chaseP(p, dt, 1.95);
}
function leave(p, dt) {
  const pl = nearestPlayer(p.x, p.y);
  if (!pl) {
    p.remove = true;
    return;
  }
  const P = posOf(pl),
    dx = p.x - P.x,
    dy = p.y - P.y,
    d = hyp(dx, dy) || 1;
  p.x += (dx / d) * 1.3 * dt;
  p.y += (dy / d) * 1.3 * dt;
  p.a = Math.atan2(dy, dx);
  p.moving = true;
  collideCircle(p, 0, 0, 7);
  if (d > 1100) p.remove = true;
}
function chaseP(p, dt, spd) {
  const pl = p.target;
  if (!pl || pl.over) {
    p.moving = false;
    return;
  }
  const P = posOf(pl),
    nav = navTarget(p, P),
    tx = nav ? nav.x : P.x,
    ty = nav ? nav.y : P.y,
    dx = tx - p.x,
    dy = ty - p.y,
    d = hyp(dx, dy),
    dP = hyp(P.x - p.x, P.y - p.y);
  if (dP > (pl.car ? 28 : 15) && d > 1) {
    p.x += (dx / d) * spd * dt;
    p.y += (dy / d) * spd * dt;
    p.moving = true;
  } else p.moving = false;
  p.a = nav ? Math.atan2(dy, dx) : Math.atan2(P.y - p.y, P.x - p.x);
  collideCircle(p, 0, 0, 7);
  p.cd -= dt;
  if (p.type === 'crs') {
    if (dP < 24 && p.cd <= 0) {
      p.cd = 55;
      if (pl.car) carDamage(pl.car, 4);
      else {
        hurtPlayer(pl, 9);
        popText(pl.x, pl.y - 16, 'MATRAQUE !', '#ff6b6b');
      }
      sfxNear(p.x, p.y, 500, 'hit');
    } else if (pl.wanted >= 3 && dP < 380 && dP > 100 && p.cd <= 0 && rnd() < 0.02 * dt) {
      throwNade(p.x, p.y, P.x + rand(-30, 30), P.y + rand(-30, 30));
      p.cd = 120;
    }
  } else if (pl.wanted >= 3 && dP < 360 && p.cd <= 0 && !nav) {
    p.cd = rand(55, 85);
    const a = Math.atan2(P.y - p.y, P.x - p.x) + rand(-0.13, 0.13);
    spawnBullet(p.x + Math.cos(a) * 10, p.y + Math.sin(a) * 10, a, 12, 'cop', 9);
    sfxNear(p.x, p.y, 600, 'gun', 0.45);
  }
  if (rnd() < 0.003 * dt) say(p, pick(p.type === 'crs' ? CRS_SAY : COP_SAY));
}
function spawnCiv(P, init) {
  for (let t = 0; t < 12; t++) {
    const pb = nearestBlock(P.x, P.y);
    let b = blocks[clamp(pb.by + ri(-1, 1), 0, NB - 1)][clamp(pb.bx + ri(-1, 1), 0, NB - 1)];
    // côté Seine, les passants se promènent sur les ponts
    if (b.type === 'seine') b = rnd() < 0.5 ? pick(BRIDGE_WALKS) : pick(QUAY_WALKS);
    // touristes sur le parvis, flâneurs dans les rues piétonnes
    if (b.type === 'notredame' && rnd() < 0.7) b = PARVIS_WALK;
    else if (rnd() < 0.25) {
      const w = PEDESTRIAN_WALKS.find((q) => hyp(q.pr.x0 - P.x, q.pr.y0 - P.y) < 1100);
      if (w) b = w;
    }
    if (b.type === 'periph') continue;
    const s = rand(0, b.pr.P),
      q = perimPos(b.pr, s),
      d = hyp(q[0] - P.x, q[1] - P.y);
    if ((!init && d < viewR() + 40) || d > 1400) continue;
    const p = makePed('civ', q[0], q[1]);
    p.blk = b;
    if (b.low) p.low = true; // promeneur des quais bas
    p.s = s;
    p.dirS = rnd() < 0.5 ? 1 : -1;
    S.peds.push(p);
    return;
  }
}
function freeSlot(type, n) {
  const used = new Set(
    S.peds.filter((p) => p.type === type && !p.van && p.state !== 'dead').map((p) => p.slot),
  );
  for (let i = 0; i < n; i++) if (!used.has(i)) return i;
  return -1;
}
function spawnManif(slot, x, y) {
  const p = makePed('manif', x, y);
  p.slot = slot;
  S.peds.push(p);
  return p;
}
function spawnCrs(slot, x, y) {
  const p = makePed('crs', x, y);
  p.slot = slot;
  p.hx = 2288 + ORIGIN;
  p.hy = 1548 + ORIGIN + slot * 15;
  p.a = PI;
  S.peds.push(p);
  return p;
}

export {
  CHANTS,
  COP_SAY,
  CRS_SAY,
  copsNear,
  freeSlot,
  hitPed,
  makePed,
  say,
  spawnCiv,
  spawnCrs,
  spawnManif,
  updPed,
};
