// Feux d'artifice : fusées qui montent, puis étoiles en 3D dans S.fw (z : altitude). Décor seulement, aucun dégât.
// Module pur (ni DOM ni three.js) : le serveur ne fait voler que les fusées, chaque navigateur dessine ses étoiles.
import { S } from '../core/state.js';
import { PI, TAU, pick, rand, rnd } from '../core/utils.js';
import { floorUnder, hitsWorld, velocity } from './ballistics.js';

const rgb = (h) => ({
  r: parseInt(h.slice(1, 3), 16) / 255,
  g: parseInt(h.slice(3, 5), 16) / 255,
  b: parseInt(h.slice(5, 7), 16) / 255,
});
const FIREWORKS = ['#ff4d6d', '#ffd23f', '#3fa7d6', '#7fe08a', '#c77dff', '#ffffff'];
const COLORS = FIREWORKS.map(rgb),
  GOLD = rgb('#ffbe55'),
  WHITE = rgb('#ffffff'),
  EMBER = rgb('#ffcc66'),
  FLAG = ['#2f55ff', '#ffffff', '#ff2a3c'].map(rgb);
const SHELLS = ['pivoine', 'chrysantheme', 'saule', 'anneau', 'palmier', 'crepitant', 'tricolore', 'coeur'];
const MAX_STARS = 2400;

/**
 * Étoile en vol. drag : part de la vitesse gardée par image ; fall : chute ; trail : longueur de la traînée
 * (en points, dessinée par le rendu) ; glitter : scintille ; pop : crépite en s'éteignant ; size : grosseur.
 */
function star(o, vx, vy, vz, life, col, extra) {
  return {
    x: o.x,
    y: o.y,
    z: o.z,
    vx,
    vy,
    vz,
    life,
    max: life,
    col,
    drag: 0.95,
    fall: 0.035,
    size: 1,
    floor: o.floor || 0,
    ...extra,
  };
}

/** n directions réparties régulièrement sur une sphère (spirale de Fibonacci), à peine bousculées. */
function sphere(n, fn) {
  const turn = rand(0, TAU);
  for (let i = 0; i < n; i++) {
    const u = 1 - (2 * (i + 0.5)) / n,
      r = Math.sqrt(1 - u * u),
      t = turn + i * 2.39996 + rand(-0.06, 0.06);
    fn(r * Math.cos(t), r * Math.sin(t), u, i);
  }
}

/** Étoiles de chaque forme : add(direction x, y, z, vitesse, durée, couleur, réglages). a : cap du tir. */
const BURSTS = {
  pivoine(add, col, two) {
    sphere(180, (x, y, z) => add(x, y, z, rand(5.6, 6.5), rand(70, 100), col, { trail: 2 }));
    sphere(60, (x, y, z) => add(x, y, z, rand(2.6, 3), rand(60, 80), two)); // coeur d'une autre couleur
  },
  chrysantheme(add, col) {
    sphere(160, (x, y, z) => add(x, y, z, rand(6.2, 6.8), rand(85, 115), col, { trail: 5, glitter: true }));
  },
  saule(add) {
    const s = { drag: 0.96, fall: 0.045, trail: 8, glitter: true };
    sphere(120, (x, y, z) => add(x, y, z, rand(4.2, 5.2), rand(140, 190), GOLD, s));
  },
  anneau(add, col, two) {
    // cercle incliné au hasard autour d'un petit coeur, façon Saturne
    const tilt = rand(0.3, 1.1),
      turn = rand(0, TAU);
    for (let i = 0; i < 64; i++) {
      const t = (i / 64) * TAU,
        h = Math.sin(t) * Math.cos(tilt);
      add(
        Math.cos(t) * Math.cos(turn) - h * Math.sin(turn),
        Math.cos(t) * Math.sin(turn) + h * Math.cos(turn),
        Math.sin(t) * Math.sin(tilt),
        7,
        rand(80, 95),
        col,
        { trail: 2 },
      );
    }
    sphere(60, (x, y, z) => add(x, y, z, rand(3.2, 3.6), rand(70, 90), two));
  },
  palmier(add, col) {
    // peu de branches, épaisses : plusieurs étoiles se suivent sur chacune
    sphere(22, (x, y, z) => {
      for (let j = 0; j < 4; j++)
        add(x, y, Math.abs(z) * 0.9 + 0.1, 6.8 - j * 0.35, 120 - j * 8, GOLD, {
          trail: 7,
          fall: 0.06,
          size: 1.5 - j * 0.2,
        });
    });
    sphere(24, (x, y, z) => add(x, y, z, 2.4, rand(50, 70), col));
  },
  crepitant(add, col) {
    sphere(130, (x, y, z) => add(x, y, z, rand(4.8, 6.4), rand(45, 75), col, { pop: true }));
  },
  tricolore(add, col, two, a) {
    // bleu, blanc, rouge de gauche à droite pour celui qui a tiré
    sphere(240, (x, y, z) => {
      const side = -x * Math.sin(a) + y * Math.cos(a);
      add(x, y, z, rand(6, 6.5), rand(85, 110), FLAG[side < -0.33 ? 0 : side < 0.33 ? 1 : 2], { trail: 2 });
    });
  },
  coeur(add, col, two, a) {
    for (let i = 0; i < 80; i++) {
      const t = (i / 80) * TAU,
        side = Math.sin(t) ** 3,
        up = (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 16;
      add(-Math.sin(a) * side, Math.cos(a) * side, up, 6.5, rand(85, 100), COLORS[0], {
        trail: 1,
        fall: 0.02,
      });
    }
  },
};
const SPREAD = 1.6; // un bouquet fait ~25 m de large
function burst(o, si, ci, a = 0, k = 1) {
  const out = [],
    r = SPREAD * k,
    col = COLORS[ci],
    two = pick(COLORS);
  const add = (x, y, z, v, life, c, extra) =>
    out.push(star(o, x * v * r, y * v * r, z * v * r, life, c, extra));
  BURSTS[SHELLS[si]](add, col, two, a);
  out.push(star(o, 0, 0, 0, 9, WHITE, { size: 12 * k, fall: 0 })); // éclair de l'éclatement
  return out;
}

/** Les étoiles ne servent qu'à l'oeil : le serveur, où tous les joueurs sont distants, s'en passe. */
const watched = () => S.players.some((pl) => !pl.remote);

// vitesse d'une fusée et ce qu'elle perd en montant ; SKYWARD : montée quand on ne vise pas en hauteur
const ROCKET_V = 7.6,
  ROCKET_FALL = 0.03,
  SKYWARD = 1.3;
/**
 * Fusée tirée de l'altitude z au cap a. Elle file tout droit dans l'axe visé (montée up) et éclate en bouquet à
 * ~300 unités, ou sur ce qu'elle rencontre.
 */
function launchFirework(x, y, a, up = SKYWARD, z = 24) {
  const ci = Math.floor(rnd() * FIREWORKS.length),
    si = Math.floor(rnd() * SHELLS.length);
  const { vx, vy, vz } = velocity(a, up, ROCKET_V);
  addRocket({ x, y, z, vx, vy, vz, fuse: Math.round(rand(40, 52)), ci, si });
}
/** Fusée en vol, de couleur FIREWORKS[ci] et de forme SHELLS[si] (aussi reçue du serveur en ligne : net/fx.js). */
function addRocket(f) {
  S.fw.push({ z: 24, vz: ROCKET_V, ...f, col: COLORS[f.ci] });
}
/** Bouquet à basse altitude, quand une fusée de mortier touche le sol. */
function groundBurst(x, y, z = 0) {
  if (!watched()) return;
  const ci = Math.floor(rnd() * FIREWORKS.length),
    o = { x, y, z: z + 18, floor: floorUnder(x, y, z) };
  S.fw.push(...burst(o, SHELLS.indexOf('crepitant'), ci, 0, 0.4), ...burst(o, 0, (ci + 2) % 5, 0, 0.3));
}

/** onBurst(fusée) : appelé quand une fusée éclate, pour le son et la lumière. */
function updFireworks(dt, onBurst) {
  const born = [],
    see = watched();
  for (const s of S.fw) {
    const { x, y, z } = s;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.z += s.vz * dt;
    if (s.fuse !== undefined) {
      s.vz -= ROCKET_FALL * dt;
      s.fuse -= dt;
      if (hitsWorld(s.x, s.y, s.z, z)) {
        // contre une façade ou au sol : elle éclate là, devant l'obstacle
        Object.assign(s, { x, y, z });
        s.fuse = 0;
      }
      if (see && rnd() < 1.6 * dt)
        born.push(star(s, rand(-0.3, 0.3), rand(-0.3, 0.3), rand(-1, 0), rand(14, 30), EMBER, { size: 0.5 }));
      if (s.fuse <= 0) {
        s.floor = floorUnder(s.x, s.y, s.z);
        if (see) born.push(...burst(s, s.si, s.ci, Math.atan2(s.vy, s.vx)));
        onBurst(s);
      }
      continue;
    }
    const f = Math.pow(s.drag, dt);
    s.vx *= f;
    s.vy *= f;
    s.vz = s.vz * f - s.fall * dt;
    s.life -= dt;
    if (s.z < s.floor + 1) s.life = 0;
    else if (s.pop && s.life <= 0)
      for (let i = 0; i < 4; i++) {
        const t = rand(0, TAU),
          u = rand(-PI / 2, PI / 2),
          v = rand(1.2, 2.4);
        born.push(
          star(
            s,
            Math.cos(t) * Math.cos(u) * v,
            Math.sin(t) * Math.cos(u) * v,
            Math.sin(u) * v,
            rand(8, 22),
            WHITE,
            {
              size: 0.6,
              glitter: true,
            },
          ),
        );
      }
  }
  S.fw = S.fw.filter((s) => (s.fuse ?? s.life) > 0).concat(born);
  // trop d'étoiles : les plus anciennes s'effacent, jamais une fusée encore en vol
  let extra = S.fw.length - MAX_STARS;
  if (extra > 0) S.fw = S.fw.filter((s) => s.fuse !== undefined || extra-- <= 0);
}

export { FIREWORKS, MAX_STARS, SHELLS, addRocket, groundBurst, launchFirework, updFireworks };
