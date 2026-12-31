// Mise en scène de la finale : la bande au Trocadéro, le gala sur la péniche, les vagues, les fusées (pur : tout
// passe par le contexte `m`, sauf les fusées poussées dans S.fw comme les artifices de Dédé).
import { S } from '../../core/state.js';
import { clamp, hyp, pick, rand, rnd } from '../../core/utils.js';
import { NB, ORIGIN, PARK, RC, RING, SEG, WORLD } from '../../world/layout.js';
import { SEINE_ROW } from '../../world/seine.js';
import { BOATS, quayY } from '../seine.js';
import { GANG, GUARD_LOOK, GUEST_LOOKS, MAYOR_LOOK, WAITER_LOOK } from './cast.js';
import { FINALE_AT } from './spot.js';

const SEC = 60;

/* ---------- la bande ---------- */
const SPOTS = { josiane: -96, pastis: -40, rocco: 40, dede: 96 };
/** Les quatre sur le trottoir du Trocadéro, face à la Seine (protégés : aucun joueur ne les blesse). */
function gang(m, who = Object.keys(SPOTS)) {
  for (const key of who)
    m.ally(key, {
      at: { x: FINALE_AT.x + SPOTS[key], y: FINALE_AT.y, a: Math.PI / 2 },
      look: GANG[key].look,
      hp: 2000,
      follow: false,
      marker: false,
    });
}

/* ---------- le gala ---------- */
const GALA = {
  guards: [
    ['garde0', 70, -12, 'pistol'],
    ['garde1', -40, 12, 'pistol'],
    ['garde2', 95, 10, 'shotgun'],
    ['garde3', 20, -14, 'pistol'],
    ['garde4', -10, 14, 'shotgun'],
  ],
  guests: [
    ['invite0', 30, 6],
    ['invite1', 45, -6],
    ['invite2', -60, -8],
  ],
};
const galaKeys = (n = GALA.guards.length) => GALA.guards.slice(0, n).map((g) => g[0]);

/** Un personnage posé sur le bateau `boat` (indice de BOATS), à `u` de son milieu dans le sens de la marche. */
const rider = (m, key, boat, u, v, opts) => {
  const b = BOATS[boat];
  return m.foe(key, { at: { x: b.x, y: b.y }, boat, offset: { u, v }, ...opts });
};

/**
 * Le gala sur la péniche `boat` : Vasselin à la poupe, des invités, Rocco en serveur et des vigiles. Pour les
 * invités en costard, les vigiles ne bronchent pas (tant que la méfiance ne monte pas) ; à l'abordage, ils tirent.
 * Renvoie les clés des vigiles.
 */
function gala(m, boat, { hostile, guards }) {
  const b = BOATS[boat],
    riders = [];
  const add = (p) => p && riders.push(p);
  add(
    rider(m, 'vasselin', boat, -b.len / 2 + 28, 0, {
      weapon: 'fists',
      look: MAYOR_LOOK,
      hp: 5000,
      aggressive: false,
      marker: 'target',
    }),
  );
  add(
    rider(m, 'rocco', boat, -8, 10, {
      weapon: 'fists',
      look: WAITER_LOOK,
      hp: 5000,
      aggressive: false,
      marker: false,
    }),
  );
  for (const [key, u, v] of GALA.guests)
    add(
      rider(m, key, boat, u, v, {
        weapon: 'fists',
        look: pick(GUEST_LOOKS),
        hp: 40,
        aggressive: false,
        marker: false,
      }),
    );
  for (const [key, u, v, weapon] of GALA.guards.slice(0, guards))
    add(rider(m, key, boat, u, v, { weapon, look: GUARD_LOOK, hp: 70, range: 320, aggressive: hostile }));
  return { riders, keys: galaKeys(guards) };
}
/** Retire le gala (personne n'y est plus utile, et cela libère la place sous le plafond d'acteurs). */
function clearGala(m) {
  for (const key of ['vasselin', 'rocco', ...GALA.guests.map((g) => g[0]), ...galaKeys()]) m.remove(key);
}
/** Ceux qui ne se battent pas restent calmes, même quand leurs voisins s'énervent. */
function calmGala(m) {
  m.order('vasselin', { aggressive: false });
  m.order('rocco', { aggressive: false });
}
/** Les vigiles passent à l'attaque. */
function alarm(m, keys) {
  for (const key of keys) m.order(key, { aggressive: true, attack: true });
}

/* ---------- farine et diversion : des ennemis qui ne voient plus rien un moment ---------- */
const BLIND = ['*kof* J’y vois rien !', 'De la FARINE ?!', '*kof kof*', 'Mes yeux !'],
  LOOK_UP = ['Ooooh !', 'Le feu d’artifice !', 'Waouh...', 'C’est déjà le 14 ?'];
/** Les ennemis `keys` vivants cessent de se battre pendant `t` images (m.vars.s.daze en tient le compte). */
function daze(m, keys, lines, t = 6 * SEC) {
  const live = keys.filter((k) => m.get(k)?.alive);
  for (const key of live) m.order(key, { aggressive: false, say: pick(lines) });
  m.vars.s.daze = { keys: [...(m.vars.s.daze?.keys || []), ...live], t };
  return live.length;
}
/** `hostile` faux : personne n'était repéré, ils reprennent simplement leur garde. */
function tickDaze(m, dt, hostile = true) {
  const d = m.vars.s.daze;
  if (!d || (d.t -= dt) > 0) return;
  m.vars.s.daze = null;
  if (hostile) alarm(m, d.keys);
}

/* ---------- méfiance des vigiles envers les faux invités ---------- */
const GUNS = ['pistol', 'shotgun', 'frf2', 'famas', 'aa52', 'lrac', 'mortier', 'grenade', 'artifice'];
/**
 * Méfiance de 0 à 1 (m.vars.s.sus) : ce que font les équipiers à bord. Sans costard, en courant, arme à la main ou
 * trop près du maire sous le nez d'un vigile, elle monte ; sinon elle redescend.
 */
function suspicion(m, aboard, keys, dt) {
  const s = m.vars.s,
    mayor = m.get('vasselin');
  let rate = -0.0012;
  for (const pl of aboard) {
    if (pl.look !== 'costard') rate += 0.004;
    if (pl.moving && pl.cmd?.run) rate += 0.006;
    if (!pl.held && GUNS.includes(pl.weapon)) rate += 0.003;
    const close = mayor && hyp(pl.x - mayor.x, pl.y - mayor.y) < 50,
      watched = keys.some((k) => {
        const g = m.get(k);
        return g?.alive && hyp(pl.x - g.x, pl.y - g.y) < 140;
      });
    if (close && watched) rate += 0.0025;
  }
  // le nez en l'air ou plein de farine, ils ne remarquent plus rien
  if (s.daze) rate = Math.min(rate, 0);
  s.sus = clamp((s.sus || 0) + rate * dt, 0, 1);
  return s.sus;
}

/* ---------- fusées (comme les artifices de Dédé, vues de tous les joueurs proches) ---------- */
const TRAIL = { r: 1, g: 0.75, b: 0.35 };
/** n fusées tirées autour de `at`, de forme `shell` (indice des formes de systems/fireworks.js) ou au hasard. */
function rockets(at, n = 1, { spread = 40, shell = null, fuse = [40, 75] } = {}) {
  for (let i = 0; i < n; i++)
    S.fw.push({
      x: at.x + rand(-spread, spread),
      y: at.y + rand(-spread, spread),
      z: 24,
      vx: rand(-0.8, 0.8),
      vy: rand(-0.8, 0.8),
      vz: rand(6.5, 8.5),
      fuse: Math.round(rand(...fuse)),
      ci: Math.floor(rnd() * 6),
      si: shell ?? Math.floor(rnd() * 8),
      col: TRAIL,
    });
}
const TRICOLORE = 6,
  COEUR = 7;

/* ---------- rues ---------- */
const PARIS_K = [];
for (let k = RING; k <= NB - RING; k++) PARIS_K.push(k);
/** Carrefours de Paris dont la distance à P est entre `near` et `far`, du plus proche de `want` au plus loin. */
function crossings(P, near, far, want = (near + far) / 2) {
  const out = [];
  for (const i of PARIS_K)
    for (const j of PARIS_K) {
      const q = { x: RC(i), y: RC(j) },
        d = hyp(q.x - P.x, q.y - P.y);
      if (d >= near && d <= far) out.push({ ...q, d });
    }
  return out.sort((a, b) => Math.abs(a.d - want) - Math.abs(b.d - want));
}
/** Place de stationnement sur la rue est-ouest la plus proche de P. */
function parkingNear(P) {
  const k = (v) => clamp(Math.round((v - RC(0)) / SEG), RING, NB - RING),
    i = clamp(Math.floor((P.x - RC(0)) / SEG), RING, NB - RING - 1);
  return { x: RC(i) + SEG / 2, y: RC(k(P.y)) + PARK, a: 0 };
}
/** Quai haut (la rue) de la rive que longe un bateau. */
const quayRoad = (dir) => RC(dir > 0 ? SEINE_ROW + 1 : SEINE_ROW);
/** Point du quai haut à hauteur du bateau `b`, `ahead` devant lui. */
const roadAbreast = (b, ahead) => ({
  x: clamp(b.x + b.dir * ahead, ORIGIN + 200, WORLD - ORIGIN - 200),
  y: quayRoad(b.dir),
});
/** La promenade du quai bas que longe le bateau, pour y poser un objet. */
const quayAt = (b, ahead) => ({
  x: clamp(b.x + b.dir * ahead, ORIGIN + 60, WORLD - ORIGIN - 60),
  y: quayY(b.dir),
  low: true,
});

export {
  BLIND,
  COEUR,
  LOOK_UP,
  SEC,
  TRICOLORE,
  alarm,
  calmGala,
  clearGala,
  crossings,
  daze,
  gala,
  galaKeys,
  gang,
  parkingNear,
  quayAt,
  quayRoad,
  roadAbreast,
  rockets,
  suspicion,
  tickDaze,
};
