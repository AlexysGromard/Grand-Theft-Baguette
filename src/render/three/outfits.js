// Garde-robe (pur : ni DOM ni three.js) : de l'apparence d'un personnage dans la simulation (peau, pull, béret...)
// à ce qu'on dessine : corps, pièces portées, couleurs et motifs. Le rangement de `row` est lu par crowd.js.
import { LOOKS } from '../../systems/poi.js';

// motifs du haut, du bas et des coiffures ; inscriptions du dos (planche de crowd.js)
const TOP = { plain: 0, stripes: 1, vest: 2, suit: 3, camo: 4, track: 5, bib: 6, worker: 7 },
  BOTTOM = { cotton: 0, denim: 1, camo: 2, track: 3 },
  HAT = { felt: 0, crs: 1, camo: 2, shell: 3 },
  MARK = { none: 0, police: 1, crs: 2, raid: 3, strike: 4 };
const ROW = 9; // textels d'une tenue : une couleur et une valeur chacun

const SHOES = ['#1c1a19', '#3a2618', '#e6e3dc', '#2b2f38', '#5b3a24', '#c9c5bd'],
  NEUTRAL = ['#2b2d33', '#5d6066', '#8b8f94', '#3d4654', '#6a5a4a'],
  JEANS = ['#2e4263', '#3f5c86', '#22304a', '#54718f'],
  TIES = ['#7d1f2b', '#1f3a68', '#2d4a38'];

const linear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
/** Couleur #rgb ou #rrggbb en composantes linéaires ; gris si elle est illisible. */
function rgb(hex) {
  let h = typeof hex === 'string' && hex[0] === '#' ? hex.slice(1) : '';
  if (h.length === 3) h = [...h].map((c) => c + c).join('');
  const n = parseInt(h, 16);
  if (h.length !== 6 || Number.isNaN(n)) return [0.2, 0.2, 0.2];
  return [n >> 16, (n >> 8) & 255, n & 255].map((v) => linear(v / 255));
}
/** Un vêtement teint n'a pas la couleur pure d'une affiche : un peu plus terne et plus sombre. */
function dyed(hex, k = 0.72, light = 0.82) {
  const c = rgb(hex),
    grey = 0.3 * c[0] + 0.6 * c[1] + 0.1 * c[2];
  return c.map((v) => (grey + (v - grey) * k) * light);
}

/** Peau : les teints clairs de la palette du jeu, pensés pour des aplats, blanchiraient au soleil. */
function skinOf(hex) {
  const c = rgb(hex),
    k = 1 - 0.38 * Math.min(1, c[1] / 0.6);
  return [c[0] * k, c[1] * k * 0.97, c[2] * k];
}

/** Graine d'un personnage, 0 à 1, tirée de ce qui se voit : la même chez tous les joueurs en ligne. */
function seedOf(p) {
  let h = 2166136261;
  for (const v of [
    p.type,
    p.skin,
    p.shirt,
    p.pants,
    p.hair,
    p.hairStyle,
    p.acc,
    p.sign,
    (p.size || 1).toFixed(3),
  ])
    for (const c of String(v)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h >>> 0) / 4294967296;
}

const CREW = {
  crs: {
    top: 'pull',
    parts: ['vest', 'guards', 'helmet', 'nape'],
    hat: '#141c30',
    hatMark: HAT.crs,
    gear: '#10151f',
    mark: MARK.crs,
    glass: true,
    carry: 'shield',
  },
  cop: { top: 'pull', parts: ['cap'], hat: '#141c38', gear: '#10151f', mark: MARK.police, women: 0.35 },
  raid: {
    top: 'pull',
    parts: ['mask', 'helmet', 'vest', 'guards'],
    hat: '#15171a',
    hatMark: HAT.shell,
    gear: '#17191c',
    mark: MARK.raid,
    glass: true,
  },
  mil: {
    top: 'pull',
    parts: ['vest', 'helmet'],
    hat: '#4f5a33',
    hatMark: HAT.camo,
    gear: '#4a4f36',
    pattern: TOP.camo,
    legs: BOTTOM.camo,
    women: 0.15,
  },
};

/**
 * Tenue d'un personnage : { sex, seed, size, carry (ce qu'il porte à deux mains), glass (visière), row }.
 * row : ROW x 4 nombres, les couleurs dans l'ordre peau, haut, bas, chaussures, cheveux, coiffe, sac, équipement,
 * accent, chacune suivie d'une valeur : corpulence, motif du haut, motif du bas, éclat d'un coup, crâne rasé,
 * rien, rien, motif de la coiffe, inscription. parts : noms des pièces du fichier, dont on rend les numéros.
 */
function dress(p, parts) {
  const seed = seedOf(p),
    roll = (i) => (seed * 7919 + i * 0.7548777) % 1,
    pick = (list, i) => list[Math.floor(roll(i) * list.length)],
    crew = CREW[p.type],
    me = p.type === 'player',
    style = p.hairStyle || 'court';
  const woman = me
    ? false
    : crew
      ? roll(1) < (crew.women || 0)
      : roll(1) < { long: 0.92, chauve: 0 }[style] || (style === 'court' && roll(1) < 0.3);
  const on = new Set(['head', 'hands', 'shoes']),
    o = {
      skin: skinOf(p.skin),
      top: dyed(p.shirt),
      bottom: dyed(p.pants || '#2c3440'),
      shoes: dyed(pick(SHOES, 2)),
      hair: rgb(p.hair || '#2b1d12'),
      hat: dyed(p.hatColor || crew?.hat || '#151515', 1),
      bag: dyed(p.accColor || pick(NEUTRAL, 3)),
      gear: dyed(crew?.gear || '#222222'),
      accent: dyed(pick(NEUTRAL, 4)),
    };
  let fat = Math.max(0, roll(5) ** 2 * 1.15 - 0.1) * (woman ? 0.7 : 1),
    topMark = TOP.plain,
    legs = roll(6) < 0.55 ? BOTTOM.denim : BOTTOM.cotton,
    hatMark = HAT.felt,
    mark = MARK.none,
    stubble = 1,
    top;

  if (crew) {
    top = crew.top;
    for (const n of crew.parts) on.add(n);
    topMark = crew.pattern || TOP.plain;
    legs = crew.legs || BOTTOM.cotton;
    hatMark = crew.hatMark || HAT.felt;
    mark = crew.mark || MARK.none;
    fat = roll(5) * 0.25;
    o.shoes = dyed('#121212');
    if (!on.has('helmet') && woman) on.add('buns');
  } else if (me) {
    fat = 0.05;
    on.add('buzz');
    top = 'pull';
    if (p.shirt === LOOKS.treillis.shirt) {
      topMark = TOP.camo;
      legs = BOTTOM.camo;
      o.shoes = dyed('#2b2418');
    } else if (p.shirt === LOOKS.costard.shirt) {
      top = 'coat';
      topMark = TOP.suit;
      o.accent = dyed(TIES[0]);
      on.delete('buzz');
      on.add('short');
    } else if (p.shirt === LOOKS.survet.shirt) {
      topMark = TOP.track;
      legs = BOTTOM.track;
      o.shoes = dyed('#e6e3dc');
    } else if (p.shirt === LOOKS.gilet.shirt) {
      topMark = TOP.vest;
      o.accent = dyed('#3a3d44');
      legs = BOTTOM.denim;
    } else if (p.shirt === LOOKS.bleu.shirt) {
      top = 'coat';
      topMark = TOP.worker;
      o.accent = dyed('#a9adb0');
    } else {
      legs = BOTTOM.denim;
      o.shoes = dyed('#4a2f1c');
    }
  } else {
    const r = roll(7);
    // les pulls des passants tirent vers des teintes passées
    if (p.type === 'civ') o.top = dyed(p.shirt, 0.5, 0.6);
    top = p.stripes ? (r < 0.65 ? 'pull' : 'tee') : r < 0.3 ? 'tee' : r < 0.66 ? 'pull' : 'coat';
    if (top === 'coat') {
      topMark = roll(8) < 0.3 ? TOP.suit : TOP.worker;
      o.accent =
        topMark === TOP.suit
          ? dyed(pick(TIES, 9))
          : dyed(pick(['#d8d4c8', '#2a2c31', '#8b3a34', '#5b6b7a'], 9));
      // une veste rouge vif ou verte ne court pas les rues : la couleur passe au pull, dessous (sauf pour un
      // personnage de mission, qu'on doit reconnaître)
      if (p.type !== 'actor' && roll(10) < 0.7) {
        o.accent = o.top;
        o.top = dyed(pick(['#23252b', '#3b3f46', '#4b3d30', '#2b3447', '#6b6257', '#1f2a24'], 11));
        topMark = TOP.worker;
      }
    } else if (top === 'pull' && !p.stripes && roll(12) < 0.25) on.add('hood');
    if (p.type === 'manif' && roll(13) < 0.62) {
      // chasuble de syndicat par-dessus un pull
      top = 'pull';
      topMark = TOP.bib;
      mark = MARK.strike;
      o.accent = dyed(pick(NEUTRAL, 14));
    }
    if (p.stripes) topMark = TOP.stripes;
    if (legs === BOTTOM.denim) o.bottom = dyed(p.pants === '#222' ? '#2a2d33' : pick(JEANS, 15));
    if (roll(16) < 0.16) on.add('glasses');
    if (roll(17) < 0.13 && !on.has('hood')) {
      on.add('scarf');
      if (!p.acc) o.bag = dyed(pick(['#7d1f2b', '#c9a227', '#2f4f6f', '#6b6b6b', '#3f5a3a'], 18));
    }
  }
  if (p.stripes) {
    topMark = TOP.stripes;
    if (!me) o.accent = dyed(p.shirt);
    else o.accent = dyed('#16264f', 1);
    o.top = rgb('#e9e6dd');
  }
  if (woman && !crew && p.type !== 'manif' && !p.folk && roll(19) < 0.34) on.add('skirt').add('legs');
  else on.add('pants');
  on.add(top);
  if (top === 'tee') on.add('arms');

  if (!crew) {
    if (p.hat === 'beret') on.add('beret');
    else if (p.hat === 'cap')
      on.add('cap'); // vigiles des missions
    else if (!me && roll(20) < 0.09) {
      on.add('cap');
      o.hat = dyed(pick(['#23252b', '#7d1f2b', '#2b3a5a', '#cfcabd'], 21));
    }
    if (p.helmet) {
      on.delete('beret');
      on.delete('cap');
      on.add('crash');
      o.hat = dyed(p.helmet);
      hatMark = HAT.shell;
    }
    const covered = p.helmet || on.has('beret') || on.has('cap');
    if (style === 'chauve') stubble = 0.35;
    else if (!me) {
      if (p.helmet) on.add('buzz');
      else if (woman) on.add(style === 'long' ? 'long' : roll(22) < 0.6 ? 'buns' : 'short');
      else on.add(covered || roll(22) < 0.4 ? 'buzz' : 'short');
    }
    if (!woman && !me && roll(23) < 0.3) on.add('beard');
    if (p.acc === 'sac') on.add('bag');
    else if (p.acc === 'sacados') on.add('backpack');
    else if (p.acc === 'poussette') on.add('stroller');
    else if (p.acc === 'chien') on.add('dog');
    if (p.rod) on.add('rod');
    if (p.baguette && p.acc !== 'poussette') on.add('baguette');
    if (p.sign) on.add('pole');
  }
  // gilet pare-balles (sombre) ou gilet de couleur, comme les gilets jaunes
  if (p.vest) {
    on.add('vest');
    o.gear = typeof p.vest === 'string' ? dyed(p.vest, 1, 1.15) : dyed('#2a2f36', 1, 1);
  }
  const carry =
    crew?.carry ||
    (p.rod
      ? 'rod'
      : p.sign
        ? 'sign'
        : { poussette: 'stroller', chien: 'dog' }[p.acc] || (p.baguette ? 'baguette' : null));

  const row = new Float32Array(ROW * 4);
  [
    [o.skin, fat],
    [o.top, topMark],
    [o.bottom, legs],
    [o.shoes, 0],
    [o.hair, stubble],
    [o.hat, 0],
    [o.bag, 0],
    [o.gear, hatMark],
    [o.accent, mark],
  ].forEach(([c, v], i) => row.set([...c, v], i * 4));
  return {
    sex: woman ? 'f' : 'm',
    seed,
    size: p.size || 1,
    carry,
    glass: !!crew?.glass,
    parts: new Set([...on].map((n) => parts.indexOf(n))),
    row,
  };
}

export { MARK, ROW, TOP, dress };
