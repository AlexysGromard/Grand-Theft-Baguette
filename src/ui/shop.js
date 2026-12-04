// Boutiques : catalogue, achats, interface et livraisons du grec.
import { sfxCoin } from '../audio/audio.js';
import { S, mouse, player, pp } from '../core/state.js';
import { fmt, hyp, pick, rand, ri, shade } from '../core/utils.js';
import { exitCar, heal } from '../entities/player.js';
import { obj, toast } from '../game/objectives.js';
import { popText } from '../systems/effects.js';
import { SCRATCH_PRICE, drawScratch } from '../systems/scratch.js';
import { blocks, perimPos } from '../world/city.js';
import { NB } from '../world/layout.js';

/* boutiques UI */
const NEWS = [
  'Grève SNCF : les trains roulent… en théorie.',
  'Le prix de la baguette atteint un record historique.',
  'Un Parisien sourit dans le métro : enquête ouverte.',
  'Les radars de Paname ont flashé 12 000 fois ce matin.',
  'Manif place de la République : les merguez sont prêtes.',
  'Un touriste trouve le musée fermé un mardi. Stupeur.',
  "Pénurie de beurre : les croissants en état d'urgence.",
  'Un livreur à vélo bat le record du périph à contresens.',
];
const JOKES = [
  'Quel est le comble pour un boulanger ? Être dans le pétrin.',
  "Que dit un escargot sur le dos d'une tortue ? « Youhouuu ! »",
  'Pourquoi les plongeurs plongent-ils en arrière ? Sinon ils tombent dans le bateau.',
  'Que fait une fraise sur un cheval ? Tagada tagada.',
];
const SHOPDESC = {
  boulangerie: 'Ça sent bon le pain chaud. La boulangère te juge un peu.',
  tabac: 'Loto, jeux à gratter et commérages au comptoir.',
  armurerie: 'Le vendeur ne pose pas de questions. Toi non plus.',
  garage: "Le garagiste s'essuie les mains : « Alors, qu'est-ce qu'on lui fait ? »",
  grec: 'Salade, tomate, oignon ? Évidemment.',
  hopital: "Temps d'attente aux urgences : 6 h. Mais pour toi, c'est rapide.",
};
function scratch() {
  const w = drawScratch();
  if (!w) return 'Perdu ! Retente ta chance... ou pas.';
  player.money += w;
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
      f: () => {
        player.owned.baguette = true;
        player.bagDur = 15;
        player.weapon = 'baguette';
        obj('baguette');
        return 'Baguette en main ! (touche 2)';
      },
    },
    {
      l: '🥐 Croissant',
      d: '+25 PV. Pur beurre, évidemment.',
      p: 1.5,
      f: () => {
        heal(25);
      },
    },
    {
      l: '🍫 Pain au chocolat',
      d: '+50 PV. (Ou chocolatine, on va pas se battre.)',
      p: 1.8,
      f: () => {
        heal(50);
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
    { l: '📰 Le journal du jour', d: 'Les nouvelles de Paname.', p: 2.5, f: () => '« ' + pick(NEWS) + ' »' },
    {
      l: '🍬 Bonbon caramel',
      d: "+5 PV et une blague nulle sur l'emballage.",
      p: 0.2,
      f: () => {
        heal(5);
        return pick(JOKES);
      },
    },
  ],
  armurerie: [
    {
      l: '🔫 Pistolet 9 mm',
      d: '+24 balles. Le classique.',
      p: 300,
      own: 'pistol',
      f: () => {
        player.owned.pistol = true;
        player.ammo.pistol += 24;
        player.weapon = 'pistol';
        obj('arme');
        return 'Pistolet équipé (touche 3).';
      },
    },
    {
      l: '📦 Balles 9 mm × 24',
      d: 'Pour le pistolet.',
      p: 60,
      f: () => {
        if (!player.owned.pistol) return "!Il te faut un pistolet d'abord.";
        player.ammo.pistol += 24;
      },
    },
    {
      l: '💥 Fusil à pompe',
      d: '+12 cartouches. Pour la chasse… urbaine.',
      p: 850,
      own: 'shotgun',
      f: () => {
        player.owned.shotgun = true;
        player.ammo.shotgun += 12;
        player.weapon = 'shotgun';
        obj('arme');
        return 'Fusil équipé (touche 4).';
      },
    },
    {
      l: '📦 Cartouches × 12',
      d: 'Pour le fusil à pompe.',
      p: 90,
      f: () => {
        if (!player.owned.shotgun) return "!Il te faut un fusil d'abord.";
        player.ammo.shotgun += 12;
      },
    },
    {
      l: '🦺 Gilet pare-balles',
      d: 'Armure à 100.',
      p: 250,
      f: () => {
        player.armor = 100;
      },
    },
  ],
  garage: [
    {
      l: '🎨 Repeinture express',
      d: 'Nouvelle couleur, nouvelle vie : efface tous tes gyrophares.',
      p: 200,
      car: true,
      f: () => {
        const c = player.car;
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
        S.wanted = 0;
        S.calm = 0;
        S.crsAngry = 0;
        obj('peinture');
        return "Comme neuve. Les flics n'y verront que du feu.";
      },
    },
    {
      l: '💸 Revendre la caisse',
      d: "Le garagiste rachète sans poser de questions. Prix selon le modèle et l'état.",
      p: 0,
      car: true,
      price: true,
      f: () => {
        const c = player.car;
        const v = Math.round((PRICE[c.model] || 300) * (0.4 + (0.6 * c.hp) / 100) * (c.tuned ? 1.3 : 1));
        exitCar();
        c.remove = true;
        player.money += v;
        obj('revente');
        return `Vendue ${fmt(v)} € cash. Elle part en pièces détachées.`;
      },
    },
    {
      l: '🔧 Réparation carrosserie',
      d: 'Remise à neuf, plus de fumée.',
      p: 100,
      car: true,
      f: () => {
        player.car.hp = 100;
        player.car.burning = 0;
      },
    },
    {
      l: '🏎️ Kit tuning (aileron + néons)',
      d: '+15 % de vitesse. La classe à Dallas.',
      p: 400,
      car: true,
      f: () => {
        const c = player.car;
        if (c.tuned) return '!Elle est déjà tunée à mort.';
        c.tuned = true;
        c.m = Object.assign({}, c.m, { max: c.m.max * 1.15, acc: c.m.acc * 1.15, spoiler: true });
      },
    },
  ],
  grec: [
    {
      l: '🥙 Grec-frites sauce blanche',
      d: '+60 PV.',
      p: 7,
      f: () => {
        heal(60);
        obj('grec');
      },
    },
    {
      l: '🌶️ Supplément sauce samouraï',
      d: '+10 PV, la bouche en feu.',
      p: 0.5,
      f: () => {
        heal(10);
      },
    },
    {
      l: '🥤 Canette',
      d: '+15 PV.',
      p: 2,
      f: () => {
        heal(15);
      },
    },
    {
      l: '🛵 Livrer une commande',
      d: "Amène le sandwich au client avant la fin du chrono. Plus c'est loin, plus ça paie.",
      p: 0,
      job: true,
      f: () => {
        if (S.job) return "!T'as déjà une livraison en cours.";
        startJob();
        return 'Commande en main ! Suis le GPS. 🛵';
      },
    },
  ],
  hopital: [
    {
      l: '🩺 Consultation complète',
      d: 'Soins à 100 %. 25 € remboursés à 70 % par la Sécu.',
      p: 7.5,
      f: () => {
        player.hp = 100;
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
const shopEl = document.getElementById('shop'),
  slist = document.getElementById('slist'),
  smsg = document.getElementById('smsg');
/** Arme déjà possédée : on ne la revend pas (les munitions s'achètent à part). */
const isOwned = (it) => !!it.own && !!player.owned[it.own];
function openShop(sh) {
  S.shop = sh;
  mouse.down = false;
  renderShop();
  shopEl.classList.remove('hidden');
}
function renderShop() {
  const sh = S.shop;
  document.getElementById('sname').textContent = sh.name;
  document.getElementById('smoney').textContent = fmt(player.money) + ' €';
  document.getElementById('sdesc').textContent =
    SHOPDESC[sh.kind] + (sh.kind === 'garage' && !player.car ? ' (Reviens en voiture, champion.)' : '');
  slist.innerHTML = '';
  ITEMS[sh.kind].forEach((it, i) => {
    const b = document.createElement('button');
    b.className = 'item';
    const owned = isOwned(it);
    b.disabled = owned || player.money < it.p || (it.car && !player.car);
    const k = document.createElement('span');
    k.className = 'k';
    k.textContent = i + 1;
    const l = document.createElement('span');
    l.textContent = it.l;
    const sm = document.createElement('small');
    sm.textContent = it.d;
    l.appendChild(sm);
    const p = document.createElement('span');
    p.className = 'p';
    p.textContent = owned
      ? 'Déjà possédé'
      : it.price
        ? player.car
          ? '+' +
            fmt(
              Math.round(
                (PRICE[player.car.model] || 300) *
                  (0.4 + (0.6 * player.car.hp) / 100) *
                  (player.car.tuned ? 1.3 : 1),
              ),
            ) +
            ' €'
          : '—'
        : it.job
          ? S.job
            ? 'en cours'
            : '+ pourboire'
          : fmt(it.p) + ' €';
    b.append(k, l, p);
    b.onclick = () => buy(i);
    slist.appendChild(b);
  });
}
function buy(i) {
  const it = ITEMS[S.shop.kind][i];
  if (!it) return;
  if (isOwned(it)) {
    smsg.textContent = "Tu l'as déjà. Les munitions sont juste en dessous.";
    return;
  }
  if (it.car && !player.car) {
    smsg.textContent = 'Viens avec une voiture, champion.';
    return;
  }
  if (player.money < it.p) {
    smsg.textContent = "T'as pas les sous, mon grand.";
    return;
  }
  const r = it.f();
  if (typeof r === 'string' && r[0] === '!') {
    smsg.textContent = r.slice(1);
    return;
  }
  player.money -= it.p;
  sfxCoin();
  renderShop();
  smsg.textContent = r || pick(['Merci, bonne journée !', 'Et avec ceci ?', 'À la prochaine !']);
}
function startJob() {
  const P = pp();
  for (let t = 0; t < 60; t++) {
    const b = blocks[ri(0, NB - 1)][ri(0, NB - 1)],
      q = perimPos(b.pr, rand(0, b.pr.P)),
      d = hyp(q[0] - P.x, q[1] - P.y);
    if (d < 700) continue;
    S.job = {
      x: q[0],
      y: q[1],
      t: Math.round(d / 2.6 + 900),
      reward: Math.round(40 + d * 0.12),
      name: b.name,
    };
    return;
  }
}
function updJob(dt) {
  const j = S.job;
  if (!j || S.over) return;
  j.t -= dt;
  const P = pp();
  if (hyp(j.x - P.x, j.y - P.y) < 40) {
    const bonus = Math.round(j.t / 60) * 2;
    player.money += j.reward + bonus;
    popText(j.x, j.y - 16, `+${j.reward + bonus} €`, '#7fe08a', 22);
    toast(`🛵 Livré à ${j.name} ! ${j.reward} € + ${bonus} € de pourboire`);
    sfxCoin();
    obj('livraison');
    S.job = null;
    S.jobs = (S.jobs || 0) + 1;
  } else if (j.t <= 0) {
    toast('🥶 Trop tard, le grec est froid. Client furieux, pas de paie.');
    S.job = null;
  }
}
function closeShop() {
  S.shop = null;
  shopEl.classList.add('hidden');
  smsg.textContent = '';
}
document.getElementById('sclose').onclick = closeShop;

export { JOKES, NEWS, buy, closeShop, openShop, updJob };
