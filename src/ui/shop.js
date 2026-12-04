// Boutiques : l'interface (le catalogue et les achats sont dans systems/shops.js).
import { JOKES, NEWS } from '../audio/radioScript.js';
import { on } from '../core/events.js';
import { S, player, releaseInput } from '../core/state.js';
import { fmt, pick } from '../core/utils.js';
import { isOnline, requestBuy } from '../net/client.js';
import { ITEMS, carValue, isOwned, purchase } from '../systems/shops.js';

/* boutiques UI */
const SHOPDESC = {
  boulangerie: 'Ça sent bon le pain chaud. La boulangère te juge un peu.',
  tabac: 'Loto, jeux à gratter et commérages au comptoir.',
  armurerie: 'Le vendeur ne pose pas de questions. Toi non plus.',
  garage: "Le garagiste s'essuie les mains : « Alors, qu'est-ce qu'on lui fait ? »",
  grec: 'Salade, tomate, oignon ? Évidemment.',
  hopital: "Temps d'attente aux urgences : 6 h. Mais pour toi, c'est rapide.",
};
const shopEl = document.getElementById('shop'),
  slist = document.getElementById('slist'),
  smsg = document.getElementById('smsg');
function openShop(sh) {
  S.shop = sh;
  releaseInput();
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
    const owned = isOwned(it, player);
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
          ? '+' + fmt(carValue(player.car)) + ' €'
          : '—'
        : it.job
          ? player.job
            ? 'en cours'
            : '+ pourboire'
          : fmt(it.p) + ' €';
    b.append(k, l, p);
    b.onclick = () => buy(i);
    slist.appendChild(b);
  });
}
const SAY = { news: () => '« ' + pick(NEWS) + ' »', joke: () => pick(JOKES) };
const THANKS = ['Merci, bonne journée !', 'Et avec ceci ?', 'À la prochaine !'];

/** Réponse du vendeur à un achat (fait ici en solo, par le serveur en ligne). */
function answer(r) {
  if (!S.shop) return;
  if (r.ok) renderShop();
  smsg.textContent = r.msg || (r.say && SAY[r.say] ? SAY[r.say]() : r.ok ? pick(THANKS) : '');
}
function buy(i) {
  if (!S.shop || !ITEMS[S.shop.kind][i]) return;
  // en ligne, l'argent est tenu par le serveur : il fait l'achat et répond (voir net/client.js)
  if (isOnline()) requestBuy(i);
  else answer(purchase(player, S.shop, i));
}
on('shopAnswer', answer);
// argent, voiture ou livraison changés par le serveur : la boutique ouverte suit
on('personal', () => S.shop && renderShop());
function closeShop() {
  S.shop = null;
  shopEl.classList.add('hidden');
  smsg.textContent = '';
}
document.getElementById('sclose').onclick = closeShop;

export { buy, closeShop, openShop };
