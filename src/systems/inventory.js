// Sac : ce qu'on mange et boit, ses limites, le geste et les effets (pur : partagé par le solo et le serveur).
import { sfxFor, sfxNear } from '../core/sfx.js';
import { S, posOf } from '../core/state.js';
import { hyp, pick, rnd } from '../core/utils.js';
import { popText } from './effects.js';
import { say } from '../entities/peds.js';
import { toast } from '../game/objectives.js';
import { DRUNK_SAY, cure, drink, stageOf } from './drunk.js';

const SEC = 60; // images
const MAX_KINDS = 8;
const TAKE_CD = 2 * SEC; // entre deux prises
const FRIDGE_REFILL = 10 * 60 * SEC;
const REGEN_HP = 15,
  REGEN_TIME = 30 * SEC; // le grec qui cale
const GALETTE_WIN = 60; // en moyenne, une galette rapporte moins qu'elle ne coûte
const REPEL_R = 70;

/**
 * heal : PV ; drinks : verres ; armor ; time : durée du geste (s) ; drink : on boit ; buff : [effet, secondes] ;
 * prop : forme en main (render/three/foodProps.js).
 */
const FOOD = {
  croissant: { icon: '🥐', name: 'Croissant', max: 5, heal: 20, time: 1, prop: 'croissant' },
  chocolatine: { icon: '🍫', name: 'Pain au chocolat', max: 3, heal: 35, prop: 'chocolatine' },
  // la baguette est aussi une arme : elle vient de pl.owned, pas du sac
  baguette: { icon: '🥖', name: 'Baguette', max: 1, heal: 30, time: 2.5, prop: 'baguette' },
  galette: { icon: '👑', name: 'Galette des rois', max: 1, heal: 15, time: 2.5, prop: 'galette' },
  noir: { icon: '☕', name: 'Petit noir', max: 3, drink: true, buff: ['precision', 45], prop: 'cup' },
  apero: { icon: '🫒', name: 'Apéro', max: 1, heal: 30, drinks: 2, drink: true, time: 3, prop: 'wine' },
  croque: { icon: '🥪', name: 'Croque-monsieur', max: 2, heal: 40, prop: 'sandwich' },
  demi: {
    icon: '🍺',
    tag: 'Demi',
    name: 'Demi pression',
    max: 3,
    heal: 10,
    drinks: 1,
    drink: true,
    prop: 'beer',
  },
  pastis: {
    icon: '🥃',
    name: 'Pastis',
    max: 2,
    drinks: 1.5,
    drink: true,
    buff: ['resist', 20],
    prop: 'pastis',
  },
  friture: { icon: '🐟', name: 'Friture de la Seine', max: 2, heal: 35, soak: 1, time: 2.5, prop: 'cornet' },
  moules: { icon: '🦪', name: 'Moules-frites', max: 1, heal: 60, time: 6, prop: 'pot' },
  glace: { icon: '🍦', name: 'Glace deux boules', max: 1, heal: 15, buff: ['sprint', 30], prop: 'icecream' },
  rose: {
    icon: '🍷',
    tag: 'Rosé',
    name: 'Ballon de rosé',
    max: 2,
    heal: 10,
    drinks: 1,
    drink: true,
    prop: 'rose',
  },
  sangria: {
    icon: '🍹',
    name: 'Sangria',
    max: 1,
    heal: 15,
    drinks: 3,
    drink: true,
    time: 3,
    prop: 'pitcher',
  },
  grec: { icon: '🥙', name: 'Grec-frites', max: 2, heal: 45, regen: true, time: 2.5, prop: 'kebab' },
  samourai: { icon: '🌶️', name: 'Sauce samouraï', max: 3, buff: ['punch', 20], prop: 'sauce' },
  canette: { icon: '🥤', name: 'Canette', max: 4, heal: 5, drink: true, buff: ['sprint', 45], prop: 'can' },
  camembert: {
    icon: '🧀',
    tag: 'Camembert',
    name: 'Camembert',
    max: 2,
    heal: 30,
    time: 2,
    prop: 'camembert',
  },
  maroilles: {
    icon: '🧀',
    tag: 'Maroilles',
    name: 'Maroilles',
    max: 1,
    heal: 40,
    buff: ['repel', 20],
    prop: 'maroilles',
  },
  plateau: {
    icon: '🍽️',
    name: 'Plateau de 12 fromages',
    max: 1,
    heal: 100,
    armor: 25,
    time: 4,
    prop: 'plateau',
  },
  rouge: {
    icon: '🍷',
    tag: 'Rouge',
    name: 'Petit rouge',
    max: 2,
    heal: 10,
    drinks: 1,
    drink: true,
    prop: 'rouge',
  },
  calva: {
    icon: '🥃',
    name: 'Calvados',
    max: 1,
    drinks: 2,
    drink: true,
    buff: ['tough', 20],
    prop: 'calva',
  },
  saucisson: { icon: '🥓', name: 'Saucisson sec', max: 3, heal: 25, prop: 'saucisson' },
  champagne: {
    icon: '🍾',
    tag: 'Millésime',
    name: 'Champagne millésimé',
    max: 1,
    armor: 50,
    drinks: 2,
    drink: true,
    time: 2.5,
    prop: 'champagne',
  },
  bonbon: { icon: '🍬', name: 'Bonbon caramel', max: 10, heal: 5, time: 0.8, prop: 'candy' },
  biere: {
    icon: '🍺',
    tag: 'Sauvette',
    name: 'Bière à la sauvette',
    max: 4,
    heal: 5,
    drinks: 1,
    drink: true,
    prop: 'can',
  },
  doliprane: {
    icon: '💊',
    tag: 'Doliprane',
    name: 'Doliprane',
    max: 3,
    heal: 20,
    unhang: true,
    time: 1,
    prop: 'pills',
  },
  trousse: { icon: '🩹', name: 'Trousse de secours', max: 1, heal: 100, time: 3, still: true, prop: 'kit' },
  alka: {
    icon: '💊',
    tag: 'Alka',
    name: 'Alka-Seltzer',
    max: 3,
    unhang: true,
    buff: ['protect', 180],
    drink: true,
    prop: 'fizz',
  },
  degrisol: { icon: '💊', tag: 'Dégrisol', name: 'Dégrisol', max: 2, sober: 90, time: 1, prop: 'pills' },
  yaourt: { icon: '🥛', name: 'Yaourt', max: 1, heal: 15, prop: 'yogurt' },
  pizza: { icon: '🍕', name: 'Pizza froide', max: 1, heal: 40, time: 2, prop: 'pizza' },
  champagnefrigo: {
    icon: '🍾',
    tag: 'Frigo',
    name: 'Champagne du frigo',
    max: 1,
    drinks: 2,
    drink: true,
    prop: 'champagne',
  },
};
const FOOD_IDS = Object.keys(FOOD);
/** Ce que le sac peut contenir (id -> maximum), pour relire une sauvegarde ; la baguette est dans pl.owned. */
const BAG_MAX = Object.fromEntries(FOOD_IDS.filter((k) => k !== 'baguette').map((k) => [k, FOOD[k].max]));
const isFood = (id) => typeof id === 'string' && Object.hasOwn(FOOD, id);
const FRIDGE_IDS = ['yaourt', 'pizza', 'champagnefrigo'];
const gestureTime = (id) => Math.round((FOOD[id].time ?? (FOOD[id].drink ? 1.4 : 1.6)) * SEC);

const BUFFS = {
  precision: { label: '🎯 Précision', text: 'précision' },
  sprint: { label: '👟 Sprint +10 %', text: 'sprint +10 %' },
  punch: { label: '🌶️ Coups de poing +50 %', text: 'coups de poing +50 %' },
  resist: { label: '🛡️ Dégâts -15 %', text: 'dégâts reçus -15 %' },
  tough: { label: '🛡️ Dégâts -25 %', text: 'dégâts reçus -25 %' },
  repel: { label: '🧀 Ça sent fort', text: "les passants s'écartent" },
  protect: { label: "💊 À l'abri de la gueule de bois", text: 'pas de gueule de bois' },
  regen: { label: '🥙 Ça tient au corps', text: 'récupération' },
};
const BUFF_IDS = Object.keys(BUFFS);
const seconds = (s) => (s >= 120 ? `${s / 60} min` : `${s} s`);
/** Effets d'un aliment en quelques mots, pour la roue et le sac. */
function describe(id) {
  const f = FOOD[id],
    out = [];
  if (f.heal === 100) out.push('vie pleine');
  else if (f.heal) out.push(`+${f.heal} PV`);
  if (f.regen) out.push(`puis +${REGEN_HP} en ${REGEN_TIME / SEC} s`);
  if (f.armor) out.push(`+${f.armor} d'armure`);
  if (f.drinks) out.push(`${String(f.drinks).replace('.', ',')} verre${f.drinks > 1 ? 's' : ''}`);
  if (f.soak) out.push('éponge un verre');
  if (f.buff) out.push(`${BUFFS[f.buff[0]].text} ${seconds(f.buff[1])}`);
  if (f.unhang && !f.buff) out.push('fin de la gueule de bois');
  if (f.sober) out.push('dessoûle plus vite');
  if (f.still) out.push('sans bouger');
  if (id === 'galette') out.push('la fève');
  if (id === 'bonbon') out.push('une blague');
  return out.join(', ');
}

/* ---------- contenu du sac ---------- */
const bag = (pl) => (pl.inv ||= {});
const countOf = (pl, id) => (id === 'baguette' ? (pl.owned.baguette ? 1 : 0) : bag(pl)[id] || 0);
/** Ce qu'on a, dans l'ordre du catalogue. */
const carried = (pl) => FOOD_IDS.filter((id) => countOf(pl, id) > 0);
/** L'aliment que R sortirait : le dernier tenu, sinon le premier du sac ('' si le sac est vide). */
const nextHeld = (pl) => (countOf(pl, pl.lastHeld) > 0 ? pl.lastHeld : carried(pl)[0] || '');
/** Pourquoi on ne peut pas en mettre un de plus dans le sac, ou ''. */
function roomRefusal(pl, id) {
  const n = countOf(pl, id);
  // racheter une baguette répare celle qu'on a
  if (id === 'baguette' && n) return pl.bagDur < 15 ? '' : "T'en as déjà une toute fraîche.";
  if (n >= FOOD[id].max)
    return n > 1 ? `T'en as déjà ${n} dans ton sac. Mange d'abord.` : "T'en as déjà dans ton sac.";
  if (!n && carried(pl).length >= MAX_KINDS)
    return id === 'baguette'
      ? 'La baguette prend une place dans ton sac, et il est plein. Finis quelque chose avant.'
      : 'Ton sac est plein. Finis quelque chose avant.';
  return '';
}
function addFood(pl, id) {
  if (id === 'baguette') {
    // c'est d'abord une arme : pl.owned la garde, neuve, et on l'a en main
    pl.owned.baguette = true;
    pl.bagDur = 15;
    pl.weapon = 'baguette';
    if (pl.lent?.baguette) pl.lent.baguette.owned = true; // payée pendant un prêt, elle reste à soi
  } else bag(pl)[id] = countOf(pl, id) + 1;
}
function removeFood(pl, id) {
  if (id === 'baguette') {
    pl.owned.baguette = false;
    if (pl.lent?.baguette) pl.lent.baguette.owned = false;
    if (pl.weapon === 'baguette') pl.weapon = 'fists';
    return;
  }
  const inv = bag(pl);
  if ((inv[id] || 0) > 1) inv[id]--;
  else delete inv[id];
}

/* ---------- objet en main ---------- */
/** Prend en main l'aliment `id` ('' : revient à l'arme). */
function hold(pl, id) {
  const next = isFood(id) && countOf(pl, id) > 0 ? id : '';
  if (next !== pl.held) pl.warnT = 0;
  pl.held = next;
  if (next) pl.lastHeld = next;
}
/** R, appui bref : de l'arme à l'objet et retour. */
function toggleHeld(pl) {
  if (pl.held) return hold(pl, '');
  const next = nextHeld(pl);
  if (next) hold(pl, next);
  else toast('🎒 Ton sac est vide. Une boulangerie, vite.', pl);
}

/* ---------- manger et boire ---------- */
/** Rien à en tirer d'autre que de la vie ou de l'armure, et on en a déjà tout son plein. */
function wasted(pl, f, id) {
  if ((!f.heal && !f.armor) || f.drinks || f.buff || id === 'galette') return false;
  if (f.soak && pl.drunk.alc > 0) return false;
  if (f.unhang && pl.drunk.hang > 0) return false;
  return (!f.heal || pl.hp >= 100) && (!f.armor || pl.armor >= 100);
}
/** Pourquoi on n'en veut pas maintenant, ou ''. */
function useRefusal(pl, id) {
  // le tutoriel fait manger un croissant, même à vie pleine
  if (id === 'croissant' && (pl.tutoStep === 'buy' || pl.tutoStep === 'eat')) return '';
  if (wasted(pl, FOOD[id], id)) return 'En pleine forme : garde ça pour plus tard.';
  if (FOOD[id].sober && !pl.drunk.alc) return 'Tu es sobre comme un chameau.';
  return '';
}

/** Pourquoi on ne peut pas avaler `id` au comptoir, ou ''. */
function counterRefusal(pl, id) {
  if (FOOD[id].still) return 'Ça ne se prend pas au comptoir. Mets-la dans ton sac.';
  if (pl.eating || pl.eatCd > 0) return "Finis d'abord ta bouchée, ou mets-le dans ton sac.";
  return useRefusal(pl, id);
}
/** Avale `id` au comptoir, sans passer par le sac ; le délai entre deux prises vaut aussi. */
function eatAtCounter(pl, id) {
  applyFood(pl, id);
  pl.eatCd = TAKE_CD;
}

/** Commence à manger ou boire l'objet en main. Vrai si le geste part. */
function startEating(pl) {
  const id = pl.held;
  if (pl.over || pl.car || pl.eating || pl.eatCd > 0 || !isFood(id) || countOf(pl, id) <= 0) return false;
  const why = useRefusal(pl, id);
  if (why) {
    toast(why, pl);
    pl.eatCd = SEC; // le même message ne défile pas à chaque clic
    return false;
  }
  // la baguette est aussi une arme : un premier clic prévient, le suivant croque
  if (id === 'baguette' && !(pl.warnT > 0)) {
    toast("🥖 La manger, c'est perdre ton arme. Encore un coup pour croquer.", pl);
    pl.warnT = 4 * SEC;
    return false;
  }
  pl.eating = { id, t: 0, time: gestureTime(id), hit: pl.hitN || 0 };
  sfxNear(pl.x, pl.y, 260, FOOD[id].drink ? 'drink' : 'eat', gestureTime(id) / SEC);
  return true;
}

/** Les effets de l'aliment `id`, sans toucher au sac. */
function applyFood(pl, id) {
  const f = FOOD[id],
    d = pl.drunk,
    b = (pl.buffs ||= {});
  if (f.heal) pl.hp = Math.min(100, pl.hp + f.heal);
  if (f.armor) pl.armor = Math.min(100, pl.armor + f.armor);
  if (f.regen) b.regen = REGEN_TIME;
  if (f.unhang) cure(d);
  if (f.buff) b[f.buff[0]] = f.buff[1] * SEC;
  if (f.soak && d.alc > 0) d.alc = Math.max(0, d.alc - f.soak);
  if (f.sober) d.fast = f.sober * SEC;
  if (f.drinks) {
    drink(d, f.drinks);
    const s = stageOf(d.alc);
    if (s) toast(DRUNK_SAY[s], pl);
  }
  if (id === 'champagne' || id === 'champagnefrigo') {
    const P = posOf(pl);
    popText(P.x, P.y - 24, 'POP !', '#ffe9a8', 18);
    sfxNear(P.x, P.y, 300, 'beep', 900, 0.08, 'triangle', 0.2, 180);
  }
  if (id === 'galette') {
    if (rnd() < 1 / 6) {
      pl.money += GALETTE_WIN;
      sfxFor(pl, 'coin');
      toast(`👑 La fève ! Couronne en carton, et ${GALETTE_WIN} € de la tombola du quartier.`, pl);
    } else
      toast(
        pick(["Pas de fève. Quelqu'un a triché, c'est sûr.", 'Pas de fève, mais une dent en moins.']),
        pl,
      );
  }
  // les interfaces suivent ce compteur (blague du bonbon, tutoriel), en solo comme en ligne
  pl.ateId = id;
  pl.ateN = (pl.ateN || 0) + 1;
}

/** Avale l'objet : sorti du sac, effets appliqués. */
function eat(pl, id) {
  removeFood(pl, id);
  applyFood(pl, id);
  if (pl.held === id && !countOf(pl, id)) pl.held = '';
}

/**
 * Un coup reçu, monter en voiture, ranger l'objet ou en prendre un autre, ou (pour la trousse) bouger coupe le
 * geste, sans rien consommer.
 */
function interrupted(pl, e) {
  if ((pl.hitN || 0) !== e.hit) return 'Touché ! Tu lâches tout, à recommencer.';
  if (pl.car || pl.over || pl.held !== e.id) return ' ';
  if (FOOD[e.id].still && pl.moving) return 'Reste immobile pour te soigner.';
  return '';
}

/** À chaque pas : geste en cours, effets qui passent, voisins incommodés. */
function updInventory(pl, dt) {
  if (pl.eatCd > 0) pl.eatCd -= dt;
  if (pl.warnT > 0) pl.warnT -= dt;
  if (pl.held && !countOf(pl, pl.held)) pl.held = '';
  const e = pl.eating;
  if (e) {
    const why = countOf(pl, e.id) ? interrupted(pl, e) : ' ';
    if (why) {
      pl.eating = null;
      if (why.trim()) toast(why, pl);
    } else if ((e.t += dt) >= e.time) {
      pl.eating = null;
      eat(pl, e.id);
      pl.eatCd = TAKE_CD;
    }
  }
  const b = pl.buffs;
  if (b) {
    if (b.regen > 0) pl.hp = Math.min(100, pl.hp + (REGEN_HP / REGEN_TIME) * Math.min(dt, b.regen));
    if (b.protect > 0) cure(pl.drunk);
    for (const k of BUFF_IDS) if (b[k] > 0) b[k] = Math.max(0, b[k] - dt);
    if (b.repel > 0 && !pl.car && !pl.over) repel(pl, dt);
  }
  const fr = pl.frigo;
  if (fr) for (const k of FRIDGE_IDS) if (fr[k] > 0) fr[k] = Math.max(0, fr[k] - dt);
}

/** Maroilles : les passants proches se poussent, et le disent. */
function repel(pl, dt) {
  for (const p of S.peds) {
    if (p.type !== 'civ' || p.state === 'dead' || p.state === 'knock' || p.state === 'sit') continue;
    const dx = p.x - pl.x,
      dy = p.y - pl.y,
      d = hyp(dx, dy);
    if (d >= REPEL_R || d === 0) continue;
    const push = 1.6 * (1 - d / REPEL_R) + 0.4;
    p.kx = (dx / d) * push;
    p.ky = (dy / d) * push;
    if (rnd() < 0.006 * dt) say(p, pick(['Pouah !', 'Ça schlingue !', 'Mais quelle horreur !', 'Berk.']));
  }
}

/**
 * Mort ou arrestation : le geste et les effets s'arrêtent ; la police garde l'alcool et la trousse. Renvoie ce
 * qu'elle a pris, pour l'annoncer.
 */
function onDown(pl, arrested) {
  pl.eating = null;
  pl.buffs = {};
  pl.held = '';
  if (!arrested) return [];
  const taken = Object.keys(bag(pl)).filter((id) => FOOD[id]?.drinks || id === 'trousse');
  for (const id of taken) delete pl.inv[id];
  return taken;
}

/** Durée restante avant que le frigo ait de nouveau `id` (images). */
const fridgeWait = (pl, id) => pl.frigo?.[id] || 0;
function emptyFridge(pl, id) {
  (pl.frigo ||= {})[id] = FRIDGE_REFILL;
}

const timeLeft = (s) => (s >= 60 ? `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')}` : `${s} s`);
/** Effets en cours et temps restant, une ligne chacun, pour le HUD. */
const buffLines = (pl) =>
  // le calvados couvre le pastis : seule la plus forte réduction compte
  BUFF_IDS.filter((k) => pl.buffs?.[k] > 0 && k !== 'regen' && !(k === 'resist' && pl.buffs.tough > 0)).map(
    (k) => `${BUFFS[k].label} · ${timeLeft(Math.ceil(pl.buffs[k] / SEC))}`,
  );
/** Part des dégâts encaissée en moins (la plus forte des deux boissons). */
const damageCut = (pl) => (pl.buffs?.tough > 0 ? 0.25 : pl.buffs?.resist > 0 ? 0.15 : 0);

export {
  BAG_MAX,
  BUFF_IDS,
  counterRefusal,
  eatAtCounter,
  FOOD,
  FOOD_IDS,
  FRIDGE_IDS,
  MAX_KINDS,
  TAKE_CD,
  addFood,
  buffLines,
  carried,
  countOf,
  damageCut,
  describe,
  eat,
  emptyFridge,
  fridgeWait,
  gestureTime,
  hold,
  isFood,
  nextHeld,
  onDown,
  roomRefusal,
  startEating,
  toggleHeld,
  updInventory,
};
