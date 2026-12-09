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
    rawCost = isPlainObject(raw.cost) ? raw.cost : {},
    shares = {},
    cost = {},
    market = {};
  for (const id of known.companies || []) {
    const n = int(rawShares[id], 0, 1e7, 0);
    if (n) {
      shares[id] = n;
      cost[id] = num(rawCost[id], 0, 1e12, 0);
    }
    if (Number.isFinite(rawMarket[id])) market[id] = num(rawMarket[id], 0.01, 1e7, 1);
  }

  // dossier fiscal : des nombres bornés ; seules deux façons de déclarer, honnête (1) ou « optimisée » (0,3)
  const rf = isPlainObject(raw.fisc) ? raw.fisc : {},
    fisc = { declared: rf.declared === 0.3 ? 0.3 : 1 };
  for (const k of ['t', 'income', 'tva', 'cotis', 'debt', 'paid', 'credit', 'offshore', 'audits'])
    fisc[k] = num(rf[k], 0, 1e12, 0);
  fisc.gains = num(rf.gains, -1e12, 1e12, 0); // une moins-value est négative

  // crédits, OAT, assurance vie : listes bornées, chaque champ borné
  const list = (v, max) => (Array.isArray(v) ? v.filter(isPlainObject).slice(0, max) : []);
  const loans = list(raw.loans, 20)
    .map((l) => ({
      amount: num(l.amount, 0, 1e9, 0),
      rate: num(l.rate, 0, 1, 0),
      r: num(l.r, 0, 1, 0),
      n: int(l.n, 1, 100, 1),
      left: int(l.left, 0, 100, 0),
      due: num(l.due, 0, 1e9, 0),
      pay: num(l.pay, 0, 1e9, 0),
      late: l.late === true,
    }))
    .filter((l) => l.left > 0 && l.due > 0);
  const bonds = list(raw.bonds, 100)
    .map((b) => ({
      qty: int(b.qty, 0, 1e5, 0),
      rate: num(b.rate, 0, 1, 0),
      age: num(b.age, 0, 30, 0),
      paid: int(b.paid, 0, 6, 0),
    }))
    .filter((b) => b.qty > 0 && b.paid < 6);
  const ra = isPlainObject(raw.av) ? raw.av : {},
    av = {
      value: num(ra.value, 0, 1e10, 0),
      paid: num(ra.paid, 0, 1e10, 0),
      risk: int(ra.risk, 0, 2, 0),
      age: num(ra.age, 0, 1e6, 0),
      t: num(ra.t, 0, 5, 0),
    };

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
    cars,
    homes,
    look,
    patron: raw.patron === true,
    ammo,
    permis: int(raw.permis, 0, 12, 12),
    bagDur: int(raw.bagDur, 0, 15, 0),
    bank: num(raw.bank, 0, 1e9, 0),
    livret: num(raw.livret, 0, 1e9, 0),
    ldds: num(raw.ldds, 0, 1e9, 0),
    loans,
    bonds,
    av,
    shares,
    cost,
    market,
    fisc,
    objectives,
    jobs: int(raw.jobs, 0, 1e6, 0),
    // taux directeur et calendrier : sans eux, recharger remettrait le marché des OAT à zéro
    rate: num(raw.rate, 0.005, 0.09, 0.035),
    day: int(raw.day, 0, 1e6, 2),
    clock: num(raw.clock, 0, 23.99, 9),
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

/** Compte en ligne gardé par le navigateur : sa clé (43 caractères base64url) et son pseudo, ou null. */
function sanitizeAccount(raw) {
  if (!isPlainObject(raw) || typeof raw.key !== 'string' || !/^[\w-]{43}$/.test(raw.key)) return null;
  const name = sanitizeName(raw.name);
  return name ? { key: raw.key, name } : null;
}

export { sanitizeAccount, sanitizeName, sanitizeSave };
