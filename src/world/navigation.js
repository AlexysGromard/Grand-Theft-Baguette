// Navigation des poursuivants sur la grille de rues (pure : pas de DOM, testable).
import { clamp, hyp } from '../core/utils.js';
import { los } from './city.js';
import { findRoute } from './gps.js';
import { HALF_ROAD, NB, RC, SEG } from './layout.js';
import { RIVER_MID } from './seine.js';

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

export { navTarget };
