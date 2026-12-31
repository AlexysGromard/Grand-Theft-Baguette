// R2 « Copie conforme » : le receleur a payé en faux billets et file en péniche avec la toile. On monte à bord
// (depuis un pont ou un quai bas) ou on abat l'équipage depuis les berges. La péniche est l'une de celles de la
// Seine (systems/boats.js) : elle n'est pas modifiée, l'équipage est posé dessus (acteurs, champ boat).
import { hyp } from '../../core/utils.js';
import { BOATS } from '../../systems/boats.js';
import { ORIGIN, WORLD } from '../../world/layout.js';
import { FENCE, FENCE_WAY } from '../../world/louvreHeist.js';
import { PATH, fromWall } from '../../world/quais.js';
import { BRIDGES, bridgeAt } from '../../world/seine.js';
import { ROCCO } from './spot.js';

const SEC = 60;
const LOOP = WORLD + 2 * 2500, // tour complet d'un bateau, marge hors de la ville comprise (boats.js)
  EXIT = { 1: WORLD - ORIGIN, [-1]: ORIGIN },
  SPAN = WORLD - 2 * ORIGIN, // la Seine dans Paris
  SHORTEST = 75 * SEC, // moins que cela dans Paris, la poursuite serait perdue d'avance
  LENT = 16, // balles du FR-F2 prêté
  DRIFT = 30, // écart des bateaux toléré avant recalage (net/mirror.js)
  BLACK_MARKET = 4000; // ce que Rocco paie de plus qu'un Louvre reconnaissant

const inParis = (x) => x > ORIGIN && x < WORLD - ORIGIN;
/** Distance restant au bateau avant de sortir de Paris. */
const remaining = (b) => ((((EXIT[b.dir] - b.x) * b.dir) % LOOP) + LOOP) % LOOP;
/** La péniche sur laquelle le receleur est parti : déjà là ou bientôt, et pour assez longtemps. */
function pickBoat(P) {
  const cost = (b) => {
    const left = remaining(b),
      wait = Math.max(0, left - SPAN) / b.speed,
      stay = Math.min(left, SPAN) / b.speed;
    // à égalité, le plus proche, et de préférence côté rive gauche (celle du receleur)
    return wait * 2 + Math.max(0, SHORTEST - stay) * 4 + Math.abs(b.x - P.x) / 6 + (b.dir < 0 ? 15 * SEC : 0);
  };
  return BOATS.map((b, i) => i)
    .filter((i) => BOATS[i].kind === 'peniche') // jamais un bateau-mouche : on parle d'une péniche
    .sort((i, j) => cost(BOATS[i]) - cost(BOATS[j]))[0];
}

const here = (pl) => pl.car || pl;
const quayY = (dir) => fromWall(dir > 0 ? 'S' : 'N', PATH.mid);
/** Point du quai bas, à hauteur du bateau et un peu devant. */
const abreast = (b, ahead) => ({
  x: Math.min(WORLD - ORIGIN - 60, Math.max(ORIGIN + 60, b.x + b.dir * ahead)),
  y: quayY(b.dir),
});
/** Ponts que le bateau n'a pas encore passés, du plus proche au plus lointain. */
const bridgesAhead = (b) =>
  BRIDGES.filter((br) => inParis(br.x) && (br.x - b.x) * b.dir > br.half).sort((u, v) => (u.x - v.x) * b.dir);
/**
 * `pl` est-il sur la péniche ? Le serveur ignore pl.boat, et sous un pont la position seule le placerait sur le
 * tablier : qui était à bord le reste tant qu'il est près du bateau. Les marges couvrent le décalage entre le
 * bateau du serveur et celui du navigateur, qui porte le joueur (à la proue ou à la poupe, il dépasse).
 */
function onBoard(m, pl) {
  const b = BOATS[m.vars.boat],
    was = m.vars.aboard.has(pl),
    // la première fois : l'écart que le navigateur tolère avant de recaler son bateau, plus la latence
    pad = was ? 90 : DRIFT + (pl.remote ? Math.min(15, (pl.rtt ?? 80) * 0.06) * b.speed : 0),
    within =
      !pl.car &&
      !pl.low &&
      !pl.over &&
      Math.abs(pl.x - b.x) < b.len / 2 + pad &&
      Math.abs(pl.y - b.y) < b.w / 2 + pad / 6,
    on = pl.boat === b || (within && (was || !bridgeAt(pl.x, pl.y)));
  if (on) m.vars.aboard.add(pl);
  else m.vars.aboard.delete(pl);
  return on;
}
/** Qui est à bord (tout le monde est examiné à chaque fois, pour suivre chacun sous les ponts). */
const crewAboard = (m) => m.team.filter((pl) => onBoard(m, pl)).length > 0;

/** Où aller pour monter : le prochain pont qu'on peut atteindre avant le bateau, sinon le quai. */
function intercept(m) {
  const b = BOATS[m.vars.boat],
    P = here(m.pl);
  for (const br of bridgesAhead(b)) {
    const boatT = ((br.x - b.x) * b.dir) / b.speed,
      walkT = hyp(br.x - P.x, b.y - P.y) / 2.6;
    if (boatT > walkT + 3 * SEC && boatT < 45 * SEC)
      return { x: br.x, y: b.y, label: `${br.name} : saute quand elle passe dessous` };
  }
  return { ...abreast(b, 160), label: 'Le quai, à la hauteur de la péniche' };
}

const GOON = { shirt: '#26262c', pants: '#1b1b20', hair: '#2a1a10', hat: null, hairStyle: 'court' },
  GOON2 = { shirt: '#5a2f2a', pants: '#22222a', hat: 'casquette', size: 1.08 },
  FENCE_LOOK = { shirt: '#b59d74', pants: '#2a2a2a', hat: 'beret' };
const BOSS = { name: 'Le receleur', emoji: '🧐', color: '#b59d74' },
  HEAVY = { name: 'Gros bras', emoji: '🕶️', color: '#8b8f99' };
// selon la fin de la partie (cleanup)
const FAILED = {
  death: 'Fusillé sur la Seine ? Toutes mes condoléances à votre pull.',
  arrest: 'En garde à vue ? Oubliez mon nom. Surtout le vrai.',
  timeout: 'La toile vous attendait. Elle s’est lassée, comme moi.',
  abort: 'Quelle tristesse. Je n’ai jamais entendu parler de cette toile. Ni de vous.',
  fail: 'La péniche est à Rouen. La toile aussi. Mon loyer, lui, est toujours là.',
};

function quayGoons(m) {
  // de l'autre côté de la péniche : personne ne surgit dans le dos de celui qui arrive
  const near = m.team.filter((pl) => pl.low && !pl.over).map((pl) => pl.x - FENCE.x),
    side = Math.max(...near, 0) > -Math.min(...near, 0) ? -1 : 1,
    y = quayY(1),
    crew = [
      [50, 'bat', GOON2],
      [150, 'pistol', GOON],
      [220, 'pistol', GOON],
    ];
  crew.slice(0, 1 + Math.min(2, m.team.length)).forEach(([dx, weapon, look], k) => {
    const x = Math.max(ORIGIN + 20, FENCE.x + side * dx);
    foe(m, `quai${k}`, { at: { x, y, low: true }, weapon, look, range: 420 });
  });
}
/** Les acteurs ne posent pas `low` pour un ennemi placé sur le quai bas. */
function foe(m, key, opts) {
  const p = m.foe(key, opts);
  if (p && opts.at.low) p.low = true;
  return p;
}
/**
 * Un gars posté sur la péniche. p.boat : il reste à la hauteur de son pont, même sous un pont de la ville
 * (les acteurs ne le posent pas).
 */
function rider(m, key, opts) {
  const b = BOATS[m.vars.boat],
    p = foe(m, key, { ...opts, at: { x: b.x, y: b.y }, boat: m.vars.boat });
  if (!p) return;
  p.boat = b;
  m.vars.riders.push(p);
}
/** Les hommes à terre partent avec la péniche, au lieu de rester en l'air au-dessus de l'eau. */
function carryFallen(m) {
  const b = BOATS[m.vars.boat],
    dx = b.x - m.vars.bx;
  m.vars.bx = b.x;
  if (Math.abs(dx) > 100) return;
  for (const p of m.vars.riders) if (p.hp <= 0) p.x += dx;
}
function boatCrew(m) {
  const i = pickBoat(here(m.pl)),
    b = BOATS[i];
  Object.assign(m.vars, { boat: i, bx: b.x, riders: [], aboard: new Set() });
  m.vars.left = m.vars.left0 = remaining(b);
  const posts = [
    ['gars0', 55, -10, 'pistol', GOON],
    ['gars1', -20, 10, 'pistol', GOON2],
    ['gars2', 90, 6, 'shotgun', GOON],
  ];
  posts
    .slice(0, 2 + Math.min(1, m.team.length - 1))
    .forEach(([key, u, v, weapon, look]) =>
      rider(m, key, { offset: { u, v }, weapon, look, range: 360, hp: 60 }),
    );
  rider(m, 'receleur', {
    offset: { u: -b.len / 2 + 30, v: 0 },
    weapon: 'fists',
    look: FENCE_LOOK,
    hp: 250,
    aggressive: false,
  });
}
/** Deuxième vague : au pont suivant (ou plus loin sur le quai), et un gars saute à bord quand la péniche passe. */
function reinforce(m) {
  if (m.vars.wave) return;
  const b = BOATS[m.vars.boat],
    br = bridgesAhead(b).find((q) => ((q.x - b.x) * b.dir) / b.speed > 4 * SEC);
  m.vars.wave = { t: 0, x: br ? br.x : abreast(b, 420).x, bridge: br?.name || null };
  const x = br ? br.x - b.dir * (br.half - 16) : m.vars.wave.x,
    y = br ? b.y : quayY(b.dir);
  m.vars.wave.y = y;
  [-18, 22].forEach((dy, k) => {
    const shotgun = k && m.team.length > 1;
    foe(m, `renfort${k}`, {
      at: { x: x + k * 20, y: y + dy, low: !br },
      weapon: shotgun ? 'shotgun' : 'pistol',
      look: k ? GOON2 : GOON,
      range: 360,
    });
  });
  m.say(
    HEAVY,
    br ? `Les copains sont au ${br.name}. Fais coucou d’en dessous !` : 'Les copains arrivent par le quai !',
  );
  m.news('Fusillade sur la Seine : un bateau-mouche réclame une prime de risque.');
  m.wanted(1, 'Coups de feu sur la Seine !');
}
/** La vague attend son pont : un dernier gars saute sur la péniche, si quelqu'un s'y trouve. */
function jumper(m) {
  const w = m.vars.wave,
    b = BOATS[m.vars.boat];
  if (!w || w.jumped || (b.x - w.x) * b.dir < -40) return;
  w.jumped = true;
  if (!crewAboard(m)) return;
  rider(m, 'renfort2', { offset: { u: 20, v: -8 }, weapon: 'bat', look: GOON2, range: 460 });
  m.say(HEAVY, 'Surpriiiise !');
}

/** La péniche file : vrai quand elle a quitté Paris. */
function gone(m) {
  const left = remaining(BOATS[m.vars.boat]),
    passed = left > m.vars.left + 200 || left < 4;
  if (!passed) m.vars.left = left;
  return passed;
}
const exitIn = (m) => {
  const s = Math.ceil(remaining(BOATS[m.vars.boat]) / BOATS[m.vars.boat].speed / SEC);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const escaped = (m) => m.fail('La péniche a quitté Paris. La toile aussi.');
/** Le receleur ne se bat pas, même quand ses hommes l'appellent à l'aide (les acteurs, eux, s'en mêlent). */
const calmFence = (m) => m.order('receleur', { aggressive: false });
/** Les gros bras du quai, semés, ne comptent plus : on les retire pour ne pas encombrer la ville. */
function dropStragglers(m) {
  for (let k = 0; k < 3; k++) {
    const q = m.get(`quai${k}`);
    if (q && !m.near(q, 900)) m.remove(`quai${k}`);
  }
}

/** L'équipage abattu, il ne reste que les renforts : d'où ils tirent, sinon null. */
const relief = (m) =>
  m.vars.wave && !m.alive('gars') && m.alive('renfort')
    ? m.vars.wave.bridge
      ? `du ${m.vars.wave.bridge}`
      : 'du quai'
    : null;

/** L'équipage est à terre, et la deuxième vague avec (ou semée). */
function crewDown(m) {
  if (m.alive('gars')) return false;
  if (!m.vars.wave) {
    reinforce(m);
    return false;
  }
  const b = BOATS[m.vars.boat];
  const w = m.vars.wave,
    met = ['renfort0', 'renfort1', 'renfort2'].some((k) => m.get(k)?.alive && m.near(m.get(k), 500));
  // des renforts hors d'atteinte ne bloquent pas : la péniche les laisse derrière, ou le temps passe
  return !m.alive('renfort') || w.t > (met ? 40 : 12) * SEC || (b.x - w.x) * b.dir > 320;
}

export default {
  id: 'r2',
  title: 'Copie conforme',
  pitch: 'Le receleur a payé en billets de Monopoly. Allez lui expliquer la différence.',
  reward: 8000,
  risk: 'élevé',
  coop: true,
  total: 5,
  first: 'quai',
  place: 'seine', // la péniche et les quais : pas deux histoires à la fois sur l'eau
  setup(m) {
    m.say(
      'rocco',
      m.pl.story.flags.r1 === 'force'
        ? 'Après votre petit concert au Louvre, le receleur a payé en billets de Monopoly. Coïncidence ? Allez le voir.'
        : 'Le receleur a payé ma part en billets de Monopoly. La rue de la Paix ne paie pas mon loyer. Allez le voir.',
    );
  },
  cleanup(m, issue) {
    if (FAILED[issue]) m.say('rocco', FAILED[issue]);
  },
  steps: {
    quai: {
      n: 1,
      text: 'Va réclamer au receleur sur le quai',
      hint: 'Rive gauche, près du Garigliano : descends par la rampe, à pied',
      time: 5 * 60 * SEC,
      target: (m) =>
        m.pl.low
          ? { x: FENCE.x, y: FENCE.y, label: 'La péniche du receleur' }
          : { x: FENCE_WAY.x, y: FENCE_WAY.y, label: 'La rampe du quai' },
      update(m) {
        if (m.team.some((pl) => pl.low && !pl.car && hyp(pl.x - FENCE.x, pl.y - FENCE.y) < 260))
          m.next('embuscade');
      },
    },
    embuscade: {
      n: 2,
      text: 'Sors vivant de l’embuscade',
      hint: 'Prends le FR-F2 (Tab) et abats les gros bras, ou file',
      target: () => ({ x: FENCE.x, y: quayY(1), label: 'Les gros bras' }),
      enter(m) {
        m.vars.t = 0;
        quayGoons(m);
        m.lend('frf2', LENT);
        m.say(HEAVY, 'Rocco avait dit que tu viendrais seul. Le patron, lui, est déjà sur l’eau.');
        m.say('rocco', 'Regardez derrière la caisse : un FR-F2. Prêté, pas offert.');
      },
      update(m, dt) {
        m.vars.t += dt;
        if (!m.alive('quai') || m.vars.t > 45 * SEC) m.next('poursuite');
      },
    },
    poursuite: {
      n: 3,
      text: (m) =>
        relief(m)
          ? 'Tiens bon : des renforts arrivent'
          : crewAboard(m)
            ? 'Nettoie le pont de la péniche'
            : 'Monte à bord ou abats l’équipage',
      hint: (m) => {
        if (relief(m))
          return `L’équipage est à terre. Les copains tirent ${relief(m)} : abats-les ou reste à l’abri.`;
        const b = BOATS[m.vars.boat],
          how = 'Saute à bord depuis un pont ou un quai bas (Espace), ou tire des berges (FR-F2)';
        return inParis(b.x)
          ? `${how}. Elle quitte Paris dans ${exitIn(m)}`
          : `La péniche arrive par ${b.dir > 0 ? 'l’ouest' : 'l’est'}. ${how}`;
      },
      target: (m) =>
        relief(m)
          ? { x: m.vars.wave.x, y: m.vars.wave.y, label: 'Les renforts' }
          : crewAboard(m)
            ? { x: BOATS[m.vars.boat].x, y: BOATS[m.vars.boat].y, label: 'La péniche' }
            : intercept(m),
      gauge: (m) => ({ label: 'La péniche file', value: 1 - remaining(BOATS[m.vars.boat]) / m.vars.left0 }),
      enter(m) {
        boatCrew(m);
        m.say('rocco', 'La péniche ! Ils vous attendent à bord. Soyez précis, ou soyez mouillé.');
      },
      update(m, dt) {
        carryFallen(m);
        calmFence(m);
        if (gone(m)) return escaped(m);
        dropStragglers(m);
        const aboard = crewAboard(m);
        if (aboard && !m.vars.boarded) {
          m.vars.boarded = true;
          m.say(HEAVY, 'Un passager clandestin ! À la flotte !');
          reinforce(m);
        }
        if (m.vars.wave) {
          m.vars.wave.t += dt;
          jumper(m);
        } else if (m.alive('gars') === 1) reinforce(m);
        if (crewDown(m)) m.next('toile');
      },
    },
    toile: {
      n: 4,
      text: 'Reprends la toile',
      hint: (m) =>
        m.vars.quay
          ? 'Elle est sur le quai : E pour la ramasser'
          : `Approche le receleur et maintiens E. La péniche quitte Paris dans ${exitIn(m)}`,
      target: (m) => ({ ...canvasAt(m), label: 'La toile' }),
      enter(m) {
        const b = BOATS[m.vars.boat],
          aboard = crewAboard(m);
        if (aboard) {
          m.say(
            m.get('receleur')?.alive ? BOSS : HEAVY,
            m.get('receleur')?.alive
              ? 'Bon, bon ! Prenez-la ! Vous savez que c’est Rocco qui les peint, au moins ?'
              : 'La toile est dans le blouson du patron. Il s’en fiche, maintenant.',
          );
          return;
        }
        // personne à bord : il la jette sur le quai pour sauver sa peau
        m.vars.quay = abreast(b, 90);
        const p = m.prop('toile', { at: { ...m.vars.quay, low: true }, kind: 'briefcase', hp: 1e6 });
        if (p) p.low = true;
        if (m.get('receleur')?.alive)
          m.say(BOSS, 'J’me rends ! La voilà, sur le quai ! Dites à Rocco que je démissionne !');
        else m.say(HEAVY, 'Le patron est mort ! Gardez votre croûte, je la jette sur le quai !');
      },
      update(m) {
        carryFallen(m);
        calmFence(m);
        if (!m.vars.quay && gone(m)) escaped(m);
      },
      use: {
        at: (m) => canvasAt(m),
        hint: 'E - Reprendre la toile',
        hold: 45,
        r: 200, // tout le pont, retard du bateau compris
        do(m, who) {
          const q = m.vars.quay,
            there = q ? who.low && hyp(who.x - q.x, who.y - q.y) < 70 : onBoard(m, who);
          if (!there)
            return m.say(
              'rocco',
              q ? 'Descendez la prendre. Elle ne mord pas.' : 'À bord, mon ami. Pas depuis la berge.',
            );
          m.remove('toile');
          m.carry('toile');
          m.next('rocco');
        },
      },
    },
    rocco: {
      n: 5,
      text: 'Va demander des comptes à Rocco',
      hint: 'Cour Napoléon, près de la pyramide : E pour lui montrer la toile',
      time: 8 * 60 * SEC,
      target: () => ({ x: ROCCO.x, y: ROCCO.y, label: 'Rocco' }),
      enter(m) {
        m.say('rocco', 'Vous avez la toile ? Venez, venez. J’ai un aveu minuscule à vous faire.');
      },
      use: {
        at: () => ROCCO,
        hint: 'E - Montrer la toile à Rocco',
        r: 40,
        do(m) {
          // l'aveu est dans la question : une réplique arriverait après la réponse
          m.choice(
            'Rocco : « C’est moi qui ai prévenu le receleur. Et cette toile est une copie. Enfin, peut-être. »',
            [
              { id: 'rocco', label: 'La vendre à Rocco : +4 000 €, mais le Louvre porte plainte' },
              { id: 'louvre', label: 'La rendre au Louvre : la police oublie ton nom' },
            ],
            done,
          );
        },
      },
    },
  },
};

/** Où est la toile : sur le quai, sinon chez le receleur à bord. */
function canvasAt(m) {
  if (m.vars.quay) return m.vars.quay;
  const fence = m.get('receleur'),
    b = BOATS[m.vars.boat];
  return fence?.alive ? { x: fence.x, y: fence.y } : { x: b.x, y: b.y };
}

function done(m, id) {
  const method = m.vars.boarded ? 'abordage' : 'tireur',
    { shots, kills, damageTaken } = m.stats;
  m.say(
    'rocco',
    method === 'abordage'
      ? 'Sauter sur une péniche ! Vous avez l’élégance d’un pigeon, mais l’efficacité d’un huissier.'
      : 'Tout ça depuis la berge ? Poli, discret, sans tremper les chaussures. J’approuve.',
  );
  if (kills >= 4 && shots <= kills + 1)
    m.say('rocco', 'Et une balle par tête. Chirurgical, presque élégant.');
  else if (damageTaken >= 60) m.say('rocco', 'Vous saignez sur mon imper. Reculez, il est de location.');
  if (id === 'rocco') {
    // il paie plus, mais la copie se remarque : la police s'en mêle
    m.say('rocco', 'Excellent choix. Je la revendrai à un ami du maire. Deux fois, s’il est distrait.');
    m.wanted(3, 'Le Louvre porte plainte pour recel !');
  } else {
    m.say('rocco', 'Au Louvre ? Ils l’accrocheront à côté de l’autre. Personne ne saura laquelle est vraie.');
    m.clearWanted();
  }
  m.win({
    bonus: id === 'rocco' ? BLACK_MARKET : 0,
    flags: { r2: method, toile: id },
    note: id === 'rocco' ? 'Rocco paie, en vrai cette fois' : 'Le Louvre remercie : la police oublie ton nom',
  });
}
