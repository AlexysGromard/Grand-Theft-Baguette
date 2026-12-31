// F « 14 Juillet » : Vasselin signe la concession de Paris Village pendant son gala sur une péniche. Deux renforts sur
// trois, l'entrée en costard ou à l'abordage, Rocco qui coupe la lumière et file avec le contrat, la deuxième vague,
// Vasselin en berline puis en bateau-mouche, et le choix final : brûler le contrat ou le vendre.
// Un point de reprise par acte (checkpoint). Les bateaux sont ceux de la Seine (missions/seine.js, comme R2).
import { S } from '../../core/state.js';
import { hyp, pick } from '../../core/utils.js';
import { ACCESSES } from '../../world/quais.js';
import { BRIDGES, SEINE_ROW } from '../../world/seine.js';
import { LANE, RC } from '../../world/layout.js';
import {
  BOATS,
  abreast,
  carryFallen,
  countAboard,
  exitIn,
  inParis,
  intercept,
  leftParis,
  pickBoat,
  remaining,
} from '../seine.js';
import {
  CRS,
  CRS_LOOK,
  FAILED,
  GANG,
  GEGE,
  GEGE_LOOK,
  GUARD_LOOK,
  KEVIN,
  KEVIN_LOOK,
  MAYOR_LOOK,
  MOCK,
  SULK,
  VASSELIN,
  VIGILE,
  briefing,
  cheers,
  flagsOf,
  mayorHello,
} from './cast.js';
import { FINALE_AT } from './spot.js';
import {
  BLIND,
  COEUR,
  LOOK_UP,
  SEC,
  TRICOLORE,
  alarm,
  calmGala,
  clearGala,
  crossings,
  daze,
  gala,
  gang,
  parkingNear,
  quayAt,
  roadAbreast,
  rockets,
  suspicion,
  tickDaze,
} from './stage.js';
import { clearVans, crewKeys, incoming, sendVans, tickVans, vansLeft } from './waves.js';

const MIN = 60 * SEC;
const SALE = 20000, // la vente paie 60 000 € au lieu de 40 000, une seule fois (jamais en rejouant)
  LOST = 2600, // trop loin de la cible...
  LOST_T = 15 * SEC, // ... trop longtemps : elle est perdue
  SHOW_T = 14 * SEC,
  GALA_T = 40 * SEC, // temps à bord, au moins, pour trouver le contrat
  CREW_T = 60 * SEC, // un fourgon qui n'a toujours pas lâché son équipage est coincé : on le retire
  SNACK = 60, // points de vie rendus entre les deux vagues
  AWAY = 1500, // l'équipe qui s'éloigne plus que cela de Rocco pendant la vague...
  AWAY_T = 20 * SEC, // ... aussi longtemps, l'abandonne
  DOCKED_T = 20 * SEC, // la berline à hauteur de son bateau aussi longtemps : Vasselin est à bord, c'est perdu
  SCARE = 100, // collé à la berline à moins de cela...
  SCARE_T = 10 * SEC, // ... aussi longtemps, le chauffeur prend peur et s'arrête
  BOAT_T = 70 * SEC; // temps dans Paris qu'il reste au bateau de Vasselin quand il y monte, au moins

const here = (pl) => pl.car || pl;
const teamDist = (m, p) =>
  Math.min(...m.team.filter((pl) => !pl.over).map((pl) => hyp(here(pl).x - p.x, here(pl).y - p.y)));
const boatOf = (m) => BOATS[m.vars.boat];
const iena = BRIDGES.find((b) => b.kind === 'iena');
const SHOW = { x: iena.x, y: (RC(SEINE_ROW) + RC(SEINE_ROW + 1)) / 2 }; // au-dessus de l'eau, face au Trocadéro

/** `m.vars.s` : l'état passager d'une étape (jamais gardé au point de reprise), remis à neuf à chaque étape. */
const fresh = (m, extra = {}) => (m.vars.s = { aboard: new Set(), riders: [], track: {}, ...extra });
/** Équipiers à bord du bateau de l'étape. */
const aboardList = (m) => m.team.filter((pl) => m.vars.s.aboard.has(pl));
/** Compte le temps passé loin de la cible ; vrai quand elle est perdue. */
function lost(m, at, dt) {
  const s = m.vars.s;
  s.away = teamDist(m, at) > LOST ? (s.away || 0) + dt : 0;
  return s.away > LOST_T;
}

/* ---------- acte 1 : la bande et les renforts ---------- */
const HELP = {
  jp: { farine: true, flics: true, diversion: false },
  jd: { farine: true, flics: false, diversion: true },
  pd: { farine: false, flics: true, diversion: true },
};
const HELP_SAY = {
  jp: [
    ['josiane', 'Trois sacs de T45 dans le coffre. La meilleure pour aveugler un vigile.'],
    ['pastis', 'Je tiens la radio. Les collègues iront patrouiller ailleurs. À La Baule, par exemple.'],
    ['dede', 'HEIN ? Sans moi ? Bon. Je garde une fusée pour la fin, quand même.'],
  ],
  jd: [
    ['josiane', 'Trois sacs de T45 dans le coffre. La meilleure pour aveugler un vigile.'],
    ['dede', 'Je fais diversion ! Tout le monde regardera en l’air. Moi aussi, j’adore ça.'],
    ['pastis', 'Sans moi ? Très bien. Je ne préviens pas les collègues, alors. Enfin, pas tout de suite.'],
  ],
  pd: [
    ['pastis', 'Je tiens la radio. Les collègues iront patrouiller ailleurs. À La Baule, par exemple.'],
    ['dede', 'Je fais diversion ! Tout le monde regardera en l’air. Moi aussi, j’adore ça.'],
    ['josiane', 'Pas de farine ? Tu vas le regretter. Je garde le four chaud, pour te consoler.'],
  ],
};
function pickHelp(m, id) {
  Object.assign(m.vars, HELP[id]);
  for (const [who, text] of HELP_SAY[id]) m.say(who, text);
  m.next('entree');
}

/* ---------- acte 2 : monter à bord ---------- */
/** Le gala sur la péniche la mieux placée (de nouveau si elle a quitté Paris sans nous). */
function boardGala(m) {
  m.vars.boat = pickBoat(here(m.pl), { kind: 'peniche', stay: 100 * SEC });
  const s = fresh(m),
    hostile = m.vars.how === 'abordage',
    guards = Math.min(5, 3 + Math.max(0, m.team.length - 1) - (m.vars.diversion ? 1 : 0)),
    g = gala(m, m.vars.boat, { hostile, guards });
  Object.assign(s, { riders: g.riders, guards: g.keys, track: { left: remaining(boatOf(m)) } });
}

/* ---------- acte 3 : le contrat, et la coupure ---------- */
/** Rocco coupe la lumière et file : on note où l'attend son scooter (en haut de la rampe la plus proche). */
function blackout(m) {
  const b = boatOf(m),
    bank = b.dir > 0 ? 'S' : 'N',
    ramp = ACCESSES.filter((a) => a.bank === bank).sort(
      (u, v) => Math.abs(u.top - b.x) - Math.abs(v.top - b.x),
    )[0],
    road = RC(bank === 'S' ? SEINE_ROW + 1 : SEINE_ROW);
  Object.assign(m.vars, { rx: Math.round(ramp.top), ry: Math.round(road + LANE) });
  alarm(m, m.vars.s.guards || []);
  m.say('rocco', 'Mesdames et messieurs, petite coupure de courant. Ne bougez pas. Surtout vous.');
  m.say(VASSELIN, 'MON CONTRAT ! Qui a pris mon contrat ? Et mes petits fours ?');
  m.say('rocco', 'Désolé ! Un acheteur m’attend. Rien de personnel, c’est juste beaucoup d’argent.');
  m.news('Coupure de courant sur la péniche du maire : les petits fours ont disparu. Le contrat aussi.');
  m.next('rocco');
}

/* ---------- acte 3 bis : la poursuite de Rocco ---------- */
const ROCCO_RIDER = {
  shirt: GANG.rocco.look.shirt,
  pants: GANG.rocco.look.pants,
  skin: GANG.rocco.look.skin,
  helmet: '#8a7560',
};
function caught(m, how) {
  const s = m.vars.s,
    f = m.get('fuyard') || { x: m.vars.rx, y: m.vars.ry };
  s.caught = { x: f.x, y: f.y };
  m.remove('fuyard');
  m.remove('fuyard.pilote');
  m.ally('rocco', { at: s.caught, look: GANG.rocco.look, hp: 2000, follow: false, marker: 'target' });
  m.say(
    'rocco',
    how === 'colle'
      ? 'Bon, bon ! Vous ne me lâchez pas. C’est presque touchant.'
      : 'PATATRAS. Mon brushing. Mon imper. Ma dignité, mais ça, c’était déjà fait.',
  );
  m.order('rocco', { say: 'Je peux tout expliquer !' });
}

/* ---------- acte 4 : la deuxième vague ---------- */
const VILLAGE = '#7a5cc7';
function vigiles(m) {
  const f = flagsOf(m),
    extra = Math.max(0, m.team.length - 1),
    crew = (i) => [
      { weapon: 'pistol', look: GUARD_LOOK, hp: 70 },
      { weapon: 'bat', look: GUARD_LOOK, hp: 70 },
      ...(extra > i ? [{ weapon: 'shotgun', look: GUARD_LOOK, hp: 70 }] : []),
      ...(extra > 2 + i ? [{ weapon: 'pistol', look: GUARD_LOOK, hp: 70 }] : []),
    ];
  const a = crew(0),
    b = crew(1);
  if (f.gege === 'livre')
    a.push({
      weapon: 'shotgun',
      look: GEGE_LOOK,
      hp: 140,
      say: ['Les docks, c’était pas un cadeau !', 'Témoin à charge !'],
    });
  if (f.kevin === 'battu')
    b.push({
      weapon: 'pistol',
      look: KEVIN_LOOK,
      hp: 150,
      say: ['Revanche, patron !', 'La mutuelle, ça se mérite !'],
    });
  return [
    { key: 'vig0', model: 'fourgon', color: VILLAGE, crew: a },
    { key: 'vig1', model: 'fourgon', color: VILLAGE, crew: b },
  ];
}
function crsVans(m) {
  const extra = Math.max(0, m.team.length - 1),
    crew = () => [
      { weapon: 'shotgun', look: CRS_LOOK, hp: 90 },
      { weapon: 'pistol', look: CRS_LOOK, hp: 90 },
      ...(extra ? [{ weapon: 'pistol', look: CRS_LOOK, hp: 90 }] : []),
    ];
  const list = [{ key: 'crs0', model: 'master', color: '#1b2a4a', crew: crew() }];
  // Pastis en renvoie la moitié ; avec Dédé en plus, qui en détruit un, il en resterait zéro à combattre
  if (!m.vars.flics || m.vars.diversion)
    list.push({ key: 'crs1', model: 'master', color: '#1b2a4a', crew: crew() });
  return list;
}
/** Ceux qui reviennent selon tes choix passés : Gégé et Kevin, de ton côté ou de l'autre. */
function returning(m, at) {
  const f = flagsOf(m);
  if (f.gege === 'sauve') {
    m.ally('gege', {
      at: { x: at.x + 40, y: at.y + 20 },
      look: GEGE_LOOK,
      hp: 220,
      weapon: 'pistol',
      follow: false,
    });
    m.say(GEGE, 'Coucou ! J’ai témoigné toute la journée. Maintenant, je tire. Ça repose.');
  } else if (f.gege === 'livre')
    m.sms(GEGE, 'Tu m’as livré aux docks. Ce soir, je bosse pour Vasselin. Rien de personnel. Enfin si.');
  if (f.kevin === 'rallie') {
    m.ally('kevin', {
      at: { x: at.x - 40, y: at.y + 20 },
      look: KEVIN_LOOK,
      hp: 200,
      weapon: 'pistol',
      follow: false,
    });
    m.say(KEVIN, 'Dédé m’envoie ! Il a dit « couvre-les », ou « ouvre les », j’ai pas bien compris.');
  } else if (f.kevin === 'battu')
    m.sms(KEVIN, 'Chef de la sécu de Vasselin, maintenant. On se revoit tout de suite.');
}
const VANS = ['vig0', 'vig1', 'crs0', 'crs1'];
function startCrs(m) {
  const s = m.vars.s;
  clearVans(m, VANS);
  s.phase = 'crs';
  s.t = 0;
  s.vans = sendVans(m, s.at, crsVans(m));
  m.say(CRS, 'Compagnie, en avant ! Le maire veut le calme. Nous aussi, mais pas ce soir.');
  if (m.vars.flics)
    m.say(
      'pastis',
      'J’ai renvoyé la moitié de la compagnie à la caserne. L’autre moitié ne m’écoute plus depuis 1998.',
    );
  else m.wanted(2, 'Les CRS chargent !');
  m.news('Quai de Seine : les CRS appelés en renfort par le maire. Les touristes filment.');
}

/* ---------- acte 5 : Vasselin en berline, puis en bateau ---------- */
function startEscape(m) {
  const P = here(m.pl),
    b = boatOf(m),
    goal = roadAbreast(b, 300),
    from = crossings(P, 350, 1100).sort(
      (u, v) => hyp(u.x - goal.x, u.y - goal.y) - hyp(v.x - goal.x, v.y - goal.y),
    )[0] || {
      x: P.x + 400,
      y: P.y,
    };
  m.car('berline', {
    model: 'c5',
    color: '#111114',
    at: { x: from.x, y: from.y },
    angle: Math.atan2(goal.y - from.y, goal.x - from.x),
    route: [goal],
    speed: 70,
    hp: 120,
    rider: MAYOR_LOOK,
    marker: 'target',
  });
  // une voiture pour l'équipe, garée tout près
  const park = parkingNear(P);
  m.car('auto', { model: 'golfgti', at: park, angle: park.a, driver: false, marker: false });
}
/**
 * La berline arrêtée, Vasselin saute sur le bateau-mouche le plus proche. `how` : 'casse' (percutée ou criblée :
 * ses gardes sont sonnés, un de moins à bord) ou 'peur' (le chauffeur, serré de trop près, s'est arrêté).
 */
function toBoat(m, how) {
  m.order('berline', { stop: true });
  m.vars.stopped = how === 'casse';
  m.say(
    VASSELIN,
    how === 'casse'
      ? 'Ma berline ! Elle a coûté une école ! ... Capitaine ! Prenez-moi à bord !'
      : 'Chauffeur, vous êtes viré ! ... Capitaine ! À Rouen, et plus vite que ça !',
  );
  m.next('bateau');
}
function shipCrew(m) {
  const b = boatOf(m),
    s = fresh(m, { track: { left: remaining(b) } }),
    n = (m.vars.stopped ? 2 : 3) + Math.min(2, m.team.length - 1),
    posts = [
      ['garde0', 60, -12, 'pistol'],
      ['garde1', -30, 12, 'shotgun'],
      ['garde2', 95, 8, 'pistol'],
      ['garde3', 20, -16, 'pistol'],
      ['garde4', -55, -12, 'pistol'],
    ].slice(0, n);
  s.left0 = s.track.left;
  const add = (key, u, v, opts) => {
    const p = m.foe(key, { at: { x: b.x, y: b.y }, boat: m.vars.boat, offset: { u, v }, ...opts });
    if (p) s.riders.push(p);
  };
  add('vasselin', -b.len / 2 + 30, 0, {
    weapon: 'fists',
    look: MAYOR_LOOK,
    hp: 5000,
    aggressive: false,
    marker: 'target',
  });
  for (const [key, u, v, weapon] of posts) add(key, u, v, { weapon, look: GUARD_LOOK, hp: 70, range: 360 });
  s.guards = posts.map((p) => p[0]);
}
/** Où est la mallette : sur le quai, sinon chez Vasselin à bord. */
function caseAt(m) {
  const s = m.vars.s;
  if (s.quay) return s.quay;
  const v = m.get('vasselin'),
    b = boatOf(m);
  return v?.alive ? { x: v.x, y: v.y } : { x: b.x, y: b.y };
}

/* ---------- acte 6 : brûler ou vendre ---------- */
function decide(m, id) {
  if (id === 'vendre') return sell(m);
  m.next('feu');
}
function sell(m) {
  m.carry(null);
  m.say(VASSELIN, 'Vous êtes raisonnable. Paris Village vous fera une statue. En résine.');
  for (const [who, text] of SULK) m.say(who, text);
  for (const text of MOCK) m.news(text);
  m.win({ bonus: SALE, flags: { contrat: 'vendu' }, note: 'Les quatre te boudent' });
}

export default {
  id: 'f',
  title: '14 Juillet',
  pitch: 'Vasselin signe Paris Village ce soir sur une péniche. Les quatre comptent sur toi.',
  reward: 40000,
  risk: 'maximal',
  coop: true,
  total: 8,
  first: 'bande',
  place: 'seine', // la péniche, les quais et le bateau-mouche : pas deux histoires à la fois sur l'eau
  setup(m) {
    if (!m.resume) Object.assign(m.vars, { farine: false, flics: false, diversion: false, how: '' });
    fresh(m);
    gang(m);
  },
  cleanup(m, issue) {
    if (FAILED[issue]) m.say(...FAILED[issue]);
  },
  steps: {
    bande: {
      n: 1,
      time: 5 * MIN,
      text: 'Retrouve la bande au Trocadéro',
      hint: 'Approche-toi des quatre et maintiens E',
      target: () => ({ ...FINALE_AT, label: 'La bande' }),
      enter(m) {
        for (const [who, text] of briefing(m)) m.say(who, text);
        m.news(
          'Ce soir, gala de Paris Village sur la Seine. Le maire promet « un Paris enfin propre, enfin payant ».',
        );
      },
      use: {
        at: () => FINALE_AT,
        r: 80,
        hold: 30,
        hint: 'E - Écouter le plan',
        do(m) {
          m.choice(
            'Deux renforts sur trois. Qui vient ?',
            [
              { id: 'jp', label: 'Josiane et Pastis : farine et police écartée' },
              { id: 'jd', label: 'Josiane et Dédé : farine et diversion' },
              { id: 'pd', label: 'Pastis et Dédé : police écartée et diversion' },
            ],
            pickHelp,
          );
        },
      },
    },
    entree: {
      n: 2,
      time: 5 * MIN,
      checkpoint: true,
      text: 'Choisis comment monter à bord',
      hint: 'Réponds à l’écran.',
      target: () => ({ ...FINALE_AT, label: 'La bande' }),
      enter(m) {
        m.say(
          'rocco',
          'Les invités montent par le quai bas, en costard. Les autres sautent d’un pont. Je vous ouvre, dans les deux cas.',
        );
        m.choice(
          'Comment monter à bord du gala ?',
          [
            { id: 'invite', label: 'En invité : costard, sourire, par le quai bas' },
            { id: 'abordage', label: 'À l’abordage : on saute d’un pont' },
          ],
          (ctx, id) => {
            ctx.vars.how = id;
            ctx.next('embarquer');
          },
        );
      },
    },
    embarquer: {
      n: 2,
      text: 'Monte à bord de la péniche du gala',
      time: 6 * MIN,
      hint: (m) => {
        const b = boatOf(m),
          when = inParis(b.x) ? ` Elle quitte Paris dans ${exitIn(b)}.` : ' Elle arrive.';
        return m.vars.how === 'invite'
          ? `Attends-la sur le quai bas, saute à bord avec Espace. Ne cours pas, range ton arme.${when}`
          : `Attends-la sur un pont et saute quand elle passe dessous (Espace).${when}`;
      },
      target: (m) => intercept(boatOf(m), here(m.pl), m.vars.how === 'abordage'),
      enter(m) {
        // Josiane en cuisine, Pastis à la radio, Dédé sur les quais : chacun à son poste
        for (const key of ['josiane', 'pastis', 'dede']) m.remove(key);
        if (m.vars.how === 'invite') {
          m.dress('costard'); // prêté : le moteur le reprend à la fin, jamais enregistré
          m.say('rocco', 'Costards de location, rendus demain. Ne tachez rien, surtout pas de sang.');
        } else
          m.say(
            'rocco',
            'À l’abordage ? J’aurais préféré des invités. Bon. Visez les vigiles, pas les canapés.',
          );
        boardGala(m);
      },
      update(m, dt) {
        const s = m.vars.s,
          b = boatOf(m);
        carryFallen(b, s.riders, s.track);
        calmGala(m);
        tickDaze(m, dt, m.vars.how === 'abordage');
        if (countAboard(b, m.team, s.aboard)) return m.next('gala');
        // une péniche qui va quitter Paris laisserait trop peu de temps à bord : le gala repasse avec la suivante
        if (leftParis(b, s.track) || (inParis(b.x) && remaining(b) / b.speed < GALA_T)) {
          m.say(VASSELIN, 'On refait un tour ! La vue est plus belle dans l’autre sens.');
          return boardGala(m);
        }
        // la diversion de Dédé, quand la péniche approche de l'équipe
        if (m.vars.diversion && !s.boom && inParis(b.x) && teamDist(m, b) < 300) {
          s.boom = true;
          rockets(abreast(b, 0), 6, { spread: 60 });
          daze(m, s.guards, LOOK_UP, 12 * SEC);
          m.say('dede', 'REGARDEZ EN L’AIR, BANDE DE NAZES ! ... Pas vous. Vous, vous sautez.');
        }
      },
    },
    gala: {
      n: 3,
      text: (m) =>
        m.vars.how === 'invite'
          ? 'Approche Vasselin et subtilise le contrat'
          : 'Fouille Vasselin : le contrat est sur lui',
      hint: (m) =>
        `${m.vars.how === 'invite' && !m.vars.s.alarm ? 'Marche, garde les poings, et maintiens E à côté de lui.' : 'Les vigiles tirent ! Maintiens E à côté de Vasselin.'} La péniche quitte Paris dans ${exitIn(boatOf(m))}.`,
      target: (m) => {
        const v = m.get('vasselin');
        return v ? { x: v.x, y: v.y, label: 'Vasselin' } : null;
      },
      gauge: (m) =>
        m.vars.how === 'invite' && !m.vars.s.alarm ? { label: 'Méfiance', value: m.vars.s.sus || 0 } : null,
      enter(m) {
        const s = m.vars.s;
        s.shots = m.stats.shots;
        if (m.vars.how === 'invite') {
          m.say(VASSELIN, mayorHello(m));
          m.order('invite0', { say: 'Quel joli costard ! Location ?' });
          if (m.vars.farine)
            m.sms('josiane', 'J’ai remplacé le traiteur PainPain en cuisine. Si ça chauffe, je farine.');
        } else {
          s.alarm = true;
          m.say(VIGILE, 'Abordage ! Protégez le maire ! Et les petits fours !');
          if (m.vars.farine && daze(m, s.guards, BLIND))
            m.say('josiane', 'Livraison de T45 par le hublot ! Respirez pas, ça colle aux poumons.');
          if (!m.vars.flics) m.wanted(1, 'Fusillade sur une péniche !');
        }
      },
      update(m, dt) {
        const s = m.vars.s,
          b = boatOf(m);
        carryFallen(b, s.riders, s.track);
        calmGala(m);
        tickDaze(m, dt, !!s.alarm);
        countAboard(b, m.team, s.aboard);
        if (leftParis(b, s.track)) return m.fail('La péniche a quitté Paris : Vasselin a signé au large.');
        if (s.alarm) return;
        const hurt = s.guards.some((k) => {
            const g = m.get(k);
            return g && g.hp < g.maxHp;
          }),
          sus = suspicion(m, aboardList(m), s.guards, dt);
        if (m.vars.farine && !s.flour && sus > 0.7) {
          s.flour = true;
          s.sus = 0.2;
          daze(m, s.guards, BLIND, 5 * SEC);
          m.say(
            'josiane',
            'Attention, ça va poudrer ! Un sac de T45 dans la ventilation. Vas-y, maintenant.',
          );
          return;
        }
        if (sus >= 1 || hurt || m.stats.shots > s.shots) {
          s.alarm = true;
          alarm(m, s.guards);
          m.say(VIGILE, 'C’est pas des invités, c’est des voyous ! Enfin, d’autres voyous !');
          if (!m.vars.flics) m.wanted(1, 'Bagarre sur la péniche du maire !');
        }
      },
      use: {
        at: (m) => {
          const v = m.get('vasselin');
          return v ? { x: v.x, y: v.y } : null;
        },
        r: 60, // en ligne, le bateau de chaque navigateur peut avoir un peu d'avance sur celui du serveur
        hold: 90,
        hint: 'E - Subtiliser le contrat',
        do: (m) => blackout(m),
      },
    },
    rocco: {
      n: 4,
      checkpoint: true,
      time: 4 * MIN,
      text: (m) =>
        m.vars.s.caught
          ? 'Reprends le contrat à Rocco'
          : 'Rattrape Rocco : il file en scooter avec le contrat',
      hint: (m) =>
        m.vars.s.caught
          ? 'Maintiens E à côté de lui.'
          : 'Couche-le (percute-le, frappe-le) ou colle-lui au train. Une PM-01 attend en haut de la rampe.',
      target: (m) => {
        const r = m.vars.s.caught ? m.get('rocco') : m.get('fuyard');
        return r ? { x: r.x, y: r.y, label: 'Rocco' } : null;
      },
      enter(m) {
        fresh(m, { go: false, press: 0, wait: 0 });
        clearGala(m);
        const at = { x: m.vars.rx, y: m.vars.ry };
        m.car('fuyard', {
          model: 'scooter',
          at,
          angle: 0,
          mode: 'parked',
          hp: 60,
          rider: ROCCO_RIDER,
          marker: 'target',
          color: '#8a7560',
        });
        m.car('moto', {
          model: 'pm01',
          at: { x: at.x - 60, y: at.y },
          angle: 0,
          driver: false,
          marker: false,
        });
        if (m.resume === 'rocco') m.say('rocco', 'On reprend ? Je vous préviens, j’ai fait le plein.');
      },
      update(m, dt) {
        const s = m.vars.s,
          f = m.get('fuyard');
        tickDaze(m, dt);
        if (s.caught) return;
        if (!f || !f.alive) return caught(m, 'tombe');
        s.wait += dt;
        // il démarre quand l'équipe arrive (ou s'il l'attend trop) : jamais semée avant d'avoir pu le voir
        if (!s.go && (teamDist(m, f) < 400 || s.wait > 90 * SEC)) {
          s.go = true;
          m.order('fuyard', { mode: 'flee', speed: 72, say: 'Au revoir, mes amis !' });
          m.news('Course-poursuite sur les quais : un serveur en scooter, un contrat sous le bras.');
        }
        s.press = s.go && teamDist(m, f) < 110 ? s.press + dt : Math.max(0, s.press - dt / 2);
        if (s.press > 8 * SEC) return caught(m, 'colle');
        if (s.go && lost(m, f, dt)) m.fail('Rocco s’est évaporé avec le contrat.');
      },
      use: {
        at: (m) => (m.vars.s.caught ? m.get('rocco') : null),
        r: 50,
        hold: 30,
        hint: 'E - Reprendre le contrat',
        do(m) {
          const r = m.get('rocco');
          m.say(
            'rocco',
            'Tenez. Mais ne vous réjouissez pas : c’est une copie. Vasselin aussi fait faire des copies.',
          );
          m.say('rocco', 'Je suis vexé. Professionnellement. L’original est dans sa mallette, et il file.');
          Object.assign(m.vars, { vx: Math.round(r.x), vy: Math.round(r.y) });
          m.next('vague');
        },
      },
    },
    vague: {
      n: 5,
      checkpoint: true,
      text: (m) =>
        m.vars.s.phase === 'crs'
          ? 'Tiens bon : les CRS chargent'
          : m.vars.s.coming
            ? 'Rejoins Rocco, les vigiles arrivent'
            : 'Repousse les vigiles de Vasselin',
      hint: (m) =>
        m.vars.s.phase === 'crs'
          ? 'Abats-les tous. Ne laisse pas Rocco seul : il sait où file Vasselin.'
          : 'Ils arrivent en fourgons. Abats-les tous, et protège Rocco : il sait où file Vasselin.',
      target: (m) => ({ x: m.vars.vx, y: m.vars.vy, label: 'Protéger Rocco' }),
      gauge: (m) => {
        const r = m.get('rocco');
        return r ? { label: 'Rocco', value: r.hp / r.maxHp } : null;
      },
      enter(m) {
        const at = { x: m.vars.vx, y: m.vars.vy },
          s = fresh(m, { at, phase: 'vigiles', t: 0 });
        m.remove('fuyard');
        m.remove('moto');
        m.ally('rocco', {
          at,
          look: GANG.rocco.look,
          hp: 600,
          weapon: 'pistol',
          follow: false,
          marker: 'ally',
        });
        m.lend('pistol', 96);
        m.say(
          'rocco',
          'J’ai deux pistolets dans l’imper. Prenez celui-ci, il est vrai. Et couvrez-moi : je sais où file Vasselin.',
        );
        returning(m, at);
        s.vans = [];
        s.coming = true;
        m.news('Les vigiles de Paris Village déployés en ville. Le maire parle de « nettoyage festif ».');
      },
      update(m, dt) {
        const s = m.vars.s,
          r = m.get('rocco');
        s.t += dt;
        tickDaze(m, dt);
        if (!r?.alive) return m.fail('Rocco est à terre. Plus personne ne sait où file Vasselin.');
        // à la reprise, l'équipe part du Trocadéro : la vague attend qu'elle soit là
        if (s.coming) {
          if (teamDist(m, s.at) > 500) {
            if (s.t > 5 * MIN) m.fail('Rocco en a eu assez de t’attendre.');
            return;
          }
          s.coming = false;
          s.vans = sendVans(m, s.at, vigiles(m));
          m.say(VIGILE, 'Le patron veut sa copie, et vos têtes. Dans cet ordre.');
        }
        s.away = teamDist(m, s.at) > AWAY ? (s.away || 0) + dt : 0;
        if (s.away > AWAY_T) return m.fail('Tu as laissé Rocco seul face aux vigiles.');
        // un fourgon coincé quelque part, qui n'a jamais lâché son équipage, ne compte plus
        for (const v of s.vans)
          if (!v.seen && v.t > CREW_T) {
            v.seen = true;
            m.remove(v.key);
          }
        for (const v of tickVans(m, s.vans, dt)) {
          if (s.phase === 'vigiles' && m.vars.farine && !s.flour && daze(m, crewKeys(v), BLIND)) {
            s.flour = true;
            m.say(
              'josiane',
              'Livraison de farine ! En mobylette, au ras du trottoir. Profite, ils ne voient plus rien.',
            );
          }
        }
        // Dédé pulvérise un fourgon de CRS avant qu'il arrive
        if (s.phase === 'crs' && m.vars.diversion && !s.boom) {
          const v = incoming(m, s.vans, s.at, 300, 900);
          if (v) {
            s.boom = true;
            const a = m.get(v.key);
            m.blast(a, 120);
            rockets(a, 4, { spread: 30 });
            m.remove(v.key);
            s.vans = s.vans.filter((w) => w !== v);
            m.say(
              'dede',
              'J’ai garé un mortier sur leur chemin. Le fourgon ne viendra pas. Il est partout, maintenant.',
            );
          }
        }
        if (vansLeft(m, s.vans) > 0) return;
        if (s.phase === 'vigiles') {
          m.say(VIGILE, 'On se replie ! Les CRS prennent le relais !');
          // un répit entre les deux vagues : sans lui, on aborde les CRS à bout de forces
          m.say('josiane', 'Attrape ! Des croissants tout chauds. Mange, t’es tout pâle. Et recharge.');
          for (const pl of m.team) if (!pl.over) pl.hp = Math.min(100, pl.hp + SNACK);
          m.lend('pistol', 32);
          return startCrs(m);
        }
        if (m.vars.flics) {
          m.clearWanted();
          m.say(
            'pastis',
            'Code 22, rentrez au poste. Oui, c’est un vrai code. Non, je ne dirai pas ce qu’il veut dire.',
          );
        }
        clearVans(m, VANS);
        m.next('fuite');
      },
    },
    fuite: {
      n: 6,
      checkpoint: true,
      time: 5 * MIN,
      text: 'Arrête la berline de Vasselin',
      hint: 'Percute-la, tire dessus à pied, ou colle-lui au pare-chocs, avant qu’il rejoigne son bateau. Une GTI t’attend garée tout près.',
      target: (m) => {
        const c = m.get('berline');
        return c ? { x: c.x, y: c.y, label: 'Vasselin' } : null;
      },
      gauge: (m) => {
        const c = m.get('berline');
        return c ? { label: 'Berline', value: c.hp / c.maxHp } : null;
      },
      enter(m) {
        fresh(m, { t: 0 });
        clearVans(m, VANS);
        for (const key of ['gege', 'kevin']) m.remove(key);
        if (m.resume === 'fuite') m.lend('pistol', 64);
        m.ally('rocco', {
          at: { x: m.vars.vx, y: m.vars.vy },
          look: GANG.rocco.look,
          hp: 400,
          follow: false,
          marker: false,
        });
        m.vars.boat = pickBoat(here(m.pl), { kind: 'mouche', stay: 100 * SEC });
        startEscape(m);
        m.say(VASSELIN, 'Chauffeur ! Au bateau ! Et ne vous arrêtez pas aux feux, je les ai fait installer.');
        m.news('Le maire Vasselin aperçu dans sa berline, en smoking, sur les quais. À contresens.');
      },
      update(m, dt) {
        const s = m.vars.s,
          c = m.get('berline'),
          b = boatOf(m);
        tickDaze(m, dt);
        if (!c) return toBoat(m, 'casse');
        s.t += dt;
        if (c.hp < c.maxHp * 0.5 || !c.alive) return toBoat(m, 'casse');
        s.scare = teamDist(m, c) < SCARE ? (s.scare || 0) + dt : Math.max(0, (s.scare || 0) - dt / 2);
        if (s.scare > SCARE_T) return toBoat(m, 'peur');
        // il lui faut un bateau qui reste assez dans Paris pour qu'on puisse le rattraper : sinon il en appelle un autre
        if (!inParis(b.x) || remaining(b) / b.speed < BOAT_T)
          m.vars.boat = pickBoat(c, { kind: 'mouche', stay: BOAT_T + 20 * SEC });
        const goal = roadAbreast(boatOf(m), 300);
        if (s.t % (2 * SEC) < dt) m.order('berline', { route: [goal], mode: 'route' });
        s.docked = hyp(c.x - goal.x, c.y - goal.y) < 300 ? (s.docked || 0) + dt : 0;
        if (s.t > 30 * SEC && s.docked > DOCKED_T)
          return m.fail('Vasselin est monté dans son bateau privé. Il signe à Rouen.');
        if (lost(m, c, dt)) m.fail('Vasselin a semé tout le monde. Il signe à Rouen.');
      },
    },
    bateau: {
      n: 7,
      text: (m) =>
        m.vars.s.aboard.size
          ? 'Nettoie le pont du bateau-mouche'
          : 'Monte à bord ou abats ses gardes depuis la berge',
      hint: (m) =>
        `Saute à bord depuis un pont ou un quai bas (Espace), ou tire depuis la berge. Il quitte Paris dans ${exitIn(boatOf(m))}.`,
      target: (m) => {
        const b = boatOf(m);
        return m.vars.s.aboard.size
          ? { x: b.x, y: b.y, label: 'Le bateau-mouche' }
          : intercept(b, here(m.pl));
      },
      gauge: (m) => ({ label: 'Le bateau file', value: 1 - remaining(boatOf(m)) / m.vars.s.left0 }),
      enter(m) {
        shipCrew(m);
        m.remove('berline');
        m.news('Le maire Vasselin réquisitionne un bateau-mouche. Les touristes ont payé, ils restent.');
      },
      update(m, dt) {
        const s = m.vars.s,
          b = boatOf(m);
        carryFallen(b, s.riders, s.track);
        m.order('vasselin', { aggressive: false });
        tickDaze(m, dt);
        if (leftParis(b, s.track)) return m.fail('Vasselin file vers Rouen avec le contrat.');
        if (countAboard(b, m.team, s.aboard) && !s.boarded) {
          s.boarded = true;
          m.say(VIGILE, 'Un passager clandestin ! Le billet, c’est 15 € !');
          if (m.vars.farine && daze(m, s.guards, BLIND, 4 * SEC))
            m.say('josiane', 'Dernier sac. Après, je fais des crêpes.');
        }
        if (!m.alive('garde')) m.next('mallette');
      },
    },
    mallette: {
      n: 7,
      text: 'Prends la mallette de Vasselin',
      hint: (m) =>
        m.vars.s.quay
          ? 'Elle est sur le quai bas : maintiens E à côté.'
          : `Maintiens E à côté de Vasselin. Il quitte Paris dans ${exitIn(boatOf(m))}.`,
      target: (m) => ({ ...caseAt(m), label: 'La mallette' }),
      enter(m) {
        const s = m.vars.s,
          b = boatOf(m);
        if (countAboard(b, m.team, s.aboard)) {
          m.say(
            VASSELIN,
            'Prenez-la ! Prenez tout ! Mais pas mon écharpe, c’est la République qui me l’a prêtée.',
          );
          return;
        }
        s.quay = quayAt(b, 90);
        const p = m.prop('mallette', { at: s.quay, kind: 'briefcase', hp: 1e6 });
        if (p) p.low = true;
        m.say(VASSELIN, 'Je me rends ! La voilà, sur le quai ! Je ne sais pas nager !');
      },
      update(m, dt) {
        const s = m.vars.s,
          b = boatOf(m);
        carryFallen(b, s.riders, s.track);
        m.order('vasselin', { aggressive: false });
        tickDaze(m, dt);
        countAboard(b, m.team, s.aboard);
        if (!s.quay && leftParis(b, s.track)) m.fail('Vasselin file vers Rouen avec le contrat.');
      },
      use: {
        at: (m) => caseAt(m),
        r: 100,
        hold: 45,
        hint: 'E - Prendre la mallette',
        do(m) {
          m.remove('mallette');
          m.carry('mallette');
          m.say(VASSELIN, 'Vous ne savez pas à qui vous avez affaire ! ... Moi non plus, d’ailleurs.');
          m.next('final');
        },
      },
    },
    final: {
      n: 8,
      time: 8 * MIN,
      text: 'Rapporte le contrat au Trocadéro',
      hint: 'Les quatre t’attendent. Maintiens E à côté d’eux.',
      target: () => ({ ...FINALE_AT, label: 'La bande' }),
      enter(m) {
        fresh(m);
        m.carry('mallette');
        for (const key of ['vasselin', 'garde0', 'garde1', 'garde2', 'garde3', 'gege', 'kevin'])
          m.remove(key);
        gang(m);
        m.sms(
          'josiane',
          'On t’attend au Trocadéro. Dédé a déjà sorti les allumettes. Pastis aussi, il fume.',
        );
      },
      use: {
        at: () => FINALE_AT,
        r: 80,
        hold: 30,
        hint: 'E - Décider du sort du contrat',
        do(m) {
          const fresh60 = !m.pl.story.done.f;
          m.choice(
            'Le contrat de Paris Village. Qu’est-ce qu’on en fait ?',
            [
              { id: 'bruler', label: 'Le brûler : le plus beau bouquet de Paris' },
              {
                id: 'vendre',
                label: fresh60
                  ? 'Le vendre : 60 000 €, mais les quatre te boudent'
                  : 'Le revendre : rien de plus, et ils te boudent',
              },
            ],
            decide,
          );
        },
      },
    },
    feu: {
      n: 8,
      text: 'Admire le bouquet',
      hint: 'Le contrat brûle, Paris regarde.',
      target: () => null, // son halo, où l'on se tient, noyait le ciel dans le jaune
      enter(m) {
        fresh(m, { t: 0, next: 0 });
        m.carry(null);
        // un bouquet se tire de nuit ; en ligne, l'heure est à tout le monde, on n'y touche pas
        if (S.players.length === 1 && S.clock >= 6 && S.clock < 21) S.clock = 22;
        m.clearWanted(); // tout Paris regarde en l'air, la police aussi
        for (const [who, text] of cheers(m)) m.say(who, text);
        m.news(
          'Feu d’artifice géant au Trocadéro : la concession Paris Village part en fumée. Le maire est attendu à Rouen.',
        );
        if (flagsOf(m).contrat === 'vendu')
          m.say('josiane', 'Tu vois, quand tu veux. Je te refais des croissants. Pas tout de suite.');
      },
      update(m, dt) {
        const s = m.vars.s;
        s.t += dt;
        if (s.t >= s.next && s.t < SHOW_T - 2 * SEC) {
          s.next = s.t + 14;
          const big = s.t > SHOW_T - 5 * SEC;
          rockets(SHOW, big ? 3 : 1, {
            spread: 260,
            shell: big ? TRICOLORE : pick([TRICOLORE, COEUR, null, null]),
            fuse: [30, 50], // assez bas pour être vu du Trocadéro sans se tordre le cou
          });
        }
        if (s.t >= SHOW_T)
          m.win({ flags: { contrat: 'brule' }, note: 'Paris Village part en fumée. Paris est à toi.' });
      },
    },
  },
};
