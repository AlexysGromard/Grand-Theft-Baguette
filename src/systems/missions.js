// Moteur des missions de la campagne (simulation : solo et serveur). Squelette : le moteur arrive juste après.

/** Ce que la touche E peut faire ici pour la campagne : { kind, hint, story, id }, ou null. */
function missionSpot(pl) {
  return null;
}
/** La partie de `pl` (meneur ou équipier), ou null. */
function runOf(pl) {
  return null;
}
/** Le joueur quitte la partie en cours (abandon, déconnexion). */
function leaveMission(pl) {}
/** Un pas de simulation de toutes les parties et des personnages de la campagne. */
function updMissions(dt) {}

export { leaveMission, missionSpot, runOf, updMissions };
