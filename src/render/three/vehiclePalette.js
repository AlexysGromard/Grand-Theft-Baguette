// Matières des véhicules : couleur, rugosité, métal, vernis (opacité pour les vitres), voir matter().
import { EMIT, SLOT, matter } from './meshBuilder.js';

const MAT = {
  paint: matter('#ffffff', 0.33, 0.4, 1, SLOT.paint),
  paint2: matter('#ffffff', 0.45, 0, 0.7, SLOT.paint2),
  matt: matter('#ffffff', 0.85, 0, 0, SLOT.paint), // peinture mate (armée)
  seam: matter('#0a0a0b', 0.8, 0, 0, SLOT.seam),
  black: matter('#0b0c0e', 0.25, 0, 0.9), // noir laqué
  plastic: matter('#232528', 0.72),
  grey: matter('#5b5f64', 0.7),
  rubber: matter('#111213', 0.85),
  tyre: matter('#18191a', 0.88),
  under: matter('#0c0c0d', 1),
  chrome: matter('#d6d9dd', 0.12, 1),
  steel: matter('#8d9298', 0.42, 0.85),
  alloy: matter('#b4b8bd', 0.3, 0.75, 0.4),
  darkAlloy: matter('#3a3d42', 0.32, 0.7, 0.4),
  silver: matter('#a9adb2', 0.42, 0.25, 0.3), // enjoliveur en plastique peint
  brake: matter('#54575b', 0.45, 0.8),
  bucket: matter('#6d7176', 0.22, 0.9),
  bucketDark: matter('#4a4e54', 0.22, 0.95),
  lamp: matter('#aeb6bc', 0.08, 0.6, 1, SLOT.own, EMIT.head),
  tail: matter('#a51313', 0.22, 0, 0.8, SLOT.own, EMIT.tail),
  tailDark: matter('#3d0709', 0.2, 0, 0.9),
  reverse: matter('#cfd2d4', 0.25, 0.1, 0.5),
  signal: matter('#b8691c', 0.25, 0, 0.5, SLOT.own, EMIT.sigR),
  blue: matter('#1d3f9a', 0.2, 0, 0.9, SLOT.own, EMIT.blue),
  red: matter('#8a1414', 0.2, 0, 0.9, SLOT.own, EMIT.red),
  plate: matter('#e9eaea', 0.45),
  plateBlue: matter('#1d3f8f', 0.45),
  ink: matter('#121212', 0.6),
  white: matter('#eeeeec', 0.45, 0, 0.6),
  policeBlue: matter('#16357f', 0.45, 0, 0.6),
  policeRed: matter('#c81f26', 0.45, 0, 0.6),
  inside: matter('#1d1e21', 0.9),
  insideSoft: matter('#33363b', 0.92),
  headliner: matter('#6c6a66', 0.95),
  shirt: matter('#ffffff', 0.9, 0, 0, SLOT.shirt),
  pants: matter('#ffffff', 0.9, 0, 0, SLOT.pants),
  skin: matter('#ffffff', 0.6, 0, 0, SLOT.skin),
  helmet: matter('#ffffff', 0.3, 0, 0.9, SLOT.helmet),
  hair: matter('#241a12', 0.9),
  // vitres : la dernière valeur est l'opacité
  glass: matter('#0a1112', 0.05, 0, 0.52),
  glassDark: matter('#07090a', 0.05, 0, 0.86), // surteintées
  lens: matter('#dfe6ea', 0.05, 0, 0.06, SLOT.own, EMIT.head),
  farGlass: matter('#0d1316', 0.1, 0, 1), // vitre opaque des véhicules lointains
};
/** Matière unie d'une couleur donnée, une seule instance par couleur et par aspect. */
const solids = new Map();
const solid = (color, rough = 0.6, metal = 0, coat = 0) => {
  const key = [color, rough, metal, coat].join();
  if (!solids.has(key)) solids.set(key, matter(color, rough, metal, coat));
  return solids.get(key);
};

export { MAT, solid };
