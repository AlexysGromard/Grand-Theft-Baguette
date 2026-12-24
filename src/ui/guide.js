// Guide du jeu : tout ce qui se calcule (impôts, banque, boulots, événements), écrit à partir des vraies
// constantes du code pour ne jamais mentir. S'ouvre depuis la pause ou à la Maison France Services.
import { on } from '../core/events.js';
import { keyName, pad } from '../core/pad.js';
import { S, mouse } from '../core/state.js';
import { settings } from '../core/settings.js';
import { fmt } from '../core/utils.js';
import { BAREME, COTIS, FLAT_TAX, MALUS_CAP, TVA } from '../systems/fisc.js';
import { AV, BOND, LOAN } from '../systems/finance.js';
import { FEE, LDDS_CAP, LIVRET_CAP, LIVRET_RATE } from '../systems/market.js';
import { EVENTS } from '../systems/events.js';
import { RACE_KMH, RACE_LIMIT } from '../systems/jobPay.js';
import { LINES } from '../world/metro.js';
import { RACE_STAKE, RACE_WIN } from '../systems/jobs.js';

const $ = (id) => document.getElementById(id);
const root = $('guide'),
  tabsEl = $('gtabs'),
  body = $('gbody');
const pc = (v) => (v * 100).toFixed(v * 100 < 10 && (v * 100) % 1 ? 1 : 0).replace('.', ',') + ' %';
const eur = (v) => fmt(v) + ' €';
const table = (head, rows) =>
  `<table><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr>${rows
    .map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`)
    .join('')}</table>`;
const SHOP_NAME = {
  boulangerie: 'Boulangerie, fromagerie, musée',
  grec: 'Grec, café, guinguette, Vélib, métro',
  pharmacie: 'Pharmacie',
  immo: 'Agence immobilière (frais de notaire)',
};

const SECTIONS = {
  impots: [
    '🧾 Impôts',
    () => {
      let low = 0;
      const tranches = BAREME.map(([top, r]) => {
        const row = [top === Infinity ? `au-delà de ${eur(low)}` : `de ${eur(low)} à ${eur(top)}`, pc(r)];
        low = top;
        return row;
      });
      const tva = [['Tout le reste', pc(0.2)]].concat(
        Object.entries(SHOP_NAME).map(([k, n]) => [n, pc(TVA[k])]),
        [['Hôpital, préfecture, impôts, agence de boulots', pc(0)]],
      );
      return `
<p>L'avis d'imposition tombe toutes les <b>${settings.taxEvery} min</b> (réglage « Impôts prélevés » dans la pause).
Il est prélevé sur le compte courant, puis sur le liquide, puis sur les livrets. Ce qui manque devient une <b>dette majorée de 10 %</b>,
à régler au centre des impôts avant la période suivante (sinon elle grossit encore).</p>
<h3>Ce que contient l'avis</h3>
<ul>
<li><b>Impôt sur le revenu</b>, progressif, sur les revenus nets déclarés de la période (paies des boulots déclarés, loyers) :</li>
</ul>
${table(['Tranche', 'Taux'], tranches)}
<ul>
<li><b>Flat tax de ${pc(FLAT_TAX)}</b> sur le compte-titres : plus-values réalisées en vendant des actions ou des OAT, et coupons d'OAT.
Les moins-values de la période s'imputent dessus ; ce qui reste négatif est perdu (ici, pas de report).</li>
<li><b>Taxe foncière</b> : 1 % de la valeur de chaque logement possédé.</li>
<li><b>Taxe d'habitation</b> : seulement sur les résidences secondaires (tout sauf le logement le moins cher), 0,5 % de la valeur, majorée de 60 % en zone tendue.</li>
<li><b>IFI</b> : 1 % de la part de ton immobilier au-delà de 1,3 M€.</li>
</ul>
<h3>Ce qui est prélevé tout de suite</h3>
<ul>
<li><b>URSSAF</b> : ${pc(COTIS)} de cotisations sur chaque paie déclarée. Le net seul est imposable. La course de rue et les braquages sont payés au noir.</li>
<li><b>TVA</b> sur chaque achat, affichée sous chaque article :</li>
</ul>
${table(['Boutique', 'Taux'], tva)}
<ul>
<li><b>Malus écologique</b> sur les voitures neuves sportives et au-delà (rien pour les électriques), plafonné à ${eur(MALUS_CAP)}.</li>
<li><b>Assurance vie</b> : l'impôt sur les gains est retenu au rachat (voir Banque).</li>
</ul>
<h3>Niches et évasion</h3>
<ul>
<li>Don aux Restos du Coeur (centre des impôts) : 75 % du don en réduction d'impôt.</li>
<li>Le cabinet de conseil de Neuilly propose un compte aux Caïmans, une déclaration « optimisée » à 30 % et du Girardin.
Chaque avis peut déclencher un <b>contrôle fiscal</b> : plus le compte caché est gros et la déclaration fausse, plus le risque monte.
Sanction : la moitié du compte saisie et l'impôt éludé majoré de 80 %.</li>
<li>Livret A, LDDS et gains au casino ne sont pas imposés.</li>
</ul>`;
    },
  ],
  banque: [
    '🏦 Banque',
    () => `
<p>Dans le jeu, <b>un an dure 12 minutes</b> : tous les taux sont annuels et tombent au prorata.</p>
<h3>Livrets</h3>
<p>Livret A (plafond ${eur(LIVRET_CAP)}) et LDDS (plafond ${eur(LDDS_CAP)}) : ${pc(LIVRET_RATE)} par an, intérêts chaque minute, ni risque ni impôt.</p>
<h3>Bourse (compte-titres)</h3>
<p>Courtage de ${pc(FEE)} par ordre, 1 € minimum. Le <b>PRU</b> (prix de revient unitaire) est ce que tu as payé en moyenne par action, frais compris :
« Mon portefeuille » montre pour chaque ligne le gain ou la perte par rapport au PRU. Rien n'est imposé tant que tu ne vends pas ;
à la vente, la plus-value réalisée part dans le bilan de la période, taxé à ${pc(FLAT_TAX)} à l'avis suivant.</p>
<h3>Obligations (OAT)</h3>
<p>Tu prêtes 1 000 € à l'État au taux du jour, pour ${BOND.life} min. Un coupon tombe toutes les ${BOND.every} min, puis le nominal est remboursé.
Le taux directeur bouge en permanence : si les taux montent après ton achat, ton OAT vaut moins à la revente (et plus s'ils baissent).
Coupons et plus-values : flat tax à l'avis.</p>
<h3>Assurance vie</h3>
<p>Frais d'entrée ${pc(AV.entry)} sur chaque versement, frais de gestion ${pc(AV.fee)} par an prélevés toutes les ${AV.every} min.
Trois profils : ${AV.profiles.map((p) => `<b>${p.name}</b> (${p.note})`).join(', ')}. Le fonds euros rapporte ${pc(AV.euro)} par an, garanti ;
la part en Bourse suit la moyenne du marché. Au rachat, seule la part de gains est imposée : ${pc(FLAT_TAX)} avant 8 ans de contrat (${AV.old} min),
${pc(AV.oldTax)} après, avec ${eur(AV.allowance)} de gains exonérés.</p>
<h3>Crédit</h3>
<p>Taux = taux directeur + ${pc(LOAN.spread)}, fixé à la signature. Durée : ${LOAN.terms.join(', ')} échéances, prélevées à chaque avis d'imposition.
Au plus ${eur(LOAN.max)} de crédits en cours. Impayé : ajouté au capital avec 10 % de pénalité, et fichage à la Banque de France (plus de nouveau crédit).
Remboursement anticipé possible, avec ${pc(LOAN.early)} d'indemnité.</p>`,
  ],
  boulots: [
    '💼 Boulots',
    () => `
<p>Les boulots se prennent à l'agence « Pôle Boulot ». Sauf mention contraire, ils sont déclarés : URSSAF ${pc(COTIS)}, puis impôt sur le revenu à l'avis.
Ceux qui demandent un véhicule te mettent au volant du tien s'il est garé tout près, sinon du plus cher que tu possèdes, sinon d'un véhicule de l'agence.</p>
${table(
  ['Boulot', 'Paie'],
  [
    ['🛵 Livraison du grec', 'selon la distance, plus un pourboire selon le temps restant'],
    ['📦 Coursier', 'selon la distance, plus si fragile ; un colis cassé ne paie rien'],
    ['🚕 VTC', 'selon la distance et les étoiles (chaque choc en coûte)'],
    ['🚚 Déménageur', "réduite par chaque bosse sur l'utilitaire"],
    ['🚲 Livreur à vélo', 'selon la distance, plus un pourboire'],
    ['🗳️ Tracts, 🎬 figurant', 'fixe'],
    ['🏎️ Convoyage', "selon le prix et l'état de la voiture livrée"],
    [
      '🏁 Course de rue (au noir)',
      `mise ${eur(RACE_STAKE)}. Référence : le parcours à ${RACE_KMH} km/h de moyenne. ${eur(RACE_WIN)} au temps de référence, jusqu'au double en avance, 40 % au pire ; au-delà de ${RACE_LIMIT.toString().replace('.', ',')} fois la référence, mise perdue. Les deux checkpoints suivants sont sur les cartes.`,
    ],
  ],
)}
<p>Événement « Pont de mai » : toutes les paies sont doublées.</p>`,
  ],
  events: [
    '🎲 Événements',
    () =>
      `<p>Un événement toutes les 3 à 6 minutes de jeu, affiché sur la minimap tant qu'il dure.</p>` +
      table(
        ['', 'Événement', 'Durée'],
        EVENTS.map((e) => [e.icon, `<b>${e.name}</b> : ${e.text}`, `${e.min} min`]),
      ),
  ],
  ville: [
    '🚇 Ville',
    () => `
<h3>Métro</h3>
<p>Ticket ${eur(2.5)} (TVA 10 %) pour n'importe quelle station. ${keyName('E', 'b')} devant une bouche de métro ouvre le plan : ${pad.on ? 'choisis' : 'clique sur'} la station voulue.
Lignes : ${LINES.map((l) => `M${l.id} (${l.stops[0]} - ${l.stops.at(-1)})`).join(', ')}.</p>
<h3>Carte</h3>
<p>${pad.on ? `${keyName('', 'select')} maintenu` : 'G'} ouvre le plan. ${pad.on ? keyName('', 'a') : 'Clic'} sur la légende : ne montrer que certains lieux (sur la minimap aussi, accrochés au bord pour indiquer la direction).</p>
<h3>Radars</h3>
<p>Amende de 135 € et 1 à 4 points selon l'excès, 1 500 € et 6 points au-delà de 50 km/h de trop. Le pic de pollution baisse toutes les limites de 20 km/h.</p>
<h3>Calendrier et coutumes</h3>
<p>La partie commence un mercredi. Les boulangeries ferment le lundi ; le dimanche de 17 h à 21 h, tout le monde rentre de week-end et le périph bouchonne.
Au café, rien sans « s'il vous plaît ». Derrière toi au feu, le Parisien klaxonne dans la demi-seconde. Sur les quais bas, un vendeur de bières passe de temps en temps (${keyName('B', 'down')} pour acheter).
En VTC, un client sur quatre paie en liquide (terminal CB « en panne ») : pas de facture, pas d'URSSAF.</p>
<h3>Jour et nuit</h3>
<p>Une journée dure 24 minutes : l'heure est sur la minimap. La nuit, les fenêtres et les réverbères s'allument, et tes phares éclairent la route.</p>`,
  ],
};
const G = { open: false, tab: 'impots', fromShop: false };

function render() {
  tabsEl.replaceChildren(
    ...Object.entries(SECTIONS).map(([k, [label]]) => {
      const b = document.createElement('button');
      b.className = 'tab' + (k === G.tab ? ' on' : '');
      b.textContent = label;
      b.onclick = () => {
        G.tab = k;
        render();
      };
      return b;
    }),
  );
  // contenu généré par le code à partir des constantes du jeu : aucune donnée venue du joueur
  body.innerHTML = SECTIONS[G.tab][1]();
  body.scrollTop = 0;
}
/** Ouvre le guide ; sh : le bâtiment d'où on vient (le jeu reste en pause tant qu'il est ouvert). */
function openGuide(sh, tab) {
  G.open = true;
  G.fromShop = !!sh;
  if (sh) S.shop = sh;
  if (tab) G.tab = tab;
  mouse.down = false;
  render();
  root.classList.remove('hidden');
}
function closeGuide() {
  G.open = false;
  if (G.fromShop) S.shop = null;
  root.classList.add('hidden');
}
const guideOpen = () => G.open;
$('gclose').onclick = closeGuide;
on('padChange', () => {
  if (G.open) render();
});

export { closeGuide, guideOpen, openGuide };
