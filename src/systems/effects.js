// Projectiles, lacrymos, particules et textes flottants.
import { sfxNear } from '../core/sfx.js';
import { S } from '../core/state.js';
import { hyp, pick, rand, rnd, TAU } from '../core/utils.js';
import { isLaw, hitPed } from '../entities/peds.js';
import { addWanted, hurtPlayer } from '../entities/player.js';
import { blast, carCircles, carDamage, wake } from '../entities/vehicles.js';
import { collideCircle, insideSolid } from '../world/city.js';
import { UNITS_PER_METER } from '../world/layout.js';
import { THROW, landBoule, pickBoules, stepBoules } from './petanque.js';
import { posAt } from './rewind.js';

/* projectiles & effets */
// éclairs lumineux au sol (explosions, tirs, feux d'artifice), dessinés et éteints par render/three/daynight.js
const FLASHES = [];
const FLASH_COL = { fire: { r: 1, g: 0.55, b: 0.15 }, muzzle: { r: 1, g: 0.85, b: 0.45 } };
/** k : intensité (1 = explosion). */
function lightFlash(x, y, r, life, col = FLASH_COL.fire, k = 1) {
  if (FLASHES.length < 40) FLASHES.push({ x, y, r, life, max: life, col, k });
}
/** owner : 'player' ou 'cop' ; by : le joueur qui a tiré ; rw (ajouté par tryFire) : voir systems/rewind.js. */
function spawnBullet(x, y, a, sp, owner, dmg, life, by = null) {
  S.bullets.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: life || 45, owner, dmg, by });
}
function updBullets(dt) {
  for (const b of S.bullets) {
    for (let st = 0; st < 2 && b.life > 0; st++) {
      b.x += (b.vx * dt) / 2;
      b.y += (b.vy * dt) / 2;
      if (b.boom && rnd() < 0.5 * dt)
        S.parts.push({ x: b.x, y: b.y, vx: 0, vy: 0, life: 25, max: 25, size: 5, type: 'smoke' });
      if (insideSolid(b.x, b.y, true)) {
        b.life = 0;
        sparks(b.x, b.y, 2);
        break;
      }
      for (const p of S.peds) {
        if (p.state === 'dead') continue;
        if (b.owner === 'cop' && isLaw(p)) continue;
        if (Math.abs(p.x - b.x) < 10 && Math.abs(p.y - b.y) < 10 && hyp(p.x - b.x, p.y - b.y) < 10) {
          hitPed(p, b.dmg, b.vx * 0.25, b.vy * 0.25, b.owner === 'player' ? 'player' : 'cop', 14, b.by);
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
          if (Math.abs(q.x - b.x) < 10 && Math.abs(q.y - b.y) < 10 && hyp(q.x - b.x, q.y - b.y) < 10) {
            hurtPlayer(o, b.dmg, false, b.by);
            sparks(b.x, b.y, 1);
            b.life = 0;
            break;
          }
        }
      if (b.life <= 0) break;
      for (const c of S.cars) {
        if (c.wreck) continue;
        if (b.by && c === b.by.car) continue;
        if (b.owner === 'cop' && c.cop) continue;
        if (Math.abs(c.x - b.x) < 30 && Math.abs(c.y - b.y) < 30) {
          const q = carCircles(c);
          const r = c.m.w / 2 + 1;
          if (q.some((p) => hyp(p[0] - b.x, p[1] - b.y) < r)) {
            if (c.ai) wake(c);
            if (b.by) {
              c.lastHitBy = b.by;
              c.lastHitT = S.time;
              if (c.cop && b.by.lawHitCd <= 0) {
                addWanted(b.by, 1, 'Tirs sur un véhicule de police !');
                b.by.lawHitCd = 60;
              }
            }
            carDamage(c, b.dmg * 0.35);
            sparks(b.x, b.y, 2);
            b.life = 0;
            break;
          }
        }
      }
      if (b.life <= 0) break;
      if (b.owner === 'cop')
        for (const pl of S.players)
          if (!pl.car && !pl.over && hyp(pl.x - b.x, pl.y - b.y) < 10) {
            hurtPlayer(pl, b.dmg);
            b.life = 0;
            pl.hurtT = 15;
            break;
          }
    }
    b.life -= dt;
    // roquette : explose à l'impact ou en bout de course
    if (b.boom && b.life <= 0 && !b.done) {
      b.done = true;
      blast(b.x, b.y, b.boom, b.by);
    }
  }
}
const FIREWORKS = ['#ff4d6d', '#ffd23f', '#3fa7d6', '#7fe08a', '#c77dff', '#ffffff'];
const rgb = (h) => ({
  r: parseInt(h.slice(1, 3), 16) / 255,
  g: parseInt(h.slice(3, 5), 16) / 255,
  b: parseInt(h.slice(5, 7), 16) / 255,
});
/** Fusée de feu d'artifice : monte en biais vers où l'on vise, éclate en gerbe à 300-450 de haut. */
function launchFirework(x, y, fx, fy) {
  addRocket(x, y, fx * 2.2, fy * 2.2, rand(36, 46), Math.floor(rnd() * FIREWORKS.length));
}
/** Fusée en vol, de couleur FIREWORKS[ci] (aussi reçue du serveur en ligne : net/fx.js). */
function addRocket(x, y, vx, vy, fuse, ci) {
  S.fw.push({ x, y, z: 20, vx, vy, vz: 8.5, fuse, ci, col: rgb(FIREWORKS[ci]) });
}
function updFireworks(dt) {
  const born = [];
  for (const s of S.fw) {
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.z += s.vz * dt;
    if (s.fuse !== undefined) {
      s.vz -= 0.1 * dt;
      s.fuse -= dt;
      // traînée d'étincelles derrière la fusée
      if (rnd() < 0.8 * dt)
        born.push({ x: s.x, y: s.y, z: s.z, vx: 0, vy: 0, vz: -0.5, life: 14, max: 14, col: rgb('#ffcc66') });
      if (s.fuse <= 0) {
        s.life = 0;
        const two = rnd() < 0.4 ? rgb(pick(FIREWORKS)) : s.col;
        for (let i = 0; i < 90; i++) {
          const u = rand(-1, 1),
            t = rand(0, TAU),
            r = Math.sqrt(1 - u * u),
            v = rand(3.2, 4.2);
          born.push({
            x: s.x,
            y: s.y,
            z: s.z,
            vx: r * Math.cos(t) * v,
            vy: r * Math.sin(t) * v,
            vz: u * v,
            life: rand(80, 120),
            max: 120,
            col: i % 2 ? s.col : two,
          });
        }
        lightFlash(s.x, s.y, 260, 35, s.col, 0.3); // reflet coloré au sol, discret
        sfxNear(s.x, s.y, 600, 'boom', 0.25);
        sfxNear(s.x, s.y, 600, 'firework');
      }
      continue;
    }
    const f = Math.pow(0.95, dt);
    s.vx *= f;
    s.vy *= f;
    s.vz = s.vz * f - 0.035 * dt;
    s.life -= dt;
  }
  S.fw = S.fw.filter((s) => (s.fuse !== undefined ? s.life !== 0 : s.life > 0)).concat(born);
  if (S.fw.length > 800) S.fw.splice(0, S.fw.length - 800);
}
/** kind : absent = lacrymo des CRS ; sinon boule, grenade ou mortier, lancés par le joueur `by`. */
function throwNade(x, y, tx, ty, kind, mode, by = null) {
  const th = mode ? THROW[mode] : { dur: kind === 'mortier' ? 80 : 50, h: kind === 'mortier' ? 120 : 60 };
  S.nades.push({ x0: x, y0: y, x1: tx, y1: ty, t: 0, dur: th.dur, h: th.h, kind, mode, by });
}
function landNade(n) {
  if (n.kind === 'grenade') blast(n.x1, n.y1, 110, n.by);
  else if (n.kind === 'mortier') {
    blast(n.x1, n.y1, 90, n.by);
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
      if (p.state !== 'dead' && d < bd) {
        bd = d;
        best = p;
      }
    }
    if (best && n.mode !== 'cochonnet') {
      hitPed(best, tir ? 45 : 15, (n.x1 - n.x0) * 0.01, (n.y1 - n.y0) * 0.01, 'player', 0, n.by);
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
    n.t += dt;
    if (n.t >= n.dur) {
      n.done = true;
      if (n.kind) {
        landNade(n);
        continue;
      }
      S.gas.push({ x: n.x1, y: n.y1, r: 10, max: rand(60, 80), life: 420 });
      sfxNear(n.x1, n.y1, 600, 'noise', 0.6, 0.18, 1200);
    }
  }
  S.nades = S.nades.filter((n) => !n.done);
}
function updGas(dt) {
  for (const g of S.gas) {
    g.life -= dt;
    g.r += (g.max - g.r) * 0.03 * dt;
    for (const pl of S.players)
      if (!pl.car && !pl.over && hyp(pl.x - g.x, pl.y - g.y) < g.r) {
        pl.gasOn = 10;
        hurtPlayer(pl, 0.05 * dt, true);
        if (rnd() < 0.015 * dt) popText(pl.x, pl.y - 18, '*kof kof*', '#c9f29b');
      }
  }
  S.gas = S.gas.filter((g) => g.life > 0);
}
function sparks(x, y, n) {
  for (let i = 0; i < Math.min(10, 2 + n * 1.5); i++)
    S.parts.push({
      x,
      y,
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
  if (S.fw.length) updFireworks(dt);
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
  FIREWORKS,
  FLASHES,
  addRocket,
  FLASH_COL,
  launchFirework,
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
