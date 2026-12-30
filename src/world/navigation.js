// Navigation des poursuivants sur la grille de rues (pure : pas de DOM, testable).
import { clamp, hyp } from '../core/utils.js';
import { LOUVRE, los } from './city.js';
import { findRoute } from './gps.js';
import { HALF_ROAD, NB, RC, SEG } from './layout.js';
import { RIVER_MID } from './seine.js';

const { court, pyramid } = LOUVRE,
  gate = { x: pyramid.x, y: court.y1 + 20 }, // l'ouverture de la cour, côté quai
  inCourt = (o) => o.x > court.x0 && o.x < court.x1 && o.y > court.y0 && o.y < court.y1;
/** Où s'arrêter en voiture pour rejoindre P : la cour du Louvre est fermée aux voitures. */
const curbOf = (P) => (inCourt(P) ? { x: gate.x, y: court.y1 + 70 } : P);
/** À pied vers la cour, fermée sur trois côtés : l'ouverture, puis un flanc de la pyramide, puis P (null). */
function throughCourt(e, P) {
  if (!inCourt(e) && hyp(gate.x - e.x, gate.y - e.y) > 50) return gate;
  const side = { x: pyramid.x + ((P.y < pyramid.y ? P : e).x < pyramid.x ? -140 : 140), y: pyramid.y };
  // sur l'autre flanc : il passe derrière la pyramide
  if (inCourt(e) && P.y < pyramid.y && Math.abs(e.x - side.x) > 200)
    return { x: pyramid.x, y: court.y0 + 40 };
  const same = e.y < pyramid.y === P.y < pyramid.y;
  return same || hyp(side.x - e.x, side.y - e.y) < 40 ? null : side;
}

function navTarget(e, P) {
  if (e.navT > 0) {
    e.navT--;
    return e.nav;
  }
  e.navT = 12;
  if (hyp(P.x - e.x, P.y - e.y) < 180 || los(e.x, e.y, P.x, P.y)) {
    e.nav = null;
    return null;
  }
  if (inCourt(P)) {
    const via = throughCourt(e, P);
    if (via !== gate || los(e.x, e.y, gate.x, gate.y)) return (e.nav = via);
    P = gate;
  }
  const fi = (e.x - HALF_ROAD) / SEG,
    fj = (e.y - HALF_ROAD) / SEG,
    i = clamp(Math.round(fi), 0, NB),
    j = clamp(Math.round(fj), 0, NB);
  const pi = clamp(Math.round((P.x - HALF_ROAD) / SEG), 0, NB),
    pj = clamp(Math.round((P.y - HALF_ROAD) / SEG), 0, NB),
    ix = RC(i),
    iy = RC(j);
  const onH = Math.abs(e.y - iy) < 90,
    onV = Math.abs(e.x - ix) < 90;
  let tx, ty;
  if (hyp(e.x - ix, e.y - iy) < 90) {
    if (i === pi && j === pj) {
      e.nav = null;
      return null;
    }
    // de l'autre côté de la Seine : on suit l'itinéraire du GPS jusqu'à un pont
    if (e.y < RIVER_MID !== P.y < RIVER_MID) {
      const next = findRoute(e.x, e.y, P.x, P.y).road.find((q) => hyp(q.x - ix, q.y - iy) > 90);
      if (next) {
        e.nav = { x: next.x, y: next.y };
        return e.nav;
      }
    }
    const di = pi - i,
      dj = pj - j;
    if (Math.abs(di) >= Math.abs(dj)) {
      tx = RC(i + Math.sign(di));
      ty = iy;
    } else {
      tx = ix;
      ty = RC(j + Math.sign(dj));
    }
  } else if (onH) {
    const ia = clamp(Math.floor(fi), 0, NB),
      ib = clamp(Math.ceil(fi), 0, NB);
    const da = Math.abs(RC(ia) - P.x) + Math.abs(iy - P.y),
      db = Math.abs(RC(ib) - P.x) + Math.abs(iy - P.y);
    tx = da < db ? RC(ia) : RC(ib);
    ty = iy;
  } else if (onV) {
    const ja = clamp(Math.floor(fj), 0, NB),
      jb = clamp(Math.ceil(fj), 0, NB);
    const da = Math.abs(RC(ja) - P.y) + Math.abs(ix - P.x),
      db = Math.abs(RC(jb) - P.y) + Math.abs(ix - P.x);
    ty = da < db ? RC(ja) : RC(jb);
    tx = ix;
  } else {
    tx = ix;
    ty = iy;
  }
  e.nav = { x: tx, y: ty };
  return e.nav;
}

export { curbOf, navTarget };
