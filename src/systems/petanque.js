// Pétanque : les boules lancées restent au sol, roulent, s'entrechoquent, se ramassent,
// et disparaissent si personne ne les reprend. Module pur (ni DOM ni three.js) : testable.
import { hyp } from '../core/utils.js';

const RADIUS = { boule: 2, cochon: 1.2 }; // un peu plus grosses qu'en vrai, sinon invisibles
const LIFE = 60 * 90; // ~90 s avant de disparaître si personne ne la ramasse
const ROLL = 0.965, // frottement du bitume, par image
  STOP = 0.03;
// lancer : durée du vol, hauteur de la cloche, élan gardé à l'atterrissage
const THROW = {
  pointer: { dur: 50, h: 60, roll: 0.8 },
  tirer: { dur: 24, h: 18, roll: 3.2 },
  cochonnet: { dur: 40, h: 40, roll: 0.6 },
};
const MODES = Object.keys(THROW);

const moving = (b) => b.vx !== 0 || b.vy !== 0;

/**
 * Pose une boule à son point de chute. Au tir, si elle tombe sur une autre boule : carreau,
 * la cible part avec l'élan et la boule du tireur prend sa place.
 * @returns {'carreau'|null}
 */
function landBoule(list, mode, x, y, dx, dy) {
  const kind = mode === 'cochonnet' ? 'cochon' : 'boule',
    l = hyp(dx, dy) || 1,
    roll = THROW[mode].roll;
  const b = { kind, x, y, vx: (dx / l) * roll, vy: (dy / l) * roll, life: LIFE };
  if (mode === 'tirer') {
    const t = list.find((o) => hyp(o.x - x, o.y - y) < RADIUS.boule + RADIUS[o.kind] + 3);
    if (t) {
      t.vx = (dx / l) * roll * 1.1;
      t.vy = (dy / l) * roll * 1.1;
      Object.assign(b, { x: t.x, y: t.y, vx: 0, vy: 0 });
      list.push(b);
      return 'carreau';
    }
  }
  if (kind === 'cochon')
    for (let i = list.length - 1; i >= 0; i--) if (list[i].kind === 'cochon') list.splice(i, 1);
  list.push(b);
  return null;
}

/**
 * Fait rouler les boules. solid(x, y) dit si un point est dans un mur.
 * @returns {{type: 'clac'|'stop', x: number, y: number, dist?: number}[]} événements pour le son et les textes
 */
function stepBoules(list, dt, solid) {
  const ev = [];
  for (const b of list) {
    b.life -= dt;
    if (!moving(b)) continue;
    const nx = b.x + b.vx * dt,
      ny = b.y + b.vy * dt;
    if (solid(nx, ny)) {
      b.vx *= -0.4;
      b.vy *= -0.4;
    } else {
      b.x = nx;
      b.y = ny;
    }
    const f = Math.pow(ROLL, dt);
    b.vx *= f;
    b.vy *= f;
    if (hyp(b.vx, b.vy) < STOP) {
      b.vx = b.vy = 0;
      const c = b.kind === 'boule' && list.find((o) => o.kind === 'cochon');
      ev.push({ type: 'stop', x: b.x, y: b.y, dist: c ? hyp(c.x - b.x, c.y - b.y) : undefined });
    }
  }
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i],
        b = list[j],
        dx = b.x - a.x,
        dy = b.y - a.y,
        d = hyp(dx, dy),
        r = RADIUS[a.kind] + RADIUS[b.kind];
      if (d >= r || d === 0) continue;
      const nx = dx / d,
        ny = dy / d,
        push = (r - d) / 2;
      a.x -= nx * push;
      a.y -= ny * push;
      b.x += nx * push;
      b.y += ny * push;
      // choc entre masses égales : on échange les vitesses le long de la ligne des centres
      const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      if (rel <= 0) continue;
      a.vx -= rel * nx;
      a.vy -= rel * ny;
      b.vx += rel * nx;
      b.vy += rel * ny;
      if (rel > 0.4) ev.push({ type: 'clac', x: b.x, y: b.y });
    }
  for (let i = list.length - 1; i >= 0; i--) if (list[i].life <= 0) list.splice(i, 1);
  return ev;
}

/** Ramasse les boules arrêtées à portée. Renvoie le nombre de boules (le cochonnet ne compte pas). */
function pickBoules(list, x, y, r = 14) {
  let n = 0;
  for (let i = list.length - 1; i >= 0; i--) {
    const b = list[i];
    if (moving(b) || hyp(b.x - x, b.y - y) > r) continue;
    if (b.kind === 'boule') n++;
    list.splice(i, 1);
  }
  return n;
}

export { LIFE, MODES, RADIUS, THROW, landBoule, pickBoules, stepBoules };
