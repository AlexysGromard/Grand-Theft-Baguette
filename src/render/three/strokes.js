// Lettres et chiffres en traits, sur une grille de 3 x 5 : plaques d'immatriculation et marquages des véhicules.
const GLYPHS = {
  A: ['00042420', '0222'],
  B: ['0004142312', '0212', '12212000'],
  C: ['24040020'],
  D: ['00041423211000'],
  E: ['24040020', '0212'],
  F: ['240400', '0212'],
  G: ['240400202212'],
  H: ['0004', '2024', '0222'],
  I: ['1014'],
  L: ['040020'],
  M: ['0004122420'],
  N: ['00042024'],
  O: ['0004242000'],
  P: ['0004242202'],
  R: ['0004242202', '1220'],
  S: ['240402222000'],
  T: ['0424', '1410'],
  U: ['04002024'],
  V: ['041024'],
  X: ['0024', '0420'],
  Z: ['04240020'],
  0: ['0004242000'],
  1: ['031410'],
  2: ['042422020020'],
  3: ['04242000', '0222'],
  4: ['040222', '2420'],
  5: ['240402222000'],
  6: ['240400202202'],
  7: ['042410'],
  8: ['0004242000', '0222'],
  9: ['220204242000'],
  '-': ['0222'],
};
/** Traits d'épaisseur w d'un texte centré en (0, 0), de hauteur h : listes de points [x, y]. */
function strokes(text, h, w) {
  const k = h / 4,
    step = 2 * k + 1.5 * w,
    x0 = (-(text.length - 1) * step) / 2 - k,
    out = [];
  [...text].forEach((c, i) => {
    for (const line of GLYPHS[c] || []) {
      const pts = [];
      for (let j = 0; j + 1 < line.length; j += 2)
        pts.push([x0 + i * step + line[j] * k, (line[j + 1] - 2) * k]);
      out.push(pts);
    }
  });
  return out;
}

export { strokes };
