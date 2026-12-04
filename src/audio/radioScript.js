// Textes de la radio et du GPS, et voix qui les lisent. Module pur (ni DOM ni Web Audio) : il sert au jeu
// pour savoir quoi jouer, et à tools/radio-voices.mjs pour générer les fichiers audio de chaque réplique.
// Une réplique est { v: voix, t: texte, fx?: 'phone' }. Le fichier joué se déduit de la voix et du texte
// (clipId) : modifier un texte ou une voix demande de relancer `npm run voices`.
import { pick } from '../core/utils.js';

// engine kokoro : voix ff_siwis de Kokoro. engine qwen : Qwen3-TTS, voix créée à partir de sa description
// (design) en lisant la phrase sample ; ce clip de référence (tools/voices/) sert ensuite à lire toutes les
// répliques du personnage avec la même voix. speed > 1 accélère la diction sans changer la hauteur.
const qwen = (design, sample, speed = 1) => ({ engine: 'qwen', design, sample, speed });
const VOICES = {
  anim: { engine: 'kokoro', voice: 'ff_siwis', speed: 1.05 }, // présentatrice de Paname Info
  pub: qwen(
    "Voix off de publicité radio française : homme d'une quarantaine d'années, voix grave, chaleureuse et très enjouée, diction claire, débit rapide, ton commercial exagéré.",
    'Un impact ? Une fissure ? Pas de panique ! Carglace répare, Carglace remplace. Et en plus, les essuie-glaces sont offerts !',
    1.18,
  ),
  pubF: qwen(
    'Voix off de publicité radio : femme de trente ans, voix claire, souriante et pétillante, débit rapide, ton séducteur et un peu exagéré.',
    'Nouveau ! Le parfum qui sent bon Paris. Disponible dès maintenant dans tous les bons magasins.',
    1.12,
  ),
  legal: qwen(
    'Homme qui lit des mentions légales de publicité radio à toute vitesse, voix neutre et monotone, sans respirer.',
    'Offre soumise à conditions, voir en magasin. Un crédit vous engage et doit être remboursé. Vérifiez vos capacités de remboursement avant de vous engager.',
    1.6,
  ),
  sante: qwen(
    "Voix masculine posée et sérieuse de message d'intérêt public, ton institutionnel et rassurant, débit normal.",
    'Ceci est un message du ministère de la Santé. Pour votre santé, mangez au moins cinq fruits et légumes par jour.',
    1.08,
  ),
  dj: qwen(
    "Animateur de radio parisien de libre antenne, homme de cinquante ans, voix gouailleuse et pleine d'énergie, un peu moqueur, débit rapide.",
    'Allô Paname, bonsoir ! Le standard est ouvert, vous pouvez râler, on est là pour ça. On prend tout de suite un appel.',
    1.1,
  ),
  musette: qwen(
    'Animateur de radio musette, homme de soixante ans, voix chaleureuse, joviale et un peu chantante, accent parisien populaire.',
    'Bonjour bonjour ! Vous êtes bien sur Radio Musette, et tout de suite, une belle valse pour vous accompagner sur la route.',
    1.08,
  ),
  gps: qwen(
    'Voix féminine de GPS, calme, neutre et posée, diction très claire, débit régulier.',
    'Dans deux cents mètres, au rond-point, prenez la troisième sortie. Puis continuez tout droit.',
  ),
  // auditeurs d'Allô Paname
  josiane: qwen(
    'Femme de soixante-dix ans, voix aiguë et indignée, parisienne qui se plaint au téléphone, débit rapide.',
    "Alors voilà, je vous appelle parce que c'est un scandale, un vrai scandale, et personne ne fait rien !",
    1.1,
  ),
  kevin: qwen(
    'Jeune homme de vingt ans, livreur à vélo, voix décontractée, parle vite avec un ton de banlieue parisienne.',
    "Ouais salut, j'appelle vite fait parce que là j'ai une livraison, mais faut que je vous dise un truc.",
    1.1,
  ),
  gerard: qwen(
    'Vieil homme parisien de quatre-vingts ans, voix un peu rauque, ton nostalgique et râleur, débit normal.',
    'Bonjour, je vous écoute tous les jours. Moi, de mon temps, les choses étaient bien différentes, croyez-moi.',
    1.2,
  ),
  sylvie: qwen(
    'Femme de cinquante ans, voix basse et mystérieuse, ton de conspiration, comme si elle révélait un secret.',
    "Je ne devrais pas vous dire ça à l'antenne. Mais il faut que les gens sachent la vérité.",
    1.08,
  ),
  momo: qwen(
    'Homme de trente-cinq ans, voix chaleureuse et dépitée, parisien sympathique qui raconte ses malheurs.',
    "Salam, bonsoir. Écoute, il m'est arrivé un truc de fou aujourd'hui, tu vas pas me croire.",
    1.1,
  ),
  brigitte: qwen(
    'Boulangère de cinquante-cinq ans, voix énergique et un peu sur la défensive, franc-parler parisien.',
    "Bonjour ! Je vous appelle de ma boulangerie, entre deux fournées, parce qu'il faut que ça se sache.",
    1.1,
  ),
  thierry: qwen(
    'Chauffeur de taxi parisien de soixante ans, voix grave et bourrue, ton blasé et sûr de lui.',
    'Bonjour. Trente ans de taxi dans Paris, moi. Alors les embouteillages, je connais.',
    1.12,
  ),
  lea: qwen(
    'Jeune femme de vingt-cinq ans, voix vive et émotive, un peu dramatique, débit rapide.',
    "Coucou ! Je suis trop contente de passer à la radio, j'ai un message super important à faire passer.",
    1.08,
  ),
};

const L = (v, t, fx) => (fx ? { v, t, fx } : { v, t });
const tel = (v, t) => L(v, t, 'phone');

// FNV-1a 32 bits : nom de fichier stable, qui change dès que le texte ou la voix change.
function clipId(line) {
  const s = JSON.stringify(VOICES[line.v]) + '|' + line.t;
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return line.v + '-' + (h >>> 0).toString(36);
}

/* ---------- contenus partagés avec la boutique (journal, bonbons) ---------- */
const NEWS = [
  'Grève SNCF : les trains roulent... en théorie.',
  'Le prix de la baguette atteint un record historique.',
  'Un Parisien sourit dans le métro : enquête ouverte.',
  'Les radars de Paname ont flashé 12 000 fois ce matin.',
  'Manif place de la République : les merguez sont prêtes.',
  'Un touriste trouve le musée fermé un mardi. Stupeur.',
  "Pénurie de beurre : les croissants en état d'urgence.",
  'Un livreur à vélo bat le record du périph à contresens.',
  'Un pigeon élu meilleur ouvrier de France dans la catégorie fiente de précision.',
  'La mairie annonce de nouvelles pistes cyclables. Sur le périphérique.',
  'Un Parisien trouve une place de parking du premier coup. Il a fondu en larmes.',
  'Le métro ligne 13 bat un nouveau record : 14 passagers au mètre carré.',
  'Fausse alerte à Montmartre : le peintre de rue avait juste fini un tableau.',
  'Un serveur de terrasse aurait souri à un client. La profession dément.',
];
const JOKES = [
  'Quel est le comble pour un boulanger ? Être dans le pétrin.',
  "Que dit un escargot sur le dos d'une tortue ? Youhouuu !",
  'Pourquoi les plongeurs plongent-ils en arrière ? Sinon ils tombent dans le bateau.',
  'Que fait une fraise sur un cheval ? Tagada tagada.',
  "Qu'est-ce qu'un crocodile qui surveille la pharmacie ? Un Lacoste garde.",
  "Pourquoi les poissons détestent l'ordinateur ? À cause du net.",
  'Comment appelle-t-on un chat tombé dans un pot de peinture le jour de Noël ? Un chat-peint de Noël.',
  "Qu'est-ce qui est jaune et qui attend ? Jonathan.",
];

/* ---------- Paname Info ---------- */
const HOURS = Array.from({ length: 24 }, (_, h) =>
  h === 0 ? 'minuit' : h === 12 ? 'midi' : h === 1 || h === 13 ? `${h} heure` : `${h} heures`,
);
const hourLine = (h) => L('anim', `Paname Info, il est ${HOURS[h]}. Les titres.`);

// fragments assemblés à la volée : chaque quartier de la carte est enregistré seul
const zoneLine = (zone) => L('anim', zone + '.');

const TRAFFIC_IN = [
  'Info trafic, on fait le point.',
  'Info trafic, avec nos amis de Bison Malin. Ça commence mal du côté de :',
  'Point route. On vous déconseille fortement le secteur suivant :',
];
const TRAFFIC_OUT = [
  'Ça bouchonne sévère, comptez vingt bonnes minutes de plus.',
  'Un camion de livraison en double file. Évidemment.',
  'Une manifestation de pigeons bloque la chaussée.',
  'Circulation fluide. Non, je rigole.',
  'Un touriste fait demi-tour en plein carrefour. Concert de klaxons garanti.',
  'Un scooter remonte la file sur le trottoir. Rien de nouveau.',
  'Et attention, les radars sont de sortie.',
];
const PERIPH = [
  "Sur le périphérique : c'est rouge, de la porte Maillot à la porte de Bagnolet. Comme d'habitude.",
  "Sur le périph, un canapé a été abandonné sur la voie de gauche. Si c'est le vôtre, il est très confortable.",
  'Sur le périphérique intérieur, ça roule. Sur le périphérique extérieur, ça roule aussi. On vérifie et on revient vers vous.',
];

const METEO = [
  'La météo : grand soleil sur Paname. Grève des nuages reconduite jusqu’à nouvel ordre.',
  'La météo : gris le matin, gris le midi, gris le soir. Bref, un temps parisien.',
  "La météo : averses en fin de journée, pile au moment où vous sortez du bureau. C'est voulu.",
  'La météo : canicule annoncée. Les Parisiens sont priés de râler à l’ombre.',
  'La météo : quelques flocons attendus. Le réseau de bus est déjà paralysé par précaution.',
];

const HOROSCOPE = [
  "L'horoscope. Bélier : une rencontre inattendue au feu rouge. Elle n'a pas son permis.",
  "L'horoscope. Taureau : évitez les placements risqués. Et les places de parking réservées aux livraisons.",
  "L'horoscope. Gémeaux : vous vous sentez poursuivi. C'est sans doute la police.",
  "L'horoscope. Cancer : journée idéale pour acheter une baguette. Comme toutes les autres.",
  "L'horoscope. Lion : votre charisme est au plus haut. Votre compte en banque, au plus bas.",
  "L'horoscope. Vierge : rangez votre voiture. Enfin, rangez-la quelque part où elle n'était pas avant.",
  "L'horoscope. Scorpion : Mercure est rétrograde. Votre embrayage aussi.",
];

// Une pub : la voix off, puis parfois ses mentions légales en accéléré.
const PUBS = [
  [L('pub', 'Baguette Express : votre tradition livrée en moins de dix minutes. Ou presque.')],
  [
    L(
      'pub',
      'Un impact ? Une fissure ? Un pare-brise étoilé après une petite course-poursuite ? Pas de panique ! Carglace répare, Carglace remplace. Et Carglace ne pose pas de questions.',
    ),
    L(
      'legal',
      "Franchise de mille deux cents euros. Ne s'applique pas aux impacts de balles. Offre réservée aux véhicules dont vous êtes à peu près le propriétaire.",
    ),
  ],
  [
    L('pubF', 'Mmmh, mais qui a préparé ce bon tapioca ?'),
    L('pub', "C'est pas moi, c'est Tapiocrak ! Tapiocrak, le tapioca qui croque. Pirate !"),
    L(
      'legal',
      'Pour votre santé, évitez de manger trop gras, trop sucré, trop salé, et trop de tapioca. Www point manger bouger point fr.',
    ),
  ],
  [
    L(
      'pub',
      "Cette semaine chez Burger Roi, la box mystère est à dix euros seulement. Ce qu'il y a dedans ? Même nous, on ne sait pas. Burger Roi : mangez comme un roi, payez comme un manant.",
    ),
    L('legal', 'Pour votre santé, pratiquez une activité physique régulière. Fuir la police compte.'),
  ],
  [
    L(
      'pub',
      "Besoin d'argent pour réparer une voiture qui n'est pas vraiment la vôtre ? Avec Cofidouce, obtenez jusqu'à trois mille euros en quarante-huit heures. Sans justificatif, et sans scrupules.",
    ),
    L(
      'legal',
      "Un crédit vous engage et doit être remboursé. Vérifiez vos capacités de remboursement avant de vous engager. Offre soumise à acceptation. Taux annuel effectif global de quarante-neuf virgule neuf pour cent. Le prêteur dispose d'un délai de rétractation. Vous, non.",
    ),
  ],
  [
    L(
      'pub',
      'Auto-école Permis Facile : le code en une semaine, la conduite en un week-end, le permis en un claquement de doigts. Déjà douze anciens élèves recherchés par la police !',
    ),
  ],
  [
    L(
      'pub',
      'Garage du Rond-Point : on repeint votre voiture en une heure, on change les plaques en dix minutes. Ne nous appelez pas. On vous trouvera.',
    ),
  ],
  [
    L(
      'pubF',
      'Marre des pigeons ? Pigeon Stop, le spray qui fait fuir les pigeons. Attention : fait aussi fuir les touristes, les voisins et la belle-mère.',
    ),
    L('legal', "Ne pas vaporiser sur les agents de la force publique. Ils n'aiment pas ça."),
  ],
  [
    L(
      'pub',
      'La Mutuelle Bancale : on vous assure, on ne vous rassure pas. La Mutuelle Bancale. Et en cas de pépin, bon courage.',
    ),
  ],
  [
    L(
      'pubF',
      "Eau de Périph, le nouveau parfum de Chanelle numéro cinq cents. Des notes de gazole, de pneu brûlé et de croissant chaud. Eau de Périph : l'odeur de la liberté, à trente kilomètres heure.",
    ),
  ],
  [
    L(
      'pub',
      "Grattez, gagnez ! Le Banco du Tabac, jusqu'à cinq cents euros. Et des milliers de petits papiers par terre.",
    ),
    L(
      'legal',
      "Les jeux d'argent et de hasard peuvent être dangereux : pertes d'argent, conflits familiaux, addiction. Le buraliste, lui, va très bien.",
    ),
  ],
  [
    L(
      'pub',
      "Hyper Bazar, porte de Montreuil. Cette semaine : achetez une baguette, et la deuxième est... aussi payante. Hyper Bazar : on n'a rien, mais on l'a en promo.",
    ),
  ],
];

const SANTE = [
  'Pour votre santé, mangez au moins cinq fruits et légumes par jour. La baguette ne compte pas. Même la tradition.',
  "Ceci est un message de l'Assurance Baguette. L'alcool, c'est maximum deux verres par jour, et pas tous les jours. Le vin rouge n'est pas un fruit.",
  'Depuis le début de l’année, cent vingt-sept piétons ont été renversés à Paname. Cent vingt-six par le même conducteur. Sécurité routière : tous touchés, tous concernés, surtout vous.',
  'Au volant, le téléphone, c’est non. La roue des armes non plus. Sécurité routière.',
  'Fumer tue. Rouler à contresens sur le périph aussi. Ceci était un message de la préfecture.',
];

const BLAGUE_IN = ['La blague du jour.', 'Et maintenant, la blague de Jean-Mi, notre stagiaire.'];
const INFO_IN = ['Les autres titres.', 'En bref.', 'On termine par une info insolite.'];

// Flash spécial quand le joueur est recherché : intro, véhicule, quartier, niveau d'alerte.
const WANTED_IN = [
  'Flash spécial. La police recherche activement un individu',
  'On interrompt nos programmes. Un dangereux chauffard sème la panique dans Paname',
  'Alerte enlèvement de baguettes. Un suspect est en fuite',
];
// Forme parlée des véhicules (`name` de MODELS dans entities/vehicles.js).
const CARS = {
  'Renault Clio': "au volant d'une Renault Clio.",
  'Renault Twingo': "au volant d'une Twingo. Oui, une Twingo.",
  'Renault 5': "au volant d'une Renault 5.",
  'Peugeot 206': "au volant d'une Peugeot 206, probablement tunée.",
  'Peugeot 308': "au volant d'une Peugeot 308.",
  'Renault Espace': "au volant d'un Renault Espace. Le véhicule familial idéal pour la cavale.",
  'Citroën 2CV':
    "au volant d'une deux chevaux. La police n'a pas encore réussi à la rattraper. On se demande comment.",
  Scooter: 'sur un scooter, casque non attaché.',
  'Renault Kangoo La Poste': "au volant d'une camionnette de La Poste. Vos colis auront du retard.",
  'Peugeot 5008 Police': "au volant d'une voiture de police. Oui, de police.",
  'Renault Master CRS': "au volant d'un fourgon de CRS. Rien que ça.",
  'Dacia Sandero': "au volant d'une Dacia Sandero. Discret, il faut le reconnaître.",
  'Peugeot 3008': "au volant d'un Peugeot 3008.",
  'Citroën C5': "au volant d'une Citroën C5.",
  'Peugeot 205 GTI': "au volant d'une 205 GTI. Les années quatre-vingt sont de retour.",
  'Renault Clio RS': "au volant d'une Clio RS.",
  'Volkswagen Golf GTI': "au volant d'une Golf GTI.",
  'Renault Mégane RS': "au volant d'une Mégane RS.",
  'Alpine A110': "au volant d'une Alpine A110. Bleue, évidemment.",
  'BMW M3': "au volant d'une BMW M3. Le clignotant est en option.",
  'Audi RS6 Avant': "au volant d'une Audi RS6. Un break, mais un break qui va vite.",
  'Porsche 911': "au volant d'une Porsche 911.",
  'Ferrari SF90': "au volant d'une Ferrari. Rouge. Très rouge.",
  'Lamborghini Aventador': "au volant d'une Lamborghini. Difficile à rater.",
  'Bugatti Chiron': "au volant d'une Bugatti Chiron. Les radars n'ont rien vu passer.",
  'Renault Trafic': "au volant d'un Renault Trafic. L'utilitaire de l'artisan.",
  'Renault Master': "au volant d'un Renault Master.",
  'Renault Trucks D': "au volant d'un camion. Oui, un camion.",
  'Renault Trucks C benne': "au volant d'une benne. Attention aux gravats.",
  'Heuliez GX 337 RATP': "au volant d'un bus de la RATP. Aucun arrêt n'est desservi.",
  'Peugeot 308 BAC': "au volant d'une voiture de la BAC. Volée à la BAC, donc.",
  'Renault Sherpa RAID': "au volant d'un blindé du RAID.",
  'Char Leclerc': "aux commandes d'un char Leclerc. Nous répétons : un char.",
  'Bloc de béton': 'en train de pousser un bloc de béton. On ne cherche plus à comprendre.',
  'Fourgon blindé': "au volant d'un fourgon blindé. Le contenu a disparu avec lui.",
  'Motobécane Mobylette': "sur une mobylette. Le moteur s'entend de loin.",
  'Peugeot PM-01': 'sur une moto Peugeot.',
  'Brough Superior SS100': 'sur une Brough Superior. Une moto de collection, en plus.',
  'Voxan Wattman': 'sur une moto électrique. Silencieuse, mais pas discrète.',
  'Lazareth LM 847': 'sur une Lazareth. Une moto à quatre roues, on ne sait pas trop.',
};
const ON_FOOT = L('anim', 'à pied, et visiblement très pressé.');
const SEEN_AT = L('anim', 'Il a été aperçu en dernier du côté de :');
const LEVEL = [
  null,
  "Niveau d'alerte : un gyrophare. Rien de grave, enfin pour l'instant.",
  "Niveau d'alerte : deux gyrophares. Évitez le secteur.",
  "Niveau d'alerte : trois gyrophares. Restez chez vous.",
  "Niveau d'alerte : quatre gyrophares. Des barrages sont en place.",
  "Niveau d'alerte : cinq gyrophares. L'hélicoptère est de sortie. Que Dieu nous garde.",
];

/** Lignes d'un flash spécial. car : nom du modèle ou null à pied. */
function wantedFlash(car, zone, level) {
  return [
    L('anim', pick(WANTED_IN)),
    car && CARS[car] ? L('anim', CARS[car]) : ON_FOOT,
    SEEN_AT,
    zoneLine(zone),
    L('anim', LEVEL[Math.min(5, Math.max(1, level))]),
  ];
}

// Ordre des rubriques de Paname Info ; le flash spécial s'intercale quand on est recherché.
const PANAME_ROTATION = [
  'titres',
  'pub',
  'trafic',
  'meteo',
  'pub',
  'blague',
  'sante',
  'pub',
  'horoscope',
  'info',
];

/** Lignes d'une rubrique. ctx : { hour, zone } (zone d'un bouchon tirée au hasard par l'appelant). */
function panameSegment(kind, ctx) {
  switch (kind) {
    case 'titres':
      return [hourLine(ctx.hour), L('anim', pick(NEWS))];
    case 'trafic':
      return [
        L('anim', pick(TRAFFIC_IN)),
        zoneLine(ctx.zone),
        L('anim', pick(TRAFFIC_OUT)),
        L('anim', pick(PERIPH)),
      ];
    case 'meteo':
      return [L('anim', pick(METEO))];
    case 'pub':
      return pick(PUBS);
    case 'sante':
      return [L('sante', pick(SANTE))];
    case 'blague':
      return [L('anim', pick(BLAGUE_IN)), L('anim', pick(JOKES))];
    case 'horoscope':
      return [L('anim', pick(HOROSCOPE))];
    default:
      return [L('anim', pick(INFO_IN)), L('anim', pick(NEWS))];
  }
}

/* ---------- Allô Paname : libre antenne ---------- */
const DJ_IN = [
  "Vous êtes sur Allô Paname, la radio où c'est vous qui râlez. Le standard est ouvert, on prend un appel.",
  'Allô Paname, on continue. Le standard explose, on file au téléphone.',
  "Retour sur Allô Paname. Un auditeur est en ligne, et j'ai l'impression qu'il n'est pas content.",
];
const DJ_OUT = [
  'Merci pour votre appel. Restez avec nous, on revient tout de suite.',
  'Bon. Merci. Je crois. On marque une petite pause.',
  'Merci, et bon courage. Vous en aurez besoin. Pause.',
];
const CALLS = [
  [
    L('dj', 'Bonjour Josiane, vous nous appelez de Belleville ?'),
    tel(
      'josiane',
      'Oui, bonjour. Alors voilà. Tous les matins, un pigeon me vole mon croissant sur le balcon. Tous les matins !',
    ),
    L('dj', 'Et vous avez essayé de fermer la fenêtre ?'),
    tel('josiane', "Mais c'est lui qui l'ouvre ! Il a un double des clés, j'en suis sûre."),
  ],
  [
    L('dj', 'Kévin, livreur à vélo, on vous écoute.'),
    tel(
      'kevin',
      "Ouais salut. Je voulais dire aux trottinettes : la piste cyclable, c'est pour les vélos. Et pour les scooters. Et pour moi à contresens. Mais pas pour vous.",
    ),
    L('dj', 'Voilà qui est clair. Merci Kévin.'),
  ],
  [
    L('dj', 'Gérard, soixante-dix-huit ans, Montparnasse. Bonjour Gérard.'),
    tel(
      'gerard',
      "Bonjour. Moi, de mon temps, on roulait en deux chevaux, et on n'avait pas de GPS. On se perdait, et on était heureux.",
    ),
    L('dj', 'Et aujourd’hui, Gérard ?'),
    tel(
      'gerard',
      "Aujourd'hui, je me perds quand même, mais avec une voix qui me dit que je me suis trompé.",
    ),
  ],
  [
    L('dj', 'Sylvie, vous avez une théorie à nous partager, il paraît.'),
    tel(
      'sylvie',
      'Oui. Les pigeons, ce sont des drones du gouvernement. Vous avez déjà vu un bébé pigeon, vous ? Non. Voilà.',
    ),
    L('dj', "Euh. Non, c'est vrai. Merci Sylvie, on va... réfléchir."),
  ],
  [
    L('dj', 'Momo, on vous écoute.'),
    tel(
      'momo',
      "Salam. Tout à l'heure, un fou m'a volé ma voiture au feu rouge. Il m'a même pas laissé récupérer mon sandwich.",
    ),
    L('dj', 'Ah, désolé Momo. Et si le voleur nous écoute : rendez au moins le sandwich.'),
  ],
  [
    L('dj', 'Brigitte, boulangère, rue Oberkampf. Bonjour Brigitte.'),
    tel(
      'brigitte',
      "Bonjour. Je voulais dire que le prix de la baguette, ce n'est pas moi. C'est le beurre, c'est la farine, c'est l'électricité. Et c'est un peu moi aussi.",
    ),
    L('dj', 'Merci pour votre honnêteté, Brigitte.'),
  ],
  [
    L('dj', 'Thierry, chauffeur de taxi depuis trente ans. Bonjour Thierry.'),
    tel(
      'thierry',
      "Bonjour. Je voulais juste dire que tout le monde conduit mal. Sauf moi. Voilà, c'est tout.",
    ),
    L('dj', 'Merci Thierry. Un message fort.'),
  ],
  [
    L('dj', 'Léa, vous voulez faire une dédicace ?'),
    tel(
      'lea',
      "Oui ! Je voudrais faire une dédicace à mon ex, qui m'écoute sûrement. Je lui dédie ce silence.",
    ),
    L('dj', "Ça tombe bien, ici, il n'y a pas de musique. C'est une radio de râleurs, Léa."),
  ],
];

/** Une séquence d'Allô Paname : intro de l'animateur, un appel, conclusion. */
function callSegment(i) {
  return [L('dj', pick(DJ_IN)), ...CALLS[i % CALLS.length], L('dj', pick(DJ_OUT))];
}

/* ---------- Radio Musette : annonces entre deux valses ---------- */
const MUSETTE = [
  "Radio Musette. L'accordéon qui vous suit jusque dans les bouchons.",
  'Vous écoutez Radio Musette. Valse, guinguette, et bord de Marne.',
  'Radio Musette. Tout de suite, une valse. Comme tout à l’heure. Et comme tout à l’heure, elle est très bien.',
  'Sur Radio Musette, on ne parle pas de la circulation. On valse avec.',
];
const musetteLine = () => [L('musette', pick(MUSETTE))];

/* ---------- GPS ---------- */
const GPS_STEPS = Array.from({ length: 10 }, (_, k) => (k + 1) * 10);
/** Consigne vocale : distance arrondie à la dizaine (10 à 100 m), dir 'droite' | 'gauche'. */
function gpsLine(meters, dir) {
  const m = Math.min(100, Math.max(10, Math.round(meters / 10) * 10));
  return L('gps', `Dans ${m} mètres, tournez à ${dir}.`);
}
const GPS_ARRIVED = L('gps', 'Vous êtes arrivé.');

/** Toutes les répliques que le jeu peut jouer, pour générer et vérifier les fichiers audio. */
function allLines(zones) {
  const out = [
    ...HOURS.map((_, h) => hourLine(h)),
    ...zones.map(zoneLine),
    ...[...NEWS, ...JOKES, ...TRAFFIC_IN, ...TRAFFIC_OUT, ...PERIPH, ...METEO, ...HOROSCOPE].map((t) =>
      L('anim', t),
    ),
    ...[...BLAGUE_IN, ...INFO_IN, ...WANTED_IN, ...Object.values(CARS)].map((t) => L('anim', t)),
    ...LEVEL.filter(Boolean).map((t) => L('anim', t)),
    ON_FOOT,
    SEEN_AT,
    ...PUBS.flat(),
    ...SANTE.map((t) => L('sante', t)),
    ...[...DJ_IN, ...DJ_OUT].map((t) => L('dj', t)),
    ...CALLS.flat(),
    ...MUSETTE.map((t) => L('musette', t)),
    ...GPS_STEPS.flatMap((m) => [gpsLine(m, 'droite'), gpsLine(m, 'gauche')]),
    GPS_ARRIVED,
  ];
  const seen = new Set();
  return out.filter((l) => !seen.has(clipId(l)) && seen.add(clipId(l)));
}

export {
  CALLS,
  CARS,
  GPS_ARRIVED,
  JOKES,
  NEWS,
  PANAME_ROTATION,
  VOICES,
  allLines,
  callSegment,
  clipId,
  gpsLine,
  musetteLine,
  panameSegment,
  wantedFlash,
};
