// Mobilier urbain parisien : placement sur les trottoirs (pur : pas de DOM, testable).
// Lampadaires, colonnes Morris, fontaines Wallace, kiosques, bancs, poubelles, bouches de métro Guimard
// et terrasses de café. Les objets imposants deviennent des obstacles (ajoutés aux `solids` du bloc).
import { mulberry } from '../core/utils.js';
import { blocks } from './city.js';
import { RING } from './layout.js';
import { POLICE_DOOR, RADARS, SHOPS } from './places.js';
import { HOME_SITES } from './homeSites.js';
import { ACCESSES, OPENING } from './quais.js';
import { BRIDGES } from './seine.js';
import { PEDESTRIAN, pedestrianRect } from './roads.js';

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

// hauteur de ces obstacles (voir props3d.js)
const HEIGHT = { lamp: 80, morris: 50, wallace: 34, kiosque: 42, metro: 9 };

/** Mobilier cassable : élan (masse en tonnes x vitesse) qu'il faut pour le renverser. Absent = indestructible. */
const TOUGH = { poubelle: 0.3, banc: 0.6, lamp: 5, wallace: 10, morris: 14, kiosque: 24 };
const canBreak = (type, mass, speed) => type in TOUGH && speed > 0.8 && mass * speed >= TOUGH[type];
/** Rayon de contact d'un objet (les bancs et poubelles n'ont pas d'emprise d'obstacle). */
const propRadius = (p) => (FOOTPRINT[p.type] ? Math.max(...FOOTPRINT[p.type]) : p.type === 'banc' ? 10 : 4);

// Bouches de métro : quelques stations célèbres (bloc, côté, position le long du trottoir).
const METROS = [
  { bx: RING + 1, by: RING + 1, side: 'S', t: 470, name: 'Opéra' },
  { bx: RING + 2, by: RING + 1, side: 'E', t: 160, name: 'Bastille' },
  { bx: RING + 2, by: RING + 2, side: 'N', t: 150, name: 'République' },
  { bx: RING + 2, by: RING + 3, side: 'N', t: 470, name: 'Gare du Nord' },
  { bx: RING + 5, by: RING + 0, side: 'S', t: 300, name: 'Abbesses' },
  { bx: RING + 5, by: RING + 2, side: 'W', t: 200, name: 'Nation' },
  { bx: RING + 6, by: RING + 3, side: 'N', t: 300, name: "Place d'Italie" },
  { bx: RING + 6, by: RING + 6, side: 'E', t: 250, name: 'Denfert-Rochereau' },
  { bx: RING + 2, by: RING + 6, side: 'N', t: 110, name: 'Bir-Hakeim' },
  { bx: RING + 1, by: RING + 2, side: 'N', t: 300, name: 'Châtelet' },
  { bx: RING + 0, by: RING + 3, side: 'S', t: 300, name: 'Montparnasse' },
  { bx: RING + 5, by: RING + 1, side: 'E', t: 200, name: 'Saint-Lazare' },
  { bx: RING + 1, by: RING + 4, side: 'N', t: 200, name: 'Bercy' },
  { bx: RING + 4, by: RING + 0, side: 'S', t: 300, name: 'Pigalle' },
  // banlieue : le bout des lignes
  { bx: RING + 3, by: RING - 2, side: 'S', t: 300, name: 'Basilique de Saint-Denis' },
  { bx: RING - 2, by: RING + 7, side: 'E', t: 300, name: 'Boulogne-Pont de Saint-Cloud' },
  { bx: RING + 7, by: RING + 2, side: 'E', t: 300, name: 'Château de Vincennes' },
];

const CHOICES = {
  haus: ['morris', 'wallace', 'kiosque', 'banc', 'banc', 'poubelle', 'poubelle', null],
  hopital: ['banc', 'poubelle', null],
  police: ['poubelle', null],
  garage: ['poubelle', null],
  place: ['wallace', 'morris', 'banc', 'banc'],
  parc: ['banc', 'banc', 'poubelle', 'wallace'],
  jardin: ['banc', 'banc', 'poubelle', 'wallace'],
  cite: ['banc', 'poubelle', 'poubelle', null],
  seine: ['banc', 'poubelle', null],
  pavillons: ['poubelle', 'poubelle', null, null],
  entrepot: ['poubelle', null, null],
  mall: ['banc', 'poubelle', 'poubelle', 'morris'],
  trocadero: ['wallace', 'banc', 'banc', null],
  louvre: ['morris', 'banc', 'banc', 'poubelle'],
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

// rayon dégagé devant chaque porte : un arbre du trottoir planté là cacherait la vitrine et gênerait l'entrée
const DOOR_CLEAR = 32;
/**
 * Les arbres des trottoirs sont plantés avec les blocs (world/city.js), avant que les boutiques et les bouches
 * de métro soient connues : on retire ceux qui tombent devant une porte.
 */
function clearDoors() {
  const doors = [...SHOPS.map((s) => [s.dx, s.dy]), [POLICE_DOOR.x, POLICE_DOOR.y]];
  for (const m of METROS) {
    const q = onSide(blocks[m.by][m.bx], m.side, m.t, 12);
    doors.push([q.x, q.y]);
  }
  for (const b of blocks.flat())
    if (b.trees.length)
      b.trees = b.trees.filter(([x, y]) =>
        doors.every(([dx, dy]) => Math.hypot(x - dx, y - dy) > DOOR_CLEAR),
      );
}

function generateProps() {
  clearDoors();
  const props = [];
  for (const b of blocks.flat()) {
    // graine dédiée par bloc : ne change pas le reste de la carte
    const rnd = mulberry(1905 + b.bx * 7919 + b.by * 104729);
    if (b.type === 'periph') continue; // ni trottoir ni passants sur le périph
    // la Seine n'a de trottoirs que le long des quais
    for (const side of b.type === 'seine' ? ['N', 'S'] : ['N', 'S', 'W', 'E']) {
      const len = side === 'N' || side === 'S' ? b.x1 - b.x0 : b.y1 - b.y0; // pâtés rognés : pas toujours carrés
      // emplacements à éviter le long de ce côté : portes, radars, arbres, bouches de métro
      const busy = [];
      const avoid = (x, y, r) => {
        const c = sideCoords(b, side, x, y);
        if (c.o > -5 && c.o < 45) busy.push([c.t, r]);
      };
      for (const s of SHOPS) if (s.b === b) avoid(s.dx, s.dy, 45);
      // porte cochère et porte du garage des appartements : la voiture doit pouvoir passer
      for (const h of Object.values(HOME_SITES))
        if (h.b === b) {
          avoid(h.door.x, h.door.y, 40);
          avoid(h.garage.x, h.garage.y, 55);
        }
      avoid(POLICE_DOOR.x, POLICE_DOOR.y, 45);
      for (const r of RADARS) {
        const bx = r.ax === 'h' ? r.x : r.x + r.off,
          by = r.ax === 'h' ? r.y + r.off : r.y;
        avoid(bx, by, 25);
      }
      for (const [x, y] of b.trees) avoid(x, y, 24);
      // le débouché des ponts reste dégagé
      if (b.type === 'seine') {
        for (const br of BRIDGES) busy.push([br.x - b.x0, br.half + 10]);
        // et le haut des descentes vers les quais bas aussi (le quai nord borde la rive nord)
        for (const r of ACCESSES)
          if (r.bank === side) busy.push([r.top + (r.dir * OPENING) / 2 - b.x0, OPENING / 2 + 12]);
      }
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
      const terr = [];
      for (const s of SHOPS)
        if (s.b === b && CAFES.has(s.kind)) {
          const c = sideCoords(b, side, s.dx, s.dy);
          if (c.o < 0 || c.o > 45) continue;
          for (const dt of [-85, -48, 48, 85])
            if (b.trees.every(([x, y]) => Math.abs(sideCoords(b, side, x, y).t - (c.t + dt)) > 22)) {
              props.push({ type: 'terrasse', side, block: b, ...onSide(b, side, c.t + dt, FACADE) });
              terr.push(c.t + dt);
            }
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
        // un banc se pose côté façade, comme les tables des terrasses : pas l'un dans l'autre
        if (type === 'banc' && terr.some((tt) => Math.abs(t - tt) < r + 14)) continue;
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
    p.solid = { x0: p.x - hx, y0: p.y - hy, x1: p.x + hx, y1: p.y + hy, prop: true, top: HEIGHT[p.type] };
    if (p.type === 'metro') p.solid.basin = true; // la trémie de l'escalier : on n'y saute pas
    p.block.solids.push(p.solid);
  }
  return props;
}

const PROPS = generateProps();

/** Terrasses de café installées sur la chaussée des rues piétonnes, de part et d'autre de la promenade. */
function streetProps() {
  const out = [];
  for (const e of PEDESTRIAN) {
    const r = pedestrianRect(e),
      vertical = e.a[0] === e.b[0],
      [a0, a1] = vertical ? [r.y0, r.y1] : [r.x0, r.x1],
      mid = vertical ? (r.x0 + r.x1) / 2 : (r.y0 + r.y1) / 2;
    for (let t = a0 + 60; t < a1 - 60; t += 42)
      for (const s of [-1, 1]) {
        const c = mid + s * 60;
        out.push({
          type: 'terrasse',
          ...(vertical ? { x: c, y: t } : { x: t, y: c }),
          a: vertical ? (s < 0 ? Math.PI : 0) : s < 0 ? -Math.PI / 2 : Math.PI / 2,
        });
      }
  }
  return out;
}
const STREET_PROPS = streetProps();

/** Stations de métro : on entre et on ressort sur le trottoir, devant la bouche (dx, dy comme une boutique). */
const STATIONS = PROPS.filter((p) => p.type === 'metro').map((p) => {
  const c = sideCoords(p.block, p.side, p.x, p.y),
    q = onSide(p.block, p.side, c.t, 12);
  return { kind: 'metro', name: 'Métro ' + p.name, station: p.name, dx: q.x, dy: q.y };
});

/** Mobilier renversé : il ne fait plus obstacle. */
function breakProp(p) {
  p.broken = true;
  if (p.solid) {
    const i = p.block.solids.indexOf(p.solid);
    if (i >= 0) p.block.solids.splice(i, 1);
  }
}

/** Mobilier remis debout : il redevient un obstacle s'il en était un. */
function repairProp(p) {
  p.broken = false;
  if (p.solid && !p.block.solids.includes(p.solid)) p.block.solids.push(p.solid);
}

export { METROS, PROPS, STATIONS, STREET_PROPS, TOUGH, breakProp, canBreak, propRadius, repairProp };
