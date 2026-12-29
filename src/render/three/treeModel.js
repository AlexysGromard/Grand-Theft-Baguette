// Forme des platanes : squelette de branches et cartes de feuilles, tirés d'une graine. Module sans DOM (testable).
import * as T from 'three';
import { TAU, mulberry } from '../../core/utils.js';

// arbre de référence, mis à l'échelle de chaque emplacement (trees.js)
const HEIGHT = 80,
  CLEAR = 36, // tronc dégagé : on voit la rue sous la couronne
  RADIUS = 21;
const CENTER = new T.Vector3(0, 57, 0),
  HALF = new T.Vector3(RADIUS, HEIGHT - 57, RADIUS);
// couches de la texture (trees.js) et niveaux de détail, lus par le shader dans l'attribut `tree`
const LEAF = 0,
  BARK = 1;
const LOD = { near: 0, mid: 1, far: 2, always: 3 };
const DETAIL = {
  [LOD.near]: { sides: 9, twigs: 4, cards: 13, size: 15, fold: true, tiles: 3 },
  [LOD.mid]: { sides: 5, twigs: 0, cards: 5, size: 22, tiles: 0 },
  [LOD.far]: { sides: 3, twigs: -1, cards: 2, size: 27, tiles: 0 },
};

/** Accumule des sommets ; ao : part de lumière qui arrive (1 : à découvert), flex : prise au vent. */
class Mesher {
  constructor(lod) {
    this.lod = lod;
    this.position = [];
    this.normal = [];
    this.uv = [];
    this.tree = [];
    this.ao = [];
    this.index = [];
    this.n = 0;
  }
  vertex(p, n, u, v, layer, flex, ao) {
    this.position.push(p.x, p.y, p.z);
    this.normal.push(n.x, n.y, n.z);
    this.uv.push(u, v);
    this.tree.push(layer, flex, this.lod);
    this.ao.push(ao);
    return this.n++;
  }
  geometry() {
    const g = new T.BufferGeometry();
    for (const [name, size] of [
      ['position', 3],
      ['normal', 3],
      ['uv', 2],
      ['tree', 3],
      ['ao', 1],
    ])
      g.setAttribute(name, new T.Float32BufferAttribute(this[name], size));
    g.setIndex(this.index);
    return g;
  }
}

/** Branche le long d'une courbe, de rayon r0 à r1 ; flare : pied évasé. */
function limb(m, curve, r0, r1, sides, steps, flare = 0) {
  const { tangents, normals, binormals } = curve.computeFrenetFrames(steps),
    len = curve.getLength(),
    p = new T.Vector3(),
    n = new T.Vector3(),
    start = m.n;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps,
      c = curve.getPoint(t),
      r = r0 + (r1 - r0) * t + flare * (1 - t) ** 7,
      ao = c.y < CLEAR ? 1 : 0.55;
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * TAU;
      n.copy(normals[i]).multiplyScalar(Math.cos(a)).addScaledVector(binormals[i], Math.sin(a));
      p.copy(c).addScaledVector(n, r);
      m.vertex(p, n, k / sides, (t * len) / 17, BARK, Math.max(0, (c.y - CLEAR) / HEIGHT), ao);
    }
  }
  const flip = tangents[0].dot(new T.Vector3().crossVectors(normals[0], binormals[0])) < 0;
  for (let i = 0; i < steps; i++)
    for (let k = 0; k < sides; k++) {
      const a = start + i * (sides + 1) + k,
        b = a + sides + 1;
      if (flip) m.index.push(a, b, a + 1, b, b + 1, a + 1);
      else m.index.push(a, a + 1, b, b, a + 1, b + 1);
    }
}

const _u = new T.Vector3(),
  _v = new T.Vector3(),
  _p = new T.Vector3();
/** Touffe de feuilles : un carré de l'atlas (2 x 2 cases), plié en deux pour garder du volume de profil. */
function card(m, at, out, size, tile, spin, light, ao, flex, fold) {
  _u.set(-out.z, 0.001, out.x).normalize();
  _v.crossVectors(out, _u).normalize();
  const c = Math.cos(spin),
    s = Math.sin(spin),
    ux = _u.clone().multiplyScalar(c).addScaledVector(_v, s),
    vx = _v.clone().multiplyScalar(c).addScaledVector(_u, -s),
    u0 = (tile % 2) / 2,
    v0 = tile < 2 ? 0.5 : 0,
    cols = fold ? 2 : 1,
    start = m.n;
  for (let i = 0; i <= cols; i++)
    for (let j = 0; j < 2; j++) {
      const a = i / cols;
      _p.copy(at)
        .addScaledVector(ux, (a - 0.5) * size)
        .addScaledVector(vx, (j - 0.5) * size)
        .addScaledVector(out, fold && i === 1 ? size * 0.16 : 0);
      m.vertex(_p, light, u0 + a / 2, v0 + j / 2, LEAF, flex, ao);
    }
  for (let i = 0; i < cols; i++) {
    const a = start + i * 2;
    m.index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
}

const inCrown = (x, y, z) => new T.Vector3(x, y, z).multiply(HALF).add(CENTER);
/** Charpente commune à tous les niveaux de détail d'une même graine : branches maîtresses et masses de feuillage. */
function skeleton(seed) {
  const rnd = mulberry(seed),
    fork = new T.Vector3((rnd() - 0.5) * 2, CLEAR - 6, (rnd() - 0.5) * 2),
    trunk = new T.CatmullRomCurve3([
      new T.Vector3(),
      new T.Vector3((rnd() - 0.5) * 1.6, CLEAR * 0.45, (rnd() - 0.5) * 1.6),
      fork,
    ]),
    lobes = [{ c: inCrown((rnd() - 0.5) * 0.3, 0.62, (rnd() - 0.5) * 0.3), r: 0.42 }],
    turn = rnd() * TAU;
  // deux étages de masses de feuillage autour d'une masse centrale : la silhouette n'est jamais une boule
  for (const [n, y, d, r] of [
    [5, -0.45, 0.66, 0.37],
    [4, 0.16, 0.6, 0.41],
  ])
    for (let i = 0; i < n; i++) {
      const a = turn + ((i + y + (rnd() - 0.5) * 0.5) / n) * TAU,
        k = d * (0.78 + rnd() * 0.44);
      lobes.push({
        c: inCrown(Math.cos(a) * k, y + (rnd() - 0.5) * 0.4, Math.sin(a) * k),
        r: r * (0.8 + rnd() * 0.4),
      });
    }
  // la première branche prolonge le tronc, les autres en partent un peu plus bas
  const limbs = lobes.map(({ c }, i) => {
    const from = i ? trunk.getPoint(0.82 + rnd() * 0.16) : fork,
      mid = fork.clone().lerp(c, 0.5);
    mid.y += (c.y - fork.y) * 0.16 - 1.5;
    return new T.QuadraticBezierCurve3(from, mid, c);
  });
  return { trunk, limbs, lobes, rnd };
}

/** Direction k sur n, répartie régulièrement sur une sphère ; k peut être un peu décalé au hasard. */
function onSphere(k, n, out) {
  const y = Math.max(-1, 1 - (2 * (k + 0.5)) / n),
    r = Math.sqrt(1 - y * y),
    a = k * 2.39996;
  return out.set(Math.cos(a) * r, y, Math.sin(a) * r);
}

/** Lumière reçue au point p de la couronne : sombre au coeur et dessous. */
function openness(p) {
  const d = _p.copy(p).sub(CENTER).divide(HALF),
    r = Math.min(1, d.length());
  return (0.3 + 0.7 * r ** 1.6) * (0.82 + 0.18 * Math.max(-1, Math.min(1, d.y * 1.4)));
}

/** Platane au niveau de détail `lod` ; deux niveaux d'une même graine ont la même silhouette. */
function treeGeometry(seed, lod) {
  const { sides, twigs, cards, size, fold, tiles } = DETAIL[lod],
    { trunk, limbs, lobes, rnd } = skeleton(seed),
    m = new Mesher(lod),
    dir = new T.Vector3(),
    out = new T.Vector3(),
    light = new T.Vector3(),
    at = new T.Vector3();
  limb(m, trunk, 2.4, 1.95, sides, lod === LOD.near ? 7 : 2, 1.3);
  if (twigs >= 0)
    limbs.forEach((c, i) => {
      limb(m, c, i ? 1.25 : 1.95, 0.4, Math.max(3, sides - 3), lod === LOD.near ? 5 : 2);
      const { c: heart, r } = lobes[i];
      for (let k = 0; k < twigs; k++) {
        const from = c.getPoint(0.45 + 0.13 * k);
        onSphere(k + rnd() * 0.6, twigs, dir);
        at.copy(heart).addScaledVector(dir.multiply(HALF), r * 0.85);
        const mid = from.clone().lerp(at, 0.5);
        mid.y += 1.2;
        limb(m, new T.QuadraticBezierCurve3(from, mid, at.clone()), 0.5, 0.14, 3, 2);
      }
    });
  for (const { c, r } of lobes)
    for (let k = 0; k < cards; k++) {
      onSphere(k + (rnd() - 0.5) * 0.7, cards, dir);
      at.copy(dir)
        .multiply(HALF)
        .multiplyScalar(r * (0.55 + rnd() * 0.5))
        .add(c);
      out
        .set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5)
        .multiplyScalar(2.4)
        .add(dir)
        .normalize();
      // normale de la masse de feuillage, pas de la carte : l'éclairage tourne doucement autour de l'arbre
      light.copy(at).sub(CENTER).divide(HALF).multiplyScalar(0.8).addScaledVector(dir, 0.7);
      light.y += 0.25;
      light.normalize();
      const flex = 0.35 + 0.65 * Math.min(1, at.distanceTo(CENTER) / RADIUS);
      card(
        m,
        at,
        out,
        size * (0.85 + rnd() * 0.3),
        tiles ? Math.floor(rnd() * tiles) : 3,
        rnd() * TAU,
        light,
        openness(at) * (0.86 + rnd() * 0.22),
        flex,
        fold,
      );
    }
  return m.geometry();
}

/** Ombre d'un platane : tronc et éclats opaques, sans texture à lire ; ils laissent passer des taches de soleil. */
function treeShadow(seed) {
  const { trunk, limbs, lobes, rnd } = skeleton(seed),
    m = new Mesher(LOD.always),
    dir = new T.Vector3(),
    at = new T.Vector3(),
    out = new T.Vector3();
  limb(m, trunk, 2.7, 2, 4, 1);
  for (const c of limbs) limb(m, c, 1.2, 0.4, 3, 1);
  for (const { c, r } of lobes)
    for (let k = 0; k < 7; k++) {
      onSphere(k + rnd() * 0.7, 7, dir);
      at.copy(dir)
        .multiply(HALF)
        .multiplyScalar(r * (0.5 + rnd() * 0.45))
        .add(c);
      out.set(rnd() - 0.5, rnd() * 0.9 + 0.2, rnd() - 0.5).normalize();
      card(m, at, out, 4 + rnd() * 5, 0, rnd() * TAU, out, 1, 0, false);
    }
  return m.geometry();
}

/** Buisson (jardinières, pots) de rayon 1 ; il pousse au-dessus de 0. */
function bushGeometry(seed) {
  const rnd = mulberry(seed),
    m = new Mesher(LOD.always),
    dir = new T.Vector3(),
    at = new T.Vector3(),
    out = new T.Vector3();
  for (let k = 0; k < 16; k++) {
    onSphere(k, 16, dir);
    dir.y = Math.abs(dir.y);
    at.copy(dir).multiplyScalar(0.5 + rnd() * 0.15);
    out
      .set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5)
      .multiplyScalar(1.3)
      .add(dir)
      .normalize();
    card(m, at, out, 0.95, 3, rnd() * TAU, dir, 0.55 + 0.45 * at.length(), 0.03, false);
  }
  return m.geometry();
}

/** Lierre qui tombe d'un mur sur 1 x 1 (le haut à y = 0), l'extérieur vers +z. */
function ivyGeometry(seed) {
  const rnd = mulberry(seed),
    m = new Mesher(LOD.always),
    at = new T.Vector3(),
    out = new T.Vector3();
  // des tiges de longueurs inégales, serrées en haut ; chacune porte ses touffes jusqu'au bout
  const STEMS = 11;
  for (let k = 0; k < STEMS; k++) {
    const x = (k + 0.5 + (rnd() - 0.5) * 0.6) / STEMS - 0.5,
      long = (0.3 + 0.7 * rnd()) * (1 - 1.1 * x * x);
    for (let d = 0; d < long; d += 0.17) {
      at.set(x + (rnd() - 0.5) * 0.05, -d - 0.06, 0.02 + rnd() * 0.04);
      out.set((rnd() - 0.5) * 0.6, 0.2 + rnd() * 0.4, 1).normalize();
      card(m, at, out, 0.27 - 0.08 * d, 3, (rnd() - 0.5) * 1.5, out, 0.42 + rnd() * 0.3, 0.012, false);
    }
  }
  return m.geometry();
}

export { CLEAR, HEIGHT, LEAF, LOD, RADIUS, bushGeometry, ivyGeometry, treeGeometry, treeShadow };
