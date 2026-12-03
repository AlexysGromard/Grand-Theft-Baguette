// Projectiles, lacrymos, particules et textes flottants.
import { sfxClack, sfxFirework, sfxNoise, sfxThud } from '../audio/audio.js';
import { S, cam, player, pp } from '../core/state.js';
import { TAU, hyp, pick, rand } from '../core/utils.js';
import { hitPed } from '../entities/peds.js';
import { addWanted, hurtPlayer } from '../entities/player.js';
import { blast, carCircles, carDamage, wake } from '../entities/vehicles.js';
import { collideCircle, insideSolid } from '../world/city.js';
import { UNITS_PER_METER } from '../world/layout.js';
import { THROW, landBoule, pickBoules, stepBoules } from './petanque.js';

/* projectiles & effets */
function spawnBullet(x, y, a, sp, owner, dmg, life) {
  S.bullets.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: life || 45, owner, dmg });
}
function updBullets(dt) {
  for (const b of S.bullets) {
    for (let st = 0; st < 2 && b.life > 0; st++) {
      b.x += (b.vx * dt) / 2;
      b.y += (b.vy * dt) / 2;
      if (b.boom && Math.random() < 0.5)
        S.parts.push({ x: b.x, y: b.y, vx: 0, vy: 0, life: 25, max: 25, size: 5, type: 'smoke' });
      if (insideSolid(b.x, b.y)) {
        b.life = 0;
        sparks(b.x, b.y, 2);
        break;
      }
      for (const p of S.peds) {
        if (p.state === 'dead') continue;
        if (b.owner === 'cop' && (p.type === 'cop' || p.type === 'crs')) continue;
        if (Math.abs(p.x - b.x) < 10 && Math.abs(p.y - b.y) < 10 && hyp(p.x - b.x, p.y - b.y) < 10) {
          hitPed(p, b.dmg, b.vx * 0.25, b.vy * 0.25, b.owner === 'player' ? 'player' : 'cop', 14);
          b.life = 0;
          break;
        }
      }
      if (b.life <= 0) break;
      for (const c of S.cars) {
        if (c.wreck) continue;
        if (b.owner === 'player' && c === player.car) continue;
        if (b.owner === 'cop' && c.cop) continue;
        if (Math.abs(c.x - b.x) < 30 && Math.abs(c.y - b.y) < 30) {
          const q = carCircles(c);
          const r = c.m.w / 2 + 1;
          if (q.some((p) => hyp(p[0] - b.x, p[1] - b.y) < r)) {
            if (c.ai) wake(c);
            if (b.owner === 'player') {
              c.lastHitBy = 'player';
              if (c.cop && S.lawHitCd <= 0) {
                addWanted(1, 'Tirs sur un véhicule de police !');
                S.lawHitCd = 60;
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
      if (b.owner === 'cop' && !player.car && hyp(player.x - b.x, player.y - b.y) < 10) {
        hurtPlayer(b.dmg);
        b.life = 0;
        S.hurtT = 15;
      }
    }
    b.life -= dt;
    // roquette : explose à l'impact ou en bout de course
    if (b.boom && b.life <= 0 && !b.done) {
      b.done = true;
      blast(b.x, b.y, b.boom, 'player');
    }
  }
}
const FIREWORKS = ['#ff4d6d', '#ffd23f', '#3fa7d6', '#7fe08a', '#c77dff', '#ffffff'];
/** kind : absent = lacrymo des CRS ; sinon boule, grenade ou mortier, lancés par le joueur. */
function throwNade(x, y, tx, ty, kind, mode) {
  const th = mode ? THROW[mode] : { dur: kind === 'mortier' ? 80 : 50, h: kind === 'mortier' ? 120 : 60 };
  S.nades.push({ x0: x, y0: y, x1: tx, y1: ty, t: 0, dur: th.dur, h: th.h, kind, mode });
}
function landNade(n) {
  if (n.kind === 'grenade') blast(n.x1, n.y1, 110, 'player');
  else if (n.kind === 'mortier') {
    blast(n.x1, n.y1, 90, 'player');
    sfxFirework();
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
      hitPed(best, tir ? 45 : 15, (n.x1 - n.x0) * 0.01, (n.y1 - n.y0) * 0.01, 'player');
      popText(n.x1, n.y1 - 12, 'BOING !', '#ffd93b', 18);
    }
    const r = landBoule(S.boules, n.mode, n.x1, n.y1, n.x1 - n.x0, n.y1 - n.y0);
    if (r === 'carreau') {
      popText(n.x1, n.y1 - 12, 'CARREAU !', '#ffd93b', 22);
      sfxClack(1.3);
    } else if (near(n.x1, n.y1)) sfxThud();
  }
}
const near = (x, y) => hyp(x - cam.x, y - cam.y) < 600;
/** Boules au sol : roulent, s'entrechoquent, se ramassent en marchant dessus. */
function updBoules(dt) {
  for (const e of stepBoules(S.boules, dt, insideSolid)) {
    if (e.type === 'clac') {
      if (near(e.x, e.y)) sfxClack();
    } else if (e.dist !== undefined && near(e.x, e.y))
      popText(e.x, e.y - 10, `${Math.round((e.dist / UNITS_PER_METER) * 100)} cm du cochonnet`, '#fff', 15);
  }
  if (player.car || !S.boules.length) return;
  const n = pickBoules(S.boules, player.x, player.y);
  if (n) {
    player.ammo.petanque += n;
    popText(player.x, player.y - 20, `+${n} boule${n > 1 ? 's' : ''}`, '#b9bec6', 15);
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
      if (hyp(n.x1 - cam.x, n.y1 - cam.y) < 600) sfxNoise(0.6, 0.18, 1200);
    }
  }
  S.nades = S.nades.filter((n) => !n.done);
}
function updGas(dt) {
  S.gasOn = Math.max(0, S.gasOn - dt);
  for (const g of S.gas) {
    g.life -= dt;
    g.r += (g.max - g.r) * 0.03 * dt;
    const P = pp();
    if (!player.car && hyp(P.x - g.x, P.y - g.y) < g.r) {
      S.gasOn = 10;
      hurtPlayer(0.05 * dt, true);
      if (Math.random() < 0.015 * dt) popText(P.x, P.y - 18, '*kof kof*', '#c9f29b');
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
