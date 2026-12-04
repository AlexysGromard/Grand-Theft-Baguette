// Projectiles, lacrymos, particules et textes flottants.
import { sfxNear } from '../core/sfx.js';
import { S } from '../core/state.js';
import { hyp, rand, rnd } from '../core/utils.js';
import { hitPed } from '../entities/peds.js';
import { addWanted, hurtPlayer } from '../entities/player.js';
import { carCircles, carDamage, wake } from '../entities/vehicles.js';
import { insideSolid } from '../world/city.js';

/* projectiles & effets */
/** owner : 'player' ou 'cop' ; by : le joueur qui a tiré. */
function spawnBullet(x, y, a, sp, owner, dmg, life, by = null) {
  S.bullets.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: life || 45, owner, dmg, by });
}
function updBullets(dt) {
  for (const b of S.bullets) {
    for (let st = 0; st < 2 && b.life > 0; st++) {
      b.x += (b.vx * dt) / 2;
      b.y += (b.vy * dt) / 2;
      if (insideSolid(b.x, b.y, true)) {
        b.life = 0;
        sparks(b.x, b.y, 2);
        break;
      }
      for (const p of S.peds) {
        if (p.state === 'dead') continue;
        if (b.owner === 'cop' && (p.type === 'cop' || p.type === 'crs')) continue;
        if (Math.abs(p.x - b.x) < 10 && Math.abs(p.y - b.y) < 10 && hyp(p.x - b.x, p.y - b.y) < 10) {
          hitPed(p, b.dmg, b.vx * 0.25, b.vy * 0.25, b.owner === 'player' ? 'player' : 'cop', 14, b.by);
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
          if (hyp(q[0][0] - b.x, q[0][1] - b.y) < r || hyp(q[1][0] - b.x, q[1][1] - b.y) < r) {
            if (c.ai) wake(c);
            if (b.by) {
              c.lastHitBy = b.by;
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
  }
}
function throwNade(x, y, tx, ty) {
  S.nades.push({ x0: x, y0: y, x1: tx, y1: ty, t: 0, dur: 50 });
}
function updNades(dt) {
  for (const n of S.nades) {
    n.t += dt;
    if (n.t >= n.dur) {
      n.done = true;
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

export { popText, sparks, spawnBullet, throwNade, updBullets, updGas, updNades, updParts };
