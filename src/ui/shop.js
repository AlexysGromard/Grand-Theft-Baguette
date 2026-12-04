// Boutiques : catalogue, achats et interface (les boulots sont dans game/jobs.js).
import { sfxBeep, sfxCoin } from '../audio/audio.js';
import { S, mouse, player, pp } from '../core/state.js';
import { fmt, pick, ri, shade } from '../core/utils.js';
import { WDEF, addWanted, exitCar, heal } from '../entities/player.js';
import { copsNear } from '../entities/peds.js';
import { HOMES, LOOKS } from '../systems/poi.js';
import { cure, drink, stageOf } from '../systems/drunk.js';
import { MODELS, makeCar } from '../entities/vehicles.js';
import { obj, toast } from '../game/objectives.js';
import { SCRATCH_PRICE, drawScratch } from '../systems/scratch.js';
import { openCasino } from './casino.js';
import { RACE_STAKE, RACE_WIN, startJob } from '../game/jobs.js';
import { KMH } from '../world/layout.js';
import { curbSpot } from '../world/places.js';
import { openBank } from './bank.js';
import { malus, priceTTC, r2, tvaRate } from '../systems/fisc.js';
import { nextLevy } from '../game/taxes.js';
import { priceMult } from '../systems/events.js';
import { weekday } from '../systems/daynight.js';
import { openMetro } from './bigmap.js';
import { openGuide } from './guide.js';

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
  concession: 'Moquette épaisse, café offert. Le vendeur a déjà repéré ton survêtement.',
  cafe: 'Le patron essuie un verre. Les habitués refont le monde au comptoir.',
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
    return `Ticket n°${ri(300, 999)}, on appelle le 12. Prochain prélèvement dans ${Math.ceil(nextLevy())} min. Revenus à déclarer : ${fmt(f.income)} €.${f.debt ? ` Dette : ${fmt(f.debt)} €.` : ''}`;
  },
  offshore: () =>
    `Moquette épaisse, pas de plaque sur la porte. Ton compte aux Caïmans : ${fmt(player.fisc.offshore)} €. ${player.fisc.declared < 1 ? 'Déclaration « optimisée » en cours.' : ''}`,
  metro: 'Odeur de croissant tiède et de pneu chaud. Un accordéoniste attaque « Les Champs-Élysées ».',
  musee: 'Gardiens fatigués, alarmes approximatives. La Joconde est au premier.',
};
const DRUNK_SAY = [
  '',
  'Tu te sens pompette.',
  'La tête tourne... tu es bourré.',
  'Tu vois double. Ivre mort.',
];
/** Boisson alcoolisée : n verres, les effets viennent petit à petit (systems/drunk.js). */
function booze(n, msg) {
  drink(player.drunk, n);
  const s = stageOf(player.drunk.alc);
  return s ? `${msg} ${DRUNK_SAY[s]}` : msg;
}
/** Change de tenue : sans flic en vue, la police perd ta trace (-2 étoiles). */
function wear(k) {
  if (player.look === k) return '!Tu la portes déjà.';
  player.look = k;
  if (S.wanted > 0 && !copsNear(pp(), 650)) {
    S.wanted = Math.max(0, S.wanted - 2);
    S.calm = 0;
    return "Méconnaissable ! Les flics cherchent quelqu'un d'autre.";
  }
  return 'Ça te va très bien.';
}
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
/** Une arme et, si elle tire, sa recharge. */
function gun(w, l, d, p, n, ammoL, ammoP) {
  const it = [
    {
      l,
      d,
      p,
      own: w,
      f: () => {
        player.owned[w] = true;
        if (n) player.ammo[w] += n;
        player.weapon = w;
        obj('arme');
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
      f: () => {
        if (!player.owned[w]) return "!Il te faut l'arme d'abord.";
        player.ammo[w] += n;
      },
    });
  return it;
}
const ITEMS = {
  cafe: [
    {
      l: "🙏 « S'il vous plaît ! »",
      d: 'Le mot magique. Sans lui, le serveur ne te voit pas.',
      p: 0,
      f: () => {
        S.polite = true;
        return pick(['« Je vous écoute. »', 'Le serveur daigne tourner la tête. Victoire.']);
      },
    },
    { l: '☕ Petit noir', d: '+10 PV. Serré, au comptoir, debout.', p: 2, f: () => heal(10) },
    {
      l: '🫒 Apéro en terrasse',
      d: '+20 PV. Rosé, planche de charcuterie, refaire le monde. Deux verres.',
      p: 14,
      f: () => {
        heal(20);
        return booze(
          2,
          'Apéro improvisé : à 19 h, vous avez réglé la dette publique et la réforme des retraites.',
        );
      },
    },
    { l: '🥪 Croque-monsieur', d: '+40 PV. Béchamel comprise.', p: 7, f: () => heal(40) },
    {
      l: '🍺 Demi pression',
      d: 'Un verre. Pas de quoi tituber... au premier.',
      p: 4,
      f: () => booze(1, 'Glou glou.'),
    },
    {
      l: '🥃 Pastis',
      d: "Un verre et demi. Ça tape plus qu'on croit.",
      p: 3,
      f: () => booze(1.5, 'Et un jaune !'),
    },
    {
      l: '🍻 Tournée générale',
      d: "-1 étoile : les habitués jurent qu'ils ne t'ont jamais vu.",
      p: 300,
      f: () => {
        if (!S.wanted) return '!Personne ne te cherche. Garde tes sous.';
        if (copsNear(pp(), 650)) return '!Pas devant les flics, voyons.';
        S.wanted--;
        S.calm = 0;
        return booze(1, 'Santé ! Les habitués te couvrent.');
      },
    },
  ],
  pharmacie: [
    { l: '💊 Doliprane 1000', d: '+25 PV. Le remède à tout.', p: 4, f: () => heal(25) },
    {
      l: '🩹 Trousse de secours',
      d: 'Tous tes PV. Pansements, compresses et bonne humeur.',
      p: 45,
      f: () => heal(100),
    },
    {
      l: '💊 Alka-Seltzer',
      d: "Soigne la gueule de bois, ou l'évite si tu le prends avant.",
      p: 6,
      f: () => {
        cure(player.drunk);
        return 'Pschhh... Ton crâne te dit merci.';
      },
    },
    {
      l: '💊 Dégrisol',
      d: 'Tu dessoûles trois fois plus vite pendant une minute et demie.',
      p: 15,
      f: () => {
        if (!player.drunk.alc) return '!Tu es sobre comme un chameau.';
        player.drunk.fast = 90 * 60;
        return 'La pharmacienne te regarde de travers. Ça va passer.';
      },
    },
  ],
  autoecole: [
    {
      l: '🚦 Stage de récupération de points',
      d: '+4 points. Deux jours à regarder des diapos sur les ronds-points.',
      p: 250,
      f: () => {
        if (player.permis >= 12) return '!Ton permis est déjà plein.';
        player.permis = Math.min(12, player.permis + 4);
        return `Permis : ${player.permis} points.`;
      },
    },
    {
      l: '🪪 Permis tout neuf',
      d: '12 points. Ne pose pas de questions sur le moniteur.',
      p: 1200,
      f: () => {
        if (player.permis >= 12) return '!Ton permis est déjà plein.';
        player.permis = 12;
        return 'Permis : 12 points. Tout neuf, ou presque.';
      },
    },
  ],
  fripes: Object.entries(LOOKS).map(([k, o]) => ({
    l: '👕 ' + o.l,
    d: 'Nouvelle tenue. Sans flic en vue, ça fait perdre 2 étoiles.',
    p: o.p,
    look: k,
    f: () => wear(k),
  })),
  immo: Object.entries(HOMES).map(([k, h]) => ({
    l: '🏠 ' + h.l,
    d: `Loyer : +${fmt(h.rent)} € par minute.`,
    p: h.p,
    ownHome: k,
    f: () => {
      player.homes.push(k);
      obj('proprio');
      return `Félicitations, propriétaire ! +${fmt(h.rent)} € par minute.`;
    },
  })),
  impots: () => {
    const f = player.fisc,
      a = f.last;
    return [
      {
        l: '📊 Ma situation fiscale',
        d: `Revenus à déclarer : ${fmt(f.income)} €. TVA payée : ${fmt(f.tva)} €. URSSAF : ${fmt(f.cotis)} €.`,
        p: 0,
        f: () =>
          `Depuis le début, tu as versé ${fmt(f.paid)} € au Trésor public. Réductions d'impôt en attente : ${fmt(f.credit)} €. Le Livret A et les gains du casino ne sont pas imposables, profites-en.`,
      },
      {
        l: "📄 Mon dernier avis d'imposition",
        d: a
          ? `Total : ${fmt(a.total)} €, tranche à ${Math.round(a.rate * 100)} %.`
          : 'Pas encore reçu. Ça viendra, ça vient toujours.',
        p: 0,
        f: () =>
          a
            ? `Revenus déclarés ${fmt(a.base)} € : impôt sur le revenu ${fmt(a.ir)} € (taux marginal ${Math.round(a.rate * 100)} %), taxe foncière ${fmt(a.fonciere)} €, taxe d'habitation (résidences secondaires, +60 % zone tendue) ${fmt(a.habitation)} €, IFI ${fmt(a.ifi)} €.`
            : 'Rien pour le moment. Profite, ça ne durera pas.',
      },
      {
        l: '💶 Régler ma dette fiscale',
        d: f.debt
          ? 'Majorations comprises. Le guichet accepte le liquide, à contrecoeur.'
          : 'Tu es à jour. Bravo, citoyen modèle.',
        p: f.debt,
        f: () => {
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
        f: () => {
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
              f: () => {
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
        f: () => {
          const sh = S.shop;
          closeShop();
          openGuide(sh, 'impots');
        },
      },
      {
        l: '☎️ Appeler le 0 809 401 401',
        d: "Service gratuit + prix de l'appel. Temps d'attente estimé : oui.",
        p: 0,
        f: () =>
          pick([
            "Musique d'attente : Vivaldi, Les Quatre Saisons. Les quatre. En entier.",
            '« Votre appel est important pour nous. » Il est 17 h 01 : fermé.',
            'On te conseille de prendre rendez-vous en ligne. Le site est en maintenance.',
            "Un conseiller décroche : « C'est pas mon service, je vous transfère. » Bip bip bip.",
          ]),
      },
    ];
  },
  offshore: () => {
    const f = player.fisc;
    return [
      ...[1000, 10000, 100000].map((v) => ({
        l: `🏝️ Virer ${fmt(v)} € aux îles Caïmans`,
        d: 'Commission du cabinet : 5 %. Invisible pour le fisc... tant que personne ne regarde.',
        p: v * 1.05,
        f: () => {
          f.offshore = r2(f.offshore + v);
          return `Virement parti via Chypre, le Luxembourg et un cousin. Solde aux Caïmans : ${fmt(f.offshore)} €.`;
        },
      })),
      {
        l: '🧳 Rapatrier le magot',
        d: `Solde aux Caïmans : ${fmt(f.offshore)} €. Rapatriement : 5 % de commission, en petites coupures.`,
        p: 0,
        f: () => {
          if (!f.offshore) return '!Ton compte offshore est vide. Comme ta conscience ?';
          const back = r2(f.offshore * 0.95);
          f.offshore = 0;
          player.money = r2(player.money + back);
          return `${fmt(back)} € en liquide dans une valise. Discret.`;
        },
      },
      f.declared < 1
        ? {
            l: '😇 Arrêter de frauder',
            d: 'Tu déclares à nouveau tous tes revenus.',
            p: 0,
            f: () => {
              f.declared = 1;
              return 'Le cabinet range ton dossier dans « clients perdus ».';
            },
          }
        : {
            l: '🕶️ « Oublier » 70 % de mes revenus',
            d: "Le cabinet remplit ta déclaration. L'impôt fond, le risque de contrôle grimpe. Majoration de 80 % si ça tombe.",
            p: 2000,
            f: () => {
              f.declared = 0.3;
              return 'Ta déclaration est « optimisée ». Ne fais pas de vagues.';
            },
          },
      {
        l: '🌴 Défiscalisation Girardin outre-mer',
        d: "Tu finances une centrale solaire en Guadeloupe : 10 000 € qui donnent 11 000 € de réduction d'impôt. Si le montage tient.",
        p: 10000,
        f: () => {
          if (Math.random() < 0.2)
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
      f: () => startJob('surprise'),
    },
    {
      l: '🗳️ Distribution de tracts',
      d: 'Cinq quartiers, une boîte aux lettres chacun. À pied, ça muscle.',
      p: 0,
      job: '+ 260 €',
      f: () => startJob('tracts'),
    },
    {
      l: '🎬 Figurant de cinéma',
      d: 'Rejoins le plateau et ne bouge plus pendant 15 s. Le rôle de ta vie.',
      p: 0,
      job: '+ 320 €',
      f: () => startJob('figurant'),
    },
    {
      l: '🚚 Déménageur',
      d: "L'utilitaire chargé t'attend devant. Chaque bosse abîme le piano, et ta paie.",
      p: 0,
      job: '+ course',
      leave: true,
      f: () => startJob('demenagement'),
    },
    {
      l: '🚲 Livreur à vélo',
      d: "Un Vélib' t'attend devant. Pédale vite, le client note.",
      p: 0,
      job: '+ course',
      leave: true,
      f: () => startJob('ubereats'),
    },
    {
      l: '📦 Coursier',
      d: "Un colis à récupérer, un client à l'autre bout de la ville. Les colis fragiles paient plus, si tu freines.",
      p: 0,
      job: '+ course',
      f: () => startJob('colis'),
    },
    {
      l: '🚕 Course VTC',
      d: "Va chercher un client et dépose-le. Pas de voiture ? La tienne (ou celle de l'agence) t'attend devant.",
      p: 0,
      job: '+ course',
      leave: true,
      f: () => startJob('vtc'),
    },
    {
      l: '🏎️ Convoyage sur commande',
      d: "Un « collectionneur » veut une voiture de luxe précise. Trouve-la, livre-la aux docks sans l'abîmer.",
      p: 0,
      job: '+ commission',
      f: () => startJob('convoi'),
    },
    {
      l: '🏁 Course de rue',
      d: `Mise ${RACE_STAKE} €. 5 carrefours, les deux prochains affichés. ${fmt(RACE_WIN)} € au temps de référence (80 km/h de moyenne), jusqu'au double si tu vas plus vite, moins si tu traînes.`,
      p: RACE_STAKE,
      job: true,
      leave: true,
      f: () => startJob('course'),
    },
    {
      l: '💰 Braquage de fourgon blindé',
      d: 'Un fourgon roule en ville. Arrête-le, les sacs de billets tombent. 4 étoiles garanties.',
      p: 0,
      job: '4 ⭐ + 💰',
      f: () => startJob('fourgon'),
    },
  ],
  fromagerie: [
    { l: '🧀 Camembert de Normandie', d: '+30 PV. Au lait cru, sinon rien.', p: 4, f: () => heal(30) },
    {
      l: '🧀 Maroilles bien fait',
      d: "+50 PV. Les gens s'écartent dans le métro.",
      p: 6,
      f: () => {
        heal(50);
        return 'Ça pique les yeux. Ça te va bien.';
      },
    },
    {
      l: '🍽️ Plateau de 12 fromages',
      d: "Tous tes PV et +25 d'armure : l'odeur éloigne les balles.",
      p: 40,
      f: () => {
        heal(100);
        player.armor = Math.min(100, player.armor + 25);
        return 'Tu dégages une aura. Littéralement.';
      },
    },
  ],
  prefecture: [
    {
      l: "🪪 Refaire sa carte d'identité",
      d: 'Pièces à fournir : justificatif de domicile de moins de 3 mois. Et le reste.',
      p: 0,
      f: () => {
        S.prefTries = (S.prefTries || 0) + 1;
        if (S.prefTries === 1) return '!Il manque un justificatif de domicile de moins de 3 mois.';
        if (S.prefTries === 2)
          return '!Celui-ci date de 3 mois et 2 jours. Revenez avec un justificatif de moins de 3 mois.';
        S.prefTries = 0;
        return 'Dossier complet ! Retrait dans 4 mois, sur rendez-vous. La photo est ratée.';
      },
    },
    {
      l: '🎟️ Prendre un ticket',
      d: "Pour patienter dans la joie et l'allégresse.",
      p: 0,
      f: () => `Ticket n°${ri(400, 999)}. On appelle le n°12. Bon courage.`,
    },
    {
      l: '📋 Contester une amende',
      d: 'Un recours en bonne et due forme. Une chance sur trois que ça passe.',
      p: 20,
      f: () => {
        if (Math.random() < 1 / 3) {
          player.money += 135;
          return 'Recours accepté ! On te rembourse 135 €. Un miracle administratif.';
        }
        return "Recours rejeté : « formulaire Cerfa non conforme ». Comme d'hab.";
      },
    },
    {
      l: '✉️ Glisser une enveloppe',
      d: 'Ton dossier se perd « malencontreusement ». Plus aucune étoile.',
      p: 3000,
      f: () => {
        if (!S.wanted) return '!Personne ne te cherche. Garde ton enveloppe.';
        S.wanted = 0;
        S.calm = 0;
        S.crsAngry = 0;
        return "Quel dossier ? Il n'y a jamais eu de dossier.";
      },
    },
  ],
  caviste: [
    {
      l: '🍷 Petit rouge du comptoir',
      d: '+10 PV et un verre. Ça réchauffe.',
      p: 3,
      f: () => {
        heal(10);
        return booze(1, 'Ça réchauffe.');
      },
    },
    {
      l: "🥃 Calvados hors d'âge",
      d: "Deux verres d'un coup. Le trou normand.",
      p: 12,
      f: () => booze(2, 'Ça brûle !'),
    },
    { l: '🥓 Saucisson sec', d: '+25 PV. Avec ou sans Opinel.', p: 7, f: () => heal(25) },
    {
      l: '🍾 Champagne millésimé',
      d: "+50 d'armure et deux verres. Le courage liquide, version chic.",
      p: 150,
      f: () => {
        player.armor = Math.min(100, player.armor + 50);
        return booze(2, 'Les bulles te rendent invincible. Enfin, tu le crois.');
      },
    },
  ],
  velib: [
    {
      l: "🚲 Vélib' électrique",
      d: 'Location 3 €. Silencieux, discret, parfait pour semer les flics dans les petites rues.',
      p: 3,
      f: () => {
        const q = curbSpot(S.shop),
          c = makeCar('velib', q.x, q.y, q.a);
        c.parked = true;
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
      f: () => {
        S.clock += 1;
        return "Une heure de queue... à la mauvaise entrée. Un gardien t'envoie au Carrousel, où il n'y avait personne.";
      },
    },
    {
      l: "🎫 Billet d'entrée",
      d: 'Culture. Il y a un peu de monde devant la Joconde.',
      p: 17,
      f: () =>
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
      f: () => {
        if (S.louvreT > 0)
          return `!Elle est en restauration. Reviens dans ${Math.ceil(S.louvreT / 3600)} min.`;
        player.money += 25000;
        S.louvreT = 60 * 60 * 10;
        addWanted(1, 'Vol de la Joconde ! Toutes les unités !', 4);
        obj('joconde');
        return 'Tu ressors avec la Joconde sous le bras. Cours !';
      },
    },
  ],
  boulangerie: [
    {
      l: '👑 Galette des rois',
      d: 'Frangipane. Une chance sur six de tomber sur la fève.',
      p: 16,
      f: () => {
        if (Math.random() < 1 / 6) {
          player.money += 500;
          return 'La fève ! Couronne en carton sur la tête, et 500 € de la tombola du quartier.';
        }
        return pick(["Pas de fève. Quelqu'un a triché, c'est sûr.", 'Pas de fève, mais une dent en moins.']);
      },
    },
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
        return 'Pistolet équipé (touche 2).';
      },
    },
    {
      l: '📦 Balles 9 mm × 24',
      d: 'Pour le pistolet.',
      p: 60,
      ammoOf: 'pistol',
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
        return 'Fusil équipé (touche 3).';
      },
    },
    {
      l: '📦 Cartouches × 12',
      d: 'Pour le fusil à pompe.',
      p: 90,
      ammoOf: 'shotgun',
      f: () => {
        if (!player.owned.shotgun) return "!Il te faut un fusil d'abord.";
        player.ammo.shotgun += 12;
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
      f: () => startJob('nuke'),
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
        c.flagged = false;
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
        const v = resale(c);
        if (c.owned) player.cars = player.cars.filter((k) => k !== c.model);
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
      job: '+ pourboire',
      f: () => startJob('grec'),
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
// rachat : moitié du prix neuf selon l'état ; bonus de tuning fixe pour qu'acheter, tuner et revendre ne rapporte rien
const resale = (c) => Math.round((c.m.price || 600) * 0.5 * (0.4 + (0.6 * c.hp) / 100)) + (c.tuned ? 200 : 0);
/** Voiture achetée : une seule à la fois par modèle, garée devant la boutique. */
function spawnOwned(model, sh) {
  for (const c of S.cars) if (c.owned && c.model === model && c !== player.car) c.remove = true;
  const q = curbSpot(sh),
    c = makeCar(model, q.x, q.y, q.a);
  c.owned = true;
  c.parked = true;
  S.cars.push(c);
}
const carItems = () =>
  Object.keys(MODELS)
    .filter((k) => MODELS[k].tier || MODELS[k].cat)
    .sort((a, b) => MODELS[a].price - MODELS[b].price)
    .map((k) => {
      const m = MODELS[k];
      return {
        icon: iconOf(m),
        l: m.name,
        d: `« ${m.nick} »`,
        tab: m.cat ? CATS[m.cat] : '⭐'.repeat(m.tier) + ' ' + TIER[m.tier],
        stats: carStats(m),
        p: m.price,
        ownCar: k,
        f: () => {
          player.cars.push(k);
          spawnOwned(k, S.shop);
          return "Elle t'attend devant. Perdue ou cramée ? Ressors-la ici (🔑 Mes voitures) ou au garage.";
        },
      };
    });
const outItems = () =>
  player.cars.map((k) => ({
    l: '🔑 Sortir : ' + MODELS[k].name,
    d: "Ta voiture, réparée et garée devant. Même si tu l'as cramée.",
    p: 0,
    f: () => {
      if (player.car && player.car.owned && player.car.model === k) return "!T'es assis dedans, champion.";
      spawnOwned(k, S.shop);
      return 'Elle est devant, comme neuve.';
    },
  }));
// listes calculées à l'ouverture : la concession suit MODELS, le garage les voitures possédées
const RUDE = [
  "!Le serveur passe trois fois sans te voir. Un petit « s'il vous plaît », peut-être ?",
  "!« Je ne suis pas un chien, monsieur. » Essaie avec « s'il vous plaît ».",
  '!Le serveur essuie le même verre depuis 5 minutes. Il attend la formule de politesse.',
];
const politeOnly = (list) =>
  list.map((it, i) => (i === 0 ? it : { ...it, f: () => (S.polite ? it.f() : pick(RUDE)) }));
const items = (kind) =>
  kind === 'concession'
    ? [...carItems(), ...outItems().map((it) => ({ ...it, tab: '🔑 Mes voitures' }))]
    : kind === 'garage'
      ? [...ITEMS.garage, ...outItems()]
      : kind === 'cafe'
        ? politeOnly(ITEMS.cafe)
        : typeof ITEMS[kind] === 'function'
          ? ITEMS[kind]()
          : ITEMS[kind];
const shopEl = document.getElementById('shop'),
  stabs = document.getElementById('stabs'),
  slist = document.getElementById('slist'),
  smsg = document.getElementById('smsg');
/** Arme déjà possédée : on ne la revend pas (les munitions s'achètent à part). */
const isOwned = (it) =>
  (!!it.own && !!player.owned[it.own]) ||
  (!!it.ownCar && player.cars.includes(it.ownCar)) ||
  (!!it.ownHome && player.homes.includes(it.ownHome)) ||
  (!!it.look && player.look === it.look);
function openShop(sh) {
  if (S.event?.closed?.includes(sh.kind))
    return toast(`${S.event.icon} « Fermé pour congés annuels, réouverture le 1er septembre. »`);
  if (sh.kind === 'boulangerie' && weekday(S.day) === 0)
    return toast('🥖 Fermé le lundi. Évidemment. Il y en a une autre à deux rues... fermée aussi ?');
  if (sh.kind === 'fripes' && S.event?.id === 'soldes' && !S.event.queued) {
    S.event.queued = true;
    S.clock += 1;
    toast('🏷️ Premier jour des soldes : une heure de file, des coudes et un pull à 70 %.');
  }
  S.polite = false;
  if (sh.kind === 'casino' || sh.kind === 'bonneteau') return openCasino(sh);
  if (sh.kind === 'banque') return openBank(sh);
  if (sh.kind === 'metro') return openMetro(sh);
  if (sh.kind === 'services') return openGuide(sh);
  S.shop = sh;
  S.shopTab = null;
  mouse.down = false;
  renderShop();
  shopEl.classList.remove('hidden');
}
const TIER = ['', 'Populaire', 'Familiale', 'Sportive', 'Premium', 'Hypercar'];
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
const CATS = { moto: '🏍️ Deux-roues', util: '🚐 Utilitaires', lourd: '🚛 Poids lourds' };
const CAT = { 1: '🔪 Mêlée', 2: '🔫 Pistolets', 3: '🎯 Fusils', 4: '🪖 Automatiques', 5: '💣 Explosifs' };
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
// l'armurerie est rangée par catégorie d'arme (calculé à l'ouverture : WDEF n'existe pas encore au chargement)
function decorate(kind, list) {
  if (kind !== 'armurerie') return list;
  for (const it of list) {
    const w = it.own || it.ammoOf;
    it.tab ??= w ? CAT[WDEF[w].cat] : '🦺 Protection';
    if (it.own && !it.stats) it.stats = weaponStats(it.own);
  }
  return list;
}
/** Articles du rayon courant. */
function shelf() {
  const all = decorate(S.shop.kind, items(S.shop.kind)),
    tabs = [...new Set(all.map((it) => it.tab).filter(Boolean))],
    tab = tabs.includes(S.shopTab) ? S.shopTab : tabs[0];
  return { tabs, tab, list: tab ? all.filter((it) => it.tab === tab) : all };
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
  if (it.price) return player.car ? '+' + fmt(resale(player.car)) + ' €' : '-';
  if (it.job && S.job) return 'en cours';
  if (it.job && !it.p) return it.job;
  return it.p ? fmt(costOf(it).ttc) + ' €' : 'Gratuit';
}
/** Prix à payer : taxes comprises pour un achat ; un boulot, une mise ou un virement ne prennent pas de TVA. */
const costOf = (it) => {
  if (it.job || it.price) return priceTTC(it.p, 0);
  const rate = tvaRate(S.shop.kind),
    // soldes et pénuries : seulement sur ce qui se vend (pas sur une dette d'impôt)
    m = it.ownHome || !rate ? 1 : priceMult(S.event, S.shop.kind, rate === 0.2);
  return priceTTC(r2(it.p * m), rate, it.ownCar ? malus(MODELS[it.ownCar]) : 0);
};
/** Ligne de taxes sous un article (vide si rien n'est taxé). */
function taxLine(it) {
  const c = costOf(it);
  if (!it.p || (!c.tva && !c.extra)) return '';
  const what = S.shop.kind === 'immo' ? 'frais de notaire' : 'TVA';
  return `HT ${fmt(c.ht)} € + ${what} ${fmt(tvaRate(S.shop.kind) * 100)} %${c.extra ? ` + malus écolo ${fmt(c.extra)} €` : ''}`;
}
function renderShop() {
  const sh = S.shop,
    { tabs, tab, list } = shelf();
  document.getElementById('sname').textContent = sh.name;
  document.getElementById('smoney').textContent = fmt(player.money) + ' €';
  document.getElementById('sdesc').textContent =
    (typeof SHOPDESC[sh.kind] === 'function' ? SHOPDESC[sh.kind]() : SHOPDESC[sh.kind]) +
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
    ...list.map((it, i) => {
      const owned = isOwned(it),
        poor = !owned && player.money < costOf(it).ttc,
        b = el('button', 'item' + (owned ? ' owned' : '') + (poor ? ' poor' : ''));
      b.disabled = owned || poor || (it.car && !player.car);
      // icône : champ dédié, ou premier mot du libellé quand c'est un emoji
      const [first, ...rest] = it.l.split(' '),
        hasEmoji = !it.icon && !/[\p{L}\p{N}]/u.test(first),
        top = el('div', 'top');
      top.append(
        el('span', 'ic', it.icon || (hasEmoji ? first : '🛒')),
        el('span', 'k', i < 9 ? String(i + 1) : ''),
      );
      b.append(top, el('span', 'nm', hasEmoji ? rest.join(' ') : it.l), el('small', null, it.d));
      const tl = taxLine(it);
      if (tl) b.append(el('small', 'tx', tl));
      if (it.stats) {
        const st = el('div', 'stats');
        for (const [label, v, txt] of it.stats) {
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
function buy(i) {
  const it = shelf().list[i];
  if (!it) return;
  if (isOwned(it)) {
    smsg.textContent = it.own ? "Tu l'as déjà. Les munitions sont juste en dessous." : "Tu l'as déjà.";
    return;
  }
  if (it.car && !player.car) {
    smsg.textContent = 'Viens avec une voiture, champion.';
    return;
  }
  const c = costOf(it);
  if (player.money < c.ttc) {
    smsg.textContent = "T'as pas les sous, mon grand.";
    return;
  }
  let r = it.f();
  if (typeof r === 'string' && r[0] === '!') {
    smsg.textContent = r.slice(1);
    return;
  }
  player.money = r2(player.money - c.ttc);
  player.fisc.tva = r2(player.fisc.tva + c.tva);
  if (c.tva || c.extra)
    r =
      (r || pick(['Merci, bonne journée !', 'Et avec ceci ?', 'À la prochaine !'])) +
      ` (dont ${fmt(c.tva)} € de ${S.shop.kind === 'immo' ? 'frais de notaire' : 'TVA'}${c.extra ? ` et ${fmt(c.extra)} € de malus écologique` : ''})`;
  sfxCoin();
  if (it.leave) {
    closeShop();
    toast(r);
    return;
  }
  renderShop();
  smsg.textContent = r || pick(['Merci, bonne journée !', 'Et avec ceci ?', 'À la prochaine !']);
}
function closeShop() {
  S.shop = null;
  shopEl.classList.add('hidden');
  smsg.textContent = '';
}
document.getElementById('sclose').onclick = closeShop;
// secret : au tabac, cliquer sur la description fait ramasser la monnaie tombée derrière le comptoir (aucun indice en jeu)
let lastTip = 0;
document.getElementById('sdesc').onclick = () => {
  const now = performance.now();
  if (S.shop?.kind !== 'tabac' || now - lastTip < 80) return; // ~12 clics par seconde au plus
  lastTip = now;
  player.money += 1;
  document.getElementById('smoney').textContent = fmt(player.money) + ' €';
  sfxBeep(2600 + Math.random() * 500, 0.015, 'sine', 0.015);
};

export { JOKES, NEWS, buy, closeShop, openShop, shopTab };
