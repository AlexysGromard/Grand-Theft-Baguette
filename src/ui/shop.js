// Boutiques : l'interface (le catalogue et les achats sont dans systems/shops.js).
import { sfxBeep } from '../audio/audio.js';
import { JOKES, NEWS } from '../audio/radioScript.js';
import { on } from '../core/events.js';
import { padText } from '../core/pad.js';
import { S, player, releaseInput } from '../core/state.js';
import { fmt, pick, ri } from '../core/utils.js';
import { WDEF } from '../entities/player.js';
import { MODELS } from '../entities/vehicles.js';
import { act } from '../game/act.js';
import { saveGame } from '../game/save.js';
import { toast } from '../game/objectives.js';
import { nextLevy } from '../game/taxes.js';
import { isOnline, requestBuy } from '../net/client.js';
import { tvaRate } from '../systems/fisc.js';
import { cashOnly, spendable } from '../systems/payment.js';
import { closedWhy, costOf, isOwned, purchase, resale, shopItems } from '../systems/shops.js';
import { KMH } from '../world/layout.js';
import { openBank } from './bank.js';
import { openMetro } from './bigmap.js';
import { openCasino } from './casino.js';
import { openGuide } from './guide.js';

/* boutiques UI */
const SHOPDESC = {
  boulangerie: 'Ça sent bon le pain chaud. La boulangère te juge un peu.',
  tabac: 'Loto, jeux à gratter et commérages au comptoir.',
  armurerie: 'Le vendeur ne pose pas de questions. Toi non plus.',
  garage: "Le garagiste s'essuie les mains : « Alors, qu'est-ce qu'on lui fait ? »",
  grec: 'Salade, tomate, oignon ? Évidemment.',
  hopital: "Temps d'attente aux urgences : 6 h. Mais pour toi, c'est rapide.",
  concession: 'Moquette épaisse, café offert. Le vendeur a déjà repéré ton survêtement.',
  cafe: 'Le patron essuie un verre. Les habitués refont le monde au comptoir.',
  guinguette: "Nappes à carreaux, accordéon fatigué, vue sur Seine. On ne voit pas passer l'après-midi.",
  pharmacie: 'La croix verte clignote. La pharmacienne a vu pire que toi.',
  autoecole: 'Affiche « 98 % de réussite ». Personne ne sait sur combien.',
  fripes: 'Ça sent la naphtaline. Lulu a un œil pour les tenues discrètes.',
  immo: "Vitrine pleine d'annonces. « Charmant 9 m² sous les toits, coup de cœur. »",
  interim: 'Des offres partout. « Chauffeur, discrétion exigée. » « Convoyeur, pas de questions. »',
  fromagerie: 'Ça sent fort. Très fort. Le fromager ne sent plus rien depuis 1987.',
  prefecture: 'Guichet 12 fermé, guichet 3 en pause, guichet 7 « bientôt ». Ambiance.',
  caviste: 'Le caviste te regarde par-dessus ses lunettes : « On est sur quel budget ? »',
  velib: 'Une borne, des vélos bleus, et un écran qui affiche « Hors service » depuis 2019.',
  impots: () => {
    const f = player.fisc;
    return `Ticket n°${ri(300, 999)}, on appelle le 12. Prochain prélèvement dans ${Math.ceil(nextLevy(player))} min. Revenus à déclarer : ${fmt(f.income)} €.${f.debt ? ` Dette : ${fmt(f.debt)} €.` : ''}`;
  },
  offshore: () =>
    `Moquette épaisse, pas de plaque sur la porte. Ton compte aux Caïmans : ${fmt(player.fisc.offshore)} €. ${player.fisc.declared < 1 ? 'Déclaration « optimisée » en cours.' : ''}`,
  metro: 'Odeur de croissant tiède et de pneu chaud. Un accordéoniste attaque « Les Champs-Élysées ».',
  musee: "Gardiens fatigués, alarmes approximatives. La Joconde, c'est tout droit, puis à gauche.",
  // chez soi (systems/homes.js)
  lit: 'Draps propres, oreiller moelleux. Le monde peut bien attendre.',
  frigo: 'La lumière du frigo éclaire trois trucs et un pot de moutarde.',
  tele: 'La télécommande est dans le canapé. Comme toujours.',
  armoire: 'Tes tenues, pliées (plus ou moins). Celles de la friperie arrivent ici.',
  coffre: () =>
    `Un coffre scellé au mur. Dedans : ${fmt(player.safe)} €. Mourir ne le vide pas, les flics ne le trouvent pas.`,
};
const shopEl = document.getElementById('shop'),
  stabs = document.getElementById('stabs'),
  slist = document.getElementById('slist'),
  smsg = document.getElementById('smsg');
function openShop(sh) {
  const closed = closedWhy(sh.kind);
  if (closed) return toast(closed);
  if (sh.kind === 'fripes' && S.event?.id === 'soldes' && !S.event.queued) {
    S.event.queued = true;
    toast('🏷️ Premier jour des soldes : une heure de file, des coudes et un pull à 70 %.');
  }
  if (sh.kind === 'casino' || sh.kind === 'bonneteau') return openCasino(sh);
  if (sh.kind === 'banque') return openBank(sh);
  if (sh.kind === 'metro') return openMetro(sh);
  if (sh.kind === 'services') return openGuide(sh);
  S.shop = sh;
  S.shopTab = null;
  releaseInput();
  renderShop();
  shopEl.classList.remove('hidden');
}
const iconOf = (m) =>
  m.body === 'bus'
    ? '🚌'
    : m.cat === 'lourd'
      ? '🚛'
      : m.cat === 'util'
        ? '🚐'
        : m.moto
          ? '🏍️'
          : m.scooter
            ? '🛵'
            : m.tier >= 3
              ? '🏎️'
              : '🚗';
const bar = (v) => Math.max(0.06, Math.min(1, v));
/** Barres de caractéristiques, relatives au meilleur véhicule du jeu. */
function carStats(m) {
  const best = (k) => Math.max(...Object.values(MODELS).map((o) => o[k]));
  return [
    ['Vitesse', bar(m.max / best('max')), Math.round(m.max * KMH) + ' km/h'],
    ['Accélération', bar(m.acc / best('acc'))],
    ['Tenue', bar(m.grip / best('grip'))],
    ['Maniabilité', bar(m.turn / best('turn'))],
    ['Poids', bar(m.mass / best('mass')), String(m.mass).replace('.', ',') + ' t'],
  ];
}
function weaponStats(w) {
  const d = WDEF[w],
    power =
      d.boom || d.toss === 'grenade' || d.toss === 'mortier'
        ? 1
        : (d.melee || d.dmg * (d.n || 1) || 45) / 130,
    reach = d.melee ? d.reach / 400 : d.toss ? d.range / 600 : (d.sp * (d.life || 45)) / 1200;
  return [
    ['Dégâts', bar(power)],
    ['Cadence', bar(60 / d.cd / 12)],
    ['Portée', bar(reach)],
  ];
}
/** Articles du rayon courant, chacun avec sa place `at` dans la liste complète (celle que juge le serveur). */
function shelf() {
  const all = shopItems(player, S.shop.kind).map((it, at) => ({ it, at })),
    tabs = [...new Set(all.map((e) => e.it.tab).filter(Boolean))],
    tab = tabs.includes(S.shopTab) ? S.shopTab : tabs[0];
  return { tabs, tab, list: tab ? all.filter((e) => e.it.tab === tab) : all };
}
/** Flèches ou Tab : rayon suivant ou précédent. */
function shopTab(d) {
  const { tabs, tab } = shelf();
  if (tabs.length < 2) return;
  S.shopTab = tabs[(tabs.indexOf(tab) + d + tabs.length) % tabs.length];
  smsg.textContent = '';
  renderShop();
}
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
function priceText(it, owned) {
  if (owned) {
    const w = it.own;
    return w && WDEF[w] && !WDEF[w].melee
      ? `✔ ${player.ammo[w]} ${WDEF[w].unit}`
      : it.look
        ? '✔ Sur toi'
        : '✔ Possédé';
  }
  if (it.gain) return '+' + fmt(it.gain) + ' €';
  if (it.price) {
    const v = player.car ? resale(player.car, player) : 0;
    return v ? '+' + fmt(v) + ' €' : '-';
  }
  if (it.job && player.job) return 'en cours';
  if (it.job && !it.p) return it.job;
  if (S.shop.home) return ''; // chez soi, rien ne se paie
  return it.p ? fmt(costOf(it, S.shop.kind).ttc) + ' €' : 'Gratuit';
}
/** Ligne de taxes sous un article (vide si rien n'est taxé). */
function taxLine(it) {
  const c = costOf(it, S.shop.kind);
  if (!it.p || (!c.tva && !c.extra)) return '';
  const what = S.shop.kind === 'immo' ? 'frais de notaire' : 'TVA';
  return `HT ${fmt(c.ht)} € + ${what} ${fmt(tvaRate(S.shop.kind) * 100)} %${c.extra ? ` + malus écolo ${fmt(c.extra)} €` : ''}`;
}
function statsOf(it, kind) {
  if (it.ownCar) return carStats(MODELS[it.ownCar]);
  return kind === 'armurerie' && it.own && WDEF[it.own] ? weaponStats(it.own) : null;
}
/** Liquide, et compte courant en petit : il paie aussi, sauf là où l'on ne prend que le liquide. */
function showMoney() {
  const m = document.getElementById('smoney');
  m.replaceChildren(
    fmt(player.money) + ' €',
    el(
      'small',
      null,
      `🏦 ${fmt(player.bank)} €${S.shop && cashOnly(S.shop.kind) ? ' (liquide seulement ici)' : ''}`,
    ),
  );
}
function renderShop() {
  shown = shownState();
  const sh = S.shop,
    { tabs, tab, list } = shelf();
  document.getElementById('sname').textContent = sh.name;
  showMoney();
  document.getElementById('sdesc').textContent =
    (typeof SHOPDESC[sh.kind] === 'function' ? SHOPDESC[sh.kind]() : SHOPDESC[sh.kind] || '') +
    (sh.kind === 'garage' && !player.car ? ' (Reviens en voiture, champion.)' : '');
  stabs.replaceChildren(
    ...tabs.map((t) => {
      const b = el('button', 'tab' + (t === tab ? ' on' : ''), t);
      b.onclick = () => {
        S.shopTab = t;
        renderShop();
      };
      return b;
    }),
  );
  stabs.classList.toggle('hidden', tabs.length < 2);
  slist.replaceChildren(
    ...list.map(({ it }, i) => {
      const owned = isOwned(it, player),
        poor = !owned && spendable(player, sh.kind) < costOf(it, sh.kind).ttc,
        b = el('button', 'item' + (owned ? ' owned' : '') + (poor ? ' poor' : ''));
      b.disabled = owned || poor || (it.car && !player.car);
      const m = it.ownCar && MODELS[it.ownCar];
      // icône : modèle de voiture, ou premier mot du libellé quand c'est un emoji
      const [first, ...rest] = it.l.split(' '),
        hasEmoji = !m && !/[\p{L}\p{N}]/u.test(first),
        top = el('div', 'top');
      top.append(
        el('span', 'ic', m ? iconOf(m) : hasEmoji ? first : '🛒'),
        el('span', 'k', i < 9 ? String(i + 1) : ''),
      );
      b.append(top, el('span', 'nm', hasEmoji ? rest.join(' ') : it.l), el('small', null, it.d));
      const tl = taxLine(it);
      if (tl) b.append(el('small', 'tx', tl));
      const stats = statsOf(it, sh.kind);
      if (stats) {
        const st = el('div', 'stats');
        for (const [label, v, txt] of stats) {
          const row = el('div', 'stat'),
            track = el('span', 'bar'),
            fill = el('i');
          fill.style.width = Math.round(v * 100) + '%';
          track.append(fill);
          row.append(el('span', null, label), track, el('span', 'sv', txt || ''));
          st.append(row);
        }
        b.append(st);
      }
      b.append(el('span', 'p', priceText(it, owned)));
      b.onclick = () => buy(i);
      return b;
    }),
  );
}
const SAY = { news: () => '« ' + pick(NEWS) + ' »', joke: () => pick(JOKES) };
const THANKS = ['Merci, bonne journée !', 'Et avec ceci ?', 'À la prochaine !'];

/** Réponse du vendeur à un achat (fait ici en solo, par le serveur en ligne). */
function answer(r) {
  if (!S.shop) return;
  const msg = r.msg || (r.say && SAY[r.say] ? SAY[r.say]() : r.ok ? pick(THANKS) : '');
  if (r.ok && r.leave) {
    closeShop();
    toast(msg);
    return;
  }
  if (r.ok) renderShop();
  smsg.textContent = padText(msg);
}
/** Achat de l'article `i` du rayon affiché. */
function buy(i) {
  const e = S.shop && shelf().list[i];
  if (!e) return;
  if (e.it.guide) {
    const sh = S.shop;
    closeShop();
    openGuide(sh, e.it.guide);
    return;
  }
  // en ligne, l'argent est tenu par le serveur : il fait l'achat et répond (voir net/client.js)
  if (isOnline()) requestBuy(e.at, e.it.l);
  else {
    answer(purchase(player, S.shop, e.at, e.it.l));
    saveGame(); // voir game/act.js : un ticket à gratter perdant ne se rejoue pas
  }
}
on('shopAnswer', answer);
// ce que la boutique affiche du joueur : si rien n'a changé, on ne recrée pas les boutons (le survol clignoterait)
const shownState = () =>
  JSON.stringify([
    player.money,
    player.bank,
    player.car && resale(player.car, player),
    !!player.job,
    player.owned,
    player.ammo,
    player.cars,
    player.homes,
    player.look,
    player.permis,
    player.looks,
    player.safe,
    { ...player.fisc, t: 0 },
    player.drunk.alc > 0,
  ]);
let shown = '';
// argent, voiture ou livraison changés par le serveur (à chaque instantané) : la boutique ouverte suit
on('personal', () => {
  if (S.shop && shownState() !== shown) renderShop();
});
function closeShop() {
  S.shop = null;
  shopEl.classList.add('hidden');
  smsg.textContent = '';
}
document.getElementById('sclose').onclick = closeShop;
// secret du tabac : voir l'action « tip » dans systems/shops.js
document.getElementById('sdesc').onclick = async () => {
  if (S.shop?.kind !== 'tabac' || !(await act('tip'))) return;
  showMoney();
  sfxBeep(2600 + Math.random() * 500, 0.015, 'sine', 0.015);
};

export { buy, closeShop, openShop, shopTab };
