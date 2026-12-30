// Helpers maths, aléatoire (dont RNG seedé de la carte) et formatage.

const PI = Math.PI,
  TAU = PI * 2,
  hyp = Math.hypot;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
// hasard de la simulation : Math.random par défaut, remplaçable par un générateur seedé (tests, serveur)
let random = Math.random;
const rnd = () => random();
/** Remplace la source de hasard de la simulation ; sans argument, revient à Math.random. */
function setRandom(fn = Math.random) {
  random = fn;
}
const rand = (a, b) => a + random() * (b - a);
const ri = (a, b) => Math.floor(a + random() * (b - a + 1));
const pick = (a) => a[Math.floor(random() * a.length)];
const angDiff = (a, b) => {
  let d = (b - a) % TAU;
  if (d > PI) d -= TAU;
  if (d < -PI) d += TAU;
  return d;
};
function mulberry(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const R = mulberry(1789);
const rr = (a, b) => a + R() * (b - a);
const rpick = (a) => a[Math.floor(R() * a.length)];
const fmt = (v) =>
  (Math.round(v * 100) / 100).toLocaleString('fr-FR', {
    minimumFractionDigits: Math.round(v * 100) % 100 ? 2 : 0,
    maximumFractionDigits: 2,
  });

function shade(hex, f) {
  let c = hex.replace('#', '');
  if (c.length === 3)
    c = c
      .split('')
      .map((x) => x + x)
      .join('');
  let r = parseInt(c.slice(0, 2), 16),
    g = parseInt(c.slice(2, 4), 16),
    b = parseInt(c.slice(4, 6), 16);
  if (f < 0) {
    r *= 1 + f;
    g *= 1 + f;
    b *= 1 + f;
  } else {
    r += (255 - r) * f;
    g += (255 - g) * f;
    b += (255 - b) * f;
  }
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

/** Direction (x, y) en huit secteurs, 1 à 8 (0 : pas de direction) : tient dans un compteur envoyé aux joueurs. */
const octant = (x, y) => (x || y ? 1 + ((Math.round(Math.atan2(y, x) / (PI / 4)) + 8) % 8) : 0);
const fromOctant = (o) => (o ? [Math.cos(((o - 1) * PI) / 4), Math.sin(((o - 1) * PI) / 4)] : null);

export {
  PI,
  R,
  TAU,
  angDiff,
  clamp,
  fmt,
  fromOctant,
  hyp,
  mulberry,
  octant,
  pick,
  rand,
  ri,
  rnd,
  rpick,
  rr,
  setRandom,
  shade,
};
