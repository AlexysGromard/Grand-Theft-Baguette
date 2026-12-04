// Boutiques : catalogue et achats (pur : partagé par le solo et le serveur). L'interface est dans ui/shop.js.
import { sfxFor } from '../core/sfx.js';
import { fmt, pick, shade } from '../core/utils.js';
import { exitCar, heal } from '../entities/player.js';
import { obj } from '../game/objectives.js';
import { startJob } from './jobs.js';
import { SCRATCH_PRICE, drawScratch } from './scratch.js';

function scratch(pl) {
  const w = drawScratch();
  if (!w) return 'Perdu ! Retente ta chance... ou pas.';
  pl.money += w;
  return w >= 500
    ? `🎉 JACKPOT : ${fmt(w)} € !`
    : w === SCRATCH_PRICE
      ? 'Remboursé : 5 € !'
      : `Gagné : ${w} € !`;
}
const ITEMS = {
  boulangerie: [
    {
      l: '🥖 Baguette tradition',
      d: 'Arme de mêlée. Croustillante et redoutable.',
      p: 1.2,
      f: (pl) => {
        pl.owned.baguette = true;
        pl.bagDur = 15;
        pl.weapon = 'baguette';
        obj('baguette', pl);
        return 'Baguette en main ! (touche 2)';
      },
    },
    {
      l: '🥐 Croissant',
      d: '+25 PV. Pur beurre, évidemment.',
      p: 1.5,
      f: (pl) => {
        heal(pl, 25);
      },
    },
    {
      l: '🍫 Pain au chocolat',
      d: '+50 PV. (Ou chocolatine, on va pas se battre.)',
      p: 1.8,
      f: (pl) => {
        heal(pl, 50);
      },
    },
  ],
  tabac: [
    {
      l: '🎟️ Ticket à gratter',
      d: 'Tente ta chance. La Française des Jeux te remercie.',
      p: SCRATCH_PRICE,
      f: scratch,
    },
    { l: '📰 Le journal du jour', d: 'Les nouvelles de Paname.', p: 2.5, say: 'news', f: () => {} },
    {
      l: '🍬 Bonbon caramel',
      d: "+5 PV et une blague nulle sur l'emballage.",
      p: 0.2,
      say: 'joke',
      f: (pl) => {
        heal(pl, 5);
      },
    },
  ],
  armurerie: [
    {
      l: '🔫 Pistolet 9 mm',
      d: '+24 balles. Le classique.',
      p: 300,
      own: 'pistol',
      f: (pl) => {
        pl.owned.pistol = true;
        pl.ammo.pistol += 24;
        pl.weapon = 'pistol';
        obj('arme', pl);
        return 'Pistolet équipé (touche 3).';
      },
    },
    {
      l: '📦 Balles 9 mm × 24',
      d: 'Pour le pistolet.',
      p: 60,
      f: (pl) => {
        if (!pl.owned.pistol) return "!Il te faut un pistolet d'abord.";
        pl.ammo.pistol += 24;
      },
    },
    {
      l: '💥 Fusil à pompe',
      d: '+12 cartouches. Pour la chasse… urbaine.',
      p: 850,
      own: 'shotgun',
      f: (pl) => {
        pl.owned.shotgun = true;
        pl.ammo.shotgun += 12;
        pl.weapon = 'shotgun';
        obj('arme', pl);
        return 'Fusil équipé (touche 4).';
      },
    },
    {
      l: '📦 Cartouches × 12',
      d: 'Pour le fusil à pompe.',
      p: 90,
      f: (pl) => {
        if (!pl.owned.shotgun) return "!Il te faut un fusil d'abord.";
        pl.ammo.shotgun += 12;
      },
    },
    {
      l: '🦺 Gilet pare-balles',
      d: 'Armure à 100.',
      p: 250,
      f: (pl) => {
        pl.armor = 100;
      },
    },
  ],
  garage: [
    {
      l: '🎨 Repeinture express',
      d: 'Nouvelle couleur, nouvelle vie : efface tous tes gyrophares.',
      p: 200,
      car: true,
      f: (pl) => {
        const c = pl.car;
        let col;
        do {
          col = pick([
            '#c8102e',
            '#f2f2f2',
            '#1d3c78',
            '#2b2b2b',
            '#e3a21a',
            '#3fa7d6',
            '#6ab04c',
            '#8e44ad',
            '#ff6fae',
          ]);
        } while (col === c.color);
        c.color = col;
        c.roofCol = shade(col, -0.12);
        pl.wanted = 0;
        pl.calm = 0;
        pl.crsAngry = 0;
        obj('peinture', pl);
        return "Comme neuve. Les flics n'y verront que du feu.";
      },
    },
    {
      l: '💸 Revendre la caisse',
      d: "Le garagiste rachète sans poser de questions. Prix selon le modèle et l'état.",
      p: 0,
      car: true,
      price: true,
      f: (pl) => {
        const c = pl.car;
        const v = carValue(c);
        exitCar(pl);
        c.remove = true;
        pl.money += v;
        obj('revente', pl);
        return `Vendue ${fmt(v)} € cash. Elle part en pièces détachées.`;
      },
    },
    {
      l: '🔧 Réparation carrosserie',
      d: 'Remise à neuf, plus de fumée.',
      p: 100,
      car: true,
      f: (pl) => {
        pl.car.hp = 100;
        pl.car.burning = 0;
      },
    },
    {
      l: '🏎️ Kit tuning (aileron + néons)',
      d: '+15 % de vitesse. La classe à Dallas.',
      p: 400,
      car: true,
      f: (pl) => {
        const c = pl.car;
        if (c.tuned) return '!Elle est déjà tunée à mort.';
        tune(c);
      },
    },
  ],
  grec: [
    {
      l: '🥙 Grec-frites sauce blanche',
      d: '+60 PV.',
      p: 7,
      f: (pl) => {
        heal(pl, 60);
        obj('grec', pl);
      },
    },
    {
      l: '🌶️ Supplément sauce samouraï',
      d: '+10 PV, la bouche en feu.',
      p: 0.5,
      f: (pl) => {
        heal(pl, 10);
      },
    },
    {
      l: '🥤 Canette',
      d: '+15 PV.',
      p: 2,
      f: (pl) => {
        heal(pl, 15);
      },
    },
    {
      l: '🛵 Livrer une commande',
      d: "Amène le sandwich au client avant la fin du chrono. Plus c'est loin, plus ça paie.",
      p: 0,
      job: true,
      f: (pl) => {
        if (pl.job) return "!T'as déjà une livraison en cours.";
        startJob(pl);
        return 'Commande en main ! Suis le GPS. 🛵';
      },
    },
  ],
  hopital: [
    {
      l: '🩺 Consultation complète',
      d: 'Soins à 100 %. 25 € remboursés à 70 % par la Sécu.',
      p: 7.5,
      f: (pl) => {
        pl.hp = 100;
      },
    },
  ],
};
const PRICE = {
  deuxcv: 250,
  twingo: 300,
  clio: 400,
  r5: 600,
  p206: 450,
  p308: 650,
  espace: 550,
  kangoo: 500,
  scooter: 180,
  police: 1500,
  crs: 2200,
};
/** Prix de rachat d'une voiture au garage, selon le modèle et l'état. */
const carValue = (c) =>
  Math.round((PRICE[c.model] || 300) * (0.4 + (0.6 * c.hp) / 100) * (c.tuned ? 1.3 : 1));

/** Kit tuning : plus rapide et plus nerveuse, aileron et néons. */
function tune(c) {
  c.tuned = true;
  c.m = Object.assign({}, c.m, { max: c.m.max * 1.15, acc: c.m.acc * 1.15, spoiler: true });
}

/** Arme déjà possédée : on ne la revend pas (les munitions s'achètent à part). */
const isOwned = (it, pl) => !!it.own && !!pl.owned[it.own];

/**
 * Achat de l'article `i` de la boutique `sh` par le joueur `pl`. Renvoie { ok, msg, say } : msg est la
 * réponse du vendeur (absente : formule de politesse), say un texte de la radio à piocher par l'interface.
 */
function purchase(pl, sh, i) {
  const it = ITEMS[sh.kind]?.[i];
  if (!it) return { ok: false };
  if (isOwned(it, pl)) return { ok: false, msg: "Tu l'as déjà. Les munitions sont juste en dessous." };
  if (it.car && !pl.car) return { ok: false, msg: 'Viens avec une voiture, champion.' };
  if (pl.money < it.p) return { ok: false, msg: "T'as pas les sous, mon grand." };
  const r = it.f(pl);
  if (typeof r === 'string' && r[0] === '!') return { ok: false, msg: r.slice(1) };
  pl.money -= it.p;
  sfxFor(pl, 'coin');
  return { ok: true, msg: r, say: it.say };
}

export { ITEMS, carValue, isOwned, purchase, tune };
