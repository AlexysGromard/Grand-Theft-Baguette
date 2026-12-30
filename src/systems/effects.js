// Projectiles, lacrymos, particules et textes flottants.
import { sfxLocal, sfxNear } from '../core/sfx.js';
import { S } from '../core/state.js';
import { PI, TAU, clamp, hyp, pick, rand, rnd } from '../core/utils.js';
import { feetOf } from '../entities/jump.js';
import { isLaw, hitPed } from '../entities/peds.js';
import { addWanted, hurtPlayer } from '../entities/player.js';
import { blast, carDamage, wake } from '../entities/vehicles.js';
import { collideCircle, insideSolid } from '../world/city.js';
import { UNITS_PER_METER } from '../world/layout.js';
import { isFoeTarget } from './actorCrew.js';
import { floorUnder, hitsBody, hitsCar, hitsProp, hitsWorld, stepNade, velocity } from './ballistics.js';
import { FIREWORKS, groundBurst, updFireworks } from './fireworks.js';
import { THROW, landBoule, pickBoules, stepBoules } from './petanque.js';
import { posAt } from './rewind.js';

/* projectiles & effets */
// éclairs lumineux au sol (explosions, tirs, feux d'artifice), dessinés et éteints par render/three/daynight.js
const FLASHES = [];
const FLASH_COL = { fire: { r: 1, g: 0.55, b: 0.15 }, muzzle: { r: 1, g: 0.85, b: 0.45 } };
/** k : intensité (1 = explosion) ; z : altitude de l'éclair, dont le reflet au sol pâlit avec la hauteur. */
function lightFlash(x, y, r, life, col = FLASH_COL.fire, k = 1, z = 0) {
  const g = floorUnder(x, y, z);
  k *= clamp(1.4 - (z - g) / (r * 2), 0, 1);
  if (k > 0 && FLASHES.length < 40) FLASHES.push({ x, y, z: g, r, life, max: life, col, k });
}
/**
 * Balle ou roquette tirée du point `from` ({ x, y, z }), au cap a et à la montée up. o : owner ('player' ou 'cop'),
 * dmg, et au besoin life, by (le joueur qui a tiré), boom (rayon d'explosion), rw (voir systems/rewind.js).
 */
function spawnBullet(from, a, up, sp, o) {
  const { x, y, z } = from;
  S.bullets.push({ x, y, z, ...velocity(a, up, sp), life: 45, by: null, ...o });
}
/** Avance un projectile de dt ; s'il heurte le décor, il s'arrête juste avant, et la fonction renvoie vrai. */
function flyShot(b, dt) {
  const { x, y, z } = b;
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  b.z += b.vz * dt;
  if (b.boom && rnd() < dt)
    S.parts.push({ x, y, z: z + 1, vx: 0, vy: 0, life: 25, max: 25, size: 5, type: 'smoke' });
  if (!hitsWorld(b.x, b.y, b.z, z)) return false;
  b.life = 0;
  Object.assign(b, { x, y, z });
  sparks(x, y, 2, z);
  return true;
}
/** Altitude des pieds d'un joueur là où le tireur le voyait (q, voir rewind.js), ou maintenant. */
const feetAt = (q, pl) => (Number.isFinite(q.h) ? q.h : feetOf(pl));
function updBullets(dt) {
  for (const b of S.bullets) {
    for (let st = 0; st < 2 && b.life > 0; st++) {
      if (flyShot(b, dt / 2)) break;
      const prop = S.missionProps.find((o) => !o.broken && hitsProp(o, b.x, b.y, b.z));
      if (prop) {
        if (b.owner === 'player' || b.owner === 'foe') prop.hit(b.dmg, b.by);
        sparks(b.x, b.y, 1, b.z);
        b.life = 0;
        break;
      }
      for (const p of S.peds) {
        if (p.state === 'dead') continue;
        if (b.owner === 'cop' && isLaw(p)) continue;
        // les truands visent l'équipe et ses protégés, jamais les passants ; les protégés ne visent que les truands
        if (b.owner === 'foe' && p.actor?.role !== 'ally') continue;
        if (b.owner === 'ally' && (p.actor?.role !== 'foe' || p.actor.crew !== b.crew)) continue;
        if (hitsBody(p, feetOf(p), b.x, b.y, b.z)) {
          hitPed(p, b.dmg, b.vx * 0.25, b.vy * 0.25, b.owner, 14, b.by);
          b.life = 0;
          break;
        }
      }
      if (b.life <= 0) break;
      // en ligne : les autres joueurs à pied, là où le tireur les voyait
      if (b.owner === 'player')
        for (const o of S.players) {
          if (o === b.by || o.car || o.over) continue;
          const q = posAt(o, b.rw, S.time);
          if (hitsBody(q, feetAt(q, o), b.x, b.y, b.z)) {
            hurtPlayer(o, b.dmg, false, b.by, b.vx, b.vy);
            sparks(b.x, b.y, 1, b.z);
            b.life = 0;
            break;
          }
        }
      if (b.life <= 0) break;
      for (const c of S.cars) {
        if (c.wreck || b.owner === 'ally') continue;
        if (b.by && c === b.by.car) continue;
        if (b.owner === 'cop' && c.cop) continue;
        if (b.owner === 'foe' && !c.player && c.actor?.crew === b.crew) continue;
        // une balle de truand traverse la voiture d'un joueur qui n'a rien à voir avec la mission
        const bystander = c.player || c.owner;
        if (b.owner === 'foe' && bystander && !isFoeTarget(b.crew, bystander)) continue;
        if (hitsCar(c, b.x, b.y, b.z)) {
          if (c.ai) wake(c);
          if (b.by) {
            c.lastHitBy = b.by;
            c.lastHitT = S.time;
            if (c.cop && b.by.lawHitCd <= 0) {
              addWanted(b.by, 1, 'Tirs sur un véhicule de police !');
              b.by.lawHitCd = 60;
            }
          }
          // la tôle arrête une bonne part d'une balle, pas une charge antichar
          carDamage(c, b.boom ? b.dmg : b.dmg * 0.35);
          sparks(b.x, b.y, 2, b.z);
          b.life = 0;
          break;
        }
      }
      if (b.life <= 0) break;
      if (b.owner === 'cop' || b.owner === 'foe')
        for (const pl of S.players)
          if (
            !pl.car &&
            !pl.over &&
            (b.owner === 'cop' || isFoeTarget(b.crew, pl)) &&
            hitsBody(pl, feetOf(pl), b.x, b.y, b.z)
          ) {
            hurtPlayer(pl, b.dmg, false, null, b.vx, b.vy);
            b.life = 0;
            pl.hurtT = 15;
            break;
          }
    }
    b.life -= dt;
    // roquette : explose à l'impact ou en bout de course
    if (b.boom && b.life <= 0 && !b.done) {
      b.done = true;
      blast(b.x, b.y, b.boom, b.by, null, !!b.by, b.z);
    }
  }
}
/** Une fusée éclate : reflet coloré au sol, discret, et détonation (chaque navigateur joue la sienne). */
function onBurst(s) {
  lightFlash(s.x, s.y, 320, 40, s.col, 0.35, s.z);
  sfxLocal(s.x, s.y, 900, 'boom', 0.25);
  sfxLocal(s.x, s.y, 900, 'firework');
}
/** Flammes et fumée d'une explosion (en ligne, chaque navigateur crée les siennes). */
function fireball(x, y, R0, z = 8) {
  for (let i = 0; i < 34; i++)
    S.parts.push({
      x,
      y,
      z: Math.max(z + rand(-8, 8), floorUnder(x, y, z) + 4),
      vx: rand(-4, 4),
      vy: rand(-4, 4),
      life: rand(30, 60),
      max: 60,
      size: rand(8, 20),
      type: i % 3 ? 'fire' : 'smoke',
    });
  sparks(x, y, 6, z);
  lightFlash(x, y, R0 * 3, 45, FLASH_COL.fire, 1, z);
}
/** Gaz chassés derrière le tube du lance-roquettes, à l'altitude z, tiré vers (fx, fy). */
function backblast(x, y, fx, fy, z = 17) {
  for (let i = 0; i < 12; i++) {
    const v = rand(1, 5);
    S.parts.push({
      x: x - fx * 14,
      y: y - fy * 14,
      z,
      vx: -fx * v + rand(-0.7, 0.7),
      vy: -fy * v + rand(-0.7, 0.7),
      life: rand(16, 40),
      max: 40,
      size: 6,
      type: i < 4 ? 'fire' : 'smoke',
    });
  }
}
const THROW_Z = 14, // main du lanceur, au-dessus de ses pieds
  MAX_H = 300;
/**
 * Lancer en cloche du personnage `from` vers (tx, ty). kind : absent = lacrymo des CRS ; sinon boule, grenade ou
 * mortier. up : montée du lancer, quand on vise en l'air : la cloche monte d'autant.
 */
function throwNade(from, x, y, tx, ty, kind, mode, by = null, up = 0) {
  const th = mode ? THROW[mode] : { dur: kind === 'mortier' ? 80 : 50, h: kind === 'mortier' ? 120 : 60 },
    h = clamp((Math.tan(up) * hyp(tx - x, ty - y)) / PI, th.h, MAX_H),
    z = feetOf(from);
  S.nades.push({
    x0: x,
    y0: y,
    z0: z + THROW_Z,
    x1: tx,
    y1: ty,
    // lancée d'en bas, elle retombe en bas ; d'un pont ou de la rue, là où le sol s'arrête
    z1: floorUnder(tx, ty, from.low ? -1 : 0) + 2,
    t: 0,
    dur: th.dur * Math.sqrt(h / th.h),
    h,
    kind,
    mode,
    by,
  });
}
/** Le personnage `o` se tient-il au niveau z (pas sur le quai au-dessus ou en dessous) ? */
const sameLevel = (o, z) => Math.abs(feetOf(o) - z) < 30;
function landNade(n) {
  if (n.kind === 'grenade') blast(n.x1, n.y1, 110, n.by, null, !!n.by, n.z1 + 8);
  else if (n.kind === 'mortier') {
    blast(n.x1, n.y1, 90, n.by, null, !!n.by, n.z1 + 8);
    groundBurst(n.x1, n.y1, n.z1);
    sfxNear(n.x1, n.y1, 900, 'firework');
    for (let i = 0; i < 5; i++)
      popText(
        n.x1 + rand(-50, 50),
        n.y1 + rand(-50, 10),
        pick(['🎆', '✨', '💥', 'VIVE LA FRANCE !']),
        pick(FIREWORKS),
        24,
      );
  } else {
    // pétanque : un passant pris pour cible encaisse, puis la boule reste au sol
    const tir = n.mode === 'tirer';
    let best = null,
      bd = 20;
    for (const p of S.peds) {
      const d = hyp(p.x - n.x1, p.y - n.y1);
      if (p.state !== 'dead' && d < bd && sameLevel(p, n.z1)) {
        bd = d;
        best = p;
      }
    }
    let foe = null; // en ligne : un autre joueur à pied, s'il est plus près que le passant
    for (const o of S.players) {
      const d = hyp(o.x - n.x1, o.y - n.y1);
      if (o !== n.by && !o.car && !o.over && d < bd && sameLevel(o, n.z1)) {
        bd = d;
        foe = o;
      }
    }
    if ((best || foe) && n.mode !== 'cochonnet') {
      const dmg = tir ? 45 : 15;
      if (foe) hurtPlayer(foe, dmg, false, n.by, n.x1 - n.x0, n.y1 - n.y0);
      else hitPed(best, dmg, (n.x1 - n.x0) * 0.01, (n.y1 - n.y0) * 0.01, 'player', 0, n.by);
      popText(n.x1, n.y1 - 12, 'BOING !', '#ffd93b', 18);
    }
    const r = landBoule(S.boules, n.mode, n.x1, n.y1, n.x1 - n.x0, n.y1 - n.y0);
    if (r === 'carreau') {
      popText(n.x1, n.y1 - 12, 'CARREAU !', '#ffd93b', 22);
      sfxNear(n.x1, n.y1, 600, 'clack', 1.3);
    } else sfxNear(n.x1, n.y1, 600, 'thud');
  }
}
/** Boules au sol : roulent, s'entrechoquent, se ramassent en marchant dessus. */
function updBoules(dt) {
  for (const e of stepBoules(S.boules, dt, insideSolid)) {
    if (e.type === 'clac') sfxNear(e.x, e.y, 600, 'clack');
    else if (e.dist !== undefined)
      popText(e.x, e.y - 10, `${Math.round((e.dist / UNITS_PER_METER) * 100)} cm du cochonnet`, '#fff', 15);
  }
  if (!S.boules.length) return;
  for (const pl of S.players) {
    if (pl.car || pl.over) continue;
    const n = pickBoules(S.boules, pl.x, pl.y);
    if (n) {
      pl.ammo.petanque += n;
      popText(pl.x, pl.y - 20, `+${n} boule${n > 1 ? 's' : ''}`, '#b9bec6', 15);
    }
  }
}
function updNades(dt) {
  for (const n of S.nades) {
    if (stepNade(n, dt)) {
      n.done = true;
      if (n.kind) {
        landNade(n);
        continue;
      }
      S.gas.push({ x: n.x1, y: n.y1, z: floorUnder(n.x1, n.y1, n.z1), r: 10, max: rand(60, 80), life: 420 });
      sfxNear(n.x1, n.y1, 600, 'noise', 0.6, 0.18, 1200);
    }
  }
  S.nades = S.nades.filter((n) => !n.done);
}
/** Le personnage `o` respire-t-il le nuage g (à moins de `pad` de son bord) ? */
const inGas = (o, g, pad = 0) => hyp(g.x - o.x, g.y - o.y) < g.r + pad && sameLevel(o, g.z || 0);
function updGas(dt) {
  for (const g of S.gas) {
    g.life -= dt;
    g.r += (g.max - g.r) * 0.03 * dt;
    for (const pl of S.players)
      if (!pl.car && !pl.over && inGas(pl, g)) {
        pl.gasOn = 10;
        hurtPlayer(pl, 0.05 * dt, true);
        if (rnd() < 0.015 * dt) popText(pl.x, pl.y - 18, '*kof kof*', '#c9f29b');
      }
  }
  S.gas = S.gas.filter((g) => g.life > 0);
}
function sparks(x, y, n, z) {
  for (let i = 0; i < Math.min(10, 2 + n * 1.5); i++)
    S.parts.push({
      x,
      y,
      z,
      vx: rand(-3, 3),
      vy: rand(-3, 3),
      life: rand(8, 16),
      max: 16,
      size: 2,
      type: 'spark',
    });
}
function popText(x, y, s, c, size) {
  S.texts.push({ x, y, s, c: c || '#fff', life: 60, size: size || 16 });
}
function updParts(dt) {
  if (S.fw.length) updFireworks(dt, onBurst);
  for (const p of S.parts) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    const f = Math.pow(p.type === 'spark' ? 0.9 : 0.96, dt);
    p.vx *= f;
    p.vy *= f;
    if (p.type !== 'spark') p.size += 0.15 * dt;
    p.life -= dt;
  }
  S.parts = S.parts.filter((p) => p.life > 0);
  if (S.parts.length > 500) S.parts.splice(0, S.parts.length - 500);
  for (const t of S.texts) {
    t.y -= 0.5 * dt;
    t.life -= dt;
  }
  S.texts = S.texts.filter((t) => t.life > 0);
}

/* débris du mobilier renversé : [couleur, longueur, hauteur, largeur] */
const DEBRIS = {
  lamp: [
    ['#1c2621', 60, 2.2, 2.2], // le mât, couché sur la chaussée
    ['#fff1c4', 6, 7, 6],
    ['#1c2621', 5, 5, 5],
  ],
  banc: [
    ['#7a5230', 18, 1.5, 4],
    ['#7a5230', 18, 1.5, 4],
    ['#1c2621', 3, 6, 3],
    ['#1c2621', 3, 6, 3],
  ],
  poubelle: [
    ['#1f4a33', 5, 7, 5],
    ['#e8e8e8', 2.5, 2.5, 2.5],
    ['#c9c1a8', 2, 2, 2],
  ],
  wallace: [
    ['#1f4a33', 7, 14, 7],
    ['#1f4a33', 9, 4, 9],
    ['#1f4a33', 3, 9, 3],
  ],
  morris: [
    ['#1f4a33', 18, 12, 18],
    ['#c0392b', 10, 12, 1],
    ['#e1a730', 10, 12, 1],
    ['#1f4a33', 12, 6, 12],
  ],
  kiosque: [
    ['#1f4a33', 18, 16, 3],
    ['#1f4a33', 14, 3, 14],
    ['#f2f2f2', 6, 0.5, 8],
    ['#f2f2f2', 6, 0.5, 8],
  ],
};
/** Morceaux projetés dans le sens du choc ; ils restent au sol 20 s. */
function debris(type, x, y, vx, vy) {
  for (const [col, sx, sy, sz] of DEBRIS[type] || []) {
    const k = rand(0.5, 1);
    S.debris.push({
      x,
      y,
      z: sy / 2 + 4,
      vx: vx * k + rand(-1, 1),
      vy: vy * k + rand(-1, 1),
      vz: rand(1.5, 4),
    });
    Object.assign(S.debris.at(-1), {
      a: rand(0, TAU),
      tilt: 0,
      spin: rand(-0.15, 0.15),
      col,
      sx,
      sy,
      sz,
      t: 1200,
    });
  }
  if (S.debris.length > 160) S.debris.splice(0, S.debris.length - 160);
}
function updDebris(dt) {
  for (const d of S.debris) {
    d.t -= dt;
    d.x += d.vx * dt;
    d.y += d.vy * dt;
    if (d.z > d.sy / 2 || d.vz > 0) {
      d.vz -= 0.25 * dt;
      d.z += d.vz * dt;
      d.a += d.spin * dt;
      d.tilt += d.spin * dt;
      if (d.z <= d.sy / 2) {
        d.z = d.sy / 2;
        d.vz = 0;
        d.tilt = 0; // retombe à plat
      }
    } else {
      d.vx *= 0.88;
      d.vy *= 0.88;
    }
    collideCircle(d, 0, 0, Math.min(d.sx, d.sz) / 2);
  }
  if (S.debris.some((d) => d.t <= 0)) S.debris = S.debris.filter((d) => d.t > 0);
}

export {
  FLASHES,
  FLASH_COL,
  backblast,
  fireball,
  flyShot,
  inGas,
  lightFlash,
  popText,
  sparks,
  spawnBullet,
  throwNade,
  updBoules,
  updBullets,
  updGas,
  updNades,
  updParts,
  debris,
  updDebris,
};
