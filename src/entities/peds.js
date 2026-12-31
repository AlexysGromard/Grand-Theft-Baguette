// Piétons : civils, manifestants, CRS, policiers, RAID et militaires.
import { emit } from '../core/events.js';
import { sfxNear } from '../core/sfx.js';
import { M, S, nearestPlayer, nextId, posOf, viewR } from '../core/state.js';
import { angDiff, clamp, hyp, octant, PI, pick, rand, ri, rnd, TAU } from '../core/utils.js';
import { addWanted, hurtPlayer } from './player.js';
import { navTarget } from '../world/navigation.js';
import { carDamage } from './vehicles.js';
import { chased } from './police.js';
import { feetOf } from './jump.js';
import { MUZZLE, climb } from '../systems/ballistics.js';
import { FLASH_COL, inGas, lightFlash, popText, spawnBullet, throwNade } from '../systems/effects.js';
import { spawnPickup } from '../systems/pickups.js';
import {
  LOUVRE,
  PARVIS_WALK,
  blocks,
  collideCircle,
  los,
  nearestBlock,
  nearestS,
  perimPos,
} from '../world/city.js';
import { DISPATCH, searchPoint, searchSpread } from '../systems/wanted.js';
import { NB, ORIGIN, RC, RING } from '../world/layout.js';
import { BRIDGE_WALKS } from '../world/seine.js';
import { QUAY_WALKS } from '../world/quais.js';
import { PEDESTRIAN_WALKS } from '../world/roads.js';
import { SHOT, alarm, dangerNear } from '../systems/danger.js';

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
const MIL_SAY = ['Contact !', 'Feu à volonté !', 'Cible en vue !', 'Rompez !', 'Vigipirate, niveau max !'];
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
    hp: type === 'mil' ? 260 : type === 'raid' ? 220 : type === 'crs' ? 140 : type === 'cop' ? 80 : 40,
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
  if (type === 'raid') {
    p.state = 'chase';
    p.shirt = '#151515';
    p.pants = '#151515';
  }
  if (type === 'mil') {
    p.state = 'chase';
    p.shirt = pick(['#4b5320', '#55603a']);
    p.pants = '#3e4530';
    p.rocket = rnd() < 0.25; // un sur quatre porte un lance-roquettes
  }
  return p;
}
function say(p, s) {
  p.say = s;
  p.sayT = 110;
}
/**
 * Panique d'un passant face à un danger en (tx, ty). Il garde sa direction de fuite tant qu'une nouvelle
 * menace n'est pas nettement plus proche : sinon il ferait demi-tour à chaque bruit.
 */
function scare(p, tx, ty) {
  if (p.state === 'knock' || p.state === 'dead' || p.night) return;
  if (p.folk) return leaveSpot(p, tx, ty);
  if (p.type === 'civ') {
    if (p.state === 'flee' || p.state === 'cower' || (p.state === 'return' && p.fleeT > 0)) {
      p.fleeT = Math.max(p.fleeT, 150);
      if (hyp(tx - p.x, ty - p.y) < 0.5 * hyp(p.fx - p.x, p.fy - p.y)) {
        p.fx = tx;
        p.fy = ty;
        if (p.state === 'flee') fleeFrom(p);
      }
      return;
    }
    p.fx = tx;
    p.fy = ty;
    p.react = null;
    if (rnd() < 0.45) say(p, pick(CIV_SAY));
    // tout près du danger, certains se baissent d'abord, les mains sur la tête, puis détalent
    if (hyp(tx - p.x, ty - p.y) < 260 && rnd() < 0.35) {
      p.state = 'cower';
      p.timer = rand(50, 110);
      p.fleeT = 180;
      p.moving = false;
      return;
    }
    fleeFrom(p);
  } else if (p.type === 'manif') {
    p.state = 'flee';
    p.fx = tx;
    p.fy = ty;
    p.timer = rand(100, 170);
    if (rnd() < 0.25) say(p, pick(CIV_SAY));
  }
}
/** Un habitué des quais lâche sa place : il rejoint la promenade en courant, puis fuit le long de l'eau. */
function leaveSpot(p, tx, ty) {
  p.folk = null;
  p.fx = tx;
  p.fy = ty;
  p.state = 'return';
  p.fleeT = 220;
  p.react = null;
  if (rnd() < 0.5) say(p, pick(CIV_SAY));
}
/** Pêcheur, bouliste, vacancier ou client d'une guinguette (world/berges.js) : il reste à sa place. */
function updFolk(p, dt) {
  const f = p.folk;
  p.moving = false;
  p.state = f.pose;
  turn(p, f.a, dt, 0.05);
  p.scan -= dt;
  if (p.scan > 0) return;
  p.scan = 12;
  const d = dangerNear(p.x, p.y);
  if (d) return scare(p, d.x, d.y);
  if (f.say && p.sayT <= 0 && rnd() < 0.02 && S.players.some((pl) => hyp(pl.x - p.x, pl.y - p.y) < 260))
    say(p, pick(f.say));
}
/** Le passant part en courant à l'opposé de (fx, fy) : à travers la ville s'il est dans une rue, sinon le long de sa promenade. */
function fleeFrom(p) {
  p.blk ||= nearestBlock(p.x, p.y); // le bonneteur n'a pas de trottoir avant son premier coup
  p.state = 'flee';
  p.fleeT = Math.max(p.fleeT, rand(150, 210));
  p.free = !p.low && blocks[p.blk.by]?.[p.blk.bx] === p.blk;
  if (p.free) {
    const away = Math.atan2(p.y - p.fy, p.x - p.fx);
    p.fa = (Number.isFinite(away) ? away : p.a) + rand(-0.5, 0.5);
    p.side = rnd() < 0.5 ? 1 : -1;
    return;
  }
  const a = perimPos(p.blk.pr, p.s + 6),
    b = perimPos(p.blk.pr, p.s - 6);
  p.dirS = hyp(a[0] - p.fx, a[1] - p.fy) > hyp(b[0] - p.fx, b[1] - p.fy) ? 1 : -1;
}
/** Se tourne vers l'angle a, à vitesse limitée : plus de demi-tour instantané. */
function turn(p, a, dt, rate = 0.25) {
  p.a += clamp(angDiff(p.a, a), -rate * dt, rate * dt);
}
const LAW = new Set(['cop', 'crs', 'raid', 'mil']);
const isLaw = (p) => LAW.has(p.type);
function copsNear(e, r) {
  for (const c of S.cars) if (c.cop && !c.wreck && hyp(c.x - e.x, c.y - e.y) < r) return true;
  for (const p of S.peds) if (isLaw(p) && p.state !== 'dead' && hyp(p.x - e.x, p.y - e.y) < r) return true;
  return false;
}
const COP_SEES = 840, // ~60 m, sans bâtiment entre les deux
  WITNESS = 560; // ~40 m : un passant appelle le 17 après quelques secondes
/** Un agent ou une voiture de police voit-il le joueur (distance et aucun immeuble entre les deux) ? */
function copSees(P) {
  for (const c of S.cars)
    if (c.cop && !c.wreck && !c.m.beton && hyp(c.x - P.x, c.y - P.y) < COP_SEES && los(c.x, c.y, P.x, P.y))
      return true;
  for (const p of S.peds)
    if (
      isLaw(p) &&
      p.state !== 'dead' &&
      p.state !== 'hold' &&
      hyp(p.x - P.x, p.y - P.y) < COP_SEES &&
      los(p.x, p.y, P.x, P.y)
    )
      return true;
  return false;
}
/** Explosion de `pl` : +2 étoiles seulement si un flic l'a vue ou si un passant a le temps d'appeler. */
function witnessBlast(x, y, pl) {
  const cops = S.cars
    .filter((c) => c.cop && !c.wreck)
    .concat(S.peds.filter((p) => isLaw(p) && p.state !== 'dead'));
  if (cops.some((c) => hyp(c.x - x, c.y - y) < COP_SEES && los(c.x, c.y, x, y))) {
    addWanted(pl, 2, 'Explosion sous les yeux de la police !');
    return;
  }
  if (pl.call) return;
  const p = S.peds.find((p) => p.type === 'civ' && p.state !== 'dead' && hyp(p.x - x, p.y - y) < WITNESS);
  if (!p) return;
  pl.call = { p, x, y, t: 300 };
  say(p, pick(["J'appelle les flics !", 'Allô, le 17 ?!', 'Mais il est fou !']));
}
/** Le témoin appelle, sauf s'il ne peut plus (mort) ou si le joueur est déjà loin. */
function updCall(pl, dt) {
  const c = pl.call;
  if (!c) return;
  c.t -= dt;
  const P = posOf(pl);
  if (c.p.state === 'dead' || hyp(P.x - c.x, P.y - c.y) > 1400) pl.call = null;
  else if (c.t <= 0) {
    pl.call = null;
    addWanted(pl, 2, 'Un témoin a signalé une explosion !');
  }
}
const KNOCK_DOWN = 4.5, // en dessous, le coup fait reculer sans faire tomber
  FLINCH = 14;
/** src : 'player', 'cop', 'car' ou 'boom' ; by : le joueur responsable, s'il y en a un. */
function hitPed(p, dmg, kx, ky, src, kt, by = null) {
  if (p.actor) return p.actor.hit(p, dmg, kx, ky, src, kt, by); // personnage de mission (systems/actorPeds.js)
  if (p.state === 'dead') return;
  if (by) emit('pedHit', p, by); // statistiques des missions
  const alive = p.hp > 0;
  p.hp -= p.type === 'raid' || p.type === 'mil' ? dmg * 0.5 : p.type === 'crs' ? dmg * 0.6 : dmg;
  // les agents équipés sont plus lourds : ils reculent moins
  const mass = p.type === 'civ' || p.type === 'manif' ? 1 : 0.5;
  kx *= mass;
  ky *= mass;
  p.token = false;
  if (p.hp > 0 && hyp(kx, ky) < KNOCK_DOWN) {
    // coup léger (balle, poing) : il sursaute et recule sans tomber
    p.flinch = FLINCH;
    p.hitDir = octant(kx, ky);
    p.kx = kx * 0.6;
    p.ky = ky * 0.6;
    if (p.type === 'civ' || p.type === 'manif') scare(p, p.x - kx * 40, p.y - ky * 40);
  } else {
    p.folk = null; // il ne reprendra pas sa place
    p.vx = p.kdx = kx;
    p.vy = p.kdy = ky;
    p.spin = rand(-0.12, 0.12);
    p.state = 'knock';
    p.timer = Math.max(kt || (hyp(kx, ky) > 3 ? 45 : 14), p.hp > 0 ? 0 : 24);
  }
  if (rnd() < 0.5)
    popText(p.x, p.y - 14, pick(['AÏE !', 'OUILLE !', 'PAF !', 'BOUM !', 'AÏEUH !']), '#ffd93b');
  sfxNear(p.x, p.y, 500, 'hit');
  if (p.bonneteur) bonneteurHit(p, src, by);
  if (alive && p.hp <= 0) {
    if (p.type === 'civ') spawnPickup(p.x, p.y, 'cash', ri(15, 60));
    else if (p.type === 'manif') spawnPickup(p.x, p.y, rnd() < 0.5 ? 'merguez' : 'cash', ri(3, 12));
    else if (p.type === 'cop') {
      const armed = (by || nearestPlayer(p.x, p.y))?.owned.pistol;
      spawnPickup(p.x, p.y, armed ? 'ammo' : 'cash', armed ? 8 : 20);
    } else spawnPickup(p.x, p.y, 'cash', 40);
  }
  if (src === 'player' && by) {
    if (isLaw(p)) {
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
  if (p.night) {
    p.state = 'walk';
    return;
  }
  if (p.type === 'civ') {
    // il se relève et fuit à l'opposé du coup
    p.fx = p.x - (p.kdx || 0) * 40;
    p.fy = p.y - (p.kdy || 0) * 40;
    if (rnd() < 0.5) say(p, pick(CIV_SAY));
    if (!p.low && blocks[p.blk.by]?.[p.blk.bx] === p.blk) fleeFrom(p);
    else {
      p.state = 'return';
      p.fleeT = 200;
    }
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
  if (p.flinch > 0) p.flinch -= dt;
  if (p.kx || p.ky) {
    // recul d'un coup léger, amorti
    p.x += p.kx * dt;
    p.y += p.ky * dt;
    const f = Math.pow(0.82, dt);
    p.kx = Math.abs(p.kx) < 0.02 ? 0 : p.kx * f;
    p.ky = Math.abs(p.ky) < 0.02 ? 0 : p.ky * f;
    collideCircle(p, 0, 0, 6);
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
  if (p.night) return; // gardien du Louvre : systems/heist.js
  if (p.actor) p.actor.think(p, dt);
  else if (p.bonneteur) updBonneteur(p, dt);
  else if (p.type === 'civ') updCiv(p, dt);
  else if (p.type === 'manif') updManif(p, dt);
  else if (p.type === 'crs') updCrs(p, dt);
  else updCop(p, dt);
}
const BONN_SAY = [
  'Où elle est, la dame ?',
  'Facile, facile !',
  'Regarde bien, regarde bien...',
  'Allez, on tente sa chance !',
];
/** Le bonneteur reste derrière sa table, face à la rue, et racole les passants. */
function updBonneteur(p, dt) {
  p.x = p.hx;
  p.y = p.hy;
  p.a = p.ha;
  p.moving = false;
  if (p.sayT <= 0 && rnd() < 0.004 * dt && S.players.some((pl) => hyp(pl.x - p.x, pl.y - p.y) < 260))
    say(p, pick(BONN_SAY));
}
/** Frappé : il lâche sa caisse et file ; un témoin (agent ou passant proche) appelle la police. */
function bonneteurHit(p, src, by) {
  p.bonneteur = false;
  p.blk = nearestBlock(p.x, p.y);
  S.bonnClosed = 60 * 120;
  spawnPickup(p.x, p.y, 'cash', ri(150, 400));
  say(p, 'Ma caisse !');
  if (src !== 'player' || !by) return;
  const seen =
    copsNear(p, 600) ||
    S.peds.some((q) => q.type === 'civ' && q !== p && q.state !== 'dead' && hyp(q.x - p.x, q.y - p.y) < 300);
  if (seen) addWanted(by, 1, 'Un passant a vu tabasser le bonneteur : il appelle le 17 !');
}
function updCiv(p, dt) {
  if (p.folk) return updFolk(p, dt);
  if (p.state === 'queue') return; // file des Restos : systems/restos.js
  if (p.state === 'toast') {
    // tournée générale : on s'arrête, on lève son verre, puis on repart
    p.moving = false;
    if ((p.timer -= dt) <= 0) p.state = 'walk';
    return;
  }
  if (p.state === 'sit') {
    // fidèle assis dans la nef de Notre-Dame : il ne bouge pas
    p.moving = false;
    return;
  }
  if (p.react) {
    // la panique se propage : on réagit un peu après, d'autant plus tard qu'on est loin
    p.react.t -= dt;
    if (p.react.t <= 0) {
      const r = p.react;
      p.react = null;
      scare(p, r.x, r.y);
    }
  }
  if (p.state === 'cower') {
    p.moving = false;
    p.timer -= dt;
    turn(p, Math.atan2(p.fy - p.y, p.fx - p.x), dt, 0.15);
    if (p.timer <= 0) fleeFrom(p);
    return;
  }
  if (p.state === 'flee' && p.free) return runAway(p, dt);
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
      if (p.fleeT > 0) fleeFrom(p);
      else p.state = 'walk';
    } else {
      const sp = Math.min(d, (p.fleeT > 0 ? 2.4 : 1.2) * dt);
      p.x += (dx / d) * sp;
      p.y += (dy / d) * sp;
      turn(p, Math.atan2(dy, dx), dt);
      p.moving = true;
      collideCircle(p, 0, 0, 6);
    }
    return;
  }
  if (p.fleeT > 0) {
    p.fleeT -= dt;
    if (p.fleeT <= 0) p.state = 'walk';
  }
  const fl = p.state === 'flee';
  p.s += p.dirS * (fl ? 2.5 : p.spd * 0.75) * dt;
  const q = perimPos(p.blk.pr, p.s),
    dx = q[0] - p.x,
    dy = q[1] - p.y;
  if (dx || dy) turn(p, Math.atan2(dy, dx), dt, 0.3);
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
    if (tx === null)
      for (const g of S.gas)
        if (inGas(p, g, 30)) {
          tx = g.x;
          ty = g.y;
          break;
        }
    if (tx !== null) return scare(p, tx, ty);
    if (fl) return hearDanger(p, 0, true);
    if (p.react) return;
    const d = dangerNear(p.x, p.y);
    if (d) {
      p.react = { x: d.x, y: d.y, t: (d.dist / SHOT) * 20 + rand(0, 8) };
      return;
    }
    // un voisin qui détale : on ne sait pas pourquoi, mais on suit le mouvement (pas toujours)
    for (const o of S.peds)
      if (
        o.type === 'civ' &&
        o !== p &&
        (o.state === 'flee' || o.state === 'cower') &&
        Math.abs(o.x - p.x) < PANIC_SEE &&
        Math.abs(o.y - p.y) < PANIC_SEE &&
        hyp(o.x - p.x, o.y - p.y) < PANIC_SEE
      ) {
        if (rnd() < 0.6) p.react = { x: o.fx, y: o.fy, t: rand(12, 30) };
        return;
      }
    if (rnd() < 0.002 * dt && S.players.some((pl) => hyp(pl.x - p.x, pl.y - p.y) < 300))
      say(p, pick(CIV_IDLE));
  }
}
const PANIC_SEE = 120; // ~9 m
/** En pleine fuite, les tirs qui continuent prolongent la panique (et la réorientent s'ils sont plus proches). */
function hearDanger(p, dt, now = false) {
  if (!now && (p.scan -= dt) > 0) return;
  p.scan = 12;
  const d = dangerNear(p.x, p.y);
  if (d) scare(p, d.x, d.y);
}
/** Fuite à travers la ville, cap gardé ; contre un mur, il le longe. Puis il revient vers le trottoir le plus proche. */
function runAway(p, dt) {
  const sp = 2.6 * dt,
    ox = p.x,
    oy = p.y;
  turn(p, p.fa, dt, 0.2);
  p.x += Math.cos(p.a) * sp;
  p.y += Math.sin(p.a) * sp;
  collideCircle(p, 0, 0, 6);
  if (hyp(p.x - ox, p.y - oy) < sp * 0.4) p.fa += p.side * 0.5 * dt;
  p.moving = true;
  p.fleeT -= dt;
  hearDanger(p, dt);
  if (p.fleeT > 0) return;
  const b = nearestBlock(p.x, p.y);
  if (b.pr && b.type !== 'periph' && b.type !== 'seine') p.blk = b;
  p.free = false;
  p.fleeT = 0;
  p.state = 'return';
}
function updManif(p, dt) {
  if (p.state === 'flee') {
    p.timer -= dt;
    const dx = p.x - p.fx,
      dy = p.y - p.fy,
      d = hyp(dx, dy) || 1;
    p.x += (dx / d) * 2.3 * dt;
    p.y += (dy / d) * 2.3 * dt;
    turn(p, Math.atan2(dy, dx), dt);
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
    turn(p, Math.atan2(dy, dx), dt);
    p.moving = true;
  } else {
    turn(p, M.dir > 0 ? 0 : PI, dt);
    p.moving = M.pause <= 0;
  }
  collideCircle(p, 0, 0, 7);
  p.scan -= dt;
  if (p.scan <= 0) {
    p.scan = 15;
    for (const g of S.gas)
      if (inGas(p, g)) {
        scare(p, g.x, g.y);
        break;
      }
    const d = dangerNear(p.x, p.y, 300);
    if (d) scare(p, d.x, d.y);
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
    turn(p, Math.atan2(dy, dx), dt);
    p.moving = true;
  } else {
    p.a += angDiff(p.a, PI) * 0.1;
    p.moving = false;
  }
  collideCircle(p, 0, 0, 7);
}
function updCop(p, dt) {
  const pl = chased(p);
  if (!pl) return leave(p, dt);
  const P = posOf(pl);
  // agent de barrage : il tient sa position tant que le joueur n'est pas tout près
  if (p.post && hyp(P.x - p.x, P.y - p.y) > 380) {
    p.moving = false;
    turn(p, Math.atan2(P.y - p.y, P.x - p.x), dt);
    p.cd -= dt;
    const dP = hyp(P.x - p.x, P.y - p.y);
    tryFire(p, pl, dP, !pl.search && dP < COP_SEES && los(p.x, p.y, P.x, P.y), dt);
    return;
  }
  chaseP(p, dt, p.type === 'raid' || p.type === 'mil' ? 1.8 : 1.95);
}
// distance de tir de chaque agent armé : il s'arrête dedans pour viser, recule s'il est trop près
const BAND = { cop: [130, 300], raid: [190, 460], mil: [190, 460] },
  AIM = 24, // ~0,4 s entre l'arme levée et la première balle
  SHOOTERS = [0, 2, 2, 3, 4, 5, 5]; // agents qui tirent en même temps sur un joueur, selon ses étoiles
/**
 * Jeton de tir : seuls quelques agents tirent à la fois sur un même joueur ; un agent rend le sien après
 * sa rafale et attend un peu avant d'en redemander un, pour laisser tirer les autres.
 */
function takeToken(p, pl) {
  if (p.token) return true;
  if (p.tokCd > 0) return false;
  let n = 0;
  for (const q of S.peds) if (q.token && q.target === pl && q.state !== 'dead' && q.state !== 'knock') n++;
  if (n >= SHOOTERS[Math.min(pl.wanted, SHOOTERS.length - 1)]) return false;
  p.token = true;
  return true;
}
/** L'agent qui voit le joueur prend un jeton, lève son arme, puis tire. */
function tryFire(p, pl, dP, sees, dt) {
  if (p.tokCd > 0) p.tokCd -= dt;
  p.seenT = sees ? 0 : (p.seenT || 0) + dt;
  const raid = p.type === 'raid' || p.type === 'mil',
    range = p.rocket ? 650 : raid ? 520 : 360;
  if (!DISPATCH[pl.wanted].shoot || !sees || dP > range || !takeToken(p, pl)) {
    if (p.seenT > 20 || dP > range) {
      p.token = false;
      p.aimT = 0;
    }
    p.aim = false;
    return;
  }
  p.aim = true;
  p.aimT = (p.aimT || 0) + dt * (p.moving ? 0.5 : 1);
  if (p.aimT < AIM || !fire(p, pl, dP)) return;
  p.token = false;
  p.tokCd = rand(30, 70);
  p.aimT = AIM * 0.5;
}
/** Bout du canon d'un agent tourné vers le cap a, à la distance d de lui. */
const gunAt = (p, a, d) => ({
  x: p.x + Math.cos(a) * d,
  y: p.y + Math.sin(a) * d,
  z: feetOf(p) + MUZZLE,
});
/** Montée du tir vers le joueur, au buste s'il est à pied, dans la carrosserie s'il est en voiture. */
const upTo = (gun, pl, d) => climb(gun.z, pl.car ? feetOf(pl.car) + 8 : feetOf(pl) + 12, d - 10);
/** Tir selon le niveau de `pl` : pistolet à partir de 2 étoiles, rafales de fusil d'assaut pour le RAID. Vrai s'il a tiré. */
function fire(p, pl, dP) {
  const lvl = DISPATCH[pl.wanted];
  if (!lvl.shoot || p.cd > 0) return false;
  const P = posOf(pl),
    raid = p.type === 'raid' || p.type === 'mil';
  if (p.rocket && dP > 120 && dP < 650) {
    // roquette : lente, explose à l'impact
    const a = Math.atan2(P.y - p.y, P.x - p.x) + rand(-0.05, 0.05),
      gun = gunAt(p, a, 12);
    spawnBullet(gun, a, upTo(gun, pl, dP), 9, { owner: 'cop', dmg: 40, life: 80, boom: 110 });
    lightFlash(gun.x, gun.y, 70, 9, FLASH_COL.muzzle, 1, gun.z);
    p.cd = rand(170, 230);
    sfxNear(p.x, p.y, 700, 'weapon', 'lrac');
    alarm(p.x, p.y);
    return true;
  }
  if (dP > (raid ? 520 : 360)) return false;
  const a0 = Math.atan2(P.y - p.y, P.x - p.x);
  const mil = p.type === 'mil';
  for (let k = 0; k < (mil ? 4 : raid ? 3 : 1); k++) {
    const a = a0 + rand(-0.13, 0.13),
      gun = gunAt(p, a, 10);
    spawnBullet(gun, a, upTo(gun, pl, dP) + rand(-0.02, 0.02), raid ? 14 : 12, {
      owner: 'cop',
      dmg: mil ? 13 : raid ? 12 : 9,
    });
  }
  const at = gunAt(p, a0, 12);
  lightFlash(at.x, at.y, 45, 5, FLASH_COL.muzzle, 1, at.z);
  p.cd = raid ? rand(60, 80) : pl.wanted >= 3 ? rand(40, 60) : rand(55, 85);
  if (raid) sfxNear(p.x, p.y, 600, 'weapon', mil ? 'famas' : 'aa52');
  else sfxNear(p.x, p.y, 600, 'gun', 0.45);
  alarm(p.x, p.y);
  return true;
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
  turn(p, Math.atan2(dy, dx), dt);
  p.moving = true;
  p.aim = false;
  p.token = false;
  collideCircle(p, 0, 0, 7);
  if (d > 1100) p.remove = true;
}
function chaseP(p, dt, spd) {
  const pl = p.target;
  if (!pl || pl.over) {
    p.moving = false;
    p.aim = false;
    return;
  }
  // en fouille, chacun inspecte son coin autour de la dernière position connue, sans courir
  const search = pl.search,
    P = search ? searchPoint(p, pl.lkx, pl.lky, rnd, searchSpread(pl.calm) * 0.6) : posOf(pl),
    nav = navTarget(p, P),
    tx = nav ? nav.x : P.x,
    ty = nav ? nav.y : P.y,
    dx = tx - p.x,
    dy = ty - p.y,
    d = hyp(dx, dy),
    dP = hyp(P.x - p.x, P.y - p.y),
    sees = !search && dP < COP_SEES && los(p.x, p.y, P.x, P.y),
    band = BAND[p.type];
  if (search) spd *= 0.6;
  // agent armé qui voit le joueur à portée de tir : il s'arrête pour viser, ou recule s'il est trop près
  const shooting = band && sees && DISPATCH[pl.wanted].shoot && dP < band[1],
    back = shooting && dP < band[0] * 0.6;
  if (back) {
    p.x -= ((P.x - p.x) / (dP || 1)) * spd * 0.45 * dt;
    p.y -= ((P.y - p.y) / (dP || 1)) * spd * 0.45 * dt;
    p.moving = true;
  } else if (!shooting && dP > (pl.car ? 28 : 15) && d > 1) {
    p.x += (dx / d) * spd * dt;
    p.y += (dy / d) * spd * dt;
    p.moving = true;
  } else p.moving = false;
  turn(p, nav && !shooting ? Math.atan2(dy, dx) : Math.atan2(P.y - p.y, P.x - p.x), dt);
  collideCircle(p, 0, 0, 7);
  p.cd -= dt;
  if (search) {
    p.aim = false;
    p.token = false;
    if (rnd() < 0.002 * dt)
      say(p, pick(['Il est passé par où ?', 'Fouillez le secteur !', "On l'a perdu..."]));
    return;
  }
  if (p.type === 'crs') {
    if (dP < 24 && p.cd <= 0) {
      p.cd = 55;
      if (pl.car) carDamage(pl.car, 4);
      else {
        hurtPlayer(pl, 9, false, null, pl.x - p.x, pl.y - p.y);
        popText(pl.x, pl.y - 16, 'MATRAQUE !', '#ff6b6b');
      }
      sfxNear(p.x, p.y, 500, 'hit');
    } else if (sees && pl.wanted >= 3 && dP < 380 && dP > 100 && p.cd <= 0 && rnd() < 0.02 * dt) {
      throwNade(p, p.x, p.y, P.x + rand(-30, 30), P.y + rand(-30, 30));
      p.cd = 120;
    } else if (sees && pl.wanted >= 4 && dP < 420 && dP > 60 && p.cd <= 0 && rnd() < 0.03 * dt) {
      // LBD (flash-ball) : balle en caoutchouc, moins mortelle mais qui fait mal
      const a = Math.atan2(P.y - p.y, P.x - p.x) + rand(-0.08, 0.08);
      const gun = gunAt(p, a, 10);
      spawnBullet(gun, a, upTo(gun, pl, dP), 10, { owner: 'cop', dmg: 14 });
      p.cd = 90;
      sfxNear(p.x, p.y, 600, 'gun', 0.3);
      alarm(p.x, p.y);
    }
  } else tryFire(p, pl, dP, sees, dt);
  if (rnd() < 0.003 * dt) say(p, pick(p.type === 'crs' ? CRS_SAY : p.type === 'mil' ? MIL_SAY : COP_SAY));
}
/** Une promenade passe-t-elle assez près du point P pour y faire apparaître un passant ? */
const nearWalk = ({ pr }, P) =>
  P.x > pr.x0 - 1300 && P.x < pr.x1 + 1300 && P.y > pr.y0 - 1300 && P.y < pr.y1 + 1300;
function spawnCiv(P, init) {
  for (let t = 0; t < 12; t++) {
    const pb = nearestBlock(P.x, P.y);
    let b = blocks[clamp(pb.by + ri(-1, 1), 0, NB - 1)][clamp(pb.bx + ri(-1, 1), 0, NB - 1)];
    // côté Seine, les passants se promènent sur les ponts et sur les quais bas, surtout si un joueur y est
    if (b.type === 'seine' || (P.low && rnd() < 0.5))
      b = rnd() < (P.low ? 0.2 : 0.5) ? pick(BRIDGE_WALKS) : pick(QUAY_WALKS.filter((w) => nearWalk(w, P)));
    if (!b) continue;
    // touristes sur le parvis, flâneurs dans les rues piétonnes
    if (b.type === 'notredame' && rnd() < 0.7) b = PARVIS_WALK;
    else if (b.type === 'louvre' && rnd() < 0.6) b = LOUVRE.walk;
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
  MIL_SAY,
  AIM,
  SHOOTERS,
  copSees,
  copsNear,
  freeSlot,
  hitPed,
  isLaw,
  makePed,
  say,
  spawnCiv,
  spawnCrs,
  spawnManif,
  updCall,
  updPed,
  witnessBlast,
};
