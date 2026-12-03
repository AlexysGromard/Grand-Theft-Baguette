// Mobilier urbain parisien : placement sur les trottoirs (pur : pas de DOM, testable).
// Lampadaires, colonnes Morris, fontaines Wallace, kiosques, bancs, poubelles, bouches de métro Guimard
// et terrasses de café. Les objets imposants deviennent des obstacles (ajoutés aux `solids` du bloc).
import { mulberry } from '../core/utils.js';
import { blocks } from './city.js';
import { HALF_ROAD } from './layout.js';
import { POLICE_DOOR, RADARS, SHOPS } from './places.js';

const CURB = 10; // distance au bord du trottoir côté rue (les passants marchent au milieu, à 20)
const FACADE = 31; // bande côté façade (terrasses)
const CORNER = 55; // on laisse les coins de rue dégagés
const LAMP_STEP = 155;

/** Taille au sol des obstacles (demi-largeurs le long du trottoir / vers la rue). Absent = traversable. */
const FOOTPRINT = {
  lamp: [2.5, 2.5],
  morris: [9, 9],
  wallace: [7, 7],
  kiosque: [9.5, 9.5],
  metro: [17, 8],
};

/** Mobilier cassable : élan (masse en tonnes x vitesse) qu'il faut pour le renverser. Absent = indestructible. */
const TOUGH = { poubelle: 0.3, banc: 0.6, lamp: 5, wallace: 10, morris: 14, kiosque: 24 };
const canBreak = (type, mass, speed) => type in TOUGH && speed > 0.8 && mass * speed >= TOUGH[type];
/** Rayon de contact d'un objet (les bancs et poubelles n'ont pas d'emprise d'obstacle). */
const propRadius = (p) => (FOOTPRINT[p.type] ? Math.max(...FOOTPRINT[p.type]) : p.type === 'banc' ? 10 : 4);

// Bouches de métro : quelques stations célèbres (bloc, côté, position le long du trottoir).
const METROS = [
  { bx: 1, by: 1, side: 'S', t: 470, name: 'Opéra' },
  { bx: 2, by: 1, side: 'E', t: 160, name: 'Bastille' },
  { bx: 2, by: 2, side: 'N', t: 150, name: 'République' },
  { bx: 2, by: 3, side: 'N', t: 470, name: 'Gare du Nord' },
];

const CHOICES = {
  haus: ['morris', 'wallace', 'kiosque', 'banc', 'banc', 'poubelle', 'poubelle', null],
  hopital: ['banc', 'poubelle', null],
  police: ['poubelle', null],
  garage: ['poubelle', null],
  place: ['wallace', 'morris', 'banc', 'banc'],
  parc: ['banc', 'banc', 'poubelle', 'wallace'],
  cite: ['banc', 'poubelle', 'poubelle', null],
  bois: ['banc', 'poubelle', null, null],
  usine: ['poubelle', null, null],
};
const CAFES = new Set(['boulangerie', 'tabac', 'grec']);

/** Point du côté `side` d'un bloc, à `t` le long du trottoir et `o` du bord côté rue ; `a` = direction de la rue. */
function onSide(b, side, t, o) {
  if (side === 'N') return { x: b.x0 + t, y: b.y0 + o, a: -Math.PI / 2 };
  if (side === 'S') return { x: b.x0 + t, y: b.y1 - o, a: Math.PI / 2 };
  if (side === 'W') return { x: b.x0 + o, y: b.y0 + t, a: Math.PI };
  return { x: b.x1 - o, y: b.y0 + t, a: 0 };
}
/** Position le long du côté (t) d'un point quelconque, et sa distance au bord. */
function sideCoords(b, side, x, y) {
  if (side === 'N') return { t: x - b.x0, o: y - b.y0 };
  if (side === 'S') return { t: x - b.x0, o: b.y1 - y };
  if (side === 'W') return { t: y - b.y0, o: x - b.x0 };
  return { t: y - b.y0, o: b.x1 - x };
}

function generateProps() {
  const rnd = mulberry(1905); // graine dédiée : ne change pas le reste de la carte
  const props = [];
  for (const b of blocks.flat()) {
    const len = b.x1 - b.x0;
    for (const side of ['N', 'S', 'W', 'E']) {
      // emplacements à éviter le long de ce côté : portes, radars, arbres, bouches de métro
      const busy = [];
      const avoid = (x, y, r) => {
        const c = sideCoords(b, side, x, y);
        if (c.o > -5 && c.o < 45) busy.push([c.t, r]);
      };
      for (const s of SHOPS) if (s.b === b) avoid(s.dx, s.dy, 45);
      avoid(POLICE_DOOR.x, POLICE_DOOR.y, 45);
      for (const r of RADARS) {
        const bx = r.ax === 'h' ? r.x : r.x + HALF_ROAD + 10,
          by = r.ax === 'h' ? r.y + HALF_ROAD + 10 : r.y;
        avoid(bx, by, 25);
      }
      for (const [x, y] of b.trees) avoid(x, y, 24);
      const metro = METROS.find((m) => m.bx === b.bx && m.by === b.by && m.side === side);
      if (metro) busy.push([metro.t, 40]);
      const free = (t, r) =>
        t > CORNER && t < len - CORNER && busy.every(([bt, br]) => Math.abs(t - bt) > br + r);
      const place = (type, t, o, extra) => {
        props.push({ type, side, block: b, ...onSide(b, side, t, o), ...extra });
        busy.push([t, (FOOTPRINT[type]?.[0] ?? 14) + 6]);
      };

      // contre les façades : les passants passent devant
      if (metro) place('metro', metro.t, FACADE, { name: metro.name });
      // terrasses de café devant les boulangeries, le tabac et le grec
      for (const s of SHOPS)
        if (s.b === b && CAFES.has(s.kind)) {
          const c = sideCoords(b, side, s.dx, s.dy);
          if (c.o < 0 || c.o > 45) continue;
          for (const dt of [-85, -48, 48, 85])
            if (b.trees.every(([x, y]) => Math.abs(sideCoords(b, side, x, y).t - (c.t + dt)) > 22))
              props.push({ type: 'terrasse', side, block: b, ...onSide(b, side, c.t + dt, FACADE) });
        }
      // lampadaires réguliers, en bord de trottoir
      for (let t = 75; t < len - 50; t += LAMP_STEP) {
        const ok = [0, 20, -20].find((d) => free(t + d, 3));
        if (ok !== undefined) place('lamp', t + ok, CURB - 4);
      }
      // un ou deux objets entre les lampadaires
      const pool = CHOICES[b.type] || [];
      for (const t of [150, 300, 460]) {
        const type = pool[Math.floor(rnd() * pool.length)];
        if (!type || rnd() < 0.35) continue;
        const r = FOOTPRINT[type]?.[0] ?? 14;
        // les passants marchent au milieu du trottoir (à 20) sans contourner : on reste côté rue
        const o = type === 'banc' ? 30 : CURB;
        if (free(t, r)) place(type, t, o);
      }
    }
  }
  // obstacles : le joueur, les voitures et les balles ne traversent plus le mobilier imposant
  for (const p of props) {
    const fp = FOOTPRINT[p.type];
    if (!fp) continue;
    const along = p.side === 'N' || p.side === 'S';
    const hx = along ? fp[0] : fp[1],
      hy = along ? fp[1] : fp[0];
    p.solid = { x0: p.x - hx, y0: p.y - hy, x1: p.x + hx, y1: p.y + hy, prop: true };
    p.block.solids.push(p.solid);
  }
  return props;
}

const PROPS = generateProps();

export { METROS, PROPS, TOUGH, canBreak, propRadius };
