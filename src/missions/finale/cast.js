// Personnages de la finale et répliques qui dépendent des choix passés (drapeaux de pl.story.flags) (pur).
import dede from '../dede/index.js';
import josiane from '../josiane/index.js';
import pastis from '../pastis/index.js';
import rocco from '../rocco/index.js';

const VASSELIN = { name: 'Maire Vasselin', emoji: '🎩', color: '#8e6cc0' },
  VIGILE = { name: 'Vigile de Vasselin', emoji: '🕶️', color: '#7a5cc7' },
  CRS = { name: 'CRS', emoji: '🛡️', color: '#5b7bb5' },
  GEGE = { name: 'Gégé', emoji: '🗣️', color: '#c9a227' },
  KEVIN = { name: 'Kevin', emoji: '🧢', color: '#3fa7d6' };

const MAYOR_LOOK = { shirt: '#2b2b2b', pants: '#2b2b2b', hair: '#ccc', hairStyle: 'court', size: 1.05 },
  GUARD_LOOK = { shirt: '#7a5cc7', pants: '#22242c', stripes: false, hat: 'cap', hatColor: '#22242c' },
  GUEST_LOOKS = [
    { shirt: '#f2f2ee', pants: '#1b1b20', hairStyle: 'court' },
    { shirt: '#b0223b', pants: '#b0223b', hair: '#e3c27a' },
    { shirt: '#1b1b20', pants: '#1b1b20', hair: '#6b4a2a', hat: 'beret' },
  ],
  WAITER_LOOK = { ...rocco.look, shirt: '#f2f2ee', pants: '#1b1b20', hat: null },
  CRS_LOOK = { shirt: '#1b2a4a', pants: '#1b2a4a', helmet: '#1b2a4a', stripes: false, size: 1.06 },
  GEGE_LOOK = { shirt: '#c9a227', pants: '#3b3b3b', hair: '#5a3b20', hairStyle: 'court', size: 0.98 },
  KEVIN_LOOK = { shirt: '#3fa7d6', pants: '#2b2b2b', hair: '#e3b23c', stripes: false, size: 0.95 };

/** Les quatre, dans l'ordre où ils parlent. */
const GANG = { josiane, pastis, rocco, dede };

const flagsOf = (m) => m.pl.story.flags || {};

/** Ce que chacun dit au briefing, selon ce que tu as fait pour lui. */
function briefing(m) {
  const f = flagsOf(m),
    sold = f.contrat === 'vendu';
  if (sold)
    return [
      ['josiane', 'Tiens, revoilà le banquier. On refait le coup, mais cette fois on ne vend rien.'],
      ['pastis', 'Je surveille tes poches. Déformation professionnelle.'],
      ['rocco', 'Je vous pardonne. C’est faux, mais c’est poli.'],
      ['dede', 'HEIN ? Ah c’est toi. J’ai pas envie de t’entendre. De toute façon j’entends pas.'],
    ];
  return [
    [
      'josiane',
      {
        claque: 'Vasselin a encore ma claque sur la joue. Ce soir, je lui sers la deuxième.',
        parfaite: 'Ma baguette a gagné à l’Opéra. Ce soir, c’est son contrat qu’on fait lever.',
      }[f.josiane] ||
        'Vasselin signe Paris Village ce soir, sur une péniche. Des fausses boulangeries, sur MON quai.',
    ],
    [
      'pastis',
      {
        sauve: 'Gégé est en vie grâce à toi. Il parle trop, mais ce soir il parle pour nous.',
        livre: 'Gégé est sorti des docks. Il te cherche. Je dis ça, je dis rien. Enfin si, je le dis.',
      }[f.gege] ||
        'J’ai dit à ma hiérarchie que j’étais à La Baule. Personne n’a vérifié. Personne ne vérifie jamais.',
    ],
    [
      'rocco',
      {
        rocco: 'Avec l’argent de votre copie, je me suis offert un smoking. Je fais le serveur à bord.',
        louvre:
          'Le Louvre a accroché ma copie. J’ai pleuré. Ce soir, je fais le serveur à bord, pour me changer les idées.',
      }[f.toile] || 'Je serai à bord, en serveur. Plateau, sourire, et aucune question.',
    ],
    [
      'dede',
      {
        rallie: 'KEVIN EST AVEC NOUS ! Il a ramené les drones de Vasselin. Pour les faire péter.',
        battu: 'Kevin dirige la sécurité de Vasselin, maintenant. Il a toujours su choisir le mauvais côté.',
      }[f.kevin] || 'LE 14 JUILLET, ÇA PÈTE ! ... Pardon. J’ai pas réglé le volume.',
    ],
  ];
}

/** Ce que dit Vasselin en voyant monter l'équipe, selon ce que Josiane lui a fait. */
const mayorHello = (m) =>
  flagsOf(m).josiane === 'claque'
    ? 'Vous, votre tête me dit quelque chose. Ma joue aussi.'
    : 'Ah, des mécènes ! Paris Village vous remercie. Le péage, c’est à la sortie.';

// réactions à la fin de la partie, quelle qu'en soit la raison (cleanup)
const FAILED = {
  death: ['josiane', 'On t’enterre avec une baguette. Une vraie, pas du PainPain.'],
  arrest: ['pastis', 'Garde à vue ? Je connais le planton. Il ne m’aime pas, mais il me connaît.'],
  timeout: ['dede', 'C’EST FINI ? Déjà ? J’avais même pas allumé.'],
  abort: ['rocco', 'Vous partez ? Je n’ai rien vu. C’est d’ailleurs ma spécialité.'],
  fail: ['josiane', 'Paris Village ouvrira lundi. Il paraît que les baguettes y sortent d’un distributeur.'],
};

/** Ce que disent les quatre quand on vend le contrat : ils te boudent. */
const SULK = [
  ['josiane', 'Vendu. À Vasselin. Je te ferai plus jamais de croissant. Même rassis.'],
  ['pastis', 'Je ne t’ai jamais connu. Et je connais tout le monde.'],
  ['rocco', 'Même moi, je n’aurais pas osé. Enfin si, mais pas à des amis.'],
  ['dede', 'HEIN ? T’AS VENDU ? Même avec une oreille, j’ai entendu.'],
];
const MOCK = [
  'Paris Village ouvrira en juin : le maire remercie « un mécène anonyme, en jogging ».',
  'Paris Village : la première baguette surgelée coûtera 9 €. Un vendeur de contrats s’en frotte les mains.',
];

/** Ce que disent les quatre devant le bouquet. */
function cheers(m) {
  const f = flagsOf(m),
    out = [
      ['dede', 'MESDAMES ET MESSIEURS, LE BOUQUET DE DÉDÉ ! ... J’ai mis tout le camion.'],
      ['josiane', 'Regarde-moi ça. Ça sent le papier brûlé et la liberté. Et un peu le pain grillé.'],
      ['pastis', 'Je n’ai rien vu. Je suis à La Baule. Mais c’est joli, La Baule.'],
      ['rocco', 'Un original qui brûle. Le seul que je n’aie pas copié. Je suis ému.'],
    ];
  if (f.gege === 'sauve')
    out.push([GEGE, 'Je raconterai tout à la télé. Enfin, seulement les belles couleurs.']);
  if (f.kevin === 'rallie')
    out.push([KEVIN, 'Patron, c’est moi qui ai fait le rouge ! Bon, il était bleu au départ.']);
  return out;
}

export {
  CRS,
  CRS_LOOK,
  FAILED,
  GANG,
  GEGE,
  GEGE_LOOK,
  GUARD_LOOK,
  GUEST_LOOKS,
  KEVIN,
  KEVIN_LOOK,
  MAYOR_LOOK,
  MOCK,
  SULK,
  VASSELIN,
  VIGILE,
  WAITER_LOOK,
  briefing,
  cheers,
  flagsOf,
  mayorHello,
};
