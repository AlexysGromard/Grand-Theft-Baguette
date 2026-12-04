// Boulots : paies et parcours (pur : pas de DOM, testable).

/** Course VTC : tarif selon la distance (unités), note du client selon les dégâts subis en route. */
function vtcFare(d, dmg) {
  const stars = Math.max(1, Math.min(5, 5 - Math.floor(Math.max(0, dmg) / 8)));
  return { stars, pay: Math.round((40 + d * 0.09) * (0.4 + 0.15 * stars)) };
}

/** Convoyage : commission sur le prix neuf, réduite si la voiture arrive cabossée. */
const convoyPay = (price, hp) => Math.round(price * 0.45 * (0.3 + (0.7 * Math.max(0, hp)) / 100));

/** Coursier : paie selon la longueur du trajet (unités), avec un petit bonus si le colis est fragile. */
const courierPay = (len, fragile) => Math.round((50 + len * 0.08) * (fragile ? 1.5 : 1));

/** Temps accordé (images) pour un parcours de longueur len : il faut rouler vite sans être une hypercar. */
// course de rue : le temps de référence est le parcours à 80 km/h de moyenne ; plus vite, c'est du bonus
const RACE_KMH = 80;
const RACE_LIMIT = 1.6; // au-delà de 1,6 fois la référence, le rival a gagné
/** Temps de référence (images) d'un parcours de len unités ; kmh : conversion vitesse par image -> km/h. */
const racePar = (len, kmh) => Math.round(len / (RACE_KMH / kmh));
/** Prime selon le chrono : la mise de base à la référence, jusqu'à x2 en avance, 40 % au pire. */
const racePrize = (base, elapsed, par) =>
  Math.round(base * Math.min(2, Math.max(0.4, 1 + (1 - elapsed / par) * 1.5)));

/**
 * Parcours de course : n carrefours [i, j] de la grille 0..nb, chacun à 2 ou 3 rues du précédent,
 * sans repasser deux fois au même endroit.
 */
function raceRoute(i, j, nb, rnd, n = 6) {
  const pts = [[i, j]];
  const seen = new Set([i + ',' + j]);
  for (let tries = 0; pts.length < n && tries < 400; tries++) {
    const [ci, cj] = pts.at(-1),
      d = Math.floor(rnd() * 4),
      len = 2 + Math.floor(rnd() * 2),
      ni = ci + [1, 0, -1, 0][d] * len,
      nj = cj + [0, 1, 0, -1][d] * len;
    if (ni < 0 || nj < 0 || ni > nb || nj > nb || seen.has(ni + ',' + nj)) continue;
    seen.add(ni + ',' + nj);
    pts.push([ni, nj]);
  }
  return pts;
}

export { RACE_KMH, RACE_LIMIT, convoyPay, courierPay, racePar, racePrize, raceRoute, vtcFare };
