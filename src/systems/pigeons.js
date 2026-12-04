// Pigeons : des groupes posés sur les places, dans le parc, près des terrasses et sur les trottoirs.
// Ils picorent, s'envolent quand on approche (à pied, en voiture rapide, ou au moindre coup de feu)
// et vont se reposer plus loin, hors de vue.
import { sfxNoise } from '../audio/audio.js';
import { S, cam, player, pp } from '../core/state.js';
import { hyp, pick, rand } from '../core/utils.js';
import { blocks, insideSolid, perimPos } from '../world/city.js';
import { PROPS } from '../world/props.js';
import { ORIGIN } from '../world/layout.js';

const FLOCKS = 10,
  BIRDS = 7;
const SCARE_FOOT = 60, // distance à laquelle un piéton (le joueur) les fait fuir
  SCARE_CAR = 90,
  SCARE_SHOT = 320,
  FLY_FRAMES = 240; // durée de l'envol avant de se reposer ailleurs

const flocks = [];

/** Un endroit où se poser : place, parc, terrasse de café ou trottoir. */
function landingSpot() {
  for (let tries = 0; tries < 20; tries++) {
    const r = Math.random();
    let x, y;
    const open = blocks
      .flat()
      .filter((b) => b.type === 'place' || b.type === 'parc' || b.type === 'notredame');
    if (r < 0.4) {
      const b = pick(open),
        I = b.in;
      x = rand(I.x0 + 30, I.x1 - 30);
      y = rand(I.y0 + 30, I.y1 - 30);
    } else if (r < 0.6) {
      const t = pick(PROPS.filter((p) => p.type === 'terrasse'));
      x = t.x + rand(-25, 25);
      y = t.y + rand(-12, 12);
    } else {
      const b = pick(blocks.flat()),
        q = perimPos(b.pr, rand(0, b.pr.P));
      [x, y] = q;
    }
    if (!insideSolid(x, y)) return { x, y };
  }
  return { x: 1900 + ORIGIN, y: 1850 + ORIGIN };
}

function land(f, avoid) {
  let s = landingSpot();
  // se reposer loin de ce qui les a fait fuir (sinon ils ré-atterrissent sous le nez du joueur)
  for (let i = 0; i < 10 && avoid && hyp(s.x - avoid.x, s.y - avoid.y) < 500; i++) s = landingSpot();
  f.flying = false;
  f.t = 0;
  f.x = s.x;
  f.y = s.y;
  for (const b of f.birds) {
    b.x = s.x + rand(-18, 18);
    b.y = s.y + rand(-18, 18);
    b.z = 0;
    b.vx = b.vy = b.vz = 0;
    b.a = rand(0, Math.PI * 2);
    b.t = rand(0, 100);
  }
}

function initPigeons() {
  flocks.length = 0;
  for (let i = 0; i < FLOCKS; i++) {
    const f = { birds: Array.from({ length: BIRDS }, () => ({})) };
    land(f);
    flocks.push(f);
  }
}

function scare(f, tx, ty) {
  f.flying = true;
  f.t = 0;
  f.from = { x: tx, y: ty };
  for (const b of f.birds) {
    const a = Math.atan2(b.y - ty, b.x - tx) + rand(-0.7, 0.7),
      sp = rand(1.6, 2.5);
    b.vx = Math.cos(a) * sp;
    b.vy = Math.sin(a) * sp;
    b.vz = rand(1.6, 2.4);
    b.a = a;
  }
  if (hyp(f.x - cam.x, f.y - cam.y) < 600) sfxNoise(0.35, 0.12, 2200, 'bandpass'); // battements d'ailes
}

function updPigeons(dt) {
  if (!flocks.length) initPigeons();
  const P = pp();
  for (const f of flocks) {
    if (!f.flying) {
      // menaces : le joueur à pied, une voiture qui roule vite, un coup de feu
      let threat = null;
      if (!player.car && hyp(P.x - f.x, P.y - f.y) < SCARE_FOOT) threat = P;
      if (!threat)
        for (const c of S.cars)
          if (!c.parked && hyp(c.vx, c.vy) > 2.5 && hyp(c.x - f.x, c.y - f.y) < SCARE_CAR) {
            threat = c;
            break;
          }
      if (!threat && S.noise && S.time - S.noise.t < 30 && hyp(S.noise.x - f.x, S.noise.y - f.y) < SCARE_SHOT)
        threat = S.noise;
      if (threat) {
        scare(f, threat.x, threat.y);
        continue;
      }
      for (const b of f.birds) {
        b.t += dt;
        // petits pas de temps en temps
        if (Math.random() < 0.01 * dt) {
          b.a += rand(-1, 1);
          b.x += Math.cos(b.a) * 2;
          b.y += Math.sin(b.a) * 2;
        }
      }
    } else {
      f.t += dt;
      for (const b of f.birds) {
        b.t += dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.z += b.vz * dt;
        b.vz = Math.max(0.5, b.vz - 0.012 * dt);
      }
      if (f.t > FLY_FRAMES) land(f, f.from);
    }
  }
}

export { flocks, initPigeons, updPigeons };
