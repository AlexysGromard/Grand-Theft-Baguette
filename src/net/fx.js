// Effets passagers de la ville du serveur (tirs, étincelles, textes, lacrymos, explosions, sons), relevés à
// chaque pas et envoyés avec l'instantané suivant aux joueurs qui sont assez près pour les voir ou les
// entendre (pur : partagé par le serveur et le navigateur).
import { FIREWORKS, SHELLS } from '../systems/fireworks.js';
import { VIEW } from './snapshot.js';

const PARTS = ['spark', 'muzzle'];
const NADES = ['lacrymo', 'grenade', 'mortier', 'boule', 'cochon'];
const SPARK_Z = 7; // étincelles sans altitude connue : au ras de la rue
const q = (v) => Math.round(v * 4);
const v100 = (v) => Math.round(v * 100);

/**
 * Côté serveur : ajoute à `out` les effets apparus dans S depuis le dernier appel (marqués au passage).
 * Chaque effet est [genre, x, y, ...] ; un son peut aussi ne viser qu'un joueur (voir fxFor).
 */
function collectFx(S, out) {
  for (const b of S.bullets)
    if (!b.sent) {
      b.sent = true;
      out.push([
        'u',
        q(b.x),
        q(b.y),
        v100(b.vx),
        v100(b.vy),
        Math.round(b.life),
        b.owner === 'cop' ? 1 : 0,
        b.boom ? 1 : 0,
        q(b.z),
        v100(b.vz),
      ]);
    }
  for (const t of S.texts)
    if (!t.sent) {
      t.sent = true;
      out.push(['t', q(t.x), q(t.y), t.s, t.c, t.size]);
    }
  for (const p of S.parts)
    if (!p.sent) {
      p.sent = true;
      const k = PARTS.indexOf(p.type);
      if (k >= 0)
        out.push([
          'p',
          q(p.x),
          q(p.y),
          v100(p.vx),
          v100(p.vy),
          Math.round(p.life),
          p.max,
          p.size,
          k,
          q(p.z ?? SPARK_Z),
        ]);
    }
  for (const n of S.nades)
    if (!n.sent) {
      n.sent = true;
      const k = n.mode === 'cochonnet' ? 'cochon' : n.kind || 'lacrymo';
      out.push([
        'n',
        q(n.x0),
        q(n.y0),
        q(n.x1),
        q(n.y1),
        Math.round(n.dur),
        NADES.indexOf(k),
        Math.round(n.h),
        q(n.z0),
        q(n.z1),
      ]);
    }
  for (const f of S.fw)
    if (f.fuse !== undefined && !f.sent) {
      f.sent = true;
      out.push([
        'f',
        q(f.x),
        q(f.y),
        v100(f.vx),
        v100(f.vy),
        Math.round(f.fuse),
        f.ci,
        f.si,
        q(f.z),
        v100(f.vz),
      ]);
    }
  for (const g of S.gas)
    if (!g.sent) {
      g.sent = true;
      out.push(['g', q(g.x), q(g.y), Math.round(g.max), Math.round(g.life), q(g.z || 0)]);
    }
}

/** Côté serveur : un son de la simulation (voir core/sfx.js), en effet à envoyer. */
function soundFx(name, args, at) {
  if (!at || at.own) return null; // sans destinataire, ou déjà joué par le navigateur qui conduit
  return at.pl ? ['s', 0, 0, name, args, 0, at.pl] : ['s', q(at.x), q(at.y), name, args, at.range];
}

/** Côté serveur : les effets que doit recevoir le joueur `pl`, placé en P. */
function fxFor(list, P, pl) {
  const out = [];
  for (const e of list) {
    if (e[0] === 's' && e[6]) {
      if (e[6] === pl) out.push(e.slice(0, 6));
      continue;
    }
    const r = e[0] === 's' ? e[5] : VIEW;
    if (Math.hypot(e[1] / 4 - P.x, e[2] / 4 - P.y) < r) out.push(e);
  }
  return out;
}

// --- côté navigateur : lecture prudente ---

/** Altitude reçue (en quarts d'unité) : entre le fond de la Seine et bien au-dessus des toits. */
const alt = (v) => Number.isInteger(v) && v > -800 && v < 16000;
const int = (v) => Number.isInteger(v) && Math.abs(v) < 1e9;
const COLOR_RE = /^#[0-9a-f]{3,6}$/i;
const ARG_RE = /^[a-z][a-z0-9]{0,11}$/; // mots courts : noms d'armes (frf2, aa52), types d'onde

/**
 * Effet reçu, décodé en objet { kind, x, y, ... }, ou null s'il est invalide. Les sons ne sont joués que
 * s'ils existent (audio.js vérifie le nom) et leurs paramètres sont des nombres ou des mots courts.
 */
function readFx(e) {
  if (!Array.isArray(e) || typeof e[0] !== 'string' || !int(e[1]) || !int(e[2])) return null;
  const x = e[1] / 4,
    y = e[2] / 4;
  switch (e[0]) {
    case 'u':
      if (![3, 4, 5, 9].every((i) => int(e[i])) || e[5] > 120 || !alt(e[8])) return null;
      return {
        kind: 'bullet',
        x,
        y,
        vx: e[3] / 100,
        vy: e[4] / 100,
        z: e[8] / 4,
        vz: e[9] / 100,
        life: e[5],
        owner: e[6] ? 'cop' : 'player',
        rocket: e[7] === 1,
      };
    case 't':
      if (typeof e[3] !== 'string' || e[3].length > 60) return null;
      return {
        kind: 'text',
        x,
        y,
        s: e[3],
        c: typeof e[4] === 'string' && COLOR_RE.test(e[4]) ? e[4] : '#fff',
        size: int(e[5]) && e[5] > 0 && e[5] < 60 ? e[5] : 16,
      };
    case 'p':
      if (
        ![3, 4, 5, 6, 7].every((i) => typeof e[i] === 'number' && Number.isFinite(e[i])) ||
        !PARTS[e[8]] ||
        !alt(e[9])
      )
        return null;
      return {
        kind: 'part',
        x,
        y,
        vx: e[3] / 100,
        vy: e[4] / 100,
        life: Math.min(e[5], 120),
        max: Math.min(e[6], 120),
        size: Math.min(e[7], 30),
        type: PARTS[e[8]],
        z: e[9] / 4,
      };
    case 'n':
      if (![3, 4, 5, 7].every((i) => int(e[i])) || e[5] <= 0 || e[5] > 300 || e[7] < 0 || e[7] > 300)
        return null;
      if (!Number.isInteger(e[6]) || !NADES[e[6]] || !alt(e[8]) || !alt(e[9])) return null;
      return {
        kind: 'nade',
        x,
        y,
        x1: e[3] / 4,
        y1: e[4] / 4,
        dur: e[5],
        what: NADES[e[6]],
        h: e[7],
        z: e[8] / 4,
        z1: e[9] / 4,
      };
    case 'g':
      if (!int(e[3]) || !int(e[4]) || e[3] > 200 || e[4] > 1000 || !alt(e[5])) return null;
      return { kind: 'gas', x, y, z: e[5] / 4, max: e[3], life: e[4] };
    case 'b':
      return alt(e[3]) ? { kind: 'boom', x, y, z: e[3] / 4 } : null;
    case 'f':
      if (
        ![3, 4, 5, 6, 7, 9].every((i) => int(e[i])) ||
        e[5] > 120 ||
        !FIREWORKS[e[6]] ||
        !SHELLS[e[7]] ||
        !alt(e[8])
      )
        return null;
      return {
        kind: 'rocket',
        x,
        y,
        z: e[8] / 4,
        vx: e[3] / 100,
        vy: e[4] / 100,
        vz: e[9] / 100,
        fuse: e[5],
        ci: e[6],
        si: e[7],
      };
    case 's': {
      const args = e[4];
      if (typeof e[3] !== 'string' || !ARG_RE.test(e[3]) || !Array.isArray(args) || args.length > 6)
        return null;
      const ok = (a) =>
        (typeof a === 'number' && Number.isFinite(a)) || (typeof a === 'string' && ARG_RE.test(a));
      if (!args.every(ok)) return null;
      return { kind: 'sound', x, y, name: e[3], args, range: int(e[5]) ? e[5] : 0 };
    }
  }
  return null;
}

export { collectFx, fxFor, readFx, soundFx };
