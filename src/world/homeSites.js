// Immeubles des appartements dans la ville (#151) : porte cochère et porte du garage sur la rue (pur).
// Leur place est dans world/homes.js (SITES).
import { blocks } from './city.js';
import { GARAGE_ALONG, SITES as RAW } from './homes.js';
import { HALF_ROAD, LANE, SIDEWALK } from './layout.js';

const DOOR = SIDEWALK - 10, // comme les boutiques : sur le trottoir, 10 devant la façade
  GARAGE_DEPTH = 25, // centre de la zone où l'on s'arrête pour rentrer la voiture
  GARAGE_REACH = 42;
// normale vers la rue, sens « le long » de la façade, et sens de circulation sur la voie de droite côté immeuble
const SIDES = {
  S: { nx: 0, ny: 1, tx: 1, ty: 0, a: Math.PI },
  N: { nx: 0, ny: -1, tx: 1, ty: 0, a: 0 },
  E: { nx: 1, ny: 0, tx: 0, ty: 1, a: Math.PI / 2 },
  W: { nx: -1, ny: 0, tx: 0, ty: 1, a: -Math.PI / 2 },
};

function site(kind, r) {
  const b = blocks[r.by][r.bx],
    s = SIDES[r.side];
  // bord du trottoir (côté rue) au droit de la porte
  const edge =
    r.side === 'S'
      ? { x: b.x0 + (b.x1 - b.x0) * r.off, y: b.y1 }
      : r.side === 'N'
        ? { x: b.x0 + (b.x1 - b.x0) * r.off, y: b.y0 }
        : r.side === 'W'
          ? { x: b.x0, y: b.y0 + (b.y1 - b.y0) * r.off }
          : { x: b.x1, y: b.y0 + (b.y1 - b.y0) * r.off };
  const at = (along, depth) => ({
    x: edge.x + s.tx * along - s.nx * depth,
    y: edge.y + s.ty * along - s.ny * depth,
  });
  const lane = HALF_ROAD - LANE, // de la bordure à l'axe de la voie de droite
    out = Math.atan2(s.ny, s.nx); // face à la rue
  return {
    kind,
    b,
    side: r.side,
    addr: r.addr,
    n: s,
    door: { ...at(0, DOOR), a: out },
    garage: { ...at(GARAGE_ALONG, DOOR), a: out },
    // là où l'on s'arrête en voiture pour rentrer au garage
    gate: at(GARAGE_ALONG, SIDEWALK - GARAGE_DEPTH),
    // la voiture qui sort du garage : sur la voie de droite, dans le sens de la circulation
    exit: { ...at(GARAGE_ALONG, -lane), a: s.a },
    facade: at(0, SIDEWALK), // pied de la façade, au droit de la porte cochère
    garageFacade: at(GARAGE_ALONG, SIDEWALK),
  };
}
const HOME_SITES = Object.fromEntries(Object.entries(RAW).map(([k, r]) => [k, site(k, r)]));

/** Vrai devant une porte de garage : on n'y gare pas de voiture au démarrage. */
const beforeGarage = (x, y) =>
  Object.values(HOME_SITES).some((h) => Math.hypot(x - h.gate.x, y - h.gate.y) < 130);

export { GARAGE_REACH, HOME_SITES, beforeGarage };
