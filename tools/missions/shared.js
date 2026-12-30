// Commun au serveur de jeu (server.mjs) et à la page (page.js). Module pur, sans import.

const PLAYER_KEYS = [
  'name', 'x', 'y', 'z', 'low', 'a', 'hp', 'armor', 'money', 'wanted', 'weapon', 'ammo', 'owned', 'over',
  'arrest', 'job', 'heist', 'mission', 'talk', 'choice', 'inv', 'story', 'tuto',
]; // prettier-ignore

/** Copie envoyable d'une valeur du jeu : sans fonctions ni cycles, profondeur et listes limitées. */
function plain(v, depth = 6, seen = new Set()) {
  if (v === null || typeof v !== 'object') return typeof v === 'function' ? undefined : v;
  if (seen.has(v)) return '[cycle]';
  if (ArrayBuffer.isView(v)) return `[${v.constructor.name} ${v.length}]`;
  if (depth <= 0) return '[...]';
  seen.add(v);
  const sub = (x) => plain(x, depth - 1, seen);
  let out;
  if (v instanceof Set || Array.isArray(v)) out = [...v].slice(0, 200).map(sub);
  else {
    const entries = v instanceof Map ? [...v] : Object.entries(v);
    out = Object.fromEntries(entries.slice(0, 200).map(([k, x]) => [String(k), sub(x)]));
  }
  seen.delete(v);
  return out;
}

/** Résumé d'un joueur : les champs utiles aux missions, et sa voiture. */
function playerState(pl) {
  const out = {};
  for (const k of PLAYER_KEYS) if (pl[k] !== undefined) out[k] = plain(pl[k]);
  const c = pl.car;
  out.car = c ? { id: c.id, model: c.model, x: c.x, y: c.y, a: c.a, hp: c.hp } : null;
  return out;
}

/** Pose le joueur (et sa voiture) en p = { x, y, low, z, a }, sans trajet entre les deux. */
function place(pl, { x, y, low = false, z = 0, a }) {
  const c = pl.car;
  Object.assign(pl, { x, y, low, z, vz: 0, moving: false, foot: null, trail: null });
  if (a !== undefined) pl.a = a;
  // le casse garde la position précédente : sans cela, la téléportation couperait les lasers
  if (pl.heist) Object.assign(pl.heist, { px: x, py: y });
  if (c) Object.assign(c, { x, y, low, a: a ?? c.a, vx: 0, vy: 0, fwd: 0, accepted: null });
}

export { place, plain, playerState };
