// Validation d'une sauvegarde relue depuis le localStorage (pur : pas de DOM, testable).
// Le localStorage est modifiable par le joueur ou peut être corrompu : on ne garde que des valeurs
// du bon type, dans des bornes raisonnables, et on ignore tout le reste.

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const num = (v, min, max, def) => (Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def);
const int = (v, min, max, def) => Math.round(num(v, min, max, def));

/**
 * @param {unknown} raw  objet issu de JSON.parse
 * @param {{ weapons: string[], ammo: string[], objectives: string[], cars: string[] }} known  armes, armes à munitions,
 *   objectifs et voitures achetables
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

  return {
    v: 1,
    savedAt: num(raw.savedAt, 0, Number.MAX_SAFE_INTEGER, 0),
    x: Number.isFinite(raw.x) ? raw.x : null,
    y: Number.isFinite(raw.y) ? raw.y : null,
    hp: num(raw.hp, 1, 100, 100),
    armor: num(raw.armor, 0, 100, 0),
    money: num(raw.money, 0, 1e9, 0),
    weapon,
    owned,
    cars,
    ammo,
    permis: int(raw.permis, 0, 12, 12),
    bagDur: int(raw.bagDur, 0, 15, 0),
    objectives,
    jobs: int(raw.jobs, 0, 1e6, 0),
  };
}

export { sanitizeSave };
