// Recherche des lieux de la carte : par nom ou par type, sans tenir compte des accents ni des majuscules,
// les plus proches d'abord. Module pur : la liste des lieux vient de pois() (minimap.js).

const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Lieux de `list` ({ label, type, x, y }) dont le nom ou le type contient tous les mots de `query`. */
function searchPlaces(list, query, x, y, max = 6) {
  const words = fold(query)
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  if (!words.length) return [];
  return list
    .filter((p) => {
      const text = fold(`${p.label} ${p.type || ''}`);
      return words.every((w) => text.includes(w));
    })
    .map((p) => ({ p, d: Math.hypot(p.x - x, p.y - y) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, max);
}

/** Lieu d'une des catégories `cats` le plus proche de (x, y), avec sa distance ; null s'il n'y en a pas. */
function nearestPlace(list, cats, x, y) {
  let best = null;
  for (const p of list) {
    if (!cats.includes(p.cat)) continue;
    const d = Math.hypot(p.x - x, p.y - y);
    if (!best || d < best.d) best = { p, d };
  }
  return best;
}

export { nearestPlace, searchPlaces };
