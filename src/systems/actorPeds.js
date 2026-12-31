// Personnages de mission : ennemis et gardiens, protégés, passants à filer. Vitesses en unités par image à 60 i/s
// (un passant ~0,6, le joueur qui marche 2,1, qui court 3,3). Chaque personnage porte un crochet, ped.actor, dont
// updPed appelle think() et hitPed appelle hit().
import { sfxNear } from '../core/sfx.js';
import { S, posOf } from '../core/state.js';
import { PI, TAU, angDiff, clamp, hyp, octant, pick, rand, rnd } from '../core/utils.js';
import { feetOf } from '../entities/jump.js';
import { makePed, say } from '../entities/peds.js';
import { addWanted, hurtPlayer } from '../entities/player.js';
import { carDamage } from '../entities/vehicles.js';
import { collideCircle, insideSolid, los } from '../world/city.js';
import { offMap } from '../world/interiors.js';
import { inLouvre } from '../world/louvre.js';
import { HALF_CONE, SIGHT, clearView, spots } from '../world/louvreHeist.js';
import { navTarget } from '../world/navigation.js';
import { aliveTarget, inTeam, isPlayer, leaderOf, living, spotOf, teamOf } from './actorCrew.js';
import { propBlocks, pushOutOfProps } from './actorProps.js';
import { MUZZLE, climb, hitsWorld } from './ballistics.js';
import { BOATS } from './boats.js';
import { alarm, dangerNear } from './danger.js';
import { FLASH_COL, lightFlash, popText, spawnBullet } from './effects.js';

/** Armes : reach pour le corps à corps ; range et band (distance tenue) pour les tirs ; hp par défaut. */
const ARMS = {
  fists: { reach: 22, dmg: 7, cd: 40, hp: 70 },
  bat: { reach: 32, dmg: 13, cd: 55, hp: 80 },
  pistol: {
    range: 360,
    band: [110, 240],
    dmg: 7,
    spread: 0.09,
    n: 1,
    cd: [55, 85],
    sp: 13,
    life: 45,
    hp: 60,
  },
  // prettier-ignore
  shotgun: { range: 230, band: [60, 150], dmg: 6, spread: 0.2, n: 5, cd: [90, 130], sp: 13, life: 22, hp: 80 },
  rifle: {
    range: 520,
    band: [180, 380],
    dmg: 7,
    spread: 0.08,
    n: 3,
    cd: [90, 130],
    sp: 16,
    life: 45,
    hp: 90,
  },
};
const SHOT_SOUND = { pistol: ['gun', 0.45], shotgun: ['weapon', 'shotgun'], rifle: ['weapon', 'famas'] };
const AIM = 35, // ~0,6 s entre l'arme levée et le premier tir : le temps de se mettre à couvert
  TOKENS = 3, // ennemis qui tirent en même temps sur une même cible
  ENGAGE = 520, // un ennemi agressif attaque de lui-même à cette distance, s'il voit
  HOSTILE_T = 60 * 30; // un joueur extérieur qui attaque reste pris pour cible 30 s

const FIGHT_SAY = ['Chopez-le !', 'Il est là !', "Tu vas pas t'en sortir !", 'Reviens ici !', 'Feu !'];
const GUARD_SAY = ['Hé ! Toi, là-bas !', 'Arrête-toi !', 'On a un intrus !', "C'est privé, ici !"];
const OUCH = ['AÏE !', 'OUILLE !', 'PAF !', 'MAMAN !'];

/* ---------- vue et déplacements ---------- */

const EYES = 18; // hauteur du regard au-dessus des pieds
/** Vue entre deux points d'altitudes différentes (quai bas, pont d'un bateau, tablier) : le trajet d'une balle. */
function airClear(p, q) {
  const z0 = feetOf(p) + EYES,
    z1 = feetOf(q) + EYES,
    n = Math.ceil(hyp(q.x - p.x, q.y - p.y) / 14);
  for (let i = 1, was = z0; i < n; i++) {
    const t = i / n,
      z = z0 + (z1 - z0) * t;
    if (hitsWorld(p.x + (q.x - p.x) * t, p.y + (q.y - p.y) * t, z, was)) return false;
    was = z;
  }
  return true;
}
/** `p` voit-il `q` ? La géométrie du Louvre dedans, celle de la ville dehors, plus les objets massifs. */
function sight(p, q) {
  // au bord de l'eau, los() prendrait le vide des quais et la Seine pour des murs
  const below = p.low || q.low || feetOf(p) < 0 || feetOf(q) < 0,
    clear = inLouvre(p.x, p.y)
      ? clearView(p.x, p.y, q.x, q.y)
      : below
        ? airClear(p, q)
        : los(p.x, p.y, q.x, q.y);
  return clear && !propBlocks(p.x, p.y, q.x, q.y);
}
/** Jusqu'où un gardien voit dans la direction a, pour dessiner son champ : on ne teste que chaque nouveau pas. */
function sightReach(p, a, range) {
  const inside = inLouvre(p.x, p.y);
  let d = 0,
    x = p.x,
    y = p.y;
  while (d < range) {
    const next = Math.min(range, d + 10),
      nx = p.x + Math.cos(a) * next,
      ny = p.y + Math.sin(a) * next;
    if ((inside ? !clearView(x, y, nx, ny) : insideSolid(nx, ny)) || propBlocks(x, y, nx, ny)) break;
    [d, x, y] = [next, nx, ny];
  }
  return d;
}
const turn = (p, a, dt, rate = 0.2) => (p.a += clamp(angDiff(p.a, a), -rate * dt, rate * dt));
const face = (p, q, dt) => turn(p, Math.atan2(q.y - p.y, q.x - p.x), dt, 0.3);

/** Un pas vers T : par les rues s'il est loin, en longeant l'obstacle s'il coince. Vrai à l'arrivée. */
function walkTo(p, T, spd, dt, stop = 6) {
  const d = hyp(T.x - p.x, T.y - p.y);
  if (d <= stop) {
    p.moving = false;
    return true;
  }
  const A = p.actor;
  let { x: tx, y: ty } = T;
  // en bas, pas de rue à suivre : on longe le quai
  if (!p.low && !offMap(p.x, p.y) && d > 200) {
    const nav = navTarget(p, T);
    if (nav && hyp(nav.x - p.x, nav.y - p.y) > 20) ({ x: tx, y: ty } = nav);
  }
  let h = Math.atan2(ty - p.y, tx - p.x);
  if (A.detourT > 0) {
    A.detourT -= dt;
    h = A.detour;
  }
  const ox = p.x,
    oy = p.y,
    st = Math.min(spd * dt, d);
  p.x += Math.cos(h) * st;
  p.y += Math.sin(h) * st;
  collideCircle(p, 0, 0, 7);
  pushOutOfProps(p, 7);
  // coincé contre un mur pendant le pas, ou ramené en arrière depuis le pas d'avant par une voiture à l'arrêt
  const held = A.fromX !== undefined && hyp(ox - A.fromX, oy - A.fromY) < st * 0.5;
  A.fromX = ox;
  A.fromY = oy;
  A.stall =
    held || hyp(p.x - ox, p.y - oy) < st * 0.5 ? (A.stall || 0) + dt : Math.max(0, (A.stall || 0) - dt);
  if (A.stall > 8) {
    A.stall = 0;
    if (++A.blocks > 3) {
      A.side *= -1;
      A.blocks = 0;
    }
    A.detour = h + A.side * rand(1.1, 1.8);
    A.detourT = rand(20, 45);
  }
  turn(p, h, dt, 0.3);
  p.moving = true;
  return false;
}
/** Suit la liste de points A.path ; vrai tant qu'il reste du chemin. */
function walkPath(p, spd, dt) {
  const A = p.actor,
    path = A.path;
  if (!path?.length || A.arrived) {
    p.moving = false;
    return false;
  }
  if (A.pause > 0) {
    A.pause -= dt;
    p.moving = false;
    return true;
  }
  if (!walkTo(p, path[A.i], spd, dt, 8)) return true;
  A.i += A.dir;
  if (A.i >= path.length || A.i < 0) {
    if (A.loop) A.i = 0;
    else if (A.patrol && path.length > 1) {
      A.dir *= -1;
      A.i += 2 * A.dir;
      A.pause = 70;
    } else {
      A.arrived = true;
      A.i = path.length - 1;
    }
  }
  return true;
}

/* ---------- création et dégâts ---------- */

const LOOK_KEYS = [
  'skin',
  'shirt',
  'hair',
  'pants',
  'hat',
  'hatColor',
  'helmet',
  'hairStyle',
  'stripes',
  'baguette',
  'acc',
  'accColor',
  'size',
];

/** Champ de vision : angle total en radians (en degrés au-delà de 7). */
const cone = (g, range) => ({
  range: g.range || range,
  half: g.fov ? (g.fov > 7 ? (g.fov * PI) / 360 : g.fov / 2) : HALF_CONE,
  disguise: g.disguise || null,
});

/** Ajoute à S.peds un personnage de rôle 'foe', 'ally' ou 'walker', en `at`, selon les options `o`. */
function spawnPed(crew, key, role, at, o) {
  const p = makePed('actor', at.x, at.y);
  Object.assign(p, { hat: null, acc: null, stripes: false, baguette: false });
  for (const k of LOOK_KEYS) if (o.look?.[k] !== undefined) p[k] = o.look[k];
  p.weapon = Object.hasOwn(ARMS, o.weapon) ? o.weapon : 'fists';
  p.hp = p.maxHp = o.hp || (role === 'foe' ? ARMS[p.weapon].hp : role === 'walker' ? 60 : 100);
  p.state = 'hold';
  p.a = at.a ?? o.angle ?? p.a;
  const g = o.guard || (o.wary ? {} : null);
  p.actor = {
    crew,
    key,
    role,
    marker: o.marker,
    side: rnd() < 0.5 ? 1 : -1,
    blocks: 0,
    cd: rand(10, 50),
    scan: rand(0, 20),
    home: { x: at.x, y: at.y, a: p.a },
    path: role === 'foe' ? o.guard?.path || o.path || null : o.path || null,
    i: 0,
    dir: 1,
    speed: o.speed,
    loop: !!o.loop,
    patrol: role === 'foe',
    follow: o.follow !== false,
    aggressive: o.aggressive !== false,
    engageR: o.range || ENGAGE,
    guard: g && role !== 'ally' ? cone(g, role === 'walker' ? 260 : SIGHT) : null,
    lookT: rand(200, 400),
    say: o.say || null,
    wanted: o.wanted || 0,
    boat: o.boat,
    offset: o.offset || { u: 0, v: 0 },
    think: THINK[role],
    hit: actorHit,
  };
  p.coneHalf = p.actor.guard?.half;
  if (p.actor.guard && role === 'foe') p.cone = p.actor.guard.range;
  if (p.actor.boat !== undefined) rideBoat(p);
  else collideCircle(p, 0, 0, 7);
  S.peds.push(p);
  return p;
}

/**
 * Met un ennemi en alerte contre `by`, et prévient ses camarades proches. Abattu, il ne fait que les prévenir ;
 * à terre, il retient l'alerte mais reste couché le temps de se relever.
 */
function engage(p, by, spread = 320) {
  const A = p.actor;
  if (A.role !== 'foe') return;
  const dead = p.hp <= 0 || p.state === 'dead';
  if (!dead && by && (!A.target || A.lost > 60)) {
    A.target = by;
    const P = spotOf(by);
    A.lx = P.x;
    A.ly = P.y;
  }
  if (A.engaged) return;
  if (!dead) {
    A.engaged = true;
    A.lost = 0;
    p.cone = 0;
    if (p.state !== 'knock') p.state = 'chase';
    if (rnd() < 0.5) say(p, pick(A.say || (A.guard ? GUARD_SAY : FIGHT_SAY)));
  }
  if (spread)
    for (const q of S.peds)
      if (q !== p && q.actor?.crew === A.crew && q.hp > 0 && hyp(q.x - p.x, q.y - p.y) < spread)
        engage(q, by, 0);
}

/** Coups, balles, chocs et explosions : pas d'argent ni d'objets, et pas d'étoiles sauf demande de la mission. */
function actorHit(p, dmg, kx, ky, src, kt, by = null) {
  const A = p.actor,
    crew = A.crew;
  if (p.state === 'dead' || p.hp <= 0 || p.state === 'ride') return;
  const team = !!by && inTeam(crew, by);
  // aucun joueur ne blesse un protégé ; un passant à filer, seule l'équipe le peut
  if (by && (A.role === 'ally' || (A.role === 'walker' && !team))) dmg = 0;
  const alive = p.hp > 0;
  p.hp -= dmg;
  kx *= 0.6;
  ky *= 0.6;
  if (p.hp > 0 && (hyp(kx, ky) < 3 || A.role === 'ally')) {
    p.flinch = 14;
    p.hitDir = octant(kx, ky);
    p.kx = kx * 0.6;
    p.ky = ky * 0.6;
  } else {
    p.vx = p.kdx = kx;
    p.vy = p.kdy = ky;
    p.spin = rand(-0.12, 0.12);
    p.state = 'knock';
    p.timer = Math.max(kt || (hyp(kx, ky) > 3 ? 45 : 14), p.hp > 0 ? 0 : 24);
    p.aim = false;
  }
  if (dmg > 0 && rnd() < 0.5) popText(p.x, p.y - 14, pick(OUCH), '#ffd93b');
  sfxNear(p.x, p.y, 500, 'hit');
  if (by && !team && A.role === 'foe') crew.hostile.set(by, S.time);
  if (A.role === 'foe') {
    A.hurt = 90;
    A.aimT = 0;
    A.lastBy = by;
    engage(p, by);
    if (alive && p.hp <= 0 && A.wanted && by)
      addWanted(by, A.wanted, 'Un règlement de comptes en pleine rue !');
  } else if (A.role === 'walker' && by && team) A.flee = by;
}

/* ---------- ennemis et gardiens ---------- */

/** Cibles d'une équipe d'ennemis : les joueurs de la partie, ses protégés, et les extérieurs qui l'attaquent. */
function targetsOf(crew) {
  const out = teamOf(crew).filter((pl) => !pl.over);
  for (const [pl, t] of crew.hostile)
    if (isPlayer(pl) && !pl.over && S.time - t < HOSTILE_T && !out.includes(pl)) out.push(pl);
  for (const a of crew.list.values())
    if (a.kind === 'ped' && a.e.actor.role === 'ally' && living(a) && a.e.state !== 'ride') out.push(a.e);
  return out;
}

function retarget(p) {
  const A = p.actor;
  if (A.forced && aliveTarget(A.forced)) {
    A.target = A.forced;
    return;
  }
  let best = null,
    score = Infinity;
  for (const t of targetsOf(A.crew)) {
    const P = spotOf(t),
      d = hyp(P.x - p.x, P.y - p.y);
    if (d > (A.engaged ? 1400 : A.engageR)) continue;
    const s =
      d +
      (sight(p, P) ? 0 : 500) -
      (t === A.target ? 80 : 0) -
      (t === A.lastBy ? 160 : 0) +
      (isPlayer(t) ? 0 : 60);
    if (s < score) {
      score = s;
      best = t;
    }
  }
  A.target = best || (A.target && aliveTarget(A.target) ? A.target : null);
}
/** Un point proche d'où la cible P ne voit plus p, et qu'il rejoint tout droit. */
function findCover(p, P) {
  if (p.low || p.actor.boat !== undefined) return null; // rien où se cacher sur un quai ou un pont de bateau
  const a0 = rnd() * TAU;
  for (const r of [34, 70])
    for (let i = 0; i < 10; i++) {
      const a = a0 + (i * TAU) / 10,
        q = { x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r };
      if (!insideSolid(q.x, q.y) && los(p.x, p.y, q.x, q.y) && !sight(q, P)) return q;
    }
  return null;
}
function canShoot(p, t) {
  let n = 0;
  for (const q of S.peds) if (q !== p && q.actor?.token === t && q.hp > 0 && q.state !== 'knock') n++;
  return n < TOKENS;
}
function shoot(p, t, P, d, owner = 'foe', power = 1) {
  const w = ARMS[p.weapon],
    a0 = Math.atan2(P.y - p.y, P.x - p.x),
    // en marchant, ou sur une cible qui file, on vise moins bien
    spread = w.spread * (p.moving ? 1.7 : 1) * (t.car && Math.abs(t.car.fwd) > 3 ? 1.6 : 1),
    z = feetOf(p) + MUZZLE,
    to = t.car ? feetOf(t.car) + 8 : feetOf(P) + 12;
  for (let k = 0; k < w.n; k++) {
    const a = a0 + rand(-spread, spread),
      gun = { x: p.x + Math.cos(a) * 10, y: p.y + Math.sin(a) * 10, z };
    spawnBullet(gun, a, climb(z, to, d - 10) + rand(-0.02, 0.02), w.sp, {
      owner,
      dmg: w.dmg * power,
      life: w.life,
      crew: p.actor.crew,
    });
  }
  lightFlash(p.x + Math.cos(a0) * 12, p.y + Math.sin(a0) * 12, 45, 5, FLASH_COL.muzzle, 1, z);
  sfxNear(p.x, p.y, 700, ...SHOT_SOUND[p.weapon]);
  alarm(p.x, p.y);
  p.actN = (p.actN || 0) + 1;
}
function strike(p, t) {
  const w = ARMS[p.weapon],
    P = spotOf(t),
    dx = P.x - p.x,
    dy = P.y - p.y,
    d = hyp(dx, dy) || 1;
  p.actN = (p.actN || 0) + 1;
  popText(P.x, P.y - 16, p.weapon === 'bat' ? 'SHBLAM !' : 'PAF !', '#ff6b6b');
  sfxNear(p.x, p.y, 500, 'hit');
  if (t.car) carDamage(t.car, w.dmg * 0.3);
  else if (isPlayer(t)) hurtPlayer(t, w.dmg, false, null, dx, dy);
  else if (t.broken !== undefined) t.hit(w.dmg, null);
  else t.actor.hit(t, w.dmg, (dx / d) * 2, (dy / d) * 2, 'foe');
}

/** Combat : approcher, tenir sa distance en tournant autour, se mettre à couvert, tirer ou frapper. */
function fight(p, dt) {
  const A = p.actor,
    t = A.target,
    P = spotOf(t),
    w = ARMS[p.weapon],
    d = hyp(P.x - p.x, P.y - p.y);
  if ((A.look = (A.look || 0) - dt) <= 0 || A.sees === undefined) {
    A.look = 8;
    A.sees = d < 60 || (d < 1000 && sight(p, P));
  }
  if (A.sees) {
    A.lx = P.x;
    A.ly = P.y;
    A.lost = 0;
  } else A.lost += dt;
  p.state = 'chase';
  p.aim = false;
  if (A.hurt > 0) A.hurt -= dt;
  A.cd -= dt;
  const spd = A.speed || 1.7;
  if (!A.sees && A.lost > 30) {
    // perdu de vue : il va voir au dernier endroit, puis abandonne
    A.token = null;
    A.aimT = 0;
    const there = walkTo(p, { x: A.lx ?? P.x, y: A.ly ?? P.y }, spd, dt, 20);
    if ((there && A.lost > 240) || A.lost > 900) Object.assign(A, { engaged: false, sus: 0, target: null });
    return;
  }
  if (!w.range) {
    const reach = w.reach + (t.car ? t.car.m.w / 2 : 0) + (t.broken !== undefined ? t.r : 0);
    if (d > reach) walkTo(p, P, spd * 1.25, dt, reach - 4);
    else {
      p.moving = false;
      face(p, P, dt);
      if (A.cd <= 0) {
        A.cd = w.cd * rand(0.8, 1.3);
        strike(p, t);
      }
    }
    return;
  }
  if (A.cover) {
    // à couvert : il y court, se baisse un moment, puis ressort
    A.token = null;
    A.aimT = 0;
    if (walkTo(p, A.cover, spd * 1.3, dt, 6)) {
      face(p, P, dt);
      p.state = 'cower';
      if ((A.coverT -= dt) <= 0) {
        A.cover = null;
        A.coverCd = rand(150, 300);
      }
    }
    return;
  }
  if (A.coverCd > 0) A.coverCd -= dt;
  else if (A.sees && (A.hurt > 0 || rnd() < (p.hp < p.maxHp * 0.5 ? 0.012 : 0.002) * dt)) {
    A.cover = findCover(p, P);
    A.coverT = rand(50, 110);
    A.coverCd = 120;
    if (A.cover) return;
  }
  const [near, far] = w.band;
  if (d > far || !A.sees) walkTo(p, P, spd * 1.2, dt);
  else {
    // à bonne distance : il recule si on lui fonce dessus, sinon il tourne autour
    const a = Math.atan2(p.y - P.y, p.x - P.x);
    A.strafeT = (A.strafeT || 0) - dt;
    if (A.strafeT <= 0) {
      A.strafeT = rand(60, 160);
      A.side = rnd() < 0.5 ? 1 : -1;
      A.still = rnd() < 0.35;
    }
    if (d < near) walkTo(p, { x: p.x + Math.cos(a) * 60, y: p.y + Math.sin(a) * 60 }, spd * 0.8, dt);
    else if (!A.still) {
      const b = a + A.side * 0.4;
      walkTo(p, { x: P.x + Math.cos(b) * d, y: P.y + Math.sin(b) * d }, spd * 0.55, dt);
    } else p.moving = false;
    face(p, P, dt);
  }
  if (!A.sees || d > w.range) {
    A.token = null;
    A.aimT = 0;
    return;
  }
  if (!A.token && canShoot(p, t)) A.token = t;
  if (!A.token) return;
  p.aim = true;
  face(p, P, dt);
  A.aimT = (A.aimT || 0) + dt;
  if (A.aimT < AIM || A.cd > 0) return;
  shoot(p, t, P, d);
  A.cd = rand(...w.cd);
  if (rnd() < 0.35) {
    A.token = null;
    A.aimT = AIM / 2;
  }
}

/** Gardien : ce qu'il voit fait monter sa méfiance ; à 1, il donne l'alerte. */
function watch(p, dt) {
  const A = p.actor,
    G = A.guard;
  let seen = Infinity,
    who = null;
  for (const t of targetsOf(A.crew)) {
    if (!isPlayer(t)) continue;
    const P = posOf(t),
      d = spots(p, P, G.range, G.half, () => sight(p, P));
    if (d < seen) {
      seen = d;
      who = t;
    }
  }
  A.sus = A.sus || 0;
  if (who) {
    const car = who.car,
      running = car ? Math.abs(car.fwd) > 2 : who.moving && who.cmd?.run;
    let rate = 0.007 * (1 + 2 * (1 - seen / G.range) + (running ? 1.5 : 0));
    // déguisé (le bleu de travail de la friperie), on ne se méfie pas tant qu'on ne court pas et qu'on garde ses
    // distances
    if (G.disguise && who.look === G.disguise && !running && !car && seen > 40) rate *= 0.12;
    A.sus = Math.min(1, A.sus + rate * dt);
    A.lx = who.x;
    A.ly = who.y;
    A.who = who;
  } else A.sus = Math.max(0, A.sus - 0.004 * dt);
  const noise = dangerNear(p.x, p.y, G.range + 80);
  if (noise) {
    A.sus = Math.max(A.sus, noise.dist < 160 ? 1 : 0.5);
    A.lx = noise.x;
    A.ly = noise.y;
  }
  if (A.sus >= 1) engage(p, A.who || targetsOf(A.crew)[0] || null, 400);
}

/** Ronde d'un gardien, ou surveillance sur place en balayant du regard. */
function patrol(p, dt) {
  const A = p.actor;
  p.state = 'hold';
  p.aim = false;
  p.cone = A.guard.range;
  if (A.sus > 0.25 && A.lx !== undefined) {
    // méfiant : il s'arrête et regarde par là
    p.moving = false;
    face(p, { x: A.lx, y: A.ly }, dt);
  } else if (A.path?.length > 1) walkPath(p, A.speed || 0.7, dt);
  else if (hyp(p.x - A.home.x, p.y - A.home.y) > 20) walkTo(p, A.home, 0.9, dt, 10);
  else {
    p.moving = false;
    turn(p, A.home.a + Math.sin(S.time / 140 + p.id) * 0.8, dt, 0.03);
  }
}

function thinkFoe(p, dt) {
  const A = p.actor,
    lurking = () => A.guard && !A.engaged;
  if (A.boat !== undefined) rideBoat(p);
  if ((A.scan -= dt) <= 0) {
    A.scan = 20;
    // un gardien ne choisit sa cible qu'en alerte
    if (!lurking()) {
      retarget(p);
      if (!A.engaged && A.aggressive && A.target) {
        const P = spotOf(A.target);
        if (hyp(P.x - p.x, P.y - p.y) < A.engageR && sight(p, P)) engage(p, A.target);
      }
    }
  }
  if (lurking()) {
    watch(p, dt);
    if (lurking()) return patrol(p, dt);
  }
  p.cone = 0;
  if (A.engaged && (!A.target || !aliveTarget(A.target))) {
    A.target = null;
    retarget(p);
    if (!A.target) A.engaged = false;
  }
  if (A.engaged) {
    const x = p.x,
      y = p.y;
    fight(p, dt);
    // sur un bateau, on ne quitte pas sa place
    if (A.boat !== undefined) Object.assign(p, { x, y, moving: false });
    else separate(p);
    return;
  }
  p.aim = false;
  A.token = null;
  p.state = 'hold';
  if (A.path) walkPath(p, A.speed || 0.8, dt);
  else if (A.boat === undefined && hyp(p.x - A.home.x, p.y - A.home.y) > 30) walkTo(p, A.home, 1, dt, 20);
  else p.moving = false;
}
/** Les camarades ne s'empilent pas les uns sur les autres. */
function separate(p) {
  for (const q of S.peds) {
    if (q === p || q.actor?.crew !== p.actor.crew || q.hp <= 0 || q.state === 'ride') continue;
    const dx = p.x - q.x,
      dy = p.y - q.y,
      d = hyp(dx, dy);
    if (d < 14 && d > 0.01) {
      p.x += (dx / d) * (14 - d) * 0.3;
      p.y += (dy / d) * (14 - d) * 0.3;
      collideCircle(p, 0, 0, 6);
    }
  }
}
/** Tireur sur un bateau : à sa place sur le pont, qui l'emporte. */
function rideBoat(p) {
  const A = p.actor,
    b = BOATS[A.boat];
  if (!b) return;
  p.x = b.x + b.dir * A.offset.u;
  p.y = b.y + A.offset.v;
  p.low = false;
}

/* ---------- protégés ---------- */

/** Places passagers d'un véhicule (le conducteur est compté à part). */
const seatsOf = (c) => (c.m.scooter ? (c.m.moto === 'velo' ? 0 : 1) : c.m.body ? 1 : 3);
function freeSeat(c) {
  const taken = new Set(S.peds.filter((p) => p.state === 'ride' && p.actor?.car === c).map((p) => p.seat));
  for (let i = 0; i < seatsOf(c); i++) if (!taken.has(i)) return i;
  return -1;
}
/** Point à côté de la voiture : k = 1 côté passager, -1 côté conducteur. */
const doorSide = (c, k) => ({
  x: c.x - Math.sin(c.a) * k * (c.m.w / 2 + 12),
  y: c.y + Math.cos(c.a) * k * (c.m.w / 2 + 12),
});
function board(p, c) {
  const seat = freeSeat(c);
  if (seat < 0) return false;
  Object.assign(p, { state: 'ride', seat, moving: false, aim: false, x: c.x, y: c.y, z: 0 });
  p.actor.car = c;
  p.actor.leaveT = 0;
  sfxNear(c.x, c.y, 300, 'thump');
  return true;
}
function leaveCar(p) {
  const A = p.actor,
    c = A.car;
  A.car = null;
  A.boarded = false;
  p.state = 'hold';
  p.seat = 0;
  if (!c) return;
  const q = doorSide(c, 1);
  Object.assign(p, { x: q.x, y: q.y, low: !!c.low, a: c.a });
  collideCircle(p, 0, 0, 7);
}
/** Assis dans le véhicule : il descend quand le meneur descend, ou si le véhicule brûle ou change de mains. */
function ride(p, dt) {
  const A = p.actor,
    c = A.car,
    lead = leaderOf(A.crew);
  if (!c || c.remove || !S.cars.includes(c)) return leaveCar(p);
  Object.assign(p, { x: c.x, y: c.y, a: c.a, low: !!c.low });
  if (c.wreck || c.burning > 0) {
    const wreck = c.wreck;
    leaveCar(p);
    if (wreck) actorHit(p, 60, rand(-5, 5), rand(-5, 5), 'boom', 60);
    return;
  }
  // un joueur extérieur ne l'emmène pas
  if (c.player && !inTeam(A.crew, c.player)) return leaveCar(p);
  if (!A.follow || A.boarded) return;
  // le meneur descend (ou change de véhicule) : on le suit
  if (!c.player || (lead.car && lead.car !== c)) {
    if ((A.leaveT += dt) > 25) leaveCar(p);
  } else A.leaveT = 0;
}

/** Suit le meneur : sur ses traces à pied, à bord de son véhicule s'il en a un. */
function follow(p, dt) {
  const A = p.actor,
    crew = A.crew,
    lead = leaderOf(crew);
  p.state = 'walk';
  if (lead.over || !isPlayer(lead)) {
    p.moving = false;
    return;
  }
  const P = posOf(lead),
    d = hyp(P.x - p.x, P.y - p.y),
    car = lead.car;
  if (
    car &&
    !car.wreck &&
    !car.burning &&
    d < 450 &&
    hyp(car.vx, car.vy) < 2.2 &&
    !!car.low === !!p.low &&
    freeSeat(car) >= 0
  ) {
    const door = doorSide(car, 1);
    if (walkTo(p, door, 3, dt, 12) || hyp(car.x - p.x, car.y - p.y) < car.m.w / 2 + 18) board(p, car);
    return;
  }
  // le meneur est passé par une porte ou le métro, ou il est très loin : on le rejoint quand personne ne regarde
  const jumped = d > 250 && S.time - crew.jumpT < 600,
    away = !car && (d > 1100 || jumped || offMap(P.x, P.y) !== offMap(p.x, p.y)),
    unseen = () => S.players.every((o) => o === lead || hyp(o.x - p.x, o.y - p.y) > 950);
  A.lostT = away && unseen() ? (A.lostT || 0) + dt : 0;
  if (A.lostT > 90) {
    A.lostT = 0;
    Object.assign(p, { x: P.x - Math.cos(lead.a) * 30, y: P.y - Math.sin(lead.a) * 30, low: !!lead.low });
    collideCircle(p, 0, 0, 7);
    return;
  }
  if (d < 40) {
    p.moving = false;
    face(p, P, dt);
    return;
  }
  let goal = P;
  if (d > 350 || !sight(p, P)) {
    // le point le plus récent du chemin du meneur encore en vue
    for (let i = crew.trail.length - 1; i >= 0; i--) {
      const q = crew.trail[i];
      if (hyp(q.x - p.x, q.y - p.y) < 300 && sight(p, q)) {
        goal = q;
        break;
      }
    }
  }
  walkTo(p, goal, d > 130 ? 3.2 : d > 70 ? 2.2 : 1.3, dt, 4);
}

/** L'ennemi en alerte le plus proche qu'un protégé voit à moins de `range`. */
function threatTo(p, range) {
  let best = null,
    bd = range;
  for (const a of p.actor.crew.list.values()) {
    const e = a.e,
      d = hyp(e.x - p.x, e.y - p.y);
    if (a.kind !== 'ped' || !living(a) || !e.actor.engaged || d >= bd || !sight(p, e)) continue;
    bd = d;
    best = e;
  }
  return best;
}
/** Un protégé armé riposte sans quitter sa consigne, moins fort qu'un ennemi : la mission reste au joueur. */
function defend(p, dt) {
  const A = p.actor,
    w = ARMS[p.weapon];
  p.aim = false;
  if (p.weapon === 'fists') return;
  A.cd -= dt;
  if ((A.scan -= dt) <= 0) {
    A.scan = 15;
    A.prey = threatTo(p, w.range || w.reach + 20);
  }
  const t = A.prey;
  if (!t || t.hp <= 0 || t.remove) {
    A.aimT = 0;
    return;
  }
  const d = hyp(t.x - p.x, t.y - p.y);
  if (!p.moving) face(p, t, dt);
  if (!w.range) {
    if (d < w.reach && A.cd <= 0) {
      A.cd = w.cd * 1.5;
      strike(p, t);
    }
    return;
  }
  p.aim = true;
  A.aimT = (A.aimT || 0) + dt;
  if (A.aimT < AIM || A.cd > 0) return;
  shoot(p, t, t, d, 'ally', 0.7);
  A.cd = rand(...w.cd) * 1.5;
}

function thinkAlly(p, dt) {
  if (p.state === 'ride') return ride(p, dt);
  moveAlly(p, dt);
  if (p.state !== 'ride') defend(p, dt);
}
function moveAlly(p, dt) {
  const A = p.actor;
  if (A.boardCar) {
    const c = A.boardCar;
    if (c.wreck || c.remove) A.boardCar = null;
    else {
      p.state = 'walk';
      if (walkTo(p, doorSide(c, 1), 2.6, dt, 14) && board(p, c)) {
        A.boardCar = null;
        A.boarded = true;
      }
      return;
    }
  }
  if (A.goto) {
    p.state = 'walk';
    if (walkTo(p, A.goto, A.speed || 2.2, dt, 8)) A.arrived = true;
  } else if (A.path) {
    p.state = 'walk';
    walkPath(p, A.speed || 1.5, dt);
  } else if (A.follow) follow(p, dt);
  else {
    p.moving = false;
    p.state = 'hold';
    const lead = leaderOf(A.crew);
    if (!p.aim && hyp(lead.x - p.x, lead.y - p.y) < 150) face(p, lead, dt);
  }
}

/* ---------- passants à filer ---------- */

/** Ce qu'un passant sur ses gardes voit monte sa méfiance. */
function watchTail(p, dt) {
  const A = p.actor,
    G = A.guard,
    sees = (P) => spots(p, P, G.range, G.half, () => sight(p, P)) < Infinity,
    seen = teamOf(A.crew).some((pl) => !pl.over && sees(posOf(pl)));
  A.sus = clamp((A.sus || 0) + (seen ? 0.01 : -0.0015) * dt, 0, 1);
}

function thinkWalker(p, dt) {
  const A = p.actor;
  p.state = 'walk';
  if (A.flee) {
    const P = posOf(A.flee),
      a = Math.atan2(p.y - P.y, p.x - P.x);
    p.state = 'flee';
    p.cone = 0;
    walkTo(p, { x: p.x + Math.cos(a) * 80, y: p.y + Math.sin(a) * 80 }, 2.6, dt);
    return;
  }
  if (A.guard) {
    // sur ses gardes : de temps en temps, il s'arrête et se retourne
    p.cone = A.guard.range;
    watchTail(p, dt);
    if (A.backT > 0) {
      A.backT -= dt;
      p.moving = false;
      p.state = 'hold';
      turn(p, A.backA, dt, 0.12);
      return;
    }
    if ((A.lookT -= dt) <= 0) {
      A.lookT = rand(260, 480);
      A.backT = rand(70, 130);
      A.backA = p.a + PI;
    }
  }
  if (!walkPath(p, A.speed || 0.9, dt)) p.state = 'hold';
}

const THINK = { foe: thinkFoe, ally: thinkAlly, walker: thinkWalker };

export { ARMS, HOSTILE_T, board, doorSide, engage, leaveCar, seatsOf, sight, sightReach, spawnPed };
