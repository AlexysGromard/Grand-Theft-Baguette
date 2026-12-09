// Immeubles des pâtés d'habitation : chaque aile est découpée en parcelles d'une largeur en travées,
// chacune avec son nombre d'étages, son style et sa teinte (rues moins uniformes, murs pignons visibles).
// Pur (ni DOM ni three.js) : testable.
import { mulberry } from '../core/utils.js';
import { CHIC, POPU } from './layout.js';

const BAY = 40, // une travée : une colonne de fenêtres
  FLOOR = 37.5, // un étage (~2,7 m)
  GROUND = 56, // rez-de-chaussée (~4 m) : boutiques et porches à la taille du joueur
  COURT = 110; // profondeur des ailes autour de la cour
// étages (rez-de-chaussée compris) et nombre de teintes par style
const STYLES = {
  haussmann: { floors: [6, 7], tints: 3 },
  faubourg: { floors: [4, 6], tints: 4 },
  brique: { floors: [6, 8], tints: 1 },
};

function styleFor(key, r) {
  if (POPU.has(key)) return r() < 0.3 ? 'brique' : 'faubourg';
  if (CHIC.has(key)) return 'haussmann';
  return r() < 0.15 ? 'faubourg' : 'haussmann'; // quelques vieux immeubles dans le centre
}

/** Largeurs en travées d'une aile : 2 à 4 travées par immeuble, jamais une seule. */
function splitBays(total, r) {
  const out = [];
  let left = total;
  while (left > 0) {
    let n = Math.min(left, 2 + Math.floor(r() * 3));
    if (left - n === 1) n = left - n > 0 && n < 4 ? n + 1 : n - 1;
    out.push(n);
    left -= n;
  }
  return out;
}

/**
 * Parcelles d'un bloc : { x0, y0, x1, y1, axis, bays, floors, h, style, tint }.
 * axis : direction de l'aile ('x' pour les ailes nord et sud, 'y' pour est et ouest).
 */
function parcelsOf(b) {
  const r = mulberry(b.bx * 131 + b.by * 17 + 5),
    key = b.bx + ',' + b.by,
    I = b.in;
  // pâté rogné (autour de l'Étoile) trop court pour des ailes latérales : deux ailes nord et sud jointives
  const mid = (I.y0 + I.y1) / 2,
    wings =
      I.y1 - I.y0 - 2 * COURT < 2 * BAY
        ? [
            [I.x0, I.y0, I.x1, mid, 'x'],
            [I.x0, mid, I.x1, I.y1, 'x'],
          ]
        : [
            [I.x0, I.y0, I.x1, I.y0 + COURT, 'x'],
            [I.x0, I.y1 - COURT, I.x1, I.y1, 'x'],
            [I.x0, I.y0 + COURT, I.x0 + COURT, I.y1 - COURT, 'y'],
            [I.x1 - COURT, I.y0 + COURT, I.x1, I.y1 - COURT, 'y'],
          ];
  const out = [];
  for (const [x0, y0, x1, y1, axis] of wings) {
    const len = axis === 'x' ? x1 - x0 : y1 - y0,
      bays = splitBays(Math.floor(len / BAY), r),
      extra = (len - bays.reduce((s, n) => s + n, 0) * BAY) / bays.length;
    let p = axis === 'x' ? x0 : y0;
    for (const n of bays) {
      const size = n * BAY + extra,
        style = styleFor(key, r),
        [lo, hi] = STYLES[style].floors,
        floors = lo + Math.floor(r() * (hi - lo + 1)),
        rect = axis === 'x' ? { x0: p, y0, x1: p + size, y1 } : { x0, y0: p, x1, y1: p + size };
      // toit : mansardé en zinc (haussmannien), zinc bas ou tuiles (faubourg), terrasse (brique)
      const roof =
        style === 'haussmann' ? 'mansard' : style === 'brique' ? 'flat' : r() < 0.5 ? 'tuile' : 'low';
      out.push({
        ...rect,
        axis,
        bays: n,
        floors,
        h: GROUND + (floors - 1) * FLOOR,
        style,
        tint: Math.floor(r() * STYLES[style].tints),
        roof,
      });
      p += size;
    }
  }
  return out;
}

/** Côtés de la parcelle qui donnent sur la rue (bord du bloc). */
function streetSides(p, I) {
  const e = 1e-6;
  return { N: p.y0 < I.y0 + e, S: p.y1 > I.y1 - e, W: p.x0 < I.x0 + e, E: p.x1 > I.x1 - e };
}

export { BAY, COURT, FLOOR, GROUND, STYLES, parcelsOf, streetSides };
