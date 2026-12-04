// Validation d'une sauvegarde relue depuis le localStorage (pur : pas de DOM, testable).
// Le localStorage est modifiable par le joueur ou peut être corrompu : on ne garde que des valeurs
// du bon type, dans des bornes raisonnables, et on ignore tout le reste.

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const num = (v, min, max, def) => (Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def);
const int = (v, min, max, def) => Math.round(num(v, min, max, def));

/**
 * @param {unknown} raw  objet issu de JSON.parse
 * @param {{ weapons: string[], ammo: string[], objectives: string[], cars: string[], homes: string[], looks: string[], companies: string[] }} known
 *   armes, armes à munitions, objectifs, véhicules achetables, biens immobiliers, tenues et entreprises cotées
 * @returns {object|null} sauvegarde propre, ou null si elle est inutilisable
 */
function sanitizeSave(raw, known) {
  if (!isPlainObject(raw) || raw.v !== 1) return null;

  const owned = { fists: true };
  const rawOwned = isPlainObject(raw.owned) ? raw.owned : {};
  for (const w of known.weapons)
    if (w !== 'fists' && Object.hasOwn(rawOwned, w)) owned[w] = rawOwned[w] === true;

  const rawAmmo = isPlainObject(raw.ammo) ? raw.ammo : {};
  const ammo = Object.fromEntries(known.ammo.map((w) => [w, int(rawAmmo[w], 0, 9999, 0)]));

  const weapon = known.weapons.includes(raw.weapon) && owned[raw.weapon] ? raw.weapon : 'fists';
  const objectives = Array.isArray(raw.objectives)
    ? [...new Set(raw.objectives.filter((id) => typeof id === 'string' && known.objectives.includes(id)))]
    : [];

  const cars = Array.isArray(raw.cars)
    ? [...new Set(raw.cars.filter((k) => typeof k === 'string' && known.cars.includes(k)))]
    : [];

  const homes = Array.isArray(raw.homes)
    ? [...new Set(raw.homes.filter((k) => typeof k === 'string' && (known.homes || []).includes(k)))]
    : [];
  const look = (known.looks || []).includes(raw.look) ? raw.look : 'mariniere';

  // Bourse : actions détenues et derniers cours, seulement pour les entreprises connues
  const rawShares = isPlainObject(raw.shares) ? raw.shares : {},
    rawMarket = isPlainObject(raw.market) ? raw.market : {},
    shares = {},
    market = {};
  for (const id of known.companies || []) {
    const n = int(rawShares[id], 0, 1e7, 0);
    if (n) shares[id] = n;
    if (Number.isFinite(rawMarket[id])) market[id] = num(rawMarket[id], 0.01, 1e7, 1);
  }

  return {
    v: 1,
    savedAt: num(raw.savedAt, 0, Number.MAX_SAFE_INTEGER, 0),
    map: int(raw.map, 1, 3, 1), // version de la carte, pour recaler une position ancienne
    x: Number.isFinite(raw.x) ? raw.x : null,
    y: Number.isFinite(raw.y) ? raw.y : null,
    hp: num(raw.hp, 1, 100, 100),
    armor: num(raw.armor, 0, 100, 0),
    money: num(raw.money, 0, 1e9, 0),
    weapon,
    owned,
    cars,
    homes,
    look,
    patron: raw.patron === true,
    ammo,
    permis: int(raw.permis, 0, 12, 12),
    bagDur: int(raw.bagDur, 0, 15, 0),
    bank: num(raw.bank, 0, 1e9, 0),
    livret: num(raw.livret, 0, 1e9, 0),
    shares,
    market,
    objectives,
    jobs: int(raw.jobs, 0, 1e6, 0),
  };
}

export { sanitizeSave };
