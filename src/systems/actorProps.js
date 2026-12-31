// Objets de mission (caisses, palettes, groupe froid, mallette, mortier, caisse) : destructibles ou à saboter.
import { sfxNear } from '../core/sfx.js';
import { S, nextId } from '../core/state.js';
import { clamp, hyp } from '../core/utils.js';
import { carCircles } from '../entities/vehicles.js';
import { inTeam } from './actorCrew.js';
import { floorUnder } from './ballistics.js';
import { popText, sparks } from './effects.js';

/** Rayon, hauteur (balles et vue), points de vie et obstacle de chaque sorte. */
const KINDS = {
  crate: { r: 11, h: 18, hp: 60, solid: true },
  palette: { r: 16, h: 16, hp: 80, solid: true },
  coldunit: { r: 15, h: 34, hp: 100, solid: true },
  briefcase: { r: 6, h: 6, hp: 40, solid: false },
  mortar: { r: 8, h: 20, hp: 150, solid: true },
  cashbox: { r: 7, h: 9, hp: 60, solid: false },
};

function breakObject(o, src) {
  o.hp = 0;
  o.broken = true;
  popText(o.x, o.y - 16, src === 'sabotage' ? 'HORS SERVICE !' : 'CRAC !', '#ffd93b', 18);
  sfxNear(o.x, o.y, 500, 'crash', 2);
  sparks(o.x, o.y, 4, floorUnder(o.x, o.y, 0) + o.h / 2);
}
/** Appelée par les balles, coups et explosions. Les joueurs extérieurs n'abîment pas les objets de mission. */
function propHit(dmg, by) {
  if (this.broken || this.remove || (by && !inTeam(this.actor.crew, by))) return;
  this.hp -= dmg;
  sparks(this.x, this.y, 2, floorUnder(this.x, this.y, 0) + this.h / 2);
  if (this.hp <= 0) breakObject(this);
}

function makeProp(crew, key, o) {
  const kind = Object.hasOwn(KINDS, o.kind) ? o.kind : 'crate',
    k = KINDS[kind],
    e = {
      id: nextId(),
      x: o.at.x,
      y: o.at.y,
      a: o.at.a ?? o.angle ?? 0,
      kind,
      r: k.r,
      h: k.h,
      hp: o.hp || k.hp,
      maxHp: o.hp || k.hp,
      solid: o.solid ?? k.solid,
      broken: false,
      actor: { crew, key, marker: o.marker },
      hit: propHit,
    };
  S.missionProps.push(e);
  return e;
}

/** Les objets massifs ne se traversent pas à pied (joueurs et acteurs). r : rayon de qui marche. */
function pushOutOfProps(o, r) {
  for (const s of S.missionProps) {
    if (s.broken || !s.solid || o.z > s.h) continue;
    const dx = o.x - s.x,
      dy = o.y - s.y,
      d = hyp(dx, dy),
      m = s.r + r;
    if (d < m && d > 0.01) {
      o.x = s.x + (dx / d) * m;
      o.y = s.y + (dy / d) * m;
    }
  }
}
/** Un objet massif cache-t-il (x1, y1) depuis (x0, y0) ? */
function propBlocks(x0, y0, x1, y1) {
  const dx = x1 - x0,
    dy = y1 - y0,
    l2 = dx * dx + dy * dy || 1;
  return S.missionProps.some((o) => {
    if (o.broken || !o.solid || o.h < 14) return false;
    const t = clamp(((o.x - x0) * dx + (o.y - y0) * dy) / l2, 0, 1);
    return t > 0.02 && t < 0.98 && hyp(x0 + dx * t - o.x, y0 + dy * t - o.y) < o.r;
  });
}
/** Un véhicule rapide démolit les objets d'une partie ; au pas, il s'arrête contre. */
function carsVsProps(crew) {
  for (const o of S.missionProps) {
    if (o.actor.crew !== crew || o.broken || !o.solid) continue;
    for (const c of S.cars) {
      if (o.broken) break;
      if (Math.abs(c.x - o.x) > c.m.l || Math.abs(c.y - o.y) > c.m.l) continue;
      const q = carCircles(c).find((p) => hyp(p[0] - o.x, p[1] - o.y) < c.m.w / 2 + o.r);
      if (!q) continue;
      const dx = q[0] - o.x,
        dy = q[1] - o.y,
        d = hyp(dx, dy) || 1,
        sp = hyp(c.vx, c.vy);
      if (sp > 2.5) {
        o.hit(sp * 25, c.player || null);
        c.vx *= 0.75;
        c.vy *= 0.75;
      } else {
        const pen = c.m.w / 2 + o.r - d;
        c.x += (dx / d) * pen;
        c.y += (dy / d) * pen;
        c.vx *= 0.8;
        c.vy *= 0.8;
      }
    }
  }
}

export { KINDS, breakObject, carsVsProps, makeProp, propBlocks, pushOutOfProps };
