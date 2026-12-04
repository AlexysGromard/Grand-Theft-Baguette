// Niveaux de recherche à la GTA : points de chaleur, paliers d'étoiles, renforts par niveau (pur : testable).

/** Chaleur minimale pour 0 à 5 étoiles : un délit simple vaut HEAT_PER, il en faut 7 pour 3 étoiles. */
const HEAT_STARS = [0, 10, 35, 80, 150, 260];
const HEAT_PER = 12;
function starsOf(heat) {
  let s = 0;
  while (s < 5 && heat >= HEAT_STARS[s + 1]) s++;
  return s;
}

/** Temps (images) à rester hors de vue des flics, en mode fouille, avant de perdre une étoile. */
const searchTime = (stars) => 60 * (5 + stars * 2);
const SEARCH_AFTER = 90; // 1,5 s sans contact visuel : les étoiles clignotent, les flics fouillent

/**
 * Renforts visés à chaque niveau (véhicules en service), tir autorisé, délai entre deux barrages (s)
 * et annonce au passage du niveau.
 */
const DISPATCH = [
  { police: 0 },
  { police: 1, label: '🚓 Une patrouille te recherche.' },
  { police: 2, shoot: true, label: '🚓 Renforts : les agents sortent leurs armes.' },
  { police: 3, bac: 1, shoot: true, block: 18, label: '🚧 La BAC est sur le coup, barrages en place.' },
  { police: 2, bac: 1, crs: 2, shoot: true, block: 15, label: '🛡️ Les CRS arrivent avec leurs fourgons !' },
  {
    police: 1,
    bac: 1,
    crs: 1,
    raid: 2,
    shoot: true,
    block: 12,
    label: '💀 Le RAID est lancé. Bonne chance.',
  },
];
const UNITS = ['police', 'bac', 'crs', 'raid'];

/** Point de fouille propre à chaque agent autour de la dernière position connue, renouvelé une fois atteint. */
function searchPoint(o, lx, ly, rnd = Math.random) {
  const key = lx + ',' + ly;
  if (o.sk !== key || Math.hypot(o.sx - o.x, o.sy - o.y) < 40) {
    const a = rnd() * Math.PI * 2,
      r = 80 + rnd() * 320;
    o.sx = lx + Math.cos(a) * r;
    o.sy = ly + Math.sin(a) * r;
    o.sk = key;
  }
  return { x: o.sx, y: o.sy };
}

export { DISPATCH, HEAT_PER, HEAT_STARS, SEARCH_AFTER, UNITS, searchPoint, searchTime, starsOf };
