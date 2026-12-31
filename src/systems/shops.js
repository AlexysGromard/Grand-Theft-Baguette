// Boutiques : catalogue et achats (pur : partagé par le solo et le serveur). L'interface est dans ui/shop.js.
import { sfxFor, sfxNear } from '../core/sfx.js';
import { S, posOf } from '../core/state.js';
import { fmt, hyp, pick, ri, rnd, shade } from '../core/utils.js';
import { WDEF, exitCar, heal, nearDoor } from '../entities/player.js';
import { copSees, copsNear, makePed, say } from '../entities/peds.js';
import { collideCircle, nearestBlock } from '../world/city.js';
import { emote } from './emotes.js';
import { openStand } from './restos.js';
import { MODELS, makeCar, tune } from '../entities/vehicles.js';
import { addActions } from '../game/actions.js';
import { AMMO_MAX } from '../game/saveFormat.js';
import { SHOPS } from '../world/places.js';
import { PLACES, locate } from '../world/homes.js';
import { HOME_SITES } from '../world/homeSites.js';
import { freeCurb } from './curb.js';
import { weekday } from './daynight.js';
import { DRUNK_SAY, drink, stageOf } from './drunk.js';
import {
  addFood,
  eatAtCounter,
  describe,
  emptyFridge,
  fridgeWait,
  roomRefusal,
  counterRefusal,
} from './inventory.js';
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

/** Nourriture et boisson : achetées, elles vont dans le sac (systems/inventory.js) ; les effets à la prise. */
function food(l, id, p, flavor) {
  const d = describe(id);
  return {
    l,
    d: `${d[0].toUpperCase()}${d.slice(1)}. ${flavor}`,
    p,
    food: id,
    f: () => undefined,
  };
}
/** Boisson alcoolisée : n verres, les effets viennent petit à petit (systems/drunk.js). */
function booze(pl, n, msg) {
  drink(pl.drunk, n);
  const s = stageOf(pl.drunk.alc);
  return s ? `${msg} ${DRUNK_SAY[s]}` : msg;
}
/** Change de tenue. Une tenue neuve, sans flic en vue : la police perd ta trace (-2 étoiles). */
function wear(pl, k) {
  if (pl.look === k) return '!Tu la portes déjà.';
  // remettre une tenue de l'armoire ne fait rien perdre : sinon deux tenues effaçaient toutes les étoiles
  const fresh = !pl.looks.includes(k);
  pl.look = k;
  if (fresh) pl.looks.push(k); // rangée dans l'armoire de l'appartement
  if (fresh && pl.wanted > 0 && !copsNear(posOf(pl), 650)) {
    pl.wanted = Math.max(0, pl.wanted - 2);
    pl.calm = 0;
    return "Méconnaissable ! Les flics cherchent quelqu'un d'autre.";
  }
  return 'Ça te va très bien.';
}
function scratch(pl) {
  emote(pl, 'scratch'); // en solo, la ville est en pause : le geste se joue en sortant
  const w = drawScratch(rnd());
  if (!w) return 'Perdu ! Retente ta chance... ou pas.';
  pl.money += w;
  if (w >= 500) return `🎉 JACKPOT : ${fmt(w)} € !`;
  return w === SCRATCH_PRICE ? `Gagné : ${w} €. Presque de quoi racheter un ticket.` : `Gagné : ${w} € !`;
}
/** Ajoute n munitions de l'arme w, sans dépasser ce que garde la sauvegarde ; renvoie un refus sinon. */
function addAmmo(pl, w, n) {
  if (pl.ammo[w] + n > AMMO_MAX) return '!Ton sac est plein. Tire un peu avant de racheter.';
  pl.ammo[w] += n;
  // arme prêtée par une mission : ce qu'on achète pendant le prêt reste à soi (voir armsToSave)
  if (pl.lent?.[w]) pl.lent[w].ammo += n;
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
      const moved = n ? moveIn(pl, k).length : 0,
        cars = moved ? ` Tes voitures t'attendent au parking (${moved}).` : '';
      return n
        ? `Félicitations, propriétaire ! Les clés t'attendent ${HOME_SITES[k].addr} (🏠 sur la carte).${cars} Ta chambre sous-louée te rapporte ${fmt(h.rent)} € par minute.`
        : `Félicitations, propriétaire ! Déjà en location : ${fmt(h.rent)} € par minute pour toi (${HOMES[k].ic} sur la carte).`;
    },
  };
}
const COP_SHRUG = [
  'Quel dossier ?',
  'Rien à voir, circulez.',
  'Ah ? Fausse alerte.',
  'On n’a rien vu, chef.',
];
const CHEERS = ['Santé !', 'Tchin !', 'À la tienne !', 'Au patron !'];
/** Les policiers du coin lâchent l'affaire, et le disent. */
function shrug(pl) {
  const near = (e) => hyp(e.x - pl.x, e.y - pl.y) < 600;
  for (const p of S.peds
    .filter((p) => ['cop', 'crs', 'raid'].includes(p.type) && p.state !== 'dead' && near(p))
    .slice(0, 4))
    say(p, pick(COP_SHRUG));
  for (const c of S.cars.filter((c) => c.cop && !c.wreck && near(c)).slice(0, 3)) {
    c.say = pick(COP_SHRUG);
    c.sayT = 110;
  }
}
/** Les passants du coin, avec des habitués sortis du café s'il le faut, lèvent leur verre avec toi. */
function cheers(pl, sh) {
  const around = S.peds
    .filter(
      (p) =>
        p.type === 'civ' &&
        (p.state === 'walk' || p.state === 'return') &&
        !p.folk &&
        !p.night &&
        !p.lv &&
        hyp(p.x - pl.x, p.y - pl.y) < 170,
    )
    .slice(0, 6);
  const along = sh.side === 'N' || sh.side === 'S';
  for (const d of [-34, 30, 56]) {
    if (around.length >= 3) break;
    const p = makePed('civ', pl.x + (along ? d : 0), pl.y + (along ? 0 : d));
    p.blk = nearestBlock(p.x, p.y);
    collideCircle(p, 0, 0, 7);
    S.peds.push(p);
    around.push(p);
  }
  for (const p of around) {
    p.state = 'toast';
    p.timer = 3 * 60 + rnd() * 30;
    p.a = Math.atan2(pl.y - p.y, pl.x - p.x);
    say(p, pick(CHEERS));
  }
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
    food('☕ Petit noir', 'noir', 2, 'Serré, au comptoir, debout.'),
    food('🫒 Apéro en terrasse', 'apero', 14, 'Rosé, charcuterie, refaire le monde.'),
    food('🥪 Croque-monsieur', 'croque', 7, 'Béchamel comprise.'),
    food('🍺 Demi pression', 'demi', 4, 'Pas de quoi tituber... au premier.'),
    food('🥃 Pastis', 'pastis', 3, "Ça tape plus qu'on croit."),
    {
      l: '🍻 Tournée générale',
      d: "-1 étoile : les habitués trinquent et jurent qu'ils ne t'ont jamais vu.",
      p: 100,
      leave: true,
      f: (pl, sh) => {
        if (!pl.wanted) return '!Personne ne te cherche. Garde tes sous.';
        if (copsNear(posOf(pl), 650)) return '!Pas devant les flics, voyons.';
        pl.wanted--;
        pl.calm = 0;
        emote(pl, 'toast');
        cheers(pl, sh);
        return booze(pl, 1, 'Santé ! Les habitués te couvrent.');
      },
    },
  ],
  guinguette: [
    food('🐟 Friture de la Seine', 'friture', 9, 'Des éperlans. Pêchés ailleurs, rassure-toi.'),
    food('🦪 Moules-frites', 'moules', 15, 'La seule chose qui sort vite de la cuisine.'),
    food('🍦 Glace deux boules', 'glace', 4, 'La deuxième tombe toujours.'),
    food('🍷 Ballon de rosé', 'rose', 5, 'Avec un glaçon. Ne dis rien au caviste.'),
    food('🍹 Pichet de sangria', 'sangria', 14, '« Pour partager », dit la carte.'),
    {
      l: '🪗 Une java avec Ginette',
      d: '+10 PV. Elle mène. Elle a toujours mené.',
      p: 2,
      leave: true,
      f: (pl) => {
        heal(pl, 10);
        emote(pl, 'dance');
        sfxNear(pl.x, pl.y, 500, 'java');
        return pick([
          "Ginette t'a marché sur les pieds. Deux fois.",
          '« Tu danses comme un pied, mais un pied qui a du cœur. »',
        ]);
      },
    },
  ],
  pharmacie: [
    food('💊 Doliprane 1000', 'doliprane', 4, 'Le remède à tout.'),
    food('🩹 Trousse de secours', 'trousse', 45, 'Pansements, compresses et bonne humeur.'),
    food('💊 Alka-Seltzer', 'alka', 6, "Soigne la gueule de bois, ou l'évite."),
    food('💊 Dégrisol', 'degrisol', 15, 'Trois fois plus vite.'),
  ],
  // une tenue déjà achetée se remet gratuitement : sans appartement (et son armoire), on la paierait encore
  fripes: (pl) =>
    Object.entries(LOOKS)
      .filter(([k, o]) => !o.secret || pl.looks.includes(k))
      .map(([k, o]) => {
        const mine = pl.looks.includes(k);
        return {
          l: '👕 ' + o.l,
          d: mine
            ? 'Déjà à toi : la vendeuse te la ressort.'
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
        d: "1 000 € donnés, 750 € de réduction sur l'impôt. Un stand ouvre à côté, la file se sert.",
        p: 1000,
        leave: true,
        f: (pl, sh) => {
          f.credit = r2(f.credit + 750);
          openStand(pl, sh);
          return 'Merci pour eux : le stand ouvre à côté. Ça se retrouvera sur ton prochain avis.';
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
    food('🧀 Camembert de Normandie', 'camembert', 4, 'Au lait cru, sinon rien.'),
    food('🧀 Maroilles bien fait', 'maroilles', 6, 'Ça pique les yeux.'),
    food('🍽️ Plateau de 12 fromages', 'plateau', 40, "L'odeur éloigne les balles."),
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
      leave: true,
      f: (pl, sh) => {
        if (!pl.wanted) return '!Personne ne te cherche. Garde ton enveloppe.';
        pl.wanted = 0;
        pl.calm = 0;
        pl.crsAngry = 0;
        emote(pl, 'envelope');
        shrug(pl);
        return "Quel dossier ? Il n'y a jamais eu de dossier.";
      },
    },
  ],
  caviste: [
    food('🍷 Petit rouge du comptoir', 'rouge', 3, 'Ça réchauffe.'),
    food("🥃 Calvados hors d'âge", 'calva', 12, 'Le trou normand.'),
    food('🥓 Saucisson sec', 'saucisson', 7, 'Avec ou sans Opinel.'),
    food('🍾 Champagne millésimé', 'champagne', 150, 'Le courage liquide, version chic.'),
  ],
  velib: [
    {
      l: "🚲 Vélib' électrique",
      d: 'Silencieux, discret, parfait pour semer les flics dans les petites rues.',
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
  boulangerie: [
    food('👑 Galette des rois', 'galette', 16, 'Frangipane, une chance sur six.'),
    food('🥖 Baguette tradition', 'baguette', 1.2, 'Arme de mêlée ; la manger, c’est la perdre.'),
    food('🥐 Croissant', 'croissant', 1.5, 'Pur beurre, évidemment.'),
    food('🍫 Pain au chocolat', 'chocolatine', 1.8, '(Ou chocolatine, on va pas se battre.)'),
  ],
  tabac: [
    {
      l: '🎟️ Ticket à gratter',
      d: 'Tente ta chance. La Française des Jeux te remercie.',
      p: SCRATCH_PRICE,
      gesture: 'scratch',
      f: scratch,
    },
    food('🍬 Bonbon caramel', 'bonbon', 0.2, "Une blague nulle sur l'emballage."),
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
      d: "Le vendeur baisse la voix : une mallette, un fourgon de l'armée, un bouton rouge. Trois étapes, et après... la 6e étoile. Et un treillis.",
      p: 2000,
      job: 'quête',
      f: (pl, sh) => startJob(pl, 'nuke', sh),
    },
    {
      l: '🦺 Gilet pare-balles',
      d: 'Armure à 100.',
      p: 250,
      f: (pl, sh) => {
        if (pl.armor >= 100) return "!T'es déjà blindé comme un fourgon.";
        pl.armor = 100;
        pl.vest = true; // visible tant qu'il reste de l'armure
      },
    },
  ],
  garage: [
    {
      l: '🎨 Repeinture express',
      d: 'Nouvelle couleur : efface jusqu’à 3 étoiles, si aucun flic ne te regarde.',
      p: 200,
      car: true,
      f: (pl, sh) => {
        if (pl.wanted > 3) return '!« Avec un avis de recherche pareil ? Je ne touche à rien. »';
        if (pl.wanted > 0 && copSees(posOf(pl))) return '!« Un flic te regarde ! Sème-le d’abord. »';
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
        return `Vendue ${fmt(v)} € cash. Elle part en pièces détachées.`;
      },
    },
    {
      l: '🔧 Réparation carrosserie',
      d: 'Remise à neuf, plus de fumée.',
      p: 100,
      car: true,
      f: (pl, sh) => {
        const c = pl.car;
        if (c.hp >= 100 && !c.burning) return '!Elle est nickel. Garde tes sous.';
        c.hp = 100;
        c.burning = 0;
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
    food('🥙 Grec-frites sauce blanche', 'grec', 7, 'Salade, tomate, oignon.'),
    food('🌶️ Supplément sauce samouraï', 'samourai', 0.5, 'La bouche en feu.'),
    food('🥤 Canette', 'canette', 2, 'Bien sucrée.'),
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
    food('🥛 Yaourt (date dépassée de peu)', 'yaourt', 0, 'Ça passe.'),
    food('🍕 Reste de pizza froide', 'pizza', 0, 'Le meilleur repas qui soit, à toute heure.'),
    food('🍾 Champagne du frigo', 'champagnefrigo', 0, 'Toute occasion est grande.'),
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
        d: 'Dans ton armoire.',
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
        if (pl.hp >= 100) return '!Vous allez très bien. Revenez malade.';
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

/** Pourquoi la boutique `kind` ne vend rien en ce moment (texte), ou '' si elle est ouverte. */
function closedWhy(kind, pl) {
  if (kind === 'musee')
    return '🔺 « Entrée libre, par la Pyramide. La Joconde, c’est tout droit, puis à gauche. »';
  // le tutoriel ne doit attendre ni mardi ni septembre
  const first = kind === 'boulangerie' && (pl?.tutoStep === 'buy' || pl?.tutoStep === 'eat');
  if (!first && S.event?.closed?.includes(kind))
    return `${S.event.icon} « Fermé pour congés annuels, réouverture le 1er septembre. »`;
  if (!first && kind === 'boulangerie' && weekday(S.day) === 0)
    return '🥖 Fermé le lundi. Évidemment. Il y en a une autre à deux rues... fermée aussi ?';
  return '';
}

/**
 * Achat de l'article `i` (place dans shopItems) de la boutique `sh` par le joueur `pl`. Renvoie
 * { ok, msg, leave, food, now } : msg est la réponse du vendeur (absente : formule de politesse), leave : la
 * boutique se ferme (on voit l'effet dehors), food : l'aliment
 * acheté. `label`, s'il est donné, doit être celui de l'article : la liste a pu changer depuis l'affichage.
 * now : la nourriture est avalée au comptoir au lieu d'aller dans le sac.
 */
function purchase(pl, sh, i, label, { phone = false, now = false } = {}) {
  const it = shopItems(pl, sh.kind)[i];
  if (!it || it.guide || (label !== undefined && label !== it.l)) return { ok: false };
  // l'écran ne s'ouvre pas, mais en ligne le serveur ne le croit pas sur parole
  const closed = closedWhy(sh.kind, pl);
  if (closed) return { ok: false, msg: closed };
  if (isOwned(it, pl))
    return {
      ok: false,
      msg: it.own ? "Tu l'as déjà. Les munitions sont juste en dessous." : "Tu l'as déjà.",
    };
  if (it.car && !pl.car) return { ok: false, msg: 'Viens avec une voiture, champion.' };
  const food = it.food;
  if (food) {
    const wait = sh.kind === 'frigo' ? fridgeWait(pl, food) : 0;
    if (wait) return { ok: false, msg: `Plus rien. Le frigo se remplit dans ${Math.ceil(wait / 3600)} min.` };
    // le sac plein ou la vie pleine refusent l'achat avant de payer
    const why = now ? counterRefusal(pl, food) : roomRefusal(pl, food);
    if (why) return { ok: false, msg: why };
  }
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
  if (food) {
    if (now) eatAtCounter(pl, food);
    else addFood(pl, food);
    if (sh.kind === 'frigo') emptyFridge(pl, food);
  }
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
  return {
    ok: true,
    msg: typeof r === 'string' ? r : undefined,
    leave: !!it.leave,
    gesture: it.gesture,
    food,
    now,
  };
}

// achat d'une voiture depuis l'appli du téléphone : seulement une voiture neuve, livrée devant la concession
const CONCESSION = SHOPS.find((s) => s.kind === 'concession');
function phoneCar(pl, { i, l }) {
  if (pl.over || !shopItems(pl, 'concession')[i]?.ownCar) return { ok: false };
  const r = purchase(pl, CONCESSION, i, l, { phone: true });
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
