// Manette : lecture de ses boutons et de ses sticks, et nom des boutons à l'écran (pur : ni DOM ni navigator).
// Le branchement et les actions sont dans gamepad.js.
import { clamp } from './utils.js';

// ordre des boutons de la disposition « standard » du navigateur : a est en bas, b à droite, x à gauche, y en haut
const BUTTONS = 'a b x y lb rb lt rt select start l3 r3 up down left right'.split(' ');

const LABELS = {
  xbox: {},
  playstation: { a: '✕', b: '○', x: '□', y: '△', lb: 'L1', rb: 'R1', lt: 'L2', rt: 'R2', start: 'Options' },
  nintendo: { a: 'B', b: 'A', x: 'Y', y: 'X', lb: 'L', rb: 'R', lt: 'ZL', rt: 'ZR', select: '-', start: '+' },
};
const COMMON = {
  ...Object.fromEntries(BUTTONS.map((b) => [b, b.toUpperCase()])),
  select: 'Select',
  start: 'Start',
  up: 'Croix ▲',
  down: 'Croix ▼',
  left: 'Croix ◀',
  right: 'Croix ▶',
};

const idle = () => ({
  x: 0,
  y: 0,
  gas: 0,
  steer: 0,
  aimX: 0,
  aimY: 0,
  run: false,
  jump: false,
  brake: false,
  use: false,
});
/**
 * on : la manette est la dernière commande utilisée (textes à l'écran, curseur caché) ; kind : sa famille ;
 * drive : ce qu'elle demande au joueur, lu par game/local.js. x, y : marche (y vers le bas) ; gas : de -1 (frein)
 * à 1 ; aimX, aimY : direction visée en vue du dessus.
 */
const pad = { on: false, kind: 'xbox', drive: idle() };

/** Famille de la manette, d'après l'identifiant donné par le navigateur (il contient le fabricant). */
function kindOf(id) {
  const s = String(id);
  if (/xbox|xinput|045e/i.test(s)) return 'xbox';
  if (/054c|playstation|dualshock|dualsense|wireless controller/i.test(s)) return 'playstation';
  return /057e|nintendo|pro controller|joy-con/i.test(s) ? 'nintendo' : 'xbox';
}

const label = (btn) => LABELS[pad.kind][btn] ?? COMMON[btn];
/** Commande à afficher : la touche `key` du clavier, ou le bouton `btn` si on joue à la manette. */
const keyName = (key, btn) => (pad.on ? label(btn) : key);
/** Remplace {a}, {lb}... par le nom des boutons. */
const fillButtons = (s) => s.replace(/\{(\w+)\}/g, (all, b) => (BUTTONS.includes(b) ? label(b) : all));

const HINTS = [
  [/^(?:E|F|Espace)(?= [-—] )/, { E: 'b', F: 'y', Espace: 'x' }],
  [/(?<=\()[FTB](?=\)| : acheter\)| près)/, { F: 'y', T: 'l3', B: 'down' }],
  [/(?<=touche )E(?=\.)/, { E: 'b' }],
  [/(?<=avec )F(?=\.)/, { F: 'y' }],
  [/(?<=^🔥 Burn ! Lâche )Espace/, { Espace: 'rb' }],
];
/** Texte de la simulation qui cite une touche du clavier (elle ne connaît pas la manette), avec le bon bouton. */
function padText(s) {
  if (!pad.on) return s;
  for (const [re, map] of HINTS) s = s.replace(re, (k) => label(map[k]));
  return s.replace(/ \(touche \d\)/, ''); // armes : la manette les choisit à la roue, sans bouton à citer
}

const axis = (v) => (Number.isFinite(v) ? clamp(v, -1, 1) : 0);
/** Valeur hors de la zone morte, étirée pour repartir de 0 à son bord (sinon, un saut au premier mouvement). */
const past = (v, dead) =>
  Math.abs(v) <= dead ? 0 : Math.sign(v) * Math.min(1, (Math.abs(v) - dead) / (1 - dead));
/** Stick entier : la zone morte est un disque, sinon les diagonales accrochent les axes. */
function stick(x, y, dead) {
  x = axis(x);
  y = axis(y);
  const l = Math.hypot(x, y);
  if (l <= dead) return { x: 0, y: 0 };
  const k = Math.min(1, (l - dead) / (1 - dead)) / l;
  return { x: x * k, y: y * k };
}

const TRIGGER_DEAD = 0.06;
/**
 * État d'une manette (objet Gamepad du navigateur, dont on ne croit aucune valeur) : boutons enfoncés, gâchettes,
 * sticks. down : ce qui était enfoncé à l'image d'avant, pour qu'une gâchette à mi-course ne tremble pas.
 */
function readPad(raw, dead, down = new Set()) {
  const value = (i) => {
    const b = raw.buttons?.[i];
    return clamp(Number.isFinite(b?.value) ? b.value : b?.pressed ? 1 : 0, 0, 1);
  };
  const held = BUTTONS.filter((b, i) =>
    b === 'lt' || b === 'rt'
      ? value(i) > (down.has(b) ? 0.2 : 0.35)
      : raw.buttons?.[i]?.pressed === true || value(i) > 0.5,
  );
  const ax = raw.axes ?? [];
  return {
    held,
    lt: past(value(6), TRIGGER_DEAD),
    rt: past(value(7), TRIGGER_DEAD),
    left: stick(ax[0], ax[1], dead),
    right: stick(ax[2], ax[3], dead),
    steer: past(axis(ax[0]), dead), // au volant, seul l'axe horizontal compte
  };
}

/**
 * Suit les boutons d'une image à l'autre. Un bouton « périmé » ne compte plus jusqu'à ce qu'on le relâche : celui
 * qui vient de fermer un menu ne doit pas faire sauter ou tirer le personnage.
 */
function makeTracker() {
  let down = new Set(),
    was = new Set(),
    stale = new Set(),
    freed = new Set(); // périmés relâchés à cette image
  const since = {};
  const hold = (b) => down.has(b) && !stale.has(b);
  return {
    update(held, now) {
      was = down;
      down = new Set(held);
      for (const b of down) if (!was.has(b)) since[b] = now;
      freed = new Set([...stale].filter((b) => !down.has(b)));
      stale = new Set([...stale].filter((b) => down.has(b)));
    },
    down: () => down,
    fresh: () => [...down].some((b) => !was.has(b)),
    hold,
    hit: (b) => hold(b) && !was.has(b),
    up: (b) => was.has(b) && !down.has(b) && !freed.has(b),
    heldFor: (b, now) => (hold(b) ? now - since[b] : 0),
    eat: (b) => down.has(b) && stale.add(b),
    /** Périme tout ce qui est enfoncé, sauf `keep`. */
    drop(keep = []) {
      stale = new Set([...down].filter((b) => !keep.includes(b)));
    },
  };
}

const REPEAT_AFTER = 380,
  REPEAT_EVERY = 110;
/** Direction maintenue dans un menu : part tout de suite, puis se répète. step renvoie la direction à jouer, ou null. */
function makeRepeat() {
  let dir = null,
    next = 0;
  return {
    step(d, now) {
      if (d === dir && (!d || now < next)) return null;
      next = now + (d === dir ? REPEAT_EVERY : REPEAT_AFTER);
      dir = d;
      return d;
    },
    /** Attend un nouvel appui : la direction déjà enfoncée ne joue pas tout de suite. */
    hush(d, now) {
      dir = d;
      next = now + REPEAT_AFTER;
    },
  };
}

/** Direction (up, down, left, right) d'un stick poussé franchement, ou null. */
function stickDir({ x, y }, min = 0.55) {
  if (Math.max(Math.abs(x), Math.abs(y)) < min) return null;
  return Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : y > 0 ? 'down' : 'up';
}

/** Réponse de la caméra : douce près du centre pour viser, pleine vitesse au bord. */
function lookCurve({ x, y }) {
  const l = Math.hypot(x, y);
  return { x: x * l, y: y * l };
}

/** Vibration à jouer entre deux images : { strong, weak, ms }, ou null. shake, hurtT et cd : voir core/state.js. */
function rumbleFor(was, now) {
  const all = [];
  if (now.shake > was.shake + 0.6) {
    const k = clamp(now.shake / 14, 0.15, 1);
    all.push({ strong: k, weak: k * 0.6, ms: 110 + 240 * k });
  }
  if (now.hurtT > was.hurtT) all.push({ strong: 0.5, weak: 0.9, ms: 200 });
  if (now.gun && was.gun && now.cd > was.cd) all.push({ strong: 0.1, weak: 0.45, ms: 70 });
  if (!all.length) return null;
  const max = (k) => Math.max(...all.map((r) => r[k]));
  return { strong: max('strong'), weak: max('weak'), ms: max('ms') };
}

export {
  BUTTONS,
  fillButtons,
  idle,
  keyName,
  kindOf,
  label,
  lookCurve,
  makeRepeat,
  makeTracker,
  pad,
  padText,
  readPad,
  rumbleFor,
  stick,
  stickDir,
};
