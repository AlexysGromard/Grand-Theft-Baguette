// Niveaux de recherche à la GTA : points de chaleur, paliers d'étoiles, renforts par niveau (pur : testable).
import { S } from '../core/state.js';
import { rnd } from '../core/utils.js';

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
 * Renforts visés à chaque niveau (véhicules en service), tir autorisé, délai entre deux barrages (s), barrages
 * dressés en même temps au plus (blocks) et annonce au passage du niveau. Un barrage toutes les 10 à 18 s, sans
 * limite, en mettait un à chaque carrefour : ça devenait pénible plus qu'une poursuite.
 */
const DISPATCH = [
  { police: 0 },
  { police: 1, label: '🚓 Une patrouille te recherche.' },
  { police: 2, shoot: true, label: '🚓 Renforts : les agents sortent leurs armes.' },
  {
    police: 3,
    bac: 1,
    shoot: true,
    block: 40,
    blocks: 1,
    label: '🚧 La BAC est sur le coup, barrages en place.',
  },
  {
    police: 2,
    bac: 1,
    crs: 2,
    shoot: true,
    block: 32,
    blocks: 1,
    label: '🛡️ Les CRS arrivent avec leurs fourgons !',
  },
  {
    police: 1,
    bac: 1,
    crs: 1,
    raid: 2,
    shoot: true,
    block: 25,
    blocks: 2,
    label: '💀 Le RAID est lancé. Bonne chance.',
  },
  // 6e étoile, cachée : on ne la voit qu'en y arrivant (quête du bouton rouge, ou tenir longtemps à 5)
  {
    raid: 1,
    vab: 2,
    leclerc: 1,
    shoot: true,
    block: 20,
    blocks: 2,
    label: "☢️ ALERTE NATIONALE : l'armée est déployée. Chars, VAB, barrages de béton.",
  },
];
const UNITS = ['police', 'bac', 'crs', 'raid', 'vab', 'leclerc'];
const MAX_WANTED = 6;
/** Temps de poursuite à 5 étoiles (images, sans être semé) avant que l'armée prenne le relais : 3 minutes. */
const ARMY_AFTER = 60 * 180;

/** Point de fouille propre à chaque agent autour de la dernière position connue, renouvelé une fois atteint. */
/** spread : rayon de fouille, qui s'élargit tant qu'on reste caché (voir searchSpread). */
function searchPoint(o, lx, ly, rand = rnd, spread = 320) {
  const key = lx + ',' + ly;
  if (o.sk !== key || Math.hypot(o.sx - o.x, o.sy - o.y) < 40) {
    const a = rand() * Math.PI * 2,
      r = 80 + rand() * spread;
    o.sx = lx + Math.cos(a) * r;
    o.sy = ly + Math.sin(a) * r;
    o.sk = key;
  }
  return { x: o.sx, y: o.sy };
}

/** Rayon de fouille selon le temps passé hors de vue : les patrouilles s'éloignent peu à peu du dernier point connu. */
const searchSpread = (calm) => 320 + Math.min(1100, Math.max(0, calm - SEARCH_AFTER) * 0.9);

/** La police lâche le joueur `pl` : ses voitures et agents à ses trousses repartent. */
function callOffPursuit(pl) {
  for (const c of S.cars) if (c.cop && c.target === pl) c.remove = true;
  for (const p of S.peds)
    if (
      p.target === pl &&
      (p.type === 'cop' || p.type === 'raid' || p.type === 'mil' || (p.type === 'crs' && p.van))
    )
      p.remove = true;
}

export {
  callOffPursuit,
  ARMY_AFTER,
  searchSpread,
  DISPATCH,
  HEAT_PER,
  MAX_WANTED,
  HEAT_STARS,
  SEARCH_AFTER,
  UNITS,
  searchPoint,
  searchTime,
  starsOf,
};
