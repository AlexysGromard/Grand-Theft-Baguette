// Silhouette et allure de chaque modèle (données pures) : le rendu en tire la carrosserie, et la simulation la
// hauteur du capot et du toit, pour sauter dessus ou tirer par-dessus.
/**
 * Silhouettes vues de profil. Abscisses en fraction de la longueur, de l'arrière (0) au nez (1) : wr pied de la
 * lunette (ou du capot moteur), rr fin du toit, rf début du toit, wf pied du pare-brise. Hauteurs au-dessus du bas
 * de caisse : belt ligne de caisse, nose haut du nez (le capot descend de belt à nose), tail haut du coffre ou du
 * hayon, roof toit. glass : part vitrée de la pente arrière (le reste est carrosserie : capot moteur, fastback).
 */
const SHAPES = {
  hatch: { wr: 0.05, rr: 0.16, rf: 0.56, wf: 0.71, belt: 10, nose: 7.5, tail: 11, roof: 17.5 },
  sedan: { wr: 0.17, rr: 0.31, rf: 0.6, wf: 0.72, belt: 10, nose: 7.5, tail: 11, roof: 16.5 },
  wagon: { wr: 0.02, rr: 0.05, rf: 0.58, wf: 0.7, belt: 10, nose: 7.5, tail: 15, roof: 16.5 },
  suv: { wr: 0.04, rr: 0.1, rf: 0.58, wf: 0.73, belt: 12.5, nose: 10, tail: 14, roof: 20.5 },
  mpv: { wr: 0.02, rr: 0.05, rf: 0.68, wf: 0.93, belt: 10, nose: 8, tail: 17, roof: 21 },
  coupe: { wr: 0.06, rr: 0.3, rf: 0.56, wf: 0.68, belt: 7, nose: 5.5, tail: 7.5, roof: 13 },
  mid: { wr: 0.05, rr: 0.4, rf: 0.6, wf: 0.77, belt: 7, nose: 4.5, tail: 8, roof: 12.5, glass: 0.2 }, // moteur central
};
/**
 * Allure de chaque modèle : silhouette (et retouches), phares (slim, square, round, frog, quad), calandre,
 * pare-chocs en plastique noir (plastic), toit d'une autre couleur (roofCol), ailes élargies (flares) et détails
 * qui font reconnaître la voiture (extra).
 */
const CAR_LOOKS = {
  clio: { shape: 'hatch', heads: 'slim', grille: 'wide' },
  twingo: {
    shape: 'hatch',
    wr: 0.03,
    rr: 0.1,
    rf: 0.62,
    wf: 0.82,
    belt: 8.5,
    nose: 7.5,
    tail: 11,
    roof: 18.5,
    heads: 'frog',
    grille: 'none',
    plastic: '#8d9399',
  },
  r5: {
    shape: 'hatch',
    wr: 0.04,
    rr: 0.12,
    rf: 0.58,
    wf: 0.73,
    belt: 9.5,
    nose: 8.5,
    tail: 11,
    heads: 'square',
    grille: 'none',
    roofCol: '#151515',
    flares: '#151515',
    extra: 'r5',
  },
  p206: { shape: 'hatch', wr: 0.07, rr: 0.2, rf: 0.56, wf: 0.72, nose: 6, heads: 'swept', grille: 'mouth' },
  p308: { shape: 'hatch', wr: 0.06, rr: 0.18, nose: 7, heads: 'swept', grille: 'wide', extra: 'claws' },
  bac: { shape: 'hatch', wr: 0.06, rr: 0.18, nose: 7, heads: 'swept', grille: 'wide', extra: 'claws' },
  sandero: { shape: 'hatch', roof: 18, heads: 'slim', grille: 'chrome', plastic: '#26282c' },
  espace: { shape: 'mpv', heads: 'slim', grille: 'wide', plastic: '#3b3d40' },
  deuxcv: { custom: 'deuxcv' },
  police: {
    shape: 'suv',
    wr: 0.03,
    rr: 0.08,
    rf: 0.6,
    roof: 20.5,
    heads: 'swept',
    grille: 'wide',
    cladding: true,
  },
  p3008: { shape: 'suv', heads: 'swept', grille: 'wide', cladding: true, roofCol: '#151515', extra: 'claws' },
  c5: { shape: 'sedan', heads: 'slim', grille: 'chevrons' },
  gti205: {
    shape: 'hatch',
    wr: 0.03,
    rr: 0.11,
    rf: 0.57,
    wf: 0.71,
    nose: 8,
    tail: 10.5,
    heads: 'square',
    grille: 'slot',
    plastic: '#151515',
    extra: 'gti205',
  },
  cliors: {
    shape: 'hatch',
    roof: 16.5,
    nose: 6.5,
    heads: 'swept',
    grille: 'mouth',
    flares: true,
    extra: 'blade',
  },
  golfgti: {
    shape: 'hatch',
    wr: 0.03,
    rr: 0.14,
    rf: 0.56,
    tail: 11,
    heads: 'slim',
    grille: 'golf',
    extra: 'cpillar',
  },
  meganers: {
    shape: 'hatch',
    roof: 16.5,
    nose: 6,
    heads: 'swept',
    grille: 'mouth',
    flares: true,
    extra: 'blade',
  },
  a110: { shape: 'coupe', heads: 'quad', grille: 'slot', extra: 'flag' },
  m3: {
    shape: 'sedan',
    wr: 0.15,
    rr: 0.28,
    rf: 0.58,
    wf: 0.7,
    belt: 9,
    nose: 7,
    tail: 10,
    roof: 16,
    heads: 'slim',
    grille: 'kidney',
    flares: true,
    extra: 'quad',
  },
  rs6: { shape: 'wagon', heads: 'slim', grille: 'hex', flares: true, tailbar: true },
  p911: {
    shape: 'coupe',
    wr: 0.02,
    rr: 0.36,
    rf: 0.57,
    wf: 0.68,
    belt: 7.5,
    tail: 8.5,
    roof: 13.5,
    glass: 0.45,
    heads: 'frog',
    grille: 'none',
    tailbar: true,
    extra: 'p911',
  },
  ferrari: { shape: 'mid', heads: 'swept', grille: 'mouth', extra: 'intakes' },
  lambo: {
    shape: 'mid',
    wr: 0.04,
    rr: 0.42,
    rf: 0.6,
    wf: 0.86,
    belt: 6.5,
    nose: 4,
    roof: 11.5,
    glass: 0.15,
    heads: 'swept',
    grille: 'mouth',
    plastic: '#151515',
    extra: 'intakes',
  },
  chiron: {
    shape: 'mid',
    wr: 0.04,
    rr: 0.42,
    belt: 7.5,
    nose: 5,
    tail: 9,
    heads: 'quad',
    grille: 'horseshoe',
    extra: 'chiron',
  },
};

const BASE = 3; // bas de caisse au-dessus du sol
const PROFILES = {};
/** Profil d'une voiture : [fraction de la longueur depuis l'arrière, hauteur au-dessus du sol], de l'arrière au nez. */
function profileOf(c) {
  if (PROFILES[c.model]) return PROFILES[c.model];
  const m = c.m,
    look = CAR_LOOKS[c.model] || CAR_LOOKS.clio,
    P = { ...SHAPES[look.shape || 'hatch'], ...look };
  let pts;
  if (m.moto || m.scooter) pts = [[0, 14]];
  else if (m.body === 'beton') pts = [[0, 10]];
  else if (m.body === 'tank')
    pts = [
      [0, 17],
      [0.2, 17],
      [0.22, 25],
      [0.63, 25],
      [0.65, 17],
    ];
  else if (m.body === 'truck')
    pts = [
      [0, m.bh + 17],
      [0.78, m.bh + 17],
      [0.8, m.bh + 6],
    ];
  else if (m.body === 'tipper')
    pts = [
      [0, m.bh * 0.55 + 10],
      [0.76, m.bh * 0.55 + 10],
      [0.78, m.bh + 6],
    ];
  else if (m.body === 'bus') pts = [[0, m.bh + 2]];
  else if (m.body)
    pts = [
      [0, m.bh + BASE],
      [1 - (m.nose || 0.15), m.bh + BASE],
      [1, m.bh / 2 + BASE],
    ];
  else
    pts = [
      [0, P.tail + BASE],
      [P.wr, Math.max(P.tail, P.belt) + BASE],
      [P.rr, P.roof + BASE],
      [P.rf, P.roof + BASE],
      [P.wf, P.belt + BASE],
      [1, P.nose + BASE],
    ];
  return (PROFILES[c.model] = pts);
}
/** Hauteur de la carrosserie à `along` du centre de la voiture (+ : vers l'avant). */
function carHeight(c, along) {
  const pts = profileOf(c),
    u = Math.min(1, Math.max(0, along / c.m.l + 0.5));
  for (let i = 1; i < pts.length; i++)
    if (u < pts[i][0]) {
      const [u0, h0] = pts[i - 1],
        [u1, h1] = pts[i];
      return h0 + ((h1 - h0) * (u - u0)) / (u1 - u0);
    }
  return pts[pts.length - 1][1];
}
/** Point le plus haut de la voiture. */
const carTop = (c) => Math.max(...profileOf(c).map(([, h]) => h));

export { CAR_LOOKS, SHAPES, carHeight, carTop };
