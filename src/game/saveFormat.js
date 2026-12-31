// Validation d'une sauvegarde relue depuis le localStorage (pur : pas de DOM, testable).
// Le localStorage est modifiable par le joueur ou peut être corrompu : on ne garde que des valeurs
// du bon type, dans des bornes raisonnables, et on ignore tout le reste.
import { MAX_BONDS, MAX_LOANS } from '../systems/finance.js';

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const num = (v, min, max, def) => (Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def);
const int = (v, min, max, def) => Math.round(num(v, min, max, def));
const COOLDOWN_MAX = 60 * 60 * 10; // le plus long délai de jeu enregistré : 10 minutes, en images
const AMMO_MAX = 9999; // munitions d'une arme : la boutique n'en vend pas au-delà, la sauvegarde non plus
const CD_MAX = 60 * 60 * 30; // délai d'une mission : 30 minutes pour la finale, en images
const ID = /^(?!__)[a-z0-9_]{1,24}$/; // identifiants d'objets et de choix (jamais __proto__)
const KINDS_MAX = 8,
  STACK_MAX = 99,
  FLAGS_MAX = 32;

const KEY = /^(?!__)[A-Za-z0-9_]{1,40}$/; // étapes et variables d'une mission
const VARS_MAX = 24;
const simple = (v, key) =>
  typeof v === 'boolean' ||
  (Number.isInteger(v) && Math.abs(v) <= 1e6) ||
  (typeof v === 'string' && key.test(v));
/** Table clé -> valeur simple (booléen, entier, identifiant), au plus `max` entrées. */
function simpleTable(raw, key, max) {
  const o = {};
  if (isPlainObject(raw))
    for (const [k, v] of Object.entries(raw).slice(0, max)) if (key.test(k) && simple(v, key)) o[k] = v;
  return o;
}
/** Variables d'une mission gardées à un point de reprise : les valeurs simples seulement. */
const plainVars = (raw) => simpleTable(raw, KEY, VARS_MAX);

/**
 * Progression de la campagne : seules les missions connues, des délais bornés, des choix simples et les points de
 * reprise ({ step, vars }).
 */
function sanitizeStory(raw, missions) {
  const r = isPlainObject(raw) ? raw : {},
    story = { done: {}, cd: {}, flags: simpleTable(r.flags, ID, FLAGS_MAX), at: {} };
  for (const id of missions) {
    if (r.done?.[id] === true) story.done[id] = true;
    const cd = int(r.cd?.[id], 0, CD_MAX, 0);
    if (cd) story.cd[id] = cd;
    const at = r.at?.[id];
    if (isPlainObject(at) && typeof at.step === 'string' && KEY.test(at.step))
      story.at[id] = { step: at.step, vars: plainVars(at.vars) };
  }
  return story;
}

/** Sac : { id: quantité }, au plus KINDS_MAX sortes. `foods` : ce qu'il peut contenir (id -> maximum). */
function sanitizeInv(raw, foods = null) {
  if (!isPlainObject(raw)) return {};
  const max = (k) => (foods ? (Object.hasOwn(foods, k) ? foods[k] : 0) : STACK_MAX);
  return Object.fromEntries(
    Object.entries(raw)
      .filter(([k, v]) => ID.test(k) && Number.isInteger(v) && v > 0 && max(k) > 0)
      .slice(0, KINDS_MAX)
      .map(([k, v]) => [k, Math.min(max(k), v)]),
  );
}

/**
 * @param {unknown} raw  objet issu de JSON.parse
 * @param {{ weapons: string[], ammo: string[], cars: string[], homes: string[], looks: string[], companies: string[], missions?: string[], foods?: Object<string, number>, places?: Object<string, number> }} known
 *   armes, armes à munitions, véhicules achetables, biens immobiliers, tenues, entreprises cotées,
 *   missions de la campagne, aliments du sac (id -> maximum) et places de parking de chaque bien habitable
 * @returns {object|null} sauvegarde propre, ou null si elle est inutilisable
 */
function sanitizeSave(raw, known) {
  if (!isPlainObject(raw) || raw.v !== 1) return null;

  const owned = { fists: true };
  const rawOwned = isPlainObject(raw.owned) ? raw.owned : {};
  for (const w of known.weapons)
    if (w !== 'fists' && Object.hasOwn(rawOwned, w)) owned[w] = rawOwned[w] === true;

  const rawAmmo = isPlainObject(raw.ammo) ? raw.ammo : {};
  const ammo = Object.fromEntries(known.ammo.map((w) => [w, int(rawAmmo[w], 0, AMMO_MAX, 0)]));

  const weapon = known.weapons.includes(raw.weapon) && owned[raw.weapon] ? raw.weapon : 'fists';

  const cars = Array.isArray(raw.cars)
    ? [...new Set(raw.cars.filter((k) => typeof k === 'string' && known.cars.includes(k)))]
    : [];

  const homes = Array.isArray(raw.homes)
    ? [...new Set(raw.homes.filter((k) => typeof k === 'string' && (known.homes || []).includes(k)))]
    : [];
  const look = (known.looks || []).includes(raw.look) ? raw.look : 'mariniere';
  // tenues dans l'armoire : celles achetées, celle qu'on porte et la marinière du départ
  const looks = [
    ...new Set([
      ...(Array.isArray(raw.looks) ? raw.looks : []).filter(
        (k) => typeof k === 'string' && (known.looks || []).includes(k),
      ),
      look,
      'mariniere',
    ]),
  ];
  // garage de chaque appartement : des voitures achetées, chacune dans un seul garage, sans dépasser les places
  const places = isPlainObject(known.places) ? known.places : {},
    rawGarage = isPlainObject(raw.garage) ? raw.garage : {},
    garage = {},
    parked = new Set();
  for (const h of homes) {
    const list = Array.isArray(rawGarage[h]) ? rawGarage[h] : [],
      out = [];
    for (const k of list)
      if (typeof k === 'string' && cars.includes(k) && !parked.has(k) && out.length < (places[h] || 0)) {
        parked.add(k);
        out.push(k);
      }
    if (out.length) garage[h] = out;
  }
  // état de chaque voiture achetée, gardé quand on la range
  const rawSt = isPlainObject(raw.carSt) ? raw.carSt : {},
    carSt = {};
  for (const k of cars) {
    const st = rawSt[k];
    if (!isPlainObject(st)) continue;
    carSt[k] = { hp: int(st.hp, 1, 100, 100), tuned: st.tuned === true };
    if (typeof st.color === 'string' && /^#[0-9a-f]{3,8}$/i.test(st.color)) carSt[k].color = st.color;
  }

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
  const loans = list(raw.loans, MAX_LOANS)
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
  const bonds = list(raw.bonds, MAX_BONDS)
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
    looks,
    garage,
    carSt,
    safe: Math.round(num(raw.safe, 0, 1e9, 0) * 100) / 100,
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
    jobs: int(raw.jobs, 0, 1e6, 0),
    // délais avant de pouvoir revoler la Joconde ou braquer un autre fourgon (images) : recharger la partie
    // ne doit pas les remettre à zéro
    louvreT: num(raw.louvreT, 0, COOLDOWN_MAX, 0),
    vanT: num(raw.vanT, 0, COOLDOWN_MAX, 0),
    fenceT: num(raw.fenceT, 0, COOLDOWN_MAX, 0),
    // table du patron (game/casino.js) : gains du quart d'heure en cours et temps qu'il lui reste
    patronWon: num(raw.patronWon, -1e7, 1e7, 0),
    patronLeft: num(raw.patronLeft, 0, 60 * 60 * 15, 0),
    // taux directeur et calendrier : sans eux, recharger remettrait le marché des OAT à zéro
    rate: num(raw.rate, 0.005, 0.09, 0.035),
    day: int(raw.day, 0, 1e6, 2),
    clock: num(raw.clock, 0, 23.99, 9),
    story: sanitizeStory(raw.story, known.missions || []),
    inv: sanitizeInv(raw.inv, known.foods),
    tuto: raw.tuto === true,
    // temps avant que le frigo ait de nouveau chaque aliment (images)
    frigo: Object.fromEntries(
      ['yaourt', 'pizza', 'champagnefrigo']
        .map((k) => [k, num(raw.frigo?.[k], 0, COOLDOWN_MAX, 0)])
        .filter(([, v]) => v > 0),
    ),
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

export { AMMO_MAX, plainVars, sanitizeAccount, sanitizeInv, sanitizeName, sanitizeSave, sanitizeStory };
