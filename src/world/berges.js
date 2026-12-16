// Aménagement des quais bas (pur : pas de DOM ni three.js, testable) : guinguettes, plages, pétanque, arbres,
// bancs, lanternes, péniches amarrées et les gens qui y passent la journée. Tout tient contre le mur (moins de
// 44 du mur) ou au ras de l'eau : la promenade, au milieu, reste libre (voir PATH dans quais.js).
import { PI } from '../core/utils.js';
import { ORIGIN, WORLD } from './layout.js';
import { ACCESSES, BARGES, LOW_Y, LQ, fromWall } from './quais.js';
import { BRIDGES } from './seine.js';

const KIOSK = { half: 34, d0: 3, d1: 25, h: 36 }; // baraque d'une guinguette
const DOOR_D = 36; // où l'on se tient pour commander, devant le comptoir
const at = (bank, x, d) => ({ bank, x: ORIGIN + x, y: fromWall(bank, d) });
/** Cap vers l'eau. */
const toWater = (bank) => (bank === 'N' ? PI / 2 : -PI / 2);

const GUINGUETTES = [
  { bank: 'N', x: 880, name: 'Guinguette « Chez Gégène »' },
  { bank: 'N', x: 3230, name: 'Guinguette « Au Goujon qui tousse »' },
  { bank: 'S', x: 2560, name: 'Guinguette « La Marine de Paname »' },
  { bank: 'S', x: 5180, name: 'Guinguette « Rosé-la-Moquette »' },
].map((g) => {
  const p = at(g.bank, g.x, DOOR_D);
  return { kind: 'guinguette', name: g.name, bank: g.bank, x: p.x, dx: p.x, dy: p.y, low: true };
});
// péniches-bars : le comptoir est dans la cabine, on commande sur le pont
for (const b of BARGES)
  if (b.kind === 'bar')
    GUINGUETTES.push({
      kind: 'guinguette',
      name: `Péniche « ${b.name} »`,
      bank: b.bank,
      barge: b,
      x: b.x1 - 78,
      dx: b.x1 - 78,
      dy: (b.y0 + b.y1) / 2,
      low: true,
    });

/** Grandes installations : x0, x1 le long du quai. */
const BEACHES = [
  { bank: 'N', x0: 340, x1: 770 },
  { bank: 'S', x0: 3080, x1: 3560 },
].map((b) => ({ ...b, x0: ORIGIN + b.x0, x1: ORIGIN + b.x1 }));
const PETANQUE = [
  { bank: 'N', x0: 2960, x1: 3100 },
  { bank: 'S', x0: 1000, x1: 1150 },
].map((b) => ({ ...b, x0: ORIGIN + b.x0, x1: ORIGIN + b.x1 }));

const TERRACE = 118; // demi-longueur d'une guinguette avec ses tables et ses guirlandes
/** Portions de quai déjà prises : [x0, x1] par rive. */
function busyOn(bank) {
  const out = [];
  for (const br of BRIDGES) out.push([br.x - br.half - 6, br.x + br.half + 6]);
  for (const r of ACCESSES) if (r.bank === bank) out.push([r.x0 - 14, r.x1 + 14]);
  for (const g of GUINGUETTES)
    if (g.bank === bank && !g.barge) out.push([g.x - TERRACE - 8, g.x + TERRACE + 8]);
  for (const b of [...BEACHES, ...PETANQUE]) if (b.bank === bank) out.push([b.x0 - 12, b.x1 + 12]);
  return out;
}

const SPOTS = []; // mobilier : { type, bank, x, y }
const put = (type, bank, x, d, extra) => SPOTS.push({ type, bank, x, y: fromWall(bank, d), ...extra });
const CYCLE = ['arbre', 'banc', 'arbre', 'jardiniere', 'arbre', 'banc', 'arbre', 'velos'];
for (const bank of 'NS') {
  const busy = busyOn(bank),
    free = (x, r) => busy.every(([a, b]) => x + r < a || x - r > b);
  // arbres, bancs et jardinières là où rien d'autre n'est installé, dans Paris
  let k = bank === 'N' ? 0 : 3;
  for (let x = ORIGIN - 110; x < WORLD - ORIGIN + 110; x += 46)
    if (free(x, 16)) {
      const type = CYCLE[k++ % CYCLE.length];
      put(type, bank, x, type === 'arbre' ? 27 : 13);
    }
  // lanternes accrochées au mur, et bittes d'amarrage au bord de l'eau
  const overRamp = (x) => ACCESSES.some((r) => r.bank === bank && x > r.x0 - 20 && x < r.x1 + 20);
  for (let x = ORIGIN - 80; x < WORLD - ORIGIN + 80; x += 150) if (!overRamp(x)) put('lanterne', bank, x, 2);
  const gangway = (x) => BARGES.some((b) => b.bank === bank && Math.abs(x - b.gx) < 26);
  for (let x = ORIGIN - 130; x < WORLD - ORIGIN + 130; x += 110)
    if (!gangway(x)) put('bitte', bank, x, LQ - 6);
}
for (const b of BEACHES)
  for (let x = b.x0 + 34, k = 0; x < b.x1 - 20; x += 44, k++) {
    put(k % 3 === 2 ? 'palmier' : 'parasol', b.bank, x, 12, { k });
    put('transat', b.bank, x - 11, 27, { k });
    put('transat', b.bank, x + 11, 27, { k: k + 1 });
  }

const half = (hx, hy, h) => ({ hx, hy, h });
/** Emprise au sol (demi-largeurs) et hauteur de ce qui arrête un passant ou une balle. Absent : traversable. */
const FOOT = {
  arbre: half(3, 3, 70),
  jardiniere: half(14, 5, 10),
  velos: half(15, 8, 12),
  parasol: half(1.5, 1.5, 30),
  palmier: half(5, 5, 12),
};
/** Obstacles du mobilier, qui n'arrêtent que ceux d'en bas. top : altitude du dessus. */
function bergesSolids() {
  const out = [],
    add = (x0, y0, x1, y1, h) =>
      out.push({
        x0: Math.min(x0, x1),
        y0: Math.min(y0, y1),
        x1: Math.max(x0, x1),
        y1: Math.max(y0, y1),
        under: true,
        top: LOW_Y + h,
      });
  for (const s of SPOTS) {
    const f = FOOT[s.type];
    if (f) add(s.x - f.hx, s.y - f.hy, s.x + f.hx, s.y + f.hy, f.h);
  }
  for (const g of GUINGUETTES)
    if (!g.barge)
      add(
        g.x - KIOSK.half,
        fromWall(g.bank, KIOSK.d0),
        g.x + KIOSK.half,
        fromWall(g.bank, KIOSK.d1),
        KIOSK.h,
      );
  for (const b of BARGES) {
    const c = cabinOf(b);
    add(c.x0, c.y0, c.x1, c.y1, c.h);
  }
  return out;
}
/** Cabine d'une péniche amarrée : à l'est du pont, un passage reste libre côté quai sur celles où l'on vit. */
function cabinOf(b) {
  return { x0: b.x1 - 66, x1: b.x1 - 8, y0: b.y0 + 7, y1: b.y1 - 7, h: 30 };
}

/**
 * Les habitués : toujours au même endroit (entities/peds.js les fait vivre). pose : 'sit' assis, 'walk' debout ;
 * rod : canne à pêche ; say : ce qu'ils racontent.
 */
const FISH = [
  'Chut, ça mord...',
  "Un silure d'un mètre, je te jure !",
  "J'ai pêché une trottinette ce matin.",
  'Baignable, baignable... les poissons font la tête.',
];
const CHILL = [
  "On n'est pas bien, là ?",
  'Le métro ? Connais pas.',
  'Tu me passes la crème solaire ?',
  'Paris-Plages, la mer en moins.',
];
const BOULES = ['Tu pointes ou tu tires ?', 'Elle est bonne !', 'Sors le mètre !', 'Biberon !'];
const TABLES = ['Garçon ! Enfin... jeune homme !', 'Un autre pichet ?', "On est mieux là qu'au bureau."];
const FOLK = [];
const folk = (bank, x, d, a, pose, say, extra) =>
  FOLK.push({ bank, x, y: fromWall(bank, d), a, pose, say, ...extra });
for (const [bank, x] of [
  ['N', 1180],
  ['N', 2300],
  ['N', 4330],
  ['N', 5000],
  ['S', 520],
  ['S', 3700],
  ['S', 4300],
  ['S', 5960],
])
  folk(bank, ORIGIN + x, LQ - 5, toWater(bank), 'walk', FISH, { rod: true });
for (const b of PETANQUE) {
  const m = (b.x0 + b.x1) / 2;
  for (const [dx, d, a] of [
    [-48, 20, 0],
    [-38, 32, -0.3],
    [34, 30, PI],
  ])
    folk(b.bank, m + dx, d, a, 'walk', BOULES);
}
SPOTS.forEach((s, i) => {
  if (s.type === 'transat' && i % 3 === 0)
    folk(s.bank, s.x, 25, toWater(s.bank), 'sit', CHILL, { day: true });
});
for (const g of GUINGUETTES)
  if (!g.barge) for (const s of [-1, 1]) folk(g.bank, g.x + s * 62, 22, s > 0 ? 0 : PI, 'sit', TABLES);

export {
  BEACHES,
  DOOR_D,
  FOLK,
  GUINGUETTES,
  KIOSK,
  PETANQUE,
  SPOTS,
  TERRACE,
  bergesSolids,
  cabinOf,
  toWater,
};
