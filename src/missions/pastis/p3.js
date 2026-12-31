// P3. Témoin à décharge : escorter Gégé, témoin bavard. En route, une embuscade, puis Pastis retourne sa veste :
// « amenez-le aux docks ». Le lieu où l'on conduit Gégé décide : aux docks, la police se retourne contre nous ; à la
// préfecture, ce sont les hommes de main qui se vengent. Le choix est gardé dans story.flags.gege pour la finale.
import { blocks } from '../../world/city.js';
import { findRoute } from '../../world/gps.js';
import { SHOPS } from '../../world/places.js';
import { PARK } from '../../world/layout.js';
import { chatter, dist, posOf, teamDist } from './common.js';

const block = (name) => blocks.flat().find((b) => b.name === name);
const OBERKAMPF = block('Oberkampf');
const LATIN = block('Quartier Latin');
const DOCKS_B = block('Les Docks de Saint-Ouen');
const PREF = SHOPS.find((s) => s.kind === 'prefecture');

const GEGE_AT = { x: OBERKAMPF.x0 + 300, y: OBERKAMPF.y1 - 20 };
const DEUCHE = { x: GEGE_AT.x + 80, y: OBERKAMPF.y1 + 18, a: Math.PI };
const PLANQUE = { x: LATIN.x0 + 300, y: LATIN.y0 + 20 };
const PLANQUE_DEUCHE = { x: PLANQUE.x + 80, y: LATIN.y0 - 18, a: 0 };
const DEUCHE_HP = 180; // increvable, comme son propriétaire
const DOCKS = { x: DOCKS_B.x1 - 130, y: DOCKS_B.y1 - 180 };
const PREF_DOOR = { x: PREF.dx, y: PREF.dy };

const GEGE = { name: 'Gégé', emoji: '🍺', color: '#4a7c59' };
const LORGNON = { name: 'Inspectrice Lorgnon', emoji: '🕵️', color: '#6b4c9a' };
const LORGNON_LOOK = { shirt: '#6b4c9a', pants: '#20202a', hair: '#222', hairStyle: 'long', size: 0.98 };
const THUG = { shirt: '#20262e', pants: '#111', hairStyle: 'chauve', size: 1.14 };
const SECOND_WAVE = ['veng0', 'veng1', 'vcar0', 'vcar1'];

const CHATTER = [
  'Moi je dis jamais rien. Sauf quand on me demande. Ou pas.',
  'Une fois, j’ai vu un pigeon encaisser un chèque. Véridique.',
  'Le commandant doit quarante euros à mon cousin. Je dis ça, je dis rien.',
  'J’ai témoigné contre mon boucher. Il ne m’a toujours pas pardonné.',
  'Tu conduis comme ma tante. Elle n’a plus le permis.',
  'On s’arrête pour un demi ? Non ? Un tout petit ?',
  'Les Moretti m’ont prêté une tondeuse. Jamais rendue. C’est moi qu’on accuse.',
];
const WAVERING = [
  'La préfecture, c’est à côté d’Oberkampf. Je dis ça, je dis rien.',
  'Aux docks, on ne témoigne que de la main. En coulant.',
  'Tu peux encore faire le bon choix. Ou le choix riche.',
  'L’inspectrice a des petits gâteaux. Les Moretti ont du béton.',
];

/** Point à `d` unités le long de l'itinéraire, avec le cap de la rue à cet endroit. */
function along(road, d) {
  for (let i = 1; i < road.length; i++) {
    const a = road[i - 1],
      b = road[i],
      len = dist(a, b);
    if (d <= len || i === road.length - 1) {
      const k = len ? Math.min(1, d / len) : 1;
      return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, a: Math.atan2(b.y - a.y, b.x - a.x) };
    }
    d -= len;
  }
  return { ...road[0], a: 0 };
}

/** Faux si Gégé est tombé : la mission échoue. */
function gegeSafe(m) {
  const g = m.get('gege');
  if (!g || g.alive) return true;
  m.fail('Gégé a fini de parler. Définitivement.');
  return false;
}
const gegeNear = (m, p, r) => {
  const g = m.get('gege');
  return !!g && dist(g, p) < r;
};
const gegeChats = (m, dt, lines, every) => chatter(m, dt, GEGE, lines, every, 'gege');
/** Vrai quand plus aucun poursuivant n'est à craindre : au tapis, ou semé. */
const shaken = (m, keys, far) =>
  keys.every((k) => {
    const a = m.get(k);
    return !a || !a.alive || teamDist(m, a) > far;
  });
/** Gégé et sa 2CV : chez lui, ou devant la planque quand on reprend après un échec. */
function spawnGege(m, at = GEGE_AT, park = DEUCHE) {
  m.ally('gege', {
    at,
    follow: false,
    hp: 160,
    look: { shirt: '#4a7c59', pants: '#5a4632', hair: '#7a5c3a', size: 1.02 },
  });
  m.car('deuche', { model: 'deuxcv', at: park, angle: park.a, driver: false, hp: DEUCHE_HP });
}

/** Gégé monte la garde sur son trottoir tant qu'on ne l'a pas rejoint ; vrai quand il se met à suivre. */
function meet(m) {
  const g = m.get('gege');
  if (!g || m.vars.following || teamDist(m, g) >= 90) return false;
  m.vars.following = true;
  m.order('gege', { follow: true, say: 'En route !' });
  return true;
}

/** La destination la plus proche du meneur : préfecture ou docks. */
const dropPoint = (m) => {
  const me = posOf(m.pl);
  return dist(me, PREF_DOOR) < dist(me, DOCKS) ? PREF_DOOR : DOCKS;
};

/** Le barrage des Moretti, en travers de la rue, sur la route de la planque. */
function ambush(m) {
  const me = posOf(m.pl);
  const at = along(findRoute(me.x, me.y, PLANQUE.x, PLANQUE.y).road, 520);
  m.vars.ambush = { x: at.x, y: at.y };
  const [ux, uy] = [Math.cos(at.a), Math.sin(at.a)];
  m.car('barrage', { model: 'sandero', at, angle: at.a + Math.PI / 2, driver: false, locked: true });
  // deux tireurs de part et d'autre, un troisième à la batte derrière la voiture
  for (const [i, [side, depth]] of [
    [-56, 30],
    [56, 30],
    [0, 60],
  ].entries())
    m.foe(`truand${i}`, {
      at: { x: at.x + ux * depth - uy * side, y: at.y + uy * depth + ux * side },
      weapon: i < 2 ? 'pistol' : 'bat',
      hp: 52,
      look: THUG,
    });
}

/**
 * La deuxième vague, après la préfecture : des gros bras à pied, puis une Clio par joueur (deux au plus). Assez loin pour
 * laisser le temps de remonter en voiture ou de se mettre à couvert.
 */
function revenge(m) {
  const me = posOf(m.pl);
  const road = findRoute(me.x, me.y, DOCKS.x, DOCKS.y).road;
  // à la reprise, la 2CV est restée à la planque : une autre attend le long du trottoir, tournée du bon côté
  if (!m.get('deuche')) {
    const at = along(road, 60),
      k = (me.y - at.y) * Math.cos(at.a) - (me.x - at.x) * Math.sin(at.a) > 0 ? 1 : -1;
    m.car('deuche', {
      model: 'deuxcv',
      at: { x: at.x - Math.sin(at.a) * k * PARK, y: at.y + Math.cos(at.a) * k * PARK },
      angle: at.a + Math.PI,
      driver: false,
      hp: DEUCHE_HP,
    });
  }
  // seul, une seule Clio : à deux, elles coincent la voiture entre leurs pare-chocs
  for (const [i, d] of [1300, 1550].slice(0, m.team.length > 1 ? 2 : 1).entries()) {
    const at = along(road, d);
    // moins vite qu'une 2CV à fond : on peut les semer avec la voiture de Gégé
    m.car(`vcar${i}`, { model: 'clio', at, angle: at.a + Math.PI, mode: 'chase', hp: 90, speed: 54 });
  }
  for (const i of [0, 1])
    m.foe(`veng${i}`, { at: along(road, 540 + i * 60), weapon: i ? 'pistol' : 'bat', hp: 52, look: THUG });
}

/** Gégé aux mains des Moretti : la prime pleine, et toute la police aux trousses. */
function deliver(m) {
  m.say(GEGE, 'Traître ! Et moi qui allais te payer un demi !');
  m.call('pastis', ['Parfait.', 'Gégé part pour un long séjour à la campagne, sans téléphone.']);
  m.remove('gege');
  m.remove('lorgnon');
  // 7 délits : trois étoiles
  m.wanted(7, 'Enlèvement d’un témoin');
  m.say(LORGNON, 'On vous a vus. Toute la préfecture est à vos trousses.');
  m.next('fuite');
}

/** Gégé au guichet : casier effacé, et les Moretti se vengent. */
function protect(m) {
  m.say(GEGE, 'Je le savais ! Toi, tu as une tête d’honnête. Une petite tête, mais honnête.');
  m.remove('gege');
  m.remove('client0');
  m.remove('client1');
  m.clearWanted();
  m.say(LORGNON, 'Gégé, asseyez-vous. Commencez par le début. Non, pas par votre naissance.');
  m.call('pastis', ['Tu m’as fait ça, À MOI ?', 'À trois semaines de La Baule ! Réglez-lui son compte !']);
  m.next('vengeance');
}

export default {
  id: 'p3',
  title: 'Témoin à décharge',
  pitch: 'Gégé a tout vu, et il parle. Beaucoup. Le commandant veut qu’il arrive entier. Pour l’instant.',
  reward: 9000,
  risk: 'élevé',
  coop: true,
  total: 4,
  first: 'gege',
  place: 'docks', // partagé avec d'autres missions aux Docks
  setup(m) {
    m.lend('pistol', 24);
    if (m.resume) return m.say('pastis', 'Deuxième chance. Ne la gaspille pas comme la première.');
    Object.assign(m.vars, { wait: 0, following: false });
    spawnGege(m);
    m.call('pastis', [
      'Gégé, à Oberkampf. Il a vu des choses.',
      'Mène-le à la planque. Prends ça, au cas où. Qu’il ne lui arrive rien.',
    ]);
  },
  cleanup(m, issue) {
    if (issue === 'win') return;
    const g = m.get('gege');
    m.sms(
      'pastis',
      g && !g.alive
        ? 'Gégé est tombé ?! Je voulais qu’il arrive vivant quelque part. N’importe où. Pas ça.'
        : issue === 'arrest'
          ? 'Arrêté avec un témoin dans la 2CV ? Tu es un génie. Je démissionne de toi.'
          : 'Échec complet. Si on te demande, on ne s’est jamais vus.',
    );
  },
  steps: {
    gege: {
      n: 1,
      text: 'Va chercher Gégé à Oberkampf',
      hint: 'Approche-toi de lui. Sa 2CV est garée à côté.',
      target: (m) => {
        const g = m.get('gege') || GEGE_AT;
        return { x: g.x, y: g.y, label: 'Gégé' };
      },
      time: 4 * 60 * 60,
      update(m) {
        if (!gegeSafe(m) || !meet(m)) return;
        m.say(GEGE, 'Ah, c’est toi l’escorte ? J’ai pris ma glacière. Prends la 2CV, moi je marche pas.');
        m.next('planque');
      },
    },
    planque: {
      n: 2,
      text: 'Conduis Gégé à la planque',
      hint: 'F : monter dans un véhicule. Gégé te suit et monte avec toi.',
      target: () => ({ x: PLANQUE.x, y: PLANQUE.y, label: 'Planque du Quartier Latin' }),
      time: 6 * 60 * 60,
      update(m, dt) {
        if (!gegeSafe(m)) return;
        gegeChats(m, dt, CHATTER);
        // c'est Gégé qu'on suit : un équipier resté derrière ne compte pas
        const g = m.get('gege');
        if (g && (dist(g, GEGE_AT) > 900 || dist(g, PLANQUE) < 900)) m.next('embuscade');
      },
    },
    embuscade: {
      n: 2,
      text: 'Passe l’embuscade : fonce ou nettoie',
      hint: 'Force le barrage, contourne-le, ou mets les tireurs au tapis. Protège Gégé.',
      target: (m) => ({ x: m.vars.ambush.x, y: m.vars.ambush.y, label: 'Embuscade' }),
      time: 5 * 60 * 60,
      enter(m) {
        m.vars.wait = 0;
        ambush(m);
        m.say(GEGE, 'Les Moretti ! Ils ont sorti la Sandero ! C’est du sérieux !');
        m.news('Des messieurs armés barrent une rue. La préfecture « évalue la situation ».');
      },
      update(m, dt) {
        if (!gegeSafe(m)) return;
        m.vars.wait += dt;
        const g = m.get('gege');
        if (g && g.hp < g.maxHp && !m.vars.ouch) {
          m.vars.ouch = true;
          m.say(GEGE, 'Ils ont troué ma glacière ! Y avait le pâté de ma mère dedans !');
        }
        // passé, et pas seulement reparti en sens inverse
        const past = g && dist(g, PLANQUE) < dist(m.vars.ambush, PLANQUE) && dist(g, m.vars.ambush) > 700;
        if (!m.alive('truand') || past) m.next('abri');
      },
    },
    abri: {
      n: 2,
      text: 'Mets Gégé à l’abri à la planque',
      hint: 'Le barrage est derrière toi. Gégé doit arriver entier.',
      target: () => ({ x: PLANQUE.x, y: PLANQUE.y, label: 'Planque du Quartier Latin' }),
      time: 6 * 60 * 60,
      update(m, dt) {
        if (!gegeSafe(m)) return;
        gegeChats(m, dt, CHATTER);
        if (!gegeNear(m, PLANQUE, 260)) return;
        m.say(GEGE, 'C’est ça, la planque ? Il y a mon nom sur la sonnette. En gros.');
        m.next('choisir');
      },
    },
    choisir: {
      n: 3,
      checkpoint: true,
      text: (m) =>
        m.vars.following
          ? 'Aux docks (Pastis) ou à la préfecture (Lorgnon) ?'
          : 'Reprends Gégé devant la planque',
      hint: (m) =>
        m.vars.following
          ? 'Le lieu décide. Docks : grosse prime, la police. Préfecture : moins d’argent, casier effacé.'
          : 'Approche-toi de lui. Sa 2CV est garée à côté.',
      target: (m) =>
        m.vars.following
          ? { x: DOCKS.x, y: DOCKS.y, label: 'Docks (Pastis)' }
          : { x: PLANQUE.x, y: PLANQUE.y, label: 'Gégé' },
      time: 7 * 60 * 60,
      enter(m) {
        for (const k of ['truand0', 'truand1', 'truand2', 'barrage']) m.remove(k);
        // au point de reprise, Gégé attend devant la planque : on repasse le prendre
        if (!m.get('gege')) {
          m.vars.following = false;
          spawnGege(m, PLANQUE, PLANQUE_DEUCHE);
        }
        // les deux camps attendent : on les voit sur la carte
        m.walker('lorgnon', { at: PREF_DOOR, path: [PREF_DOOR], look: LORGNON_LOOK, marker: 'ally' });
        for (const i of [0, 1])
          m.foe(`client${i}`, {
            at: { x: DOCKS.x + 40, y: DOCKS.y - 30 + i * 60 },
            weapon: 'fists',
            aggressive: false,
            look: THUG,
          });
        m.call('pastis', [
          'Changement de programme.',
          'Finalement, amenez-le aux docks. Des amis l’attendent.',
        ]);
        m.say(GEGE, 'AUX DOCKS ? Personne ne revient des docks ! Enfin, sauf les dockers.');
        m.sms(LORGNON, 'Gégé avec vous ? La préfecture vous attend. Guichet 12. Casier effacé, parole.');
      },
      update(m, dt) {
        if (!gegeSafe(m)) return;
        meet(m);
        gegeChats(m, dt, WAVERING, 10 * 60);
      },
      use: {
        at: dropPoint,
        r: 60,
        hint: 'E - Faire descendre Gégé',
        hold: 60,
        do(m) {
          const to = dropPoint(m);
          if (!gegeNear(m, to, 240)) return m.say(GEGE, 'Attends-moi ! Je suis là-bas, moi.');
          if (to === DOCKS) deliver(m);
          else protect(m);
        },
      },
    },
    fuite: {
      n: 4,
      text: 'Sème la police',
      hint: 'La préfecture se venge : reste hors de vue jusqu’à perdre les étoiles.',
      target: () => null,
      time: 8 * 60 * 60,
      enter(m) {
        m.vars.wait = 0;
        m.news('Un témoin disparaît la veille de son audition. « Coïncidence », dit un commandant.');
      },
      update(m, dt) {
        m.vars.wait += dt;
        if (m.vars.wait < 60 || m.pl.wanted > 0) return;
        m.sms(
          'pastis',
          m.stats?.civHits > 0
            ? 'Payé. La Baule me tend les bras. Et toi, arrête d’écraser des passants.'
            : 'La Baule me tend les bras. Tu es un salaud, mais un salaud ponctuel.',
        );
        m.win({ note: 'Gégé livré : la prime des Moretti', flags: { gege: 'livre' } });
      },
    },
    vengeance: {
      n: 4,
      checkpoint: true,
      text: 'Échappe aux hommes de main',
      hint: 'Remonte vite dans la 2CV et sème-les, ou corrige les Moretti à couvert. La police laisse faire.',
      target: () => null,
      time: 5 * 60 * 60,
      enter(m) {
        Object.assign(m.vars, { wait: 0, met: false });
        revenge(m);
        m.news('Règlement de comptes en Clio devant la préfecture. Un commandant « très occupé ».');
      },
      update(m, dt) {
        m.vars.wait += dt;
        // ils partent de loin : on ne les a semés qu'une fois rattrapé, ou s'ils n'y arrivent pas
        m.vars.met ||= ['vcar0', 'vcar1'].some((k) => m.get(k) && teamDist(m, m.get(k)) < 450);
        if (!shaken(m, SECOND_WAVE, 900) || (m.vars.wait < 25 * 60 && !m.vars.met && m.alive('vcar'))) return;
        m.clearWanted();
        m.say(GEGE, 'Au fait, merci ! Je leur raconte tout. Même le coup du pigeon.');
        m.sms('pastis', 'Une arrestation est prévue chez moi demain. Je ne te salue pas.');
        m.win({ bonus: -3000, note: 'Gégé sauvé : casier effacé', flags: { gege: 'sauve' } });
      },
    },
  },
};
