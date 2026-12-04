// Validation d'une sauvegarde relue depuis le localStorage (pur : pas de DOM, testable).
// Le localStorage est modifiable par le joueur ou peut être corrompu : on ne garde que des valeurs
// du bon type, dans des bornes raisonnables, et on ignore tout le reste.

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const num = (v, min, max, def) => (Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def);
const int = (v, min, max, def) => Math.round(num(v, min, max, def));

/**
 * @param {unknown} raw  objet issu de JSON.parse
 * @param {{ weapons: string[], objectives: string[] }} known  armes et objectifs existants
 * @returns {object|null} sauvegarde propre, ou null si elle est inutilisable
 */
function sanitizeSave(raw, known) {
  if (!isPlainObject(raw) || raw.v !== 1) return null;

  const owned = { fists: true };
  const rawOwned = isPlainObject(raw.owned) ? raw.owned : {};
  for (const w of known.weapons)
    if (w !== 'fists' && Object.hasOwn(rawOwned, w)) owned[w] = rawOwned[w] === true;

  const rawAmmo = isPlainObject(raw.ammo) ? raw.ammo : {};
  const ammo = { pistol: int(rawAmmo.pistol, 0, 9999, 0), shotgun: int(rawAmmo.shotgun, 0, 9999, 0) };

  const weapon = known.weapons.includes(raw.weapon) && owned[raw.weapon] ? raw.weapon : 'fists';
  const objectives = Array.isArray(raw.objectives)
    ? [...new Set(raw.objectives.filter((id) => typeof id === 'string' && known.objectives.includes(id)))]
    : [];

  return {
    v: 1,
    savedAt: num(raw.savedAt, 0, Number.MAX_SAFE_INTEGER, 0),
    map: int(raw.map, 1, 2, 1), // version de la carte, pour recaler une position ancienne
    x: Number.isFinite(raw.x) ? raw.x : null,
    y: Number.isFinite(raw.y) ? raw.y : null,
    hp: num(raw.hp, 1, 100, 100),
    armor: num(raw.armor, 0, 100, 0),
    money: num(raw.money, 0, 1e9, 0),
    weapon,
    owned,
    ammo,
    permis: int(raw.permis, 0, 12, 12),
    bagDur: int(raw.bagDur, 0, 15, 0),
    objectives,
    jobs: int(raw.jobs, 0, 1e6, 0),
  };
}

/** Pseudo du multijoueur : texte court et imprimable, relu du localStorage ou reçu par le serveur. */
function sanitizeName(raw) {
  if (typeof raw !== 'string') return '';
  const clean = raw
    .normalize('NFC')
    .replace(/[\p{C}<>]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  return Array.from(clean).slice(0, 16).join('').trim(); // par caractère : on ne coupe pas un emoji en deux
}

export { sanitizeName, sanitizeSave };
