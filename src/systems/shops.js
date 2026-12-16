// Boutiques : catalogue et achats (pur : partagé par le solo et le serveur). L'interface est dans ui/shop.js.
import { sfxFor } from '../core/sfx.js';
import { S, posOf } from '../core/state.js';
import { fmt, pick, ri, rnd, shade } from '../core/utils.js';
import { WDEF, addWanted, exitCar, heal, nearDoor } from '../entities/player.js';
import { copsNear } from '../entities/peds.js';
import { MODELS, makeCar, tune } from '../entities/vehicles.js';
import { addActions } from '../game/actions.js';
import { AMMO_MAX } from '../game/saveFormat.js';
import { passTime } from '../game/metro.js';
import { obj } from '../game/objectives.js';
import { SHOPS } from '../world/places.js';
import { PLACES, locate } from '../world/homes.js';
import { HOME_SITES } from '../world/homeSites.js';
import { freeCurb } from './curb.js';
import { weekday } from './daynight.js';
import { cure, drink, stageOf } from './drunk.js';
import { priceMult } from './events.js';
import { malus, priceTTC, r2, tvaRate } from './fisc.js';
import { cashOnly, pay, payWay, spendable } from './payment.js';
import { RACE_STAKE, RACE_WIN, startJob } from './jobs.js';
import {
  AREA,
  deposit,
  forgetCar,
  moveIn,
  owns,
  sellHome,
  sellPrice,
  sleep,
  storeNew,
  withdraw,
} from './homes.js';
import { HOMES, LOOKS } from './poi.js';
import { SCRATCH_PRICE, drawScratch } from './scratch.js';

const DRUNK_SAY = [
  '',
  'Tu te sens pompette.',
  'La tête tourne... tu es bourré.',
  'Tu vois double. Ivre mort.',
];
/** Boisson alcoolisée : n verres, les effets viennent petit à petit (systems/drunk.js). */
function booze(pl, n, msg) {
  drink(pl.drunk, n);
  const s = stageOf(pl.drunk.alc);
  return s ? `${msg} ${DRUNK_SAY[s]}` : msg;
}
/** Change de tenue : sans flic en vue, la police perd ta trace (-2 étoiles). */
function wear(pl, k) {
  if (pl.look === k) return '!Tu la portes déjà.';
  pl.look = k;
  if (!pl.looks.includes(k)) pl.looks.push(k); // rangée dans l'armoire de l'appartement
  if (pl.wanted > 0 && !copsNear(posOf(pl), 650)) {
    pl.wanted = Math.max(0, pl.wanted - 2);
    pl.calm = 0;
    return "Méconnaissable ! Les flics cherchent quelqu'un d'autre.";
  }
  return 'Ça te va très bien.';
}
function scratch(pl) {
  const w = drawScratch(rnd());
  if (!w) return 'Perdu ! Retente ta chance... ou pas.';
  pl.money += w;
  return w >= 500
    ? `🎉 JACKPOT : ${fmt(w)} € !`
    : w === SCRATCH_PRICE
      ? 'Remboursé : 5 € !'
      : `Gagné : ${w} € !`;
}
// lot de la fève : en moyenne, une galette rapporte moins qu'elle ne coûte (sinon on les achèterait à la chaîne)
const GALETTE_WIN = 60;
/** Ajoute n munitions de l'arme w, sans dépasser ce que garde la sauvegarde ; renvoie un refus sinon. */
function addAmmo(pl, w, n) {
  if (pl.ammo[w] + n > AMMO_MAX) return '!Ton sac est plein. Tire un peu avant de racheter.';
  pl.ammo[w] += n;
}
/** Une arme et, si elle tire, sa recharge. */
function gun(w, l, d, p, n, ammoL, ammoP) {
  const it = [
    {
      l,
      d,
      p,
      own: w,
      f: (pl, sh) => {
        pl.owned[w] = true;
        if (n) pl.ammo[w] += n;
        pl.weapon = w;
        obj('arme', pl);
        return `Équipé : touche ${WDEF[w].cat}.`;
      },
    },
  ];
  if (ammoL)
    it.push({
      l: ammoL,
      d: 'Recharge.',
      p: ammoP,
      ammoOf: w,
      f: (pl, sh) => {
        if (!pl.owned[w]) return "!Il te faut l'arme d'abord.";
        return addAmmo(pl, w, n);
      },
    });
  return it;
}
// la télé de l'appartement
const TV_NEWS = [
  'Grève surprise à la RATP : les usagers ne voient pas la différence.',
  'Paris : le prix de la baguette dépasse celui du ticket de métro. Les deux sont en grève.',
  "Un pigeon élu conseiller municipal du 11e. « Il a au moins le mérite d'être sur le terrain. »",
  'La tour Eiffel repeinte en beige pour « ne choquer personne ».',
  'Le périph enfin fluide : il était 4 h 12 du matin.',
  'Course-poursuite dans Paris : la police cherche un individu en marinière et béret. Ça laisse du monde.',
];
const TV_INFO = [
  'BREAKING : il pleut. Notre envoyé spécial est sous un parapluie, on y retourne dans 5 minutes.',
  "Un expert en tout explique pourquoi c'est la faute de l'autre. Plateau de 14 personnes.",
  "Bandeau rouge : « ALERTE INFO ». Il s'agit d'un chat coincé dans un arbre. On reste en direct 3 heures.",
  'Débat : faut-il interdire les débats ? Deux heures de cris, aucune conclusion.',
];
const TV_SHOP = [
  'Le couteau qui coupe aussi les chaussures. Pour 19,99 €, ou trois paiements de 19,99 €.',
  "La poêle qui n'attache pas, garantie à vie (la vie de la poêle).",
  "Un appareil pour faire des abdos en dormant. « J'ai perdu 12 kg ! » (photo non contractuelle)",
];
/** Le joueur est chez lui (et pas en visite) : son coffre, sa caisse. */
const ownsHere = (pl) => {
  const L = locate(posOf(pl).x, posOf(pl).y);
  return !!L && L.slot === pl.slot && owns(pl, L.kind);
};
/** Article de l'agence pour le bien `k` (habitable ou à louer). */
function homeItem(k, h) {
  const n = PLACES[k];
  return {
    l: '🏠 ' + h.l,
    d: n
      ? `Habitable : tu peux y vivre, avec ${n} place${n > 1 ? 's' : ''} de parking au sous-sol. Et tu sous-loues une chambre : tes locataires te versent ${fmt(h.rent)} € par minute.`
      : `Bien mis en location : tes locataires te versent ${fmt(h.rent)} € par minute.`,
    p: h.p,
    ownHome: k,
    tab: n ? '🔑 Habitables' : '📈 Investissement',
    f: (pl, sh) => {
      pl.homes.push(k);
      obj('proprio', pl);
      const moved = n ? moveIn(pl, k).length : 0,
        cars = moved ? ` Tes voitures t'attendent au parking (${moved}).` : '';
      return n
        ? `Félicitations, propriétaire ! Les clés t'attendent ${HOME_SITES[k].addr} (🏠 sur la carte).${cars} Ta chambre sous-louée te rapporte ${fmt(h.rent)} € par minute.`
        : `Félicitations, propriétaire ! Déjà en location : ${fmt(h.rent)} € par minute pour toi (${HOMES[k].ic} sur la carte).`;
    },
  };
}
const ITEMS = {
  cafe: [
    {
      l: "🙏 « S'il vous plaît ! »",
      d: 'Le mot magique. Sans lui, le serveur ne te voit pas.',
      p: 0,
      f: (pl, sh) => {
        pl.polite = sh;
        return pick(['« Je vous écoute. »', 'Le serveur daigne tourner la tête. Victoire.']);
      },
    },
    { l: '☕ Petit noir', d: '+10 PV. Serré, au comptoir, debout.', p: 2, f: (pl) => heal(pl, 10) },
    {
      l: '🫒 Apéro en terrasse',
      d: '+20 PV. Rosé, planche de charcuterie, refaire le monde. Deux verres.',
      p: 14,
      f: (pl, sh) => {
        heal(pl, 20);
        return booze(
          pl,
          2,
          'Apéro improvisé : à 19 h, vous avez réglé la dette publique et la réforme des retraites.',
        );
      },
    },
    { l: '🥪 Croque-monsieur', d: '+40 PV. Béchamel comprise.', p: 7, f: (pl) => heal(pl, 40) },
    {
      l: '🍺 Demi pression',
      d: 'Un verre. Pas de quoi tituber... au premier.',
      p: 4,
      f: (pl) => booze(pl, 1, 'Glou glou.'),
    },
    {
      l: '🥃 Pastis',
      d: "Un verre et demi. Ça tape plus qu'on croit.",
      p: 3,
      f: (pl) => booze(pl, 1.5, 'Et un jaune !'),
    },
    {
      l: '🍻 Tournée générale',
      d: "-1 étoile : les habitués jurent qu'ils ne t'ont jamais vu.",
      p: 300,
      f: (pl, sh) => {
        if (!pl.wanted) return '!Personne ne te cherche. Garde tes sous.';
        if (copsNear(posOf(pl), 650)) return '!Pas devant les flics, voyons.';
        pl.wanted--;
        pl.calm = 0;
        return booze(pl, 1, 'Santé ! Les habitués te couvrent.');
      },
    },
  ],
  guinguette: [
    {
      l: '🐟 Friture de la Seine',
      d: '+35 PV. Des éperlans. Pêchés ailleurs, rassure-toi.',
      p: 9,
      f: (pl) => heal(pl, 35),
    },
    {
      l: '🦪 Moules-frites',
      d: '+60 PV. La seule chose qui sort vite de la cuisine.',
      p: 15,
      f: (pl) => heal(pl, 60),
    },
    { l: '🍦 Glace deux boules', d: '+15 PV. La deuxième tombe toujours.', p: 4, f: (pl) => heal(pl, 15) },
    {
      l: '🍷 Ballon de rosé',
      d: 'Un verre, avec un glaçon. Ne dis rien au caviste.',
      p: 5,
      f: (pl) => booze(pl, 1, "Les pieds au bord de l'eau, le monde va mieux."),
    },
    {
      l: '🍹 Pichet de sangria',
      d: 'Trois verres. « Pour partager », dit la carte.',
      p: 14,
      f: (pl) => booze(pl, 3, 'Partagé entre toi et toi.'),
    },
    {
      l: '🪗 Une java avec Ginette',
      d: '+10 PV. Elle mène. Elle a toujours mené.',
      p: 2,
      f: (pl) => {
        heal(pl, 10);
        return pick([
          "Ginette t'a marché sur les pieds. Deux fois.",
          '« Tu danses comme un pied, mais un pied qui a du cœur. »',
        ]);
      },
    },
  ],
  pharmacie: [
    { l: '💊 Doliprane 1000', d: '+25 PV. Le remède à tout.', p: 4, f: (pl) => heal(pl, 25) },
    {
      l: '🩹 Trousse de secours',
      d: 'Tous tes PV. Pansements, compresses et bonne humeur.',
      p: 45,
      f: (pl) => heal(pl, 100),
    },
    {
      l: '💊 Alka-Seltzer',
      d: "Soigne la gueule de bois, ou l'évite si tu le prends avant.",
      p: 6,
      f: (pl, sh) => {
        cure(pl.drunk);
        return 'Pschhh... Ton crâne te dit merci.';
      },
    },
    {
      l: '💊 Dégrisol',
      d: 'Tu dessoûles trois fois plus vite pendant une minute et demie.',
      p: 15,
      f: (pl, sh) => {
        if (!pl.drunk.alc) return '!Tu es sobre comme un chameau.';
        pl.drunk.fast = 90 * 60;
        return 'La pharmacienne te regarde de travers. Ça va passer.';
      },
    },
  ],
  autoecole: [
    {
      l: '🚦 Stage de récupération de points',
      d: '+4 points. Deux jours à regarder des diapos sur les ronds-points.',
      p: 250,
      f: (pl, sh) => {
        if (pl.permis >= 12) return '!Ton permis est déjà plein.';
        pl.permis = Math.min(12, pl.permis + 4);
        return `Permis : ${pl.permis} points.`;
      },
    },
    {
      l: '🪪 Permis tout neuf',
      d: '12 points. Ne pose pas de questions sur le moniteur.',
      p: 1200,
      f: (pl, sh) => {
        if (pl.permis >= 12) return '!Ton permis est déjà plein.';
        pl.permis = 12;
        return 'Permis : 12 points. Tout neuf, ou presque.';
      },
    },
  ],
  // une tenue déjà achetée se remet gratuitement : sans appartement (et son armoire), on la paierait encore
  fripes: (pl) =>
    Object.entries(LOOKS).map(([k, o]) => {
      const mine = pl.looks.includes(k);
      return {
        l: '👕 ' + o.l,
        d: mine
          ? 'Déjà à toi : la vendeuse te la ressort. Sans flic en vue, changer de tenue fait perdre 2 étoiles.'
          : 'Nouvelle tenue. Sans flic en vue, ça fait perdre 2 étoiles.',
        p: mine ? 0 : o.p,
        look: k,
        f: (pl) => wear(pl, k),
      };
    }),
  // habitables d'abord, puis les biens à louer, puis ce qu'on peut revendre
  immo: (pl) => [
    ...Object.entries(HOMES)
      .sort(([a], [b]) => (PLACES[a] ? 0 : 1) - (PLACES[b] ? 0 : 1))
      .map(([k, h]) => homeItem(k, h)),
    ...pl.homes
      .filter((k) => HOMES[k])
      .map((k) => ({
        l: `💰 Revendre : ${HOMES[k].l}`,
        d: PLACES[k]
          ? `Century 22 le reprend (5 % de commission). Les voitures du parking déménagent dans un autre de tes garages, sinon au dépôt.`
          : 'Century 22 le reprend (5 % de commission). Fini les loyers.',
        p: 0,
        gain: sellPrice(k),
        tab: '💰 Revendre',
        f: (pl) => sellHome(pl, k),
      })),
  ],
  impots: (pl) => {
    const f = pl.fisc,
      a = f.last;
    return [
      {
        l: '📊 Ma situation fiscale',
        d: `Revenus à déclarer : ${fmt(f.income)} €. TVA payée : ${fmt(f.tva)} €. URSSAF : ${fmt(f.cotis)} €.`,
        p: 0,
        f: (pl, sh) =>
          `Depuis le début, tu as versé ${fmt(f.paid)} € au Trésor public. Réductions d'impôt en attente : ${fmt(f.credit)} €. Le Livret A et les gains du casino ne sont pas imposables, profites-en.`,
      },
      {
        l: "📄 Mon dernier avis d'imposition",
        d: a
          ? `Total : ${fmt(a.total)} €, tranche à ${Math.round(a.rate * 100)} %.`
          : 'Pas encore reçu. Ça viendra, ça vient toujours.',
        p: 0,
        f: (pl, sh) =>
          a
            ? `Revenus déclarés ${fmt(a.base)} € : impôt sur le revenu ${fmt(a.ir)} € (taux marginal ${Math.round(a.rate * 100)} %), taxe foncière ${fmt(a.fonciere)} €, taxe d'habitation (résidences secondaires, +60 % zone tendue) ${fmt(a.habitation)} €, IFI ${fmt(a.ifi)} €.`
            : 'Rien pour le moment. Profite, ça ne durera pas.',
      },
      {
        l: '💶 Régler ma dette fiscale',
        d: f.debt
          ? 'Majorations comprises. Carte ou liquide, le Trésor ne fait pas le difficile.'
          : 'Tu es à jour. Bravo, citoyen modèle.',
        p: f.debt,
        f: (pl, sh) => {
          if (!f.debt) return '!Rien à payer. Reviens quand tu seras endetté.';
          f.paid = r2(f.paid + f.debt);
          f.debt = 0;
          return "Dette soldée. L'huissier range sa sacoche.";
        },
      },
      {
        l: '🤝 Don aux Restos du Coeur',
        d: "1 000 € donnés, 750 € de réduction sur l'impôt sur le revenu (amendement Coluche).",
        p: 1000,
        f: (pl, sh) => {
          f.credit = r2(f.credit + 750);
          return 'Merci pour eux. Ça se retrouvera sur ton prochain avis.';
        },
      },
      ...(f.declared < 1
        ? [
            {
              l: '😇 Rectifier ma déclaration',
              d: 'Tu déclares tout, spontanément. Pas de majoration, le guichetier verse une larme.',
              p: 0,
              f: (pl, sh) => {
                f.declared = 1;
                return 'Déclaration rectifiée. Le risque de contrôle retombe.';
              },
            },
          ]
        : []),
      {
        l: '📖 Tout comprendre à mes impôts',
        d: 'Le guide complet : barème, TVA, flat tax, taxes locales, niches. Gratuit, sans rendez-vous.',
        p: 0,
        guide: 'impots',
        f: () => {},
      },
      {
        l: '☎️ Appeler le 0 809 401 401',
        d: "Service gratuit + prix de l'appel. Temps d'attente estimé : oui.",
        p: 0,
        f: (pl, sh) =>
          pick([
            "Musique d'attente : Vivaldi, Les Quatre Saisons. Les quatre. En entier.",
            '« Votre appel est important pour nous. » Il est 17 h 01 : fermé.',
            'On te conseille de prendre rendez-vous en ligne. Le site est en maintenance.',
            "Un conseiller décroche : « C'est pas mon service, je vous transfère. » Bip bip bip.",
          ]),
      },
    ];
  },
  offshore: (pl) => {
    const f = pl.fisc;
    return [
      ...[1000, 10000, 100000].map((v) => ({
        l: `🏝️ Virer ${fmt(v)} € aux îles Caïmans`,
        d: 'Commission du cabinet : 5 %. Invisible pour le fisc... tant que personne ne regarde.',
        p: v * 1.05,
        f: (pl, sh) => {
          f.offshore = r2(f.offshore + v);
          return `Virement parti via Chypre, le Luxembourg et un cousin. Solde aux Caïmans : ${fmt(f.offshore)} €.`;
        },
      })),
      {
        l: '🧳 Rapatrier le magot',
        d: `Solde aux Caïmans : ${fmt(f.offshore)} €. Rapatriement : 5 % de commission, en petites coupures.`,
        p: 0,
        f: (pl, sh) => {
          if (!f.offshore) return '!Ton compte offshore est vide. Comme ta conscience ?';
          const back = r2(f.offshore * 0.95);
          f.offshore = 0;
          pl.money = r2(pl.money + back);
          return `${fmt(back)} € en liquide dans une valise. Discret.`;
        },
      },
      f.declared < 1
        ? {
            l: '😇 Arrêter de frauder',
            d: 'Tu déclares à nouveau tous tes revenus.',
            p: 0,
            f: (pl, sh) => {
              f.declared = 1;
              return 'Le cabinet range ton dossier dans « clients perdus ».';
            },
          }
        : {
            l: '🕶️ « Oublier » 70 % de mes revenus',
            d: "Le cabinet remplit ta déclaration. L'impôt fond, le risque de contrôle grimpe. Majoration de 80 % si ça tombe.",
            p: 2000,
            f: (pl, sh) => {
              f.declared = 0.3;
              return 'Ta déclaration est « optimisée ». Ne fais pas de vagues.';
            },
          },
      {
        l: '🌴 Défiscalisation Girardin outre-mer',
        d: "Tu finances une centrale solaire en Guadeloupe : 10 000 € qui donnent 11 000 € de réduction d'impôt. Si le montage tient.",
        p: 10000,
        f: (pl, sh) => {
          if (rnd() < 0.2)
            return 'Le promoteur a disparu avec la centrale. Tu viens de financer ses vacances.';
          f.credit = r2(f.credit + 11000);
          return 'Montage validé ! 11 000 € de réduction sur ton prochain impôt sur le revenu.';
        },
      },
    ];
  },
  interim: [
    {
      l: '🎲 Mission surprise',
      d: 'On te file ce qui tombe : livraison, colis, client VTC ou convoi. Toujours une destination au hasard.',
      p: 0,
      job: '+ €',
      f: (pl, sh) => startJob(pl, 'surprise', sh),
    },
    {
      l: '🗳️ Distribution de tracts',
      d: 'Cinq quartiers, une boîte aux lettres chacun. À pied, ça muscle.',
      p: 0,
      job: '+ 260 €',
      f: (pl, sh) => startJob(pl, 'tracts', sh),
    },
    {
      l: '🎬 Figurant de cinéma',
      d: 'Rejoins le plateau et ne bouge plus pendant 15 s. Le rôle de ta vie.',
      p: 0,
      job: '+ 320 €',
      f: (pl, sh) => startJob(pl, 'figurant', sh),
    },
    {
      l: '🚚 Déménageur',
      d: "L'utilitaire chargé t'attend devant. Chaque bosse abîme le piano, et ta paie.",
      p: 0,
      job: '+ course',
      leave: true,
      f: (pl, sh) => startJob(pl, 'demenagement', sh),
    },
    {
      l: '🚲 Livreur à vélo',
      d: "Un Vélib' t'attend devant. Pédale vite, le client note.",
      p: 0,
      job: '+ course',
      leave: true,
      f: (pl, sh) => startJob(pl, 'ubereats', sh),
    },
    {
      l: '📦 Coursier',
      d: "Un colis à récupérer, un client à l'autre bout de la ville. Les colis fragiles paient plus, si tu freines.",
      p: 0,
      job: '+ course',
      f: (pl, sh) => startJob(pl, 'colis', sh),
    },
    {
      l: '🚕 Course VTC',
      d: "Va chercher un client et dépose-le. Pas de voiture ? La tienne (ou celle de l'agence) t'attend devant.",
      p: 0,
      job: '+ course',
      leave: true,
      f: (pl, sh) => startJob(pl, 'vtc', sh),
    },
    {
      l: '🏎️ Convoyage sur commande',
      d: "Un « collectionneur » veut une voiture de luxe précise. Trouve-la, livre-la aux docks sans l'abîmer.",
      p: 0,
      job: '+ commission',
      f: (pl, sh) => startJob(pl, 'convoi', sh),
    },
    {
      l: '🏁 Course de rue',
      d: `Mise ${RACE_STAKE} €. 5 carrefours, les deux prochains affichés. ${fmt(RACE_WIN)} € au temps de référence (80 km/h de moyenne), jusqu'au double si tu vas plus vite, moins si tu traînes.`,
      p: RACE_STAKE,
      job: true,
      leave: true,
      f: (pl, sh) => startJob(pl, 'course', sh),
    },
    {
      l: '💰 Braquage de fourgon blindé',
      d: 'Un fourgon roule en ville. Arrête-le, les sacs de billets tombent. 4 étoiles garanties.',
      p: 0,
      job: '4 ⭐ + 💰',
      f: (pl, sh) => startJob(pl, 'fourgon', sh),
    },
  ],
  fromagerie: [
    { l: '🧀 Camembert de Normandie', d: '+30 PV. Au lait cru, sinon rien.', p: 4, f: (pl) => heal(pl, 30) },
    {
      l: '🧀 Maroilles bien fait',
      d: "+50 PV. Les gens s'écartent dans le métro.",
      p: 6,
      f: (pl, sh) => {
        heal(pl, 50);
        return 'Ça pique les yeux. Ça te va bien.';
      },
    },
    {
      l: '🍽️ Plateau de 12 fromages',
      d: "Tous tes PV et +25 d'armure : l'odeur éloigne les balles.",
      p: 40,
      f: (pl, sh) => {
        heal(pl, 100);
        pl.armor = Math.min(100, pl.armor + 25);
        return 'Tu dégages une aura. Littéralement.';
      },
    },
  ],
  prefecture: [
    {
      l: "🪪 Refaire sa carte d'identité",
      d: 'Pièces à fournir : justificatif de domicile de moins de 3 mois. Et le reste.',
      p: 0,
      f: (pl, sh) => {
        pl.prefTries = (pl.prefTries || 0) + 1;
        if (pl.prefTries === 1) return '!Il manque un justificatif de domicile de moins de 3 mois.';
        if (pl.prefTries === 2)
          return '!Celui-ci date de 3 mois et 2 jours. Revenez avec un justificatif de moins de 3 mois.';
        pl.prefTries = 0;
        return 'Dossier complet ! Retrait dans 4 mois, sur rendez-vous. La photo est ratée.';
      },
    },
    {
      l: '🎟️ Prendre un ticket',
      d: "Pour patienter dans la joie et l'allégresse.",
      p: 0,
      f: (pl) => `Ticket n°${ri(400, 999)}. On appelle le n°12. Bon courage.`,
    },
    {
      l: '📋 Contester une amende',
      d: 'Un recours contre ta dernière amende. Une chance sur trois que ça passe.',
      p: 20,
      f: (pl, sh) => {
        const fine = pl.fine || 0;
        if (!fine) return "!Aucune amende à contester. Le guichetier te regarde d'un drôle d'air.";
        pl.fine = 0; // un seul recours par amende
        if (rnd() < 1 / 3) {
          pl.money = r2(pl.money + fine);
          return `Recours accepté ! On te rembourse ${fmt(fine)} €. Un miracle administratif.`;
        }
        return "Recours rejeté : « formulaire Cerfa non conforme ». Comme d'hab.";
      },
    },
    {
      l: '✉️ Glisser une enveloppe',
      d: 'Ton dossier se perd « malencontreusement ». Plus aucune étoile.',
      p: 3000,
      f: (pl, sh) => {
        if (!pl.wanted) return '!Personne ne te cherche. Garde ton enveloppe.';
        pl.wanted = 0;
        pl.calm = 0;
        pl.crsAngry = 0;
        return "Quel dossier ? Il n'y a jamais eu de dossier.";
      },
    },
  ],
  caviste: [
    {
      l: '🍷 Petit rouge du comptoir',
      d: '+10 PV et un verre. Ça réchauffe.',
      p: 3,
      f: (pl, sh) => {
        heal(pl, 10);
        return booze(pl, 1, 'Ça réchauffe.');
      },
    },
    {
      l: "🥃 Calvados hors d'âge",
      d: "Deux verres d'un coup. Le trou normand.",
      p: 12,
      f: (pl) => booze(pl, 2, 'Ça brûle !'),
    },
    { l: '🥓 Saucisson sec', d: '+25 PV. Avec ou sans Opinel.', p: 7, f: (pl) => heal(pl, 25) },
    {
      l: '🍾 Champagne millésimé',
      d: "+50 d'armure et deux verres. Le courage liquide, version chic.",
      p: 150,
      f: (pl, sh) => {
        pl.armor = Math.min(100, pl.armor + 50);
        return booze(pl, 2, 'Les bulles te rendent invincible. Enfin, tu le crois.');
      },
    },
  ],
  velib: [
    {
      l: "🚲 Vélib' électrique",
      d: 'Location 3 €. Silencieux, discret, parfait pour semer les flics dans les petites rues.',
      p: 3,
      f: (pl, sh) => {
        if (S.cars.some((c) => c.rentedBy === pl && c.parked && !c.player && !c.remove))
          return "!Ton Vélib' t'attend déjà à la borne.";
        const q = freeCurb(sh, 'velib');
        if (!q) return '!Plus un vélo à la borne. Reviens plus tard.';
        const c = makeCar('velib', q.x, q.y, q.a);
        Object.assign(c, { parked: true, loan: true, rentedBy: pl });
        S.cars.push(c);
        return "Il t'attend à la borne. La batterie est à 12 %, comme d'hab.";
      },
    },
  ],
  musee: [
    {
      l: '🔺 Entrée par la Pyramide',
      d: 'La grande file devant la Pyramide. Une heure, au moins.',
      p: 17,
      f: (pl, sh) => {
        passTime(1);
        return "Une heure de queue... à la mauvaise entrée. Un gardien t'envoie au Carrousel, où il n'y avait personne.";
      },
    },
    {
      l: "🎫 Billet d'entrée",
      d: 'Culture. Il y a un peu de monde devant la Joconde.',
      p: 17,
      f: (pl, sh) =>
        pick([
          'Tu as vu la Joconde de loin, derrière 300 téléphones.',
          'La Victoire de Samothrace te regarde de haut.',
          'Tu as surtout vu la boutique de souvenirs.',
        ]),
    },
    {
      l: '🖼️ Voler la Joconde',
      d: '+25 000 € (un collectionneur attend), et 4 étoiles aux fesses.',
      p: 0,
      f: (pl, sh) => {
        if (pl.louvreT > 0)
          return `!Elle est en restauration. Reviens dans ${Math.ceil(pl.louvreT / 3600)} min.`;
        pl.money += 25000;
        pl.louvreT = 60 * 60 * 10;
        addWanted(pl, 1, 'Vol de la Joconde ! Toutes les unités !', 4);
        obj('joconde', pl);
        return 'Tu ressors avec la Joconde sous le bras. Cours !';
      },
    },
  ],
  boulangerie: [
    {
      l: '👑 Galette des rois',
      d: 'Frangipane. Une chance sur six de tomber sur la fève.',
      p: 16,
      f: (pl, sh) => {
        if (rnd() < 1 / 6) {
          pl.money += GALETTE_WIN;
          return `La fève ! Couronne en carton sur la tête, et ${GALETTE_WIN} € de la tombola du quartier.`;
        }
        return pick(["Pas de fève. Quelqu'un a triché, c'est sûr.", 'Pas de fève, mais une dent en moins.']);
      },
    },
    {
      l: '🥖 Baguette tradition',
      d: 'Arme de mêlée. Croustillante et redoutable.',
      p: 1.2,
      f: (pl, sh) => {
        pl.owned.baguette = true;
        pl.bagDur = 15;
        pl.weapon = 'baguette';
        obj('baguette', pl);
        return `Baguette en main ! (touche ${WDEF.baguette.cat})`;
      },
    },
    {
      l: '🥐 Croissant',
      d: '+25 PV. Pur beurre, évidemment.',
      p: 1.5,
      f: (pl, sh) => {
        heal(pl, 25);
      },
    },
    {
      l: '🍫 Pain au chocolat',
      d: '+50 PV. (Ou chocolatine, on va pas se battre.)',
      p: 1.8,
      f: (pl, sh) => {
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
      f: (pl, sh) => {
        pl.owned.pistol = true;
        pl.ammo.pistol += 24;
        pl.weapon = 'pistol';
        obj('arme', pl);
        return 'Pistolet équipé (touche 2).';
      },
    },
    {
      l: '📦 Balles 9 mm × 24',
      d: 'Pour le pistolet.',
      p: 60,
      ammoOf: 'pistol',
      f: (pl, sh) => {
        if (!pl.owned.pistol) return "!Il te faut un pistolet d'abord.";
        return addAmmo(pl, 'pistol', 24);
      },
    },
    {
      l: '💥 Fusil à pompe',
      d: '+12 cartouches. Pour la chasse… urbaine.',
      p: 850,
      own: 'shotgun',
      f: (pl, sh) => {
        pl.owned.shotgun = true;
        pl.ammo.shotgun += 12;
        pl.weapon = 'shotgun';
        obj('arme', pl);
        return 'Fusil équipé (touche 3).';
      },
    },
    {
      l: '📦 Cartouches × 12',
      d: 'Pour le fusil à pompe.',
      p: 90,
      ammoOf: 'shotgun',
      f: (pl, sh) => {
        if (!pl.owned.shotgun) return "!Il te faut un fusil d'abord.";
        return addAmmo(pl, 'shotgun', 12);
      },
    },
    ...gun('opinel', '🔪 Opinel n°8', 'Le couteau de pique-nique. Rapide et silencieux.', 120, 0),
    ...gun(
      'petanque',
      '⚪ Jeu de pétanque',
      '+3 boules et le cochonnet. Touche T : pointer, tirer ou lancer le cochonnet.',
      200,
      3,
      '⚪ 3 boules',
      60,
    ),
    ...gun(
      'famas',
      '🪖 FAMAS',
      "+90 balles. Le clairon de l'armée française.",
      2000,
      90,
      '📦 Chargeurs FAMAS × 90',
      150,
    ),
    ...gun('frf2', '🎯 FR-F2', '+10 balles. Un tir, un client.', 4000, 10, '📦 Balles FR-F2 × 10', 200),
    ...gun(
      'aa52',
      '🔥 AA-52',
      '+200 balles. La mitrailleuse de papa.',
      6000,
      200,
      '📦 Bande AA-52 × 200',
      300,
    ),
    ...gun(
      'grenade',
      '💣 Grenades × 3',
      'Ça part en cloche, ça finit en boum.',
      300,
      3,
      '💣 Encore 3 grenades',
      300,
    ),
    ...gun(
      'lrac',
      '🚀 LRAC 89 mm',
      '+3 roquettes. Pour les livraisons urgentes.',
      12000,
      3,
      '🚀 Roquettes × 3',
      1500,
    ),
    ...gun(
      'mortier',
      '🎆 Mortier du 14 juillet',
      '+5 fusées. Bal des pompiers garanti.',
      2500,
      5,
      '🎆 Fusées × 5',
      400,
    ),
    ...gun(
      'artifice',
      "🎇 Feux d'artifice",
      '+10 fusées tirées vers le ciel. Aucun dégât, que du spectacle.',
      150,
      10,
      '🎇 Fusées × 10',
      80,
    ),
    {
      l: '🕶️ Un tuyau « secret défense »',
      d: "Le vendeur baisse la voix : une mallette, un fourgon de l'armée, un bouton rouge. Trois étapes, et après... la 6e étoile.",
      p: 2000,
      job: 'quête',
      f: (pl, sh) => startJob(pl, 'nuke', sh),
    },
    {
      l: '🦺 Gilet pare-balles',
      d: 'Armure à 100.',
      p: 250,
      f: (pl, sh) => {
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
      f: (pl, sh) => {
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
        c.flagged = false;
        pl.wanted = 0;
        pl.calm = 0;
        pl.crsAngry = 0;
        obj('peinture', pl);
        return "Comme neuve. Les flics n'y verront que du feu.";
      },
    },
    {
      l: '💸 Revendre la caisse',
      d: "Le garagiste rachète sans poser de questions. Prix selon le modèle et l'état. Une volée toutes les 3 min au plus.",
      p: 0,
      car: true,
      price: true,
      f: (pl, sh) => {
        const c = pl.car;
        if (c.loan) return "!C'est un véhicule de location : le garagiste connaît le loueur, pas question.";
        const v = resale(c, pl);
        if (!v) return '!Le garagiste ne touche pas à ça. Même lui a des limites.';
        const stolen = c.owner !== pl;
        if (stolen && pl.fenceT > 0)
          return `!« J'ai déjà une caisse chaude sur les bras. Repasse dans ${Math.ceil(pl.fenceT / 3600)} min. »`;
        if (stolen) pl.fenceT = FENCE_EVERY;
        if (c.owner === pl) forgetCar(pl, c.model);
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
      f: (pl, sh) => {
        pl.car.hp = 100;
        pl.car.burning = 0;
      },
    },
    {
      l: '🏎️ Kit tuning (aileron + néons)',
      d: '+15 % de vitesse. La classe à Dallas.',
      p: 400,
      car: true,
      f: (pl, sh) => {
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
      f: (pl, sh) => {
        heal(pl, 60);
        obj('grec', pl);
      },
    },
    {
      l: '🌶️ Supplément sauce samouraï',
      d: '+10 PV, la bouche en feu.',
      p: 0.5,
      f: (pl, sh) => {
        heal(pl, 10);
      },
    },
    {
      l: '🥤 Canette',
      d: '+15 PV.',
      p: 2,
      f: (pl, sh) => {
        heal(pl, 15);
      },
    },
    {
      l: '🛵 Livrer une commande',
      d: "Amène le sandwich au client avant la fin du chrono. Plus c'est loin, plus ça paie.",
      p: 0,
      job: '+ pourboire',
      f: (pl, sh) => startJob(pl, 'grec', sh),
    },
  ],
  // meubles de l'appartement (systems/homes.js) : on ne paie rien, on est chez soi
  lit: [
    {
      l: '😴 Dormir',
      d: 'Santé au max, la police perd ta trace et la partie est enregistrée.',
      p: 0,
      leave: true,
      // en visite, on ne dort pas chez les autres : ce serait un abri contre la police
      f: (pl) => (ownsHere(pl) ? sleep(pl) : "!Ce n'est pas ton lit. Ton hôte apprécierait moyennement."),
    },
  ],
  frigo: [
    {
      l: '🥛 Yaourt (date dépassée de peu)',
      d: 'Ça passe. Un peu de vie en plus.',
      p: 0,
      f: (pl) => {
        heal(pl, 15);
        return 'Il avait un petit goût de fromage. +15 PV.';
      },
    },
    {
      l: '🍕 Reste de pizza froide',
      d: 'Le meilleur repas qui soit, à 3 h du matin comme à midi.',
      p: 0,
      f: (pl) => {
        heal(pl, 40);
        return 'Froide, molle, parfaite. +40 PV.';
      },
    },
    {
      l: '🍾 Champagne du frigo',
      d: 'Gardé pour une grande occasion. Toute occasion est grande.',
      p: 0,
      f: (pl) => booze(pl, 2, 'Pop ! Tu fêtes... quelque chose.'),
    },
  ],
  tele: [
    { l: '📺 Le journal de 20 h', d: 'Les nouvelles de Paname.', p: 0, f: () => pick(TV_NEWS) },
    { l: "📺 Chaîne d'info en continu", d: 'Des experts de tout, en direct.', p: 0, f: () => pick(TV_INFO) },
    { l: '📺 Téléachat', d: "Mais attendez, ce n'est pas tout !", p: 0, f: () => pick(TV_SHOP) },
  ],
  armoire: (pl) =>
    Object.entries(LOOKS)
      .filter(([k]) => pl.looks.includes(k))
      .map(([k, o]) => ({
        l: '👕 ' + o.l,
        d: 'Dans ton armoire. Sans flic en vue, changer de tenue fait perdre 2 étoiles.',
        p: 0,
        look: k,
        f: (pl) => wear(pl, k),
      })),
  coffre: (pl) => {
    const d = `Dans le coffre : ${fmt(pl.safe)} €. Ce qui est dedans, tu ne le perds pas en mourant.`,
      mine = (f) => (pl) => (ownsHere(pl) ? f(pl) : "!Pas touche : ce n'est pas ton coffre.");
    return [
      { l: '🔐 Déposer 100 €', d, p: 0, f: mine((pl) => deposit(pl, 100)) },
      { l: '🔐 Déposer 1 000 €', d, p: 0, f: mine((pl) => deposit(pl, 1000)) },
      { l: '🔐 Déposer tout le liquide', d, p: 0, f: mine((pl) => deposit(pl, pl.money)) },
      { l: '💰 Tout reprendre', d, p: 0, f: mine((pl) => withdraw(pl)) },
    ];
  },
  hopital: [
    {
      l: '🩺 Consultation complète',
      d: 'Soins à 100 %. 25 € remboursés à 70 % par la Sécu.',
      p: 7.5,
      f: (pl, sh) => {
        pl.hp = 100;
      },
    },
  ],
};
// Rachat selon l'état : la moitié du prix neuf pour sa propre voiture, bien moins pour une voiture volée (le
// receleur prend des risques, et le convoyage sur commande doit rester mieux payé). Bonus de tuning fixe, pour
// qu'acheter, tuner et revendre ne rapporte rien. Sans prix (Vélib', engins de l'armée, fourgon) : invendable.
const RESALE = { own: 0.5, stolen: 0.2 };
// une voiture volée rachetée toutes les 3 minutes au plus : voler, revendre, recommencer tournait en boucle
const FENCE_EVERY = 60 * 60 * 3;
const resale = (c, pl) =>
  c.loan || !c.m.price
    ? 0
    : Math.round(c.m.price * (c.owner === pl ? RESALE.own : RESALE.stolen) * (0.4 + (0.6 * c.hp) / 100)) +
      (c.tuned ? 200 : 0);
/**
 * Voiture achetée : une seule à la fois par modèle et par joueur, garée devant la boutique. Si le trottoir est
 * plein, elle part au dépôt (le voiturier l'amène). Renvoie vrai si elle est devant.
 */
function spawnOwned(pl, model, sh) {
  for (const c of S.cars) if (c.owner === pl && c.model === model && c !== pl.car) c.remove = true;
  const q = freeCurb(sh, model);
  if (!q) return false;
  const c = makeCar(model, q.x, q.y, q.a);
  c.owner = pl;
  c.parked = true;
  S.cars.push(c);
  return true;
}
const TIER = ['', 'Populaire', 'Familiale', 'Sportive', 'Premium', 'Hypercar'];
const CATS = { moto: '🏍️ Deux-roues', util: '🚐 Utilitaires', lourd: '🚛 Poids lourds' };
const CAT = { 1: '🔪 Mêlée', 2: '🔫 Pistolets', 3: '🎯 Fusils', 4: '🪖 Automatiques', 5: '💣 Explosifs' };
const carItems = () =>
  Object.keys(MODELS)
    .filter((k) => MODELS[k].tier || MODELS[k].cat)
    .sort((a, b) => MODELS[a].price - MODELS[b].price)
    .map((k) => {
      const m = MODELS[k];
      return {
        l: m.name,
        d: `« ${m.nick} »`,
        tab: m.cat ? CATS[m.cat] : '⭐'.repeat(m.tier) + ' ' + TIER[m.tier],
        p: m.price,
        ownCar: k,
        f: (pl, sh) => {
          pl.cars.push(k);
          const home = storeNew(pl, k);
          if (home)
            return `Livrée dans ton garage (${AREA[home]}). Appelle le voiturier depuis ton téléphone.`;
          if (!spawnOwned(pl, k, sh))
            return 'Plus de place devant : elle attend au dépôt. Appelle le voiturier depuis ton téléphone.';
          return "Elle t'attend devant. Perdue ou cramée ? L'appli Voiturier du téléphone te la ramène.";
        },
      };
    });
const RUDE = [
  "!Le serveur passe trois fois sans te voir. Un petit « s'il vous plaît », peut-être ?",
  "!« Je ne suis pas un chien, monsieur. » Essaie avec « s'il vous plaît ».",
  '!Le serveur essuie le même verre depuis 5 minutes. Il attend la formule de politesse.',
];
const politeOnly = (list) =>
  list.map((it, i) =>
    i === 0 ? it : { ...it, f: (pl, sh) => (pl.polite === sh ? it.f(pl, sh) : pick(RUDE)) },
  );
// l'armurerie est rangée par catégorie d'arme
function decorate(kind, list) {
  if (kind !== 'armurerie') return list;
  return list.map((it) => {
    const w = it.own || it.ammoOf;
    return { ...it, tab: it.tab ?? (w ? CAT[WDEF[w].cat] : '🦺 Protection') };
  });
}
/**
 * Articles de la boutique `kind` pour le joueur `pl`, dans un ordre fixe : l'interface et le serveur
 * calculent la même liste, et un achat désigne son article par sa place dans cette liste.
 */
function shopItems(pl, kind) {
  const list =
    kind === 'concession'
      ? carItems()
      : kind === 'cafe'
        ? politeOnly(ITEMS.cafe)
        : typeof ITEMS[kind] === 'function'
          ? ITEMS[kind](pl)
          : ITEMS[kind] || [];
  return decorate(kind, list);
}
/** Arme, voiture, logement ou tenue déjà possédés : on ne les revend pas (les munitions s'achètent à part). */
const isOwned = (it, pl) =>
  (!!it.own && !!pl.owned[it.own]) ||
  (!!it.ownCar && pl.cars.includes(it.ownCar)) ||
  (!!it.ownHome && pl.homes.includes(it.ownHome)) ||
  (!!it.look && pl.look === it.look);
/** Prix à payer : taxes comprises pour un achat ; un boulot, une mise ou un virement ne prennent pas de TVA. */
function costOf(it, kind, ev = S.event) {
  if (it.job || it.price) return priceTTC(it.p, 0);
  const rate = tvaRate(kind),
    // soldes et pénuries : seulement sur ce qui se vend (pas sur une dette d'impôt)
    m = it.ownHome || !rate ? 1 : priceMult(ev, kind, rate === 0.2);
  return priceTTC(r2(it.p * m), rate, it.ownCar ? malus(MODELS[it.ownCar]) : 0);
}

/** Pourquoi la boutique `kind` est fermée en ce moment (texte), ou '' si elle est ouverte. */
function closedWhy(kind) {
  if (S.event?.closed?.includes(kind))
    return `${S.event.icon} « Fermé pour congés annuels, réouverture le 1er septembre. »`;
  if (kind === 'boulangerie' && weekday(S.day) === 0)
    return '🥖 Fermé le lundi. Évidemment. Il y en a une autre à deux rues... fermée aussi ?';
  return '';
}

/**
 * Achat de l'article `i` (place dans shopItems) de la boutique `sh` par le joueur `pl`. Renvoie
 * { ok, msg, say, leave } : msg est la réponse du vendeur (absente : formule de politesse), say un texte
 * de la radio à piocher par l'interface, leave : la boutique se ferme (le boulot attend dehors).
 * `label`, s'il est donné, doit être celui de l'article : la liste a pu changer depuis l'affichage.
 */
function purchase(pl, sh, i, label, phone = false) {
  const it = shopItems(pl, sh.kind)[i];
  if (!it || it.guide || (label !== undefined && label !== it.l)) return { ok: false };
  // l'écran ne s'ouvre pas, mais en ligne le serveur ne le croit pas sur parole
  const closed = closedWhy(sh.kind);
  if (closed) return { ok: false, msg: closed };
  if (isOwned(it, pl))
    return {
      ok: false,
      msg: it.own ? "Tu l'as déjà. Les munitions sont juste en dessous." : "Tu l'as déjà.",
    };
  if (it.car && !pl.car) return { ok: false, msg: 'Viens avec une voiture, champion.' };
  const c = costOf(it, sh.kind);
  if (spendable(pl, sh.kind, phone) < c.ttc)
    return {
      ok: false,
      msg: phone
        ? 'Solde insuffisant sur le compte courant. La banque refuse le virement.'
        : cashOnly(sh.kind) && pl.money + pl.bank >= c.ttc
          ? 'Ici, on prend que le liquide. Le distributeur est à la banque.'
          : "T'as pas les sous, mon grand.",
    };
  let r = it.f(pl, sh);
  if (typeof r === 'string' && r[0] === '!') return { ok: false, msg: r.slice(1) };
  const card = pay(pl, sh.kind, c.ttc, phone);
  pl.fisc.tva = r2(pl.fisc.tva + c.tva);
  const how = !card
    ? ''
    : card >= c.ttc
      ? `payé par ${payWay(sh.kind, phone) === 'card' ? 'carte' : 'virement'}`
      : `dont ${fmt(card)} € par carte`;
  if (c.tva || c.extra || how)
    r =
      (r || pick(['Merci, bonne journée !', 'Et avec ceci ?', 'À la prochaine !'])) +
      ` (${[
        c.tva || c.extra
          ? `dont ${fmt(c.tva)} € de ${sh.kind === 'immo' ? 'frais de notaire' : 'TVA'}${c.extra ? ` et ${fmt(c.extra)} € de malus écologique` : ''}`
          : '',
        how,
      ]
        .filter(Boolean)
        .join(', ')})`;
  sfxFor(pl, 'coin');
  return { ok: true, msg: typeof r === 'string' ? r : undefined, say: it.say, leave: !!it.leave };
}

// achat d'une voiture depuis l'appli du téléphone : seulement une voiture neuve, livrée devant la concession
const CONCESSION = SHOPS.find((s) => s.kind === 'concession');
function phoneCar(pl, { i, l }) {
  if (pl.over || !shopItems(pl, 'concession')[i]?.ownCar) return { ok: false };
  const r = purchase(pl, CONCESSION, i, l, true);
  if (r.ok && !/garage|dépôt/.test(r.msg || ''))
    r.msg = "Elle t'attend garée devant la concession, à Neuilly. Les clés sont sous le tapis.";
  return r;
}

addActions({
  phoneCar: {
    ok: (a) =>
      !!a && Number.isInteger(a.i) && a.i >= 0 && a.i < 1000 && typeof a.l === 'string' && a.l.length <= 80,
    run: phoneCar,
  },
  // secret : au tabac, la monnaie tombée derrière le comptoir (aucun indice en jeu), une pièce toutes les 5 s au plus
  tip: {
    run: (pl) => {
      if (nearDoor(pl)?.kind !== 'tabac' || S.time - (pl.tipT ?? -Infinity) < 5) return false;
      pl.tipT = S.time;
      pl.money += 1;
      return true;
    },
  },
});

export { CONCESSION, ITEMS, closedWhy, costOf, isOwned, purchase, resale, shopItems };
