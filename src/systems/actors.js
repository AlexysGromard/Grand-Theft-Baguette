// Acteurs des missions : ennemis, alliés, passants sur itinéraire, véhicules et objets (simulation).
// Le moteur (systems/missions.js) relaie m.foe, m.ally... vers ces fonctions, avec le contexte `m` de la partie :
// m.pl est le meneur, m.team les joueurs de l'équipe (ils peuvent changer en cours de route, ne pas les copier).
// Toute voiture ou tout passant créé porte `.mission = m` : game/update.js ne les nettoie pas, on les retire avec
// .remove = true. Squelette à compléter : les fonctions ne font rien pour l'instant.

/** Ennemi : { at, weapon, hp, look, aggressive = true, guard: { path, range, fov } }. */
export function foe(m, key, opts) {}
/** Allié qui suit le meneur et monte dans son véhicule : { at, look, hp, follow = true }. */
export function ally(m, key, opts) {}
/** Piéton sur un itinéraire (filature) : { at, path, speed, look }. */
export function walker(m, key, opts) {}
/** Véhicule : { model, at, angle, route, speed, mode: 'parked'|'route'|'chase'|'flee', driver, hp, locked }. */
export function car(m, key, opts) {}
/** Objet : { at, kind: 'crate'|'palette'|'coldunit'|'briefcase'|'mortar'|'cashbox', hp, solid }. */
export function prop(m, key, opts) {}
/** { x, y, hp, alive, arrived, car } de l'acteur `key`, ou null. */
export function get(m, key) {
  return null;
}
/** Nombre d'acteurs vivants dont la clé commence par `prefix`. */
export function alive(m, prefix) {
  return 0;
}
/** Nouvel ordre à l'acteur `key` (mode, route, cible...). */
export function order(m, key, cmd) {}
export function remove(m, key) {}
/** Jauge de vue (0 à 1) des gardiens dont la clé commence par `prefix`. */
export function spotted(m, prefix) {
  return 0;
}
/** Explosion en `at`, de rayon `radius`. */
export function blast(m, at, radius) {}
/** Un pas de simulation des acteurs de la partie, avant celui de la mission. */
export function update(m, dt) {}
/** Marqueurs des acteurs à montrer à l'équipe : [{ x, y, kind: 'target'|'foe'|'ally'|'prop', hp?: 0..1 }]. */
export function markers(m) {
  return [];
}
/** Fin de partie : retire tous les acteurs. */
export function clear(m) {}
